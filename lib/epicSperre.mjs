/*
 * Eine gemeinsame Anmelde-Sperre je Rechner (12.12.2026).
 *
 * Seit dem 8.12.2026 ~09:00 UTC lehnt Epic jede Anmeldung von unserem Server und von den GitHub-Rechnern mit HTTP 403 (HTML-Seite) ab - auch die ohne
 * Konto (client_credentials). Derselbe Client bekam von einer anderen Adresse sofort ein Token: die Sperre haengt an den Adressen, nicht am Konto.
 * Danach fragten wir trotzdem weiter: der XMPP-Dienst alle 60 s je Konto, jeder Replay-Lauf einmal je Match (1105 Anmeldungen in 8 s,
 * replays-nacharbeiten), jede Seite und jeder Rechner fuer sich. Jede Ablehnung bestaetigte Epic, dass hier ein Automat haemmert.
 *
 * Jetzt merkt sich jeder Vorgang eine Ablehnung in EINER Datei je Rechner (Server: Datenordner, GitHub: Release "signale"). Alle anderen lesen sie und
 * fragen gar nicht erst. Erst wenn die Wartezeit um ist, darf genau ein Versuch raus; scheitert er, verdoppelt sich die Wartezeit (15 Min bis 4 Std).
 * Ein Erfolg hebt die Sperre auf. Keine Umgehung: weniger Anfragen, nicht andere Wege.
 */
import { readFileSync, writeFileSync, mkdirSync, renameSync, statSync, existsSync } from 'fs';
import path from 'path';

const STUFEN_MIN = [15, 30, 60, 120, 240];
const NAME = 'epic-sperre.json';

/*
 * EINE Datei je Rechner, nicht je Dienst (13.12.2026). Bis dahin hatte auf dem Server jeder Dienst seine eigene: hintergrund (./daten), xmpp
 * (./xmpp-daten), lobby (./lobby) - und "web" und "live" gar keine dauerhafte (im Container, nach jedem Aufspielen leer, die Wartezeit fing wieder bei
 * 15 Minuten an). Fuenf Dienste fragten so unabhaengig voneinander von derselben Adresse. Jetzt:
 *   - EPIC_SPERRE_DATEI gesetzt (deploy/server-compose.yml: /app/epic-sperre/epic-sperre.json, Host ./web-zuletzt/epic): diese Datei;
 *   - sonst, wenn der Datenordner einen eingehaengten .zuletzt hat (die Seite in deploy/server-compose-web.yml - dort ist ./web-zuletzt als
 *     data/.zuletzt eingehaengt): .zuletzt/epic/epic-sperre.json - dieselbe Datei auf dem Host;
 *   - sonst wie bisher <Datenordner>/epic-sperre.json (GitHub: von dort an den Release "signale").
 * Die Erkennung des .zuletzt-Ordners steht auch in lib/datenOrt.ts (dauerOrdner) - hier noch einmal, weil xmpp und lobby kein TypeScript haben.
 */
function dauerSperrOrdner(daten) {
  if (process.env.GITHUB_ACTIONS || !daten) return null;
  try {
    const z = path.join(daten, '.zuletzt');
    const s = statSync(z);
    if (!s.isDirectory()) return null;
    return s.dev !== statSync(daten).dev || existsSync(path.join(z, 'epic')) ? path.join(z, 'epic') : null;
  } catch { return null; }
}

let ort = process.env.EPIC_SPERRE_DATEI || '';
/** Wo die Datei liegt - einmal je Vorgang gesetzt (Datenordner des Aufrufers). */
export function sperreOrt(datenOrdner) {
  if (!datenOrdner) return ort;
  const frueher = path.join(datenOrdner, NAME);
  const dauer = process.env.EPIC_SPERRE_DATEI ? null : dauerSperrOrdner(datenOrdner);
  ort = process.env.EPIC_SPERRE_DATEI || (dauer ? path.join(dauer, NAME) : frueher);
  if (ort !== frueher) uebernehmen(frueher);
  return ort;
}

/*
 * Beim Umstieg auf die gemeinsame Datei den bisherigen Stand des Dienstes mitnehmen - sonst finge die Wartezeit bei der ersten Stufe an. Uebernommen wird
 * er, wenn die gemeinsame Datei noch fehlt oder die eigene Sperre laenger laeuft (die strengere gilt). Danach wird die alte Datei beiseitegelegt.
 */
function uebernehmen(frueher) {
  let alt;
  try { alt = JSON.parse(readFileSync(frueher, 'utf8')); } catch { return; }
  const jetzt = lies();
  const laenger = alt?.bis && (!jetzt || (jetzt.bis && Date.parse(alt.bis) > Date.parse(jetzt.bis) && (alt.versuche ?? 0) >= (jetzt.versuche ?? 0)));
  if (laenger) schreib(alt);
  try { renameSync(frueher, `${frueher}.vor-gemeinsam`); } catch { /* nur lesbar eingehaengt - dann bleibt sie liegen */ }
}

