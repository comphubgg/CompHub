import { epicFehlerart, epicPause } from './epicFehlerart.mjs';
import { sperreOrt, epicGesperrt, epicAbgelehnt, epicFrei, sperreText, gemeinsameSperreLaden, downloaderAbsichern } from './epicSperre.mjs';
import { tokenOrt, tokenLaden, tokenSpeichern, tokenGesichert } from './epicToken.mjs';
// Turnier-Replays von Epic holen, auswerten und ablegen.
//
// Warum ueberhaupt eine vierte Quelle?
//
// Epics Bestenlisten geben Platz, Punkte und Mitspieler, aber nichts je
// Spieler. Es fehlt: was in einem Match tatsaechlich
// passiert ist. Wer hat wen ausgeschaltet, womit, wann, und wie oft wurde
// jemand nur umgehauen statt getoetet.
//
// Genau das steht in den Server-Replays, die Epic zu jedem Turniermatch
// ablegt.
//
// ---------------------------------------------------------------- Grenzen
//
// Zwei Dinge muss man wissen, bevor man diesem Modul etwas zutraut:
//
// 1. EPIC HAELT REPLAYS 31 TAGE VOR. Tagesgenau nachgemessen: 31 Tage alt
//    ist da, 32 Tage alt ist fort. Ueber die Saisons hinweg lieferte S42
//    vier von vier Matches, S30 bis S41 keinen einzigen. Es gibt kein
//    Nachladen der Vergangenheit - was heute nicht geholt wird, ist in
//    einem Monat unwiederbringlich weg. Deshalb laeuft das Sammeln
//    planmaessig von selbst und nicht auf Knopfdruck.
//
// 2. AUS DEM REPLAY KOMMEN NUR DIE EREIGNISSE, NICHT DIE WERTE. Der
//    Netzwerk-Stream eines Matches - dort steckten Schaden, Kopftreffer,
//    Material und Bauteile - laesst sich mit dem offenen Parser nicht mehr
//    lesen: fortnite-replay-parser 1.4.8 bricht auf Fortnite 42.00 in jeder
//    Stufe mit "offset is larger than buffer" ab. Mit parsePackets: false
//    laeuft er dagegen fehlerfrei und in Sekundenbruchteilen.
//
//    Diese Werte werden hier deshalb NICHT erfunden und NICHT mit Null
//    gefuellt. Sie kommen weiter aus der Szene-Quelle. Was das Replay
//    beitraegt, ist etwas, das sonst niemand veroeffentlicht.
//
// ------------------------------------------------------------- Sparsamkeit
//
// Ein vollstaendiges Replay ist 163 MB. Der Netzwerk-Stream macht 192 MB der
// Rohdaten aus und wird ohnehin nicht gelesen. Holt man nur die Ereignisse
// (dataCount: 0, checkpointCount: 0), bleiben 3,2 MB - bei genau demselben
// Ergebnis: 150 Ereignisse, 97 Konten. Das ist der Unterschied zwischen
// 180 GB und 3,5 GB fuer einen Cup-Tag ueber sieben Regionen.
//
// ------------------------------------------------------------- Anmeldung
//
// Die Replays haengen an einem reinen App-Token (grant_type=client_credentials)
// des oeffentlich dokumentierten Fortnite-Android-Clients. Kein Nutzerkonto,
// kein Schluessel, den sich jemand besorgen muss, keine Kosten. Die
// Bestenlisten - fuer die Match-Ids - brauchen dagegen die Geraete-Anmeldung,
// die das Werkzeug ohnehin schon hat.

import { promises as fs, mkdirSync, writeFileSync, unlinkSync } from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { execFileSync } from 'child_process';

const require = createRequire(import.meta.url);
downloaderAbsichern(require); // vor dem Laden des Pakets: auch sein eigenes Token laeuft durch die gemeinsame Sperre
const { downloadReplay } = require('fortnite-serverreplay-downloader');
const parseReplay = require('fortnite-replay-parser');

