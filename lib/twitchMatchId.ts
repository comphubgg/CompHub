import crypto from 'crypto';
import fs from 'node:fs';
import path from 'node:path';
import { liesJson, schreibJson, aendereJson } from '@/lib/ablage';
import { botToken, botClientId, liesZugang, pruefeBotToken } from '@/lib/twitchBot';
import { twitchToken } from '@/lib/twitchToken';
import { freundesStatus, type FreundStatus } from '@/lib/epicFreundeStatus';
import { finde, finderCups } from '@/lib/matchFinder';
import { epicNamen } from '@/lib/epicNamenVorrat';
import { nachDienst, epicNamenSuche } from '@/lib/konten';
import { epicZuKanal } from '@/lib/matchIdAuskunft';
import { gecacht, holeSeite } from '@/lib/epicCups';
import { GET as katalogAbruf } from '@/app/api/cup-catalog/route';
import {
  plane, vermerke, neuerStand, nachrichtText, darfSenden, istAnfrage, aktuellesMatch, ankuendigungFaellig, ankuendigungVermerken, ankuendigungText, antwortText, darfAusloesen, fensterLage, cupPasst, CUP_EIN, CUP_AUS, HEX32,
} from '@/lib/twitchMatchIdLogik.mjs';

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
  /** "auf Nachfrage": antwortet auf !matchid / !mid im Chat. */
  aufAnfrage: boolean;
  /** Wer !matchid ausloesen darf: 'mods' (Streamer, Mods, VIPs, "Allowed Twitch users" - Voreinstellung) oder 'alle'. */
  wer?: 'mods' | 'alle';
  /** Die Ankuendigung vor dem Cup (Voreinstellung an). */
  ankuendigung?: boolean;
  /**
   * Woher die Match-ID kommt (Betreiber, 1.12.2026): 'spieler' - die eingetragenen Epic-Konten; 'cup' - das laufende Spiel eines passenden Cup-Fensters
   * (Region, nur Finale = eine Lobby, nur grosse Cups), ohne eingetragene Spieler. Fehlt: 'spieler' (Eintraege von vorher).
   */
  quelle?: 'spieler' | 'cup';
  cup?: { regionen: string[]; runden: 'finale' | 'alle' };
  modus: ChatModus;
  /** Angehalten, weil Twitch Nachrichten verwarf (gebannt, Follower-only ...) - bis der Admin fortsetzt. */
  pausiert: { grund: string; seit: string } | null;
  angelegt: string;
}
export interface ChatLog { zeit: string; kanal: string; matchId: string | null; grund: 'erste' | 'zweite' | 'test' | 'anfrage' | 'ankuendigung'; ok: boolean; info?: string; text?: string }
interface Stand { kanaele: Record<string, { matches: Array<{ matchId: string; erst: number; zweit: number | null; alt?: boolean }>; zuletzt: number; angekuendigt?: string[] }>; log: ChatLog[] }

const DATEI = 'twitch-matchid.json';
const LOG_DATEI = 'twitch-matchid-log.json';
const ORDNER = path.join(process.cwd(), 'data', '.zuletzt');
const STAND_PLATTE = path.join(ORDNER, 'twitch-matchid-stand.json');
const HALTER_PLATTE = path.join(ORDNER, 'twitch-matchid-halter.json');
const LOG_MAX = 400;
const HALTER_MS = 50_000;

/*
 * Die Datei: { aktiv, erlaubt, streamer }. aktiv=false ("Bot paused", Betreiber 1.12.2026): nirgends wird etwas gesendet - keine Match-IDs, keine
 * Antworten, keine Ankuendigungen, keine Probe-Nachricht; Liste und Einstellungen bleiben. erlaubt: Twitch-Logins, die !matchid immer ausloesen duerfen.
 */
