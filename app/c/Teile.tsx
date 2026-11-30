'use client';

/*
 * Bausteine der Creator-Seiten (lib/creator): Kopf mit Banner, Avatar, Bio und Socials, Twitch-Einbettung, wenn der Creator live ist,
 * das Abzeichen "Hosted on CompHub", das Leaderboard, die Drop Map (derselbe Kartenbaustein wie jede Turnierkarte, app/globals-solos/Bausteine)
 * mit Auswahl des eigenen Drops und die Endkarte eines Spiels. Stil der Live-Seite: zinc-950, Karten zinc-900, Akzent sky.
 */

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Karte } from '@/app/globals-solos/Bausteine';
import type { SolosFenster } from '@/lib/globalsSolos';

export const karte = 'rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5 sm:p-6';
export const knopf = 'inline-flex items-center justify-center gap-2 rounded-full bg-sky-500 px-5 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-sky-400 disabled:opacity-50';
export const randKnopf = 'inline-flex items-center justify-center gap-2 rounded-full border border-zinc-700 bg-zinc-900/80 px-5 py-2.5 text-sm font-bold text-slate-200 transition hover:border-sky-500/70 hover:text-sky-300 disabled:opacity-50';
export const eingabe = 'w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus:border-sky-500 focus:outline-none';

export const datum = (ms: number) => new Date(ms).toLocaleString([], { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

export interface Twitch { login: string; name: string; bild: string; banner: string | null; bio: string; live: { titel: string; spiel: string; zuschauer: number; seit: string } | null }
export interface CreatorKopf {
  slug: string; name: string; bio: string; avatar: string | null; banner: string | null; twitch: string | null;
  socials: Record<string, string>; unlisted: boolean; demo?: boolean;
}

const SOCIAL_NAMEN: Record<string, string> = { x: 'X', youtube: 'YouTube', tiktok: 'TikTok', twitch: 'Twitch', instagram: 'Instagram', discord: 'Discord', website: 'Website' };

export function HostedBadge() {
  return (
    <Link href="/" prefetch={false} className="inline-flex items-center gap-2 rounded-full border border-zinc-700 bg-zinc-900/90 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-300 transition hover:border-sky-500/60 hover:text-sky-300">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logos/CompHub-Logo-frei.png" alt="" className="h-4 w-4 object-contain" />
      Hosted on CompHub
    </Link>
  );
}

export function DemoHinweis() {
  return (
    <div className="mx-auto mb-5 max-w-5xl rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
      <b>Demo</b> - this creator page shows how CompHub creator pages work. It is not a real creator.
    </div>
  );
}

export function Kopf({ c, twitch, rechts }: { c: CreatorKopf; twitch: Twitch | null; rechts?: React.ReactNode }) {
  const banner = c.banner ?? twitch?.banner ?? null;
  const avatar = c.avatar ?? twitch?.bild ?? null;
  const bio = c.bio || twitch?.bio || '';
  const socials = { ...(c.twitch ? { twitch: `https://www.twitch.tv/${c.twitch}` } : {}), ...c.socials };
  return (
    <header>
      <div className="relative h-36 w-full overflow-hidden bg-gradient-to-br from-sky-900/60 via-zinc-900 to-zinc-950 sm:h-56">
        {banner && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={banner} alt="" className="h-full w-full object-cover opacity-60" />
        )}
        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-zinc-950 to-transparent" />
      </div>
      <div className="relative z-10 mx-auto -mt-12 max-w-5xl px-4 sm:-mt-14">
        <div className="flex flex-wrap items-end gap-4">
          {avatar
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={avatar} alt={c.name} className="h-24 w-24 rounded-2xl border-4 border-zinc-950 bg-zinc-900 object-cover sm:h-28 sm:w-28" />
            : <span className="grid h-24 w-24 place-items-center rounded-2xl border-4 border-zinc-950 bg-zinc-800 text-3xl font-extrabold text-sky-300 sm:h-28 sm:w-28">{c.name.slice(0, 1).toUpperCase()}</span>}
          <div className="min-w-[11rem] flex-1 pb-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="schrift-anzeige break-words text-3xl font-extrabold sm:text-4xl">{c.name}</h1>
              {twitch?.live && <span className="rounded-md bg-rose-600 px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-white">● Live</span>}
              {c.demo && <span className="rounded-md bg-amber-400/15 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">Demo</span>}
            </div>
            <p className="mt-0.5 text-sm text-slate-400">Custom games host{c.twitch ? ` · twitch.tv/${c.twitch}` : ''}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 pb-1">{rechts}<HostedBadge /></div>
        </div>
        {bio && <p className="mt-4 max-w-3xl whitespace-pre-line text-sm leading-relaxed text-slate-300">{bio}</p>}
        {Object.keys(socials).length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {Object.entries(socials).map(([k, url]) => (
              <a key={k} href={url} target="_blank" rel="noreferrer noopener" className="rounded-full border border-zinc-700 px-3 py-1 text-xs font-semibold text-slate-300 transition hover:border-sky-500/60 hover:text-sky-300">
                {SOCIAL_NAMEN[k] ?? k}
              </a>
            ))}
          </div>
        )}
      </div>
    </header>
  );
}

