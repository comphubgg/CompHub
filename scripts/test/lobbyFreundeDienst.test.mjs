// node --test scripts/test/lobbyFreundeDienst.test.mjs
//
// Der Lobby-Dienst (scripts/lobby-dienst.mjs) gegen die Epic-Attrappe (LOBBY_ATTRAPPE=1): Freundschaften, die ein Bot fuer ein Event geschlossen hat,
// loest er von selbst wieder (lib/lobbyFreunde.mjs) - Event vorbei + 2 h, "Remove now", "Keep", gemeldete Probe-Freundschaft.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';

const DIENST = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'lobby-dienst.mjs');
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const H = 3_600_000;

async function freierPort() {
  return new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
}
async function bis(f, ms, text) {
  const ende = Date.now() + ms;
  while (Date.now() < ende) { const r = await f(); if (r) return r; await warte(100); }
  throw new Error(`Zeit um: ${text}`);
}

test('Lobby-Dienst: Bot-Freunde nach dem Event von selbst entfernen, Remove now, Keep, Probe', { timeout: 60_000 }, async (t) => {
  const daten = await fs.mkdtemp(path.join(os.tmpdir(), 'lobby-freunde-'));
  const port = await freierPort();
  const konto = `01${'e'.repeat(30)}`;
  const env = {
    ...process.env, LOBBY_ATTRAPPE: '1', LOBBY_ATTRAPPE_MS: '200', COMPHUB_DATEN: daten, LOBBY_DIENST_PORT: String(port), LOBBY_DIENST_HOST: '127.0.0.1',
    LOBBY_ANMELDE_ABSTAND_MS: '20', LOBBY_VORFREUND_ABSTAND_S: '0.05', LOBBY_VORFREUND_LUECKE_MS: '20',
    LOBBY_ENTFERNEN_ABSTAND_S: '0.2', LOBBY_ENTFERNEN_LUECKE_S: '0.1', LOBBY_ENTFERNEN_TAKT_MS: '100',
    LOBBY_BOT_1: JSON.stringify({ accountId: konto, deviceId: 'd1', secret: 'nicht-echt' }),
  };
  const p = spawn(process.execPath, [DIENST], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let protokoll = '';
  p.stdout.on('data', (d) => { protokoll += d; });
  p.stderr.on('data', (d) => { protokoll += d; });
  t.after(async () => { p.kill('SIGTERM'); await warte(300); await fs.rm(daten, { recursive: true, force: true }); });
  const ruf = async (weg, body) => (await fetch(`http://127.0.0.1:${port}${weg}`, {
    method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}),
  })).json();
  await bis(async () => { try { return (await ruf('/status')).bots.every((b) => b.zustand === 'bereit'); } catch { return false; } }, 20_000, 'Bot bereit');

  const A = 'a1'.padEnd(32, '0'); const B = 'b1'.padEnd(32, '0'); const C = 'c1'.padEnd(32, '0'); const D = 'd1'.padEnd(32, '0');
  await ruf('/vorfreunde', { spieler: [
    { epicId: A, name: 'Vorbei', gruppe: 'g-a', quelle: 'creator:x' },
    { epicId: B, name: 'Bald', gruppe: 'g-b', quelle: 'creator:x' },
    { epicId: C, name: 'Cup', gruppe: 'g-c', quelle: 'cup' },
  ] });
  await bis(async () => { const v = (await ruf('/vorfreunde/abfrage', { ids: [A, B, C] })).spieler; return [A, B, C].every((id) => v[id]?.zustand === 'ja'); }, 10_000, 'alle befreundet');
  const liste = async () => Object.fromEntries((await ruf('/botfreunde')).bots[0].liste.map((x) => [x.epicId, x]));
  await bis(async () => Object.keys(await liste()).length === 3, 5000, 'drei gemerkt');
  // Ohne Termine der Seite: niemand wird entfernt (Vorab-Freundschaften warten)
  await warte(800);
  assert.equal(Object.keys(await liste()).length, 3);
  assert.match((await liste())[A].warum, /waiting for event times/);

  const jetzt = Date.now();
  await ruf('/botfreunde/termine', { termine: [
    { epicId: A, id: 'creator:x:1', quelle: 'X: Customs', beginn: jetzt - 6 * H, ende: jetzt - 3 * H },
    { epicId: B, id: 'creator:x:2', quelle: 'X: Customs', beginn: jetzt + H, ende: jetzt + 4 * H },
    { epicId: C, id: 'cup', quelle: 'CompHub Cup', beginn: null, ende: null },
  ] });
  await bis(async () => !(await liste())[A], 5000, 'A entfernt');
  const l = await liste();
  assert.ok(l[B] && !l[B].faellig && l[B].ab === jetzt + 6 * H, 'B bleibt bis Ende + 2 h');
  assert.ok(l[C] && l[C].ab === null, 'C bleibt (Cup laeuft)');
  const v = (await ruf('/vorfreunde/abfrage', { ids: [A, B] })).spieler;
  assert.equal(v[A], undefined, 'die Vorab-Freundschaft von A ist weg (keine neue Anfrage)');
  assert.equal(v[B].zustand, 'ja');
  assert.match(protokoll, /Freund a10000\.\. \(Vorbei\) entfernt: X: Customs ended/);

  // Probe meldet eine Freundschaft (hier ist D kein Freund mehr - wird nur vergessen); ohne "neu" und unbekannt: ignoriert
  assert.equal((await ruf('/botfreunde/merken', { konto, epicId: '9'.repeat(32), grund: 'probe', neu: false })).ok, false);
  assert.equal((await ruf('/botfreunde/merken', { konto, epicId: D, name: 'Probe', grund: 'probe', neu: true, ende: jetzt - 3 * H })).ok, true);
  await bis(async () => !(await liste())[D], 5000, 'D vergessen');

  // Remove now / Keep
  await ruf('/botfreunde/aktion', { bot: 1, epicId: B, was: 'jetzt' });
  await bis(async () => !(await liste())[B], 5000, 'B entfernt (Remove now)');
  await ruf('/botfreunde/aktion', { bot: 1, epicId: C, was: 'behalten' });
  assert.equal((await liste())[C], undefined);
  const s = await ruf('/status');
  assert.equal(s.bots[0].freunde, 1, 'C bleibt Freund, wird aber nicht mehr verfolgt');
  assert.equal(s.bots[0].verfolgt, 0);
  // Stand auf der Platte
  await warte(1500);
  const datei = JSON.parse(await fs.readFile(path.join(daten, 'lobby-botfreunde.json'), 'utf8'));
  assert.deepEqual(Object.keys(datei.bots[konto].freunde), []);
});
