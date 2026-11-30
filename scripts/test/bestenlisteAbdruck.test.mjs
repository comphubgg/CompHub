// node --test scripts/test/bestenlisteAbdruck.test.mjs
// Kopierte Bestenlisten (11.10.2026) und das Finale nach der Kennung - siehe lib/bestenlisteAbdruck.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { abdruck, doppelWache, keinFinaleNachKennung } from '../../lib/bestenlisteAbdruck.mjs';

const liste = [
  { platz: 1, punkte: 436, matches: 8, teamElims: 116, spieler: ['8ed95d327eac447897b6f60cbfed5467'] },
  { platz: 2, punkte: 428, matches: 8, teamElims: 70, spieler: ['b74b083510d34c6392c0575a7af46704'] },
];

test('abdruck: gleiche Liste gleicher Abdruck, andere Punkte anderer, leere Liste keiner', () => {
  assert.equal(abdruck(liste), abdruck(structuredClone(liste)));
  assert.notEqual(abdruck(liste), abdruck([{ ...liste[0], punkte: 435 }, liste[1]]));
  assert.notEqual(abdruck(liste), abdruck([liste[0]]));
  assert.equal(abdruck([]), '');
  assert.equal(abdruck(undefined), '');
});

test('doppelWache: dieselbe Liste unter einem zweiten Fenster wird gemeldet (S42 NickEh30 NAC / ASIA / ZB ASIA)', () => {
  const w = doppelWache();
  assert.equal(w.pruefe('S42_PSNickEh30_Final_NAC', liste), null);
  assert.equal(w.pruefe('S42_PSNickEh30_Final_ASIA', liste), 'S42_PSNickEh30_Final_NAC');
  assert.equal(w.pruefe('S42_PSNickEh30_ZB_Final_ASIA', structuredClone(liste)), 'S42_PSNickEh30_Final_NAC');
  // Dasselbe Fenster noch einmal (Endstand neu geholt) ist keine Kopie.
  assert.equal(w.pruefe('S42_PSNickEh30_Final_NAC', liste), null);
  // Leere Listen sind nie Kopien.
  assert.equal(w.pruefe('A', []), null);
  assert.equal(w.pruefe('B', []), null);
});

test('doppelWache: schon abgelegte Listen zaehlen mit', () => {
  const w = doppelWache(new Map([[abdruck(liste), 'S42_PSNickEh30_Qualifier_NAC']]));
  assert.equal(w.pruefe('S42_StreetFighterCup_NAC', liste), 'S42_PSNickEh30_Qualifier_NAC');
});

test('keinFinaleNachKennung: Runde 1 nie, Runde 2 und Finals schon (S41 Performance Evaluation Reload EU)', () => {
  assert.equal(keinFinaleNachKennung('S41_PerformanceEvaluationReload_Event1Round1_EU'), true);
  assert.equal(keinFinaleNachKennung('S34_PerformanceEvaluationReload_Event1Round1_EU'), true);
  assert.equal(keinFinaleNachKennung('S42_ReloadSoloVictoryCup_Event1_Round1_EU'), true);
  assert.equal(keinFinaleNachKennung('S41_PerformanceEvaluationReload_Event1Round2_EU'), false);
  assert.equal(keinFinaleNachKennung('S42_PSNickEh30_Final_NAC'), false);
  assert.equal(keinFinaleNachKennung('S42_FNCSDivisionalCup_Division1_Week2Final_EU'), false);
  // "Round10" ist nicht Runde 1.
  assert.equal(keinFinaleNachKennung('S42_Irgendwas_Round10_EU'), false);
  assert.equal(keinFinaleNachKennung(undefined), false);
});
