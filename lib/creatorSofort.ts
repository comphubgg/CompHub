import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { liesJson, schreibJson } from '@/lib/ablage';
import { DATEN_ORT } from '@/lib/datenOrt';
import type { CreatorSession } from '@/lib/creator';
import { beobachte, neuerStand, nummerVergeben, sicht, spielGehoertZurSession, gleichesSpiel, FERTIG, VERWORFEN } from '@/lib/creatorSofortLogik.mjs';

/*
 * Sofort-Analyse der Creator-Sessions (Betreiber, 30.11.2026): die Match-ID jedes Spiels schon beim Start kennen und das Spiel ohne Upload auswerten.
 * Was bewiesen ist und was nicht: lib/creatorSofortLogik.mjs (Kopf).
 *
 * Ablauf je laufender Session (Takt alle 10 s, nur im Dienst "web" auf dem Server - instrumentation-node.ts):
 *   1. Erkennen: der Status (Presence) der angenommenen Spieler bei den Bot-Konten - "comphub." (XMPP-Dienst, lib/epicFreundeStatus) und die
 *      Lobby-Bots (Lobby-Dienst, /praesenz). Steht eine Match-ID darin, ist das Spiel erkannt: Match-ID, erste Sichtung, Melder.
 *   2. Epic fragen (alle 20 s je Spiel): gibt es ein Server-Replay, ist es noch live? Sobald es fertig ist:
 *   3. Laden (Server-Replay, wie die Turniere) und als Datei in den Eingang des Dienstes "live" legen - genau dorthin, wo auch ein Upload landet
 *      (lib/creatorReplay.mjs). Gelesen wird mit demselben Leser und derselben Wertung (kompaktAusReplay).
 *   4. Uebernehmen: nur, wenn genug angemeldete Spieler im Replay stehen (spielGehoertZurSession) und das Spiel nicht schon hochgeladen ist.
 * Der Upload bleibt der Rueckfall (und ersetzt ein Spiel jederzeit).
 *
 * Schalter (web.env):
 *   CREATOR_SOFORT=aus            alles aus (kein Erkennen, kein Abruf bei Epic)
 *   CREATOR_SOFORT_IMPORT=aus     nur erkennen und Match-ID zeigen, nichts laden und nichts in die Session schreiben
 * Ohne verbundene Bots (Lobby-Dienst nicht eingerichtet) und ohne Freund im Spiel passiert nichts - der Takt bleibt leer.
 *
 * Ablage: creator-sofort/<slug>__<session>.json (je Session ein kleiner Stand), geschrieben hoechstens alle 15 s und nur bei Aenderungen.
 * Protokoll (docker logs web): jede Sichtung, jeder Schritt mit Zeit seit Spielende - die erste echte Session liefert so die Messung.
 */

export interface SofortSpiel {
  matchId: string; nr: number | null; start: number; zuletzt: number; ende: number | null; quelle: 'bot-praesenz'; melder: string[];
  status: 'laeuft' | 'replay-da' | 'laedt' | 'liest' | 'fertig' | 'schon-da' | 'ohne-replay' | 'nicht-session' | 'fehler';
  statusSeit: number; versuche: number; grund?: string | null;
  replayDa?: boolean; replayLiveAb?: number | null; replayFertig?: number | null; metaZuletzt?: number; upload?: string | null;
  geladenAm?: number | null; fertigAm?: number | null; treffer?: number | null;
}
interface Stand { spiele: SofortSpiel[]; geaendert: number }
interface Zustand {
  staende: Map<string, Stand>; schmutzig: Set<string>; geschrieben: Map<string, number>;
  sessions: { liste: Array<{ slug: string; s: CreatorSession }>; zeit: number };
  laeuft: boolean; laden: boolean; zuletzt: number; fehler: string | null;
}
const Z: Zustand = ((globalThis as { __creatorSofort?: Zustand }).__creatorSofort ??= {
  staende: new Map(), schmutzig: new Set(), geschrieben: new Map(), sessions: { liste: [], zeit: 0 }, laeuft: false, laden: false, zuletzt: 0, fehler: null,
});

