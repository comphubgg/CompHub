import { ImageResponse } from 'next/og';
import fs from 'node:fs';
import path from 'node:path';
import type { ReactNode } from 'react';
import sharp from 'sharp';
import { istAdminAnfrage } from '@/lib/adminPruefung';
import { awardsOeffentlich } from '@/lib/awardsStart';
import { auszaehlen, enthuellt, liesAlleStimmen, liesAwards, oeffentlicheSicht, phaseVon, siegerVon, type Kategorie, type Nominierter } from '@/lib/awards';
import { mitAktuellenFotos } from '@/app/awards/fotos';

/*
 * Die Teilbilder der CompHub Awards fuer X, 1920 x 1080 (Betreiber, 30.11.2026, nach seinem Vorbild "WINNER / TRIO OF THE YEAR").
 *
 * Wie Award-Konten posten: EIN Bild je Nominiertem. Links ein kleines "NOMINEE" mit Lorbeer und Sternen, darunter riesig der Kategoriename
 * zweifarbig (erstes Wort gold, "OF THE YEAR" weiss), oben die Zeile "CompHub Awards 2026" mit Logo; rechts das Foto in einem goldenen Schild mit
 * Lorbeerkranz (als SVG gezeichnet), darunter gross der Name und das @-Handle. Hintergrund dunkles Navy mit dem blassen Pokal, goldenem Licht und
 * feinen Goldpartikeln, unten eine goldene Linie. Duos: beide Fotos im Schild, "A | B" und "@a | @b". Ohne Foto ein Namenswappen (keine
 * Buchstaben-Avatare).
 *
 *   GET ?kategorie=player-of-the-year&nominierter=vico              ein Nominierter ("NOMINEE")
 *   GET ?kategorie=player-of-the-year&art=sieger                    der Sieger ("WINNER") - der Admin auch &nominierter=... fuer einen bestimmten
 *   GET ?kategorie=player-of-the-year&art=uebersicht                die Uebersicht der Kategorie (hoechstens 8 Karten, sonst 7 und "+N more")
 *   &download=1                                                    als Datei (Editor)
 *
 * Wer darf: der Admin immer (mit Entwuerfen; der Sieger ist vor der Enthuellung der aktuelle Stand). Alle anderen ab dem Start nur Bestaetigtes,
 * das Sieger-Bild erst nach der Enthuellung dieser Kategorie.
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const B = 1920; const H = 1080;
const BLAU = '#38bdf8';
const GOLD = '#e9c46a';
const GOLD_HELL = '#f8e3a1';
const GOLD_DUNKEL = '#b8892f';

/** Rohdaten eines Bildes (public oder eigene Seite oder https). */
async function bytes(quelle: string | null | undefined, ursprung: string): Promise<Buffer | null> {
  if (!quelle) return null;
  try {
    if (quelle.startsWith('/')) {
      const lokal = path.join(process.cwd(), 'public', decodeURIComponent(quelle.split('?')[0]));
      if (fs.existsSync(lokal) && fs.statSync(lokal).isFile()) return fs.readFileSync(lokal);
    }
    // Auf dem eigenen Rechner fehlen die Fotos aus dem Archiv - zum Ausprobieren laesst sich mit AWARDS_BILD_URSPRUNG die echte Seite fragen.
    const basis = (process.env.NODE_ENV !== 'production' && process.env.AWARDS_BILD_URSPRUNG) || ursprung;
    const r = await fetch(quelle.startsWith('/') ? `${basis}${quelle}` : quelle, { signal: AbortSignal.timeout(15_000) });
    const typ = r.headers.get('content-type') ?? '';
    // Der Platzhalter (SVG) ist kein Foto - dann das Namenswappen.
    if (!r.ok || !typ.startsWith('image/') || typ.includes('svg')) return null;
    return Buffer.from(await r.arrayBuffer());
  } catch { return null; }
}

/**
 * Ein Foto auf genau diese Groesse zugeschnitten (oben ausgerichtet - Gesichter), als PNG-Puffer. Ein Logo (Orgs) wird nicht beschnitten, sondern
 * mittig eingepasst - auf durchsichtigem Grund, damit der Wappengrund durchscheint.
 */
