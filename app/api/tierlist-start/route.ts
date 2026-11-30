import { istAdminAnfrage } from '@/lib/adminPruefung';
import { tierlistStart } from '@/lib/tierlistStart';

/*
 * Der Startstand der Tierlist in einer Antwort (30.11.2026) - Pool Solo und Duo, Trios, Entfernt-Liste und die Namensauskunft
 * (Land, Anzeigename, Konto, Foto) fuer genau diese Namen. Siehe lib/tierlistStart.ts.
 *
 *   GET              -> { ok, stand, zeit, solo, duo, trios, entfernt, info }   (ETag; If-None-Match -> 304)
 *   GET ?frisch=1    -> dasselbe, neu gerechnet (nur der Admin, nach einer Aenderung - fuer alle anderen wie GET)
 *
 * /tierlist bekommt den Stand schon mit der Seite; diese Route braucht sie nur, wenn er dort noch nicht fertig war, und
 * der Hub unter /v2.
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request: Request) {
  const frisch = new URL(request.url).searchParams.get('frisch') === '1' && await istAdminAnfrage(request);
  const f = await tierlistStart(frisch);
  if (!f) {
    return Response.json({ ok: false }, { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '5' } });
  }
  const kopf: Record<string, string> = {
    // Fuer alle gleich: der Browser nimmt ihn eine Minute ohne Nachfrage, danach fragt er mit dem ETag nach (meist 304).
    'Cache-Control': frisch ? 'no-store' : 'public, max-age=60, stale-while-revalidate=86400',
    ETag: f.etag,
  };
  const wenn = request.headers.get('if-none-match');
  if (!frisch && wenn && wenn.split(',').map((x) => x.trim().replace(/^W\//, '')).includes(f.etag)) {
    return new Response(null, { status: 304, headers: kopf });
  }
  return new Response(f.json, { headers: { ...kopf, 'Content-Type': 'application/json; charset=utf-8' } });
}
