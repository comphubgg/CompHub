// Den Weltausschnitt der Battle-Royale-Karte einer Saison messen (lib/zonenKarte BR_RAHMEN) - an den Truhen echter Replays.
//
//   node scripts/karte-eichen.mjs 44                      -> Replays von S44 bei thecomphub.com, Bild /bilder/karte-s44.png
//   node scripts/karte-eichen.mjs 44 --bild karte.png     -> eigenes Bild (z. B. Epics Karte von heute)
//   node scripts/karte-eichen.mjs 44 --basis http://127.0.0.1:3100 --games 4 --start -142800,-146000,301500
//
// So wurde S42 und S43 von Hand geeicht (16.11.2026): die Truhen eines Matches stehen in Gebaeuden, muessen also auf Land liegen. Gesucht wird
// der Ausschnitt (x0, y0, Spanne), bei dem die meisten Truhen auf Land fallen - erst grob um den zuletzt gemessenen Rahmen, dann fein.
// Ausgabe: der beste Rahmen samt Anteil auf Land, zum Vergleich der jetzige. Erst ab etwa 97 % und mehreren Games eintragen.
import sharp from 'sharp';

const args = process.argv.slice(2);
const saison = Number(args[0]);
if (!Number.isFinite(saison)) { console.error('Aufruf: node scripts/karte-eichen.mjs <Saison> [--bild datei.png] [--basis URL] [--games N]'); process.exit(1); }
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const basis = opt('basis', 'https://thecomphub.com');
const games = Number(opt('games', '3'));
const bildDatei = opt('bild', null);
// Startpunkt der Suche: der zuletzt gemessene Rahmen (S43), oder --start x0,y0,spanne.
const [sx, sy, ss] = String(opt('start', '-142800,-146000,301500')).split(',').map(Number);
const START = { x0: sx, y0: sy, spanne: ss };

const json = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(120_000) }); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json(); };

const liste = await json(`${basis}/api/replay`);
const tage = (Array.isArray(liste) ? liste : liste.tage ?? []).filter((t) => t.season === `S${saison}`);
const kandidaten = tage.flatMap((t) => t.matches ?? []).filter((m) => m.mitTruhen);
if (!kandidaten.length) { console.error(`Keine Replays mit Truhen fuer S${saison} gefunden.`); process.exit(2); }
const truhen = [];
let gelesen = 0;
for (const m of kandidaten) {
  if (gelesen >= games) break;
  try {
    const d = await json(`${basis}/api/replay?match=${m.id}`);
    if (/^Athena_Empty/i.test(d.karte ?? '')) continue; // Reload-Insel
    const t = (d.truhen ?? []).filter((p) => Number.isFinite(p[1]) && Number.isFinite(p[2]));
    if (t.length < 200) continue;
    truhen.push(...t.map((p) => [p[1], p[2]]));
    gelesen++;
    console.log(`${m.windowId} Game ${m.nr}: ${t.length} Truhen (${d.karte})`);
  } catch (e) { console.log(`${m.id}: ${e.message}`); }
}
if (!truhen.length) { console.error('Keine Truhen gelesen.'); process.exit(2); }

const roh = bildDatei ? await import('fs').then((fs) => fs.readFileSync(bildDatei)) : Buffer.from(await (await fetch(`${basis}/bilder/karte-s${saison}.png`)).arrayBuffer());
const N = 1024;
const { data, info } = await sharp(roh).resize(N, N, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const land = new Uint8Array(N * N);
for (let i = 0; i < N * N; i++) {
  const r = data[i * info.channels], g = data[i * info.channels + 1], b = data[i * info.channels + 2];
  // Wasser: deutlich blauer als rot und mindestens so blau wie gruen (wie app/bilder karte-nah).
  land[i] = b > r + 25 && b > g - 10 ? 0 : 1;
}
const anteil = (k) => {
  let ja = 0;
  for (const [x, y] of truhen) {
    const px = Math.floor(((x - k.x0) / k.spanne) * N), py = Math.floor(((y - k.y0) / k.spanne) * N);
    if (px >= 0 && py >= 0 && px < N && py < N && land[py * N + px]) ja++;
  }
  return ja / truhen.length;
};

// Die Spanne nur wenig veraendern (hoechstens etwa 4 %): mit freier Spanne "gewinnt" ein zu grosser Rahmen, der alle Truhen in die Inselmitte
// draengt (S42-Versuch 5.12.2026: 343.000 statt 300.500, kaum mehr Land, sichtbar falsch). Verschoben wird frei bis 24.000.
let best = { ...START, a: anteil(START) };
for (const [schritt, breite, spanneBreite] of [[2000, 24_000, 12_000], [500, 3000, 3000], [100, 600, 600]]) {
  const mitte = { ...best };
  for (let s = mitte.spanne - spanneBreite; s <= mitte.spanne + spanneBreite; s += schritt) {
    if (Math.abs(s - START.spanne) > START.spanne * 0.04) continue;
    for (let x0 = mitte.x0 - breite; x0 <= mitte.x0 + breite; x0 += schritt) {
      for (let y0 = mitte.y0 - breite; y0 <= mitte.y0 + breite; y0 += schritt) {
        const k = { x0, y0, spanne: s };
        const a = anteil(k);
        if (a > best.a) best = { ...k, a };
      }
    }
  }
}
// Zum Ansehen: die Truhen auf dem Bild - rot mit dem bisherigen Rahmen, gruen mit dem gemessenen.
const meta = await sharp(roh).metadata();
const B = meta.width ?? 2048;
const punkte = (k, farbe) => truhen.slice(0, 4000).map(([x, y]) => `<circle cx="${(((x - k.x0) / k.spanne) * B).toFixed(1)}" cy="${(((y - k.y0) / k.spanne) * B).toFixed(1)}" r="3" fill="${farbe}"/>`).join('');
const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${B}" height="${B}">${punkte(START, '#ff2020')}${punkte(best, '#20ff40')}</svg>`);
const ansicht = `karte-eichen-s${saison}.png`;
await sharp(roh).resize(B, B).composite([{ input: svg }]).png().toFile(ansicht);
const pz = (a) => `${(a * 100).toFixed(1)} %`;
console.log(`\n${truhen.length} Truhen aus ${gelesen} Games`);
console.log(`bisher  (x0 ${START.x0}, y0 ${START.y0}, Spanne ${START.spanne}): ${pz(anteil(START))} auf Land`);
console.log(`-135.000..+135.000: ${pz(anteil({ x0: -135_000, y0: -135_000, spanne: 270_000 }))} auf Land`);
console.log(`gemessen: ${pz(best.a)} auf Land`);
console.log(`Ansicht (rot bisher, gruen gemessen): ${ansicht} - erst eintragen, wenn die gruenen Punkte sichtbar in Gebaeuden liegen.`);
console.log(`\nlib/zonenKarte BR_RAHMEN:\n  ${saison}: { x0: ${Math.round(best.x0)}, y0: ${Math.round(best.y0)}, spanne: ${Math.round(best.spanne)} },`);