/*
 * Mehr Verbindungen fuer den Downloader (29.10.2026). Ein Match sind rund zweihundert einzelne Ereignis-Dateien, und die Bibliothek teilt sich je Prozess
 * hoechstens zwanzig Verbindungen (src/httpAgents.js): zehn Downloads gleichzeitig waren damit kaum schneller als vier - 0,4 Matches je Sekunde auf einem
 * Rechner der Schnellspur, lokal gemessen 5 s Laden und 2 ms Lesen je Match. MAX_REPLAY_SOCKETS hebt die Grenze an; ohne bleibt es bei der Bibliothek.
 */
{
  const n = Number(process.env.MAX_REPLAY_SOCKETS) || 0;
  if (n > 0) {
    try {
      const agenten = require('fortnite-serverreplay-downloader/src/httpAgents.js');
      for (const a of [agenten.httpsAgent, agenten.httpAgent]) { a.maxSockets = n; a.maxFreeSockets = n; }
    } catch { /* andere Fassung der Bibliothek - dann mit ihren zwanzig */ }
  }
}

/**
 * Die Fassung dieses Auswerters.
 *
 * Sie steht in jeder abgelegten Datei. Aendert sich das Replay-Format oder
 * lernt der Parser dazu, laesst sich daran erkennen, was neu ausgewertet
 * gehoert - ohne die Rohdaten noch einmal von Epic zu holen, die es dann
 * womoeglich gar nicht mehr gibt.
 */
export const PARSER_VERSION = '1.0.0';

const ACCOUNT = 'https://account-public-service-prod.ol.epicgames.com';
const EVENTS = 'https://events-public-service-live.ol.epicgames.com';
const META = 'https://datastorage-public-service-live.ol.epicgames.com'
  + '/api/v1/data/fnreplaysmetadata/public/';

// Oeffentlich dokumentierter Fortnite-Android-Client - derselbe, den auch
// lib/epicCups.ts benutzt. Kein Geheimnis, gehoert aber trotzdem nicht in
// eine Ausgabe.
const CLIENT_ID = process.env.EPIC_CLIENT_ID || '3f69e56c7649492c8cc29f1af08a8a12';
const CLIENT_SECRET = process.env.EPIC_CLIENT_SECRET
  || 'b51ee9cb12234f50a69efa67ef53812e';
const BASIC = 'basic ' + Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString('base64');

/*
 * Derselbe Datenordner wie auf der TypeScript-Seite (siehe lib/datenOrt.ts).
 *
 * Diese Datei ist reines JavaScript und kann das Modul dort nicht einbinden,
 * also steht die Entscheidung hier ein zweites Mal - aber nur die
 * Entscheidung, nicht das Umziehen: das erledigt die andere Seite beim Start.
 * Ohne diesen Gleichlauf schriebe die Anwendung ihre Epic-Anmeldung an einen
 * anderen Ort, als das Replay-Werkzeug sie sucht.
 */
function datenOrt() {
  if (process.env.COMPHUB_DATEN) return process.env.COMPHUB_DATEN;
  const paket = path.join(process.cwd(), 'data');
  try {
    mkdirSync(paket, { recursive: true });
    const probe = path.join(paket, `.schreibprobe-${process.pid}`);
    writeFileSync(probe, 'x');
    unlinkSync(probe);
    return paket;
  } catch {
    return path.join(process.env.APPDATA || process.env.HOME || '.',
      'CompHub', 'data');
  }
}
const DATEN_ORT = datenOrt();
sperreOrt(DATEN_ORT);
tokenOrt(DATEN_ORT);

export const ABLAGE = path.join(DATEN_ORT, 'replays');
const AUTH_DATEI = path.join(DATEN_ORT, 'epic-auth.json');

/** Wie lange Epic ein Replay vorhaelt - gemessen, nicht geraten. */
export const FRIST_TAGE = 31;

/* ---------------------------------------------------------- Anmeldungen */

let appToken = null;
let appBis = 0;
let appLaeuft = null;

/*
 * Das App-Token fuer die Replays. Braucht kein Konto.
 *
 * Bis 12.12.2026 ohne Pause und ohne gemeinsamen Abruf: als Epic ablehnte, holte jeder Match-Check sein eigenes Token - replays-nacharbeiten schickte
 * 1105 Anmeldungen in 8 Sekunden. Jetzt ein Abruf je Vorgang und die gemeinsame Sperre (lib/epicSperre.mjs).
 */
export async function holeAppToken() {
  ausSpeicher();
  if (appToken && Date.now() < appBis) return appToken;
  await gemeinsameSperreLaden();
  appLaeuft ??= appAnmelden().finally(() => { appLaeuft = null; });
  return appLaeuft;
}

