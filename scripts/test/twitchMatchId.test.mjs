// node --test scripts/test/twitchMatchId.test.mjs
// Match-ID im Twitch-Chat (lib/twitchMatchIdLogik.mjs): zweimal je Match, nie mehr; Ausloeser im Chat; Kreativ-Karten zaehlen nicht.
import test from 'node:test';
import assert from 'node:assert/strict';
import { plane, vermerke, neuerStand, istAnfrage, passt, nachrichtText, darfSenden, gesendetFuer, ZWEITE_NACH_MS } from '../../lib/twitchMatchIdLogik.mjs';

const M1 = '7b769e7f0a804eeb8e78d4b0206a3c07';
const M2 = 'd25c39694b3c47e8892059565f220805';
const EPIC = 'a'.repeat(32);
const MATE = 'b'.repeat(32);
const S = { id: 's1', kanal: 'streamer', kanalId: '111', epicIds: [EPIC, MATE], an: true, immer: true, modus: 'turniere', pausiert: null };
const T0 = Date.parse('2026-12-01T21:00:00Z');
const turnier = (matchId, seit = new Date(T0).toISOString()) => ({ matchId, quelle: 'freund', seit, zeile: 'Battle Royale: Tournament Settings - 98 Left', playlist: null });

/** Simulation: alle 15 s ein Takt, "gesendet" sammelt die Nachrichten (statt Twitch). */
function lauf(stand, liveBis, bisMs, streamer = [S]) {
  const gesendet = [];
  for (let t = T0; t <= T0 + bisMs; t += 15_000) {
    const live = liveBis(t);
    for (const a of plane(stand, streamer, live, t)) { gesendet.push({ t: t - T0, text: nachrichtText(a.matchId), ...a }); vermerke(stand, a, t); }
  }
  return gesendet;
}

test('neue Match-ID: sofort eine Nachricht, 5 min spaeter die zweite, danach nie mehr', () => {
  const st = neuerStand();
  const g = lauf(st, () => new Map([[EPIC, turnier(M1)]]), 25 * 60_000);
  assert.deepEqual(g.map((x) => [x.t, x.grund, x.matchId]), [[0, 'erste', M1], [ZWEITE_NACH_MS, 'zweite', M1]]);
  assert.equal(g[0].text, `Match ID: ${M1} · CompHub`);
  assert.equal(gesendetFuer(st, '111', M1), 2);
});

test('Match nach 3 min vorbei (naechstes Match): keine Wiederholung des alten, das neue bekommt seine zwei', () => {
  const st = neuerStand();
  const g = lauf(st, (t) => new Map([[EPIC, turnier(t - T0 < 3 * 60_000 ? M1 : M2)]]), 20 * 60_000);
  assert.deepEqual(g.map((x) => [x.t, x.grund, x.matchId]), [[0, 'erste', M1], [180_000, 'erste', M2], [480_000, 'zweite', M2]]);
});

test('Status kurz weg: die zweite wartet auf die Bestaetigung; bleibt er lange weg, entfaellt sie', () => {
  const st = neuerStand();
  // 4-6 min kein Status, dann wieder im selben Match: zweite bei 6 min.
  const g = lauf(st, (t) => (t - T0 >= 4 * 60_000 && t - T0 < 6 * 60_000 ? new Map() : new Map([[EPIC, turnier(M1)]])), 15 * 60_000);
  assert.deepEqual(g.map((x) => [x.t, x.grund]), [[0, 'erste'], [360_000, 'zweite']]);
  const st2 = neuerStand();
  const g2 = lauf(st2, (t) => (t - T0 < 60_000 ? new Map([[EPIC, turnier(M1)]]) : new Map()), 15 * 60_000);
  assert.deepEqual(g2.map((x) => x.grund), ['erste']);
});

test('Mitspieler (Duo): sein Match zaehlt, wenn der Streamer selbst keins hat; dieselbe ID nicht doppelt', () => {
  const st = neuerStand();
  const g = lauf(st, () => new Map([[MATE, turnier(M1)], [EPIC, turnier(M1)]]), 6 * 60_000);
  assert.deepEqual(g.map((x) => x.grund), ['erste', 'zweite']);
  const st2 = neuerStand();
  assert.equal(lauf(st2, () => new Map([[MATE, turnier(M2)]]), 0)[0].matchId, M2);
});

test('Kreativ-Karten nie, Ranked nur im Modus "br", Bestenliste immer', () => {
  assert.equal(passt({ matchId: M1, quelle: 'freund', zeile: 'Joinable Game - 1v1 Build Fights' }, 'br'), false);
  assert.equal(passt({ matchId: M1, quelle: 'freund', zeile: 'Beitretbares Spiel – 1V1 BUILD' }, 'turniere'), false);
  assert.equal(passt({ matchId: M1, quelle: 'freund', zeile: 'Battle Royale Build Ranked Duos - 40 Left' }, 'turniere'), false);
  assert.equal(passt({ matchId: M1, quelle: 'freund', zeile: 'Battle Royale Build Ranked Duos - 40 Left' }, 'br'), true);
  assert.equal(passt({ matchId: M1, quelle: 'rangliste', zeile: '' }, 'turniere'), true);
  assert.equal(passt({ matchId: M1, quelle: 'freund', zeile: 'Reload: Tournament Settings – 30 Left' }, 'turniere'), true);
});

