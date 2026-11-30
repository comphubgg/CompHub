/*
 * Sofort-Analyse der Creator-Sessions - die reine Logik (ohne Netz, ohne Ablage), damit sie sich pruefen laesst (scripts/test/creatorSofort.test.mjs).
 * Der Ablauf drumherum steht in lib/creatorSofort.ts.
 *
 * Betreiber (30.11.2026): "Der Bot soll das sofort analysieren und nicht warten, bis Replays hochgeladen sind - am besten weiss er von Anfang an,
 * welche Match-ID es ist." Bewiesen am 30.11.2026 (Proben-Ablauf probe-server.yml, flagge, nur lesen):
 *   - Epic legt auch zu Custom-Key-Spielen ein Server-Replay ab: Poyo-Scrim 29.11.2026 (Match d25c3969..., aus Poyos eigener Bestenliste) 133,6 MB
 *     geladen, ein "Battle Royale: Tournament Settings - Trio"-Spiel aus dem Status eines Freundes (7b769e7f...) 86,2 MB; zum Vergleich das Turnier-
 *     Match 511ee94d... 112,5 MB - ein oeffentliches Unranked-Solo (5cc7fa54...) dagegen 404 folder_not_found_or_not_allowed.
 *   - Die Match-ID steht im Status (Presence) eines Freundes, sobald er im Spiel ist: an 13 von 15 Turnier-Matches (Performance Evaluation Cup EU,
 *     26.11.2026) 38-50 s VOR dem Busstart (Median 45 s), also schon auf der Warteinsel.
 * Ob ein Spiel zur Session gehoert, entscheidet am Ende das Replay selbst: nur wenn genug angemeldete Spieler darin stehen (spielGehoertZurSession).
 */

export const HEX32 = /^[0-9a-f]{32}$/;
/** Status, die ein Spiel als "nicht dieses Session-Spiel" ausweisen - keine Nummer, oeffentlich nicht gezeigt. */
export const VERWORFEN = new Set(['ohne-replay', 'nicht-session']);
/** Status, nach denen nichts mehr zu tun ist. */
export const FERTIG = new Set(['fertig', 'schon-da', 'ohne-replay', 'nicht-session']);
/** So viele Melder je Spiel merken (Epic-Ids der Spieler, in deren Status die Match-ID stand). */
const MELDER_MAX = 12;

/** Ein leerer Stand je Session. */
export const neuerStand = () => ({ spiele: [], geaendert: 0 });

/**
 * Den Status der Freunde in den Stand einer Session eintragen.
 * spieler: Epic-Ids der angenommenen Spieler; praesenz: Map epicId -> { sessionId, seit } (seit: ISO oder ms, wann die ID zuerst gesehen wurde).
 * Gibt zurueck, ob ein Spiel neu dazukam (dann soll der Stand bald geschrieben werden).
 */
export function beobachte(stand, spieler, praesenz, jetzt = Date.now()) {
  const gruppen = new Map();
  for (const id of spieler) {
    const p = praesenz.get(id);
    const sid = String(p?.sessionId ?? '').toLowerCase();
    if (!HEX32.test(sid)) continue;
    const seit = typeof p.seit === 'number' ? p.seit : Date.parse(p.seit ?? '') || jetzt;
    const g = gruppen.get(sid) ?? gruppen.set(sid, { melder: [], start: Infinity }).get(sid);
    g.melder.push(id);
    g.start = Math.min(g.start, seit);
  }
  let neu = false;
  for (const [matchId, g] of gruppen) {
    let e = stand.spiele.find((x) => x.matchId === matchId);
    if (!e) {
      e = { matchId, nr: null, start: Math.min(g.start, jetzt), zuletzt: jetzt, ende: null, quelle: 'bot-praesenz', melder: [], status: 'laeuft', statusSeit: jetzt, versuche: 0 };
      stand.spiele.push(e);
      neu = true;
    }
    e.zuletzt = jetzt;
    e.start = Math.min(e.start, g.start);
    for (const m of g.melder) if (!e.melder.includes(m) && e.melder.length < MELDER_MAX) e.melder.push(m);
  }
  stand.spiele.sort((a, b) => a.start - b.start);
  return neu;
}