async function appAnmelden() {
  const s = epicGesperrt();
  if (s) throw new Error(`Anmeldung fehlgeschlagen (${sperreText(s)}, kein neuer Abruf)`);
  const antwort = await fetch(`${ACCOUNT}/account/api/oauth/token`, {
    method: 'POST',
    headers: { Authorization: BASIC, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', token_type: 'eg1' }),
  });
  if (!antwort.ok) {
    // Der Text koennte Kopfzeilen enthalten - nur Status und Art werden gemeldet.
    const typ = antwort.headers.get('content-type');
    const body = /json/i.test(typ ?? '') ? await antwort.json().catch(() => null) : null;
    const art = epicFehlerart(typ, body);
    // Gemeinsam gesperrt wird nur bei Epics Sperrseite (HTML) oder 429 - eine Sitzungsgrenze des Kontos betrifft die Replays nicht.
    if (antwort.status === 429 || (antwort.status === 403 && art === 'HTML')) epicAbgelehnt(antwort.status, art, antwort.headers.get('retry-after'));
    throw new Error(`Anmeldung fehlgeschlagen (HTTP ${antwort.status}) · ${art}`);
  }
  const daten = await antwort.json();
  epicFrei();
  appToken = `bearer ${daten.access_token}`;
  appBis = Date.now() + Math.max(60, (daten.expires_in ?? 14400) - 300) * 1000;
  inSpeicher();
  return appToken;
}

let nutzerToken = null;
let nutzerBis = 0;
let endeAngemeldet = false;
/*
 * Jede Geraete-Anmeldung ist bei Epic eine Sitzung, die zwei Stunden offen bleibt. Mit zwoelf Rechnern, Schnellspur, Nacharbeit und Planer alle zehn
 * Minuten waren es so viele, dass Epic am 7.11.2026 keine neue mehr ausgab ("Sorry too many sessions have been issued for your account") - auch der
 * Seite nicht, die dann statt der Stats einen roten Fehler zeigte. Deshalb schliesst jeder Vorgang seine Sitzung, wenn er endet (und eine alte, wenn
 * er eine neue holt). Beim Beenden geht nur Synchrones: ein kurzer Kindvorgang schickt das Abmelden.
 */
function sitzungBeenden() {
  if (!nutzerToken) return;
  const token = nutzerToken.replace(/^bearer /i, '');
  nutzerToken = null; nutzerBis = 0;
  try {
    execFileSync(process.execPath, ['-e', `fetch('${ACCOUNT}/account/api/oauth/sessions/kill/' + process.env.T, { method: 'DELETE', headers: { Authorization: 'bearer ' + process.env.T }, signal: AbortSignal.timeout(4000) }).catch(() => {})`],
      { env: { ...process.env, T: token }, timeout: 6000, stdio: 'ignore' });
  } catch { /* dann laeuft sie von selbst ab */ }
}
let nutzerKonto = '';
let anmeldung;
let pauseBis = 0;
let ablehnung = '';

/*
 * Tokens ueber Laeufe hinweg (lib/epicToken.mjs, 13.12.2026). Mit dem Secret EPIC_TOKEN_SCHLUESSEL werden App- und Geraete-Token verschluesselt
 * aufgehoben und im naechsten Lauf wiederverwendet, statt sich neu anzumelden (rund 12 bis 24 Anmeldungen am Tag statt mehrerer hundert). Ohne den
 * Schluessel bleibt alles wie bisher. Einmal je Vorgang geladen, damit ein frisch geholtes Token nicht vom alten auf der Platte ueberschrieben wird.
 */
let speicherGeladen = false;
function ausSpeicher() {
  if (speicherGeladen || !tokenGesichert()) return;
  speicherGeladen = true;
  const s = tokenLaden();
  if (s?.app?.token && Date.now() < (s.app.bis ?? 0)) { appToken = s.app.token; appBis = s.app.bis; }
  if (s?.user?.token && Date.now() < (s.user.bis ?? 0)) { nutzerToken = s.user.token; nutzerBis = s.user.bis; nutzerKonto = s.user.konto ?? ''; }
}
function inSpeicher() {
  if (!tokenGesichert()) return;
  tokenSpeichern({
    app: appToken && Date.now() < appBis ? { token: appToken, bis: appBis } : undefined,
    user: nutzerToken && Date.now() < nutzerBis ? { token: nutzerToken, bis: nutzerBis, konto: nutzerKonto } : undefined,
  });
}

/** Die Geraete-Anmeldung - nur fuer die Bestenlisten, nicht fuer Replays. */
export async function holeNutzerToken() {
  ausSpeicher();
  if (nutzerToken && Date.now() < nutzerBis) {
    return { token: nutzerToken, accountId: nutzerKonto };
  }

  if (Date.now() < pauseBis) throw new Error(ablehnung + ' (Pause, kein neuer Abruf)');
  await gemeinsameSperreLaden();
  const s = !anmeldung && epicGesperrt();
  if (s) throw new Error(`Geraete-Anmeldung fehlgeschlagen (${sperreText(s)}, kein neuer Abruf)`);
  anmeldung ??= nutzerAnmelden().finally(() => { anmeldung = undefined; });
  return anmeldung;
}

async function nutzerAnmelden() {
  const roh = process.env.EPIC_DEVICE_AUTH
    ? JSON.parse(process.env.EPIC_DEVICE_AUTH)
    : JSON.parse(await fs.readFile(AUTH_DATEI, 'utf8'));

  const antwort = await fetch(`${ACCOUNT}/account/api/oauth/token`, {
    method: 'POST',
    headers: { Authorization: BASIC, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'device_auth', account_id: roh.accountId,
      device_id: roh.deviceId, secret: roh.secret,
    }),
  });
  if (!antwort.ok) {
    const typ = antwort.headers.get('content-type');
    const body = /json/i.test(typ ?? '') ? await antwort.json().catch(() => null) : null;
    const meldung = `Geraete-Anmeldung fehlgeschlagen (HTTP ${antwort.status}) · ${epicFehlerart(typ, body)}`;
    if ([401,403,429].includes(antwort.status)) {
      pauseBis = Date.now() + epicPause(antwort.headers.get('retry-after'));
      ablehnung = meldung;
      if (antwort.status === 429 || (antwort.status === 403 && !body)) epicAbgelehnt(antwort.status, epicFehlerart(typ, body), antwort.headers.get('retry-after'));
    }
    throw new Error(meldung);
  }
  const daten = await antwort.json();
  epicFrei();
  sitzungBeenden();
  nutzerToken = `bearer ${daten.access_token}`;
  /*
   * Die Sitzung beim Programmende nur schliessen, wenn das Token NICHT aufgehoben wird (lib/epicToken, 13.12.2026). Wird es aufgehoben, soll die Sitzung
   * bis zum naechsten Lauf offen bleiben - beendet wird sie dann nur noch oben beim Rotieren (abgelaufenes Token). Das war der Zweck des Beendens
   * ("too many sessions", 7.11.2026): ein wiederverwendetes Token erzeugt gerade WENIGER Sitzungen, nicht mehr.
   */
  if (!tokenGesichert() && !endeAngemeldet) { endeAngemeldet = true; process.once('exit', sitzungBeenden); }
  nutzerKonto = daten.account_id;
  nutzerBis = Date.now() + Math.max(60, (daten.expires_in ?? 7200) - 300) * 1000;
  inSpeicher();
  return { token: nutzerToken, accountId: nutzerKonto };
}

