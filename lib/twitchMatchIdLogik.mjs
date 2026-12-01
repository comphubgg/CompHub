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

/** Der Text im Chat - ohne Link (AutoMod und Link-Filter schlucken Links), die Match-ID frei stehend zum Kopieren. */
export function nachrichtText(matchId) {
  return `Match ID: ${matchId} · CompHub`;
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
export function antwortText(matchId) {
  return matchId ? nachrichtText(matchId) : null;
}
