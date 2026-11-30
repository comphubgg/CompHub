import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import sharp from 'sharp';
import { speicher } from '@/lib/ablage';
import { istAdminAnfrage } from '@/lib/adminPruefung';

/*
 * Bilder fuer Nominierte ohne Spielerfoto (Orgs, Creator, Coaches, Manager ...) - aus dem Awards-Editor.
 *
 *   POST (Formular: datei)          nur Admin -> { ok, url }   als WebP (hoechstens 900 px hoch) im privaten Datenarchiv, Ordner awards-bilder/
 *   GET  ?datei=<name>.webp         das Bild ausliefern (oeffentlich - es steht ja auf der Seite)
 *
 * Der Name ist der Inhalts-Hash: ein neues Bild hat eine neue Adresse, deshalb darf es lange zwischengespeichert werden.
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const ORDNER = 'awards-bilder/';
const NAME = /^[a-f0-9]{16}\.webp$/;

export async function GET(request: Request) {
  const datei = new URL(request.url).searchParams.get('datei') ?? '';
  if (!NAME.test(datei)) return new NextResponse('Not found', { status: 404 });
  try {
    const roh = await speicher.lies(ORDNER + datei);
    if (!roh) return new NextResponse('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    return new NextResponse(new Uint8Array(roh), { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=86400' } });
  } catch {
    return NextResponse.json({ error: 'Storage is not answering right now.' }, { status: 424 });
  }
}

export async function POST(request: Request) {
  if (!await istAdminAnfrage()) return NextResponse.json({ ok: false, error: 'Only the admin.' }, { status: 403 });
  const form = await request.formData().catch(() => null);
  const datei = form?.get('datei');
  if (!(datei instanceof File)) return NextResponse.json({ ok: false, error: 'No image.' }, { status: 400 });
  if (datei.size > 15 * 1024 * 1024) return NextResponse.json({ ok: false, error: 'The image is larger than 15 MB.' }, { status: 413 });
  let bild: Buffer;
  try {
    bild = await sharp(Buffer.from(await datei.arrayBuffer())).rotate().resize({ height: 900, width: 900, fit: 'inside', withoutEnlargement: true }).webp({ quality: 84 }).toBuffer();
  } catch {
    return NextResponse.json({ ok: false, error: 'This file is not an image we can read.' }, { status: 400 });
  }
  const name = `${crypto.createHash('sha256').update(bild).digest('hex').slice(0, 16)}.webp`;
  try {
    await speicher.schreib(ORDNER + name, bild);
  } catch (e) {
    return NextResponse.json({ ok: false, error: `Not saved: ${(e as Error).message}` }, { status: 424 });
  }
  return NextResponse.json({ ok: true, url: `/api/awards/hochladen?datei=${name}` });
}
