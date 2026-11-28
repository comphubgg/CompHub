// Studiofotos der Orgs als Profilbilder eintragen (Betreiber, 28.11.2026).
//
// "Ich will, dass meine Profilbilder merklich ein Bild sind ... die offiziellen Fotos der Teams, ohne Hintergrund, damit es clean reinpasst.
// Fuer die Postbilder nimmst du die alten Bilder (vor Ort auf der LAN), ausser ich waehle Fotografenbilder."
//
// Was das Skript tut, je Eintrag in tools/studio-fotos/liste.json (Konto-Id, Name, Org, Quelle, Datei):
//   - das freigestellte Foto (WebP mit Transparenz, Ausschnitt wie geschickt) in den Objektspeicher legen: spielerfotos/<name>-<id8>-<zeit>.webp
//   - in spielerbilder.json: das bisherige Profilbild wird zum Post-Foto (postDatei - nur, wenn noch keins gesetzt ist; ein zweiter Lauf
//     ueberschreibt das LAN-Foto also nie mit einem Studiofoto), das neue Foto wird das Profilbild (datei), dazu studio = { org, quelle }
//   - Konten ohne Eintrag bekommen einen neuen (dann gibt es kein altes Foto fuer Posts - die nehmen das Studiofoto)
//
// Geschrieben wird ueber lib/ablage (speicher.schreib, aendereJson) - dieselben Wege wie das Hochladen im Admin.
// Freigestellt wurde vorher mit rembg (isnet-general-use), der Ausschnitt ist der des Originals.
//
// Aufruf:  node scripts/spielerbilder-studio.mjs [--probe] [--nur sky,twi]      --probe zeigt nur, was geschaehe

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { createJiti } from 'jiti';

const PROJEKT = path.resolve(import.meta.dirname, '..');
for (const z of (() => { try { return fs.readFileSync(path.join(PROJEKT, '.env.local'), 'utf8').split('\n'); } catch { return []; } })()) {
  const m = z.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^"|"$/g, '');
}
const jiti = createJiti(import.meta.url, { alias: { '@': PROJEKT }, interopDefault: true });
const { speicher, aendereJson, liesJson } = await jiti.import(path.join(PROJEKT, 'lib/ablage.ts'));

const PROBE = process.argv.includes('--probe');
// --nur sky,twi: nur diese Namen (z. B. ein nachgebessertes Foto), sonst alle.
const NUR = new Set(String(process.argv[process.argv.indexOf('--nur') + 1] ?? '').split(',').map((x) => x.trim().toLowerCase()).filter((x) => process.argv.includes('--nur') && x));
const ORDNER = path.join(PROJEKT, 'tools/studio-fotos');
const liste = JSON.parse(fs.readFileSync(path.join(ORDNER, 'liste.json'), 'utf8'));
const kurz = (n) => String(n).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'spieler';

const vorher = await liesJson('spielerbilder.json', []);
console.log(`spielerbilder.json: ${vorher.length} Eintraege, ${liste.length} Studiofotos`);

const neu = [];
for (const e of liste) {
  if (NUR.size && !NUR.has(e.name.toLowerCase())) continue;
  if (!/^[0-9a-f]{32}$/.test(e.epicId)) { console.log(`  uebersprungen ${e.name}: keine Konto-Id`); continue; }
  // "zurueck": true - das Studiofoto wieder abnehmen, das alte Foto (postDatei) wird wieder Profilbild (Betreiber 28.11.2026: zu unscharf).
  if (e.zurueck) { console.log(`  ${e.name.padEnd(12)} ${e.epicId.slice(0, 8)}  zurueck zum alten Foto`); neu.push({ ...e }); continue; }
  const bild = fs.readFileSync(path.join(ORDNER, e.datei));
  const datei = `${kurz(e.name)}-${e.epicId.slice(0, 8)}-${Date.now().toString(36)}.webp`;
  const alt = vorher.find((b) => b.epicId === e.epicId);
  console.log(`  ${e.name.padEnd(12)} ${e.epicId.slice(0, 8)}  ${alt?.datei ?? '(kein Foto)'}  ->  ${datei}${alt?.postDatei ? `  (Post-Foto bleibt ${alt.postDatei})` : alt?.datei ? '  (altes wird Post-Foto)' : ''}`);
  if (!PROBE) await speicher.schreib(`spielerfotos/${datei}`, bild);
  neu.push({ ...e, neueDatei: datei });
  await new Promise((r) => setTimeout(r, 5)); // eindeutige Zeitstempel
}

if (PROBE) { console.log('--probe: nichts geschrieben'); process.exit(0); }

await aendereJson('spielerbilder.json', [], (bilder) => {
  for (const e of neu) {
    const da = bilder.find((b) => b.epicId === e.epicId);
    if (e.zurueck) {
      if (da?.studio && da.postDatei) { da.datei = da.postDatei; delete da.postDatei; delete da.studio; }
      continue;
    }
    const studio = { org: e.org, quelle: e.quelle, seit: new Date().toISOString().slice(0, 10) };
    if (da) {
      if (!da.postDatei && da.datei && !da.studio) da.postDatei = da.datei;
      da.datei = e.neueDatei; da.echtesFoto = true; da.studio = studio;
    } else {
      bilder.push({ datei: e.neueDatei, epicId: e.epicId, name: e.name, echtesFoto: true, studio });
    }
  }
  return bilder;
});
console.log(`fertig: ${neu.length} Profilbilder gesetzt`);
