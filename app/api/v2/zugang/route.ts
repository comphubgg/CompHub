import { NextResponse } from 'next/server';
import { v2Urteil } from '@/lib/v2Zugang';

/*
 * Darf die angemeldete Person V2 oeffnen? Fuer den Eintrag "Switch to V2" in der Kopfzeile (app/components/V2Schalter) - nur ein Ja/Nein,
 * die eigentliche Pruefung macht app/v2 bei jeder Anfrage selbst.
 */
export const dynamic = 'force-dynamic';

export async function GET() {
  const darf = (await v2Urteil()) === 'ja';
  return NextResponse.json({ darf }, { headers: { 'Cache-Control': 'private, no-store', 'Netlify-CDN-Cache-Control': 'no-store' } });
}
