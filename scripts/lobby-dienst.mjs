#!/usr/bin/env node
/*
 * Der Lobby-Dienst (Betreiber, 30.11.2026: "wie Yunite fuer Custom Games"): CompHub-Bot-Konten bringen Spieler/Teams mit dem Custom-Matchmaking-Schluessel
 * in eine Party - Freundschaftsanfrage (falls noetig), Party erstellen, Schluessel in die Party-Meta (Default:CustomMatchKey_s), Spieler einladen,
 * Teamchef zum Partyleiter machen, Party verlassen. Danach machen die Spieler "Bereit" und landen in der privaten Lobby.
 *
 * EIGENER Vorgang, NICHT im XMPP-Dienst (scripts/xmpp-dienst.mjs): der Match-ID-Finder darf hiervon nie gestoert werden. Eigenes Image (Dockerfile.lobby,
 * .github/workflows/lobby-image.yml), Compose-Dienst "lobby" (deploy/server-compose.yml), nur im Compose-Netz erreichbar.
 *
 * Epic hat die Partys im Oktober 2026 auf "EOS Party v2" umgestellt (eine EOS-Party unter api.epicgames.dev/epic/party plus eine verknuepfte
 * Fortnite-Lobby im party-service, die die Meta traegt). Das macht fnbr.js ab 5.0 (MIT, github.com/fnbrjs/fnbr.js) - es braucht XMPP UND die
 * EOS-STOMP-Verbindung. Darum nimmt dieser Dienst fnbr statt eines Nachbaus.
 *
 * Anmeldung: Geraete-Zugang (device auth, Android-Client 3f69e56c... - derselbe wie im XMPP-Dienst), NIE die anderen Sitzungen des Kontos beenden
 * (killOtherTokens: false), sonst fiele die Verbindung des XMPP-Dienstes weg, wenn dasselbe Konto genutzt wird.
 *
 * Bot-Konten: LOBBY_BOT_1 ... LOBBY_BOT_20 (je JSON {"accountId","deviceId","secret"}), oder Datei <daten>/lobby-bots.json ([{...}, ...]).
 * Fehlen alle: der Dienst laeuft leer ("kein Bot-Konto eingerichtet") und nimmt keine Auftraege an - Anleitung: tools/lobby-bots-einrichten.md.
 *
 *   node scripts/lobby-dienst.mjs                     Dienst (HTTP auf LOBBY_DIENST_PORT, 3220)
 *   node scripts/lobby-dienst.mjs --probe [--zugang datei.json] [--schluessel KEY]
 *        Ein Bot allein: anmelden, private Party erstellen, Schluessel setzen, bei Epic zuruecklesen, verlassen, abmelden. Beruehrt keinen Spieler.
 *   node scripts/lobby-dienst.mjs --probe-zwei [--schluessel KEY]
 *        Zwei Bot-Konten (LOBBY_BOT_1 = "Team", _2 = Lobby-Bot): der Weg 'beitritt' - Beitrittsanfrage, alle Versuche, den Schluessel OHNE
 *        Befoerderung zu setzen, dann mit Befoerderung (nur EOS / beide), Lesbarkeit fuer ein Mitglied, Rueckgabe, Verlassen. Ergebnistabelle.
 *   node scripts/lobby-dienst.mjs --probe-spieler <Epic-Id> [--schluessel KEY]
 *        Bot 1 gegen einen echten Fortnite-Client (Spieler klickt nach Ansage): was der echte Client beim Beitritt, Befoerdern und Zurueckgeben tut.
 *   node scripts/lobby-dienst.mjs --probe-lauschen <Epic-Id> [--schluessel KEY] [--bot N]
 *        Bot 1 sitzt als Mitglied in der Party eines echten Spielers und schreibt mit, welche Felder dessen Fortnite-Client fuer Custom Key, Modus,
 *        Karte und Team Fill setzt (Lobby-Meta im party-service, EOS-Party roh, Push-Meldungen). Danach, wenn der Spieler den Bot befoerdert:
 *        Schreibversuch mit genau diesen Feldern. Volle Schnappschuesse in <daten>/probe-lauschen-<zeit>.json.
 *   Ausgabe der Proben: jeder Schritt mit HTTP-Status und Dauer. Nie Schluessel/Token; Konto-Ids gekuerzt.
 *   Schliesst eine Probe mit Spieler eine Freundschaft, meldet sie dem Dienst (POST /botfreunde/merken) - der Bot loest sie 2 h nach der Probe
 *   von selbst wieder (lib/lobbyFreunde.mjs). Ist der Dienst nicht erreichbar: <daten>/lobby-botfreunde-eingang.json, der Dienst liest sie spaeter.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { sperreOrt, epicGesperrt, epicAbgelehnt, epicFrei, sperreText } from '../lib/epicSperre.mjs';

const ARG = process.argv.slice(2);
const arg = (n) => { const i = ARG.indexOf(n); return i >= 0 ? ARG[i + 1] : undefined; };
const DATEN = process.env.COMPHUB_DATEN || path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'data');
sperreOrt(DATEN); // gemeinsame Epic-Anmelde-Sperre (lib/epicSperre.mjs, 12.12.2026)
const log = (...t) => console.log(new Date().toISOString(), ...t);
/** Die Probe sammelt ihr Protokoll auch hier - mit --ergebnis <datei> landet es als JSON auf der Platte (der Server laedt es ins Archiv). */
const probeProtokoll = [];
const plog = (zeile) => { probeProtokoll.push(`${new Date().toISOString()} ${zeile}`); log(zeile); };
async function probeEnde(ok) {
  plog(ok ? 'PROBE ERGEBNIS: alles ok' : 'PROBE ERGEBNIS: FEHLER');
  const datei = arg('--ergebnis');
  if (datei) await fs.writeFile(datei, JSON.stringify({ t: new Date().toISOString(), ok, fnbr: FNBR_VERSION, protokoll: probeProtokoll }, null, 1)).catch((e) => log(`Ergebnis nicht geschrieben: ${e.message}`));
  process.exit(ok ? 0 : 1);
}
const kurz = (id) => (id ? `${String(id).slice(0, 6)}..` : '-');
const HEX32 = /^[0-9a-f]{32}$/;
/** Die fnbr-Version im Image (Dockerfile.lobby) - nur fuers Protokoll. */
const FNBR_VERSION = '5.0.2';
/*
 * Party-Chat: Fortnites Chatfilter machte am 01.12.2026 aus "Probe: please promote CompHub1 to party leader" Herzen (das Wort "promote" oder der
 * Bot-Name). Darum kurze Zeilen ohne "promote" und ohne Bot-Namen. --probe-lauschen schickt alle Kandidaten (1-4) in den Party-Chat; der Betreiber
 * meldet, welche lesbar ankommen. Der Dienst nimmt LOBBY_CHAT_BITTE (web.env), sonst den ersten.
 */
const CHAT_KANDIDATEN = ['Please make me party leader', 'Click my name > Make Party Leader', 'Give me lead pls', 'Bitte mach mich zum Partyleiter'];
const CHAT_BITTE = (process.env.LOBBY_CHAT_BITTE || CHAT_KANDIDATEN[0]).trim().slice(0, 60);
/** Die zweite Zeile im Party-Chat: was danach passiert (ebenfalls ohne "promote" und ohne Bot-Namen). Leer = aus. */
const CHAT_DANACH = (process.env.LOBBY_CHAT_DANACH ?? 'Then I set the key, give lead back and leave').trim().slice(0, 80);
async function chatBitte(party) {
  try { await party?.sendMessage?.(CHAT_BITTE); } catch { /* Chat ist nur ein Hinweis */ }
  if (!CHAT_DANACH) return;
  await warte(1200);
  try { await party?.sendMessage?.(CHAT_DANACH); } catch { /* egal */ }
}
/** Die Fortnite-Lobby-Id haengt am Build ("<eos>-<netCL>-default"): den des Spielers nehmen, wenn seine Presence ihn nennt. -> Build oder null. */
function buildVonPresence(c, id) {
  const b = c?.friend?.list?.get(id)?.party?.buildId;
  if (!b || !/^1:3:\d+$/.test(String(b)) || !c.config) return null;
  c.config.partyBuildId = String(b);
  return String(b);
}

/* ------------------------------------------------------------------ Zugaenge */

function zugangPruefen(a) {
  if (!a || typeof a !== 'object') return null;
  const accountId = String(a.accountId ?? a.account_id ?? '').toLowerCase();
  const deviceId = String(a.deviceId ?? a.device_id ?? '');
  const secret = String(a.secret ?? '');
  if (!HEX32.test(accountId) || !deviceId || !secret) return null;
  return { accountId, deviceId, secret };
}

/** Alle Bot-Zugaenge: LOBBY_BOT_1..20 aus der Umgebung, sonst <daten>/lobby-bots.json. */
export async function zugaengeLaden(env = process.env) {
  const raus = [];
  for (let i = 1; i <= 20; i++) {
    const roh = (env[`LOBBY_BOT_${i}`] || '').trim();
    if (!roh) continue;
    try { const z = zugangPruefen(JSON.parse(roh)); if (z) raus.push({ nr: i, ...z }); else log(`LOBBY_BOT_${i}: unvollstaendig (accountId, deviceId, secret)`); } catch { log(`LOBBY_BOT_${i}: kein gueltiges JSON`); }
  }
  if (raus.length) return raus;
  try {
    const l = JSON.parse(await fs.readFile(path.join(DATEN, 'lobby-bots.json'), 'utf8'));
    (Array.isArray(l) ? l : []).forEach((a, i) => { const z = zugangPruefen(a); if (z) raus.push({ nr: i + 1, ...z }); });
  } catch { /* keine Datei */ }
  return raus;
}

/* ------------------------------------------------------------------ fnbr */

let fnbrModul = null;
async function fnbr() {
  if (!fnbrModul) { const m = await import('fnbr'); fnbrModul = m.default ?? m; }
  return fnbrModul;
}