const AN = () => (process.env.CREATOR_SOFORT ?? '').trim().toLowerCase() !== 'aus';
const IMPORT = () => (process.env.CREATOR_SOFORT_IMPORT ?? '').trim().toLowerCase() !== 'aus';
const log = (t: string) => console.log(`[sofort] ${t}`);
const datei = (slug: string, id: string) => `creator-sofort/${slug}__${id}.json`;
const schluessel = (slug: string, id: string) => `${slug}__${id}`;
const sek = (ms: number) => `${Math.round(ms / 1000)} s`;

/** So lange vor dem Beginn und danach wird nach Spielen gesehen. */
const VORLAUF_MS = 15 * 60_000;
const NACHLAUF_MS = 7 * 3600_000;
/** Je Spiel hoechstens so oft Epic fragen. */
const META_MS = 20_000;
/** Kein Replay bei Epic, und seit so langer Zeit meldet niemand mehr dieses Spiel: kein Session-Spiel (Pub, Kreativ). */
const OHNE_NACH_MS = 15 * 60_000;
/** So lange wird auf den Leser gewartet (wie app/api/creator/replay GEDULD_MS). */
const LESER_MS = 20 * 60_000;
const SCHREIB_MS = 15_000;

async function stand(slug: string, id: string): Promise<Stand> {
  const k = schluessel(slug, id);
  const da = Z.staende.get(k);
  if (da) return da;
  const s = await liesJson<Stand>(datei(slug, id), neuerStand()).catch(() => neuerStand());
  const st = s && Array.isArray(s.spiele) ? s : neuerStand();
  Z.staende.set(k, st);
  return st;
}
function geaendert(slug: string, id: string, st: Stand) { st.geaendert = Date.now(); Z.schmutzig.add(schluessel(slug, id)); }
function status(e: SofortSpiel, s: SofortSpiel['status'], grund: string | null = null) { e.status = s; e.statusSeit = Date.now(); e.grund = grund; }

async function schreiben(alle = false) {
  for (const k of [...Z.schmutzig]) {
    if (!alle && Date.now() - (Z.geschrieben.get(k) ?? 0) < SCHREIB_MS) continue;
    const st = Z.staende.get(k);
    const [slug, id] = k.split('__');
    if (!st || !slug || !id) { Z.schmutzig.delete(k); continue; }
    Z.schmutzig.delete(k);
    Z.geschrieben.set(k, Date.now());
    await schreibJson(datei(slug, id), st).catch((e) => { Z.schmutzig.add(k); log(`${k}: nicht geschrieben (${(e as Error).message})`); });
  }
}

/** Laufende Sessions (nicht Demo, nicht beendet, Beginn - 15 min bis Beginn + 7 h) - die Liste hoechstens jede Minute neu. */
async function laufendeSessions(): Promise<Array<{ slug: string; s: CreatorSession }>> {
  if (Date.now() - Z.sessions.zeit < 60_000) return Z.sessions.liste;
  const { alleCreators, sessionsVon } = await import('@/lib/creator');
  const jetzt = Date.now();
  const liste: Array<{ slug: string; s: CreatorSession }> = [];
  for (const c of await alleCreators().catch(() => [])) {
    if (c.demo) continue;
    for (const s of await sessionsVon(c.slug).catch(() => [] as CreatorSession[])) {
      if (s.demo || s.beendet || !s.beginn) continue;
      if (jetzt >= s.beginn - VORLAUF_MS && jetzt <= s.beginn + NACHLAUF_MS) liste.push({ slug: c.slug, s });
    }
  }
  Z.sessions = { liste, zeit: jetzt };
  return liste;
}

/** Der Status der Freunde aller Bot-Konten: Map epicId -> { sessionId, seit }. Der XMPP-Dienst ("comphub.") zuerst, dann die Lobby-Bots. */
async function praesenzen(ids: string[]): Promise<Map<string, { sessionId: string | null; seit: string | number | null }>> {
  const raus = new Map<string, { sessionId: string | null; seit: string | number | null }>();
  try {
    const { freundesStatus } = await import('@/lib/epicFreundeStatus');
    const { freunde } = await freundesStatus();
    for (const id of ids) { const f = freunde.get(id); if (f?.sessionId) raus.set(id, { sessionId: f.sessionId, seit: f.seit }); }
  } catch { /* ohne XMPP-Dienst */ }
  try {
    const { lobbyPraesenz } = await import('@/lib/lobbyDienst');
    const l = await lobbyPraesenz(ids.filter((id) => !raus.has(id)));
    for (const [id, p] of Object.entries(l ?? {})) if (p?.sessionId) raus.set(id, { sessionId: p.sessionId, seit: p.seit ?? null });
  } catch { /* ohne Lobby-Dienst */ }
  return raus;
}

