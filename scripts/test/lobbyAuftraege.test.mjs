// node --test scripts/test/lobbyAuftraege.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auftragPruefen, schluesselPruefen, botWaehlen, oeffentlich, zustandText, spielerSicht, setzeZustand, botKaputt, voruebergehend, aufraeumen,
  vorfreundeAufnehmen, vorfreundeZuteilen, vorfreundNaechster, vorfreundFehler, vorfreundText, vorfreundOeffentlich, vorfreundeZaehlen, FREUNDE_GRENZE,
  beitrittSchritte, freundHinweisGrund, freundHinweisFaellig, freundHinweisText, vorfreundErneut,
} from '../../lib/lobbyAuftraege.mjs';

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
  // Bot 4 ist mit beiden befreundet, aber beschaeftigt: erst warten (null), nach warteMs nimmt Bot 2 (frei, einer befreundet).
  assert.equal(botWaehlen(bots, a, { jetzt: a.erstellt + 1000 }), null);
  assert.equal(botWaehlen(bots, a, { jetzt: a.erstellt + 61_000 }), 2);
  assert.equal(botWaehlen(bots.filter((b) => b.nr !== 4), a), 2);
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
  const a = auftragPruefen({ id: 'x', schluessel: 'abcd', mitglieder: [{ epicId: A }, { epicId: B }], modus: 'eigen' }).auftrag;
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

const id = (n) => n.toString(16).padStart(32, '0');

test('Bot waehlen: der vorab zugeteilte Bot geht vor, auf ihn wird kurz gewartet', () => {
  const a = auftragPruefen({ id: 'x', schluessel: 'abcd', mitglieder: [{ epicId: A }, { epicId: B }] }).auftrag;
  const bots = [
    { nr: 1, zustand: 'bereit', frei: true, freunde: [], freundeZahl: 0 },
    { nr: 2, zustand: 'bereit', frei: true, freunde: [], freundeZahl: 50, zugeteilt: new Set([A, B]) },
  ];
  assert.equal(botWaehlen(bots, a), 2);
  bots[1].frei = false;
  assert.equal(botWaehlen(bots, a, { jetzt: a.erstellt + 5000 }), null);
  assert.equal(botWaehlen(bots, a, { jetzt: a.erstellt + 60_001 }), 1);
});

test('Vorab-Freundschaften: ein Team = ein Bot, Teams reihum, gesperrter Bot gibt ab, Grenze 990', () => {
  const liste = {};
  const meldungen = [];
  for (let t = 0; t < 25; t++) for (let s = 0; s < 4; s++) meldungen.push({ epicId: id(t * 10 + s + 1), name: `p${t}-${s}`, gruppe: `cup-t${t}`, quelle: 'cup' });
  assert.deepEqual(vorfreundeAufnehmen(liste, [...meldungen, { epicId: 'kaputt' }], 1), { neu: 100, schon: 0 });
  assert.deepEqual(vorfreundeAufnehmen(liste, meldungen.slice(0, 3), 2), { neu: 0, schon: 3 });
  const bots = Array.from({ length: 10 }, (_, i) => ({ nr: i + 1, konto: id(1000 + i), zustand: 'bereit', freundeZahl: 0, name: `CompHub${i + 1}` }));
  assert.equal(vorfreundeZuteilen(liste, bots, 3), 100);
  // Jedes Team bei genau einem Bot, je Bot 2-3 Teams.
  const teamsJeBot = new Map();
  for (let t = 0; t < 25; t++) {
    const nrs = new Set(Object.values(liste).filter((e) => e.gruppe === `cup-t${t}`).map((e) => e.bot));
    assert.equal(nrs.size, 1, `Team ${t} auf ${[...nrs]}`);
    const nr = [...nrs][0];
    teamsJeBot.set(nr, (teamsJeBot.get(nr) ?? 0) + 1);
  }
  assert.equal(teamsJeBot.size, 10);
  assert.ok([...teamsJeBot.values()].every((n) => n >= 2 && n <= 3));
  assert.equal(liste[id(1)].botName, 'CompHub1');
  // Zweiter Lauf: nichts aendert sich.
  assert.equal(vorfreundeZuteilen(liste, bots, 4), 0);
  // Ein neuer Mitspieler eines Teams kommt zum selben Bot.
  vorfreundeAufnehmen(liste, [{ epicId: id(999), gruppe: 'cup-t7' }], 5);
  vorfreundeZuteilen(liste, bots, 5);
  assert.equal(liste[id(999)].bot, liste[id(71)].bot);
  // Bot 3 gesperrt: seine Spieler gehen an andere, wieder je Team einer.
  const von3 = Object.values(liste).filter((e) => e.bot === 3).map((e) => e.epicId);
  liste[von3[0]].zustand = 'ja';
  bots[2].zustand = 'gesperrt';
  assert.equal(vorfreundeZuteilen(liste, bots, 6), von3.length);
  for (const x of von3) { assert.notEqual(liste[x].bot, 3); assert.equal(liste[x].zustand, 'wartet'); }
  // Konto von Bot 5 ersetzt (anderes accountId): seine Spieler bekommen eine neue Zuteilung (die alte Freundschaft gilt nicht).
  bots[4].konto = id(5555);
  assert.ok(vorfreundeZuteilen(liste, bots, 7) > 0);
  assert.ok(Object.values(liste).filter((e) => e.bot === 5).every((e) => e.botKonto === id(5555)));
  // Alle voll: 'voll'.
  const voll = {};
  vorfreundeAufnehmen(voll, [{ epicId: A }], 1);
  vorfreundeZuteilen(voll, [{ nr: 1, konto: id(1), zustand: 'bereit', freundeZahl: FREUNDE_GRENZE }], 1);
  assert.equal(voll[A].zustand, 'voll');
  assert.equal(voll[A].bot, null);
  // Ohne Bots: wartet ohne Bot (kein 'voll').
  const ohne = {};
  vorfreundeAufnehmen(ohne, [{ epicId: A }], 1);
  vorfreundeZuteilen(ohne, [], 1);
  assert.equal(ohne[A].zustand, 'wartet');
  assert.equal(ohne[A].bot, null);
  assert.equal(vorfreundeZaehlen(liste).gesamt, 101);
});

