// node --test scripts/test/orgKader.test.mjs
// Der Kader-Abgleich mit Liquipedia (lib/liquipediaKader.mjs) an gespeicherten Teamseiten vom 30.11.2026 - die Faelle, die der
// Betreiber an dem Tag von Hand richten musste: Chap (GodLike), Peterbot und Pollo (Team Falcons), Sky und Scroll (All Gamers ->
// Gentle Mates). Die Epic-Konten hier sind ausgedacht.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { kaderAus, kaderAbgleichen, historieAus, abgangAusHistorie, doppelteImKader, gleich } from '../../lib/liquipediaKader.mjs';

const ORDNER = path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures', 'liquipedia');
const seite = (datei) => fs.readFileSync(path.join(ORDNER, `${datei}.html`), 'utf8');
const konto = (z) => z.repeat(32);
const spieler = (name, epicId, seit, liquipedia, mehr = {}) => ({ epicId, name, seit, rolle: 'pro', x: null, twitch: null,
  tiktok: null, youtube: null, bild: null, liquipedia, beleg: null, ...mehr });

/** Der Stand vor der Korrektur von Hand (orgs.json vom 30.11.2026, gekuerzt). */
function orgsVorher() {
  return [
    { name: 'GodLike Esports', liquipedia: 'GodLike Esports', ausgeschlossen: [], ehemalige: [], spieler: [
      spieler('Chap', konto('1'), '2026-04-25', 'Chap (Swiss player)'),
      spieler('Flickzy', konto('2'), '2026-04-25', 'Flickzy'),
      // vom alten Leser aus der Tabelle "Organization" als Spieler eingetragen
      spieler('Amar', null, null, null), spieler('Kronten', null, null, null), spieler('KiLLeR BaBa', null, '2026-03-31', null),
    ] },
    { name: 'Team Falcons', liquipedia: 'Team Falcons', ausgeschlossen: [], ehemalige: [
      { name: 'TaySon', liquipedia: 'TaySon', seit: '2021-07-01', bis: '2026-01-20', epicId: konto('9') },
    ], spieler: [
      spieler('Peterbot', konto('3'), '2024-12-07', 'Peterbot', { bild: '/spielerbilder/peterbot.webp', x: 'peterbot' }),
      spieler('Pollo', konto('4'), '2026-02-06', 'Pollo'),
    ] },
    { name: 'All Gamers', liquipedia: 'All Gamers Global', ausgeschlossen: [], ehemalige: [], spieler: [
      spieler('Scroll', konto('5'), '2026-04-29', 'Scroll'),
      spieler('Sky', konto('6'), '2026-04-29', 'Skyboy', { x: 'skyfn' }),
    ] },
    { name: 'Gentle Mates', liquipedia: 'Gentle Mates', ausgeschlossen: [], ehemalige: [], spieler: [
      spieler('Vanyak3kk', konto('7'), '2024-06-13', 'Vanyak3kk', { x: 'vanyak3kk', rolle: 'pro' }),
      spieler('Akiira', konto('8'), '2024-12-04', 'Akiira'),
      spieler('Rax', konto('a'), '2026-09-22', 'Rax'),
      // Pollo, Scroll und Sky fehlen hier noch - sie kommen ueber den Abgleich
    ] },
  ];
}

function seitenMap() {
  const m = new Map();
  for (const [org, datei] of [['GodLike Esports', 'GodLike_Esports'], ['Team Falcons', 'Team_Falcons'],
    ['All Gamers', 'All_Gamers_Global'], ['Gentle Mates', 'Gentle_Mates']]) {
    m.set(org, { seite: datei.replace(/_/g, ' '), kader: kaderAus(seite(datei)) });
  }
  return m;
}
const derselbe = (sp, id) => gleich(sp.name, id);

test('kaderAus: GodLike hat keinen aktiven Kader - die Besitzer unter "Organization" sind keine Spieler', () => {
  const k = kaderAus(seite('GodLike_Esports'));
  assert.equal(k.ok, true);
  assert.equal(k.ohneAktive, true);
  assert.deepEqual(k.aktiv, []);
  assert.deepEqual(k.ehemalig.map((z) => [z.id, z.seite, z.beitritt, z.austritt]),
    [['Chap', 'Chap (Swiss player)', '2026-04-25', '2026-10-01'], ['Flickzy', 'Flickzy', '2026-04-25', '2026-10-01']]);
  assert.deepEqual(k.stab.map((z) => [z.id, z.rolle, z.aktiv]),
    [['Amar', 'Co-Owner', true], ['Kronten', 'Owner', true], ['KiLLeR BaBa', 'Management Head', false]]);
  // rote Links und andere Wikis sind keine Fortnite-Spielerseiten
  assert.equal(k.stab[0].seite, null);
  assert.equal(k.stab[1].seite, null);
});

