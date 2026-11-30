'use client';

/* Blaettern in langen Listen (Leaderboard grosser Lobbys): First · Prev · Seite · Next, wie die Event-Seite von Fortnite Tracker. */

export default function Seitenwahl({ seite, seiten, setSeite }: { seite: number; seiten: number; setSeite: (n: number) => void }) {
  if (seiten <= 1) return null;
  const knopf = 'rounded-md px-2.5 py-1 text-xs font-bold transition disabled:opacity-30';
  return (
    <div className="flex items-center justify-end gap-1">
      <button type="button" className={`${knopf} text-slate-400 hover:text-slate-100`} disabled={seite === 0} onClick={() => setSeite(0)}>First</button>
      <button type="button" className={`${knopf} text-slate-400 hover:text-slate-100`} disabled={seite === 0} onClick={() => setSeite(seite - 1)}>Prev</button>
      <span className="min-w-[4.5rem] border-b-2 border-sky-500 px-2 py-1 text-center text-xs font-bold tabular-nums text-slate-100">{seite + 1} / {seiten}</span>
      <button type="button" className={`${knopf} text-slate-100 hover:text-sky-300`} disabled={seite >= seiten - 1} onClick={() => setSeite(seite + 1)}>Next</button>
    </div>
  );
}
