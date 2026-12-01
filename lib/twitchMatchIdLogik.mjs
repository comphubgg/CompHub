/*
 * Match-ID im Twitch-Chat (Betreiber, 1.12.2026) - die reine Logik, ohne Netz und ohne Ablage, damit sie sich pruefen laesst
 * (scripts/test/twitchMatchId.test.mjs). Der Rest (Twitch, Ablage, Takt) steht in lib/twitchMatchId.ts.
 *
 * Betreiber: "Oder du schickst sie einfach immer, sobald du sie hast, und 5 Minuten spaeter noch einmal - also immer zweimal. In den Twitch-Chat."
 *
 *   plane()     je Takt: welche Nachrichten jetzt faellig sind (erste sofort, zweite 5 min spaeter - nur, solange er noch im selben Match ist)
 *   vermerke()  nach dem Senden: die Nachricht merken (je Match hoechstens zwei, nie doppelt)
 *   istAnfrage() schreibt jemand den Befehl !matchid (!mid) - und darfAusloesen(): darf er das?
 *   passt()     zaehlt das Match fuer diesen Streamer (nur Turniere, oder alle Battle-Royale-Matches - nie Kreativ-Karten)?
 */

/** Die zweite Nachricht kommt so lange nach der ersten. */
export const ZWEITE_NACH_MS = 5 * 60_000;
/** Ohne Angabe zum Match (Status kurz weg) so lange auf eine Bestaetigung warten, bevor die zweite entfaellt. */
export const ZWEITE_WARTEN_MS = 9 * 60_000;
/** Ein Match, das schon so lange laeuft, wird nicht mehr angekuendigt (ein Fortnite-Match dauert rund 25 min). */
export const ERSTE_FRISCH_MS = 30 * 60_000;
/** Je Kanal so viele Matches merken. */
const JE_KANAL = 40;

export const HEX32 = /^[0-9a-f]{32}$/;

/** Ein leerer Stand: je Kanal-Id die gesehenen Matches, dazu das Protokoll. */
export function neuerStand() {
  return { kanaele: {}, log: [] };
}

/*
 * Was als Turnier zaehlt: alles aus Epics Bestenliste (quelle bestenliste/rangliste) und jede Statuszeile mit "Tournament" (auch uebersetzt) - etwa
 * "Battle Royale: Tournament Settings", "Reload: Tournament Settings". Battle Royale: dazu Ranked/Unranked/Reload/Zero Build. Kreativ-Karten
 * ("Joinable Game - 1v1 Build Fights", "Beitretbares Spiel - ...") zaehlen nie - sonst kaeme bei jeder Box-Fight-Runde eine Nachricht.
 */
const TURNIER = /tournament|turnier|tournoi|torneo|turniej|toernooi|torneio/i;
const BR = /battle royale|ranked|unranked|reload|zero build|null bauen|sin construcci|bez budowania/i;
const KREATIV = /joinable|beitretbar|wolnym miejscem|rejoindre|unirse|creative|kreativ|spectat|beobachten/i;

/** Zaehlt diese Sitzung? modus 'turniere' (Voreinstellung) oder 'br'. */
export function passt(live, modus = 'turniere') {
  if (!live?.matchId) return false;
  if (live.quelle === 'bestenliste' || live.quelle === 'rangliste') return true;
  const zeile = String(live.zeile ?? '');
  const pl = String(live.playlist ?? '');
  if (TURNIER.test(zeile) || /tournament|showdown/i.test(pl)) return true;
  if (modus !== 'br') return false;
  if (KREATIV.test(zeile)) return false;
  return BR.test(zeile) || /playlist_(default|nobuild|br|showdown|habanero)/i.test(pl);
}

