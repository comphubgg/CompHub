// node --test scripts/test/awardsZaehlung.test.mjs
// Awards: Zaehlen, Ausschluss, Pruefhinweise - und dass Waehler-Kennungen und Anschluesse nie in oeffentliche Antworten gelangen.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { auszaehlen, meineStimmen, siegerVon, waehlerAnalyse } from '../../lib/awardsZaehlung.mjs';

const WURZEL = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const tage = {
  '2026-12-01': {
    'player-of-the-year': { 'k:anna': 'vico', 'e:0123456789abcdef0123456789abcdef': 'shxrk', 'k:bot1': 'shxrk' },
    _zeit: { 'player-of-the-year': { 'k:anna': 1_796_100_000_000, 'k:bot1': 1_796_100_100_000 } },
  },
  '2026-12-02': { 'player-of-the-year': { 'k:anna': 'vico', 'k:bot1': 'shxrk', 'k:bot2': 'shxrk' } },
};
const kennungen = ['k:anna', 'e:0123456789abcdef0123456789abcdef', 'k:bot1', 'k:bot2', '0123456789abcdef'];

test('auszaehlen: nur Zahlen, "_zeit" ist keine Kategorie, keine Kennung im Ergebnis', () => {
  const z = auszaehlen(tage);
  assert.deepEqual(z.gesamt['player-of-the-year'], { vico: 2, shxrk: 4 });
  assert.equal(z.gesamt._zeit, undefined);
  assert.equal(z.stimmen, 6);
  assert.equal(z.waehler, 4);
  const text = JSON.stringify(z);
  for (const k of kennungen) assert.ok(!text.includes(k), `Kennung ${k} im Zaehlergebnis`);
});

test('Ausschluss: ausgeschlossene Waehler zaehlen nicht - auch nicht beim Sieger', () => {
  const kat = { sieger: null, nominierte: [{ id: 'vico' }, { id: 'shxrk' }] };
  assert.equal(siegerVon(kat, auszaehlen(tage).gesamt['player-of-the-year']), 'shxrk');
  const z = auszaehlen(tage, new Set(['k:bot1', 'k:bot2']));
  assert.deepEqual(z.gesamt['player-of-the-year'], { vico: 2, shxrk: 1 });
  assert.equal(z.ausgeschlosseneStimmen, 3);
  assert.equal(siegerVon(kat, z.gesamt['player-of-the-year']), 'vico');
  // Von Hand gesetzter Sieger geht vor, Entwuerfe gewinnen nie.
  assert.equal(siegerVon({ sieger: 'shxrk', nominierte: kat.nominierte }, z.gesamt['player-of-the-year']), 'shxrk');
  assert.equal(siegerVon({ sieger: null, nominierte: [{ id: 'vico', entwurf: true }, { id: 'shxrk' }] }, { vico: 9, shxrk: 1 }), 'shxrk');
});

test('auszaehlen: dieselbe Person vor und nach dem Neuanlegen des Kontos zaehlt je Tag und Kategorie nur einmal (die fruehere Stimme)', () => {
  const t = {
    '2026-11-30': {
      'player-of-the-year': { 'k:neu': 'focus', 'k:alt': 'vico', 'k:anna': 'vico' },
      'duo-of-the-year': { 'k:neu': 'x' },
      _zeit: { 'player-of-the-year': { 'k:alt': 1_000, 'k:neu': 2_000, 'k:anna': 1_500 } },
    },
    '2026-12-01': { 'player-of-the-year': { 'k:neu': 'focus' } },
  };
  const gleich = new Map([['k:alt', 'k:neu']]);
  const z = auszaehlen(t, new Set(), gleich);
  assert.deepEqual(z.gesamt['player-of-the-year'], { vico: 2, focus: 1 }, 'die fruehere Stimme (vico) gilt, die zweite nicht; am naechsten Tag wieder eine');
  assert.deepEqual(z.gesamt['duo-of-the-year'], { x: 1 });
  assert.equal(z.doppelteStimmen, 1);
  assert.equal(z.waehler, 2);
  // Ohne Zuordnung wie bisher: alle Stimmen zaehlen.
  assert.deepEqual(auszaehlen(t).gesamt['player-of-the-year'], { focus: 2, vico: 2 });
});

