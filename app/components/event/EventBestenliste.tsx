'use client';

/*
 * Das Leaderboard einer Event-Seite (Betreiber, 30.11.2026, Vorbild Fortnite Tracker): Rang (Platz 1-3 als Medaille), Flagge des Teams, die Namen
 * untereinander, dann Points / Matches / Wins (ab Tablet auch Elims). Keine Profilbilder. Stil wie das Leaderboard von /globals-solos.
 * Die Suche ("Find player") filtert die Zeilen, der Rang bleibt der echte; lange Listen werden geblaettert.
 */

import { useMemo, useState, type ReactNode } from 'react';
import TeamFlagge from '@/components/TeamFlagge';
import Seitenwahl from './Seitenwahl';

export interface EventSpieler { name: string; land?: string | null }
export interface BestenZeile {
  schluessel: string;
  /** null: (noch) ohne Wertung, z. B. angemeldet, aber ohne Spiel. */
  rang: number | null;
  spieler: EventSpieler[];
  punkte: number | null;
  spiele: number;
  siege: number;
  elims: number;
  /** Rangwechsel gegenueber dem vorigen Spiel (positiv = nach oben). */
  diff?: number | null;
  /** Das eigene Team - hervorgehoben. */
  markiert?: boolean;
  /** Kleine Marken unter den Namen. */
  marken?: ReactNode;
}

const MEDAILLE: Record<number, string> = {
  1: 'bg-gradient-to-b from-amber-300 to-amber-500 text-zinc-950 shadow-[0_0_0_1px_rgba(251,191,36,.5)]',
  2: 'bg-gradient-to-b from-slate-200 to-slate-400 text-zinc-950',
  3: 'bg-gradient-to-b from-orange-300 to-orange-600 text-zinc-950',
};

export function Rang({ rang }: { rang: number | null }) {
  if (rang && MEDAILLE[rang]) {
    return (
      <span className={`inline-flex h-7 min-w-9 items-center justify-center gap-0.5 rounded-md px-1.5 text-sm font-black tabular-nums ${MEDAILLE[rang]}`}>
        <svg viewBox="0 0 20 20" className="h-3 w-3" fill="currentColor" aria-hidden><path d="M3 15h14l1-9-4.5 3.5L10 4 6.5 9.5 2 6z" /></svg>{rang}
      </span>
    );
  }
  return <span className="pl-1 text-sm font-black tabular-nums text-slate-400">{rang ?? '–'}</span>;
}

export const passtSuche = (spieler: EventSpieler[], q: string) => !q || spieler.some((s) => s.name.toLowerCase().includes(q));