/** Die laufende Sitzung eines Streamers: das erste seiner Konten (das eigene zuerst), das gerade in einem zaehlenden Match ist. */
export function aktuellesMatch(epicIds, live, modus = 'turniere') {
  for (const id of epicIds ?? []) {
    const l = live.get(String(id).toLowerCase());
    if (l?.matchId && HEX32.test(String(l.matchId).toLowerCase()) && passt(l, modus)) return { ...l, matchId: String(l.matchId).toLowerCase(), epicId: id };
  }
  return null;
}

const kanalStand = (stand, kanalId) => (stand.kanaele[kanalId] ??= { matches: [], zuletzt: 0 });

/**
 * Was jetzt zu senden ist. streamer: [{ id, kanal, kanalId, epicIds, an, immer, modus, pausiert }], live: Map<epicId, { matchId, quelle, seit, zeile, playlist }>.
 * Zurueck: [{ streamerId, kanalId, kanal, matchId, grund: 'erste' | 'zweite' }]. Aendert den Stand nur fuer Matches, die entfallen (zu alt / schon vorbei).
 */
export function plane(stand, streamer, live, jetzt) {
  const raus = [];
  for (const s of streamer) {
    if (!s?.an || s.immer === false || s.pausiert || !s.kanalId) continue;
    const k = kanalStand(stand, s.kanalId);
    const akt = aktuellesMatch(s.epicIds, live, s.modus);
    // Die zweite Nachricht: 5 min nach der ersten, nur wenn er noch im selben Match ist. Ein anderes Match (oder lange nichts) heisst: vorbei.
    for (const m of k.matches) {
      if (m.zweit != null || jetzt - m.erst < ZWEITE_NACH_MS) continue;
      if (akt?.matchId === m.matchId) raus.push({ streamerId: s.id, kanalId: s.kanalId, kanal: s.kanal, matchId: m.matchId, grund: 'zweite' });
      else if (akt || jetzt - m.erst >= ZWEITE_WARTEN_MS) m.zweit = -1;
    }
    if (akt && !k.matches.some((m) => m.matchId === akt.matchId)) {
      const seit = Date.parse(akt.seit ?? '') || 0;
      if (seit && jetzt - seit > ERSTE_FRISCH_MS) {
        // Laeuft schon zu lange (etwa nach einem Neustart mitten im Match): merken, nicht mehr ankuendigen.
        k.matches.push({ matchId: akt.matchId, erst: jetzt, zweit: -1, alt: true });
      } else {
        raus.push({ streamerId: s.id, kanalId: s.kanalId, kanal: s.kanal, matchId: akt.matchId, grund: 'erste' });
      }
    }
    k.matches = k.matches.slice(-JE_KANAL);
  }
  return raus;
}

/** Nach dem Senden (auch wenn Twitch ablehnte - kein zweiter Versuch derselben Nachricht): merken. */
export function vermerke(stand, aktion, jetzt) {
  const k = kanalStand(stand, aktion.kanalId);
  if (aktion.grund === 'erste') {
    if (!k.matches.some((m) => m.matchId === aktion.matchId)) k.matches.push({ matchId: aktion.matchId, erst: jetzt, zweit: null });
  } else if (aktion.grund === 'zweite') {
    const m = k.matches.find((x) => x.matchId === aktion.matchId);
    if (m) m.zweit = jetzt;
  }
  k.zuletzt = jetzt;
  k.matches = k.matches.slice(-JE_KANAL);
}

/** Wie oft fuer dieses Match schon gesendet wurde (0, 1, 2). */
export function gesendetFuer(stand, kanalId, matchId) {
  const m = stand.kanaele[kanalId]?.matches.find((x) => x.matchId === matchId);
  if (!m || m.alt) return 0;
  return (m.erst ? 1 : 0) + (m.zweit && m.zweit > 0 ? 1 : 0);
}

/** Der Text im Chat - ohne Link (AutoMod und Link-Filter schlucken Links), die Match-ID frei stehend zum Kopieren; mit Spielnummer, wo bekannt. */
/** @param {string} matchId @param {number | null} [spiel] */
export function nachrichtText(matchId, spiel = null) {
  return spiel ? `Match ID (Game ${spiel}): ${matchId} · CompHub` : `Match ID: ${matchId} · CompHub`;
}

