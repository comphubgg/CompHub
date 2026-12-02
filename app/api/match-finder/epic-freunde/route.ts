import { NextRequest, NextResponse } from 'next/server';
import { kontoAus, nachId } from '@/lib/konten';
import { istBetreiber, vipAus } from '@/lib/vipCookie';
import { rechteVon, zugangNach } from '@/lib/vipZugaenge';
import { eigeneFreunde, FRIST_MS } from '@/lib/epicEigeneFreunde';
import { finde } from '@/lib/matchFinder';
import { getToken, loeseNamenAuf } from '@/lib/epicCups';
import { epicNamen } from '@/lib/epicNamenVorrat';

/*
 * Reiter "My Epic friends" im Match-ID-Finder (Betreiber, 02.12.2026): die eigenen Epic-Freunde des angemeldeten Nutzers - je Freund, ob er gerade in
 * einem (Cup-)Match ist, mit Match-ID, soweit CompHub sie kennt.
 *
 * Fuer jeden Angemeldeten (CompHub-Konto oder Schluessel), der sein Epic-Konto ueber Epics offiziellen Login verbunden hat (epicVerifiziert). Die
 * Freundesliste kommt ausschliesslich aus Epics Freigabe mit seinem eigenen Token (lib/epicEigeneFreunde, nur im Speicher, 12 h) und geht nur an ihn.
 * Live-Status und Match-ID: dieselben Quellen wie bei den Favoriten (lib/matchFinder finde, leichte Fassung) - Cup-Bestenlisten (nach dem ersten
 * gewerteten Ereignis) und der Status der Freunde des Bot-Kontos "comphub.". Epic gibt keinen Online-Status ueber die Web-Schnittstelle heraus.
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

const nie = { 'Cache-Control': 'no-store' };
/** Hoechstens so viele Freunde je Abruf (Stellschraube) - Epics Freigabe nennt ohnehin nur Freunde, die CompHub ebenfalls verbunden haben. */
const HOECHSTENS = 200;

/** Wer fragt: angemeldet? Admin? Das bei Epic bestaetigte Konto (sonst null). */
async function fragender(req: NextRequest): Promise<{ angemeldet: boolean; admin: boolean; epicId: string | null; epicName: string }> {
  const kId = kontoAus(req.cookies.get('streamer_dashboard_konto')?.value);
  const k = kId ? await nachId(kId) : null;
  if (k && !k.gesperrt) {
    return { angemeldet: true, admin: k.rolle === 'admin', epicId: k.epicVerifiziert && k.epicId ? k.epicId : null, epicName: k.epicName ?? '' };
  }
  const wert = req.cookies.get('streamer_dashboard_auth')?.value;
  const name = vipAus(wert);
  if (!name) return { angemeldet: false, admin: false, epicId: null, epicName: '' };
  const z = await zugangNach(name);
  const r = rechteVon(z);
  if (!r.gueltig && !istBetreiber(wert)) return { angemeldet: false, admin: false, epicId: null, epicName: '' };
  return { angemeldet: true, admin: r.rolle === 'admin' || istBetreiber(wert), epicId: z?.epicVerifiziert && z.epicId ? z.epicId : null, epicName: z?.epicName ?? '' };
}

export async function GET(req: NextRequest) {
  const ich = await fragender(req);
  if (!ich.angemeldet) return NextResponse.json({ ok: false, angemeldet: false, error: 'Sign in first.' }, { status: 401, headers: nie });
  if (!ich.epicId) return NextResponse.json({ ok: true, angemeldet: true, verbunden: false }, { headers: nie });
  const basis = { ok: true, angemeldet: true, verbunden: true, epicName: ich.epicName, jetzt: Date.now() };
  const e = eigeneFreunde(ich.epicId);
  // Die Pruefzeile (Pfad + HTTP-Status der Epic-Abrufe, keine Daten) nur fuer den Admin.
  const pruefung = ich.admin && e ? e.pruefung : undefined;
  if (!e) return NextResponse.json({ ...basis, geladen: false }, { headers: nie });
  if (!e.ids) return NextResponse.json({ ...basis, geladen: true, abgelehnt: true, pruefung }, { headers: nie });
  const ids = e.ids.slice(0, HOECHSTENS);
  const gueltigBis = e.stand + FRIST_MS;
  if (!ids.length) return NextResponse.json({ ...basis, geladen: true, stand: e.stand, gueltigBis, gesamt: 0, freunde: [], cupsLive: 0, pruefung }, { headers: nie });
  try {
    const fehlend = ids.filter((id) => !e.namen[id]);
    const [r, namen] = await Promise.all([
      finde(ids, false, {}, true),
      fehlend.length
        ? getToken().then(({ token }) => loeseNamenAuf(fehlend, token)).catch(async () => {
          const v = await epicNamen();
          return Object.fromEntries(fehlend.map((id) => [id, v[id] ?? '']));
        })
        : Promise.resolve({} as Record<string, string>),
    ]);
    const freunde = ids.map((id) => {
      const s = r.spieler[id];
      return {
        id, name: e.namen[id] || namen[id] || id.slice(0, 8),
        live: s?.live ?? null, verlauf: (r.verlauf[id] ?? []).slice(0, 10),
        // Mit dem Bot-Konto befreundet: dann kommt die Match-ID schon vor dem ersten Kill.
        botFreund: !!(s as { freund?: boolean } | undefined)?.freund,
      };
    });
    freunde.sort((a, b) => Number(!!b.live) - Number(!!a.live) || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    return NextResponse.json({
      ...basis, geladen: true, stand: e.stand, gueltigBis, gesamt: e.ids.length, freunde,
      cupsLive: r.cups.filter((c) => c.live).length, pruefung,
    }, { headers: nie });
  } catch {
    // Kein 5xx (Lastverteiler).
    return NextResponse.json({ ok: false, error: 'Epic is not responding right now.' }, { status: 424, headers: nie });
  }
}
