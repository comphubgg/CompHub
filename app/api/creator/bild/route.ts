import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { speicher } from '@/lib/ablage';
import { kontoAus, nachId } from '@/lib/konten';
import { istAdminAnfrage } from '@/lib/adminPruefung';
import { creatorNach, darfCreator } from '@/lib/creator';

/*
 * Bilder der Creator-Preise (Betreiber, 30.11.2026): der Creator laedt je Preis ein eigenes Bild hoch - wie die Org-Logos (app/api/orgs/logo) in den
 * Objektspeicher (lib/ablage), nie als fremde Adresse. Nur PNG, JPEG, WebP oder GIF (erkannt am Inhalt, nicht am Namen - kein SVG, kein HTML),
 * hoechstens 5 MB; auf dem Server neu kodiert als WebP (hoechstens 512 px, ohne Metadaten).
 *
 *   POST (Formular: datei, slug)  -> { ok, bild: "/api/creator/bild?datei=creator-preise/<slug>-<zufall>.webp" }   nur Creator/Admin
 *   GET ?datei=creator-preise/…   -> das Bild
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MUSTER = /^creator-preise\/[a-z0-9-]+\.webp$/;
const MAX = 5 * 1024 * 1024;
const FORMATE = new Set(['png', 'jpeg', 'webp', 'gif']);

export async function GET(request: Request) {
  const datei = new URL(request.url).searchParams.get('datei') ?? '';
  if (!MUSTER.test(datei)) return NextResponse.json({ fehler: 'unknown image' }, { status: 404 });
  const roh = await speicher.lies(datei).catch(() => null);
  if (!roh) return NextResponse.json({ fehler: 'unknown image' }, { status: 404 });
  return new NextResponse(new Uint8Array(roh), {
    headers: {
      'Content-Type': 'image/webp',
      // Jede Fassung hat ihren eigenen Namen; nosniff, damit nichts anderes als ein Bild daraus wird.
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const slug = String(form?.get('slug') ?? '').toLowerCase();
  const id = kontoAus((await cookies()).get('streamer_dashboard_konto')?.value);
  const k = id ? await nachId(id) : null;
  if (!(await creatorNach(slug)) || !darfCreator(k, slug, await istAdminAnfrage())) {
    return NextResponse.json({ ok: false, fehler: 'This account cannot manage this creator page.' }, { status: 403 });
  }
  const datei = form?.get('datei');
  if (!(datei instanceof File) || !datei.size) return NextResponse.json({ ok: false, fehler: 'No image received.' }, { status: 400 });
  if (datei.size > MAX) return NextResponse.json({ ok: false, fehler: 'The image is larger than 5 MB.' }, { status: 413 });
  const roh = Buffer.from(await datei.arrayBuffer());
  let bild: Buffer;
  try {
    const info = await sharp(roh).metadata();
    if (!info.format || !FORMATE.has(info.format)) return NextResponse.json({ ok: false, fehler: 'Only PNG, JPG, WebP or GIF images.' }, { status: 415 });
    bild = await sharp(roh, { animated: false }).rotate().resize(512, 512, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  } catch {
    return NextResponse.json({ ok: false, fehler: 'This file is not an image that can be read (PNG, JPG, WebP, GIF).' }, { status: 400 });
  }
  const name = `creator-preise/${slug}-${crypto.randomBytes(5).toString('hex')}.webp`;
  try { await speicher.schreib(name, bild); } catch (e) {
    return NextResponse.json({ ok: false, fehler: `Not saved: ${(e as Error).message}` }, { status: 424 });
  }
  return NextResponse.json({ ok: true, bild: `/api/creator/bild?datei=${name}` });
}
