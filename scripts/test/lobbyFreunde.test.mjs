// node --test scripts/test/lobbyFreunde.test.mjs
// Die Regeln, wann ein Lobby-Bot eine Freundschaft wieder loest (lib/lobbyFreunde.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  leererStand, standPruefen, botFreundMerken, botFreundVergessen, termineAufnehmen, termineFuer, entfernenPlan, entfernenFehler, altbestandAufnehmen,
  botFreundeListe, NACH_ENDE_MS, OHNE_TERMIN_MS, ALTBESTAND_FRIST_MS,
} from '../../lib/lobbyFreunde.mjs';

const H = 3_600_000;
const T0 = Date.UTC(2026, 11, 5, 12);
const BOT = 'b'.repeat(32);
const BOT2 = 'c'.repeat(32);
const A = 'a'.repeat(32);
const P = '1'.repeat(32);

test('ohne Termin: 24 h nach der Freundschaft', () => {
  const s = leererStand();
  const e = botFreundMerken(s, BOT, { epicId: A, grund: 'auftrag', seit: T0 }, T0);
  assert.equal(entfernenPlan(e, [], { jetzt: T0 + 23 * H }).faellig, false);
  const p = entfernenPlan(e, [], { jetzt: T0 + 24 * H });
  assert.equal(p.ab, T0 + OHNE_TERMIN_MS);
  assert.equal(p.faellig, true);
  assert.match(p.warum, /24 h after the friendship/);
});

test('Probe: 2 h nach dem Ende der Probe', () => {
  const s = leererStand();
  const e = botFreundMerken(s, BOT, { epicId: A, grund: 'probe', ende: T0 + 600_000, seit: T0 }, T0);
  const p = entfernenPlan(e, [], { jetzt: T0 + H });
  assert.equal(p.ab, T0 + 600_000 + NACH_ENDE_MS);
  assert.equal(p.faellig, false);
  assert.equal(entfernenPlan(e, [], { jetzt: T0 + 3 * H }).faellig, true);
});

test('Session vorbei: Ende + 2 h, auch wenn die Freundschaft juenger als 24 h ist', () => {
  const s = leererStand();
  const e = botFreundMerken(s, BOT, { epicId: A, grund: 'vorfreund', seit: T0 }, T0);
  const t = [{ id: 'creator:x:1', quelle: 'X: Customs', beginn: T0 + H, ende: T0 + 4 * H }];
  assert.equal(entfernenPlan(e, t, { jetzt: T0 + 5 * H, vorfreund: true }).faellig, false);
  const p = entfernenPlan(e, t, { jetzt: T0 + 6 * H, vorfreund: true });
  assert.equal(p.ab, T0 + 6 * H);
  assert.equal(p.faellig, true);
  assert.match(p.warum, /X: Customs ended/);
});

test('nie entfernen, solange in den naechsten 24 h ein Event mit diesem Bot kommt - auch nach 24 h Freundschaft', () => {
  const s = leererStand();
  const e = botFreundMerken(s, BOT, { epicId: A, grund: 'vorfreund', seit: T0 - 3 * 24 * H }, T0);
  const t = [{ id: 'creator:x:1', beginn: T0 + 5 * H, ende: T0 + 8 * H }];
  const p = entfernenPlan(e, t, { jetzt: T0, vorfreund: true });
  assert.equal(p.faellig, false);
  assert.equal(p.ab, T0 + 10 * H);
  // ein frueheres Event ist vorbei, ein spaeteres kommt: das spaetere zaehlt
  const t2 = [{ id: 'alt', beginn: T0 - 30 * H, ende: T0 - 27 * H }, ...t];
  assert.equal(entfernenPlan(e, t2, { jetzt: T0, vorfreund: true }).faellig, false);
});

test('Cup ohne Ende (Auswahl steht): bleibt; nach "Event finished": Ende + 2 h', () => {
  const s = leererStand();
  const e = botFreundMerken(s, BOT, { epicId: A, grund: 'vorfreund', seit: T0 - 5 * 24 * H }, T0);
  const p = entfernenPlan(e, [{ id: 'cup', quelle: 'CompHub Cup', beginn: null, ende: null }], { jetzt: T0, vorfreund: true });
  assert.equal(p.ab, null);
  assert.equal(p.faellig, false);
  assert.equal(entfernenPlan(e, [{ id: 'cup', beginn: null, ende: T0 }], { jetzt: T0 + 2 * H, vorfreund: true }).faellig, true);
});