test('aus, angehalten, ohne "immer" oder zu altes Match: nichts', () => {
  for (const s of [{ ...S, an: false }, { ...S, pausiert: { grund: 'x', seit: '' } }, { ...S, immer: false }]) {
    assert.equal(lauf(neuerStand(), () => new Map([[EPIC, turnier(M1)]]), 10 * 60_000, [s]).length, 0);
  }
  const alt = new Date(T0 - 40 * 60_000).toISOString();
  assert.equal(lauf(neuerStand(), () => new Map([[EPIC, turnier(M1, alt)]]), 10 * 60_000).length, 0);
});

test('nach einem Neustart mit gespeichertem Stand: keine Wiederholung', () => {
  const st = neuerStand();
  lauf(st, () => new Map([[EPIC, turnier(M1)]]), 6 * 60_000);
  const kopie = JSON.parse(JSON.stringify(st));
  assert.equal(lauf(kopie, () => new Map([[EPIC, turnier(M1)]]), 10 * 60_000).length, 0);
});

test('Ausloeser im Chat: nur !matchid / !mid am Anfang, keine Erwaehnung, keine losen Saetze', () => {
  for (const t of ['!matchid', '!matchID', '!MID', '!mid pls', '  !matchid']) assert.equal(istAnfrage(t), true, t);
  for (const t of ['lol @thecomphub', 'thecomphub', 'match id', 'need match id', 'brauche die match id', 'what is the !matchid', '!matchids', '!middle', 'matchid', '']) {
    assert.equal(istAnfrage(t), false, t);
  }
});

test('wer ausloesen darf: Streamer, Mods, VIPs, eingetragene Konten - oder jeder', async () => {
  const { darfAusloesen } = await import('../../lib/twitchMatchIdLogik.mjs');
  assert.equal(darfAusloesen({ login: 'x', badges: 'broadcaster/1' }), true);
  assert.equal(darfAusloesen({ login: 'x', badges: 'moderator/1,subscriber/6' }), true);
  assert.equal(darfAusloesen({ login: 'x', badges: '', mod: '1' }), true);
  assert.equal(darfAusloesen({ login: 'x', badges: 'vip/1' }), true);
  assert.equal(darfAusloesen({ login: 'x', badges: 'subscriber/12' }), false);
  assert.equal(darfAusloesen({ login: 'Juanito', badges: '' }, 'mods', ['juanito']), true);
  assert.equal(darfAusloesen({ login: 'other', badges: '' }, 'mods', ['juanito']), false);
  assert.equal(darfAusloesen({ login: 'other', badges: '' }, 'alle', []), true);
});

test('Bremse: hoechstens 8 Nachrichten in 30 s, 1,2 s Abstand', () => {
  assert.equal(darfSenden([], 0), true);
  assert.equal(darfSenden([1000], 1500), false);
  assert.equal(darfSenden([1000], 2300), true);
  const voll = Array.from({ length: 8 }, (_, i) => i * 2000);
  assert.equal(darfSenden(voll, 20_000), false);
  assert.equal(darfSenden(voll, 31_000), true);
});

test('Ankuendigung: einmal je Cup-Fenster und Kanal, nur mit laufendem Cup; Texte', async () => {
  const { ankuendigungFaellig, ankuendigungVermerken, ankuendigungText, antwortText } = await import('../../lib/twitchMatchIdLogik.mjs');
  const st = neuerStand();
  assert.equal(ankuendigungFaellig(st, '111', []), false);
  assert.equal(ankuendigungFaellig(st, '111', ['w1']), true);
  ankuendigungVermerken(st, '111', ['w1']);
  assert.equal(ankuendigungFaellig(st, '111', ['w1']), false);
  assert.equal(ankuendigungFaellig(st, '111', ['w1', 'w2']), false);
  assert.equal(ankuendigungFaellig(st, '222', ['w1']), true);
  assert.equal(ankuendigungFaellig(st, '111', ['w3']), true);
  assert.match(ankuendigungText(5), /^5 players in this lobby connected via CompHub friends/);
  assert.match(ankuendigungText(1), /^1 player in/);
  assert.match(ankuendigungText(0), /first player is eliminated/);
  assert.match(ankuendigungText(null), /first player is eliminated/);
  assert.equal(antwortText(M1), `Match ID: ${M1} · CompHub`);
  assert.equal(antwortText(null), null);
  for (const t of [ankuendigungText(3), ankuendigungText(0), nachrichtText(M1)]) assert.doesNotMatch(t, /https?:|\.com/);
});

