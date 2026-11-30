import { NextResponse } from 'next/server';
import { istAdminAnfrage } from '@/lib/adminPruefung';
import { alleCreators, creatorAnlegen, creatorLoeschen, sessionsVon, preisEntfernen } from '@/lib/creator';
import { alleKonten } from '@/lib/konten';

/*
 * Creator-Seiten (lib/creator) - die Verwaltung fuer den Admin (/admin/creators).
 *
 *   GET                       -> alle Creator mit den Konten, die sie pflegen duerfen
 *   POST { slug, name, ... }  -> einen Creator anlegen (standardmaessig nicht gelistet)
 *   DELETE ?slug=             -> Profil entfernen (die Sessions bleiben in der Ablage liegen)
 *   POST { was: 'preis-weg', slug, session, id } -> einen Preis eines Creators entfernen (Text und Bild sind oeffentlich - der Admin raeumt auf)
 * Die Rechte vergibt /api/admin/konten (aktion: 'creator').
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const nie = { 'Cache-Control': 'no-store' };

export async function GET() {
  if (!await istAdminAnfrage()) return NextResponse.json({ fehler: 'nicht erlaubt' }, { status: 403, headers: nie });
  const [creators, konten] = await Promise.all([alleCreators(), alleKonten().catch(() => [])]);
  return NextResponse.json({
    ok: true,
    creators: await Promise.all(creators.map(async (c) => ({
      ...c, konten: konten.filter((k) => k.creator === c.slug).map((k) => ({ id: k.id, name: k.name })),
      preise: (await sessionsVon(c.slug).catch(() => [])).flatMap((s) => (s.preise ?? []).map((p) => ({ ...p, session: s.id, sessionName: s.name }))),
    }))),
  }, { headers: nie });
}

export async function POST(request: Request) {
  if (!await istAdminAnfrage()) return NextResponse.json({ fehler: 'nicht erlaubt' }, { status: 403, headers: nie });
  const e = await request.json().catch(() => ({})) as Record<string, unknown>;
  if (e.was === 'preis-weg') {
    const ok = await preisEntfernen(String(e.slug ?? ''), String(e.session ?? ''), String(e.id ?? ''));
    return NextResponse.json({ ok }, { status: ok ? 200 : 404, headers: nie });
  }
  const r = await creatorAnlegen(e);
  return NextResponse.json(r, { status: r.ok ? 200 : 400, headers: nie });
}

export async function DELETE(request: Request) {
  if (!await istAdminAnfrage()) return NextResponse.json({ fehler: 'nicht erlaubt' }, { status: 403, headers: nie });
  const slug = (new URL(request.url).searchParams.get('slug') ?? '').toLowerCase();
  const ok = await creatorLoeschen(slug);
  return NextResponse.json({ ok }, { status: ok ? 200 : 404, headers: nie });
}