interface Datei { aktiv?: boolean; erlaubt?: string[]; cupEin?: string[]; cupAus?: string[]; streamer: ChatStreamer[] }
export async function liesDatei(): Promise<{ aktiv: boolean; erlaubt: string[]; cupEin: string[]; cupAus: string[]; streamer: ChatStreamer[] }> {
  const d = await liesJson<Partial<Datei>>(DATEI, { streamer: [] }).catch(() => ({ streamer: [] as ChatStreamer[] } as Partial<Datei>));
  return {
    aktiv: d.aktiv !== false, erlaubt: (d.erlaubt ?? []).filter(Boolean),
    cupEin: d.cupEin ?? [...CUP_EIN], cupAus: d.cupAus ?? [...CUP_AUS],
    streamer: (d.streamer ?? []).filter((s) => s?.id && s.kanal),
  };
}
export async function liesListe(): Promise<ChatStreamer[]> {
  return (await liesDatei()).streamer;
}
async function aendereListe(f: (l: ChatStreamer[]) => void): Promise<ChatStreamer[]> {
  const d = await aendereJson<Datei>(DATEI, { streamer: [] }, (w) => { w.streamer ??= []; f(w.streamer); });
  return d.streamer;
}
/** Der Hauptschalter und die erlaubten Twitch-Konten. */
export async function setzeAllgemein(a: { aktiv?: boolean; erlaubt?: string[]; cupEin?: string[]; cupAus?: string[] }): Promise<void> {
  const woerter = (l: string[]) => [...new Set(l.map((x) => x.trim().slice(0, 40)).filter(Boolean))].slice(0, 30);
  await aendereJson<Datei>(DATEI, { streamer: [] }, (w) => {
    if (a.cupEin) w.cupEin = woerter(a.cupEin);
    if (a.cupAus) w.cupAus = woerter(a.cupAus);
    if (typeof a.aktiv === 'boolean') w.aktiv = a.aktiv;
    if (a.erlaubt) w.erlaubt = [...new Set(a.erlaubt.map((x) => x.trim().toLowerCase().replace(/^@/, '').replace(/[^a-z0-9_]/g, '')).filter(Boolean))].slice(0, 50);
  });
}

/* ------------------------------------------------------------------ Stand (Platte, Abschrift in der Ablage) */

const g = globalThis as unknown as { __twMatchId?: { stand: Stand | null; abschrift: number; abschriftStand: string; ich: string; verlauf: number[]; laeuft: boolean; halter: boolean; liveFenster: string[] } };
const Z = (g.__twMatchId ??= { stand: null, abschrift: 0, abschriftStand: '', ich: crypto.randomUUID(), verlauf: [], laeuft: false, halter: false, liveFenster: [] });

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