/*
 * Nachfrage im Chat - nur der ausdrueckliche Befehl am Anfang der Nachricht (Betreiber, 1.12.2026, nachdem ein Mod den Bot bemerkte: "lol @thecomphub"
 * bekam eine Antwort): !matchid oder !mid, Gross/klein egal. Keine losen Saetze ("match id", "brauche die match id"), keine Erwaehnung des Bots.
 */
const BEFEHL = /^!(matchid|mid)(?![a-z0-9_])/i;
export function istAnfrage(text) {
  return BEFEHL.test(String(text ?? '').trim());
}

/**
 * Wer den Befehl ausloesen darf. wer 'mods' (Voreinstellung): der Streamer, Mods, VIPs und die vom Admin eingetragenen Twitch-Konten; 'alle': jeder.
 * badges: die IRC-Tags "badges" (etwa "broadcaster/1,subscriber/12") und "mod" ("1").
 */
export function darfAusloesen({ login = '', badges = '', mod = '' } = {}, wer = 'mods', erlaubt = []) {
  if (wer === 'alle') return true;
  if (mod === '1') return true;
  const b = String(badges).split(',').map((x) => x.split('/')[0]);
  if (b.some((x) => x === 'broadcaster' || x === 'moderator' || x === 'vip')) return true;
  const l = String(login).toLowerCase();
  return !!l && (erlaubt ?? []).some((e) => String(e).toLowerCase().replace(/^@/, '') === l);
}

/**
 * Gemeinsame Bremse fuer alle Kanaele: Twitch erlaubt einem Konto ohne Moderatorrechte 20 Nachrichten in 30 s - wir bleiben weit darunter
 * (hoechstens 8 in 30 s, mindestens 1,2 s Abstand). Je Kanal zusaetzlich der Slow-Mode des Kanals.
 */
export function darfSenden(verlauf, jetzt, { max = 8, fensterMs = 30_000, abstandMs = 1_200 } = {}) {
  const frisch = verlauf.filter((t) => jetzt - t < fensterMs);
  if (frisch.length >= max) return false;
  return !frisch.length || jetzt - Math.max(...frisch) >= abstandMs;
}

/*
 * Vor einem Cup (Betreiber, 1.12.2026): einmal je Cup-Fenster und Kanal eine Ankuendigung - nur die ZAHL der Spieler in der Lobby, die mit dem
 * Bot-Konto befreundet sind (deren Match-ID kommt schon auf der Startinsel), nie Namen. Ausgeloest von der ersten Turnier-Sitzung des Streamers,
 * solange ein Cup laeuft; "Fenster" sind die windowIds der gerade laufenden Cups. Ist eines davon schon angekuendigt, nicht noch einmal.
 */
export function ankuendigungFaellig(stand, kanalId, liveFenster) {
  if (!liveFenster?.length) return false;
  const schon = stand.kanaele[kanalId]?.angekuendigt ?? [];
  return !liveFenster.some((w) => schon.includes(w));
}

export function ankuendigungVermerken(stand, kanalId, liveFenster) {
  const k = kanalStand(stand, kanalId);
  k.angekuendigt = [...new Set([...(k.angekuendigt ?? []), ...liveFenster])].slice(-30);
}

/** n: verbundene Spieler (Freunde des Bot-Kontos) in der Lobby - 0 oder null (unbekannt): der Hinweis auf den ersten Ausgeschiedenen. */
export function ankuendigungText(n) {
  if (typeof n === 'number' && n > 0) {
    return `${n} player${n === 1 ? '' : 's'} in this lobby connected via CompHub friends – match IDs arrive here earlier than anywhere else`;
  }
  return 'Match IDs are posted here automatically – each appears as soon as the first player is eliminated · CompHub';
}