test('kaderAus: Team Falcons ohne aktiven Kader, Ehemalige mit neuem Team', () => {
  const k = kaderAus(seite('Team_Falcons'));
  assert.equal(k.ok, true);
  assert.equal(k.ohneAktive, true);
  const pollo = k.ehemalig.filter((z) => z.id === 'Pollo');
  assert.deepEqual(pollo.map((z) => [z.beitritt, z.austritt, z.neuesTeam]), [['2026-02-06', '2026-11-16', 'Gentle Mates']]);
  assert.ok(k.ehemalig.length >= 25);
});

test('kaderAus: Gentle Mates - aktiver Kader und Ehemalige, Mitarbeiter getrennt', () => {
  const k = kaderAus(seite('Gentle_Mates'));
  assert.equal(k.ohneAktive, false);
  assert.deepEqual(k.aktiv.map((z) => z.id), ['Vanyak3kk', 'Akiira', 'Rax', 'Pollo', 'Scroll', 'Sky']);
  assert.equal(k.aktiv.find((z) => z.id === 'Sky').seite, 'Skyboy');
  assert.ok(k.stab.some((z) => z.id === 'Snayzy' && z.rolle === 'Content Creator'));
});

test('kaderAus: eine Seite ohne Kader-Abschnitt oder mit unlesbarem "Active" gilt als nicht gelesen', () => {
  assert.equal(kaderAus('<div><h2 id="Achievements">Achievements</h2></div>').ok, false);
  const kaputt = '<h2 id="Player_Roster">Player Roster</h2><h3 id="Active">Active</h3><div>neues Layout</div><h2 id="Organization">x</h2>';
  const k = kaderAus(kaputt);
  assert.equal(k.ok, false);
  assert.match(k.grund, /Active/);
});

test('historieAus: Chaps Spielerseite fuehrt GodLike bis 2026-10-01', () => {
  const h = historieAus(seite('Chap_Swiss_player'));
  const a = abgangAusHistorie(h, { teamSeite: 'GodLike Esports', teamName: 'GodLike Esports', seit: '2026-04-25' });
  assert.equal(a.bis, '2026-10-01');
});

test('kaderAbgleichen: die fuenf Faelle vom 30.11.2026', () => {
  const orgs = orgsVorher();
  const e = kaderAbgleichen(orgs, seitenMap(), { derselbe });
  const org = (n) => orgs.find((o) => o.name === n);
  const ehem = (n, name) => org(n).ehemalige.filter((x) => x.name === name);

  // Chap (und Flickzy) bei GodLike raus, mit Datum der Teamseite; die Besitzer ganz raus
  assert.deepEqual(org('GodLike Esports').spieler, []);
  assert.deepEqual(ehem('GodLike Esports', 'Chap'), [{ name: 'Chap', liquipedia: 'Chap (Swiss player)', seit: '2026-04-25', bis: '2026-10-01', epicId: konto('1') }]);
  assert.ok(e.aenderungen.some((s) => s.includes('**Amar** removed from the player roster') && s.includes('Co-Owner')));

  // Peterbot und Pollo bei Team Falcons raus, je einmal unter den Ehemaligen (unser "seit" 2024-12-07, Liquipedia 2024-12-06)
  assert.deepEqual(org('Team Falcons').spieler, []);
  assert.deepEqual(ehem('Team Falcons', 'Peterbot').map((x) => [x.seit, x.bis, x.epicId]), [['2024-12-07', '2026-11-16', konto('3')]]);
  assert.deepEqual(ehem('Team Falcons', 'Pollo').map((x) => [x.seit, x.bis, x.epicId]), [['2026-02-06', '2026-11-16', konto('4')]]);
  // ein schon vorhandener Ehemaliger behaelt sein Konto
  assert.equal(ehem('Team Falcons', 'TaySon')[0].epicId, konto('9'));

  // Sky und Scroll: bei All Gamers zu den Ehemaligen, bei Gentle Mates als dieselben Spieler (Konto, X kommen mit)
  assert.deepEqual(org('All Gamers').spieler, []);
  assert.deepEqual(ehem('All Gamers', 'Sky').map((x) => [x.bis, x.epicId]), [['2026-11-25', konto('6')]]);
  const gm = org('Gentle Mates').spieler;
  const sky = gm.find((s) => s.liquipedia === 'Skyboy');
  assert.equal(sky.epicId, konto('6'));
  assert.equal(sky.x, 'skyfn');
  assert.equal(sky.seit, '2026-11-25');
  assert.equal(gm.find((s) => s.name === 'Scroll').epicId, konto('5'));
  assert.equal(gm.find((s) => s.name === 'Pollo').epicId, konto('4'));
  assert.equal(gm.length, 6);

  // Niemand bei zwei Orgs im Kader
  assert.deepEqual(doppelteImKader(orgs), []);
  // Bericht: wer, von -> nach, Datum, Quelle
  assert.ok(e.aenderungen.includes('**Chap**: GodLike Esports → no org, left 2026-10-01 (Liquipedia: GodLike Esports, former players)'));
  assert.ok(e.aenderungen.includes('**Pollo**: Team Falcons → Gentle Mates, left 2026-11-16 (Liquipedia: Team Falcons, former players)'));
  assert.ok(e.aenderungen.some((s) => s.startsWith('**Sky**: All Gamers → Gentle Mates, joined 2026-11-25')));
});

