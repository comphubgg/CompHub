/*
 * Freundschaften der Lobby-Bots wieder loesen (Betreiber, 05.12.2026: "der Bot soll mich nach 24 Stunden von selbst wieder loeschen, damit er nicht
 * dauernd AFK in meiner Freundesliste steht - 2 Stunden nach dem Spiel"). Reine Logik ohne Abhaengigkeiten fuer den Lobby-Dienst
 * (scripts/lobby-dienst.mjs) und die Seite; scripts/test/lobbyFreunde.test.mjs prueft die Regeln.
 *
 * Der Dienst merkt sich JE BOT-KONTO jede Freundschaft, die ein Bot fuer ein Event geschlossen (Anfrage raus und angenommen) oder angenommen hat:
 *   { epicId, name, grund: 'vorfreund' (Cup-Auswahl / Creator-Session) | 'auftrag' (Dispatch) | 'probe' (--probe-spieler/--probe-lauschen)
 *              | 'altbestand' (schon befreundet, als es diese Liste noch nicht gab - einmalig uebernommen),
 *     quelle ('cup', 'creator:<slug>', 'probe', ...), session (Gruppe/Auftrag), seit (ms), ende (ms: Ende des Anlasses selbst, z. B. der Probe),
 *     mindestens (ms: nicht vorher - Frist zum Nachsehen beim Altbestand), jetzt (ms: "Remove now" des Admins), versuche, naechster, fehler }
 * Nur diese Freundschaften fasst der Bot je an - alle anderen Freunde eines Bot-Kontos bleiben (und die anderen Bot-Konten nie).
 *
 * Die Termine (Cup, Creator-Sessions) kennt nur die Seite: sie meldet alle 10 Minuten je Epic-Id [{ id, quelle, beginn, ende }] (ms; null =
 * unbekannt, beim Cup: "laeuft, Ende offen"). Fuer eine Freundschaft zaehlen die Termine des Spielers, wenn dieser Bot sein zugeteilter Bot ist
 * (Vorab-Freundschaft) - oder der Termin genau der Anlass der Freundschaft ist.
 *
 * Die Regeln (entfernenPlan):
 *   1. "Remove now" des Admins: sofort (verteilt wie alles andere).
 *   2. Ein Termin ohne Ende (der Cup laeuft noch): bleibt.
 *   3. Termine bekannt: bis zum spaetesten Ende + 2 Stunden. Auch ein Termin, der erst in Tagen beginnt, haelt die Freundschaft (dafuer wurde sie
 *      geschlossen - die Anfrage geht bewusst lange vorher raus). Wer in den naechsten 24 h mit diesem Bot spielt, verliert ihn also nie.
 *   4. Kein Termin: Ende des Anlasses selbst + 2 h (Probe), sonst 24 h nach der Freundschaft.
 *   5. Nie vor "mindestens" (Altbestand: erst eine Stunde nach der Uebernahme, damit der Admin die Liste vorher sieht).
 *   Haengt die Freundschaft an einer Vorab-Freundschaft und hat die Seite seit 30 Minuten keine Termine gemeldet, wartet der Bot (kein Loeschen
 *   aus Unwissen).
 */

export const HEX32 = /^[0-9a-f]{32}$/;
const id32 = (x) => String(x ?? '').replace(/-/g, '').trim().toLowerCase();
const STUNDE = 3_600_000;
/** Nach dem Ende eines Termins (Session, Cup, Probe) bleibt die Freundschaft so lange. */
export const NACH_ENDE_MS = 2 * STUNDE;
/** Ohne Termin: so lange nach der Freundschaft. */
export const OHNE_TERMIN_MS = 24 * STUNDE;
/** Altbestand: frueheste Entfernung so lange nach der Uebernahme. */
export const ALTBESTAND_FRIST_MS = STUNDE;
/** Termine der Seite gelten so lange als frisch. */
export const TERMINE_FRISCH_MS = 30 * 60_000;
export const GRUENDE = ['vorfreund', 'auftrag', 'probe', 'altbestand'];

const zahl = (x) => (Number.isFinite(Number(x)) && x !== null && x !== '' ? Number(x) : null);

/** Leerer Stand der Datei <daten>/lobby-botfreunde.json. */
export function leererStand() {
  return { version: 1, bots: {}, termine: {}, termineStand: 0, altbestand: {} };
}

/** Den Stand aus der Datei pruefen (fehlende Teile ergaenzen). */
export function standPruefen(roh) {
  const s = leererStand();
  if (!roh || typeof roh !== 'object') return s;
  for (const [konto, b] of Object.entries(roh.bots ?? {})) {
    if (!HEX32.test(konto) || !b || typeof b !== 'object') continue;
    s.bots[konto] = { freunde: {} };
    for (const [id, e] of Object.entries(b.freunde ?? {})) if (HEX32.test(id) && e && typeof e === 'object') s.bots[konto].freunde[id] = { ...e, epicId: id };
  }
  for (const [id, l] of Object.entries(roh.termine ?? {})) if (HEX32.test(id) && Array.isArray(l)) s.termine[id] = l.map(terminPruefen).filter(Boolean);
  s.termineStand = zahl(roh.termineStand) ?? 0;
  for (const [konto, t] of Object.entries(roh.altbestand ?? {})) if (HEX32.test(konto)) s.altbestand[konto] = zahl(t) ?? 0;
  return s;
}