/** Die Antwort auf !matchid: nur die laufende Match-ID - ohne laufendes Match keine Antwort (null, Betreiber: "stay silent when there's nothing"). */
/** @param {string | null} matchId @param {number | null} [spiel] @returns {string | null} */
export function antwortText(matchId, spiel = null) {
  return matchId ? nachrichtText(matchId, spiel) : null;
}

/* ------------------------------------------------------------------ Quelle "Cup" (Betreiber, 1.12.2026) */

/*
 * "Es muss wissen, welches Match - wenn Europa laeuft und gleichzeitig etwas anderes ... fuer Gripey ist es im Grunde immer Europa, immer nur das FINALE,
 * und nur grosse Cups - keine Ranked Cups, die gleichzeitig laufen." Ein Finale (<= 100 Spieler) ist EINE Lobby: jedes Spiel hat genau eine Match-ID,
 * und jeder Freund des Bots in diesem Finale oder jeder Bestenlisten-Eintrag nach dem ersten Ausscheiden verraet sie. Ohne eingetragene Spieler.
 *
 *   cupPasst()     Cup-Art: Titel enthaelt ein "Einschluss"-Wort, kein "Ausschluss"-Wort, und die Katalog-Art ist nicht ranked/mobile/skin (Marken-Cups).
 *   fensterLage()  zu einem laufenden Fenster: ist es nachweislich eine Lobby, und welches Spiel laeuft (Match-ID, Spielnummer)?
 */
export const CUP_EIN = ['FNCS', 'Performance Evaluation', 'Cash Cup', 'Elite', 'Victory Cup', 'Championship', 'Division'];
export const CUP_AUS = ['Ranked', 'Mobile', 'Test Cup'];
export const CUP_ARTEN_NIE = ['ranked', 'mobile', 'skin'];

export function cupPasst(cup, ein = CUP_EIN, aus = CUP_AUS) {
  const t = String(cup?.titel ?? '').toLowerCase();
  if (CUP_ARTEN_NIE.includes(String(cup?.art ?? ''))) return false;
  if ((aus ?? []).some((w) => w && t.includes(String(w).toLowerCase()))) return false;
  return (ein ?? []).some((w) => w && t.includes(String(w).toLowerCase()));
}

/** Spieler je Team aus der Playlist (Solo 1, Duo 2, Trio 3, Squad 4) - null, wenn nicht erkennbar. */
export function teamAusPlaylist(pl) {
  const p = String(pl ?? '').toLowerCase();
  if (/solo/.test(p)) return 1;
  if (/duo/.test(p)) return 2;
  if (/trio/.test(p)) return 3;
  if (/squad/.test(p)) return 4;
  return null;
}

/** Die Vorrunde (gleiches Event, gleiche Region, die letzte davor) liess hoechstens 100 Spieler weiter - die Runde ist eine Lobby. */
export function vorrundeKlein(fenster, alle) {
  const vor = (alle ?? []).filter((w) => w.eventId === fenster.eventId && w.region === fenster.region && (w.begin ?? 0) < (fenster.begin ?? 0))
    .sort((a, b) => (b.begin ?? 0) - (a.begin ?? 0))[0];
  const n = Number(vor?.qualifiziert);
  const team = teamAusPlaylist(fenster.playlist) ?? 1;
  return Number.isFinite(n) && n > 0 && n * team <= 100;
}

/** Die Spiele eines Fensters aus der Bestenliste: je Match-ID das erste Ausscheiden, Spielnummer, beendet (Platz 1 vergeben). */
export function fensterSpiele(entries) {
  const m = new Map();
  for (const e of entries ?? []) {
    for (const x of e.matches ?? []) {
      if (!x?.sessionId) continue;
      const id = String(x.sessionId).toLowerCase();
      const t = Date.parse(x.endTime ?? '') || 0;
      const a = m.get(id) ?? { matchId: id, erstes: t || Infinity, ende: false };
      if (t && t < a.erstes) a.erstes = t;
      if (x.placement === 1) a.ende = true;
      m.set(id, a);
    }
  }
  return [...m.values()].sort((a, b) => a.erstes - b.erstes).map((x, i) => ({ ...x, spiel: i + 1 }));
}

