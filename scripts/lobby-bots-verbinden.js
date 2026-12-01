// Alle Lobby-Bot-Konten (CompHub1 ... CompHub10) mit EINEM Befehl verbinden - auf dem PC des Betreibers (Windows), einmalig.
//
//   cd $HOME\CompHub-Bots; node lobby-bots-verbinden.js     Bots 1 bis 10, am Ende (Frage j/n) auf den Server und Probe
//   node lobby-bots-verbinden.js --von 3 --bis 5             nur Bots 3, 4, 5
//   node lobby-bots-verbinden.js --neu 4                     Bot 4 neu verbinden (auch wenn er schon in der Datei steht)
//   node lobby-bots-verbinden.js --manuell                   alter Weg: Zeile mit dem "authorizationCode" selbst kopieren und einfuegen
//   node lobby-bots-verbinden.js --chrome                    Chrome Inkognito statt Edge InPrivate
//   node lobby-bots-verbinden.js --ordner pfad / --datei pfad / --server user@host
//
// Arbeitsordner: %USERPROFILE%\CompHub-Bots (wird angelegt). Dort landet lobby-bots.env (geheim, nie ins Repo), und dort darf die Datei
// bots-konten.txt liegen (Zeilen "CompHub3<TAB>anmelde@adresse", "#" = Kommentar): dann steht je Bot die Anmelde-Adresse da und liegt schon in
// der Zwischenablage. Fehlt die Datei, geht alles genauso, nur ohne diesen Hinweis.
//
// Je Bot (Geraetecode-Weg, Standard):
//   1. Ein Geraetecode bei Epic (Switch-Client: client_credentials, dann deviceAuthorization mit prompt=login - erzwingt eine frische
//      Anmeldung, damit nacheinander 10 verschiedene Konten gehen).
//   2. Ein privates Fenster (Edge InPrivate) mit Epics Anmeldeseite geht auf. Der Betreiber meldet sich dort selbst an (Passwort, ggf. der
//      Code aus der E-Mail) und bestaetigt. Nichts kopieren.
//   3. Das Programm fragt bei Epic nach (grant_type=device_code), bis die Anmeldung durch ist, prueft, dass es wirklich CompHubN ist,
//      tauscht den Zugang gegen einen Token des Android-Clients (exchange -> exchange_code; mit DEM Client meldet sich der Lobby-Dienst an,
//      scripts/lobby-dienst.mjs) und legt damit den Geraete-Zugang (deviceAuth) an. Ein alter Zugang desselben Kontos (--neu) wird geloescht.
//   4. Zeile LOBBY_BOT_N=... in lobby-bots.env, beide Sitzungen bei Epic beenden, weiter mit dem naechsten Bot.
// Am Ende (einmal j/n): scp der Datei nach /root auf den Server, per ssh deploy/lobby-bots-installieren.sh (festgelegter Stand, sha256 geprueft)
// - das traegt die Bots in web.env ein, startet nur den Lobby-Dienst neu und macht die Probe zwischen Bot 1 und 2. Dann die Zusammenfassung.
//
// Auf dem Bildschirm steht nie etwas Geheimes (kein Token, kein Code, kein Geraete-Geheimnis), nur z. B. "CompHub3 ✓".
// Nochmal starten ist harmlos: wer schon in der Datei steht, wird uebersprungen. Keine npm-Pakete - laeuft mit blossem "node" (ab 18).

'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');

const ACCOUNT = 'https://account-public-service-prod.ol.epicgames.com';
// Mit diesem Client meldet sich der Lobby-Dienst an (fnbr "fortniteAndroidGameClient") - der Geraete-Zugang entsteht darum mit einem Token
// DIESES Clients. Er kann selbst keinen Geraetecode (Epic: unsupported_grant_type), nimmt aber exchange_code an.
const ANDROID = { id: '3f69e56c7649492c8cc29f1af08a8a12', secret: 'b51ee9cb12234f50a69efa67ef53812e' };
// Der Switch-Client kann den Geraetecode-Weg (deviceAuthorization + grant_type=device_code), aber kein exchange_code.
const SWITCH = { id: '98f7e42c2e3a4f86a74eb43fbb41ed39', secret: '0a2449a2-001a-451e-afec-3e812901c4d7' };
const basic = (c) => 'basic ' + Buffer.from(c.id + ':' + c.secret).toString('base64');
const FORM = { 'Content-Type': 'application/x-www-form-urlencoded' };
// Alter Weg (--manuell): Code im Browser holen und einfuegen.
const CODE_URL = 'https://www.epicgames.com/id/api/redirect?clientId=' + ANDROID.id + '&responseType=code';
const LOGIN_URL = 'https://www.epicgames.com/id/login?redirectUrl=' + encodeURIComponent(CODE_URL);

