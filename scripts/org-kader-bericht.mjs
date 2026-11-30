/*
 * Der Text fuer #admin-log nach dem Kader-Abgleich (.github/workflows/org-kader.yml): die Aenderungen, dann "Needs a look",
 * dann die nicht gelesenen Seiten - so gekuerzt, dass alles in eine Discord-Nachricht passt (scripts/discord-update.mjs
 * schneidet bei 4000 Zeichen ab; die Hinweise sollen dabei nicht hinten wegfallen).
 *
 *   node scripts/org-kader-bericht.mjs data   liest .kader-aenderungen.json, .kader-pruefen.json, .kader-doppelte.txt
 */
import fs from 'node:fs';
import path from 'node:path';

const ordner = process.argv[2] || 'data';
const lies = (n, sonst) => { try { return fs.readFileSync(path.join(ordner, n), 'utf8'); } catch { return sonst; } };
const aenderungen = JSON.parse(lies('.kader-aenderungen.json', '[]'));
const { pruefen = [], uebersprungen = [] } = JSON.parse(lies('.kader-pruefen.json', '{}'));
const doppelte = lies('.kader-doppelte.txt', '').split('\n').filter((z) => z.startsWith('- ')).map((z) => z.slice(2));
const hinweise = [...new Set([...pruefen, ...doppelte])];

/** Zeilen bis zur Grenze, der Rest als "... and N more". */
function teil(titel, zeilen, grenze) {
  if (!zeilen.length) return [];
  const raus = titel ? [titel] : [];
  let laenge = titel.length;
  for (let i = 0; i < zeilen.length; i++) {
    if (laenge + zeilen[i].length + 1 > grenze) { raus.push(`... and ${zeilen.length - i} more`); break; }
    raus.push(zeilen[i]);
    laenge += zeilen[i].length + 1;
  }
  return raus;
}
const platzHinweise = hinweise.length ? 1100 : 0;
const platzUebersprungen = uebersprungen.length ? 500 : 0;
console.log([
  ...teil('', aenderungen, 3900 - platzHinweise - platzUebersprungen),
  ...teil('**Needs a look:**', hinweise, platzHinweise),
  ...teil('**Not checked (page could not be read):**', uebersprungen, platzUebersprungen),
].join('\n').trim());