/**
 * Den gemerkten Zugang wegwerfen.
 *
 * Epic verwirft ein Token gelegentlich vor Ablauf seiner Frist. Bleibt es
 * dann im Speicher stehen, scheitert jede Abfrage bis zu zwei Stunden lang
 * mit 401, obwohl die Zugangsdaten in Ordnung sind.
 */
export function verwirfNutzerToken() { nutzerToken = null; nutzerBis = 0; inSpeicher(); }

/* ------------------------------------------------------------- Zustaende */

export const ZUSTAND = {
  OFFEN: 'PENDING',
  PRUEFT: 'CHECKING',
  VORHANDEN: 'AVAILABLE',
  LAEDT: 'DOWNLOADING',
  GELADEN: 'DOWNLOADED',
  WERTET_AUS: 'PARSING',
  FERTIG: 'PARSED',
  FEHLGESCHLAGEN: 'FAILED',
  NICHT_VORHANDEN: 'NOT_AVAILABLE',
  WIEDERHOLT: 'RETRYING',
};

/* --------------------------------------------------------- Match-Ids */

/**
 * Alle Match-Ids eines Turnierfensters aus Epics Bestenliste.
 *
 * Jeder Eintrag fuehrt seine Spielhistorie mit, und darin steht je Match
 * eine sessionId - das ist zugleich der Name des Replays. Ein Match taucht
 * bei allen Teams auf, die darin waren, deshalb das Set.
 */
