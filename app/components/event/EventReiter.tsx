'use client';

/*
 * Reiterleiste fuer Event-Seiten (Betreiber, 30.11.2026: "nie alles auf einer langen Seite - Unterseiten/Reiter in der Seite", Vorbild die Event-Seite
 * von Fortnite Tracker: Leaderboard / Matches / Player Stats / Team Stats / Streams). Gemeinsamer Baustein fuer die Creator-Sessions (app/c), die
 * Creator-Profile und kuenftig /cup und die Cup-Tag-Vorschau (app/cup/tag).
 *
 * Der Reiter steht in der Adresse (?tab=…, mit router.push): Links und der Zurueck-Knopf funktionieren. Die Leiste klebt unter der Kopfzeile der Seite
 * (ihre Hoehe wird gemessen, die Kopfzeile kann sich ausblenden) und scrollt auf dem Handy waagerecht.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

export interface Reiter<T extends string = string> { id: T; titel: string; zahl?: number | null; live?: boolean }

/** Der aktive Reiter aus ?tab= (unbekannt oder leer: die Vorgabe) und ein Wechsel, der ihn in die Adresse schreibt. */
export function useReiter<T extends string>(erlaubt: readonly T[], vorgabe: T, schluessel = 'tab'): [T, (neu: T, extra?: Record<string, string | null>) => void] {
  const p = useSearchParams();
  const router = useRouter();
  const pfad = usePathname();
  const roh = p.get(schluessel) as T | null;
  const aktiv = roh && erlaubt.includes(roh) ? roh : vorgabe;
  const wechsel = useCallback((neu: T, extra: Record<string, string | null> = {}) => {
    const q = new URLSearchParams(p.toString());
    if (neu === vorgabe) q.delete(schluessel); else q.set(schluessel, neu);
    for (const [k, v] of Object.entries(extra)) { if (v === null) q.delete(k); else q.set(k, v); }
    const s = q.toString();
    router.push(`${pfad}${s ? `?${s}` : ''}`, { scroll: false });
  }, [p, router, pfad, vorgabe, schluessel]);
  return [aktiv, wechsel];
}

/** Hoehe der klebenden Kopfzeile der Seite (header.kopf), damit die Leiste direkt darunter klebt. */
function useKopfHoehe() {
  const [h, setH] = useState(0);
  useEffect(() => {
    const kopf = document.querySelector('header.kopf') as HTMLElement | null;
    if (!kopf) return undefined;
    const messen = () => setH(kopf.getBoundingClientRect().bottom > 0 ? Math.round(kopf.getBoundingClientRect().height) : 0);
    messen();
    const ro = new ResizeObserver(messen);
    ro.observe(kopf);
    window.addEventListener('scroll', messen, { passive: true });
    return () => { ro.disconnect(); window.removeEventListener('scroll', messen); };
  }, []);
  return h;
}

export default function EventReiter<T extends string>({ reiter, aktiv, waehle, rechts, label = 'Sections' }: {
  reiter: Array<Reiter<T>>;
  aktiv: T;
  waehle: (id: T) => void;
  /** Rechts in der Leiste (z. B. ein Knopf) - auf dem Handy darunter. */
  rechts?: React.ReactNode;
  label?: string;
}) {
  const top = useKopfHoehe();
  const leiste = useRef<HTMLDivElement | null>(null);
  // Den aktiven Reiter auf dem Handy in den sichtbaren Bereich schieben.
  useEffect(() => {
    const el = leiste.current?.querySelector('[aria-selected="true"]') as HTMLElement | null;
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [aktiv]);
  return (
    <div className="sticky z-40 -mx-4 border-b border-zinc-800 bg-zinc-950/95 px-4 backdrop-blur-xl sm:mx-0 sm:rounded-t-2xl sm:border sm:bg-zinc-900/95" style={{ top }}>
      <div className="flex items-center gap-3">
        <div ref={leiste} role="tablist" aria-label={label} className="-mb-px flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {reiter.map((r) => {
            const an = r.id === aktiv;
            return (
              <button key={r.id} type="button" role="tab" aria-selected={an} onClick={() => waehle(r.id)}
                className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-bold transition ${an ? 'border-sky-500 text-sky-400' : 'border-transparent text-slate-300 hover:text-slate-100'}`}>
                {r.live && <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" aria-hidden />}
                {r.titel}
                {r.zahl !== undefined && r.zahl !== null && <span className={`rounded-full px-1.5 text-[10px] tabular-nums ${an ? 'bg-sky-500/15 text-sky-300' : 'bg-zinc-800 text-slate-400'}`}>{r.zahl}</span>}
              </button>
            );
          })}
        </div>
        {rechts && <div className="hidden shrink-0 sm:block">{rechts}</div>}
      </div>
    </div>
  );
}
