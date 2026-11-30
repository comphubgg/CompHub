import { NextResponse } from 'next/server';
import { istAdminAnfrage } from '@/lib/adminPruefung';
import { namensInfoHoechstens } from '@/lib/tierlistNamen';
import { liesEigene, schreibeEigene, schluesselVon, namensTeil, tierlistTrios, type TrioMitglied as Mitglied } from '@/lib/tierlistTrios';
import { tierlistStartVergessen } from '@/lib/tierlistStart';

/*
 * Die Trios der Tierlist - fuer alle Konten gemeinsam.
 *
 * Trios sind fuer 2027 als Hauptmodus angekuendigt. Der Betreiber
 * (29.9.2026): die Trios "vom Performance Cup als allererstes generiert ...
 * automatisch mit Flagge", "immer wieder updaten", und was er selbst
 * hinzufuegt, "speichert es die fuer immer und ueberall. Ausser ich loesche
 * sie dann manuell".
 *
 * Deshalb zwei Quellen:
 *
 *   - Automatisch: scripts/tierlist-trios.mjs rechnet im stuendlichen Lauf
 *     aus den Trio-Spieltagen, wer gerade mit wem spielt (je Spieler das
 *     juengste Trio, Flaggen ueber die Konto-Id), und legt das Ergebnis am
 *     Release ab. Wechselt ein Spieler sein Trio, steht beim naechsten Lauf
 *     das neue da.
 *   - Vom Admin angelegt: data/tierlist-trios.json in der Ablage. Bleibt,
 *     bis er es loescht.
 *
 * Was der Admin loescht, steht zusaetzlich in /api/tierlist-entfernt - so
 * verschwindet auch ein automatisches Trio ueberall, und kommt beim
 * naechsten Lauf nicht wieder.
 *
 *   GET                                   -> { trios: [...] }
 *   POST { spieler: [{name, land}] x3, region }   -> anlegen (nur Admin)
 *   DELETE ?schluessel=...                -> ein angelegtes loeschen (nur Admin)
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Lesen, Schreiben und die Auswahl der Trios stehen in lib/tierlistTrios (30.11.2026) - dieselbe Liste rechnet auch lib/tierlistStart.

export async function GET(request: Request) {
  const { trios, eigene, aktuell, stand } = await tierlistTrios();
  // ?info=1 (30.11.2026): Land, Anzeigename, Konto und Foto je Spieler gleich mit (lib/tierlistNamen) - die Tierlist braucht dann
  // keine eigene Nachfrage. Hoechstens 1,5 s; ohne kommt die Antwort wie vorher und die Seite fragt selbst nach.
  const mitInfo = new URL(request.url).searchParams.get('info') === '1';
  const info = mitInfo ? await namensInfoHoechstens(trios.flatMap((t) => t.spieler.map((m) => m.name)), 1500) : undefined;
  return NextResponse.json({
    success: true,
    trios,
    ...(info ? { info } : {}),
    eigene,
    aktuell,
    stand,
  }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  if (!await istAdminAnfrage(request)) {
    return NextResponse.json({ error: 'nur fuer den Admin' }, { status: 403 });
  }
  const koerper = await request.json().catch(() => ({}));
  const spieler: Mitglied[] = (Array.isArray(koerper.spieler) ? koerper.spieler : [])
    .map((s: Mitglied) => ({
      name: String(s?.name ?? '').trim(),
      ...(s?.land ? { land: String(s.land).trim().toUpperCase() } : {}),
    }))
    .filter((s: Mitglied) => s.name);
  if (spieler.length !== 3) {
    return NextResponse.json({ error: 'ein Trio braucht drei Namen' }, { status: 400 });
  }
  const schluessel = schluesselVon(spieler.map((s) => s.name));
  if (!schluessel || new Set(spieler.map((s) => namensTeil(s.name))).size < 3) {
    return NextResponse.json({ error: 'drei verschiedene Namen noetig' }, { status: 400 });
  }
  const liste = await liesEigene();
  if (!liste.some((t) => t.schluessel === schluessel)) {
    liste.push({
      schluessel,
      spieler,
      region: typeof koerper.region === 'string' ? koerper.region : undefined,
      quelle: 'admin',
      wann: new Date().toISOString(),
    });
    await schreibeEigene(liste);
    // Der Startstand der Tierlist (lib/tierlistStart) rechnet beim naechsten Abruf neu.
    tierlistStartVergessen();
  }
  return NextResponse.json({ success: true, schluessel, anzahl: liste.length });
}

export async function DELETE(request: Request) {
  if (!await istAdminAnfrage(request)) {
    return NextResponse.json({ error: 'nur fuer den Admin' }, { status: 403 });
  }
  const schluessel = new URL(request.url).searchParams.get('schluessel') ?? '';
  if (!schluessel) return NextResponse.json({ error: 'kein Schluessel' }, { status: 400 });
  const vorher = await liesEigene();
  const liste = vorher.filter((t) => t.schluessel !== schluessel);
  if (liste.length !== vorher.length) { await schreibeEigene(liste); tierlistStartVergessen(); }
  return NextResponse.json({ success: true, anzahl: liste.length });
}
