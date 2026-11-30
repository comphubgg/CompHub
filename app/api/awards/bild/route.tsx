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
 * Das Teilbild einer Awards-Kategorie fuer X (Betreiber, 30.11.2026), 1920 x 1080, nach dem Vorbild "WINNER / TRIO OF THE YEAR": dunkles Navy mit
 * einem blassen Pokal im Hintergrund, der Kategoriename gross links (erstes Wort gold, "OF THE YEAR" weiss), rechts die Fotos - beim Sieger in
 * einem Schild mit Lorbeerkranz, bei den Nominierten als Kartenreihe -, darunter Namen und @-Handles. Unsere Farben (Navy, Sky #38bdf8, Gold),
 * unser Logo, Anton als Anzeigeschrift.
 *
 *   GET ?kategorie=player-of-the-year&art=nominiert   "Nominees - vote now"
 *   GET ?kategorie=player-of-the-year&art=sieger      "Winner"
 *   &download=1                                       als Datei herunterladen (Editor)
 *
 * Wer darf: der Admin immer (mit Entwuerfen; der Sieger ist vor der Enthuellung der aktuelle Stand). Alle anderen ab dem Start nur das
 * Nominierten-Bild mit bestaetigten Nominierten, das Sieger-Bild erst nach der Enthuellung dieser Kategorie - es verraet nichts vorher.
 * Ohne Foto eine schlichte Namenskarte (keine Buchstaben-Avatare).
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const B = 1920; const H = 1080;
const BLAU = '#38bdf8';
const GOLD = '#e9c46a';
const GOLD_HELL = '#f6dc8c';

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
    if (!r.ok || !(r.headers.get('content-type') ?? '').startsWith('image/')) return null;
    return Buffer.from(await r.arrayBuffer());
  } catch { return null; }
}

/** Ein Foto auf genau diese Groesse zugeschnitten (oben ausgerichtet - Gesichter), als PNG-Puffer. */
async function zuschnitt(roh: Buffer | null, w: number, h: number): Promise<Buffer | null> {
  if (!roh) return null;
  try { return await sharp(roh).rotate().resize(w, h, { fit: 'cover', position: 'north' }).png().toBuffer(); } catch { return null; }
}
const daten = (png: Buffer, typ = 'image/png') => `data:${typ};base64,${png.toString('base64')}`;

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

/* ------------------------------------------------------------ Schild und Lorbeer */

const SW = 720; const SH = 760;
/** Das Schild (Fuenfeck wie im Vorbild): oben Spitze, Seiten schraeg, unten Spitze. */
const SCHILD = [[360, 20], [700, 150], [640, 560], [360, 740], [80, 560], [20, 150]] as const;
const schildPfad = (pkte: ReadonlyArray<readonly [number, number]>) => `M${pkte.map(([x, y]) => `${x},${y}`).join(' L')} Z`;

