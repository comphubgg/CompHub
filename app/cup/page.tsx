'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Fusszeile from '@/app/components/Fusszeile';
import { useDiscordEinladung } from '@/app/components/DiscordKnopf';
import { sichtbarerTakt } from '@/app/lib/takt';
import type { cupAuskunft } from '@/lib/comphubCup';
import CupAdmin from './CupAdmin';
import DropKarte from '@/app/components/drop/DropKarte';

/*
 * COMPHUB CUP #1 (Betreiber, 30.11.2026): die Seite ist die Mitte. Fuer alle sichtbar; Anmelden mit CompHub-Konto und
 * bestaetigtem Epic-Konto, danach zuerst die Modus-Abstimmung (live). Drop Map, Statistik, Leaderboard und Streams stehen
 * schon da, bleiben aber gesperrt, bis der Admin den Cup-Tag freischaltet. Der Admin sieht unten seine Tafel (CupAdmin).
 * Stil der Live-Seite: zinc-950, Karten zinc-900, Akzent sky - der Cup in Gold (amber).
 */

export type Auskunft = Awaited<ReturnType<typeof cupAuskunft>>;
type Modus = 'solo' | 'duo' | 'trio' | 'squad';

const MODI: Array<{ id: Modus; name: string; plaetze: string }> = [
  { id: 'solo', name: 'Solos', plaetze: '100 players' },
  { id: 'duo', name: 'Duos', plaetze: '50 teams' },
  { id: 'trio', name: 'Trios', plaetze: '33 teams' },
  { id: 'squad', name: 'Squads', plaetze: '25 teams' },
];
const X_KONTO = 'CompHub_gg';

const karte = 'rounded-2xl border border-zinc-800 bg-zinc-900/85 p-5 sm:p-6';
const goldKnopf = 'inline-flex items-center justify-center gap-2 rounded-full bg-amber-400 px-6 py-3 text-sm font-bold text-zinc-950 shadow-lg shadow-amber-400/20 transition hover:-translate-y-0.5 hover:bg-amber-300 disabled:opacity-50';
const randKnopf = 'inline-flex items-center justify-center gap-2 rounded-full border border-zinc-700 bg-zinc-900/80 px-6 py-3 text-sm font-bold text-slate-200 transition hover:-translate-y-0.5 hover:border-amber-400/70 hover:text-amber-300';

function Hinweis() {
  // Rueckmeldungen der Verknuepfungen (?epic=…, ?twitch=…, ?discord=…) - einmal anzeigen.
  const [text, setText] = useState<string | null>(null);
  useEffect(() => { void Promise.resolve().then(() => {
    const p = new URLSearchParams(window.location.search);
    const t = p.get('twitch'); const d = p.get('discord'); const e = p.get('epic');
    const dienst = t ? 'Twitch' : d ? 'Discord' : '';
    const wert = t ?? d;
    if (dienst && wert) {
      setText(wert === 'verknuepft' ? `${dienst} linked to your CompHub account ✓`
        : wert === 'anderes-konto' ? `This ${dienst} account is already linked to another CompHub account. Write in #cup-support on Discord.`
          : `Sign in to your CompHub account first, then link ${dienst}.`);
    } else if (e) {
      setText(e === 'verbunden' ? 'Epic account verified ✓'
        : e === 'vergeben' ? 'This Epic account is already linked to another CompHub account. Write in #cup-support on Discord.'
          : 'Epic verification did not go through. Try again, or write in #cup-support on Discord.');
    }
  }); }, []);
  if (!text) return null;
  return <div className="mx-auto mb-6 max-w-3xl rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-center text-sm text-amber-200">{text}</div>;
}

function Gesperrt({ titel, text, icon }: { titel: string; text: string; icon: string }) {
  return (
    <div className={`${karte} relative overflow-hidden`}>
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-zinc-800 text-xl" aria-hidden>{icon}</span>
        <h3 className="schrift-anzeige text-lg font-bold">{titel}</h3>
        <span className="ml-auto rounded-full border border-zinc-700 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">🔒 Locked</span>
      </div>
      <p className="mt-3 text-sm text-slate-400">{text}</p>
      <p className="mt-4 rounded-lg border border-dashed border-zinc-700 px-3 py-6 text-center text-sm font-semibold text-slate-500">This cup hasn&apos;t started yet</p>
    </div>
  );
}

