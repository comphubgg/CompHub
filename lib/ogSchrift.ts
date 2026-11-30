import fs from 'node:fs/promises';
import path from 'node:path';
import type { ReactElement } from 'react';
import { ImageResponse } from 'next/og';
import { istAdminAnfrage } from '@/lib/adminPruefung';

/*
 * Schriften und Zeichnen fuer alle erzeugten Bilder (next/og): Linkvorschau, Rangliste, Awards, Posts, Plakate, Post-Ideen.
 *
 * 30.11.2026: Alle Bilder kamen bei Cloudflare als "502 Bad gateway" an. Ursache (live gemessen): im Standalone-Image fehlte die Zeichenbibliothek
 * von next/og (siehe next.config.ts). ImageResponse antwortet aber sofort mit 200 und zeichnet erst, waehrend die Antwort laeuft - der Fehler riss
 * darum die Verbindung ab, statt eine Fehlerseite zu liefern. Dasselbe waere passiert, wenn Google Fonts nicht antwortet: jede Schnittstelle holte
 * ihre Schriften bisher bei jedem ersten Aufruf von fonts.googleapis.com, und ohne Schrift bricht das Zeichnen ab ("No fonts are loaded").
 *
 * Jetzt liegen die Schriften im Projekt (public/fonts/og, SIL Open Font License - die Lizenztexte liegen daneben) und werden einmal je Prozess
 * gelesen. public/ kopiert Dockerfile.web ins Image; fuer die Server-Pakete anderer Hosts nimmt next.config.ts den Ordner ausdruecklich mit.
 * Gezeichnet wird vollstaendig, bevor die Antwort rausgeht: ein Fehler wird ein schnelles 500 mit kurzem Grund statt einer abgerissenen Verbindung.
 */

const DATEIEN: Record<string, string> = {
  'Anton|400': 'Anton-400.ttf',
  'Bricolage Grotesque|800': 'BricolageGrotesque-800.ttf',
  'Figtree|500': 'Figtree-500.ttf',
  'Figtree|600': 'Figtree-600.ttf',
  'Figtree|700': 'Figtree-700.ttf',
  'Figtree|800': 'Figtree-800.ttf',
};

const ORDNER = path.join(process.cwd(), 'public', 'fonts', 'og');
const geladen = new Map<string, Promise<ArrayBuffer | null>>();

/** Eine Schrift aus public/fonts/og (einmal je Prozess gelesen). null, wenn es sie nicht gibt - dann fehlt sie im Bild, ohne dass es abbricht. */
export function schrift(familie: string, gewicht: number): Promise<ArrayBuffer | null> {
  const k = `${familie}|${gewicht}`;
  let p = geladen.get(k);
  if (!p) {
    const datei = DATEIEN[k];
    p = datei
      ? fs.readFile(path.join(ORDNER, datei)).then(
        (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer,
        (e) => { console.error(`[og] Schrift ${datei} nicht lesbar:`, (e as Error).message); geladen.delete(k); return null; },
      )
      : Promise.resolve(null);
    if (!datei) console.error(`[og] Keine Schriftdatei fuer ${k}`);
    geladen.set(k, p);
  }
  return p;
}

type Optionen = ConstructorParameters<typeof ImageResponse>[1];

/** Laenger darf das Zeichnen nicht dauern (es kann fuer fremde Zeichen noch Schriften nachladen) - danach ein schnelles 500. */
const HOECHSTENS_MS = 20_000;

/**
 * Das Bild fertig zeichnen und erst dann antworten.
 *
 * ImageResponse zeichnet erst, waehrend die Antwort schon unterwegs ist; ein Fehler dabei reisst die Verbindung ab. Hier wird erst in einen
 * Puffer gezeichnet: gelingt es, eine normale PNG-Antwort mit den Kopfzeilen von ImageResponse (und denen aus den Optionen); sonst 500 mit kurzem
 * Grund - die Einzelheiten nur fuer den Admin.
 */
export async function bildAntwort(element: ReactElement, optionen: Optionen): Promise<Response> {
  const fonts = optionen?.fonts ?? [];
  if (!fonts.length) return fehler(new Error('no fonts available'));
  try {
    const roh = new ImageResponse(element, optionen);
    let uhr: ReturnType<typeof setTimeout> | undefined;
    const png = await Promise.race([
      roh.arrayBuffer(),
      new Promise<never>((_, weg) => { uhr = setTimeout(() => weg(new Error(`rendering took longer than ${HOECHSTENS_MS / 1000} s`)), HOECHSTENS_MS); }),
    ]).finally(() => clearTimeout(uhr));
    const kopf = new Headers(roh.headers);
    kopf.set('Content-Type', 'image/png');
    kopf.set('Content-Length', String(png.byteLength));
    return new Response(png, { status: roh.status, headers: kopf });
  } catch (e) {
    return fehler(e);
  }
}

async function fehler(e: unknown): Promise<Response> {
  console.error('[og] Bild nicht erzeugt:', e);
  const admin = await istAdminAnfrage().catch(() => false);
  const text = admin ? `Image could not be generated: ${(e as Error)?.message ?? String(e)}` : 'Image could not be generated.';
  return new Response(text, { status: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}
