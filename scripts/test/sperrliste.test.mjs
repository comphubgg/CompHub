// node --test scripts/test/sperrliste.test.mjs
// Sperrlisten je Veranstalter (lib/sperrliste.mjs) und ihre Wirkung beim Dispatch (lib/cupLobby.mjs) und in der Party (lib/lobbyAuftraege.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { sperrEintrag, istGesperrt, gesperrteVon, sperrIds, hostKennung, SPERR_ABSAGE } from '../../lib/sperrliste.mjs';
import { auftraegeBauen } from '../../lib/cupLobby.mjs';
import { auftragPruefen, fremdeInParty, fremdeText, oeffentlich } from '../../lib/lobbyAuftraege.mjs';
import { pruefeAnmeldung, teamsBilden, ersteAuswahl } from '../../lib/cupAnmeldung.mjs';

const hex = (n) => n.toString(16).padStart(32, '0');

test('Eintrag, Abfrage, Host-Kennung (je Veranstalter eine eigene Liste)', () => {
  assert.ok(sperrEintrag({ epicId: 'xyz' }).fehler);
  const { eintrag } = sperrEintrag({ epicId: hex(7).toUpperCase().replace(/^(.{8})/, '$1-'), name: 'Griefer', grund: 'teaming' }, 'admin', 5);
  assert.deepEqual(eintrag, { epicId: hex(7), name: 'Griefer', grund: 'teaming', zeit: 5, von: 'admin' });
  const liste = { [eintrag.epicId]: eintrag };
  assert.ok(istGesperrt(liste, hex(7)));
  assert.ok(!istGesperrt(liste, hex(8)));
  assert.deepEqual(gesperrteVon(liste, [hex(8), hex(7)]), [hex(7)]);
  assert.deepEqual(sperrIds(liste), [hex(7)]);
  assert.equal(hostKennung('comphub'), 'comphub');
  assert.equal(hostKennung('creator-abc'), 'creator-abc');
  assert.equal(hostKennung('creator-../x'), null);
  assert.doesNotMatch(SPERR_ABSAGE, /ban/i, 'neutrale Absage');
});

test('Dispatch ueberspringt Teams mit gesperrtem Spieler; der Auftrag traegt die Sperrliste, nach aussen geht sie nicht', () => {
  const s = { phase: 'geschlossen', modus: 'duo', anmeldungen: {}, auswahl: [], benachrichtigt: {} };
  for (let i = 1; i <= 4; i++) s.anmeldungen[`k${i}`] = pruefeAnmeldung({ bedingungen: true }, { id: `k${i}`, name: `k${i}`, epic: `S${i}`, epicId: hex(i), epicVerifiziert: true }, s.anmeldungen, i).eintrag;
  s.auswahl = ersteAuswahl(teamsBilden(s.anmeldungen, 'duo'), 'duo');
  const gesperrt = [hex(1)];
  const b = auftraegeBauen(s, { nur: 'alle', schluessel: 'KEY1', gesperrt });
  assert.equal(b.auftraege.length, s.auswahl.length - 1);
  assert.equal(b.gesperrteTeams.length, 1);
  assert.match(b.gesperrteTeams[0], /S1/);
  const a = auftragPruefen(b.auftraege[0].auftrag).auftrag;
  assert.deepEqual(a.gesperrt, gesperrt);
  assert.equal(oeffentlich(a).gesperrt, undefined);
  // In der Party: Gesperrter und Fremder werden erkannt, der Bot selbst nicht.
  const f = fremdeInParty(a, [a.mitglieder[0].epicId, hex(1), hex(99), 'b0b'.padEnd(32, '0')], 'b0b'.padEnd(32, '0'));
  assert.deepEqual(f, [{ epicId: hex(1), warum: 'gesperrt' }, { epicId: hex(99), warum: 'fremd' }]);
  assert.equal(fremdeText([{ ...f[0], name: 'X' }, { ...f[1], name: 'Y' }]), 'banned/unregistered players in party: X, Y');
});