/** Der Twitch-Player, wenn der Creator live ist - wie die Watch-Party auf /cup. */
export function TwitchLive({ twitch }: { twitch: Twitch }) {
  if (!twitch.live) return null;
  const parent = typeof window !== 'undefined' ? window.location.hostname : 'www.thecomphub.com';
  return (
    <section className={`${karte} border-rose-500/30`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-md bg-rose-600 px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-white">● Live now</span>
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-200">{twitch.live.titel}</p>
        <span className="text-xs text-slate-400">{twitch.live.zuschauer.toLocaleString()} viewers · {twitch.live.spiel}</span>
      </div>
      <div className="mt-4 overflow-hidden rounded-xl border border-zinc-800 bg-black">
        <iframe title={`twitch.tv/${twitch.login}`} className="aspect-video w-full" allowFullScreen
          src={`https://player.twitch.tv/?channel=${encodeURIComponent(twitch.login)}&parent=${parent}&muted=true`} />
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ Leaderboard */

export interface Zeile {
  rang: number; punkte: number; platzPunkte: number; elimPunkte: number; elims: number; siege: number; schaden: number | null; schnittPlatz: number | null;
  spieler: Array<{ name: string; elims: number; schaden: number | null }>;
  spiele: Array<{ nr: number; platz: number | null; elims: number; punkte: number }>;
}

export function Bestenliste({ zeilen, spieleZahl, solo }: { zeilen: Zeile[]; spieleZahl: number; solo: boolean }) {
  const [alle, setAlle] = useState(false);
  const nummern = useMemo(() => [...new Set(zeilen.flatMap((z) => z.spiele.map((s) => s.nr)))].sort((a, b) => a - b), [zeilen]);
  if (!zeilen.length) return <p className="text-sm text-slate-400">No results yet - the leaderboard fills after game 1.</p>;
  const zeigen = alle ? zeilen : zeilen.slice(0, 25);
  return (
    <div>
      <div className="overflow-x-auto rounded-xl border border-zinc-800">
        <table className="w-full text-sm">
          <thead className="bg-zinc-950/80 text-[11px] uppercase tracking-[0.12em] text-slate-500">
            <tr>
              <th className="px-2 py-2 text-left sm:px-3">#</th>
              <th className="px-3 py-2 text-left">{solo ? 'Player' : 'Team'}</th>
              <th className="px-3 py-2 text-right">Points</th>
              <th className="hidden px-3 py-2 text-right sm:table-cell">Wins</th>
              <th className="px-3 py-2 text-right">Elims</th>
              <th className="hidden px-3 py-2 text-right sm:table-cell">Avg place</th>
              {nummern.map((n) => <th key={n} className="hidden px-2 py-2 text-right md:table-cell">G{n}</th>)}
            </tr>
          </thead>
          <tbody>
            {zeigen.map((z, i) => (
              <tr key={i} className="border-t border-zinc-800/80 odd:bg-white/[0.02]">
                <td className={`px-2 py-2 font-extrabold sm:px-3 tabular-nums ${z.rang === 1 ? 'text-amber-300' : z.rang <= 3 ? 'text-sky-300' : 'text-slate-400'}`}>{z.rang}</td>
                <td className="px-3 py-2 font-semibold text-slate-100">{z.spieler.map((s) => s.name).join(' · ')}</td>
                <td className="px-3 py-2 text-right font-extrabold tabular-nums text-sky-300">{z.punkte}</td>
                <td className="hidden px-3 py-2 text-right tabular-nums text-slate-300 sm:table-cell">{z.siege}</td>
                <td className="px-3 py-2 text-right tabular-nums text-slate-300">{z.elims}</td>
                <td className="hidden px-3 py-2 text-right tabular-nums text-slate-400 sm:table-cell">{z.schnittPlatz ?? '–'}</td>
                {nummern.map((n) => {
                  const s = z.spiele.find((x) => x.nr === n);
                  return <td key={n} className="hidden px-2 py-2 text-right text-xs tabular-nums text-slate-400 md:table-cell" title={s ? `#${s.platz ?? '?'} · ${s.elims} elims · ${s.punkte} pts` : 'did not play'}>{s ? `#${s.platz ?? '?'}` : '–'}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        {nummern.length} of {spieleZahl} game{spieleZahl === 1 ? '' : 's'} counted · ties: wins, then elims per game, then average placement (like Epic).
        {zeilen.length > 25 && <button type="button" onClick={() => setAlle(!alle)} className="ml-2 font-semibold text-sky-400 hover:underline">{alle ? 'Show top 25' : `Show all ${zeilen.length}`}</button>}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------ Drop Map */

export interface Drop {
  bild: string | null;
  formen: SolosFenster['formen'];
  teams: Array<{ name: string | null; spieler: string[]; form: number | null; umkaempft: boolean }>;
}

export function DropMap({ drop, titel, solo, eigener, setzen }: {
  drop: Drop; titel: string; solo: boolean;
  /** Der eigene Drop (Prozent), wenn man bestaetigt angemeldet ist - sonst undefined (dann keine Auswahl). */
  eigener?: { x: number; y: number } | null;
  setzen?: (p: { x: number; y: number } | null) => Promise<boolean>;
}) {
  const [waehlen, setWaehlen] = useState(false);
  const [punkt, setPunkt] = useState<{ x: number; y: number } | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const fenster = useMemo<SolosFenster>(() => ({ windowId: `creator:${titel}`, name: titel, art: 'finale', start: null, end: null, spieler: [], formen: drop.formen }), [drop.formen, titel]);
  const ohne = drop.teams.filter((t) => t.form === null);
  if (!drop.bild) return <p className="text-sm text-slate-400">No map picked for this session yet.</p>;
  return (
    <div>
      {setzen && eigener !== undefined && (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3">
          <p className="min-w-0 flex-1 text-sm text-sky-100">{eigener ? `Your ${solo ? '' : 'team’s '}drop spot is set. Others see it on the map.` : `Claim your ${solo ? '' : 'team’s '}drop spot - one ${solo ? 'player' : 'team'} = dark, two or more = red (contested).`}</p>
          <button type="button" className={knopf} onClick={() => { setWaehlen(!waehlen); setPunkt(null); }}>{waehlen ? 'Cancel' : eigener ? 'Change drop spot' : 'Claim drop spot'}</button>
          {eigener && !waehlen && <button type="button" disabled={laeuft} className="text-xs font-semibold text-slate-400 hover:text-rose-400" onClick={async () => { setLaeuft(true); await setzen(null); setLaeuft(false); }}>Remove</button>}
        </div>
      )}
      {waehlen && setzen ? (
        <div>
          <p className="mb-2 text-xs text-slate-400">Click on the map where you land{punkt ? ', then confirm' : ''}.</p>
          <div className="relative mx-auto aspect-square w-full max-w-[760px] cursor-crosshair overflow-hidden rounded-2xl border border-zinc-800 bg-[#0b3a66]"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setPunkt({ x: Math.round(((e.clientX - r.left) / r.width) * 10000) / 100, y: Math.round(((e.clientY - r.top) / r.height) * 10000) / 100 });
            }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={drop.bild} alt="" draggable={false} className="absolute inset-0 h-full w-full select-none object-cover" />
            <svg viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 h-full w-full">
              {drop.formen.map((f, i) => (
                <polygon key={i} points={f.punkte.map((q) => `${q.x},${q.y}`).join(' ')} fill={(f.teams ?? 1) > 1 ? 'rgba(220,38,38,.45)' : 'rgba(9,9,11,.55)'} stroke="rgba(255,255,255,.5)" strokeWidth=".15" />
              ))}
              {punkt && <><circle cx={punkt.x} cy={punkt.y} r="1.6" fill="#38bdf8" stroke="#fff" strokeWidth=".35" /><circle cx={punkt.x} cy={punkt.y} r="3.5" fill="none" stroke="#38bdf8" strokeWidth=".3" /></>}
            </svg>
          </div>
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" disabled={!punkt || laeuft} className={knopf} onClick={async () => {
              if (!punkt) return;
              setLaeuft(true);
              if (await setzen(punkt)) { setWaehlen(false); setPunkt(null); }
              setLaeuft(false);
            }}>Confirm drop spot</button>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl">
          <Karte f={fenster} bild={drop.bild} rotAb={2} verteilen />
        </div>
      )}
      {ohne.length > 0 && (
        <p className="mt-3 text-xs text-slate-500">No drop spot yet: {ohne.map((t) => t.name ?? t.spieler.join(' + ')).join(' · ')}</p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ Endkarte eines Spiels */

export interface Endkarte {
  landungen: Array<{ name: string; x: number; y: number; sieger: boolean }>;
  sieger: Array<{ name: string; x: number; y: number }>;
  zonen: Array<{ x: number; y: number; r: number }>;
}

/**
 * Die letzten Zonen (Kreise), wo gelandet wurde (Punkte; Sieger gold) und wo das Siegerteam das Spiel beendete (Stern). Gezeigt wird der Ausschnitt um
 * alle Punkte und Zonen (mit Rand, quadratisch) - die ganze Karte hat viel Meer, die Endzone waere sonst winzig.
 */
export function EndKarte({ bild, k }: { bild: string; k: Endkarte }) {
  const punkte = [...k.landungen, ...k.sieger, ...k.zonen.map((z) => ({ x: z.x, y: z.y }))];
  const xs = punkte.map((p) => p.x); const ys = punkte.map((p) => p.y);
  const rand = 4;
  const x0 = Math.max(0, Math.min(...xs, 100) - rand); const x1 = Math.min(100, Math.max(...xs, 0) + rand);
  const y0 = Math.max(0, Math.min(...ys, 100) - rand); const y1 = Math.min(100, Math.max(...ys, 0) + rand);
  const seite = Math.max(20, x1 - x0, y1 - y0);
  const vx = Math.min(Math.max(0, (x0 + x1) / 2 - seite / 2), 100 - seite);
  const vy = Math.min(Math.max(0, (y0 + y1) / 2 - seite / 2), 100 - seite);
  const m = seite / 100; // Groesse der Zeichen mit dem Ausschnitt mitnehmen
  const letzte = k.zonen.length - 1;
  return (
    <div>
      <svg viewBox={punkte.length ? `${vx} ${vy} ${seite} ${seite}` : '0 0 100 100'} className="mx-auto block aspect-square w-full max-w-[760px] rounded-2xl border border-zinc-800 bg-[#0b3a66]">
        <image href={bild} x="0" y="0" width="100" height="100" preserveAspectRatio="none" />
        {k.zonen.map((z, i) => (
          <circle key={i} cx={z.x} cy={z.y} r={Math.max(z.r, 0.15)} fill={i === letzte ? 'rgba(250,204,21,.28)' : 'rgba(8,8,12,.16)'}
            stroke={i === letzte ? '#facc15' : 'rgba(255,255,255,.7)'} strokeWidth={(i === letzte ? 0.4 : 0.25) * m} />
        ))}
        {k.landungen.map((l, i) => (
          <circle key={`l${i}`} cx={l.x} cy={l.y} r={(l.sieger ? 1 : 0.6) * m} fill={l.sieger ? '#fbbf24' : '#38bdf8'} stroke="#09090b" strokeWidth={0.2 * m}><title>{`${l.name} landed here`}</title></circle>
        ))}
        {k.sieger.map((s, i) => (
          <text key={`s${i}`} x={s.x} y={s.y + 1.1 * m} textAnchor="middle" fontSize={3.2 * m} fill="#fbbf24" stroke="#09090b" strokeWidth={0.25 * m}><title>{`${s.name} - end of the game`}</title>★</text>
        ))}
      </svg>
      <p className="mt-2 text-xs text-slate-500">
        <span className="text-sky-300">●</span> landing spots ({k.landungen.length}) · <span className="text-amber-300">●</span> winners&apos; landing · <span className="text-amber-300">★</span> where the winners ended the game · circles: last zones{k.zonen.length ? '' : ' (none in the replay)'}
      </p>
    </div>
  );
}