const plKern = (p) => String(p ?? '').toLowerCase().replace(/^playlist_/, '');

/**
 * Die Lage eines laufenden Fensters. fenster: Katalog-Fenster { eventId, windowId, region, begin, istFinale, playlist }, alle: alle Fenster des Cups,
 * seite: erste Seite der Bestenliste { entries, totalPages }, freunde: Map<epicId, { sessionId, seit, zeile, playlist }> (Status der Bot-Freunde).
 * Zurueck: { eindeutig, grund, aktuell: { matchId, spiel, seit, quelle } | null }.
 * @param {{ fenster: any, alle?: any[], seite?: any, freunde?: Map<string, any> }} a
 */
export function fensterLage({ fenster, alle = [], seite = null, freunde = new Map() }) {
  const entries = seite?.entries ?? [];
  const team = Math.max(0, ...entries.map((e) => e.players?.length ?? 0)) || teamAusPlaylist(fenster.playlist) || 1;
  const spiele = fensterSpiele(entries);
  const meisteSpiele = Math.max(0, ...entries.map((e) => (e.matches ?? []).filter((x) => x?.sessionId).length));
  // Mehr verschiedene Match-IDs als das beste Team Spiele hat: mehrere Lobbys.
  if (spiele.length > meisteSpiele) return { eindeutig: false, grund: 'mehrere Lobbys', aktuell: null };
  const katalogKlein = !!fenster.istFinale || vorrundeKlein(fenster, alle);
  const laufzeitKlein = entries.length > 0 && (seite?.totalPages ?? 1) <= 1 && entries.length * team <= 100 && spiele.some((x) => x.ende);
  if (!katalogKlein && !laufzeitKlein) return { eindeutig: false, grund: 'nicht als eine Lobby belegt', aktuell: null };

  let aktuell = null;
  const neuestes = spiele[spiele.length - 1];
  if (neuestes && !neuestes.ende) aktuell = { matchId: neuestes.matchId, spiel: neuestes.spiel, seit: Number.isFinite(neuestes.erstes) ? new Date(neuestes.erstes).toISOString() : null, quelle: 'bestenliste' };

  // Schon auf der Startinsel: Freunde des Bots, die in diesem Fenster spielen (in der Bestenliste) oder dieselbe Playlist haben, in einer neuen Sitzung.
  const teilnehmer = new Set(entries.flatMap((e) => (e.players ?? []).map((p) => String(p.id).toLowerCase())));
  const bekannt = new Set(spiele.map((x) => x.matchId));
  const kandidaten = new Map();
  for (const [id, f] of freunde) {
    const sid = String(f?.sessionId ?? '').toLowerCase();
    if (!HEX32.test(sid) || bekannt.has(sid)) continue;
    const gleichePlaylist = !!f.playlist && !!fenster.playlist && plKern(f.playlist) === plKern(fenster.playlist);
    if (!(teilnehmer.has(String(id).toLowerCase()) && passt({ matchId: sid, quelle: 'freund', zeile: f.zeile, playlist: f.playlist })) && !gleichePlaylist) continue;
    const a = kandidaten.get(sid);
    if (!a || (Date.parse(f.seit ?? '') || Infinity) < (Date.parse(a.seit ?? '') || Infinity)) kandidaten.set(sid, { seit: f.seit ?? null });
  }
  if (kandidaten.size === 1) {
    const [sid, k] = [...kandidaten.entries()][0];
    aktuell = { matchId: sid, spiel: spiele.length + 1, seit: k.seit, quelle: 'freund' };
  }
  return { eindeutig: true, grund: null, aktuell };
}
