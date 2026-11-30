import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { kontoAus, nachId } from '@/lib/konten';
import { istAdminAnfrage } from '@/lib/adminPruefung';
import { DATEN_ORT } from '@/lib/datenOrt';
import { darfCreator, sessionsVon, spielSetzen, uploadMerken } from '@/lib/creator';
import { liesJson, schreibJson } from '@/lib/ablage';
import { webEingang, webErgebnis, webDienstStand, leserPfad, liesReplay, istReplay, MAX_BYTES, NAME_MUSTER, ERGEBNIS } from '@/lib/creatorReplay.mjs';

/*
 * Creator-Seiten: das Replay eines Spiels hochladen (lib/creatorReplay.mjs) - der Creator (oder Host) laedt nach jedem Game das Replay hoch,
 * gelesen wird es vom Dienst "live" mit dem eigenen Leser; danach steht das Spiel in der Session (Leaderboard, Endkarte).
 *
 *   PUT ?slug=&session=&nr=   Rumpf = die .replay-Datei (hoechstens 80 MB)  -> { ok, name }
 *   GET ?slug=&session=&name=                                                -> { fertig, ok, fehler } - uebernimmt das Ergebnis in die Session
 *
 * Zwischenspeicher (30.11.2026): das gelesene Spiel liegt je Inhalt (SHA-256 der Datei) unter creator-replay-cache/<hash>.json. Kommt dieselbe Datei
 * noch einmal (erneut hochgeladen, anderes Spiel derselben Datei, zweite Session), wird nichts gelesen - das Spiel steht sofort da. Punkte werden
 * nie hier gerechnet: die Seite rechnet das Leaderboard aus den gespeicherten Spielen, ein Wechsel der Wertung liest kein Replay neu.
 *   GET ?bereit=1                                                            -> kann dieser Server Replays lesen lassen? (ohne Anmeldung, nur ja/nein)
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;
const nie = { 'Cache-Control': 'no-store' };
/** Lokal (ohne Eingang des Dienstes "live"): Datei und Ergebnis neben den Daten. */
const LOKAL = path.join(DATEN_ORT, 'creator-eingang');
const LOKAL_ERGEBNIS = path.join(DATEN_ORT, ERGEBNIS);
/** So lange wird auf den Leser gewartet, dann gilt der Upload als gescheitert (erneut hochladen geht immer). */
const GEDULD_MS = 20 * 60_000;
const cacheName = (hash: string) => `creator-replay-cache/${hash}.json`;

async function pruefen(p: URLSearchParams) {
  const slug = (p.get('slug') ?? '').toLowerCase();
  const session = p.get('session') ?? '';
  const id = kontoAus((await cookies()).get('streamer_dashboard_konto')?.value);
  const k = id ? await nachId(id) : null;
  const admin = await istAdminAnfrage();
  if (!darfCreator(k && !k.gesperrt ? k : null, slug, admin)) return { fehler: NextResponse.json({ ok: false, fehler: 'This account cannot manage this creator page.' }, { status: 403, headers: nie }) };
  const s = (await sessionsVon(slug)).find((x) => x.id === session);
  if (!s) return { fehler: NextResponse.json({ ok: false, fehler: 'Unknown session.' }, { status: 404, headers: nie }) };
  return { slug, s };
}