/** Pfad fuers Protokoll: Konto-/Party-Ids gekuerzt, Zugangsschluessel im Pfad (sessions/kill/eg1~...) unkenntlich. */
const pfadOhneGeheimes = (p) => String(p).replace(/eg1~[^/?#\s]+/g, 'eg1~***').replace(/[0-9a-f]{32}/gi, (x) => kurz(x));

/** Ein fnbr-Client fuer einen Bot. protokoll(eintrag) bekommt jede HTTP-Antwort (Methode, Pfad ohne Query, Status, ms) - ohne Kopfzeilen. */
export async function botClient(zugang, { protokoll, maxSize = 4 } = {}) {
  // Nur lokal: eine Attrappe statt Epic (scripts/test/lobby-attrappe.mjs) - liegt nicht im Image.
  if (process.env.LOBBY_ATTRAPPE === '1') { const { attrappe } = await import('./test/lobby-attrappe.mjs'); return { c: attrappe(zugang) }; }
  const { Client, Enums } = await fnbr();
  const c = new Client({
    auth: { deviceAuth: { accountId: zugang.accountId, deviceId: zugang.deviceId, secret: zugang.secret }, killOtherTokens: false, checkEULA: true, authClient: 'fortniteAndroidGameClient' },
    // Keine Party beim Anmelden - die Party macht erst ein Auftrag.
    createParty: false, forceNewParty: false,
    partyConfig: { privacy: Enums.PartyPrivacy.PRIVATE, joinConfirmation: false, maxSize, chatEnabled: false },
    defaultStatus: 'TheCompHub Lobby-Bot',
    fetchFriends: true, handleRatelimits: true, restRetryLimit: 2,
  });
  if (protokoll) {
    c.on('http:response', (_id, cfg, res, ms) => {
      let p = String(cfg?.url ?? '');
      try { const u = new URL(p); p = `${u.host.split('.')[0]}${u.pathname}`; } catch { /* egal */ }
      protokoll({ m: String(cfg?.method ?? 'GET').toUpperCase(), p: pfadOhneGeheimes(p), s: res?.status ?? 0, ms: Math.round(ms ?? 0), code: res?.data?.errorCode ?? null });
    });
    c.on('http:error', (_id, cfg, err) => protokoll({ m: String(cfg?.method ?? 'GET').toUpperCase(), p: pfadOhneGeheimes(String(cfg?.url ?? '').split('?')[0]), s: 0, fehler: fehlerText(err) }));
  }
  return { c, Enums };
}

/** Fehler knapp fuer Protokoll/Status: Epic-Code + Meldung, nie Token. */
export function fehlerText(e) {
  const code = e?.code ?? e?.errorCode ?? '';
  const status = e?.httpStatus ?? e?.response?.status ?? '';
  const msg = String(e?.message ?? e ?? '').replace(/bearer\s+\S+/gi, 'bearer ***').replace(/eg1~\S+/g, 'eg1~***').slice(0, 300);
  return [status && `HTTP ${status}`, code, msg].filter(Boolean).join(' ');
}

/* ------------------------------------------------------------------ Proben */

async function schritt(name, fn) {
  const t0 = Date.now();
  try {
    const r = await fn();
    plog(`PROBE ok   ${name} (${Date.now() - t0} ms)${r !== undefined ? ` -> ${typeof r === 'string' ? r : JSON.stringify(r)}` : ''}`);
    return r;
  } catch (e) {
    plog(`PROBE FEHL ${name} (${Date.now() - t0} ms): ${fehlerText(e)}`);
    throw e;
  }
}

function httpProtokoll(name) {
  return (e) => plog(`HTTP [${name}] ${e.m} ${e.p} -> ${e.s}${e.code ? ` ${e.code}` : ''}${e.fehler ? ` ${e.fehler}` : ''} (${e.ms ?? '-'} ms)`);
}

/**
 * Die Bots der Probe im laufenden Dienst abmelden (HTTP /probe im selben Container) - sonst stoeren sich zwei Anmeldungen desselben Kontos.
 * -> async Funktion, die sie dem Dienst zurueckgibt. Laeuft kein Dienst, gibt es nichts zu tun.
 */
async function dienstPause(nrs) {
  const headers = { 'Content-Type': 'application/json', ...(GEHEIM ? { Authorization: `Bearer ${GEHEIM}` } : {}) };
  const rufen = (an) => fetch(`http://127.0.0.1:${PORT}/probe`, { method: 'POST', headers, body: JSON.stringify({ bots: nrs, an }), signal: AbortSignal.timeout(30_000) });
  const liste = nrs.join(' + ');
  let r;
  try { r = await rufen(true); } catch { plog(`PROBE Dienst: nicht erreichbar - Bot ${liste} ist nur in der Probe angemeldet`); return async () => {}; }
  if (r.status === 409) { const j = await r.json().catch(() => ({})); throw new Error(`Dienst: ${j.fehler ?? 'Bot beschaeftigt'} - gleich nochmal versuchen`); }
  if (!r.ok) { plog(`PROBE Dienst: Pause geht nicht (HTTP ${r.status}) - der Dienst bleibt mit Bot ${liste} angemeldet, das kann die Probe stoeren`); return async () => {}; }
  plog(`PROBE Dienst: Bot ${liste} fuer die Probe im Dienst abgemeldet (kommt danach von selbst zurueck)`);
  await warte(2000);
  return async () => {
    try { await rufen(false); plog(`PROBE Dienst: Bot ${liste} wieder im Dienst`); } catch { plog('PROBE Dienst: Rueckgabe nicht erreicht - der Dienst meldet die Bots nach 15 Minuten von selbst wieder an'); }
  };
}

/*
 * Freundschaften aus Proben mit Spielern (Betreiber, 05.12.2026: CompHub1 blieb nach einer Probe in seiner Freundesliste): dem Dienst melden, damit
 * der Bot sie 2 h nach der Probe wieder loest. neu: die Probe hat die Freundschaft geschlossen (sonst frischt der Dienst nur einen bekannten Eintrag
 * auf). Ohne Dienst: in die Eingangsdatei, die der Dienst beim Start und jede Minute liest.
 */
let probeFreund = null;
async function probeFreundMelden(z, ziel) {
  if (!z?.accountId || !HEX32.test(String(ziel ?? ''))) return;
  const meldung = { konto: z.accountId, epicId: ziel, name: probeFreund?.name ?? '', grund: 'probe', ende: Date.now(), neu: Boolean(probeFreund) };
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/botfreunde/merken`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(GEHEIM ? { Authorization: `Bearer ${GEHEIM}` } : {}) },
      body: JSON.stringify(meldung), signal: AbortSignal.timeout(10_000),
    });
    if (r.ok) { if (meldung.neu) plog('PROBE Freundschaft dem Dienst gemeldet - der Bot entfernt dich 2 Stunden nach der Probe von selbst wieder'); return; }
  } catch { /* Dienst nicht erreichbar */ }
  try {
    const datei = path.join(DATEN, 'lobby-botfreunde-eingang.json');
    let liste = [];
    try { liste = JSON.parse(await fs.readFile(datei, 'utf8')); } catch { /* neu */ }
    await fs.writeFile(datei, JSON.stringify([...(Array.isArray(liste) ? liste : []), meldung].slice(-500)));
    plog('PROBE Freundschaft vorgemerkt (Dienst nicht erreichbar) - der Dienst entfernt sie spaeter von selbst');
  } catch (e) { plog(`PROBE Freundschaft nicht vorgemerkt: ${e.message}`); }
}

async function lobbyMeta(c, party) {
  const roh = await c.getRawFortniteParty(party.id);
  return {
    lobbyId: kurz(roh?.id), mitglieder: (roh?.members ?? []).map((m) => `${kurz(m.account_id)}${m.role === 'CAPTAIN' ? '*' : ''}`),
    customKey: roh?.meta?.['Default:CustomMatchKey_s'] ?? null, privacy: (() => { try { return JSON.parse(roh?.meta?.['Default:PrivacySettings_j'] ?? '{}')?.PrivacySettings?.partyType ?? null; } catch { return null; } })(),
    revision: roh?.revision ?? null,
  };
}

async function probeEins() {
  const datei = arg('--zugang');
  let z = null;
  if (datei) z = zugangPruefen(JSON.parse(await fs.readFile(datei, 'utf8')));
  else z = (await zugaengeLaden())[0] ?? null;
  if (!z) { plog('PROBE: kein Bot-Zugang (--zugang datei.json oder LOBBY_BOT_1)'); await probeEnde(false); }
  const KEY = arg('--schluessel') || `chprobe${crypto.randomInt(1000, 9999)}`;
  plog(`PROBE eins: Bot ${kurz(z.accountId)}, Testschluessel "${KEY}"`);
  const { c } = await botClient(z, { protokoll: httpProtokoll('bot') });
  let ok = true;
  let zurueck = async () => {};
  try {
    if (z.nr) zurueck = await dienstPause([z.nr]);
    await schritt('anmelden (device auth, XMPP + STOMP, ohne andere Sitzungen zu beenden)', async () => {
      await c.login();
      return { konto: kurz(c.user.self.id), name: c.user.self.displayName, xmpp: c.xmpp.isConnected, stomp: c.stomp.isConnected, freunde: c.friend.list.size, partyBuild: c.config.partyBuildId };
    });
    await schritt('alte Party aufraeumen', async () => { if (c.party) { await c.party.leave(false); return 'verlassen'; } return 'keine'; });
    await schritt('private Party erstellen (EOS-Party + Fortnite-Lobby)', async () => {
      await c.createParty({ maxSize: 4 });
      const p = c.party;
      return { eos: kurz(p.eosId), lobby: kurz(p.id), leiter: kurz(p.leader?.id), ichLeiter: !!p.me?.isLeader, groesse: p.size, max: p.maxSize, privat: p.isPrivate };
    });
    await schritt('Schluessel setzen (Default:CustomMatchKey_s)', async () => { await c.party.setCustomMatchmakingKey(KEY); return 'gesetzt'; });
    const m = await schritt('Schluessel bei Epic zuruecklesen (GET party-service /parties/<lobby>)', () => lobbyMeta(c, c.party));
    if (m.customKey !== KEY) { ok = false; plog(`PROBE FEHL Schluessel weicht ab: "${m.customKey}" statt "${KEY}"`); } else plog('PROBE ok   Schluessel stimmt');
    await schritt('EOS-Party lesen (GET epic/party/internal/v2/parties/<eos>)', async () => {
      const e = await c.eosParty.getParty(c.party.eosId);
      return { eos: kurz(e?.id), leiter: kurz(e?.leader_id ?? e?.leaderId), mitglieder: (e?.members ?? []).length, joinability: e?.config?.joinability ?? null, max: e?.config?.max_size ?? null };
    });
    await schritt('Schluessel leeren', async () => { await c.party.setCustomMatchmakingKey(''); const n = await lobbyMeta(c, c.party); return { customKey: n.customKey }; });
    await schritt('Party verlassen', async () => { await c.party.leave(false); const s = await c.eosParty.getUserState(); return { party: c.party ? 'noch da' : 'keine', eosAktuell: s?.current ? kurz(s.current.id) : null }; });
  } catch (e) { ok = false; plog(`PROBE abgebrochen: ${fehlerText(e) || e?.constructor?.name}`); } finally {
    await schritt('abmelden (nur eigene Sitzungen)', () => c.logout()).catch(() => {});
    await zurueck();
  }
  await probeEnde(ok);
}

function warteAuf(c, ereignis, filter, ms) {
  return new Promise((res, rej) => {
    const t = setTimeout(() => { c.off(ereignis, f); rej(new Error(`${ereignis}: nach ${ms / 1000} s nichts`)); }, ms);
    const f = (x) => { if (!filter || filter(x)) { clearTimeout(t); c.off(ereignis, f); res(x); } };
    c.on(ereignis, f);
  });
}

/** Rohe Abrufe fuer die Probe (an fnbr vorbei, damit Epic selbst antwortet - nicht fnbrs eigene Leiter-Pruefung). */
async function roh(c, methode, url, data, store = 'fortnite') {
  const { Enums } = await fnbr().catch(() => ({ Enums: null }));
  const key = store === 'eos' ? (Enums?.AuthSessionStoreKey?.FortniteEOS ?? 'fortniteEOS') : (Enums?.AuthSessionStoreKey?.Fortnite ?? 'fortnite');
  return c.http.epicgamesRequest({ method: methode, url, ...(data ? { headers: { 'Content-Type': 'application/json' }, data } : {}) }, key);
}
const BR = 'https://party-service-prod.ol.epicgames.com/party/api/v1/Fortnite';
const EOS_PARTY = 'https://api.epicgames.dev/epic/party/internal/v2';

/*
 * --probe-zwei: der Weg 'beitritt' zwischen zwei eigenen Bots. A spielt das Team (macht eine private Party wie ein Spieler), B ist der Lobby-Bot.
 * Ziel (Betreiber, 30.11.2026): so wie Yunite - der Spieler nimmt NUR die Beitrittsanfrage an, keine Befoerderung. Darum probiert B, bevor A ihn
 * befoerdert, jeden Weg, den die Schnittstellen hergeben, den Schluessel als einfaches Mitglied zu setzen; jeder Versuch steht mit Epics Antwort
 * in der Tabelle. Danach der Weg mit Befoerderung: wer sieht den Schluessel, bleibt er beim Zurueckgeben und nach dem Gehen?
 * Grenze: A ist ein fnbr-Bot, kein echtes Fortnite. Was ein echter Fortnite-Client tut (z. B. den Schluessel beim Leiterwechsel ueberschreiben),
 * zeigt erst --probe-spieler mit einem echten Spieler.
 */
async function probeZwei() {
  const z = await zugaengeLaden();
  if (z.length < 2) { plog(`PROBE zwei: braucht zwei Bot-Konten (LOBBY_BOT_1 und LOBBY_BOT_2), gefunden ${z.length} - die Bots sind noch nicht verbunden, nichts bewiesen`); await probeEnde(false); }
  const KEY = arg('--schluessel') || `chprobe${crypto.randomInt(1000, 9999)}`;
  const A = await botClient(z[0], { protokoll: httpProtokoll('A') });
  const B = await botClient(z[1], { protokoll: httpProtokoll('B') });
  const a = A.c; const b = B.c;
  const tabelle = [];
  const zeile = (frage, antwort, beleg = '') => { tabelle.push([frage, antwort, beleg]); plog(`PROBE | ${frage} | ${antwort}${beleg ? ` | ${beleg}` : ''}`); };
  /** Einen Versuch ausfuehren: -> 'erlaubt' | 'verboten (<Epic-Code>)' | 'Fehler (...)'. */
  const versuch = async (fn) => { try { await fn(); return 'erlaubt'; } catch (e) { const code = e?.code ?? e?.response?.data?.errorCode ?? ''; return /forbidden|permission|not_leader|PartyPermission/i.test(`${code} ${e?.constructor?.name}`) ? `verboten (${code || e?.constructor?.name})` : `Fehler (${fehlerText(e) || e?.constructor?.name})`; } };
  // c.party kann nach einem Mitgliederwechsel kurz fehlen - dann null statt TypeError (der sonst die ganze Probe ohne Grund abbricht).
  const keyBei = async (c) => (c.party ? (await c.getRawFortniteParty(c.party.id).catch(() => null))?.meta?.['Default:CustomMatchKey_s'] ?? null : null);
  const captain = async (c) => (c.party ? (await c.getRawFortniteParty(c.party.id).catch(() => null))?.members?.find((m) => m.role === 'CAPTAIN')?.account_id ?? null : null);
  let ok = true;
  let zurueck = async () => {};
  try {
    zurueck = await dienstPause([z[0].nr, z[1].nr]);
    await schritt('beide anmelden', async () => { await Promise.all([a.login(), b.login()]); return { A: a.user.self.displayName, B: b.user.self.displayName }; });
    await schritt('Freundschaft A <-> B', async () => {
      if (a.friend.list.has(b.user.self.id)) return 'schon Freunde';
      b.on('friend:request', (p) => { if (p.id === a.user.self.id) p.accept().catch((e) => plog(`B nimmt nicht an: ${fehlerText(e)}`)); });
      const offen = b.friend.pendingList.find((p) => p.id === a.user.self.id && p.direction === 'INCOMING');
      if (offen) await offen.accept(); else await a.friend.add(b.user.self.id);
      await warteAuf(a, 'friend:added', (f) => f.id === b.user.self.id, 30_000);
      return 'neu befreundet';
    });
    for (const c of [a, b]) if (c.party) await c.party.leave(false).catch(() => {});

    // 1. A = "Team": private Party (wie ein Spieler, der mit seinem Team in einer Party sitzt).
    await schritt('A: private Party (als "Team")', async () => { await a.createParty({ maxSize: 4 }); return { lobby: kurz(a.party.id), privat: a.party.isPrivate, build: a.config.partyBuildId }; });

    // 2. B kommt per Beitrittsanfrage hinein; A nimmt an (in Fortnite: Benachrichtigung annehmen = A laedt B ein).
    let anfrageKam = false;
    a.on('party:joinrequest', (r) => { if (r.sender?.id === b.user.self.id) { anfrageKam = true; r.accept().catch((e) => plog(`A nimmt Anfrage nicht an: ${fehlerText(e)}`)); } });
    b.on('party:invite', (inv) => { if (inv.sender?.id === a.user.self.id) inv.accept().catch((e) => plog(`B Einladung: ${fehlerText(e)}`)); });
    const presence = b.friend.list.get(a.user.self.id)?.party;
    zeile('A (privat) in B\'s Presence: Party-Id sichtbar / privat', presence ? `${presence.id ? 'ja' : 'nein'} / ${presence.isPrivate}` : 'keine Presence');
    await schritt('B: Beitrittsanfrage an A, A nimmt an, B tritt bei', async () => {
      const drin = warteAuf(a, 'party:member:joined', (m) => m.id === b.user.self.id, 45_000);
      await b.sendRequestToJoin(a.user.self.id);
      await drin;
      return { groesse: a.party.size, anfrageKamBeiA: anfrageKam };
    });
    zeile('Beitrittsanfrage kommt beim Leiter an (party:joinrequest)', anfrageKam ? 'ja' : 'nein');
    zeile('B in A\'s Party (EOS + Fortnite-Lobby)', a.party?.members?.has(b.user.self.id) && b.party?.id === a.party?.id ? 'ja' : 'nein', `Lobby ${kurz(b.party?.id)}`);
    zeile('Fortnite-Lobby-Captain nach dem Beitritt', (await captain(a)) === a.user.self.id ? 'A (Team)' : kurz(await captain(a)));

    // Emote ohne Besitz: B (besitzt keine Emotes) setzt eins, A liest B's Mitglieds-Meta zurueck.
    for (const eid of [EMOTE_OK, EMOTE_NEIN].filter(Boolean)) {
      const r = await versuch(() => b.party.me.setEmote(eid));
      await warte(1500);
      const raw = await a.getRawFortniteParty(a.party.id).catch(() => null);
      const meta = raw?.members?.find((m) => m.account_id === b.user.self.id)?.meta?.['Default:FrontendEmote_j'] ?? '';
      zeile(`Emote ${eid} ohne Besitz setzen (A liest B's Mitglieds-Meta)`, `${r}; bei A: ${String(meta).includes(eid) ? 'sichtbar' : 'nicht sichtbar'}`);
    }
    await b.party.me.clearEmote?.().catch(() => {});

    // 3. Ohne Befoerderung: alle Wege, als einfaches Mitglied den Schluessel zu setzen. Nach jedem: liest A den Schluessel?
    const ohne = [];
    const pruefe = async (name, fn) => {
      const r = await versuch(fn);
      await warte(1500);
      const k = await keyBei(a);
      const gesetzt = k === KEY;
      ohne.push(gesetzt);
      zeile(`ohne Befoerderung: ${name}`, `${r}; Schluessel danach in der Party: ${gesetzt ? 'JA' : 'nein'}`);
      if (gesetzt) await a.party.setCustomMatchmakingKey('').catch(() => {});
    };
    await pruefe('B PATCH Party-Meta (party-service /parties/<id>)', () => b.party.sendPatch({ 'Default:CustomMatchKey_s': KEY }));
    await pruefe('B PATCH Party-Meta mit A\'s Revision + vollem Config-Block', () => roh(b, 'PATCH', `${BR}/parties/${b.party.id}`, { config: {}, meta: { delete: [], update: { 'Default:CustomMatchKey_s': KEY } }, revision: b.party.revision }));
    await pruefe('B eigene Mitglieds-Meta Default:CustomMatchKey_s', () => b.party.me.sendPatch({ 'Default:CustomMatchKey_s': KEY }));
    await pruefe('B PATCH EOS-Party (attributes)', () => roh(b, 'PATCH', `${EOS_PARTY}/parties/${b.party.eosId}`, { attributes: { CustomMatchKey_s: KEY }, revision: b.party.eosRevision }, 'eos'));
    await pruefe('B befoerdert sich selbst (party-service promote)', () => roh(b, 'POST', `${BR}/parties/${b.party.id}/members/${b.user.self.id}/promote`));
    await pruefe('B befoerdert sich selbst (EOS promote)', () => roh(b, 'POST', `${EOS_PARTY}/parties/${b.party.eosId}/members/${b.user.self.id}/promote`, null, 'eos'));
    zeile('B ist nach den Versuchen Leiter (EOS / Lobby-Captain)', `${b.party?.me?.isLeader ? 'ja' : 'nein'} / ${(await captain(a)) === b.user.self.id ? 'ja' : 'nein'}`);
    const ohneGeht = ohne.some(Boolean);
    zeile('ERGEBNIS ohne Befoerderung', ohneGeht ? 'MOEGLICH (siehe Zeile mit JA)' : 'mit diesen Wegen nicht moeglich - Befoerderung durch den Partyleiter noetig');

    // 4. Mit Befoerderung. Erst nur EOS (wie es ein echter Fortnite-Client laut fnbr-Fork Issue #11 tut) - folgt der Lobby-Captain?
    await schritt('A befoerdert B nur in der EOS-Party', async () => { await a.eosParty.promote(a.party.eosId, b.user.self.id); await warte(4000); return { eosLeiterB: b.party?.me?.isLeader }; });
    zeile('Lobby-Captain folgt einer reinen EOS-Befoerderung', (await captain(a)) === b.user.self.id ? 'ja' : 'nein');
    zeile('B setzt Schluessel nach reiner EOS-Befoerderung', await versuch(() => b.party.sendPatch({ 'Default:CustomMatchKey_s': KEY })));
    if ((await keyBei(a)) !== KEY) {
      // Wie fnbr promote(): beide Befoerderungen. A ist noch Lobby-Captain und darf das.
      zeile('A befoerdert B zusaetzlich im party-service', await versuch(() => roh(a, 'POST', `${BR}/parties/${a.party.id}/members/${b.user.self.id}/promote`)));
      await warte(3000);
      zeile('B setzt Schluessel als Leiter', await versuch(() => b.party.setCustomMatchmakingKey(KEY)));
    }
    await warte(2000);
    const kB = await keyBei(b); const kA = await keyBei(a);
    zeile('Schluessel bei Epic (B liest zurueck)', kB === KEY ? 'stimmt' : `fehlt (${kB === null ? 'null' : 'anders'})`);
    if (kB !== KEY) ok = false;
    zeile('MITGLIED A liest den Schluessel (GET party-service /parties/<id>)', kA === KEY ? 'JA - jedes Party-Mitglied kann ihn lesen' : 'nein');
    zeile('MITGLIED A hat ihn auch ohne Abruf (Meta-Update per XMPP in fnbr a.party.meta)', a.party?.meta?.customMatchmakingKey === KEY ? 'JA' : 'nein');

    // 5. Leiter zurueck an A, Schluessel noch da? Dann B geht - Schluessel noch da?
    await schritt('B gibt den Leiter an A zurueck', async () => { await b.party.promote(a.user.self.id); await warte(3000); return { leiterA: a.party?.me?.isLeader }; });
    zeile('Schluessel nach Rueckgabe des Leiters (A ist fnbr, kein echtes Fortnite)', (await keyBei(a)) === KEY ? 'bleibt' : 'WEG');
    // Die Lobby-Id vorher merken: nach dem Gehen kann a.party kurz fehlen oder eine neue Party sein (fnbr baut sie dann neu auf).
    const lobbyVorher = a.party?.id;
    await schritt('B verlaesst die Party', async () => { await b.party.leave(false); await warte(3000); return 'raus'; });
    for (let i = 0; i < 5 && !a.party; i++) await warte(1000);
    const lage = !a.party ? 'a.party fehlt' : a.party.id === lobbyVorher ? 'A in derselben Lobby' : `A in neuer Lobby ${kurz(a.party.id)}`;
    try {
      const raw = await a.getRawFortniteParty(a.party?.id ?? lobbyVorher);
      const k = raw?.meta?.['Default:CustomMatchKey_s'] ?? null;
      zeile('Schluessel nachdem der Bot gegangen ist', k === KEY ? 'bleibt' : 'WEG', `${lage}, gelesen aus Lobby ${kurz(raw?.id ?? lobbyVorher)}`);
      if (k !== KEY) ok = false;
    } catch (e) {
      zeile('Schluessel nachdem der Bot gegangen ist', `Fehler (${fehlerText(e) || e?.constructor?.name})`, lage);
      ok = false;
    }
    await schritt('A raeumt auf (Schluessel leeren, Party verlassen)', async () => {
      if (!a.party) return 'keine Party mehr';
      await a.party.setCustomMatchmakingKey('').catch(() => {});
      await a.party.leave(false);
      return 'raus';
    });
  } catch (e) { ok = false; plog(`PROBE abgebrochen: ${fehlerText(e) || e?.constructor?.name}`); } finally {
    plog('PROBE TABELLE (Frage | Antwort | Beleg):');
    for (const [f, r, beleg] of tabelle) plog(`PROBE   ${f.padEnd(70)} ${r}${beleg ? `  (${beleg})` : ''}`);
    await Promise.all([a.logout().catch(() => {}), b.logout().catch(() => {})]);
    await zurueck();
  }
  await probeEnde(ok);
}

/*
 * --probe-spieler <Epic-Id>: ein Bot (LOBBY_BOT_1) gegen einen ECHTEN Fortnite-Client (z. B. der Betreiber mit seinem eigenen Konto ALS SPIELER -
 * das Konto wird dabei nie als Bot angemeldet, es ist nur Gegenueber). Nur so laesst sich zeigen, was der echte Client tut:
 *   - kommt die Beitrittsanfrage als Benachrichtigung an, und was muss man klicken?
 *   - uebernimmt der Client des Leiters einen Schluessel aus der Mitglieds-Meta des Bots? (ohne Befoerderung)
 *   - folgt der Lobby-Captain, wenn der Spieler in Fortnite "Promote to Party Leader" drueckt (fnbr-Fork Issue #11: dort nicht)?
 *   - ueberschreibt der Client den Schluessel, wenn er den Leiter zurueckbekommt / der Bot geht?
 * Der Spieler muss mit dem Bot befreundet sein und in Fortnite in einer Party sitzen (allein reicht). Dauer: hoechstens ~4 Minuten.
 */
async function probeSpieler() {
  const ziel = String(arg('--probe-spieler') ?? '').replace(/-/g, '').toLowerCase();
  const alle = await zugaengeLaden();
  // --bot N: ein anderer Bot als LOBBY_BOT_1
  const z = alle.find((x) => x.nr === Number(arg('--bot'))) ?? alle[0];
  if (!z || !HEX32.test(ziel)) { plog('PROBE spieler: braucht LOBBY_BOT_1 und --probe-spieler <32-stellige Epic-Id des Spielers>'); await probeEnde(false); }
  const KEY = arg('--schluessel') || `chprobe${crypto.randomInt(1000, 9999)}`;
  const { c } = await botClient(z, { protokoll: httpProtokoll('bot') });
  const tabelle = [];
  const zeile = (f, r) => { tabelle.push([f, r]); plog(`PROBE | ${f} | ${r}`); };
  const keyJetzt = async () => (await c.getRawFortniteParty(c.party.id).catch(() => null))?.meta?.['Default:CustomMatchKey_s'] ?? null;
  const captain = async () => (await c.getRawFortniteParty(c.party.id).catch(() => null))?.members?.find((m) => m.role === 'CAPTAIN')?.account_id ?? null;
  let ok = true;
  let zurueck = async () => {};
  try {
    zurueck = await dienstPause([z.nr]);
    await schritt('anmelden', async () => { await c.login(); return c.user.self.displayName; });
    const bot = c.user.self.displayName;
    await spielerBeitritt(c, ziel, zeile);
    zeile('Lobby-Captain', (await captain()) === ziel ? 'Spieler' : kurz(await captain()));
    // Ohne Befoerderung
    const r1 = await c.party.sendPatch({ 'Default:CustomMatchKey_s': KEY }).then(() => 'erlaubt', (e) => `verboten (${e?.code ?? e?.constructor?.name})`);
    zeile('ohne Befoerderung: Party-Meta als Mitglied', `${r1}; Schluessel danach: ${(await keyJetzt()) === KEY ? 'JA' : 'nein'}`);
    await c.party.me.sendPatch({ 'Default:CustomMatchKey_s': KEY }).catch(() => {});
    await warte(8000);
    zeile('ohne Befoerderung: uebernimmt der Client des Leiters den Schluessel aus der Mitglieds-Meta?', (await keyJetzt()) === KEY ? 'JA' : 'nein');
    await c.party.me.sendPatch({ 'Default:CustomMatchKey_s': '' }).catch(() => {});
    // Mit Befoerderung
    plog(`PROBE >>> Spieler: ${bot} ist jetzt in deiner Party. In Fortnite ${bot} in der Lobby anwaehlen -> "Zum Partyleiter befoerdern" / "Promote to Party Leader" (90 s)`);
    await chatBitte(c.party);
    const t1 = Date.now();
    while (!c.party?.me?.isLeader && Date.now() - t1 < 90_000) await warte(250);
    zeile('Befoerdert (EOS-Leiter)', c.party?.me?.isLeader ? `ja, nach ${Math.round((Date.now() - t1) / 1000)} s` : 'nein (90 s)');
    if (!c.party?.me?.isLeader) throw new Error('nicht befoerdert');
    await warte(3000);
    zeile('Lobby-Captain folgt der Befoerderung aus Fortnite', (await captain()) === c.user.self.id ? 'ja' : 'NEIN (wie fnbr-Fork Issue #11)');
    const r2 = await c.party.setCustomMatchmakingKey(KEY).then(() => 'gesetzt', (e) => `verboten (${e?.code ?? e?.constructor?.name})`);
    await warte(1500);
    zeile('Schluessel als Leiter setzen', `${r2}; bei Epic: ${(await keyJetzt()) === KEY ? 'stimmt' : 'fehlt'}`);
    if ((await keyJetzt()) !== KEY) ok = false;
    plog(`PROBE >>> Spieler: nichts tun - ${bot} gibt dir den Partyleiter gleich zurueck.`);
    await c.party.promote(ziel);
    await warte(6000);
    zeile('Schluessel 6 s nachdem der echte Client den Leiter zurueckbekam', (await keyJetzt()) === KEY ? 'bleibt' : 'WEG (Client hat ihn ueberschrieben)');
    plog('PROBE >>> Spieler: in Fortnite unter Einstellungen > Spiel nachsehen, ob dort ein Custom-Schluessel steht / im Lobby-Bild angezeigt wird (Screenshot)');
    if ((await keyJetzt()) !== KEY) ok = false;
  } catch (e) { ok = false; plog(`PROBE abgebrochen: ${fehlerText(e)}`); } finally {
    await c.party?.leave(false).catch(() => {});
    plog('PROBE TABELLE (Frage | Antwort):');
    for (const [f, r] of tabelle) plog(`PROBE   ${f.padEnd(80)} ${r}`);
    plog('PROBE >>> Spieler: den Custom-Schluessel in Fortnite wieder leeren (Einstellungen > Spiel), falls er geblieben ist. Dann Screenshot dieser Tabelle schicken.');
    await c.logout().catch(() => {});
    await zurueck();
    await probeFreundMelden(z, ziel);
  }
  await probeEnde(ok);
}

/*
 * Proben mit echtem Spieler: Freundschaft (falls noetig) und Beitritt in seine Party. Ereignisgesteuert: die Beitrittsanfrage geht raus, sobald
 * die Freundschaft steht. Frueher wartete die Probe danach bis zu 15 s auf die Presence des Spielers (Betreiber, 01.12.2026: "dauert zu lange") -
 * die braucht es nur fuer den Build der Lobby-Id, und den nimmt der Bot erst beim Annehmen der Einladung. Wirft, wenn etwas nicht klappt.
 */
async function spielerBeitritt(c, ziel, zeile) {
  const bot = c.user.self.displayName;
  plog('PROBE >>> Spieler: sei in Fortnite in der Lobby (Hauptmenue), am besten allein in deiner Party - du bist dann Partyleiter.');
  let tFreund = Date.now();
  // Noch kein Freund: der Bot schickt selbst die Anfrage (eine Anfrage des Spielers lehnt der laufende Dienst ab, wenn der Spieler nicht zugeteilt ist).
  if (!c.friend.list.has(ziel)) {
    const t = Date.now();
    const angenommen = warteAuf(c, 'friend:added', (f) => f.id === ziel, 180_000).catch(() => null);
    const offen = c.friend.pendingList.find((p) => p.id === ziel);
    if (offen?.direction === 'INCOMING') await schritt('offene Anfrage des Spielers annehmen', async () => { await offen.accept(); return 'angenommen'; });
    else if (!offen) await schritt('Freundschaftsanfrage an den Spieler', async () => { await c.friend.add(ziel); return 'geschickt'; });
    if (!c.friend.list.has(ziel)) {
      plog(`PROBE >>> Spieler: Nimm in Fortnite die Freundschaftsanfrage von ${bot} an (Freunde-Symbol > Anfragen > annehmen) - ich warte 3 Minuten`);
      await angenommen;
    }
    tFreund = Date.now();
    if (c.friend.list.has(ziel)) probeFreund = { name: c.friend.list.get(ziel)?.displayName ?? '' };
    zeile('Spieler ist Freund des Bots', c.friend.list.has(ziel) ? `ja (neu, nach ${Math.round((tFreund - t) / 1000)} s)` : 'nein (3 Minuten)');
    if (!c.friend.list.has(ziel)) {
      // Die offene Anfrage zurueckziehen - sonst bleibt sie beim Spieler liegen.
      await c.friend.remove(ziel).then(() => plog('PROBE offene Freundschaftsanfrage zurueckgezogen'), () => {});
      throw new Error('Freundschaftsanfrage nicht angenommen');
    }
  } else zeile('Spieler ist Freund des Bots', 'ja (schon vorher)');
  if (c.party) await c.party.leave(false).catch(() => {});
  let inv = null;
  const aufEinladung = (i) => { if (i.sender?.id === ziel) inv = i; };
  c.on('party:invite', aufEinladung);
  plog(`PROBE >>> Spieler: gleich kommt in Fortnite die Benachrichtigung "${bot} moechte deiner Party beitreten" - ANNEHMEN (90 s). Das ist NICHT die Freundschaftsanfrage.`);
  // Direkt nach der Freundschaft kennt Epics Party-Dienst sie evtl. noch nicht: bei Fehler nach 1 s noch einmal (hoechstens 5 Versuche).
  for (let i = 1; ; i++) {
    try { await c.sendRequestToJoin(ziel); break; } catch (e) {
      if (i >= 5) throw e;
      plog(`PROBE Beitrittsanfrage Versuch ${i}: ${fehlerText(e) || e?.constructor?.name} - nochmal in 1 s`);
      await warte(1000);
    }
  }
  const t0 = Date.now();
  zeile('Beitrittsanfrage raus', `${((t0 - tFreund) / 1000).toFixed(1)} s nach der Freundschaft`);
  while (!inv && Date.now() - t0 < 90_000) await warte(250);
  c.off('party:invite', aufEinladung);
  zeile('Beitrittsanfrage angenommen (Fortnite schickt Einladung)', inv ? `ja, nach ${Math.round((Date.now() - t0) / 1000)} s` : 'nein (90 s)');
  if (!inv) throw new Error('nicht angenommen');
  const pp = c.friend.list.get(ziel)?.party;
  zeile('Presence des Spielers: Party / privat / Build', pp ? `${pp.id ? 'ja' : 'nein'} / ${pp.isPrivate} / ${pp.buildId ?? '-'}` : 'keine (Build des Bots)');
  buildVonPresence(c, ziel);
  await inv.accept();
  const lobby = await c.getRawFortniteParty(c.party.id);
  const drin = lobby?.members?.some((m) => m.account_id === ziel);
  zeile('Bot in derselben Fortnite-Lobby wie der Spieler', drin ? 'ja' : 'NEIN (Build passt nicht)');
  if (!drin) throw new Error('nicht in der Fortnite-Lobby des Spielers');
}

/* ------------------------------------------------------------------ --probe-lauschen */
/*
 * Frage (01.12.2026): Wo schreibt der aktuelle Fortnite-Client den Custom Key und den Modus hin? Befund mit --probe-spieler: der Bot wird nach
 * "Promote to Party Leader" EOS-Leiter, aber nicht Captain der Fortnite-Lobby im party-service, und dort darf er die Party-Meta nicht schreiben.
 * Vermutung: der Client haelt Key und Modus (auch) in der EOS-Party. Statt zu raten schaut der Bot hier als einfaches Mitglied zu: jede Sekunde
 * Fortnite-Lobby (party-service, roh: Meta, Mitglieder-Meta, Captain) und EOS-Party (roh, alle Felder), dazu jede Push-Meldung (XMPP party-service,
 * STOMP party.v2 und die Presence des Spielers). Der Spieler setzt nach Ansage Key, Karten, Modi, Team Fill; nach jedem Schritt stehen nur die
 * geaenderten Felder da. Zum Schluss (der Spieler befoerdert den Bot) schreibt der Bot den Testschluessel genau in die Felder und im Format, das
 * der echte Client in Schritt 1 geschrieben hat - je Weg Epics Antwort, Rueckleseprobe und die Antwort des Spielers im Party-Chat (ja/nein).
 */
const EOS_PARTY_OEFFENTLICH = 'https://api.epicgames.dev/epic/party/v2';
/** Felder, die sich von selbst aendern (Zeitstempel, Revisionen) - zaehlen nicht als Schritt des Spielers. */
const RAUSCHEN = /(^|[.\]])(revision|updated_at|updatedAt|created_at|joined_at|sent_at|expires_at|timestamp|last_?\w*)$/i;
/** Feldnamen, deren Werte nicht in Ausgabe und Datei gehoeren (Join-Schluessel der Presence, Token). Ausnahme: alles rund um den Match-Key. */
const GEHEIMES_FELD = /(^|[^a-z])(key|token|secret|password|passwort|ticket|signature|auth)([^a-z]|$)/i;
const KEIN_GEHEIMNIS = /match|custom|lobby|playlist|island/i;