function lies() {
  if (!ort) return null;
  try { const j = JSON.parse(readFileSync(ort, 'utf8')); return j && typeof j === 'object' ? j : null; } catch { return null; }
}
function schreib(j) {
  if (!ort) return;
  try {
    mkdirSync(path.dirname(ort), { recursive: true });
    const tmp = `${ort}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(j, null, 1));
    renameSync(tmp, ort);
  } catch { /* ohne Datei bleibt die Sperre im Speicher des Vorgangs */ }
}

let speicher = null; // Rueckfall ohne Datei
let fern = false;    // Stand kam vom Release "signale" (GitHub-Rechner)

/*
 * GitHub-Rechner teilen keinen Datenordner. Ihr gemeinsamer Stand liegt am Release "signale" (oeffentlich lesbar, kein Schluessel noetig); hochgeladen
 * wird er von der Schnellspur (replays-schnell.yml, Schritt "Stand an den Release"). Nur der Vorgang mit EPIC_PROBE=ja darf nach Ablauf einen
 * Probeversuch machen - alle anderen Rechner warten, bis der Release "frei" meldet. So fragt auf GitHub hoechstens ein Rechner je Wartezeit.
 */
let geladen = null;
export function gemeinsameSperreLaden() {
  const repo = process.env.GITHUB_REPOSITORY;
  if (!process.env.GITHUB_ACTIONS || !repo || !ort) return Promise.resolve();
  geladen ??= (async () => {
    try {
      const r = await fetch(`https://github.com/${repo}/releases/download/signale/epic-sperre.json`, { signal: AbortSignal.timeout(10_000) });
      if (!r.ok) return;
      const j = await r.json();
      if (!j || typeof j !== 'object') return;
      fern = true;
      const lokal = lies();
      if (!lokal || (lokal.zuletzt ?? lokal.frei ?? '') < (j.zuletzt ?? j.frei ?? '')) { speicher = j.bis ? j : null; schreib(j); }
    } catch { /* ohne Stand vom Release gilt die eigene Datei */ }
  })();
  return geladen;
}
let versuchBis = 0;  // der eine erlaubte Versuch nach Ablauf - nicht von mehreren Vorgaengen zugleich

/** Steht eine Sperre? Dann { bis, grund, versuche }, sonst null. Nach Ablauf gibt genau ein Aufruf null zurueck (der Probeversuch). */
export function epicGesperrt(jetzt = Date.now()) {
  // 48-Stunden-Funkstille-Test (17.12.2026): EPIC_RUHE_BIS (ISO-Zeit) haelt JEDEN Abruf an - Server wie GitHub, auch den Probeversuch - ohne eine
  // Ablehnung zu zaehlen. Der Stand wird in die gemeinsame Datei geschrieben (GitHub: von dort an den Release), damit auch Dienste OHNE diese Variable
  // (die festgezurrte Seite blau/gruen, xmpp, lobby) ihn lesen und schweigen. Laeuft die Zeit ab, greift die normale Sperre von selbst wieder. Danach
  // kann die Variable wieder raus. KEINE Umgehung: es fragt weniger, nicht anders - der Gegentest, ob die Sperre nach langer Ruhe von selbst faellt.
  const ruhe = Date.parse(process.env.EPIC_RUHE_BIS || '');
  if (Number.isFinite(ruhe) && jetzt < ruhe) {
    const alt = lies() ?? speicher;
    const ruheIso = new Date(ruhe).toISOString();
    if (!alt?.bis || Date.parse(alt.bis) < ruhe) {
      const neu = { bis: ruheIso, grund: 'Funkstille-Test', seit: alt?.seit ?? new Date(jetzt).toISOString(), zuletzt: alt?.zuletzt ?? new Date(jetzt).toISOString(), versuche: alt?.versuche ?? 1 };
      speicher = neu; schreib(neu);
    }
    return { bis: ruheIso, grund: 'Funkstille-Test', versuche: (lies() ?? speicher)?.versuche ?? 1 };
  }
  const s = lies() ?? speicher;
  if (!s?.bis) return null;
  const bis = Date.parse(s.bis);
  if (!Number.isFinite(bis)) return null;
  if (jetzt < bis) return { bis: s.bis, grund: s.grund ?? 'Epic lehnt ab', versuche: s.versuche ?? 1 };
  // Auf GitHub probiert nur der eine Vorgang mit EPIC_PROBE=ja - die anderen warten auf seine Freigabe am Release.
  if (fern && process.env.EPIC_PROBE !== 'ja') return { bis: new Date(jetzt + 15 * 60_000).toISOString(), grund: `${s.grund ?? 'Epic lehnt ab'}, Probe steht aus`, versuche: s.versuche ?? 1 };
  // Wartezeit um: einen Probeversuch zulassen und die Sperre fuer alle anderen um zwei Minuten verlaengern, bis er Ergebnis meldet.
  if (jetzt < versuchBis) return { bis: new Date(versuchBis).toISOString(), grund: s.grund ?? 'Epic lehnt ab', versuche: s.versuche ?? 1 };
  versuchBis = jetzt + 120_000;
  const neu = { ...s, bis: new Date(versuchBis).toISOString(), probe: new Date(jetzt).toISOString() };
  speicher = neu; schreib(neu);
  return null;
}