async function zuschnitt(roh: Buffer | null, w: number, h: number, logo = false): Promise<Buffer | null> {
  if (!roh) return null;
  try {
    if (!logo) return await sharp(roh).rotate().resize(w, h, { fit: 'cover', position: 'north' }).png().toBuffer();
    const innenBild = await sharp(roh).rotate().resize(Math.round(w * 0.6), Math.round(h * 0.5), { fit: 'inside' }).png().toBuffer();
    const m = await sharp(innenBild).metadata();
    return await sharp({ create: { width: w, height: h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: innenBild, left: Math.round((w - (m.width ?? 0)) / 2), top: Math.round((h - (m.height ?? 0)) / 2 - h * 0.02) }]).png().toBuffer();
  } catch { return null; }
}
/** Ist diese Bildadresse ein Logo (Orgs) statt eines Fotos? */
const istLogo = (bild: string | null) => !!bild && /^\/orgs\//.test(bild) && !/\/orgs\/[^/]+\/[^/]+$/.test(bild.split('?')[0]);
const daten = (png: Buffer, typ = 'image/png') => `data:${typ};base64,${png.toString('base64')}`;
const svgDaten = (svg: string) => daten(Buffer.from(svg), 'image/svg+xml');

const schriften = new Map<string, ArrayBuffer>();
async function schrift(familie: string, gewicht: number): Promise<ArrayBuffer | null> {
  const k = `${familie}|${gewicht}`;
  if (schriften.has(k)) return schriften.get(k) ?? null;
  try {
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${familie.replace(/ /g, '+')}:wght@${gewicht}`, { signal: AbortSignal.timeout(10_000) })).text();
    const url = /src: url\((.+?)\) format\('(?:opentype|truetype)'\)/.exec(css)?.[1];
    if (!url) return null;
    const d = await (await fetch(url, { signal: AbortSignal.timeout(10_000) })).arrayBuffer();
    schriften.set(k, d);
    return d;
  } catch { return null; }
}

/* ------------------------------------------------------------ Schild, Lorbeer, Zierrat */

const SW = 720; const SH = 760;
/** Das Schild (Fuenfeck wie im Vorbild): oben Spitze, Seiten schraeg, unten Spitze. */
const SCHILD = [[360, 20], [700, 150], [640, 560], [360, 740], [80, 560], [20, 150]] as const;
const schildPfad = (pkte: ReadonlyArray<readonly [number, number]>) => `M${pkte.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' L')} Z`;
/** Dasselbe Schild nach innen versetzt (fuer die feine zweite Goldlinie). */
const innen = (f: number) => SCHILD.map(([x, y]) => [360 + (x - 360) * f, 380 + (y - 380) * f] as const);

const GOLD_DEFS = `<linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${GOLD_HELL}"/><stop offset=".5" stop-color="${GOLD}"/><stop offset="1" stop-color="${GOLD_DUNKEL}"/></linearGradient>`;
const STERN = 'M12 1l3.1 7.3 7.9.6-6 5.2 1.8 7.7L12 17.8 5.2 21.8 7 14.1 1 8.9l7.9-.6z';

/** Die Fotos im Schild: 1 Foto voll, 2 nebeneinander, 3 wie im Vorbild (zwei oben, eins unten), 4 als Raster. Ohne Foto ein Wappengrund. */
async function schildBild(fotos: Array<Buffer | null>, logos: boolean[] = []): Promise<{ bild: string; hatFoto: boolean }> {
  const n = Math.max(1, Math.min(4, fotos.length));
  const felder: Array<{ x: number; y: number; w: number; h: number }> = n === 1 ? [{ x: 0, y: 0, w: SW, h: SH }]
    : n === 2 ? [{ x: 0, y: 0, w: SW / 2, h: SH }, { x: SW / 2, y: 0, w: SW / 2, h: SH }]
      : n === 3 ? [{ x: 0, y: 0, w: SW / 2, h: SH / 2 }, { x: SW / 2, y: 0, w: SW / 2, h: SH / 2 }, { x: 0, y: SH / 2, w: SW, h: SH / 2 }]
        : [{ x: 0, y: 0, w: SW / 2, h: SH / 2 }, { x: SW / 2, y: 0, w: SW / 2, h: SH / 2 }, { x: 0, y: SH / 2, w: SW / 2, h: SH / 2 }, { x: SW / 2, y: SH / 2, w: SW / 2, h: SH / 2 }];
  // Wappengrund: tiefes Navy mit goldenem Licht von oben und feinen Rauten - auch fuer leere Felder.
  const rauten = Array.from({ length: 10 }, (_, i) => `<path d="M${i * 90 - 120},0 L${i * 90 + 260},${SH} M${i * 90 + 260},0 L${i * 90 - 120},${SH}" stroke="${GOLD}" stroke-opacity=".06" stroke-width="2"/>`).join('');
  const grund = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SW}" height="${SH}"><defs><radialGradient id="g" cx="50%" cy="18%" r="85%"><stop offset="0" stop-color="#1d3a66"/><stop offset=".55" stop-color="#0b1a33"/><stop offset="1" stop-color="#040913"/></radialGradient><radialGradient id="l" cx="50%" cy="0%" r="70%"><stop offset="0" stop-color="${GOLD}" stop-opacity=".22"/><stop offset="1" stop-color="${GOLD}" stop-opacity="0"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><rect width="100%" height="100%" fill="url(#l)"/>${rauten}</svg>`);
  const lagen: sharp.OverlayOptions[] = [];
  let hatFoto = false;
  for (let i = 0; i < felder.length; i++) {
    const f = felder[i];
    const bild = await zuschnitt(fotos[i] ?? null, Math.round(f.w), Math.round(f.h), logos[i]);
    if (bild) { lagen.push({ input: bild, left: Math.round(f.x), top: Math.round(f.y) }); hatFoto = true; }
  }
  // Ein sanfter Verlauf unten im Schild, damit das Foto in den Rand uebergeht; goldene Trennlinien zwischen mehreren Fotos.
  const deko = `<svg xmlns="http://www.w3.org/2000/svg" width="${SW}" height="${SH}"><defs><linearGradient id="v" x1="0" y1="0" x2="0" y2="1"><stop offset=".62" stop-color="#050b16" stop-opacity="0"/><stop offset="1" stop-color="#050b16" stop-opacity="${hatFoto ? '.55' : '0'}"/></linearGradient>${GOLD_DEFS}</defs><rect width="100%" height="100%" fill="url(#v)"/>${n >= 2 ? `<rect x="${SW / 2 - 3}" y="0" width="6" height="${n === 3 ? SH / 2 : SH}" fill="url(#gold)"/>` : ''}${n >= 3 ? `<rect x="0" y="${SH / 2 - 3}" width="${SW}" height="6" fill="url(#gold)"/>` : ''}</svg>`;
  lagen.push({ input: Buffer.from(deko), left: 0, top: 0 });
  lagen.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SW}" height="${SH}"><path d="${schildPfad(SCHILD)}" fill="#fff"/></svg>`), blend: 'dest-in' });
  const png = await sharp(grund).composite(lagen).png().toBuffer();
  return { bild: daten(png), hatFoto };
}

