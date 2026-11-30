'use client';

/*
 * Die Statistik einer Event-Seite als Kacheln (Betreiber, 30.11.2026: "Boxen wie bei Osirion und wie auf unserer Statistik-Seite" - je Kennzahl
 * eine Kachel mit den Besten). Kein eigenes Aussehen: derselbe Baustein wie die Player Stats der Cups (app/components/StatKacheln, Aufbau "vorbild"),
 * nur mit den Kennzahlen, die eine Session aus den Replays hat. Kennzahlen ohne Werte (z. B. nur von Hand eingetragene Spiele) fallen weg.
 * Gemeinsam fuer die Creator-Sessions (app/c) und den Cup-Tag (/cup, app/cup/tag).
 */

import { useMemo } from 'react';
import StatKacheln, { type KachelListe, type KachelSpieler } from '@/app/components/StatKacheln';

export interface EventStatSpieler {
  schluessel: string;
  name: string;
  land?: string | null;
  spiele: number;
  elims: number;
  siege: number;
  /** Durchschnittsplatz (null: kein Platz bekannt). */
  schnitt: number | null;
  schaden?: number | null;
  genommen?: number | null;
  treffer?: number | null;
  krit?: number | null;
  sturmSek?: number | null;
  strecke?: number | null;
}

/** Die Kacheln - Reihenfolge wie Osirion: die wichtigsten zuerst. */
export const EVENT_KACHELN: KachelListe[] = [
  { feld: 'elims', titel: 'Most Eliminations' },
  { feld: 'schaden', titel: 'Most Damage' },
  { feld: 'genommen', titel: 'Most Damage Taken' },
  { feld: 'schnitt', titel: 'Best Avg Placement', kleinBesser: true, nachkomma: 1 },
  { feld: 'siege', titel: 'Most Wins' },
  { feld: 'quote', titel: 'Best Damage Ratio', nachkomma: 2 },
  { feld: 'treffer', titel: 'Most Hits' },
  { feld: 'krit', titel: 'Most Headshots' },
  { feld: 'sturmSek', titel: 'Most Time in Storm', format: 'zeit' },
  { feld: 'strecke', titel: 'Longest Distance on Foot', format: 'km' },
];

export default function EventStatistik({ spieler, aufKlick }: { spieler: EventStatSpieler[]; aufKlick?: (schluessel: string) => void }) {
  const kacheln = useMemo<KachelSpieler[]>(() => spieler.map((s) => ({
    epicId: s.schluessel, name: s.name, land: s.land ?? null,
    elims: s.elims, siege: s.siege, schnitt: s.schnitt ?? 0,
    schaden: s.schaden ?? 0, genommen: s.genommen ?? 0, treffer: s.treffer ?? 0, krit: s.krit ?? 0, sturmSek: s.sturmSek ?? 0, strecke: s.strecke ?? 0,
    quote: s.schaden && s.genommen ? s.schaden / s.genommen : 0,
  })), [spieler]);
  if (!spieler.length) return <p className="px-4 py-10 text-center text-sm text-slate-500">No games yet - statistics fill after game 1.</p>;
  return <StatKacheln spieler={kacheln} listen={EVENT_KACHELN} vorbild anzahl={10} aufKlick={aufKlick ? (s) => aufKlick(s.epicId) : undefined} />;
}
