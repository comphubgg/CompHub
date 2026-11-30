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
 *        Zwei Bot-Konten (LOBBY_BOT_1 und _2): Freundschaft, Party, Schluessel, Einladung, Beitritt, Leiter wechseln, verlassen - Bot 2 liest den
 *        Schluessel zurueck. Der volle Ablauf, nur zwischen eigenen Bots.
 *   Ausgabe der Proben: jeder Schritt mit HTTP-Status und Dauer. Nie Schluessel/Token; Konto-Ids gekuerzt.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';

const ARG = process.argv.slice(2);
const arg = (n) => { const i = ARG.indexOf(n); return i >= 0 ? ARG[i + 1] : undefined; };
const DATEN = process.env.COMPHUB_DATEN || path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'data');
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
  try {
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
  } catch { ok = false; } finally {
    await schritt('abmelden (nur eigene Sitzungen)', () => c.logout()).catch(() => {});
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

async function probeZwei() {
  const z = await zugaengeLaden();
  if (z.length < 2) { plog(`PROBE zwei: braucht zwei Bot-Konten (LOBBY_BOT_1 und LOBBY_BOT_2), gefunden ${z.length}`); await probeEnde(false); }
  const KEY = arg('--schluessel') || `chprobe${crypto.randomInt(1000, 9999)}`;
  const A = await botClient(z[0], { protokoll: httpProtokoll('A') });
  const B = await botClient(z[1], { protokoll: httpProtokoll('B') });
  const a = A.c; const b = B.c;
  let ok = true;
  try {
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
    await schritt('A: Party erstellen + Schluessel', async () => { await a.createParty({ maxSize: 4 }); await a.party.setCustomMatchmakingKey(KEY); return (await lobbyMeta(a, a.party)).customKey; });
    b.on('party:invite', (inv) => { if (inv.sender?.id === a.user.self.id) inv.accept().catch((e) => plog(`B Einladung: ${fehlerText(e)}`)); });
    await schritt('A laedt B ein, B nimmt an', async () => {
      const beigetreten = warteAuf(a, 'party:member:joined', (m) => m.id === b.user.self.id, 60_000);
      await a.party.invite(b.user.self.id);
      await beigetreten;
      return { groesse: a.party.size };
    });
    await schritt('A macht B zum Leiter', async () => { await a.party.promote(b.user.self.id); await new Promise((r) => setTimeout(r, 2000)); return { leiter: kurz(a.party.leader?.id) }; });
    await schritt('A verlaesst die Party', async () => { await a.party.leave(false); return 'raus'; });
    await new Promise((r) => setTimeout(r, 2000));
    const m = await schritt('B liest Schluessel/Leiter', () => lobbyMeta(b, b.party));
    if (m.customKey !== KEY) { ok = false; plog(`PROBE FEHL Schluessel nach Leiterwechsel: "${m.customKey}"`); } else plog('PROBE ok   Schluessel bleibt nach Leiterwechsel + Verlassen');
    if (!b.party?.me?.isLeader) { ok = false; plog('PROBE FEHL B ist nicht Leiter'); } else plog('PROBE ok   B ist Leiter');
    await schritt('B raeumt auf', async () => { await b.party.setCustomMatchmakingKey(''); await b.party.leave(false); return 'raus'; });
  } catch { ok = false; } finally {
    await Promise.all([a.logout().catch(() => {}), b.logout().catch(() => {})]);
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
 *   POST /auftraege { auftraege: [{ id, schluessel, mitglieder: [{ epicId, name }], leiter, titel }] }
 *        -> { ok, angenommen: [ids], fehler: { id: text } }  (ein laufender Auftrag mit derselben id bleibt; ein fertiger/fehlgeschlagener wird ersetzt)
 *   POST /abbrechen { ids }      -> { ok }
 *   POST /vorfreunde { spieler: [{ epicId, name, gruppe, quelle }] }  -> { ok, neu, schon }
 *        Vorab-Freundschaften (lib/lobbyAuftraege.mjs vorfreundeZuteilen): jeder gemeldete Spieler bekommt EINEN Bot (ein Team = eine gruppe =
 *        derselbe Bot, reihum verteilt), und der schickt ihm - verteilt, ein Bot hoechstens alle LOBBY_VORFREUND_ABSTAND_S (30) s, alle Bots
 *        zusammen hoechstens alle LOBBY_VORFREUND_LUECKE_MS (2000) ms, bei Drosselung mit wachsender Pause - eine Freundschaftsanfrage. Am Spieltag
 *        nimmt der Dispatch zuerst diesen Bot. Stand in <daten>/lobby-vorfreunde.json.
 *   POST /vorfreunde/abfrage { ids: [epicId] }  -> { spieler: { epicId: { bot, botName, zustand, grund, geaendert } } }
 * Zeiten: LOBBY_FREUND_S (300) auf die Annahme der Freundschaftsanfrage warten, LOBBY_BEITRITT_S (180) auf den Beitritt zur Party.
 */
const PORT = Number(process.env.LOBBY_DIENST_PORT || 3220);
const HOST = process.env.LOBBY_DIENST_HOST || '0.0.0.0';
const GEHEIM = (process.env.LOBBY_DIENST_GEHEIM || '').trim();
const FREUND_MS = Number(process.env.LOBBY_FREUND_S || 300) * 1000;
const BEITRITT_MS = Number(process.env.LOBBY_BEITRITT_S || 180) * 1000;
const AUFTRAEGE_DATEI = path.join(DATEN, 'lobby-auftraege.json');
const VORFREUNDE_DATEI = path.join(DATEN, 'lobby-vorfreunde.json');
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
  const zugaenge = await zugaengeLaden();
  /** @type {Map<number, any>} */
  const bots = new Map();
  let auftraege = {};
  try { auftraege = JSON.parse(await fs.readFile(AUFTRAEGE_DATEI, 'utf8')) ?? {}; } catch { /* noch keine */ }
  /** Vorab-Freundschaften: epicId -> Eintrag (lib/lobbyAuftraege.mjs). */
  let vorfreunde = {};
  try { vorfreunde = JSON.parse(await fs.readFile(VORFREUNDE_DATEI, 'utf8')) ?? {}; } catch { /* noch keine */ }
  // Nach einem Neustart: was mitten im Lauf war, faengt von vorn an (die Party des alten Laufs ist mit dem Prozess weg).
  for (const a of Object.values(auftraege)) if (L.OFFEN.has(a.zustand) && a.zustand !== 'wartet') { L.setzeZustand(a, 'wartet', 'service restarted'); a.bot = null; }
  let speichernUhr = null;
  const speichern = () => {
    if (speichernUhr) return;
    speichernUhr = setTimeout(async () => {
      speichernUhr = null;
      auftraege = L.aufraeumen(auftraege);
      try { await fs.mkdir(DATEN, { recursive: true }); await fs.writeFile(AUFTRAEGE_DATEI + '.neu', JSON.stringify(auftraege)); await fs.rename(AUFTRAEGE_DATEI + '.neu', AUFTRAEGE_DATEI); } catch (e) { log(`Auftraege nicht gespeichert: ${e.message}`); }
      try { await fs.writeFile(VORFREUNDE_DATEI + '.neu', JSON.stringify(vorfreunde)); await fs.rename(VORFREUNDE_DATEI + '.neu', VORFREUNDE_DATEI); } catch (e) { log(`Vorab-Freundschaften nicht gespeichert: ${e.message}`); }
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
      if (b.freunde.has(e.epicId)) { vorSetzen(e, 'ja'); continue; }
      if (e.zustand === 'ja') { vorSetzen(e, 'wartet', 'not friends any more'); continue; }
      const p = b.c?.friend?.pendingList?.get?.(e.epicId);
      if (p?.direction === 'OUTGOING' && e.zustand === 'wartet') vorSetzen(e, 'anfrage');
    }
  }
  const offeneAnfragen = (nr) => Object.values(vorfreunde).filter((e) => e.bot === nr && e.zustand === 'anfrage').length;

  async function vorSchicken(b, e) {
    b.vorLaeuft = true;
    const c = b.c;
    try {
      if (b.freunde.has(e.epicId)) { vorSetzen(e, 'ja'); return; }
      const offen = c.friend.pendingList.get(e.epicId);
      if (offen?.direction === 'INCOMING') { await offen.accept(); b.freunde.add(e.epicId); vorSetzen(e, 'ja'); return; }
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
      if (r.zustand === 'ja') b.freunde.add(e.epicId);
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
    const reihe = [...bots.values()].filter((b) => b.zustand === 'bereit' && b.frei && !b.vorLaeuft && !b.vorVoll && jetzt >= (b.vorNaechste ?? 0))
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

  /* ---------------------------------------------- Bots */

  const BACKOFF = [30_000, 120_000, 300_000, 900_000];
  async function anmelden(b) {
    if (b.anmeldenLaeuft) return;
    b.anmeldenLaeuft = true;
    b.zustand = 'anmelden';
    try {
      if (b.c) { try { b.c.removeAllListeners(); await b.c.logout(); } catch { /* egal */ } }
      const { c } = await botClient(b.zugang, { protokoll: (e) => { if (e.s >= 400 || e.s === 0) log(`[bot ${b.nr}] HTTP ${e.m} ${e.p} -> ${e.s}${e.code ? ` ${e.code}` : ''}${e.fehler ? ` ${e.fehler}` : ''}`); } });
      b.c = c;
      c.on('friend:added', (f) => { b.freunde.add(f.id); const e = vorfreunde[f.id]; if (e?.bot === b.nr) vorSetzen(e, 'ja'); weiter(); });
      c.on('friend:removed', (f) => { b.freunde.delete(f.id); const e = vorfreunde[f.id]; if (e?.bot === b.nr && e.zustand === 'ja') vorSetzen(e, 'nein', 'removed the bot as friend'); });
      c.on('friend:request:declined', (p) => { const e = vorfreunde[p?.id]; if (e?.bot === b.nr && e.zustand === 'anfrage') vorSetzen(e, 'nein', 'declined the friend request'); });
      // Wer selbst eine Anfrage an den Bot schickt und in einem offenen Auftrag steht (oder diesem Bot vorab zugeteilt ist), wird angenommen.
      c.on('friend:request', (p) => {
        const gesucht = vorfreunde[p.id]?.bot === b.nr || Object.values(auftraege).some((a) => L.OFFEN.has(a.zustand) && a.mitglieder.some((m) => m.epicId === p.id));
        if (gesucht) p.accept().then(() => log(`[bot ${b.nr}] Anfrage von ${kurz(p.id)} angenommen`)).catch((e) => log(`[bot ${b.nr}] Anfrage von ${kurz(p.id)}: ${fehlerText(e)}`));
      });
      c.on('party:member:joined', () => weiter());
      // Einladungen an den Bot: kein Zuhoerer - fnbr laesst sie dann liegen (ein Bot geht in keine fremde Party; die Probe --probe-zwei nimmt sie selbst an).
      await c.login();
      b.name = c.user.self.displayName; b.konto = c.user.self.id;
      b.freunde = new Set([...c.friend.list.keys()]);
      b.zustand = 'bereit'; b.fehler = null; b.versuche = 0; b.seit = new Date().toISOString(); b.frei = true; b.ohneVerbindung = 0;
      // Eine Party aus einem frueheren Lauf verlassen.
      if (c.party) await c.party.leave(false).catch(() => {});
      log(`[bot ${b.nr}] bereit: ${b.name} (${kurz(b.konto)}), ${b.freunde.size} Freunde`);
      b.vorVoll = b.freunde.size >= L.FREUNDE_GRENZE;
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

  async function ausfuehren(b, a) {
    const c = b.c;
    try {
      a.versuche = (a.versuche ?? 0) + 1;
      // 1. Freundschaft
      for (const m of a.mitglieder) { m.freund = b.freunde.has(m.epicId) ? 'ja' : null; m.party = null; }
      const fehlend = a.mitglieder.filter((m) => m.freund !== 'ja');
      if (fehlend.length) {
        zustand(a, 'freund');
        for (const m of fehlend) {
          const offen = c.friend.pendingList.get(m.epicId);
          try {
            if (offen?.direction === 'INCOMING') { await offen.accept(); m.freund = 'ja'; b.freunde.add(m.epicId); continue; }
            if (offen?.direction === 'OUTGOING') { m.freund = 'anfrage'; continue; }
            await c.friend.add(m.epicId);
            m.freund = 'anfrage';
          } catch (e) {
            const n = e?.constructor?.name ?? '';
            if (n === 'DuplicateFriendshipError') { m.freund = 'ja'; b.freunde.add(m.epicId); } else if (n === 'FriendshipRequestAlreadySentError') m.freund = 'anfrage';
            else { m.freund = 'nein'; m.grund = n === 'InviteeFriendshipSettingsError' ? 'does not accept friend requests' : n === 'InviteeFriendshipRequestLimitExceededError' ? 'too many pending friend requests' : fehlerText(e); log(`[auftrag ${a.id}] Anfrage an ${kurz(m.epicId)}: ${m.grund}`); if (L.botKaputt(fehlerText(e))) throw e; }
          }
          await warte(400);
        }
        speichern();
        await bis(() => { for (const m of a.mitglieder) if (m.freund === 'anfrage' && b.freunde.has(m.epicId)) m.freund = 'ja'; return a.mitglieder.every((m) => m.freund === 'ja' || m.freund === 'nein'); }, FREUND_MS, a);
        for (const m of a.mitglieder) if (m.freund === 'anfrage') { m.freund = 'nein'; m.grund = 'friend request not accepted'; }
      }
      if (abgebrochen(a)) { zustand(a, 'abgebrochen'); return; }
      const einladbar = a.mitglieder.filter((m) => m.freund === 'ja');
      if (!einladbar.length) { zustand(a, 'fehler', 'nobody accepted the friend request'); return; }

      // 2. Party + Schluessel (vor der Einladung - wer beitritt, ist sofort in der Party mit Schluessel)
      zustand(a, 'party');
      if (c.party) await c.party.leave(false);
      await c.createParty({ maxSize: Math.min(16, a.mitglieder.length + 1) });
      await c.party.setCustomMatchmakingKey(a.schluessel);
      const roh = await c.getRawFortniteParty(c.party.id);
      if (roh?.meta?.['Default:CustomMatchKey_s'] !== a.schluessel) throw new Error('key not in party meta after setting it');

      // 3. Einladen, auf den Beitritt warten (alle 60 s erneut einladen, wer noch fehlt)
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
      const ende = Date.now() + BEITRITT_MS;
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
      if (!drin.length) { await c.party?.leave(false).catch(() => {}); zustand(a, 'fehler', 'nobody joined the party'); return; }

      // 4. Leiter: der Teamchef, wenn er drin ist - sonst wer zuerst drin war
      zustand(a, 'leiter');
      const leiter = drin.some((m) => m.epicId === a.leiter) ? a.leiter : drin[0].epicId;
      a.neuerLeiter = leiter;
      await c.party.promote(leiter);
      await bis(() => c.party?.leader?.id === leiter, 10_000, a);
      if (c.party?.leader?.id !== leiter) throw new Error('leader promotion did not arrive');

      // 5. Verlassen - die Party bleibt mit Schluessel beim Team
      await c.party.leave(false);
      zustand(a, 'fertig', drin.length < a.mitglieder.length ? `${drin.length}/${a.mitglieder.length} joined` : null);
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
    if (u.pathname === '/vorfreunde/abfrage' && req.method === 'POST') {
      const k = await koerper(req);
      const raus = {};
      for (const id of (Array.isArray(k?.ids) ? k.ids : []).slice(0, 5000)) {
        const e = vorfreunde[String(id).replace(/-/g, '').toLowerCase()];
        if (e) raus[e.epicId] = L.vorfreundOeffentlich({ ...e, botName: e.bot !== null ? (bots.get(e.bot)?.name ?? e.botName) : e.botName });
      }
      return json(res, 200, { spieler: raus });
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
    const b = { nr: z.nr, zugang: z, c: null, zustand: 'aus', frei: false, auftrag: null, freunde: new Set(), fehler: null, versuche: 0 };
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
    await Promise.all([...bots.values()].map(async (b) => { try { await b.c?.party?.leave(false); } catch { /* egal */ } try { await b.c?.logout(); } catch { /* egal */ } }));
    process.exit(0);
  };
  process.on('SIGTERM', () => { void ende('SIGTERM'); });
  process.on('SIGINT', () => { void ende('SIGINT'); });
}

if (ARG.includes('--probe')) await probeEins();
else if (ARG.includes('--probe-zwei')) await probeZwei();
else if (!process.env.LOBBY_NUR_BIBLIOTHEK) await dienst();
