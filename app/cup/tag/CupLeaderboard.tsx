'use client';

/*
 * Das Leaderboard des Cup-Tags (Admin-Vorschau und spaeter /cup). Gerechnet mit lib/creatorWertung bestenliste - dieselbe Rechnung wie die Creator-
 * Sessions (Punkte je Platz + je Elim, Gleichstand wie Epic). Mit Wahl "nach Spiel 1 … n", damit man sieht, wie es sich aufbaut.
 *
 * Preise wie in den Cup-Regeln (app/cup/page.tsx): jeder Victory Royale $20 (im Team geteilt) + lebenslang VIP, Top 10 je 3 Monate VIP.
 */

import { useMemo, useState } from 'react';
import { bestenliste } from '@/lib/creatorWertung.mjs';
import type { CupTagSpiel } from './typen';
import { teamName } from './stil';

interface Zeile {
  schluessel: string; rang: number; punkte: number; platzPunkte: number; elimPunkte: number; elims: number; siege: number;
  schaden: number | null; schnittPlatz: number | null;
  spieler: Array<{ epicId: string | null; name: string; elims: number; schaden: number }>;
  spiele: Array<{ nr: number; platz: number | null; elims: number; punkte: number }>;
}

export const rechne = (spiele: CupTagSpiel[], wertung: { platz: number[]; elim: number }) => bestenliste(spiele, wertung) as Zeile[];