/** Ein Takt: alle laufenden Sessions. Laeuft schon einer, kommt der naechste erst danach. */
export async function sofortTakt(): Promise<void> {
  if (!AN() || Z.laeuft) return;
  Z.laeuft = true; Z.zuletzt = Date.now();
  try {
    const liste = await laufendeSessions();
    // Dazu Sessions, die aus der Liste fielen (Zeit um, beendet), aber noch Spiele in Arbeit haben.
    const offen = [...Z.staende.entries()].filter(([k, st]) => !liste.some((x) => schluessel(x.slug, x.s.id) === k)
      && st.spiele.some((e) => !FERTIG.has(e.status) && Date.now() - e.zuletzt < 2 * 3600_000)).map(([k]) => k);
    if (!liste.length && !offen.length) return;
    const { sessionsVon } = await import('@/lib/creator');
    const arbeit: Array<{ slug: string; s: CreatorSession; beobachten: boolean }> = liste.map((x) => ({ ...x, beobachten: true }));
    for (const k of offen) {
      const [slug, id] = k.split('__');
      const s = (await sessionsVon(slug).catch(() => [] as CreatorSession[])).find((x) => x.id === id);
      if (s) arbeit.push({ slug, s, beobachten: false });
    }
    const alleIds = [...new Set(arbeit.filter((a) => a.beobachten).flatMap((a) => spielerVon(a.s)))];
    const p = alleIds.length ? await praesenzen(alleIds) : new Map();
    for (const a of arbeit) await sessionTakt(a.slug, a.s, p, a.beobachten).catch((e) => log(`${a.slug}/${a.s.id}: ${(e as Error).message}`));
    Z.fehler = null;
  } catch (e) {
    Z.fehler = (e as Error).message;
  } finally {
    await schreiben().catch(() => {});
    Z.laeuft = false;
  }
}

const spielerVon = (s: CreatorSession) => Object.values(s.anmeldungen ?? {}).filter((a) => a.status === 'drin' && /^[0-9a-f]{32}$/.test(a.epicId)).map((a) => a.epicId);

async function sessionTakt(slug: string, s: CreatorSession, p: Map<string, { sessionId: string | null; seit: string | number | null }>, beobachten: boolean) {
  const st = await stand(slug, s.id);
  const spieler = new Set(spielerVon(s));
  if (beobachten) {
    const vorher = new Set(st.spiele.map((e) => e.matchId));
    if (beobachte(st, spieler, p)) {
      geaendert(slug, s.id, st);
      for (const e of st.spiele) if (!vorher.has(e.matchId)) log(`${slug}/${s.id}: Spiel erkannt ${e.matchId} (${e.melder.length} Spieler, erste Sichtung ${new Date(e.start).toISOString()})`);
    }
  }
  for (const e of st.spiele) {
    if (FERTIG.has(e.status)) continue;
    const vorher = `${e.status}|${e.melder.length}|${e.replayLiveAb ?? ''}`;
    await spielSchritt(slug, s, st, e, spieler);
    if (`${e.status}|${e.melder.length}|${e.replayLiveAb ?? ''}` !== vorher) geaendert(slug, s.id, st);
  }
}

