import { createContext, useContext, useLayoutEffect } from 'react';
import { Link } from 'react-router-dom';

/*
 * Fusszeile fuer jede Seite (Vorschlag Audit 01.12.2026). Epics Fan Content Policy verlangt in 1.10 genau diesen Satz auf jeder Seite, die
 * Epic-Inhalte zeigt (Shop, Kosmetik, Karte, News, Key Art ...), und in 1.8, dass die Seite nicht wie eine offizielle Epic-Seite wirkt - daher
 * dazu "Fan project" und "not affiliated". Privacy, Terms und Contact sind die Seiten von Main (online gleiche Domain, lokal die echte Seite).
 */
export const EPIC_HINWEIS = 'Portions of the materials used are trademarks and/or copyrighted works of Epic Games, Inc. All rights reserved by Epic. This material is not official and is not endorsed by Epic.';
const MAIN = import.meta.env.BASE_URL !== '/' ? '' : 'https://www.thecomphub.com';

export default function Fusszeile() {
  const link = 'transition hover:text-akz';
  return (
    <footer className="relative mt-12 border-t border-white/[0.07] bg-grund/85 px-4 py-8 backdrop-blur-xl lg:px-8">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-2xl">
          <p className="flex items-center gap-2.5">
            <img src="/logos/CompHub-Logo-frei.png" alt="" className="h-6 w-auto" />
            <span className="text-sm font-extrabold tracking-tight text-white">Comp<span className="text-sky-400">Hub</span></span>
            <span className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/45">Fan project</span>
          </p>
          <p className="mt-3 text-xs leading-relaxed text-white/50">{EPIC_HINWEIS}</p>
          <p className="mt-1 text-xs leading-relaxed text-white/35">CompHub is not affiliated with Epic Games. Fortnite is a trademark of Epic Games, Inc.</p>
        </div>
        <nav className="flex flex-wrap gap-x-6 gap-y-2 text-xs font-semibold text-white/55 lg:justify-end">
          <a href={`${MAIN}/privacy`} className={link}>Privacy</a>
          <a href={`${MAIN}/terms`} className={link}>Terms</a>
          <a href={`${MAIN}/contact`} className={link}>Contact</a>
          <Link to="/competitive/how-it-works" className={link}>How it works</Link>
        </nav>
      </div>
      <p className="mt-6 text-[11px] text-white/30">© {new Date().getFullYear()} CompHub</p>
    </footer>
  );
}

/*
 * Ohne Fusszeile (Betreiber, 02.12.2026): auf den Seiten zum Schauen - Live Streams mit Multiview-Wand und Einzelansicht (/streamer/streams)
 * und die POV-Ansicht - steht keine Fusszeile. Diese Seiten rufen useOhneFusszeile() auf, die Schale laesst die Fusszeile dann weg.
 * Ueber den Seitenpfad ginge es nicht: unter /streamer/streams sehen Abgemeldete die Landung, und die bekommt die Fusszeile wie jede Seite.
 * Gezaehlt statt an/aus, damit ein zweiter Aufrufer beim Abbauen die Fusszeile nicht zu frueh zurueckholt.
 */
const FussAus = createContext<(d: number) => void>(() => {});
export const FussAusRahmen = FussAus.Provider;
export function useOhneFusszeile() {
  const zaehlen = useContext(FussAus);
  // Layout-Effekt: die Fusszeile verschwindet vor dem ersten Bild, statt kurz aufzublitzen
  useLayoutEffect(() => { zaehlen(1); return () => zaehlen(-1); }, [zaehlen]);
}

/** Kurzform fuer Vollbild-Seiten (Start): derselbe Pflichtsatz, eine Zeile. */
export function EpicZeile({ className = '' }: { className?: string }) {
  return <p className={`text-[10px] leading-snug text-white/35 ${className}`}>{EPIC_HINWEIS}</p>;
}
