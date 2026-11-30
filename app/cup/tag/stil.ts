/* Stil der Cup-Seite (app/cup/page.tsx): zinc-950, Karten zinc-900, der Cup in Gold (amber). Fuer die Cup-Tag-Bausteine in diesem Ordner. */

export const karte = 'rounded-2xl border border-zinc-800 bg-zinc-900/85 p-4 sm:p-6';
export const goldKnopf = 'inline-flex items-center justify-center gap-2 rounded-full bg-amber-400 px-5 py-2.5 text-sm font-bold text-zinc-950 shadow-lg shadow-amber-400/20 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40';
export const randKnopf = 'inline-flex items-center justify-center gap-2 rounded-full border border-zinc-700 bg-zinc-900/80 px-5 py-2.5 text-sm font-bold text-slate-200 transition hover:border-amber-400/70 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-40';
export const kleinKnopf = 'rounded-full border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-bold text-slate-200 transition hover:border-amber-400 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-40';

/** Name eines Teams wie im Leaderboard: die Spieler mit " · " (Solos: der Spieler). */
export const teamName = (spieler: string[]) => spieler.join(' · ');