async function spielSchritt(slug: string, s: CreatorSession, st: Stand, e: SofortSpiel, spieler: Set<string>) {
  const jetzt = Date.now();
  const { serverReplayStand } = await import('@/lib/creatorSofortReplay.mjs');
  if (e.status === 'laeuft' || e.status === 'replay-da' || (e.status === 'fehler' && e.versuche < 5 && jetzt - e.statusSeit > 120_000)) {
    if (jetzt - (e.metaZuletzt ?? 0) < META_MS) return;
    e.metaZuletzt = jetzt;
    let r: { da: boolean; live?: boolean; start?: number | null; laengeMs?: number | null };
    try { r = await serverReplayStand(e.matchId); } catch (x) { e.grund = `Epic: ${(x as Error).message.slice(0, 80)}`; return; }
    if (!r.da) {
      if (jetzt - e.zuletzt > OHNE_NACH_MS) { status(e, 'ohne-replay', 'Epic has no server replay of this match (not a custom/tournament game).'); log(`${slug}/${s.id}: ${e.matchId} ohne Server-Replay - kein Session-Spiel`); }
      return;
    }
    e.replayDa = true;
    if (r.live) {
      if (!e.replayLiveAb) { e.replayLiveAb = jetzt; log(`${slug}/${s.id}: ${e.matchId} Server-Replay schon waehrend des Spiels da (live), ${sek(jetzt - e.start)} nach erster Sichtung`); }
      return;
    }
    if (r.start && r.laengeMs) e.ende = r.start + r.laengeMs;
    if (!e.replayFertig) { e.replayFertig = jetzt; log(`${slug}/${s.id}: ${e.matchId} Server-Replay fertig${e.ende ? `, ${sek(jetzt - e.ende)} nach Spielende` : ''}`); }
    if (!IMPORT()) { if (e.status !== 'replay-da') status(e, 'replay-da'); return; }
    status(e, 'laedt');
  }
  if (e.status === 'laedt') { if (!Z.laden) await laden(slug, s, st, e); return; }
  if (e.status === 'liest') await uebernehmen(slug, s, st, e, spieler);
}

async function laden(slug: string, s: CreatorSession, st: Stand, e: SofortSpiel) {
  const { webEingang, leserPfad, liesReplay } = await import('@/lib/creatorReplay.mjs');
  const eingang = webEingang();
  const leser = eingang ? null : leserPfad();
  if (!eingang && !leser) { e.versuche += 1; status(e, 'fehler', 'No replay reader on this server - upload the replay instead.'); return; }
  const nr = nummerVergeben(st, e, s.spiele.map((x) => x.nr), Math.max(20, s.spieleZahl));
  if (!nr) { status(e, 'schon-da', 'All game numbers of this session already have a result.'); return; }
  Z.laden = true;
  const t0 = Date.now();
  try {
    const { serverReplayLaden } = await import('@/lib/creatorSofortReplay.mjs');
    const puffer = await serverReplayLaden(e.matchId) as Buffer;
    e.geladenAm = Date.now();
    const name = `${slug}__${s.id}__g${nr}__${crypto.randomBytes(3).toString('hex')}`;
    const ordner = eingang ?? path.join(DATEN_ORT, 'creator-eingang');
    fs.mkdirSync(ordner, { recursive: true });
    const ziel = path.join(ordner, `${name}.replay`);
    fs.writeFileSync(`${ziel}.part`, puffer);
    fs.renameSync(`${ziel}.part`, ziel);
    e.upload = name;
    status(e, 'liest');
    log(`${slug}/${s.id}: Spiel ${nr} ${e.matchId} geladen (${Math.round(puffer.length / 1048576)} MB in ${sek(Date.now() - t0)})${e.ende ? `, ${sek(Date.now() - e.ende)} nach Spielende` : ''}`);
    if (leser) {
      // Lokal (ohne Dienst "live"): selbst lesen, das Ergebnis liegt dann wie beim Dienst bereit.
      const r = await liesReplay(ziel, leser);
      const erg = path.join(DATEN_ORT, 'creator-replays');
      fs.mkdirSync(erg, { recursive: true });
      fs.writeFileSync(path.join(erg, `${name}.json`), JSON.stringify({ ...r, name, gelesen: Date.now() }));
      fs.rmSync(ziel, { force: true });
    }
  } catch (x) {
    e.versuche += 1;
    status(e, 'fehler', `Download failed: ${(x as Error).message.slice(0, 100)}`);
    log(`${slug}/${s.id}: ${e.matchId} Laden gescheitert (${e.versuche}.): ${(x as Error).message.slice(0, 120)}`);
  } finally { Z.laden = false; }
}