/** Lorbeerkranz, Schildrand (doppelte Goldlinie) und drei Sterne ueber der Spitze - als SVG ueber dem Schildbild. 1000 x 940. */
function kranzSvg(): string {
  const cx = 500; const cy = 455; const r = 445;
  const teile: string[] = [];
  const blatt = (x: number, y: number, winkel: number, gross: number) =>
    `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${(gross * 0.34).toFixed(1)}" ry="${gross.toFixed(1)}" transform="rotate(${winkel.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})" fill="url(#gold)"/>`;
  for (const seite of [1, -1]) {
    // Winkel in Grad (y nach unten): 90 = unten, 180 = links. Der Zweig laeuft links von 100 bis 228 Grad, rechts gespiegelt.
    const von = 100; const bis = 228;
    const stiel: string[] = [];
    for (let i = 0; i <= 24; i++) {
      const w = ((von + ((bis - von) * i) / 24) * Math.PI) / 180;
      stiel.push(`${(seite === 1 ? cx + r * Math.cos(w) : cx - r * Math.cos(w)).toFixed(1)},${(cy + r * Math.sin(w)).toFixed(1)}`);
    }
    teile.push(`<polyline points="${stiel.join(' ')}" fill="none" stroke="url(#gold)" stroke-width="6" stroke-linecap="round"/>`);
    for (let i = 0; i < 15; i++) {
      const t = i / 14;
      const g = von + (bis - von) * t;
      const w = (g * Math.PI) / 180;
      const x = seite === 1 ? cx + r * Math.cos(w) : cx - r * Math.cos(w);
      const y = cy + r * Math.sin(w);
      const nx = seite === 1 ? Math.cos(w) : -Math.cos(w); const ny = Math.sin(w);
      const richtung = seite === 1 ? g : 180 - g;
      const aussen = i % 2 === 0;
      const ab = aussen ? 22 : -20;
      teile.push(blatt(x + nx * ab, y + ny * ab, richtung + (aussen ? 1 : -1) * seite * 28, 40 - t * 13));
    }
  }
  const versatz = (pkte: ReadonlyArray<readonly [number, number]>) => pkte.map(([x, y]) => [x + 140, y + 70] as const);
  const stern = (x: number, y: number, s: number) => `<path transform="translate(${x - 12 * s} ${y - 12 * s}) scale(${s})" d="${STERN}" fill="url(#gold)"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="940" viewBox="0 0 1000 940">
<defs>${GOLD_DEFS}</defs>
${teile.join('')}
<path d="${schildPfad(versatz(SCHILD))}" fill="none" stroke="url(#gold)" stroke-width="24" stroke-linejoin="round"/>
<path d="${schildPfad(versatz(innen(0.935)))}" fill="none" stroke="url(#gold)" stroke-opacity=".55" stroke-width="3" stroke-linejoin="round"/>
${stern(500, 40, 1.7)}${stern(446, 58, 1)}${stern(554, 58, 1)}
</svg>`;
}