test('Vorab-Freundschaft ohne frische Termine der Seite: wartet', () => {
  const s = leererStand();
  const e = botFreundMerken(s, BOT, { epicId: A, grund: 'vorfreund', seit: T0 - 48 * H }, T0);
  const p = entfernenPlan(e, [], { jetzt: T0, vorfreund: true, termineFrisch: false });
  assert.equal(p.faellig, false);
  assert.match(p.warum, /waiting for event times/);
  // ohne Bindung an eine Vorab-Freundschaft (Probe, Altbestand) braucht es keine Termine
  assert.equal(entfernenPlan(e, [], { jetzt: T0, vorfreund: false, termineFrisch: false }).faellig, true);
});

test('Termine zaehlen nur fuer den zugeteilten Bot (oder den eigenen Anlass)', () => {
  const t = [{ id: 'creator:x:1', beginn: T0, ende: T0 + H }, { id: 'auftrag-7', beginn: null, ende: T0 + 2 * H }];
  const e = { epicId: A, session: 'auftrag-7' };
  assert.equal(termineFuer(e, t, true).length, 2);
  assert.deepEqual(termineFuer(e, t, false).map((x) => x.id), ['auftrag-7']);
  assert.deepEqual(termineFuer({ epicId: A, session: 'probe' }, t, false), []);
});

test('"Remove now" schlaegt alles, auch ein laufendes Event', () => {
  const s = leererStand();
  const e = botFreundMerken(s, BOT, { epicId: A, grund: 'vorfreund', seit: T0 }, T0);
  e.jetzt = T0;
  const p = entfernenPlan(e, [{ id: 'cup', beginn: null, ende: null }], { jetzt: T0 + 1000, vorfreund: true, termineFrisch: false });
  assert.equal(p.faellig, true);
});

test('Fehler beim Loesen: Freund weg -> vergessen; Drosselung -> Pause; sonst spaeter mit wachsendem Abstand', () => {
  const e = { versuche: 0 };
  assert.deepEqual(entfernenFehler(e, 'FriendNotFoundError', 'x', T0), { weg: true });
  const r1 = entfernenFehler(e, 'EpicgamesAPIError', 'HTTP 429 errors.com.epicgames.common.throttled', T0);
  assert.equal(r1.pause, true);
  assert.equal(r1.naechster, T0 + 5 * 60_000);
  const r2 = entfernenFehler(e, 'EpicgamesAPIError', 'HTTP 500', T0);
  assert.equal(r2.pause, undefined);
  assert.equal(r2.naechster, T0 + 10 * 60_000);
  assert.equal(entfernenPlan({ ...e, seit: T0 - 48 * H }, [], { jetzt: T0 }).faellig, false, 'wartet bis naechster');
});

test('merken: nie den Bot selbst, frueheres "seit" bleibt, genauerer Grund ersetzt den Altbestand, spaeteres Ende zaehlt', () => {
  const s = leererStand();
  assert.equal(botFreundMerken(s, BOT, { epicId: BOT, grund: 'probe' }), null);
  assert.equal(botFreundMerken(s, BOT, { epicId: 'xyz', grund: 'probe' }), null);
  botFreundMerken(s, BOT, { epicId: A, grund: 'altbestand', seit: T0 - 10 * H, mindestens: T0 + H }, T0);
  const e = botFreundMerken(s, BOT, { epicId: A, grund: 'vorfreund', quelle: 'cup', seit: T0 }, T0);
  assert.equal(e.grund, 'vorfreund');
  assert.equal(e.seit, T0 - 10 * H);
  assert.equal(e.mindestens, null);
  botFreundMerken(s, BOT, { epicId: A, grund: 'probe', ende: T0 + H }, T0);
  botFreundMerken(s, BOT, { epicId: A, grund: 'probe', ende: T0 }, T0);
  assert.equal(s.bots[BOT].freunde[A].ende, T0 + H);
  assert.equal(s.bots[BOT].freunde[A].grund, 'vorfreund', 'eine Probe aendert den Anlass nicht');
  assert.equal(botFreundVergessen(s, BOT, A), true);
  assert.equal(botFreundVergessen(s, BOT, A), false);
});

