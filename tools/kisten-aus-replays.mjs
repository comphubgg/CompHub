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
 * dort von selbst (import.meta.glob), solange die Insel einen Weltausschnitt hat (inseln.ts). Gleiches Format wie kisten-aus-replays.json (S43).
 *
 * Benutzung (Token: GITHUB_TOKEN oder "gh auth token"; Zwischenspeicher node_modules/.cache/comphub-hub/replays):
 *   node tools/kisten-aus-replays.mjs --saison 44                 alle Inseln der Saison 44 (BR und Reload)
 *   node tools/kisten-aus-replays.mjs --saison 43 --insel SourSpawn --max 220
 *   node tools/kisten-aus-replays.mjs --ordner <dir> ...           Match-Dateien aus einem Ordner statt vom Release
 *   --min-spiele 3   (eine Insel bekommt erst ab so vielen Matches eine Datei)   --trocken   (nur zaehlen, nichts schreiben)
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const arg = (n, std) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? std : process.argv[i + 1]; };
const SAISON = Number(arg('saison', '44'));
const NUR_INSEL = arg('insel', null);
const MAX = Number(arg('max', '250'));
const MIN_SPIELE = Number(arg('min-spiele', '3'));
const ORDNER = arg('ordner', null);
const TROCKEN = process.argv.includes('--trocken');
const ZIEL = path.resolve('src/seiten/community/karte/kisten');
const CACHE = path.resolve('node_modules/.cache/comphub-hub/replays');
const API = 'https://api.github.com/repos/comphubgg/CompHub';

const MATCH_CM = 400;      // je Match und ueber Matches: Punkte binnen 4 m sind dieselbe Stelle
const ETAGE_CM = 250;
const BEUTE_S = 4; const BEUTE_CM = 700;
const RELOAD_CODES = ['SourSpawn', 'PiperBoot', 'DashBerry', 'JumpBear', 'BlastBerry', 'PunchBerry'];

/** Playlist -> Inselschluessel ("BR" oder der Reload-Code). */
export function inselVon(playlist) {
  const p = String(playlist ?? '');
  const m = /_RE_([A-Za-z]+?)(?:Solo|Duos?|Trios?|Squads?)?(?:_|$)/.exec(p);
  if (m) return m[1];
  return RELOAD_CODES.find((c) => p.includes(c)) ?? (/Reload/i.test(p) ? null : 'BR');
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
/** Eine Datei der Ablage ("replay-voll/2026-12/<Fenster>/<id>.json") aus den Releases - Monat aus dem Pfad, alle Releases des Monats der Reihe nach. */
async function ablage(datei) {
  const alt = gemerkt(datei); if (alt) return alt;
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
    merken(datei, { playlist: j.playlist ?? null, truhen: j.truhen ?? [], loot: (j.loot ?? []).filter((l) => l[5] === 1), lootNamen: j.lootNamen ?? [] });
    return gemerkt(datei);
  }
  return null;
}
async function index() {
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
    for (const f of fs.readdirSync(ORDNER).filter((n) => n.endsWith('.json')).sort()) dazu(JSON.parse(fs.readFileSync(path.join(ORDNER, f), 'utf8')));
  } else {
    const alle = Object.values(await index()).filter((m) => m.mitTruhen && m.season === `S${SAISON}` && m.datei);
    // Erst die Endrunden (Finals, Heats, LCL, Cash Cups), dann die Qualifier - die neuesten zuerst; je Spieltag hoechstens 6 Games, damit nicht ein Tag alles stellt.
    const rang = (m) => (/Qualifier(s)?_/i.test(m.eventId) && !/LastChance/i.test(m.eventId) ? 1 : 0);
    alle.sort((a, b) => rang(a) - rang(b) || String(b.beginn).localeCompare(String(a.beginn)));
    const jeTag = new Map();
    const wahl = alle.filter((m) => { const n = (jeTag.get(m.windowId) ?? 0) + 1; jeTag.set(m.windowId, n); return n <= 6; });
    console.log(`${alle.length} Matches mit Truhen in S${SAISON}, ${wahl.length} zur Wahl`);
    let gelesen = 0;
    for (let i = 0; i < wahl.length; i += 6) {
      const voll = [...jeInsel.values()].every((e) => e.matches.length >= MAX) && jeInsel.size > 0 && NUR_INSEL;
      if (voll) break;
      const teil = await Promise.all(wahl.slice(i, i + 6).map((m) => ablage(m.datei).catch(() => null)));
      for (const j of teil) if (j) { dazu(j); gelesen += 1; }
      if (i % 60 === 0) console.log(`  ${gelesen} gelesen: ${[...jeInsel].map(([k, e]) => `${k} ${e.matches.length}`).join(', ')}`);
    }
  }
  if (!jeInsel.size) { console.log('Keine Matches mit Truhen gefunden - nichts geschrieben.'); return; }
  for (const [insel, e] of jeInsel) {
    const schluessel = insel === 'BR' ? `br-s${SAISON}` : `reload-${insel}`;
    if (e.matches.length < MIN_SPIELE) { console.log(`${schluessel}: nur ${e.matches.length} Matches - keine Datei`); continue; }
    const d = datei(schluessel, insel, e.matches, e.playlists); delete d._schluessel;
    const ab3 = d.objekte.filter((o) => o.geoeffnet >= 3).length;
    console.log(`${schluessel}: ${e.matches.length} Matches, ${d.objekte.length} Stellen (${ab3} in >= 3 Matches)`);
    if (TROCKEN) continue;
    // Nur Stellen, die die Seite je zeigen kann (>= 2 Matches; die Seite fasst bis 8 m zusammen und zeigt ab 3) - die Datei bleibt klein.
    d.objekte = d.objekte.filter((o) => o.geoeffnet >= 2);
    fs.mkdirSync(ZIEL, { recursive: true });
    fs.writeFileSync(path.join(ZIEL, `${schluessel}.json`), `${JSON.stringify(d)}\n`);
    console.log(`  -> ${path.relative(process.cwd(), path.join(ZIEL, `${schluessel}.json`))}`);
  }
}

main().catch((e) => { console.error(e.message ?? e); process.exit(1); });
