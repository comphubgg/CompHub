#!/usr/bin/env node
/*
 * Truhen und Munitionskisten je Insel aus UNSEREN Cup-Replays (Betreiber 6.12.2026: "Reload: chests from our own cup replays per island, built like
 * S43 BR ... make S44 BR chests appear automatically once S44 cup replays exist").
 *
 * Quelle: die voll ausgelesenen Replays (scripts/replay-voll-holen.mjs auf main) - Index "replay-voll__index.json" am Release "daten", die Matches als
 * Anhaenge der Releases "daten-replayvoll-<Monat>[-b ...]". Nur unsere eigene Auswertung, nichts aus den Spieldateien, nichts von fremden Seiten.
 * Eine "Truhe" ist die Stelle, an der ein Spieler aus einem Behaelter aufhob (der Leser: Aufheben binnen 4 s / 7 m an einem Behaelter) - also ungefaehr.
 *
 * Ablauf:
 *   1. Matches mit Truhen (mitTruhen) der Saison waehlen, nach Insel (Playlist: "_RE_SourSpawnSolo" -> SourSpawn, ohne Reload-Code -> "BR").
 *   2. Je Match Punkte derselben Art binnen 4 m zu einem zusammenlegen (eine Truhe oeffnet sich je Match nur einmal).
 *   3. Ueber alle Matches binnen 4 m (gleiche Art, Hoehe < 2,5 m) zusammenlegen, je Match hoechstens einmal: geoeffnet = in wie vielen Matches.
 *      Die Seite legt danach noch Punkte bis 8 m zusammen (src/seiten/community/karte/kistenZusammenfassen.ts) und zeigt erst ab 3 Matches.
 *   4. Bruchstuecke einer Truhe (bis 15 m, fast nie im selben Match) zusammenlegen - siehe bruchstuecke().
 *   5. Beute: was der Oeffner binnen 4 s und 7 m aufhob.
 *
 * Ausgabe: src/seiten/community/karte/kisten/<schluessel>.json - "br-s44" fuer Battle Royale, "reload-<Code>" fuer Reload. Die Karte nimmt jede Datei
 * dort von selbst (import.meta.glob). Gleiches Format wie kisten-aus-replays.json (S43).
 *
 * Weltausschnitt (6.12.2026, Betreiber: Oasis-Truhen sollen von selbst kommen, sobald es Replays gibt): Reload-Inseln ohne gemessenen Ausschnitt
 * (inseln.ts: RELOAD_INSELN/RELOAD_HUB) bekommen einen aus unseren Replays geschaetzten mit (Feld "rahmen"): Aufhebe-Orte der Spieler und Truhen gegen
 * die Landflaeche des Inselbildes (von unserer Seite, /bilder/karten/<id>.png - nur gelesen, nie abgelegt), Bergsteigen ueber Mitte und Spanne wie die
 * Eichung von Surf City. Nur wenn das Ergebnis klar ist (Truhen >= 88 % auf Land, Aufhebe-Orte >= 85 %, Deckung >= 45 %), sonst kein Rahmen und die
 * Insel bleibt ohne Truhen. Geprueft 6.12.2026 an Nitemare und Surf City gegen ihre gemessenen Ausschnitte (siehe unten bei eichen()).
 *
 * Bestehende Dateien: eine Datei einer aelteren Saison wird erst ersetzt, wenn die neue Saison mindestens --ersetzen-ab Matches hat (Standard 20) -
 * sonst bleiben die alten, besseren Daten stehen. Aendert sich ausser "stand" nichts, wird nichts geschrieben.
 *
 * Benutzung (Zwischenspeicher node_modules/.cache/comphub-hub/replays):
 *   node tools/kisten-aus-replays.mjs --saison 44                 alle Inseln der Saison 44 (BR und Reload); "--saison auto" = juengste mit Truhen
 *   node tools/kisten-aus-replays.mjs --saison 43 --insel SourSpawn --max 220
 *   node tools/kisten-aus-replays.mjs --ordner <dir> ...           Match-Dateien aus einem Ordner statt vom Release
 *   --regeln <main>/lib/releaseTags.mjs   Dateien direkt ueber die Release-Adressen holen (kein Token, kein API-Limit - so laeuft es in GitHub Actions,
 *                                          .github/workflows/karten-kisten.yml auf main); ohne: ueber die GitHub-API (GITHUB_TOKEN oder "gh auth token")
 *   --min-spiele 3   (eine Insel bekommt erst ab so vielen Matches eine Datei)   --trocken   (nur zaehlen, nichts schreiben)
 *   --basis https://www.thecomphub.com   (woher Inselbilder und Bild-Zuordnung kommen)
 *   --ab-saison 44   (nichts tun, solange die juengste Saison mit Truhen davor liegt)   --ersetzen-ab 20   (siehe oben)
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';

const arg = (n, std) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? std : process.argv[i + 1]; };
const SAISON_ARG = arg('saison', 'auto');
let SAISON = Number(SAISON_ARG);
const NUR_INSEL = arg('insel', null);
const MAX = Number(arg('max', '250'));
const MIN_SPIELE = Number(arg('min-spiele', '3'));
const ORDNER = arg('ordner', null);
const TROCKEN = process.argv.includes('--trocken');
const ERSETZEN_AB = Number(arg('ersetzen-ab', '20'));
const AB_SAISON = Number(arg('ab-saison', '0'));
const REGELN = arg('regeln', null);
const BASIS = arg('basis', 'https://www.thecomphub.com');
const REPO = process.env.COMPHUB_GITHUB_REPO || 'comphubgg/CompHub';
const ZIEL = path.resolve('src/seiten/community/karte/kisten');
const CACHE = path.resolve('node_modules/.cache/comphub-hub/replays');
const API = 'https://api.github.com/repos/comphubgg/CompHub';

const MATCH_CM = 400;      // je Match und ueber Matches: Punkte binnen 4 m sind dieselbe Stelle
const ETAGE_CM = 250;
const BEUTE_S = 4; const BEUTE_CM = 700;
/** Playlist -> Inselschluessel ("BR" oder der Reload-Code) - dieselbe Regel wie lib/inseln auf main (src/seiten/admin/port/lib/inseln.ts). */
const REGEL = /^Playlist_ShowdownTournament_(?:RE_)?([A-Z][a-z]+[A-Z][a-z]+)(?:NoBuild)?(?:Solo|Duo|Trio|Squad|Octet)/;
export function inselVon(playlist) {
  const p = String(playlist ?? '');
  const m = REGEL.exec(p);
  if (m) return m[1];
  return /^Playlist_Showdown/i.test(p) || /Athena|BattleRoyale|_Solo|_Duo|_Trio|_Squad/i.test(p) ? 'BR' : null;
}