export async function PUT(request: Request) {
  const p = new URL(request.url).searchParams;
  const g = await pruefen(p);
  if (g.fehler) return g.fehler;
  const { slug, s } = g;
  const nr = Number(p.get('nr'));
  if (!Number.isInteger(nr) || nr < 1 || nr > Math.max(20, s.spieleZahl)) return NextResponse.json({ ok: false, fehler: 'Unknown game number.' }, { status: 400, headers: nie });
  const laenge = Number(request.headers.get('content-length') || 0);
  if (laenge > MAX_BYTES) return NextResponse.json({ ok: false, fehler: 'The file is larger than 80 MB.' }, { status: 413, headers: nie });

  const server = webEingang();
  const leser = server ? null : leserPfad();
  if (!server && !leser) {
    return NextResponse.json({ ok: false, fehler: 'Replay reading is not available on this server right now - enter the results by hand below.' }, { status: 503, headers: nie });
  }
  if (!request.body) return NextResponse.json({ ok: false, fehler: 'No file.' }, { status: 400, headers: nie });
  const name = `${slug}__${s.id}__g${nr}__${crypto.randomBytes(6).toString('hex').slice(0, 6)}`;
  const ordner = server ?? LOKAL;
  fs.mkdirSync(ordner, { recursive: true });
  const teil = path.join(ordner, `${name}.replay.part`);
  // Gestreamt auf die Platte - eine Datei von 30 MB liegt so nie ganz im Speicher.
  let bytes = 0; let kopf: Buffer | null = null;
  const pruef = crypto.createHash('sha256');
  try {
    await new Promise<void>((fertig, daneben) => {
      const aus = fs.createWriteStream(teil);
      const ein = Readable.fromWeb(request.body as unknown as import('node:stream/web').ReadableStream<Uint8Array>);
      ein.on('data', (stueck: Buffer) => {
        if (!kopf) kopf = stueck.subarray(0, 4);
        bytes += stueck.length;
        pruef.update(stueck);
        if (bytes > MAX_BYTES) { ein.destroy(new Error('zu gross')); }
      });
      ein.on('error', daneben); aus.on('error', daneben); aus.on('finish', () => fertig());
      ein.pipe(aus);
    });
  } catch (e) {
    fs.rmSync(teil, { force: true });
    return NextResponse.json({ ok: false, fehler: (e as Error).message === 'zu gross' ? 'The file is larger than 80 MB.' : 'The upload broke off - please try again.' }, { status: 400, headers: nie });
  }
  if (!kopf || !istReplay(kopf) || bytes < 50_000) {
    fs.rmSync(teil, { force: true });
    return NextResponse.json({ ok: false, fehler: 'This is not a Fortnite replay file (.replay).' }, { status: 400, headers: nie });
  }
  const hash = pruef.digest('hex');
  // Schon einmal gelesen? Dann sofort aus dem Zwischenspeicher - ohne Leser.
  const vorher = await liesJson<{ spiel?: Record<string, unknown> } | null>(cacheName(hash), null).catch(() => null);
  if (vorher?.spiel) {
    fs.rmSync(teil, { force: true });
    const sp = vorher.spiel as unknown as Parameters<typeof spielSetzen>[2];
    const r = await spielSetzen(slug, s.id, { ...sp, nr, quelle: 'replay' });
    return NextResponse.json({ ...r, name, bytes, fertig: true, aus: 'cache', spieler: (sp as { menschen?: number }).menschen ?? null }, { headers: nie });
  }
  const datei = path.join(ordner, `${name}.replay`);
  fs.writeFileSync(path.join(ordner, `${name}.hash`), hash);
  fs.renameSync(teil, datei);
  // Nur fuer die Anzeige im Creator-Admin (Upload laeuft noch) - die Uebernahme braucht den Eintrag nicht (Nummer im Namen, Pruefsumme daneben).
  await uploadMerken(slug, s.id, name, { nr, datei: String(p.get('datei') ?? 'replay').slice(0, 80), groesse: bytes, hash }).catch(() => {});
  if (leser) {
    // Lokal: selbst lesen, das Ergebnis liegt dann wie beim Dienst "live" bereit.
    void liesReplay(datei, leser).then((r) => {
      fs.mkdirSync(LOKAL_ERGEBNIS, { recursive: true });
      fs.writeFileSync(path.join(LOKAL_ERGEBNIS, `${name}.json`), JSON.stringify({ ...r, name, gelesen: Date.now() }));
      fs.rmSync(datei, { force: true });
    });
  }
  return NextResponse.json({ ok: true, name, bytes }, { headers: nie });
}