/** Ein Termin der Seite: { id, quelle?, beginn (ms|null), ende (ms|null) } -> gepruefter Termin oder null. */
export function terminPruefen(roh) {
  const id = String(roh?.id ?? '').trim().slice(0, 160);
  if (!id) return null;
  return { id, quelle: String(roh?.quelle ?? '').slice(0, 80) || null, beginn: zahl(roh?.beginn), ende: zahl(roh?.ende) };
}

/**
 * Die Termine aller Spieler von der Seite (ersetzt die alten): [{ epicId, id, quelle, beginn, ende }] -> { epicId: [termin] }.
 * Mehrere Termine je Spieler moeglich (Cup und eine Creator-Session).
 */
export function termineAufnehmen(stand, liste, jetzt = Date.now()) {
  const neu = {};
  for (const roh of Array.isArray(liste) ? liste : []) {
    const id = id32(roh?.epicId);
    const t = terminPruefen(roh);
    if (!HEX32.test(id) || !t) continue;
    (neu[id] ??= []).push(t);
  }
  stand.termine = neu;
  stand.termineStand = jetzt;
  return Object.keys(neu).length;
}

/**
 * Eine Freundschaft merken (oder einen vorhandenen Eintrag auffrischen). konto = Account-Id des Bots.
 *   e: { epicId, name?, grund, quelle?, session?, seit?, ende?, mindestens? }
 * Ein vorhandener Eintrag behaelt sein "seit" (das fruehere zaehlt); ein genauerer Grund ersetzt 'altbestand'; ein spaeteres Ende ersetzt das alte.
 * -> der Eintrag, oder null (ungueltig).
 */
export function botFreundMerken(stand, konto, e, jetzt = Date.now()) {
  const k = id32(konto);
  const id = id32(e?.epicId);
  if (!HEX32.test(k) || !HEX32.test(id) || k === id) return null;
  const grund = GRUENDE.includes(e?.grund) ? e.grund : 'auftrag';
  const b = (stand.bots[k] ??= { freunde: {} });
  const alt = b.freunde[id];
  const seit = zahl(e?.seit) ?? jetzt;
  if (!alt) {
    b.freunde[id] = {
      epicId: id, name: String(e?.name ?? '').slice(0, 40), grund, quelle: e?.quelle ? String(e.quelle).slice(0, 80) : null,
      session: e?.session ? String(e.session).slice(0, 160) : null, seit, ende: zahl(e?.ende), mindestens: zahl(e?.mindestens), jetzt: null,
      versuche: 0, naechster: 0, fehler: null,
    };
    return b.freunde[id];
  }
  if (e?.name) alt.name = String(e.name).slice(0, 40);
  if (alt.grund === 'altbestand' && grund !== 'altbestand') { alt.grund = grund; alt.mindestens = null; }
  else if (grund !== 'altbestand' && grund !== alt.grund && grund !== 'probe') alt.grund = grund;
  if (e?.quelle && grund !== 'probe') alt.quelle = String(e.quelle).slice(0, 80);
  if (e?.session && grund !== 'probe') alt.session = String(e.session).slice(0, 160);
  alt.seit = Math.min(alt.seit ?? seit, seit);
  const ende = zahl(e?.ende);
  if (ende !== null && (alt.ende === null || alt.ende === undefined || ende > alt.ende)) alt.ende = ende;
  return alt;
}

/** Eine Freundschaft vergessen (geloest - vom Bot oder vom Spieler). */
export function botFreundVergessen(stand, konto, epicId) {
  const b = stand.bots[id32(konto)];
  if (!b?.freunde?.[id32(epicId)]) return false;
  delete b.freunde[id32(epicId)];
  return true;
}

/**
 * Die Termine, die fuer diese Freundschaft zaehlen: alle des Spielers, wenn dieser Bot sein zugeteilter Bot ist - sonst nur der, fuer den die
 * Freundschaft geschlossen wurde (gleiche session/id).
 */
export function termineFuer(e, termine, zugeteilt) {
  const l = termine ?? [];
  return zugeteilt ? l : l.filter((t) => e.session && t.id === e.session);
}

const zeit = (ms) => new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

/**
 * Wann der Bot diese Freundschaft loest. e: Eintrag, termine: termineFuer(...), o.vorfreund: haengt an einer Vorab-Freundschaft dieses Bots,
 * o.termineFrisch: die Seite hat kuerzlich Termine gemeldet.
 * -> { ab: ms | null (null = bleibt vorerst), faellig: boolean, warum: Text (englisch, fuer den Admin) }
 */