test('meineStimmen: nur die eigenen, nie "_zeit" oder fremde', () => {
  assert.deepEqual(meineStimmen(tage['2026-12-01'], 'k:anna'), { 'player-of-the-year': 'vico' });
  assert.deepEqual(meineStimmen(tage['2026-12-01'], 'k:niemand'), {});
  assert.ok(!JSON.stringify(meineStimmen(tage['2026-12-01'], 'k:anna')).includes('bot1'));
});

test('waehlerAnalyse: Wellen, neue Einzelstimmen, Anschlussgruppen ohne Adressen', () => {
  const konten = new Map([
    ['k:anna', { name: 'Anna', angelegt: '2026-10-01T10:00:00Z', anschluesse: ['1.1.1.1'] }],
    ['k:bot1', { name: 'b1', angelegt: '2026-12-01T09:00:00Z', anschluesse: ['9.9.9.9'] }],
    ['k:bot2', { name: 'b2', angelegt: '2026-12-01T09:04:00Z', anschluesse: ['9.9.9.9', '8.8.8.8'] }],
    ['e:0123456789abcdef0123456789abcdef', { name: 'e', angelegt: '2026-12-01T09:08:00Z', anschluesse: ['8.8.8.8'] }],
  ]);
  const a = waehlerAnalyse(tage, konten, { heute: '2026-12-02', tagVon: (ms) => new Date(ms).toISOString().slice(0, 10) });
  const von = (w) => a.find((x) => x.waehler === w);
  for (const w of ['k:bot1', 'k:bot2', 'e:0123456789abcdef0123456789abcdef']) assert.ok(von(w).hinweise.some((h) => h.art === 'welle'), `Welle fuer ${w}`);
  assert.ok(!von('k:anna').hinweise.length);
  assert.equal(von('k:bot1').gruppe, von('e:0123456789abcdef0123456789abcdef').gruppe);
  assert.equal(von('k:bot1').gruppeGroesse, 3);
  assert.equal(von('k:anna').gruppe, null);
  assert.equal(von('k:bot1').letzteStimme, 1_796_100_100_000);
  const text = JSON.stringify(a);
  for (const ip of ['1.1.1.1', '9.9.9.9', '8.8.8.8']) assert.ok(!text.includes(ip), `Anschluss ${ip} in der Ausgabe`);
});

test('Oeffentliche Wege: keine Waehlerliste, keine Kennungen; die Waehler-Schnittstelle nur fuer den Admin', () => {
  const lies = (p) => fs.readFileSync(path.join(WURZEL, p), 'utf8');
  const oeffentlich = ['app/api/awards/stimme/route.ts', 'app/api/awards/status/route.ts', 'app/api/awards/bild/route.tsx', 'app/awards/page.tsx',
    'app/awards/[kategorie]/page.tsx', 'app/awards/[kategorie]/[nominierter]/page.tsx', 'app/awards/fotos.ts', 'app/api/awards/zugang/route.ts'];
  for (const p of oeffentlich) {
    const s = lies(p);
    assert.ok(!/waehlerAnalyse|kontenFuerAwards|liesAlleStimmen|liesAusschluss/.test(s), `${p} greift auf Waehlerdaten zu`);
  }
  // /api/awards/stimme gibt nur meineStimmen zurueck (die eigenen) - nie die ganze Tagesdatei.
  assert.match(lies('app/api/awards/stimme/route.ts'), /const t = await liesTag\(tag\);[^]*meineStimmen\(t, id\)/);
  const w = lies('app/api/awards/waehler/route.ts');
  assert.match(w, /export async function GET\(\) \{\s*if \(!await istAdminAnfrage\(\)\) return weg\(\);/);
  assert.match(w, /export async function POST\(request: Request\) \{\s*if \(!await istAdminAnfrage\(\)\) return weg\(\);/);
  assert.match(w, /status: 404/);
  assert.match(w, /no-store/);
  assert.ok(!/anschluesse:/.test(w.slice(w.indexOf('const zeilen'))), 'Anschluesse in der Ausgabe der Waehlerliste');
  const admin = lies('app/api/awards/route.ts');
  assert.match(admin, /export async function GET\(\) \{\s*if \(!await istAdminAnfrage\(\)\) return weg\(\);/);
});