/** Drei kleine Sterne (als SVG - die Schriften haben kein Sternzeichen). */
const STERNE = svgDaten(`<svg xmlns="http://www.w3.org/2000/svg" width="150" height="40" viewBox="0 0 150 40"><defs>${GOLD_DEFS}</defs>${[20, 75, 130].map((x, i) => `<path transform="translate(${x - 18} 2) scale(1.5)" opacity="${1 - i * 0.25}" d="${STERN}" fill="url(#gold)"/>`).join('')}</svg>`);

/** Ein kleiner Lorbeerzweig fuer die Augenbraue ("NOMINEE"). */
function zweig(spiegeln: boolean): string {
  const blaetter = Array.from({ length: 5 }, (_, i) => {
    const x = 12 + i * 13; const y = 34 - i * 5;
    return `<ellipse cx="${x}" cy="${y - 8}" rx="3.6" ry="9" transform="rotate(35 ${x} ${y - 8})" fill="url(#gold)"/><ellipse cx="${x + 5}" cy="${y + 5}" rx="3.6" ry="9" transform="rotate(-55 ${x + 5} ${y + 5})" fill="url(#gold)"/>`;
  }).join('');
  return svgDaten(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="50" viewBox="0 0 80 50"><defs>${GOLD_DEFS}</defs><g${spiegeln ? ' transform="translate(80 0) scale(-1 1)"' : ''}><path d="M4 42 Q40 34 76 10" stroke="url(#gold)" stroke-width="2.5" fill="none"/>${blaetter}</g></svg>`);
}

/** Feine Goldpartikel, dichter rund um das Schild - fest verteilt (gleiches Bild bei jedem Abruf). */
function partikelSvg(): string {
  let s = 7;
  const zufall = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const punkte: string[] = [];
  for (let i = 0; i < 90; i++) {
    const nahe = i < 55;
    const x = nahe ? 1000 + zufall() * 880 : zufall() * B;
    const y = nahe ? 60 + zufall() * 900 : zufall() * H;
    const r = 1 + zufall() * (nahe ? 3.2 : 2.2);
    const o = 0.12 + zufall() * (nahe ? 0.55 : 0.3);
    punkte.push(`<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${r.toFixed(1)}" fill="${zufall() > 0.85 ? BLAU : GOLD_HELL}" fill-opacity="${o.toFixed(2)}"/>`);
  }
  return svgDaten(`<svg xmlns="http://www.w3.org/2000/svg" width="${B}" height="${H}">${punkte.join('')}</svg>`);
}

/* ------------------------------------------------------------------ Bild */

type Person = { name: string; x: string | null; bild: string | null };
const personenVon = (n: Nominierter): Person[] => (n.mitglieder.length ? n.mitglieder.map((m) => ({ name: m.name, x: m.x, bild: m.bild })) : [{ name: n.name, x: n.x ?? null, bild: n.art === 'clip' ? (n.clips[0]?.poster ?? n.bild ?? null) : n.bild ?? null }]);

