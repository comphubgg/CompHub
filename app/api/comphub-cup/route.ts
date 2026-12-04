import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { kontoAus, nachId } from '@/lib/konten';
import { istAdminAnfrage } from '@/lib/adminPruefung';
import { cupAuskunft, cupAnmelden, cupAbstimmen, cupZurueckziehen, cupHand, cupFreundErneut, cupDropSetzen } from '@/lib/comphubCup';
import { bereichOffenFuer } from '@/lib/sektionen-server';

/*
 * COMPHUB CUP #1 (/cup) - lib/comphubCup.ts.
 *
 *   GET                                         -> Zaehler, Stand, die eigene Anmeldung (Admin: die ganze Liste)
 *   POST { was: 'anmelden', mitspieler, bedingungen } -> anmelden oder Mitspieler aendern (Konto + bestaetigtes Epic-Konto)
 *   POST { was: 'stimme', modus }               -> abstimmen / Stimme aendern
 *   POST { was: 'zurueckziehen' }               -> abmelden
 *   POST { was: 'hand', runter? }               -> Cup-Tag: Hand heben/senken (nur ausgewaehlte Spieler, lib/cupLobby.mjs)
 *   POST { was: 'drop', form }                 -> Cup-Tag: die Stelle des eigenen Teams auf der Drop Map (null: frei geben)
 *   POST { was: 'freund-erneut' }               -> "Send again": der zugeteilte Lobby-Bot schickt die Freundschaftsanfrage neu
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/*
 * Steht der Bereich "cup" unter Admin -> Sections nicht auf Online (Betreiber, 4.12.2026: Cup vorerst offline), antwortet
 * die Schnittstelle nur dem Admin - wie die Seite /cup selbst. Gespeichertes bleibt unberuehrt.
 */
const ZU = () => NextResponse.json({ ok: false, offline: true, fehler: 'The CompHub Cup is not available right now.' },
  { status: 404, headers: { 'Cache-Control': 'no-store' } });

async function ich() {
  const id = kontoAus((await cookies()).get('streamer_dashboard_konto')?.value);
  const k = id ? await nachId(id) : null;
  return k && !k.gesperrt ? k : null;
}

export async function GET() {
  if (!await bereichOffenFuer('cup')) return ZU();
  const [k, admin] = await Promise.all([ich(), istAdminAnfrage()]);
  return NextResponse.json(await cupAuskunft(k, admin), { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  if (!await bereichOffenFuer('cup')) return ZU();
  const k = await ich();
  if (!k) return NextResponse.json({ ok: false, fehler: 'Please sign in to your CompHub account first.' }, { status: 401 });
  const koerper = await request.json().catch(() => ({})) as Record<string, unknown>;
  const was = String(koerper.was ?? '');
  const r = was === 'anmelden' ? await cupAnmelden(k, { mitspieler: koerper.mitspieler, bedingungen: koerper.bedingungen })
    : was === 'stimme' ? await cupAbstimmen(k, String(koerper.modus ?? ''))
      : was === 'zurueckziehen' ? await cupZurueckziehen(k)
        : was === 'hand' ? await cupHand(k.id, { runter: koerper.runter === true, quelle: 'seite' })
          : was === 'freund-erneut' ? await cupFreundErneut(k)
            : was === 'drop' ? await cupDropSetzen(k, typeof koerper.form === 'string' && koerper.form ? koerper.form : null)
          : { ok: false, fehler: 'Unknown action.' };
  return NextResponse.json({ ...r, stand: await cupAuskunft(k, await istAdminAnfrage()) }, { status: r.ok ? 200 : 400 });
}
