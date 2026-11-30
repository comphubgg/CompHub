import { NextResponse, type NextRequest } from 'next/server';
import { awardsOeffentlich } from '@/lib/awardsStart';

/*
 * Den aufgerufenen Pfad an den Rahmen weiterreichen.
 *
 * Hintergrund: die sieben Hauptbereiche lassen sich einzeln zumachen (siehe
 * lib/sektionen.ts). Die Entscheidung darf nicht erst im Browser fallen -
 * sonst stuende der Inhalt eines "offline" geschalteten Bereichs trotzdem im
 * Quelltext der Seite, und wer die Adresse kennt, koennte ihn lesen. Der
 * Betreiber wollte ausdruecklich, dass "direkte Aufrufe der URL ebenfalls
 * abgefangen" werden.
 *
 * Der Rahmen (app/layout.tsx) ist ein Server-Bestandteil und koennte das
 * entscheiden - nur kennt er den Pfad nicht. Next reicht ihn dort nicht
 * hinein. Diese Middleware schreibt ihn deshalb in einen Kopf, den der
 * Rahmen auslesen kann.
 *
 * Warum nicht hier selbst sperren: die Middleware laeuft in der
 * Edge-Laufzeit, und dort gibt es keine Dateien - der Zustand steht aber in
 * data/sektionen.json. Nur den Pfad durchzureichen ist billig und laesst
 * die Entscheidung dort, wo alle noetigen Angaben vorliegen.
 */

/*
 * Die Verwaltung (/admin und alles darunter) gibt es nur angemeldet - und
 * nur fuer Admin und Manager.
 *
 * Bisher entschied das allein die Seite im Browser: sie fragte nach dem
 * Laden bei /api/auth/check-admin nach und blendete Kacheln aus. Wer
 * "/admin" in die Adresszeile tippte, sah die Verwaltung trotzdem einen
 * Moment lang - und ohne jede Anmeldung die Kacheln, die keinem Bereich
 * zugeordnet sind. Der Betreiber: "das darf auch nicht passieren, das ist
 * eine Sicherheitsluecke." Jetzt faellt die Entscheidung hier, bevor die
 * Seite ueberhaupt gebaut wird.
 *
 * Ohne Sitzungs-Cookie ist die Antwort sofort klar: zur Anmeldung, mit
 * der Adresse als Rueckweg. Mit Cookie fragt die Middleware dieselbe
 * Auskunft wie die Seite - sie laeuft in der Edge-Laufzeit und kann die
 * Konten nicht selbst lesen. Antwortet die Auskunft nicht, gilt: nicht
 * angemeldet.
 */
const SITZUNGS_COOKIES = ['streamer_dashboard_konto', 'streamer_dashboard_auth'];

/*
 * Wohin die Nachfrage geht.
 *
 * Bei Vercel ging sie an die eigene oeffentliche Adresse. Auf dem eigenen
 * Host (Render, hinter Cloudflare) kam sie von dort nie an: jeder Aufruf
 * von /admin landete bei der Anmeldung, die den angemeldeten Betreiber
 * sofort zurueckschickte - der Betreiber (28.9.2026): "obwohl ich
 * eingeloggt bin, komme ich wieder auf die Login-Page". Dort fragt die
 * Middleware deshalb den Server direkt (COMPHUB_INTERN_URL, im Image
 * gesetzt) und nur ersatzweise die oeffentliche Adresse.
 */
function auskunftAdressen(request: NextRequest, ziel = '/api/auth/check-admin'): string[] {
  const oeffentlich = new URL(ziel, request.url).toString();
  const adressen: string[] = [];
  const intern = process.env.COMPHUB_INTERN_URL;
  if (intern) adressen.push(`${intern.replace(/\/+$/, '')}${ziel}`);

  /*
   * Der eigene Rechner hinter dem Tunnel (11.10.2026): der Server laeuft mit "-H 0.0.0.0", und Next baut
   * request.url dann aus genau diesem Namen - dazu "https", weil Cloudflare es so weiterreicht. Die
   * Nachfrage ging damit an "https://0.0.0.0:3100" und scheiterte: jeder Aufruf von /admin/... auf der
   * oeffentlichen Adresse landete bei der Anmeldung, obwohl der Betreiber angemeldet war ("ich werde direkt
   * auf die Login-Seite weitergeleitet"). Hoert der Server auf allen Adressen, fragt er sich deshalb selbst
   * ueber die Schleife - ohne Tunnel, ohne https.
   */
  const u = new URL(request.url);
  if (['0.0.0.0', '[::]', '::'].includes(u.hostname)) {
    adressen.push(`http://127.0.0.1:${u.port || process.env.PORT || '3000'}${ziel}`);
  }
  adressen.push(oeffentlich);
  return adressen;
}

async function verwaltungErlaubt(request: NextRequest): Promise<boolean> {
  if (!SITZUNGS_COOKIES.some((c) => request.cookies.get(c)?.value)) return false;
  for (const adresse of auskunftAdressen(request)) {
    try {
      const r = await fetch(adresse, {
        headers: { cookie: request.headers.get('cookie') ?? '' },
        cache: 'no-store',
        // Im Entwicklungsserver wird die Auskunft beim ersten Aufruf erst uebersetzt - das dauert laenger.
        signal: AbortSignal.timeout(process.env.NODE_ENV === 'development' ? 45_000 : 8_000),
      });
      if (!r.ok) {
        console.warn(`[verwaltung] ${adresse}: HTTP ${r.status}`);
        continue;
      }
      const j = await r.json() as { isAdmin?: boolean; rolle?: string | null };
      return j.isAdmin === true || j.rolle === 'manager';
    } catch (e) {
      console.warn(`[verwaltung] ${adresse}: ${(e as Error).message}`);
    }
  }
  // Keine Auskunft: wie bisher nicht angemeldet - die Verwaltung bleibt zu.
  return false;
}

