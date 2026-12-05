import { speicher } from '@/lib/ablage';

/*
 * Die kleinen Dienste des Hubs fuer V2 (app/v2/[[...pfad]]/route.ts, nur nach bestandener Pruefung erreichbar).
 *
 * Lokal erledigt sie der Vite-Server des Hubs (vite.config.ts Proxy, tools/hubQuellen.mjs). Online gibt es keinen Vite-Server; der Hub fragt
 * aber dieselben Adressen (/hub-daten, /hub-quellen, /epic-daten, /fandom, /wikia). next.config.ts leitet sie hierher (/v2/_hub/...):
 *
 *   daten/<name>       Feste Tabellen des Hubs - NUR aus der privaten Ablage (v2/hub-daten/<name>), nur bekannte Namen, nur JSON ohne Bilder.
 *                      Nie aus public/ und nie Spieldateien-Kunst (3D-Modelle, Texturen, Symbole, Renders): die fehlen online immer,
 *                      und der Hub zeigt dafuer "Local preview only" bzw. seinen Ersatz.
 *   quellen/...        News-Archiv und Reddit (wie tools/hubQuellen.mjs, nur im Speicher)
 *   epic/...           Epics oeffentliche Fortnite Data API (api.fortnite.com/ecosystem/v1)
 *   fandom/api.php     Die Schnittstelle des Fortnite Wikis (nur Text)
 *   wikia/...          Bilder des Wikis: nur eine Weiterleitung dorthin, CompHub liefert sie nicht selbst aus
 */

/**
 * Welche Tabellen es online geben darf - nur eigene, von Hand gepflegte Daten. Alles andere unter /hub-daten bleibt lokal.
 * Betreiber-Regel (5.12.2026): Exporte aus Epics Spieldateien gehen nie online, auch nicht hinter Anmeldung - deshalb stehen
 * objekte.json, waffen.json, sprites.json und schatzsuche.json (alle aus dem Spieldateien-Export) hier nicht mehr.
 * kisten-aus-replays.json (eigene Replay-Auswertung) liefert der Hub inzwischen selbst mit (src/seiten/community/karte/), braucht diesen Weg also nicht.
 */
export const V2_TABELLEN: Record<string, 'eigen' | 'fakten'> = {
  'rotation.json': 'eigen',
  'saison.json': 'eigen',
  'gratis.json': 'eigen',
  'lorebook.json': 'eigen',
};
export const v2TabellenName = (name: string) => `v2/hub-daten/${name}`;

/** Warum eine Tabelle nicht online darf - oder null. Keine eingebetteten Bilder, keine Verweise auf lokale Export-Dateien. */
export function tabelleAbgelehnt(text: string): string | null {
  if (text.length > 8 * 1024 * 1024) return 'Larger than 8 MB.';
  try { JSON.parse(text); } catch { return 'Not valid JSON.'; }
  if (/data:image\//i.test(text)) return 'Contains embedded images - only plain tables are allowed online.';
  if (/\/hub-daten\//i.test(text)) return 'Points to local export files (/hub-daten/...) - those are never published.';
  return null;
}

const KOPF = {
  'X-Robots-Tag': 'noindex, nofollow',
  'CDN-Cache-Control': 'no-store',
  'Netlify-CDN-Cache-Control': 'no-store',
};
function json(wert: unknown, status = 200, cache = 'private, no-store'): Response {
  return new Response(JSON.stringify(wert), { status, headers: { ...KOPF, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache } });
}

const UA = 'CompHubHub/1.0 (+https://www.thecomphub.com)';
async function holen(url: string, ms = 12_000, kopf: Record<string, string> = {}): Promise<{ status: number; text: string; art: string }> {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json, text/xml, */*', ...kopf }, redirect: 'follow', signal: AbortSignal.timeout(ms), cache: 'no-store' });
    return { status: r.status, text: r.ok ? await r.text() : '', art: r.headers.get('content-type') ?? '' };
  } catch {
    return { status: 0, text: '', art: '' };
  }
}

/* ---------------------------------------------------------------- Tabellen */
async function tabelle(teile: string[]): Promise<Response> {
  const name = teile.join('/');
  if (teile.length !== 1 || !V2_TABELLEN[name]) return json({ fehlt: true, grund: 'local-preview-only' }, 404);
  try {
    const roh = await speicher.lies(v2TabellenName(name));
    if (!roh) return json({ fehlt: true }, 404);
    return new Response(new Uint8Array(roh), { status: 200, headers: { ...KOPF, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-cache' } });
  } catch {
    return json({ fehlt: true }, 404);
  }
}

/* ---------------------------------------------------------------- News-Archiv und Reddit (wie tools/hubQuellen.mjs im Hub) */
interface Eintrag { id: string; quelle: string; titel: string; text: string; bild: string | null; zeit: number | null; link: string | null; art?: string }
const text1 = (s: string, tag: string) => new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`).exec(s)?.[1]?.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim() ?? '';

async function blogLaden(): Promise<{ liste: Eintrag[]; stand: string }> {
  const alle: Eintrag[] = [];
  for (const basis of ['https://www.fortnite.com/api/blog/getPosts', 'https://www.epicgames.com/fortnite/api/blog/getPosts']) {
    for (let versatz = 0; versatz < 160; versatz += 40) {
      const r = await holen(`${basis}?category=&postsPerPage=40&offset=${versatz}&locale=en-US&rootPageSlug=blog`);
      if (r.status !== 200) break;
      let l: Eintrag[] = [];
      try {
        const j = JSON.parse(r.text) as { blogList?: Array<Record<string, unknown>> };
        l = (Array.isArray(j?.blogList) ? j.blogList : []).map((b) => ({
          id: `blog:${String(b.slug ?? b._id ?? b.title)}`, quelle: 'blog', titel: String(b.title ?? b.gridTitle ?? b._title ?? '').trim(),
          text: String(b.shareDescription ?? b.short ?? '').trim(),
          bild: (b.shareImage ?? b.trendingImage ?? b.image ?? null) as string | null, zeit: Date.parse(String(b.date ?? '')) || null,
          link: b.slug ? `https://www.fortnite.com/news/${String(b.slug)}` : null,
        })).filter((b) => b.titel);
      } catch { break; }
      alle.push(...l);
      if (l.length < 40) break;
    }
    if (alle.length) return { liste: alle, stand: 'ok' };
  }
  return { liste: [], stand: 'no answer' };
}