function titelZeilen(name: string): { gold: string[]; weiss: string[] } {
  const w = name.toUpperCase().split(/\s+/);
  const i = w.findIndex((x, j) => x === 'OF' && w[j + 1] === 'THE');
  const vorne = i > 0 ? w.slice(0, i) : w;
  const hinten = i > 0 ? w.slice(i) : [];
  // "OF THE YEAR" auf zwei Zeilen wie im Vorbild: "OF THE" / "YEAR"
  const weiss = hinten.length === 3 ? [`${hinten[0]} ${hinten[1]}`, hinten[2]] : hinten.length ? [hinten.join(' ')] : [];
  // Lange Anfaenge auf zwei Zeilen
  const gold = vorne.join(' ').length > 11 && vorne.length > 1 ? [vorne.slice(0, Math.ceil(vorne.length / 2)).join(' '), vorne.slice(Math.ceil(vorne.length / 2)).join(' ')] : [vorne.join(' ')];
  return { gold, weiss };
}

/** Schriftgroesse fuer eine Zeile Anton, damit sie in die Breite passt (Anton ist schmal: ~0.47 em je Zeichen). */
const passend = (text: string, breite: number, max: number, min = 30) => Math.max(min, Math.min(max, Math.floor(breite / Math.max(1, text.length * 0.47))));

