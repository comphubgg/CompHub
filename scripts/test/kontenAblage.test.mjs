// node --test scripts/test/kontenAblage.test.mjs
// Konten im GitHub-Archiv (lib/konten, lib/ablageGitDaten) gegen einen nachgebauten GitHub-Dienst: am 30.11.2026 verschwanden frisch angelegte
// Konten, weil ein Server mit veraltetem Stand (CDN) bei der naechsten Anmeldung ein zweites Konto anlegte und die alte Liste ueber die neue schrieb.
// Geprueft: kein Konto geht mehr verloren, gleichzeitige Aenderungen bleiben beide, und Loeschen + Neuanlegen gibt keine zweite Stimme am selben Tag.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

const HIER = path.dirname(new URL(import.meta.url).pathname);
const blob = (b) => crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');

/** Der nachgebaute Dienst: Inhalte-Schnittstelle (GET/PUT mit sha-Pruefung), Zweigkopf, Commits je Datei und ein CDN, das auf einem alten Stand stehen bleibt. */
function dienst() {
  const commits = [{ id: 'c0', zeit: Date.now(), dateien: new Map() }];
  const kopf = () => commits[commits.length - 1];
  let cdn = null;
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    let body = ''; for await (const t of req) body += t;
    const send = (code, obj, roh) => { res.writeHead(code); res.end(roh ?? JSON.stringify(obj)); };
    let m;
    if ((m = u.pathname.match(/^\/raw\/[^/]+\/[^/]+\/main\/(.+)$/))) {
      const b = (cdn ?? kopf()).dateien.get(decodeURIComponent(m[1]));
      return b ? send(200, null, b) : send(404, {});
    }
    if (/\/git\/ref\/heads\/main$/.test(u.pathname)) return send(200, { object: { sha: kopf().id } });
    if (/\/commits$/.test(u.pathname)) {
      const p = u.searchParams.get('path'); const l = [];
      for (let i = 1; i < commits.length; i++) { const a = commits[i - 1].dateien.get(p); const b = commits[i].dateien.get(p); if (b && (!a || !a.equals(b))) l.push(commits[i]); }
      return send(200, Number(u.searchParams.get('page') ?? 1) > 1 ? [] : l.reverse().map((c) => ({ sha: c.id, commit: { committer: { date: new Date(c.zeit).toISOString() } } })));
    }
    if ((m = u.pathname.match(/\/contents\/(.+)$/))) {
      const p = decodeURIComponent(m[1]);
      if (req.method === 'GET') {
        const ref = u.searchParams.get('ref');
        const b = (ref && ref !== 'main' ? commits.find((c) => c.id === ref) : kopf())?.dateien.get(p);
        if (!b) return send(404, {});
        return (req.headers.accept ?? '').includes('raw') ? send(200, null, b) : send(200, { sha: blob(b) });
      }
      const j = JSON.parse(body); const b = Buffer.from(j.content, 'base64'); const alt = kopf().dateien.get(p);
      if ((alt ? blob(alt) : undefined) !== j.sha) return send(409, { message: 'sha' });
      const neu = { id: `c${commits.length}`, zeit: Date.now(), dateien: new Map(kopf().dateien) }; neu.dateien.set(p, b); commits.push(neu);
      return send(200, { content: { sha: blob(b) }, commit: { committer: { date: new Date().toISOString() } } });
    }
    send(404, {});
  });
  return {
    server, kopf,
    konten: () => JSON.parse(kopf().dateien.get('konten.json').toString('utf8')),
    datei: (n) => { const b = kopf().dateien.get(n); return b ? JSON.parse(b.toString('utf8')) : null; },
    cdnAnhalten: () => { cdn = kopf(); },
    setze: (n, wert) => { const neu = { id: `c${commits.length}`, zeit: Date.now(), dateien: new Map(kopf().dateien) }; neu.dateien.set(n, Buffer.from(JSON.stringify(wert, null, 1))); commits.push(neu); },
  };
}

