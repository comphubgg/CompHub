'use client';

/*
 * Die oeffentliche Seite eines Creators (Betreiber, 30.11.2026): Profil (Banner, Avatar, Bio, Socials), Twitch-Player wenn live, dazu die
 * Sessions - laufend, kommend, vergangen - je mit Link auf ihre Seite (Anmeldung, Drop Map, Leaderboard, Endkarte).
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Fusszeile from '@/app/components/Fusszeile';
import { sichtbarerTakt } from '@/app/lib/takt';
import { Kopf, TwitchLive, DemoHinweis, karte, randKnopf, datum, type CreatorKopf, type Twitch } from '../Teile';

interface SessionKurz {
  id: string; name: string; beginn: number; modusName: string; spieleZahl: number; gespielt: number; zugang: string; anmeldungOffen: boolean;
  phase: 'kommt' | 'live' | 'vorbei'; angemeldet: number; plaetze: number; demo: boolean; sieger: string[];
}
interface Antwort { ok: boolean; creator: CreatorKopf; sessions: SessionKurz[]; twitch: Twitch | null; verwalter: boolean; fehler?: string }

const ZUGANG: Record<string, string> = { offen: 'Open sign-up', freigabe: 'Host approves sign-ups', qualifiziert: 'Qualified players only' };

function SessionKarte({ slug, s }: { slug: string; s: SessionKurz }) {
  return (
    <Link href={`/c/${slug}/${s.id}`} prefetch={false} className={`${karte} block transition hover:border-sky-500/50`}>
      <div className="flex flex-wrap items-center gap-2">
        {s.phase === 'live' && <span className="rounded-md bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">● Live</span>}
        {s.demo && <span className="rounded-md bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">Demo</span>}
        <span className="text-xs font-semibold text-slate-400">{datum(s.beginn)}</span>
      </div>
      <h3 className="schrift-anzeige mt-2 text-xl font-extrabold text-slate-100">{s.name}</h3>
      <p className="mt-1 text-sm text-slate-400">{s.modusName} · {s.spieleZahl} game{s.spieleZahl === 1 ? '' : 's'} · {ZUGANG[s.zugang] ?? s.zugang}</p>
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        {s.phase === 'kommt' && <span className={`rounded-full px-2.5 py-1 font-semibold ${s.anmeldungOffen ? 'bg-emerald-500/15 text-emerald-300' : 'bg-zinc-800 text-slate-400'}`}>{s.anmeldungOffen ? 'Sign-ups open' : 'Sign-ups closed'}</span>}
        {(s.phase !== 'vorbei' || s.angemeldet > 0) && <span className="rounded-full bg-zinc-800 px-2.5 py-1 font-semibold text-slate-300">{s.angemeldet} / {s.plaetze} signed up</span>}
        {s.gespielt > 0 && <span className="rounded-full bg-zinc-800 px-2.5 py-1 font-semibold text-slate-300">{s.gespielt}/{s.spieleZahl} games played</span>}
        {s.phase === 'vorbei' && s.sieger.length > 0 && <span className="rounded-full bg-amber-400/15 px-2.5 py-1 font-semibold text-amber-300">🏆 {s.sieger.join(' · ')}</span>}
      </div>
    </Link>
  );
}

export default function CreatorSeite({ slug }: { slug: string }) {
  const [d, setD] = useState<Antwort | null>(null);
  const [fehler, setFehler] = useState('');
  const holen = useCallback(async () => {
    try {
      const r = await fetch(`/api/creator?slug=${encodeURIComponent(slug)}`, { cache: 'no-store', credentials: 'include' });
      const j = await r.json();
      if (j?.ok) setD(j); else setFehler(j?.fehler ?? 'This page could not be loaded.');
    } catch { setFehler('No connection - please reload.'); }
  }, [slug]);
  useEffect(() => {
    void Promise.resolve().then(holen);
    return sichtbarerTakt(() => { void holen(); }, 60_000);
  }, [holen]);

  if (!d) return <main className="grid min-h-screen place-items-center bg-zinc-950 px-4 text-sm text-slate-400">{fehler || 'Loading…'}</main>;
  const live = d.sessions.filter((s) => s.phase === 'live');
  const kommend = d.sessions.filter((s) => s.phase === 'kommt');
  const vorbei = d.sessions.filter((s) => s.phase === 'vorbei').reverse();

  return (
    <main className="min-h-screen bg-zinc-950 pb-4 text-slate-100">
      <Kopf c={d.creator} twitch={d.twitch} rechts={d.verwalter ? <Link href={`/c/${slug}/manage`} prefetch={false} className={randKnopf}>Manage</Link> : null} />
      <div className="mx-auto mt-8 max-w-5xl space-y-8 px-4 pb-12">
        {d.creator.demo && <DemoHinweis />}
        {d.twitch?.live && <TwitchLive twitch={d.twitch} />}

        {live.length > 0 && (
          <section>
            <h2 className="schrift-anzeige text-2xl font-extrabold">Live now</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">{live.map((s) => <SessionKarte key={s.id} slug={slug} s={s} />)}</div>
          </section>
        )}

        <section>
          <h2 className="schrift-anzeige text-2xl font-extrabold">Upcoming customs</h2>
          {kommend.length
            ? <div className="mt-4 grid gap-3 sm:grid-cols-2">{kommend.map((s) => <SessionKarte key={s.id} slug={slug} s={s} />)}</div>
            : <p className="mt-3 text-sm text-slate-400">No upcoming session right now{d.creator.twitch ? ' - follow the stream to hear about the next one.' : '.'}</p>}
        </section>

        <section>
          <h2 className="schrift-anzeige text-2xl font-extrabold">Past sessions</h2>
          {vorbei.length
            ? <div className="mt-4 grid gap-3 sm:grid-cols-2">{vorbei.map((s) => <SessionKarte key={s.id} slug={slug} s={s} />)}</div>
            : <p className="mt-3 text-sm text-slate-400">No past sessions yet.</p>}
        </section>

        <section className={`${karte} text-sm text-slate-400`}>
          <h2 className="text-sm font-bold uppercase tracking-[0.16em] text-slate-300">How it works</h2>
          <ol className="mt-3 grid gap-2 sm:grid-cols-3">
            <li><b className="text-slate-200">1. Sign up</b> with your free CompHub account and your verified Epic account - the session is bound to it, links can&apos;t be passed on.</li>
            <li><b className="text-slate-200">2. Claim your drop</b> on the session&apos;s drop map and join the custom lobby the host shares.</li>
            <li><b className="text-slate-200">3. Results</b> come from the host&apos;s replay of each game - the leaderboard updates by itself.</li>
          </ol>
        </section>
      </div>
      <Fusszeile />
    </main>
  );
}
