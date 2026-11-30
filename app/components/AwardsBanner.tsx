'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

/*
 * Das Banner der CompHub Awards 2026 auf der Startseite (Betreiber, 30.11.2026: "prominent, vote now, Countdown, Link"). Fragt /api/awards/status:
 * waehrend der Abstimmung "Vote now" mit Countdown bis zum Ende, danach die taegliche Enthuellung mit Countdown zur naechsten. Sonst nichts.
 * Vor dem Start sieht nur der Admin es (als Vorschau markiert).
 */

interface Status {
  aktiv: boolean; vorschau?: boolean; phase?: string; start?: string | null; ende?: string | null; kategorien?: number;
  naechster?: { ziel: string; was: string } | null;
}

function Zaehler({ ziel }: { ziel: string }) {
  const [jetzt, setJetzt] = useState<number | null>(null);
  useEffect(() => {
    const erst = setTimeout(() => setJetzt(Date.now()), 0);
    const t = setInterval(() => setJetzt(Date.now()), 1000);
    return () => { clearTimeout(erst); clearInterval(t); };
  }, []);
  const rest = jetzt === null ? null : Math.max(0, Date.parse(ziel) - jetzt);
  const teile: Array<[string, number | null]> = [
    ['d', rest === null ? null : Math.floor(rest / 86_400_000)],
    ['h', rest === null ? null : Math.floor(rest / 3_600_000) % 24],
    ['m', rest === null ? null : Math.floor(rest / 60_000) % 60],
    ['s', rest === null ? null : Math.floor(rest / 1000) % 60],
  ];
  return (
    <span className="flex gap-2 font-mono tabular-nums">
      {teile.map(([e, n]) => (
        <span key={e} className="rounded-lg bg-slate-950/70 px-2 py-1 text-base font-bold text-white sm:text-lg">{n === null ? '--' : String(n).padStart(2, '0')}<span className="ml-0.5 text-xs text-slate-400">{e}</span></span>
      ))}
    </span>
  );
}

export default function AwardsBanner() {
  const [s, setS] = useState<Status | null>(null);
  useEffect(() => {
    let weg = false;
    fetch('/api/awards/status', { signal: AbortSignal.timeout(10_000) })
      .then((r) => r.json()).then((j: Status) => { if (!weg) setS(j); }).catch(() => undefined);
    return () => { weg = true; };
  }, []);
  if (!s?.aktiv) return null;
  const abstimmung = s.phase === 'abstimmung' || s.phase === 'vorher';
  const ziel = s.phase === 'vorher' ? s.start : abstimmung ? s.ende : s.naechster?.ziel;
  return (
    <Link href="/awards"
      className="group relative mx-auto mt-10 block max-w-3xl overflow-hidden rounded-2xl border border-amber-300/60 bg-[linear-gradient(120deg,#07101f_0%,#0b1d38_55%,#1a1508_100%)] p-5 text-left shadow-[0_0_40px_rgba(56,189,248,.18)] transition hover:-translate-y-0.5 hover:border-amber-200 sm:p-6">
      <span aria-hidden className="absolute -left-16 -top-20 h-56 w-56 rounded-full bg-sky-500/25 blur-3xl" />
      <span aria-hidden className="absolute -bottom-24 -right-10 h-56 w-56 rounded-full bg-amber-400/20 blur-3xl" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/awards/pokal.webp" alt="" aria-hidden className="pointer-events-none absolute -right-4 -top-6 h-48 w-auto opacity-25 sm:h-56" />
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-[0.28em] text-amber-300">{s.vorschau ? 'Admin preview · ' : ''}CompHub Awards 2026</p>
          <p className="schrift-anzeige mt-1 text-3xl font-extrabold leading-tight text-white sm:text-4xl">
            {s.phase === 'vorher' ? 'Voting opens soon' : abstimmung ? <>Vote now <span className="text-sky-400">– every day</span></> : 'Winners revealed daily'}
          </p>
          <p className="mt-1 text-sm text-slate-300">
            {abstimmung
              ? `${s.kategorien ? `${s.kategorien} ${s.kategorien === 1 ? 'category' : 'categories'} · ` : ''}one vote per category per day · signed-in users only`
              : s.naechster?.was ?? 'See the winners'}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
          {ziel && <><span className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">{s.phase === 'vorher' ? 'Opens in' : abstimmung ? 'Voting closes in' : 'Next reveal in'}</span><Zaehler ziel={ziel} /></>}
          <span className="rounded-full bg-sky-500 px-5 py-2 text-sm font-bold text-white shadow-lg shadow-sky-500/20 transition group-hover:bg-sky-400">{abstimmung ? 'Vote now →' : 'See the winners →'}</span>
        </div>
      </div>
    </Link>
  );
}