async function mitDienst(fn) {
  const d = dienst();
  await new Promise((r) => d.server.listen(0, '127.0.0.1', r));
  const port = d.server.address().port;
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'konten-test-'));
  let n = 0;
  /** Ein frischer Server-Prozess (eigener Zwischenspeicher, wie nach einem Neustart). */
  const prozess = (schritte) => new Promise((fertig, fehler) => {
    execFile(process.execPath, [path.join(HIER, 'konten-prozess.mjs'), JSON.stringify(schritte)], {
      env: { ...process.env, DATEN_TOKEN: 'test', DATEN_REPO: 'x/y', DATEN_API: `http://127.0.0.1:${port}`, DATEN_RAW: `http://127.0.0.1:${port}/raw`,
        AUTH_COOKIE_SECRET: 'test-geheimnis', ABLAGE_ZWISCHEN: path.join(ordner, String(n++)), COMPHUB_ABLAGE: '', COMPHUB_NUR_LESEN: '' },
      timeout: 60_000,
    }, (e, stdout, stderr) => (e ? fehler(new Error(`${e.message}\n${stderr}`)) : fertig(JSON.parse(stdout.trim().split('\n').pop()))));
  });
  try {
    d.setze('konten.json', [{ id: 'admin-1', email: 'admin@test.invalid', name: 'Admin', bestaetigt: true, rolle: 'admin', angelegt: '2026-11-01T00:00:00.000Z' }]);
    await fn(d, prozess);
  } finally {
    d.server.close();
    fs.rmSync(ordner, { recursive: true, force: true });
  }
}

const GOOGLE = { art: 'google', gid: 'g-1', email: 'spieler@test.invalid', name: 'Spieler' };

test('Ein Server mit veraltetem Stand legt kein zweites Konto an und loescht das erste nicht', () => mitDienst(async (d, prozess) => {
  d.cdnAnhalten(); // das CDN liefert ab hier den Stand ohne das neue Konto (wie bis zu fuenf Minuten alt)
  const a = await prozess([{ ...GOOGLE, als: 'a' }, { art: 'passwort', wer: 'a' }]);
  assert.ok(a.a);
  assert.deepEqual(a.passwort, { ok: true });
  const b = await prozess([{ ...GOOGLE, als: 'b' }]); // frisch gestartet: kennt das Konto aus dem CDN nicht
  assert.equal(b.b, a.a, 'dieselbe Person muss im selben Konto landen');
  const konten = d.konten();
  assert.equal(konten.length, 2);
  const k = konten.find((x) => x.id === a.a);
  assert.ok(k?.passwort, 'Passwort darf nicht verloren gehen');
}));

test('Zwei gleichzeitige Aenderungen im selben Server bleiben beide erhalten', () => mitDienst(async (d, prozess) => {
  const r = await prozess([{ ...GOOGLE, als: 'a' }, { art: 'gleichzeitig', wer: 'a' }]);
  const konten = d.konten();
  assert.deepEqual(konten.find((x) => x.id === r.a)?.socials, { x: 'abc' });
  assert.ok(konten.some((x) => x.email === 'zwei@test.invalid'));
}));

test('Loeschen und neu anmelden: keine zweite Stimme am selben Tag in derselben Kategorie, andere Kategorien gehen', () => mitDienst(async (d, prozess) => {
  const tag = '2026-12-01';
  const r = await prozess([
    { ...GOOGLE, als: 'a' },
    { art: 'stimme', wer: 'a', tag, kat: 'player-of-the-year', nom: 'vico' },
    { art: 'loeschen', wer: 'a' },
    { ...GOOGLE, als: 'b' },
    { art: 'stimme', wer: 'b', tag, kat: 'player-of-the-year', nom: 'focus' },
    { art: 'stimme', wer: 'b', tag, kat: 'duo-of-the-year', nom: 'x' },
  ]);
  assert.equal(r['a:player-of-the-year'], 'ok');
  assert.equal(r.geloescht, true);
  assert.notEqual(r.b, r.a);
  assert.deepEqual(r[`frueher:b`], [`k:${r.a}`]);
  assert.equal(r['b:player-of-the-year'], 'schon');
  assert.equal(r['b:duo-of-the-year'], 'ok');
  const stimmen = d.datei(`awards-2026-stimmen/${tag}.json`);
  assert.deepEqual(stimmen['player-of-the-year'], { [`k:${r.a}`]: 'vico' }, 'die erste Stimme bleibt und zaehlt');
  // Der Grabstein: Id, Zeit, Art, Merkmale - keine Adresse, kein Name, kein Zugang im Klartext.
  const graeber = d.datei('konten-geloescht.json');
  assert.equal(graeber.length, 1);
  assert.equal(graeber[0].id, r.a);
  assert.equal(graeber[0].art, 'selbst');
  const text = JSON.stringify(graeber);
  for (const geheim of ['spieler@test.invalid', 'Spieler', 'g-1']) assert.ok(!text.includes(geheim), `${geheim} im Grabstein`);
}));
