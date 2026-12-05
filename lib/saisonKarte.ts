import path from 'path';
import fs from '@/lib/ablageFs';
import { DATEN_ORT } from '@/lib/datenOrt';
import { ersatzSeit } from '@/lib/ablage';
import { brSchluessel, saisonVon } from '@/lib/inseln';

/*
 * Jede Saison ihre eigene Battle-Royale-Karte (Betreiber, 30.10.2026: "am 1. November ist eine neue Season, neue Map ... dass du automatisch
 * die neuen Maps in den neuen Tournaments machst").
 *
 * Bis dahin trug eine Turnierkarte ohne gewaehltes Bild gar keins - sie zeigte immer die Karte von heute (fortnite-api.com). Mit dem
 * Season-Wechsel haetten alle alten Karten ueber Nacht die neue Insel gezeigt. Jetzt:
 *
 *   - Die Insel einer Saison wird einmal als eigenes Kartenbild abgelegt (kartenbilder/, Kennung battle-royale-s<N>) und in
 *     insel-bilder.json unter "BR:S<N>" zugeordnet. Seiten und Automatik waehlen sie ueber lib/inseln brBildFuer.
 *   - Beim ersten Lauf ist das die Karte von heute fuer die laufende Saison; jede Turnierkarte ohne Bild bekommt sie - dasselbe Bild wie
 *     bisher, nur eingefroren.
 *   - Eine neue Saison (Epic nennt sie in der Kennung jedes Spieltags, S43_...) bekommt ihre Insel, sobald es sie gibt: zuerst die Karte von
 *     heute, wenn sie sich gegenueber der letzten Saison geaendert hat (fortnite-api.com braucht nach dem Start ein paar Tage), sonst das
 *     Patch-Bild "<N>.00" von fortnite.gg. Bis dahin bleibt es bei der Karte von heute; danach bekommen die Karten dieser Saison ohne Bild
 *     das neue von selbst.
 *
 * Was der Betreiber selbst zuordnet (Kartenseite, "BR:S<N>" oder eine Karte mit Bild), bleibt unangetastet.
 *
 * Nachgeschaerft vor dem Wechsel auf v44 (5./6.12.2026, "Fortnite Infinite", ganz neue Insel):
 *   - "Die Karte von heute hat sich geaendert" hiess bisher: anderer Pruefwert als das Bild der vorigen Saison. Epic aendert die Insel aber
 *     auch mitten in der Saison (S43: Karte von heute seit 26.11. anders als battle-royale-s43 vom 2.11.) - die alte Insel waere als S44
 *     abgelegt worden und fuer immer geblieben. Jetzt zaehlt die Karte von heute erst fuer die neue Saison, wenn sie deutlich anders
 *     aussieht als die Insel der vorigen (abweichung, nicht nur nachgebessert) UND nach dem Start der neuen Version geaendert wurde
 *     (Last-Modified bei fortnite-api.com gegen fortnite-api.com /v2/aes).
 *   - Die neue Saison erkennt auch Epics Spielversion selbst (fortnite-api.com /v2/aes, "Release-44.00"), nicht nur ein Cup "S44_" oder
 *     fortnite.gg "44.00".
 *   - Das Patch-Bild von fortnite.gg (am 2.11. die falsche Insel, anderer Bildausschnitt) erst nach zwei Tagen ohne neue Karte von
 *     fortnite-api.com, und nur vorlaeufig: kommt die echte, ersetzt sie es von selbst.
 *   - Die Ortsnamen jeder Saison werden mit eingefroren (kartenbilder/orte-s<N>.json) - alte Replays zeigen die Orte ihrer Insel, nicht die
 *     der neuen (app/api/fortnite-map ?saison=N).
 */

