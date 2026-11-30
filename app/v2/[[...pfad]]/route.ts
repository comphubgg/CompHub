import { promises as fs } from 'fs';
import path from 'path';
import { v2Urteil } from '@/lib/v2Zugang';
import { v2Dienst } from '@/lib/v2Dienste';

/*
 * V2 - der Hub unter www.thecomphub.com/v2 (lib/v2Zugang).
 *
 * Die Dateien kommen aus dem Vite-Bau des Zweigs hub-vorschau, den das Web-Image nach /app/v2-dist legt - AUSSERHALB von public/, damit
 * nichts davon ohne diese Pruefung zu haben ist. Jede Anfrage wird geprueft, auch die der Skripte und Stile mit Pruefsumme im Namen:
 *   - nicht angemeldet: Seiten -> /sign-in?weiter=/v2/..., Dateien -> 403
 *   - angemeldet ohne Zugang: Seiten -> kleine Seite "V2 is in closed preview", Dateien -> 403 (kein Dateiname im Text)
 *   - mit Zugang: die Datei; unbekannte Pfade ohne Endung -> index.html (der Hub hat seinen eigenen Router)
 * Nie am Rand gespeichert (private), nie in Suchmaschinen (X-Robots-Tag). /v2/_hub/... sind die kleinen Dienste des Hubs (lib/v2Dienste).
 */

export const dynamic = 'force-dynamic';

const ORDNER = process.env.COMPHUB_V2_ORDNER || '/app/v2-dist';

const ARTEN: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.wasm': 'application/wasm',
};

