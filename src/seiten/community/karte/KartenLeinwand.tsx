import { useEffect, useMemo, useRef, useState } from 'react';

/*
 * Das Kartenbild (Betreiber 5.12.2026: "verschwommen, man kann nicht so weit hineinzoomen wie bei fortnite.gg").
 *
 * Es gibt kein schaerferes Bild, das wir verwenden duerfen: fortnite-api.com liefert Epics Karte mit 2048 x 2048 Punkten (map.png); die Variante
 * map_4096.png dort ist dasselbe Bild hochgerechnet (nachgemessen 5.12.2026: nicht mehr Einzelheiten als 2048 bicubisch vergroessert). Die
 * Reload-Inseln haben 2048, die alten Saisons 1600-2048. fortnite.gg zeigt eigene Kacheln aus den Spieldateien - die verwenden wir nicht.
 *
 * Darum wird hier nur so gut wie moeglich GEZEICHNET (keine erfundene Schaerfe): WebGL2, beim Vergroessern bikubisch (Catmull-Rom statt der
 * verwaschenen, kantigen bilinearen Vergroesserung des Browsers), ganz nah weich (B-Spline - das Quellbild hat sichtbare 8x8-Bloecke einer
 * frueheren Kompression, die sonst als Kacheln auftauchen), beim Verkleinern mit Mipmaps (kein Flimmern). Helligkeit/Kontrast/Saettigung
 * wie CSS-Filter. Ohne WebGL2 ein normales <img>.
 *
 * Rahmen (Betreiber 6.12.2026, wie fortnite.gg): die Insel gross und mittig auf dunklem, neutralem Grund, das Meer laeuft weich hinein - kein
 * hartes Quadrat, keine blaue Flaeche. Dafuer eine Landmaske aus einer kleinen Kopie des Bildes (vermessen): Land = alles, was nicht deutlich
 * blaues Wasser ist (Wolken und Schnee zaehlen als Land); die Hauptinsel ist die groesste zusammenhaengende Flaeche, dazu, was hoechstens NAH
 * von ihr entfernt liegt. Sichtbar bleibt das Bild bis RAND_VOLL hinter der Kueste, bis RAND_AUS laeuft es aus. Kleine Inseln weit draussen (die Starter-Insel
 * der Reload-Karten) liegen damit im Dunkeln. Eingepasst wird auf die Hauptinsel (land).
 *
 * Nachgeschaerft 6.12.2026 (Betreiber: "the whole map area is still flat bright blue", Vorbild fortnite.gg): offenes Meer wird dunkel - die Maske
 * hat einen zweiten Kanal (G = wie weit offenes Meer: 0 an der Kueste, 1 ab MEER_DUNKEL), der Shader zieht das Wasser dort zum Hintergrund hin.
 * Flaches Wasser an der Kueste, Fluesse und Seen bleiben hell; der helle Saum ist schmal (RAND_VOLL/RAND_AUS kleiner). Wasser erkennt die Maske an
 * der allgemeinen Blau-Regel UND an der Farbe des Meeres dieses Bildes (Mittel des Bildrands - gemessen je Bild).
 */
export const HINTERGRUND: [number, number, number] = [13, 16, 24];
/** Abstand zur Kueste (Anteil der Bildkante), bis zu dem das Bild voll sichtbar ist bzw. ganz ausgelaufen ist */
const RAND_VOLL = 0.012; const RAND_AUS = 0.05;
/** ab diesem Abstand zur Kueste (Anteil der Bildkante) ist das Meer ganz abgedunkelt */
const MEER_HELL = 0.003; const MEER_DUNKEL = 0.022;
/** Inselchen bis zu diesem Abstand (Anteil der Bildkante) gehoeren zur Hauptinsel */
const NAH = 0.045;

export interface Sicht { s: number; tx: number; ty: number }
export interface BildInfo { breite: number; hoehe: number; land: { l: number; o: number; r: number; u: number } | null; maske: HTMLCanvasElement }

