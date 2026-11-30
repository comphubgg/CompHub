import { NextResponse } from 'next/server';
import { istAdminAnfrage } from '@/lib/adminPruefung';
import { awardsOeffentlich } from '@/lib/awardsStart';
import { enthuellt, liesAwards, naechsterSchritt, phaseVon } from '@/lib/awards';

/*
 * Kurzauskunft fuer das Banner auf der Startseite (app/components/AwardsBanner): laeuft die Abstimmung, bis wann, wie viele Kategorien.
 * Nur Oeffentliches - keine Zahlen, keine Entwuerfe. Vor dem Start (lib/awardsStart) nur fuer den Admin (als Vorschau), sonst { aktiv: false }.
 *
 *   GET -> { aktiv, vorschau, phase, start, ende, kategorien, naechster: { ziel, was }, enthuellt: [{ id, name }] }
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const offen = awardsOeffentlich();
  const admin = offen ? false : await istAdminAnfrage();
  const kopf = { 'Cache-Control': offen ? 'public, max-age=60, s-maxage=60' : 'private, no-store' };
  if (!offen && !admin) return NextResponse.json({ aktiv: false }, { headers: kopf });
  try {
    const a = await liesAwards();
    const phase = phaseVon(a);
    const mitNominierten = a.kategorien.filter((k) => k.nominierte.some((n) => !n.entwurf)).length;
    const aktiv = (phase === 'abstimmung' || phase === 'auswertung' || (admin && phase === 'vorher')) && (mitNominierten > 0 || admin);
    return NextResponse.json({
      aktiv, vorschau: !offen, phase,
      start: a.phasen.abstimmung.start, ende: a.phasen.abstimmung.ende,
      kategorien: mitNominierten || a.kategorien.length,
      naechster: naechsterSchritt(a),
      enthuellt: a.kategorien.filter((k) => enthuellt(a, k)).map((k) => ({ id: k.id, name: k.name })),
    }, { headers: kopf });
  } catch {
    return NextResponse.json({ aktiv: false }, { headers: { 'Cache-Control': 'no-store' } });
  }
}
