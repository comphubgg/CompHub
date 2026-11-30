'use client';

/*
 * Die Cup-Tag-Vorschau des Admins (Betreiber, 30.11.2026): so sieht der Cup-Tag des CompHub Cups aus - Drop Map mit Schloss und Verschieben,
 * Leaderboard, Statistik -, alles mit Beispieldaten (lib/cupVorschau: das echte PlayStation Cup Final EU). Der Stand dieser Seite ist ein eigener
 * (cup-tag-vorschau.json): nichts hier beruehrt den echten Cup oder eine echte Karte.
 */

import { useState } from 'react';
import Link from 'next/link';
import CupTagBereiche from '@/app/cup/tag/CupTagBereiche';
import type { CupTagDaten, P } from '@/app/cup/tag/typen';
import { teamName } from '@/app/cup/tag/stil';

const API = '/api/admin/cup-vorschau';

export default function Vorschau({ start }: { start: CupTagDaten }) {
  const [daten, setDaten] = useState(start);
  const [ansicht, setAnsicht] = useState<'admin' | 'spieler'>('admin');
  const [ich, setIch] = useState<string>(start.drop.teams[0]?.schluessel ?? '');
  const [laeuft, setLaeuft] = useState(false);
  const [meldung, setMeldung] = useState('');

  const schicke = async (koerper: Record<string, unknown>) => {
    setLaeuft(true);
    try {
      const r = await fetch(API, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(koerper) });
      const j = await r.json().catch(() => ({}));
      if (j?.daten) setDaten(j.daten);
      setMeldung(`${j?.ok ? '✓' : '⚠'} ${j?.text ?? r.status}`);
      return Boolean(j?.ok);
    } catch (e) {
      setMeldung(`⚠ ${(e as Error).message}`);
      return false;
    } finally { setLaeuft(false); }
  };

  const aktionen = {
    sperren: async (zu: boolean) => { await schicke({ was: 'sperren', gesperrt: zu }); },
    setzen: (schluessel: string, p: P) => {
      // Sofort zeigen, der Server rechnet Formen und "umkaempft" nach.
      setDaten((d) => ({ ...d, drop: { ...d.drop, teams: d.drop.teams.map((t) => (t.schluessel === schluessel ? { ...t, punkt: p, quelle: 'verschoben' as const } : t)) } }));
      return schicke({ was: 'setzen', schluessel, ...p });
    },
    zuruecksetzen: async (schluessel?: string) => { await schicke({ was: 'zuruecksetzen', ...(schluessel ? { schluessel } : {}) }); },
  };

  const q = daten.quelle;
  const hinweis = (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-sky-300">
      Preview · example data: {q.titel}
    </span>
  );
  const teams = [...daten.drop.teams].sort((a, b) => teamName(a.spieler).localeCompare(teamName(b.spieler)));

  return (
    <main className="min-h-screen bg-zinc-950 px-4 pb-16 pt-24 text-slate-100 sm:pt-28">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-center gap-2">
          {hinweis}
          <span className="rounded-full border border-zinc-700 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Admin only</span>
        </div>
        <h1 className="schrift-anzeige mt-4 text-3xl font-extrabold leading-tight sm:text-5xl">
          <span className="text-amber-400">COMPHUB CUP</span> · cup day preview
        </h1>
        <p className="mt-3 max-w-3xl text-sm text-slate-300">
          What cup day will look like on <Link href="/cup" prefetch={false} className="font-semibold text-amber-300 hover:underline">/cup</Link> once you unlock the
          cup-day sections - drop map, leaderboard and statistics - and the admin controls to try. Everything here uses example data and its own preview state:
          locking or moving teams never touches the real cup, a real drop map or the demo creator session.
        </p>
        <p className="mt-2 max-w-3xl text-xs text-slate-500">
          Example data: the real lobby of the <b className="text-slate-300">{q.titel}</b> ({q.datum}) - {q.spieleZahl} games, {q.spieler} players, placements, elims,
          damage and landings from Epic&apos;s server replays read with CompHub&apos;s replay reader (the same data as the demo creator session
          {q.replay ? <> and <Link href={q.replay} prefetch={false} className="text-slate-300 underline hover:text-amber-300">the replay page</Link></> : null}).
          It is a Solos lobby with {q.spieleZahl} games; the CompHub Cup plays 5 games in the mode the community votes.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-full border border-zinc-700 bg-zinc-900 p-1" role="tablist" aria-label="View">
            {(['admin', 'spieler'] as const).map((a) => (
              <button key={a} type="button" role="tab" aria-selected={ansicht === a} onClick={() => setAnsicht(a)}
                className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${ansicht === a ? 'bg-sky-500 text-zinc-950' : 'text-slate-300 hover:text-sky-300'}`}>
                {a === 'admin' ? 'Admin view' : 'Player view'}
              </button>
            ))}
          </div>
          <span className="text-xs text-slate-500">{ansicht === 'admin' ? 'Lock the map and move teams.' : 'Exactly what a registered player sees.'}</span>
          {meldung && <span className="text-xs text-slate-300">{meldung}</span>}
        </div>

        <div className="mt-5">
          <CupTagBereiche daten={daten} ansicht={ansicht} eigenes={ich} aktionen={aktionen} laeuft={laeuft} hinweis={hinweis}
            wertungNotiz="The CompHub Cup has no points model yet (its prizes go by Victory Royales, top 10 and MVP) - this uses the default of CompHub creator sessions."
            dropKopf={(
              <label className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-sky-500/40 px-3 py-2 text-xs text-sky-200">
                <span className="font-bold uppercase tracking-[0.14em]">Preview: you are</span>
                <select value={ich} onChange={(e) => setIch(e.target.value)}
                  className="min-w-0 max-w-full flex-1 rounded-full border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-slate-100 sm:flex-none">
                  {teams.map((t) => <option key={t.schluessel} value={t.schluessel}>{teamName(t.spieler)}{t.umkaempft ? ' (contested)' : ''}</option>)}
                </select>
              </label>
            )} />
        </div>
      </div>
    </main>
  );
}