/*
 * Die Matches eines Spieltags stehen in der Bestenliste: jedes Team traegt seine Spiele. Bis zum 29.10.2026 las der Sammler nur zehn Seiten
 * (die besten tausend Teams) - beim Inoxtag Icon Cup EU waren das 3.577 von 20.691 Matches (Osirion). Jetzt ohne Angabe die ganze Liste;
 * wer bewusst nur die Spitze will (Clutch, beste Teams), nennt die Seitenzahl.
 */
export async function matchIds(eventId, windowId, maxSeiten = 5000) {
  let { token, accountId } = await holeNutzerToken();
  const gefunden = new Set();

  for (let seite = 0; seite < maxSeiten; seite++) {
    const hole = () => {
      const url = `${EVENTS}/api/v1/leaderboards/Fortnite/${encodeURIComponent(eventId)}`
        + `/${encodeURIComponent(windowId)}/${accountId}`
        + `?page=${seite}&rank=0&teamAccountIds=`;
      return fetch(url, { headers: { Authorization: token } });
    };
    let antwort = await hole();
    /*
     * Ein 401 heisst nicht, dass die Anmeldung weg ist.
     *
     * Epic verwirft ein Token gelegentlich vor Ablauf seiner Frist. Bleibt
     * es im Speicher stehen, scheitert jede weitere Abfrage bis zu zwei
     * Stunden lang - bei einem Lauf, der stundenlang arbeitet, ist das der
     * Unterschied zwischen "alles geholt" und "nichts geholt".
     */
    if (antwort.status === 401) {
      verwirfNutzerToken();
      ({ token, accountId } = await holeNutzerToken());
      antwort = await hole();
    }
    if (!antwort.ok) {
      throw new Error(`Bestenliste HTTP ${antwort.status} auf Seite ${seite + 1}`);
    }
    const daten = await antwort.json();
    if (!Array.isArray(daten.entries) || !Number.isInteger(daten.totalPages) || daten.totalPages < 0
      || (daten.eventId && daten.eventId !== eventId) || (daten.eventWindowId && daten.eventWindowId !== windowId)
      || (daten.windowId && daten.windowId !== windowId) || (daten.page != null && daten.page !== seite)
      || (!daten.entries.length && seite < daten.totalPages - 1)) throw new Error('Unvollstaendige oder falsche Bestenlistenseite');
    for (const eintrag of daten.entries) {
      for (const m of eintrag.sessionHistory ?? []) {
        if (typeof m.sessionId === 'string' && /^[0-9a-f]{32}$/i.test(m.sessionId)) gefunden.add(m.sessionId);
      }
    }
    if (seite >= daten.totalPages - 1) break;
    if (seite + 1 >= maxSeiten && maxSeiten === 5000) throw new Error('Seitengrenze der Bestenliste erreicht');
    // 500-800 ms mit Zufall statt fester 300 ms (13.12.2026): weniger und ungleichmaessige Anfragen - ein fester Takt faellt einem Automatenfilter eher auf.
    await warte(500 + Math.floor(Math.random() * 300));
  }
  return [...gefunden];
}

/* ------------------------------------------------- Pruefen, Laden, Werten */

export const warte = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Liegt zu diesem Match ueberhaupt ein Replay?
 *
 * Ein fehlendes Replay ist kein Fehler (siehe Punkt 14 der Anforderung):
 * aeltere Matches faellt Epic nach einem Monat weg, und das ist der
 * Normalfall, kein Ausfall.
 */
export async function replayVorhanden(matchId) {
  const token = await holeAppToken();
  const antwort = await fetch(`${META}${matchId}.json`, {
    headers: { Authorization: token },
  });
  if (antwort.status === 404) return { vorhanden: false, metadaten: null };
  if (!antwort.ok) throw new Error(`Metadaten HTTP ${antwort.status}`);
  return { vorhanden: true, metadaten: await antwort.json() };
}

/**
 * Ein Match auswerten - Herunterladen und Auslesen in einem Schritt.
 *
 * Bewusst nur die Ereignisse: dataCount und checkpointCount stehen auf null.
 * Der Netzwerk-Stream waere fuenfzigmal so gross und liesse sich ohnehin
 * nicht lesen.
 *
 * Der Puffer wird nicht auf die Platte geschrieben. Bei tausend Matches am
 * Tag waeren das drei Gigabyte Dateien, aus denen wir nur ein paar Kilobyte
 * brauchen - und was wir brauchen, steht danach in der abgelegten Auswertung.
 */
