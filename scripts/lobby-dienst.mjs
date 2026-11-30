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

/** Ein fnbr-Client fuer einen Bot. protokoll(eintrag) bekommt jede HTTP-Antwort (Methode, Pfad ohne Query, Status, ms) - ohne Kopfzeilen. */
export async function botClient(zugang, { protokoll, maxSize = 4 } = {}) {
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
      protokoll({ m: String(cfg?.method ?? 'GET').toUpperCase(), p: p.replace(/[0-9a-f]{32}/gi, (x) => kurz(x)), s: res?.status ?? 0, ms: Math.round(ms ?? 0), code: res?.data?.errorCode ?? null });
    });
    c.on('http:error', (_id, cfg, err) => protokoll({ m: String(cfg?.method ?? 'GET').toUpperCase(), p: String(cfg?.url ?? '').split('?')[0].replace(/[0-9a-f]{32}/gi, (x) => kurz(x)), s: 0, fehler: err?.message ?? String(err) }));
  }
  return { c, Enums };
}

/** Fehler knapp fuer Protokoll/Status: Epic-Code + Meldung, nie Token. */
export function fehlerText(e) {
  const code = e?.code ?? e?.errorCode ?? '';
  const status = e?.httpStatus ?? e?.response?.status ?? '';
  const msg = String(e?.message ?? e ?? '').replace(/bearer\s+\S+/gi, 'bearer ***').slice(0, 300);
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

if (ARG.includes('--probe')) await probeEins();
else if (ARG.includes('--probe-zwei')) await probeZwei();