/* ---------------------------------------------------------------- Laden */
let TOKEN = process.env.GITHUB_TOKEN;
function token() {
  if (!TOKEN) { try { TOKEN = execSync('gh auth token', { encoding: 'utf8' }).trim(); } catch { TOKEN = ''; } }
  if (!TOKEN) throw new Error('Kein GitHub-Token (GITHUB_TOKEN oder gh auth login).');
  return TOKEN;
}
async function gh(url, roh = false) {
  for (let v = 0; v < 4; v += 1) {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${token()}`, 'User-Agent': 'comphub-hub-kisten', Accept: roh ? 'application/octet-stream' : 'application/vnd.github+json' } });
    if (r.ok) return roh ? Buffer.from(await r.arrayBuffer()) : r.json();
    if (r.status === 404) return null;
    await new Promise((s) => setTimeout(s, 1500 * (v + 1)));
  }
  throw new Error(`GitHub antwortet nicht: ${url}`);
}
const zwischen = (n) => path.join(CACHE, n.replace(/[\\/]/g, '__'));
function gemerkt(n) { try { return JSON.parse(fs.readFileSync(zwischen(n), 'utf8')); } catch { return null; } }
function merken(n, w) { fs.mkdirSync(CACHE, { recursive: true }); fs.writeFileSync(zwischen(n), typeof w === 'string' || Buffer.isBuffer(w) ? w : JSON.stringify(w)); }

let RELEASES = null;
async function releases() {
  if (RELEASES) return RELEASES;
  RELEASES = [];
  for (let s = 1; s < 30; s += 1) {
    const l = await gh(`${API}/releases?per_page=100&page=${s}`);
    if (!l?.length) break;
    RELEASES.push(...l.map((r) => ({ id: r.id, tag: r.tag_name })));
    if (l.length < 100) break;
  }
  return RELEASES;
}
const ANHAENGE = new Map();
async function anhaenge(rel) {
  if (ANHAENGE.has(rel.tag)) return ANHAENGE.get(rel.tag);
  const m = new Map();
  for (let s = 1; s < 15; s += 1) {
    const l = await gh(`${API}/releases/${rel.id}/assets?per_page=100&page=${s}`);
    for (const a of l ?? []) m.set(a.name, a.id);
    if (!l || l.length < 100) break;
  }
  ANHAENGE.set(rel.tag, m);
  return m;
}
/*
 * Direkt ueber die Release-Adresse (wie scripts/ablage-github-holen.mjs auf main): welches Release, sagt main's lib/releaseTags.mjs (--regeln). Kein Token,
 * kein API-Limit. Antwortet die Adresse anders als mit 200/404 (z. B. hinter einem Proxy), geht es ueber die API weiter.
 */
let tagsFuer = null;
let DIREKT_GEHT = true;
async function direkt(datei) {
  if (!REGELN || !DIREKT_GEHT) return undefined;
  if (!tagsFuer) tagsFuer = (await import(pathToFileURL(path.resolve(REGELN)).href)).tagsFuer;
  const anhang = datei.replace(/\//g, '__').replace(/=/g, '-eq-');
  for (const tag of tagsFuer(datei)) {
    try {
      const r = await fetch(`https://github.com/${REPO}/releases/download/${tag}/${encodeURIComponent(anhang)}`, { redirect: 'follow', signal: AbortSignal.timeout(120_000), headers: { 'User-Agent': 'comphub-hub-kisten' } });
      if (r.status === 404) continue;
      if (!r.ok) { console.log(`  direkt ${r.status} - weiter ueber die API`); DIREKT_GEHT = false; return undefined; }
      return Buffer.from(await r.arrayBuffer());
    } catch (e) { console.log(`  direkt nicht erreichbar (${e.message}) - weiter ueber die API`); DIREKT_GEHT = false; return undefined; }
  }
  return null;
}
const schlank = (j) => ({ playlist: j.playlist ?? null, truhen: j.truhen ?? [], loot: (j.loot ?? []).filter((l) => l[5] === 1), lootNamen: j.lootNamen ?? [] });

