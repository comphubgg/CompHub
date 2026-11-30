// node --test scripts/test/cupLobby.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { handSetzen, teamVon, teamHand, auftraegeBauen, auftragId, handAntwort, vorfreundeMeldungen } from '../../lib/cupLobby.mjs';
import { pruefeAnmeldung, teamsBilden, ersteAuswahl } from '../../lib/cupAnmeldung.mjs';
import { auftragPruefen, vorfreundPruefen } from '../../lib/lobbyAuftraege.mjs';

const hex = (n) => n.toString(16).padStart(32, '0');
function stand(zahl, modus = 'duo', auswahlZahl = 1) {
  const s = { phase: 'geschlossen', modus, anmeldungen: {}, auswahl: [], benachrichtigt: {} };
  for (let i = 1; i <= zahl; i++) {
    const r = pruefeAnmeldung({ bedingungen: true }, { id: `k${i}`, name: `k${i}`, epic: `Spieler${i}`, epicId: hex(i), epicVerifiziert: true }, s.anmeldungen, i);
    assert.ok(r.ok, r.fehler);
    s.anmeldungen[`k${i}`] = r.eintrag;
  }
  s.auswahl = ersteAuswahl(teamsBilden(s.anmeldungen, modus), modus).slice(0, auswahlZahl);
  return s;
}

test('Hand heben: nur ausgewaehlte, nach der Auswahl, idempotent, senken', () => {
  const s = stand(4, 'duo', 1);
  const drin = teamVon(s, 'k1').drin ? 'k1' : 'k3';
  const raus = ['k1', 'k2', 'k3', 'k4'].find((k) => !teamVon(s, k).drin);
  assert.equal(handSetzen(s, raus).ok, false);
  assert.equal(handSetzen(s, 'gibtsnicht').ok, false);
  assert.ok(handSetzen(s, drin, { jetzt: 5 }).ok);
  assert.ok(handSetzen(s, drin, { jetzt: 9 }).ok);
  assert.equal(s.haende[drin].zeit, 5);
  assert.ok(handSetzen(s, drin, { runter: true }).ok);
  assert.equal(s.haende[drin], undefined);
  const offen = { ...stand(2), phase: 'offen' };
  assert.equal(handSetzen(offen, 'k1').ok, false);
});

test('Dispatch: nur Haende / alle, Leiter = wer die Hand hob, Schluessel geprueft, laufende uebersprungen', () => {
  const s = stand(8, 'duo', 3);
  const teams = teamsBilden(s.anmeldungen, 'duo').filter((t) => s.auswahl.includes(t.schluessel));
  const zweiter = teams[0].spieler[1].id;
  handSetzen(s, zweiter, { jetzt: 3 });
  assert.equal(auftraegeBauen(s, { schluessel: 'ab' }).ok, false);
  const h = auftraegeBauen(s, { schluessel: 'CompHub1', nur: 'haende' });
  assert.equal(h.auftraege.length, 1);
  assert.equal(h.auftraege[0].auftrag.leiter, s.anmeldungen[zweiter].epicId);
  assert.equal(h.auftraege[0].auftrag.mitglieder.length, 2);
  const alle = auftraegeBauen(s, { schluessel: 'CompHub1', nur: 'alle', laufend: [teams[1].schluessel] });
  assert.equal(alle.auftraege.length, 2);
  // Jeder gebaute Auftrag besteht die Pruefung des Lobby-Dienstes.
  for (const x of alle.auftraege) assert.ok(auftragPruefen(x.auftrag).ok, JSON.stringify(x));
  assert.equal(teamHand(s, teams[0]).id, zweiter);
});

test('Auftrag-Id: stabil, kurz, gueltig', () => {
  const a = auftragId(2, 'abc+def');
  assert.equal(a, auftragId(2, 'abc+def'));
  assert.notEqual(a, auftragId(2, 'abc+deg'));
  assert.match(a, /^cup-r2-[a-z0-9]+$/);
  assert.match(handAntwort({ ok: false, fehler: 'x' }, true), /x/);
});

test('Vorab-Freundschaften: nur ausgewaehlte Teams, ein Team = eine Gruppe, gueltig fuer den Lobby-Dienst', () => {
  const s = stand(8, 'duo', 3);
  const m = vorfreundeMeldungen(s);
  assert.equal(m.length, 6);
  const teams = teamsBilden(s.anmeldungen, 'duo').filter((t) => s.auswahl.includes(t.schluessel));
  for (const t of teams) assert.equal(new Set(m.filter((x) => t.spieler.some((sp) => hex(Number(sp.id.slice(1))) === x.epicId)).map((x) => x.gruppe)).size, 1);
  assert.equal(new Set(m.map((x) => x.gruppe)).size, 3);
  for (const x of m) assert.ok(vorfreundPruefen(x), JSON.stringify(x));
  assert.deepEqual(vorfreundeMeldungen({ ...s, phase: 'offen' }), []);
});