async function videosLaden(): Promise<{ liste: Eintrag[]; stand: string }> {
  const r = await holen('https://www.youtube.com/feeds/videos.xml?channel_id=UClG8odDC8TS6Zpqk9CGVQiQ', 12_000, { Accept: 'application/atom+xml' });
  if (r.status !== 200) return { liste: [], stand: 'no answer' };
  if (!/fortnite/i.test(text1(r.text.split('<entry>')[0], 'title'))) return { liste: [], stand: 'unexpected channel' };
  const liste = r.text.split('<entry>').slice(1).map((e) => {
    const id = text1(e, 'yt:videoId');
    return { id: `video:${id}`, quelle: 'video', titel: text1(e, 'title'), text: text1(e, 'media:description').split('\n')[0].slice(0, 280),
      bild: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, zeit: Date.parse(text1(e, 'published')) || null, link: `https://www.youtube.com/watch?v=${id}` };
  }).filter((v) => v.titel && v.id.length > 8);
  return { liste, stand: 'ok' };
}

// Spiel-News, die dieser Server schon gesehen hat - nur im Speicher (lokal legt der Hub sie in eine Datei).
const gesehen = new Map<string, Eintrag>();
async function spielNews(): Promise<{ liste: Eintrag[]; stand: string }> {
  const r = await holen('https://fortnite-api.com/v2/news');
  const aktuell = new Set<string>();
  if (r.status === 200) {
    try {
      const d = (JSON.parse(r.text) as { data?: Record<string, { motds?: Array<Record<string, unknown>>; messages?: Array<Record<string, unknown>> }> }).data ?? {};
      for (const [art, feed] of Object.entries(d)) {
        for (const m of [...(feed?.motds ?? []), ...(feed?.messages ?? [])]) {
          if (m.hidden || !m.title) continue;
          const id = `spiel:${String(m.id ?? `${art}-${String(m.title)}`)}`;
          aktuell.add(id);
          if (!gesehen.has(id)) gesehen.set(id, { id, quelle: 'spiel', art, titel: String(m.title), text: String(m.body ?? ''), bild: (m.image ?? m.tileImage ?? null) as string | null, zeit: Date.now(), link: null });
        }
      }
    } catch { /* unlesbar */ }
  }
  return { liste: [...gesehen.values()].filter((n) => !aktuell.has(n.id)), stand: r.status === 200 ? 'ok' : 'no answer' };
}

let archiv: { t: number; j: unknown } | null = null;
async function newsArchiv(): Promise<unknown> {
  if (archiv && Date.now() - archiv.t < 30 * 60_000) return archiv.j;
  const [blog, videos, spiel] = await Promise.all([blogLaden(), videosLaden(), spielNews()]);
  const j = { stand: Date.now(), quellen: { blog: blog.stand, video: videos.stand, spiel: spiel.stand },
    eintraege: [...blog.liste, ...videos.liste, ...spiel.liste].sort((a, b) => (b.zeit ?? 0) - (a.zeit ?? 0)) };
  archiv = { t: blog.stand === 'ok' || videos.stand === 'ok' ? Date.now() : Date.now() - 25 * 60_000, j };
  return j;
}

