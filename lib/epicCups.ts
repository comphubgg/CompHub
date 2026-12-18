import { epicFehlerart, epicPause } from './epicFehlerart.mjs';
import { sperreOrt, epicGesperrt, epicAbgelehnt, epicFrei, gemeinsameSperreLaden } from './epicSperre.mjs';
import { osirionAn, osirionErzwungen, holeSeiteOsirion, holeKatalogOsirion } from './osirionCups';
// Live-Daten aus Fortnite-Turnieren direkt von Epic.
//
// Warum direkt und nicht ueber einen Drittanbieter: Epic ist die einzige
// Quelle, die Live-Leaderboards vollstaendig und kostenlos liefert. Die
// bekannten Anbieter verlangen entweder Geld (api-fortnite.com ab 8,49 EUR)
// oder sind praktisch unbrauchbar (CitoAPI: 500 Anfragen pro Monat).
//
// Wichtig: Epic gibt in den Leaderboards nur Account-IDs zurueck, keine
// Namen. Die werden in einem zweiten Schritt aufgeloest - genau der Schritt,
// den Website-Scraping ueberspringt, weshalb dort oft der Esports-Team-Tag
// statt des echten Duo-Partners landet.

import fs from '@/lib/ablageFs';
import path from 'path';
import { DATEN_ORT } from './datenOrt';
sperreOrt(DATEN_ORT);
import { epicNamen } from './epicNamenVorrat';

import { spielerbildGross, spielerbilderFrei } from './spielerbildKlein';
import { landAusGeoToken } from './spielerFlagge.mjs';
// Oeffentlich dokumentierter Epic Android-Game-Client. Kein Geheimnis.
// Der PC-Client faellt raus: der darf keine dauerhafte Geraete-Anmeldung
// anlegen; der iOS-Client wurde von Epic abgeschaltet.
const CLIENT_ID = '3f69e56c7649492c8cc29f1af08a8a12';
const CLIENT_SECRET = 'b51ee9cb12234f50a69efa67ef53812e';
const BASIC =
  'basic ' + Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString('base64');

// EPIC_ACCOUNT_URL / EPIC_EVENTS_URL nur fuer den Test gegen eine nachgebaute Epic-Schnittstelle (scripts/sofort-test) - im Betrieb nie gesetzt.
export const ACCOUNT = process.env.EPIC_ACCOUNT_URL || 'https://account-public-service-prod.ol.epicgames.com';
export const EVENTS = process.env.EPIC_EVENTS_URL || 'https://events-public-service-live.ol.epicgames.com';
export const LOGIN_URL =
  `https://www.epicgames.com/id/api/redirect?clientId=${CLIENT_ID}&responseType=code`;

// Epic liefert hoechstens 100 Seiten a 100 Eintraege.
export const MAX_PAGES = 100;

const AUTH_FILE = path.join(DATEN_ORT, 'epic-auth.json');

// ---------------------------------------------------------------- Typen

export interface EpicAuth {
  mode: 'device' | 'refresh';
  accountId: string;
  deviceId?: string;
  secret?: string;
  refreshToken?: string;
  displayName?: string;
}

export interface CupSpieler {
  id: string;
  name: string;
  img?: string | null;
  logo?: string | null;
  /** Der Name, unter dem das Werkzeug den Spieler fuehrt (Profil, Szene-Liste, sonst ohne Orgtag) - nicht der, den er gerade traegt. */
  anzeige?: string;
  land?: string | null;
  /**
   * Die Flagge, die der Spieler in Fortnite selbst gewaehlt hat - Epic fuehrt sie je Eintrag als playerFlagTokens ("GroupIdentity_GeoIdentity_germany",
   * lib/spielerFlagge.mjs). Quelle "spiel": nach Profil und Szene-Liste, vor Noble (16.11.2026).
   */
  spielLand?: string;
}

export interface CupMatch {
  sessionId?: string;
  endTime?: string;
  placement?: number;
  elims?: number;
  wins?: number;
  timeAlive?: number;
  damage?: number;
  damageTaken?: number;
  headshots?: number;
  damageSquad?: number;
  strecke?: number;
  kisten?: number;
  heilung?: number;
  schild?: number;
  /*
   * WoodAcquired/StoneAcquired/MetalAcquired/IngredientAcquired (15.11.2026): "erhalten", nicht "gefarmt" - Epic sagt nicht, woher. Geprueft: 248 EU-Fenster S30-S43,
   * 150.223 Sitzungen, kein einziges Mal mitgeschickt (scripts/diag-epic-alt.mjs). Mats Farmed kommt deshalb immer aus den Replays.
   */
  holzErhalten?: number;
  steinErhalten?: number;
  metallErhalten?: number;
  zutatErhalten?: number;
  holzVerbaut?: number;
  steinVerbaut?: number;
  metallVerbaut?: number;
  zutatVerbaut?: number;
  tiebreaker?: number;
  /** Punkte dieses Spiels fuer die Platzierung bzw. fuer Eliminierungen - aus Epics Punkteaufschluesselung gerechnet (lib/epicCups, formeEintrag). */
  punktePlatz?: number;
  punkteElim?: number;
  [key: string]: unknown;
}

export interface CupEintrag {
  rank: number;
  /** Epics Perzentil (0..1) - siehe RohEintrag. */
  percentile?: number;
  points: number;
  elims: number;
  games: number;
  wins: number;
  bestPlace: number | null;
  damage: number;
  damageTaken: number;
  headshots: number;
  timeAlive: number;
  /** Schaden des gesamten Teams, sofern das Turnier ihn mitschickt. */
  damageSquad: number;
  /** Gefarmte Mats laut Epic: Epic fuehrt keinen solchen Wert, immer 0 - Mats Farmed kommt aus den Replays (app/api/cup-stats). */
  matsGefarmt: number;
  /** Erhaltenes Material laut Epic (WoodAcquired usw.), falls ein Turnier es je mitschickt - Quelle unbekannt, also hoechstens "Collected", nie "Farmed". */
  matsErhalten?: number;
  /** Verbautes Material. Nicht dasselbe wie gesetzte Bauteile. */
  matsVerbaut: number;
  /** Zu Fuss zurueckgelegte Strecke in Zentimetern. */
  strecke: number;
  kisten: number;
  heilung: number;
  schild: number;
  avgPoints: number;
  avgPlace: number;
  avgElims: number;
  avgTimeAlive: number;
  kd: number;
  teamId: string | null;
  matches: CupMatch[];
  players: CupSpieler[];
  /** Die Punkte aus Platzierungen und die aus Eliminierungen - Epics Aufschluesselung. */
  punktePlatz?: number;
  punkteElims?: number;
  page?: number;
}

export interface CupFenster {
  status: 'live' | 'kommt' | 'vorbei';
  begin: number;
  /** Fehlt bei nachgetragenen Turnieren - siehe ArchivEintrag. */
  end?: number;
  name: string;
  eventId: string;
  windowId: string;
}

export class EpicLoginNoetig extends Error {
  needsLogin = true;
  constructor(msg = 'Epic ist nicht eingerichtet. Einmal ausfuehren: npm run epic-login') {
    super(msg);
  }
}

// ---------------------------------------------------------------- HTTP

/**
 * Eine Anfrage an Epic - und bei 401 genau ein zweiter Versuch.
 *
 * Anlass: im Beitrags-Werkzeug stand nach einem Klick auf "Daten laden" ein
 * roter Block mit "HTTP 401 ... errors.com.epicgames.common.unauthorized"
 * samt vollstaendiger Adresse. Die Zugangsdaten waren in Ordnung - mit einem
 * frisch geholten Token antwortete dieselbe Adresse sofort mit 200. Im
 * Speicher lag also ein Token, das Epic nicht mehr gelten liess, und es
 * blieb dort bis zum Ablauf seiner gerechneten Frist: bis zu zwei Stunden,
 * in denen jeder Abruf scheiterte.
 *
 * Warum Epic ein Token vor der Zeit verwirft, laesst sich von aussen nicht
 * feststellen - ein Gegenversuch zeigte, dass ein zweites Token das erste
 * nicht abloest. Die Antwort darauf muss deshalb die Anfrage selbst geben:
 * einmal neu anmelden und noch einmal fragen. Nur einmal, und nur wenn
 * ueberhaupt mit einem Zugang gefragt wurde - sonst liefe die Anmeldung
 * selbst in eine Schleife.
 */
async function req<T = unknown>(
  url: string, opts: RequestInit = {}, nochmal = true,
): Promise<T> {
  const res = await fetch(url, { ...opts, cache: 'no-store' });
  const text = await res.text();
  let body: unknown;
  try { body = JSON.parse(text); } catch { body = text; }
  if (!res.ok) {
    const mit = (opts.headers as Record<string, string> | undefined)?.Authorization;
    if (res.status === 401 && nochmal && mit?.toLowerCase().startsWith('bearer')) {
      verwirfToken();
      const { token } = await getToken();
      return req<T>(url, {
        ...opts,
        headers: { ...(opts.headers as Record<string, string>), Authorization: token },
      }, false);
    }
    if (url === `${ACCOUNT}/account/api/oauth/token` && (res.status === 403 || res.status === 429)) {
      const art = epicFehlerart(res.headers.get('content-type'), body);
      console.warn('Epic-Anmeldung', res.status, art);
      // Gemeinsame Sperre fuer alle Vorgaenge dieses Rechners (lib/epicSperre.mjs) - nur bei Epics Sperrseite oder 429.
      if (res.status === 429 || art === 'HTML') epicAbgelehnt(res.status, art, res.headers.get('retry-after'));
      SPERRE.bis = Date.now() + epicPause(res.headers.get('retry-after'));
      SPERRE.grund = GESPERRT;
      throw new Error(GESPERRT);
    }
    const b = body as { errorMessage?: string; errorCode?: string };
    const msg = b?.errorMessage || b?.errorCode || String(text).slice(0, 300);
    /*
     * Ein 401, der auch den zweiten Versuch ueberlebt, gehoert in einem Satz
     * auf den Bildschirm - nicht als Rohtext.
     *
     * Vorher stand im Beitrags-Werkzeug ein roter Block mit der vollen
     * Adresse, und in der Adresse steht die eigene Konto-Id. Fuer die
     * Fehlersuche bleibt sie im Server-Protokoll.
     */
    if (res.status === 401) {
      console.warn(`Epic antwortete 401 bei ${url}`);
      throw new Error('Epic hat die Anmeldung abgelehnt (401). Der Zugang wurde '
        + 'bereits einmal erneuert. Bleibt es dabei, einmal "npm run epic-login" '
        + 'ausführen.');
    }
    throw new Error(`HTTP ${res.status} bei ${url} -> ${msg}`);
  }
  return body as T;
}

// ---------------------------------------------------------------- Anmeldung

// Zugangsdaten kommen entweder aus der Datei (lokal) oder aus einer
// Umgebungsvariablen (fuer Vercel, wo nichts geschrieben werden darf).
async function ladeAuth(): Promise<EpicAuth> {
  const ausEnv = process.env.EPIC_DEVICE_AUTH;
  if (ausEnv) {
    try { return JSON.parse(ausEnv) as EpicAuth; }
    catch { throw new EpicLoginNoetig('EPIC_DEVICE_AUTH ist kein gueltiges JSON'); }
  }
  /*
   * Den zuletzt gelesenen Zugang behalten. Bei Vercel liegt die Datei in
   * der Ablage; antwortet die einen Moment nicht, hiess es sonst "Epic ist
   * nicht eingerichtet", obwohl derselbe Vorgang den Zugang eben noch
   * hatte. Ein Geraetezugang aendert sich nicht, er darf im Speicher bleiben.
   */
  try {
    const a = JSON.parse(await fs.readFile(AUTH_FILE, 'utf8')) as EpicAuth;
    authGemerkt = a;
    return a;
  } catch {
    if (authGemerkt) return authGemerkt;
    throw new EpicLoginNoetig();
  }
}
let authGemerkt: EpicAuth | null = null;

export async function speichereAuth(a: EpicAuth): Promise<void> {
  await fs.mkdir(path.dirname(AUTH_FILE), { recursive: true });
  await fs.writeFile(AUTH_FILE, JSON.stringify(a, null, 2));
}

export async function istEingerichtet(): Promise<boolean> {
  if (process.env.EPIC_DEVICE_AUTH || authGemerkt) return true;
  try { await fs.access(AUTH_FILE); return true; } catch { return false; }
}

// Access-Tokens gelten rund zwei Stunden. Einen im Speicher halten und erst
// kurz vor Ablauf erneuern spart Anfragen an Epic.
let tokenCache: { token: string; accountId: string; displayName?: string } | null = null;
let tokenBis = 0;

/**
 * Den gemerkten Zugang wegwerfen.
 *
 * Nach einem 401 ist er nichts mehr wert; ohne dieses Wegwerfen bliebe er
 * bis zum Ende seiner gerechneten Frist im Speicher und jede Anfrage
 * scheiterte weiter.
 */
export function verwirfToken() { tokenCache = null; tokenBis = 0; }

/*
 * Gleichzeitige Anfragen teilen sich eine Anmeldung (vorher holte jeder Aufruf beim Kaltstart seine eigene - jede ist bei Epic eine Sitzung). Lehnt Epic
 * wegen zu vieler Sitzungen ab, wird zwei Minuten nicht erneut gefragt, und auf der Seite steht ein Satz statt der Rohantwort (Betreiber, 7.11.2026).
 */
let tokenLaeuft: Promise<{ token: string; accountId: string; displayName?: string }> | null = null;
/*
 * Die Pause gilt fuer den ganzen Vorgang, nicht je Routen-Bauteil (globalThis wie bei den Namen unten): sonst fragt jedes Bauteil weiter selbst.
 * HTTP 403 allein belegt keine bestimmte Ursache. Die Pause gilt auch bei abgelehnten Refresh-Anfragen.
 */
const SPERRE = ((globalThis as { __comphubEpicSperre?: { bis: number; grund?: string } }).__comphubEpicSperre ??= { bis: 0 });
const ZU_VIELE = 'Epic lässt gerade keine weitere Anmeldung zu. In ein paar Minuten geht es wieder.';
const GESPERRT = 'Epic blockiert gerade die Anmeldung unseres Servers. Es wird in ein paar Minuten automatisch erneut versucht.';
/*
 * Ueberlebenszeit ohne doppelt gezaehlte Zeit (8.11.2026: R8 JUDA, FNCS Solo Reload EU, stand bei 2 Std 56 Min - Epic fuehrte zwei fast gleichzeitige Spiele, 17:46:44 und
 * 17:46:45, und ein 4-Minuten-Spiel mitten in einem anderen; vermutlich ein Wiedereinstieg nach Verbindungsabbruch, den Epic als eigenes Spiel zaehlt). Jedes Spiel ist die
 * Zeitspanne [Ende - Zeit, Ende]; gezaehlt wird die Vereinigung. Ohne Endzeiten null (dann gilt die Summe).
 */
export function lebenOhneUeberlappung(spiele: Array<{ endTime?: string; timeAlive?: number }>): number | null {
  const iv = spiele.map((m) => { const e = Date.parse(m.endTime ?? ''); return Number.isFinite(e) && (m.timeAlive ?? 0) > 0 ? [e - (m.timeAlive ?? 0) * 1000, e] as [number, number] : null; });
  if (!iv.length || iv.some((x) => !x)) return null;
  const s = (iv as Array<[number, number]>).sort((a, b) => a[0] - b[0]);
  let summe = 0; let [a, b] = s[0];
  for (const [x, y] of s.slice(1)) { if (x <= b) b = Math.max(b, y); else { summe += b - a; [a, b] = [x, y]; } }
  return Math.round((summe + b - a) / 1000);
}

export async function getToken() {
  if (tokenCache && Date.now() < tokenBis) return tokenCache;
  if (Date.now() < SPERRE.bis) throw new Error(SPERRE.grund ?? ZU_VIELE);
  await gemeinsameSperreLaden();
  if (!tokenLaeuft && epicGesperrt()) throw new Error(GESPERRT);
  tokenLaeuft ??= tokenHolen().catch((e) => {
    const m = String((e as Error)?.message);
    if (/too many sessions/i.test(m)) { SPERRE.bis = Date.now() + 120_000; SPERRE.grund = ZU_VIELE; throw new Error(ZU_VIELE); }
    if (/^HTTP (403|429) bei \S*oauth\/token/.test(m)) {
      console.warn(`Epic sperrt die Anmeldung (${m.slice(5, 8)}) - zehn Minuten Pause`);
      SPERRE.bis = Date.now() + 10 * 60_000; SPERRE.grund = GESPERRT; throw new Error(GESPERRT);
    }
    throw e;
  }).finally(() => { tokenLaeuft = null; });
  return tokenLaeuft;
}

