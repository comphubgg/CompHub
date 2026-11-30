import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { istAdminAnfrage } from '@/lib/adminPruefung';

/*
 * Videos fuer die Awards (Betreiber, 30.11.2026: "Play of the Year braucht mehr Clips - ich will sie im Admin hochladen koennen").
 * Videos liegen nie im Git und nie im Datenarchiv, sondern im Release "medien" des Projekts (ausgeliefert ueber /media/<datei>, lib/hiwMedien).
 *
 *   POST Formular { datei }          nur Admin: das Video (mp4/webm/mov, hoechstens 200 MB) direkt an den Release -> { ok, url }
 *   POST JSON { drive, name? }       nur Admin: ein oeffentlicher Google-Drive-Link - der Ablauf awards-medien.yml holt das Video, wandelt es
 *                                    auf 720p um und legt Video und Vorschaubild ab (ein paar Minuten) -> { ok, url, poster, spaeter: true }
 *
 * Braucht GITHUB_TOKEN auf dem Server (wie die anderen Ablaeufe aus dem Admin).
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;

const REPO = process.env.COMPHUB_GITHUB_REPO || 'comphubgg/CompHub';
const kopf = () => ({ 'User-Agent': 'comphub-awards', Accept: 'application/vnd.github+json', Authorization: `Bearer ${(process.env.GITHUB_TOKEN || '').trim()}` });
const nein = (fehler: string, status = 400) => NextResponse.json({ ok: false, error: fehler }, { status });

export async function POST(request: Request) {
  if (!await istAdminAnfrage()) return nein('Only the admin.', 403);
  if (!(process.env.GITHUB_TOKEN || '').trim()) return nein('GITHUB_TOKEN is missing on the server - add the clip as a link instead.', 424);
  const art = request.headers.get('content-type') ?? '';

  // Google-Drive-Link: den Ablauf starten
  if (art.includes('application/json')) {
    const j = await request.json().catch(() => null) as { drive?: unknown; name?: unknown } | null;
    const drive = String(j?.drive ?? '').trim();
    const id = /(?:\/d\/|id=)([A-Za-z0-9_-]{10,})/.exec(drive)?.[1] ?? (/^[A-Za-z0-9_-]{10,}$/.test(drive) ? drive : '');
    if (!id) return nein('That is not a Google Drive file link.');
    const name = (String(j?.name ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'clip') + '-' + crypto.createHash('sha256').update(id).digest('hex').slice(0, 6);
    const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/awards-medien.yml/dispatches`, {
      method: 'POST', headers: { ...kopf(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ ref: 'main', inputs: { drive: id, name } }), signal: AbortSignal.timeout(20_000),
    }).catch(() => null);
    if (!r || r.status !== 204) return nein(`GitHub did not start the conversion (${r?.status ?? 'no answer'}).`, 424);
    return NextResponse.json({ ok: true, spaeter: true, url: `/media/awards-clip-${name}.mp4`, poster: `/media/awards-clip-${name}.jpg` });
  }

  // Datei: direkt an den Release
  const form = await request.formData().catch(() => null);
  const datei = form?.get('datei');
  if (!(datei instanceof File)) return nein('No video.');
  if (datei.size > 200 * 1024 * 1024) return nein('The video is larger than 200 MB - use a Google Drive link instead (it gets converted to 720p).', 413);
  const endung = /\.(mp4|m4v|mov|webm)$/i.exec(datei.name)?.[1]?.toLowerCase();
  if (!endung) return nein('Only mp4, mov or webm.');
  const daten = Buffer.from(await datei.arrayBuffer());
  // Nur mp4 spielt ueberall; mov/webm werden als mp4-Name abgelegt nur, wenn es wirklich mp4 ist - sonst mit eigener Endung nicht ausgeliefert.
  if (endung !== 'mp4' && endung !== 'm4v' && endung !== 'mov') return nein('Please upload an mp4 (or use a Google Drive link - it gets converted).');
  const name = `awards-clip-${crypto.createHash('sha256').update(daten).digest('hex').slice(0, 12)}.mp4`;
  try {
    const rel = await fetch(`https://api.github.com/repos/${REPO}/releases/tags/medien`, { headers: kopf(), cache: 'no-store', signal: AbortSignal.timeout(20_000) });
    if (!rel.ok) return nein(`Release not reachable (${rel.status}).`, 424);
    const { id, assets } = await rel.json() as { id: number; assets?: Array<{ name: string }> };
    if (!(assets ?? []).some((a) => a.name === name)) {
      const up = await fetch(`https://uploads.github.com/repos/${REPO}/releases/${id}/assets?name=${encodeURIComponent(name)}`, {
        method: 'POST', headers: { ...kopf(), 'Content-Type': 'video/mp4', 'Content-Length': String(daten.length) }, body: daten, signal: AbortSignal.timeout(280_000),
      });
      if (!up.ok) return nein(`Upload to GitHub failed (${up.status}) - use a Google Drive link instead.`, 424);
    }
    return NextResponse.json({ ok: true, url: `/media/${name}` });
  } catch {
    return nein('Upload to GitHub failed - use a Google Drive link instead.', 424);
  }
}