// Der Server und das Installationsskript - festgelegter Stand und Pruefsumme wie in tools/lobby-bots-einrichten.md (beide zusammen aendern).
const INSTALL_COMMIT = '84918dfa44e72dead309a6c4d50418a4e2d80ce1';
const INSTALL_SHA256 = '1e4d6fedd45d72300d99877ca6d9210f06789362c5445a4a69e2a83101026d2f';
// Der SSH-Schluessel fuer den Server, falls er auf diesem PC liegt (sonst fragt ssh nach dem Passwort).
const SSH_SCHLUESSEL = path.join(os.homedir(), '.ssh', 'comphub_server');
const INSTALL_BEFEHL = 'curl -fsSL -o /root/lobby-bots-installieren.sh https://raw.githubusercontent.com/comphubgg/CompHub/' + INSTALL_COMMIT +
  "/deploy/lobby-bots-installieren.sh && echo '" + INSTALL_SHA256 + "  /root/lobby-bots-installieren.sh' | sha256sum -c && bash /root/lobby-bots-installieren.sh";

const ARG = process.argv.slice(2);
const wert = (n) => { const i = ARG.indexOf(n); return i >= 0 && ARG[i + 1] && !ARG[i + 1].startsWith('--') ? ARG[i + 1] : null; };
const zahl = (n, d) => { const v = parseInt(wert(n), 10); return Number.isFinite(v) ? Math.max(1, Math.min(20, v)) : d; };
const NEU = zahl('--neu', 0);
const VON = NEU && !ARG.includes('--von') ? NEU : zahl('--von', 1);
const BIS = NEU && !ARG.includes('--bis') ? NEU : Math.max(VON, zahl('--bis', 10));
const MANUELL = ARG.includes('--manuell');
const SERVER = wert('--server') || 'root@169.58.181.149';
const ORDNER = path.resolve(wert('--ordner') || path.join(os.homedir(), 'CompHub-Bots'));
const DATEI = path.resolve(wert('--datei') || path.join(ORDNER, 'lobby-bots.env'));
const KONTEN = path.join(ORDNER, 'bots-konten.txt');
const erwartet = (nr) => `CompHub${nr}`;
/** Die Nummer aus dem Anzeigenamen: "CompHub3", "CompHub 3", "CompHub_03" -> 3; sonst 0. */
const nummerAus = (name) => { const m = String(name || '').match(/^comphub[\s._-]*0*(\d{1,2})$/i); return m ? Number(m[1]) : 0; };
const schlafen = (ms) => new Promise((r) => setTimeout(r, ms));
/** Wie schlafen, aber abraeumbar: -> { p, weg } */
const wecker = (ms) => { let t; const p = new Promise((r) => { t = setTimeout(r, ms); }); return { p, weg: () => clearTimeout(t) }; };

const HILFE = `
Lobby-Bots verbinden - alle auf einmal.

  node lobby-bots-verbinden.js              Bots 1 bis 10 (fertige werden uebersprungen), am Ende Frage: auf den Server?
  node lobby-bots-verbinden.js --neu 4      Bot 4 neu verbinden
  node lobby-bots-verbinden.js --von 3 --bis 5
  node lobby-bots-verbinden.js --manuell    alter Weg mit Kopieren und Einfuegen
  node lobby-bots-verbinden.js --chrome     Chrome Inkognito statt Edge InPrivate

Ordner: ${ORDNER}
Anleitung: tools/lobby-bots-einrichten.md im CompHub-Repo.
`;

/* ------------------------------------------------------------ kleine Helfer (fuer Tests austauschbar) */

/** Der Browser als Datei (Edge bzw. Chrome an den ueblichen Orten) - oder null. */
function browserDatei(chrome) {
  const teil = chrome ? ['Google', 'Chrome', 'Application', 'chrome.exe'] : ['Microsoft', 'Edge', 'Application', 'msedge.exe'];
  for (const basis of [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA]) {
    if (!basis) continue;
    const p = path.join(basis, ...teil);
    if (fs.existsSync(p)) return p;
  }
  return null;
}
/** Zaehlt die Fenster: ein Hinweis gilt nur fuer das zuletzt geoeffnete (nie ein spaeter Nachzuegler eines frueheren Bots). */
let fensterZaehler = 0;