export async function GET(request: Request) {
  const url = new URL(request.url);
  const p = url.searchParams;
  const nomId = p.get('nominierter');
  const artRoh = p.get('art');
  const art: 'sieger' | 'nominiert' | 'uebersicht' = artRoh === 'sieger' ? 'sieger' : (artRoh === 'uebersicht' || !nomId) ? 'uebersicht' : 'nominiert';
  const admin = await istAdminAnfrage();
  if (!admin && !awardsOeffentlich()) return new Response('Not found', { status: 404 });
  const roh = await liesAwards();
  const sicht = await mitAktuellenFotos(admin ? roh : oeffentlicheSicht(roh));
  const k = sicht.kategorien.find((x) => x.id === p.get('kategorie')) as Kategorie | undefined;
  const k0 = roh.kategorien.find((x) => x.id === p.get('kategorie'));
  if (!k || !k0) return new Response('Not found', { status: 404 });
  const sieger = art === 'sieger';
  if (sieger && !enthuellt(roh, k0) && !admin) return new Response('Not revealed yet', { status: 404 });

  let einer: Nominierter | undefined;
  if (art === 'nominiert') {
    einer = k.nominierte.find((n) => n.id === nomId);
    if (!einer) return new Response('Not found', { status: 404 });
  } else if (sieger) {
    if (nomId && admin) einer = k.nominierte.find((n) => n.id === nomId);
    if (!einer) {
      let zahlen: Record<string, number> = {};
      try { zahlen = auszaehlen(await liesAlleStimmen(roh)).gesamt[k.id] ?? {}; } catch { /* ohne Zahlen */ }
      const id = siegerVon(k0, zahlen);
      einer = k.nominierte.find((n) => n.id === id);
    }
  }

  const ursprung = url.origin;
  const [logoRoh, pokalRoh, anton, figtree, figtreeLeicht] = await Promise.all([
    bytes('/logos/CompHub-Logo-frei.png', ursprung), bytes('/awards/pokal.webp', ursprung), schrift('Anton', 400), schrift('Figtree', 700), schrift('Figtree', 500),
  ]);
  const logo = logoRoh ? daten(await sharp(logoRoh).resize({ width: 220, withoutEnlargement: true }).png().toBuffer()) : null;
  const pokal = pokalRoh ? daten(await sharp(pokalRoh).resize({ height: 1000 }).png().toBuffer()) : null;
  const fonts = [
    ...(anton ? [{ name: 'Anton', data: anton, weight: 400 as const }] : []),
    ...(figtree ? [{ name: 'Figtree', data: figtree, weight: 700 as const }] : []),
    ...(figtreeLeicht ? [{ name: 'Figtree', data: figtreeLeicht, weight: 500 as const }] : []),
  ];
  const { gold, weiss } = titelZeilen(k.name);
  const zeilen = gold.length + weiss.length;
  const uebersicht = art === 'uebersicht';
  const groesse = uebersicht ? (zeilen >= 5 ? 104 : zeilen === 4 ? 124 : 140) : (zeilen >= 5 ? 122 : zeilen === 4 ? 146 : 170);
  const phase = phaseVon(roh);
  const endeText = roh.phasen.abstimmung.ende ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'Europe/Berlin' }).format(new Date(Date.parse(roh.phasen.abstimmung.ende) - 1)) : null;
  const abstimmung = phase === 'abstimmung' || phase === 'vorher' || phase === 'nominierung' || phase === 'zwischen';

  // Rechte Seite
  let rechts: ReactNode;
  if (!uebersicht && einer) {
    const personen = personenVon(einer);
    const fotos = await Promise.all(personen.map(async (x) => bytes(x.bild, ursprung)));
    const { bild: schild, hatFoto } = await schildBild(fotos, personen.map((x) => istLogo(x.bild)));
    const F = 0.8; // Massstab des Kranzes (1000 x 940 -> 800 x 752)
    const nameText = personen.map((x) => x.name.toUpperCase()).join('  |  ');
    const handles = personen.filter((x) => x.x).map((x) => `@${x.x}`).join('  |  ');
    rechts = (
      <div style={{ position: 'absolute', left: 980, top: 22, width: 880, height: 1040, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div style={{ position: 'relative', width: 800, height: 752, display: 'flex' }}>
          <img src={schild} width={SW * F} height={SH * F} style={{ position: 'absolute', left: 140 * F, top: 70 * F, width: SW * F, height: SH * F }} />
          {!hatFoto && (
            <div style={{ position: 'absolute', left: 140 * F + 60, top: 70 * F + 150, width: SW * F - 120, height: SH * F - 300, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
              <img src={STERNE} width={150} height={40} style={{ width: 150, height: 40, marginBottom: 18 }} />
              {personen.map((x) => (
                <div key={x.name} style={{ display: 'flex', fontFamily: 'Anton', fontSize: passend(x.name.toUpperCase(), SW * F - 140, personen.length > 1 ? 84 : 118), color: '#fdf6e3', lineHeight: 1.02 }}>{x.name.toUpperCase()}</div>
              ))}
              <div style={{ display: 'flex', width: 180, height: 4, marginTop: 22, background: `linear-gradient(90deg, rgba(233,196,106,0), ${GOLD}, rgba(233,196,106,0))` }} />
            </div>
          )}
          <img src={svgDaten(kranzSvg())} width={800} height={752} style={{ position: 'absolute', left: 0, top: 0, width: 800, height: 752 }} />
        </div>
        {/* Ohne Foto steht der Name schon im Wappen - darunter dann nur die Kategorie in klein. */}
        {hatFoto
          ? <div style={{ display: 'flex', fontFamily: 'Anton', fontSize: passend(nameText, 860, 92, 44), color: '#fff', letterSpacing: 1, marginTop: 6, lineHeight: 1.05 }}>{nameText}</div>
          : <div style={{ display: 'flex', fontFamily: 'Anton', fontSize: 40, letterSpacing: 4, color: GOLD, marginTop: 10 }}>{k.name.toUpperCase()}</div>}
        {handles && <div style={{ display: 'flex', fontFamily: 'Figtree', fontWeight: 500, fontSize: 38, color: '#cbd5e1', marginTop: 8 }}>{handles}</div>}
      </div>
    );
  } else if (uebersicht && k.nominierte.length) {
    // Uebersicht: hoechstens 8 Karten; sind es mehr, 7 Karten und "+N more".
    const alle = k.nominierte;
    const zeige = alle.length > 8 ? alle.slice(0, 7) : alle;
    const mehr = alle.length - zeige.length;
    const anzahl = zeige.length + (mehr ? 1 : 0);
    const spalten = anzahl <= 4 ? anzahl : Math.ceil(anzahl / 2);
    const reihen = Math.ceil(anzahl / spalten);
    const breite = Math.min(200, Math.floor((900 - (spalten - 1) * 24) / spalten));
    const hoehe = Math.round(breite * 1.22);
    const karten = await Promise.all(zeige.map(async (nom) => {
      const personen = personenVon(nom);
      const teilB = Math.floor(breite / personen.length);
      const bilder = await Promise.all(personen.map(async (x) => zuschnitt(await bytes(x.bild, ursprung), teilB, hoehe, istLogo(x.bild))));
      return { nom, personen, teilB, bilder: bilder.map((b) => (b ? daten(b) : null)) };
    }));
    const zellen: ReactNode[] = karten.map(({ nom, personen, teilB, bilder }) => (
      <div key={nom.id} style={{ display: 'flex', flexDirection: 'column', width: breite }}>
        <div style={{ display: 'flex', width: breite, height: hoehe, borderRadius: 16, overflow: 'hidden', border: `2px solid ${GOLD}`, background: 'linear-gradient(160deg,#16305a,#050b16)' }}>
          {personen.map((x, j) => (bilder[j]
            ? <img key={j} src={bilder[j] as string} width={teilB} height={hoehe} style={{ width: teilB, height: hoehe }} />
            : <div key={j} style={{ display: 'flex', width: teilB, height: hoehe, alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: 8, fontFamily: 'Anton', fontSize: passend(x.name.toUpperCase(), teilB - 16, 44, 18), color: '#fdf6e3', lineHeight: 1 }}>{x.name.toUpperCase()}</div>))}
        </div>
        <div style={{ display: 'flex', fontFamily: 'Anton', fontSize: passend(nom.name.toUpperCase(), breite, 30, 18), color: '#fff', marginTop: 10, lineHeight: 1.05 }}>{nom.name.toUpperCase()}</div>
        <div style={{ display: 'flex', fontFamily: 'Figtree', fontWeight: 500, fontSize: 17, color: '#94a3b8', marginTop: 3 }}>{personen.filter((x) => x.x).map((x) => `@${x.x}`).join(' · ')}</div>
      </div>
    ));
    if (mehr) {
      zellen.push(
        <div key="mehr" style={{ display: 'flex', flexDirection: 'column', width: breite }}>
          <div style={{ display: 'flex', width: breite, height: hoehe, borderRadius: 16, border: `2px solid ${GOLD}`, alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(160deg,rgba(233,196,106,.18),rgba(5,11,22,.6))', fontFamily: 'Anton', fontSize: 64, color: GOLD_HELL }}>{`+${mehr}`}</div>
          <div style={{ display: 'flex', fontFamily: 'Anton', fontSize: 30, color: '#fff', marginTop: 10 }}>MORE</div>
          <div style={{ display: 'flex', fontFamily: 'Figtree', fontWeight: 500, fontSize: 17, color: '#94a3b8', marginTop: 3 }}>nominees online</div>
        </div>,
      );
    }
    rechts = (
      <div style={{ position: 'absolute', left: 940, top: 0, width: 920, height: H, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        {Array.from({ length: reihen }, (_, r) => (
          <div key={r} style={{ display: 'flex', justifyContent: 'center', gap: 24, marginTop: r ? 30 : 0 }}>
            {zellen.slice(r * spalten, r * spalten + spalten)}
          </div>
        ))}
      </div>
    );
  } else {
    rechts = (
      <div style={{ position: 'absolute', left: 980, top: 420, width: 800, display: 'flex', justifyContent: 'center', fontFamily: 'Anton', fontSize: 110, color: 'rgba(253,246,227,.85)' }}>{sieger ? 'WINNER TBA' : 'NOMINEES TBA'}</div>
    );
  }

  const augenbraue = sieger ? 'WINNER' : uebersicht ? 'NOMINEES' : 'NOMINEE';
  const bild = (
    <div style={{ width: B, height: H, display: 'flex', position: 'relative', background: 'linear-gradient(135deg,#03060c 0%,#081326 50%,#050c19 100%)', color: '#fff', fontFamily: 'Figtree' }}>
      <div style={{ position: 'absolute', left: -380, top: -420, width: 1100, height: 1100, borderRadius: 550, background: 'radial-gradient(circle, rgba(14,165,233,.20), rgba(14,165,233,0) 70%)', display: 'flex' }} />
      <div style={{ position: 'absolute', left: 900, top: -120, width: 1100, height: 1100, borderRadius: 550, background: `radial-gradient(circle, rgba(233,196,106,${sieger ? '.22' : '.15'}), rgba(233,196,106,0) 68%)`, display: 'flex' }} />
      {pokal && <img src={pokal} width={720} height={1080} style={{ position: 'absolute', left: 470, top: 40, width: 720, height: 1080, opacity: 0.08 }} />}
      {pokal && <img src={pokal} width={420} height={630} style={{ position: 'absolute', left: 1620, top: 520, width: 420, height: 630, opacity: 0.05 }} />}
      <img src={partikelSvg()} width={B} height={H} style={{ position: 'absolute', left: 0, top: 0, width: B, height: H }} />

      <div style={{ position: 'absolute', left: 72, top: 54, display: 'flex', alignItems: 'center' }}>
        {logo && <img src={logo} width={84} height={60} style={{ width: 84, height: 60, objectFit: 'contain', marginRight: 18 }} />}
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontFamily: 'Anton', fontSize: 38, letterSpacing: 2 }}><span style={{ color: BLAU }}>COMP</span><span>HUB</span><span style={{ marginLeft: 14, color: GOLD }}>AWARDS 2026</span></div>
          <div style={{ display: 'flex', width: 330, height: 2, marginTop: 4, background: `linear-gradient(90deg, ${GOLD}, rgba(233,196,106,0))` }} />
        </div>
      </div>
      {/* Die Adresse oben rechts nur in der Uebersicht - beim Einzelbild steht dort der Stern des Schilds; dann unten rechts. */}
      <div style={uebersicht
        ? { position: 'absolute', right: 64, top: 70, display: 'flex', fontFamily: 'Figtree', fontWeight: 500, fontSize: 24, letterSpacing: 12, color: '#cbd5e1' }
        : { position: 'absolute', right: 60, bottom: 30, display: 'flex', fontFamily: 'Figtree', fontWeight: 500, fontSize: 20, letterSpacing: 10, color: '#94a3b8' }}>THECOMPHUB.COM</div>

      <div style={{ position: 'absolute', left: 72, top: 0, height: H, width: uebersicht ? 840 : 900, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 12 }}>
          <img src={zweig(false)} width={64} height={40} style={{ width: 64, height: 40, marginRight: 12 }} />
          <div style={{ display: 'flex', fontFamily: 'Anton', fontSize: 52, letterSpacing: 6, color: sieger ? GOLD_HELL : '#fff' }}>{augenbraue}</div>
          <img src={zweig(true)} width={64} height={40} style={{ width: 64, height: 40, marginLeft: 12 }} />
          <img src={STERNE} width={120} height={32} style={{ width: 120, height: 32, marginLeft: 18 }} />
        </div>
        {gold.map((z) => <div key={z} style={{ display: 'flex', fontFamily: 'Anton', fontSize: groesse, lineHeight: 0.98, color: GOLD }}>{z}</div>)}
        {weiss.map((z) => <div key={z} style={{ display: 'flex', fontFamily: 'Anton', fontSize: groesse, lineHeight: 0.98, color: '#fff' }}>{z}</div>)}
        {!sieger && abstimmung && (
          <div style={{ display: 'flex', alignItems: 'center', marginTop: 40 }}>
            <div style={{ display: 'flex', background: `linear-gradient(90deg, ${GOLD_HELL}, ${GOLD})`, color: '#1a1405', fontFamily: 'Anton', fontSize: 36, letterSpacing: 2, padding: '10px 24px', borderRadius: 10 }}>VOTE DAILY</div>
            <div style={{ display: 'flex', flexDirection: 'column', marginLeft: 22 }}>
              <span style={{ fontFamily: 'Figtree', fontWeight: 700, fontSize: 30, color: '#fff' }}>thecomphub.com/awards</span>
              <span style={{ fontFamily: 'Figtree', fontWeight: 500, fontSize: 22, color: '#94a3b8' }}>{`One vote per category every day${endeText ? ` · until ${endeText}` : ''}`}</span>
            </div>
          </div>
        )}
        {sieger && <div style={{ display: 'flex', marginTop: 36, fontFamily: 'Figtree', fontWeight: 500, fontSize: 28, color: '#cbd5e1' }}>Voted by the competitive Fortnite community</div>}
      </div>
      {rechts}
      <div style={{ position: 'absolute', left: 0, bottom: 0, width: B, height: 10, display: 'flex', background: `linear-gradient(90deg, ${GOLD_DUNKEL}, ${GOLD_HELL}, ${GOLD}, ${GOLD_DUNKEL})` }} />
    </div>
  );

  const antwort = new ImageResponse(bild, { width: B, height: H, fonts });
  antwort.headers.set('Cache-Control', admin ? 'private, no-store' : 'public, max-age=600');
  if (p.get('download')) antwort.headers.set('Content-Disposition', `attachment; filename="comphub-awards-2026-${k.id}${einer ? `-${einer.id}` : ''}-${sieger ? 'winner' : uebersicht ? 'nominees' : 'nominee'}.png"`);
  return antwort;
}