async function uebernehmen(slug: string, s: CreatorSession, st: Stand, e: SofortSpiel, spieler: Set<string>) {
  if (!e.upload) { status(e, 'laedt'); return; }
  const { webErgebnis } = await import('@/lib/creatorReplay.mjs');
  let roh: { ok?: boolean; fehler?: string; spiel?: Record<string, unknown> } | null = null;
  for (const ort of [webErgebnis(), path.join(DATEN_ORT, 'creator-replays')]) {
    try { roh = JSON.parse(fs.readFileSync(path.join(ort, `${e.upload}.json`), 'utf8')); break; } catch { /* naechster Ort */ }
  }
  if (!roh) {
    if (Date.now() - e.statusSeit > LESER_MS) { e.versuche += 1; status(e, 'fehler', 'The replay reader did not answer in 20 minutes.'); }
    return;
  }
  if (!roh.ok || !roh.spiel) { e.versuche += 1; status(e, 'fehler', roh.fehler ?? 'The replay could not be read.'); return; }
  const spiel = roh.spiel as { teams?: Array<{ platz: number | null; spieler: Array<{ epicId: string | null }> }> };
  const g = spielGehoertZurSession(spiel, spieler);
  e.treffer = g.treffer;
  if (!g.ok) { status(e, 'nicht-session', `Only ${g.treffer} signed-up player(s) in this match - not imported.`); log(`${slug}/${s.id}: ${e.matchId} nur ${g.treffer} angemeldete Spieler - nicht uebernommen`); return; }
  const { sessionsVon, spielSetzen } = await import('@/lib/creator');
  const frisch = (await sessionsVon(slug)).find((x) => x.id === s.id) ?? s;
  const doppelt = frisch.spiele.find((x) => x.upload !== e.upload && gleichesSpiel(x, spiel));
  if (doppelt) { status(e, 'schon-da', `Already in the results as game ${doppelt.nr}.`); if (!e.nr || e.nr !== doppelt.nr) e.nr = doppelt.nr; return; }
  const belegt = frisch.spiele.find((x) => x.nr === e.nr);
  if (belegt) {
    // Inzwischen hat der Host fuer diese Nummer etwas eingetragen - die naechste freie nehmen.
    e.nr = null;
    if (!nummerVergeben(st, e, frisch.spiele.map((x) => x.nr), Math.max(20, frisch.spieleZahl))) { status(e, 'schon-da', 'All game numbers of this session already have a result.'); return; }
  }
  const r = await spielSetzen(slug, s.id, { ...(roh.spiel as object), nr: e.nr!, quelle: 'replay', upload: e.upload, herkunft: `Epic server replay · Match ID ${e.matchId}` } as Parameters<typeof spielSetzen>[2]);
  if (!r.ok) { e.versuche += 1; status(e, 'fehler', r.fehler ?? 'Could not be saved.'); return; }
  e.fertigAm = Date.now();
  status(e, 'fertig');
  Z.sessions.zeit = 0;
  log(`${slug}/${s.id}: Spiel ${e.nr} ${e.matchId} in der Session${e.ende ? ` - ${sek(e.fertigAm - e.ende)} nach Spielende` : ''} (${g.treffer} angemeldete Spieler im Replay)`);
}

/** Fuer die Seite: die erkannten Spiele einer Session (oeffentlich nur sichere, ohne verworfene; der Host sieht alle mit Grund). */
export async function sofortAuskunft(slug: string, s: CreatorSession, verwalter: boolean) {
  const st = Z.staende.get(schluessel(slug, s.id)) ?? await liesJson<Stand>(datei(slug, s.id), neuerStand()).catch(() => neuerStand());
  const belegt = (s.spiele ?? []).map((x) => x.nr);
  const spiele = sicht(st && Array.isArray(st.spiele) ? st : neuerStand(), belegt, verwalter) as Array<Record<string, unknown>>;
  return {
    an: AN(), import: IMPORT(),
    /** Laeuft der Takt hier (zuletzt vor hoechstens einer Minute)? */
    aktiv: Date.now() - Z.zuletzt < 60_000,
    spiele,
    verworfen: verwalter ? spiele.filter((x) => VERWORFEN.has(String(x.status))).length : undefined,
  };
}

