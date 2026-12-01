import crypto from 'crypto';
import fs from 'node:fs';
import path from 'node:path';
import { liesJson, schreibJson, aendereJson } from '@/lib/ablage';
import { botToken, liesZugang } from '@/lib/twitchBot';
import { twitchToken } from '@/lib/twitchToken';
import { freundesStatus, type FreundStatus } from '@/lib/epicFreundeStatus';
import { finde, finderCups } from '@/lib/matchFinder';
import { epicNamen } from '@/lib/epicNamenVorrat';
import { nachDienst, epicNamenSuche } from '@/lib/konten';
import { epicZuKanal } from '@/lib/matchIdAuskunft';
import { plane, vermerke, neuerStand, nachrichtText, darfSenden, HEX32 } from '@/lib/twitchMatchIdLogik.mjs';

/*
 * Match-ID im Twitch-Chat des Streamers (Betreiber, 1.12.2026): "Twitch-Chat-Ding bauen - keine Bestaetigung vom Streamer noetig, der Streamer hat
 * OK gesagt ... du schickst sie einfach immer, sobald du sie hast, und 5 Minuten spaeter noch einmal - also immer zweimal."
 * Dazu (1.12.2026): "der Streamer muss NICHTS tun - keine Befehle einrichten, keine Bestaetigung, keine Mod-Rechte". Der Bot ist ein normaler Chatter.
 *
 *   twitch-matchid.json       die Liste (Admin, /admin/match-id-chat): Twitch-Kanal, Epic-Konten, Modus, an/aus, angehalten (mit Grund)
 *   twitch-matchid-log.json   Abschrift von Stand + Protokoll (hoechstens alle 3 min) - die lebende Fassung liegt auf der Platte (unten)
 *
 * Woher die Match-ID kommt: dieselben Quellen wie der Match-ID-Finder - der Status der Freunde des Bot-Kontos "comphub." (XMPP-Dienst, schon auf der
 * Startinsel) und, solange ein Cup laeuft, Epics Bestenliste (nach dem ersten gewerteten Ereignis) ueber lib/matchFinder finde(). Nichts davon wird
 * hier geaendert; gelesen wird nur.
 *
 * Gesendet wird ueber Helix "Send Chat Message" mit dem Token des Bot-Kontos (lib/twitchBot: einmal ueber /api/twitch-bot/verbinden verbunden,
 * Scope user:write:chat; erneuert sich selbst). Mit einem Nutzer-Token braucht das keine Moderatorrechte und keine Freigabe des Streamers. Twitch meldet
 * verworfene Nachrichten (is_sent=false, drop_reason) - dann steht der Grund im Protokoll und der Kanal haelt an, bis der Admin ihn fortsetzt.
 * Sub-only/Emote-only (Helix chat/settings): Nachricht entfaellt, "channel restricted" im Protokoll. Slow-Mode: der Abstand wird eingehalten.
 *
 * Takt: alle 15 s aus instrumentation-node.ts (nur Dienst "web" auf dem Server). Waehrend des Wechsels ohne Ausfall laufen zwei Farben zugleich
 * (deploy/server-compose-web.yml) - gesendet wird nur von der, die den "Halter" in data/.zuletzt (beiden Farben gemeinsam) haelt; der Stand der
 * gesendeten Nachrichten liegt im selben Ordner, die neue Farbe macht also genau dort weiter.
 */

export type ChatModus = 'turniere' | 'br';
export interface ChatStreamer {
  id: string;
  /** Twitch-Login (klein) und Kennung. */
  kanal: string; kanalId: string; name: string;
  /** Die Epic-Konten, deren Matches zaehlen - das eigene zuerst, Mitspieler (Duo/Trio) danach. */
  epicIds: string[];
  an: boolean;
  /** "immer": sofort + 5 min spaeter. */
  immer: boolean;
  /** "auf Nachfrage": antwortet auf "match id" & Co. im Chat. */
  aufAnfrage: boolean;
  modus: ChatModus;
  /** Angehalten, weil Twitch Nachrichten verwarf (gebannt, Follower-only ...) - bis der Admin fortsetzt. */
  pausiert: { grund: string; seit: string } | null;
  angelegt: string;
}
export interface ChatLog { zeit: string; kanal: string; matchId: string | null; grund: 'erste' | 'zweite' | 'test' | 'anfrage' | 'ankuendigung'; ok: boolean; info?: string; text?: string }
interface Stand { kanaele: Record<string, { matches: Array<{ matchId: string; erst: number; zweit: number | null; alt?: boolean }>; zuletzt: number }>; log: ChatLog[] }