export default function EventBestenliste({ zeilen, titel, unter, suche = '', seitenGroesse = 25, leer = 'No results yet.', rechts, ich }: {
  /** Die eigene Zeile (schluessel): steht angeheftet ueber der Liste ("You · #N"), egal auf welcher Seite sie sonst stuende. */
  ich?: string | null;
  zeilen: BestenZeile[];
  titel?: ReactNode;
  unter?: ReactNode;
  suche?: string;
  seitenGroesse?: number;
  leer?: string;
  rechts?: ReactNode;
}) {
  const q = suche.trim().toLowerCase();
  const gefiltert = useMemo(() => zeilen.filter((z) => passtSuche(z.spieler, q)), [zeilen, q]);
  // Neue Suche oder neue Liste: wieder auf Seite 1 (ohne Effekt - die Seite gilt nur fuer genau diese Suche).
  const schluessel = `${q}|${zeilen.length}`;
  const [blatt, setBlatt] = useState({ schluessel, seite: 0 });
  const seite = blatt.schluessel === schluessel ? blatt.seite : 0;
  const setSeite = (n: number) => setBlatt({ schluessel, seite: n });
  const seiten = Math.max(1, Math.ceil(gefiltert.length / seitenGroesse));
  const zeigen = gefiltert.slice(seite * seitenGroesse, (seite + 1) * seitenGroesse);
  const eigene = ich ? zeilen.find((z) => z.schluessel === ich) ?? null : null;
  return (
    <div>
      {(titel || unter || seiten > 1 || rechts) && (
        <div className="flex flex-wrap items-end justify-between gap-3 py-4 sm:px-4">
          <div className="min-w-0">
            {titel && <h2 className="schrift-anzeige text-xl font-extrabold uppercase tracking-tight text-slate-100 sm:text-2xl">{titel}</h2>}
            {unter && <p className="mt-0.5 text-xs font-semibold text-slate-500">{unter}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-3">{rechts}<Seitenwahl seite={seite} seiten={seiten} setSeite={setSeite} /></div>
        </div>
      )}
      {!gefiltert.length ? (
        <p className="px-4 py-10 text-center text-sm text-slate-500">{q ? `Nobody called “${suche.trim()}”.` : leer}</p>
      ) : (
        <table className="w-full table-fixed text-sm">
          <thead className="bg-zinc-950/60 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            <tr>
              <th className="w-14 py-2 pl-3 text-left sm:w-16 sm:pl-4">Rank</th>
              <th className="py-2 pl-1 text-left">Player</th>
              <th className="w-14 px-1 py-2 text-right sm:w-20">Points</th>
              <th className="w-12 px-1 py-2 text-right sm:w-20"><span className="sm:hidden">M</span><span className="hidden sm:inline">Matches</span></th>
              <th className="w-12 py-2 pl-1 pr-3 text-right sm:w-16 sm:pr-1"><span className="sm:hidden">W</span><span className="hidden sm:inline">Wins</span></th>
              <th className="hidden w-16 py-2 pl-1 pr-4 text-right sm:table-cell">Elims</th>
            </tr>
          </thead>
          <tbody>
            {eigene && (
              <tr className="border-b-2 border-sky-500/40 bg-sky-500/[0.12]">
                {/* 5 Spalten auf dem Handy (Elims ist dort ausgeblendet) - ein colSpan ueber 6 machte die feste Tabelle breiter. */}
                <td colSpan={5} className="px-3 pt-2 text-[10px] font-black uppercase tracking-[0.16em] text-sky-300 sm:px-4">You · #{eigene.rang ?? '–'}</td>
                <td className="hidden sm:table-cell" />
              </tr>
            )}
            {(eigene ? [{ ...eigene, schluessel: `ich:${eigene.schluessel}` }, ...zeigen] : zeigen).map((z) => (
              <tr key={z.schluessel} className={`border-t border-zinc-800/70 transition ${z.schluessel.startsWith('ich:') ? 'bg-sky-500/[0.12]' : z.markiert ? 'bg-sky-500/10 shadow-[inset_3px_0_0_rgb(14_165_233)]' : 'hover:bg-white/[0.03]'} ${z.rang === null ? 'opacity-60' : ''}`}>
                <td className="py-3 pl-3 align-middle sm:pl-4">
                  <Rang rang={z.rang} />
                  {z.diff ? <span className={`ml-1 block text-[10px] font-bold tabular-nums sm:inline ${z.diff > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{z.diff > 0 ? `▲${z.diff}` : `▼${-z.diff}`}</span> : null}
                </td>
                <td className="py-3 pl-1 align-middle">
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="shrink-0"><TeamFlagge laender={z.spieler.map((s) => s.land ?? undefined)} groesse={26} /></span>
                    <span className="min-w-0">
                      {z.spieler.map((s, i) => (
                        <span key={`${s.name}-${i}`} className={`block truncate font-semibold leading-6 ${q && s.name.toLowerCase().includes(q) ? 'text-sky-300' : 'text-slate-100'}`}>{s.name}</span>
                      ))}
                      {z.marken && <span className="mt-0.5 flex flex-wrap gap-1">{z.marken}</span>}
                    </span>
                  </span>
                </td>
                <td className="px-1 py-3 text-right align-middle font-extrabold tabular-nums text-slate-100">{z.punkte ?? '–'}</td>
                <td className="px-1 py-3 text-right align-middle tabular-nums text-slate-400">{z.spiele}</td>
                <td className="py-3 pl-1 pr-3 text-right align-middle tabular-nums text-slate-400 sm:pr-1">{z.siege}</td>
                <td className="hidden py-3 pl-1 pr-4 text-right align-middle tabular-nums text-slate-400 sm:table-cell">{z.elims}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {seiten > 1 && <div className="border-t border-zinc-800 py-3 sm:px-4"><Seitenwahl seite={seite} seiten={seiten} setSeite={setSeite} /></div>}
    </div>
  );
}
