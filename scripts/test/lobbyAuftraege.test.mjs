// node --test scripts/test/lobbyAuftraege.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { auftragPruefen, schluesselPruefen, botWaehlen, oeffentlich, zustandText, spielerSicht, setzeZustand, botKaputt, voruebergehend, aufraeumen } from '../../lib/lobbyAuftraege.mjs';

const A = 'a'.repeat(32); const B = 'b'.repeat(32); const C = 'c'.repeat(32);

test('Schluessel: 4-16 Zeichen, nur sichere Zeichen', () => {
  assert.equal(schluesselPruefen(' CompHub1 '), 'CompHub1');
  assert.equal(schluesselPruefen('abc'), null);
  assert.equal(schluesselPruefen('x'.repeat(17)), null);
  assert.equal(schluesselPruefen('ab cd'), null);
});

test('Auftrag pruefen: Ids mit Bindestrichen, Leiter faellt auf den ersten zurueck, doppelte raus', () => {
  const r = auftragPruefen({ id: 'cup1:team+x', schluessel: 'abcd', mitglieder: [{ epicId: `${A.slice(0, 8)}-${A.slice(8)}` }, { epicId: A }, { epicId: B }], leiter: C }, 5);
  assert.ok(r.ok);
  assert.equal(r.auftrag.mitglieder.length, 2);
  assert.equal(r.auftrag.leiter, A);
  assert.equal(r.auftrag.zustand, 'wartet');
  assert.equal(auftragPruefen({ id: 'x', schluessel: 'abcd', mitglieder: [{ epicId: 'nope' }] }).ok, false);
  assert.equal(auftragPruefen({ id: 'x', schluessel: 'abcd', mitglieder: [A, B, C, 'd'.repeat(32), 'e'.repeat(32)].map((epicId) => ({ epicId })) }).ok, false);
});

test('Bot waehlen: bereit + frei, schon befreundet zuerst, dann wenig Freunde, 1000er-Grenze', () => {
  const a = auftragPruefen({ id: 'x', schluessel: 'abcd', mitglieder: [{ epicId: A }, { epicId: B }] }).auftrag;
  const bots = [
    { nr: 1, zustand: 'bereit', frei: true, freunde: new Set(), freundeZahl: 10 },
    { nr: 2, zustand: 'bereit', frei: true, freunde: new Set([A]), freundeZahl: 500 },
    { nr: 3, zustand: 'gesperrt', frei: true, freunde: new Set([A, B]) },
    { nr: 4, zustand: 'bereit', frei: false, freunde: new Set([A, B]) },
  ];
  assert.equal(botWaehlen(bots, a), 2);
  assert.equal(botWaehlen([{ nr: 1, zustand: 'bereit', frei: true, freunde: [], freundeZahl: 989 }], a), null);
  assert.equal(botWaehlen([{ nr: 1, zustand: 'bereit', frei: true, freunde: [A, B], freundeZahl: 1000 }], a), 1);
  assert.equal(botWaehlen([], a), null);
});

test('Der Schluessel geht nie nach aussen', () => {
  const a = auftragPruefen({ id: 'x', schluessel: 'GEHEIM12', mitglieder: [{ epicId: A }] }).auftrag;
  const o = oeffentlich(a);
  assert.equal(o.schluessel, undefined);
  assert.equal(o.mitSchluessel, true);
  assert.ok(!JSON.stringify(o).includes('GEHEIM12'));
  assert.ok(!JSON.stringify(spielerSicht(a, A)).includes('GEHEIM12'));
});

test('Texte und Fehlerarten', () => {
  const a = auftragPruefen({ id: 'x', schluessel: 'abcd', mitglieder: [{ epicId: A }, { epicId: B }] }).auftrag;
  a.mitglieder[0].party = 'drin';
  setzeZustand(a, 'fertig');
  assert.match(zustandText(a), /1\/2 joined/);
  setzeZustand(a, 'fehler', 'kaputt');
  assert.match(zustandText(a), /Failed: kaputt/);
  assert.equal(a.schritte.length, 3);
  assert.ok(botKaputt('HTTP 400 errors.com.epicgames.account.invalid_account_credentials'));
  assert.ok(!botKaputt('HTTP 404 party_not_found'));
  assert.ok(voruebergehend('HTTP 503 x'));
  assert.ok(!voruebergehend('HTTP 403 forbidden'));
});

test('Aufraeumen: offene bleiben, alte fertige gehen', () => {
  const jetzt = 10 * 86_400_000;
  const r = aufraeumen({ a: { id: 'a', zustand: 'fertig', geaendert: 0 }, b: { id: 'b', zustand: 'wartet', geaendert: 0 }, c: { id: 'c', zustand: 'fehler', geaendert: jetzt - 1000 } }, jetzt);
  assert.deepEqual(Object.keys(r).sort(), ['b', 'c']);
});