const DATEI = 'twitch-matchid.json';
const LOG_DATEI = 'twitch-matchid-log.json';
const ORDNER = path.join(process.cwd(), 'data', '.zuletzt');
const STAND_PLATTE = path.join(ORDNER, 'twitch-matchid-stand.json');
const HALTER_PLATTE = path.join(ORDNER, 'twitch-matchid-halter.json');
const LOG_MAX = 400;
const HALTER_MS = 50_000;

export async function liesListe(): Promise<ChatStreamer[]> {
  const d = await liesJson<{ streamer?: ChatStreamer[] }>(DATEI, { streamer: [] }).catch(() => ({ streamer: [] as ChatStreamer[] }));
  return (d.streamer ?? []).filter((s) => s?.id && s.kanal);
}
async function aendereListe(f: (l: ChatStreamer[]) => void): Promise<ChatStreamer[]> {
  const d = await aendereJson<{ streamer: ChatStreamer[] }>(DATEI, { streamer: [] }, (w) => { w.streamer ??= []; f(w.streamer); });
  return d.streamer;
}

/* ------------------------------------------------------------------ Stand (Platte, Abschrift in der Ablage) */

const g = globalThis as unknown as { __twMatchId?: { stand: Stand | null; abschrift: number; abschriftStand: string; ich: string; verlauf: number[]; laeuft: boolean } };
const Z = (g.__twMatchId ??= { stand: null, abschrift: 0, abschriftStand: '', ich: crypto.randomUUID(), verlauf: [], laeuft: false });

function vonPlatte<T>(datei: string): T | null {
  try { return JSON.parse(fs.readFileSync(datei, 'utf8')) as T; } catch { return null; }
}
function aufPlatte(datei: string, wert: unknown) {
  try {
    fs.mkdirSync(ORDNER, { recursive: true });
    const tmp = `${datei}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(wert));
    fs.renameSync(tmp, datei);
  } catch { /* kein beschreibbarer Ort - dann Speicher und Ablage */ }
}

async function liesStand(): Promise<Stand> {
  // Immer frisch von der Platte: die andere Farbe kann zuletzt gesendet haben.
  const p = vonPlatte<Stand>(STAND_PLATTE);
  if (p?.kanaele) { Z.stand = p; return p; }
  if (Z.stand) return Z.stand;
  const a = await liesJson<Stand | null>(LOG_DATEI, null).catch(() => null);
  Z.stand = a?.kanaele ? a : (neuerStand() as Stand);
  return Z.stand;
}

function speichereStand(s: Stand) {
  s.log = s.log.slice(-LOG_MAX);
  Z.stand = s;
  aufPlatte(STAND_PLATTE, s);
  // Die Ablage ist ein GitHub-Archiv (jeder Schreibvorgang ein Commit): nur bei Aenderung, hoechstens alle 3 min.
  const roh = JSON.stringify(s.log.slice(-5));
  if (roh !== Z.abschriftStand && Date.now() - Z.abschrift > 3 * 60_000) {
    Z.abschrift = Date.now(); Z.abschriftStand = roh;
    void schreibJson(LOG_DATEI, s).catch(() => { Z.abschrift = 0; });
  }
}

/** Nur eine Farbe sendet (siehe oben). true: diese. */
function halterPruefen(): boolean {
  const jetzt = Date.now();
  const h = vonPlatte<{ ich: string; bis: number }>(HALTER_PLATTE);
  if (h && h.ich !== Z.ich && h.bis > jetzt) return false;
  aufPlatte(HALTER_PLATTE, { ich: Z.ich, bis: jetzt + HALTER_MS });
  const nachher = vonPlatte<{ ich: string }>(HALTER_PLATTE);
  return !nachher || nachher.ich === Z.ich;
}

/* ------------------------------------------------------------------ Twitch */

const CLIENT = () => process.env.TWITCH_CLIENT_ID || '';

async function helixApp<T>(weg: string): Promise<T | null> {
  const app = await twitchToken();
  if (!app) return null;
  try {
    const r = await fetch(`https://api.twitch.tv/helix/${weg}`, { headers: { 'Client-Id': CLIENT(), Authorization: `Bearer ${app}` }, cache: 'no-store', signal: AbortSignal.timeout(10_000) });
    return r.ok ? await r.json() as T : null;
  } catch { return null; }
}

