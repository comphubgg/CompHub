/*
 * Steht jemand bei mehr als einer Org im aktuellen Kader? Gleiches Epic-Konto oder gleiche Liquipedia-Seite unter "spieler"
 * (Content Creator ausgenommen). Nach jedem Kader-Abgleich (.github/workflows/org-kader.yml); jeder Treffer geht als
 * "needs a look" nach #admin-log.
 *
 *   node scripts/org-kader-doppelte.mjs [data/orgs.json]     Ausgabe: je Treffer eine Zeile "- ...", Rueckgabe 1 bei Treffern
 */
import fs from 'node:fs';
import { doppelteImKader } from '../lib/liquipediaKader.mjs';

const datei = process.argv[2] || 'data/orgs.json';
const roh = JSON.parse(fs.readFileSync(datei, 'utf8'));
const orgs = Array.isArray(roh) ? roh : roh.orgs ?? [];
const d = doppelteImKader(orgs);
const spieler = orgs.reduce((n, o) => n + (o.spieler ?? []).length, 0);
console.log(`${orgs.length} Orgs, ${spieler} Eintraege im aktuellen Kader: ${d.length} doppelt (gleiches Epic-Konto oder gleiche Liquipedia-Seite)`);
for (const x of d) console.log(`- **${x.name}** is in the current roster of ${x.orgs.join(' and ')} (same ${x.ueber}) - please check`);
process.exitCode = d.length ? 1 : 0;
