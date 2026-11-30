// node --test scripts/test/cupAnmeldung.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pruefeAnmeldung, auszaehlen, teamsBilden, gruppenBilden, ersteAuswahl, stellung, epicName, mitspielerLesen,
  kanalTexte, CUP_KANAELE, drinText, nichtDrinText, startText, MODI,
} from '../../lib/cupAnmeldung.mjs';

const konto = (id, epic, extra = {}) => ({ id, name: id, epic, epicId: `e${id}`, epicVerifiziert: true, ...extra });
const an = (alle, k, felder = {}, zeit = 1) => {
  const r = pruefeAnmeldung({ bedingungen: true, ...felder }, k, alle, zeit);
  assert.ok(r.ok, r.fehler);
  alle[k.id] = r.eintrag;
  return r;
};

test('Epic-Namen und Mitspielerfeld', () => {
  assert.equal(epicName('  Peter  bot '), 'Peter bot');
  assert.equal(epicName('ab'), null);
  assert.equal(epicName('x'.repeat(17)), null);
  assert.equal(epicName('Mälibuca.TTV'), 'Mälibuca.TTV');
  assert.equal(epicName('<@123>'), null);
  assert.deepEqual(mitspielerLesen('Alpha, @Bravo; alpha\nCharlie').epics, ['Alpha', 'Bravo', 'Charlie']);
  assert.match(mitspielerLesen('a, b, c, d e f').fehler, /does not look like/);
  assert.match(mitspielerLesen('Aaa, Bbb, Ccc, Ddd').fehler, /at most 3/);
  assert.match(mitspielerLesen('Me Myself', 'me myself').fehler, /own Epic name/);
});

test('Anmelden: Konto, Epic, Bedingungen, Duplikate', () => {
  assert.match(pruefeAnmeldung({ bedingungen: true }, null).fehler, /sign in/);
  assert.match(pruefeAnmeldung({ bedingungen: true }, konto('a', 'Alpha', { epicVerifiziert: false })).fehler, /Verify your Epic/);
  assert.match(pruefeAnmeldung({}, konto('a', 'Alpha')).fehler, /confirm the steps/);
  const alle = {};
  an(alle, konto('a', 'Alpha'), {}, 5);
  // Bearbeiten: Zeit und Stimme bleiben, Bedingungen nicht noch einmal noetig.
  alle.a.stimme = 'duo';
  const r = pruefeAnmeldung({ mitspieler: 'Bravo' }, konto('a', 'Alpha'), alle, 9);
  assert.ok(r.ok); assert.equal(r.neu, false); assert.equal(r.eintrag.zeit, 5); assert.equal(r.eintrag.stimme, 'duo');
  assert.deepEqual(r.eintrag.mitspieler, ['Bravo']);
  // Dasselbe Epic-Konto (mit Strichen geschrieben) von einem zweiten CompHub-Konto.
  const zweit = pruefeAnmeldung({ bedingungen: true }, { ...konto('b', 'Alpha'), epicId: 'e-a' }, alle);
  assert.match(zweit.fehler, /already registered/);
});

test('Stimmen zaehlen', () => {
  const alle = { a: { stimme: 'duo' }, b: { stimme: 'duo' }, c: { stimme: 'solo' }, d: {} };
  const z = auszaehlen(alle);
  assert.deepEqual(z.zahl, { solo: 1, duo: 2, trio: 0, squad: 0 });
  assert.equal(z.sieger, 'duo'); assert.equal(z.gesamt, 3);
  assert.equal(auszaehlen({ a: { stimme: 'trio' }, b: { stimme: 'squad' } }).sieger, null);
  assert.equal(auszaehlen({}).sieger, null);
});

