'use client';

/*
 * Die drei Bereiche des Cup-Tags als Reiter: Drop Map, Leaderboard, Statistik (Betreiber, 30.11.2026). Heute nur in der Admin-Vorschau
 * (/admin/juanito/cup); am Cup-Tag kann /cup denselben Baustein mit den echten Daten zeigen (dieselbe Datenform, app/cup/tag/typen.ts).
 */

import { useState, type ReactNode } from 'react';
import CupDropKarte, { type DropAktionen } from './CupDropKarte';
import CupLeaderboard from './CupLeaderboard';
import CupStatistik from './CupStatistik';
import type { CupTagDaten } from './typen';
import { karte } from './stil';

type Reiter = 'drop' | 'leaderboard' | 'stats';
const REITER: Array<{ id: Reiter; titel: string; icon: string }> = [
  { id: 'drop', titel: 'Drop map', icon: '🗺️' },
  { id: 'leaderboard', titel: 'Leaderboard', icon: '🏅' },
  { id: 'stats', titel: 'Statistics', icon: '📊' },
];

export default function CupTagBereiche({ daten, ansicht, eigenes, aktionen, laeuft, hinweis, dropKopf, wertungNotiz, start = 'drop' }: {
  daten: CupTagDaten;
  ansicht: 'admin' | 'spieler';
  eigenes?: string | null;
  aktionen?: DropAktionen;
  laeuft?: boolean;
  /** Steht ueber jedem Bereich (Vorschau: "Preview · example data: …"). */
  hinweis?: ReactNode;
  dropKopf?: ReactNode;
  wertungNotiz?: string;
  start?: Reiter;
}) {
  const [reiter, setReiter] = useState<Reiter>(start);
  const solo = daten.modus === 'solo';
  return (
    <section>
      <div className="flex gap-1 overflow-x-auto rounded-full border border-zinc-800 bg-zinc-900/85 p-1" role="tablist" aria-label="Cup day">
        {REITER.map((r) => (
          <button key={r.id} type="button" role="tab" aria-selected={reiter === r.id} onClick={() => setReiter(r.id)}
            className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 text-sm font-bold transition ${reiter === r.id ? 'bg-amber-400 text-zinc-950' : 'text-slate-300 hover:text-amber-300'}`}>
            <span aria-hidden>{r.icon}</span>{r.titel}
          </button>
        ))}
      </div>
      <div className={`${karte} mt-4`}>
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
          <h3 className="schrift-anzeige text-xl font-extrabold">{REITER.find((r) => r.id === reiter)!.titel}</h3>
          {reiter === 'drop' && (
            <span className={`rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] ${daten.gesperrt ? 'border-rose-500/50 text-rose-300' : 'border-emerald-500/50 text-emerald-300'}`}>
              {daten.gesperrt ? '🔒 Locked' : '🔓 Open'}
            </span>
          )}
          {hinweis && <span className="sm:ml-auto">{hinweis}</span>}
        </div>
        {reiter === 'drop' && (
          <CupDropKarte drop={daten.drop} gesperrt={daten.gesperrt} solo={solo} ansicht={ansicht} eigenes={eigenes} aktionen={aktionen} laeuft={laeuft} kopf={dropKopf} />
        )}
        {reiter === 'leaderboard' && <CupLeaderboard spiele={daten.spiele} wertung={daten.wertung} solo={solo} notiz={wertungNotiz} />}
        {reiter === 'stats' && <CupStatistik spiele={daten.spiele} erlitten={daten.erlitten} solo={solo} />}
      </div>
    </section>
  );
}