const hilfen = {
  fetch: (...a) => fetch(...a),
  /**
   * Privates Fenster mit der Adresse oeffnen. Der Browser laeuft losgeloest (eigene Prozessgruppe, keine geteilten Ausgabe-Kanaele) - sonst
   * meldet sich sein Ende viel spaeter hier zurueck. Der Hinweis "ging nicht auf" kommt nur, wenn der Start wirklich scheitert.
   */
  fensterOeffnen(url) {
    if (process.platform !== 'win32') { console.log('  Im privaten Fenster diese Adresse oeffnen:\n  ' + url + '\n'); return; }
    const nr = ++fensterZaehler;
    let gemeldet = false;
    const hinweis = () => {
      if (gemeldet || nr !== fensterZaehler) return;
      gemeldet = true;
      console.log('\n  Das Fenster ging nicht auf. Selbst ein privates Fenster oeffnen (Strg + Umschalt + N) und diese Adresse:\n  ' + url + '\n');
    };
    const chrome = ARG.includes('--chrome');
    const schalter = chrome ? '--incognito' : '--inprivate';
    const datei = browserDatei(chrome);
    try {
      const kind = datei
        ? cp.spawn(datei, [schalter, url], { detached: true, stdio: 'ignore' })
        // Rueckfall ueber "start" - URL in Anfuehrungszeichen, sonst schneidet cmd.exe sie am & ab.
        : cp.spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"start "" ${chrome ? 'chrome' : 'msedge'} ${schalter} "${url}""`],
          { detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true });
      kind.once('error', hinweis);
      // Nur "start" sagt mit seinem Rueckgabewert, ob es geklappt hat (der Browser selbst endet mit beliebigen Werten).
      if (!datei) kind.once('exit', (code) => { if (code) hinweis(); });
      kind.unref();
    } catch { hinweis(); }
  },
  /** Am Ende eines Bots: spaete Meldungen frueherer Fenster gelten nicht mehr. */
  fensterVergessen() { fensterZaehler += 1; },
  /** Text in die Windows-Zwischenablage. -> true/false */
  inZwischenablage(text) {
    if (process.platform !== 'win32') return false;
    try { return cp.spawnSync('clip', [], { input: text, windowsHide: true }).status === 0; } catch { return false; }
  },
  /** Ein Programm (scp/ssh) im selben Fenster laufen lassen; mitschreiben = Ausgabe zusaetzlich auffangen. -> { code, text } */
  ausfuehren(prog, args, { cwd, mitschreiben } = {}) {
    return new Promise((fertig) => {
      let text = '';
      let kind;
      try { kind = cp.spawn(prog, args, { cwd, stdio: ['inherit', mitschreiben ? 'pipe' : 'inherit', 'inherit'] }); } catch (e) { fertig({ code: -1, text: String(e.message) }); return; }
      if (mitschreiben) kind.stdout.on('data', (d) => { process.stdout.write(d); text += d.toString(); });
      kind.on('error', (e) => fertig({ code: -1, text: String(e.message) }));
      kind.on('close', (code) => fertig({ code, text }));
    });
  },
  /** Gibt es das Programm? */
  gibtEs(prog) {
    try { return cp.spawnSync(prog, ['-V'], { stdio: 'ignore', windowsHide: true }).error == null; } catch { return false; }
  },
};

/** Epic-Aufruf ohne Ausnahme -> { ok, status, body }. Nie den Inhalt ausgeben - darin stehen Token. */
async function epic(url, opts) {
  try {
    const res = await hilfen.fetch(url, opts);
    const text = await res.text();
    let body; try { body = JSON.parse(text); } catch { body = text; }
    return { ok: res.ok, status: res.status, body };
  } catch (e) { return { ok: false, status: 0, body: { errorCode: 'netz', errorMessage: String(e.message) } }; }
}
/** Nur die Fehlerart fuer den Bildschirm (Epics errorCode / errorMessage enthalten keine Geheimnisse). */
const fehler = (r) => (r.status ? 'HTTP ' + r.status + ': ' : '') + String((r.body && (r.body.errorMessage || r.body.errorCode)) || (typeof r.body === 'string' ? r.body : '')).slice(0, 160);
async function req(url, opts) {
  const r = await epic(url, opts);
  if (!r.ok) throw new Error(fehler(r));
  return r.body;
}
async function sitzungBeenden(token) {
  if (token) await epic(ACCOUNT + '/account/api/oauth/sessions/kill/' + token, { method: 'DELETE', headers: { Authorization: 'bearer ' + token } });
}

/* ------------------------------------------------------------ Eingabe (eine Warteschlange, damit Warten und Tippen zusammengehen) */

let rl = null;
const puffer = [];
let warter = null;
let versprechen = null;
let eingabeZu = false;
function eingabeStarten() {
  rl = require('readline').createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY });
  rl.on('line', (z) => { if (warter) { const w = warter; warter = null; versprechen = null; w(z); } else puffer.push(z); });
  rl.on('close', () => { eingabeZu = true; if (warter) { const w = warter; warter = null; versprechen = null; w(null); } });
  rl.on('SIGINT', () => { console.log('\n\nAbgebrochen. Was schon verbunden ist, steht in ' + DATEI + ' - einfach nochmal starten.\n'); process.exit(130); });
}
/** Die naechste Zeile (null = Eingabe zu). Mehrere Aufrufer teilen sich dasselbe Warten - so geht keine Zeile verloren. */
function naechsteZeile() {
  if (puffer.length) return Promise.resolve(puffer.shift());
  if (eingabeZu) return Promise.resolve(null);
  if (!versprechen) versprechen = new Promise((r) => { warter = r; });
  return versprechen;
}
async function frage(text) {
  puffer.length = 0; // vorher versehentlich getipptes Enter zaehlt nicht als Antwort
  process.stdout.write(text);
  const z = await naechsteZeile();
  if (z === null) process.stdout.write('\n');
  return z;
}
function eingabeSchliessen() {
  if (rl) { rl.close(); rl = null; }
  try { process.stdin.pause(); } catch { /* egal */ }
}

/* ------------------------------------------------------------ die Dateien */

/** -> Map nr -> { name, accountId, deviceId, zeile } */
function lesen() {
  const bots = new Map();
  let text = '';
  try { text = fs.readFileSync(DATEI, 'utf8'); } catch { return bots; }
  let name = null;
  for (const z of text.split(/\r?\n/)) {
    const k = z.match(/^#\s*Bot\s+(\d+):\s*(\S+)/);
    if (k) { name = { nr: Number(k[1]), name: k[2] }; continue; }
    const m = z.match(/^LOBBY_BOT_(\d+)=(\{.*\})\s*$/);
    if (!m) continue;
    const nr = Number(m[1]);
    try {
      const j = JSON.parse(m[2]);
      if (!/^[0-9a-f]{32}$/.test(j.accountId) || !j.deviceId || !j.secret) continue;
      bots.set(nr, { name: name && name.nr === nr ? name.name : erwartet(nr), accountId: j.accountId, deviceId: j.deviceId, zeile: z.trim() });
    } catch { /* kaputte Zeile: wird neu geholt */ }
  }
  return bots;
}

function schreiben(bots) {
  const zeilen = [
    '# Lobby-Bots fuer den Server (GEHEIM wie Passwoerter - nie teilen, nie ins Repo).',
    '# Erzeugt von scripts/lobby-bots-verbinden.js. Auf den Server: siehe tools/lobby-bots-einrichten.md.',
  ];
  for (const nr of [...bots.keys()].sort((a, b) => a - b)) zeilen.push(`# Bot ${nr}: ${bots.get(nr).name}`, bots.get(nr).zeile);
  fs.mkdirSync(path.dirname(DATEI), { recursive: true });
  fs.writeFileSync(DATEI + '.neu', zeilen.join('\n') + '\n', { mode: 0o600 });
  fs.renameSync(DATEI + '.neu', DATEI);
}

/** Die freiwillige Liste der Anmelde-Adressen: "CompHub3<TAB>adresse" je Zeile, "#" = Kommentar. -> Map nr -> adresse */
function kontenLesen() {
  const konten = new Map();
  let text = '';
  try { text = fs.readFileSync(KONTEN, 'utf8').replace(/^﻿/, ''); } catch { return konten; }
  for (const z of text.split(/\r?\n/)) {
    if (/^\s*(#|$)/.test(z)) continue;
    const m = z.match(/^\s*(\S+(?:[ ]\d{1,2})?)\s+(\S+@\S+)\s*$/);
    const nr = m ? nummerAus(m[1]) : 0;
    if (nr) konten.set(nr, m[2]);
  }
  return konten;
}

/** Konten, die nie ein Lobby-Bot sein duerfen: das des Betreibers und "comphub." (Match-ID-Finder) - falls deren Dateien hier liegen. */
function verboten() {
  const ids = new Set();
  for (const ordner of [path.join(process.cwd(), 'data'), path.join(__dirname, '..', 'data')]) {
    for (const f of ['epic-auth.json', 'epic-auth-bot.json']) {
      try { const j = JSON.parse(fs.readFileSync(path.join(ordner, f), 'utf8')); if (j.accountId) ids.add(String(j.accountId).toLowerCase()); } catch { /* fehlt */ }
    }
  }
  return ids;
}

/* ------------------------------------------------------------ Epic: der Geraetecode-Weg */

let clientToken = null;
/** Token des Switch-Clients ohne Benutzer (client_credentials) - nur, um Geraetecodes anzufordern. Haelt 4 h, wird nach 3 h erneuert. */
async function switchClientToken() {
  if (clientToken && clientToken.bis > Date.now()) return clientToken.token;
  const t = await req(ACCOUNT + '/account/api/oauth/token', { method: 'POST', headers: { Authorization: basic(SWITCH), ...FORM }, body: new URLSearchParams({ grant_type: 'client_credentials' }) });
  clientToken = { token: t.access_token, bis: Date.now() + 3 * 3600 * 1000 };
  return clientToken.token;
}

/**
 * Ein Geraetecode, das private Fenster dazu, und warten, bis der Betreiber sich angemeldet hat.
 * -> Switch-Token des angemeldeten Kontos | 'weiter' (ueberspringen) | null (abgelaufen/abgelehnt - nochmal)
 */
async function geraetecodeAnmeldung() {
  const cc = await switchClientToken();
  const da = await req(ACCOUNT + '/account/api/oauth/deviceAuthorization', { method: 'POST', headers: { Authorization: 'bearer ' + cc, ...FORM }, body: new URLSearchParams({ prompt: 'login' }) });
  const url = da.verification_uri_complete || (da.verification_uri + '?userCode=' + encodeURIComponent(da.user_code));
  const verwerfen = () => epic(ACCOUNT + '/account/api/oauth/deviceAuthorization/' + encodeURIComponent(da.user_code), { method: 'DELETE', headers: { Authorization: 'bearer ' + cc } });
  hilfen.fensterOeffnen(url);
  console.log('  Ich warte, bis du angemeldet bist und bestaetigt hast ...');
  console.log('  (Fenster weg? Enter = nochmal oeffnen.   x und Enter = diesen Bot ueberspringen.)');
  const ende = Date.now() + Math.max(60, Number(da.expires_in) || 600) * 1000;
  // Epic: hoechstens ein Nachfragen je "interval" Sekunden (sonst slow_down).
  let abstand = (Math.max(5, Number(da.interval) || 10) + 1) * 1000;
  let zeileP = naechsteZeile().then((t) => ({ t }));
  let stumm = false;
  while (Date.now() < ende) {
    const w = wecker(abstand);
    const z = await Promise.race([w.p.then(() => null), stumm ? new Promise(() => {}) : zeileP]);
    w.weg();
    if (z) {
      if (z.t === null) { stumm = true; continue; } // keine Tastatur (z. B. umgeleitet): nur noch warten
      zeileP = naechsteZeile().then((t) => ({ t }));
      if (/^\s*x/i.test(z.t)) { await verwerfen(); return 'weiter'; }
      hilfen.fensterOeffnen(url);
      console.log('  Fenster nochmal geoeffnet.');
      continue;
    }
    const r = await epic(ACCOUNT + '/account/api/oauth/token', { method: 'POST', headers: { Authorization: basic(SWITCH), ...FORM }, body: new URLSearchParams({ grant_type: 'device_code', device_code: da.device_code }) });
    if (r.ok && r.body && r.body.access_token) return r.body;
    const art = String((r.body && r.body.errorCode) || '');
    if (/authorization_pending$/.test(art) || art === 'netz' || r.status >= 500) continue;
    if (/slow_down$/.test(art)) { abstand += 5000; continue; }
    console.log(`  Epic hat die Anmeldung beendet (${fehler(r)}).`);
    return null;
  }
  await verwerfen();
  console.log('  Die Zeit fuer diese Anmeldung ist um (10 Minuten).');
  return null;
}

/** Switch-Token -> Android-Token desselben Kontos (exchange -> exchange_code). */
async function zuAndroid(switchToken) {
  const ex = await req(ACCOUNT + '/account/api/oauth/exchange', { headers: { Authorization: 'bearer ' + switchToken } });
  return req(ACCOUNT + '/account/api/oauth/token', { method: 'POST', headers: { Authorization: basic(ANDROID), ...FORM }, body: new URLSearchParams({ grant_type: 'exchange_code', exchange_code: ex.code }) });
}

/** Der Anzeigename steht in der Token-Antwort; fehlt er, fragt das Programm das Konto ab. */
async function anzeigename(tok) {
  if (tok.displayName) return tok.displayName;
  const r = await epic(ACCOUNT + '/account/api/public/account/' + tok.account_id, { headers: { Authorization: 'bearer ' + tok.access_token } });
  return (r.ok && r.body && r.body.displayName) || '';
}

/* ------------------------------------------------------------ pruefen und speichern (beide Wege) */

/**
 * Prueft das angemeldete Konto (Name CompHubN, nicht verboten, nicht schon ein anderer Bot), holt den Android-Token und legt den Geraete-Zugang an.
 * holeAndroid: async () => Android-Token. -> gespeicherte Bot-Nummer, oder 0 (nochmal).
 */
async function uebernehmen(nr, konto, holeAndroid, lauf) {
  const { bots, tabu } = lauf;
  const id = String(konto.accountId || '').toLowerCase();
  // Welcher Bot ist das? Erwartet CompHubN; ist es ein anderer CompHubM aus diesem Lauf, der noch fehlt, wird er als M gespeichert.
  let ziel = nr;
  const n = nummerAus(konto.displayName);
  if (n !== nr) {
    if (n >= VON && n <= BIS && (!bots.has(n) || n === NEU)) { ziel = n; console.log(`  Das ist ${konto.displayName}, nicht ${erwartet(nr)} - wird als Bot ${n} gespeichert.`); }
    else { console.log(`  Angemeldet als "${konto.displayName}", erwartet ${erwartet(nr)}. ALLE privaten Fenster schliessen, dann nochmal mit ${erwartet(nr)}.`); return 0; }
  }
  if (tabu.has(id)) { console.log('  Das ist dein eigenes Konto oder "comphub." - nie als Lobby-Bot. Nochmal mit dem Bot-Konto.'); return 0; }
  const doppelt = [...bots.entries()].find(([b, x]) => b !== ziel && x.accountId === id);
  if (doppelt) { console.log(`  Dieses Konto ist schon Bot ${doppelt[0]}. ALLE privaten Fenster schliessen, dann nochmal mit ${erwartet(nr)}.`); return 0; }
  let an = null;
  try {
    an = await holeAndroid();
    if (String(an.account_id || '').toLowerCase() !== id) throw new Error('anderes Konto nach dem Tausch');
    const dev = await req(ACCOUNT + '/account/api/public/account/' + id + '/deviceAuth', {
      method: 'POST', headers: { Authorization: 'bearer ' + an.access_token, 'Content-Type': 'application/json' }, body: '{}',
    });
    if (!dev || !dev.deviceId || !dev.secret) throw new Error('Epic hat keinen vollstaendigen Geraete-Zugang geliefert');
    // Ein alter Zugang desselben Kontos (--neu) wird bei Epic geloescht.
    const alt = bots.get(ziel);
    if (alt && alt.accountId === id && alt.deviceId && alt.deviceId !== dev.deviceId) {
      await epic(ACCOUNT + '/account/api/public/account/' + id + '/deviceAuth/' + encodeURIComponent(alt.deviceId), { method: 'DELETE', headers: { Authorization: 'bearer ' + an.access_token } });
    }
    bots.set(ziel, {
      name: konto.displayName, accountId: id, deviceId: dev.deviceId,
      zeile: `LOBBY_BOT_${ziel}=` + JSON.stringify({ accountId: String(dev.accountId || id).toLowerCase(), deviceId: dev.deviceId, secret: dev.secret }),
    });
    schreiben(bots);
    lauf.neu += 1;
    console.log(`\n${konto.displayName} ✓`);
    return ziel;
  } catch (e) {
    console.log(`  Geraete-Zugang ging nicht (${String(e.message).slice(0, 160)}). Nochmal.`);
    return 0;
  } finally { if (an) await sitzungBeenden(an.access_token); }
}

/** Ein Bot auf dem Geraetecode-Weg. -> true (verbunden) / false */
async function botGeraetecode(nr, lauf) {
  for (let versuch = 1; versuch <= 3; versuch++) {
    console.log(`\n--- ${erwartet(nr)} ---`);
    const mail = lauf.konten.get(nr);
    if (mail) {
      console.log(`  Melde dich an mit: ${mail}`);
      if (hilfen.inZwischenablage(mail)) console.log('  (Die Adresse liegt schon in der Zwischenablage: ins E-Mail-Feld klicken, Strg + V.)');
    }
    console.log('  Gleich geht ein privates Fenster mit Epics Anmeldung auf. Dort Passwort eingeben (und den Code aus der E-Mail, falls Epic');
    console.log('  danach fragt), dann bestaetigen. Mehr nicht - der Rest geht von selbst.');
    let tok;
    try { tok = await geraetecodeAnmeldung(); } catch (e) { console.log(`  Epic antwortet nicht wie erwartet (${String(e.message).slice(0, 160)}).`); tok = null; }
    if (tok === 'weiter') { console.log(`${erwartet(nr)} uebersprungen`); return false; }
    let ziel = 0;
    if (tok) {
      try {
        const konto = { accountId: tok.account_id, displayName: await anzeigename(tok) };
        ziel = await uebernehmen(nr, konto, () => zuAndroid(tok.access_token), lauf);
      } finally { await sitzungBeenden(tok.access_token); }
      if (ziel === nr) { console.log('  Das private Fenster kannst du schliessen.'); return true; }
      // War es ein anderer Bot, fehlt der erwartete noch - gleich nochmal fuer ihn (zaehlt nicht als Fehlversuch).
      if (ziel) { versuch -= 1; console.log('  Das private Fenster schliessen.'); }
    }
    if (versuch >= 3) break;
    const a = await frage(`  Enter = nochmal fuer ${erwartet(nr)},  x und Enter = ueberspringen: `);
    if (a === null || /^\s*x/i.test(a)) { console.log(`${erwartet(nr)} uebersprungen`); return false; }
  }
  console.log(`${erwartet(nr)} nicht verbunden - spaeter einfach nochmal starten.`);
  return false;
}

/** Ein Bot auf dem alten Weg (--manuell): Code aus dem Browserfenster kopieren und einfuegen. */
async function botManuell(nr, lauf) {
  const findeCode = (s) => { const m = String(s || '').match(/[0-9a-f]{32}/i); return m ? m[0] : null; };
  for (let versuch = 1; versuch <= 3; versuch++) {
    console.log(`\n--- ${erwartet(nr)} ---`);
    const mail = lauf.konten.get(nr);
    if (mail) {
      console.log(`  Melde dich an mit: ${mail}`);
      if (hilfen.inZwischenablage(mail)) console.log('  (Die Adresse liegt schon in der Zwischenablage: ins E-Mail-Feld klicken, Strg + V.)');
    }
    console.log('  1. ALLE privaten Fenster schliessen (sonst ist noch der vorige Bot angemeldet).');
    console.log(`  2. Gleich oeffnet sich ein privates Fenster: dort mit ${erwartet(nr)} anmelden.`);
    console.log('  3. Danach steht dort eine Zeile wie {"warning":"...","authorizationCode":"a1b2...",...}.');
    console.log('     Die ganze Zeile kopieren, hier mit Rechtsklick einfuegen, Enter.');
    console.log('     (Steht dort stattdessen eine Epic-Seite: im selben Fenster diese Adresse oeffnen: ' + CODE_URL + ')');
    console.log('     Nur Enter = diesen Bot ueberspringen.\n');
    const los = await frage(`  Enter druecken, um das Fenster fuer ${erwartet(nr)} zu oeffnen ... `);
    if (los === null) return false;
    hilfen.fensterOeffnen(LOGIN_URL);
    const eingabe = await frage('  Zeile hier einfuegen und Enter: ');
    const code = findeCode(eingabe);
    if (!code) { if (!String(eingabe || '').trim()) { console.log(`${erwartet(nr)} uebersprungen`); return false; } console.log('  Darin war kein Code (32 Zeichen aus 0-9 und a-f). Nochmal.'); continue; }
    const r = await epic(ACCOUNT + '/account/api/oauth/token', { method: 'POST', headers: { Authorization: basic(ANDROID), ...FORM }, body: new URLSearchParams({ grant_type: 'authorization_code', code }) });
    if (!r.ok) { console.log(`  Epic nimmt den Code nicht an (${fehler(r)}) - er gilt nur ein paar Minuten und nur einmal. Nochmal.`); continue; }
    const tok = r.body;
    const ziel = await uebernehmen(nr, { accountId: tok.account_id, displayName: await anzeigename(tok) }, async () => tok, lauf);
    if (!ziel) await sitzungBeenden(tok.access_token);
    if (ziel === nr) return true;
    if (ziel) versuch -= 1;
  }
  return false;
}

/* ------------------------------------------------------------ Server: hochladen, eintragen, Probe */

/** -> { ok, eingetragen, angemeldet, gesamt, probe } oder null (nicht gewollt / nicht moeglich) */
async function aufDenServer() {
  const a = await frage(`\nJetzt auf den Server (${SERVER}) hochladen, dort eintragen und die Probe machen? (j/n): `);
  // Ab hier keine Fragen mehr - die Tastatur gehoert jetzt scp/ssh (Server-Passwort).
  eingabeSchliessen();
  hilfen.fensterVergessen();
  if (!/^\s*[jy]/i.test(a || '')) {
    console.log('\nNicht hochgeladen. Spaeter: dasselbe nochmal starten (fertige Bots werden uebersprungen) und dann "j".');
    return null;
  }
  if (!hilfen.gibtEs('scp') || !hilfen.gibtEs('ssh')) {
    console.log('\nscp/ssh fehlt auf diesem PC (Windows: Einstellungen > System > Optionale Features > "OpenSSH-Client" hinzufuegen), dann nochmal starten.');
    return null;
  }
  console.log('\n[1/2] Datei hochladen (scp) ...');
  console.log('      Fragt er nach dem Passwort: Server-Passwort eintippen (man sieht beim Tippen nichts), Enter.');
  console.log('      Fragt er "Are you sure you want to continue connecting": yes eintippen, Enter.');
  // Relativer Name im Ordner der Datei - ein "C:" im Pfad hielte scp sonst fuer einen Rechnernamen.
  const ssho = ['-o', 'ConnectTimeout=20', ...(fs.existsSync(SSH_SCHLUESSEL) ? ['-i', SSH_SCHLUESSEL] : [])];
  const scp = await hilfen.ausfuehren('scp', [...ssho, path.basename(DATEI), `${SERVER}:/root/lobby-bots.env`], { cwd: path.dirname(DATEI) });
  if (scp.code !== 0) {
    console.log(`\n✗ Hochladen ging nicht (scp endete mit ${scp.code}). Von Hand (PowerShell):\n  cd "${path.dirname(DATEI)}"; scp .\\${path.basename(DATEI)} ${SERVER}:/root/lobby-bots.env`);
    return { ok: false };
  }
  console.log('\n[2/2] Auf dem Server eintragen, Lobby-Dienst neu starten, Probe Bot 1 + 2 (1-3 Minuten, ggf. nochmal das Passwort) ...\n');
  const ssh = await hilfen.ausfuehren('ssh', [...ssho, SERVER, INSTALL_BEFEHL], { mitschreiben: true });
  const m = ssh.text.match(/Eingetragen:\s*(\d+)\s+Angemeldet:\s*(\d+)\/(\d+)\s+Probe Bot 1 \+ 2:\s*(\S+)/);
  const ok = ssh.code === 0 && /ERGEBNIS: OK/.test(ssh.text);
  if (!m) {
    console.log(`\n✗ Auf dem Server ging es nicht durch (ssh endete mit ${ssh.code}). Screenshot schicken. Von Hand: tools/lobby-bots-einrichten.md, Schritt 4.`);
    return { ok: false };
  }
  return { ok, eingetragen: Number(m[1]), angemeldet: Number(m[2]), gesamt: Number(m[3]), probe: m[4] };
}

/* ------------------------------------------------------------ Ablauf */

async function main() {
  if (ARG.includes('--hilfe') || ARG.includes('-h') || ARG.includes('--help')) { console.log(HILFE); return 0; }
  fs.mkdirSync(ORDNER, { recursive: true });
  const lauf = { bots: lesen(), tabu: verboten(), konten: kontenLesen(), neu: 0 };
  eingabeStarten();
  console.log(`\n=== Lobby-Bots verbinden: ${erwartet(VON)} bis ${erwartet(BIS)} ===`);
  console.log(`Datei: ${DATEI}`);
  if (lauf.konten.size) console.log(`Anmelde-Adressen: ${lauf.konten.size} aus ${path.basename(KONTEN)}`);

  const offen = [];
  for (let nr = VON; nr <= BIS; nr++) if (!lauf.bots.has(nr) || nr === NEU) offen.push(nr);
  if (offen.length) {
    console.log('');
    if (MANUELL) console.log('Alter Weg (--manuell): je Bot den Code aus dem Fenster kopieren und hier einfuegen.');
    else {
      console.log('So geht es je Bot - von selbst, nacheinander:');
      console.log('  - Ein privates Edge-Fenster mit Epics Anmeldung geht auf.');
      console.log('  - Du meldest dich dort mit dem genannten Bot an (Passwort; schickt Epic einen Code per E-Mail: den auch).');
      console.log('  - Fragt Epic, ob du den Zugriff erlauben willst: bestaetigen.');
      console.log('  - Hier erscheint "CompHubN ✓", und das naechste Fenster kommt.');
      console.log('  Nichts kopieren, nichts einfuegen. Abbrechen: Strg + C (fertige Bots bleiben gespeichert).');
    }
    const los = await frage(`\nEnter druecken zum Starten (${offen.length} Bot${offen.length === 1 ? '' : 's'}) ... `);
    if (los === null && !MANUELL) console.log('');
  }

  for (let nr = VON; nr <= BIS; nr++) {
    if (lauf.bots.has(nr) && nr !== NEU) { console.log(`${lauf.bots.get(nr).name} ✓ (schon verbunden)`); continue; }
    const ok = MANUELL ? await botManuell(nr, lauf) : await botGeraetecode(nr, lauf);
    hilfen.fensterVergessen();
    // Kurz Luft holen, bevor das naechste Fenster aufgeht.
    if (ok && !MANUELL && nr < BIS) { console.log(`  Weiter mit ${erwartet(nr + 1)} ...`); await schlafen(2000); }
  }
  if (clientToken) await sitzungBeenden(clientToken.token);

  const da = [...lauf.bots.keys()].filter((n) => n >= VON && n <= BIS).sort((a, b) => a - b);
  const soll = BIS - VON + 1;
  const fehlen = [];
  for (let n = VON; n <= BIS; n++) if (!lauf.bots.has(n)) fehlen.push(erwartet(n));
  console.log(`\n=== Verbunden: ${da.length}/${soll} in ${path.basename(DATEI)} (${lauf.neu} neu) ===`);
  if (fehlen.length) console.log(`Fehlen noch: ${fehlen.join(', ')} - einfach nochmal starten, die fertigen werden uebersprungen.`);

  let server = null;
  if (lauf.bots.size) server = await aufDenServer();
  eingabeSchliessen();

  console.log('\n=== Zusammenfassung ===');
  console.log(`Verbunden (PC):  ${da.length}/${soll} ${da.length === soll ? '✓' : '✗'}`);
  if (server && server.gesamt != null) {
    console.log(`Server:          ${server.angemeldet}/${server.gesamt} angemeldet ${server.angemeldet === server.gesamt ? '✓' : '✗'}  (eingetragen: ${server.eingetragen})`);
    console.log(`Probe Bot 1 + 2: ${server.probe} ${server.probe === 'ok' ? '✓' : '✗'}`);
  } else if (server) console.log('Server:          ✗ (siehe oben)');
  else console.log('Server:          nicht hochgeladen');
  const allesOk = da.length === soll && server && server.ok;
  console.log(allesOk ? `\nFERTIG: ${da.length}/${soll} ✓\n` : '\nNoch nicht ganz fertig - die Zeilen oben sagen, was fehlt.\n');
  return allesOk ? 0 : 1;
}

module.exports = { main, hilfen, kontenLesen, lesen, nummerAus, INSTALL_BEFEHL, DATEI, KONTEN };

if (require.main === module) {
  main().then((code) => process.exit(code), (e) => { console.error('\nFehler: ' + String(e && e.message).slice(0, 300) + '\n'); process.exit(1); });
}
