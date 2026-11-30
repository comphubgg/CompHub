import { NextResponse } from 'next/server';
import { istAdminAnfrage } from '@/lib/adminPruefung';
import { cupVorschauDaten, cupVorschauAendern } from '@/lib/cupVorschau';

/*
 * Die Cup-Tag-Vorschau des Admins (/admin/juanito/cup, lib/cupVorschau) - nur Admin, serverseitig geprueft. Aendert nur den Vorschau-Stand.
 *
 *   GET                                   alle Daten (Beispiel-Lobby, Drop Map, Schloss)
 *   POST { was: 'sperren', gesperrt }     Karte sperren / entsperren
 *   POST { was: 'setzen', schluessel, x, y }   ein Team auf eine andere Stelle (Prozent des Kartenbilds)
 *   POST { was: 'zuruecksetzen', schluessel? } ein Team (oder alles) zurueck auf die Landung
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const privat = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' };

export async function GET() {
  if (!await istAdminAnfrage()) return NextResponse.json({ ok: false, text: 'not allowed' }, { status: 403, headers: privat });
  const daten = await cupVorschauDaten();
  return NextResponse.json(daten ? { ok: true, daten } : { ok: false, text: 'The example lobby (demo creator session) is missing.' }, { headers: privat });
}

export async function POST(request: Request) {
  if (!await istAdminAnfrage()) return NextResponse.json({ ok: false, text: 'not allowed' }, { status: 403, headers: privat });
  const k = await request.json().catch(() => ({})) as Record<string, unknown>;
  try {
    const r = await cupVorschauAendern(k);
    const daten = await cupVorschauDaten();
    return NextResponse.json({ ...r, daten }, { headers: privat });
  } catch (e) {
    return NextResponse.json({ ok: false, text: (e as Error).message }, { status: 500, headers: privat });
  }
}