test('Gruppen und Teams nach Modus', () => {
  const alle = {};
  an(alle, konto('a', 'Alpha'), { mitspieler: 'Bravo' }, 1);
  an(alle, konto('b', 'Bravo'), {}, 2);
  an(alle, konto('c', 'Charlie'), { mitspieler: 'Delta, Ghost' }, 3);
  an(alle, konto('d', 'Delta'), { mitspieler: 'Echo' }, 4);
  an(alle, konto('e', 'Echo'), {}, 5);
  an(alle, konto('f', 'Fox'), {}, 6);
  const g = gruppenBilden(alle);
  assert.deepEqual(g.map((x) => x.spieler.map((s) => s.epic)), [['Alpha', 'Bravo'], ['Charlie', 'Delta', 'Echo'], ['Fox']]);
  assert.deepEqual(g[1].fehlen, ['Ghost']);

  const duos = teamsBilden(alle, 'duo');
  assert.deepEqual(duos.map((t) => t.spieler.map((s) => s.epic)), [['Alpha', 'Bravo'], ['Charlie', 'Delta'], ['Echo', 'Fox']]);
  assert.ok(duos.every((t) => t.voll));
  const trios = teamsBilden(alle, 'trio');
  assert.deepEqual(trios.map((t) => t.spieler.map((s) => s.epic)), [['Alpha', 'Bravo', 'Fox'], ['Charlie', 'Delta', 'Echo']]);
  assert.equal(teamsBilden(alle, 'solo').length, 6);
  assert.deepEqual(teamsBilden(alle, 'squad').map((t) => t.spieler.length), [3, 3]);

  // Auswahl: die ersten Teams bis zu den Plaetzen, Stellung je Person.
  const viele = {};
  for (let i = 0; i < 55; i += 1) an(viele, konto(`p${i}`, `Spieler${i}`), {}, i);
  const t = teamsBilden(viele, 'duo');
  assert.equal(t.length, 28);
  const auswahl = ersteAuswahl(t, 'solo');
  assert.equal(auswahl.length, 28);
  assert.equal(ersteAuswahl(teamsBilden(viele, 'solo'), 'solo').length, 55);
  const stand = { modus: 'duo', anmeldungen: viele, auswahl: ersteAuswahl(t, 'duo').slice(0, 2) };
  assert.equal(stellung(stand, 'p0'), 'drin');
  assert.equal(stellung(stand, 'p3'), 'drin');
  assert.equal(stellung(stand, 'p4'), 'warteliste');
  assert.equal(stellung(stand, 'xx'), null);
  assert.equal(stellung({ ...stand, modus: undefined }, 'p0'), null);
});

test('Discord-Texte: jeder Kanal, innerhalb der Grenzen', () => {
  const ids = Object.fromEntries(CUP_KANAELE.map((n, i) => [n, String(1000 + i)]));
  const texte = kanalTexte({ kanal: { ...ids, rules: '9' }, einladung: 'https://discord.gg/abc', handKnopf: true });
  assert.equal(texte['cup-support'].components[0].components[0].custom_id, 'cup:hand');
  assert.ok(!JSON.stringify(kanalTexte({ kanal: ids })).includes('cup:hand'));
  assert.deepEqual(Object.keys(texte), CUP_KANAELE);
  for (const [name, n] of Object.entries(texte)) {
    assert.ok(n.embeds.length >= 1 && n.embeds.length <= 10, name);
    let summe = 0;
    for (const e of n.embeds) {
      assert.ok(e.title.length <= 256, `${name}: Titel`);
      assert.ok(e.description.length <= 4096, `${name}: Text`);
      summe += e.title.length + e.description.length;
    }
    assert.ok(summe <= 6000, `${name}: ${summe} Zeichen`);
    for (const r of n.components) {
      assert.ok(r.components.length <= 5);
      for (const k of r.components) {
        assert.ok(k.label.length <= 80);
        if (k.style === 5) assert.match(k.url, /^https:\/\//); else { assert.equal(k.custom_id, 'cup:hand'); assert.equal(k.url, undefined); }
      }
    }
    assert.ok(!/#cup-|#how-|#mode-|#drop-|#prizes-|#fair-/.test(n.embeds.map((e) => e.description).join('')), `${name}: Kanal ohne Id`);
  }
  assert.match(texte['cup-information'].embeds[0].description, /500 followers/);
  assert.match(texte['fair-play'].embeds[0].description, /<#9>/);
  // Ohne Ids: lesbare #namen.
  assert.match(kanalTexte()['cup-information'].embeds[4].description, /#how-to-join/);
});

test('Benachrichtigungen', () => {
  const team = { nr: 7, spieler: [{ id: 'a', epic: 'Alpha' }, { id: 'b', epic: 'Bravo' }] };
  const t = drinText(team, 'a', 'duo');
  assert.match(t, /You're in/); assert.match(t, /Team #7/); assert.match(t, /Your team: Bravo/); assert.ok(t.length <= 1900);
  assert.match(nichtDrinText('duo'), /Duos with 50 teams/);
  assert.match(startText('trio', { solo: 1, duo: 2, trio: 5, squad: 0 }), /Trios\*\* it is \(Solos 1 · Duos 2 · Trios 5 · Squads 0\) - 33 teams/);
  assert.equal(Object.keys(MODI).length, 4);
});