const SUBS = ['FortniteCompetitive', 'FortNiteBR', 'FortniteLeaks', 'FortniteCreative', 'FortniteFashion', 'FortniteFestival', 'FortniteSavetheWorld'];
const redditCache = new Map<string, { t: number; j: { ok: boolean; grund?: string; beitraege: unknown[] } }>();
async function reddit(sub: string) {
  const da = redditCache.get(sub);
  if (da && Date.now() - da.t < 3 * 60_000) return da.j;
  let j: { ok: boolean; grund?: string; beitraege: unknown[] } = { ok: false, grund: 'no answer', beitraege: [] };
  for (const host of ['https://www.reddit.com', 'https://old.reddit.com']) {
    const r = await holen(`${host}/r/${sub}/hot.json?limit=40&raw_json=1`);
    if (r.status !== 200) { j.grund = `reddit answered ${r.status || 'nothing'}`; continue; }
    try {
      type Bild = { url?: string; width?: number };
      type B = Record<string, unknown> & { preview?: { images?: Array<{ resolutions?: Bild[]; source?: Bild }> }; media_metadata?: Record<string, { p?: Array<{ u?: string }> }> };
      const kinder = (JSON.parse(r.text) as { data?: { children?: Array<{ data?: B }> } })?.data?.children ?? [];
      const beitraege = kinder.map((k) => k.data).filter((b): b is B => !!b && !b.stickied && !b.over_18).map((b) => {
        const vorschau = b.preview?.images?.[0];
        const bild = vorschau?.resolutions?.filter((x) => (x.width ?? 0) <= 960).at(-1)?.url ?? vorschau?.source?.url
          ?? Object.values(b.media_metadata ?? {})[0]?.p?.at(-1)?.u ?? (/^https?:\/\//.test(String(b.thumbnail ?? '')) ? String(b.thumbnail) : null);
        return { id: b.id, title: b.title, author: b.author, permalink: b.permalink, score: b.score, num_comments: b.num_comments, created_utc: b.created_utc,
          link_flair_text: b.link_flair_text ?? null, bild: bild ?? null, video: !!b.is_video, text: String(b.selftext ?? '').slice(0, 260) };
      });
      j = { ok: true, beitraege };
      break;
    } catch { j.grund = 'unreadable answer'; }
  }
  redditCache.set(sub, { t: j.ok ? Date.now() : Date.now() - 2 * 60_000, j });
  return j;
}

async function quellen(teile: string[], u: URL): Promise<Response> {
  if (teile[0] === 'news-archiv') return json(await newsArchiv());
  if (teile[0] === 'reddit') {
    const sub = SUBS.find((s) => s.toLowerCase() === (u.searchParams.get('sub') ?? '').toLowerCase());
    return sub ? json(await reddit(sub)) : json({ ok: false, grund: 'unknown subreddit', beitraege: [] }, 400);
  }
  return json({ fehler: 'unknown' }, 404);
}

/* ---------------------------------------------------------------- Weiterreichen */
async function weiterreichen(ziel: string): Promise<Response> {
  const r = await holen(ziel, 15_000);
  if (r.status !== 200) return json({ fehler: 'no answer', status: r.status }, r.status === 404 ? 404 : 502);
  return new Response(r.text, { status: 200, headers: { ...KOPF, 'Content-Type': r.art.includes('json') ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', 'Cache-Control': 'private, max-age=300' } });
}

export async function v2Dienst(request: Request, teile: string[]): Promise<Response> {
  const u = new URL(request.url);
  const [art, ...rest] = teile;
  if (request.method !== 'GET' && request.method !== 'HEAD') return json({ fehler: 'method' }, 405);
  if (art === 'daten') return tabelle(rest);
  if (art === 'quellen') return quellen(rest, u);
  if (art === 'epic' && rest[0] === 'ecosystem') return weiterreichen(`https://api.fortnite.com/${rest.map(encodeURIComponent).join('/')}${u.search}`);
  if (art === 'fandom' && rest.join('/') === 'api.php') return weiterreichen(`https://fortnite.fandom.com/api.php${u.search}`);
  if (art === 'wikia' && rest.length) {
    return new Response(null, { status: 302, headers: { ...KOPF, Location: `https://static.wikia.nocookie.net/${rest.map(encodeURIComponent).join('/')}${u.search}`, 'Cache-Control': 'private, max-age=3600' } });
  }
  return json({ fehler: 'unknown' }, 404);
}