export default function CupLeaderboard({ spiele, wertung, solo, notiz }: {
  spiele: CupTagSpiel[];
  wertung: { platz: number[]; elim: number };
  solo: boolean;
  /** Kleiner Hinweis unter der Tabelle (z. B. woher die Wertung stammt). */
  notiz?: string;
}) {
  const nummern = useMemo(() => spiele.map((s) => s.nr).sort((a, b) => a - b), [spiele]);
  const letzte = nummern[nummern.length - 1] ?? 0;
  const [bis, setBis] = useState(letzte);
  const [alle, setAlle] = useState(false);
  const stand = bis || letzte;
  const zeilen = useMemo(() => rechne(spiele.filter((s) => s.nr <= stand), wertung), [spiele, stand, wertung]);
  const vorher = useMemo(() => {
    const vor = nummern.filter((n) => n < stand);
    if (!vor.length) return null;
    return new Map(rechne(spiele.filter((s) => s.nr <= vor[vor.length - 1]), wertung).map((z) => [z.schluessel, z.rang]));
  }, [spiele, nummern, stand, wertung]);
  const gezeigt = nummern.filter((n) => n <= stand);
  // Die Victory Royales bis hierher: je Spiel das Team auf Platz 1.
  const siege = gezeigt.map((nr) => ({ nr, team: spiele.find((s) => s.nr === nr)?.teams.find((t) => t.platz === 1) ?? null }));
  const zeigen = alle ? zeilen : zeilen.slice(0, 25);
  const wort = solo ? 'Player' : 'Team';

  if (!spiele.length) return <p className="text-sm text-slate-400">No results yet - the leaderboard fills after game 1.</p>;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">After game</span>
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Leaderboard after game">
          {nummern.map((n) => (
            <button key={n} type="button" role="tab" aria-selected={n === stand} onClick={() => setBis(n)}
              className={`h-8 min-w-8 rounded-full px-2.5 text-xs font-bold tabular-nums transition ${n === stand ? 'bg-amber-400 text-zinc-950' : 'border border-zinc-700 text-slate-300 hover:border-amber-400/70 hover:text-amber-300'}`}>
              {n}
            </button>
          ))}
        </div>
        <span className="text-xs text-slate-500">{stand === letzte ? 'final standings' : `standings after ${stand} of ${letzte}`}</span>
      </div>

      {/* Die Victory Royales - wer den Preis je Spiel bekommt. */}
      <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
        {siege.map((s) => (
          <div key={s.nr} className="min-w-[8.5rem] shrink-0 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-300/80">👑 Game {s.nr}</p>
            <p className="mt-0.5 truncate text-sm font-bold text-slate-100">{s.team ? teamName(s.team.spieler.map((x) => x.name)) : '–'}</p>
            <p className="text-[10px] text-amber-200/80">$20 + lifetime VIP</p>
          </div>
        ))}
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-zinc-800">
        <table className="w-full text-sm">
          <thead className="bg-zinc-950/80 text-[11px] uppercase tracking-[0.12em] text-slate-500">
            <tr>
              <th className="px-2 py-2 text-left sm:px-3">#</th>
              <th className="px-2 py-2 text-left sm:px-3">{wort}</th>
              <th className="px-2 py-2 text-right sm:px-3">Pts</th>
              <th className="px-2 py-2 text-right sm:px-3" title="Victory Royales">👑</th>
              <th className="px-2 py-2 text-right sm:px-3">Elims</th>
              <th className="hidden px-3 py-2 text-right sm:table-cell">Avg place</th>
              {gezeigt.map((n) => <th key={n} className="hidden px-2 py-2 text-right md:table-cell">G{n}</th>)}
            </tr>
          </thead>
          <tbody>
            {zeigen.map((z) => {
              const top10 = z.rang <= 10;
              const alt = vorher?.get(z.schluessel);
              const diff = alt ? alt - z.rang : null;
              return (
                <tr key={z.schluessel} className={`border-t border-zinc-800/80 ${top10 ? 'bg-amber-400/[0.06]' : 'odd:bg-white/[0.02]'}`}>
                  <td className={`whitespace-nowrap px-2 py-2 font-extrabold tabular-nums sm:px-3 ${z.rang === 1 ? 'text-amber-300' : top10 ? 'text-amber-200/90' : 'text-slate-400'}`}>
                    {z.rang}
                    {diff !== null && diff !== 0 && <span className={`ml-1 text-[10px] font-bold ${diff > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{diff > 0 ? `▲${diff}` : `▼${-diff}`}</span>}
                  </td>
                  <td className="max-w-[11rem] px-2 py-2 sm:max-w-none sm:px-3">
                    <span className="block truncate font-semibold text-slate-100">{teamName(z.spieler.map((s) => s.name))}</span>
                    <span className="flex flex-wrap gap-1">
                      {top10 && <span className="rounded bg-amber-400/15 px-1.5 text-[10px] font-bold uppercase tracking-wide text-amber-300">Top 10 · VIP 3 mo</span>}
                      {z.siege > 0 && <span className="rounded bg-amber-400 px-1.5 text-[10px] font-bold uppercase tracking-wide text-zinc-950">👑 ${20 * z.siege} + lifetime VIP</span>}
                    </span>
                  </td>
                  <td className="px-2 py-2 text-right font-extrabold tabular-nums text-amber-300 sm:px-3">{z.punkte}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-slate-300 sm:px-3">{z.siege || ''}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-slate-300 sm:px-3">{z.elims}</td>
                  <td className="hidden px-3 py-2 text-right tabular-nums text-slate-400 sm:table-cell">{z.schnittPlatz ?? '–'}</td>
                  {gezeigt.map((n) => {
                    const s = z.spiele.find((x) => x.nr === n);
                    return (
                      <td key={n} className={`hidden px-2 py-2 text-right text-xs tabular-nums md:table-cell ${s?.platz === 1 ? 'font-bold text-amber-300' : 'text-slate-400'}`}
                        title={s ? `#${s.platz ?? '?'} · ${s.elims} elims · ${s.punkte} pts` : 'did not play'}>
                        {s ? (s.platz === 1 ? '👑' : `#${s.platz ?? '?'}`) : '–'}
                        {s && <span className="block text-[10px] text-slate-500">{s.punkte} pts</span>}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        {gezeigt.length} of {letzte} games · placement {wertung.platz.slice(0, 10).join('-')} pts, {wertung.elim} per elim · ties: wins, elims per game, average placement (like Epic).
        {zeilen.length > 25 && <button type="button" onClick={() => setAlle(!alle)} className="ml-2 font-semibold text-amber-300 hover:underline">{alle ? 'Show top 25' : `Show all ${zeilen.length}`}</button>}
      </p>
      {notiz && <p className="mt-1 text-xs text-slate-500">{notiz}</p>}
    </div>
  );
}