test('Vorab-Freundschaften: Reihenfolge, Fehlerarten mit Backoff, Texte, nichts Internes nach aussen', () => {
  const liste = {};
  vorfreundeAufnehmen(liste, [{ epicId: A }], 10);
  vorfreundeAufnehmen(liste, [{ epicId: B }], 5);
  vorfreundeZuteilen(liste, [{ nr: 1, konto: id(1), zustand: 'bereit', freundeZahl: 0, name: 'CompHub1' }], 11);
  assert.equal(vorfreundNaechster(liste, 1, 20).epicId, B);
  liste[B].naechster = 100;
  assert.equal(vorfreundNaechster(liste, 1, 20).epicId, A);
  assert.equal(vorfreundNaechster(liste, 2, 20), null);

  const e = liste[A];
  const r1 = vorfreundFehler(e, 'EpicgamesAPIError', 'HTTP 429 errors.com.epicgames.common.throttled', 0);
  assert.equal(r1.zustand, 'wartet'); assert.equal(r1.naechster, 60_000); assert.ok(r1.botPause);
  e.versuche = 5;
  assert.equal(vorfreundFehler(e, 'EpicgamesAPIError', 'HTTP 503', 0).zustand, 'nein');
  assert.equal(vorfreundFehler(e, 'InviteeFriendshipSettingsError', '', 0).grund, 'does not accept friend requests');
  assert.equal(vorfreundFehler(e, 'DuplicateFriendshipError', '', 0).zustand, 'ja');
  assert.ok(vorfreundFehler(e, 'InviterFriendshipsLimitExceededError', '', 0).botVoll);
  assert.equal(vorfreundFehler({ versuche: 0 }, 'InviteeFriendshipRequestLimitExceededError', '', 0).zustand, 'wartet');

  const o = vorfreundOeffentlich(liste[A]);
  assert.equal(o.botKonto, undefined);
  assert.equal(o.botName, 'CompHub1');
  assert.match(vorfreundText({ ...o, zustand: 'anfrage' }), /Accept the friend request from CompHub1 in Fortnite before cup day/);
  assert.match(vorfreundText({ ...o, zustand: 'ja' }), /friends with CompHub1/);
  assert.match(vorfreundText({ ...o, zustand: 'anfrage' }, 'the session'), /before the session/);
  assert.match(vorfreundText({ ...o, zustand: 'nein', grund: 'does not accept friend requests' }), /Add CompHub1 as a friend in Fortnite yourself \(Friends → Add friend → type CompHub1\).*Send again/);
  assert.match(vorfreundText(null), /A CompHub bot will send you a friend request/);
});

