import { NextResponse } from 'next/server';
import { bilder } from '@/lib/epicCups';
import { zwischenspeichern } from '@/lib/zwischenspeicher';

import { fotoStand } from '@/lib/aktuelleFotos';
import { findeSpielerbild } from '@/lib/spielerbildFinden';
/*
 * Das Foto zu einem Namen.
 *
 * Wozu es das gibt: im Overlay traegt der Betreiber unter "Displayed name"
 * den Namen ein, unter dem er einen Spieler kennt - "Mrsavage" statt
 * "XSET ØØ8", "tjino" statt "hvk tjino 1ǃ". Das Foto kam trotzdem nicht,
 * weil es an der Konto-Id des Turniereintrags haengt und dort keines
 * hinterlegt war. Seine Erwartung dazu: "wenn ich den richtigen Namen
 * eingebe und es dazu ein Bild gibt, dann soll es auch geladen werden."
 *
 * Genau das macht diese Schnittstelle: sie sucht ausschliesslich ueber den
 * Namen und ist der zweite Anlauf, nachdem die Konto-Id nichts ergeben hat.
 * Sie erfindet nichts - gibt es keine passende Datei, kommt null zurueck.
 *
 *   GET ?name=Mrsavage   ->  { img: "/spielerbilder/mrsavage.jpg" }
 *   POST { namen: ["Mrsavage", "tjino", ...] }  ->  { bilder: { "Mrsavage": "/spielerbilder/mrsavage.jpg", "tjino": null } }   (hoechstens 200 Namen; fuer die Tierlist mit Fotos)
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Die Suche selbst steht in lib/spielerbildFinden - dieselbe nutzt die Tierlist-Auskunft (lib/tierlistNamen). */
const finde = findeSpielerbild;

async function holeRoh(request: Request) {
  const name = (new URL(request.url).searchParams.get('name') ?? '').trim();
  if (!name) return NextResponse.json({ img: null });
  return NextResponse.json({ img: finde(await bilder(), name, await fotoStand().catch(() => undefined)) });
}

/** Mehrere Namen auf einmal: die Tierlist mit Fotos fragt je Seite einmal, nicht je Kachel. */
export async function POST(request: Request) {
  const k = await request.json().catch(() => ({})) as { namen?: unknown };
  const namen = Array.isArray(k.namen) ? k.namen.filter((n): n is string => typeof n === 'string').map((n) => n.trim()).filter(Boolean).slice(0, 200) : [];
  if (!namen.length) return NextResponse.json({ bilder: {} });
  const [b, aktuell] = await Promise.all([bilder(), fotoStand().catch(() => undefined)]);
  const aus: Record<string, string | null> = {};
  for (const n of namen) aus[n] = finde(b, n, aktuell);
  return NextResponse.json({ bilder: aus }, { headers: { 'Cache-Control': 'private, max-age=300' } });
}

/** Fuer alle gleich - Vercels Zwischenspeicher beantwortet Wiederholungen (lib/zwischenspeicher). */
export async function GET(request: Request) {
  // Fuenf Minuten statt einer Stunde: ein neu freigegebenes Foto soll in Minuten ankommen (17.11.2026).
  return zwischenspeichern(await holeRoh(request), 300);
}
