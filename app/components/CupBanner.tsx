'use client';

import Link from 'next/link';
import { useSektionen, zustandFuer } from '@/app/lib/sektionen-stand';

/*
 * Die Ankuendigung des ersten offiziellen CompHub-Cups auf der Startseite (Betreiber, 30.11.2026: "prominent").
 * Bewusst ohne eigenen Abruf: die Startseite ist die meistbesuchte Seite, die Zahlen stehen auf /cup.
 *
 * Nur, solange der Bereich "cup" (lib/sektionen) fuer diesen Besucher offen ist - der Betreiber (4.12.2026) hat den Cup
 * vorerst offline genommen. Den Stand teilt sich das Banner mit der Kopfzeile (eine Abfrage fuer die ganze Seite);
 * solange er noch nicht da ist, steht hier nichts, damit kein Link auf eine gesperrte Seite aufblitzt. Der Admin sieht
 * es immer.
 */
export default function CupBanner() {
  const stand = useSektionen();
  if (stand.laedt || zustandFuer(stand, 'cup') !== 'online') return null;
  return (
    <Link href="/cup" prefetch={false}
      className="group relative mx-auto mt-10 block max-w-3xl overflow-hidden rounded-2xl border border-amber-400/50 bg-zinc-900/90 px-5 py-5 text-left shadow-[0_10px_40px_rgba(251,191,36,.12)] backdrop-blur transition hover:-translate-y-0.5 hover:border-amber-400 sm:px-7">
      <span className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_left,rgba(251,191,36,0.18),transparent_65%)]" aria-hidden />
      <span className="relative flex flex-wrap items-center gap-x-5 gap-y-3">
        <span className="text-4xl" aria-hidden>🏆</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-bold uppercase tracking-[0.24em] text-amber-300">New · official community cup</span>
          <span className="schrift-anzeige mt-1 block text-2xl font-extrabold leading-tight text-slate-100 sm:text-3xl">
            COMPHUB CUP #1 · <span className="text-amber-400">$100</span> prize pool
          </span>
          <span className="mt-1 block text-sm text-slate-400">5 games · you vote the mode · starts when @CompHub_gg reaches 500 followers on X</span>
        </span>
        <span className="rounded-full bg-amber-400 px-5 py-2.5 text-sm font-bold text-zinc-950 transition group-hover:bg-amber-300">Register now →</span>
      </span>
    </Link>
  );
}