/** Twitch-Login -> Kennung und Anzeigename. */
export async function twitchNutzer(login: string): Promise<{ id: string; login: string; name: string } | null> {
  const l = login.trim().toLowerCase().replace(/^.*twitch\.tv\//, '').replace(/[^a-z0-9_]/g, '');
  if (!l) return null;
  const j = await helixApp<{ data?: Array<{ id: string; login: string; display_name: string }> }>(`users?login=${encodeURIComponent(l)}`);
  const u = j?.data?.[0];
  return u ? { id: u.id, login: u.login, name: u.display_name } : null;
}

export interface ChatEinstellung { folgen: boolean; folgenMin: number; langsamSek: number; abo: boolean; emotes: boolean }
const einstellungen = new Map<string, { wert: ChatEinstellung | null; bis: number }>();
/** Die Chat-Einstellungen eines Kanals (oeffentlich, App-Token) - 5 min gemerkt. */
export async function chatEinstellung(kanalId: string): Promise<ChatEinstellung | null> {
  const e = einstellungen.get(kanalId);
  if (e && e.bis > Date.now()) return e.wert;
  const j = await helixApp<{ data?: Array<{ follower_mode?: boolean; follower_mode_duration?: number | null; slow_mode?: boolean; slow_mode_wait_time?: number | null; subscriber_mode?: boolean; emote_mode?: boolean }> }>(`chat/settings?broadcaster_id=${encodeURIComponent(kanalId)}`);
  const d = j?.data?.[0];
  const wert = d ? {
    folgen: !!d.follower_mode, folgenMin: d.follower_mode_duration ?? 0,
    langsamSek: d.slow_mode ? d.slow_mode_wait_time ?? 0 : 0, abo: !!d.subscriber_mode, emotes: !!d.emote_mode,
  } : null;
  einstellungen.set(kanalId, { wert, bis: Date.now() + (wert ? 5 * 60_000 : 60_000) });
  return wert;
}

export type SendeErgebnis = { ok: true } | { ok: false; grund: string; anhalten: boolean };

/** Eine Nachricht als Bot senden (Helix Send Chat Message). Ohne Moderatorrechte: Twitch prueft wie bei jedem Chatter. */
export async function sendeChat(kanalId: string, text: string): Promise<SendeErgebnis> {
  const z = await botToken();
  if (!z) return { ok: false, grund: 'Bot account not connected (or token expired) - reconnect it on this page', anhalten: false };
  if (!z.scopes?.includes('user:write:chat')) return { ok: false, grund: 'Bot token lacks user:write:chat - reconnect the bot account', anhalten: false };
  try {
    const r = await fetch('https://api.twitch.tv/helix/chat/messages', {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(10_000),
      headers: { 'Client-Id': CLIENT(), Authorization: `Bearer ${z.access}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ broadcaster_id: kanalId, sender_id: z.id, message: text.slice(0, 480) }),
    });
    const j = await r.json().catch(() => ({})) as { data?: Array<{ is_sent?: boolean; drop_reason?: { code?: string; message?: string } | null }>; message?: string };
    if (r.ok) {
      const d = j.data?.[0];
      if (d?.is_sent === false) {
        const grund = [d.drop_reason?.code, d.drop_reason?.message].filter(Boolean).join(': ') || 'dropped by Twitch';
        return { ok: false, grund, anhalten: true };
      }
      return { ok: true };
    }
    // 403: gebannt/gesperrt in diesem Kanal - anhalten. 401: Token ungueltig - nicht anhalten (gilt fuer alle Kanaele, Admin verbindet neu).
    const grund = `HTTP ${r.status}${j.message ? `: ${j.message}` : ''}`;
    return { ok: false, grund, anhalten: r.status === 403 };
  } catch (e) {
    return { ok: false, grund: `no answer from Twitch (${(e as Error).message})`, anhalten: false };
  }
}

/** Darf jetzt in diesen Kanal gesendet werden (gemeinsame Bremse + Slow-Mode)? Sonst im naechsten Takt. */
function bremse(stand: Stand, kanalId: string, e: ChatEinstellung | null, jetzt: number): boolean {
  if (!darfSenden(Z.verlauf, jetzt)) return false;
  const zuletzt = stand.kanaele[kanalId]?.zuletzt ?? 0;
  return jetzt - zuletzt >= Math.max(2, (e?.langsamSek ?? 0) + 1) * 1000;
}

function protokoll(stand: Stand, e: Omit<ChatLog, 'zeit'>) {
  stand.log.push({ zeit: new Date().toISOString(), ...e });
  console.log(`[Match-ID-Chat] ${e.kanal} ${e.grund} ${e.matchId ?? ''} ${e.ok ? 'gesendet' : `NICHT gesendet: ${e.info ?? ''}`}`);
}

const angehaltenJetzt = new Set<string>();
async function anhalten(streamerId: string, grund: string) {
  angehaltenJetzt.add(streamerId);
  await aendereListe((l) => { const s = l.find((x) => x.id === streamerId); if (s) s.pausiert = { grund: grund.slice(0, 200), seit: new Date().toISOString() }; }).catch(() => {});
}

/** Senden mit allen Pruefungen und Protokoll. Zurueck: gesendet (true), entfallen (false) oder spaeter (null - Bremse). */
async function sendeMitPruefung(stand: Stand, s: ChatStreamer, text: string, matchId: string | null, grund: ChatLog['grund'], ohneBremse = false): Promise<boolean | null> {
  const jetzt = Date.now();
  const e = await chatEinstellung(s.kanalId);
  if (e?.abo || e?.emotes) {
    protokoll(stand, { kanal: s.kanal, matchId, grund, ok: false, info: `channel restricted (${e.abo ? 'subscriber-only' : 'emote-only'} mode) - skipped` });
    return false;
  }
  if (!ohneBremse && !bremse(stand, s.kanalId, e, jetzt)) return null;
  Z.verlauf = [...Z.verlauf.filter((t) => jetzt - t < 60_000), jetzt];
  const r = await sendeChat(s.kanalId, text);
  const k = (stand.kanaele[s.kanalId] ??= { matches: [], zuletzt: 0 });
  k.zuletzt = jetzt;
  if (r.ok) { protokoll(stand, { kanal: s.kanal, matchId, grund, ok: true, text }); return true; }
  const hinweis = r.anhalten && e?.folgen ? ` (follower-only mode${e.folgenMin ? ` ${e.folgenMin} min` : ''}: the bot account must follow this channel)` : '';
  protokoll(stand, { kanal: s.kanal, matchId, grund, ok: false, info: `${r.grund}${hinweis}${r.anhalten ? ' - channel paused' : ''}`, text });
  if (r.anhalten) await anhalten(s.id, `${r.grund}${hinweis}`);
  return false;
}

/* ------------------------------------------------------------------ Takt */

interface LiveAngabe { matchId: string; quelle: string; seit: string | null; zeile?: string; playlist?: string | null }
let letzteBestenliste = 0;
let bestenlisteGemerkt = new Map<string, LiveAngabe>();

/** Die laufenden Sitzungen der Konten: Freund-Status (sofort) und, solange ein Cup laeuft, Epics Bestenliste (hoechstens alle 20 s). */
export async function liveSitzungen(ids: string[]): Promise<Map<string, LiveAngabe>> {
  const raus = new Map<string, LiveAngabe>();
  const { freunde } = await freundesStatus().catch(() => ({ freunde: new Map<string, FreundStatus>() }));
  if (Date.now() - letzteBestenliste >= 20_000) {
    letzteBestenliste = Date.now();
    bestenlisteGemerkt = new Map();
    const laeuft = (await finderCups().catch(() => [])).some((c) => c.live);
    if (laeuft) {
      const r = await finde(ids).catch(() => null);
      for (const [id, s] of Object.entries(r?.spieler ?? {})) {
        if (s.live?.matchId) bestenlisteGemerkt.set(id, { matchId: s.live.matchId, quelle: s.live.quelle, seit: s.live.seit, playlist: s.live.playlist });
      }
    }
  }
  for (const id of ids) {
    const f = freunde.get(id);
    const b = bestenlisteGemerkt.get(id);
    // Der Freund-Status ist der frischeste (Epic schickt ihn im Augenblick des Wechsels); die Bestenliste nur, wo er nichts hat.
    if (f?.sessionId) raus.set(id, { matchId: f.sessionId, quelle: 'freund', seit: f.seit, zeile: f.zeile, playlist: f.playlist });
    else if (b) raus.set(id, b);
  }
  return raus;
}

/** Ein Takt (alle 15 s): neue Match-IDs senden, die zweite Nachricht 5 min spaeter. */
export async function matchIdChatTakt(): Promise<void> {
  if (Z.laeuft) return;
  Z.laeuft = true;
  try {
    const liste = (await liesListe()).filter((s) => s.an && s.kanalId && s.epicIds.length && !s.pausiert && s.immer);
    if (!liste.length) return;
    if (!halterPruefen()) return;
    angehaltenJetzt.clear();
    const ids = [...new Set(liste.flatMap((s) => s.epicIds))];
    const live = await liveSitzungen(ids);
    const stand = await liesStand();
    const aktionen = plane(stand, liste, live, Date.now()) as Array<{ streamerId: string; kanalId: string; kanal: string; matchId: string; grund: 'erste' | 'zweite' }>;
    for (const a of aktionen) {
      const s = liste.find((x) => x.id === a.streamerId);
      if (!s) continue;
      const r = await sendeMitPruefung(stand, s, nachrichtText(a.matchId), a.matchId, a.grund);
      if (r === null) continue; // gebremst - im naechsten Takt
      vermerke(stand, a, Date.now());
      // Twitch verwarf die Nachricht (gebannt, Follower-only ...): in diesem Takt nichts mehr an diesen Kanal.
      if (r === false && angehaltenJetzt.has(s.id)) liste.splice(liste.indexOf(s), 1);
    }
    speichereStand(stand);
  } catch (e) {
    console.warn(`[Match-ID-Chat] Takt: ${(e as Error)?.message ?? e}`);
  } finally { Z.laeuft = false; }
}

/* ------------------------------------------------------------------ Admin */

export async function protokollLesen(): Promise<ChatLog[]> {
  const s = await liesStand();
  return [...s.log].reverse().slice(0, 150);
}

/** Probe-Nachricht (Knopf "Send test message") - ohne Bremse, nur fuer einen eingetragenen Kanal. */
export async function testSenden(id: string): Promise<{ ok: boolean; info: string }> {
  const s = (await liesListe()).find((x) => x.id === id);
  if (!s?.kanalId) return { ok: false, info: 'Unknown channel' };
  const stand = await liesStand();
  const r = await sendeMitPruefung(stand, s, 'CompHub test message - match IDs will appear here automatically.', null, 'test', true);
  speichereStand(stand);
  const letzte = stand.log[stand.log.length - 1];
  return { ok: !!r, info: r ? 'Sent' : letzte?.info ?? 'Not sent' };
}

/** Epic-Konto aus Eingabe: 32-stellige Kennung, oder ein Name aus dem Namensvorrat bzw. den verknuepften Konten. */
export async function epicAusEingabe(roh: string): Promise<string | null> {
  const t = roh.trim().replace(/-/g, '').toLowerCase();
  if (HEX32.test(t)) return t;
  const name = roh.trim().toLowerCase();
  if (!name) return null;
  const v = await epicNamen().catch(() => ({} as Record<string, string>));
  const treffer = Object.entries(v).find(([, n]) => n.toLowerCase() === name)?.[0];
  if (treffer) return treffer;
  const k = await epicNamenSuche(name, 5).catch(() => []);
  return k.find((x) => x.epicName.toLowerCase() === name)?.epicId ?? null;
}

/** Vorschlag fuer das Epic-Konto eines Kanals: das mit Twitch und Epic verknuepfte CompHub-Konto des Streamers, sonst das Spielerprofil. */
export async function epicVorschlag(kanalId: string, login: string): Promise<string | null> {
  const k = await nachDienst('twitch', kanalId).catch(() => null);
  const ausKonto = k?.epicId ? k.epicId.replace(/-/g, '').toLowerCase() : null;
  if (ausKonto && HEX32.test(ausKonto)) return ausKonto;
  return epicZuKanal(login.toLowerCase()).catch(() => null);
}

export async function eintragen(e: { id?: string; kanal: string; epic: string[]; an?: boolean; immer?: boolean; aufAnfrage?: boolean; modus?: string }): Promise<{ ok: true; liste: ChatStreamer[] } | { ok: false; fehler: string }> {
  const nutzer = await twitchNutzer(e.kanal);
  if (!nutzer) return { ok: false, fehler: 'Twitch channel not found' };
  const ids: string[] = [];
  for (const roh of e.epic.filter((x) => x.trim())) {
    const id = await epicAusEingabe(roh);
    if (!id) return { ok: false, fehler: `Epic account not found: ${roh.slice(0, 40)} (use the 32-character Epic account ID)` };
    if (!ids.includes(id)) ids.push(id);
  }
  if (!ids.length) {
    const v = await epicVorschlag(nutzer.id, nutzer.login);
    if (!v) return { ok: false, fehler: 'No Epic account given and none linked to this channel - enter the Epic account ID' };
    ids.push(v);
  }
  const liste = await aendereListe((l) => {
    const alt = l.find((x) => (e.id && x.id === e.id) || x.kanalId === nutzer.id);
    const neu: ChatStreamer = {
      id: alt?.id ?? crypto.randomUUID().slice(0, 8), kanal: nutzer.login, kanalId: nutzer.id, name: nutzer.name, epicIds: ids.slice(0, 4),
      an: e.an ?? alt?.an ?? true, immer: e.immer ?? alt?.immer ?? true, aufAnfrage: e.aufAnfrage ?? alt?.aufAnfrage ?? false,
      modus: e.modus === 'br' ? 'br' : 'turniere', pausiert: alt?.pausiert ?? null, angelegt: alt?.angelegt ?? new Date().toISOString(),
    };
    const i = l.findIndex((x) => x.id === neu.id);
    if (i >= 0) l[i] = neu; else l.push(neu);
  });
  return { ok: true, liste };
}

export async function schalten(id: string, aenderung: { an?: boolean; immer?: boolean; aufAnfrage?: boolean; modus?: string; fortsetzen?: boolean; loeschen?: boolean }): Promise<ChatStreamer[]> {
  return aendereListe((l) => {
    const i = l.findIndex((x) => x.id === id);
    if (i < 0) return;
    if (aenderung.loeschen) { l.splice(i, 1); return; }
    const s = l[i];
    if (typeof aenderung.an === 'boolean') s.an = aenderung.an;
    if (typeof aenderung.immer === 'boolean') s.immer = aenderung.immer;
    if (typeof aenderung.aufAnfrage === 'boolean') s.aufAnfrage = aenderung.aufAnfrage;
    if (aenderung.modus === 'br' || aenderung.modus === 'turniere') s.modus = aenderung.modus;
    if (aenderung.fortsetzen) s.pausiert = null;
  });
}

/** Fuer die Admin-Karte: Bot-Konto, Liste mit Namen und Chat-Einstellungen, Protokoll. */
export async function adminStand() {
  const [zugang, liste, log, namen] = await Promise.all([liesZugang(), liesListe(), protokollLesen(), epicNamen().catch(() => ({} as Record<string, string>))]);
  const streamer = await Promise.all(liste.map(async (s) => ({ ...s, epicNamen: s.epicIds.map((id) => namen[id] ?? null), chat: await chatEinstellung(s.kanalId).catch(() => null) })));
  return {
    bot: zugang ? { login: zugang.login, scopesOk: zugang.scopes?.includes('user:write:chat') ?? false } : null,
    streamer, log,
  };
}
