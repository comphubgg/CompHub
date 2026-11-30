'use client';

/*
 * Reiterleiste der Cup-Seite (Betreiber, 30.11.2026: "nie alles auf einer langen Seite", Vorbild die Event-Seite von Fortnite Tracker).
 * Uebergangsweise hier in app/cup: sobald die gemeinsame Leiste (app/components/event/EventReiter) auf main liegt, wird diese Datei durch sie
 * ersetzt - dieselbe Idee der Props (Liste aus {id, titel, gesperrt, hinweis}, aktiv, waehle) und derselbe ?tab= in der Adresse.
 *
 * Der Reiter steht in der Adresse (?tab=…, ueber history.pushState - Next haelt useSearchParams damit gleich, ohne Server-Runde): Links und der
 * Zurueck-Knopf funktionieren. Die Leiste klebt unter der Kopfzeile (header.kopf, Hoehe gemessen) und scrollt auf dem Handy waagerecht.
 * Gold nur als Effekt: eine feine goldene Linie unter dem aktiven Reiter.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';

export interface CupReiterEintrag<T extends string = string> {
  id: T;
  titel: string;
  icon?: string;
  /** Gesperrt: grau mit Schloss (Cup-Tag-Bereiche bis zur Freischaltung) - anklickbar, zeigt dann den gesperrten Hinweis. */
  gesperrt?: boolean;
  /** Kleiner Hinweis am Reiter, z. B. "Open" mit Punkt. */
  hinweis?: string | null;
}

/** Der aktive Reiter aus ?tab= (unbekannt oder leer: die Vorgabe) und ein Wechsel, der ihn in die Adresse schreibt. */
export function useCupReiter<T extends string>(erlaubt: readonly T[], vorgabe: T): [T, (neu: T) => void] {
  const p = useSearchParams();
  const roh = p.get('tab') as T | null;
  const aktiv = roh && erlaubt.includes(roh) ? roh : vorgabe;
  const wechsel = useCallback((neu: T) => {
    const q = new URLSearchParams(window.location.search);
    if (neu === vorgabe) q.delete('tab'); else q.set('tab', neu);
    const s = q.toString();
    window.history.pushState(null, '', `${window.location.pathname}${s ? `?${s}` : ''}`);
  }, [vorgabe]);
  return [aktiv, wechsel];
}

/** Hoehe der klebenden Kopfzeile der Seite (header.kopf), damit die Leiste direkt darunter klebt. */
function useKopfHoehe() {
  const [h, setH] = useState(0);
  useEffect(() => {
    const kopf = document.querySelector('header.kopf') as HTMLElement | null;
    if (!kopf) return undefined;
    const messen = () => {
      const r = kopf.getBoundingClientRect();
      setH(r.bottom > 0 ? Math.round(r.bottom) : 0);
    };
    messen();
    const ro = new ResizeObserver(messen);
    ro.observe(kopf);
    window.addEventListener('scroll', messen, { passive: true });
    return () => { ro.disconnect(); window.removeEventListener('scroll', messen); };
  }, []);
  return h;
}

export default function CupReiter<T extends string>({ reiter, aktiv, waehle, label = 'Cup sections', rechts }: {
  reiter: Array<CupReiterEintrag<T>>;
  aktiv: T;
  waehle: (id: T) => void;
  label?: string;
  rechts?: ReactNode;
}) {
  const top = useKopfHoehe();
  const leiste = useRef<HTMLDivElement | null>(null);
  // Den aktiven Reiter auf dem Handy in den sichtbaren Bereich schieben (nur waagerecht).
  useEffect(() => {
    const box = leiste.current;
    const el = box?.querySelector('[aria-selected="true"]') as HTMLElement | null;
    if (!box || !el) return;
    const links = el.offsetLeft - box.offsetLeft;
    if (links < box.scrollLeft || links + el.offsetWidth > box.scrollLeft + box.clientWidth) {
      box.scrollTo({ left: Math.max(0, links - 16), behavior: 'smooth' });
    }
  }, [aktiv]);
  return (
    <div className="cup-reiterleiste sticky z-40" style={{ top }}>
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4">
        <div ref={leiste} role="tablist" aria-label={label} className="-mb-px flex min-w-0 flex-1 gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {reiter.map((r) => {
            const an = r.id === aktiv;
            return (
              <button key={r.id} id={`reiter-${r.id}`} type="button" role="tab" aria-selected={an} aria-controls="cup-reiterinhalt"
                onClick={() => waehle(r.id)}
                className={`cup-reiter relative flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3 py-3.5 text-sm font-bold transition sm:px-4 ${an ? 'an text-white' : r.gesperrt ? 'text-slate-500 hover:text-slate-400' : 'text-slate-300 hover:text-white'}`}>
                {r.gesperrt ? <span aria-hidden className="text-xs opacity-70">🔒</span> : r.icon ? <span aria-hidden className="text-[13px]">{r.icon}</span> : null}
                {r.titel}
                {r.gesperrt && <span className="sr-only"> (locked)</span>}
                {r.hinweis && (
                  <span className="ml-0.5 inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-sky-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,.9)]" aria-hidden />{r.hinweis}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {rechts && <div className="hidden shrink-0 md:block">{rechts}</div>}
      </div>
    </div>
  );
}
