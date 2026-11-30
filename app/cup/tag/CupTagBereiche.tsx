'use client';

/*
 * Die Bereiche des Cup-Tags als Reiter: Drop Map, Leaderboard, Statistik (Kacheln), Player Stats (die ganze Tabelle) - Betreiber, 30.11.2026.
 * Heute in der Admin-Vorschau (/admin/juanito/cup); am Cup-Tag kann /cup denselben Baustein mit den echten Daten zeigen (app/cup/tag/typen.ts).
 * Die Drop Map ist der gemeinsame Baustein aller Veranstaltungen (app/components/drop/DropKarte).
 */

import { useState, type ReactNode } from 'react';
import DropKarte, { type DropHost } from '@/app/components/drop/DropKarte';
import CupLeaderboard from './CupLeaderboard';
import CupStatistik, { CupSpielerStats } from './CupStatistik';
import type { CupTagDaten } from './typen';
import { karte } from './stil';

type Reiter = 'drop' | 'leaderboard' | 'stats' | 'spieler';
const REITER: Array<{ id: Reiter; titel: string; icon: string }> = [
  { id: 'drop', titel: 'Drop map', icon: '🗺️' },
  { id: 'leaderboard', titel: 'Leaderboard', icon: '🏅' },
  { id: 'stats', titel: 'Statistics', icon: '📊' },
  { id: 'spieler', titel: 'Player stats', icon: '👤' },
];

export default function CupTagBereiche({ daten, ansicht, eigenes, host, beanspruchen, ohneRecht, laeuft, hinweis, dropKopf, wertungNotiz, start = 'drop' }: {
  daten: CupTagDaten;
  ansicht: 'host' | 'spieler' | 'zuschauer';
  eigenes?: string | null;
  host?: DropHost;
  beanspruchen?: (form: string | null) => Promise<boolean>;
  ohneRecht?: ReactNode;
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
      <div className="grid grid-cols-2 gap-1 rounded-3xl border border-zinc-800 bg-zinc-900/85 p-1 sm:flex sm:rounded-full" role="tablist" aria-label="Cup day">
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
            <span className={`rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] ${daten.drop.gesperrt ? 'border-rose-500/50 text-rose-300' : 'border-emerald-500/50 text-emerald-300'}`}>
              {daten.drop.gesperrt ? '🔒 Locked' : '🔓 Open'}
            </span>
          )}
          {hinweis && <span className="sm:ml-auto">{hinweis}</span>}
        </div>
        {reiter === 'drop' && (
          <DropKarte daten={daten.drop} solo={solo} ansicht={ansicht} eigenes={eigenes} host={host} beanspruchen={beanspruchen}
            ohneRecht={ohneRecht} laeuft={laeuft} kopf={dropKopf} />
        )}
        {reiter === 'leaderboard' && <CupLeaderboard spiele={daten.spiele} wertung={daten.wertung} solo={solo} notiz={wertungNotiz} />}
        {reiter === 'stats' && <CupStatistik spiele={daten.spiele} erlitten={daten.erlitten} />}
        {reiter === 'spieler' && <CupSpielerStats spiele={daten.spiele} erlitten={daten.erlitten} solo={solo} />}
      </div>
    </section>
  );
}