export default function CupSeite() {
  const [stand, setStand] = useState<Auskunft | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const [mitspieler, setMitspieler] = useState('');
  const [bedingungen, setBedingungen] = useState(false);
  const [bearbeiten, setBearbeiten] = useState(false);
  const einladung = useDiscordEinladung();

  const holen = useCallback(async () => {
    try {
      const r = await fetch('/api/comphub-cup', { cache: 'no-store', credentials: 'include' });
      if (r.ok) setStand(await r.json());
    } catch { /* beim naechsten Takt */ }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(holen);
    // Zaehler live: alle 20 Sekunden, nur bei sichtbarem Tab (app/lib/takt).
    return sichtbarerTakt(() => { void holen(); }, 20_000);
  }, [holen]);

  // Cup-Tag: solange die Hand oben ist oder der Bot arbeitet, alle 4 s (der Stand des Lobby-Bots).
  const lobbyLaeuft = Boolean(stand?.ich?.hand || (stand?.ich?.lobby && !['fertig', 'fehler', 'abgebrochen'].includes(stand.ich.lobby.zustand)));
  useEffect(() => {
    if (!lobbyLaeuft) return;
    return sichtbarerTakt(() => { void holen(); }, 4_000);
  }, [lobbyLaeuft, holen]);

  const schicke = async (koerper: Record<string, unknown>) => {
    setLaeuft(true); setFehler(null);
    try {
      const r = await fetch('/api/comphub-cup', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(koerper),
      });
      const j = await r.json().catch(() => ({}));
      if (j?.stand) setStand(j.stand);
      if (!j?.ok) setFehler(j?.fehler ?? 'That did not work - please try again.');
      return Boolean(j?.ok);
    } catch {
      setFehler('No connection - please try again.');
      return false;
    } finally { setLaeuft(false); }
  };

  const ich = stand?.ich ?? null;
  const meine = ich?.anmeldung ?? null;
  const offen = stand?.phase !== 'geschlossen';
  const follower = stand?.follower ?? null;
  const ziel = stand?.ziel ?? 500;
  const anteil = follower ? Math.min(100, Math.round((follower / ziel) * 100)) : 0;
  const zahl = stand?.stimmen.zahl as Record<Modus, number> | undefined;
  const gesamt = stand?.stimmen.gesamt ?? 0;
  const gewonnen = stand?.modus ? MODI.find((m) => m.id === stand.modus) : null;

  /* ------------------------------------------------------------ Die Abstimmung */
  const abstimmung = (darf: boolean) => (
    <div id="vote" className="scroll-mt-24">
      {/* Betreiber 30.11.2026: "wo genau soll ich hier voten?" - sagen, was zu tun ist. */}
      {offen && (
        <p className={`mb-3 text-sm font-semibold ${darf ? 'text-amber-300' : 'text-slate-300'}`}>
          {darf ? '👇 Tap a mode to vote - you can change it until the vote closes.' : '🔒 Register above first - then tap a mode here to vote.'}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {MODI.map((m) => {
          const n = zahl?.[m.id] ?? 0;
          const prozent = gesamt ? Math.round((n / gesamt) * 100) : 0;
          const gewaehlt = meine?.stimme === m.id;
          const sieger = stand?.modus === m.id;
          return (
            <button key={m.id} type="button" disabled={!darf || laeuft}
              onClick={() => void schicke({ was: 'stimme', modus: m.id })}
              className={`relative overflow-hidden rounded-2xl border px-4 py-4 text-left transition ${gewaehlt || sieger
                ? 'border-amber-400 bg-amber-400/10' : 'border-zinc-800 bg-zinc-950/60'} ${darf ? 'hover:border-amber-400/70' : 'cursor-default'}`}>
              <span className="absolute inset-y-0 left-0 bg-amber-400/10" style={{ width: `${prozent}%` }} aria-hidden />
              <span className="relative block schrift-anzeige text-lg font-extrabold">{m.name}{(gewaehlt || sieger) && <span className="ml-1 text-amber-300">✓</span>}</span>
              <span className="relative block text-xs text-slate-400">{m.plaetze}</span>
              <span className="relative mt-2 block text-sm font-bold tabular-nums text-amber-300">{n} vote{n === 1 ? '' : 's'} · {prozent}%</span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-slate-500">
        {offen
          ? `${gesamt} vote${gesamt === 1 ? '' : 's'} so far · live count · ${darf ? 'one vote, change it any time until the vote closes' : 'register to vote'}`
          : `The vote is closed${gewonnen ? ` - ${gewonnen.name} it is` : ''}.`}
      </p>
    </div>
  );

  /* ------------------------------------------------------------ Anmelden: je nach Stand */
  const anmeldung = () => {
    if (!stand) return <p className="text-sm text-slate-400">Loading…</p>;
    if (!ich) {
      return (
        <div>
          <p className="text-sm text-slate-300">You need a free CompHub account with a verified Epic account to register.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href="/sign-in?weiter=/cup" prefetch={false} className={goldKnopf}>Create account / Sign in</Link>
          </div>
        </div>
      );
    }
    if (!ich.epicVerifiziert) {
      return (
        <div>
          <p className="text-sm text-slate-300">Signed in as <b>{ich.name}</b>. Next: verify your Epic account - the cup is played on it.</p>
          <p className="mt-1 text-xs text-slate-500">Official Epic Games login - CompHub never sees your password.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <a href="/api/auth/epic/authorize?zurueck=/cup" className={goldKnopf}>Connect Epic Games</a>
          </div>
        </div>
      );
    }
    if (!meine || bearbeiten) {
      const neu = !meine;
      return (
        <form onSubmit={async (e) => {
          e.preventDefault();
          if (await schicke({ was: 'anmelden', mitspieler, bedingungen })) { setBearbeiten(false); setBedingungen(false); }
        }}>
          <p className="text-sm text-slate-300">Epic account: <b className="text-slate-100">{ich.epicName ?? 'verified'}</b> <span className="text-emerald-400">✓ verified</span></p>
          {neu && !offen && <p className="mt-2 text-sm text-amber-200">The selection is done - you can still register for the waiting list.</p>}
          <label className="mt-4 block text-sm font-semibold text-slate-200" htmlFor="mitspieler">Teammates (optional)</label>
          <input id="mitspieler" value={mitspieler} onChange={(e) => setMitspieler(e.target.value)} maxLength={80}
            placeholder="Their Epic names, separated by commas"
            className="mt-1.5 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-3 text-sm text-slate-100 placeholder:text-slate-600 focus:border-amber-400 focus:outline-none" />
          <p className="mt-1 text-xs text-slate-500">Leave it empty if you play alone or want to be teamed up with other registered players. Up to 3 names - they register too, and you stay together as far as the voted mode allows. If Solos wins, this field is ignored.</p>
          {neu && (
            <label className="mt-4 flex items-start gap-3 text-sm text-slate-300">
              <input type="checkbox" checked={bedingungen} onChange={(e) => setBedingungen(e.target.checked)} className="mt-1 h-4 w-4 accent-amber-400" />
              <span>I follow <a href={`https://x.com/${X_KONTO}`} target="_blank" rel="noreferrer" className="font-semibold text-amber-300 hover:underline">@{X_KONTO}</a> on X, liked + reposted the cup post, tagged 2 friends and joined the <a href={einladung} target="_blank" rel="noreferrer" className="font-semibold text-amber-300 hover:underline">CompHub Discord</a>.</span>
            </label>
          )}
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="submit" disabled={laeuft || (neu && !bedingungen)} className={goldKnopf}>{neu ? 'Register' : 'Save teammates'}</button>
            {!neu && <button type="button" onClick={() => setBearbeiten(false)} className={randKnopf}>Cancel</button>}
          </div>
        </form>
      );
    }
    return (
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-emerald-500/15 text-lg text-emerald-400" aria-hidden>✓</span>
          <div>
            <p className="font-bold text-slate-100">You&apos;re registered{meine.platz ? ` - #${meine.platz} in sign-up order` : ''}</p>
            <p className="text-xs text-slate-400">Epic: {ich.epicName} · Teammates: {meine.mitspieler.length ? meine.mitspieler.join(', ') : 'none'}</p>
          </div>
        </div>
        {ich.stellung === 'drin' && <p className="mt-4 rounded-xl border border-amber-400/50 bg-amber-400/10 px-4 py-3 text-sm font-semibold text-amber-200">🏆 You&apos;re in! Watch #cup-announcements on Discord for date, time and check-in.</p>}
        {ich.stellung === 'drin' && ich.vorfreund && (
          <p className={`mt-3 rounded-xl border px-4 py-3 text-sm ${ich.vorfreund.zustand === 'ja' ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200' : ich.vorfreund.zustand === 'nein' || ich.vorfreund.zustand === 'voll' ? 'border-rose-500/40 bg-rose-500/10 text-rose-200' : 'border-sky-500/40 bg-sky-500/10 text-sky-200'}`}>
            🤝 {ich.vorfreund.text}
            {(ich.vorfreund.zustand === 'nein' || ich.vorfreund.zustand === 'anfrage') && (
              <button type="button" disabled={laeuft} onClick={() => void schicke({ was: 'freund-erneut' })} className="mt-2 block rounded-full border border-current px-3 py-1 text-xs font-bold hover:opacity-80">Send again</button>
            )}
          </p>
        )}
        {ich.stellung === 'warteliste' && <p className="mt-4 rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 py-3 text-sm text-sky-200">You&apos;re on the waiting list - if a spot opens up, you are next in line.</p>}
        {ich.stellung === 'drin' && stand.cupTag && (
          <div className="mt-4 rounded-xl border border-zinc-700 bg-zinc-950/60 px-4 py-4">
            <p className="text-sm font-bold text-slate-100">Cup day lobby</p>
            {stand.lobbyWeg.modus === 'eigen'
              ? <p className="mt-1 text-xs text-slate-400">Not in the lobby? Raise your hand - your CompHub lobby bot{ich.vorfreund?.botName ? <> (<b className="text-slate-200">{ich.vorfreund.botName}</b>)</> : null} sends you a party invite in Fortnite with the key already set. Accept it; once the bot has left the party, ready up. You never need the key.</p>
              : (
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-slate-400">
                  <li>Get into your party with your team - <b className="text-slate-200">you as party leader</b> - and raise your hand.</li>
                  <li>Your lobby bot{ich.vorfreund?.botName ? <> <b className="text-slate-200">{ich.vorfreund.botName}</b></> : null} <b className="text-slate-200">asks to join your party</b>: accept that notification in Fortnite (it is not the friend request).</li>
                  {stand.lobbyWeg.befoerdern && <li>When the bot is in your party: select it in the lobby → <b className="text-slate-200">Promote to Party Leader</b>. It sets the key and gives leader straight back.</li>}
                  <li>As soon as the bot has <b className="text-slate-200">left your party</b>, ready up. You never see the key. You get these steps by Discord DM too.</li>
                </ol>
              )}
            {ich.lobby && (
              <p className={`mt-3 rounded-lg border px-3 py-2 text-sm ${ich.lobby.zustand === 'fertig' ? 'border-emerald-500/50 text-emerald-200' : ich.lobby.zustand === 'fehler' ? 'border-rose-500/50 text-rose-200' : 'border-sky-500/50 text-sky-200'}`}>
                {ich.lobby.text}
                {ich.lobby.bot && <span className="block text-xs text-slate-400">Bot: <b className="text-slate-200">{ich.lobby.bot}</b>{ich.lobby.leiter ? ' · you will be party leader' : ''}</span>}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-3">
              {ich.hand
                ? <button type="button" disabled={laeuft} onClick={() => void schicke({ was: 'hand', runter: true })} className={randKnopf}>✋ Hand raised - lower it</button>
                : <button type="button" disabled={laeuft} onClick={() => void schicke({ was: 'hand' })} className={goldKnopf}>✋ Raise hand</button>}
            </div>
          </div>
        )}
        {meine.gruppe.length > 0 && <p className="mt-3 text-xs text-slate-400">Your group: you + {meine.gruppe.join(', ')}</p>}
        {meine.fehlen.length > 0 && <p className="mt-1 text-xs text-amber-200/80">Not registered yet: {meine.fehlen.join(', ')} - ask them to register too.</p>}

        <h3 className="mt-6 text-sm font-bold uppercase tracking-[0.16em] text-slate-400">{offen ? (meine.stimme ? 'Your vote' : 'Now vote the mode') : 'Mode'}</h3>
        <div className="mt-3">{abstimmung(offen)}</div>

        <h3 className="mt-6 text-sm font-bold uppercase tracking-[0.16em] text-slate-400">Optional</h3>
        <div className="mt-3 flex flex-wrap gap-3">
          {ich.discord
            ? <span className="rounded-full border border-emerald-500/40 px-4 py-2 text-xs font-semibold text-emerald-300">Discord linked ✓ - you get a DM when you&apos;re selected</span>
            : <a href="/api/auth/discord/authorize?zweck=verknuepfen&zurueck=/cup" className={randKnopf}>Link Discord (DM when you&apos;re selected)</a>}
          {ich.twitch
            ? <span className="rounded-full border border-emerald-500/40 px-4 py-2 text-xs font-semibold text-emerald-300">Twitch linked ✓ twitch.tv/{ich.twitch}</span>
            : <a href="/api/auth/twitch/authorize?zweck=verknuepfen&zurueck=/cup" className={randKnopf}>Link Twitch (cup-day streams)</a>}
        </div>
        <div className="mt-5 flex flex-wrap gap-4 text-xs">
          {offen && <button type="button" onClick={() => { setMitspieler(meine.mitspieler.join(', ')); setBearbeiten(true); }} className="font-semibold text-slate-400 hover:text-amber-300">Edit teammates</button>}
          <button type="button" disabled={laeuft} onClick={() => { if (window.confirm('Withdraw your registration? Your place in the sign-up order is lost.')) void schicke({ was: 'zurueckziehen' }); }}
            className="font-semibold text-slate-500 hover:text-rose-400">Withdraw</button>
        </div>
      </div>
    );
  };

  return (
    <main className="min-h-screen bg-zinc-950 text-slate-100">
      {/* ------------------------------------------------------------ Kopf */}
      <section className="relative isolate overflow-hidden px-4 pb-14 pt-24 sm:pt-28">
        <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,rgba(251,191,36,0.16),transparent_60%)]" aria-hidden />
        <Hinweis />
        <div className="mx-auto max-w-4xl text-center">
          <p className="inline-flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.24em] text-amber-300">
            🏆 Official community cup
          </p>
          <h1 className="schrift-anzeige mt-6 text-5xl font-extrabold leading-[0.95] tracking-tight sm:text-7xl">
            <span className="text-amber-400">COMPHUB</span> CUP #1
          </h1>
          <p className="schrift-anzeige mt-6 text-6xl font-extrabold tabular-nums text-amber-300 sm:text-8xl">$100</p>
          <p className="mt-1 text-sm font-semibold uppercase tracking-[0.2em] text-slate-400">prize pool · 5 games · you vote the mode</p>

          <div className="mx-auto mt-8 max-w-xl rounded-2xl border border-zinc-800 bg-zinc-900/85 p-5 text-left">
            <p className="text-sm font-semibold text-slate-200">
              🔓 Starts when <a href={`https://x.com/${X_KONTO}`} target="_blank" rel="noreferrer" className="text-amber-300 hover:underline">@{X_KONTO}</a> reaches <b>{ziel} followers</b> on X
            </p>
            {follower !== null && offen && (
              <>
                <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-zinc-800">
                  <div className="h-full rounded-full bg-amber-400 transition-all" style={{ width: `${anteil}%` }} />
                </div>
                <p className="mt-1.5 text-xs tabular-nums text-slate-400">{follower} / {ziel} followers</p>
              </>
            )}
            {!offen && <p className="mt-2 text-sm font-bold text-amber-300">🎉 Reached - the cup is on{gewonnen ? ` (${gewonnen.name})` : ''}!</p>}
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <a href="#register" className={goldKnopf}>{meine ? 'My registration' : 'Register now'}</a>
            <a href={`https://x.com/${X_KONTO}`} target="_blank" rel="noreferrer" className={randKnopf}>Follow @{X_KONTO}</a>
            <a href={einladung} target="_blank" rel="noreferrer" className={randKnopf}>Join the Discord</a>
          </div>

          <div className="mx-auto mt-10 grid max-w-3xl grid-cols-2 gap-3 sm:grid-cols-4">
            {([
              [stand?.angemeldet ?? '–', 'Registered'],
              [stand ? gesamt : '–', 'Votes'],
              [gewonnen ? gewonnen.plaetze.split(' ')[0] : '25–100', gewonnen ? gewonnen.plaetze.split(' ')[1] : 'Slots'],
              ['5', 'Games'],
            ] as Array<[string | number, string]>).map(([wert, titel]) => (
              <div key={titel} className="rounded-2xl border border-zinc-800 bg-zinc-900/85 px-3 py-5 text-center">
                <p className="schrift-anzeige text-3xl font-extrabold tabular-nums text-amber-400">{wert}</p>
                <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">{titel}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-5xl space-y-10 px-4 pb-16">
        {/* ------------------------------------------------------------ Anmelden */}
        <section id="register" className={`${karte} scroll-mt-24 border-amber-400/30`}>
          <h2 className="schrift-anzeige text-2xl font-extrabold">Register</h2>
          <p className="mt-1 text-sm text-slate-400">Spots go by sign-up order. After registering you vote the mode.</p>
          {fehler && <p className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">{fehler}</p>}
          <div className="mt-5">{anmeldung()}</div>
        </section>

        {/* ------------------------------------------------------------ Abstimmung fuer alle (Zaehler) */}
        {!meine && (
          <section className={karte}>
            <h2 className="schrift-anzeige text-2xl font-extrabold">Mode vote</h2>
            <p className="mt-1 text-sm text-slate-400">Solos, Duos, Trios or Squads - registered players vote; it closes at {ziel} followers. Most votes wins.</p>
            <div className="mt-5">{abstimmung(false)}</div>
          </section>
        )}

        {/* ------------------------------------------------------------ Preise */}
        <section>
          <h2 className="schrift-anzeige text-2xl font-extrabold">Prizes</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {[
              ['👑', 'Every Victory Royale', 'Its share of $20 (split within the team) + lifetime CompHub VIP for every winner.'],
              ['🔟', 'Top 10', '3 months CompHub VIP for every player of the top 10 teams.'],
              ['💥', 'MVP', 'Most damage / best stats over the cup: +6 months CompHub VIP.'],
            ].map(([icon, titel, text]) => (
              <div key={titel} className={karte}>
                <p className="text-2xl" aria-hidden>{icon}</p>
                <h3 className="schrift-anzeige mt-2 text-lg font-bold text-amber-300">{titel}</h3>
                <p className="mt-1 text-sm text-slate-300">{text}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-500">$100 prize pool over 5 games: $20 per Victory Royale.</p>
        </section>

        {/* ------------------------------------------------------------ So geht es */}
        <section className={karte}>
          <h2 className="schrift-anzeige text-2xl font-extrabold">How it works</h2>
          <ol className="mt-4 grid gap-3 text-sm text-slate-300 sm:grid-cols-2">
            {[
              <>Follow <a href={`https://x.com/${X_KONTO}`} target="_blank" rel="noreferrer" className="font-semibold text-amber-300 hover:underline">@{X_KONTO}</a> on X, like + repost the cup post and tag 2 friends</>,
              <>Join the <a href={einladung} target="_blank" rel="noreferrer" className="font-semibold text-amber-300 hover:underline">CompHub Discord</a></>,
              <>Create a free CompHub account and verify your Epic account</>,
              <>Register here and vote the mode (Solos 100 · Duos 50 · Trios 33 · Squads 25)</>,
              <>At {ziel} followers the vote closes - spots go by sign-up order, everyone is notified (in or waiting list)</>,
              <>Selected teams claim their spot on the CompHub drop map - then 5 games in one custom lobby</>,
            ].map((schritt, i) => (
              <li key={i} className="flex gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-3">
                <span className="schrift-anzeige text-lg font-extrabold text-amber-400">{i + 1}</span>
                <span>{schritt}</span>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm text-slate-400">
            <b className="text-slate-200">Rules:</b> your own verified Epic account, no teaming, no stream sniping, no cheats or exploits, land on your marked drop spot. Breaking the rules means disqualification.
            {' '}Full rules in #fair-play on the <a href={einladung} target="_blank" rel="noreferrer" className="font-semibold text-amber-300 hover:underline">CompHub Discord</a>.
          </p>
        </section>

        {/* ------------------------------------------------------------ Cup-Tag: gesperrt bis zum Start */}
        <section>
          <h2 className="schrift-anzeige text-2xl font-extrabold">Cup day</h2>
          {stand?.cupTag ? (
            <div className="mt-4 space-y-4">
              {stand.karte && <a href={stand.karte} className={goldKnopf}>Open the drop map</a>}
              {stand.drop && (
                <div className={karte}>
                  <h3 className="schrift-anzeige mb-4 text-lg font-bold">Drop map</h3>
                  {/* Der gemeinsame Baustein (app/components/drop/DropKarte): ausgewaehlte Spieler mit bestaetigtem Epic-Konto waehlen ihre Form. */}
                  <DropKarte daten={stand.drop} solo={stand.modus === 'solo'} ansicht="spieler" eigenes={stand.drop.eigenes ?? null}
                    beanspruchen={stand.drop.eigenes ? (form) => schicke({ was: 'drop', form }) : undefined} laeuft={laeuft}
                    ohneRecht={!ich
                      ? <>🔐 <Link href="/sign-in?weiter=/cup" prefetch={false} className="font-semibold underline">Sign in</Link> and verify with Epic to claim your spot.</>
                      : !ich.epicVerifiziert
                        ? <>🔐 <b>Verify with Epic to claim your spot.</b> <a href="/api/auth/epic/authorize?zurueck=/cup" className="font-semibold underline">Connect Epic Games</a></>
                        : <>Only selected teams claim a drop spot - the map is read-only for you.</>} />
                </div>
              )}
              <div className={karte}>
                <h3 className="schrift-anzeige text-lg font-bold">Streams - watch party</h3>
                {stand.streams.length ? (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {stand.streams.map((s) => (
                      <div key={s.twitch} className="overflow-hidden rounded-xl border border-zinc-800 bg-black">
                        <iframe title={`twitch.tv/${s.twitch}`} className="aspect-video w-full" allowFullScreen
                          src={`https://player.twitch.tv/?channel=${encodeURIComponent(s.twitch)}&parent=${typeof window !== 'undefined' ? window.location.hostname : 'www.thecomphub.com'}&muted=true`} />
                        <Link href={`/streams?kanal=${encodeURIComponent(s.twitch)}`} prefetch={false} className="block px-3 py-2 text-xs font-semibold text-slate-300 hover:text-amber-300">{s.epic} · twitch.tv/{s.twitch} - open in Streams</Link>
                      </div>
                    ))}
                  </div>
                ) : <p className="mt-2 text-sm text-slate-400">No registered player with a linked Twitch yet.</p>}
              </div>
            </div>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Gesperrt icon="🗺️" titel="Drop map" text="Selected teams claim their landing spot on the CompHub drop map. One team = dark, two or more = red (contested)." />
              <Gesperrt icon="📊" titel="Statistics" text="Damage, eliminations and placements of every player over the 5 games." />
              <Gesperrt icon="🏅" titel="Leaderboard" text="The live leaderboard of the cup - Top 10 and MVP come from it." />
              <Gesperrt icon="📺" titel="Streams" text="Watch party: the Twitch streams of registered players who linked Twitch." />
            </div>
          )}
        </section>

        {stand?.admin && <CupAdmin stand={stand} neu={holen} />}
      </div>
      <Fusszeile />
    </main>
  );
}