const VS = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float;
uniform sampler2D bild; uniform vec2 texGroesse; uniform vec2 leinwand; uniform float dpr;
uniform vec3 sicht; // tx, ty, kante (CSS-Pixel)
uniform vec3 regler; // hell, kontrast, saett
uniform vec3 grund;
uniform sampler2D maske;
out vec4 farbe;
vec4 catmullRom(vec2 uv) {
  vec2 sp = uv * texGroesse; vec2 t1 = floor(sp - 0.5) + 0.5; vec2 f = sp - t1;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)); vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f)); vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2; vec2 t12 = (t1 + w2 / w12) / texGroesse; vec2 t0 = (t1 - 1.0) / texGroesse; vec2 t3 = (t1 + 2.0) / texGroesse;
  vec4 r = vec4(0.0);
  r += textureLod(bild, vec2(t0.x, t0.y), 0.0) * w0.x * w0.y;   r += textureLod(bild, vec2(t12.x, t0.y), 0.0) * w12.x * w0.y;  r += textureLod(bild, vec2(t3.x, t0.y), 0.0) * w3.x * w0.y;
  r += textureLod(bild, vec2(t0.x, t12.y), 0.0) * w0.x * w12.y; r += textureLod(bild, vec2(t12.x, t12.y), 0.0) * w12.x * w12.y; r += textureLod(bild, vec2(t3.x, t12.y), 0.0) * w3.x * w12.y;
  r += textureLod(bild, vec2(t0.x, t3.y), 0.0) * w0.x * w3.y;   r += textureLod(bild, vec2(t12.x, t3.y), 0.0) * w12.x * w3.y;  r += textureLod(bild, vec2(t3.x, t3.y), 0.0) * w3.x * w3.y;
  return clamp(r, 0.0, 1.0);
}
// kubischer B-Spline (4 bilineare Zugriffe): glaettet - weit vergroessert sieht man sonst die 8x8-Bloecke der Kompression im Quellbild
vec4 bSpline(vec2 uv) {
  vec2 sp = uv * texGroesse - 0.5; vec2 i = floor(sp); vec2 f = sp - i; vec2 f2 = f * f; vec2 f3 = f2 * f;
  vec2 w0 = (-f3 + 3.0 * f2 - 3.0 * f + 1.0) / 6.0; vec2 w1 = (3.0 * f3 - 6.0 * f2 + 4.0) / 6.0;
  vec2 w2 = (-3.0 * f3 + 3.0 * f2 + 3.0 * f + 1.0) / 6.0; vec2 w3 = f3 / 6.0;
  vec2 g0 = w0 + w1; vec2 g1 = w2 + w3;
  vec2 h0 = (i - 1.0 + w1 / g0 + 0.5) / texGroesse; vec2 h1 = (i + 1.0 + w3 / g1 + 0.5) / texGroesse;
  return g0.y * (g0.x * textureLod(bild, vec2(h0.x, h0.y), 0.0) + g1.x * textureLod(bild, vec2(h1.x, h0.y), 0.0))
       + g1.y * (g0.x * textureLod(bild, vec2(h0.x, h1.y), 0.0) + g1.x * textureLod(bild, vec2(h1.x, h1.y), 0.0));
}
void main() {
  vec2 css = vec2(gl_FragCoord.x, leinwand.y - gl_FragCoord.y) / dpr;
  vec2 uv = (css - sicht.xy) / sicht.z;
  vec3 g = grund;
  if (uv.x >= 0.0 && uv.y >= 0.0 && uv.x <= 1.0 && uv.y <= 1.0) {
    float texProPx = texGroesse.x / (sicht.z * dpr);
    float vergr = 1.0 / texProPx;
    vec4 c;
    if (vergr < 1.1) c = texture(bild, uv);
    else if (vergr < 2.5) c = catmullRom(uv);
    else c = mix(catmullRom(uv), bSpline(uv), smoothstep(2.5, 4.5, vergr));
    vec3 b = c.rgb * regler.x;
    b = (b - 0.5) * regler.y + 0.5;
    float l = dot(b, vec3(0.2126, 0.7152, 0.0722));
    b = clamp(mix(vec3(l), b, regler.z), 0.0, 1.0);
    // Landmaske (weich) und ein schmaler Auslauf am Bildrand
    vec2 mw = texture(maske, uv).rg;
    float m = mw.x;
    // offenes Meer abdunkeln (zum Hintergrund hin, leicht blaugrau), flaches Wasser an der Kueste bleibt
    b = mix(b, grund, 0.72 * mw.y);
    vec2 r = smoothstep(vec2(0.0), vec2(0.025), uv) * smoothstep(vec2(0.0), vec2(0.025), 1.0 - uv);
    g = mix(grund, b, m * r.x * r.y * c.a);
  }
  farbe = vec4(g, 1.0);
}`;

/** Land, Hauptinsel und weiche Landmaske aus einer kleinen Kopie des Bildes (siehe oben). */
const N = 256;
export function vermessen(img: CanvasImageSource): Pick<BildInfo, 'land' | 'maske'> {
  const c = document.createElement('canvas'); c.width = N; c.height = N;
  const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, 0, 0, N, N);
  const d = g.getImageData(0, 0, N, N).data;
  // Wasser: deutlich blau (wie app/bilder/[datei] auf main) UND kraeftig gefaerbt - helle, blasse Flaechen (Wolken, Nebel, Schnee) sind Land
  // Die Meeresfarbe dieses Bildes: Mittel der blauen Punkte am Bildrand (fast immer offenes Meer)
  let mr = 0, mgr = 0, mb = 0, mn = 0;
  for (let k = 0; k < N; k += 1) for (const i of [k, (N - 1) * N + k, k * N, k * N + N - 1]) {
    const R = d[i * 4], G = d[i * 4 + 1], B = d[i * 4 + 2];
    if (B > R + 15 && B > G - 20) { mr += R; mgr += G; mb += B; mn += 1; }
  }
  const meer = mn > N ? [mr / mn, mgr / mn, mb / mn] : null;
  const land = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i += 1) {
    const R = d[i * 4], G = d[i * 4 + 1], B = d[i * 4 + 2];
    const hi = Math.max(R, G, B); const sat = hi ? (hi - Math.min(R, G, B)) / hi : 0;
    const blau = B > R + 25 && B > G - 10 && sat > 0.28;
    const wieMeer = meer !== null && Math.abs(R - meer[0]) + Math.abs(G - meer[1]) + Math.abs(B - meer[2]) < 45;
    land[i] = blau || wieMeer ? 0 : 1;
  }
  // zusammenhaengende Flaechen (4er-Nachbarschaft)
  const nr = new Int32Array(N * N).fill(-1); const groesse: number[] = []; const stapel: number[] = [];
  for (let i = 0; i < N * N; i += 1) {
    if (!land[i] || nr[i] >= 0) continue;
    const k = groesse.length; let n = 0; nr[i] = k; stapel.push(i);
    while (stapel.length) {
      const j = stapel.pop()!; n += 1; const x = j % N; const y = (j / N) | 0;
      for (const q of [x > 0 ? j - 1 : -1, x < N - 1 ? j + 1 : -1, y > 0 ? j - N : -1, y < N - 1 ? j + N : -1]) if (q >= 0 && land[q] && nr[q] < 0) { nr[q] = k; stapel.push(q); }
    }
    groesse.push(n);
  }
  const groesste = groesse.length ? Math.max(...groesse) : 0;
  const haupt = groesse.indexOf(groesste);
  // Abstand zur Flaeche (zwei Durchgaenge, Schachbrett-Abstand 1 / 1,4)
  const INF = 1e9; const D = Math.SQRT2;
  const abstand = (drin: (i: number) => boolean) => {
    const ab = new Float32Array(N * N);
    for (let i = 0; i < N * N; i += 1) ab[i] = drin(i) ? 0 : INF;
    for (let y = 0; y < N; y += 1) for (let x = 0; x < N; x += 1) {
      const i = y * N + x; let v = ab[i];
      if (x > 0) v = Math.min(v, ab[i - 1] + 1); if (y > 0) v = Math.min(v, ab[i - N] + 1);
      if (x > 0 && y > 0) v = Math.min(v, ab[i - N - 1] + D); if (x < N - 1 && y > 0) v = Math.min(v, ab[i - N + 1] + D);
      ab[i] = v;
    }
    for (let y = N - 1; y >= 0; y -= 1) for (let x = N - 1; x >= 0; x -= 1) {
      const i = y * N + x; let v = ab[i];
      if (x < N - 1) v = Math.min(v, ab[i + 1] + 1); if (y < N - 1) v = Math.min(v, ab[i + N] + 1);
      if (x < N - 1 && y < N - 1) v = Math.min(v, ab[i + N + 1] + D); if (x > 0 && y < N - 1) v = Math.min(v, ab[i + N - 1] + D);
      ab[i] = v;
    }
    return ab;
  };
  // Hauptinsel und, was nah an ihr liegt (vorgelagerte Inselchen, Stege); weit draussen (Starter-Insel) bleibt weg
  const zurHaupt = abstand((i) => nr[i] === haupt);
  const naechst = new Float32Array(groesse.length).fill(INF);
  for (let i = 0; i < N * N; i += 1) if (nr[i] >= 0) naechst[nr[i]] = Math.min(naechst[nr[i]], zurHaupt[i]);
  const behalten = groesse.map((n, k) => k === haupt || (n >= 3 && naechst[k] <= NAH * N));
  let l = N, o = N, r = -1, u = -1;
  for (let i = 0; i < N * N; i += 1) {
    if (nr[i] < 0 || !behalten[nr[i]]) continue;
    const x = i % N; const y = (i / N) | 0; l = Math.min(l, x); r = Math.max(r, x); o = Math.min(o, y); u = Math.max(u, y);
  }
  const ab = abstand((i) => nr[i] >= 0 && behalten[nr[i]]);
  const maske = document.createElement('canvas'); maske.width = N; maske.height = N;
  const mg = maske.getContext('2d')!; const md = mg.createImageData(N, N);
  const a0 = RAND_VOLL * N; const a1 = RAND_AUS * N; const w0 = MEER_HELL * N; const w1 = MEER_DUNKEL * N;
  const glatt = (t: number) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };
  for (let i = 0; i < N * N; i += 1) {
    const v = groesste ? Math.round(255 * (1 - glatt((ab[i] - a0) / (a1 - a0)))) : 255;
    // offenes Meer: nur Wasser (nicht Land), je weiter von der Kueste, desto dunkler
    const w = groesste && !land[i] ? Math.round(255 * glatt((ab[i] - w0) / (w1 - w0))) : 0;
    md.data[i * 4] = v; md.data[i * 4 + 1] = w; md.data[i * 4 + 2] = 0; md.data[i * 4 + 3] = 255;
  }
  mg.putImageData(md, 0, 0);
  return { maske, land: r > l && u > o ? { l: l / N, o: o / N, r: (r + 1) / N, u: (u + 1) / N } : null };
}

/** Der Schleier ueber offenem Meer (Hintergrundfarbe, Deckkraft aus dem G-Kanal der Maske) - wie im Shader, fuer PNG-Export und <img>-Ersatz. */
const MEER_DECKKRAFT = 0.72;
export function meerSchleier(maske: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = maske.width; c.height = maske.height;
  const g = c.getContext('2d')!; g.drawImage(maske, 0, 0); const d = g.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) {
    d.data[i + 3] = Math.round(d.data[i + 1] * MEER_DECKKRAFT); d.data[i] = HINTERGRUND[0]; d.data[i + 1] = HINTERGRUND[1]; d.data[i + 2] = HINTERGRUND[2];
  }
  g.putImageData(d, 0, 0); return c;
}

const BILDER = new Map<string, Promise<{ img: HTMLImageElement; info: BildInfo }>>();
export function bildLaden(src: string) {
  let p = BILDER.get(src);
  if (!p) {
    p = (async () => {
      const img = new Image(); img.decoding = 'async';
      // decode() lehnt manche grossen Bilder ab, obwohl sie laden - dann auf onload warten
      await new Promise<void>((ok, fehler) => { img.onload = () => ok(); img.onerror = () => fehler(new Error('Bild')); img.src = src; });
      await img.decode().catch(() => {});
      return { img, info: { breite: img.naturalWidth, hoehe: img.naturalHeight, ...vermessen(img) } };
    })();
    p.catch(() => BILDER.delete(src));
    BILDER.set(src, p);
  }
  return p;
}

interface Props { src: string; sicht: Sicht; kante: number; filter: { hell: number; kontrast: number; saett: number }; geladen: (info: BildInfo) => void; fehler?: () => void }

export default function KartenLeinwand({ src, sicht, kante, filter, geladen, fehler }: Props) {
  const leinwand = useRef<HTMLCanvasElement>(null);
  const gl = useRef<{ g: WebGL2RenderingContext; prog: WebGLProgram; tex: WebGLTexture; texMaske: WebGLTexture; u: Record<string, WebGLUniformLocation | null> } | null>(null);
  const [ohneGl, setOhneGl] = useState(false);
  const [bild, setBild] = useState<{ src: string; img: HTMLImageElement; info: BildInfo } | null>(null);
  const [groesse, setGroesse] = useState({ b: 0, h: 0, dpr: 1 });
  const geladenRef = useRef(geladen); geladenRef.current = geladen;
  const fehlerRef = useRef(fehler); fehlerRef.current = fehler;

  // Bild laden - waehrenddessen bleibt die alte Insel NICHT stehen (Betreiber 6.12.2026: "Umschalten geht bei manchen Reload-Inseln nicht" -
  // es dauerte nur, bis das grosse Bild da war, und so lange sah man die vorige Insel)
  useEffect(() => {
    let weg = false;
    setBild((b) => (b && b.src !== src ? null : b));
    bildLaden(src).then(({ img, info }) => { if (weg) return; setBild({ src, img, info }); geladenRef.current(info); }).catch(() => { if (!weg) fehlerRef.current?.(); });
    return () => { weg = true; };
  }, [src]);

  // WebGL einrichten
  useEffect(() => {
    const c = leinwand.current; if (!c) return undefined;
    const g = c.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false, preserveDrawingBuffer: false });
    if (!g) { setOhneGl(true); return undefined; }
    const shader = (art: number, text: string) => { const s = g.createShader(art)!; g.shaderSource(s, text); g.compileShader(s); return s; };
    const prog = g.createProgram()!; g.attachShader(prog, shader(g.VERTEX_SHADER, VS)); g.attachShader(prog, shader(g.FRAGMENT_SHADER, FS)); g.linkProgram(prog);
    if (!g.getProgramParameter(prog, g.LINK_STATUS)) { console.warn('Karte: WebGL-Shader', g.getProgramInfoLog(prog)); setOhneGl(true); return undefined; }
    g.useProgram(prog);
    const buf = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, buf); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
    const ort = g.getAttribLocation(prog, 'p'); g.enableVertexAttribArray(ort); g.vertexAttribPointer(ort, 2, g.FLOAT, false, 0, 0);
    const tex = g.createTexture()!; const texMaske = g.createTexture()!;
    const u = Object.fromEntries(['bild', 'maske', 'texGroesse', 'leinwand', 'dpr', 'sicht', 'regler', 'grund'].map((n) => [n, g.getUniformLocation(prog, n)]));
    gl.current = { g, prog, tex, texMaske, u };
    const verloren = (e: Event) => { e.preventDefault(); setOhneGl(true); };
    c.addEventListener('webglcontextlost', verloren);
    return () => { c.removeEventListener('webglcontextlost', verloren); gl.current = null; };
  }, []);

  // Groesse der Leinwand
  useEffect(() => {
    const c = leinwand.current; if (!c) return undefined;
    const ro = new ResizeObserver(() => setGroesse({ b: c.clientWidth, h: c.clientHeight, dpr: Math.min(3, window.devicePixelRatio || 1) }));
    ro.observe(c); return () => ro.disconnect();
  }, [ohneGl]);

  // Textur hochladen, wenn ein neues Bild da ist
  const texFuer = useRef<string | null>(null);
  useEffect(() => {
    const x = gl.current; if (!x || !bild || texFuer.current === bild.src) return;
    const { g, tex, texMaske } = x;
    g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, texMaske);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, bild.info.maske);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, tex);
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, bild.img);
    g.generateMipmap(g.TEXTURE_2D);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    texFuer.current = bild.src;
  }, [bild, ohneGl]);

  // Zeichnen (ein Rechteck, bei jeder Aenderung der Sicht)
  useEffect(() => {
    const x = gl.current; const c = leinwand.current; if (!x || !c || !groesse.b) return;
    const { g, u } = x;
    const W = Math.round(groesse.b * groesse.dpr); const H = Math.round(groesse.h * groesse.dpr);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    g.viewport(0, 0, W, H);
    if (!bild || texFuer.current !== bild.src) { g.clearColor(HINTERGRUND[0] / 255, HINTERGRUND[1] / 255, HINTERGRUND[2] / 255, 1); g.clear(g.COLOR_BUFFER_BIT); return; }
    g.uniform1i(u.bild, 0); g.uniform1i(u.maske, 1); g.uniform2f(u.texGroesse, bild.info.breite, bild.info.hoehe); g.uniform2f(u.leinwand, W, H); g.uniform1f(u.dpr, groesse.dpr);
    g.uniform3f(u.sicht, sicht.tx, sicht.ty, kante); g.uniform3f(u.regler, filter.hell / 100, filter.kontrast / 100, filter.saett / 100);
    g.uniform3f(u.grund, HINTERGRUND[0] / 255, HINTERGRUND[1] / 255, HINTERGRUND[2] / 255);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  }, [bild, groesse, sicht, kante, filter]);

  const grund = `rgb(${HINTERGRUND.join(',')})`;
  // ohne WebGL: dieselbe Maske als CSS-Maske (Deckkraft statt Helligkeit)
  const cssMaske = useMemo(() => {
    if (!ohneGl || !bild) return null;
    const m = bild.info.maske; const c = document.createElement('canvas'); c.width = m.width; c.height = m.height;
    const g = c.getContext('2d')!; g.drawImage(m, 0, 0); const d = g.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < d.data.length; i += 4) { d.data[i + 3] = d.data[i]; d.data[i] = 255; d.data[i + 1] = 255; d.data[i + 2] = 255; }
    g.putImageData(d, 0, 0); return { maske: `url(${c.toDataURL()})`, meer: `url(${meerSchleier(m).toDataURL()})` };
  }, [ohneGl, bild]);
  if (ohneGl) {
    return (
      <div className="absolute inset-0 overflow-hidden" style={{ background: grund }}>
        {bild && <img src={bild.src} alt="" draggable={false} className="absolute left-0 top-0 max-w-none origin-top-left" style={{ width: kante, height: kante, transform: `translate(${sicht.tx}px, ${sicht.ty}px)`, filter: `brightness(${filter.hell}%) contrast(${filter.kontrast}%) saturate(${filter.saett}%)`, ...(cssMaske ? { maskImage: cssMaske.maske, WebkitMaskImage: cssMaske.maske, maskSize: '100% 100%', WebkitMaskSize: '100% 100%' } : {}) }} />}
        {bild && cssMaske && <div className="pointer-events-none absolute left-0 top-0 origin-top-left" style={{ width: kante, height: kante, transform: `translate(${sicht.tx}px, ${sicht.ty}px)`, backgroundImage: cssMaske.meer, backgroundSize: '100% 100%' }} />}
      </div>
    );
  }
  return <canvas ref={leinwand} className="absolute inset-0 h-full w-full" style={{ background: grund }} aria-label="Map" role="img" />;
}
