'use client';

/*
 * Eine Custom-Session (lib/creator, Betreiber 30.11.2026): Anmeldung mit CompHub-Konto und bei Epic bestaetigtem Epic-Konto (offen, mit Freigabe
 * oder nur Qualifizierte), die Teams, die Drop Map (eigenen Drop setzen), das Leaderboard nach der Wertung der Session und je Spiel die
 * Platzierungen mit Endkarte (Landungen, letzte Zonen) aus dem Replay des Hosts. Alle 20 Sekunden neu, solange der Tab sichtbar ist.
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Fusszeile from '@/app/components/Fusszeile';
import { sichtbarerTakt } from '@/app/lib/takt';
import { wertungText } from '@/lib/creatorWertung.mjs';
import { karte, knopf, randKnopf, eingabe, datum, HostedBadge, Bestenliste, DropMap, EndKarte, type Zeile, type Drop, type Endkarte } from '../../Teile';

interface Antwort {
  ok: boolean; fehler?: string;
  creator: { slug: string; name: string; avatar: string | null; twitch: string | null; demo: boolean; unlisted: boolean };
  session: {
    id: string; name: string; beginn: number; modus: string; modusName: string; spieleZahl: number; gespielt: number; zugang: 'offen' | 'freigabe' | 'qualifiziert';
    anmeldungOffen: boolean; phase: 'kommt' | 'live' | 'vorbei'; angemeldet: number; plaetze: number; demo: boolean;
    wertung: { platz: number[]; elim: number }; qualiText: string; karteTitel: string; karteArt: 'br' | 'reload' | null; kalibriert: boolean;
    qualiQuelle: { session: string; topN: number; name: string | null } | null; qualifiziertZahl: number;
  };
  teams: Array<{ name: string | null; spieler: string[] }>;
  warteZahl: number;
  drop: Drop;
  bestenliste: Zeile[];
  spiele: Array<{
    nr: number; quelle: 'replay' | 'manuell'; zeit: number; herkunft: string | null; menschen: number; laengeSek: number | null;
    teams: Array<{ platz: number | null; spieler: Array<{ name: string; elims: number; schaden: number | null }> }>;
    endkarte: Endkarte | null;
  }>;
  karteBild: string | null;
  ich: null | {
    name: string; epicVerifiziert: boolean; epicName: string | null; qualifiziert: boolean;
    anmeldung: null | { status: 'drin' | 'wartet' | 'abgelehnt'; team: string; drop: { x: number; y: number } | null; zeit: number };
    /** Der eigene Lobby-Bot (Vorab-Freundschaft), wenn man drin ist. */
    vorfreund?: { botName: string | null; zustand: string | null; text: string } | null;
  };
  verwalter: unknown;
}

const ZUGANG = { offen: 'Open sign-up', freigabe: 'Host approves every sign-up', qualifiziert: 'Qualified players only' };

function Hinweis() {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => { void Promise.resolve().then(() => {
    const e = new URLSearchParams(window.location.search).get('epic');
    if (e) setText(e === 'verbunden' ? 'Epic account verified ✓ - you can sign up now.' : e === 'vergeben' ? 'This Epic account is already linked to another CompHub account.' : 'Epic verification did not go through. Please try again.');
  }); }, []);
  if (!text) return null;
  return <div className="mb-5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 py-3 text-center text-sm text-sky-200">{text}</div>;
}