const ORDNER = path.join(DATEN_ORT, 'kartenbilder');
const VERZEICHNIS = path.join(ORDNER, 'karten.json');
const INSELN = path.join(DATEN_ORT, 'insel-bilder.json');
const TURNIERKARTEN = path.join(DATEN_ORT, 'turnier-karten.json');
/** Wann welche Spielversion zuerst gesehen wurde (fortnite-api.com /v2/aes) - der Start einer Saison. */
const STAND = path.join(DATEN_ORT, 'saison-karten-stand.json');
/** Die Orte (Epics Ortspunkte in Weltkoordinaten) der Insel einer Saison - eingefroren wie ihr Bild. */
export const orteDatei = (saison: number) => path.join(ORDNER, `orte-s${saison}.json`);

interface Kartenbild { id: string; titel: string; datei: string; hochgeladen: number; groesse: number; vorlaeufig?: boolean }
export interface SaisonOrt { id: string; name: string; x: number; y: number }
interface Stand { builds?: Record<string, { build: string; gesehen: number; updated: number | null }> }
interface TurnierKarte { eventId?: string; windowId?: string; bildId?: string; bildTitel?: string; [k: string]: unknown }

async function liesJson<T>(p: string, leer: T): Promise<T> {
  try { return JSON.parse(await fs.readFile(p, 'utf8')) as T; }
  catch (e) { if ((e as NodeJS.ErrnoException)?.code === 'ENOENT') return leer; throw e; }
}

async function lade(url: string): Promise<Buffer | null> {
  try {
    // Mit Browser-Kennung: fortnite.gg weist Abrufe ohne sie ab (2.11.2026) - deshalb kam am Season-Start nur das falsche Bild von fortnite-api.com.
    const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(60_000), headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) CompHub' } });
    return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
  } catch { return null; }
}

/**
 * Die Karte von heute ohne Ortsnamen (wie /bilder/karte-leer.png), wann fortnite-api.com sie zuletzt geaendert hat, und ihre Orte. Das Bild
 * (2 MB) nur, wenn es gebraucht wird - sonst reicht der Kopf.
 */
interface Heute { bild: Buffer | null; geaendert: number | null; orte: SaisonOrt[] }
async function karteVonHeute(mitBild: boolean): Promise<Heute | null> {
  try {
    const j = await fetch('https://fortnite-api.com/v1/map', { cache: 'no-store', signal: AbortSignal.timeout(30_000) }).then((r) => r.json()) as {
      data?: { images?: { blank?: string }; pois?: Array<{ id?: string; name?: string; location?: { x?: number; y?: number } }> };
    };
    const url = j.data?.images?.blank;
    if (!url) return null;
    const r = await fetch(url, { method: mitBild ? 'GET' : 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(60_000) });
    if (!r.ok) return null;
    const bild = mitBild ? Buffer.from(await r.arrayBuffer()) : null;
    const lm = Date.parse(r.headers.get('last-modified') ?? '');
    const orte = (j.data?.pois ?? [])
      .filter((p) => p.name && Number.isFinite(p.location?.x) && Number.isFinite(p.location?.y))
      .map((p) => ({ id: String(p.id ?? ''), name: String(p.name), x: Number(p.location!.x), y: Number(p.location!.y) }));
    return { bild, geaendert: Number.isFinite(lm) ? lm : null, orte };
  } catch { return null; }
}

/*
 * Wie verschieden zwei Inselbilder sind: mittlere Abweichung je Farbwert (0-255) auf 64 x 64 verkleinert. Gemessen 5.12.2026:
 * Mitte der Saison geaendert (S43 vom 2.11. gegen 26.11.) 0,1 - verschiedene Saisons (S40..S43 untereinander) 21 bis 39.
 */
