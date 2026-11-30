// node --test scripts/test/creatorSofort.test.mjs
// Sofort-Analyse der Creator-Sessions (lib/creatorSofortLogik.mjs). Match-IDs wie echte (32 Hex), Spieler a..d.
import test from 'node:test';
import assert from 'node:assert/strict';
import { beobachte, neuerStand, nummerVergeben, anzeigeNummer, sicher, sicht, spielGehoertZurSession, gleichesSpiel } from '../../lib/creatorSofortLogik.mjs';

const M1 = '7b769e7f0a804eeb8e78d4b0206a3c07';
const M2 = 'd25c39694b3c47e8892059565f220805';
const PUB = '5cc7fa54e5ee4bd091f99f8c0b04db90';
const id = (c) => c.repeat(32);
const [A, B, C, D] = ['a', 'b', 'c', 'd'].map(id);

test('zwei Spieler im selben Spiel: ein sicheres Spiel mit der fruehesten Sichtung als Start', () => {
  const st = neuerStand();
  const p = new Map([[A, { sessionId: M1, seit: '2026-11-29T19:07:07.891Z' }], [B, { sessionId: M1.toUpperCase(), seit: '2026-11-29T19:07:04.064Z' }], [C, { sessionId: null }]]);
  assert.equal(beobachte(st, new Set([A, B, C]), p, Date.parse('2026-11-29T19:08:00Z')), true);
  assert.equal(st.spiele.length, 1);
  assert.equal(st.spiele[0].matchId, M1);
  assert.equal(new Date(st.spiele[0].start).toISOString(), '2026-11-29T19:07:04.064Z');
  assert.deepEqual(st.spiele[0].melder.sort(), [A, B].sort());
  assert.equal(sicher(st.spiele[0]), true);
  // Zweiter Takt: nichts Neues.
  assert.equal(beobachte(st, new Set([A, B, C]), p, Date.parse('2026-11-29T19:08:10Z')), false);
});

test('ein einzelner Spieler in einem Pub ist nicht sicher und erscheint oeffentlich nicht; der Host sieht ihn', () => {
  const st = neuerStand();
  beobachte(st, new Set([A, B]), new Map([[A, { sessionId: PUB, seit: 1000 }]]), 2000);
  assert.equal(sicher(st.spiele[0]), false);
  assert.equal(sicht(st, [], false).length, 0);
  assert.equal(sicht(st, [], true).length, 1);
  // Kein Replay -> verworfen, keine Nummer.
  st.spiele[0].status = 'ohne-replay';
  assert.equal(sicht(st, [], true)[0].nr, null);
});

test('Nummern: frei laut Session-Ergebnissen, einmal vergeben bleibt sie', () => {
  const st = neuerStand();
  beobachte(st, new Set([A, B]), new Map([[A, { sessionId: M1, seit: 1000 }], [B, { sessionId: M1, seit: 1000 }]]), 1000);
  beobachte(st, new Set([A, B]), new Map([[A, { sessionId: M2, seit: 5000 }], [B, { sessionId: M2, seit: 5000 }]]), 5000);
  // Spiel 1 hat der Host schon hochgeladen.
  assert.equal(anzeigeNummer(st, st.spiele[0], [1]), 2);
  assert.equal(anzeigeNummer(st, st.spiele[1], [1]), 3);
  assert.equal(nummerVergeben(st, st.spiele[1], [1]), 2);
  assert.equal(nummerVergeben(st, st.spiele[0], [1]), 3);
  assert.equal(nummerVergeben(st, st.spiele[0], [1, 3]), 3, 'bleibt');
});

test('Zugehoerigkeit: mindestens zwei angemeldete Spieler im Replay', () => {
  const spiel = { teams: [{ platz: 1, spieler: [{ epicId: A }, { epicId: id('e') }] }, { platz: 2, spieler: [{ epicId: B }] }] };
  assert.deepEqual(spielGehoertZurSession(spiel, new Set([A, B, C])), { ok: true, treffer: 2 });
  assert.equal(spielGehoertZurSession(spiel, new Set([A, C, D])).ok, false);
  assert.equal(spielGehoertZurSession(spiel, new Set([A])).ok, true, 'nur ein Angemeldeter: der eine reicht');
});

test('gleiches Spiel: Upload und Server-Replay desselben Spiels werden erkannt, ein anderes nicht', () => {
  const a = { teams: [{ platz: 1, spieler: [{ epicId: A }] }, { platz: 2, spieler: [{ epicId: B }] }, { platz: 3, spieler: [{ epicId: C }, { epicId: D }] }] };
  const b = { teams: [{ platz: 1, spieler: [{ epicId: A }] }, { platz: 2, spieler: [{ epicId: B }] }, { platz: 3, spieler: [{ epicId: C }, { epicId: D }] }] };
  const c = { teams: [{ platz: 1, spieler: [{ epicId: B }] }, { platz: 2, spieler: [{ epicId: A }] }, { platz: 4, spieler: [{ epicId: C }, { epicId: D }] }] };
  assert.equal(gleichesSpiel(a, b), true);
  assert.equal(gleichesSpiel(a, c), false);
});

test('Sicht: fertig nach Sekunden ab Spielende', () => {
  const st = neuerStand();
  beobachte(st, new Set([A, B]), new Map([[A, { sessionId: M1, seit: 0 }], [B, { sessionId: M1, seit: 0 }]]), 0);
  Object.assign(st.spiele[0], { status: 'fertig', ende: 1_000_000, fertigAm: 1_038_000, nr: 1 });
  const [s] = sicht(st, [1], false);
  assert.equal(s.fertigNachSek, 38);
  assert.equal(s.nr, 1);
  assert.equal(s.melder, undefined, 'oeffentlich ohne Melder');
});