export async function ladeMatch(matchId) {
  return downloadReplay({
    matchId, dataCount: 0, checkpointCount: 0, eventCount: 5000,
  });
}

/**
 * Einen geladenen Puffer auslesen.
 *
 * Getrennt vom Laden, weil beides verschieden teuer ist und die Anforderung
 * beide Grenzen kennt: Herunterladen haengt an der Leitung (zwei Sekunden je
 * Match), Auslesen an Rechenzeit und Speicher (Bruchteile davon). Zwei
 * getrennte Schleusen sind ehrlicher als ein Regler, der nur eine Haelfte
 * bremst.
 */
export async function leseMatch(matchId, puffer) {
  const gelesen = await parseReplay(puffer, {
    parseEvents: true, parsePackets: false, debug: false,
  });

  const kopf = gelesen.header ?? {};
  const info = gelesen.info ?? {};
  const ereignisse = gelesen.events ?? [];

  /**
   * Die Eliminierungen.
   *
   * "knocked" trennt das Umhauen vom Toeten. Bei Duos und Trios kann ein
   * Spieler wieder aufgestellt werden - ein Knock ist also kein Kill, und
   * beides zusammenzuzaehlen waere schlicht falsch. Genau diese Trennung
   * veroeffentlicht sonst keine Quelle.
   */
  const elims = ereignisse
    .filter((e) => e.group === 'playerElim')
    .map((e) => ({
      zeit: e.startTime ?? null,
      opfer: e.eliminated ?? null,
      taeter: e.eliminator ?? null,
      waffe: e.gunType ?? null,
      knock: Boolean(e.knocked),
    }))
    .filter((e) => e.opfer || e.taeter)
    .sort((a, b) => (a.zeit ?? 0) - (b.zeit ?? 0));

  const beteiligt = new Set();
  for (const e of elims) {
    if (e.opfer) beteiligt.add(e.opfer);
    if (e.taeter) beteiligt.add(e.taeter);
  }

  return {
    matchId,
    karte: info.FriendlyName ?? kopf.LevelNamesAndTimes
      ? Object.keys(kopf.LevelNamesAndTimes ?? {})[0] ?? null : null,
    dauerMs: info.LengthInMs ?? null,
    zeitpunkt: info.Timestamp ?? null,
    fortnite: kopf.Major && kopf.Minor ? `${kopf.Major}.${kopf.Minor}` : null,
    changelist: kopf.Changelist ?? null,
    // Wie viele Bausteine geladen wurden - fuer die Nachschau, wenn eine
    // Auswertung einmal ungewoehnlich duenn ausfaellt.
    bytes: puffer.length,
    ereignisArten: zaehleArten(ereignisse),
    konten: [...beteiligt],
    elims,
    parserVersion: PARSER_VERSION,
    ausgewertet: new Date().toISOString(),
  };
}

/** Laden und Auslesen in einem - fuer Einzelabfragen wie den Admin-Test. */
export async function werteMatchAus(matchId) {
  return leseMatch(matchId, await ladeMatch(matchId));
}

function zaehleArten(ereignisse) {
  const arten = {};
  for (const e of ereignisse) {
    const g = e.group ?? e.eventType ?? '?';
    arten[g] = (arten[g] ?? 0) + 1;
  }
  return arten;
}

/* ---------------------------------------------------------------- Ablage */

/**
 * Wohin ein Match gehoert.
 *
 * Nach Saison und Turnierfenster, damit ein Ordner ueberschaubar bleibt und
 * sich ein einzelnes Turnier loeschen oder neu auswerten laesst, ohne den
 * Rest anzufassen.
 */
export function matchPfad(season, windowId, matchId) {
  return path.join(ABLAGE, season, windowId, `${matchId}.json`);
}

export function fensterPfad(season, windowId) {
  return path.join(ABLAGE, season, windowId);
}

/** Der Zustand aller Matches eines Fensters. */
export async function liesZustand(season, windowId) {
  try {
    return JSON.parse(await fs.readFile(
      path.join(fensterPfad(season, windowId), '_zustand.json'), 'utf8'));
  } catch {
    return { season, windowId, matches: {}, };
  }
}

