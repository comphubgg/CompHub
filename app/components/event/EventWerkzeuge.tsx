'use client';

/*
 * Die Zeile unter der Reiterleiste (Vorbild Fortnite Tracker): "Options" (Filter, klappt auf) und "Find player" (Suche nach Namen).
 * Was die Optionen sind, bestimmt die Seite (children) - der Baustein bringt nur Knopf, Zaehler der aktiven Filter und das Suchfeld.
 */

import { useState, type ReactNode } from 'react';

export const optionKnopf = (an: boolean) => `rounded-full border px-3 py-1.5 text-xs font-bold transition ${an ? 'border-sky-500 bg-sky-500 text-white' : 'border-zinc-700 bg-zinc-950 text-slate-300 hover:border-sky-500/60 hover:text-slate-100'}`;

export default function EventWerkzeuge({ suche, setSuche, aktiveFilter = 0, optionen, rechts, platzhalter = 'Epic name' }: {
  suche: string;
  setSuche: (s: string) => void;
  aktiveFilter?: number;
  /** Der Inhalt des Options-Felds - fehlt er, gibt es keinen Options-Knopf. */
  optionen?: ReactNode;
  rechts?: ReactNode;
  platzhalter?: string;
}) {
  const [offen, setOffen] = useState(false);
  return (
    <div className="border-b border-zinc-800 py-3 sm:px-4">
      <div className="flex flex-wrap items-end gap-2">
        {optionen && (
          <button type="button" onClick={() => setOffen(!offen)} aria-expanded={offen}
            className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-sm font-bold transition ${offen || aktiveFilter ? 'border-sky-500/60 bg-sky-500/10 text-sky-300' : 'border-zinc-700 bg-zinc-950 text-slate-200 hover:border-zinc-500'}`}>
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M3 5h14M6 10h8M9 15h2" /></svg>
            Options{aktiveFilter ? <span className="rounded-full bg-sky-500 px-1.5 text-[10px] text-white">{aktiveFilter}</span> : null}
          </button>
        )}
        <label className="min-w-[12rem] flex-1 sm:max-w-xs">
          <span className="mb-1 block text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Find player</span>
          <span className="relative block">
            <svg viewBox="0 0 20 20" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="9" cy="9" r="6" /><path d="M13.5 13.5L17 17" /></svg>
            <input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder={platzhalter} spellCheck={false}
              className="h-10 w-full rounded-lg border border-zinc-700 bg-zinc-950 pl-9 pr-8 text-sm text-slate-100 placeholder:text-slate-600 focus:border-sky-500 focus:outline-none" />
            {suche && <button type="button" onClick={() => setSuche('')} aria-label="Clear" className="absolute right-2 top-1/2 -translate-y-1/2 px-1 text-slate-500 hover:text-slate-200">×</button>}
          </span>
        </label>
        {rechts && <div className="ml-auto flex flex-wrap items-center gap-2">{rechts}</div>}
      </div>
      {optionen && offen && <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">{optionen}</div>}
    </div>
  );
}