/** Eine Datei der Ablage ("replay-voll/2026-12/<Fenster>/<id>.json") aus den Releases - Monat aus dem Pfad, alle Releases des Monats der Reihe nach. */
async function ablage(datei) {
  const alt = gemerkt(datei); if (alt) return alt;
  const d = await direkt(datei);
  if (d === null) return null;
  if (d) { merken(datei, schlank(JSON.parse(d.toString('utf8')))); return gemerkt(datei); }
  const name = datei.replace(/\//g, '__');
  const monat = /^replay-voll\/(\d{4}-\d{2})\//.exec(datei)?.[1];
  const kandidaten = (await releases()).filter((r) => (monat ? r.tag.startsWith(`daten-replayvoll-${monat}`) : r.tag === 'daten'));
  for (const r of kandidaten) {
    const id = (await anhaenge(r)).get(name);
    if (!id) continue;
    const b = await gh(`${API}/releases/assets/${id}`, true);
    if (!b) continue;
    const j = JSON.parse(b.toString('utf8'));
    // Nur, was wir brauchen, merken (die ganze Datei ist einige MB)
    merken(datei, schlank(j));
    return gemerkt(datei);
  }
  return null;
}
async function index() {
  const d = await direkt('replay-voll/index.json');
  if (d) return JSON.parse(d.toString('utf8')).matches ?? {};
  const rel = (await releases()).find((r) => r.tag === 'daten');
  const id = rel && (await anhaenge(rel)).get('replay-voll__index.json');
  if (!id) throw new Error('replay-voll__index.json nicht gefunden');
  return JSON.parse((await gh(`${API}/releases/assets/${id}`, true)).toString('utf8')).matches ?? {};
}

/* ---------------------------------------------------------------- Rechnen */
/** Punkte einer Art in einem Match binnen 4 m zusammenlegen (Mittel der Lage), Beute je Punkt. */
function jeMatch(j) {
  const namen = j.lootNamen ?? [];
  const jeSpieler = new Map();
  (j.loot ?? []).forEach((l, i) => { if (l[5] === 1) jeSpieler.set(l[1], [...(jeSpieler.get(l[1]) ?? []), i]); });
  const loot = j.loot ?? [];
  const vergeben = new Set();
  const punkte = [];
  for (const t of j.truhen ?? []) {
    const [zeit, x, y, z, art, oeffner] = t;
    if (art !== 0 && art !== 1) continue;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const typ = art === 0 ? 'chest' : 'ammo_box';
    const beute = [];
    for (const i of jeSpieler.get(oeffner) ?? []) {
      const l = loot[i];
      if (vergeben.has(i) || l[0] < zeit - 1 || l[0] > zeit + BEUTE_S) continue;
      if (Math.hypot(l[3] - x, l[4] - y) > BEUTE_CM) continue;
      vergeben.add(i); if (namen[l[2]]) beute.push(namen[l[2]]);
    }
    const p = punkte.find((q) => q.typ === typ && Math.hypot(q.x - x, q.y - y) < MATCH_CM && Math.abs(q.z - (z ?? 0)) < ETAGE_CM);
    if (p) { p.n += 1; p.x += (x - p.x) / p.n; p.y += (y - p.y) / p.n; p.beute.push(...beute); continue; }
    punkte.push({ typ, x, y, z: z ?? 0, n: 1, beute });
  }
  return punkte;
}

/** Ueber alle Matches: je Stelle hoechstens ein Punkt je Match. */
function ueberMatches(listen) {
  const stellen = []; const raster = new Map();
  const k = (typ, cx, cy) => `${typ}:${cx}:${cy}`;
  listen.forEach((punkte, m) => {
    for (const p of punkte) {
      const cx = Math.floor(p.x / MATCH_CM); const cy = Math.floor(p.y / MATCH_CM);
      let best = null; let bd = Infinity;
      for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) {
        for (const s of raster.get(k(p.typ, cx + dx, cy + dy)) ?? []) {
          if (s.matches.has(m)) continue;
          const d = Math.hypot(s.x - p.x, s.y - p.y);
          if (d < MATCH_CM && d < bd && Math.abs(s.z - p.z) < ETAGE_CM) { best = s; bd = d; }
        }
      }
      if (!best) {
        best = { typ: p.typ, x: p.x, y: p.y, z: p.z, matches: new Set(), beute: new Map() };
        stellen.push(best);
        const key = k(p.typ, cx, cy); raster.set(key, [...(raster.get(key) ?? []), best]);
      } else {
        const n = best.matches.size + 1;
        best.x += (p.x - best.x) / n; best.y += (p.y - best.y) / n; best.z += (p.z - best.z) / n;
      }
      best.matches.add(m);
      for (const b of p.beute) best.beute.set(b, (best.beute.get(b) ?? 0) + 1);
    }
  });
  return stellen;
}