/**
 * Epic hat eine Anmeldung abgelehnt (403/429). retryAfter: Epics Kopfzeile Retry-After (Sekunden oder Datum), falls vorhanden.
 * @param {number} status @param {string} art @param {string | null | undefined} [retryAfter] @param {number} [jetzt]
 */
export function epicAbgelehnt(status, art, retryAfter = null, jetzt = Date.now()) {
  const ra = /^\d+$/.test(retryAfter || '') ? Number(retryAfter) * 1000 : Date.parse(retryAfter || '') - jetzt;
  const retryAfterMs = Number.isFinite(ra) && ra > 0 ? Math.min(ra, 24 * 3600_000) : 0;
  const alt = lies() ?? speicher;
  const versuche = Math.min((alt?.versuche ?? 0) + 1, 99);
  const warte = Math.max(STUFEN_MIN[Math.min(versuche, STUFEN_MIN.length) - 1] * 60_000, retryAfterMs);
  const neu = {
    bis: new Date(jetzt + warte).toISOString(),
    grund: `HTTP ${status}${art ? ` · ${art}` : ''}`,
    seit: alt?.seit ?? new Date(jetzt).toISOString(),
    zuletzt: new Date(jetzt).toISOString(),
    versuche,
  };
  versuchBis = 0;
  speicher = neu; schreib(neu);
  return neu;
}

/** Eine Anmeldung ging durch: Sperre weg (nur schreiben, wenn eine stand). */
export function epicFrei(jetzt = Date.now()) {
  const alt = lies() ?? speicher;
  versuchBis = 0;
  if (!alt?.bis && !alt?.versuche) return;
  const neu = { frei: new Date(jetzt).toISOString(), vorherSeit: alt?.seit ?? null };
  speicher = null; schreib(neu);
}

/** Ging die letzte Sperre vor hoechstens sechs Stunden zu Ende? Dann langsam wieder anlaufen (weniger Leser zugleich). */
export function kurzNachSperre(jetzt = Date.now()) {
  const s = lies() ?? speicher;
  const frei = Date.parse(s?.frei ?? '');
  return Boolean(s?.vorherSeit) && Number.isFinite(frei) && jetzt - frei < 6 * 3600_000;
}

/** Fuer Meldungen: "bis 11:45 UTC (3. Ablehnung in Folge)". */
export function sperreText(s) {
  return `Epic-Anmeldung pausiert bis ${s.bis.slice(11, 16)} UTC (${s.versuche}. Ablehnung in Folge, ${s.grund})`;
}

/*
 * Das Replay-Paket (fortnite-serverreplay-downloader) holt sein App-Token selbst (src/getAccessToken.js) - an dieser Sperre vorbei, und nach einer
 * Ablehnung ohne jede Pause: jeder Download fragte erneut (12.12.2026 bei der Pruefung aller Dienste gefunden). Hier wird sein getAccessToken durch eine
 * Fassung mit derselben Sperre ersetzt. Muss VOR dem ersten require('fortnite-serverreplay-downloader') im Vorgang laufen - darum rufen alle Stellen,
 * die das Paket laden, das hier zuerst auf. Fehlt die Datei (andere Fassung des Pakets), bleibt es beim Paket.
 * @param {NodeJS.Require} req
 */
export function downloaderAbsichern(req) {
  let pfad;
  try { pfad = req.resolve('fortnite-serverreplay-downloader/src/getAccessToken.js'); } catch { return; }
  const vorhanden = req.cache[pfad];
  if (vorhanden?.exports?.mitSperre) return;
  const original = req(pfad);
  const mitSperre = async (...args) => {
    await gemeinsameSperreLaden();
    const s = epicGesperrt();
    if (s) throw new Error(`Replay-Download: ${sperreText(s)}, kein neuer Abruf`);
    try {
      const r = await original(...args);
      epicFrei();
      return r;
    } catch (e) {
      const status = Number(e?.code);
      const html = typeof e?.response === 'string' && /<html/i.test(e.response);
      if (status === 429 || (status === 403 && (html || !e?.response?.errorCode))) epicAbgelehnt(status, html ? 'HTML' : 'Replay-Paket');
      throw e;
    }
  };
  mitSperre.mitSperre = true;
  const eintrag = req.cache[pfad];
  if (eintrag) eintrag.exports = mitSperre;
}