export default function SessionSeite({ slug, session }: { slug: string; session: string }) {
  const [d, setD] = useState<Antwort | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const [team, setTeam] = useState('');
  const [bearbeiten, setBearbeiten] = useState(false);
  const [spiel, setSpiel] = useState<number | null>(null);
  const pfad = `/c/${slug}/${session}`;

  const holen = useCallback(async () => {
    try {
      const r = await fetch(`/api/creator?slug=${encodeURIComponent(slug)}&session=${encodeURIComponent(session)}`, { cache: 'no-store', credentials: 'include' });
      const j = await r.json();
      if (j?.ok) setD(j); else setFehler(j?.fehler ?? 'This session could not be loaded.');
    } catch { /* beim naechsten Takt */ }
  }, [slug, session]);
  useEffect(() => {
    void Promise.resolve().then(holen);
    return sichtbarerTakt(() => { void holen(); }, 20_000);
  }, [holen]);

  const schicke = async (koerper: Record<string, unknown>) => {
    setLaeuft(true); setFehler(null);
    try {
      const r = await fetch('/api/creator', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug, session, ...koerper }) });
      const j = await r.json().catch(() => ({}));
      if (!j?.ok) setFehler(j?.fehler ?? 'That did not work - please try again.');
      await holen();
      return Boolean(j?.ok);
    } catch { setFehler('No connection - please try again.'); return false; } finally { setLaeuft(false); }
  };

  if (!d) return <main className="grid min-h-screen place-items-center bg-zinc-950 px-4 text-sm text-slate-400">{fehler || 'Loading…'}</main>;
  const s = d.session;
  const solo = s.modus === 'solo';
  const ich = d.ich;
  const meine = ich?.anmeldung ?? null;
  const gewaehlt = d.spiele.find((x) => x.nr === spiel) ?? d.spiele[d.spiele.length - 1] ?? null;

  /* ------------------------------------------------------------ Anmeldung */
  const anmeldung = () => {
    if (s.phase === 'vorbei') return <p className="text-sm text-slate-400">This session is over{d.bestenliste[0] ? ` - won by ${d.bestenliste[0].spieler.map((x) => x.name).join(' · ')}` : ''}.</p>;
    if (!ich) {
      return (
        <div>
          <p className="text-sm text-slate-300">Sign in with your free CompHub account and verify your Epic account to join.</p>
          <div className="mt-4"><Link href={`/sign-in?weiter=${pfad}`} prefetch={false} className={knopf}>Create account / Sign in</Link></div>
        </div>
      );
    }
    if (!ich.epicVerifiziert) {
      return (
        <div>
          <p className="text-sm text-slate-300">Signed in as <b>{ich.name}</b>. Next: verify your Epic account - the session is played on it and your spot is bound to it.</p>
          <p className="mt-1 text-xs text-slate-500">Official Epic Games login - CompHub never sees your password.</p>
          <div className="mt-4"><a href={`/api/auth/epic/authorize?zurueck=${pfad}`} className={knopf}>Connect Epic Games</a></div>
        </div>
      );
    }
    if (meine && !bearbeiten) {
      return (
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <span className={`grid h-10 w-10 place-items-center rounded-full text-lg ${meine.status === 'drin' ? 'bg-emerald-500/15 text-emerald-400' : meine.status === 'wartet' ? 'bg-sky-500/15 text-sky-300' : 'bg-rose-500/15 text-rose-300'}`} aria-hidden>{meine.status === 'drin' ? '✓' : meine.status === 'wartet' ? '…' : '×'}</span>
            <div>
              <p className="font-bold text-slate-100">{meine.status === 'drin' ? 'You’re in!' : meine.status === 'wartet' ? 'Signed up - waiting for the host' : 'The host declined this sign-up'}</p>
              <p className="text-xs text-slate-400">Epic: {ich.epicName}{!solo && meine.team ? ` · Team: ${meine.team}` : ''}</p>
            </div>
          </div>
          {meine.status === 'drin' && <p className="mt-3 text-sm text-slate-300">Claim your drop spot below. The host shares the custom lobby (matchmaking key) on stream or in their Discord.</p>}
          {meine.status === 'drin' && ich.vorfreund && <p className={`mt-2 text-xs ${ich.vorfreund.zustand === 'ja' ? 'text-emerald-300' : 'text-sky-300'}`}>🤝 {ich.vorfreund.text}</p>}
          <div className="mt-4 flex flex-wrap gap-4 text-xs">
            {!solo && <button type="button" onClick={() => { setTeam(meine.team); setBearbeiten(true); }} className="font-semibold text-slate-400 hover:text-sky-300">Change team name</button>}
            <button type="button" disabled={laeuft} onClick={() => { if (window.confirm('Withdraw your sign-up?')) void schicke({ was: 'abmelden' }); }} className="font-semibold text-slate-500 hover:text-rose-400">Withdraw</button>
          </div>
        </div>
      );
    }
    if (s.zugang === 'qualifiziert' && !ich.qualifiziert) {
      return <p className="text-sm text-amber-200">This session is for qualified players only, and your Epic account ({ich.epicName}) is not on the list.{s.qualiText ? ` ${s.qualiText}` : ''}</p>;
    }
    if (!s.anmeldungOffen && !meine) return <p className="text-sm text-slate-400">Sign-ups are not open yet{s.phase === 'kommt' ? ' - check back closer to the session.' : '.'}</p>;
    return (
      <form onSubmit={async (e) => { e.preventDefault(); if (await schicke({ was: 'anmelden', team })) setBearbeiten(false); }}>
        <p className="text-sm text-slate-300">Epic account: <b className="text-slate-100">{ich.epicName ?? 'verified'}</b> <span className="text-emerald-400">✓ verified</span></p>
        {!solo && (
          <>
            <label htmlFor="team" className="mt-4 block text-sm font-semibold text-slate-200">Team name</label>
            <input id="team" value={team} onChange={(e) => setTeam(e.target.value)} maxLength={24} placeholder="Same name as your teammates" className={`${eingabe} mt-1.5`} />
            <p className="mt-1 text-xs text-slate-500">Everyone in your {s.modusName.toLowerCase().replace(/s$/, '')} signs up with the same team name.</p>
          </>
        )}
        {s.zugang === 'freigabe' && <p className="mt-3 text-xs text-slate-400">The host approves every sign-up.</p>}
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="submit" disabled={laeuft} className={knopf}>{meine ? 'Save' : 'Sign up'}</button>
          {meine && <button type="button" onClick={() => setBearbeiten(false)} className={randKnopf}>Cancel</button>}
        </div>
      </form>
    );
  };

  return (
    <main className="min-h-screen bg-zinc-950 text-slate-100">
      <section className="relative isolate overflow-hidden px-4 pb-8 pt-20 sm:pt-24">
        <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,rgba(56,189,248,0.14),transparent_60%)]" aria-hidden />
        <div className="mx-auto max-w-5xl">
          <Hinweis />
          {(d.creator.demo || s.demo) && (
            <div className="mb-5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
              <b>Demo</b> - a sample session to show how creator sessions work.{d.spiele.some((x) => x.herkunft) ? ' The game results are real: they come from a real tournament lobby that CompHub read from Epic’s server replays (see the note under each game), scored with this session’s scoring.' : ''}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Link href={`/c/${slug}`} prefetch={false} className="flex items-center gap-2 text-sm font-semibold text-slate-300 hover:text-sky-300">
              {d.creator.avatar && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={d.creator.avatar} alt="" className="h-7 w-7 rounded-lg object-cover" />
              )}
              ← {d.creator.name}
            </Link>
            <span className="ml-auto"><HostedBadge /></span>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            {s.phase === 'live' && <span className="rounded-md bg-rose-600 px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-white">● Live</span>}
            {s.phase === 'vorbei' && <span className="rounded-md bg-zinc-800 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-300">Finished</span>}
            <span className="text-sm font-semibold text-slate-400">{datum(s.beginn)}</span>
          </div>
          <h1 className="schrift-anzeige mt-2 text-4xl font-extrabold leading-tight sm:text-5xl">{s.name}</h1>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {([
              [s.modusName, 'Mode'], [`${s.gespielt}/${s.spieleZahl}`, 'Games'], s.angemeldet || !d.spiele.length ? [`${s.angemeldet}/${s.plaetze}`, 'Signed up'] : [String(Math.max(...d.spiele.map((x) => x.menschen))), 'Players'],
              s.karteArt === 'reload' ? [s.karteTitel.replace(/^Reload: /, ''), 'Reload map'] : ['Battle Royale', 'Map'],
            ] as Array<[string, string]>).map(([wert, titel]) => (
              <div key={titel} className="rounded-2xl border border-zinc-800 bg-zinc-900/85 px-3 py-4 text-center">
                <p className="schrift-anzeige truncate text-xl font-extrabold text-sky-300 sm:text-2xl">{wert}</p>
                <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">{titel}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-5xl space-y-8 px-4 pb-16">
        <section id="sign-up" className={`${karte} scroll-mt-24 border-sky-500/30`}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="schrift-anzeige text-2xl font-extrabold">Sign up</h2>
            <span className="rounded-full bg-zinc-800 px-2.5 py-1 text-xs font-semibold text-slate-300">{ZUGANG[s.zugang]}</span>
            {s.phase !== 'vorbei' && <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${s.anmeldungOffen ? 'bg-emerald-500/15 text-emerald-300' : 'bg-zinc-800 text-slate-400'}`}>{s.anmeldungOffen ? 'Open' : 'Closed'}</span>}
          </div>
          {fehler && <p className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">{fehler}</p>}
          <div className="mt-4">{anmeldung()}</div>
        </section>

        <section className={karte}>
          <h2 className="schrift-anzeige text-xl font-extrabold">Rules & scoring</h2>
          <p className="mt-2 text-sm text-slate-300">{wertungText(s.wertung)}</p>
          {s.qualiText && <p className="mt-2 text-sm text-slate-300"><b className="text-slate-100">Qualification:</b> {s.qualiText}</p>}
          {s.zugang === 'qualifiziert' && <p className="mt-2 text-xs text-slate-500">{s.qualifiziertZahl} qualified Epic account{s.qualifiziertZahl === 1 ? '' : 's'}{s.qualiQuelle ? ` - top ${s.qualiQuelle.topN} of “${s.qualiQuelle.name ?? 'an earlier session'}”` : ''}.</p>}
        </section>

        {(s.phase !== 'vorbei' || d.drop.formen.length > 0) && <section>
          <h2 className="schrift-anzeige text-2xl font-extrabold">Drop map</h2>
          <p className="mt-1 text-sm text-slate-400">{s.karteTitel} · {d.drop.teams.filter((t) => t.form !== null).length} of {d.teams.length} {solo ? 'players' : 'teams'} placed</p>
          <div className="mt-4">
            <DropMap drop={d.drop} titel={s.name} solo={solo}
              eigener={meine?.status === 'drin' && s.phase !== 'vorbei' ? meine.drop : undefined}
              setzen={(p) => schicke({ was: 'drop', punkt: p })} />
          </div>
        </section>}

        <section>
          <h2 className="schrift-anzeige text-2xl font-extrabold">Leaderboard</h2>
          <div className="mt-4"><Bestenliste zeilen={d.bestenliste} spieleZahl={s.spieleZahl} solo={solo} /></div>
        </section>

        {d.spiele.length > 0 && gewaehlt && (
          <section>
            <h2 className="schrift-anzeige text-2xl font-extrabold">Games</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {d.spiele.map((x) => (
                <button key={x.nr} type="button" onClick={() => setSpiel(x.nr)}
                  className={`rounded-full px-4 py-1.5 text-sm font-bold transition ${x.nr === gewaehlt.nr ? 'bg-sky-500 text-zinc-950' : 'border border-zinc-700 text-slate-300 hover:border-sky-500/60'}`}>Game {x.nr}</button>
              ))}
            </div>
            <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className={karte}>
                <h3 className="text-sm font-bold uppercase tracking-[0.16em] text-slate-400">Final map · Game {gewaehlt.nr}</h3>
                <div className="mt-3">
                  {gewaehlt.endkarte && d.karteBild ? <EndKarte bild={d.karteBild} k={gewaehlt.endkarte} />
                    : <p className="text-sm text-slate-400">{gewaehlt.quelle === 'manuell' ? 'Entered by hand - a final map needs the replay of the game.' : 'This map is not calibrated for positions yet, so the final map is not available.'}</p>}
                </div>
              </div>
              <div className={karte}>
                <h3 className="text-sm font-bold uppercase tracking-[0.16em] text-slate-400">Placements</h3>
                <ol className="mt-3 space-y-1.5 text-sm">
                  {gewaehlt.teams.slice(0, 15).map((t, i) => (
                    <li key={i} className="flex items-baseline gap-2">
                      <span className={`w-7 shrink-0 font-extrabold tabular-nums ${t.platz === 1 ? 'text-amber-300' : 'text-slate-500'}`}>#{t.platz ?? '?'}</span>
                      <span className="min-w-0 flex-1 truncate text-slate-200">{t.spieler.map((x) => x.name).join(' · ')}</span>
                      <span className="shrink-0 text-xs tabular-nums text-slate-400">{t.spieler.reduce((a, x) => a + x.elims, 0)} elims</span>
                    </li>
                  ))}
                </ol>
                <p className="mt-3 text-xs text-slate-500">
                  {gewaehlt.quelle === 'replay' ? 'From the replay' : 'Entered by the host'} · {gewaehlt.menschen} players{gewaehlt.laengeSek ? ` · ${Math.round(gewaehlt.laengeSek / 60)} min` : ''}
                </p>
                {gewaehlt.herkunft && <p className="mt-2 text-xs text-amber-200/80">Data source: {gewaehlt.herkunft}</p>}
              </div>
            </div>
          </section>
        )}

        {d.teams.length > 0 && (
          <section>
            <h2 className="schrift-anzeige text-2xl font-extrabold">{solo ? 'Players' : 'Teams'} <span className="text-base font-semibold text-slate-500">({d.teams.length})</span></h2>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {d.teams.map((t, i) => (
                <li key={i} className="rounded-xl border border-zinc-800 bg-zinc-900/60 px-4 py-2.5 text-sm">
                  {t.name && <p className="text-xs font-bold uppercase tracking-wider text-sky-300">{t.name}</p>}
                  <p className="font-semibold text-slate-200">{t.spieler.join(' · ')}</p>
                </li>
              ))}
            </ul>
            {d.warteZahl > 0 && <p className="mt-2 text-xs text-slate-500">{d.warteZahl} more waiting for the host.</p>}
          </section>
        )}
        {d.verwalter ? <p className="text-center"><Link href={`/c/${slug}/manage#s-${s.id}`} prefetch={false} className={randKnopf}>Manage this session</Link></p> : null}
      </div>
      <Fusszeile />
    </main>
  );
}
