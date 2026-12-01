import { NextResponse } from 'next/server';
import { istAdminAnfrage } from '@/lib/adminPruefung';
import { adminStand, eintragen, schalten, setzeAllgemein, testSenden } from '@/lib/twitchMatchId';

/*
 * Match-ID im Twitch-Chat - die Admin-Karte (app/admin/match-id-chat, lib/twitchMatchId). Nur Admins; ohne Anmeldung 403.
 *
 *   GET                                          Bot-Konto (verbunden als, Scopes ok), die Streamer mit Chat-Einstellungen, das Protokoll
 *   POST { aktion: 'eintragen', kanal, epic[], immer, aufAnfrage, modus }   anlegen oder aendern (gleicher Kanal = derselbe Eintrag)
 *   POST { aktion: 'schalten', id, an?, immer?, aufAnfrage?, modus?, fortsetzen?, loeschen? }
 *   POST { aktion: 'allgemein', aktiv?, erlaubt? } Hauptschalter (Bot active/paused) und "Allowed Twitch users" fuer !matchid
 *   POST { aktion: 'test', id }                  eine Probe-Nachricht in diesen Kanal
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const nie = { 'Cache-Control': 'no-store' };
const verboten = () => NextResponse.json({ ok: false, error: 'Admins only.' }, { status: 403, headers: nie });

export async function GET(request: Request) {
  if (!(await istAdminAnfrage(request))) return verboten();
  return NextResponse.json({ ok: true, ...(await adminStand()) }, { headers: nie });
}

export async function POST(request: Request) {
  if (!(await istAdminAnfrage(request))) return verboten();
  const b = await request.json().catch(() => ({})) as Record<string, unknown>;
  const text = (x: unknown, n: number) => String(x ?? '').trim().slice(0, n);
  try {
    if (b.aktion === 'eintragen') {
      const epic = (Array.isArray(b.epic) ? b.epic : String(b.epic ?? '').split(/[,\n]/)).map((x) => text(x, 60)).filter(Boolean).slice(0, 4);
      const r = await eintragen({
        id: text(b.id, 20) || undefined, kanal: text(b.kanal, 80), epic,
        immer: typeof b.immer === 'boolean' ? b.immer : undefined, aufAnfrage: typeof b.aufAnfrage === 'boolean' ? b.aufAnfrage : undefined,
        modus: text(b.modus, 10), quelle: text(b.quelle, 10), runden: text(b.runden, 10),
        regionen: Array.isArray(b.regionen) ? b.regionen.map((x) => text(x, 6)) : undefined,
      });
      if (!r.ok) return NextResponse.json({ ok: false, error: r.fehler }, { headers: nie });
    } else if (b.aktion === 'schalten') {
      await schalten(text(b.id, 20), {
        an: typeof b.an === 'boolean' ? b.an : undefined, immer: typeof b.immer === 'boolean' ? b.immer : undefined,
        aufAnfrage: typeof b.aufAnfrage === 'boolean' ? b.aufAnfrage : undefined, modus: text(b.modus, 10) || undefined,
        ankuendigung: typeof b.ankuendigung === 'boolean' ? b.ankuendigung : undefined, wer: text(b.wer, 10) || undefined,
        quelle: text(b.quelle, 10) || undefined, runden: text(b.runden, 10) || undefined,
        regionen: Array.isArray(b.regionen) ? b.regionen.map((x) => text(x, 6)) : undefined,
        fortsetzen: b.fortsetzen === true, loeschen: b.loeschen === true,
      });
    } else if (b.aktion === 'allgemein') {
      await setzeAllgemein({
        aktiv: typeof b.aktiv === 'boolean' ? b.aktiv : undefined,
        erlaubt: b.erlaubt === undefined ? undefined : (Array.isArray(b.erlaubt) ? b.erlaubt : String(b.erlaubt).split(/[,\s]+/)).map((x) => text(x, 30)),
        cupEin: b.cupEin === undefined ? undefined : (Array.isArray(b.cupEin) ? b.cupEin : String(b.cupEin).split(',')).map((x) => text(x, 40)),
        cupAus: b.cupAus === undefined ? undefined : (Array.isArray(b.cupAus) ? b.cupAus : String(b.cupAus).split(',')).map((x) => text(x, 40)),
      });
    } else if (b.aktion === 'test') {
      const r = await testSenden(text(b.id, 20));
      return NextResponse.json({ ok: r.ok, error: r.ok ? undefined : r.info, ...(await adminStand()) }, { headers: nie });
    } else {
      return NextResponse.json({ ok: false, error: 'Unknown action' }, { status: 400, headers: nie });
    }
    return NextResponse.json({ ok: true, ...(await adminStand()) }, { headers: nie });
  } catch (e) {
    // Status 200: der Lastverteiler haelt 5xx fuer einen Ausfall (siehe app/api/admin/tiktok).
    return NextResponse.json({ ok: false, error: `Not saved: ${(e as Error)?.message ?? e}` }, { headers: nie });
  }
}