test('kaderAbgleichen: nach der Korrektur von Hand aendert ein zweiter Lauf nichts mehr', () => {
  const orgs = orgsVorher();
  kaderAbgleichen(orgs, seitenMap(), { derselbe });
  const vorher = JSON.stringify(orgs);
  const e = kaderAbgleichen(orgs, seitenMap(), { derselbe });
  assert.deepEqual(e.aenderungen, []);
  assert.equal(JSON.stringify(orgs), vorher);
});

test('kaderAbgleichen: der alte Stand mit namenlosen Doppelten bei Gentle Mates wird verbunden statt verdoppelt', () => {
  const orgs = orgsVorher();
  const gm = orgs.find((o) => o.name === 'Gentle Mates');
  gm.spieler.push(spieler('Scroll', null, '2026-11-25', 'Scroll'), spieler('Sky', null, '2026-11-25', 'Skyboy'));
  const e = kaderAbgleichen(orgs, seitenMap(), { derselbe });
  assert.equal(gm.spieler.filter((s) => s.name === 'Sky').length, 1);
  assert.equal(gm.spieler.find((s) => s.name === 'Sky').epicId, konto('6'));
  assert.ok(e.aenderungen.some((s) => s.includes('**Sky** linked to their Epic account')));
  assert.deepEqual(doppelteImKader(orgs), []);
});

test('kaderAbgleichen: eine nicht geladene Seite laesst den Kader stehen und wird gemeldet', () => {
  const orgs = orgsVorher();
  const seiten = seitenMap();
  seiten.set('Team Falcons', { seite: 'Team Falcons', fehler: 'Liquipedia page could not be loaded' });
  seiten.set('GodLike Esports', { seite: 'GodLike Esports', kader: kaderAus('<html>Rate Limited</html>') });
  const e = kaderAbgleichen(orgs, seiten, { derselbe });
  // Peterbot bleibt (die Seite von Team Falcons kam nicht), GodLike bleibt ganz
  assert.deepEqual(orgs.find((o) => o.name === 'Team Falcons').spieler.map((s) => s.name), ['Peterbot']);
  assert.equal(orgs.find((o) => o.name === 'GodLike Esports').spieler.length, 5);
  assert.equal(e.uebersprungen.length, 2);
  // Pollo ist bei Gentle Mates aktiv, Team Falcons fuehrt ihn bei uns noch: Wechsel ueber dieselbe Seite, Abgang = Beitritt
  assert.equal(orgs.find((o) => o.name === 'Team Falcons').spieler.some((s) => s.name === 'Pollo'), false);
  assert.equal(orgs.find((o) => o.name === 'Team Falcons').ehemalige.find((x) => x.name === 'Pollo').bis, '2026-11-25');
});

test('kaderAbgleichen: nur gleicher Name (keine Liquipedia-Seite) wird nicht zugeordnet, sondern gemeldet', () => {
  const orgs = orgsVorher();
  // Scroll steht bei einer anderen Org mit Konto, aber ohne Liquipedia-Seite
  orgs.push({ name: 'Andere Org', ausgeschlossen: [], ehemalige: [], spieler: [spieler('Scroll', konto('b'), '2025-01-01', null)] });
  const seiten = seitenMap();
  seiten.delete('All Gamers');
  orgs.find((o) => o.name === 'All Gamers').spieler = [];
  const e = kaderAbgleichen(orgs, seiten, { derselbe });
  assert.equal(orgs.find((o) => o.name === 'Gentle Mates').spieler.some((s) => s.name === 'Scroll'), false);
  assert.ok(e.pruefen.some((s) => s.includes('**Scroll**') && s.includes('same name')));
});

test('kaderAbgleichen: Abgangsdatum aus der Spielerseite, wenn die Teamseite keines hat', () => {
  const orgs = [{ name: 'GodLike Esports', ausgeschlossen: [], ehemalige: [], spieler: [spieler('Chap', konto('1'), '2026-04-25', 'Chap (Swiss player)')] }];
  // Teamseite ohne Chap: nicht aktiv, nicht ehemalig
  const kader = kaderAus(seite('GodLike_Esports'));
  kader.ehemalig = kader.ehemalig.filter((z) => z.id !== 'Chap');
  const historie = (s) => (s === 'Chap (Swiss player)' ? historieAus(seite('Chap_Swiss_player')) : null);
  const e = kaderAbgleichen(orgs, new Map([['GodLike Esports', { seite: 'GodLike Esports', kader }]]), { derselbe, historie });
  assert.equal(orgs[0].ehemalige[0].bis, '2026-10-01');
  assert.ok(e.aenderungen[0].includes('player history'));
});
