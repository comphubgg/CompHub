// node --test scripts/test/lobbyDienst.test.mjs
//
// Der ganze Lobby-Dienst (scripts/lobby-dienst.mjs) mit 10 Bots gegen die Epic-Attrappe (scripts/test/lobby-attrappe.mjs, LOBBY_ATTRAPPE=1):
// Vorab-Freundschaften fuer 25 Squads (100 Spieler), dann "Dispatch all" - je einmal auf beiden Wegen ('beitritt': Bot in die Party des Teams,
// 'eigen': eigene Party des Bots) - und es wird gemessen, wie lange ein Team und alle zusammen brauchen.
// (Weg 'beitritt': Annahme der Beitrittsanfrage + Befoerderung durch den Spieler je ANNAHME ms.)
// Schnell (Standard): 100 ms je Epic-Abruf, Spieler nehmen die Party-Einladung nach 1 s an.
// Realistisch (fuer die Zahlen): LOBBY_MESSUNG=1 - 300 ms je Abruf, Annahme nach 3 s.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';

const REAL = process.env.LOBBY_MESSUNG === '1';
const LATENZ = REAL ? 300 : 100;
const ANNAHME = REAL ? 3000 : 1000;
const DIENST = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'lobby-dienst.mjs');
const id = (n) => n.toString(16).padStart(32, '0');
const warte = (ms) => new Promise((r) => setTimeout(r, ms));

async function freierPort() {
  return new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
}

async function bis(f, ms, text) {
  const ende = Date.now() + ms;
  while (Date.now() < ende) { const r = await f(); if (r) return r; await warte(100); }
  throw new Error(`Zeit um: ${text}`);
}

