// node --test scripts/test/lobbyBeitritt.test.mjs
//
// Weg 'beitritt' (der Bot kommt in die Party des Teams, wird befoerdert, setzt den Schluessel, gibt den Leiter zurueck, geht) gegen die
// Epic-Attrappe (scripts/test/lobby-attrappe.mjs, LOBBY_ATTRAPPE=1) - mit Rueckfall, Fremden in der Party, gesperrten Spielern,
// abgeschalteten Freundschaftsanfragen und "Send again".
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { FREMD } from './lobby-attrappe.mjs';

const DIENST = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'lobby-dienst.mjs');
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const id = (vorn, n) => `${vorn}${n.toString(16).padStart(32 - vorn.length, '0')}`;
const ENDE = new Set(['fertig', 'fehler', 'zeit', 'abgelehnt', 'abgebrochen']);

async function freierPort() {
  return new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
}
async function bis(f, ms, text) {
  const ende = Date.now() + ms;
  while (Date.now() < ende) { const r = await f(); if (r) return r; await warte(100); }
  throw new Error(`Zeit um: ${text}`);
}

test('Weg "beitritt": Anfrage/direkt, Befoerderung, Schluessel, Rueckgabe, Rueckfall, Fremde/Gesperrte, blockierte Anfragen', { timeout: 120_000 }, async (t) => {
  const daten = await fs.mkdtemp(path.join(os.tmpdir(), 'lobby-beitritt-'));
  const port = await freierPort();
  const env = {
    ...process.env, LOBBY_ATTRAPPE: '1', LOBBY_ATTRAPPE_MS: '300', LOBBY_ATTRAPPE_EINLADUNG_MS: '400', LOBBY_ATTRAPPE_BEFOERDERN_MS: '600', LOBBY_ATTRAPPE_LATENZ_MS: '20',
    COMPHUB_DATEN: daten, LOBBY_DIENST_PORT: String(port), LOBBY_DIENST_HOST: '127.0.0.1',
    LOBBY_ANMELDE_ABSTAND_MS: '20', LOBBY_VORFREUND_ABSTAND_S: '0.05', LOBBY_VORFREUND_LUECKE_MS: '20',
    LOBBY_ATTRAPPE_FREMDER: '7'.repeat(32), LOBBY_LEITER_S: '2', LOBBY_LEITER_BR_S: '1', LOBBY_NACHKONTROLLE_MS: '500', LOBBY_BEITRITT_S: '5', LOBBY_FREUND_S: '5',
  };
  for (let i = 1; i <= 11; i++) env[`LOBBY_BOT_${i}`] = JSON.stringify({ accountId: `${String(i).padStart(2, '0')}${'e'.repeat(30)}`, deviceId: `d${i}`, secret: 'nicht-echt' });
  const p = spawn(process.execPath, [DIENST], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let protokoll = '';
  p.stdout.on('data', (d) => { protokoll += d; });
  p.stderr.on('data', (d) => { protokoll += d; });
  t.after(async () => { p.kill('SIGTERM'); await warte(300); await fs.rm(daten, { recursive: true, force: true }); });
  const ruf = async (weg, body) => {
    const r = await fetch(`http://127.0.0.1:${port}${weg}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return r.json();
  };
  await bis(async () => { try { const s = await ruf('/status'); return s.bots.every((b) => b.zustand === 'bereit') && s; } catch { return false; } }, 20_000, 'Bots bereit');

  // Je Fall ein Team (Gastgeber + ein Mitspieler).
  const faelle = {
    normal: id('1111', 1), direkt: id('f2ee', 2), keinLeiter: id('a0a0', 3), captainFolgtNicht: id('b0b0', 8), geleert: id('c1ea', 4), nieDa: id('d00d', 10), mitglied: id('5e75', 11), fremd: id('e1e1', 5), spaet: id('e2e2', 6), eigen: id('2222', 7),
  };
  const KEY = 'GEHEIMKEY9';
  const auftraege = Object.entries(faelle).map(([name, wirt], i) => ({
    id: `t-${name}`, schluessel: KEY, leiter: wirt, titel: name,
    mitglieder: [{ epicId: wirt, name: `Chef-${name}` }, { epicId: id(name === 'nieDa' ? 'dead' : '3333', 100 + i), name: `Mit-${name}` }],
    ...(name === 'eigen' ? { modus: 'eigen' } : {}),
    ...(name === 'fremd' ? { gesperrt: [FREMD] } : {}),
    ...(name === 'nieDa' ? { fristen: { beitritt: 10 } } : {}),
  }));
  const r = await ruf('/auftraege', { auftraege });
  assert.equal(r.angenommen.length, auftraege.length, JSON.stringify(r));
  const fertig = await bis(async () => {
    const j = await ruf('/auftraege');
    const l = Object.values(j.auftraege);
    return l.length === auftraege.length && l.every((x) => ENDE.has(x.zustand)) && j.auftraege;
  }, 60_000, 'alle Faelle am Ende');
  const a = (n) => fertig[`t-${n}`];
  const zustaende = (x) => x.schritte.map((s) => s.z);

  // Normal: Beitrittsanfrage -> drin -> befoerdert -> Schluessel -> Leiter zurueck -> fertig; Schluessel bleibt nach der Rueckgabe.
  assert.equal(a('normal').zustand, 'fertig', a('normal').grund);
  assert.equal(a('normal').modus, 'beitritt');
  assert.equal(a('normal').beitrittWeg, 'anfrage');
  for (const z of ['beitritt', 'befoerdern', 'schluessel', 'leiter', 'fertig']) assert.ok(zustaende(a('normal')).includes(z), `${z} in ${zustaende(a('normal'))}`);
  assert.ok(!zustaende(a('normal')).includes('party'), 'keine eigene Party');
  assert.equal(a('normal').schluesselNachRueckgabe, true);
  assert.equal(a('normal').neuerLeiter, faelle.normal);
  assert.equal(a('normal').rueckfall, undefined);
  assert.match(protokoll, /Beitrittsanfrage an 1111/);
  // Offene Party: direkt beigetreten, keine Anfrage.
  assert.equal(a('direkt').zustand, 'fertig', a('direkt').grund);
  assert.equal(a('direkt').beitrittWeg, 'direkt');
  assert.doesNotMatch(protokoll, /Beitrittsanfrage an f2ee/);
  // Nie befoerdert: Frist abgelaufen ("timed out"), kein Rueckfall (der Spieler hat nicht reagiert).
  assert.equal(a('keinLeiter').zustand, 'zeit');
  assert.match(a('keinLeiter').grund, /not promoted to party leader within 2 s/);
  assert.equal(a('keinLeiter').rueckfall, undefined);
  // Befoerdert, aber Epic verbietet den Schluessel (Lobby-Captain folgt nicht): Rueckfall auf die eigene Party des Bots, dort fertig.
  assert.equal(a('captainFolgtNicht').zustand, 'fertig', a('captainFolgtNicht').grund);
  assert.match(a('captainFolgtNicht').rueckfall.grund, /Epic refused the key/);
  assert.ok(zustaende(a('captainFolgtNicht')).includes('schluessel') && zustaende(a('captainFolgtNicht')).includes('party'));
  // Eigene Frist aus dem Admin: hier 10 s fuer den Beitritt bei einem, der nie annimmt.
  assert.equal(a('nieDa').zustand, 'zeit');
  assert.match(a('nieDa').grund, /did not accept the join request within 10 s/);
  // Der Client des neuen Leiters leert den Schluessel: das meldet der Bot als Fehler (die Nachkontrolle hat es gesehen).
  assert.equal(a('geleert').zustand, 'fehler');
  assert.equal(a('geleert').schluesselNachRueckgabe, false);
  assert.match(a('geleert').grund, /key was cleared when party leader went back/);
  // Gesperrter Fremder in der Party: kein Schluessel, abgelehnt mit Name.
  assert.equal(a('fremd').zustand, 'abgelehnt');
  assert.match(a('fremd').grund, /banned player in party: Fremder/);
  assert.deepEqual(a('fremd').fremde.map((f) => [f.epicId, f.warum]), [[FREMD, 'gesperrt']]);
  assert.ok(!zustaende(a('fremd')).includes('schluessel'));
  // Ein Fremder kommt spaet dazu: der Bot sieht ihn, waehrend er auf die Befoerderung wartet, und setzt keinen Schluessel.
  assert.equal(a('spaet').zustand, 'abgelehnt');
  assert.match(a('spaet').grund, /unregistered player in party: Fremder/);
  assert.ok(!zustaende(a('spaet')).includes('schluessel'));
  // Erlaubte Epic einem Mitglied die Party-Meta: Schluessel ohne Befoerderung, keine Bitte an den Spieler.
  assert.equal(a('mitglied').zustand, 'fertig', a('mitglied').grund);
  assert.equal(a('mitglied').mitgliedSchreibt, true);
  assert.ok(!zustaende(a('mitglied')).includes('befoerdern'));
  assert.equal(a('normal').mitgliedSchreibt, false, 'bei Epic heute: als Mitglied verboten -> Befoerderung');
  // Emote-Zeichen in der Lobby: beim Schluessel das eine, bei Ablehnung/Frist das andere (die Bots besitzen keine Emotes).
  assert.match(protokoll, /Emote EID_DanceMoves/);
  assert.match(protokoll, /Emote EID_Facepalm/);
  // Weg 'eigen' (im Admin gewaehlt): wie bisher.
  assert.equal(a('eigen').zustand, 'fertig', a('eigen').grund);
  assert.ok(zustaende(a('eigen')).includes('party') && !zustaende(a('eigen')).includes('beitritt'));
  // Der Schluessel und die Sperrliste gehen nie nach aussen.
  assert.ok(!JSON.stringify(fertig).includes(KEY));
  assert.equal(a('fremd').gesperrt, undefined);

  // Abgeschaltete Freundschaftsanfragen: 'nein' mit dem Grund; der Spieler fuegt den Bot selbst hinzu -> der Bot nimmt an -> 'ja'.
  const blockiert = id('b10c', 9);
  const fremderSpieler = id('9999', 9);
  await ruf('/vorfreunde', { spieler: [{ epicId: blockiert, name: 'Blockiert', gruppe: 'cup-b', quelle: 'cup' }] });
  const v1 = await bis(async () => { const v = (await ruf('/vorfreunde/abfrage', { ids: [blockiert] })).spieler[blockiert]; return v?.zustand === 'nein' && v; }, 10_000, 'blockiert erkannt');
  assert.equal(v1.grund, 'does not accept friend requests');
  assert.match(v1.botName, /^CompHubBot/);
  await bis(async () => (await ruf('/vorfreunde/abfrage', { ids: [blockiert] })).spieler[blockiert]?.zustand === 'ja', 10_000, 'Spieler fuegt den Bot selbst hinzu, Bot nimmt an');
  assert.match(protokoll, /Anfrage von b10c00\.\. angenommen/);
  // Freundesliste nur fuer Zugeteilte: die Anfrage eines Fremden lehnt jeder Bot ab.
  assert.match(protokoll, /Anfrage von 777777\.\. abgelehnt \(nicht zugeteilt\)/);
  assert.doesNotMatch(protokoll, /Anfrage von 777777\.\. angenommen/);
  // "Send again": nur fuer bekannte, nicht schon befreundete Spieler.
  assert.equal((await ruf('/vorfreunde/erneut', { epicId: blockiert })).ok, false);
  assert.equal((await ruf('/vorfreunde/erneut', { epicId: fremderSpieler })).ok, false);
  // "Clean up bot friends" nach dem Event: Eintrag weg, die Freundschaft loest der verteilte Takt (lib/lobbyFreunde.mjs, "remove now").
  const weg = await ruf('/vorfreunde/entfernen', { quelle: 'cup' });
  assert.equal(weg.ok, true);
  assert.equal(weg.zahl, 1);
  await bis(async () => !(await ruf('/vorfreunde/abfrage', { ids: [blockiert] })).spieler[blockiert], 5000, 'Eintrag entfernt');
  await bis(async () => /Freund b10c00\.\.( \(Blockiert\))? entfernt: remove now/.test(protokoll), 15_000, 'Freundschaft verteilt geloest');
});