test('Quelle Cup: grosse Cups ja, Ranked/Mobile/Marken-Cups nein', async () => {
  const { cupPasst } = await import('../../lib/twitchMatchIdLogik.mjs');
  assert.equal(cupPasst({ titel: 'Performance Evaluation All Cup', art: 'championship' }), true);
  assert.equal(cupPasst({ titel: 'FNCS Solos Finals', art: 'championship' }), true);
  assert.equal(cupPasst({ titel: 'Trios Cash Cup (Battle Royale)', art: 'cash' }), true);
  assert.equal(cupPasst({ titel: 'Solo Ranked Cup (Battle Royale)', art: 'ranked' }), false);
  assert.equal(cupPasst({ titel: 'Champion Teal Knight FNCS Cup · Solo (Zero Build)', art: 'skin' }), false);
  assert.equal(cupPasst({ titel: 'Mobile Reload (Mini Venture) Victory Cup (Zero Build)', art: 'finals' }), false);
  assert.equal(cupPasst({ titel: 'Scott Pilgrim Cup · Duos (Battle Royale)', art: 'skin' }), false);
});

test('Quelle Cup: Finale (eine Lobby) - Match-ID aus Bestenliste und vorher aus einem Freund, mit Spielnummer; mehrere Lobbys nie', async () => {
  const { fensterLage } = await import('../../lib/twitchMatchIdLogik.mjs');
  const r1 = { eventId: 'ev', windowId: 'R1', region: 'EU', begin: 1, qualifiziert: 26, playlist: 'Playlist_ShowdownTournament_FN_Trios' };
  const r2 = { eventId: 'ev', windowId: 'R2', region: 'EU', begin: 2, playlist: 'Playlist_ShowdownTournament_FN_Trios' };
  const t = (h) => new Date(T0 + h * 60_000).toISOString();
  const team = (n, spiele) => ({ players: [0, 1, 2].map((i) => ({ id: `${n}${i}`.padEnd(32, '0') })), matches: spiele });
  // Vor dem ersten Ausscheiden: nichts - ausser ein Freund mit derselben Playlist.
  assert.deepEqual(fensterLage({ fenster: r2, alle: [r1, r2], seite: { entries: [], totalPages: 0 } }), { eindeutig: true, grund: null, aktuell: null });
  const f = new Map([[EPIC, { sessionId: M1, seit: t(0), zeile: 'Battle Royale: Tournament Settings', playlist: 'Playlist_ShowdownTournament_FN_Trios' }]]);
  assert.deepEqual(fensterLage({ fenster: r2, alle: [r1, r2], seite: { entries: [], totalPages: 0 }, freunde: f }).aktuell, { matchId: M1, spiel: 1, seit: t(0), quelle: 'freund' });
  // Spiel 1 laeuft (erste Ausgeschiedene): aus der Bestenliste.
  const s1 = { entries: [team('a', [{ sessionId: M1, endTime: t(5), placement: 70 }]), team('b', [{ sessionId: M1, endTime: t(4), placement: 75 }])], totalPages: 1 };
  assert.deepEqual(fensterLage({ fenster: r2, alle: [r1, r2], seite: s1 }).aktuell, { matchId: M1, spiel: 1, seit: t(4), quelle: 'bestenliste' });
  // Spiel 1 vorbei, Spiel 2 auf der Startinsel: ein Freund, der in der Bestenliste steht, in neuer Sitzung -> Spiel 2.
  const s2 = { entries: [team('a', [{ sessionId: M1, endTime: t(20), placement: 1 }]), team('b', [{ sessionId: M1, endTime: t(4), placement: 75 }])], totalPages: 1 };
  assert.equal(fensterLage({ fenster: r2, alle: [r1, r2], seite: s2 }).aktuell, null);
  const fa = new Map([['a0'.padEnd(32, '0'), { sessionId: M2, seit: t(25), zeile: 'Battle Royale: Tournament Settings - 78 Left', playlist: null }]]);
  assert.deepEqual(fensterLage({ fenster: r2, alle: [r1, r2], seite: s2, freunde: fa }).aktuell, { matchId: M2, spiel: 2, seit: t(25), quelle: 'freund' });
  // Ein Ranked-Freund (nicht in der Bestenliste, andere Playlist) zaehlt nicht.
  const fr = new Map([[MATE, { sessionId: M2, seit: t(25), zeile: 'Battle Royale: Tournament Settings', playlist: 'Playlist_ShowdownTournament_FN_RC_Solo' }]]);
  assert.equal(fensterLage({ fenster: r2, alle: [r1, r2], seite: s2, freunde: fr }).aktuell, null);
  // Qualifikation mit vielen Lobbys: zwei Match-IDs im ersten Spiel -> nie eindeutig; Runde 1 ohne Beleg auch nicht.
  const viele = { entries: [team('a', [{ sessionId: M1, endTime: t(5) }]), team('b', [{ sessionId: M2, endTime: t(5) }])], totalPages: 40 };
  assert.equal(fensterLage({ fenster: r2, alle: [r1, r2], seite: viele }).eindeutig, false);
  assert.equal(fensterLage({ fenster: r1, alle: [r1, r2], seite: s1 }).eindeutig, false);
  assert.equal(fensterLage({ fenster: { ...r1, istFinale: true }, alle: [r1], seite: s1 }).eindeutig, true);
  assert.equal(nachrichtText(M2, 2), `Match ID (Game 2): ${M2} · CompHub`);
});