async function abweichung(a: Buffer, b: Buffer): Promise<number> {
  const sharp = (await import('sharp')).default;
  const klein = (x: Buffer) => sharp(x).resize(64, 64, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  const [p, q] = await Promise.all([klein(a), klein(b)]);
  let summe = 0;
  for (let i = 0; i < p.length; i++) summe += Math.abs(p[i] - q[i]);
  return summe / p.length;
}
const ANDERE_INSEL = 8;

/** Epics Spielversion, wie fortnite-api.com sie fuehrt ("++Fortnite+Release-44.00-CL-..." -> 44), mit dem Zeitpunkt ihres Erscheinens. */
async function epicVersion(): Promise<{ haupt: number; build: string; updated: number | null } | null> {
  try {
    const j = await fetch('https://fortnite-api.com/v2/aes', { cache: 'no-store', signal: AbortSignal.timeout(30_000) }).then((r) => r.json()) as { data?: { build?: string; updated?: string } };
    const build = j.data?.build ?? '';
    const m = /Release-(\d+)\.(\d+)/.exec(build);
    if (!m) return null;
    const u = Date.parse(j.data?.updated ?? '');
    return { haupt: Number(m[1]), build, updated: Number.isFinite(u) ? u : null };
  } catch { return null; }
}

/** Das Patch-Bild "<N>.00" von fortnite.gg (lib/kartenUpdates), als PNG. */
async function patchBild(saison: number): Promise<Buffer | null> {
  for (const endung of ['webp', 'jpg', 'png']) {
    const roh = await lade(`https://fortnite.gg/img/maps/${saison}.00.${endung}`);
    if (!roh) continue;
    try {
      const sharp = (await import('sharp')).default;
      return await sharp(roh).png().toBuffer();
    } catch { return null; }
  }
  return null;
}

/**
 * Ein Durchlauf (app/api/cron/karten-automatik, alle zehn Minuten). `fenster` sind alle Spieltage des Katalogs mit Kennung und Beginn.
 * Gibt die Zuordnung der Inseln zurueck (fuer die Kartenautomatik gleich danach) und was geschehen ist.
 */
export async function saisonKartenPflegen(fenster: Array<{ windowId: string; begin: number }>): Promise<{ inseln: Record<string, string>; log: string[] }> {
  const log: string[] = [];
  const inseln = await liesJson<Record<string, string>>(INSELN, {});
  const jetzt = Date.now();
  const saisons = new Map<number, number>();
  for (const f of fenster) {
    const n = saisonVon(f.windowId);
    if (n && Number.isFinite(f.begin)) saisons.set(n, Math.min(saisons.get(n) ?? Infinity, f.begin));
  }
  // Die laufende Saison: die juengste, von der schon ein Spieltag begonnen hat - ODER deren Karte fortnite.gg schon fuehrt ("<N>.00").
  // Am 1.11.2026 begann Season 43, der erste S43-Cup aber erst am 3.11.: bis dahin blieb die alte Insel stehen (Betreiber: "ueberall drauf,
  // ausser bei uns"). Jetzt zaehlt auch die neueste Kartenversion bei fortnite.gg (lib/kartenUpdates, hoechstens stuendlich abgeglichen)
  // und Epics Spielversion selbst (fortnite-api.com /v2/aes) - sie steht in der Minute, in der das Update erscheint.
  const begonnen = [...saisons].filter(([, b]) => b <= jetzt).map(([n]) => n);
  try {
    const { neuesteKarte } = await import('@/lib/kartenUpdates');
    const neu = await neuesteKarte();
    const haupt = neu ? Number(/^(\d+)\./.exec(neu.patch)?.[1]) : NaN;
    if (Number.isFinite(haupt) && haupt > 0) begonnen.push(haupt);
  } catch { /* ohne Liste wie bisher ueber die Spieltage */ }
  const stand = await liesJson<Stand>(STAND, {});
  const version = await epicVersion();
  if (version) {
    begonnen.push(version.haupt);
    stand.builds ??= {};
    if (!stand.builds[version.haupt]) {
      stand.builds[version.haupt] = { build: version.build, gesehen: jetzt, updated: version.updated };
      await fs.writeFile(STAND, JSON.stringify(stand, null, 2), 'utf8');
      log.push(`Spielversion ${version.haupt} zuerst gesehen (${version.build})`);
    }
  }
  if (!begonnen.length) return { inseln, log };
  const laufend = Math.max(...begonnen);
  const zugeordnet = Object.keys(inseln).map((k) => /^BR:S(\d+)$/.exec(k)).filter(Boolean).map((m) => Number(m![1]));
  // Wann die Saison begann: das Erscheinen ihrer Version (oder wann sie hier zuerst gesehen wurde), sonst ihr erster begonnener Spieltag.
  const startVon = (n: number): number | null => {
    const v = stand.builds?.[n];
    const werte = [v?.updated, v?.gesehen, saisons.get(n)].filter((x): x is number => typeof x === 'number' && Number.isFinite(x) && x <= jetzt);
    return werte.length ? Math.min(...werte) : null;
  };
  const liesOrte = async (n: number) => (await liesJson<{ orte?: SaisonOrt[] } | null>(orteDatei(n), null))?.orte ?? null;
  const schreibOrte = async (n: number, h: Heute) => {
    if (!h.orte.length) return;
    const vorher = await liesOrte(n);
    if (vorher && JSON.stringify(vorher) === JSON.stringify(h.orte)) return;
    await fs.mkdir(ORDNER, { recursive: true });
    await fs.writeFile(orteDatei(n), JSON.stringify({ saison: n, stand: h.geaendert ? new Date(h.geaendert).toISOString() : null, orte: h.orte }, null, 2), 'utf8');
    log.push(`S${n}: ${h.orte.length} Orte eingefroren`);
  };

  const karten0 = await liesJson<Kartenbild[]>(VERZEICHNIS, []);
  const eigenesId = inseln[brSchluessel(laufend)];
  const vorlaeufig = Boolean(eigenesId && karten0.find((k) => k.id === eigenesId)?.vorlaeufig);
  const brauchtBild = !eigenesId || vorlaeufig;
  const vorige = zugeordnet.filter((n) => n < laufend).sort((a, b) => b - a)[0];
  const start = startVon(laufend);
  const heute = await karteVonHeute(brauchtBild);
  // Nach dem Start der laufenden Saison geaendert (zwei Stunden Spielraum)? Ohne Angabe zaehlt allein das Bild.
  const nachStart = Boolean(heute && (heute.geaendert === null || start === null || heute.geaendert >= start - 2 * 3600_000));
  /*
   * Zeigt die Karte von heute schon die Insel der laufenden Saison? Bild gebraucht: deutlich anders als die Insel der vorigen Saison (nicht nur
   * Mitte der Saison nachgebessert) UND nach dem Start geaendert. Insel schon abgelegt: nach dem Start geaendert (fuer die Orte).
   */
  let heuteNeu = false;
  let heuteAlt = false;
  if (heute?.bild && vorige !== undefined) {
    const alt = await fs.readFile(path.join(ORDNER, `${inseln[brSchluessel(vorige)]}.png`)).catch(() => null) as Buffer | null;
    const weg = alt ? await abweichung(heute.bild, alt).catch(() => null) : null;
    heuteAlt = weg !== null && weg < ANDERE_INSEL;
    heuteNeu = !heuteAlt && nachStart;
  } else if (heute && !heute.bild) {
    heuteNeu = Boolean(heute.geaendert !== null && start !== null && heute.geaendert >= start - 2 * 3600_000);
  }

  let bild: Buffer | null = null;
  let titel = '';
  let istVorlaeufig = false;
  if (brauchtBild) {
    if (vorige === undefined) {
      // Erster Lauf: die Karte von heute gehoert zur laufenden Saison.
      if (heute?.bild) { bild = heute.bild; titel = `Battle Royale - S${laufend} (Stand ${new Date().toLocaleDateString('de-CH', { timeZone: 'Europe/Zurich' })})`; }
    } else if (heuteNeu && heute?.bild) {
      /*
       * Die Karte von heute (fortnite-api.com) - sie ist die Insel, die auch fortnite.gg auf seiner Karte zeigt, und ihr Bildausschnitt ist der
       * gemessene (lib/zonenKarte). Das Bild "<N>.00" aus fortnite.gg/map-evolution passte am 2.11.2026 NICHT zur Season-43-Insel.
       */
      bild = heute.bild; titel = `Battle Royale - S${laufend}`;
    } else if (!eigenesId) {
      // Rueckfall erst, wenn fortnite-api.com zwei Tage nach dem Start noch die alte Insel zeigt - und nur vorlaeufig (wird ersetzt, sobald die echte kommt).
      if (start !== null && jetzt - start > 48 * 3600_000) {
        bild = await patchBild(laufend);
        if (bild) { titel = `Battle Royale - S${laufend} (vorlaeufig: Update ${laufend}.00 von fortnite.gg)`; istVorlaeufig = true; }
      }
      if (!bild) log.push(`S${laufend}: die neue Insel gibt es noch nicht bei fortnite-api.com - bis dahin die Karte von heute`);
    }
    if (bild) {
      const id = eigenesId ?? `battle-royale-s${laufend}`;
      await fs.mkdir(ORDNER, { recursive: true });
      await fs.writeFile(path.join(ORDNER, `${id}.png`), bild);
      const karten = await liesJson<Kartenbild[]>(VERZEICHNIS, []);
      const eintrag: Kartenbild = { id, titel, datei: `${id}.png`, hochgeladen: jetzt, groesse: bild.length, ...(istVorlaeufig ? { vorlaeufig: true } : {}) };
      const i = karten.findIndex((k) => k.id === id);
      if (i >= 0) karten[i] = eintrag; else karten.push(eintrag);
      await fs.writeFile(VERZEICHNIS, JSON.stringify(karten, null, 2), 'utf8');
      inseln[brSchluessel(laufend)] = id;
      await fs.writeFile(INSELN, JSON.stringify(inseln, null, 2));
      log.push(`S${laufend}: Insel ${vorlaeufig ? 'ersetzt' : 'abgelegt'} (${titel})`);
    }
  }
  /*
   * Die Orte einfrieren: zeigt die Karte von heute die Insel der laufenden Saison (oder erster Lauf), sind es ihre - nachgefuehrt, solange sie
   * dazugehoert (Epic ergaenzt mitten in der Saison). Zeigt sie noch die Insel der vorigen, sind es deren, falls die noch fehlen.
   */
  if (heute) {
    if (vorige === undefined) await schreibOrte(laufend, heute);
    else if (heuteNeu && inseln[brSchluessel(laufend)] && !istVorlaeufig) {
      // fortnite-api.com hat das Bild schon neu, die Ortsliste aber noch die der alten Insel? Dann noch nicht - die neue kommt in einem spaeteren Lauf.
      const alteNamen = new Set((await liesOrte(vorige) ?? []).map((o) => o.name.toLowerCase()));
      const gleich = heute.orte.filter((o) => alteNamen.has(o.name.toLowerCase())).length;
      if (!alteNamen.size || gleich < heute.orte.length / 2) await schreibOrte(laufend, heute);
    }
    else if (heuteAlt && vorige !== undefined && !(await liesOrte(vorige))) await schreibOrte(vorige, heute);
  }

  // Turnierkarten ohne Bild: die Insel ihrer Saison (ohne Saison in der Kennung, z. B. Global Championship: die laufende).
  if (ersatzSeit('turnier-karten.json') !== null) return { inseln, log };
  const karten = await liesJson<TurnierKarte[]>(TURNIERKARTEN, []);
  const titelVon = new Map((await liesJson<Kartenbild[]>(VERZEICHNIS, [])).map((k) => [k.id, k.titel]));
  let geaendert = 0;
  for (const k of karten) {
    if (k.bildId) continue;
    const n = saisonVon(k.windowId) ?? saisonVon(k.eventId) ?? laufend;
    const id = inseln[brSchluessel(n)];
    if (!id) continue;
    // Nur Bild und Titel - "geaendert" bleibt, damit die Kartenautomatik die Karte weiter als unberuehrt erkennt.
    k.bildId = id; k.bildTitel = titelVon.get(id) ?? 'Battle Royale';
    geaendert++;
  }
  if (geaendert) {
    await fs.writeFile(TURNIERKARTEN, JSON.stringify(karten, null, 2), 'utf8');
    log.push(`${geaendert} Turnierkarten ohne Bild haben die Insel ihrer Saison bekommen`);
  }
  return { inseln, log };
}