/** Gilt ein Spiel schon als sicher (bekommt eine Nummer)? Zwei Spieler der Session im selben Spiel - oder Epic hat ein Replay dazu. */
export const sicher = (e) => !VERWORFEN.has(e.status) && (e.melder.length >= 2 || ['laedt', 'liest', 'fertig', 'schon-da'].includes(e.status) || Boolean(e.replayDa));

/**
 * Die Nummer fuer ein Spiel festlegen (einmal, danach bleibt sie): die kleinste, die weder ein anderes erkanntes Spiel noch ein Ergebnis der Session
 * (Upload, von Hand) schon hat. belegt: Nummern der Ergebnisse der Session.
 */
export function nummerVergeben(stand, e, belegt, hoechstens = 20) {
  if (e.nr) return e.nr;
  const vergeben = new Set([...belegt, ...stand.spiele.filter((x) => x !== e && x.nr && !VERWORFEN.has(x.status)).map((x) => x.nr)]);
  for (let n = 1; n <= hoechstens; n++) if (!vergeben.has(n)) { e.nr = n; return n; }
  return null;
}

/** Die vorlaeufige Nummer fuer die Anzeige (ohne sie festzulegen). */
export function anzeigeNummer(stand, e, belegt) {
  if (e.nr) return e.nr;
  const vergeben = new Set([...belegt, ...stand.spiele.filter((x) => x.nr && !VERWORFEN.has(x.status)).map((x) => x.nr)]);
  const davor = stand.spiele.filter((x) => x !== e && !x.nr && sicher(x) && x.start < e.start).length;
  let n = 0; let frei = 0;
  while (frei <= davor && n < 99) { n += 1; if (!vergeben.has(n)) frei += 1; }
  return n;
}

/** Epic-Ids eines gelesenen Spiels (lib/creatorWertung kompaktAusReplay). */
const kontenVon = (spiel) => new Set((spiel?.teams ?? []).flatMap((t) => (t.spieler ?? []).map((s) => s.epicId).filter(Boolean)));

/**
 * Gehoert das gelesene Spiel zur Session? Mindestens zwei angemeldete Spieler darin (bei nur einem angemeldeten: dieser eine) - ein Pub- oder
 * Turnierspiel eines einzelnen Spielers kommt so nie ins Leaderboard.
 */
export function spielGehoertZurSession(spiel, spieler) {
  const drin = kontenVon(spiel);
  const treffer = [...spieler].filter((id) => drin.has(id)).length;
  return { ok: treffer >= Math.min(2, Math.max(1, spieler.size)), treffer };
}

/**
 * Ist dieses Spiel schon als Ergebnis da (z. B. vom Host hochgeladen, bevor die Sofort-Analyse fertig war)? Gleich, wenn mindestens 80 % der Konten
 * mit demselben Platz in beiden stehen.
 */
export function gleichesSpiel(a, b) {
  const platz = (sp) => new Map((sp?.teams ?? []).flatMap((t) => (t.spieler ?? []).filter((s) => s.epicId).map((s) => [s.epicId, t.platz ?? null])));
  const pa = platz(a); const pb = platz(b);
  if (!pa.size || !pb.size) return false;
  let gleich = 0;
  for (const [id, p] of pa) if (pb.has(id) && pb.get(id) === p) gleich += 1;
  return gleich >= 0.8 * Math.min(pa.size, pb.size);
}

/** Was oeffentlich (und dem Host) zu einem Spiel gezeigt wird. verwalter: auch verworfene Kandidaten mit Grund und die Melder-Zahl. */
export function sicht(stand, belegt, verwalter = false) {
  return stand.spiele.filter((e) => verwalter || sicher(e)).map((e) => ({
    matchId: e.matchId,
    nr: VERWORFEN.has(e.status) ? null : anzeigeNummer(stand, e, belegt),
    start: e.start, ende: e.ende ?? null, status: e.status, quelle: e.quelle,
    replayLiveAb: e.replayLiveAb ?? null, replayFertig: e.replayFertig ?? null, fertigAm: e.fertigAm ?? null,
    /** Sekunden vom Spielende (laut Epic) bis das Spiel in der Session stand. */
    fertigNachSek: e.fertigAm && e.ende ? Math.max(0, Math.round((e.fertigAm - e.ende) / 1000)) : null,
    ...(verwalter ? { melder: e.melder.length, grund: e.grund ?? null, treffer: e.treffer ?? null } : {}),
  }));
}