const IMMER: Record<string, string> = {
  'X-Robots-Tag': 'noindex, nofollow',
  'CDN-Cache-Control': 'no-store',
  'Netlify-CDN-Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};
const NIE_SPEICHERN = 'private, no-store';

/** Die Wahl "V2" merkt sich der Browser - Main zeigt dann nur einen kleinen Hinweis, leitet aber nie selbst um (app/components/V2Schalter). */
const WAHL_COOKIE = 'comphub_v2_wahl';

function antwort(body: BodyInit | null, status: number, koepfe: Record<string, string>): Response {
  return new Response(body, { status, headers: { ...IMMER, ...koepfe } });
}

function verboten(): Response {
  return antwort('Forbidden', 403, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': NIE_SPEICHERN });
}

/** Die kleine Seite fuer Angemeldete ohne Zugang - ohne jede Angabe ueber den Hub selbst. */
function geschlossen(): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>V2 · CompHub</title>
<style>
:root{color-scheme:dark}*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:16px;background:#05070d;color:#e2e8f0;
font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.karte{width:100%;max-width:420px;text-align:center;border:1px solid rgba(255,255,255,.08);border-radius:24px;padding:36px 28px;
background:linear-gradient(180deg,rgba(56,189,248,.08),rgba(255,255,255,.02))}
img{height:44px}
.marke{display:inline-block;margin-top:18px;border-radius:999px;background:rgba(56,189,248,.15);color:#7dd3fc;font-size:11px;font-weight:700;
letter-spacing:.2em;text-transform:uppercase;padding:4px 12px}
h1{margin:14px 0 8px;font-size:24px;line-height:1.2;color:#fff}
p{margin:0;color:#94a3b8;font-size:14px;line-height:1.55}
a{display:inline-block;margin-top:24px;border-radius:999px;background:#0ea5e9;color:#fff;font-weight:600;font-size:14px;padding:10px 22px;text-decoration:none}
a:hover{background:#38bdf8}
</style></head><body><main class="karte">
<img src="/logos/CompHub-Logo-frei.png" alt="CompHub">
<div><span class="marke">V2</span></div>
<h1>V2 is in closed preview</h1>
<p>The new CompHub is open to a small group for now. Everything you know stays on Main.</p>
<a href="/">Back to CompHub</a>
</main></body></html>`;
  return antwort(html, 403, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': NIE_SPEICHERN });
}

/** Sichere Teile des Pfads - oder null bei allem, was aus dem Ordner herausfuehren koennte. */
function teileAus(roh: string[] | undefined): string[] | null {
  const teile = roh ?? [];
  for (const t of teile) {
    if (!t || t === '.' || t === '..' || t.startsWith('.') || /[\\\0]/.test(t) || t.includes('/')) return null;
  }
  return teile;
}

async function dateiLesen(teile: string[]): Promise<Buffer | null> {
  const wurzel = path.resolve(ORDNER);
  const ziel = path.resolve(wurzel, ...teile);
  if (ziel !== wurzel && !ziel.startsWith(wurzel + path.sep)) return null;
  try {
    const st = await fs.stat(ziel);
    if (!st.isFile()) return null;
    return await fs.readFile(ziel);
  } catch {
    return null;
  }
}

async function bedienen(request: Request, ctx: { params: Promise<{ pfad?: string[] }> }): Promise<Response> {
  const teile = teileAus((await ctx.params).pfad);
  if (!teile) return antwort('Not found', 404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': NIE_SPEICHERN });

  const letzter = teile[teile.length - 1] ?? '';
  const istDatei = teile[0] === 'assets' || teile[0] === '_hub' || /\.[a-z0-9]{1,8}$/i.test(letzter);

  const urteil = await v2Urteil();
  if (urteil !== 'ja') {
    if (istDatei) return verboten();
    if (urteil === 'nein') return geschlossen();
    const weiter = `/v2${teile.length ? `/${teile.join('/')}` : ''}`;
    const ziel = new URL('/sign-in', request.url);
    // Die Anmeldung nimmt nur einfache Pfade als Rueckweg (app/sign-in) - sonst zurueck auf den Anfang von V2.
    ziel.searchParams.set('weiter', /^\/[a-z0-9/_-]*$/i.test(weiter) ? weiter : '/v2');
    return new Response(null, { status: 307, headers: { ...IMMER, Location: `${ziel.pathname}${ziel.search}`, 'Cache-Control': NIE_SPEICHERN } });
  }

  if (teile[0] === '_hub') return v2Dienst(request, teile.slice(1));
  // Spieldateien-Exporte gehoeren nie ins Netz - auch wenn ein Bau sie versehentlich mitbraechte (Dockerfile.web entfernt sie ohnehin).
  if (teile[0] === 'hub-daten') return antwort('Not found', 404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': NIE_SPEICHERN });

  const inhalt = teile.length ? await dateiLesen(teile) : null;
  if (inhalt) {
    const art = ARTEN[path.extname(letzter).toLowerCase()] ?? 'application/octet-stream';
    // Vite haengt eine Pruefsumme an jede Datei unter assets/ - die darf der Browser (nur er) lange behalten.
    const lange = teile[0] === 'assets' && /-[A-Za-z0-9_-]{6,}\.[a-z0-9]+$/.test(letzter);
    return antwort(new Uint8Array(inhalt), 200, {
      'Content-Type': art,
      'Cache-Control': lange ? 'private, max-age=31536000, immutable' : 'private, no-cache',
      ...(art.startsWith('text/html') ? { 'Cache-Control': NIE_SPEICHERN } : {}),
    });
  }
  // Fehlende Dateien bleiben 404 (sonst bekaeme ein Skript HTML); alles andere ist eine Seite des Hubs.
  if (istDatei) return antwort('Not found', 404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': NIE_SPEICHERN });

  const index = await dateiLesen(['index.html']);
  if (!index) {
    return antwort('V2 is not part of this build.', 503, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': NIE_SPEICHERN });
  }
  return antwort(new Uint8Array(index), 200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': NIE_SPEICHERN,
    'Set-Cookie': `${WAHL_COOKIE}=v2; Path=/; Max-Age=15552000; SameSite=Lax; Secure`,
  });
}

export const GET = bedienen;
export const HEAD = bedienen;
