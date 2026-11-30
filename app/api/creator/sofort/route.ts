import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { kontoAus, nachId } from '@/lib/konten';
import { istAdminAnfrage } from '@/lib/adminPruefung';
import { darfCreator, sessionsVon } from '@/lib/creator';
import { sofortAuskunft } from '@/lib/creatorSofort';

/*
 * Sofort-Analyse einer Creator-Session (lib/creatorSofort): die erkannten Spiele mit Match-ID und Stand der Auswertung.
 *   GET ?slug=&session=   -> { ok, an, import, aktiv, spiele: [{ nr, matchId, start, ende, status, fertigNachSek, ... }] }
 * Oeffentlich nur sichere Spiele (zwei angemeldete Spieler im selben Spiel oder ein Server-Replay dazu); Host und Admin sehen auch Verworfenes mit Grund.
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const nie = { 'Cache-Control': 'no-store' };

export async function GET(request: Request) {
  const p = new URL(request.url).searchParams;
  const slug = (p.get('slug') ?? '').trim().toLowerCase();
  const id = p.get('session') ?? '';
  if (!/^[a-z0-9-]{3,32}$/.test(slug) || !/^[a-z0-9]{7}$/.test(id)) return NextResponse.json({ ok: false, fehler: 'Unknown session.' }, { status: 404, headers: nie });
  const s = (await sessionsVon(slug).catch(() => [])).find((x) => x.id === id);
  if (!s) return NextResponse.json({ ok: false, fehler: 'Unknown session.' }, { status: 404, headers: nie });
  const kid = kontoAus((await cookies()).get('streamer_dashboard_konto')?.value);
  const k = kid ? await nachId(kid) : null;
  const verwalter = darfCreator(k && !k.gesperrt ? k : null, slug, await istAdminAnfrage());
  if (s.demo) return NextResponse.json({ ok: true, an: false, import: false, aktiv: false, spiele: [] }, { headers: nie });
  return NextResponse.json({ ok: true, ...(await sofortAuskunft(slug, s, verwalter)) }, { headers: nie });
}
