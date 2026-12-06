import sharp from 'sharp';

/*
 * Ein kleines Vorschaubild einer Karte (Betreiber, 6.12.2026: "es braucht mir zu lange, bis ich die Map bekomme" - beim Laden stand eine Minute lang
 * nur das blaue Quadrat mit den Formen). Die Inselbilder sind PNG mit 2048 x 2048 Punkten, rund 3,5 MB. Das Vorschaubild (768 Punkte, WebP, rund
 * 80 KB) liegt unter dem scharfen Bild und ist sofort da; das PNG legt sich darueber, sobald es geladen ist. Das PNG selbst bleibt unveraendert -
 * ein verlustbehaftetes WebP als Hauptbild verschob am 16.11.2026 die Insel-Erkennung (app/api/maps-bild).
 *
 * Adresse: dieselbe wie das PNG, nur "-vorschau.webp" statt ".png" (app/bilder/[datei], app/bilder/karten/[datei]; app/globals-solos/Bausteine kartenVorschau).
 */
export const VORSCHAU_BREITE = 768;

export async function vorschauAus(png: Response): Promise<Response> {
  if (!png.ok) return png;
  try {
    const daten = Buffer.from(await png.arrayBuffer());
    const klein = await sharp(daten).resize({ width: VORSCHAU_BREITE, height: VORSCHAU_BREITE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 70 }).toBuffer();
    return new Response(new Uint8Array(klein), {
      headers: {
        'Content-Type': 'image/webp',
        'Cache-Control': png.headers.get('Cache-Control') ?? 'public, max-age=3600',
        'CDN-Cache-Control': png.headers.get('CDN-Cache-Control') ?? 'public, max-age=3600',
      },
    });
  } catch {
    return new Response('not found', { status: 404, headers: { 'Cache-Control': 'public, max-age=60' } });
  }
}