/** Tiefe Kopie ohne Geheimes; JSON-Texte werden dafuer aufgeklappt und wieder zugeklappt. */
function ohneGeheimes(x, schutz, tiefe = 0) {
  if (tiefe > 30) return '[zu tief]';
  if (typeof x === 'string') {
    if (/^eg1~|^ey[A-Za-z0-9_-]{20,}\.|bearer\s/i.test(x)) return '***';
    if (/^[[{]/.test(x.trim())) { try { return JSON.stringify(ohneGeheimes(JSON.parse(x), schutz, tiefe + 1)); } catch { /* bleibt Text */ } }
    return x;
  }
  if (Array.isArray(x)) return x.map((e) => ohneGeheimes(e, schutz, tiefe + 1));
  if (x && typeof x === 'object') {
    const r = {};
    for (const [k, v] of Object.entries(x)) r[k] = GEHEIMES_FELD.test(k) && !KEIN_GEHEIMNIS.test(k) && String(v) !== schutz ? '***' : ohneGeheimes(v, schutz, tiefe + 1);
    return r;
  }
  return x;
}

/** Objekt -> { pfad: Wert } (Blaetter). JSON-Texte werden aufgeklappt; Listen-Eintraege mit Konto-Id heissen [Spieler] / [Bot] statt [0]. */
function flach(x, namen, pfad = '', raus = {}, tiefe = 0) {
  if (tiefe > 30) return raus;
  if (typeof x === 'string' && /^[[{]/.test(x.trim())) { try { return flach(JSON.parse(x), namen, pfad, raus, tiefe + 1); } catch { /* bleibt Text */ } }
  if (x === null || typeof x !== 'object') { raus[pfad] = x; return raus; }
  if (Array.isArray(x)) {
    if (!x.length) raus[pfad] = '[]';
    x.forEach((e, i) => {
      const id = e && typeof e === 'object' ? (e.account_id ?? e.accountId ?? e.key ?? e.name ?? e.id ?? null) : null;
      const s = id === null ? String(i) : String(id);
      flach(e, namen, `${pfad}[${namen[s] ?? (HEX32.test(s) ? kurz(s) : s)}]`, raus, tiefe + 1);
    });
    return raus;
  }
  if (!Object.keys(x).length) raus[pfad] = '{}';
  for (const [k, v] of Object.entries(x)) flach(v, namen, pfad ? `${pfad}.${k}` : k, raus, tiefe + 1);
  return raus;
}

/**
 * Partyweite und Spieler-Felder auf Attribut-Ebene (fuer den Schreibversuch - genau der Wert, den der Client schrieb):
 * [{ ort: 'eos' | 'lobby' | 'eosMitglied' | 'lobbyMitglied', feld, name (null = Feld selbst), wert, liste, pfad }]
 */
function attributEbene(roh, ziel) {
  const raus = [];
  const sammeln = (ort, obj, basis) => {
    for (const [f, v] of Object.entries(obj ?? {})) {
      if (f === 'members') continue;
      if (Array.isArray(v)) {
        if (v.length && v.every((e) => e && typeof e === 'object' && ('key' in e || 'name' in e) && !('account_id' in e))) {
          for (const e of v) raus.push({ ort, feld: f, name: String(e.key ?? e.name), wert: e, liste: true, pfad: `${basis}.${f}[${e.key ?? e.name}]` });
        }
      } else if (v && typeof v === 'object') for (const [k, w] of Object.entries(v)) raus.push({ ort, feld: f, name: k, wert: w, pfad: `${basis}.${f}.${k}` });
      else raus.push({ ort, feld: f, name: null, wert: v, pfad: `${basis}.${f}` });
    }
  };
  sammeln('eos', roh?.eos, 'eos');
  sammeln('lobby', roh?.lobby, 'lobby');
  const mE = (roh?.eos?.members ?? []).find((m) => (m?.account_id ?? m?.accountId) === ziel);
  if (mE) sammeln('eosMitglied', mE, 'eos.members[Spieler]');
  const mL = (roh?.lobby?.members ?? []).find((m) => m?.account_id === ziel);
  if (mL) sammeln('lobbyMitglied', mL, 'lobby.members[Spieler]');
  return raus;
}

/** Wert kurz fuers Protokoll: Ids gekuerzt, hoechstens ~50 Zeichen. */
function kurzWert(v) {
  if (v === undefined) return '(fehlt)';
  const s = typeof v === 'string' ? v.replace(/[0-9a-f]{32}/gi, (x) => kurz(x)) : v;
  const t = JSON.stringify(s) ?? String(s);
  return t.length > 52 ? `${t.slice(0, 50)}..` : t;
}

/** Aufbau eines Objekts in einer Zeile: Felder, Unterfelder (hoechstens 10), Listenlaengen. */
function aufbau(o) {
  if (!o || typeof o !== 'object') return String(o);
  return Object.entries(o).map(([k, v]) => {
    if (Array.isArray(v)) return `${k}[${v.length}]${v[0] && typeof v[0] === 'object' ? `{${Object.keys(v[0]).slice(0, 10).join(',')}}` : ''}`;
    if (v && typeof v === 'object') { const ks = Object.keys(v); return `${k}{${ks.slice(0, 10).join(',')}${ks.length > 10 ? `,..+${ks.length - 10}` : ''}}`; }
    return k;
  }).join(', ');
}

async function probeLauschen() {
  const ziel = String(arg('--probe-lauschen') ?? '').replace(/-/g, '').toLowerCase();
  const alle = await zugaengeLaden();
  const z = alle.find((x) => x.nr === Number(arg('--bot'))) ?? alle[0];
  // Testschluessel: Fortnites Dialog nimmt 4-16 Zeichen (Betreiber, 01.12.2026: Wunsch "1573").
  const KEY = String(arg('--schluessel') || '1573').trim();
  if (!z || !HEX32.test(ziel) || !/^[A-Za-z0-9_-]{4,16}$/.test(KEY)) { plog('PROBE lauschen: braucht LOBBY_BOT_1, --probe-lauschen <32-stellige Epic-Id> und einen Schluessel mit 4-16 Zeichen'); await probeEnde(false); }
  // Hoechstdauer ab dem Beitritt (Freundschaft und Beitritt haben eigene Fristen) - die Probe-Pause des Dienstes endet nach 15 Minuten.
  let ENDE = Infinity;
  const zeitUm = () => Date.now() > ENDE;
  // Nur Fehler protokollieren - die Abrufe jede Sekunde wuerden das Protokoll sonst fluten.
  const { c } = await botClient(z, { protokoll: (e) => { if (e.s >= 400 || e.s === 0) httpProtokoll('bot')(e); } });
  const tabelle = [];
  const zeile = (f, r) => { tabelle.push([f, r]); plog(`PROBE | ${f} | ${r}`); };
  const datei = path.join(DATEN, `probe-lauschen-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  const akte = { t: new Date().toISOString(), fnbr: FNBR_VERSION, bot: null, spieler: ziel, schluessel: KEY, basis: {}, schritte: [], verlauf: [], meldungen: [], schreiben: [], tabelle, protokoll: probeProtokoll };
  const sichern = async () => {
    try { await fs.mkdir(DATEN, { recursive: true }); await fs.writeFile(datei, JSON.stringify(akte, null, 1)); } catch (e) { plog(`PROBE Datei nicht geschrieben: ${e.message}`); }
  };
  let ok = true;
  let zurueck = async () => {};
  let lauscht = false;
  let lauf = null;
  let lauscherAn = true;
  try {
    zurueck = await dienstPause([z.nr]);
    await schritt('anmelden', async () => { await c.login(); return c.user.self.displayName; });
    akte.bot = c.user.self.id;
    const namen = { [ziel]: 'Spieler', [c.user.self.id]: 'Bot' };
    const istKey = (v) => v !== undefined && v !== null && String(v).trim().toLowerCase() === KEY.toLowerCase();

    // Push-Meldungen mitschreiben (roh, ohne Geheimes): party-service (XMPP), EOS party.v2 (STOMP), Presence des Spielers, Party-Chat.
    let praesenz = null;
    let chatWarter = null;
    c.on('xmpp:message', (b) => { if (lauscht && /party/i.test(String(b?.type))) akte.meldungen.push({ t: Date.now(), quelle: 'xmpp', typ: b.type, inhalt: ohneGeheimes(b, KEY) }); });
    c.on('stomp:message', (d) => {
      if (!lauscht) return;
      const typ = String(d?.type ?? '');
      if (typ.startsWith('presence.')) {
        if (d?.payload?.accountId !== ziel) return;
        const ns = (d.payload.perNs ?? []).find((e) => e?.productId === 'Fortnite' || e?.ns === c.config?.eosDeploymentId);
        if (ns?.props) praesenz = ns.props;
        akte.meldungen.push({ t: Date.now(), quelle: 'stomp', typ, inhalt: ohneGeheimes(d.payload, KEY) });
      } else if (typ.startsWith('party.')) akte.meldungen.push({ t: Date.now(), quelle: 'stomp', typ, inhalt: ohneGeheimes(d.payload, KEY) });
      else if (typ.startsWith('social.chat')) akte.meldungen.push({ t: Date.now(), quelle: 'stomp', typ });
    });
    c.on('party:member:message', (m) => {
      if (m?.author?.id !== ziel) return;
      const text = String(m.content ?? '').replace(/\s+/g, ' ').slice(0, 60);
      plog(`PROBE Chat vom Spieler: "${text}"`);
      if (chatWarter) chatWarter(text);
    });
    /** Auf ja/nein des Spielers im Party-Chat warten. */
    const chatAntwort = (ms) => new Promise((res) => {
      const uhr = setTimeout(() => { chatWarter = null; res('keine Antwort'); }, ms);
      chatWarter = (text) => {
        const a = /^\s*(j|ja|y|yes)\b/i.test(text) ? 'ja' : /^\s*(n|nein|no)\b/i.test(text) ? 'nein' : null;
        if (a) { clearTimeout(uhr); chatWarter = null; res(a); }
      };
    });

    await spielerBeitritt(c, ziel, zeile);
    lauscht = true;
    ENDE = Date.now() + Number(process.env.LOBBY_LAUSCHEN_MIN || 8) * 60_000;

    // Einmalig: Party-Zustand des Bots bei EOS, und ob man die Fortnite-Lobbys des Spielers lesen darf (vermutlich nicht).
    akte.basis.eosNutzer = await c.eosParty.getUserState().then((r) => ohneGeheimes(r, KEY), (e) => ({ fehler: fehlerText(e) }));
    akte.basis.spielerLobbys = await roh(c, 'GET', `${BR}/user/${ziel}`).then((r) => ohneGeheimes(r, KEY), (e) => ({ fehler: fehlerText(e) }));

    /** Ein Schnappschuss: { t, roh (nur im Speicher, fuer den Schreibversuch), sauber (ohne Geheimes), flach (Pfad -> Wert) }. */
    const bild = async () => {
      const p = c.party;
      if (!p) return null;
      const [l, e] = await Promise.allSettled([c.getRawFortniteParty(p.id), c.eosParty.getParty(p.eosId)]);
      const r = {
        lobby: l.status === 'fulfilled' ? l.value : { fehler: fehlerText(l.reason) },
        eos: e.status === 'fulfilled' ? e.value : { fehler: fehlerText(e.reason) },
        praesenz,
      };
      // fnbr auf dem Stand halten, falls eine STOMP-Meldung verloren ging (Leiterwechsel).
      if (e.status === 'fulfilled' && e.value?.revision > (p.eosRevision ?? 0) && typeof p.updateEOSData === 'function') p.updateEOSData(e.value);
      const sauber = ohneGeheimes(r, KEY);
      return { t: Date.now(), roh: r, sauber, flach: flach(sauber, namen) };
    };
    let jetzt = await bild();
    akte.basis.lobby = jetzt.sauber.lobby;
    akte.basis.eos = jetzt.sauber.eos;
    plog(`PROBE Basis EOS-Party: ${aufbau(jetzt.sauber.eos)}`);
    const mE = (jetzt.sauber.eos?.members ?? []).find((m) => (m?.account_id ?? m?.accountId) === ziel);
    if (mE) plog(`PROBE Basis EOS-Mitglied Spieler: ${aufbau(mE)}`);
    const capt = (b) => (b?.roh?.lobby?.members ?? []).find((m) => m.role === 'CAPTAIN')?.account_id ?? null;
    plog(`PROBE Basis Fortnite-Lobby: ${Object.keys(jetzt.sauber.lobby?.meta ?? {}).length} Meta-Felder, Captain ${namen[capt(jetzt)] ?? kurz(capt(jetzt))}, EOS-Leiter ${namen[jetzt.roh.eos?.party_lead] ?? kurz(jetzt.roh.eos?.party_lead)}, Lobbys des Spielers lesbar: ${akte.basis.spielerLobbys?.fehler ? 'nein' : 'ja'}`);

    // Jede Sekunde ein Schnappschuss; gespeichert wird nur, was sich geaendert hat.
    const rauschen = new Set();
    let letzteAenderung = 0;
    lauf = (async () => {
      while (lauscherAn) {
        const t0 = Date.now();
        try {
          const neu = await bild();
          if (neu) {
            const diff = [];
            for (const k of new Set([...Object.keys(jetzt.flach), ...Object.keys(neu.flach)])) if (jetzt.flach[k] !== neu.flach[k]) diff.push([k, jetzt.flach[k], neu.flach[k]]);
            if (diff.length) {
              akte.verlauf.push({ t: neu.t, aenderungen: diff.map(([k, a, b]) => ({ pfad: k, vorher: a, nachher: b })) });
              if (diff.some(([k]) => !rauschen.has(k) && !RAUSCHEN.test(k))) letzteAenderung = neu.t;
            }
            jetzt = neu;
          }
        } catch (e) { plog(`PROBE Schnappschuss: ${fehlerText(e)}`); }
        await warte(Math.max(200, 1000 - (Date.now() - t0)));
      }
    })();

    // Einmessen: was sich 6 s lang ohne Zutun aendert, ist Rauschen.
    const tE = Date.now();
    await warte(6000);
    for (const v of akte.verlauf) if (v.t >= tE) for (const a of v.aenderungen) rauschen.add(a.pfad);
    if (rauschen.size) plog(`PROBE Rauschen (aendert sich von selbst, zaehlt nicht): ${[...rauschen].slice(0, 6).join(', ')}${rauschen.size > 6 ? ` +${rauschen.size - 6}` : ''}`);

    // Party-Chat: welche Formulierung kommt durch Fortnites Chatfilter?
    for (const [i, t] of CHAT_KANDIDATEN.entries()) { try { await c.party?.sendMessage(`${i + 1}: ${t}`); } catch (e) { plog(`PROBE Chat-Zeile ${i + 1}: ${fehlerText(e)}`); } await warte(1200); }
    plog('PROBE >>> Spieler: Im Party-Chat stehen jetzt 4 Zeilen (1-4). Welche sind lesbar, welche voller Herzen? Screenshot vom Chat machen.');

    /** Ein Schritt des Spielers: Ansage, warten bis er etwas aendert und dann 7 s Ruhe ist (hoechstens 50 s), Aenderungen ausgeben. */
    const lauschSchritt = async (nr, text) => {
      if (zeitUm()) throw new Error('Zeit um');
      const vorher = jetzt;
      const m0 = akte.meldungen.length;
      plog(`PROBE >>> Schritt ${nr}: ${text}`);
      const t0 = Date.now();
      while (Date.now() - t0 < 50_000 && !zeitUm()) {
        if (letzteAenderung > t0 && Date.now() - letzteAenderung >= 7000) break;
        await warte(250);
      }
      const nachher = jetzt;
      const diff = [];
      for (const k of new Set([...Object.keys(vorher.flach), ...Object.keys(nachher.flach)])) {
        if (rauschen.has(k) || RAUSCHEN.test(k)) continue;
        if (vorher.flach[k] !== nachher.flach[k]) diff.push([k, vorher.flach[k], nachher.flach[k]]);
      }
      const meldungen = akte.meldungen.slice(m0);
      const mitKey = meldungen.filter((m) => JSON.stringify(m.inhalt ?? '').includes(`"${KEY}"`) || JSON.stringify(m.inhalt ?? '').includes(`\\"${KEY}\\"`));
      const zaehl = {};
      for (const m of meldungen) { const k = `${m.quelle} ${String(m.typ).split('.').pop()}`; zaehl[k] = (zaehl[k] ?? 0) + 1; }
      const keyIn = Object.entries(nachher.flach).filter(([, v]) => istKey(v)).map(([k]) => k);
      plog(`PROBE   Schritt ${nr}: ${diff.length ? `${diff.length} Felder geaendert` : 'KEINE Aenderung gesehen'} (${Math.round((Date.now() - t0) / 1000)} s)${keyIn.length ? ` | "${KEY}" steht in: ${keyIn.join(', ')}` : ''}`);
      for (const [k, a, b] of diff.slice(0, 30)) plog(`PROBE     ${k}: ${kurzWert(a)} -> ${kurzWert(b)}`);
      if (diff.length > 30) plog(`PROBE     ... und ${diff.length - 30} weitere (Datei)`);
      if (meldungen.length) plog(`PROBE     Meldungen: ${Object.entries(zaehl).map(([k, n]) => `${k} x${n}`).join(', ')}${mitKey.length ? ` | mit "${KEY}": ${[...new Set(mitKey.map((m) => `${m.quelle} ${m.typ}`))].join(', ')}` : ''}`);
      const geaenderteAttribute = attributEbene(nachher.roh, ziel).filter((e) => diff.some(([k]) => k === e.pfad || k.startsWith(`${e.pfad}.`) || k.startsWith(`${e.pfad}[`)));
      akte.schritte.push({
        nr, text, von: vorher.t, bis: nachher.t, aenderungen: diff.map(([k, a, b]) => ({ pfad: k, vorher: a, nachher: b })), keyIn, meldungen: meldungen.length,
        attribute: geaenderteAttribute.map((e) => ({ ...e, wert: ohneGeheimes(e.wert, KEY) })), vorher: vorher.sauber, nachher: nachher.sauber,
      });
      await sichern();
      return { diff, geaenderteAttribute, keyIn };
    };

    const s1 = await lauschSchritt(1, `Setze jetzt in Fortnite den Custom Key ${KEY} (Einstellungen > Spiel > Custom Matchmaking Key) und bestaetige.`);
    await lauschSchritt(2, 'Waehle jetzt Reload: Tournament Settings -> Nitemare Island Solo BR.');
    await lauschSchritt(3, 'Waehle jetzt Reload: Tournament Settings -> Squid Grounds - Duos.');
    await lauschSchritt(4, 'Stell jetzt TEAM FILL um (No fill <-> Fill).');
    await lauschSchritt(5, 'Waehle jetzt Battle Royale: Tournament Settings, Solo.');
    await lauschSchritt(6, 'Waehle jetzt normales Battle Royale (Solo).');
    await lauschSchritt(7, 'Leere jetzt den Custom Key wieder (Einstellungen > Spiel) und bestaetige.');

    /* ---------- Schreibversuch: der Bot als Partyleiter schreibt den Key so, wie der echte Client es in Schritt 1 tat */
    // Was der Client in Schritt 1 schrieb (ohne Rauschen), nach Ort und Feld gruppiert.
    const gruppen = new Map();
    for (const e of s1.geaenderteAttribute) {
      const k = `${e.ort}|${e.feld}|${e.liste ? 'liste' : e.name === null ? 'feld' : 'map'}`;
      if (!gruppen.has(k)) gruppen.set(k, []);
      gruppen.get(k).push(e);
    }
    zeile('Schritt 1: der Client schrieb', s1.geaenderteAttribute.length ? s1.geaenderteAttribute.map((e) => e.pfad).join(', ') : 'nichts Erkennbares');
    if (!s1.geaenderteAttribute.length) {
      // Nichts gesehen: der alte Weg und zwei naheliegende EOS-Formen, damit der Schreibversuch trotzdem etwas zeigt.
      gruppen.set('lobby|meta|map', [{ ort: 'lobby', feld: 'meta', name: 'Default:CustomMatchKey_s', wert: KEY }]);
      gruppen.set('eos|attributes|map', [{ ort: 'eos', feld: 'attributes', name: 'Default:CustomMatchKey_s', wert: KEY }]);
      gruppen.set('eos|meta|map', [{ ort: 'eos', feld: 'meta', name: 'Default:CustomMatchKey_s', wert: KEY }]);
    }
    const eosId = () => c.party?.eosId;
    const eosRev = async () => (await c.eosParty.getParty(eosId()))?.revision;
    /** EOS-PATCH mit frischer Revision; bei stale_revision einmal neu. */
    const eosPatch = async (url, koerper) => {
      for (let i = 0; ; i++) {
        try { return await roh(c, 'PATCH', url, { ...koerper, revision: await eosRev() }, 'eos'); } catch (e) {
          if (i === 0 && /stale_revision/.test(fehlerText(e))) continue;
          throw e;
        }
      }
    };
    const wege = [];
    for (const [k, es] of gruppen) {
      const [ort, feld, art] = k.split('|');
      const map = Object.fromEntries(es.map((e) => [e.name, e.wert]));
      if (ort === 'eos' && art === 'map') {
        wege.push({ name: `EOS intern PATCH {${feld}: {update, delete}}`, es, fn: () => eosPatch(`${EOS_PARTY}/parties/${eosId()}`, { [feld]: { update: map, delete: [] } }) });
        wege.push({ name: `EOS intern PATCH {${feld}: {...}}`, es, fn: () => eosPatch(`${EOS_PARTY}/parties/${eosId()}`, { [feld]: map }) });
        wege.push({ name: `EOS v2/<deployment> PATCH {${feld}: {update, delete}}`, es, fn: () => eosPatch(`${EOS_PARTY_OEFFENTLICH}/${c.config.eosDeploymentId}/parties/${eosId()}`, { [feld]: { update: map, delete: [] } }) });
      } else if (ort === 'eos' && art === 'liste') {
        wege.push({ name: `EOS intern PATCH {${feld}: [Eintraege]}`, es, fn: () => eosPatch(`${EOS_PARTY}/parties/${eosId()}`, { [feld]: es.map((e) => e.wert) }) });
        wege.push({ name: `EOS intern PATCH {${feld}: {update: [Eintraege]}}`, es, fn: () => eosPatch(`${EOS_PARTY}/parties/${eosId()}`, { [feld]: { update: es.map((e) => e.wert), delete: [] } }) });
      } else if (ort === 'eos' && art === 'feld') {
        wege.push({ name: `EOS intern PATCH {${es.map((e) => e.feld).join(', ')}}`, es, fn: () => eosPatch(`${EOS_PARTY}/parties/${eosId()}`, Object.fromEntries(es.map((e) => [e.feld, e.wert]))) });
      } else if (ort === 'eosMitglied' && art === 'map') {
        wege.push({ name: `EOS eigenes Mitglied PATCH {${feld}: {update, delete}}`, es, fn: () => roh(c, 'PATCH', `${EOS_PARTY}/parties/${eosId()}/members/${c.user.self.id}`, { [feld]: { update: map, delete: [] } }, 'eos') });
      } else if (ort === 'lobby' && feld === 'meta') {
        wege.push({ name: 'party-service Party-Meta als EOS-Leiter', es, fn: () => c.party.sendPatch(map) });
        wege.push({ name: 'party-service: Bot macht sich zum Lobby-Captain, dann Party-Meta', es, fn: async () => { await roh(c, 'POST', `${BR}/parties/${c.party.id}/members/${c.user.self.id}/promote`); await warte(1500); await c.party.sendPatch(map); } });
      } else if (ort === 'lobbyMitglied' && feld === 'meta') {
        wege.push({ name: 'party-service eigene Mitglieds-Meta (wie der Spieler sie hatte)', es, fn: () => c.party.me.sendPatch(map) });
      } else zeile(`kein Schreibweg fuer ${ort}.${feld}`, 'uebersprungen');
    }

    plog(`PROBE >>> Schritt 8: Mach den Bot jetzt zum Partyleiter: Bot in der Lobby anwaehlen > "Promote to Party Leader" (60 s). Danach schreibt er den Key ${KEY} auf ${wege.length} Wegen; nach jedem angenommenen Weg fragt er: Steht jetzt ${KEY} in deinem Custom Key? Antworte im Party-Chat mit ja oder nein.`);
    const istLeiter = () => Boolean(c.party?.me?.isLeader) || jetzt?.roh?.eos?.party_lead === c.user.self.id;
    const tL = Date.now();
    const vorBef = jetzt;
    while (!istLeiter() && Date.now() - tL < 60_000 && !zeitUm() && c.party) await warte(250);
    zeile('Befoerdert (EOS-Leiter)', istLeiter() ? `ja, nach ${Math.round((Date.now() - tL) / 1000)} s` : 'nein (60 s) - Schreibversuch entfaellt');
    if (istLeiter()) {
      await warte(3000);
      const nachBef = jetzt;
      const dB = [];
      for (const k of new Set([...Object.keys(vorBef.flach), ...Object.keys(nachBef.flach)])) if (!rauschen.has(k) && !RAUSCHEN.test(k) && vorBef.flach[k] !== nachBef.flach[k]) dB.push([k, vorBef.flach[k], nachBef.flach[k]]);
      plog(`PROBE   Befoerderung: ${dB.length} Felder geaendert`);
      for (const [k, a, b] of dB.slice(0, 15)) plog(`PROBE     ${k}: ${kurzWert(a)} -> ${kurzWert(b)}`);
      zeile('Lobby-Captain nach der Befoerderung', namen[capt(nachBef)] ?? kurz(capt(nachBef)));

      let bestaetigt = null; let letzterAngenommen = null;
      for (const [i, w] of wege.entries()) {
        if (zeitUm() || !c.party) break;
        const t0 = Date.now();
        let antwort;
        try { await w.fn(); antwort = 'angenommen'; } catch (e) { antwort = `abgelehnt (${(fehlerText(e) || e?.constructor?.name || '?').slice(0, 160)})`; }
        await warte(2000);
        const b = await bild();
        const ebene = attributEbene(b?.roh, ziel);
        const steht = w.es.every((e) => { const x = ebene.find((y) => y.ort === e.ort && y.feld === e.feld && y.name === e.name); return x && JSON.stringify(x.wert) === JSON.stringify(e.wert); });
        let spieler = '-';
        if (antwort === 'angenommen') {
          letzterAngenommen = w;
          plog(`PROBE >>> Weg ${i + 1} geschrieben. Steht jetzt ${KEY} in deinem Custom Key? Antworte im Party-Chat mit ja oder nein (25 s).`);
          spieler = await chatAntwort(25_000);
        }
        zeile(`Weg ${i + 1}: ${w.name}`, `${antwort}; bei Epic: ${steht ? 'steht' : 'nicht da'}; Spieler: ${spieler} (${Math.round((Date.now() - t0) / 1000)} s)`);
        akte.schreiben.push({ weg: i + 1, name: w.name, felder: w.es.map((e) => e.pfad ?? `${e.ort}.${e.feld}.${e.name}`), antwort, beiEpic: steht, spieler });
        if (spieler === 'ja') { bestaetigt = w; break; }
      }
      zeile('ERGEBNIS Schreibversuch', bestaetigt ? `Weg "${bestaetigt.name}" - der Spieler sieht ${KEY}` : 'kein Weg vom Spieler bestaetigt');

      // Leiter zurueck an den Spieler: bleibt der Key?
      plog('PROBE >>> Spieler: nichts tun - der Bot gibt dir den Partyleiter zurueck.');
      const geprueft = bestaetigt ?? letzterAngenommen;
      const r = await (capt(jetzt) === c.user.self.id ? c.party.promote(ziel) : c.eosParty.promote(eosId(), ziel)).then(() => 'ok', (e) => `Fehler (${fehlerText(e) || e?.constructor?.name})`);
      zeile('Leiter zurueck an den Spieler', r);
      await warte(6000);
      if (geprueft) {
        const ebene = attributEbene(jetzt?.roh, ziel);
        const bleibt = geprueft.es.every((e) => { const x = ebene.find((y) => y.ort === e.ort && y.feld === e.feld && y.name === e.name); return x && JSON.stringify(x.wert) === JSON.stringify(e.wert); });
        plog(`PROBE >>> Du bist wieder Partyleiter. Steht ${KEY} noch in deinem Custom Key? Antworte im Party-Chat mit ja oder nein (20 s).`);
        const sp = await chatAntwort(20_000);
        zeile('Key nach Rueckgabe des Leiters', `bei Epic: ${bleibt ? 'bleibt' : 'WEG'}; Spieler: ${sp}`);
      }
    }
  } catch (e) { ok = false; plog(`PROBE abgebrochen: ${fehlerText(e) || e?.constructor?.name}`); } finally {
    lauscht = false;
    lauscherAn = false;
    await lauf?.catch(() => {});
    await c.party?.leave(false).catch(() => {});
    plog('PROBE TABELLE (Frage | Antwort):');
    for (const [f, r] of tabelle) plog(`PROBE   ${f.padEnd(70)} ${r}`);
    await sichern();
    plog(`PROBE Datei mit allen Schnappschuessen: ${datei}${DATEN === '/app/data' ? ` (auf dem Server: /opt/comphub/lobby/${path.basename(datei)})` : ''}`);
    plog(`PROBE >>> Spieler: Der Bot ist raus. Steht ${KEY} noch im Custom Key? Dem Koordinator sagen (Screenshot), dann den Key in Fortnite leeren.`);
    await c.logout().catch(() => {});
    await zurueck();
    await probeFreundMelden(z, ziel);
  }
  await probeEnde(ok);
}

/* ================================================================== Dienst */
/*
 * Der Dienst: alle Bot-Konten dauerhaft angemeldet (XMPP + EOS-STOMP - nur so kommen Freundschafts- und Party-Ereignisse an), eine Warteschlange
 * von Auftraegen (lib/lobbyAuftraege.mjs), je Bot hoechstens EIN Auftrag zugleich (ein Konto = eine Party). Ein gesperrter/kaputter Bot gibt seinen
 * Auftrag an einen anderen ab. Auftraege stehen in <daten>/lobby-auftraege.json (ueberleben einen Neustart; offene laufen danach neu an).
 *
 * HTTP (nur im Compose-Netz, http://lobby:3220; ist LOBBY_DIENST_GEHEIM gesetzt, muss "Authorization: Bearer ..." mitkommen):
 *   GET  /status                 -> { aktiv, grund?, bots: [...], warteschlange, auftraege: n }
 *   GET  /auftraege[?ids=a,b]    -> { auftraege: { id: Auftrag ohne Schluessel } }
 *   POST /auftraege { auftraege: [{ id, schluessel, mitglieder: [{ epicId, name }], leiter, titel, modus? ('beitritt' | 'eigen') }] }
 *        -> { ok, angenommen: [ids], fehler: { id: text } }  (ein laufender Auftrag mit derselben id bleibt; ein fertiger/fehlgeschlagener wird ersetzt)
 *   POST /abbrechen { ids }      -> { ok }
 *   POST /vorfreunde { spieler: [{ epicId, name, gruppe, quelle }] }  -> { ok, neu, schon }
 *        Vorab-Freundschaften (lib/lobbyAuftraege.mjs vorfreundeZuteilen): jeder gemeldete Spieler bekommt EINEN Bot (ein Team = eine gruppe =
 *        derselbe Bot, reihum verteilt), und der schickt ihm - verteilt, ein Bot hoechstens alle LOBBY_VORFREUND_ABSTAND_S (30) s, alle Bots
 *        zusammen hoechstens alle LOBBY_VORFREUND_LUECKE_MS (2000) ms, bei Drosselung mit wachsender Pause - eine Freundschaftsanfrage. Am Spieltag
 *        nimmt der Dispatch zuerst diesen Bot. Stand in <daten>/lobby-vorfreunde.json.
 *   POST /vorfreunde/abfrage { ids: [epicId] }  -> { spieler: { epicId: { bot, botName, zustand, grund, geaendert } } }
 *   POST /vorfreunde/entfernen { quelle }  -> { ok, zahl }  "Clean up bot friends" nach dem Event (Freundschaften loesen, Eintraege loeschen)
 *   POST /vorfreunde/erneut { epicId }  -> { ok, fehler?, zustand }  "Send again" des Spielers (lib/lobbyAuftraege.mjs vorfreundErneut)
 *   Freundschaften wieder loesen (lib/lobbyFreunde.mjs, Stand in <daten>/lobby-botfreunde.json):
 *   GET  /botfreunde             -> { termineStand, bots: [{ nr, name, zustand, freunde, liste: [{ epicId, name, grund, quelle, seit, ab, faellig, warum }] }] }
 *   POST /botfreunde/termine { termine: [{ epicId, id, quelle, beginn, ende }] }  die Termine aller Spieler (Seite, alle 10 min; ersetzt die alten)
 *   POST /botfreunde/aktion { bot, epicId, was: 'jetzt' | 'behalten' }  Admin: "Remove now" / "Keep" (nicht mehr verfolgen, nie entfernen)
 *   POST /botfreunde/merken { konto, epicId, name, grund, ende, neu }  Proben melden ihre Freundschaft
 *   Verteilt: ein Bot loest hoechstens alle LOBBY_ENTFERNEN_ABSTAND_S (60) s eine Freundschaft, alle zusammen hoechstens alle
 *   LOBBY_ENTFERNEN_LUECKE_S (15) s, nur freie Bots; drosselt Epic, pausiert der Bot (wie bei den Anfragen).
 * Fristen (Standard je 30 s wie Yunite; ein Auftrag kann eigene mitbringen, fristen { freund, beitritt, leiter } aus dem Admin): LOBBY_FREUND_S auf die
 * Annahme der Freundschaftsanfrage, LOBBY_BEITRITT_S auf den Beitritt (Beitrittsanfrage annehmen bzw. Einladung in die Bot-Party annehmen),
 * LOBBY_LEITER_S auf die Befoerderung zum Partyleiter (Weg 'beitritt'). Abgelaufen -> Zustand 'zeit' ("timed out"), neu ueber Hand/Admin.
 */
const PORT = Number(process.env.LOBBY_DIENST_PORT || 3220);
const HOST = process.env.LOBBY_DIENST_HOST || '0.0.0.0';
const GEHEIM = (process.env.LOBBY_DIENST_GEHEIM || '').trim();
/** Fristen je Schritt (der Auftrag kann eigene mitbringen: fristen { freund, beitritt, leiter } in s, aus dem Admin) - Standard 30 s wie Yunite. */
const FREUND_MS = Number(process.env.LOBBY_FREUND_S || 30) * 1000;
const BEITRITT_MS = Number(process.env.LOBBY_BEITRITT_S || 30) * 1000;
/** Weg 'beitritt': so lange wartet der Bot in der Party des Teams darauf, dass der Partyleiter ihn befoerdert. */
const LEITER_MS = Number(process.env.LOBBY_LEITER_S || 30) * 1000;
/** Die Frist eines Schritts fuer diesen Auftrag in ms. */
const frist = (a, k) => (a.fristen?.[k] ? a.fristen[k] * 1000 : { freund: FREUND_MS, beitritt: BEITRITT_MS, leiter: LEITER_MS }[k]);
/** ... und so lange darauf, dass der Fortnite-Lobby-Captain der Befoerderung folgt (Schluessel schreiben erlaubt). */
const LEITER_BR_MS = Number(process.env.LOBBY_LEITER_BR_S || 20) * 1000;
/** Nach der Rueckgabe des Leiters: so lange warten, dann den Schluessel noch einmal lesen (ueberschreibt ihn der Client des neuen Leiters?). */
const NACHKONTROLLE_MS = Number(process.env.LOBBY_NACHKONTROLLE_MS || 4000);
/*
 * Sichtbares Zeichen in der Lobby (wie Yunite): ein Emote, waehrend der Bot den Schluessel setzt, ein anderes, wenn er ihn NICHT setzt (Fremder/Gesperrter
 * in der Party, Frist abgelaufen). Lobby-Kosmetik ist Mitglieds-Meta (Default:FrontendEmote_j), die der Client selbst schreibt - die Bots besitzen
 * keine Emotes; ob Epic das prueft, zeigt --probe-zwei (A liest B's Meta). Klappt es nicht, laeuft alles ohne Emote weiter. Leer = aus.
 */
const EMOTE_OK = (process.env.LOBBY_EMOTE_OK ?? 'EID_DanceMoves').trim();
const EMOTE_NEIN = (process.env.LOBBY_EMOTE_NEIN ?? 'EID_Facepalm').trim();
async function emote(c, id) {
  if (!id || !c?.party?.me?.setEmote) return false;
  try { await c.party.me.setEmote(id); log(`[bot ${c.user?.self?.displayName ?? '?'}] Emote ${id}`); return true; } catch (e) { log(`Emote ${id}: ${fehlerText(e)}`); return false; }
}
/** Vor der Bitte um Befoerderung den Schluessel als einfaches Mitglied versuchen (LOBBY_OHNE_BEFOERDERN=0 schaltet das ab). */
const OHNE_BEFOERDERN_VERSUCHEN = process.env.LOBBY_OHNE_BEFOERDERN !== '0';
/** Klappt der Beitritt nicht: auf die eigene Party des Bots zurueckfallen (LOBBY_RUECKFALL=0 schaltet das ab). */
const RUECKFALL = process.env.LOBBY_RUECKFALL !== '0';
const AUFTRAEGE_DATEI = path.join(DATEN, 'lobby-auftraege.json');
const VORFREUNDE_DATEI = path.join(DATEN, 'lobby-vorfreunde.json');
const BOTFREUNDE_DATEI = path.join(DATEN, 'lobby-botfreunde.json');
const EINGANG_DATEI = path.join(DATEN, 'lobby-botfreunde-eingang.json');
const ENTF_ABSTAND_MS = Number(process.env.LOBBY_ENTFERNEN_ABSTAND_S || 60) * 1000;
const ENTF_LUECKE_MS = Number(process.env.LOBBY_ENTFERNEN_LUECKE_S || 15) * 1000;
const ENTF_TAKT_MS = Number(process.env.LOBBY_ENTFERNEN_TAKT_MS || 5000);
const VOR_ABSTAND_MS = Number(process.env.LOBBY_VORFREUND_ABSTAND_S || 30) * 1000;
const VOR_LUECKE_MS = Number(process.env.LOBBY_VORFREUND_LUECKE_MS || 2000);
/** Drosselt Epic die Anfragen eines Bots: so lange (verdoppelt sich bei jeder weiteren Drosselung, hoechstens 1 h) schickt er keine. */
const VOR_PAUSE_MS = Number(process.env.LOBBY_VORFREUND_PAUSE_S || 120) * 1000;
/** Zwischen den Anmeldungen der Bots beim Start (schont Epics Anmeldung). */
const ANMELDE_ABSTAND_MS = Number(process.env.LOBBY_ANMELDE_ABSTAND_MS || 3000);
/** Takt der Warteschleifen im Auftrag (prueft nur den eigenen Zustand, kein Abruf bei Epic). */
const TAKT_MS = Number(process.env.LOBBY_TAKT_MS || 250);
const warte = (ms) => new Promise((r) => setTimeout(r, ms));

async function dienst() {
  const L = await import('../lib/lobbyAuftraege.mjs');
  const F = await import('../lib/lobbyFreunde.mjs');
  const zugaenge = await zugaengeLaden();
  /** @type {Map<number, any>} */
  const bots = new Map();
  let auftraege = {};
  try { auftraege = JSON.parse(await fs.readFile(AUFTRAEGE_DATEI, 'utf8')) ?? {}; } catch { /* noch keine */ }
  /** Vorab-Freundschaften: epicId -> Eintrag (lib/lobbyAuftraege.mjs). */
  let vorfreunde = {};
  try { vorfreunde = JSON.parse(await fs.readFile(VORFREUNDE_DATEI, 'utf8')) ?? {}; } catch { /* noch keine */ }
  /** Die Freundschaften, die die Bots fuer Events geschlossen haben (lib/lobbyFreunde.mjs) - je Bot-Konto. */
  let botfreunde = F.leererStand();
  try { botfreunde = F.standPruefen(JSON.parse(await fs.readFile(BOTFREUNDE_DATEI, 'utf8'))); } catch { /* noch keine */ }
  // Nach einem Neustart: was mitten im Lauf war, faengt von vorn an (die Party des alten Laufs ist mit dem Prozess weg).
  for (const a of Object.values(auftraege)) if (L.OFFEN.has(a.zustand) && a.zustand !== 'wartet') { L.setzeZustand(a, 'wartet', 'service restarted'); a.bot = null; }
  /*
   * Der Status der Freunde (Sofort-Analyse der Creator-Sessions, lib/creatorSofort.ts, 30.11.2026): epicId -> { sessionId, seit, zuletzt, playlist, bot }.
   * fnbr meldet ihn als "friend:presence" (EOS-Presence, FriendPresence.sessionId aus SessionIdAttributeKey). Nur im Speicher; POST /praesenz { ids }.
   * Ungeprueft bis zur ersten echten Session mit verbundenen Bots - ohne Bots bleibt die Liste leer.
   */
  const praesenz = new Map();
  const praesenzMerken = (b, p) => {
    const id = String(p?.friend?.id ?? '').toLowerCase();
    if (!HEX32.test(id)) return;
    const sid = String(p?.sessionId ?? '').toLowerCase();
    const neu = HEX32.test(sid) ? sid : null;
    const alt = praesenz.get(id);
    const jetzt = new Date().toISOString();
    if ((alt?.sessionId ?? null) !== neu) log(`[bot ${b.nr}] Presence ${kurz(id)}: Match ${kurz(alt?.sessionId)} -> ${kurz(neu)}${p?.playlist ? ` (${String(p.playlist).slice(0, 40)})` : ''}`);
    praesenz.set(id, { sessionId: neu, seit: neu ? (alt?.sessionId === neu ? alt.seit : jetzt) : null, zuletzt: jetzt, playlist: p?.playlist ? String(p.playlist).slice(0, 60) : null, bot: b.nr });
  };
  let speichernUhr = null;
  const speichern = () => {
    if (speichernUhr) return;
    speichernUhr = setTimeout(async () => {
      speichernUhr = null;
      auftraege = L.aufraeumen(auftraege);
      try { await fs.mkdir(DATEN, { recursive: true }); await fs.writeFile(AUFTRAEGE_DATEI + '.neu', JSON.stringify(auftraege)); await fs.rename(AUFTRAEGE_DATEI + '.neu', AUFTRAEGE_DATEI); } catch (e) { log(`Auftraege nicht gespeichert: ${e.message}`); }
      try { await fs.writeFile(VORFREUNDE_DATEI + '.neu', JSON.stringify(vorfreunde)); await fs.rename(VORFREUNDE_DATEI + '.neu', VORFREUNDE_DATEI); } catch (e) { log(`Vorab-Freundschaften nicht gespeichert: ${e.message}`); }
      try { await fs.writeFile(BOTFREUNDE_DATEI + '.neu', JSON.stringify(botfreunde)); await fs.rename(BOTFREUNDE_DATEI + '.neu', BOTFREUNDE_DATEI); } catch (e) { log(`Bot-Freunde nicht gespeichert: ${e.message}`); }
    }, 1000);
  };
  const zustand = (a, z, grund = null) => { L.setzeZustand(a, z, grund); log(`[auftrag ${a.id}] ${z}${grund ? `: ${grund}` : ''}${a.bot ? ` (Bot ${a.bot})` : ''}`); speichern(); };

  /* ---------------------------------------------- Vorab-Freundschaften */

  const zuteilungsBots = () => [...bots.values()].map((b) => ({
    nr: b.nr, konto: b.zugang.accountId, zustand: b.zustand, name: b.name ?? null, freundeZahl: b.vorVoll ? L.FREUNDE_GRENZE : b.freunde.size,
  }));
  const zuteilen = () => { const n = L.vorfreundeZuteilen(vorfreunde, zuteilungsBots()); if (n) { log(`Vorab-Freundschaften: ${n} Spieler einem Bot zugeteilt`); speichern(); } return n; };
  const vorSetzen = (e, z, grund = null) => { if (L.vorfreundSetzen(e, z, grund)) { log(`[vorfreund ${kurz(e.epicId)}] ${z}${grund ? `: ${grund}` : ''} (Bot ${e.bot})`); speichern(); } };
  /** Nach der Anmeldung eines Bots: seine Zuteilungen mit seiner Freundesliste abgleichen. */
  function vorAbgleich(b) {
    for (const e of Object.values(vorfreunde)) {
      if (e.bot !== b.nr) continue;
      if (b.name) e.botName = b.name;
      if (b.freunde.has(e.epicId)) { vorSetzen(e, 'ja'); freundMerken(b, e.epicId); continue; }
      if (e.zustand === 'ja') { vorSetzen(e, 'wartet', 'not friends any more'); continue; }
      const p = b.c?.friend?.pendingList?.get?.(e.epicId);
      if (p?.direction === 'OUTGOING' && e.zustand === 'wartet') vorSetzen(e, 'anfrage');
      // Der Spieler hat den Bot selbst hinzugefuegt, waehrend der Bot nicht angemeldet war: jetzt annehmen.
      if (p?.direction === 'INCOMING') p.accept().then(() => { b.freunde.add(e.epicId); vorSetzen(e, 'ja'); }).catch((err) => log(`[bot ${b.nr}] Anfrage von ${kurz(e.epicId)}: ${fehlerText(err)}`));
    }
  }
  const offeneAnfragen = (nr) => Object.values(vorfreunde).filter((e) => e.bot === nr && e.zustand === 'anfrage').length;

  async function vorSchicken(b, e) {
    b.vorLaeuft = true;
    const c = b.c;
    try {
      if (b.freunde.has(e.epicId)) { vorSetzen(e, 'ja'); freundMerken(b, e.epicId); return; }
      const offen = c.friend.pendingList.get(e.epicId);
      if (offen?.direction === 'INCOMING') { await offen.accept(); b.freunde.add(e.epicId); vorSetzen(e, 'ja'); freundMerken(b, e.epicId); return; }
      if (offen?.direction === 'OUTGOING') { vorSetzen(e, 'anfrage'); return; }
      await c.friend.add(e.epicId);
      b.vorPausen = 0;
      vorSetzen(e, b.freunde.has(e.epicId) ? 'ja' : 'anfrage');
    } catch (err) {
      const name = err?.constructor?.name ?? '';
      const text = fehlerText(err);
      if (L.botKaputt(text)) {
        log(`[bot ${b.nr}] Vorab-Anfrage: Konto kaputt (${text}) - seine Spieler gehen an andere Bots`);
        b.zustand = 'gesperrt'; b.fehler = text; b.frei = false;
        zuteilen();
        setTimeout(() => { void anmelden(b); }, 30 * 60_000);
        return;
      }
      const r = L.vorfreundFehler(e, name, text);
      if (r.versuche !== undefined) e.versuche = r.versuche;
      if (r.naechster) e.naechster = r.naechster;
      if (r.zustand === 'ja') { b.freunde.add(e.epicId); freundMerken(b, e.epicId); }
      vorSetzen(e, r.zustand, r.grund);
      if (r.botPause) {
        b.vorPausen = (b.vorPausen ?? 0) + 1;
        const ms = Math.min(3_600_000, VOR_PAUSE_MS * 2 ** (b.vorPausen - 1));
        b.vorNaechste = Date.now() + ms;
        log(`[bot ${b.nr}] Epic drosselt Freundschaftsanfragen - ${ms / 1000} s Pause`);
      }
      if (r.botVoll) { b.vorVoll = true; e.bot = null; zuteilen(); }
    } finally { b.vorLaeuft = false; speichern(); }
  }

  // Der Takt: hoechstens eine Anfrage je VOR_LUECKE_MS ueber alle Bots, je Bot hoechstens alle ~VOR_ABSTAND_MS (+-25 %), nur freie Bots
  // (am Spieltag hat der Dispatch Vorrang).
  let vorLuecke = 0;
  setInterval(() => {
    const jetzt = Date.now();
    if (jetzt < vorLuecke) return;
    const reihe = [...bots.values()].filter((b) => b.zustand === 'bereit' && b.frei && !b.vorLaeuft && !b.entfLaeuft && !b.vorVoll && jetzt >= (b.vorNaechste ?? 0))
      .sort((x, y) => (x.vorNaechste ?? 0) - (y.vorNaechste ?? 0) || x.nr - y.nr);
    for (const b of reihe) {
      if (b.freunde.size + offeneAnfragen(b.nr) >= L.FREUNDE_GRENZE) continue;
      const e = L.vorfreundNaechster(vorfreunde, b.nr, jetzt);
      if (!e) continue;
      vorLuecke = jetzt + VOR_LUECKE_MS;
      b.vorNaechste = jetzt + VOR_ABSTAND_MS * (0.75 + Math.random() * 0.5);
      void vorSchicken(b, e);
      return;
    }
  }, Math.min(1000, Math.max(20, VOR_LUECKE_MS)));

  /* ---------------------------------------------- Freundschaften wieder loesen (lib/lobbyFreunde.mjs) */

  const istBotKonto = (id) => zugaenge.some((z) => z.accountId === id);
  const kontoVon = (b) => b.konto ?? b.zugang.accountId;
  const iso = (ms) => (ms ? new Date(ms).toISOString().slice(0, 16).replace('T', ' ') : '-');
  /** Wofuer ist dieser Spieler Freund dieses Bots? Vorab-Freundschaft (zugeteilt) oder ein offener Auftrag des Bots - sonst null (nicht merken). */
  function anlassVon(b, id) {
    const v = vorfreunde[id];
    if (v?.bot === b.nr) return { grund: 'vorfreund', quelle: v.quelle || null, session: v.gruppe, name: v.name };
    const a = Object.values(auftraege).find((x) => x.bot === b.nr && L.OFFEN.has(x.zustand) && x.mitglieder.some((m) => m.epicId === id));
    if (a) return { grund: 'auftrag', quelle: a.titel || 'dispatch', session: a.id, name: a.mitglieder.find((m) => m.epicId === id)?.name };
    return null;
  }
  /** Eine Freundschaft fuer ein Event merken - der Bot loest sie spaeter von selbst (nie andere Bot-Konten, nie ohne Anlass). */
  function freundMerken(b, id, anlass = anlassVon(b, id)) {
    if (!anlass || istBotKonto(id)) return;
    const f = b.c?.friend?.list?.get?.(id);
    const neu = !botfreunde.bots[kontoVon(b)]?.freunde?.[id];
    const seit = f?.createdAt && Number.isFinite(+f.createdAt) ? +f.createdAt : undefined;
    const e = F.botFreundMerken(botfreunde, kontoVon(b), { ...anlass, epicId: id, name: f?.displayName || anlass.name, ...(seit ? { seit } : {}) });
    if (e && neu) log(`[bot ${b.nr}] Freund ${kurz(id)} gemerkt (${e.grund}${e.quelle ? `, ${e.quelle}` : ''}) - wird von selbst wieder entfernt`);
    speichern();
  }
  const termineFrisch = () => Date.now() - (botfreunde.termineStand ?? 0) < F.TERMINE_FRISCH_MS;
  /** Der Plan fuer eine gemerkte Freundschaft dieses Bots (lib/lobbyFreunde.mjs entfernenPlan). */
  function planVon(b, e, jetzt = Date.now()) {
    const zugeteilt = vorfreunde[e.epicId]?.bot === b.nr;
    return F.entfernenPlan(e, F.termineFuer(e, botfreunde.termine[e.epicId], zugeteilt), { jetzt, vorfreund: zugeteilt, termineFrisch: termineFrisch() });
  }
  /**
   * Vorab-Freundschaften ohne Freundschaft (Anfrage offen/noch nicht raus/gescheitert), deren Event vorbei ist: verfallen lassen, damit der Bot
   * niemandem nach seinem Event noch eine Anfrage schickt. Nur mit frischen Terminen der Seite. -> Plan oder null.
   */
  function vorVerfallen(e, jetzt = Date.now()) {
    if (e.zustand === 'ja' || !termineFrisch()) return null;
    const p = F.entfernenPlan({ epicId: e.epicId, seit: e.erstellt, ende: null, session: e.gruppe, naechster: e.entfNaechster ?? 0 }, botfreunde.termine[e.epicId] ?? [], { jetzt });
    return p.faellig ? p : null;
  }
  /** Was dieser Bot als Naechstes loest: { e, plan } (gemerkte Freundschaft) | { v, plan } (offene Anfrage zurueckziehen) | null. */
  function naechsteEntfernung(b, jetzt) {
    let best = null;
    // Wer gerade in einem offenen Auftrag steht (Dispatch laeuft), bleibt - egal was der Plan sagt.
    const imAuftrag = new Set(Object.values(auftraege).filter((a) => L.OFFEN.has(a.zustand)).flatMap((a) => a.mitglieder.map((m) => m.epicId)));
    for (const e of Object.values(botfreunde.bots[kontoVon(b)]?.freunde ?? {})) {
      if (imAuftrag.has(e.epicId)) continue;
      const plan = planVon(b, e, jetzt);
      if (plan.faellig && (!best || plan.ab < best.plan.ab)) best = { e, plan };
    }
    if (best) return best;
    for (const v of Object.values(vorfreunde)) {
      if (v.bot !== b.nr || v.zustand !== 'anfrage') continue;
      const plan = vorVerfallen(v, jetzt);
      if (plan) return { v, plan };
    }
    return null;
  }
  async function entfernen(b, k) {
    b.entfLaeuft = true;
    const c = b.c;
    const id = k.e ? k.e.epicId : k.v.epicId;
    const fertig = (wie) => {
      if (k.e) { F.botFreundVergessen(botfreunde, kontoVon(b), id); log(`[bot ${b.nr}] Freund ${kurz(id)}${k.e.name ? ` (${k.e.name})` : ''} ${wie}: ${k.plan.warum}`); }
      else log(`[bot ${b.nr}] offene Anfrage an ${kurz(id)} ${wie} (Event vorbei): ${k.plan.warum}`);
      if (vorfreunde[id]?.bot === b.nr) delete vorfreunde[id];
      b.freunde.delete(id);
    };
    try {
      if (b.freunde.has(id) || c?.friend?.pendingList?.get?.(id)) {
        b.entfernt.add(id);
        setTimeout(() => b.entfernt.delete(id), 120_000);
        await c.friend.remove(id);
        fertig(k.e ? 'entfernt' : 'zurueckgezogen');
      } else fertig('war schon kein Freund mehr - vergessen');
      b.entfPausen = 0;
    } catch (err) {
      const text = fehlerText(err);
      const ziel = k.e ?? { versuche: k.v.entfVersuche ?? 0 };
      const r = F.entfernenFehler(ziel, err?.constructor?.name ?? '', text);
      if (k.v) { k.v.entfVersuche = ziel.versuche; k.v.entfNaechster = ziel.naechster; }
      if (r.weg) fertig('war schon kein Freund mehr - vergessen');
      else {
        log(`[bot ${b.nr}] Freund ${kurz(id)} entfernen: ${text} - neuer Versuch ab ${iso(r.naechster)}`);
        if (r.pause) {
          b.entfPausen = (b.entfPausen ?? 0) + 1;
          const ms = Math.min(3_600_000, VOR_PAUSE_MS * 2 ** (b.entfPausen - 1));
          b.entfNaechste = Date.now() + ms;
          log(`[bot ${b.nr}] Epic drosselt das Entfernen - ${ms / 1000} s Pause`);
        }
      }
    } finally { b.entfLaeuft = false; speichern(); }
  }
  // Der Takt: hoechstens eine Freundschaft je ENTF_LUECKE_MS ueber alle Bots, je Bot hoechstens alle ~ENTF_ABSTAND_MS (+-25 %), nur freie Bots.
  let entfLuecke = 0;
  setInterval(() => {
    const jetzt = Date.now();
    // Vorab-Freundschaften, deren Anfrage nie rausging (oder scheiterte), verfallen ohne Abruf bei Epic.
    for (const v of Object.values(vorfreunde)) {
      if (v.zustand === 'ja' || v.zustand === 'anfrage') continue;
      const plan = vorVerfallen(v, jetzt);
      if (plan) { log(`[vorfreund ${kurz(v.epicId)}] verfallen (${v.zustand}, Event vorbei): ${plan.warum}`); delete vorfreunde[v.epicId]; speichern(); }
    }
    if (jetzt < entfLuecke) return;
    for (const b of bots.values()) {
      if (b.zustand !== 'bereit' || !b.frei || !b.c || b.vorLaeuft || b.entfLaeuft || jetzt < (b.entfNaechste ?? 0)) continue;
      const k = naechsteEntfernung(b, jetzt);
      if (!k) continue;
      entfLuecke = jetzt + ENTF_LUECKE_MS;
      b.entfNaechste = jetzt + ENTF_ABSTAND_MS * (0.75 + Math.random() * 0.5);
      void entfernen(b, k);
      return;
    }
  }, ENTF_TAKT_MS);

  /** Gemeldete Probe-Freundschaft (HTTP oder Eingangsdatei) uebernehmen. */
  function probeMeldung(m) {
    const konto = String(m?.konto ?? '').toLowerCase();
    const id = String(m?.epicId ?? '').replace(/-/g, '').toLowerCase();
    if (!zugaenge.some((z) => z.accountId === konto) || !HEX32.test(id) || istBotKonto(id)) return false;
    if (!m.neu && !botfreunde.bots[konto]?.freunde?.[id]) return false;
    const e = F.botFreundMerken(botfreunde, konto, { epicId: id, name: m.name, grund: 'probe', quelle: 'probe', session: 'probe', ende: Number(m.ende) || Date.now() });
    if (e) log(`[bot ${zugaenge.find((z) => z.accountId === konto)?.nr}] Probe-Freund ${kurz(id)} gemerkt - wird ${iso((Number(m.ende) || Date.now()) + F.NACH_ENDE_MS)} entfernt`);
    speichern();
    return Boolean(e);
  }
  async function eingangLesen() {
    const tmp = `${EINGANG_DATEI}.lesen`;
    try { await fs.rename(EINGANG_DATEI, tmp); } catch { return; }
    try { const l = JSON.parse(await fs.readFile(tmp, 'utf8')); for (const m of Array.isArray(l) ? l : []) probeMeldung(m); } catch (e) { log(`Eingang Bot-Freunde: ${e.message}`); }
    await fs.rm(tmp, { force: true }).catch(() => {});
  }
  void eingangLesen();
  setInterval(() => { void eingangLesen(); }, 60_000);

  /* ---------------------------------------------- Bots */

  // 12.12.2026: bei anhaltender Ablehnung (Epic sperrt seit 8.12. die Server-Adresse) nicht dauerhaft alle 15 Min je Bot, sondern bis 60 Min.
  const BACKOFF = [30_000, 120_000, 300_000, 900_000, 1_800_000, 3_600_000];
  async function anmelden(b) {
    if (b.anmeldenLaeuft || b.zustand === 'probe') return;
    // Steht die gemeinsame Epic-Sperre (Sperrseite/429 bei irgendeinem Dienst dieses Rechners), gar nicht erst anmelden - erst nach ihrem Ende.
    const sperre = epicGesperrt();
    if (sperre) {
      b.zustand = 'fehler'; b.fehler = sperreText(sperre);
      if (!b.sperrUhr) b.sperrUhr = setTimeout(() => { b.sperrUhr = null; void anmelden(b); }, Math.max(60_000, Date.parse(sperre.bis) - Date.now() + 1_000));
      return;
    }
    b.anmeldenLaeuft = true;
    b.zustand = 'anmelden';
    try {
      if (b.c) { try { b.c.removeAllListeners(); await b.c.logout(); } catch { /* egal */ } }
      const { c } = await botClient(b.zugang, { protokoll: (e) => { if ((e.s === 429 || (e.s === 403 && !e.code)) && /oauth\/token/.test(String(e.p ?? ''))) epicAbgelehnt(e.s, 'fnbr'); if (e.s >= 400 || e.s === 0) log(`[bot ${b.nr}] HTTP ${e.m} ${e.p} -> ${e.s}${e.code ? ` ${e.code}` : ''}${e.fehler ? ` ${e.fehler}` : ''}`); } });
      b.c = c;
      c.on('friend:added', (f) => { b.freunde.add(f.id); const e = vorfreunde[f.id]; if (e?.bot === b.nr) vorSetzen(e, 'ja'); freundMerken(b, f.id); weiter(); });
      c.on('friend:removed', (f) => {
        b.freunde.delete(f.id);
        if (F.botFreundVergessen(botfreunde, kontoVon(b), f.id)) speichern();
        // Hat der Bot selbst geloest (Event vorbei), ist das kein "Spieler hat den Bot entfernt".
        if (b.entfernt.has(f.id)) return;
        const e = vorfreunde[f.id]; if (e?.bot === b.nr && e.zustand === 'ja') vorSetzen(e, 'nein', 'removed the bot as friend');
      });
      c.on('friend:request:declined', (p) => { const e = vorfreunde[p?.id]; if (e?.bot === b.nr && e.zustand === 'anfrage') vorSetzen(e, 'nein', 'declined the friend request'); });
      // Freundesliste nur fuer die Zugeteilten (Betreiber, 30.11.2026): wer diesem Bot vorab zugeteilt ist (ausgewaehlt im Cup / angenommen bei einer
      // Creator-Session) oder in einem offenen Auftrag dieses Bots steht, wird angenommen; die anderen Bot-Konten auch (Proben). Alle anderen
      // Anfragen lehnt der Bot ab - die 1000er-Liste bleibt fuer die Spieler frei.
      c.on('friend:request', (p) => {
        const gesucht = vorfreunde[p.id]?.bot === b.nr || zugaenge.some((z) => z.accountId === p.id)
          || Object.values(auftraege).some((a) => a.bot === b.nr && L.OFFEN.has(a.zustand) && a.mitglieder.some((m) => m.epicId === p.id));
        if (gesucht) p.accept().then(() => log(`[bot ${b.nr}] Anfrage von ${kurz(p.id)} angenommen`)).catch((e) => log(`[bot ${b.nr}] Anfrage von ${kurz(p.id)}: ${fehlerText(e)}`));
        else p.decline?.().then(() => log(`[bot ${b.nr}] Anfrage von ${kurz(p.id)} abgelehnt (nicht zugeteilt)`)).catch(() => {});
      });
      c.on('friend:presence', (_vorher, nach) => { try { praesenzMerken(b, nach); } catch { /* nur Status */ } });
      c.on('party:member:joined', () => weiter());
      // Einladungen an den Bot: nur die eines Mitglieds des Teams, dessen Auftrag gerade auf den Beitritt wartet (Weg 'beitritt' - Fortnite schickt
      // eine Einladung, wenn der Spieler die Beitrittsanfrage annimmt oder den Bot selbst einlaedt). Alles andere bleibt liegen.
      c.on('party:invite', (inv) => {
        const a = b.auftrag ? auftraege[b.auftrag] : null;
        if (a?.zustand === 'beitritt' && a.mitglieder.some((m) => m.epicId === inv?.sender?.id)) { b.einladung = inv; log(`[auftrag ${a.id}] Einladung von ${kurz(inv.sender.id)}`); }
      });
      await c.login();
      epicFrei();
      b.name = c.user.self.displayName; b.konto = c.user.self.id;
      b.freunde = new Set([...c.friend.list.keys()]);
      b.zustand = 'bereit'; b.fehler = null; b.versuche = 0; b.seit = new Date().toISOString(); b.frei = true; b.ohneVerbindung = 0;
      // Eine Party aus einem frueheren Lauf verlassen.
      if (c.party) await c.party.leave(false).catch(() => {});
      log(`[bot ${b.nr}] bereit: ${b.name} (${kurz(b.konto)}), ${b.freunde.size} Freunde`);
      b.vorVoll = b.freunde.size >= L.FREUNDE_GRENZE;
      // Einmalig je Bot-Konto: die Freunde von vor dieser Liste uebernehmen (Trockenlauf im Protokoll: wer wann entfernt wuerde). Der Admin sieht
      // sie unter "Bot friends" und kann einzelne behalten ("Keep") - fruehestens eine Stunde nach der Uebernahme loest der Bot sie.
      const alt = F.altbestandAufnehmen(botfreunde, b.konto, [...c.friend.list.values()].map((f) => ({ id: f.id, name: f.displayName ?? '', seit: f.createdAt ? +f.createdAt : null })), {
        botKonten: zugaenge.map((z) => z.accountId), zugeteilt: new Map(Object.values(vorfreunde).filter((e) => e.bot === b.nr).map((e) => [e.epicId, e])),
      });
      if (alt.length) {
        log(`[bot ${b.nr}] TROCKENLAUF: ${alt.length} vorhandene Freunde uebernommen - so wuerde der Bot sie entfernen (fruehestens in 60 min; "Keep" auf /cup behaelt einen):`);
        for (const e of alt) { const p = planVon(b, e); log(`[bot ${b.nr}]   ${kurz(e.epicId)} ${e.name || '?'} (${e.grund}) Freund seit ${iso(e.seit)} -> ${p.ab ? `ab ${iso(p.ab)}` : 'bleibt'}: ${p.warum}`); }
        speichern();
      }
      zuteilen();
      vorAbgleich(b);
      weiter();
    } catch (e) {
      const text = fehlerText(e);
      b.fehler = text;
      b.zustand = L.botKaputt(text) ? 'gesperrt' : 'fehler';
      const ms = b.zustand === 'gesperrt' ? 30 * 60_000 : BACKOFF[Math.min(b.versuche, BACKOFF.length - 1)];
      b.versuche += 1;
      log(`[bot ${b.nr}] Anmeldung gescheitert (${b.zustand}): ${text} - neuer Versuch in ${ms / 1000} s`);
      if (b.zustand === 'gesperrt') zuteilen();
      setTimeout(() => { void anmelden(b); }, ms);
    } finally { b.anmeldenLaeuft = false; }
  }

  // Wache: fnbr verbindet XMPP/STOMP selbst neu; bleibt ein Bot 3 Minuten ohne beide Verbindungen, wird er neu angemeldet (nur wenn frei).
  setInterval(() => {
    for (const b of bots.values()) {
      if (b.zustand !== 'bereit' || !b.c) continue;
      const ok = b.c.xmpp?.isConnected && b.c.stomp?.isConnected;
      b.ohneVerbindung = ok ? 0 : (b.ohneVerbindung ?? 0) + 1;
      if (b.ohneVerbindung >= 3 && b.frei) { log(`[bot ${b.nr}] ohne Verbindung (XMPP ${b.c.xmpp?.isConnected}, STOMP ${b.c.stomp?.isConnected}) - neu anmelden`); void anmelden(b); }
    }
  }, 60_000);

  /* ---------------------------------------------- Auftraege */

  let weiterUhr = null;
  function weiter() {
    if (weiterUhr) return;
    weiterUhr = setTimeout(() => {
      weiterUhr = null;
      const wartend = Object.values(auftraege).filter((a) => a.zustand === 'wartet').sort((a, b) => a.erstellt - b.erstellt);
      if (!wartend.length) return;
      const zugeteilt = new Map([...bots.keys()].map((nr) => [nr, new Set()]));
      for (const e of Object.values(vorfreunde)) if (e.bot !== null) zugeteilt.get(e.bot)?.add(e.epicId);
      for (const a of wartend) {
        const liste = [...bots.values()].filter((b) => !(a.nichtBots ?? []).includes(b.nr))
          .map((b) => ({ nr: b.nr, zustand: b.zustand, frei: b.frei, freunde: b.freunde, freundeZahl: b.freunde.size, zugeteilt: zugeteilt.get(b.nr) }));
        const nr = L.botWaehlen(liste, a);
        if (nr === null) continue;
        const b = bots.get(nr);
        b.frei = false; b.auftrag = a.id; a.bot = nr; a.botName = b.name ?? null;
        void ausfuehren(b, a);
      }
    }, 200);
  }
  setInterval(weiter, 5_000);

  const abgebrochen = (a) => a.abbrechen === true;
  /** Bis bedingung() stimmt oder die Zeit um ist; prueft jede Sekunde (Ereignisse beschleunigen nichts, die Bedingung liest den Zustand). */
  async function bis(bedingung, ms, a) {
    const ende = Date.now() + ms;
    while (Date.now() < ende) { if (bedingung() || abgebrochen(a)) return bedingung(); await warte(TAKT_MS); }
    return bedingung();
  }

  /** Freundschaft mit den gegebenen Mitgliedern (Anfrage raus, auf Annahme warten). genug(): frueher aufhoeren (Weg 'beitritt': der Gastgeber reicht). */
  async function freundSchritt(b, a, genug = () => false) {
    const c = b.c;
    for (const m of a.mitglieder) { if (b.freunde.has(m.epicId)) m.freund = 'ja'; else if (m.freund === 'ja') m.freund = null; }
    const fehlend = a.mitglieder.filter((m) => m.freund !== 'ja' && m.freund !== 'anfrage');
    if (!a.mitglieder.some((m) => m.freund !== 'ja')) return;
    zustand(a, 'freund');
    for (const m of fehlend) {
      const offen = c.friend.pendingList.get(m.epicId);
      try {
        if (offen?.direction === 'INCOMING') { await offen.accept(); m.freund = 'ja'; b.freunde.add(m.epicId); freundMerken(b, m.epicId); continue; }
        if (offen?.direction === 'OUTGOING') { m.freund = 'anfrage'; continue; }
        await c.friend.add(m.epicId);
        m.freund = 'anfrage';
      } catch (e) {
        const n = e?.constructor?.name ?? '';
        if (n === 'DuplicateFriendshipError') { m.freund = 'ja'; b.freunde.add(m.epicId); freundMerken(b, m.epicId); } else if (n === 'FriendshipRequestAlreadySentError') m.freund = 'anfrage';
        else { m.freund = 'nein'; m.grund = n === 'InviteeFriendshipSettingsError' ? 'does not accept friend requests' : n === 'InviteeFriendshipRequestLimitExceededError' ? 'too many pending friend requests' : fehlerText(e); log(`[auftrag ${a.id}] Anfrage an ${kurz(m.epicId)}: ${m.grund}`); if (L.botKaputt(fehlerText(e))) throw e; }
      }
      await warte(400);
    }
    speichern();
    await bis(() => {
      for (const m of a.mitglieder) if (m.freund === 'anfrage' && b.freunde.has(m.epicId)) m.freund = 'ja';
      return genug() || a.mitglieder.every((m) => m.freund === 'ja' || m.freund === 'nein');
    }, frist(a, 'freund'), a);
    if (!genug()) for (const m of a.mitglieder) if (m.freund === 'anfrage') { m.freund = 'nein'; m.grund = 'friend request not accepted'; }
  }

  /*
   * Weg 'beitritt' (Standard): der Bot kommt in die Party des Teams. -> { ok: true } | { rueckfall: grund } (dann Weg 'eigen').
   * Was Epic dabei erlaubt (fnbr 5.0.2, dist/src/structures/party/ClientParty.js und managers/EOSPartyManager.js; tools/lobby-bots-einrichten.md):
   *  - Beitreten: offene Party eines Freundes (Presence "Friends"/"Public") direkt; private Party nur ueber eine Beitrittsanfrage
   *    (POST epic/party/internal/v2/users/<Gastgeber>/joinRequests/<Bot>), die der Spieler in Fortnite annimmt - Fortnite schickt dann eine
   *    Einladung, die der Bot annimmt. Ebenso jede Einladung eines Teammitglieds.
   *  - Leiter werden: nur der Leiter befoerdert (party-service .../members/<id>/promote und EOS .../promote, sonst party_change_forbidden).
   *    Ein Mitglied kann sich nicht selbst befoerdern - der Partyleiter muss "Promote to Party Leader" druecken.
   *  - Schluessel: nur der Leiter darf die Party-Meta schreiben (PATCH party-service /parties/<id> -> party_change_forbidden).
   */
  async function beitreten(b, a) {
    const c = b.c;
    const ids = new Set(a.mitglieder.map((m) => m.epicId));
    // Gastgeber: der Teamchef (Hand gehoben / erster), wenn befreundet - sonst das erste befreundete Mitglied.
    const gast = () => (b.freunde.has(a.leiter) ? a.leiter : a.mitglieder.find((m) => b.freunde.has(m.epicId))?.epicId ?? null);
    if (!gast()) await freundSchritt(b, a, () => Boolean(gast()));
    if (abgebrochen(a)) return { ende: 'abgebrochen' };
    a.gastgeber = gast();
    if (!a.gastgeber) { zustand(a, 'zeit', `nobody accepted the friend request within ${frist(a, 'freund') / 1000} s`); return { ende: 'zeit' }; }
    const name = a.mitglieder.find((m) => m.epicId === a.gastgeber)?.name || kurz(a.gastgeber);

    // 1. In die Party des Teams
    zustand(a, 'beitritt');
    if (c.party) await c.party.leave(false).catch(() => {});
    b.einladung = null;
    const imTeam = () => Boolean(c.party && [...c.party.members.keys()].some((id) => ids.has(id)));
    const freund = c.friend.list.get(a.gastgeber);
    const pp = freund?.party;
    // Die Fortnite-Lobby-Id haengt am Build: den des Gastgebers nehmen, wenn seine Presence ihn schon nennt (sonst beim Annehmen der Einladung).
    buildVonPresence(c, a.gastgeber);
    if (pp?.id && !pp.isPrivate) {
      a.beitrittWeg = 'direkt'; speichern();
      try { await c.joinParty(pp.id); } catch (e) { log(`[auftrag ${a.id}] direkter Beitritt: ${fehlerText(e)} - jetzt Beitrittsanfrage`); }
    }
    if (!imTeam()) {
      if (a.beitrittWeg === 'direkt') { a.beitrittWeg = 'anfrage'; zustand(a, 'beitritt', 'party not open - join request'); } else a.beitrittWeg = 'anfrage';
      const ende = Date.now() + frist(a, 'beitritt');
      let naechste = 0;
      while (Date.now() < ende && !abgebrochen(a) && !imTeam()) {
        if (b.einladung) {
          const inv = b.einladung; b.einladung = null;
          // Die Presence eines neuen Freundes kommt oft erst nach der Beitrittsanfrage - der Build zaehlt erst hier (Lobby-Id beim Beitritt).
          if (!buildVonPresence(c, inv.sender?.id)) buildVonPresence(c, a.gastgeber);
          try { await inv.accept(); } catch (e) { log(`[auftrag ${a.id}] Einladung von ${kurz(inv.sender?.id)}: ${fehlerText(e)}`); }
          continue;
        }
        // Eine Beitrittsanfrage gilt 60 s - kurz davor eine neue. Scheitert sie (z. B. direkt nach der Freundschaft, die Epics Party-Dienst noch
        // nicht kennt), nach 2 s noch einmal statt erst nach 55 s.
        if (Date.now() > naechste && !c.party) {
          naechste = Date.now() + 55_000;
          try { await c.sendRequestToJoin(a.gastgeber); log(`[auftrag ${a.id}] Beitrittsanfrage an ${kurz(a.gastgeber)}`); } catch (e) {
            log(`[auftrag ${a.id}] Beitrittsanfrage: ${fehlerText(e)}`);
            if (L.botKaputt(fehlerText(e))) throw e;
            naechste = Date.now() + 2000;
          }
        }
        await warte(TAKT_MS);
      }
    }
    if (abgebrochen(a)) { await c.party?.leave(false).catch(() => {}); return { ende: 'abgebrochen' }; }
    if (!imTeam()) { await c.party?.leave(false).catch(() => {}); zustand(a, 'zeit', `${name} did not accept the join request within ${frist(a, 'beitritt') / 1000} s`); return { ende: 'zeit' }; }
    // Wirklich dieselbe Fortnite-Lobby wie das Team? (Bei falschem Build landet der Bot in einer eigenen, leeren Lobby.)
    const roh = await c.getRawFortniteParty(c.party.id);
    const lobbyIds = new Set((roh?.members ?? []).map((m) => m.account_id));
    if (roh?.members && ![...ids].some((id) => lobbyIds.has(id))) { await c.party.leave(false).catch(() => {}); return { rueckfall: 'joined the EOS party but not the team\'s Fortnite lobby (game build mismatch)' }; }
    for (const m of a.mitglieder) m.party = c.party.members.has(m.epicId) ? 'drin' : null;
    // Wer sitzt in der Party? Alle Epic-Ids (Leiter wie Mitglieder) gegen das angemeldete Team und die Sperrliste des Veranstalters.
    // Vor dem Schluessel noch einmal (es kann jemand spaet dazukommen), und solange der Bot wartet, bei jedem Takt.
    const fremdeJetzt = async (frisch = false) => {
      const ids2 = new Set(c.party ? [...c.party.members.keys()] : []);
      let namen = {};
      if (frisch && c.party) {
        const r = await c.getRawFortniteParty(c.party.id);
        for (const m of r?.members ?? []) { ids2.add(m.account_id); namen[m.account_id] = m.meta?.['urn:epic:member:dn_s'] ?? null; }
      }
      for (const [id, m] of c.party?.members ?? []) namen[id] = namen[id] ?? m?.displayName ?? null;
      return L.fremdeInParty(a, [...ids2], c.user.self.id).map((f) => ({ ...f, name: namen[f.epicId] ?? null }));
    };
    const ablehnen = async (fremde) => {
      a.fremde = fremde;
      if (await emote(c, EMOTE_NEIN)) await warte(2500);
      await c.party?.leave(false).catch(() => {});
      zustand(a, 'abgelehnt', L.fremdeText(fremde));
      return { ende: 'abgelehnt' };
    };
    let fremde = await fremdeJetzt(true);
    if (fremde.length) return ablehnen(fremde);

    // 2a. Erst ohne Befoerderung versuchen (so wie Yunite es den Spielern sagt: nur die Beitrittsanfrage annehmen): als einfaches Mitglied die
    //     Party-Meta schreiben - ClientParty.sendPatch prueft nicht selbst, Epic entscheidet. Bisher antwortet Epic darauf mit
    //     party_change_forbidden (fnbr bildet das auf PartyPermissionError ab); erlaubt Epic es eines Tages, entfaellt der Klick des Spielers.
    if (OHNE_BEFOERDERN_VERSUCHEN && c.party && typeof c.party.sendPatch === 'function' && !c.party.me?.isLeader) {
      try {
        await c.party.sendPatch({ 'Default:CustomMatchKey_s': a.schluessel });
        const k0 = await c.getRawFortniteParty(c.party.id);
        a.mitgliedSchreibt = k0?.meta?.['Default:CustomMatchKey_s'] === a.schluessel;
      } catch (e) { a.mitgliedSchreibt = false; log(`[auftrag ${a.id}] Schluessel als Mitglied: ${fehlerText(e) || e?.constructor?.name}`); }
      if (a.mitgliedSchreibt) {
        void emote(c, EMOTE_OK);
        fremde = await fremdeJetzt(true);
        if (fremde.length) { await c.party?.sendPatch({ 'Default:CustomMatchKey_s': '' }).catch(() => {}); return ablehnen(fremde); }
        zustand(a, 'leiter', 'key set as member - no promotion needed');
        await warte(NACHKONTROLLE_MS);
        const k3 = c.party ? await c.getRawFortniteParty(c.party.id).catch(() => null) : null;
        a.schluesselNachRueckgabe = k3 ? k3.meta?.['Default:CustomMatchKey_s'] === a.schluessel : null;
        await c.party?.leave(false).catch(() => {});
        if (a.schluesselNachRueckgabe === false) { zustand(a, 'fehler', 'key set as member, but it was cleared again'); return { ende: 'fehler' }; }
        zustand(a, 'fertig');
        return { ende: 'fertig' };
      }
    }

    // 2b. Auf die Befoerderung warten - nur der Partyleiter kann sie geben ("waiting for leader").
    zustand(a, 'befoerdern');
    // Kurz, ohne "promote" und ohne Bot-Namen - sonst macht Fortnites Chatfilter Herzen daraus (CHAT_BITTE/CHAT_DANACH oben).
    void chatBitte(c.party);
    const leiterJetzt = () => Boolean(c.party?.me?.isLeader);
    const endeL = Date.now() + frist(a, 'leiter');
    let eosAbfrage = Date.now() + 5000;
    while (Date.now() < endeL && !abgebrochen(a) && c.party && !leiterJetzt()) {
      for (const m of a.mitglieder) if (c.party.members.has(m.epicId)) m.party = 'drin';
      fremde = await fremdeJetzt();
      if (fremde.length) return ablehnen(await fremdeJetzt(true));
      // Falls die STOMP-Meldung verloren ging: alle 5 s bei Epic nachsehen.
      if (Date.now() > eosAbfrage) {
        eosAbfrage = Date.now() + 5000;
        try { const e = await c.eosParty?.getParty?.(c.party.eosId); if (e && e.revision > (c.party.eosRevision ?? 0) && typeof c.party.updateEOSData === 'function') c.party.updateEOSData(e); } catch { /* naechster Takt */ }
      }
      await warte(TAKT_MS);
    }
    if (abgebrochen(a)) { await c.party?.leave(false).catch(() => {}); return { ende: 'abgebrochen' }; }
    if (!c.party) { zustand(a, 'fehler', 'the bot was removed from the party'); return { ende: 'fehler' }; }
    if (!leiterJetzt()) { if (await emote(c, EMOTE_NEIN)) await warte(2500); await c.party.leave(false).catch(() => {}); zustand(a, 'zeit', `the bot was not promoted to party leader within ${frist(a, 'leiter') / 1000} s`); return { ende: 'zeit' }; }

    fremde = await fremdeJetzt(true);
    if (fremde.length) return ablehnen(fremde);

    // 3. Schluessel setzen und bei Epic pruefen. Der Fortnite-Lobby-Captain kann der EOS-Befoerderung kurz nachhinken (fnbr-Fork Issue #11:
    //    er folgte dort gar nicht) - darum bis LEITER_BR_MS erneut versuchen, sonst Rueckfall.
    zustand(a, 'schluessel');
    void emote(c, EMOTE_OK);
    const endeK = Date.now() + LEITER_BR_MS;
    let gesetzt = false; let letzterFehler = '';
    while (!gesetzt && Date.now() < endeK && c.party) {
      try { await c.party.setCustomMatchmakingKey(a.schluessel); gesetzt = true; } catch (e) {
        letzterFehler = fehlerText(e);
        if (e?.constructor?.name !== 'PartyPermissionError' && !/party_change_forbidden/.test(letzterFehler)) throw e;
        await warte(2000);
      }
    }
    if (!gesetzt) { await c.party?.leave(false).catch(() => {}); return { rueckfall: `promoted, but Epic refused the key (${letzterFehler || 'not party leader'}) - Fortnite lobby captain did not follow` }; }
    const k1 = await c.getRawFortniteParty(c.party.id);
    if (k1?.meta?.['Default:CustomMatchKey_s'] !== a.schluessel) throw new Error('key not in party meta after setting it');

    // 4. Leiter zurueck an den Gastgeber (sonst wer drin ist), Schluessel noch einmal pruefen, gehen. Der Bot kann nicht queuen (kein Spiel-
    //    Client) und belegt im Squad einen Platz - er muss gehen. Die Nachkontrolle zeigt, ob der Fortnite-Client des neuen Leiters den
    //    Schluessel beim Wechsel ueberschreibt.
    zustand(a, 'leiter');
    const ziel = c.party.members.has(a.gastgeber) ? a.gastgeber : [...c.party.members.keys()].find((id) => ids.has(id));
    a.neuerLeiter = ziel;
    await c.party.promote(ziel);
    await bis(() => c.party?.leader?.id === ziel, 10_000, a);
    await warte(NACHKONTROLLE_MS);
    const k2 = c.party ? await c.getRawFortniteParty(c.party.id).catch(() => null) : null;
    a.schluesselNachRueckgabe = k2 ? k2.meta?.['Default:CustomMatchKey_s'] === a.schluessel : null;
    await c.party?.leave(false).catch(() => {});
    if (a.schluesselNachRueckgabe === false) {
      zustand(a, 'fehler', `key was cleared when party leader went back to ${name} - Fortnite reset it (tell the CompHub team)`);
      return { ende: 'fehler' };
    }
    zustand(a, 'fertig');
    return { ende: 'fertig' };
  }

  /* Weg 'eigen' (Rueckfall): eigene Party des Bots mit Schluessel, Team einladen, Teamchef zum Leiter, gehen. */
  async function eigeneParty(b, a) {
    const c = b.c;
    for (const m of a.mitglieder) m.party = null;
    await freundSchritt(b, a);
    if (abgebrochen(a)) { zustand(a, 'abgebrochen'); return; }
    const einladbar = a.mitglieder.filter((m) => m.freund === 'ja');
    if (!einladbar.length) { zustand(a, 'zeit', `nobody accepted the friend request within ${frist(a, 'freund') / 1000} s`); return; }

    // Party + Schluessel (vor der Einladung - wer beitritt, ist sofort in der Party mit Schluessel)
    zustand(a, 'party');
    if (c.party) await c.party.leave(false);
    await c.createParty({ maxSize: Math.min(16, a.mitglieder.length + 1) });
    await c.party.setCustomMatchmakingKey(a.schluessel);
    const roh = await c.getRawFortniteParty(c.party.id);
    if (roh?.meta?.['Default:CustomMatchKey_s'] !== a.schluessel) throw new Error('key not in party meta after setting it');

    // Einladen, auf den Beitritt warten (alle 60 s erneut einladen, wer noch fehlt)
    zustand(a, 'eingeladen');
    const istDrin = (id) => Boolean(c.party?.members?.has(id));
    const einladen = async (m) => {
      try { await c.party.invite(m.epicId); m.party = 'eingeladen'; } catch (e) {
        if (e?.constructor?.name === 'PartyAlreadyJoinedError') m.party = 'drin';
        else { m.party = m.party ?? 'nicht'; m.grund = fehlerText(e); log(`[auftrag ${a.id}] Einladung an ${kurz(m.epicId)}: ${m.grund}`); }
      }
    };
    for (const m of einladbar) { await einladen(m); await warte(300); }
    speichern();
    const ende = Date.now() + frist(a, 'beitritt');
    let naechste = Date.now() + 60_000;
    while (Date.now() < ende && !abgebrochen(a)) {
      for (const m of einladbar) if (istDrin(m.epicId) && m.party !== 'drin') { m.party = 'drin'; speichern(); }
      if (einladbar.every((m) => m.party === 'drin')) break;
      if (Date.now() > naechste) { naechste = Date.now() + 60_000; for (const m of einladbar) if (m.party !== 'drin') await einladen(m); }
      await warte(TAKT_MS);
    }
    for (const m of a.mitglieder) if (m.party !== 'drin') m.party = 'nicht';
    if (abgebrochen(a)) { await c.party?.leave(false).catch(() => {}); zustand(a, 'abgebrochen'); return; }
    const drin = a.mitglieder.filter((m) => m.party === 'drin');
    if (!drin.length) { await c.party?.leave(false).catch(() => {}); zustand(a, 'zeit', `nobody joined the party within ${frist(a, 'beitritt') / 1000} s`); return; }

    // Leiter: der Teamchef, wenn er drin ist - sonst wer zuerst drin war
    zustand(a, 'leiter');
    const leiter = drin.some((m) => m.epicId === a.leiter) ? a.leiter : drin[0].epicId;
    a.neuerLeiter = leiter;
    await c.party.promote(leiter);
    await bis(() => c.party?.leader?.id === leiter, 10_000, a);
    if (c.party?.leader?.id !== leiter) throw new Error('leader promotion did not arrive');

    // Verlassen - die Party bleibt mit Schluessel beim Team
    await c.party.leave(false);
    zustand(a, 'fertig', drin.length < a.mitglieder.length ? `${drin.length}/${a.mitglieder.length} joined` : null);
  }

  async function ausfuehren(b, a) {
    const c = b.c;
    try {
      a.versuche = (a.versuche ?? 0) + 1;
      if ((a.modus ?? 'beitritt') === 'beitritt' && !a.rueckfall) {
        const r = await beitreten(b, a);
        if (r.ende === 'abgebrochen') { zustand(a, 'abgebrochen'); return; }
        // 'abgelehnt': kein Rueckfall - der Bot gibt diesem Team keinen Schluessel, bis die Party sauber ist (Hand neu heben).
        if (r.ende) return;
        if (!RUECKFALL) { zustand(a, 'fehler', r.rueckfall); return; }
        a.rueckfall = { t: Date.now(), grund: r.rueckfall };
        log(`[auftrag ${a.id}] Rueckfall auf die eigene Party des Bots: ${r.rueckfall}`);
      }
      await eigeneParty(b, a);
    } catch (e) {
      const text = fehlerText(e);
      await c?.party?.leave(false).catch(() => {});
      if (L.botKaputt(text)) {
        b.zustand = 'gesperrt'; b.fehler = text;
        zuteilen();
        a.nichtBots = [...(a.nichtBots ?? []), b.nr];
        a.bot = null;
        zustand(a, 'wartet', `bot ${b.nr} banned/invalid - another bot takes over`);
        setTimeout(() => { void anmelden(b); }, 30 * 60_000);
      } else if (L.voruebergehend(text) && a.versuche < 3) {
        a.bot = null;
        zustand(a, 'wartet', `retry after: ${text}`);
      } else zustand(a, 'fehler', text);
    } finally {
      if (b.auftrag === a.id) { b.auftrag = null; if (b.zustand === 'bereit') b.frei = true; }
      b.einladung = null;
      weiter();
    }
  }

  /* ---------------------------------------------- HTTP */

  const status = () => ({
    aktiv: bots.size > 0,
    ...(bots.size ? {} : { grund: 'kein Bot-Konto eingerichtet (LOBBY_BOT_1 ... in web.env, siehe tools/lobby-bots-einrichten.md)' }),
    gestartet: START,
    bots: [...bots.values()].map((b) => ({
      nr: b.nr, name: b.name ?? null, konto: kurz(b.konto ?? b.zugang.accountId), zustand: b.zustand, frei: b.frei, auftrag: b.auftrag, freunde: b.freunde.size, fehler: b.fehler, seit: b.seit ?? null,
      zugeteilt: Object.values(vorfreunde).filter((e) => e.bot === b.nr).length,
      verfolgt: Object.keys(botfreunde.bots[kontoVon(b)]?.freunde ?? {}).length,
    })),
    vorfreunde: L.vorfreundeZaehlen(vorfreunde),
    warteschlange: Object.values(auftraege).filter((a) => a.zustand === 'wartet').length,
    laufend: Object.values(auftraege).filter((a) => L.OFFEN.has(a.zustand) && a.zustand !== 'wartet').length,
    auftraege: Object.keys(auftraege).length,
  });
  const json = (res, code, d) => res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(d));
  const koerper = (req) => new Promise((ok) => {
    let roh = '';
    req.on('data', (c) => { roh += c; if (roh.length > 200_000) req.destroy(); });
    req.on('end', () => { try { ok(JSON.parse(roh || '{}')); } catch { ok(null); } });
  });
  const START = new Date().toISOString();
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    if (GEHEIM && req.headers.authorization !== `Bearer ${GEHEIM}`) { res.writeHead(401).end(); return; }
    if (u.pathname === '/status') return json(res, 200, status());
    // Proben (--probe, --probe-zwei, --probe-spieler per "docker compose exec" im selben Container) melden sich mit denselben Bot-Konten an. Zwei
    // Anmeldungen desselben Kontos stoeren sich: beide bekommen dieselben Party-Ereignisse, und eine Neuanmeldung des Dienstes verlaesst die Party
    // der Probe. Darum meldet der Dienst diese Bots fuer die Probe ab - hoechstens 15 Minuten, dann meldet er sie von selbst wieder an.
    if (u.pathname === '/probe' && req.method === 'POST') {
      const k = await koerper(req);
      const nrs = [...new Set((Array.isArray(k?.bots) ? k.bots : []).map(Number))].filter((n) => bots.has(n));
      if (!nrs.length) return json(res, 400, { ok: false, fehler: 'bots fehlt' });
      if (k.an === false) {
        for (const nr of nrs) {
          const b = bots.get(nr);
          if (b.zustand !== 'probe') continue;
          clearTimeout(b.probeUhr); b.zustand = 'aus';
          log(`[bot ${nr}] Probe vorbei - melde wieder an`);
          void anmelden(b);
        }
        return json(res, 200, { ok: true });
      }
      const belegt = nrs.filter((nr) => bots.get(nr).auftrag || bots.get(nr).anmeldenLaeuft);
      if (belegt.length) return json(res, 409, { ok: false, fehler: `Bot ${belegt.join(', ')} ist gerade beschaeftigt (Auftrag oder Anmeldung)` });
      for (const nr of nrs) {
        const b = bots.get(nr);
        clearTimeout(b.probeUhr);
        b.zustand = 'probe'; b.frei = false;
        if (b.c) { const c = b.c; b.c = null; try { c.removeAllListeners(); await c.logout(); } catch { /* egal */ } }
        b.probeUhr = setTimeout(() => {
          if (b.zustand !== 'probe') return;
          b.zustand = 'aus'; log(`[bot ${nr}] Probe-Pause abgelaufen - melde wieder an`); void anmelden(b);
        }, 15 * 60_000);
        log(`[bot ${nr}] fuer eine Probe abgemeldet (hoechstens 15 Minuten)`);
      }
      return json(res, 200, { ok: true, pausiert: nrs });
    }
    if (u.pathname === '/auftraege' && req.method === 'GET') {
      const ids = (u.searchParams.get('ids') ?? '').split(',').map((x) => x.trim()).filter(Boolean);
      const raus = {};
      for (const a of Object.values(auftraege)) if (!ids.length || ids.includes(a.id)) raus[a.id] = L.oeffentlich(a);
      return json(res, 200, { auftraege: raus });
    }
    if (u.pathname === '/auftraege' && req.method === 'POST') {
      const k = await koerper(req);
      if (!k || !Array.isArray(k.auftraege)) return json(res, 400, { ok: false, fehler: 'auftraege fehlt' });
      if (!bots.size) return json(res, 503, { ok: false, fehler: status().grund });
      const angenommen = []; const fehler = {};
      for (const roh of k.auftraege.slice(0, 200)) {
        const r = L.auftragPruefen(roh);
        if (!r.ok) { fehler[String(roh?.id ?? '?')] = r.fehler; continue; }
        const alt = auftraege[r.auftrag.id];
        if (alt && L.OFFEN.has(alt.zustand)) { fehler[r.auftrag.id] = 'laeuft schon'; continue; }
        auftraege[r.auftrag.id] = r.auftrag;
        angenommen.push(r.auftrag.id);
        log(`[auftrag ${r.auftrag.id}] neu: ${r.auftrag.mitglieder.length} Spieler`);
      }
      speichern(); weiter();
      return json(res, 200, { ok: true, angenommen, fehler });
    }
    if (u.pathname === '/vorfreunde' && req.method === 'POST') {
      const k = await koerper(req);
      if (!k || !Array.isArray(k.spieler)) return json(res, 400, { ok: false, fehler: 'spieler fehlt' });
      const r = L.vorfreundeAufnehmen(vorfreunde, k.spieler.slice(0, 2000));
      if (r.neu) log(`Vorab-Freundschaften: ${r.neu} neu gemeldet (${r.schon} schon bekannt)`);
      zuteilen(); speichern();
      return json(res, 200, { ok: true, ...r });
    }
    if (u.pathname === '/praesenz' && req.method === 'POST') {
      const k = await koerper(req);
      const raus = {};
      for (const id of (Array.isArray(k?.ids) ? k.ids : []).slice(0, 5000)) {
        const p = praesenz.get(String(id).replace(/-/g, '').toLowerCase());
        if (p) raus[String(id).toLowerCase()] = p;
      }
      return json(res, 200, { spieler: raus });
    }
    if (u.pathname === '/vorfreunde/abfrage' && req.method === 'POST') {
      const k = await koerper(req);
      const raus = {};
      for (const id of (Array.isArray(k?.ids) ? k.ids : []).slice(0, 5000)) {
        const e = vorfreunde[String(id).replace(/-/g, '').toLowerCase()];
        if (e) raus[e.epicId] = L.vorfreundOeffentlich({ ...e, botName: e.bot !== null ? (bots.get(e.bot)?.name ?? e.botName) : e.botName });
      }
      return json(res, 200, { spieler: raus });
    }
    if (u.pathname === '/vorfreunde/entfernen' && req.method === 'POST') {
      // "Clean up bot friends": nach dem Event die Freundschaften dieser Quelle (z. B. 'cup') loesen und die Eintraege loeschen. Seit 05.12.2026
      // ueber den verteilten Takt des automatischen Entfernens ("Remove now" je Freundschaft) statt eines Abrufs je 600 ms. Spieler, die noch in einer
      // anderen Quelle stehen, bleiben (ein Eintrag je Epic-Id).
      const k = await koerper(req);
      const quelle = String(k?.quelle ?? '').trim();
      if (!quelle) return json(res, 400, { ok: false, fehler: 'quelle fehlt' });
      const weg = Object.values(vorfreunde).filter((e) => e.quelle === quelle);
      let zahl = 0;
      for (const e of weg) {
        const bot = e.bot !== null ? bots.get(e.bot) : null;
        if (bot && (bot.freunde.has(e.epicId) || bot.c?.friend?.pendingList?.get?.(e.epicId))) {
          const r = F.botFreundMerken(botfreunde, kontoVon(bot), { epicId: e.epicId, name: e.name, grund: 'vorfreund', quelle: e.quelle, session: e.gruppe });
          if (r) { r.jetzt = Date.now(); r.naechster = 0; zahl += 1; }
        }
        delete vorfreunde[e.epicId];
      }
      log(`Bot-Freunde aufraeumen (${quelle}): ${weg.length} Eintraege, ${zahl} Freundschaften werden verteilt geloest`);
      speichern();
      return json(res, 200, { ok: true, zahl, sekunden: Math.round((zahl * Math.max(ENTF_LUECKE_MS, ENTF_ABSTAND_MS / Math.max(1, bots.size))) / 1000) });
    }
    if (u.pathname === '/vorfreunde/erneut' && req.method === 'POST') {
      const k = await koerper(req);
      const e = vorfreunde[String(k?.epicId ?? '').replace(/-/g, '').toLowerCase()];
      const r = L.vorfreundErneut(e);
      if (r.ok) { log(`[vorfreund ${kurz(e.epicId)}] Send again (Bot ${e.bot})`); speichern(); }
      return json(res, r.ok ? 200 : 400, { ...r, zustand: e?.zustand ?? null });
    }
    if (u.pathname === '/botfreunde' && req.method === 'GET') {
      const jetzt = Date.now();
      return json(res, 200, {
        termineStand: botfreunde.termineStand || null, termineFrisch: termineFrisch(),
        bots: [...bots.values()].map((b) => ({
          nr: b.nr, name: b.name ?? null, zustand: b.zustand, freunde: b.freunde.size,
          liste: F.botFreundeListe(botfreunde, kontoVon(b), (e) => planVon(b, e, jetzt)),
        })),
      });
    }
    if (u.pathname === '/botfreunde/termine' && req.method === 'POST') {
      const k = await koerper(req);
      if (!k || !Array.isArray(k.termine)) return json(res, 400, { ok: false, fehler: 'termine fehlt' });
      const n = F.termineAufnehmen(botfreunde, k.termine.slice(0, 20_000));
      speichern();
      return json(res, 200, { ok: true, spieler: n });
    }
    if (u.pathname === '/botfreunde/aktion' && req.method === 'POST') {
      const k = await koerper(req);
      const b = bots.get(Number(k?.bot));
      const id = String(k?.epicId ?? '').replace(/-/g, '').toLowerCase();
      const e = b ? botfreunde.bots[kontoVon(b)]?.freunde?.[id] : null;
      if (!e) return json(res, 404, { ok: false, fehler: 'not tracked (already removed?)' });
      if (k.was === 'jetzt') { e.jetzt = Date.now(); e.naechster = 0; log(`[bot ${b.nr}] Freund ${kurz(id)}: "Remove now" (Admin)`); } else if (k.was === 'behalten') {
        F.botFreundVergessen(botfreunde, kontoVon(b), id);
        log(`[bot ${b.nr}] Freund ${kurz(id)}: "Keep" (Admin) - nicht mehr verfolgt, wird nie automatisch entfernt`);
      } else return json(res, 400, { ok: false, fehler: 'was: jetzt | behalten' });
      speichern();
      return json(res, 200, { ok: true });
    }
    if (u.pathname === '/botfreunde/merken' && req.method === 'POST') {
      const k = await koerper(req);
      return json(res, 200, { ok: probeMeldung(k) });
    }
    if (u.pathname === '/abbrechen' && req.method === 'POST') {
      const k = await koerper(req);
      for (const id of Array.isArray(k?.ids) ? k.ids : []) {
        const a = auftraege[String(id)];
        if (!a || !L.OFFEN.has(a.zustand)) continue;
        if (a.zustand === 'wartet') zustand(a, 'abgebrochen'); else a.abbrechen = true;
      }
      return json(res, 200, { ok: true });
    }
    res.writeHead(404).end();
  });
  server.keepAliveTimeout = 5_000;
  server.listen(PORT, HOST, () => log(`Lobby-Dienst auf ${HOST}:${PORT}, ${zugaenge.length} Bot-Konten, Daten ${DATEN}`));

  if (!zugaenge.length) {
    log('kein Bot-Konto eingerichtet (LOBBY_BOT_1 ... in web.env, Anleitung tools/lobby-bots-einrichten.md) - der Dienst wartet leer und nimmt keine Auftraege an');
  }
  for (const z of zugaenge) {
    const b = { nr: z.nr, zugang: z, c: null, zustand: 'aus', frei: false, auftrag: null, freunde: new Set(), entfernt: new Set(), fehler: null, versuche: 0 };
    bots.set(z.nr, b);
  }
  zuteilen();
  // Nacheinander anmelden (nicht alle zugleich - schont Epics Anmeldung).
  void (async () => { for (const b of bots.values()) { await anmelden(b); await warte(ANMELDE_ABSTAND_MS); } })();

  // Jede Minute ein Lagebericht.
  setInterval(() => {
    const s = status();
    if (!s.aktiv) return;
    log(`Lage: ${s.bots.map((b) => `Bot ${b.nr} ${b.zustand}${b.auftrag ? ` (${b.auftrag})` : ''} ${b.freunde} Freunde`).join(' | ')} | wartend ${s.warteschlange}, laufend ${s.laufend}`);
  }, 60_000);

  const ende = async (sig) => {
    log(`${sig} - Ende`);
    if (speichernUhr) { clearTimeout(speichernUhr); speichernUhr = null; }
    await fs.writeFile(AUFTRAEGE_DATEI, JSON.stringify(auftraege)).catch(() => {});
    await fs.writeFile(VORFREUNDE_DATEI, JSON.stringify(vorfreunde)).catch(() => {});
    await fs.writeFile(BOTFREUNDE_DATEI, JSON.stringify(botfreunde)).catch(() => {});
    await Promise.all([...bots.values()].map(async (b) => { try { await b.c?.party?.leave(false); } catch { /* egal */ } try { await b.c?.logout(); } catch { /* egal */ } }));
    process.exit(0);
  };
  process.on('SIGTERM', () => { void ende('SIGTERM'); });
  process.on('SIGINT', () => { void ende('SIGINT'); });
}

if (ARG.includes('--probe')) await probeEins();
else if (ARG.includes('--probe-zwei')) await probeZwei();
else if (ARG.includes('--probe-spieler')) await probeSpieler();
else if (ARG.includes('--probe-lauschen')) await probeLauschen();
else if (!process.env.LOBBY_NUR_BIBLIOTHEK) await dienst();