/*
 * The private Finest Creative pages (lib/finestZugang): without the "finest"
 * tick they are a real 404 - the same page as any unknown address - decided
 * here before anything is rendered. The page checks again on the server; the
 * overlay itself (/overlays/finest/live) checks its own key and is not
 * routed through here.
 */
async function finestErlaubt(request: NextRequest): Promise<boolean> {
  if (!SITZUNGS_COOKIES.some((c) => request.cookies.get(c)?.value)) return false;
  for (const adresse of auskunftAdressen(request, '/api/finest/zugang')) {
    try {
      const r = await fetch(adresse, {
        headers: { cookie: request.headers.get('cookie') ?? '' },
        cache: 'no-store',
        signal: AbortSignal.timeout(process.env.NODE_ENV === 'development' ? 45_000 : 8_000),
      });
      if (r.status === 404) return false;
      if (r.ok) return true;
    } catch { /* next address */ }
  }
  return false;
}

/*
 * CompHub Awards 2026 (lib/awards): bis zum Start (lib/awardsStart) nur fuer den Admin. Fuer alle anderen ist /awards bis dahin ein echter 404 -
 * dieselbe Seite wie jede unbekannte Adresse, entschieden bevor etwas gebaut wird. Die Seite prueft auf dem Server noch einmal. Ab dem Start offen.
 */
async function awardsErlaubt(request: NextRequest): Promise<boolean> {
  if (awardsOeffentlich()) return true;
  for (const adresse of auskunftAdressen(request, '/api/awards/zugang')) {
    try {
      const r = await fetch(adresse, {
        headers: { cookie: request.headers.get('cookie') ?? '' },
        cache: 'no-store',
        signal: AbortSignal.timeout(process.env.NODE_ENV === 'development' ? 45_000 : 8_000),
      });
      if (r.status === 404) return false;
      if (r.ok) return true;
    } catch { /* naechste Adresse */ }
  }
  return false;
}

export async function middleware(request: NextRequest) {
  const pfad = request.nextUrl.pathname;
  /*
   * Eine Adresse fuer Google (14.11.2026): thecomphub.com und www.thecomphub.com standen als zwei Treffer in der Suche, einer mit altem Logo.
   * Seiten (nicht /api - Discord und Co. folgen keiner Weiterleitung) gehen dauerhaft auf www.
   */
  const host = (request.headers.get('x-forwarded-host') || request.headers.get('host') || '').split(',')[0].split(':')[0].trim().toLowerCase();
  if (host === 'thecomphub.com' && (request.method === 'GET' || request.method === 'HEAD')) {
    return NextResponse.redirect(`https://www.thecomphub.com${pfad}${request.nextUrl.search}`, 301);
  }
  /*
   * Die Tournament Leaders sind entfernt (Betreiber, 16.11.2026). Alte Links auf ihre Ansichten (/fncs?reiter=leaders, /globals-solos?ansicht=stats)
   * fuehren auf die normale Seite, statt eine leere Auswahl zu zeigen - die uebrigen Angaben (Region, Stufe) bleiben.
   * Ebenso die Aufsteiger der Statistik (Betreiber, 17.11.2026: entfernt) - /statistics?bereich=aufsteiger fuehrt auf die Startansicht.
   */
  const leaderParam = pfad === '/fncs' && request.nextUrl.searchParams.get('reiter') === 'leaders' ? 'reiter'
    : pfad === '/globals-solos' && request.nextUrl.searchParams.get('ansicht') === 'stats' ? 'ansicht'
      : pfad === '/statistics' && request.nextUrl.searchParams.get('bereich') === 'aufsteiger' ? 'bereich' : null;
  if (leaderParam) {
    const ziel = request.nextUrl.clone();
    ziel.searchParams.delete(leaderParam);
    return NextResponse.redirect(ziel, 301);
  }
  if (pfad === '/admin' || pfad.startsWith('/admin/')) {
    if (!(await verwaltungErlaubt(request))) {
      const ziel = new URL('/sign-in', request.url);
      ziel.searchParams.set('weiter', pfad);
      return NextResponse.redirect(ziel);
    }
  }
  if (pfad === '/awards' || pfad.startsWith('/awards/')) {
    if (!(await awardsErlaubt(request))) {
      return NextResponse.rewrite(new URL('/fehler/404', request.url), { status: 404, headers: { 'Cache-Control': 'private, no-store', 'Netlify-CDN-Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
    }
  }
  if ((pfad === '/overlays/finest' || pfad.startsWith('/overlays/finest/')) && !pfad.startsWith('/overlays/finest/live')) {
    if (!(await finestErlaubt(request))) {
      return NextResponse.rewrite(new URL('/fehler/404', request.url), { status: 404, headers: { 'Cache-Control': 'private, no-store', 'Netlify-CDN-Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
    }
  }
  const koepfe = new Headers(request.headers);
  koepfe.set('x-comphub-pfad', pfad);
  return NextResponse.next({ request: { headers: koepfe } });
}

export const config = {
  /*
   * Alles ausser den Dingen, die ohnehin nie ein Bereich sind: die eigenen
   * Schnittstellen, Nexts Bauwerk, die Bilddateien. Das spart bei jedem
   * Seitenaufruf eine Handvoll ueberfluessiger Durchlaeufe.
   */
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|logos|players|flags|bilder|spielerbilder-klein).*)'],
};
