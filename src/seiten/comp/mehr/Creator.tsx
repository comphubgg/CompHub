import { motion } from 'framer-motion';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Bild, Flaeche, Laedt, Leer, Marke, Segment } from '../../../ds/Bausteine';
import { StreamFenster, einbettung, playerAdresse, type FensterZiel } from '../../../teile/StreamFenster';

/*
 * Creator-Seiten auf V2 (Paritaet mit V1 /c/<slug>, Stand 30.11.2026 - app/c/[slug]/CreatorSeite.tsx auf main), gleiche Schnittstelle
 * GET /api/creator?slug=… ({ creator, sessions, twitch, verwalter }).
 *   /competitive/c/:slug           neu komponiert: Kopf mit Banner/Avatar und Zahlen, Reiter Home / Sessions / About (?tab=)
 *   /competitive/c/:slug/:session  Session-Seite (Overview, Leaderboard, Matches, Statistics, Player/Team Stats, Prize Pool, Drop Map, Streams,
 *   /competitive/c/:slug/manage    Verwalten) - vorerst die echte Seite im Rahmen (/site/c/…), damit alles funktioniert, bis sie hier nativ stehen.
 */

interface SessionKurz {
  id: string; name: string; beginn: number; modusName: string; spieleZahl: number; gespielt: number; zugang: string; anmeldungOffen: boolean;
  phase: 'kommt' | 'live' | 'vorbei'; angemeldet: number; plaetze: number; demo: boolean; sieger: string[];
}
interface Twitch { login: string; name: string; bild: string; banner: string | null; bio: string; live: { titel: string; spiel: string; zuschauer: number; seit: string } | null }
interface CreatorKopf { slug: string; name: string; bio: string; avatar: string | null; banner: string | null; twitch: string | null; socials: Record<string, string>; unlisted: boolean; demo?: boolean }
interface Antwort { ok: boolean; creator: CreatorKopf; sessions: SessionKurz[]; twitch: Twitch | null; verwalter: boolean; fehler?: string }

const ZUGANG: Record<string, string> = { offen: 'Open sign-up', freigabe: 'Host approves sign-ups', qualifiziert: 'Qualified players only' };
const SOCIAL_NAMEN: Record<string, string> = { x: 'X', youtube: 'YouTube', tiktok: 'TikTok', twitch: 'Twitch', instagram: 'Instagram', discord: 'Discord', website: 'Website' };
const datum = (ms: number) => new Date(ms).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function SessionKarte({ slug, s, i }: { slug: string; s: SessionKurz; i: number }) {
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04 }}>
      <Link to={`/competitive/c/${slug}/${s.id}`} className="fl-fest fl-klick block h-full p-5">
        <div className="flex flex-wrap items-center gap-2">
          {s.phase === 'live' && <Marke ton="rot" puls>Live</Marke>}
          {s.demo && <Marke ton="gold">Demo</Marke>}
          <span className="text-xs font-semibold text-white/45">{datum(s.beginn)}</span>
        </div>
        <h3 className="titel mt-2 text-3xl">{s.name}</h3>
        <p className="mt-1 text-sm text-white/50">{s.modusName} · {s.spieleZahl} game{s.spieleZahl === 1 ? '' : 's'} · {ZUGANG[s.zugang] ?? s.zugang}</p>
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          {s.phase === 'kommt' && <span className={`chip !py-1 ${s.anmeldungOffen ? '!border-emerald-500/40 !text-emerald-300' : ''}`}>{s.anmeldungOffen ? 'Sign-ups open' : 'Sign-ups closed'}</span>}
          {(s.phase !== 'vorbei' || s.angemeldet > 0) && <span className="chip !py-1">{s.angemeldet} / {s.plaetze} signed up</span>}
          {s.gespielt > 0 && <span className="chip !py-1">{s.gespielt}/{s.spieleZahl} games played</span>}
          {s.phase === 'vorbei' && s.sieger.length > 0 && <span className="chip !border-amber-300/40 !py-1 !text-amber-200">🏆 {s.sieger.join(' · ')}</span>}
        </div>
        {s.spieleZahl > 0 && <div className="mt-4 h-1 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full bg-akz" style={{ width: `${(s.gespielt / s.spieleZahl) * 100}%` }} /></div>}
      </Link>
    </motion.div>
  );
}