/*
 * Zweiter Schritt: Bruchstuecke einer Truhe zusammenlegen. Die Lage ist die des Spielers beim Aufheben, daher zerfaellt eine Truhe ueber viele Matches in
 * Stellen 4-15 m auseinander. Zwei echte Truhen nebeneinander werden oft im selben Match geoeffnet, zwei Bruchstuecke derselben Truhe (fast) nie - also:
 * gleiche Art, waagrecht unter TEIL_CM, Hoehe unter ETAGE_CM, und hoechstens 5 % der Matches der schwaecheren Stelle gemeinsam (mindestens 1 erlaubt).
 */
const TEIL_CM = 1500;
function bruchstuecke(stellen) {
  const sortiert = [...stellen].sort((a, b) => b.matches.size - a.matches.size);
  const anker = []; const raster = new Map();
  const k = (typ, cx, cy) => `${typ}:${cx}:${cy}`;
  for (const s of sortiert) {
    const cx = Math.floor(s.x / TEIL_CM); const cy = Math.floor(s.y / TEIL_CM);
    let best = null; let bd = Infinity;
    for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) {
      for (const a of raster.get(k(s.typ, cx + dx, cy + dy)) ?? []) {
        const d = Math.hypot(a.x - s.x, a.y - s.y);
        if (d >= TEIL_CM || d >= bd || Math.abs(a.z - s.z) >= ETAGE_CM) continue;
        let gemeinsam = 0; for (const m of s.matches) if (a.matches.has(m)) gemeinsam += 1;
        if (gemeinsam > Math.max(1, 0.05 * s.matches.size)) continue;
        best = a; bd = d;
      }
    }
    if (!best) { anker.push(s); const key = k(s.typ, cx, cy); raster.set(key, [...(raster.get(key) ?? []), s]); continue; }
    // Lage: gewichtetes Mittel (der Anker bleibt in seiner Rasterzelle - er bewegt sich nur wenig)
    const na = best.matches.size; const ns = s.matches.size;
    best.x = (best.x * na + s.x * ns) / (na + ns); best.y = (best.y * na + s.y * ns) / (na + ns); best.z = (best.z * na + s.z * ns) / (na + ns);
    for (const m of s.matches) best.matches.add(m);
    for (const [b, n] of s.beute) best.beute.set(b, (best.beute.get(b) ?? 0) + n);
  }
  return anker;
}

function datei(schluessel, insel, matches, playlists) {
  const stellen = bruchstuecke(ueberMatches(matches.map(jeMatch)));
  const spiele = matches.length;
  const reload = insel !== 'BR';
  return {
    quelle: 'replays', stand: new Date().toISOString().replace(/\.\d+Z$/, 'Z'), spiele, insel, saison: SAISON, playlists: [...playlists].sort(),
    hinweis: `Chests and ammo boxes opened in our Season ${SAISON} ${reload ? 'Reload ' : ''}cup replays (${spiele} games) - how often players looted each one and what came out. Not a full chest list: chests nobody opened are missing.`,
    objekte: stellen.filter((s) => s.matches.size >= 1).sort((a, b) => b.matches.size - a.matches.size).map((s) => ({
      typ: s.typ, x: Math.round(s.x), y: Math.round(s.y), z: Math.round(s.z), geoeffnet: s.matches.size, anteil: Math.round((s.matches.size / spiele) * 1000) / 1000,
      loot: [...s.beute].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([item, n]) => ({ item, n })),
    })),
    _schluessel: schluessel,
  };
}