test('Weg "beitritt": Standard, Texte nennen Bot und Klick, Schritte fuer die Admin-Tafel, Rueckfall', () => {
  const a = auftragPruefen({ id: 'x', schluessel: 'abcd', mitglieder: [{ epicId: A, name: 'Chef' }, { epicId: B }], leiter: A }).auftrag;
  assert.equal(a.modus, 'beitritt');
  assert.equal(auftragPruefen({ id: 'x', schluessel: 'abcd', mitglieder: [{ epicId: A }], modus: 'eigen' }).auftrag.modus, 'eigen');
  assert.equal(auftragPruefen({ id: 'x', schluessel: 'abcd', mitglieder: [{ epicId: A }], modus: 'quatsch' }).auftrag.modus, 'beitritt');
  a.botName = 'CompHub3';
  setzeZustand(a, 'beitritt', null, 1);
  assert.match(zustandText(a), /CompHub3 asked to join your party - Chef: accept the join request/);
  a.beitrittWeg = 'direkt';
  assert.match(zustandText(a), /CompHub3 is joining your party/);
  setzeZustand(a, 'befoerdern', null, 2);
  assert.match(zustandText(a), /select CompHub3 and choose "Promote to Party Leader"/);
  assert.deepEqual(beitrittSchritte(a).map((x) => x.stand), ['ok', 'jetzt', 'offen', 'offen', 'offen']);
  assert.deepEqual(beitrittSchritte(a).map((x) => x.text), ['joining', 'in party', 'leader', 'key set', 'done']);
  setzeZustand(a, 'schluessel', null, 3); setzeZustand(a, 'leiter', null, 4); setzeZustand(a, 'fertig', null, 5);
  assert.match(zustandText(a), /key is set in your party/);
  assert.deepEqual(beitrittSchritte(a).map((x) => x.stand), ['ok', 'ok', 'ok', 'ok', 'ok']);
  assert.equal(spielerSicht(a, A).leiter, true);
  assert.equal(spielerSicht(a, A).modus, 'beitritt');
  // Haengt an der Befoerderung -> Rueckfall auf die eigene Party: die Tafel zeigt, wo es hing.
  const r = auftragPruefen({ id: 'y', schluessel: 'abcd', mitglieder: [{ epicId: A }], leiter: A }).auftrag;
  setzeZustand(r, 'beitritt', null, 1); setzeZustand(r, 'befoerdern', null, 2);
  r.rueckfall = { t: 3, grund: 'not promoted' };
  setzeZustand(r, 'party', null, 4); setzeZustand(r, 'leiter', null, 5);
  assert.deepEqual(beitrittSchritte(r).map((x) => x.stand), ['ok', 'fehler', 'offen', 'offen', 'offen']);
  assert.equal(spielerSicht(r, A).modus, 'eigen');
  assert.match(zustandText(r), /Handing party leader/);
  assert.deepEqual(beitrittSchritte(auftragPruefen({ id: 'z', schluessel: 'abcd', mitglieder: [{ epicId: A }], modus: 'eigen' }).auftrag), []);
});

test('Nachrichten zur Freundschaft: je Zustand ein Grund, je Grund einmal, genauer Bot-Name, Send again', () => {
  const v = (zustand, grund = null) => ({ epicId: A, bot: 3, botName: 'CompHub3', zustand, grund, geaendert: 0 });
  assert.equal(freundHinweisGrund(v('anfrage')), 'gesendet');
  assert.equal(freundHinweisGrund(v('nein', 'does not accept friend requests')), 'blockiert');
  assert.equal(freundHinweisGrund(v('nein', 'friend request not accepted')), 'fehlgeschlagen');
  assert.equal(freundHinweisGrund(v('nein', 'Epic account not found')), null);
  assert.equal(freundHinweisGrund(v('ja')), null);
  assert.equal(freundHinweisGrund(v('wartet')), null);
  assert.equal(freundHinweisGrund({ ...v('anfrage'), bot: null }), null);
  assert.equal(freundHinweisFaellig(v('anfrage'), {}), 'gesendet');
  assert.equal(freundHinweisFaellig(v('anfrage'), { gesendet: { art: 'dm', zeit: 1 } }), null);
  assert.equal(freundHinweisFaellig(v('nein', 'does not accept friend requests'), { gesendet: { art: 'dm', zeit: 1 } }), 'blockiert');
  const g = freundHinweisText('CompHub3', 'gesendet');
  assert.match(g, /\*\*CompHub3\*\* sent you a friend request in Fortnite - \*\*accept it before cup day\*\* \(Friends → Requests\)/);
  const b = freundHinweisText('CompHub3', 'blockiert');
  assert.match(b, /your Epic settings block friend requests/);
  assert.match(b, /Add CompHub3 as a friend in Fortnite\*\* \(Friends → Add friend → type \*\*CompHub3\*\*\)/);
  assert.match(b, /Send again/);
  assert.match(freundHinweisText('CompHub3', 'erinnerung', { zustand: 'anfrage' }), /Reminder: \*\*CompHub3\*\* sent you a friend request/);
  assert.match(freundHinweisText('CompHub3', 'erinnerung', { zustand: 'nein' }), /Reminder: you are not friends/);
  for (const t of [g, b]) assert.ok(t.length < 1900);

  const e = { epicId: A, bot: 3, zustand: 'nein', grund: 'does not accept friend requests', versuche: 6, naechster: 99 };
  assert.ok(vorfreundErneut(e, 1_000_000).ok);
  assert.deepEqual([e.zustand, e.grund, e.versuche, e.naechster], ['wartet', null, 0, 0]);
  assert.equal(vorfreundErneut(e, 1_000_000 + 60_000).ok, false, 'hoechstens alle 2 Minuten');
  assert.equal(vorfreundErneut({ ...e, zustand: 'ja', erneut: 0 }).ok, false);
  assert.equal(vorfreundErneut(null).ok, false);
});