async function tokenHolen() {

  const a = await ladeAuth();
  const body = a.mode === 'refresh'
    ? new URLSearchParams({ grant_type: 'refresh_token', refresh_token: a.refreshToken! })
    : new URLSearchParams({
        grant_type: 'device_auth',
        account_id: a.accountId,
        device_id: a.deviceId!,
        secret: a.secret!,
      });

  let tok: { access_token: string; account_id: string; displayName?: string;
             expires_in?: number; refresh_token?: string };
  try {
    tok = await req(`${ACCOUNT}/account/api/oauth/token`, {
      method: 'POST',
      headers: { Authorization: BASIC, 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
  } catch (e) {
    if ((e as Error)?.message === GESPERRT) throw e;
    if (a.mode === 'refresh') throw new EpicLoginNoetig('Die Anmeldung ist abgelaufen.');
    // Ein widerrufener Geraetezugang ist kein Ausfall, sondern ein Fall fuer npm run epic-login - als 500 machte der
    // Lastverteiler daraus eine Fehlerseite und #admin-alarm meldete "Seite gestoert" (31.10.2026).
    if (/credentials you are using are invalid|invalid_account_credentials/i.test(String((e as Error)?.message)))
      throw new EpicLoginNoetig('Der Epic-Geraetezugang ist ungueltig. Einmal ausfuehren: npm run epic-login');
    throw e;
  }

  // Refresh-Token rotiert bei jedem Abruf - den neuen sofort sichern.
  if (a.mode === 'refresh' && tok.refresh_token && !process.env.EPIC_DEVICE_AUTH) {
    await speichereAuth({ ...a, refreshToken: tok.refresh_token });
  }

  epicFrei();
  tokenCache = {
    token: 'bearer ' + tok.access_token,
    accountId: tok.account_id,
    displayName: tok.displayName,
  };
  tokenBis = Date.now() + Math.max(60, (tok.expires_in ?? 7200) - 300) * 1000;
  return tokenCache!;
}

// ---------------------------------------------------------------- Namen

/*
 * Einmal je Prozess, nicht je Bauteil (17.11.2026): Next laedt diese Datei in mehrere Routen-Bauteile, jedes mit eigenem Modulzustand. Gemessen im
 * Commit-Verlauf von comphub-daten nach dem Umstellen auf gesammeltes Schreiben: mehrere Schreiber je Minute im Abstand von fuenf Sekunden - also
 * mehrere Zwischenspeicher, mehrere Vormerkungen, mehrere Uhren. Ueber globalThis teilen sie sich Vorrat, Vormerkung und Takt.
 */
type NamenZustand = {
  cache: Map<string, string>; neu: Map<string, string>;
  geladen: boolean; zuletzt: number; schreibt: boolean; uhr: ReturnType<typeof setTimeout> | null;
};
const NZ: NamenZustand = ((globalThis as { __comphubEpicNamen?: NamenZustand }).__comphubEpicNamen ??= {
  cache: new Map(), neu: new Map(), geladen: false, zuletzt: 0, schreibt: false, uhr: null,
});
const nameCache = NZ.cache;
/** Konten, zu denen Epic gerade keinen Namen nannte - kurz nicht neu fragen. */
const ohneNamenBis = new Map<string, number>();

/*
 * Aufgeloeste Namen ueberdauern den Vorgang.
 *
 * Der Zwischenspeicher oben lebt im laufenden Vorgang. Auf einem eigenen
 * Server genuegt das: er laeuft wochenlang, und nach dem ersten Cup kennt er
 * die Namen. Bei Vercel endet der Vorgang nach der Antwort, der naechste
 * Besucher faengt bei null an - und jede Bestenliste loest wieder
 * fuenfhundert Konten bei Epic auf. Epic hat darauf so geantwortet, wie es
 * sich gehoert:
 *
 *   HTTP 429 - Operation access is limited by throttling policy,
 *   please try again in 499 second(s)
 *
 * Auf der Seite stand daraufhin statt der Bestenliste diese Meldung. Deshalb
 * liegen die Namen jetzt zusaetzlich in der Ablage, und zwar an derselben
 * Stelle, die es dafuer schon gibt. Sie aendern sich selten, und wenn doch,
 * wird der neue Name beim naechsten Auflosen ueberschrieben.
 */
const NAMEN_ABLAGE = 'epic-namen.json';

/**
 * Was seit dem letzten erfolgreichen Schreiben neu aufgeloest wurde (Id -> Name) - nur das geht hinaus.
 *
 * Bis 17.11.2026 schrieb namenSichern() den ganzen Zwischenspeicher dieses Vorgangs als neue epic-namen.json. Mehrere Vorgaenge
 * (Instanzen, Routen) mit unterschiedlich grossem Vorrat schrieben abwechselnd: im Archiv sprang die Datei alle ein bis drei Sekunden
 * zwischen 8.000 und 21.000 Eintraegen (gemessen am Commit-Verlauf von comphub-daten), und was der kleinere Vorrat nicht kannte, war
 * weg. Ausserdem war das die meiste Last in der einen Schreibreihe (lib/ablageGitDaten), in der dann die Foto-Pool-Speicherungen
 * warteten. Jetzt: nur Neues, hoechstens einmal je NAMEN_ABSTAND_MS, und auf den frisch gelesenen Stand gesetzt (aendereJson) -
 * vorhandene Eintraege bleiben, ein Name wird nur durch einen frisch von Epic geholten, gueltigen ersetzt.
 */
const namenNeu = NZ.neu;
/*
 * Fuenf Minuten, nicht eine (17.11.2026): jedes Schreiben liest, parst, schreibt und laedt die ganze Datei (14 MB, ~269.000 Eintraege) hoch - gemessen
 * rund 0,5 s blockierte Ereignisschleife und +130 MB rss je Mal, und es belegt die eine Schreibreihe (lib/ablageGitDaten) mit einem 19-MB-Upload.
 * Was dazwischen aufgeloest wird, steht in nameCache; nach einem Neustart fehlt hoechstens dieser Rest im Archiv und wird bei Epic neu geholt.
 */
const NAMEN_ABSTAND_MS = 5 * 60_000;

/** Ein Name, der in den Vorrat darf: nicht leer und keine gekuerzte Id (siehe unten). */
const gueltigerName = (id: string, name: string | undefined): name is string => Boolean(name) && name !== id.slice(0, 8);

/*
 * Der Vorrat aus der Ablage ist der gemeinsame, nur lesende Stand aus lib/epicNamenVorrat (einmal je Prozess geparst, 17.11.2026). Bis dahin kopierte
 * namenLaden alle ~269.000 Eintraege in nameCache (0,4 s und ~60 MB extra); nameCache haelt jetzt nur, was dieser Vorgang selbst von Epic geholt hat.
 */
async function namenVorrat(): Promise<Readonly<Record<string, string>>> {
  try { return await epicNamen(); } catch { return {}; }
}

/**
 * Zurueckschreiben - beilaeufig, nicht im Weg der Antwort, gesammelt.
 *
 * Ein Besucher soll nicht darauf warten, dass Namen abgelegt werden. Schlaegt es fehl, ist auch das kein Grund, die Bestenliste nicht
 * auszuliefern: die Namen bleiben vorgemerkt und gehen beim naechsten Mal mit.
 */
function namenSichern(): void {
  if (!namenNeu.size || NZ.schreibt || NZ.uhr) return;
  const warten = NZ.zuletzt + NAMEN_ABSTAND_MS - Date.now();
  if (warten > 0) {
    NZ.uhr = setTimeout(() => { NZ.uhr = null; namenSichern(); }, warten);
    NZ.uhr.unref?.();
    return;
  }
  void namenJetztSchreiben();
}

async function namenJetztSchreiben(): Promise<void> {
  NZ.schreibt = true;
  const teil = new Map(namenNeu);
  try {
    const { aendereJson } = await import('@/lib/ablage');
    await aendereJson<Record<string, string>>(NAMEN_ABLAGE, {}, (vorrat) => {
      for (const [id, name] of teil) if (gueltigerName(id, name)) vorrat[id] = name;
    }, 1);
    // Geschrieben: aus der Vormerkung nehmen, was inzwischen nicht schon wieder neuer ist. (Kein Durchlauf ueber alle Eintraege mehr - 0,4 s je Mal;
    // es gibt einen Schreiber je Prozess, und gelesen wird ueber lib/epicNamenVorrat.)
    for (const [id, name] of teil) if (namenNeu.get(id) === name) namenNeu.delete(id);
  } catch { /* bleibt vorgemerkt - beim naechsten Mal wieder */ }
  NZ.zuletzt = Date.now();
  NZ.schreibt = false;
  namenSichern();
}

let namenGebremstBis = 0;

export async function loeseNamenAuf(ids: string[], token: string) {
  const vorrat = await namenVorrat();
  const bekannt = (id: string): string | undefined => {
    const c = nameCache.get(id);
    if (c) return c;
    const v = vorrat[id];
    return gueltigerName(id, v) ? v : undefined;
  };

  const out: Record<string, string> = {};
  const fehlend: string[] = [];
  for (const id of new Set(ids)) {
    const c = bekannt(id);
    if (c && c !== id.slice(0, 8)) out[id] = c; else if ((ohneNamenBis.get(id) ?? 0) > Date.now()) out[id] = id.slice(0, 8); else fehlend.push(id);
  }

  /*
   * Die fehlenden Namen in Gruppen nebeneinander holen, nicht nacheinander.
   *
   * Epic nimmt hundert Konten je Abfrage. Bei einem offenen Cup mit
   * fuenftausend Teams sind das zehntausend Konten und damit hundert
   * Abfragen - im Gaensemarsch gemessen neunundfuenfzig Sekunden fuer ein
   * Fenster, das noch nie abgerufen wurde. Genau daran ist der tiefe Abruf
   * der Bestenliste bisher in Vercels Zeitgrenze gelaufen.
   *
   * Vier gleichzeitig ist dieselbe Groessenordnung, in der nebenan schon
   * die Leaderboard-Seiten geholt werden (sechs). Mehr waere reizvoll,
   * bringt aber nur eine 429 von Epic ein - und dann steht die Seite ganz.
   */
  const GLEICHZEITIG = 4;

  /*
   * Bremst Epic die Namensabfrage (429, 30.10.2026 gemessen), fiel bisher die ganze Bestenliste aus - die Platzierungen waren da, nur die Namen nicht.
   * Jetzt ein zweiter Versuch nach kurzer Pause, und danach fehlen nur diese Namen: die Konten stehen mit gekuerzter Id da (nicht im Vorrat, siehe unten)
   * und bekommen ihren Namen beim naechsten Abruf.
   */
  let gebremst = Date.now() < namenGebremstBis;
  const holeGruppe = async (chunk: string[]) => {
    const qs = chunk.map((id) => `accountId=${id}`).join('&');
    const hole = () => req<Array<{
      id: string; displayName?: string;
      externalAuths?: Record<string, { externalDisplayName?: string;
                                       authIds?: Array<{ id: string }> }>;
    }>>(`${ACCOUNT}/account/api/public/account?${qs}`, {
      headers: { Authorization: token },
    });
    if (gebremst) return [];
    try { return await hole(); } catch (e) {
      if (!/HTTP 429/.test(String((e as Error)?.message))) throw e;
      await new Promise((r) => setTimeout(r, 2_000));
      // Eine Minute lang fragt dann niemand mehr nach Namen - jede weitere Abfrage verlaengert bei Epic nur die Sperre.
      try { return await hole(); } catch { gebremst = true; namenGebremstBis = Date.now() + 60_000; return []; }
    }
  };

  const bloecke: string[][] = [];
  for (let i = 0; i < fehlend.length; i += 100) bloecke.push(fehlend.slice(i, i + 100));

  for (let i = 0; i < bloecke.length; i += GLEICHZEITIG) {
    const gruppe = bloecke.slice(i, i + GLEICHZEITIG).map(holeGruppe);
    const accs = (await Promise.all(gruppe)).flat();
    for (const acc of accs) {
      // Konsolen-Accounts haben teils keinen Epic-Namen -> externalAuths.
      let name = acc.displayName;
      if (!name && acc.externalAuths) {
        const ext = Object.values(acc.externalAuths)[0];
        if (ext) name = ext.externalDisplayName || ext.authIds?.[0]?.id;
      }
      name = name || acc.id.slice(0, 8);
      /*
       * Eine gekuerzte Id ist kein Name.
       *
       * Sie entsteht, wenn Epic zu einem Konto nichts herausgibt - etwa weil
       * es geloescht wurde. Waere sie im Vorrat, staende sie dort fuer immer,
       * auch wenn Epic den Namen spaeter wieder kennt.
       */
      // Auch nicht im Speicher des Vorgangs (15.11.2026: sonst blieb ein Konto bis zum Neustart "b830d2ba"); nur eine Minute nicht neu fragen.
      if (gueltigerName(acc.id, name)) {
        if (bekannt(acc.id) !== name) namenNeu.set(acc.id, name);
        nameCache.set(acc.id, name);
      } else ohneNamenBis.set(acc.id, Date.now() + 60_000);
      if (ohneNamenBis.size > 50_000) ohneNamenBis.clear();
      out[acc.id] = name;
    }
  }
  for (const id of fehlend) if (!out[id]) out[id] = id.slice(0, 8);

  // Beilaeufig ablegen, ohne die Antwort aufzuhalten (gesammelt, siehe namenNeu).
  namenSichern();
  return out;
}

// ---------------------------------------------------------------- Cups

export async function listeCups(region = 'EU') {
  const { token, accountId, displayName } = await getToken();
  const data = await req<{ events?: Array<{
    eventId: string; displayDataId?: string;
    eventWindows?: Array<{ eventWindowId: string; beginTime: string; endTime: string }>;
  }> }>(
    `${EVENTS}/api/v1/events/Fortnite/download/${accountId}` +
    `?region=${encodeURIComponent(region)}&platform=Windows&teamAccountIds=${accountId}`,
    { headers: { Authorization: token } },
  );

  const now = Date.now();
  const rows: CupFenster[] = [];
  for (const ev of data.events ?? []) {
    for (const w of ev.eventWindows ?? []) {
      const begin = new Date(w.beginTime).getTime();
      const end = new Date(w.endTime).getTime();
      rows.push({
        status: now >= begin && now <= end ? 'live' : now < begin ? 'kommt' : 'vorbei',
        begin, end,
        name: ev.displayDataId || ev.eventId,
        eventId: ev.eventId,
        windowId: w.eventWindowId,
      });
    }
  }
  rows.sort((a, b) => b.begin - a.begin);
  return { account: displayName, region, windows: rows };
}

// Epic benennt die Werte je Match ueber Index-Schluessel.
// Epic benennt dieselbe Groesse je nach Turnier unterschiedlich - beide
// Schreibweisen zeigen auf denselben Zielnamen. Welche Felder ein Turnier
// ueberhaupt mitschickt, legt Epic je Cup fest; alles Unbekannte wandert
// unveraendert mit durch.
const STAT_NAMEN: Record<string, string> = {
  PLACEMENT_STAT_INDEX: 'placement',
  PLACEMENT_TIEBREAKER_STAT: 'tiebreaker',
  TEAM_ELIMS_STAT_INDEX: 'elims',
  VICTORY_ROYALE_STAT_INDEX: 'wins',
  VICTORY_ROYALE_STAT: 'wins',
  TIME_ALIVE_STAT: 'timeAlive',
  DAMAGE_TO_PLAYERS_STAT: 'damage',
  DamageDealt: 'damage',
  DamageDealt_Players_BySquad: 'damageSquad',
  DAMAGE_TAKEN_STAT: 'damageTaken',
  DamageReceived: 'damageTaken',
  HEADSHOTS_STAT: 'headshots',
  Headshots: 'headshots',
  MATCH_PLAYED_STAT: 'matches',
  OpenChests: 'kisten',
  GainedHealthTimes: 'heilung',
  GainedShieldTimes: 'schild',
  Travel_Distance_Ground: 'strecke',
  WoodAcquired: 'holzErhalten',
  StoneAcquired: 'steinErhalten',
  MetalAcquired: 'metallErhalten',
  IngredientAcquired: 'zutatErhalten',
  WoodExpended: 'holzVerbaut',
  StoneExpended: 'steinVerbaut',
  MetalExpended: 'metallVerbaut',
  IngredientExpended: 'zutatVerbaut',
};

export interface RohEintrag {
  rank: number;
  pointsEarned: number;
  /** Epics Anteil am ganzen Feld (0.023 = Top 2,3 %) - auch jenseits der 10.000 Plaetze, die Epic herausgibt. */
  percentile?: number;
  teamId?: string;
  teamAccountIds?: string[];
  /** Je Konto die Flagge, die der Spieler in Fortnite gewaehlt hat ("GroupIdentity_GeoIdentity_<land>"). */
  playerFlagTokens?: Record<string, string>;
  /** Epics Aufschluesselung der Punkte: je Stufe "PLACEMENT_STAT_INDEX:12" bzw. "TEAM_ELIMS_STAT_INDEX:1" Punkte und wie oft erreicht. */
  pointBreakdown?: Record<string, { pointsEarned?: number; timesAchieved?: number }>;
  sessionHistory?: Array<{
    sessionId?: string; endTime?: string;
    trackedStats?: Record<string, number>;
  }>;
}

/**
 * Die Wertung eines Fensters: wie viele Punkte ein Platz (je Stufe "Platz n oder besser") und eine Eliminierung geben. Aus den Aufschluesselungen
 * der Eintraege einer Seite - jede Stufe, die irgendein Team erreicht hat, nennt ihren Wert. Damit lassen sich die Punkte jedes einzelnen
 * Games rechnen (Replay-Seiten: "wie viele Punkte hat dieses Team in diesem Game gemacht").
 */
export function wertungAus(eintraege: RohEintrag[]): { platz: Record<string, number>; elim: number } {
  const platz: Record<string, number> = {};
  let elim = 0;
  for (const e of eintraege) {
    for (const [k, v] of Object.entries(e.pointBreakdown ?? {})) {
      if (!v.timesAchieved) continue;
      const wert = (v.pointsEarned ?? 0) / v.timesAchieved;
      const [typ, nr] = k.split(':');
      if (/PLACEMENT_STAT_INDEX$/.test(typ)) platz[nr] = wert;
      else if (/TEAM_ELIMS_STAT_INDEX$/.test(typ)) elim = wert;
    }
  }
  return { platz, elim };
}

function formeEintrag(e: RohEintrag, namen: Record<string, string>): CupEintrag {
  const hist = e.sessionHistory ?? [];
  let elims = 0, wins = 0, damage = 0, damageTaken = 0, timeAlive = 0, headshots = 0;
  let damageSquad = 0, matsErhalten = 0, matsVerbaut = 0, strecke = 0, kisten = 0;
  const matsGefarmt = 0;
  let heilung = 0, schild = 0;
  let bestPlace: number | null = null;
  let platzSumme = 0, platzAnzahl = 0;
  const matches: CupMatch[] = [];

  for (const s of hist) {
    const st = s.trackedStats ?? {};
    const m: CupMatch = { sessionId: s.sessionId, endTime: s.endTime };
    // Bekannte Werte benennen, alles andere unveraendert mitnehmen.
    for (const k of Object.keys(st)) {
      const name = STAT_NAMEN[k];
      if (name) (m as Record<string, unknown>)[name] = st[k];
      else (m as Record<string, unknown>)[k] = st[k];
    }
    elims += m.elims ?? 0;
    damage += m.damage ?? 0;
    damageTaken += m.damageTaken ?? 0;
    timeAlive += m.timeAlive ?? 0;
    headshots += m.headshots ?? 0;
    damageSquad += m.damageSquad ?? 0;
    strecke += m.strecke ?? 0;
    kisten += m.kisten ?? 0;
    heilung += m.heilung ?? 0;
    schild += m.schild ?? 0;
    // Erhaltenes Material zaehlt Epic (falls ueberhaupt) getrennt nach Holz, Stein, Metall und Zutaten - ohne Quelle, darum nicht "gefarmt".
    matsErhalten += (m.holzErhalten ?? 0) + (m.steinErhalten ?? 0)
                  + (m.metallErhalten ?? 0) + (m.zutatErhalten ?? 0);
    matsVerbaut += (m.holzVerbaut ?? 0) + (m.steinVerbaut ?? 0)
                 + (m.metallVerbaut ?? 0) + (m.zutatVerbaut ?? 0);
    if (typeof m.placement === 'number') {
      if (bestPlace === null || m.placement < bestPlace) bestPlace = m.placement;
      if (m.placement === 1) wins++;
      platzSumme += m.placement;
      platzAnzahl++;
    }
    matches.push(m);
  }
  timeAlive = lebenOhneUeberlappung(matches) ?? timeAlive;

  /*
   * Punkte aus Platzierung und aus Eliminierungen.
   *
   * Epic nennt je Stufe, wie oft sie erreicht wurde und wie viele Punkte das gab ("PLACEMENT_STAT_INDEX:12": Platz 12 oder besser,
   * "TEAM_ELIMS_STAT_INDEX:1": je Eliminierung). Daraus der Wert je Erreichen; ein Spiel mit Platz p hat alle Stufen ab p erreicht.
   * So laesst sich auch je Spiel sagen, wie viele Punkte aus der Platzierung und wie viele aus Eliminierungen kamen (Osirion zeigt beides).
   */
  const stufen = new Map<number, number>();
  let elimWert = 0, punktePlatz = 0, punkteElims = 0;
  for (const [k, v] of Object.entries(e.pointBreakdown ?? {})) {
    const [typ, nr] = k.split(':');
    const wert = v.timesAchieved ? (v.pointsEarned ?? 0) / v.timesAchieved : 0;
    if (/PLACEMENT_STAT_INDEX$/.test(typ)) { stufen.set(Number(nr), wert); punktePlatz += v.pointsEarned ?? 0; }
    else if (/TEAM_ELIMS_STAT_INDEX$/.test(typ)) { elimWert = wert; punkteElims += v.pointsEarned ?? 0; }
  }
  if (stufen.size || elimWert) {
    for (const m of matches) {
      if (typeof m.placement === 'number') {
        const p = m.placement;
        m.punktePlatz = +[...stufen.entries()].reduce((a, [n, w]) => (n >= p ? a + w : a), 0).toFixed(2);
      }
      if (typeof m.elims === 'number') m.punkteElim = +(m.elims * elimWert).toFixed(2);
    }
  }

  const games = hist.length;
  const punkte = e.pointsEarned ?? 0;
  return {
    rank: e.rank, ...(typeof e.percentile === 'number' ? { percentile: e.percentile } : {}), points: punkte, elims, games, wins, bestPlace,
    damage, damageTaken, headshots, timeAlive,
    damageSquad, matsGefarmt, ...(matsErhalten ? { matsErhalten } : {}), matsVerbaut, strecke, kisten, heilung, schild,
    avgPoints: games ? +(punkte / games).toFixed(2) : 0,
    avgPlace: platzAnzahl ? +(platzSumme / platzAnzahl).toFixed(2) : 0,
    avgElims: games ? +(elims / games).toFixed(2) : 0,
    avgTimeAlive: games ? Math.round(timeAlive / games) : 0,
    // Tode = gespielte Runden ohne Sieg. Naeher kommt Epic nicht heran.
    kd: games - wins > 0 ? +(elims / (games - wins)).toFixed(2) : elims,
    teamId: e.teamId ?? null,
    punktePlatz: stufen.size ? +punktePlatz.toFixed(2) : undefined,
    punkteElims: elimWert ? +punkteElims.toFixed(2) : undefined,
    matches,
    players: (e.teamAccountIds ?? []).map((id) => {
      const spielLand = landAusGeoToken(e.playerFlagTokens?.[id]);
      return { id, name: namen[id] || id.slice(0, 8), ...(spielLand ? { spielLand } : {}) };
    }),
  };
}

/**
 * Wie lange eine geholte Leaderboard-Seite wiederverwendet wird.
 *
 * Sie wird mehrfach gebraucht: die Bestenliste holt sie beim Blaettern, und
 * /api/cup-matches braucht anschliessend dieselben Seiten noch einmal, weil
 * Epic die Rundenlisten an die Teams haengt. Ohne diesen Speicher waren das
 * zweihundert Abfragen bei Epic statt hundert - und der Matches-Bereich
 * fing bei null an, obwohl die Seite alles schon geholt hatte.
 *
 * Eine Minute ist der richtige Rahmen: waehrend eines laufenden Cups
 * schreibt Epic seine Bestenliste nach jeder Runde fort, und die Runden
 * dauern rund zwanzig Minuten.
 */
// 10 s statt 60 s (14.11.2026): die Runden-Liste haengt an diesen Seiten; mit einer Minute kam ein neues Match bis zu einer Minute zu spaet.
const SEITE_TTL = 10_000;

/*
 * ohneNamen: nur die Konto-Ids, keine Namensaufloesung.
 *
 * Die Namen holt Epic je hundert Konten in einer eigenen Abfrage, und dort
 * sitzt die Drossel ("try again in 499 seconds"). Wer tausend alte
 * Bestenlisten fuer die Verdienst-Akte holt (scripts/epic-fenster-holen),
 * braucht nur die Ids - die Namen kennt das Werkzeug ohnehin je Konto. Ohne
 * die Aufloesung faellt die Drossel weg und ein Fenster kommt in Sekunden.
 */
export async function holeSeite(eventId: string, windowId: string, page = 0, ohneNamen = false) {
  // Erste Seite (Top 100, ganze Heats/Finals) alle 3 s frisch von Epic (Betreiber, Heat 2: "der schnellste moegliche Weg"); tiefere Seiten wie bisher.
  return gecacht(`seite|${eventId}|${windowId}|${page}|${ohneNamen ? 'ids' : 'namen'}`, page === 0 ? 3_000 : SEITE_TTL,
    () => holeSeiteRoh(eventId, windowId, page, ohneNamen));
}

async function holeSeiteRoh(eventId: string, windowId: string, page = 0, ohneNamen = false) {
  // Osirion erzwungen (COMPHUB_OSIRION="an", z. B. zum Nachladen der Sperrzeit) - ohne erst Epic zu fragen.
  if (osirionErzwungen()) return ausOsirion(eventId, windowId, page, ohneNamen);
  try {
    const { token, accountId } = await getToken();
    const url = `${EVENTS}/api/v1/leaderboards/Fortnite/${encodeURIComponent(eventId)}` +
      `/${encodeURIComponent(windowId)}/${accountId}?page=${page}&rank=0&teamAccountIds=`;
    const data = await req<{ page: number; totalPages: number; updatedTime: string;
                             entries?: RohEintrag[]; liveSessions?: unknown }>(
      url, { headers: { Authorization: token } });

    const entries = data.entries ?? [];
    const namen = ohneNamen ? {}
      : await loeseNamenAuf(entries.flatMap((e) => e.teamAccountIds ?? []), token);

    return {
      eventId, windowId,
      page: data.page,
      totalPages: data.totalPages,
      updated: data.updatedTime,
      liveSessions: data.liveSessions ?? null,
      wertung: wertungAus(entries),
      entries: entries.map((e) => formeEintrag(e, namen)),
    };
  } catch (e) {
    // Epic sperrt die Anmeldung unseres Servers: dieselbe Rangliste von Osirion holen (echte Epic-Werte, nur ueber die offene Osirion-API).
    if (osirionAn() && (e as Error)?.message === GESPERRT) return ausOsirion(eventId, windowId, page, ohneNamen);
    throw e;
  }
}

/** Eine Ranglisten-Seite von Osirion, in dieselbe Form wie holeSeiteRoh gebracht (RohEintrag -> formeEintrag, Namen von Osirion). */
async function ausOsirion(eventId: string, windowId: string, page: number, ohneNamen: boolean) {
  const o = await holeSeiteOsirion(eventId, windowId, page);
  if (!o) throw new Error(`Osirion kennt das Fenster ${eventId}/${windowId} nicht`);
  return {
    eventId, windowId,
    page: o.page,
    totalPages: o.totalPages,
    updated: o.updatedTime,
    liveSessions: null,
    wertung: wertungAus(o.entries),
    entries: o.entries.map((e) => formeEintrag(e, ohneNamen ? {} : o.namen)),
  };
}

/**
 * Wie viele Seiten gleichzeitig geholt werden.
 *
 * Nacheinander waeren zehntausend Plaetze hundert Abfragen im Gaensemarsch -
 * das dauert Minuten. In kleinen Gruppen parallel ist es ein Bruchteil davon,
 * ohne die Quelle zu ueberrennen.
 */
const SEITEN_GLEICHZEITIG = 6;

export async function holeTop(eventId: string, windowId: string, limit = 100, ohneNamen = false) {
  const first = await holeSeite(eventId, windowId, 0, ohneNamen);
  const out = [...first.entries];
  if (!out.length) return { ...first, entries: out };

  // Wie viele Seiten es ueberhaupt braucht - aus der Groesse der ersten.
  const proSeite = out.length;
  const noetig = Math.min(first.totalPages, MAX_PAGES, Math.ceil(limit / proSeite));

  for (let p = 1; p < noetig; p += SEITEN_GLEICHZEITIG) {
    const bis = Math.min(p + SEITEN_GLEICHZEITIG, noetig);
    const gruppe = [];
    for (let i = p; i < bis; i++) gruppe.push(holeSeite(eventId, windowId, i, ohneNamen));
    for (const seite of await Promise.all(gruppe)) out.push(...seite.entries);
    if (out.length >= limit) break;
  }

  // Sicherheitsnetz: die Reihenfolge soll am Rang haengen, nicht daran, in
  // welcher Reihenfolge die Seiten zurueckkamen.
  out.sort((a, b) => a.rank - b.rank);
  return { ...first, entries: out.slice(0, limit) };
}

/**
 * Ein Stueck der Bestenliste - von Seite X an, so viele Seiten.
 *
 * holeTop faengt immer bei Seite null an. Wer zehntausend Plaetze will,
 * bezahlt damit jedes Mal auch die ersten neuntausend noch einmal: hundert
 * Seiten in einem Zug, gemessen ueber hundert Sekunden. Das passt in keine
 * Zeitgrenze, die ein kostenloser Tarif hergibt, und die Anfrage kam
 * schlicht nie an.
 *
 * Hier wird stattdessen ein Ausschnitt geholt. Die Seite haengt die Stuecke
 * aneinander, und weil jedes einzelne klein ist, steht nach wenigen
 * Sekunden das erste da und die Liste waechst danach weiter - bis zu den
 * zehntausend, die Epic ueberhaupt herausgibt.
 */
export async function holeBereich(
  eventId: string, windowId: string, vonSeite: number, seiten: number,
) {
  const bis = vonSeite + Math.max(1, seiten);
  const raus: Awaited<ReturnType<typeof holeSeite>>['entries'] = [];
  let totalPages = 0;
  let updated = '';
  let liveSessions: unknown = null;

  for (let p = vonSeite; p < bis; p += SEITEN_GLEICHZEITIG) {
    const ende = Math.min(p + SEITEN_GLEICHZEITIG, bis);
    const gruppe = [];
    for (let i = p; i < ende; i++) {
      // Ueber das Ende hinaus wird nicht gefragt - Epic antwortet dort mit
      // einer leeren Seite, und das waere eine Abfrage fuer nichts.
      if (totalPages && i >= totalPages) break;
      gruppe.push(holeSeite(eventId, windowId, i));
    }
    if (!gruppe.length) break;

    for (const seite of await Promise.all(gruppe)) {
      totalPages = seite.totalPages;
      updated = seite.updated;
      liveSessions = seite.liveSessions;
      raus.push(...seite.entries);
    }
    if (totalPages && ende >= totalPages) break;
  }

  raus.sort((a, b) => a.rank - b.rank);
  return {
    eventId, windowId, page: vonSeite, totalPages, updated, liveSessions,
    entries: raus,
  };
}

// Merkt sich, auf welcher Seite ein Spieler zuletzt stand.
const seitenHinweis = new Map<string, number>();

// Sucht Spieler im Leaderboard - auch weit hinten. Epic laesst keinen
// Direktabruf fremder Accounts zu (403), also muss seitenweise gesucht werden.
export async function findeSpieler(
  eventId: string, windowId: string,
  namen: string[] = [], ids: string[] = [], maxPages = MAX_PAGES,
) {
  const gesuchteNamen = namen.map((n) => n.toLowerCase().trim()).filter(Boolean);
  // Account-IDs sind eindeutig und aendern sich nie. In offenen Cups nennen
  // sich oft mehrere Spieler fast gleich - dann trifft nur die ID sicher.
  const gesuchteIds = new Set(ids.map((i) => i.trim()).filter(Boolean));
  if (!gesuchteNamen.length && !gesuchteIds.size) {
    return { eventId, windowId, entries: [] as CupEintrag[], scannedPages: 0, totalPages: 0 };
  }

  const key = `${eventId}|${windowId}|${gesuchteNamen.join(',')}|${[...gesuchteIds].join(',')}`;
  /*
   * Nur Konto-Ids gesucht? Dann ohne Namensaufloesung durch die Liste.
   *
   * Zu jeder Seite loest holeSeite sonst hundert Konten bei Epic auf - bei
   * einem Cup mit zehntausend Teams hundert Abfragen, die zudem gedrosselt
   * werden. Das Banner suchte so ueber die Konten aus dem Verzeichnis
   * stets die ganze Liste ab und brauchte dafuer halbe Minuten (Betreiber,
   * 19.10.2026: "das Suchen dauert extrem lange"). Die Ids stehen auch ohne
   * Namen in jeder Seite; die Namen werden danach nur fuer die Seiten
   * geholt, auf denen jemand gefunden wurde.
   */
  const nurIds = !gesuchteNamen.length;
  const treffer = new Map<number, CupEintrag>();
  const gesucht = gesuchteNamen.length + gesuchteIds.size;
  let scanned = 0, totalPages = 1;

  const sammle = (res: Awaited<ReturnType<typeof holeSeite>>) => {
    totalPages = res.totalPages;
    for (const e of res.entries) {
      const passt = e.players.some((p) =>
        gesuchteIds.has(p.id) ||
        gesuchteNamen.some((w) => p.name.toLowerCase().includes(w)));
      if (passt) treffer.set(e.rank, { ...e, page: res.page });
    }
  };

  // Zuerst dort nachsehen, wo die Spieler beim letzten Mal standen.
  const hint = seitenHinweis.get(key);
  if (hint !== undefined) {
    for (const p of [hint, hint - 1, hint + 1]) {
      if (p < 0 || p >= MAX_PAGES) continue;
      sammle(await holeSeite(eventId, windowId, p, nurIds));
      scanned++;
      if (treffer.size >= gesucht) break;
    }
  }
  if (treffer.size < gesucht) {
    // Die erste Seite nennt die Seitenzahl; den Rest in Staffeln zu zehn gleichzeitig - ein Cup mit zehntausend Teams hat hundert Seiten, und wer
    // auf Platz 9000 steht, wartete nacheinander gelesen so lange, dass er als "nicht dabei" galt (Betreiber, 14.10.2026).
    sammle(await holeSeite(eventId, windowId, 0, nurIds));
    scanned++;
    const grenze = Math.min(maxPages, totalPages);
    // Seit 28.10.2026 zwanzig gleichzeitig (Betreiber: "beim eigenen Account steht Loading ... laedt zu lange"): kalt waren es bis zu sieben Sekunden.
    for (let p = 1; p < grenze && treffer.size < gesucht; p += 20) {
      const staffel: Array<ReturnType<typeof holeSeite>> = [];
      for (let k = p; k < Math.min(p + 20, grenze); k++) staffel.push(holeSeite(eventId, windowId, k, nurIds));
      for (const res of await Promise.all(staffel)) { scanned++; sammle(res); }
    }
  }

  // Die Namen nur dort holen, wo jemand gefunden wurde (siehe nurIds).
  if (nurIds && treffer.size) {
    const seiten = new Set<number>();
    for (const e of treffer.values()) seiten.add(e.page ?? 0);
    try {
      for (const seite of await Promise.all([...seiten].map((p) => holeSeite(eventId, windowId, p)))) {
        // Ueber die Konto-Id, nie ueber den Platz: die Seite mit Namen kann ein anderer Stand der Liste sein, und dann stand auf "Platz 6" schon jemand
        // anderes - Chaps Stats zeigten so MALOYACHE (Betreiber, 8.11.2026: "wie kann dort 3 Eliminations stehen, wenn ... 14 steht").
        for (const e of seite.entries) {
          if (!e.players.some((p) => gesuchteIds.has(p.id))) continue;
          for (const [platz, alt] of treffer) if (alt.players.some((p) => gesuchteIds.has(p.id) && e.players.some((q) => q.id === p.id))) treffer.delete(platz);
          treffer.set(e.rank, { ...e, page: seite.page });
        }
      }
    } catch {
      // Epic drosselt die Namensabfrage (429): die Treffer bleiben, mit Kennung statt Namen - die Seite ersetzt sie aus dem Verzeichnis.
    }
  }

  const entries = [...treffer.values()].sort((a, b) => a.rank - b.rank);
  if (entries.length) seitenHinweis.set(key, entries[0].page ?? 0);
  return { eventId, windowId, entries, scannedPages: scanned, totalPages };
}

// ---------------------------------------------------------------- Turnier-Optik

// Epic veroeffentlicht zu jedem Turnier Titel, Kachelbild und Farbe.
// Oeffentlich, ohne Schluessel - dieselbe Quelle, aus der auch das Spiel
// selbst seine Turnierkacheln zeichnet.
const CONTENT_URL =
  'https://fortnitecontent-website-prod07.ol.epicgames.com/content/api/pages/fortnite-game/tournamentinformation';

export interface TurnierOptik {
  displayId?: string;
  titel: string;
  untertitel?: string;
  /** Epics Beschreibung des Turniers ("Drop into the FNCS Solos! ..."). */
  beschreibung?: string;
  kurzTitel?: string;
  bild?: string;
  posterVorn?: string;
  farbe?: string;
}

// "s42_shadow_mobile" -> "s42ShadowMobile"
function alsContentKey(displayDataId: string) {
  return displayDataId.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
}

let optikCache: { daten: Record<string, TurnierOptik>; bis: number } | null = null;

export async function turnierOptik(): Promise<Record<string, TurnierOptik>> {
  if (optikCache && Date.now() < optikCache.bis) return optikCache.daten;

  const daten: Record<string, TurnierOptik> = {};
  try {
    const roh = await req<Record<string, { tournament_info?: Record<string, string> }>>(
      CONTENT_URL, { signal: AbortSignal.timeout(4000) });
    for (const [key, wert] of Object.entries(roh)) {
      const ti = wert?.tournament_info;
      if (!ti || !ti.title_line_1) continue;
      daten[key] = {
        displayId: ti.tournament_display_id,
        titel: ti.title_line_1,
        untertitel: ti.title_line_2 || undefined,
        beschreibung: (ti.details_description || ti.flavor_description || '').trim() || undefined,
        kurzTitel: ti.short_format_title || undefined,
        bild: ti.playlist_tile_image || ti.loading_screen_image || ti.poster_front_image || ti.poster_back_image || ti.square_poster_image || ti.tournament_view_background_image || undefined,
        posterVorn: ti.poster_front_image || undefined,
        farbe: ti.primary_color ? `#${ti.primary_color}` : undefined,
      };
    }
  } catch {
    // Ohne Optik laeuft alles weiter, nur ohne Bilder.
  }
  // Neue Poster erscheinen oft erst kurz vor dem Cup. Bei einem Ausfall den letzten Stand behalten.
  const ok = Object.keys(daten).length > 0;
  optikCache = { daten: ok ? daten : optikCache?.daten ?? {}, bis: Date.now() + (ok ? 15 : 1) * 60_000 };
  return optikCache.daten;
}

// ---------------------------------------------------------------- Cups gruppiert

export const REGIONEN = ['EU', 'NAC', 'NAW', 'BR', 'ASIA', 'ME', 'OCE'] as const;

/*
 * Ein Cup, eine Kachel - auch in Nordamerika.
 *
 * Der Betreiber: "Wieso gibt es dann ein NAC Duo Reload Cup als Extra-Cup?
 * Da kann ich einfach auf den Duo Reload Cup draufdruecken und NAC
 * auswaehlen. Genauso wie mit NA West." Epic fuehrt seine NAC- und
 * NAW-Cups fuer alle Nordamerikaner offen: das Ereignis nennt die
 * Regionen NA, NAC, NAE, NAW zusammen, und es traegt eine eigene
 * Anzeige-Kennung mit Anhang ("s42_ranked_duos_br_nac") und einen Titel
 * mit Kennzeichen ("[NAC] Duos Reload Ranked Cup"). Nach der alten Regel
 * "mehrere Regionen heisst weltweit" wurde daraus je eine eigene Kachel
 * mit "GLOBAL" - neben der richtigen Kachel des Cups, die den Spieltag
 * schon unter NAC fuehrte.
 *
 * Die Heimat eines Ereignisses steht am Ende seiner Kennung
 * ("epicgames_S42_RankedCupDuos_NAC"). Traegt es eine, ist es ein
 * Regionalcup und gehoert unter diese Region; weltweit ist nur, was keine
 * traegt und trotzdem mehrere Regionen nennt (eine LAN).
 */
export function heimatRegion(kennung: string): string | null {
  const m = kennung.match(/_(EU|NAC|NAE|NAW|BR|ASIA|ME|OCE)(?:v\d+)?(?:_mg\d*)?$/i);
  if (!m) return null;
  const r = m[1].toUpperCase();
  return r === 'NAE' ? 'NAC' : r;
}

/**
 * Die Anzeige-Kennung ohne den Regionsanhang von NAC und NAW - damit der
 * NAC-Spieltag zur selben Kachel gehoert wie der von EU. "_br" bleibt: das
 * ist Battle Royale, nicht Brasilien (Brasilien traegt keinen Anhang).
 */
export function gruppenId(displayDataId: string, heimat: string | null): string {
  if (heimat && heimat !== 'BR') {
    const anhang = `_${heimat.toLowerCase()}`;
    if (displayDataId.toLowerCase().endsWith(anhang)) return displayDataId.slice(0, -anhang.length);
  }
  return displayDataId;
}

/** "[NAC] Duos Ranked Cup" -> "Duos Ranked Cup". */
export function ohneRegionsKennzeichen(titel: string): string {
  return titel.replace(/^\[(EU|NAC|NAE|NAW|BR|ASIA|ME|OCE)\]\s*/i, '');
}

export const REGION_TEXT: Record<string, string> = {
  EU: 'Europe', NAC: 'NA Central', NAW: 'NA West',
  BR: 'Brazil', ASIA: 'Asia', ME: 'Middle East', OCE: 'Oceania',
};

export interface CupFensterDetail extends CupFenster {
  region: string;
  runde: number;
  /** Fester Name des Spieltags, wo ihn die Reihenfolge nicht hergibt - "Kumulativ", "Day 1" (Globals). */
  anzeige?: string;
  rundenTyp?: string;
  /** Finale erkennbar am Zugangs-Token oder am Namen des Fensters. */
  istFinale: boolean;
  /** Woran die Teilnahme haengt - z.B. Power-Rankings-Platz oder Vorrunde. */
  tokens: string[];
  matchCap?: number;
  /**
   * Epics Playlist dieses Spieltags, aus der Vorlage - etwa
   * "Playlist_ShowdownTournament_RE_SourSpawnSolo_NPM". Darin steckt bei
   * Reload-Cups der Codename der Insel (SourSpawn, PunchBerry, ...); siehe
   * lib/inseln.ts. Damit steht zur Karte eines Reload-Finales die richtige
   * Insel und nicht die Battle-Royale-Karte.
   */
  playlist?: string;
  /**
   * Auf welchen Geraeten gespielt werden darf - aus Epics Ereignisdaten,
   * zusammengefasst zu Mobile, PC, PlayStation, Switch, Xbox.
   */
  plattformen?: string[];
  /** Nur mit Touch-Steuerung (Mobile Cups): Epics Bedingung "input-touch". */
  nurTouch?: boolean;
  /**
   * Wie viele Teams sich aus diesem Fenster qualifizieren.
   *
   * Aus Epics Auszahlungstabelle, nicht geschaetzt. Fehlt, wo es nichts zu
   * qualifizieren gibt - etwa in einem Finale.
   */
  qualifiziert?: number;
  /** Ab so vielen Punkten sofort weiter (Epic: Marke "rolling" ab Punktestand, FNCS-Heats: 1.000). */
  sofortPunkte?: number;
  /**
   * Welche Marken dieses Fenster an die Besten vergibt - und bis zu
   * welchem Platz.
   *
   * Aus Epics Auszahlungstabelle: "Platz 1 bis 50 bekommen die Marke
   * S42_FNCS_Division1Week4_Final_EU". Wer die Marke hat, darf in das
   * Fenster, das sie verlangt (tokens). Damit laesst sich zu einem Finale
   * ausrechnen, woher sein Feld kommt: die Fenster, die seine Marke
   * vergeben, und dort die Plaetze bis zur Schwelle. Fuer die Prognosen
   * gebaut - der Betreiber: "Die haben sich ja mit vorherigen Cups
   * qualifiziert. Das musst du dann irgendwie herausfinden."
   */
  marken?: Marke[];
  /**
   * Die Bestenlisten je Rangstufe eines Ranked Cups.
   *
   * Ein Ranked Cup ist ein Fenster, aber acht Bestenlisten: Bronze bis
   * Unreal spielen getrennt, und Epic fuehrt je Stufe eine eigene Liste.
   * Die "eigentliche" Liste des Fensters (Lead_Default) ist dort leer -
   * alle mit null Punkten. Die Stufen stehen in Epics
   * resolvedWindowLocations als eigene Kennungen im Fensterformat, etwa
   * "S42_RankedCupSolo_Event4_EU_1_unreal" (Gross- und Kleinschreibung
   * genau so, Epic unterscheidet sie). Die Bestenliste einer Stufe holt
   * dieselbe Abfrage wie sonst, nur mit dieser Kennung als Fenster.
   */
  raenge?: RangListe[];
}

/** Eine Rangstufe eines Ranked Cups und die Kennung ihrer Bestenliste. */
export interface RangListe { kennung: string; name: string }

/** Eine Marke, die ein Fenster vergibt: an die Plaetze 1 bis "bis". */
export interface Marke { token: string; bis: number }

/** Die Stufen in Epics Reihenfolge - so heissen sie im Spiel. */
export const RANG_STUFEN = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Elite', 'Champion', 'Unreal'] as const;

/**
 * Aus Epics Ortsliste eines Fensters die Stufen lesen.
 *
 * Die Orte heissen "<Fenster>_<Runde>_<stufe>"; die Stufe steht am Ende,
 * mal gross, mal klein geschrieben (Solo: "gold", Duos Reload: "Gold").
 * Verglichen wird ohne Rueckicht auf die Schreibung, gemerkt wird die
 * Kennung genau so, wie Epic sie nennt.
 */
export function rangListen(windowId: string, orte: string[] | undefined): RangListe[] | undefined {
  if (!orte?.length) return undefined;
  const raus: RangListe[] = [];
  for (const ort of orte) {
    const kennung = ort.split(':').pop() ?? '';
    if (!kennung || kennung === windowId || !kennung.startsWith(windowId + '_')) continue;
    const stufe = kennung.slice(kennung.lastIndexOf('_') + 1).toLowerCase();
    const name = RANG_STUFEN.find((s) => s.toLowerCase() === stufe);
    if (name) raus.push({ kennung, name });
  }
  if (!raus.length) return undefined;
  raus.sort((a, b) => RANG_STUFEN.indexOf(a.name as typeof RANG_STUFEN[number])
    - RANG_STUFEN.indexOf(b.name as typeof RANG_STUFEN[number]));
  return raus;
}

/** Grobe Einteilung, damit die Uebersicht nicht von Randcups zugestellt wird. */
export type CupArt =
  | 'championship'  // FNCS Majors, Global Championship, Reload Elite
  | 'division'      // FNCS Division 1-5
  | 'finals'        // alles mit Finalrunde
  | 'cash'          // Cash Cups: Shadow Cup, Console VCC, Cash Cup
  | 'reload'        // Reload-Cups
  | 'victory'       // Victory Cups
  | 'solo'          // offene Solo-, Duo- und Trio-Cups
  | 'ranked'        // Ranked Cups
  | 'mobile'        // Mobile Series
  | 'skin'          // Shop-Cups um einen Skin
  | 'sonstige';     // Testcups, Performance Evaluation und Aehnliches

/**
 * Ob ein Cup regionsgebunden ist ("region locked"): wer ihn in einer Region
 * spielt, darf ihn fuer den Rest des Cups in keiner anderen spielen.
 *
 * Epic nennt es am Ereignis selbst (metadata.RegionLockType, bei FNCS "Window")
 * und setzt es mit Marken um, die "RegionLock" im Namen tragen
 * ("RegionLock_S43_FNCSSoloReload_EU"): das erste Spiel vergibt die Marke der
 * eigenen Region, die spaeteren Fenster verlangen genau diese Marke
 * (requireAllTokens) oder schliessen die der anderen Regionen aus
 * (requireNoneTokens). Belegt am 16.11.2026: FNCS Solos Reload LCQ EU verlangt
 * RegionLock_S43_FNCSSoloReload_EU; in keinem Cash, Victory, Ranked oder Skin
 * Cup steht eine solche Marke - und dort tauchen dieselben Konten in mehreren
 * Regionen derselben Runde auf (Gegenprobe ueber die Bestenlisten).
 *
 * Fehlt das Feld, ist es unbekannt - dann steht auf der Seite nichts.
 */
export interface RegionsSperre {
  gesperrt: boolean;
  /** Woran es entschieden wurde - Marke und Feld, oder warum keine da ist. */
  beleg: string;
}

export interface CupGruppe {
  id: string;                    // displayDataId
  titel: string;
  untertitel?: string;
  /** Epics Beschreibung (About) - bleibt im Archiv, wenn Epic sie nicht mehr fuehrt. */
  beschreibung?: string;
  bild?: string;
  farbe?: string;
  /** Kapitel und Season, klein auf der Kachel - etwa "CH7S2". */
  kapitel?: string;
  art: CupArt;
  /** Wahr, wenn ein einziges Leaderboard fuer alle Regionen gilt. */
  global: boolean;
  /** Je Region die zugehoerigen Fenster, zeitlich sortiert. */
  regionen: Record<string, CupFensterDetail[]>;
  naechsterStart: number | null;
  letzterStart: number | null;
  live: boolean;
  vorbei: boolean;
  /** Region locked oder nicht - nur, wo es sich aus Epics Daten belegen laesst (RegionsSperre). */
  regionsSperre?: RegionsSperre;
}

// Epic markiert Shop-Cups selbst als "ShopCup" - das sind die Skin-Cups.
// Der Rest laesst sich zuverlaessig am Bezeichner ablesen.
/**
 * Ein brauchbarer Name, wenn Epic keinen liefert.
 *
 * In Epics Inhaltsdatei steht zu manchen Turnieren als Titel nur "Fortnite" -
 * das ist der Name des Spiels, nicht der des Cups. Der eigentliche Name steckt
 * dann in den Kennungen der Spielfenster: aus
 * "S42_PerformanceEvaluation_Event1Round1_EU" wird "Performance Evaluation".
 * Erfunden wird dabei nichts, die Worte stehen so in den Daten.
 */
export function nameAusFenstern(fensterIds: string[]): string | null {
  for (const roh of fensterIds) {
    // Aufbau: Saison _ Name _ EventNRundeN _ Region
    const teile = roh.split('_');
    if (teile.length < 3) continue;
    const kern = teile[1];
    if (!kern || kern.length < 6) continue;
    // Aus zusammengeschriebenen Woertern wieder getrennte machen.
    const worte = kern.replace(/([a-z0-9])([A-Z])/g, '$1 $2').trim();
    if (!/^[A-Za-z][A-Za-z ]+$/.test(worte)) continue;
    return worte.endsWith('Cup') ? worte : `${worte} Cup`;
  }
  return null;
}

/** Taugt der Titel, den Epic mitschickt, ueberhaupt als Name? */
function titelBrauchbar(titel: string, id: string) {
  const t = titel.trim().toLowerCase();
  return !!t && t !== 'fortnite' && t !== id.toLowerCase();
}

function bestimmeArt(id: string, titel: string, turnierTyp?: string): CupArt {
  const s = (id + ' ' + titel).toLowerCase();
  // Reihenfolge zaehlt: "MobileVictoryCup" ist ein Mobile-Cup, kein Victory Cup.
  if (/mobile/.test(s)) return 'mobile';
  if (/ranked/.test(s)) return 'ranked';
  if (turnierTyp === 'ShopCup') return 'skin';
  if (/division/.test(s)) return 'division';
  if (/reloadelite|championship|major|global|fncs/.test(s)) return 'championship';
  // Die Performance Evaluation ist eine Qualifikationsreihe mit Finalrunde und
  // gehoert damit zu den Cups, die unter "Standard" stehen sollen - unter
  // "sonstige" waere sie sonst nur ueber "Alle" zu finden.
  if (/performanceevaluation|perfeval/.test(s)) return 'championship';
  // Epic taggt Cash Cups nicht einheitlich - Shadow Cup und die Console-VCC
  // sind welche, heissen aber nicht so.
  if (/cashcup|cash cup|shadowcup|shadow cup|\bvcc\b/.test(s)) return 'cash';
  if (/reload/.test(s)) return 'reload';
  if (/victory/.test(s)) return 'victory';
  if (/\bopen\b|solo|duos|trios|squad/.test(s)) return 'solo';
  return 'sonstige';
}

/**
 * Der Filter "Standard": Reload, Cash Cups, Finals, Opens und Division Cups.
 * Ranked, Mobile, Skin-Cups und Testcups bleiben hier aussen vor - die gibt
 * es unter "Alle".
 */
export const STANDARD_ARTEN: CupArt[] = [
  'championship', 'division', 'finals', 'cash', 'reload', 'victory', 'solo',
];

export interface RohEvent {
  eventId: string;
  displayDataId?: string;
  /** Von Osirion mitgelieferter Anzeigetitel (displayData.titleLine1), als Rueckfall wenn Epics Content-Optik wegen der Sperre fehlt. */
  titelHint?: string;
  regions?: string[];
  /** Epics Plattformkennungen: Windows, PS5, XSX, Switch2, Helios ... */
  platforms?: string[];
  metadata?: Record<string, unknown>;
  eventWindows?: Array<{
    eventWindowId: string; beginTime: string; endTime: string;
    round?: number; eventTemplateId?: string;
    metadata?: Record<string, unknown>;
    requireAllTokens?: string[]; requireAnyTokens?: string[];
    /** Etwa "input-touch" (nur mit Touch-Steuerung) oder "mfa". */
    additionalRequirements?: string[];
  }>;
}

/*
 * Epics Plattformkennungen, zusammengefasst wie auf fortnite.com: "Mobile,
 * PC, PlayStation, Switch, Xbox". Cloud-Dienste zaehlen zu dem Geraet, das
 * sie nachbilden. Eine unbekannte Kennung faellt weg, statt geraten zu werden.
 */
const PLATTFORM: Record<string, string> = {
  Windows: 'PC', Mac: 'PC', GFN: 'PC', Luna: 'PC',
  PS4: 'PlayStation', PS5: 'PlayStation',
  XB1: 'Xbox', XboxOne: 'Xbox', XboxOneGDK: 'Xbox', XSX: 'Xbox', XCloud: 'Xbox',
  Switch: 'Switch', Switch2: 'Switch',
  IOS: 'Mobile', Android: 'Mobile', Helios: 'Mobile', HeliosMobile: 'Mobile',
  LunaMobile: 'Mobile', XCloudMobile: 'Mobile', GFNMobile: 'Mobile',
};
const PLATTFORM_REIHE = ['Mobile', 'PC', 'PlayStation', 'Switch', 'Xbox'];

function plattformenVon(roh?: string[]): string[] | undefined {
  if (!roh?.length) return undefined;
  const da = new Set(roh.map((p) => PLATTFORM[p]).filter(Boolean));
  return PLATTFORM_REIHE.filter((p) => da.has(p));
}

/*
 * Region lock - siehe RegionsSperre.
 *
 * Gesucht wird in jedem Feld des Fensters, das mit "require" beginnt
 * (requireAllTokens, requireNoneTokens, requireNoneTokensCaller ...), und in
 * den Marken, die das Fenster vergibt. Eine andere Marke mit "Lock" im Namen,
 * die keine Divisionssperre ist, macht den Cup unklar statt "nicht gesperrt":
 * lieber nichts anzeigen als falsch.
 */
const SPERR_MARKE = /regionlock/i;
const ANDERE_SPERRE = /lock/i;
const KEINE_REGIONSSPERRE = /regionlock|divisionlock|teamlock/i;
const REGIONS_ANHANG = /_(EU|NAC|NAE|NAW|NA|BR|ASIA|ME|OCE)$/i;
const OHNE_BEDEUTUNG = /^LANSpectator$|^fake_token$|^GroupIdentity_/i;

/** Alle Marken eines Fensters samt Feld ("requireAllTokens: ...", "payout: ..."). */
function markenMitFeld(w: Record<string, unknown>, tabellen: Array<RohAuszahlung[] | undefined>): string[] {
  const raus: string[] = [];
  for (const [feld, wert] of Object.entries(w)) {
    if (!/^require/i.test(feld) || !Array.isArray(wert)) continue;
    for (const t of wert) if (typeof t === 'string' && t) raus.push(`${feld}: ${t}`);
  }
  for (const tabelle of tabellen) {
    for (const g of tabelle ?? []) for (const r of g.ranks ?? []) for (const p of r.payouts ?? []) {
      if (p.rewardType === 'token' && p.value) raus.push(`payout: ${p.value}`);
    }
  }
  return [...new Set(raus)];
}

/** Was ein Fenster ueber den Region lock verraet. */
interface SperrSpur { belege: string[]; zweifel: string[]; offen: boolean }

function sperrSpur(w: Record<string, unknown>, tabellen: Array<RohAuszahlung[] | undefined>, zugang: string[],
  evMeta?: Record<string, unknown>): SperrSpur {
  const alle = markenMitFeld(w, tabellen);
  const marke = (x: string) => x.slice(x.indexOf(': ') + 2);
  // Epics eigenes Feld am Ereignis: "RegionLockType": "Window" (FNCS, 16.11.2026) - bei Cash, Victory, Ranked, Perf Eval fehlt es.
  const typ = evMeta?.RegionLockType;
  const ausMeta = typeof typ === 'string' && typ && typ.toLowerCase() !== 'none' ? [`event metadata RegionLockType: ${typ}`] : [];
  return {
    belege: [...alle.filter((x) => SPERR_MARKE.test(marke(x))), ...ausMeta],
    zweifel: alle.filter((x) => ANDERE_SPERRE.test(marke(x)) && !KEINE_REGIONSSPERRE.test(marke(x))),
    // Ein Einstiegsfenster: keine Marke einer bestimmten Region noetig (Runde 1 eines Cash Cups, Performance Evaluation mit Power-Ranking-Marke).
    offen: zugang.filter((t) => !OHNE_BEDEUTUNG.test(t)).every((t) => !REGIONS_ANHANG.test(t)),
  };
}

/**
 * Region lock je Cup entscheiden - nur mit Beleg.
 *
 *  - Eine RegionLock-Marke in irgendeinem Fenster oder einer Auszahlung: gesperrt.
 *  - Keine, keine unklare Sperrmarke, mindestens zwei Regionen und ein
 *    Einstiegsfenster: nicht gesperrt.
 *  - Nur Fenster fuer Qualifizierte (ein Finale): es gilt, was fuer den Cup
 *    gilt, der die verlangte Marke vergibt.
 *  - Sonst unbekannt (kein Feld).
 */
function entscheideSperren(gruppen: Iterable<CupGruppe>, spuren: Map<string, SperrSpur[]>) {
  const liste = [...gruppen];
  const regionenVon = (g: CupGruppe) => Object.keys(g.regionen).filter((r) => r !== 'GLOBAL' && g.regionen[r].length);
  for (const g of liste) {
    const sp = spuren.get(g.id) ?? [];
    if (!sp.length || g.global) continue;
    const beleg = sp.flatMap((x) => x.belege)[0];
    if (beleg) { g.regionsSperre = { gesperrt: true, beleg }; continue; }
    const zweifel = sp.flatMap((x) => x.zweifel)[0];
    if (zweifel || regionenVon(g).length < 2) continue;
    if (sp.some((x) => x.offen)) {
      const n = Object.values(g.regionen).reduce((a, l) => a + l.length, 0);
      g.regionsSperre = { gesperrt: false, beleg: `no RegionLockType and no RegionLock token in any of ${n} windows (${regionenVon(g).length} regions)` };
    }
  }
  // Finals und Co.: vom Cup, der die Zugangsmarke vergibt.
  const vergeber = new Map<string, CupGruppe>();
  for (const g of liste) for (const l of Object.values(g.regionen)) for (const f of l) for (const m of f.marken ?? []) {
    if (!vergeber.has(m.token) || g.regionsSperre) vergeber.set(m.token, g);
  }
  for (const g of liste) {
    if (g.regionsSperre || g.global || !(spuren.get(g.id) ?? []).length || regionenVon(g).length < 2) continue;
    if ((spuren.get(g.id) ?? []).some((x) => x.zweifel.length)) continue;
    for (const l of Object.values(g.regionen)) for (const f of l) for (const t of f.tokens) {
      const von = vergeber.get(t);
      if (g.regionsSperre || !von?.regionsSperre || von === g) continue;
      g.regionsSperre = { gesperrt: von.regionsSperre.gesperrt, beleg: `requires ${t}, awarded by ${von.titel} (${von.regionsSperre.beleg})` };
    }
  }
}

/** Eine Auszahlungsgruppe, wie Epic sie fuehrt. */
interface RohAuszahlung {
  scoringType?: string;
  ranks?: Array<{
    threshold?: number;
    payouts?: Array<{ rewardType?: string; value?: string }>;
  }>;
}

/**
 * Die Rangschwelle einer Auszahlungstabelle.
 *
 * Gesucht ist die Gruppe mit scoringType "rank", deren Auszahlung eine
 * Marke ist - die berechtigt zum naechsten Fenster. Gruppen mit
 * scoringType "value" vergeben nur die Teilnahmemarke und sagen nichts
 * ueber eine Qualifikation.
 *
 * Gibt es mehrere, gilt die kleinste Schwelle: sie ist die engste Huerde
 * und damit die, die "Top N" meint.
 */
/** Ab welchem Punktestand Epic sofort eine Marke vergibt (scoringType "value") - die kleinste solche Schwelle. */
function wertSchwelle(tabelle: RohAuszahlung[] | undefined): number | null {
  let kleinste: number | null = null;
  for (const gruppe of tabelle ?? []) {
    if (gruppe.scoringType !== 'value') continue;
    for (const r of gruppe.ranks ?? []) {
      if (!(r.payouts ?? []).some((p) => p.rewardType === 'token' && /final|qual/i.test(String(p.value ?? '')))) continue;
      if (typeof r.threshold === 'number' && r.threshold > 0) kleinste = kleinste === null ? r.threshold : Math.min(kleinste, r.threshold);
    }
  }
  return kleinste;
}

function rangSchwelle(tabelle: RohAuszahlung[] | undefined): number | null {
  let kleinste: number | null = null;
  for (const gruppe of tabelle ?? []) {
    if (gruppe.scoringType !== 'rank') continue;
    for (const r of gruppe.ranks ?? []) {
      const hatMarke = (r.payouts ?? []).some((p) => p.rewardType === 'token');
      if (!hatMarke) continue;
      const wert = r.threshold;
      if (typeof wert !== 'number' || wert <= 0) continue;
      kleinste = kleinste === null ? wert : Math.min(kleinste, wert);
    }
  }
  return kleinste;
}

/**
 * Alle Marken einer Auszahlungstabelle mit ihrer Rangschwelle.
 *
 * Anders als rangSchwelle, die nur die engste Huerde nennt, steht hier
 * jede Marke einzeln: ein Fenster kann "Top 8 kommen ins Finale" und
 * "Top 100 in die Heats" zugleich vergeben. Fuehrt eine Marke mehrere
 * Zeilen (1 bis 8 mit Preisgeld, 9 bis 50 nur die Marke), zaehlt die
 * weiteste. Teilnahmemarken (scoringType "value") bleiben aussen vor -
 * sie sagen nichts ueber eine Qualifikation.
 */
function markenAus(tabelle: RohAuszahlung[] | undefined): Marke[] | undefined {
  const bis = new Map<string, number>();
  for (const gruppe of tabelle ?? []) {
    if (gruppe.scoringType !== 'rank') continue;
    for (const r of gruppe.ranks ?? []) {
      const wert = r.threshold;
      if (typeof wert !== 'number' || wert <= 0) continue;
      for (const p of r.payouts ?? []) {
        if (p.rewardType !== 'token' || !p.value) continue;
        bis.set(p.value, Math.max(bis.get(p.value) ?? 0, wert));
      }
    }
  }
  if (!bis.size) return undefined;
  return [...bis.entries()].map(([token, b]) => ({ token, bis: b }));
}

/**
 * Welche Marken diese Konten tragen - Epics Antwort, je Konto die Liste.
 *
 * Der Weg, auf dem das Spiel prueft, ob jemand in ein Fenster darf. Epic
 * beantwortet ihn fuer beliebige Konten, hoechstens sechzehn je Anfrage
 * (mehr weist es als "maximum team size exceeded" ab). Damit steht fest,
 * wer wirklich qualifiziert ist - nicht nur, wer laut Bestenliste
 * qualifiziert sein muesste: eine Absage oder Sperre nimmt die Marke weg.
 *
 * Nur die Ids kommen zurueck, die Epic kennt; unbekannte fehlen.
 */
export async function holeMarken(ids: string[]): Promise<Map<string, string[]>> {
  const raus = new Map<string, string[]>();
  const eindeutig = [...new Set(ids.filter((id) => /^[0-9a-f]{32}$/i.test(id)))];
  if (!eindeutig.length) return raus;
  const { token } = await getToken();
  const stuecke: string[][] = [];
  for (let i = 0; i < eindeutig.length; i += 16) stuecke.push(eindeutig.slice(i, i + 16));
  const GLEICHZEITIG = 10;
  for (let i = 0; i < stuecke.length; i += GLEICHZEITIG) {
    const antworten = await Promise.all(stuecke.slice(i, i + GLEICHZEITIG).map(async (st) => {
      for (let versuch = 0; versuch < 3; versuch++) {
        try {
          return await req<{ accounts?: Array<{ accountId: string; tokens?: string[] }> }>(
            `${EVENTS}/api/v1/players/Fortnite/tokens?teamAccountIds=${st.join(',')}`,
            { headers: { Authorization: token }, signal: AbortSignal.timeout(20_000) });
        } catch (e) {
          // Ein Aussetzer kostet einen zweiten Versuch, kein Ergebnis.
          if (versuch === 2) throw e;
          await new Promise((r) => setTimeout(r, 800 * (versuch + 1)));
        }
      }
      return { accounts: [] };
    }));
    for (const a of antworten) {
      for (const k of a.accounts ?? []) raus.set(k.accountId, k.tokens ?? []);
    }
  }
  return raus;
}

export type RohEvents = { events?: RohEvent[];
               templates?: Array<{ eventTemplateId: string; matchCap?: number; playlistId?: string }>;
               payoutTables?: Record<string, RohAuszahlung[]>;
               resolvedWindowLocations?: Record<string, string[]> };

/*
 * Die Events einer Region - wie ein PC, ein Handy und eine PlayStation sie sehen.
 *
 * Epic zeigt je Plattform andere Events: am PC heisst ein Mobile Cup "...MobileCupAll" und hat kein einziges Spiel, die echten Spieltage
 * ("S42_HamiKumaMobileCup_EU", 1.111 Matches auf drei Seiten) sieht nur ein Handy (Betreiber, 29.10.2026: "Osirion hat Mobile-Statistics ...
 * wieso kann Osirion das und wir nicht").
 *
 * Und die konsolen-exklusiven Cups sieht nur eine Konsole: den PlayStation Cup liefert Epic ausschliesslich unter platform=PS4/PS5, nie
 * unter Windows oder Android (Fortnite Tracker, 23.11.2026: der laufende BR PlayStation Cup mit ~17k Spielern fehlte im Katalog - die
 * Diagnose scripts/abgleich-playstation.mjs zeigte das live Fenster "sichtbar nur unter: BR/PS4, BR/PS5"; nur ASIA war zusaetzlich unter
 * Windows sichtbar, weshalb vorher ausgerechnet das veraltete ASIA-Fenster allein im Katalog stand). Darum wird auch PS5 abgefragt.
 *
 * Alle Listen werden zusammengelegt; ein leeres "All"-Fenster faellt in cupsGruppiert weg.
 */
async function rohEvents(region: string): Promise<RohEvents> {
  // COMPHUB_OSIRION=an: Katalog fest ueber Osirion (kein Epic-Versuch).
  if (osirionErzwungen()) return holeKatalogOsirion(region);
  const leer = () => ({} as RohEvents);
  try {
    const [pc, handy, konsole] = await Promise.all([
      rohEventsFuer(region, 'Windows'),
      rohEventsFuer(region, 'Android').catch(leer),
      // PS5 deckt denselben PlayStation-Cup ab wie PS4 (Epic fuehrt beide identisch) - ein Abruf genuegt.
      rohEventsFuer(region, 'PS5').catch(leer),
    ]);
    return mischeRohEvents([pc, handy, konsole]);
  } catch (e) {
    // Bei Epic-Sperre (403/IP-Block) auf Osirion ausweichen, damit neue/Live-Cups
    // weiter im Katalog erscheinen. 'Windows' faengt .catch nicht ab -> GESPERRT landet hier.
    if (osirionAn() && (e as Error)?.message === GESPERRT) return holeKatalogOsirion(region);
    throw e;
  }
}

/*
 * Mehrere Plattform-Abrufe einer Region zu einer Liste zusammenlegen.
 *
 * Die Reihenfolge ist Vorrang: der erste Abruf (Windows) bleibt die massgebliche Quelle fuer Titel, Metadaten und Auszahlungstabellen,
 * spaetere steuern nur bei, was er nicht hatte. Zusammengelegt wird auf Fenster-Ebene, nicht nur auf Event-Ebene: taucht dasselbe Event
 * unter zwei Plattformen mit verschiedenen Fenstern auf, bleibt die Vereinigung - sonst ginge ein Fenster verloren, das nur eine
 * Plattform zeigt (etwa ein live PlayStation-Fenster eines Events, das Windows nur mit seinen alten Fenstern kennt).
 */
function mischeRohEvents(antworten: RohEvents[]): RohEvents {
  const events = new Map<string, RohEvent>();
  for (const a of antworten) {
    for (const ev of a.events ?? []) {
      const da = events.get(ev.eventId);
      if (!da) {
        events.set(ev.eventId, { ...ev, eventWindows: [...(ev.eventWindows ?? [])] });
        continue;
      }
      const fensterIds = new Set((da.eventWindows ?? []).map((w) => w.eventWindowId));
      for (const w of ev.eventWindows ?? []) if (!fensterIds.has(w.eventWindowId)) da.eventWindows!.push(w);
      // Plattformen vereinen, damit die Kachel "PlayStation" auch dann zeigt, wenn das Event zuerst ueber Windows kam.
      da.platforms = [...new Set([...(da.platforms ?? []), ...(ev.platforms ?? [])])];
    }
  }
  const vorlagen = new Map<string, NonNullable<RohEvents['templates']>[number]>();
  for (const a of antworten) for (const t of a.templates ?? []) if (!vorlagen.has(t.eventTemplateId)) vorlagen.set(t.eventTemplateId, t);
  // Auszahlungen und Orte: bei gleichem Schluessel gewinnt der erste Abruf (Windows) - er wird zuletzt angewandt.
  const payoutTables: Record<string, RohAuszahlung[]> = {};
  const resolvedWindowLocations: Record<string, string[]> = {};
  for (const a of [...antworten].reverse()) {
    Object.assign(payoutTables, a.payoutTables ?? {});
    Object.assign(resolvedWindowLocations, a.resolvedWindowLocations ?? {});
  }
  return { events: [...events.values()], templates: [...vorlagen.values()], payoutTables, resolvedWindowLocations };
}

async function rohEventsFuer(region: string, plattform: 'Windows' | 'Android' | 'PS5') {
  const { token, accountId } = await getToken();
  return req<{ events?: RohEvent[];
               templates?: Array<{ eventTemplateId: string; matchCap?: number; playlistId?: string }>;
               /* Je Fenster-Id eine Tabelle - dort steht die Rangschwelle. */
               payoutTables?: Record<string, RohAuszahlung[]>;
               /*
                * Je Fenster ("Fortnite:<event>:<fenster>") seine
                * Bestenlisten - bei Ranked Cups eine je Rangstufe.
                */
               resolvedWindowLocations?: Record<string, string[]> }>(
    `${EVENTS}/api/v1/events/Fortnite/download/${accountId}` +
    `?region=${encodeURIComponent(region)}&platform=${plattform}&teamAccountIds=${accountId}`,
    { headers: { Authorization: token } });
}

/*
 * Wann Epic zuletzt erfolgreich einen Katalog lieferte (eine Region genuegt).
 *
 * Ueber globalThis, weil Next diese Datei je Routen-Bauteil laedt (siehe NZ oben) - sonst
 * haette jedes Bauteil seine eigene Uhr, und der Waechter in app/api/cup-catalog saehe mal
 * die eine, mal die andere. Gebraucht fuer den Hinweis "Epic liefert seit X Minuten nicht".
 */
const EPIC_STAND = ((globalThis as { __comphubEpicKatalogStand?: { erfolg: number } })
  .__comphubEpicKatalogStand ??= { erfolg: 0 });
function epicErfolgMerken(): void { EPIC_STAND.erfolg = Date.now(); }
/** Zeitpunkt (ms) des letzten erfolgreichen Epic-Katalogabrufs, oder 0, wenn noch keiner glueckte. */
export function epicKatalogErfolgStand(): number { return EPIC_STAND.erfolg; }

/**
 * Wie viele Cups gerade ein laufendes oder noch kommendes Fenster haben - aus Beginn und Ende,
 * Stand jetzt. Ein Fenster ist "aktuell", wenn es noch nicht begonnen hat (kommt) oder noch
 * nicht geendet ist (live); nachgetragene Fenster ohne Endzeit zaehlen nur, solange sie in der
 * Zukunft liegen.
 */
export function katalogAktuell(cups: CupGruppe[]): number {
  const jetzt = Date.now();
  return cups.filter((c) => Object.values(c.regionen ?? {}).flat()
    .some((w) => jetzt < w.begin || (typeof w.end === 'number' && jetzt <= w.end))).length;
}

/**
 * Soll der letzte gute Katalog stehen bleiben, statt durch den frisch gerechneten ersetzt zu werden?
 *
 * Ja, wenn der neue kein einziges laufendes oder kommendes Fenster mehr hat, der alte aber welche
 * hatte. Dass wirklich alle Live- und Demnaechst-Cups im selben Augenblick enden, kommt nicht vor;
 * ein solcher Einbruch stammt aus einem Epic-Ausfall (einzelne Regionen gescheitert, der Rest ohne
 * aktuelle Cups). Dann ist der alte Stand der richtige - der neue wird ausgeliefert, aber nicht abgelegt.
 */
export function katalogVerschlechtert(neu: CupGruppe[], alt: CupGruppe[] | null | undefined): boolean {
  if (!alt?.length) return false;
  return katalogAktuell(neu) === 0 && katalogAktuell(alt) > 0;
}

// Alle Regionen einsammeln und je Cup zusammenfassen - so, wie ein Cup
// tatsaechlich beworben wird: ein Turnier, mehrere Regionen.
export async function cupsGruppiert(regionen: readonly string[] = REGIONEN) {
  const optik = await turnierOptik();
  const gruppen = new Map<string, CupGruppe>();
  const jetzt = Date.now();
  const spuren = new Map<string, SperrSpur[]>();

  const alle = await Promise.all(regionen.map(async (r) => {
    try { const daten = await rohEvents(r); epicErfolgMerken(); return { region: r, daten }; }
    catch (e) { return { region: r, fehler: e as Error }; }
  }));

  /*
   * Scheitern ALLE angefragten Regionen (Epic abgemeldet, gedrosselt, Zeitueberschreitung),
   * ist das Ergebnis kein leerer Katalog, sondern ein unbekannter - und der Fehler muss hoch.
   *
   * Vorher wurde jede gescheiterte Region still zu null und uebersprungen; waren alle null,
   * kam [] heraus. Dieses [] wurde als gueltige Antwort abgelegt und ueberschrieb den letzten
   * guten Katalog. Die Events-Seite (modus=alle) baut dann nur noch aus dem Archiv - und zeigte
   * fuer einige Minuten ausschliesslich alte, beendete Cups, waehrend Live und Demnaechst
   * verschwanden (Betreiber: "alles eingefroren auf den 13. Nov."). Mit dem geworfenen Fehler
   * behalten die Zwischenspeicher (gecacht, fertigeAntwort) stattdessen den letzten guten Stand,
   * und eine abgelaufene Anmeldung kommt als EpicLoginNoetig/401 durch statt als leerer Liste.
   */
  const erfolgreich = alle.filter((e): e is { region: string; daten: RohEvents } => 'daten' in e);
  if (regionen.length && erfolgreich.length === 0) {
    const fehler = alle.map((e) => ('fehler' in e ? e.fehler : null)).find(Boolean);
    throw fehler ?? new Error('Epic ist gerade nicht erreichbar.');
  }

  for (const eintrag of erfolgreich) {
    const { region, daten } = eintrag;

    // Wie viele Matches zaehlen - steht in der Vorlage, nicht im Fenster.
    const caps = new Map<string, number>();
    const playlists = new Map<string, string>();
    for (const t of daten.templates ?? []) {
      if (t.matchCap) caps.set(t.eventTemplateId, t.matchCap);
      if (t.playlistId) playlists.set(t.eventTemplateId, t.playlistId);
    }

    for (const ev of daten.events ?? []) {
      const anzeigeId = ev.displayDataId || ev.eventId;
      const key = alsContentKey(anzeigeId);
      const o = optik[key];
      // Siehe heimatRegion: der NAC-Cup gehoert zur Kachel des Cups, unter NAC.
      const heimat = heimatRegion(ev.eventId);
      const id = gruppenId(anzeigeId, heimat);

      let g = gruppen.get(id);
      if (!g) {
        const ausEpic = ohneRegionsKennzeichen(o?.titel ?? '');
        const titel = titelBrauchbar(ausEpic, id)
          ? ausEpic
          : (nameAusFenstern((ev.eventWindows ?? []).map((w) => w.eventWindowId))
            ?? (titelBrauchbar(ev.titelHint ?? '', id) ? (ev.titelHint as string) : (ausEpic || id)));
        /*
         * FNCS Solos Reload: Epic nennt dafuer noch weder Bild noch ordentlichen Titel ("FNCSSolo Reload Qualifiers Cup").
         * Der Betreiber (19.10.2026): das Bild des Reload-EWC-Pokals nehmen, bis ein eigenes da ist, und den Namen mit Leerzeichen schreiben.
         * Sobald Epic ein Bild liefert, gilt dieses (o?.bild geht vor).
         */
        const solosReload = /fncssolos?_?reload/i.test(id) || /FNCSSolos?\s*Reload/i.test(titel);
        const titelSchoen = solosReload ? titel.replace(/FNCSSolos?/i, 'FNCS Solos') : titel;
        g = {
          id,
          titel: titelSchoen,
          untertitel: o?.untertitel,
          beschreibung: o?.beschreibung,
          bild: o?.bild ?? (solosReload ? '/cups/fncs-solo-reload.webp' : undefined),
          farbe: o?.farbe,
          art: bestimmeArt(id, titel, ev.metadata?.tournamentType as string | undefined),
          // Ein Event, das selbst mehrere Regionen auffuehrt und keine
          // Heimat traegt, hat ein gemeinsames Leaderboard - eine LAN.
          // Es waere falsch, dafuer eine Regionsauswahl anzubieten.
          global: (ev.regions?.length ?? 0) > 1 && !heimat,
          regionen: {},
          naechsterStart: null,
          letzterStart: null,
          live: false,
          vorbei: false,
        };
        gruppen.set(id, g);
      }

      for (const w of ev.eventWindows ?? []) {
        const begin = new Date(w.beginTime).getTime();
        const end = new Date(w.endTime).getTime();
        const tokens = [...(w.requireAllTokens ?? []), ...(w.requireAnyTokens ?? [])]
          .filter((t) => t && t !== 'fake_token');
        const status: CupFenster['status'] =
          jetzt >= begin && jetzt <= end ? 'live' : jetzt < begin ? 'kommt' : 'vorbei';

        const fenster: CupFensterDetail = {
          status, begin, end,
          name: id,
          eventId: ev.eventId,
          windowId: w.eventWindowId,
          region: heimat ?? region,
          runde: w.round ?? 0,
          rundenTyp: (w.metadata?.RoundType as string) ?? undefined,
          // Finals tragen es im Namen oder im Zugangs-Token.
          istFinale: /final/i.test(w.eventWindowId) ||
                     tokens.some((t) => /final/i.test(t)),
          tokens,
          matchCap: w.eventTemplateId ? caps.get(w.eventTemplateId) : undefined,
          playlist: w.eventTemplateId ? playlists.get(w.eventTemplateId) : undefined,
          plattformen: plattformenVon(ev.platforms),
          nurTouch: (w.additionalRequirements ?? []).includes('input-touch') || undefined,
          // Wie viele weiterkommen. Nichts, wenn Epic keine Schwelle fuehrt -
          // bei einem Finale gibt es keine.
          /*
           * Die Tabelle des Fensters - oder, wo Epic sie nur fuer das ganze Event fuehrt, die des Events (FNCS Solos Reload Heats: Top 15 ins Finale, 16-25 in die
           * Last Chance Lobby, 1.000 Punkte sofort - die Seite zeigte "Top 99", die Groesse des Finalfelds; Betreiber 9.11.2026).
           */
          qualifiziert: rangSchwelle(daten.payoutTables?.[w.eventWindowId] ?? daten.payoutTables?.[ev.eventId]) ?? undefined,
          marken: markenAus(daten.payoutTables?.[w.eventWindowId] ?? daten.payoutTables?.[ev.eventId]),
          sofortPunkte: wertSchwelle(daten.payoutTables?.[w.eventWindowId] ?? daten.payoutTables?.[ev.eventId]) ?? undefined,
          raenge: rangListen(w.eventWindowId,
            daten.resolvedWindowLocations?.[`Fortnite:${ev.eventId}:${w.eventWindowId}`]),
        };

        const sp = spuren.get(id) ?? [];
        sp.push(sperrSpur(w as unknown as Record<string, unknown>,
          [daten.payoutTables?.[w.eventWindowId], daten.payoutTables?.[ev.eventId]], tokens, ev.metadata));
        spuren.set(id, sp);

        // Globale Events kommen aus jeder Regionsabfrage identisch zurueck.
        // Sie landen unter einem Sammelschluessel, damit sie nicht faelschlich
        // als sieben getrennte Regionen erscheinen.
        const schluessel = g.global ? 'GLOBAL' : (heimat ?? region);
        const liste = (g.regionen[schluessel] ??= []);
        if (!liste.some((x) => x.windowId === fenster.windowId)) liste.push(fenster);

        if (status === 'live') g.live = true;
        if (status === 'vorbei') g.vorbei = true;
        if (status === 'kommt' && (g.naechsterStart === null || begin < g.naechsterStart)) {
          g.naechsterStart = begin;
        }
        if (g.letzterStart === null || begin > g.letzterStart) g.letzterStart = begin;

        // Ein Cup, der eine Finalrunde enthaelt, zaehlt als Finals-Cup.
        if (fenster.istFinale && g.art !== 'championship' && g.art !== 'division') {
          g.art = 'finals';
        }
      }
    }
  }

  for (const g of gruppen.values()) {
    for (const r of Object.keys(g.regionen)) {
      // Das leere PC-Fenster eines Mobile Cups ("...MobileCupAll_EU") faellt weg, wenn das echte (vom Handy aus) zur selben Zeit daneben steht.
      const liste = g.regionen[r];
      g.regionen[r] = liste.filter((w) => !(/All(_[A-Z]+)?$/i.test(w.windowId) && /mobile/i.test(w.windowId)
        && liste.some((x) => x !== w && !/All(_[A-Z]+)?$/i.test(x.windowId) && Math.abs(x.begin - w.begin) < 3 * 3600_000)));
      g.regionen[r].sort((a, b) => a.begin - b.begin);
    }
  }
  entscheideSperren(gruppen.values(), spuren);

  // Laufende zuerst, dann die naechsten, dann die zuletzt gelaufenen.
  return [...gruppen.values()].sort((a, b) => {
    if (a.live !== b.live) return a.live ? -1 : 1;
    if (a.naechsterStart && b.naechsterStart) return a.naechsterStart - b.naechsterStart;
    if (a.naechsterStart) return -1;
    if (b.naechsterStart) return 1;
    return (b.letzterStart ?? 0) - (a.letzterStart ?? 0);
  });
}

// ---------------------------------------------------------------- Archiv

// Epic haelt vergangene Cups nur wenige Tage vor - aktuell sind es gerade
// einmal zwei. Damit die Vergangenheit trotzdem waechst, schreibt das
// Dashboard jeden gesehenen Cup mit. Ab dem ersten Lauf baut sich das
// Archiv von selbst auf.
const ARCHIV = path.join(DATEN_ORT, 'cup-archiv.json');

export interface ArchivEintrag {
  id: string; titel: string; untertitel?: string; bild?: string;
  beschreibung?: string;
  art: CupArt; global: boolean;
  eventId: string; windowId: string; region: string;
  /** Epics Kapitel-und-Season-Kuerzel, etwa "CH7S2" - nur bei Nachgetragenem. */
  kapitel?: string;
  begin: number;
  /**
   * Wann der Spieltag endete - unbekannt bei nachgetragenen Turnieren.
   *
   * Die Vergangenheit vor dem ersten Lauf des Archivs stammt aus den
   * gespiegelten Bestenlisten, und die kennen nur den Beginn. Eine Endzeit
   * zu erfinden hiesse, eine Uhrzeit zu behaupten, die niemand gemessen hat -
   * die Anzeige schreibt dort "—".
   */
  end?: number;
  istFinale: boolean; matchCap?: number; qualifiziert?: number; sofortPunkte?: number;
  /** Epics Playlist - siehe CupFensterDetail.playlist. */
  playlist?: string;
  /** Plattformen und Touch-Bedingung - siehe CupFensterDetail (seit 25.9.2026). */
  plattformen?: string[];
  nurTouch?: boolean;
  /** Die Bestenlisten je Rangstufe - siehe CupFensterDetail.raenge. */
  raenge?: RangListe[];
  /**
   * Zugangsmarken und vergebene Marken - siehe CupFensterDetail.
   *
   * Im Archiv, weil Epic die Auszahlungstabellen mit dem Cup fallen
   * laesst: das Finale eines Majors weiss dann nur noch das Archiv, wer
   * dafuer wen qualifiziert hat.
   */
  tokens?: string[];
  marken?: Marke[];
  /** Region lock des Cups - siehe RegionsSperre; steht an jeder Zeile des Cups. */
  regionsSperre?: RegionsSperre;
  gesehen: string;
}

/**
 * Das Archiv zum Weiterschreiben: fehlt die Datei, ist es leer - jeder andere Fehler (Ablage antwortet nicht) wird weitergereicht. Mit dem stillen leseArchiv()
 * waere bei einem Ausfall "leer" herausgekommen, und schreibeArchiv haette dann ein Archiv mit nur den heutigen Cups ueber das ganze gespeicherte geschrieben.
 */
async function leseArchivStreng(): Promise<ArchivEintrag[]> {
  let roh: string;
  try { roh = await fs.readFile(ARCHIV, 'utf8'); } catch (e) {
    if ((e as NodeJS.ErrnoException)?.code === 'ENOENT') return [];
    throw e;
  }
  return bereinigeArchiv(JSON.parse(roh) as ArchivEintrag[]);
}

export async function leseArchiv(): Promise<ArchivEintrag[]> {
  try { return bereinigeArchiv(JSON.parse(await fs.readFile(ARCHIV, 'utf8')) as ArchivEintrag[]); }
  catch { return []; }
}

/**
 * Alte Archivzeilen auf die heutige Regel bringen - siehe heimatRegion.
 *
 * Bis zum 21.9.2026 landeten NAC- und NAW-Cups als eigene Kacheln unter
 * "GLOBAL" ("[NAC] FNCS Division 1 Practice", Id "s42_division1_nac") -
 * neben der Kachel, die denselben Spieltag laengst unter NAC fuehrte. Hier
 * bekommen solche Zeilen ihre Region, die Kennung ohne Anhang und den
 * Titel ohne Kennzeichen; was danach doppelt ist, faellt zusammen. Beim
 * naechsten Schreiben steht das Archiv dann bereinigt auf der Platte, auf
 * jedem Rechner, der es liest.
 */
function bereinigeArchiv(eintraege: ArchivEintrag[]): ArchivEintrag[] {
  const nachSchluessel = new Map<string, ArchivEintrag>();
  for (const e of eintraege) {
    let z = e;
    if (e.region === 'GLOBAL') {
      const heimat = heimatRegion(e.windowId) ?? heimatRegion(e.eventId);
      if (heimat) {
        z = { ...e, region: heimat, global: false, id: gruppenId(e.id, heimat), titel: ohneRegionsKennzeichen(e.titel) };
      }
    }
    const k = z.windowId + '|' + z.region;
    const da = nachSchluessel.get(k);
    // Bei zwei Zeilen fuer denselben Spieltag bleibt die vollstaendigere.
    const fuelle = (x: ArchivEintrag) =>
      (x.raenge?.length ? 1 : 0) + (x.playlist ? 1 : 0) + (x.marken?.length ? 1 : 0);
    if (!da || fuelle(z) > fuelle(da)) {
      nachSchluessel.set(k, z);
    }
  }
  return [...nachSchluessel.values()];
}

/**
 * Die Cups aus dem Archiv, die Epic nicht mehr ausliefert.
 *
 * Epics Ereignisliste ist ein rollendes Fenster: sie nennt, was gerade laeuft
 * und was demnaechst kommt, und laesst alles Aeltere fallen. Wer im Werkzeug
 * nach einem Cup von letztem Monat sucht, faende ihn deshalb nicht mehr -
 * obwohl er bei jedem Durchlauf mitgeschrieben wurde.
 *
 * Hier werden die mitgeschriebenen Fenster wieder zu Turnieren gebuendelt,
 * genau wie es `cupsGruppiert` mit den frischen Daten tut. Was Epic noch
 * kennt, bleibt aussen vor - die frischen Angaben sind genauer und enthalten
 * unter anderem die Zugangsbedingungen.
 */
export async function archivCups(
  schonBekannt: ReadonlySet<string> = new Set(),
): Promise<CupGruppe[]> {
  const eintraege = await leseArchiv();
  const jetzt = Date.now();
  const gruppen = new Map<string, CupGruppe>();

  /*
   * Epics Beschreibung auch fuer vergangene Cups.
   *
   * Die Inhaltsquelle (turnierOptik) fuehrt sie fuer ueber 470 Turniere,
   * auch aus alten Saisons - uebernommen wurde sie bisher aber nur fuer
   * Cups, die gerade im Katalog standen. Im About-Reiter fehlte sie damit
   * bei fast allem Vergangenen. Der Betreiber (29.9.2026): "bei About soll
   * unbedingt so etwas stehen ... bei jedem Cup".
   */
  let optik: Record<string, TurnierOptik> = {};
  try { optik = await turnierOptik(); } catch { /* dann nur, was im Archiv steht */ }
  /*
   * Aeltere Archiv-Eintraege tragen eine andere Kennung ("s41-performance-cup"
   * statt "s41_perfeval_reload"). Fuer sie gilt: gleiche Saison und genau
   * derselbe Titel - und nur, wenn das eindeutig ist. Eine Beschreibung vom
   * falschen Cup waere schlimmer als keine.
   */
  const titelNorm = (t?: string) => String(t ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const jeSaisonTitel = new Map<string, Set<string>>();
  for (const [key, o] of Object.entries(optik)) {
    const saison = /^s(\d+)/i.exec(key)?.[1];
    if (!saison || !o.beschreibung) continue;
    for (const t of [titelNorm(o.titel), titelNorm(`${o.titel}${o.untertitel ?? ''}`)]) {
      const k = `${saison}|${t}`;
      if (!jeSaisonTitel.has(k)) jeSaisonTitel.set(k, new Set());
      jeSaisonTitel.get(k)!.add(o.beschreibung);
    }
  }
  const beschreibungVon = (g: { id: string; titel?: string; untertitel?: string }): string | undefined => {
    const roh = String(g.id ?? '');
    // Die NAC-/NAW-Kacheln tragen ihre Region als Anhang an der Kennung.
    const ohneRegion = roh.replace(/_(nac|naw|nae|na)$/i, '');
    const direkt = optik[alsContentKey(roh)]?.beschreibung ?? optik[alsContentKey(ohneRegion)]?.beschreibung;
    if (direkt) return direkt;
    const saison = /^s(\d+)/i.exec(roh)?.[1];
    if (!saison) return undefined;
    for (const t of [titelNorm(`${g.titel ?? ''}${g.untertitel ?? ''}`), titelNorm(g.titel)]) {
      const treffer = jeSaisonTitel.get(`${saison}|${t}`);
      if (treffer && treffer.size === 1) return [...treffer][0];
    }
    return undefined;
  };

  for (const e of eintraege) {
    if (schonBekannt.has(e.id)) continue;

    let g = gruppen.get(e.id);
    if (g && !g.beschreibung && e.beschreibung) g.beschreibung = e.beschreibung;
    if (g && !g.regionsSperre && e.regionsSperre) g.regionsSperre = e.regionsSperre;
    if (!g) {
      g = {
        id: e.id, titel: e.titel, untertitel: e.untertitel, bild: e.bild,
        beschreibung: e.beschreibung,
        kapitel: e.kapitel,
        ...(e.regionsSperre ? { regionsSperre: e.regionsSperre } : {}),
        art: e.art, global: e.global, regionen: {},
        naechsterStart: null, letzterStart: null, live: false, vorbei: true,
      };
      gruppen.set(e.id, g);
    }

    const status: 'live' | 'kommt' | 'vorbei' =
      jetzt < e.begin ? 'kommt'
        : (typeof e.end === 'number' && jetzt <= e.end) ? 'live' : 'vorbei';
    (g.regionen[e.region] ??= []).push({
      status, begin: e.begin, end: e.end, name: e.windowId,
      eventId: e.eventId, windowId: e.windowId, region: e.region,
      // Die Runde steht im Archiv nicht; sie ergibt sich unten aus der
      // zeitlichen Reihenfolge, damit die Anzeige nicht leer bleibt.
      runde: 0, istFinale: e.istFinale, tokens: e.tokens ?? [], matchCap: e.matchCap,
      qualifiziert: e.qualifiziert, sofortPunkte: e.sofortPunkte, playlist: e.playlist, raenge: e.raenge,
      marken: e.marken, plattformen: e.plattformen, nurTouch: e.nurTouch,
    });
  }

  for (const g of gruppen.values()) {
    let naechster: number | null = null;
    let letzter: number | null = null;
    for (const fenster of Object.values(g.regionen)) {
      fenster.sort((a, b) => a.begin - b.begin);
      fenster.forEach((f, i) => { f.runde = i + 1; });
      for (const f of fenster) {
        if (f.begin > jetzt && (naechster === null || f.begin < naechster)) {
          naechster = f.begin;
        }
        if (letzter === null || f.begin > letzter) letzter = f.begin;
        if (f.status === 'live') g.live = true;
      }
    }
    g.naechsterStart = naechster;
    g.letzterStart = letzter;
    g.vorbei = !g.live && naechster === null;
  }

  for (const g of gruppen.values()) {
    if (!g.beschreibung) g.beschreibung = beschreibungVon(g);
    /*
     * Aeltere Zeilen tragen noch keinen Region lock - aber ihre Zugangsmarken. Eine RegionLock-Marke darunter ist Beleg genug
     * (FNCS Solos LCQ, S42). Dass ein Cup nicht gesperrt ist, laesst sich daraus nicht ablesen: die ausschliessenden Marken
     * (requireNoneTokens) stehen nicht im Archiv.
     */
    if (!g.regionsSperre) {
      const t = Object.values(g.regionen).flat().flatMap((f) => f.tokens).find((x) => SPERR_MARKE.test(x));
      if (t) g.regionsSperre = { gesperrt: true, beleg: `requireAllTokens/requireAnyTokens: ${t}` };
    }
  }

  return [...gruppen.values()]
    .sort((a, b) => (b.letzterStart ?? 0) - (a.letzterStart ?? 0));
}

export async function schreibeArchiv(cups: CupGruppe[]): Promise<number> {
  // Auf Vercel ist das Dateisystem schreibgeschuetzt.
  if (process.env.VERCEL || process.env.NEXT_PUBLIC_VERCEL_ENV) return 0;

  const vorhanden = await leseArchivStreng();
  const nachSchluessel = new Map(vorhanden.map((e) => [e.windowId + '|' + e.region, e]));
  const jetzt = new Date().toISOString();
  let neu = 0;
  // Hat das Bereinigen beim Lesen Zeilen zusammengelegt, gehoert der
  // bereinigte Stand auf die Platte - auch ohne neuen Spieltag.
  try {
    const roh = JSON.parse(await fs.readFile(ARCHIV, 'utf8')) as unknown[];
    if (Array.isArray(roh) && roh.length !== vorhanden.length) neu += 1;
  } catch { /* keine Datei - dann ist ohnehin alles neu */ }

  for (const c of cups) {
    for (const [region, fenster] of Object.entries(c.regionen)) {
      for (const f of fenster) {
        const k = f.windowId + '|' + region;
        const da = nachSchluessel.get(k);
        if (da) {
          // Die Playlist nachtragen, wo sie noch fehlt - sie kam erst am
          // 21.9.2026 ins Archiv, und ohne sie oeffnet ein Reload-Spieltag
          // seine Karte auf Battle Royale.
          if (f.playlist && !da.playlist) { da.playlist = f.playlist; neu++; }
          // Epics Beschreibung (seit dem 29.9.2026), solange Epic sie noch nennt.
          if (c.beschreibung && !da.beschreibung) { da.beschreibung = c.beschreibung; neu++; }
          // Ebenso die Rangstufen der Ranked Cups (seit dem 21.9.2026).
          if (f.raenge?.length && !da.raenge?.length) { da.raenge = f.raenge; neu++; }
          // Und die Marken (seit dem 22.9.2026), solange Epic sie noch nennt.
          if (f.marken?.length && !da.marken?.length) { da.marken = f.marken; neu++; }
          if (f.tokens?.length && !da.tokens?.length) { da.tokens = f.tokens; neu++; }
          // Region lock (seit dem 16.11.2026) - gilt fuer den ganzen Cup.
          if (c.regionsSperre && (!da.regionsSperre || da.regionsSperre.gesperrt !== c.regionsSperre.gesperrt)) { da.regionsSperre = c.regionsSperre; neu++; }
          // Plattformen fuer "About" (seit dem 25.9.2026).
          if (f.plattformen?.length && !da.plattformen?.length) {
            da.plattformen = f.plattformen; da.nurTouch = f.nurTouch; neu++;
          }
          continue;
        }
        nachSchluessel.set(k, {
          id: c.id, titel: c.titel, untertitel: c.untertitel, bild: c.bild,
          ...(c.beschreibung ? { beschreibung: c.beschreibung } : {}),
          art: c.art, global: c.global,
          eventId: f.eventId, windowId: f.windowId, region,
          begin: f.begin, end: f.end,
          istFinale: f.istFinale, matchCap: f.matchCap,
          qualifiziert: f.qualifiziert, playlist: f.playlist,
          ...(f.sofortPunkte ? { sofortPunkte: f.sofortPunkte } : {}),
          ...(f.plattformen?.length ? { plattformen: f.plattformen, nurTouch: f.nurTouch } : {}),
          ...(f.raenge?.length ? { raenge: f.raenge } : {}),
          ...(f.tokens?.length ? { tokens: f.tokens } : {}),
          ...(f.marken?.length ? { marken: f.marken } : {}),
          ...(c.regionsSperre ? { regionsSperre: c.regionsSperre } : {}),
          gesehen: jetzt,
        });
        neu++;
      }
    }
  }

  if (neu) {
    await fs.mkdir(path.dirname(ARCHIV), { recursive: true });
    const alle = [...nachSchluessel.values()].sort((a, b) => b.begin - a.begin);
    await fs.writeFile(ARCHIV, JSON.stringify(alle, null, 2));
  }
  return neu;
}

// ---------------------------------------------------------------- Ranked

// Epics eigenes Rangsystem. Anders als die Turnierdaten laesst sich das
// auch fuer fremde Spieler abfragen - ein Abruf je Account.
const HABANERO =
  'https://fn-service-habanero-live-public.ogs.live.on.epicgames.com/api/v1/games/fortnite';

// Die 18 Stufen von "delmar-competitive"; die 22er-Tracks nutzen dieselbe
// Reihenfolge und haengen oben nur weitere Unreal-Stufen an.
/*
 * Die Rangstufen, wie Epic sie im Spiel nennt.
 *
 * Auf Englisch, weil das Werkzeug in dieser Sprache steht und die Namen
 * ueber die Wortliste ins Deutsche gehen - nicht umgekehrt. Frueher standen
 * hier die deutschen Namen, und die englische Ansicht zeigte "Diamant III".
 */
const DIVISIONEN = [
  'Bronze I','Bronze II','Bronze III',
  'Silver I','Silver II','Silver III',
  'Gold I','Gold II','Gold III',
  'Platinum I','Platinum II','Platinum III',
  'Diamond I','Diamond II','Diamond III',
  'Elite','Champion','Unreal',
];

export interface RankedEintrag {
  trackguid: string;
  rankingType: string;
  division: number;
  divisionName: string;
  fortschritt: number;      // 0..1 innerhalb der Stufe
  ranking: number | null;   // Platz in der Rangliste, nur bei Unreal
  aktualisiert: string | null;
  gespielt: boolean;
}

interface RohRanked {
  trackguid: string;
  rankingType: string;
  currentDivision?: number;
  highestDivision?: number;
  promotionProgress?: number;
  currentPlayerRanking?: number | null;
  lastUpdated?: string;
}

export async function holeRanked(accountId: string): Promise<RankedEintrag[]> {
  const { token } = await getToken();
  const roh = await req<RohRanked[]>(`${HABANERO}/trackprogress/${accountId}`, {
    headers: { Authorization: token },
  });

  return (roh ?? []).map((r) => {
    const div = r.currentDivision ?? 0;
    // Ein Zeitstempel von 1970 heisst: in diesem Modus nie gespielt.
    const gespielt = Boolean(r.lastUpdated && !r.lastUpdated.startsWith('1970'));
    return {
      trackguid: r.trackguid,
      rankingType: r.rankingType,
      division: div,
      divisionName: DIVISIONEN[Math.min(div, DIVISIONEN.length - 1)] ?? `Stufe ${div}`,
      fortschritt: r.promotionProgress ?? 0,
      ranking: r.currentPlayerRanking ?? null,
      aktualisiert: gespielt ? r.lastUpdated! : null,
      gespielt,
    };
  });
}

// Welche Rangsaisons laufen gerade?
export async function aktiveTracks() {
  const { token } = await getToken();
  const alle = await req<Array<{
    trackguid: string; rankingType: string;
    beginTime: string; endTime: string; divisionCount: number;
  }>>(`${HABANERO}/tracks/query`, { headers: { Authorization: token } });

  const jetzt = Date.now();
  return alle.filter((t) =>
    new Date(t.beginTime).getTime() <= jetzt && new Date(t.endTime).getTime() > jetzt);
}

// ---------------------------------------------------------------- Bilder

// Spielerbilder und Org-Logos werden ueber den Dateinamen zugeordnet:
// "peterbot.png" trifft auf "[EWC2026] FLCN peterbot".
async function bildListe(unterordner: string) {
  const dir = path.join(process.cwd(), 'public', unterordner);
  try {
    const dateien = await fs.readdir(dir);
    return dateien
      .filter((f) => /\.(png|jpg|jpeg|webp|gif|svg)$/i.test(f))
      .map((f) => ({ file: f, key: f.replace(/\.[^.]+$/, '').toLowerCase().trim() }))
      // Zu kurze oder rein numerische Namen wuerden wild treffen: "7.png"
      // passt sonst auf "Malibuca 7", "Muz 7!" und jeden anderen mit einer 7.
      .filter((p) => p.key.length >= 3 && !/^\d+$/.test(p.key))
      // Laengere Namen zuerst, damit "pollo 9" vor "pollo" greift.
      .sort((a, b) => b.key.length - a.key.length);
  } catch { return []; }
}

/**
 * Konto-Id zu Bilddatei, aus dem gepflegten Verzeichnis.
 *
 * Ohne das wurde ein Foto allein am Namen erkannt - der Dateiname musste im
 * Turniernamen vorkommen. Das geht so lange gut, wie beide gleich heissen,
 * und genau dort nicht, wo es darauf ankommt: MrSavage tritt als
 * "XSET ØØ8" an, und "xset øø8" enthaelt nun einmal kein "mrsavage". Er
 * blieb deshalb ohne Bild, obwohl mrsavage.jpg seit jeher vorliegt.
 *
 * spielerbilder.json fuehrt zu jeder Datei die Konto-Id - hier
 * 9032a26b8a7845dd991841581182a1dd, dieselbe, unter der auch "XSET ØØ8" im
 * Namensverzeichnis steht. Ueber sie ist die Zuordnung eindeutig, und sie
 * bleibt es auch, wenn er sich naechste Woche wieder umbenennt.
 */
async function bilderNachKonto(): Promise<{
  nach: Map<string, string>; platzhalter: Set<string>;
}> {
  const nach = new Map<string, string>();
  const platzhalter = new Set<string>();
  try {
    const roh = await fs.readFile(path.join(DATEN_ORT, 'spielerbilder.json'), 'utf8');
    // Ohne die gesperrten alten Fotos (17.11.2026, lib/fotoSperre.mjs).
    const liste = spielerbilderFrei(JSON.parse(roh));
    for (const e of (Array.isArray(liste) ? liste : Object.values(liste ?? {}))) {
      const id = (e as { epicId?: string })?.epicId;
      const datei = (e as { datei?: string })?.datei;
      const echt = (e as { echtesFoto?: boolean })?.echtesFoto;
      if (!datei) continue;
      /*
       * Wer kein echtes Foto hat, bekommt gar keins.
       *
       * 121 der 433 Eintraege zeigen auf eine graue Silhouette - eine
       * einzige Datei, unter 121 Namen abgelegt (alle 2036 Byte, alle
       * derselbe Inhalt). Sie stammt aus der Szene-Quelle und stand
       * ueberall dort, wo dieser kein Bild vorlag.
       *
       * In der Bestenliste ergab das schwarze Kreise neben den Namen, und
       * daneben, bei allen uebrigen, gar keinen Kreis: zwei verschiedene
       * Anblicke fuer denselben Sachverhalt. Die Statistikseite laesst die
       * Silhouette laengst weg; hier fehlte dieselbe Regel.
       */
      if (!echt) { platzhalter.add(String(datei).toLowerCase()); continue; }
      if (id) nach.set(String(id), String(datei));
    }
  } catch { /* dann bleibt es beim Namensvergleich */ }
  return { nach, platzhalter };
}

let bildCache: { players: Array<{file:string;key:string}>;
                 logos: Array<{file:string;key:string}>;
                 nachKonto: Map<string, string>; bis: number } =
  { players: [], logos: [], nachKonto: new Map(), bis: 0 };

export async function bilder() {
  if (Date.now() < bildCache.bis) return bildCache;
  /*
   * Die Fotos liegen unter public/spielerbilder.
   *
   * Hier stand einmal "players" - ein Ordner, der leer ist. Deshalb kam in
   * keinem Overlay und in keiner Bestenliste je ein Foto an, obwohl
   * vierhundert davon vorliegen. Derselbe Ordner, den auch das
   * Beitrags-Werkzeug fuellt; ein zweiter waere ein zweiter Ort zum Pflegen.
   */
  const { nach, platzhalter } = await bilderNachKonto();
  bildCache = {
    // Auch der Weg ueber den Dateinamen darf nicht an der Silhouette
    // landen: sie liegt unter 121 Spielernamen im selben Ordner.
    players: (await bildListe('spielerbilder'))
      .filter((p) => !platzhalter.has(p.file.toLowerCase())),
    logos: await bildListe('logos'),
    nachKonto: nach,
    // Eine Minute: die Fotozuordnung aendert sich selten, und jede Runde
    // fragt Supabase (siehe lib/ablageSupabase, inhaltCache).
    bis: Date.now() + 60_000,
  };
  return bildCache;
}

export async function ergaenzeBilder<T extends { entries: CupEintrag[] }>(daten: T): Promise<T> {
  const b = await bilder();
  // Der Anzeigename und das Land je Konto - dieselbe Aufloesung wie auf den Karten (lib/globalsSolos). Spaet geladen: globalsSolos laedt diese Datei.
  const kontext = await import('@/lib/globalsSolos').then((m) => m.spielerKontext()).catch(() => null);
  /*
   * Ein Teamzeichen ueber den Namen - aber nur als ganzes Wort.
   *
   * Ein blosses includes traf zu viel: "nfr" steckt auch in "nfrost".
   * Verglichen werden deshalb die durch Leerzeichen getrennten Teile des
   * Namens, und ein Teil muss dem Schluessel entsprechen.
   */
  const findeLogo = (name: string) => {
    const teile = name.toLowerCase().split(/[\s_.\-]+/).filter(Boolean);
    const hit = b.logos.find((l) => teile.includes(l.key));
    return hit ? `/logos/${encodeURIComponent(hit.file)}` : null;
  };

  /*
   * Das Spielerfoto haengt allein an der Konto-Id.
   *
   * Der Namensvergleich, der hier einmal als Rueckfall stand, hat genau das
   * angerichtet, was der Betreiber verboten hatte: er suchte den Schluessel
   * IM Namen, und damit bekamen "NFR vico", "Big vico GHG", "vicoking baeae"
   * und "Mini Vicotryona" allesamt das Foto von VicO. Sieben verschiedene
   * Menschen, ein Gesicht.
   *
   * Er kostet auch nichts: von 433 echten Fotos im Verzeichnis tragen 433
   * eine Konto-Id. Der Rueckfall konnte also nie ein richtiges Bild
   * beisteuern, sondern nur falsche.
   */
  return {
    ...daten,
    entries: daten.entries.map((e) => ({
      ...e,
      players: e.players.map((p) => {
        const ausKonto = p.id ? b.nachKonto.get(String(p.id)) : undefined;
        const k = kontext && p.id ? kontext(String(p.id), p.name) : null;
        return {
          ...p,
          img: ausKonto ? spielerbildGross(ausKonto) : null,
          logo: findeLogo(p.name),
          ...(k ? { anzeige: k.anzeige, land: k.land } : {}),
        };
      }),
    })),
  };
}

// ---------------------------------------------------------------- Cache

// Epic wird pro Cup nur einmal im Intervall gefragt, egal wie viele
// Overlays oder Zuschauer daran haengen.
const cache = new Map<string, { data: unknown; bis: number; pending?: Promise<unknown> }>();

/**
 * Wie viele Antworten hoechstens liegen bleiben.
 *
 * Seit auch die einzelnen Leaderboard-Seiten hier landen, sind es je
 * Spieltag bis zu hundert Eintraege. Ohne Obergrenze waechst die Ablage mit
 * jedem angesehenen Cup weiter, und nichts raeumt je auf. Ist die Grenze
 * erreicht, fliegt zuerst alles Abgelaufene hinaus; reicht das nicht, das
 * Aelteste.
 */
const HOECHSTENS = 600;

function aufraeumen() {
  if (cache.size <= HOECHSTENS) return;
  const jetzt = Date.now();
  for (const [k, v] of cache) if (!v.pending && v.bis <= jetzt) cache.delete(k);
  // Immer noch zu viele: die aeltesten zuerst. Eine Map merkt sich die
  // Einfuegereihenfolge, der erste Schluessel ist also der aelteste.
  for (const k of cache.keys()) {
    if (cache.size <= HOECHSTENS) break;
    if (!cache.get(k)?.pending) cache.delete(k);
  }
}

const letzteFrische = new Map<string, number>();
/**
 * Ein VIP laedt einen Cup von Hand neu (Knopf neben "Alle/Freunde", Betreiber 27.10.2026): alle Zwischenspeicher dieses Spieltags werden verworfen, die naechsten Abfragen
 * gehen wieder zu Epic. Hoechstens einmal je fuenfzehn Sekunden und Spieltag - wer den Knopf haemmert (oder die Adresse aufruft), ueberrennt Epic damit nicht.
 */
export function frischeFuer(fenster: string): boolean {
  if (!fenster || fenster.length > 120) return false;
  const jetzt = Date.now();
  if (jetzt - (letzteFrische.get(fenster) ?? 0) < 15_000) return false;
  letzteFrische.set(fenster, jetzt);
  for (const k of [...cache.keys()]) if (k.includes(fenster)) cache.delete(k);
  return true;
}

/*
 * Der Live-Abruf eines laufenden Spieltags (lib/liveFenster) holt die Seiten selbst frisch und legt sie hier ab; alles, was daraus abgeleitet ist
 * (top|, bereich|, matches|, qualIst| ... desselben Fensters), wird danach verworfen, damit die naechste Anfrage der Seite den neuen Stand rechnet.
 * Eine Abfrage, die VOR dem Verwerfen losging und erst danach ankommt, darf ihr aelteres Ergebnis nicht mehr ablegen (verworfenAb).
 */
const verworfenAb = new Map<string, number>();
function istVerworfen(key: string, start: number): boolean {
  for (const [w, t] of verworfenAb) if (start < t && key.includes(`|${w}|`)) return true;
  return false;
}
/** Einen frisch geholten Wert ablegen (wie gecacht, nur ohne zu holen). */
export function legeAb(key: string, data: unknown, ttl: number) {
  aufraeumen();
  cache.set(key, { data, bis: Date.now() + ttl });
}
/** Alles zu einem Spieltag verwerfen ausser den Seiten selbst (seite|...). */
export function verwirfAbgeleitete(fenster: string) {
  if (!fenster) return;
  verworfenAb.set(fenster, Date.now());
  if (verworfenAb.size > 50) verworfenAb.delete(verworfenAb.keys().next().value as string);
  for (const k of [...cache.keys()]) if (!k.startsWith('seite|') && k.includes(`|${fenster}|`)) cache.delete(k);
}
/**
 * Eine Seite an Epic vorbei frisch holen und als holeSeite-Ergebnis ablegen (mit und ohne Namen - dieselben Daten), haltbar `ttl` ms.
 * Nur fuer den Live-Abruf: er bestimmt den Takt, die Seite liest danach nur noch aus dem Speicher.
 */
export async function holeSeiteFrisch(eventId: string, windowId: string, page: number, ttl: number) {
  const d = await holeSeiteRoh(eventId, windowId, page, false);
  legeAb(`seite|${eventId}|${windowId}|${page}|namen`, d, ttl);
  legeAb(`seite|${eventId}|${windowId}|${page}|ids`, d, ttl);
  return d;
}

/*
 * Lange Fristen (ab zehn Minuten: Katalog, beendete Spieltage) warten nach Ablauf nicht mehr auf Epic (16.11.2026, Betreiber: "die Seiten laden zu
 * langsam"): bis zu zwei Minuten nach Ablauf gilt der alte Stand, waehrend im Hintergrund neu geholt wird - wer in dieser Zeit kommt, wartet nicht,
 * und der Naechste hat den frischen. Wer spaeter kommt, wartet wie bisher. Kurze Fristen (laufende Cups, 2 bis 120 Sekunden) bleiben, wie sie sind -
 * Live-Daten werden davon nicht aelter.
 */
const VERALTET_AB_MS = 10 * 60_000;
const VERALTET_HOECHSTENS_MS = 2 * 60_000;

export async function gecacht<T>(key: string, ttl: number, hole: () => Promise<T>): Promise<T> {
  aufraeumen();
  const hit = cache.get(key);
  if (hit && hit.bis > Date.now()) return hit.data as T;
  if (hit?.pending) {
    if (ttl >= VERALTET_AB_MS && hit.data != null && hit.bis > 0 && Date.now() - hit.bis < VERALTET_HOECHSTENS_MS) return hit.data as T;
    return hit.pending as Promise<T>;
  }
  const veraltetOk = ttl >= VERALTET_AB_MS && hit != null && hit.data != null && hit.bis > 0 && Date.now() - hit.bis < VERALTET_HOECHSTENS_MS;

  const start = Date.now();
  const pending = hole()
    .then((data) => {
      if (istVerworfen(key, start)) { if (cache.get(key)?.pending === pending) cache.delete(key); return data; }
      cache.set(key, { data, bis: Date.now() + ttl }); return data;
    })
    .catch((err) => {
      /*
       * Alte Daten sind besser als gar keine, falls Epic zickt oder sperrt. Bis 13.12.2026 wurde der Eintrag hier geloescht: der alte Stand half genau
       * einer Anfrage, die naechste bekam schon den Fehler. Jetzt bleibt er stehen (15 Sekunden als gueltig, damit nicht jede Anfrage sofort neu fragt;
       * danach wird wieder versucht, und scheitert es, bleibt er weiter stehen). Ohne alten Stand bleibt es beim Fehler.
       */
      if (hit?.data != null) {
        // Nur, wenn der Eintrag noch dieser Abfrage gehoert - hat ein VIP den Spieltag inzwischen verworfen (frischeFuer), bleibt er verworfen.
        if (cache.get(key)?.pending === pending) cache.set(key, { data: hit.data, bis: Date.now() + Math.min(ttl, 15_000) });
        return hit.data as T;
      }
      if (cache.get(key)?.pending === pending) cache.delete(key);
      throw err;
    });
  cache.set(key, { ...(hit ?? { data: null, bis: 0 }), pending });
  if (veraltetOk) {
    pending.catch(() => { /* der alte Stand bleibt */ });
    return hit!.data as T;
  }
  return pending;
}