/* ---------------------------------------------------------------- Weltausschnitt schaetzen */
/** PNG (8 bit, RGB oder RGBA, ohne Zeilensprung) -> { w, h, kanaele, px } - genug fuer die Inselbilder. */
export function pngLesen(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('kein PNG');
  let o = 8; let w = 0, h = 0, tiefe = 0, art = 0, sprung = 0; const daten = [];
  while (o < buf.length) {
    const n = buf.readUInt32BE(o); const typ = buf.toString('ascii', o + 4, o + 8); const inhalt = buf.subarray(o + 8, o + 8 + n);
    if (typ === 'IHDR') { w = inhalt.readUInt32BE(0); h = inhalt.readUInt32BE(4); tiefe = inhalt[8]; art = inhalt[9]; sprung = inhalt[12]; }
    else if (typ === 'IDAT') daten.push(inhalt);
    else if (typ === 'IEND') break;
    o += 12 + n;
  }
  if (tiefe !== 8 || (art !== 2 && art !== 6) || sprung) throw new Error(`PNG-Art ${art}/${tiefe}/${sprung} nicht unterstuetzt`);
  const k = art === 6 ? 4 : 3; const roh = zlib.inflateSync(Buffer.concat(daten)); const zeile = w * k;
  const px = Buffer.alloc(w * h * k);
  for (let y = 0; y < h; y += 1) {
    const f = roh[y * (zeile + 1)]; const ein = y * (zeile + 1) + 1; const aus = y * zeile;
    for (let x = 0; x < zeile; x += 1) {
      const a = x >= k ? px[aus + x - k] : 0; const b = y ? px[aus - zeile + x] : 0; const c = x >= k && y ? px[aus - zeile + x - k] : 0;
      let v = roh[ein + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c; const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[aus + x] = v & 255;
    }
  }
  return { w, h, k, px };
}

/** Landmaske (M x M) wie die Karte (KartenLeinwand.vermessen): deutlich blau oder wie das Meer am Bildrand = Wasser, sonst Land. */
function landmaske(bild, M) {
  const { w, h, k, px } = bild; const fx = w / M; const fy = h / M;
  const farbe = new Float32Array(M * M * 3);
  for (let y = 0; y < M; y += 1) for (let x = 0; x < M; x += 1) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let yy = Math.floor(y * fy); yy < Math.floor((y + 1) * fy); yy += 2) for (let xx = Math.floor(x * fx); xx < Math.floor((x + 1) * fx); xx += 2) {
      const i = (yy * w + xx) * k; r += px[i]; g += px[i + 1]; b += px[i + 2]; n += 1;
    }
    const j = (y * M + x) * 3; farbe[j] = r / n; farbe[j + 1] = g / n; farbe[j + 2] = b / n;
  }
  let mr = 0, mg = 0, mb = 0, mn = 0;
  for (let t = 0; t < M; t += 1) for (const i of [t, (M - 1) * M + t, t * M, t * M + M - 1]) {
    const R = farbe[i * 3], G = farbe[i * 3 + 1], B = farbe[i * 3 + 2];
    if (B > R + 15 && B > G - 20) { mr += R; mg += G; mb += B; mn += 1; }
  }
  const meer = mn > M ? [mr / mn, mg / mn, mb / mn] : null;
  const land = new Uint8Array(M * M);
  for (let i = 0; i < M * M; i += 1) {
    const R = farbe[i * 3], G = farbe[i * 3 + 1], B = farbe[i * 3 + 2];
    const hi = Math.max(R, G, B); const sat = hi ? (hi - Math.min(R, G, B)) / hi : 0;
    const blau = B > R + 25 && B > G - 10 && sat > 0.28;
    const wieMeer = meer !== null && Math.abs(R - meer[0]) + Math.abs(G - meer[1]) + Math.abs(B - meer[2]) < 45;
    land[i] = blau || wieMeer ? 0 : 1;
  }
  return land;
}
/** Groesste zusammenhaengende Landflaeche (die Hauptinsel). */
function hauptland(land, M) {
  const nr = new Int32Array(M * M).fill(-1); const groesse = []; const stapel = [];
  for (let i = 0; i < M * M; i += 1) {
    if (!land[i] || nr[i] >= 0) continue;
    const id = groesse.length; let n = 0; nr[i] = id; stapel.push(i);
    while (stapel.length) {
      const j = stapel.pop(); n += 1; const x = j % M; const y = (j / M) | 0;
      for (const q of [x > 0 ? j - 1 : -1, x < M - 1 ? j + 1 : -1, y > 0 ? j - M : -1, y < M - 1 ? j + M : -1]) if (q >= 0 && land[q] && nr[q] < 0) { nr[q] = id; stapel.push(q); }
    }
    groesse.push(n);
  }
  const h = groesse.indexOf(Math.max(...groesse));
  const aus = new Uint8Array(M * M); for (let i = 0; i < M * M; i += 1) aus[i] = nr[i] === h ? 1 : 0;
  return aus;
}
const quantil = (a, q) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * s.length)))]; };