/** Die Fotos des Siegers im Schild: 1 Foto voll, 2 nebeneinander, 3 wie im Vorbild (zwei oben, eins unten), 4 als Raster. */
async function schildBild(fotos: Array<Buffer | null>): Promise<string> {
  const n = Math.max(1, Math.min(4, fotos.length));
  const felder: Array<{ x: number; y: number; w: number; h: number }> = n === 1 ? [{ x: 0, y: 0, w: SW, h: SH }]
    : n === 2 ? [{ x: 0, y: 0, w: SW / 2, h: SH }, { x: SW / 2, y: 0, w: SW / 2, h: SH }]
      : n === 3 ? [{ x: 0, y: 0, w: SW / 2, h: SH / 2 }, { x: SW / 2, y: 0, w: SW / 2, h: SH / 2 }, { x: 0, y: SH / 2, w: SW, h: SH / 2 }]
        : [{ x: 0, y: 0, w: SW / 2, h: SH / 2 }, { x: SW / 2, y: 0, w: SW / 2, h: SH / 2 }, { x: 0, y: SH / 2, w: SW / 2, h: SH / 2 }, { x: SW / 2, y: SH / 2, w: SW / 2, h: SH / 2 }];
  const leer = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SW}" height="${SH}"><defs><radialGradient id="g" cx="30%" cy="20%" r="80%"><stop offset="0" stop-color="#14325a"/><stop offset="1" stop-color="#050b16"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`);
  const lagen: sharp.OverlayOptions[] = [];
  for (let i = 0; i < felder.length; i++) {
    const f = felder[i];
    const bild = await zuschnitt(fotos[i] ?? null, Math.round(f.w), Math.round(f.h));
    if (bild) lagen.push({ input: bild, left: Math.round(f.x), top: Math.round(f.y) });
  }
  // Duenne Trennlinien zwischen den Fotos
  const linien = felder.length > 1 ? Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SW}" height="${SH}">${n >= 2 ? `<rect x="${SW / 2 - 3}" y="0" width="6" height="${n === 3 ? SH / 2 : SH}" fill="#050b16"/>` : ''}${n >= 3 ? `<rect x="0" y="${SH / 2 - 3}" width="${SW}" height="6" fill="#050b16"/>` : ''}</svg>`) : null;
  if (linien) lagen.push({ input: linien, left: 0, top: 0 });
  const maske = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SW}" height="${SH}"><path d="${schildPfad(SCHILD)}" fill="#fff"/></svg>`);
  lagen.push({ input: maske, blend: 'dest-in' });
  const png = await sharp(leer).composite(lagen).png().toBuffer();
  return daten(png);
}

/** Lorbeerkranz und goldener Schildrand als SVG (liegt ueber dem Schildbild). Blaetter paarweise entlang zweier Boegen von unten nach oben. */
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
      const g = von + ((bis - von) * i) / 24;
      const w = (g * Math.PI) / 180;
      const x = seite === 1 ? cx + r * Math.cos(w) : cx - r * Math.cos(w);
      stiel.push(`${x.toFixed(1)},${(cy + r * Math.sin(w)).toFixed(1)}`);
    }
    teile.push(`<polyline points="${stiel.join(' ')}" fill="none" stroke="url(#gold)" stroke-width="7" stroke-linecap="round"/>`);
    for (let i = 0; i < 14; i++) {
      const t = i / 13;
      const g = von + (bis - von) * t;
      const w = (g * Math.PI) / 180;
      const x = seite === 1 ? cx + r * Math.cos(w) : cx - r * Math.cos(w);
      const y = cy + r * Math.sin(w);
      const nx = seite === 1 ? Math.cos(w) : -Math.cos(w); const ny = Math.sin(w);
      // Die Blattrichtung folgt dem Zweig nach oben; aussen und innen abwechselnd.
      const richtung = seite === 1 ? g : 180 - g;
      const gross = 40 - t * 12;
      const aussen = i % 2 === 0;
      const ab = aussen ? 22 : -20;
      teile.push(blatt(x + nx * ab, y + ny * ab, richtung + (aussen ? 1 : -1) * seite * 28, gross));
    }
  }
  const schild = SCHILD.map(([x, y]) => [x + 140, y + 70] as const);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="940" viewBox="0 0 1000 940">
<defs><linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${GOLD_HELL}"/><stop offset=".55" stop-color="${GOLD}"/><stop offset="1" stop-color="#b8892f"/></linearGradient></defs>
${teile.join('')}
<path d="${schildPfad(schild)}" fill="none" stroke="url(#gold)" stroke-width="24" stroke-linejoin="round"/>
</svg>`;
}

/** Drei kleine Sterne (als SVG - die Schriften haben kein Sternzeichen). */
const STERNE = `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="150" height="40" viewBox="0 0 150 40">${[20, 75, 130].map((x, i) => `<path transform="translate(${x - 18} 2) scale(${1.5})" opacity="${1 - i * 0.25}" d="M12 1l3.1 7.3 7.9.6-6 5.2 1.8 7.7L12 17.8 5.2 21.8 7 14.1 1 8.9l7.9-.6z" fill="${GOLD}"/>`).join('')}</svg>`).toString('base64')}`;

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

