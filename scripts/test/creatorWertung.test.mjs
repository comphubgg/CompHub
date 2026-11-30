// node --test scripts/test/creatorWertung.test.mjs
// Creator-Seiten (lib/creatorWertung.mjs): Wertung, Bestenliste ueber mehrere Spiele, Replay -> Spiel, Zugang, Seitennamen.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  bestenliste, topKonten, kompaktAusReplay, manuellPruefen, anmeldungPruefen, teamsAusAnmeldungen, slugPruefen, platzPunkteLesen, RESERVIERT,
  SLUG_MUSTER, sessionPhase, STANDARD_PLATZ, VORLAGEN, vorlageVon, bereicheAus, platzAusBereichen, wertungLesen, preisePruefen,
} from '../../lib/creatorWertung.mjs';

const WURZEL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const id = (c) => c.repeat(32);
const w = { platz: [10, 8, 7], elim: 1 };

test('Seitennamen: keine bestehende Seite, kein Ordner unter public', () => {
  const app = fs.readdirSync(path.join(WURZEL, 'app'), { withFileTypes: true }).filter((d) => d.isDirectory() && /^[a-z]/.test(d.name)).map((d) => d.name);
  const pub = fs.readdirSync(path.join(WURZEL, 'public'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  for (const n of [...app, ...pub]) if (SLUG_MUSTER.test(n)) assert.ok(RESERVIERT.has(n), `${n} fehlt in RESERVIERT`);
  assert.equal(slugPruefen('Demo-Creator').slug, 'demo-creator');
  assert.ok(slugPruefen('maps').fehler);
  assert.ok(slugPruefen('-ab').fehler);
  assert.ok(slugPruefen('a').fehler);
});

test('Platzpunkte lesen', () => {
  assert.deepEqual(platzPunkteLesen('10, 8 7;6').werte, [10, 8, 7, 6]);
  assert.ok(platzPunkteLesen('').fehler);
  assert.ok(platzPunkteLesen('10, x').fehler);
  assert.equal(STANDARD_PLATZ.length, 25); assert.equal(STANDARD_PLATZ[0], 65);
});

test('Bestenliste: Punkte, Teams ueber Spiele (auch mit fehlendem Spieler), Gleichstand', () => {
  const spiele = [
    { nr: 1, teams: [
      { platz: 1, spieler: [{ epicId: id('a'), name: 'A', elims: 3 }, { epicId: id('b'), name: 'B', elims: 1 }] },
      { platz: 2, spieler: [{ epicId: id('c'), name: 'C', elims: 5 }, { epicId: id('d'), name: 'D', elims: 0 }] },
    ] },
    // Spiel 2: B fehlt, A spielt allein fuer das Team - es bleibt dasselbe Team.
    { nr: 2, teams: [
      { platz: 2, spieler: [{ epicId: id('a'), name: 'A', elims: 0 }] },
      { platz: 1, spieler: [{ epicId: id('c'), name: 'C', elims: 0 }, { epicId: id('d'), name: 'D', elims: 1 }] },
    ] },
  ];
  const l = bestenliste(spiele, w);
  assert.equal(l.length, 2);
  // A+B: 10+4 + 8+0 = 22; C+D: 8+5 + 10+1 = 24
  assert.equal(l[0].punkte, 24); assert.deepEqual(l[0].spieler.map((s) => s.name).sort(), ['C', 'D']);
  assert.equal(l[1].punkte, 22); assert.equal(l[1].spiele.length, 2);
  assert.deepEqual(topKonten(l, 1), [id('c'), id('d')]);
  // Von Hand nur mit Namen: gehoert zum Konto, wenn der Name eindeutig ist.
  const mit = bestenliste([...spiele, { nr: 3, teams: [{ platz: 1, spieler: [{ epicId: null, name: 'a', elims: 2 }] }] }], w);
  assert.equal(mit.find((z) => z.spieler.some((s) => s.epicId === id('a'))).punkte, 34);
});

test('Gleicher Punktestand: Siege, dann Schnitt-Platz entscheiden; echter Gleichstand teilt den Rang', () => {
  const l = bestenliste([{ nr: 1, teams: [
    { platz: 1, spieler: [{ epicId: id('a'), name: 'A', elims: 0 }] },
    { platz: 3, spieler: [{ epicId: id('b'), name: 'B', elims: 3 }] },
  ] }], { platz: [10, 0, 7], elim: 1 });
  assert.equal(l[0].spieler[0].name, 'A'); assert.equal(l[0].rang, 1); assert.equal(l[1].rang, 2);
});

test('Replay -> Spiel: Bots raus, Teams, Schaden, Landungen, Zonen', () => {
  const roh = {
    playlist: 'Playlist_ShowdownTournament_FN_Trios', ende: 1400,
    spieler: [
      { id: 1, epic: id('a'), name: 'A', team: 3, platz: 1, kills: 4, todX: 10, todY: 20 },
      { id: 2, epic: id('b'), name: 'B', team: 3, platz: 1, kills: 1 },
      { id: 3, epic: id('c'), name: 'C', team: 4, platz: 2, kills: 2 },
      { id: 4, name: 'Bot', bot: true, team: 9, platz: 3 },
    ],
    schaden: [{ id: 1, gemacht: 512.4 }],
    landung: { 1: [100, -5000, 7000, 300], 3: [90, 1000, 2000, 100], 4: [1, 0, 0, 0] },
    zonen: [{ x: 1, y: 2, naechsterRadius: 0 }, { x: 5, y: 6, naechsterRadius: 1500 }],
  };
  const k = kompaktAusReplay(roh);
  assert.equal(k.menschen, 3); assert.equal(k.bots, 1);
  assert.equal(k.teams.length, 2); assert.equal(k.teams[0].platz, 1);
  assert.equal(k.teams[0].spieler.find((s) => s.name === 'A').schaden, 512);
  assert.equal(k.landungen.length, 2);
  assert.deepEqual(k.zonen, [{ x: 5, y: 6, r: 1500 }]);
});

test('Ergebnis von Hand: Pruefung', () => {
  assert.ok(manuellPruefen([]).fehler);
  assert.ok(manuellPruefen([{ platz: 1, spieler: [{ name: 'A' }] }, { platz: 1, spieler: [{ name: 'B' }] }]).fehler);
  const m = manuellPruefen([{ platz: 2, elims: 4, spieler: [{ name: 'A' }, { name: 'B' }] }, { platz: 1, spieler: [{ name: 'C', elims: 2 }] }]);
  assert.equal(m.teams[0].platz, 1); assert.equal(m.teams[1].spieler[0].elims, 4);
});

test('Zugang: Epic bestaetigt, offen/freigabe/qualifiziert, voll -> Warteliste, ein Epic-Konto nur einmal', () => {
  const k = { id: 'k1', epicId: id('a'), epicName: 'A', epicVerifiziert: true };
  const s = { anmeldungOffen: true, zugang: 'offen', plaetze: 1, anmeldungen: {}, qualifiziert: [] };
  assert.equal(anmeldungPruefen(s, k).status, 'drin');
  assert.ok(anmeldungPruefen(s, { ...k, epicVerifiziert: false }).fehler);
  assert.ok(anmeldungPruefen({ ...s, anmeldungOffen: false }, k).fehler);
  assert.equal(anmeldungPruefen({ ...s, zugang: 'freigabe' }, k).status, 'wartet');
  assert.ok(anmeldungPruefen({ ...s, zugang: 'qualifiziert' }, k).fehler);
  assert.equal(anmeldungPruefen({ ...s, zugang: 'qualifiziert', qualifiziert: [id('a')] }, k).status, 'drin');
  const voll = { ...s, anmeldungen: { k2: { kontoId: 'k2', epicId: id('b'), status: 'drin' } } };
  assert.equal(anmeldungPruefen(voll, k).status, 'wartet');
  const doppelt = { ...s, plaetze: 10, anmeldungen: { k2: { kontoId: 'k2', epicId: id('a'), status: 'drin' } } };
  assert.ok(anmeldungPruefen(doppelt, k).fehler);
});

test('Teams aus Anmeldungen: gleicher Teamname, Groesse begrenzt', () => {
  const a = (kontoId, team, zeit) => ({ kontoId, team, zeit, status: 'drin', epic: kontoId });
  const t = teamsAusAnmeldungen({ 1: a('1', 'Apex', 1), 2: a('2', 'apex', 2), 3: a('3', 'APEX', 3), 4: a('4', '', 4) }, 'duo');
  assert.deepEqual(t.map((x) => x.mitglieder.length), [2, 1, 1]);
  assert.equal(teamsAusAnmeldungen({ 1: a('1', 'Apex', 1), 2: a('2', 'Apex', 2) }, 'solo').length, 2);
});

test('Phase einer Session', () => {
  const jetzt = Date.UTC(2026, 10, 30, 18);
  assert.equal(sessionPhase({ beginn: jetzt + 1000, spiele: [] }, jetzt), 'kommt');
  assert.equal(sessionPhase({ beginn: jetzt - 1000, spiele: [], spieleZahl: 3 }, jetzt), 'live');
  assert.equal(sessionPhase({ beginn: jetzt - 1000, spiele: [1, 2, 3], spieleZahl: 3 }, jetzt), 'vorbei');
  assert.equal(sessionPhase({ beginn: jetzt - 7 * 3600_000, spiele: [] }, jetzt), 'vorbei');
});

test('Elims wie Epic aus dem Kill-Feed: keine Bots, keine Kills nach dem eigenen Tod', () => {
  const roh = {
    spieler: [
      { id: 1, epic: id('a'), name: 'A', team: 1, platz: 2, kills: 4, tod: 100 },
      { id: 2, epic: id('b'), name: 'B', team: 2, platz: 1, kills: 0 },
      { id: 3, epic: id('c'), name: 'C', team: 3, platz: 3, kills: 0, tod: 50 },
      { id: 9, name: 'Bot', bot: true, team: 9, platz: 4, tod: 20 },
    ],
    feed: [
      { t: 20, art: 'tot', opfer: 9, taeter: 1 },   // Bot: zaehlt nicht
      { t: 50, art: 'tot', opfer: 3, taeter: 1 },   // zaehlt
      { t: 100, art: 'tot', opfer: 1, taeter: 2 },  // B toetet A
      { t: 100.5, art: 'tot', opfer: 2, taeter: 1 }, // nach As Tod: zaehlt nicht
    ],
  };
  const k = kompaktAusReplay(roh);
  const e = Object.fromEntries(k.teams.flatMap((t) => t.spieler.map((s) => [s.name, s.elims])));
  assert.deepEqual(e, { A: 1, B: 1, C: 0 });
  // Fehlt der Taeter bei vielen Toden (Client-Replay), zaehlt "kills" des Lesers.
  const ohne = kompaktAusReplay({ ...roh, feed: roh.feed.map((f, i) => (i ? { ...f, taeter: undefined } : f)) });
  assert.equal(ohne.teams.find((t) => t.spieler[0].name === 'A').spieler[0].elims, 4);
});

test('Punkte: Vorlagen, Bereiche, Elim-Grenze - die Bestenliste rechnet aus denselben Spielen neu', () => {
  const spiele = [{ nr: 1, teams: [
    { platz: 1, spieler: [{ epicId: id('a'), name: 'A', elims: 2 }] },
    { platz: 2, spieler: [{ epicId: id('b'), name: 'B', elims: 9 }] },
  ] }];
  const epic = bestenliste(spiele, VORLAGEN.epic);
  assert.deepEqual(epic.map((z) => [z.spieler[0].name, z.punkte]), [['A', 67], ['B', 65]]);
  const platz = bestenliste(spiele, VORLAGEN.platz);
  assert.deepEqual(platz.map((z) => z.punkte), [65, 56]);
  const kills = bestenliste(spiele, VORLAGEN.kills);
  assert.deepEqual(kills.map((z) => [z.spieler[0].name, z.punkte]), [['B', 9], ['A', 2]]);
  const cap = bestenliste(spiele, { ...VORLAGEN.kills, elimMax: 5 });
  assert.deepEqual(cap.map((z) => [z.spieler[0].name, z.punkte]), [['B', 5], ['A', 2]]);
  assert.equal(vorlageVon(VORLAGEN.epic), 'epic'); assert.equal(vorlageVon({ platz: [1], elim: 1 }), 'eigen');
  assert.deepEqual(bereicheAus([10, 5, 5, 5, 1]), [{ von: 1, bis: 1, punkte: 10 }, { von: 2, bis: 4, punkte: 5 }, { von: 5, bis: 5, punkte: 1 }]);
  assert.deepEqual(platzAusBereichen([{ von: 1, bis: 1, punkte: 10 }, { von: 2, bis: 4, punkte: 5 }]).platz, [10, 5, 5, 5]);
  assert.ok(platzAusBereichen([{ von: 1, bis: 3, punkte: 1 }, { von: 3, bis: 3, punkte: 1 }]).fehler);
  assert.ok(wertungLesen([], 0).fehler);
  assert.ok(wertungLesen([1], 1, 0).fehler);
  assert.equal(wertungLesen([1], 1, 3).wertung.elimMax, 3);
});

test('Preise: eigene Preise ja, CompHub-VIP nein', () => {
  const ok = preisePruefen([{ von: 1, bis: 1, name: '$20 PayPal', betrag: '20' }, { art: 'mvp', name: 'Twitch VIP' }]);
  assert.ok(!ok.fehler, ok.fehler); assert.equal(ok.preise.length, 2);
  for (const n of ['CompHub VIP', 'thecomphub VIP', 'lifetime VIP on CompHub', 'Comp-Hub Premium', 'VIP auf thecomphub.com']) {
    assert.match(preisePruefen([{ von: 1, bis: 1, name: n }]).fehler ?? '', /CompHub VIP can only be awarded by CompHub/, n);
  }
  assert.ok(preisePruefen([{ von: 3, bis: 1, name: 'x' }]).fehler);
});