/*
 * Weltausschnitt einer Insel aus Aufhebe-Orten (P, wo Spieler etwas aufhoben - fast ueberall, wo gespielt wird) und Truhen (T):
 *   Wert = 0,35 * Anteil P auf Land + 0,35 * Anteil T auf Land + 0,3 * Deckung (Anteil der Hauptinsel, auf dem P liegt).
 * Start aus der Ausdehnung (1.-99. Perzentil) der Truhen gegen die des Landes, dann Bergsteigen ueber x0, y0, Spanne mit kleiner werdenden Schritten.
 * Probe 6.12.2026 an denselben Replays, die die Seite zeigt:
 *   Nitemare (217 Games): geschaetzt -90.700/-85.650/173.300, gemessen -90.900/-86.800/174.000 - hoechstens ~12 Bildpunkte (von 2.048) daneben.
 *   Surf City (84 Games): geschaetzt -98.500/-117.850/199.800, die Gittersuche fuer RELOAD_HUB -104.150/-120.000/208.300 - die Spanne ist hier schlecht
 *   bestimmt (je nach Gewicht der Deckung 200.000-227.000), am Rand bis ~45 Bildpunkte. Darum zeigt die Seite bei einem geschaetzten Ausschnitt den
 *   Hinweis "map alignment estimated", und gemessene Ausschnitte (inseln.ts) gehen immer vor.
 */
export function eichen(bild, matches, nur = null) {
  const M = 512; const land = landmaske(bild, M); const haupt = hauptland(land, M);
  const P = []; const T = [];
  for (const j of matches) {
    for (const l of j.loot ?? []) if (Number.isFinite(l[3]) && Number.isFinite(l[4])) P.push(l[3], l[4]);
    for (const t of j.truhen ?? []) if ((t[4] === 0 || t[4] === 1) && Number.isFinite(t[1])) T.push(t[1], t[2]);
  }
  const ausduennen = (a, max) => { const n = a.length / 2; if (n <= max) return Float64Array.from(a); const s = n / max; const o = new Float64Array(max * 2); for (let i = 0; i < max; i += 1) { const j = Math.floor(i * s) * 2; o[i * 2] = a[j]; o[i * 2 + 1] = a[j + 1]; } return o; };
  const p = ausduennen(P, 40_000); const t = ausduennen(T, 20_000);
  if (p.length < 2000 || t.length < 2000) return null;
  const anteil = (a, x0, y0, sp) => {
    let n = 0; const z = a.length / 2;
    for (let i = 0; i < a.length; i += 2) { const fx = (a[i] - x0) / sp; const fy = (a[i + 1] - y0) / sp; if (fx >= 0 && fx < 1 && fy >= 0 && fy < 1 && land[((fy * M) | 0) * M + ((fx * M) | 0)]) n += 1; }
    return n / z;
  };
  const G = 256; const hauptG = new Uint8Array(G * G); let hauptN = 0;
  for (let i = 0; i < M * M; i += 1) if (haupt[i]) { const gi = (((i / M) | 0) >> 1) * G + ((i % M) >> 1); if (!hauptG[gi]) { hauptG[gi] = 1; hauptN += 1; } }
  const deckung = (a, x0, y0, sp) => {
    const g = new Uint8Array(G * G);
    for (let i = 0; i < a.length; i += 2) {
      const fx = (a[i] - x0) / sp; const fy = (a[i + 1] - y0) / sp; if (!(fx >= 0 && fx < 1 && fy >= 0 && fy < 1)) continue;
      const cx = (fx * G) | 0; const cy = (fy * G) | 0;
      for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) { const x = cx + dx, y = cy + dy; if (x >= 0 && y >= 0 && x < G && y < G) g[y * G + x] = 1; }
    }
    let n = 0; for (let i = 0; i < G * G; i += 1) if (g[i] && hauptG[i]) n += 1;
    return n / hauptN;
  };
  const GD = 0.3; const wert = (x0, y0, sp) => ((1 - GD) / 2) * anteil(p, x0, y0, sp) + ((1 - GD) / 2) * anteil(t, x0, y0, sp) + GD * deckung(p, x0, y0, sp);
  // nur bewerten (Probe gegen einen gemessenen Ausschnitt)
  if (nur) return { rahmen: nur, wert: wert(nur.x0, nur.y0, nur.spanne), landSpieler: anteil(p, nur.x0, nur.y0, nur.spanne), landTruhen: anteil(t, nur.x0, nur.y0, nur.spanne), deckung: deckung(p, nur.x0, nur.y0, nur.spanne) };
  // Start: Ausdehnung der Truhen gegen die des Landes
  const lx = [], ly = []; for (let i = 0; i < M * M; i += 1) if (land[i] && haupt[i]) { lx.push((i % M) / M); ly.push(((i / M) | 0) / M); }
  const tx = [], ty = []; for (let i = 0; i < t.length; i += 2) { tx.push(t[i]); ty.push(t[i + 1]); }
  const [lx0, lx1, ly0, ly1] = [quantil(lx, 0.01), quantil(lx, 0.99), quantil(ly, 0.01), quantil(ly, 0.99)];
  const [wx0, wx1, wy0, wy1] = [quantil(tx, 0.01), quantil(tx, 0.99), quantil(ty, 0.01), quantil(ty, 0.99)];
  const sp0 = ((wx1 - wx0) / (lx1 - lx0) + (wy1 - wy0) / (ly1 - ly0)) / 2;
  let best = [wert(wx0 - lx0 * sp0, wy0 - ly0 * sp0, sp0), wx0 - lx0 * sp0, wy0 - ly0 * sp0, sp0];
  for (const schritt of [8000, 4000, 2000, 1000, 500, 250, 100]) {
    for (let besser = true; besser;) {
      besser = false; const [, x0, y0, sp] = best;
      for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) for (const c of [-1, 0, 1]) {
        if (!a && !b && !c) continue;
        const k = [x0 + a * schritt, y0 + b * schritt, sp + c * schritt * 2]; const v = wert(...k);
        if (v > best[0] + 1e-5) { best = [v, ...k]; besser = true; }
      }
    }
  }
  const [, x0, y0, spanne] = best;
  return { rahmen: { x0: Math.round(x0 / 50) * 50, y0: Math.round(y0 / 50) * 50, spanne: Math.round(spanne / 100) * 100 }, wert: best[0], landSpieler: anteil(p, x0, y0, spanne), landTruhen: anteil(t, x0, y0, spanne), deckung: deckung(p, x0, y0, spanne) };
}