export async function GET(request: Request) {
  const url = new URL(request.url);
  const p = url.searchParams;
  const art = p.get('art') === 'sieger' ? 'sieger' : 'nominiert';
  const admin = await istAdminAnfrage();
  if (!admin && !awardsOeffentlich()) return new Response('Not found', { status: 404 });
  const roh = await liesAwards();
  const k0 = roh.kategorien.find((x) => x.id === p.get('kategorie'));
  if (!k0) return new Response('Not found', { status: 404 });
  const offen = enthuellt(roh, k0);
  if (art === 'sieger' && !offen && !admin) return new Response('Not revealed yet', { status: 404 });
  const sicht = await mitAktuellenFotos(admin ? roh : oeffentlicheSicht(roh));
  const k = sicht.kategorien.find((x) => x.id === k0.id) as Kategorie;

  let gezeigt: Nominierter[] = k.nominierte;
  if (art === 'sieger') {
    let zahlen: Record<string, number> = {};
    try { zahlen = auszaehlen(await liesAlleStimmen(roh)).gesamt[k.id] ?? {}; } catch { /* ohne Zahlen */ }
    const id = siegerVon(k0, zahlen);
    gezeigt = k.nominierte.filter((n) => n.id === id);
  }

  const ursprung = url.origin;
  const [logoRoh, pokalRoh, anton, figtree] = await Promise.all([
    bytes('/logos/CompHub-Logo-frei.png', ursprung), bytes('/awards/pokal.webp', ursprung), schrift('Anton', 400), schrift('Figtree', 700),
  ]);
  const logo = logoRoh ? daten(await sharp(logoRoh).resize({ width: 220, withoutEnlargement: true }).png().toBuffer()) : null;
  const pokal = pokalRoh ? daten(await sharp(pokalRoh).resize({ height: 1000 }).png().toBuffer()) : null;
  const fonts = [
    ...(anton ? [{ name: 'Anton', data: anton, weight: 400 as const }] : []),
    ...(figtree ? [{ name: 'Figtree', data: figtree, weight: 700 as const }] : []),
  ];
  const { gold, weiss } = titelZeilen(k.name);
  const zeilen = gold.length + weiss.length;
  const groesse = zeilen >= 5 ? 128 : zeilen === 4 ? 150 : 176;
  const sieger = art === 'sieger';
  const phase = phaseVon(roh);
  const endeText = roh.phasen.abstimmung.ende ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'Europe/Berlin' }).format(new Date(Date.parse(roh.phasen.abstimmung.ende) - 1)) : null;

  // Rechte Seite
  let rechts: ReactNode;
  if (sieger && gezeigt.length) {
    const personen = personenVon(gezeigt[0]);
    const fotos = await Promise.all(personen.map(async (x) => bytes(x.bild, ursprung)));
    const hatFoto = fotos.some(Boolean);
    const schild = await schildBild(fotos);
    rechts = (
      <div style={{ position: 'absolute', left: 900, top: 40, width: 1000, height: 1000, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div style={{ position: 'relative', width: 1000, height: 820, display: 'flex' }}>
          <img src={schild} width={SW * 0.86} height={SH * 0.86} style={{ position: 'absolute', left: 140 * 0.86 + 70, top: 70 * 0.86, width: SW * 0.86, height: SH * 0.86 }} />
          {!hatFoto && (
            <div style={{ position: 'absolute', left: 190, top: 150, width: 620, height: 520, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', fontFamily: 'Anton', fontSize: 110, color: '#e0f2fe', lineHeight: 1 }}>{gezeigt[0].name.toUpperCase()}</div>
          )}
          <img src={daten(Buffer.from(kranzSvg()), 'image/svg+xml')} width={860} height={808} style={{ position: 'absolute', left: 70, top: 0, width: 860, height: 808 }} />
        </div>
        <div style={{ display: 'flex', fontFamily: 'Anton', fontSize: 66, color: '#fff', letterSpacing: 1, marginTop: 4 }}>{personen.map((x) => x.name.toUpperCase()).join('  |  ')}</div>
        <div style={{ display: 'flex', fontFamily: 'Figtree', fontSize: 34, color: '#cbd5e1', marginTop: 6 }}>{personen.filter((x) => x.x).map((x) => `@${x.x}`).join('  |  ')}</div>
      </div>
    );
  } else if (gezeigt.length) {
    const liste = gezeigt.slice(0, 10);
    const n = liste.length;
    const spalten = n <= 4 ? n : n <= 8 ? Math.ceil(n / 2) : 5;
    const reihen = Math.ceil(n / spalten);
    const breite = Math.min(250, Math.floor((960 - (spalten - 1) * 22) / spalten));
    const hoehe = Math.min(Math.round(breite * 1.28), reihen === 1 ? 420 : 300);
    const karten = await Promise.all(liste.map(async (nom) => {
      const personen = personenVon(nom);
      const teilB = Math.floor(breite / personen.length);
      const bilder = await Promise.all(personen.map(async (x) => zuschnitt(await bytes(x.bild, ursprung), teilB, hoehe)));
      return { nom, personen, teilB, bilder: bilder.map((b) => (b ? daten(b) : null)) };
    }));
    rechts = (
      <div style={{ position: 'absolute', left: 880, top: 0, width: 990, height: 1080, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        {Array.from({ length: reihen }, (_, r) => (
          <div key={r} style={{ display: 'flex', justifyContent: 'center', marginTop: r ? 26 : 0 }}>
            {karten.slice(r * spalten, r * spalten + spalten).map(({ nom, personen, teilB, bilder }, i) => (
              <div key={nom.id} style={{ display: 'flex', flexDirection: 'column', width: breite, marginLeft: i ? 22 : 0 }}>
                <div style={{ display: 'flex', width: breite, height: hoehe, borderRadius: 18, overflow: 'hidden', border: `3px solid ${GOLD}`, background: 'linear-gradient(160deg,#0f2747,#050b16)' }}>
                  {personen.map((x, j) => (bilder[j]
                    ? <img key={j} src={bilder[j] as string} width={teilB} height={hoehe} style={{ width: teilB, height: hoehe }} />
                    : (
                      <div key={j} style={{ display: 'flex', width: teilB, height: hoehe, alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: 10, fontFamily: 'Anton', fontSize: Math.max(26, Math.min(56, Math.floor(teilB / Math.max(4, x.name.length) * 1.6))), color: '#e0f2fe', lineHeight: 1 }}>{x.name.toUpperCase()}</div>
                    )))}
                </div>
                <div style={{ display: 'flex', fontFamily: 'Anton', fontSize: breite > 200 ? 34 : 28, color: '#fff', marginTop: 10, lineHeight: 1.05 }}>{nom.name.toUpperCase()}</div>
                <div style={{ display: 'flex', fontFamily: 'Figtree', fontSize: 20, color: '#94a3b8', marginTop: 4 }}>{personen.filter((x) => x.x).map((x) => `@${x.x}`).join(' · ')}</div>
              </div>
            ))}
          </div>
        ))}
      </div>
    );
  } else {
    rechts = (
      <div style={{ position: 'absolute', left: 980, top: 380, width: 800, display: 'flex', justifyContent: 'center', fontFamily: 'Anton', fontSize: 110, color: 'rgba(224,242,254,.85)' }}>{sieger ? 'WINNER TBA' : 'NOMINEES TBA'}</div>
    );
  }

  const bild = (
    <div style={{ width: B, height: H, display: 'flex', position: 'relative', background: 'linear-gradient(135deg,#04070d 0%,#0a1324 55%,#06101f 100%)', color: '#fff', fontFamily: 'Figtree' }}>
      <div style={{ position: 'absolute', left: -300, top: -340, width: 1000, height: 1000, borderRadius: 500, background: 'radial-gradient(circle, rgba(14,165,233,.28), rgba(14,165,233,0) 70%)', display: 'flex' }} />
      <div style={{ position: 'absolute', right: -300, bottom: -380, width: 1100, height: 1100, borderRadius: 550, background: `radial-gradient(circle, ${sieger ? 'rgba(233,196,106,.16)' : 'rgba(56,189,248,.12)'}, rgba(0,0,0,0) 70%)`, display: 'flex' }} />
      {pokal && <img src={pokal} width={667} height={1000} style={{ position: 'absolute', left: 560, top: 60, width: 667, height: 1000, opacity: 0.09 }} />}
      {pokal && <img src={pokal} width={400} height={600} style={{ position: 'absolute', left: 1580, top: 520, width: 400, height: 600, opacity: 0.06 }} />}

      <div style={{ position: 'absolute', left: 72, top: 56, display: 'flex', alignItems: 'center' }}>
        {logo && <img src={logo} width={92} height={66} style={{ width: 92, height: 66, objectFit: 'contain', marginRight: 18 }} />}
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontFamily: 'Anton', fontSize: 40, letterSpacing: 2 }}><span style={{ color: BLAU }}>COMP</span><span>HUB</span><span style={{ marginLeft: 14, color: GOLD }}>AWARDS 2026</span></div>
        </div>
      </div>
      <div style={{ position: 'absolute', right: 64, top: 64, display: 'flex', fontFamily: 'Figtree', fontSize: 26, letterSpacing: 12, color: '#cbd5e1' }}>THECOMPHUB.COM</div>

      <div style={{ position: 'absolute', left: 72, top: 0, height: H, width: 860, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', fontFamily: 'Anton', fontSize: 58, letterSpacing: 3, color: sieger ? '#fff' : BLAU, marginBottom: 10 }}>
          {sieger ? 'WINNER' : 'NOMINEES'}
          <img src={STERNE} width={150} height={40} style={{ marginLeft: 24, width: 150, height: 40 }} />
        </div>
        {gold.map((z) => <div key={z} style={{ display: 'flex', fontFamily: 'Anton', fontSize: groesse, lineHeight: 0.98, color: GOLD }}>{z}</div>)}
        {weiss.map((z) => <div key={z} style={{ display: 'flex', fontFamily: 'Anton', fontSize: groesse, lineHeight: 0.98, color: '#fff' }}>{z}</div>)}
        {!sieger && (
          <div style={{ display: 'flex', marginTop: 34 }}>
            <div style={{ display: 'flex', background: BLAU, color: '#04101f', fontFamily: 'Anton', fontSize: 40, letterSpacing: 2, padding: '10px 26px', borderRadius: 12 }}>{phase === 'abstimmung' || phase === 'vorher' ? 'VOTE NOW' : 'VOTING CLOSED'}</div>
          </div>
        )}
        {!sieger && (
          <div style={{ display: 'flex', flexDirection: 'column', marginTop: 18, fontFamily: 'Figtree', fontSize: 30, color: '#cbd5e1', lineHeight: 1.3 }}>
            <span style={{ color: '#fff' }}>thecomphub.com/awards</span>
            <span>{`Vote every day${endeText ? ` until ${endeText}` : ''}`}</span>
          </div>
        )}
      </div>
      {rechts}
      <div style={{ position: 'absolute', left: 0, bottom: 0, width: B, height: 12, display: 'flex', background: sieger ? `linear-gradient(90deg, ${GOLD}, ${GOLD_HELL}, ${GOLD})` : `linear-gradient(90deg, ${BLAU}, ${GOLD})` }} />
    </div>
  );

  const antwort = new ImageResponse(bild, { width: B, height: H, fonts });
  antwort.headers.set('Cache-Control', admin ? 'private, no-store' : 'public, max-age=600');
  if (p.get('download')) antwort.headers.set('Content-Disposition', `attachment; filename="comphub-awards-2026-${k.id}-${sieger ? 'winner' : 'nominees'}.png"`);
  return antwort;
}