export function entfernenPlan(e, termine, { jetzt = Date.now(), vorfreund = false, termineFrisch = true } = {}) {
  if (e.jetzt) return { ab: e.jetzt, faellig: e.jetzt <= jetzt && (e.naechster ?? 0) <= jetzt, warum: 'remove now (admin)' };
  const l = termine ?? [];
  let ab; let warum;
  const offen = l.find((t) => t.ende === null || t.ende === undefined);
  if (offen) return { ab: null, faellig: false, warum: `${offen.quelle ?? offen.id} is still on (no end time yet)` };
  if (l.length) {
    const letzter = l.reduce((a, t) => (t.ende > a.ende ? t : a));
    ab = letzter.ende + NACH_ENDE_MS;
    warum = `${letzter.quelle ?? letzter.id} ${letzter.ende > jetzt ? 'ends' : 'ended'} ${zeit(letzter.ende)} + 2 h`;
  } else if (e.ende !== null && e.ende !== undefined) {
    ab = e.ende + NACH_ENDE_MS;
    warum = `${e.grund === 'probe' ? 'probe' : 'event'} ended ${zeit(e.ende)} + 2 h`;
  } else {
    ab = (e.seit ?? jetzt) + OHNE_TERMIN_MS;
    warum = `no upcoming event - 24 h after the friendship (${zeit(e.seit ?? jetzt)})`;
  }
  if (e.mindestens && e.mindestens > ab) { ab = e.mindestens; warum += ' · not before the 1 h review window ends'; }
  if (vorfreund && !termineFrisch) return { ab, faellig: false, warum: `${warum} · waiting for event times from the site` };
  return { ab, faellig: ab <= jetzt && (e.naechster ?? 0) <= jetzt, warum };
}

/**
 * Fehler beim Loesen: wie weiter? name = fnbr-Fehlerklasse, text = Fehlertext.
 * -> { weg: true } (gibt es nicht mehr - Eintrag loeschen) | { pause: true } (Epic drosselt - der Bot pausiert) | { naechster } (spaeter nochmal)
 */
export function entfernenFehler(e, name, text, jetzt = Date.now()) {
  if (name === 'FriendNotFoundError' || /friendship_not_found|not_found/i.test(String(text ?? ''))) return { weg: true };
  e.versuche = (e.versuche ?? 0) + 1;
  e.fehler = String(text ?? name ?? 'error').slice(0, 160);
  const gedrosselt = /HTTP 429|throttled|rate.?limit/i.test(String(text ?? ''));
  // 5 min, 10 min, 20 min ... hoechstens 6 h
  e.naechster = jetzt + Math.min(6 * STUNDE, 5 * 60_000 * 2 ** (e.versuche - 1));
  return gedrosselt ? { pause: true, naechster: e.naechster } : { naechster: e.naechster };
}

/**
 * Einmalig je Bot-Konto (beim ersten Start mit dieser Liste): die vorhandenen Freunde uebernehmen. Andere Bot-Konten nie. Wer diesem Bot vorab
 * zugeteilt ist, wird 'vorfreund'; alle anderen 'altbestand' (seit = Freundschaftsdatum bei Epic, sonst jetzt) - fruehestens nach
 * ALTBESTAND_FRIST_MS. freunde: [{ id, name?, seit? }]. -> die neu uebernommenen Eintraege (fuer den Trockenlauf im Protokoll).
 */
export function altbestandAufnehmen(stand, konto, freunde, { botKonten = [], zugeteilt = new Map(), jetzt = Date.now() } = {}) {
  const k = id32(konto);
  if (!HEX32.test(k) || stand.altbestand[k]) return [];
  const bots = new Set(botKonten.map(id32));
  const raus = [];
  for (const f of freunde ?? []) {
    const id = id32(f?.id);
    if (!HEX32.test(id) || bots.has(id) || stand.bots[k]?.freunde?.[id]) continue;
    const v = zugeteilt.get(id);
    const e = botFreundMerken(stand, k, v
      ? { epicId: id, name: f.name ?? v.name, grund: 'vorfreund', quelle: v.quelle, session: v.gruppe, seit: zahl(f.seit) ?? jetzt }
      : { epicId: id, name: f.name, grund: 'altbestand', quelle: null, seit: zahl(f.seit) ?? jetzt, mindestens: jetzt + ALTBESTAND_FRIST_MS }, jetzt);
    if (e) raus.push(e);
  }
  stand.altbestand[k] = jetzt;
  return raus;
}

/** Fuer den Admin: die Eintraege eines Bots mit Plan, faellige zuerst. plan(e) -> entfernenPlan(...). */
export function botFreundeListe(stand, konto, plan) {
  return Object.values(stand.bots[id32(konto)]?.freunde ?? {})
    .map((e) => ({ epicId: e.epicId, name: e.name || null, grund: e.grund, quelle: e.quelle ?? null, seit: e.seit, fehler: e.fehler ?? null, ...plan(e) }))
    .sort((a, b) => (a.ab ?? Infinity) - (b.ab ?? Infinity) || a.seit - b.seit);
}

/** Der Satz fuer den Spieler, wann der Bot ihn wieder entfernt (englisch). wann: 'the cup' | 'the session'. */
export const entfernenHinweis = (wann = 'the cup') => `It removes itself from your friend list 2 hours after ${wann}.`;