/** Der Stand: im Speicher dieses Prozesses; frisch von der Platte, wenn eine andere Farbe zuletzt gesendet haben kann (frisch = true). */
async function liesStand(frisch = false): Promise<Stand> {
  if (!frisch && Z.stand) return Z.stand;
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
export async function sendeChat(kanalId: string, text: string, antwortAuf?: string): Promise<SendeErgebnis> {
  const z = await botToken();
  if (!z) return { ok: false, grund: 'Bot account not connected (or token expired) - reconnect it on this page', anhalten: false };
  if (!z.scopes?.includes('user:write:chat')) return { ok: false, grund: 'Bot token lacks user:write:chat - reconnect the bot account', anhalten: false };
  // Genau die Client-Id der Anwendung, die das Bot-Token ausstellte (lib/twitchBot botClientId) - sonst 401 "Client ID and OAuth token do not match".
  const client = await botClientId(z);
  try {
    const r = await fetch('https://api.twitch.tv/helix/chat/messages', {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(10_000),
      headers: { 'Client-Id': client, Authorization: `Bearer ${z.access}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ broadcaster_id: kanalId, sender_id: z.id, message: text.slice(0, 480), ...(antwortAuf ? { reply_parent_message_id: antwortAuf } : {}) }),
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

/** Darf jetzt in diesen Kanal gesendet werden (gemeinsame Bremse + Slow-Mode)? Fehlen nur bis zu 3 s, wird gewartet; sonst im naechsten Takt. */
async function bremse(stand: Stand, kanalId: string, e: ChatEinstellung | null): Promise<boolean> {
  const zuletzt = stand.kanaele[kanalId]?.zuletzt ?? 0;
  const fehlt = zuletzt + Math.max(2, (e?.langsamSek ?? 0) + 1) * 1000 - Date.now();
  if (fehlt > 3_000) return false;
  if (fehlt > 0) await new Promise((r) => setTimeout(r, fehlt));
  return darfSenden(Z.verlauf, Date.now());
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
async function sendeMitPruefung(stand: Stand, s: ChatStreamer, text: string, matchId: string | null, grund: ChatLog['grund'], ohneBremse = false, antwortAuf?: string): Promise<boolean | null> {
  const e = await chatEinstellung(s.kanalId);
  if (e?.abo || e?.emotes) {
    protokoll(stand, { kanal: s.kanal, matchId, grund, ok: false, info: `channel restricted (${e.abo ? 'subscriber-only' : 'emote-only'} mode) - skipped` });
    return false;
  }
  if (!ohneBremse && !(await bremse(stand, s.kanalId, e))) return null;
  const jetzt = Date.now();
  Z.verlauf = [...Z.verlauf.filter((t) => jetzt - t < 60_000), jetzt];
  const r = await sendeChat(s.kanalId, text, antwortAuf);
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
    const fenster = (await finderCups().catch(() => [])).filter((c) => c.live).map((c) => c.windowId);
    Z.liveFenster = fenster;
    if (fenster.length) {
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

/* ------------------------------------------------------------------ Quelle "Cup" */

interface KFenster { status?: string; begin?: number; end?: number; eventId: string; windowId: string; region: string; istFinale?: boolean; qualifiziert?: number | null; playlist?: string }
interface CupLage { windowId: string; region: string; titel: string; eindeutig: boolean; grund: string | null; aktuell: { matchId: string; spiel: number; seit: string | null; quelle: string } | null }

async function katalogCups(): Promise<Array<{ titel: string; art: string; fenster: KFenster[] }>> {
  return gecacht('twmid|katalog', 60_000, async () => {
    const k = await (await katalogAbruf(new Request('http://localhost/api/cup-catalog?modus=alle'))).json() as {
      cups?: Array<{ titel?: string; art?: string; regionen?: Record<string, KFenster[]> }>;
    };
    return (k.cups ?? []).map((c) => ({ titel: c.titel ?? '', art: c.art ?? '', fenster: Object.values(c.regionen ?? {}).flat() }));
  });
}

/** Alle laufenden Fenster passender Cups in diesen Regionen - mit Lage (eine Lobby?, laufendes Spiel). 10 s gemerkt. */
export async function cupLagen(ein: string[], aus: string[], regionen: string[]): Promise<CupLage[]> {
  const r = [...new Set(regionen)].sort();
  return gecacht(`twmid|lagen|${ein.join(',')}|${aus.join(',')}|${r.join(',')}`, 10_000, async () => {
    const [cups, fr] = await Promise.all([katalogCups().catch(() => []), freundesStatus().catch(() => null)]);
    const freunde = fr?.freunde ?? new Map<string, FreundStatus>();
    const raus: CupLage[] = [];
    for (const c of cups) {
      if (!cupPasst(c, ein, aus)) continue;
      for (const w of c.fenster) {
        if (w.status !== 'live' || !r.includes(w.region)) continue;
        const seite = await holeSeite(w.eventId, w.windowId, 0, true).catch(() => null);
        const lage = fensterLage({ fenster: w, alle: c.fenster, seite, freunde }) as Omit<CupLage, 'windowId' | 'region' | 'titel'>;
        raus.push({ windowId: w.windowId, region: w.region, titel: c.titel, ...lage });
      }
    }
    return raus;
  });
}

/** Das laufende Spiel fuer einen Streamer mit Quelle "Cup": nur wenn genau EIN passendes Fenster eine eindeutige Match-ID hat. */
function cupMatch(s: ChatStreamer, lagen: CupLage[]): (LiveAngabe & { spiel: number }) | null {
  const reg = s.cup?.regionen?.length ? s.cup.regionen : ['EU'];
  const passend = lagen.filter((l) => reg.includes(l.region) && l.eindeutig && l.aktuell);
  if (new Set(passend.map((l) => l.aktuell!.matchId)).size !== 1) return null;
  const a = passend[0].aktuell!;
  // "quelle bestenliste": das Fenster ist ein Turnier - zaehlt in jedem Modus.
  return { matchId: a.matchId, quelle: 'bestenliste', seit: a.seit, spiel: a.spiel };
}

const ALLE_REGIONEN = ['EU', 'NAC', 'NAW', 'BR', 'ASIA', 'ME', 'OCE'];

/**
 * Die laufenden Spiele aller Streamer als Map fuer plane(): Quelle "Spieler" ueber ihre Epic-Konten, Quelle "Cup" ueber einen Platzhalter
 * "cup:<id>" (der Streamer bekommt ihn als einziges Konto). Bei "alle Runden" und eingetragenen Spielern: ohne eindeutiges Fenster die Spieler.
 */
async function lageFuer(liste: ChatStreamer[], ein: string[], aus: string[]): Promise<{ eff: ChatStreamer[]; live: Map<string, LiveAngabe>; spiel: Map<string, number> }> {
  const cupListe = liste.filter((s) => s.quelle === 'cup');
  const lagen = cupListe.length ? await cupLagen(ein, aus, cupListe.flatMap((s) => (s.cup?.regionen?.length ? s.cup.regionen : ['EU'])).filter((x) => ALLE_REGIONEN.includes(x))).catch(() => []) : [];
  const ids = [...new Set(liste.filter((s) => s.quelle !== 'cup' || s.cup?.runden === 'alle').flatMap((s) => s.epicIds))];
  const live = ids.length ? await liveSitzungen(ids) : new Map<string, LiveAngabe>();
  const spiel = new Map<string, number>();
  const eff = liste.map((s) => {
    if (s.quelle !== 'cup') return s;
    const m = cupMatch(s, lagen);
    if (m) {
      const platz = `cup:${s.id}`;
      live.set(platz, m); spiel.set(m.matchId, m.spiel);
      return { ...s, epicIds: [platz] };
    }
    return s.cup?.runden === 'alle' && s.epicIds.length ? s : { ...s, epicIds: [] };
  });
  return { eff, live, spiel };
}

/** Wie viele Freunde des Bot-Kontos "comphub." gerade in genau dieser Sitzung sind (Lobby) - null, wenn der Status nicht zu haben ist. */
async function freundeInLobby(matchId: string): Promise<number | null> {
  const r = await freundesStatus().catch(() => null);
  if (!r?.verbunden) return null;
  return [...r.freunde.values()].filter((f) => f.sessionId === matchId).length;
}

/** Ein Takt (alle 15 s): neue Match-IDs senden (vor der ersten eines Cups die Ankuendigung), die zweite Nachricht 5 min spaeter, den Chat-Leser abgleichen. */
export async function matchIdChatTakt(): Promise<void> {
  if (Z.laeuft) return;
  Z.laeuft = true;
  try {
    const datei = await liesDatei();
    const alle = datei.aktiv ? datei.streamer.filter((s) => s.an && s.kanalId && (s.epicIds.length || s.quelle === 'cup') && !s.pausiert) : [];
    if (!alle.length) { Z.halter = false; leserAbgleich([], null); return; }
    L.erlaubt = datei.erlaubt; L.cupEin = datei.cupEin; L.cupAus = datei.cupAus;
    const warHalter = Z.halter;
    Z.halter = halterPruefen();
    if (!Z.halter) { leserAbgleich([], null); return; }
    leserAbgleich(alle.filter((s) => s.aufAnfrage), await liesZugang());
    const gewollt = alle.filter((s) => s.immer);
    if (!gewollt.length) return;
    angehaltenJetzt.clear();
    const { eff: liste, live, spiel } = await lageFuer(gewollt, datei.cupEin, datei.cupAus);
    const stand = await liesStand(!warHalter);
    const aktionen = plane(stand, liste, live, Date.now()) as Array<{ streamerId: string; kanalId: string; kanal: string; matchId: string; grund: 'erste' | 'zweite' }>;
    for (const a of aktionen) {
      const s = liste.find((x) => x.id === a.streamerId);
      if (!s) continue;
      // Vor der ersten Match-ID eines Cups (einmal je Cup-Fenster und Kanal): die Ankuendigung - nur die Zahl der verbundenen Spieler in der Lobby.
      if (a.grund === 'erste' && s.ankuendigung !== false && aktuellesMatch(s.epicIds, live, 'turniere')?.matchId === a.matchId && ankuendigungFaellig(stand, a.kanalId, Z.liveFenster)) {
        const n = await freundeInLobby(a.matchId);
        const r0 = await sendeMitPruefung(stand, s, ankuendigungText(n), a.matchId, 'ankuendigung');
        if (r0 === null) continue;
        ankuendigungVermerken(stand, a.kanalId, Z.liveFenster);
        if (r0 === false && angehaltenJetzt.has(s.id)) { liste.splice(liste.indexOf(s), 1); continue; }
      }
      const r = await sendeMitPruefung(stand, s, nachrichtText(a.matchId, spiel.get(a.matchId) ?? null), a.matchId, a.grund);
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

/* ------------------------------------------------------------------ Chat lesen (auf Nachfrage) */

/*
 * "Auf Nachfrage": schreibt jemand im Chat "match id", "!matchid", "brauche die match id" ... oder nennt den Bot, antwortet er mit der aktuellen
 * Match-ID. Gelesen wird der oeffentliche Chat anonym ueber Twitchs IRC (wie scripts/twitch-statistik.mjs, "justinfan") - der Streamer muss dafuer
 * nichts freigeben, der Bot braucht keine Moderatorrechte. Nur der Prozess, der den Halter hat, liest und antwortet. Je Kanal hoechstens alle 30 s.
 */
interface Leser { erlaubt?: string[]; cupEin?: string[]; cupAus?: string[]; ws: WebSocket | null; offen: boolean; drin: Set<string>; wunsch: Map<string, ChatStreamer>; abklingen: Map<string, number>; bot: { id: string; login: string } | null; neu: ReturnType<typeof setTimeout> | null }
const gl = globalThis as unknown as { __twMatchIdLeser?: Leser };
const L: Leser = (gl.__twMatchIdLeser ??= { ws: null, offen: false, drin: new Set(), wunsch: new Map(), abklingen: new Map(), bot: null, neu: null });
const ABKLINGEN_MS = 30_000;

function leserAbgleich(liste: ChatStreamer[], bot: { id: string; login: string } | null) {
  L.wunsch = new Map(liste.map((s) => [s.kanal.toLowerCase(), s]));
  L.bot = bot ? { id: bot.id, login: bot.login } : null;
  if (!L.wunsch.size) {
    if (L.ws) { const w = L.ws; L.ws = null; L.offen = false; L.drin.clear(); try { w.close(); } catch { /* schon zu */ } }
    return;
  }
  if (!L.ws) { verbindeLeser(); return; }
  if (!L.offen) return;
  for (const k of L.wunsch.keys()) if (!L.drin.has(k)) { L.ws.send(`JOIN #${k}`); L.drin.add(k); }
  for (const k of [...L.drin]) if (!L.wunsch.has(k)) { L.ws.send(`PART #${k}`); L.drin.delete(k); }
}

function verbindeLeser() {
  if (typeof WebSocket === 'undefined' || L.ws) return;
  const ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443');
  L.ws = ws;
  ws.addEventListener('open', () => {
    L.offen = true; L.drin.clear();
    ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
    ws.send('PASS SCHMOOPIIE');
    ws.send(`NICK justinfan${10000 + Math.floor(Math.random() * 80000)}`);
    for (const k of L.wunsch.keys()) { ws.send(`JOIN #${k}`); L.drin.add(k); }
  });
  ws.addEventListener('message', (ev) => {
    for (const zeile of String(ev.data).split('\r\n')) {
      if (!zeile) continue;
      if (zeile.startsWith('PING')) { ws.send(zeile.replace('PING', 'PONG')); continue; }
      const m = /^(?:@(\S+) )?:(\w+)!\S+ PRIVMSG #(\w+) :(.*)$/.exec(zeile);
      if (!m) continue;
      const tags = Object.fromEntries((m[1] ?? '').split(';').map((t) => { const i = t.indexOf('='); return [t.slice(0, i), t.slice(i + 1)]; }));
      void nachricht(m[3].toLowerCase(), m[2].toLowerCase(), tags['user-id'] ?? '', tags.id ?? '', m[4], tags.badges ?? '', tags.mod ?? '').catch(() => {});
    }
  });
  ws.addEventListener('close', () => {
    if (L.ws !== ws) return;
    L.ws = null; L.offen = false; L.drin.clear();
    // Neu verbinden, solange noch Kanaele gewuenscht sind (der naechste Takt gleicht ab).
    if (L.neu) clearTimeout(L.neu);
    L.neu = setTimeout(() => { L.neu = null; if (L.wunsch.size && Z.halter) verbindeLeser(); }, 5_000);
  });
  ws.addEventListener('error', () => { /* close folgt */ });
}

async function nachricht(kanal: string, wer: string, werId: string, nachrichtId: string, text: string, badges: string, mod: string) {
  const s = L.wunsch.get(kanal);
  if (!s || !Z.halter) return;
  if (L.bot && (werId === L.bot.id || wer === L.bot.login.toLowerCase())) return;
  // Nur "!matchid" / "!mid" am Anfang, und nur von Streamer, Mods, VIPs und den eingetragenen Konten (ausser "everyone").
  if (!istAnfrage(text) || !darfAusloesen({ login: wer, badges, mod }, s.wer ?? 'mods', L.erlaubt ?? [])) return;
  const jetzt = Date.now();
  if ((L.abklingen.get(kanal) ?? 0) > jetzt) return;
  const { eff, live, spiel } = await lageFuer([s], L.cupEin ?? [...CUP_EIN], L.cupAus ?? [...CUP_AUS]);
  const akt = aktuellesMatch(eff[0].epicIds, live, s.modus);
  // Kein laufendes Match: keine Antwort (Betreiber: "stay silent when there's nothing").
  const antwort = antwortText(akt?.matchId ?? null, akt ? spiel.get(akt.matchId) ?? null : null);
  if (!antwort || !akt) return;
  L.abklingen.set(kanal, jetzt + ABKLINGEN_MS);
  const stand = await liesStand();
  const r = await sendeMitPruefung(stand, s, antwort, akt.matchId, 'anfrage', false, nachrichtId || undefined);
  if (r === null) { L.abklingen.delete(kanal); return; }
  speichereStand(stand);
}

/* ------------------------------------------------------------------ Admin */

export async function protokollLesen(): Promise<ChatLog[]> {
  const s = await liesStand(!Z.halter);
  return [...s.log].reverse().slice(0, 150);
}

/** Probe-Nachricht (Knopf "Send test message") - ohne Bremse, nur fuer einen eingetragenen Kanal. */
export async function testSenden(id: string): Promise<{ ok: boolean; info: string }> {
  const d = await liesDatei();
  if (!d.aktiv) return { ok: false, info: 'The bot is paused - nothing is sent. Switch it to active first.' };
  const s = d.streamer.find((x) => x.id === id);
  if (!s?.kanalId) return { ok: false, info: 'Unknown channel' };
  const stand = await liesStand();
  const r = await sendeMitPruefung(stand, s, 'CompHub bot connected.', null, 'test', true);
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

export async function eintragen(e: { id?: string; kanal: string; epic: string[]; an?: boolean; immer?: boolean; aufAnfrage?: boolean; modus?: string; quelle?: string; regionen?: string[]; runden?: string }): Promise<{ ok: true; liste: ChatStreamer[] } | { ok: false; fehler: string }> {
  const nutzer = await twitchNutzer(e.kanal);
  if (!nutzer) return { ok: false, fehler: 'Twitch channel not found' };
  const ids: string[] = [];
  for (const roh of e.epic.filter((x) => x.trim())) {
    const id = await epicAusEingabe(roh);
    if (!id) return { ok: false, fehler: `Epic account not found: ${roh.slice(0, 40)} (use the 32-character Epic account ID)` };
    if (!ids.includes(id)) ids.push(id);
  }
  const quelle: 'spieler' | 'cup' = e.quelle === 'spieler' ? 'spieler' : 'cup';
  if (!ids.length && quelle === 'spieler') {
    const v = await epicVorschlag(nutzer.id, nutzer.login);
    if (!v) return { ok: false, fehler: 'No Epic account given and none linked to this channel - enter the Epic account ID' };
    ids.push(v);
  }
  const liste = await aendereListe((l) => {
    const alt = l.find((x) => (e.id && x.id === e.id) || x.kanalId === nutzer.id);
    const neu: ChatStreamer = {
      id: alt?.id ?? crypto.randomUUID().slice(0, 8), kanal: nutzer.login, kanalId: nutzer.id, name: nutzer.name, epicIds: ids.slice(0, 4),
      an: e.an ?? alt?.an ?? true, immer: e.immer ?? alt?.immer ?? true, aufAnfrage: e.aufAnfrage ?? alt?.aufAnfrage ?? false,
      wer: alt?.wer ?? 'mods', ankuendigung: alt?.ankuendigung ?? true, quelle,
      cup: { regionen: regionenAus(e.regionen) ?? alt?.cup?.regionen ?? ['EU'], runden: e.runden === 'alle' ? 'alle' : 'finale' },
      modus: e.modus === 'br' ? 'br' : 'turniere', pausiert: alt?.pausiert ?? null, angelegt: alt?.angelegt ?? new Date().toISOString(),
    };
    const i = l.findIndex((x) => x.id === neu.id);
    if (i >= 0) l[i] = neu; else l.push(neu);
  });
  return { ok: true, liste };
}

const regionenAus = (l?: string[]) => {
  const r = (l ?? []).map((x) => String(x).toUpperCase()).filter((x) => ALLE_REGIONEN.includes(x));
  return r.length ? [...new Set(r)] : null;
};

export async function schalten(id: string, aenderung: { quelle?: string; regionen?: string[]; runden?: string; an?: boolean; immer?: boolean; aufAnfrage?: boolean; ankuendigung?: boolean; wer?: string; modus?: string; fortsetzen?: boolean; loeschen?: boolean }): Promise<ChatStreamer[]> {
  return aendereListe((l) => {
    const i = l.findIndex((x) => x.id === id);
    if (i < 0) return;
    if (aenderung.loeschen) { l.splice(i, 1); return; }
    const s = l[i];
    if (typeof aenderung.an === 'boolean') s.an = aenderung.an;
    if (typeof aenderung.immer === 'boolean') s.immer = aenderung.immer;
    if (typeof aenderung.aufAnfrage === 'boolean') s.aufAnfrage = aenderung.aufAnfrage;
    if (typeof aenderung.ankuendigung === 'boolean') s.ankuendigung = aenderung.ankuendigung;
    if (aenderung.wer === 'mods' || aenderung.wer === 'alle') s.wer = aenderung.wer;
    if (aenderung.quelle === 'spieler' || aenderung.quelle === 'cup') {
      if (aenderung.quelle === 'spieler' && !s.epicIds.length) throw new Error('Source "Players" needs at least one Epic account - add it first');
      s.quelle = aenderung.quelle;
    }
    if (aenderung.regionen || aenderung.runden) {
      s.cup = { regionen: regionenAus(aenderung.regionen) ?? s.cup?.regionen ?? ['EU'], runden: aenderung.runden === 'alle' ? 'alle' : aenderung.runden === 'finale' ? 'finale' : s.cup?.runden ?? 'finale' };
    }
    if (aenderung.modus === 'br' || aenderung.modus === 'turniere') s.modus = aenderung.modus;
    if (aenderung.fortsetzen) s.pausiert = null;
  });
}

/** Fuer die Admin-Karte: welche Cups gerade laufen, ob sie zaehlen und was die Seite dort sieht (eine Lobby?, laufendes Spiel). */
async function cupUebersicht(ein: string[], aus: string[]) {
  const cups = await katalogCups();
  const laufend = cups.filter((c) => c.fenster.some((w) => w.status === 'live'));
  const lagen = await cupLagen(ein, aus, ALLE_REGIONEN);
  return laufend.flatMap((c) => c.fenster.filter((w) => w.status === 'live').map((w) => {
    const l = lagen.find((x) => x.windowId === w.windowId);
    return { titel: c.titel, region: w.region, windowId: w.windowId, zaehlt: cupPasst(c, ein, aus), eineLobby: l?.eindeutig ?? null, grund: l?.grund ?? null, spiel: l?.aktuell?.spiel ?? null, matchId: l?.aktuell?.matchId ?? null };
  })).slice(0, 60);
}

/** Fuer die Admin-Karte: Bot-Konto, Liste mit Namen und Chat-Einstellungen, Protokoll. */
export async function adminStand() {
  const [zugang, datei, log, namen] = await Promise.all([botToken(), liesDatei(), protokollLesen(), epicNamen().catch(() => ({} as Record<string, string>))]);
  const liste = datei.streamer;
  const gespeichert = zugang ? null : await liesZugang();
  // Was Twitch selbst zum Token sagt: gueltig, Konto, Scopes (Client-Id wird beim Senden genau so verwendet).
  const pruefung = zugang ? await pruefeBotToken(zugang.access) : null;
  const scopes = pruefung?.gueltig ? pruefung.scopes : zugang?.scopes ?? [];
  const streamer = await Promise.all(liste.map(async (s) => ({ ...s, epicNamen: s.epicIds.map((id) => namen[id] ?? null), chat: await chatEinstellung(s.kanalId).catch(() => null) })));
  return {
    bot: zugang ? {
      login: zugang.login, scopesOk: scopes.includes('user:write:chat'),
      problem: pruefung && !pruefung.gueltig ? 'Twitch rejects the stored token - click "Reconnect Twitch bot account"' : null,
    } : gespeichert ? { login: gespeichert.login, scopesOk: false, problem: 'Token expired and could not be renewed - click "Reconnect Twitch bot account"' } : null,
    aktiv: datei.aktiv, erlaubt: datei.erlaubt, cupEin: datei.cupEin, cupAus: datei.cupAus, regionen: ALLE_REGIONEN,
    streamer: streamer.map((s) => ({ ...s, wer: s.wer ?? 'mods', ankuendigung: s.ankuendigung !== false, quelle: s.quelle ?? 'spieler', cup: s.cup ?? { regionen: ['EU'], runden: 'finale' } })),
    log, cups: await cupUebersicht(datei.cupEin, datei.cupAus).catch(() => null),
  };
}