export async function GET(request: Request) {
  const p = new URL(request.url).searchParams;
  if (p.get('bereit')) {
    const dienst = webDienstStand();
    const eingang = Boolean(webEingang());
    const lokal = !eingang && Boolean(leserPfad());
    return NextResponse.json({
      ok: true, eingang, lokal, dienst: dienst ? { frisch: dienst.frisch, leser: dienst.leser, vorSek: Math.round((Date.now() - dienst.zeit) / 1000) } : null,
      bereit: lokal || (eingang && Boolean(dienst?.frisch && dienst.leser)),
    }, { headers: nie });
  }
  const g = await pruefen(p);
  if (g.fehler) return g.fehler;
  const { slug, s } = g;
  const name = p.get('name') ?? '';
  if (!NAME_MUSTER.test(name)) return NextResponse.json({ ok: false, fehler: 'Unknown upload.' }, { status: 400, headers: nie });
  const auftrag = s.uploads?.[name];
  /*
   * Spielnummer und Inhalts-Pruefsumme stehen auch ausserhalb der Session: die Nummer im Namen (__g<nr>__), die Pruefsumme neben der Datei im Eingang
   * (<name>.hash). Gemessen 30.11.2026: sechs Uploads zugleich in dieselbe Session - einer der sechs Eintraege in "uploads" ging beim gleichzeitigen
   * Schreiben verloren, und das fertig gelesene Spiel waere nie in die Session gekommen. Darum haengt die Uebernahme nicht mehr an diesem Eintrag.
   */
  const nr = auftrag?.nr ?? Number(name.match(/__g(\d{1,2})__/)?.[1]);
  const ordner = webEingang() ?? LOKAL;
  const hashDatei = path.join(ordner, `${name}.hash`);
  const hash = auftrag?.hash ?? (() => { try { return fs.readFileSync(hashDatei, 'utf8').trim(); } catch { return ''; } })();
  let roh: { ok: boolean; fehler?: string; spiel?: Record<string, unknown> } | null = null;
  for (const ort of [webErgebnis(), LOKAL_ERGEBNIS]) {
    try { roh = JSON.parse(fs.readFileSync(path.join(ort, `${name}.json`), 'utf8')); break; } catch { /* naechster Ort */ }
  }
  if (!roh) {
    const wartet = fs.existsSync(path.join(ordner, `${name}.replay`));
    if (!auftrag && !wartet) return NextResponse.json({ ok: true, fertig: true, schon: true }, { headers: nie });
    const seit = auftrag?.zeit ?? (() => { try { return fs.statSync(path.join(ordner, `${name}.replay`)).mtimeMs; } catch { return Date.now(); } })();
    if (Date.now() - seit > GEDULD_MS) {
      await uploadMerken(slug, s.id, name, null);
      return NextResponse.json({ ok: false, fertig: true, fehler: 'The replay reader did not answer in 20 minutes - upload the file again or enter the results by hand.' }, { headers: nie });
    }
    return NextResponse.json({ ok: true, fertig: false, seit }, { headers: nie });
  }
  // Schon uebernommen (zweite Abfrage, zweiter Tab)?
  if (s.spiele.some((x) => x.nr === nr && x.upload === name)) return NextResponse.json({ ok: true, fertig: true, schon: true, nr }, { headers: nie });
  if (!Number.isInteger(nr) || nr < 1) return NextResponse.json({ ok: false, fertig: true, fehler: 'Unknown game number.' }, { headers: nie });
  if (auftrag) await uploadMerken(slug, s.id, name, null);
  fs.rmSync(hashDatei, { force: true });
  if (!roh.ok || !roh.spiel) return NextResponse.json({ ok: false, fertig: true, fehler: roh.fehler ?? 'The replay could not be read.' }, { headers: nie });
  const sp = roh.spiel as unknown as Parameters<typeof spielSetzen>[2];
  const r = await spielSetzen(slug, s.id, { ...sp, nr, quelle: 'replay', upload: name });
  if (/^[0-9a-f]{64}$/.test(hash)) await schreibJson(cacheName(hash), { spiel: roh.spiel, zeit: Date.now() }).catch(() => {});
  return NextResponse.json({ ...r, fertig: true, nr, spieler: (sp as { menschen?: number }).menschen ?? null }, { headers: nie });
}
