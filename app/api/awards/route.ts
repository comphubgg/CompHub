import { NextResponse } from 'next/server';
import { istAdminAnfrage } from '@/lib/adminPruefung';
import { auszaehlen, liesAlleStimmen, liesAwards, phaseVon, schreibAwards, tagVon } from '@/lib/awards';

/*
 * Die Awards fuer den Editor (/admin/awards) - nur der Admin; fuer alle anderen gibt es diese Adresse nicht (404).
 *
 *   GET  -> { awards, phase, heute, zaehlung: { gesamt, verlauf (je Tag), tage, waehlerJeKategorie, stimmen, waehler } }
 *           Nur Zahlen - keine Waehler-Kennungen (die bleiben im Archiv).
 *   PUT  { awards, basis } -> gesaeubert gespeichert (lib/awards saeubern); basis = geaendert des geladenen Stands, sonst 409
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NEIN = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
const weg = () => NextResponse.json({ error: 'Not found' }, { status: 404, headers: NEIN });

export async function GET() {
  if (!await istAdminAnfrage()) return weg();
  try {
    const awards = await liesAwards();
    const zaehlung = auszaehlen(await liesAlleStimmen(awards));
    return NextResponse.json({ ok: true, awards, phase: phaseVon(awards), heute: tagVon(), zaehlung, waehler: zaehlung.waehler }, { headers: NEIN });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 424, headers: NEIN });
  }
}

export async function PUT(request: Request) {
  if (!await istAdminAnfrage()) return weg();
  const roh = await request.text();
  if (roh.length > 800_000) return NextResponse.json({ ok: false, error: 'Too large.' }, { status: 413, headers: NEIN });
  let k: { awards?: unknown; basis?: unknown };
  try { k = JSON.parse(roh); } catch { return NextResponse.json({ ok: false, error: 'Not JSON.' }, { status: 400, headers: NEIN }); }
  try {
    // Ein veralteter Editor-Tab darf neuere Aenderungen (anderer Tab, Datenpflege) nicht ueberschreiben.
    if (typeof k.basis === 'number') {
      const jetzt = await liesAwards();
      if (jetzt.geaendert && jetzt.geaendert !== k.basis) {
        return NextResponse.json({ ok: false, error: 'The awards were changed elsewhere since you opened the editor - press Reload (your unsaved edits are lost) and try again.' }, { status: 409, headers: NEIN });
      }
    }
    const awards = await schreibAwards(k.awards);
    return NextResponse.json({ ok: true, awards, phase: phaseVon(awards) }, { headers: NEIN });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 424, headers: NEIN });
  }
}
