'use client';

/*
 * Die oeffentliche Seite eines Creators (Betreiber, 30.11.2026) - in Reitern statt einer langen Seite (app/components/event/EventReiter, ?tab=):
 *   Home      Twitch-Player wenn live, die laufende bzw. naechste Session, das letzte Ergebnis
 *   Sessions  kommende und vergangene Sessions, je mit Link auf ihre Seite
 *   About     Bio, Socials, so funktioniert es
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Fusszeile from '@/app/components/Fusszeile';
import { sichtbarerTakt } from '@/app/lib/takt';
import { Kopf, TwitchLive, DemoHinweis, karte, randKnopf, datum, type CreatorKopf, type Twitch } from '../Teile';
import EventReiter, { useReiter } from '@/app/components/event/EventReiter';
import EventRahmen from '@/app/components/event/EventRahmen';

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

const REITER = ['home', 'sessions', 'about'] as const;
type ReiterId = typeof REITER[number];
const SOCIAL_NAMEN: Record<string, string> = { x: 'X', youtube: 'YouTube', tiktok: 'TikTok', twitch: 'Twitch', instagram: 'Instagram', discord: 'Discord', website: 'Website' };

export default function CreatorSeite({ slug }: { slug: string }) {
  const [d, setD] = useState<Antwort | null>(null);
  const [fehler, setFehler] = useState('');
  const [reiter, waehle] = useReiter<ReiterId>(REITER, 'home');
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
  const bio = d.creator.bio || d.twitch?.bio || '';
  const socials = { ...(d.creator.twitch ? { twitch: `https://www.twitch.tv/${d.creator.twitch}` } : {}), ...d.creator.socials };

  const liste = (titel: string, eintraege: SessionKurz[], leer: string) => (
    <div>
      <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">{titel} <span className="text-slate-600">{eintraege.length || ''}</span></h2>
      {eintraege.length
        ? <div className="mt-3 grid gap-3 sm:grid-cols-2">{eintraege.map((s) => <SessionKarte key={s.id} slug={slug} s={s} />)}</div>
        : <p className="mt-2 text-sm text-slate-500">{leer}</p>}
    </div>
  );

  return (
    <main className="min-h-screen bg-zinc-950 pb-4 text-slate-100">
      <Kopf c={d.creator} twitch={d.twitch} kurz rechts={d.verwalter ? <Link href={`/c/${slug}/manage`} prefetch={false} className={randKnopf}>Manage</Link> : null} />
      <div className="mx-auto mt-6 max-w-5xl space-y-5 px-4 pb-12">
        {d.creator.demo && <DemoHinweis />}
        <div>
          <EventReiter reiter={[
            { id: 'home', titel: 'Home', live: Boolean(d.twitch?.live || live.length) },
            { id: 'sessions', titel: 'Sessions', zahl: d.sessions.length || null },
            { id: 'about', titel: 'About' },
          ]} aktiv={reiter} waehle={(r) => waehle(r)} label="Creator" />
          <EventRahmen>
            <div className="space-y-6 py-5 sm:px-5">
              {reiter === 'home' && (
                <>
                  {d.twitch?.live && <TwitchLive twitch={d.twitch} />}
                  {live.length > 0 && liste('Live now', live, '')}
                  {!live.length && liste('Next session', kommend.slice(0, 2), `No upcoming session right now${d.creator.twitch ? ' - follow the stream to hear about the next one.' : '.'}`)}
                  {vorbei[0] && liste('Latest result', vorbei.slice(0, 1), '')}
                  {(kommend.length > 2 || vorbei.length > 1) && <button type="button" onClick={() => waehle('sessions')} className="text-sm font-semibold text-sky-400 hover:underline">All sessions →</button>}
                </>
              )}
              {reiter === 'sessions' && (
                <>
                  {live.length > 0 && liste('Live now', live, '')}
                  {liste('Upcoming', kommend, 'No upcoming session right now.')}
                  {liste('Past', vorbei, 'No past sessions yet.')}
                </>
              )}
              {reiter === 'about' && (
                <>
                  {bio ? <p className="max-w-3xl whitespace-pre-line text-sm leading-relaxed text-slate-300">{bio}</p> : <p className="text-sm text-slate-500">No bio yet.</p>}
                  {Object.keys(socials).length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(socials).map(([k, url]) => (
                        <a key={k} href={url} target="_blank" rel="noreferrer noopener" className="rounded-full border border-zinc-700 px-3 py-1 text-xs font-semibold text-slate-300 transition hover:border-sky-500/60 hover:text-sky-300">{SOCIAL_NAMEN[k] ?? k}</a>
                      ))}
                    </div>
                  )}
                  <div className={`${karte} text-sm text-slate-400`}>
                    <h2 className="text-sm font-bold uppercase tracking-[0.16em] text-slate-300">How it works</h2>
                    <ol className="mt-3 grid gap-2 sm:grid-cols-3">
                      <li><b className="text-slate-200">1. Sign up</b> with your free CompHub account and your verified Epic account - the session is bound to it, links can&apos;t be passed on.</li>
                      <li><b className="text-slate-200">2. Claim your drop</b> on the session&apos;s drop map and join the custom lobby the host shares.</li>
                      <li><b className="text-slate-200">3. Results</b> come from the host&apos;s replay of each game - the leaderboard updates by itself.</li>
                    </ol>
                  </div>
                </>
              )}
            </div>
          </EventRahmen>
        </div>
      </div>
      <Fusszeile />
    </main>
  );
}