let BILD_ZUORDNUNG = null;
async function inselBild(code) {
  if (!BILD_ZUORDNUNG) {
    const r = await fetch(`${BASIS}/api/karten-bild`, { signal: AbortSignal.timeout(60_000) });
    BILD_ZUORDNUNG = r.ok ? (await r.json()).inseln ?? {} : {};
  }
  const id = BILD_ZUORDNUNG[code]; if (!id) return null;
  const r = await fetch(`${BASIS}/bilder/karten/${encodeURIComponent(id)}.png`, { signal: AbortSignal.timeout(120_000) });
  return r.ok ? pngLesen(Buffer.from(await r.arrayBuffer())) : null;
}

/** Ohne Stand und Reihenfolge-unabhaengig vergleichen: hat sich inhaltlich etwas geaendert? */
const inhalt = (d) => JSON.stringify({ ...d, stand: undefined });

/* ---------------------------------------------------------------- Los */
async function main() {
  const jeInsel = new Map();   // insel -> { matches: [], playlists: Set }
  const dazu = (j) => {
    const insel = inselVon(j.playlist);
    if (!insel || (NUR_INSEL && insel !== NUR_INSEL)) return;
    if (!(j.truhen ?? []).length) return;
    const e = jeInsel.get(insel) ?? { matches: [], playlists: new Set() };
    if (e.matches.length >= MAX) return;
    e.matches.push(j); if (j.playlist) e.playlists.add(j.playlist); jeInsel.set(insel, e);
  };
  if (ORDNER) {
    if (!Number.isFinite(SAISON)) throw new Error('Mit --ordner bitte --saison <Zahl> angeben.');
    for (const f of fs.readdirSync(ORDNER).filter((n) => n.endsWith('.json')).sort()) dazu(JSON.parse(fs.readFileSync(path.join(ORDNER, f), 'utf8')));
  } else {
    const roh = Object.values(await index()).filter((m) => m.mitTruhen && m.datei);
    if (!Number.isFinite(SAISON)) SAISON = Math.max(0, ...roh.map((m) => Number(/^S(\d+)$/.exec(m.season ?? '')?.[1] ?? 0)));
    if (SAISON < AB_SAISON) { console.log(`Juengste Saison mit Truhen ist S${SAISON} - gerechnet wird erst ab S${AB_SAISON}.`); return; }
    const alle = roh.filter((m) => m.season === `S${SAISON}`);
    // Erst die Endrunden (Finals, Heats, LCL, Cash Cups), dann die Qualifier - die neuesten zuerst; je Spieltag hoechstens 6 Games, damit nicht ein Tag alles stellt.
    const rang = (m) => (/Qualifier(s)?_/i.test(m.eventId) && !/LastChance/i.test(m.eventId) ? 1 : 0);
    alle.sort((a, b) => rang(a) - rang(b) || String(b.beginn).localeCompare(String(a.beginn)));
    const jeTag = new Map();
    const wahl = alle.filter((m) => { const n = (jeTag.get(m.windowId) ?? 0) + 1; jeTag.set(m.windowId, n); return n <= 6; });
    console.log(`${alle.length} Matches mit Truhen in S${SAISON}, ${wahl.length} zur Wahl`);
    let gelesen = 0; let ohneNeues = 0;
    for (let i = 0; i < wahl.length; i += 6) {
      // Aufhoeren, wenn jede Insel voll ist - bei einer gewaehlten Insel sofort, sonst nach 120 weiteren Matches ohne neue Insel
      const voll = jeInsel.size > 0 && [...jeInsel.values()].every((e) => e.matches.length >= MAX);
      if (voll && (NUR_INSEL || ohneNeues >= 120)) break;
      const vorher = jeInsel.size;
      const teil = await Promise.all(wahl.slice(i, i + 6).map((m) => ablage(m.datei).catch(() => null)));
      for (const j of teil) if (j) { dazu(j); gelesen += 1; }
      ohneNeues = jeInsel.size > vorher ? 0 : ohneNeues + teil.length;
      if (i % 60 === 0) console.log(`  ${gelesen} gelesen: ${[...jeInsel].map(([k, e]) => `${k} ${e.matches.length}`).join(', ')}`);
    }
  }
  if (!jeInsel.size) { console.log('Keine Matches mit Truhen gefunden - nichts geschrieben.'); return; }
  const geschrieben = [];
  for (const [insel, e] of jeInsel) {
    const schluessel = insel === 'BR' ? `br-s${SAISON}` : `reload-${insel}`;
    const ziel = path.join(ZIEL, `${schluessel}.json`);
    if (e.matches.length < MIN_SPIELE) { console.log(`${schluessel}: nur ${e.matches.length} Matches - keine Datei`); continue; }
    let alt = null; try { alt = JSON.parse(fs.readFileSync(ziel, 'utf8')); } catch { /* neu */ }
    if (alt && (alt.saison ?? 0) > SAISON) { console.log(`${schluessel}: liegt schon aus Saison ${alt.saison} vor - bleibt`); continue; }
    if (alt && (alt.saison ?? 0) < SAISON && e.matches.length < ERSETZEN_AB) { console.log(`${schluessel}: erst ${e.matches.length} Matches aus S${SAISON} - die Datei aus S${alt.saison} (${alt.spiele} Games) bleibt, bis es ${ERSETZEN_AB} sind`); continue; }
    if (alt && alt.saison === SAISON && e.matches.length < (alt.spiele ?? 0)) { console.log(`${schluessel}: weniger Matches als die vorhandene Datei (${e.matches.length} < ${alt.spiele}) - bleibt`); continue; }
    const d = datei(schluessel, insel, e.matches, e.playlists); delete d._schluessel;
    const ab3 = d.objekte.filter((o) => o.geoeffnet >= 3).length;
    console.log(`${schluessel}: ${e.matches.length} Matches, ${d.objekte.length} Stellen (${ab3} in >= 3 Matches)`);
    // Reload: Weltausschnitt aus den Replays schaetzen (die Seite nimmt ihn nur, wo sie keinen gemessenen hat)
    if (insel !== 'BR') {
      try {
        const bild = await inselBild(insel);
        const g = bild ? eichen(bild, e.matches) : null;
        if (g) {
          const klar = g.landTruhen >= 0.88 && g.landSpieler >= 0.85 && g.deckung >= 0.45;
          console.log(`  Ausschnitt geschaetzt: x0 ${g.rahmen.x0} y0 ${g.rahmen.y0} Spanne ${g.rahmen.spanne} - Truhen auf Land ${(g.landTruhen * 100).toFixed(1)} %, Aufhebe-Orte ${(g.landSpieler * 100).toFixed(1)} %, Deckung ${(g.deckung * 100).toFixed(0)} %${klar ? '' : ' - zu unsicher, nicht verwendet'}`);
          if (klar) d.rahmen = { ...g.rahmen, geschaetzt: true, landTruhen: Math.round(g.landTruhen * 1000) / 1000, landSpieler: Math.round(g.landSpieler * 1000) / 1000, deckung: Math.round(g.deckung * 1000) / 1000 };
        } else console.log(`  kein Inselbild/zu wenig Punkte - kein Ausschnitt geschaetzt`);
      } catch (err) { console.log(`  Ausschnitt nicht geschaetzt: ${err.message}`); }
    }
    if (TROCKEN) continue;
    // Nur Stellen, die die Seite je zeigen kann (>= 2 Matches; die Seite fasst bis 8 m zusammen und zeigt ab 3) - die Datei bleibt klein.
    d.objekte = d.objekte.filter((o) => o.geoeffnet >= 2);
    if (alt && inhalt(alt) === inhalt(d)) { console.log('  unveraendert'); continue; }
    fs.mkdirSync(ZIEL, { recursive: true });
    fs.writeFileSync(ziel, `${JSON.stringify(d)}\n`);
    geschrieben.push(schluessel);
    console.log(`  -> ${path.relative(process.cwd(), ziel)}`);
  }
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `geschrieben=${geschrieben.join(' ')}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main().catch((e) => { console.error(e.message ?? e); process.exit(1); });
