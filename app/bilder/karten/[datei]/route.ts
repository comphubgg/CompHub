import { GET as kartenBild } from '@/app/api/karten-bild/route';
import { vorschauAus } from '@/lib/kartenVorschau';

/* /bilder/karten/<id>.png - ein hochgeladenes Kartenbild, von Cloudflare zwischengespeichert (lib/bildAdressen). */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request, { params }: { params: Promise<{ datei: string }> }) {
  const datei = (await params).datei;
  // Das kleine Vorschaubild (lib/kartenVorschau): "<id>-vorschau.webp" aus "<id>.png".
  const vorschau = /^(.+)-vorschau\.webp$/.exec(datei);
  const id = (vorschau ? vorschau[1] : datei).replace(/\.png$/, '');
  // Ohne die Kopfzeilen der Anfrage: eine bedingte Anfrage (If-None-Match) bekaeme sonst die 304 des PNG.
  if (vorschau) return vorschauAus(await kartenBild(new Request(new URL(`/api/karten-bild?datei=1&id=${encodeURIComponent(id)}`, request.url))));
  return kartenBild(new Request(new URL(`/api/karten-bild?datei=1&id=${encodeURIComponent(id)}`, request.url), { headers: request.headers }));
}