/**
 * Den Zustand eines Fensters aus den abgelegten Auswertungen erschliessen.
 *
 * Zwei Fenster im Archiv haben keine _zustand.json mehr, aber zweihundert-
 * neunzig und sechshundertvier fertige Auswertungen liegen daneben. In der
 * Uebersicht fehlten sie deshalb vollstaendig: die Liste ueberging jedes
 * Fenster ohne Verwaltungsdatei stillschweigend, und knapp neunhundert
 * ausgewertete Matches waren nirgends zu sehen. Die Zahlen selbst waren nie
 * weg - die Aggregation liest die Dateien und nicht den Zustand.
 *
 * Erfunden wird nichts: Saison, Fenster, Region, Titel und Zeitpunkt stehen
 * in jeder einzelnen Auswertung. Gelesen wird nur eine davon - die uebrigen
 * sechshundert aufzuschlagen, um dieselbe Antwort zu bekommen, waere
 * Verschwendung. Mit `vollstaendig` werden alle gelesen; das ist fuer den
 * Sammler gedacht, der die Datei danach richtig schreibt.
 */
export async function zustandAusOrdner(season, windowId, vollstaendig = false) {
  const ordner = fensterPfad(season, windowId);
  let dateien = [];
  try {
    dateien = (await fs.readdir(ordner))
      .filter((d) => d.endsWith('.json') && !d.startsWith('_'));
  } catch { return null; }
  if (!dateien.length) return null;

  const zustand = { season, windowId, matches: {}, erschlossen: true };

  const uebernehmen = (j) => {
    zustand.eventId ??= j.eventId;
    zustand.region ??= j.region;
    zustand.titel ??= j.titel;
    const t = j.zeitpunkt ? Date.parse(j.zeitpunkt) : 0;
    if (t && t > (zustand.datum ?? 0)) zustand.datum = t;
  };

  if (vollstaendig) {
    for (const d of dateien) {
      let j = null;
      try { j = JSON.parse(await fs.readFile(path.join(ordner, d), 'utf8')); }
      catch { continue; }
      uebernehmen(j);
      zustand.matches[d.slice(0, -5)] = {
        stand: ZUSTAND.FERTIG,
        zeitpunkt: j.zeitpunkt ?? null,
        elims: j.elims?.length ?? 0,
        konten: j.konten?.length ?? 0,
        bytes: j.bytes,
        parserVersion: j.parserVersion,
        pfad: path.relative(process.cwd(), path.join(ordner, d)),
        fehler: null,
      };
    }
    return Object.keys(zustand.matches).length ? zustand : null;
  }

  try {
    uebernehmen(JSON.parse(await fs.readFile(path.join(ordner, dateien[0]), 'utf8')));
  } catch { /* dann eben ohne Titel - die Zahl stimmt trotzdem */ }
  for (const d of dateien) zustand.matches[d.slice(0, -5)] = { stand: ZUSTAND.FERTIG };
  return zustand;
}

export async function schreibeZustand(season, windowId, zustand) {
  const ordner = fensterPfad(season, windowId);
  await fs.mkdir(ordner, { recursive: true });
  await fs.writeFile(path.join(ordner, '_zustand.json'),
    JSON.stringify(zustand, null, 1), 'utf8');
}

/** Die Rohauswertung eines Matches ablegen - getrennt von allem Gerechneten. */
export async function schreibeMatch(season, windowId, daten) {
  const ordner = fensterPfad(season, windowId);
  await fs.mkdir(ordner, { recursive: true });
  await fs.writeFile(matchPfad(season, windowId, daten.matchId),
    JSON.stringify(daten), 'utf8');
}

/* ------------------------------------------------- Die tiefe Auswertung */

/*
 * Was der C#-Leser kann und der Javascript-Leser nicht.
 *
 * fortnite-replay-parser ist seit Juni 2023 unveraendert und bricht auf
 * Fortnite 42.00 ab, sobald man den Netzwerk-Stream lesen laesst
 * ("Too much was read expected 15842"). Nachgeprueft an einem echten
 * Turniermatch, nicht angenommen.
 *
 * fortnite-replay-analysis bringt einen eigenstaendigen C#-Leser mit -
 * FortniteReplayReader, als fertige Binaerdatei fuer win-x64 und linux-x64,
 * also fuer den Laptop und fuer den Laeufer bei GitHub gleichermassen. Er
 * liest dasselbe Match in 2,1 Sekunden.
 *
 * ---------------------------------------------------------------- Grenze
 *
 * Auch damit gibt es KEINEN Schaden, KEINE Trefferquote, KEIN Material und
 * KEINE Bauzeiten. In der Antwort stehen "Stats: null" und
 * "TeamStats: null" - Epic legt diese Werte in den Server-Replays eines
 * Turniers gar nicht erst ab; sie stecken nur in Replays, die ein Spieler
 * selbst aufzeichnet. Das ist keine Frage des Lesers, sondern der Quelle,
 * und es wird hier weder gefuellt noch geschaetzt.
 *
 * Was neu dazukommt, ist dafuer genau das, woran es bisher fehlte: die
 * vollstaendige Lobby mit echter Platzierung. Nicht abgeleitet, nicht aus
 * der Reihenfolge der Eliminierungen geraten - abgelesen.
 */