type ReiterId = 'home' | 'sessions' | 'about';
export function CreatorSeite() {
  const { slug = '' } = useParams();
  const [d, setD] = useState<Antwort | null>(null);
  const [fehler, setFehler] = useState('');
  // Twitch/YouTube/Kick aus den Links laufen im Fenster auf CompHub (Betreiber, 30.11.2026)
  const [fenster, setFenster] = useState<FensterZiel | null>(null);
  const [suche, setSuche] = useSearchParams();
  const reiter = (['home', 'sessions', 'about'].includes(suche.get('tab') ?? '') ? suche.get('tab') : 'home') as ReiterId;
  const waehle = (r: ReiterId) => { const p = new URLSearchParams(suche); if (r === 'home') p.delete('tab'); else p.set('tab', r); setSuche(p, { replace: true }); };
  const holen = useCallback(async () => {
    try {
      const r = await fetch(`/api/creator?slug=${encodeURIComponent(slug)}`, { cache: 'no-store', credentials: 'include' });
      const j = await r.json();
      if (j?.ok) setD(j); else setFehler(j?.fehler ?? 'This page could not be loaded.');
    } catch { setFehler('No connection – please reload.'); }
  }, [slug]);
  useEffect(() => {
    void holen();
    const i = setInterval(() => { if (document.visibilityState === 'visible') void holen(); }, 60_000);
    return () => clearInterval(i);
  }, [holen]);

  if (!d) return fehler ? <Leer text={fehler} /> : <Laedt text="Loading the creator page" />;
  const live = d.sessions.filter((s) => s.phase === 'live');
  const kommend = d.sessions.filter((s) => s.phase === 'kommt');
  const vorbei = d.sessions.filter((s) => s.phase === 'vorbei').reverse();
  const bio = d.creator.bio || d.twitch?.bio || '';
  const socials = { ...(d.creator.twitch ? { twitch: `https://www.twitch.tv/${d.creator.twitch}` } : {}), ...d.creator.socials };
  const banner = d.creator.banner ?? d.twitch?.banner ?? null;
  const avatar = d.creator.avatar ?? d.twitch?.bild ?? null;
  const gespielt = d.sessions.reduce((z, s) => z + s.gespielt, 0);

  const liste = (titel: string, l: SessionKurz[], leer: string) => (
    <section>
      <div className="mb-3 flex items-center gap-3"><span className="h-6 w-1 rounded-full bg-akz shadow-[0_0_14px_rgb(var(--akz)/0.8)]" /><h2 className="titel text-3xl">{titel} {l.length > 0 && <span className="zahl text-base text-white/40">{l.length}</span>}</h2></div>
      {l.length ? <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">{l.map((s, i) => <SessionKarte key={s.id} slug={d.creator.slug} s={s} i={i} />)}</div> : <p className="text-sm text-white/45">{leer}</p>}
    </section>
  );

  return (
    <div className="space-y-5">
      {/* ------------------------------------------------ Kopf: Banner als Buehne, Avatar nur wenn es eins gibt, Zahlen rechts */}
      <header className="fl-fest relative isolate overflow-hidden">
        {banner && <Bild src={banner} className="absolute inset-0 -z-10 h-full w-full" />}
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-fl via-fl/85 to-fl/30" />
        <div className="pointer-events-none absolute -left-32 -top-32 -z-10 h-96 w-96 rounded-full bg-akz/15 blur-[110px]" />
        <div className="flex flex-wrap items-end justify-between gap-6 p-6 sm:p-8 lg:pt-16">
          <div className="flex min-w-0 items-end gap-5">
            {avatar && <img src={avatar} alt="" className="h-24 w-24 shrink-0 rounded-2xl object-cover ring-2 ring-white/10" />}
            <div className="min-w-0">
              <p className="ueber">Creator{d.creator.demo ? ' · demo page' : ''}</p>
              <h1 className="titel mt-1 truncate text-6xl lg:text-7xl">{d.creator.name}</h1>
              {d.twitch?.live && <p className="mt-1 flex items-center gap-2 text-sm text-white/70"><Marke ton="rot" puls>Live</Marke>{d.twitch.live.titel}</p>}
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
            {([['Sessions', d.sessions.length], ['Upcoming', kommend.length], ['Games played', gespielt]] as const).map(([k, v]) => <div key={k}><p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">{k}</p><p className="titel zahl text-5xl">{v}</p></div>)}
            {d.verwalter && <Link to={`/competitive/c/${d.creator.slug}/manage`} className="knopf">Manage</Link>}
          </div>
        </div>
      </header>
      {d.creator.demo && <p className="rounded-xl border border-amber-300/30 bg-amber-300/[0.06] px-4 py-3 text-sm text-amber-100/85">This is a demo creator – sessions and results are examples, sign-ups don't count. Open a session and use "Try it as a player" to see the player view.</p>}

      <div className="fl-fest flex flex-wrap items-center justify-between gap-3 p-2">
        <Segment id="creator-reiter" wert={reiter} onWahl={waehle} wahl={[{ k: 'home', titel: <>Home{(d.twitch?.live || live.length > 0) && <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-red-500 align-middle" />}</> }, { k: 'sessions', titel: `Sessions ${d.sessions.length || ''}` }, { k: 'about', titel: 'About' }]} />
        {Object.keys(socials).length > 0 && <div className="flex flex-wrap gap-1.5 pr-1">{Object.entries(socials).map(([k, url]) => einbettung(url) ? <button key={k} type="button" onClick={() => setFenster({ url, titel: d.creator.name })} className="chip">▶ {SOCIAL_NAMEN[k] ?? k}</button> : <a key={k} href={url} target="_blank" rel="noreferrer noopener" className="chip">{SOCIAL_NAMEN[k] ?? k}</a>)}</div>}
      </div>

      <motion.div key={reiter} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-7">
        {reiter === 'home' && (
          <>
            {d.twitch?.live && (
              <Flaeche fest className="overflow-hidden">
                <iframe title={`twitch.tv/${d.twitch.login}`} className="aspect-video w-full" allowFullScreen src={playerAdresse(d.twitch.login, true)} />
                <p className="px-5 py-3 text-sm text-white/60">{d.twitch.live.titel} · <span className="zahl">{d.twitch.live.zuschauer.toLocaleString('en')}</span> watching</p>
              </Flaeche>
            )}
            {live.length > 0 && liste('Live now', live, '')}
            {!live.length && liste('Next session', kommend.slice(0, 2), `No upcoming session right now${d.creator.twitch ? ' – follow the stream to hear about the next one.' : '.'}`)}
            {vorbei[0] && liste('Latest result', vorbei.slice(0, 1), '')}
            {(kommend.length > 2 || vorbei.length > 1) && <button type="button" onClick={() => waehle('sessions')} className="knopf-leer">All sessions →</button>}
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
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
            <Flaeche fest className="p-6"><p className="ueber">About</p>{bio ? <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-white/70">{bio}</p> : <p className="mt-2 text-sm text-white/45">No bio yet.</p>}</Flaeche>
            <Flaeche fest className="p-6">
              <p className="ueber">How it works</p>
              <ol className="mt-3 grid gap-3 sm:grid-cols-3">
                {[['Sign up', 'with your free CompHub account and your verified Epic account – the session is bound to it, links can’t be passed on.'], ['Claim your drop', 'on the session’s drop map and join the custom lobby the host shares.'], ['Results', 'come from the host’s replay of each game – the leaderboard updates by itself.']].map(([t, x], i) => (
                  <li key={t} className="rounded-2xl bg-black/30 p-4 text-sm text-white/60"><p className="titel zahl text-3xl text-akz">{String(i + 1).padStart(2, '0')}</p><b className="text-white">{t}</b> {x}</li>
                ))}
              </ol>
            </Flaeche>
          </div>
        )}
      </motion.div>
      <StreamFenster ziel={fenster} zu={() => setFenster(null)} />
    </div>
  );
}

/** Session- und Verwaltungsseite: vorerst die echte Seite im Rahmen (gleiche Herkunft, gleiche Anmeldung), mit dem Weg zurueck. */
export function CreatorRahmen({ verwalten = false }: { verwalten?: boolean }) {
  const { slug = '', session = '' } = useParams();
  const pfad = verwalten ? `/c/${slug}/manage` : `/c/${slug}/${session}`;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to={`/competitive/c/${slug}`} className="knopf-leer">← Creator page</Link>
        <span className="text-xs text-white/40">{verwalten ? 'Host tools' : 'Session'} · the same page as on thecomphub.com</span>
      </div>
      <Flaeche fest className="overflow-hidden"><iframe title={verwalten ? 'Manage' : 'Session'} src={`/site${pfad}${window.location.search}`} className="h-[calc(100dvh-11rem)] min-h-[640px] w-full border-0" /></Flaeche>
    </div>
  );
}