test('Altbestand: einmalig je Bot, nie andere Bots, Zugeteilte als Vorab-Freundschaft, fruehestens nach 1 h', () => {
  const s = leererStand();
  const zugeteilt = new Map([[P, { epicId: P, name: 'Spieler', quelle: 'cup', gruppe: 'cup-1' }]]);
  const neu = altbestandAufnehmen(s, BOT, [{ id: A, name: 'Betreiber', seit: T0 - 4 * 24 * H }, { id: BOT2 }, { id: P, seit: T0 - H }], { botKonten: [BOT, BOT2], zugeteilt, jetzt: T0 });
  assert.deepEqual(neu.map((e) => [e.epicId, e.grund]), [[A, 'altbestand'], [P, 'vorfreund']]);
  // Trockenlauf-Plan: der alte Freund ist faellig, aber erst nach der Stunde zum Nachsehen
  const pA = entfernenPlan(s.bots[BOT].freunde[A], [], { jetzt: T0 });
  assert.equal(pA.ab, T0 + ALTBESTAND_FRIST_MS);
  assert.equal(pA.faellig, false);
  assert.equal(entfernenPlan(s.bots[BOT].freunde[A], [], { jetzt: T0 + ALTBESTAND_FRIST_MS }).faellig, true);
  // zweiter Start: nichts mehr
  assert.deepEqual(altbestandAufnehmen(s, BOT, [{ id: '2'.repeat(32) }], { jetzt: T0 + H }), []);
});

test('Termine der Seite ersetzen die alten; Stand ueberlebt Speichern/Laden; Liste sortiert faellige zuerst', () => {
  const s = leererStand();
  termineAufnehmen(s, [{ epicId: A, id: 'cup', beginn: null, ende: null }, { epicId: 'kaputt', id: 'x' }, { epicId: P, id: 'creator:x:1', beginn: T0, ende: T0 + H }], T0);
  assert.deepEqual(Object.keys(s.termine).sort(), [P, A].sort());
  termineAufnehmen(s, [{ epicId: P, id: 'creator:x:1', beginn: T0, ende: T0 + H }], T0 + 1);
  assert.deepEqual(Object.keys(s.termine), [P]);
  assert.equal(s.termineStand, T0 + 1);
  botFreundMerken(s, BOT, { epicId: A, grund: 'auftrag', seit: T0 }, T0);
  botFreundMerken(s, BOT, { epicId: P, grund: 'probe', ende: T0 - 10 * H, seit: T0 - 11 * H }, T0);
  const s2 = standPruefen(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(s2, s);
  const l = botFreundeListe(s2, BOT, (e) => entfernenPlan(e, [], { jetzt: T0 }));
  assert.deepEqual(l.map((x) => x.epicId), [P, A]);
  assert.equal(l[0].faellig, true);
});

test('Ende einer Creator-Session (lib/creatorWertung.mjs sessionEnde) und des Cups (lib/cupLobby.mjs cupEnde)', async () => {
  const { sessionEnde } = await import('../../lib/creatorWertung.mjs');
  const { cupEnde } = await import('../../lib/cupLobby.mjs');
  const b = T0;
  assert.equal(sessionEnde({ beginn: b, spiele: [] }), b + 6 * H, 'geplant: 6 h nach Beginn');
  assert.equal(sessionEnde({ beginn: b, beendet: true, beendetAm: b + 2 * H, spiele: [] }), b + 2 * H);
  assert.equal(sessionEnde({ beginn: b, beendet: true, spiele: [{ zeit: b + H }] }), b + H, 'alte Sessions ohne beendetAm: letztes Spiel');
  assert.equal(sessionEnde({ beginn: b, spieleZahl: 2, spiele: [{ zeit: b + H }, { zeit: b + 2 * H }] }), b + 2 * H);
  assert.equal(sessionEnde({ beginn: 0, spiele: [] }), null);
  assert.equal(cupEnde({ lobby: {} }), null);
  assert.equal(cupEnde({ lobby: { ende: { k1: { zeit: b + H }, k2: { zeit: b } } } }), b);
});
