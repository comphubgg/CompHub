import { useEffect, useRef, useState } from 'react';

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
 * wie CSS-Filter, der Bildrand laeuft weich ins Meer aus (Meerfarbe am Bildrand gemessen). Ohne WebGL2 ein normales <img>.
 */

export interface Sicht { s: number; tx: number; ty: number }
export interface BildInfo { breite: number; hoehe: number; meer: [number, number, number]; land: { l: number; o: number; r: number; u: number } | null }

const VS = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float;
uniform sampler2D bild; uniform vec2 texGroesse; uniform vec2 leinwand; uniform float dpr;
uniform vec3 sicht; // tx, ty, kante (CSS-Pixel)
uniform vec3 regler; // hell, kontrast, saett
uniform vec3 meer;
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
  vec4 c;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) c = vec4(meer, 1.0);
  else {
    float texProPx = texGroesse.x / (sicht.z * dpr);
    float vergr = 1.0 / texProPx;
    if (vergr < 1.1) c = texture(bild, uv);
    else if (vergr < 2.5) c = catmullRom(uv);
    else c = mix(catmullRom(uv), bSpline(uv), smoothstep(2.5, 4.5, vergr));
    c.rgb = mix(meer, c.rgb, c.a); c.a = 1.0;
    // weicher Rand (4 % je Seite) ins Meer
    vec2 r = smoothstep(vec2(0.0), vec2(0.04), uv) * smoothstep(vec2(0.0), vec2(0.04), 1.0 - uv);
    c.rgb = mix(meer, c.rgb, r.x * r.y);
  }
  vec3 g = c.rgb * regler.x;
  g = (g - 0.5) * regler.y + 0.5;
  float l = dot(g, vec3(0.2126, 0.7152, 0.0722));
  g = mix(vec3(l), g, regler.z);
  farbe = vec4(clamp(g, 0.0, 1.0), 1.0);
}`;

/** Meerfarbe (Mittel des Bildrands) und die Landflaeche (Anteil 0..1) aus einer kleinen Kopie des Bildes. */
function vermessen(img: HTMLImageElement): Pick<BildInfo, 'meer' | 'land'> {
  const N = 128; const c = document.createElement('canvas'); c.width = N; c.height = N;
  const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, 0, 0, N, N);
  const d = g.getImageData(0, 0, N, N).data;
  let sr = 0, sg = 0, sb = 0, n = 0;
  for (let i = 0; i < N; i += 1) for (const [x, y] of [[i, 1], [i, N - 2], [1, i], [N - 2, i]]) { const k = (y * N + x) * 4; sr += d[k]; sg += d[k + 1]; sb += d[k + 2]; n += 1; }
  const meer: [number, number, number] = [sr / n / 255, sg / n / 255, sb / n / 255];
  // Land je Spalte/Zeile zaehlen; Rauschen (einzelne Punkte) und Weiss (Wolken-Deko am Bildrand) zaehlen nicht
  const sp = new Array<number>(N).fill(0); const ze = new Array<number>(N).fill(0);
  for (let y = 0; y < N; y += 1) for (let x = 0; x < N; x += 1) {
    const k = (y * N + x) * 4; const R = d[k], G = d[k + 1], B = d[k + 2];
    // Wasser ist deutlich blauer als rot und mindestens so blau wie gruen (wie app/bilder/[datei] auf main) - alles andere ist Land
    if (B > R + 25 && B > G - 10) continue;
    if (Math.abs(R - meer[0] * 255) + Math.abs(G - meer[1] * 255) + Math.abs(B - meer[2] * 255) < 40) continue;
    if (Math.min(R, G, B) > 205) continue;
    sp[x] += 1; ze[y] += 1;
  }
  const erst = (a: number[]) => a.findIndex((v) => v >= 2); const letzt = (a: number[]) => N - 1 - [...a].reverse().findIndex((v) => v >= 2);
  const l = erst(sp), r = letzt(sp), o = erst(ze), u = letzt(ze);
  return { meer, land: l >= 0 && o >= 0 && r > l && u > o ? { l: l / N, o: o / N, r: (r + 1) / N, u: (u + 1) / N } : null };
}

const BILDER = new Map<string, Promise<{ img: HTMLImageElement; info: BildInfo }>>();
export function bildLaden(src: string) {
  let p = BILDER.get(src);
  if (!p) {
    p = (async () => {
      const img = new Image(); img.decoding = 'async'; img.src = src; await img.decode();
      return { img, info: { breite: img.naturalWidth, hoehe: img.naturalHeight, ...vermessen(img) } };
    })();
    p.catch(() => BILDER.delete(src));
    BILDER.set(src, p);
  }
  return p;
}

interface Props { src: string; sicht: Sicht; kante: number; filter: { hell: number; kontrast: number; saett: number }; geladen: (info: BildInfo) => void }

export default function KartenLeinwand({ src, sicht, kante, filter, geladen }: Props) {
  const leinwand = useRef<HTMLCanvasElement>(null);
  const gl = useRef<{ g: WebGL2RenderingContext; prog: WebGLProgram; tex: WebGLTexture; u: Record<string, WebGLUniformLocation | null> } | null>(null);
  const [ohneGl, setOhneGl] = useState(false);
  const [bild, setBild] = useState<{ src: string; img: HTMLImageElement; info: BildInfo } | null>(null);
  const [groesse, setGroesse] = useState({ b: 0, h: 0, dpr: 1 });
  const geladenRef = useRef(geladen); geladenRef.current = geladen;

  // Bild laden
  useEffect(() => {
    let weg = false;
    bildLaden(src).then(({ img, info }) => { if (weg) return; setBild({ src, img, info }); geladenRef.current(info); }).catch(() => {});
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
    const tex = g.createTexture()!;
    const u = Object.fromEntries(['bild', 'texGroesse', 'leinwand', 'dpr', 'sicht', 'regler', 'meer'].map((n) => [n, g.getUniformLocation(prog, n)]));
    gl.current = { g, prog, tex, u };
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
    const { g, tex } = x;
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
    const x = gl.current; const c = leinwand.current; if (!x || !c || !bild || !groesse.b) return;
    const { g, u } = x;
    const W = Math.round(groesse.b * groesse.dpr); const H = Math.round(groesse.h * groesse.dpr);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    g.viewport(0, 0, W, H);
    g.uniform1i(u.bild, 0); g.uniform2f(u.texGroesse, bild.info.breite, bild.info.hoehe); g.uniform2f(u.leinwand, W, H); g.uniform1f(u.dpr, groesse.dpr);
    g.uniform3f(u.sicht, sicht.tx, sicht.ty, kante); g.uniform3f(u.regler, filter.hell / 100, filter.kontrast / 100, filter.saett / 100);
    g.uniform3f(u.meer, ...bild.info.meer);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  }, [bild, groesse, sicht, kante, filter]);

  const meer = bild ? `rgb(${bild.info.meer.map((v) => Math.round(v * 255)).join(',')})` : '#0d5197';
  if (ohneGl) {
    return (
      <div className="absolute inset-0 overflow-hidden" style={{ background: meer }}>
        {bild && <img src={bild.src} alt="" draggable={false} className="absolute left-0 top-0 max-w-none origin-top-left" style={{ width: kante, height: kante, transform: `translate(${sicht.tx}px, ${sicht.ty}px)`, filter: `brightness(${filter.hell}%) contrast(${filter.kontrast}%) saturate(${filter.saett}%)` }} />}
      </div>
    );
  }
  return <canvas ref={leinwand} className="absolute inset-0 h-full w-full" style={{ background: meer }} aria-label="Map" role="img" />;
}