test('Lobby-Dienst mit 10 Bots: Vorab-Freundschaften je Team, Dispatch ueber den befreundeten Bot, Durchsatz', { timeout: 300_000 }, async (t) => {
  const daten = await fs.mkdtemp(path.join(os.tmpdir(), 'lobby-test-'));
  const port = await freierPort();
  const env = {
    ...process.env, LOBBY_ATTRAPPE: '1', LOBBY_ATTRAPPE_MS: '500', LOBBY_ATTRAPPE_EINLADUNG_MS: String(ANNAHME), LOBBY_ATTRAPPE_BEFOERDERN_MS: String(ANNAHME), LOBBY_ATTRAPPE_LATENZ_MS: String(LATENZ),
    COMPHUB_DATEN: daten, LOBBY_DIENST_PORT: String(port), LOBBY_DIENST_HOST: '127.0.0.1', LOBBY_DIENST_GEHEIM: 'testgeheim',
    LOBBY_ANMELDE_ABSTAND_MS: '20', LOBBY_VORFREUND_ABSTAND_S: '0.05', LOBBY_VORFREUND_LUECKE_MS: '20', LOBBY_VORFREUND_PAUSE_S: '0.5',
  };
  for (let i = 1; i <= 10; i++) env[`LOBBY_BOT_${i}`] = JSON.stringify({ accountId: `${String(i).padStart(2, '0')}${'e'.repeat(30)}`, deviceId: `d${i}`, secret: 'nicht-echt' });
  const p = spawn(process.execPath, [DIENST], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let protokoll = '';
  p.stdout.on('data', (d) => { protokoll += d; });
  p.stderr.on('data', (d) => { protokoll += d; });
  t.after(async () => { p.kill('SIGTERM'); await warte(300); await fs.rm(daten, { recursive: true, force: true }); });

  const ruf = async (weg, body) => {
    const r = await fetch(`http://127.0.0.1:${port}${weg}`, {
      method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer testgeheim' }, ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return r.json();
  };
  await bis(async () => { try { const s = await ruf('/status'); return s.bots.every((b) => b.zustand === 'bereit') && s; } catch { return false; } }, 20_000, 'alle Bots bereit');
  const ohne = await fetch(`http://127.0.0.1:${port}/status`).then((r) => r.status);
  assert.equal(ohne, 401, 'ohne Geheimnis kein Zugriff');

  // 25 Squads = 100 Spieler, plus ein Solo, das Epic beim ersten Mal drosselt.
  const teams = Array.from({ length: 25 }, (_, t) => Array.from({ length: 4 }, (_, s) => id(1000 + t * 10 + s)));
  const spieler = teams.flatMap((m, t) => m.map((epicId, s) => ({ epicId, name: `T${t + 1}S${s + 1}`, gruppe: `cup-t${t + 1}`, quelle: 'cup' })));
  const gedrosselt = `bad0${'1'.repeat(28)}`;
  const t0 = Date.now();
  const r = await ruf('/vorfreunde', { spieler: [...spieler, { epicId: gedrosselt, name: 'Drossel', gruppe: 'cup-solo', quelle: 'cup' }] });
  assert.deepEqual([r.ok, r.neu], [true, 101]);
  const alle = [...spieler.map((s) => s.epicId), gedrosselt];
  const stand = await bis(async () => {
    const j = await ruf('/vorfreunde/abfrage', { ids: alle });
    return spieler.every((s) => j.spieler[s.epicId]?.zustand === 'ja') && j.spieler;
  }, 60_000, 'alle 100 befreundet');
  const vorMs = Date.now() - t0;
  // Ein Team = ein Bot, die Teams reihum auf alle 10 Bots.
  const botVonTeam = teams.map((m) => { const nrs = new Set(m.map((x) => stand[x].bot)); assert.equal(nrs.size, 1); return [...nrs][0]; });
  assert.equal(new Set(botVonTeam).size, 10);
  assert.match(stand[teams[0][0]].botName, /^CompHubBot/);
  assert.equal(stand[teams[0][0]].botKonto, undefined, 'keine Konto-Id des Bots nach aussen');
  // Der gedrosselte wartet auf den naechsten Versuch (1 min), sein Bot hat kurz pausiert - die anderen liefen weiter.
  const d = (await ruf('/vorfreunde/abfrage', { ids: [gedrosselt] })).spieler[gedrosselt];
  assert.equal(d.zustand, 'wartet');
  assert.match(d.grund, /retry: HTTP 429/);
  assert.match(protokoll, /drosselt Freundschaftsanfragen/);
  const s1 = await ruf('/status');
  assert.equal(s1.vorfreunde.ja, 100);
  assert.ok(s1.bots.every((b) => b.freunde >= 8 && b.freunde <= 12), s1.bots.map((b) => b.freunde).join(','));

  // Cup-Tag: Dispatch all - erst Weg 'eigen', dann (neue Runde) Weg 'beitritt'.
  const messung = {};
  for (const [runde, modus, start] of [[1, 'eigen', 'party'], [2, 'beitritt', 'beitritt']]) {
    const t1 = Date.now();
    const auftraege = teams.map((m, t) => ({ id: `cup-r${runde}-t${t + 1}`, schluessel: 'TESTKEY1', modus, mitglieder: m.map((epicId) => ({ epicId, name: '' })), leiter: m[0], titel: `Team #${t + 1}` }));
    const a = await ruf('/auftraege', { auftraege });
    assert.equal(a.angenommen.length, 25);
    const fertig = await bis(async () => {
      const j = await ruf('/auftraege');
      const l = Object.values(j.auftraege).filter((x) => x.id.startsWith(`cup-r${runde}-`));
      return l.length === 25 && l.every((x) => ['fertig', 'fehler', 'zeit', 'abgelehnt', 'abgebrochen'].includes(x.zustand)) && l;
    }, 150_000, `alle 25 Teams fertig (${modus})`);
    const gesamtMs = Date.now() - t1;
    const jeTeam = [];
    for (const x of fertig) {
      assert.equal(x.zustand, 'fertig', `${x.id}: ${x.grund}`);
      assert.equal(x.grund, null);
      assert.equal(x.modus, modus);
      assert.ok(!x.schritte.some((s) => s.z === 'freund'), `${x.id} brauchte keine Freundschaftsanfrage`);
      assert.equal(x.bot, botVonTeam[Number(x.id.split('-t')[1]) - 1], `${x.id} lief ueber seinen befreundeten Bot`);
      assert.ok(!JSON.stringify(x).includes('TESTKEY1'), 'der Schluessel geht nie nach aussen');
      if (modus === 'beitritt') assert.equal(x.schluesselNachRueckgabe, true);
      const s0 = x.schritte.find((s) => s.z === start).t;
      jeTeam.push(x.schritte.find((s) => s.z === 'fertig').t - s0);
    }
    jeTeam.sort((x, y) => x - y);
    messung[modus] = { jeTeam, mittel: jeTeam.reduce((s, x) => s + x, 0) / jeTeam.length, gesamtMs };
  }
  const z = (m) => `je Team ${(messung[m].jeTeam[0] / 1000).toFixed(1)}-${(messung[m].jeTeam.at(-1) / 1000).toFixed(1)} s (Mittel ${(messung[m].mittel / 1000).toFixed(1)} s), alle 25 Teams ${(messung[m].gesamtMs / 1000).toFixed(1)} s`;
  const zeile = `MESSUNG (Epic-Abruf ${LATENZ} ms, Spieler reagiert nach ${ANNAHME} ms, 10 Bots, 25 Squads): Vorab-Freundschaften 100 Spieler ${(vorMs / 1000).toFixed(1)} s (Test-Takt); `
    + `Weg eigen: ${z('eigen')}; Weg beitritt (Anfrage annehmen + befoerdern + ${process.env.LOBBY_NACHKONTROLLE_MS ?? 4000} ms Nachkontrolle): ${z('beitritt')}`;
  console.log(zeile);
  t.diagnostic(zeile);
  // Ziel: ~10 s je Team, wenn vorab befreundet; 25 Teams auf 10 Bots = 3 Runden.
  assert.ok(messung.eigen.mittel < (REAL ? 12_000 : 6_000), `je Team ${messung.eigen.mittel} ms`);
  assert.ok(messung.eigen.gesamtMs < (REAL ? 40_000 : 20_000), `gesamt ${messung.eigen.gesamtMs} ms`);
  assert.ok(messung.beitritt.mittel < (REAL ? 20_000 : 10_000), `beitritt je Team ${messung.beitritt.mittel} ms`);
  assert.ok(messung.beitritt.gesamtMs < (REAL ? 60_000 : 35_000), `beitritt gesamt ${messung.beitritt.gesamtMs} ms`);
});