/** Wie viel eines Replays geholt wird, wenn es tief gelesen werden soll. */
const TIEF_ALLES = 100000;

/**
 * Ein Match tief auswerten: Lobby, Platzierungen, Werte je Spieler.
 *
 * Kostet deutlich mehr als die Ereignisse allein - gemessen 61 MB und rund
 * zwei Sekunden Ladezeit je Match, dazu zwei Sekunden Auswertung. Deshalb
 * gilt es nur fuer Finals; eine offene Runde mit hunderten Lobbys waere
 * damit stundenlang beschaeftigt, und dort begrenzt ohnehin die
 * Zehntausend-Grenze der Bestenliste die Anzeige.
 *
 * Das Replay wandert dafuer kurz auf die Platte: der C#-Leser nimmt einen
 * Dateipfad, keinen Puffer. Die Datei wird danach wieder geloescht -
 * einundsechzig Megabyte je Match waeren sonst nach einem Fenster drei
 * Gigabyte fuer nichts.
 */
export async function leseMatchTief(matchId) {
  const { tmpdir } = await import('os');
  const datei = path.join(tmpdir(), `comphub-${matchId}.replay`);

  let ergebnis = null;
  try {
    const puffer = await downloadReplay({
      matchId,
      dataCount: TIEF_ALLES,
      checkpointCount: 0,
      eventCount: TIEF_ALLES,
    });
    await fs.writeFile(datei, puffer);

    const { leseReplay } = await import('./replayLeser.mjs');
    ergebnis = await leseReplay(datei);
  } finally {
    await fs.unlink(datei).catch(() => {});
  }
  if (!ergebnis) return null;

  /*
   * Die Aufstellung der Lobby - aus dem, was am Spieler steht.
   *
   * Jeder Spieler traegt seinen Platz und die Nummer seines Teams. Mehr
   * braucht es nicht: Teams entstehen durch Gruppieren, der Platz eines
   * Teams ist der seiner Spieler. Nichts davon ist gerechnet, alles
   * abgelesen - wo Epic keinen Platz eingetragen hat, bleibt er leer.
   */
  const roh = (ergebnis.PlayerData ?? []).filter((p) => p?.EpicId && !p.IsBot);

  const nachTeam = new Map();
  for (const p of roh) {
    const nr = p.TeamIndex ?? null;
    if (nr === null) continue;
    if (!nachTeam.has(nr)) nachTeam.set(nr, { teamIndex: nr, platz: null, spieler: [] });
    const t = nachTeam.get(nr);
    if (t.platz === null && typeof p.Placement === 'number') t.platz = p.Placement;
    t.spieler.push({
      id: String(p.EpicId).toUpperCase(),
      name: p.PlayerName ?? null,
    });
  }
  const teams = [...nachTeam.values()]
    .filter((t) => t.spieler.length)
    .sort((a, b) => (a.platz ?? 9e9) - (b.platz ?? 9e9));

  const jeSpieler = roh.map((p) => ({
    id: String(p.EpicId).toUpperCase(),
    name: p.PlayerName ?? null,
    platz: p.Placement ?? null,
    kills: p.Kills ?? null,
    teamKills: p.TeamKills ?? null,
    /*
     * Wie lange jemand gelebt hat.
     *
     * Der Leser nennt den Todeszeitpunkt in Sekunden seit Rundenbeginn.
     * Wer die Runde ueberlebt hat, hat keinen - dort bleibt es leer,
     * statt die Rundenlaenge als Lebenszeit auszugeben.
     */
    lebenszeit: typeof p.DeathTimeDouble === 'number'
      ? Math.round(p.DeathTimeDouble) : null,
    plattform: p.Platform ?? null,
    verbindungAbgebrochen: Boolean(p.Disconnected),
  }));

  return { teams, spieler: jeSpieler, leser: 'CSharp' };
}
