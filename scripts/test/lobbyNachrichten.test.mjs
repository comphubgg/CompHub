// node --test scripts/test/lobbyNachrichten.test.mjs
// Die Discord-Nachrichten der Lobby-Bots (lib/lobbyNachrichten.mjs) und welche wann faellig sind (lib/cupLobby.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FARBE, auswahlNachricht, schluesselNachricht, problemNachricht, ergebnisNachricht, endeNachricht, nichtVerifiziertNachricht, freundNachricht, regelnPruefen,
} from '../../lib/lobbyNachrichten.mjs';
import { freundHinweiseFaellig, lobbyNachrichtenFaellig } from '../../lib/cupLobby.mjs';
import { freundHinweisText } from '../../lib/lobbyAuftraege.mjs';
import { pruefeAnmeldung, teamsBilden, ersteAuswahl } from '../../lib/cupAnmeldung.mjs';

const hex = (n) => n.toString(16).padStart(32, '0');
const besch = (n) => n.embeds[0].description;

test('Auswahl-DM: nummerierte Schritte mit Bot-Name und Frist; Befoerdern nur, wenn noetig; Freundschaft nur, wenn noch nicht befreundet', () => {
  const m = auswahlNachricht({ bot: 'CompHub3', fristen: { beitritt: 45 }, mitBefoerdern: true });
  assert.equal(m.embeds[0].color, FARBE.info);
  assert.match(besch(m), /\*\*1\.\*\* Accept the \*\*friend request\*\* from `CompHub3`/);
  assert.match(besch(m), /\*\*2\.\*\*.*\*\*join your party\*\*/);
  assert.match(besch(m), /\*\*3\.\*\*.*Promote to Party Leader/);
  assert.match(besch(m), /\*\*4\.\*\*.*left your party\*\*, ready up/);
  assert.match(besch(m), /45 s for the join request/);
  assert.match(besch(m), /30 s to promote/);
  const ohne = auswahlNachricht({ bot: 'CompHub3', schonFreund: true, mitBefoerdern: false });
  assert.doesNotMatch(besch(ohne), /Promote|friend request\*\* from/);
  assert.match(besch(ohne), /\*\*1\.\*\*.*join your party/);
  assert.match(besch(ohne), /\*\*2\.\*\*.*left your party/);
  assert.equal(m.components[0].components[0].url, 'https://www.thecomphub.com/cup');
  assert.doesNotMatch(m.text, /\*\*|`/, 'E-Mail-Text ohne Discord-Formatierung');
});

test('Key-is-set (gruen, Regeln, Mitspieler), Probleme (rot), Ergebnis (gruen), Ende (gold), nicht verifiziert (rot, Knopf)', () => {
  const k = schluesselNachricht({ bot: 'CompHub3', regeln: '**Zone rules**\n- no fights @everyone <@123>', mitspielerOffen: ['Mate1'] });
  assert.equal(k.embeds[0].color, FARBE.ok);
  assert.match(besch(k), /Ready up now/);
  assert.match(besch(k), /\*\*Rules\*\*\n\*\*Zone rules\*\*/);
  assert.doesNotMatch(besch(k), /@everyone|<@123>/);
  assert.match(besch(k), /Mate1 is not friends with `CompHub3`/);
  assert.doesNotMatch(besch(schluesselNachricht({ bot: 'B', regeln: '' })), /Rules|teammates/);
  const ab = problemNachricht({ grund: 'abgelehnt', bot: 'CompHub3', fremde: [{ name: 'Griefer', warum: 'gesperrt' }] });
  assert.equal(ab.embeds[0].color, FARBE.problem);
  assert.match(besch(ab), /\*\*Griefer\*\* \(not allowed in this event\)/);
  assert.match(besch(ab), /raise your hand again/);
  assert.match(problemNachricht({ grund: 'zeit', bot: 'B', text: 'not promoted within 30 s' }).embeds[0].title, /Timed out/);
  assert.equal(ergebnisNachricht({ event: 'Cup', link: 'https://x' }).components[0].components[0].label, 'Open leaderboard');
  assert.equal(endeNachricht({ event: 'Cup', link: 'https://x' }).embeds[0].color, FARBE.ende);
  const nv = nichtVerifiziertNachricht();
  assert.equal(nv.embeds[0].color, FARBE.problem);
  assert.match(nv.components[0].components[0].label, /Verify Epic/);
  const f = freundNachricht(freundHinweisText('CompHub3', 'blockiert'), 'blockiert');
  assert.equal(f.embeds[0].color, FARBE.problem);
  assert.match(besch(f), /Add CompHub3 as a friend/);
  assert.equal(freundNachricht(freundHinweisText('CompHub3', 'gesendet'), 'gesendet').embeds[0].color, FARBE.info);
  assert.equal(regelnPruefen('x'.repeat(2000)).length, 1500);
  for (const n of [k, ab, nv, f]) assert.ok(n.embeds[0].description.length <= 4000 && n.embeds[0].title.length <= 256);
});

function stand() {
  const s = { phase: 'geschlossen', modus: 'duo', anmeldungen: {}, auswahl: [], benachrichtigt: {}, lobby: { auftraege: {} } };
  for (let i = 1; i <= 4; i++) {
    const r = pruefeAnmeldung({ bedingungen: true }, { id: `k${i}`, name: `k${i}`, epic: `Spieler${i}`, epicId: hex(i), epicVerifiziert: true }, s.anmeldungen, i);
    s.anmeldungen[`k${i}`] = r.eintrag;
  }
  s.auswahl = ersteAuswahl(teamsBilden(s.anmeldungen, 'duo'), 'duo').slice(0, 1);
  return s;
}

test('Freundschafts-Nachrichten: je Spieler und Grund einmal, nur Ausgewaehlte, Erinnerung an alle nicht Befreundeten', () => {
  const s = stand();
  const drin = teamsBilden(s.anmeldungen, 'duo').find((t) => s.auswahl.includes(t.schluessel)).spieler;
  const [a, b] = drin.map((x) => x.epicId);
  const vor = {
    [a]: { epicId: a, bot: 3, botName: 'CompHub3', zustand: 'anfrage', grund: null, geaendert: 0 },
    [b]: { epicId: b, bot: 3, botName: 'CompHub3', zustand: 'nein', grund: 'does not accept friend requests', geaendert: 0 },
  };
  const f1 = freundHinweiseFaellig(s, vor);
  assert.deepEqual(f1.map((x) => x.grund).sort(), ['blockiert', 'gesendet']);
  assert.equal(f1[0].bot, 'CompHub3');
  s.lobby.freundHinweise = Object.fromEntries(f1.map((x) => [x.kontoId, { [x.grund]: { art: 'dm', zeit: 1 } }]));
  assert.deepEqual(freundHinweiseFaellig(s, vor), [], 'kein zweites Mal');
  vor[a].zustand = 'ja';
  const e = freundHinweiseFaellig(s, vor, { erinnern: true });
  assert.deepEqual(e.map((x) => [x.epicId, x.grund]), [[b, 'erinnerung']]);
  assert.deepEqual(freundHinweiseFaellig({ ...s, phase: 'offen' }, vor), []);
});

test('Lobby-Nachrichten an den Teamchef: je Auftrag (Id + erstellt) und Endzustand einmal', () => {
  const s = stand();
  const a = { id: 'cup-r1-x', erstellt: 5, zustand: 'fertig', leiter: hex(1), gastgeber: hex(1), mitglieder: [] };
  const f = lobbyNachrichtenFaellig(s, { t: a, u: { ...a, id: 'y', zustand: 'befoerdern' }, v: null });
  assert.equal(f.length, 1);
  assert.equal(f[0].leiterKonto, 'k1');
  assert.equal(f[0].merke, 'cup-r1-x@5');
  s.lobby.gesendet = { 'cup-r1-x@5': { fertig: 1 } };
  assert.equal(lobbyNachrichtenFaellig(s, { t: a }).length, 0);
  assert.equal(lobbyNachrichtenFaellig(s, { t: { ...a, erstellt: 6 } }).length, 1, 'neuer Dispatch, neue Nachricht');
});
