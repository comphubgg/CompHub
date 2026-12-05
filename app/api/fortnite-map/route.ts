import { NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import path from 'path';
import { fortniteKarte } from '@/lib/bildAdressen';
import { brRahmen } from '@/lib/zonenKarte';

// Aktuelles Fortnite-Kartenbild samt Ortsnamen - von fortnite-api.com,
// kostenlos und ohne Schluessel. Dadurch muss kein PNG mehr von Hand
// eingepflegt werden: nach einem Karten-Update stimmt das Bild von selbst.
//
// Die Quelle braucht nach einem Season-Start allerdings ein paar Tage, bis
// das neue Bild dort liegt. Damit man das sieht statt zu raten, reichen wir
// das Aenderungsdatum des Bildes als "Stand" mit durch.
//
//   /api/fortnite-map             -> Infos, Bild-URLs, Stand und alle Orte
//   /api/fortnite-map?bild=poi    -> das Bild selbst, mit Ortsnamen
//   /api/fortnite-map?bild=leer   -> das Bild ohne Ortsnamen
//   /api/fortnite-map?frisch=1    -> Zwischenspeicher uebergehen
//   /api/fortnite-map?saison=43   -> nur die Orte der Insel von Season 43 (eingefroren von lib/saisonKarte, kartenbilder/orte-s43.json) -
//                                    damit ein altes Replay nach dem Season-Wechsel nicht die Ortsnamen der neuen Insel zeigt

interface MapAntwort {
  status: number;
  data: {
    images: { blank: string; pois: string };
    pois: Array<{ id: string; name: string; location: { x: number; y: number; z: number } }>;
  };
}

interface Karte {
  daten: MapAntwort['data'];
  stand: string | null;   // wann das Bild zuletzt geaendert wurde
  bis: number;
}

let cache: Karte | null = null;

/** Die neueste Kartenversion von fortnite.gg als PNG (halbe Stunde gemerkt) - oder null, wenn es keine gibt. */
let ggMerker: { patch: string; png: Buffer; bis: number } | null = null;
async function neuesteKartePng(frisch: boolean): Promise<{ patch: string; png: Buffer } | null> {
  try {
    const { neuesteKarte, kartenUpdateBild } = await import('@/lib/kartenUpdates');
    const neu = await neuesteKarte();
    if (!neu) return null;
    if (!frisch && ggMerker && ggMerker.patch === neu.patch && Date.now() < ggMerker.bis) return ggMerker;
    const r = await fetch(kartenUpdateBild(neu.img), { cache: 'no-store', signal: AbortSignal.timeout(30_000), headers: { 'User-Agent': 'Mozilla/5.0 CompHub' } });
    if (!r.ok) return null;
    const sharp = (await import('sharp')).default;
    const png = await sharp(Buffer.from(await r.arrayBuffer())).png().toBuffer();
    ggMerker = { patch: neu.patch, png, bis: Date.now() + HALTBAR };
    return ggMerker;
  } catch { return null; }
}

// Eine halbe Stunde. Kurz genug, dass ein neues Kartenbild am Season-Start
// zeitnah durchkommt, lang genug um die Quelle nicht zu belasten.
const HALTBAR = 30 * 60_000;

async function holeKarte(frisch: boolean): Promise<Karte> {
  if (!frisch && cache && Date.now() < cache.bis) return cache;

  const res = await fetch('https://fortnite-api.com/v1/map', { cache: 'no-store' });
  if (!res.ok) throw new Error(`Kartendienst antwortet mit ${res.status}`);
  const j = await res.json() as MapAntwort;

  // Kopfzeile des Bildes lesen, ohne das Bild zu laden.
  let stand: string | null = null;
  try {
    const kopf = await fetch(j.data.images.pois, { method: 'HEAD', cache: 'no-store' });
    stand = kopf.headers.get('last-modified');
  } catch { /* Stand ist ein Extra, kein Muss */ }

  cache = { daten: j.data, stand, bis: Date.now() + HALTBAR };
  return cache;
}

/*
 * Die Orte der Insel einer Saison. Eingefroren: genau die. Nicht eingefroren und die Saison ist aelter als die neueste abgelegte Insel: keine
 * (lieber ohne Namen als mit denen einer anderen Insel). Sonst - die laufende Saison, noch nicht eingefroren - die Orte von heute.
 */
async function saisonOrte(saison: number): Promise<NextResponse | null> {
  const { liesJson } = await import('@/lib/ablage');
  const fest = await liesJson<{ orte?: Array<{ id: string; name: string; x: number; y: number }>; stand?: string | null } | null>(`kartenbilder/orte-s${saison}.json`, null).catch(() => null);
  const rahmen = brRahmen(`S${saison}_`);
  const mitProzent = (orte: Array<{ id: string; name: string; x: number; y: number }>) => orte
    .map((o) => ({ ...o, links: ((o.x - rahmen.x0) / rahmen.spanne) * 100, oben: ((o.y - rahmen.y0) / rahmen.spanne) * 100 }))
    .filter((o, i, alle) => alle.findIndex((x) => x.name === o.name) === i)
    .sort((a, b) => a.name.localeCompare(b.name));
  const kopf = { 'Cache-Control': 'public, max-age=600', 'CDN-Cache-Control': 'public, max-age=3600' };
  if (fest?.orte?.length) return NextResponse.json({ saison, stand: fest.stand ?? null, eingefroren: true, orte: mitProzent(fest.orte), anzahlOrte: fest.orte.length }, { headers: kopf });
  const inseln = await liesJson<Record<string, string>>('insel-bilder.json', {}).catch(() => ({} as Record<string, string>));
  const neueste = Math.max(0, ...Object.keys(inseln).map((k) => Number(/^BR:S(\d+)$/.exec(k)?.[1] ?? 0)));
  if (saison < neueste) return NextResponse.json({ saison, eingefroren: false, orte: [], anzahlOrte: 0 }, { headers: kopf });
  return null;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const bild = searchParams.get('bild');
  const frisch = searchParams.get('frisch') === '1';
  const saison = Number(searchParams.get('saison'));
  if (!bild && Number.isInteger(saison) && saison > 0) {
    const antwort = await saisonOrte(saison).catch(() => null);
    if (antwort) return antwort;
  }

  try {
    const karte = await holeKarte(frisch);

    if (bild) {
      const url = bild === 'leer' ? karte.daten.images.blank : karte.daten.images.pois;
      const img = await fetch(url, { cache: 'no-store' });
      if (!img.ok) throw new Error(`Bild nicht ladbar (${img.status})`);
      // Die Bildadresse bleibt bei einem Karten-Update dieselbe - nur der
      // Inhalt dahinter aendert sich. Ohne einen Pruefwert koennte der Browser
      // deshalb tagelang das alte Bild behalten. Darum wird der Stand der
      // Quelle durchgereicht: der Browser fragt dann kurz nach, ob sich etwas
      // getan hat, statt blind das Gespeicherte zu nehmen.
      const kopf: Record<string, string> = {
        'Content-Type': img.headers.get('content-type') ?? 'image/png',
        // Fuenf Minuten aus eigener Kraft, danach jedes Mal kurz nachfragen.
        'Cache-Control': 'public, max-age=300, must-revalidate',
        // Cloudflare haelt es eine Stunde (lib/bildAdressen) - zwei Megabyte
        // je Besuch waeren sonst Datenverkehr bei Render.
        'CDN-Cache-Control': 'public, max-age=3600',
      };
      const stand = img.headers.get('last-modified');
      const marke = img.headers.get('etag');
      if (stand) kopf['Last-Modified'] = stand;
      if (marke) kopf['ETag'] = marke;

      return new NextResponse(img.body, { headers: kopf });
    }

    // Jeder Ort in Epics Weltkoordinaten (x, y) und in Prozent des Kartenbilds (links, oben). Y waechst in dieselbe Richtung wie die
    // Bildhoehe - gegen die Karte geprueft: Lifty Lodge liegt oben links, Heatwave Harbor unten links. Den Ausschnitt des Bilds nicht mehr
    // als -135.000..+135.000 annehmen: gemessen ist er in lib/zonenKarte (brRahmen; mit der alten Spanne lagen die Punkte neben den Namen).
    const rahmen = brRahmen(null);
    const orte = karte.daten.pois
      .map((p) => ({
        id: p.id,
        name: p.name,
        x: p.location.x,
        y: p.location.y,
        links: ((p.location.x - rahmen.x0) / rahmen.spanne) * 100,
        oben: ((p.location.y - rahmen.y0) / rahmen.spanne) * 100,
      }))
      // Epic listet manche Orte doppelt (etwa zwei "Carwash").
      .filter((o, i, alle) => alle.findIndex((x) => x.name === o.name) === i)
      .sort((a, b) => a.name.localeCompare(b.name));

    const standMs = karte.stand ? Date.parse(karte.stand) : NaN;
    const tageAlt = Number.isNaN(standMs)
      ? null : Math.floor((Date.now() - standMs) / 86_400_000);

    return NextResponse.json({
      bildMitNamen: fortniteKarte(true),
      bildOhneNamen: fortniteKarte(false),
      quelle: karte.daten.images.pois,
      stand: karte.stand,
      tageAlt,
      orte,
      anzahlOrte: orte.length,
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 424 });
  }
}
