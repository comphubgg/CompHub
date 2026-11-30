import { NextResponse } from 'next/server';
import { namensInfo } from '@/lib/tierlistNamen';
import { tierlistStartVergessen } from '@/lib/tierlistStart';

/*
 * Land, Anzeigename, Konto und Foto fuer genau die Namen, die die Tierlist zeigt (30.11.2026) - statt der ganzen
 * Verzeichnisse (/api/spieler-laender?namen=1 allein 10 MB). Siehe lib/tierlistNamen.ts.
 *
 *   POST { namen: ["Peterbot", "Pollo", ...], frisch?: true }  ->  { info: { "Peterbot": { l: "us", a?: "...", k?: "<epicId>", b?: "/spielerbilder/..." } } }
 *
 * frisch: nach einer Aenderung durch den Admin die Verzeichnisse neu lesen statt den Stand der letzten zehn Minuten zu nehmen.
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(request: Request) {
  const k = await request.json().catch(() => ({})) as { namen?: unknown; frisch?: unknown };
  const namen = Array.isArray(k.namen) ? k.namen.filter((n): n is string => typeof n === 'string') : [];
  if (!namen.length) return NextResponse.json({ info: {} });
  const info = await namensInfo(namen, k.frisch === true);
  // Nach einer Aenderung durch den Admin (frisch) auch den Startstand der Tierlist neu rechnen (lib/tierlistStart).
  if (k.frisch === true) tierlistStartVergessen();
  // Oeffentliche Daten, aber je Anfrage andere Namen - nichts fuer einen gemeinsamen Zwischenspeicher.
  return NextResponse.json({ info }, { headers: { 'Cache-Control': 'private, no-store' } });
}
