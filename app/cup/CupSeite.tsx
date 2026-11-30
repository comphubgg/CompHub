'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import Fusszeile from '@/app/components/Fusszeile';
import { useDiscordEinladung } from '@/app/components/DiscordKnopf';
import { sichtbarerTakt } from '@/app/lib/takt';
import type { cupAuskunft } from '@/lib/comphubCup';
import CupAdmin from './CupAdmin';
import CupReiter, { useCupReiter, type CupReiterEintrag } from './CupReiter';
import { CupHintergrund, CupKopf, Pokal } from './CupBuehne';
import DropKarte from '@/app/components/drop/DropKarte';
import CupLeaderboard from './tag/CupLeaderboard';
import CupStatistik, { CupSpielerStats } from './tag/CupStatistik';
import type { CupTagDaten } from './tag/typen';

/*
 * COMPHUB CUP #1 (Betreiber, 30.11.2026): die Seite ist die Mitte. Fuer alle sichtbar; Anmelden mit CompHub-Konto und bestaetigtem Epic-Konto,
 * danach die Modus-Abstimmung (live). Seit dem 30.11. abends in Reitern statt einer langen Seite (wie die Event-Seiten, Vorbild Fortnite Tracker):
 * Overview, Register, Vote, Prizes, Rules & FAQ - dann die Cup-Tag-Reiter Drop Map, Leaderboard, Statistics, Streams, die gesperrt (grau, Schloss)
 * bleiben, bis der Admin den Cup-Tag freischaltet. Der Admin hat einen eigenen Reiter mit seiner Tafel (CupAdmin) - nur er sieht ihn.
 * Stil: Hintergrund und Buehne wie /awards (CupBuehne), Grundfarben Navy und Himmelblau wie die ganze Seite, Gold nur als Effekt.
 */

export type Auskunft = Awaited<ReturnType<typeof cupAuskunft>>;
type Modus = 'solo' | 'duo' | 'trio' | 'squad';
type ReiterId = 'overview' | 'register' | 'vote' | 'prizes' | 'rules' | 'drop' | 'leaderboard' | 'stats' | 'streams' | 'admin';
const REITER_IDS: readonly ReiterId[] = ['overview', 'register', 'vote', 'prizes', 'rules', 'drop', 'leaderboard', 'stats', 'streams', 'admin'];

const MODI: Array<{ id: Modus; name: string; plaetze: string }> = [
  { id: 'solo', name: 'Solos', plaetze: '100 players' },
  { id: 'duo', name: 'Duos', plaetze: '50 teams' },
  { id: 'trio', name: 'Trios', plaetze: '33 teams' },
  { id: 'squad', name: 'Squads', plaetze: '25 teams' },
];
const X_KONTO = 'CompHub_gg';

const karte = 'cup-box p-5 sm:p-7';
const innen = 'cup-box-innen';
const hauptKnopf = 'inline-flex items-center justify-center gap-2 rounded-full bg-sky-500 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-sky-500/25 transition hover:-translate-y-0.5 hover:bg-sky-400 disabled:translate-y-0 disabled:opacity-50';
const randKnopf = 'inline-flex items-center justify-center gap-2 rounded-full border border-slate-500/60 bg-slate-950/60 px-6 py-3 text-sm font-bold text-slate-100 backdrop-blur transition hover:-translate-y-0.5 hover:border-sky-400 hover:text-sky-300';
const kleinRand = 'inline-flex items-center justify-center gap-2 rounded-full border border-slate-500/60 bg-slate-950/60 px-4 py-2 text-xs font-bold text-slate-100 transition hover:border-sky-400 hover:text-sky-300';
const textLink = 'font-semibold text-sky-300 hover:text-sky-200 hover:underline';
const ueberschrift = 'schrift-anzeige text-2xl font-extrabold tracking-tight sm:text-3xl';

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
  return <div className="relative z-10 mx-auto mb-6 max-w-3xl rounded-xl border border-sky-400/40 bg-sky-400/10 px-4 py-3 text-center text-sm text-sky-100 backdrop-blur">{text}</div>;
}

function Gesperrt({ titel, text, icon }: { titel: string; text: string; icon: string }) {
  return (
    <div className={`${karte} relative overflow-hidden`}>
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 place-items-center rounded-xl border border-sky-400/20 bg-slate-900 text-xl grayscale" aria-hidden>{icon}</span>
        <h2 className="schrift-anzeige text-xl font-bold text-slate-200">{titel}</h2>
        <span className="ml-auto rounded-full border border-slate-600 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">🔒 Locked</span>
      </div>
      <p className="mt-3 text-sm text-slate-400">{text}</p>
      <div className={`${innen} mt-5 grid place-items-center gap-2 border-dashed px-3 py-12 text-center`}>
        <span className="text-3xl opacity-60" aria-hidden>🔒</span>
        <p className="text-sm font-semibold text-slate-400">This cup hasn&apos;t started yet</p>
        <p className="text-xs text-slate-500">Unlocks on cup day.</p>
      </div>
    </div>
  );
}

/** Kopf eines Reiters: Kicker, Titel, Unterzeile. */
function Kopf({ kicker, titel, unter, rechts }: { kicker: string; titel: ReactNode; unter?: ReactNode; rechts?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end gap-x-6 gap-y-3">
      <div className="min-w-0 flex-1">
        <p className="cup-kicker text-[11px]">{kicker}</p>
        <h2 className={`${ueberschrift} mt-1.5`}>{titel}</h2>
        {unter && <p className="mt-1.5 max-w-2xl text-sm text-slate-400">{unter}</p>}
      </div>
      {rechts}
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
  const [reiter, setzeReiter] = useCupReiter(REITER_IDS, 'overview');
  const leisteAnker = useRef<HTMLDivElement | null>(null);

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

  /** Reiter wechseln; wer schon unter der Leiste ist, landet oben am Inhalt (sonst bleibt die Stelle). */
  const waehle = useCallback((id: ReiterId) => {
    setzeReiter(id);
    const anker = leisteAnker.current;
    if (!anker) return;
    const kopf = (document.querySelector('header.kopf') as HTMLElement | null)?.getBoundingClientRect().bottom ?? 0;
    const oben = anker.getBoundingClientRect().top + window.scrollY - Math.max(0, kopf);
    if (window.scrollY > oben) window.scrollTo({ top: oben });
  }, [setzeReiter]);

  // Alte Links mit Anker (/cup#register, /cup#vote) fuehren in den passenden Reiter; nach "Sign in to vote" zurueck zur Abstimmung.
  useEffect(() => {
    let nach: string | null = null;
    try { nach = window.sessionStorage.getItem('cup-nach-anmeldung'); window.sessionStorage.removeItem('cup-nach-anmeldung'); } catch { /* ohne */ }
    if (nach === 'vote') { window.history.replaceState(null, '', `${window.location.pathname}?tab=vote`); return; }
    const h = window.location.hash.replace('#', '');
    if (h === 'register' || h === 'vote') {
      window.history.replaceState(null, '', `${window.location.pathname}?tab=${h}`);
    }
  }, []);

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
  const cupTag = Boolean(stand?.cupTag);
  // Die Daten der Cup-Tag-Bausteine (app/cup/tag), sobald /api/comphub-cup sie am Cup-Tag mitliefert (Feld "tag", Form app/cup/tag/typen.ts).
  const tag = cupTag ? ((stand as (Auskunft & { tag?: CupTagDaten | null }) | null)?.tag ?? null) : null;

  /* ------------------------------------------------------------ Die Abstimmung */
  // Betreiber 30.11.2026: "wo kann ich hier voten? ich sehe keinen Knopf" - jedes CompHub-Konto hat eine Stimme (ohne Cup-Anmeldung),
  // und jede Kachel hat einen echten Knopf. Abgemeldet: "Sign in to vote", nach der Anmeldung zurueck in diesen Reiter.
  const meineStimme = (ich?.stimme ?? null) as Modus | null;
  const zumAnmelden = () => {
    try { window.sessionStorage.setItem('cup-nach-anmeldung', 'vote'); } catch { /* dann eben die Uebersicht */ }
  };
  const abstimmung = () => (
    <div>
      {offen && (
        <p className="mb-4 text-sm font-semibold text-sky-100">👇 Pick a mode - one vote per account, you can change it until the vote closes.</p>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {MODI.map((m) => {
          const n = zahl?.[m.id] ?? 0;
          const prozent = gesamt ? Math.round((n / gesamt) * 100) : 0;
          const gewaehlt = meineStimme === m.id;
          const sieger = stand?.modus === m.id;
          const knopf = 'mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-full px-3 py-2.5 text-sm font-bold transition disabled:cursor-default';
          return (
            <div key={m.id}
              className={`relative flex flex-col overflow-hidden rounded-2xl border px-4 pb-4 pt-5 transition sm:px-5 ${gewaehlt || sieger
                ? 'cup-gold-kante cup-gold-rand border-amber-300/50 bg-sky-500/10' : 'border-sky-400/15 bg-slate-950/55'}`}>
              <span className="absolute bottom-0 left-0 h-[3px] rounded-r-full bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,.8)] transition-all" style={{ width: `${prozent}%` }} aria-hidden />
              <span className="schrift-anzeige text-xl font-extrabold sm:text-2xl">{m.name}</span>
              <span className="block text-xs text-slate-400">{m.plaetze}</span>
              <span className="mt-3 block text-sm font-bold tabular-nums text-sky-200">{n} vote{n === 1 ? '' : 's'} · {prozent}%</span>
              <span className="flex-1" />
              {!offen ? (
                sieger ? <span className={`${knopf} border border-amber-300/60 text-amber-200`}>🏆 Winner</span> : null
              ) : !stand ? (
                <span className={`${knopf} border border-slate-700 text-slate-500`}>…</span>
              ) : !ich ? (
                <Link href="/sign-in?weiter=/cup" prefetch={false} onClick={zumAnmelden}
                  className={`${knopf} bg-sky-500 text-white shadow-lg shadow-sky-500/25 hover:bg-sky-400`}>Sign in to vote</Link>
              ) : gewaehlt ? (
                <span className={`${knopf} border border-amber-300/70 bg-amber-300/10 text-amber-100 shadow-[0_0_18px_rgba(251,191,36,.25)]`} aria-live="polite">✓ Your vote</span>
              ) : (
                <button type="button" disabled={laeuft} onClick={() => void schicke({ was: 'stimme', modus: m.id })}
                  className={`${knopf} ${meineStimme ? 'border border-slate-500/60 bg-slate-950/60 text-slate-100 hover:border-sky-400 hover:text-sky-300' : 'bg-sky-500 text-white shadow-lg shadow-sky-500/25 hover:-translate-y-0.5 hover:bg-sky-400'} disabled:opacity-50`}>
                  {meineStimme ? 'Change' : 'Vote'}<span className="sr-only"> {m.name}</span>
                </button>
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-xs text-slate-500">
        {offen
          ? `${gesamt} vote${gesamt === 1 ? '' : 's'} so far · live count · ${ich ? 'one vote per account, change it any time until the vote closes' : 'sign in to vote - no registration needed'}`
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
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href="/sign-in?weiter=/cup" prefetch={false} className={hauptKnopf}>Create account / Sign in</Link>
          </div>
        </div>
      );
    }
    if (!ich.epicVerifiziert) {
      return (
        <div>
          <p className="text-sm text-slate-300">Signed in as <b>{ich.name}</b>. Next: verify your Epic account - the cup is played on it.</p>
          <p className="mt-1 text-xs text-slate-500">Official Epic Games login - CompHub never sees your password.</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <a href="/api/auth/epic/authorize?zurueck=/cup" className={hauptKnopf}>Connect Epic Games</a>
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
          {neu && !offen && <p className="mt-2 text-sm text-sky-200">The selection is done - you can still register for the waiting list.</p>}
          <label className="mt-5 block text-sm font-semibold text-slate-200" htmlFor="mitspieler">Teammates (optional)</label>
          <input id="mitspieler" value={mitspieler} onChange={(e) => setMitspieler(e.target.value)} maxLength={80}
            placeholder="Their Epic names, separated by commas"
            className="mt-1.5 w-full rounded-xl border border-sky-400/20 bg-slate-950/80 px-4 py-3 text-sm text-slate-100 placeholder:text-slate-600 focus:border-sky-400 focus:outline-none" />
          <p className="mt-1.5 text-xs text-slate-500">Leave it empty if you play alone or want to be teamed up with other registered players. Up to 3 names - they register too, and you stay together as far as the voted mode allows. If Solos wins, this field is ignored.</p>
          {neu && (
            <label className="mt-5 flex items-start gap-3 text-sm text-slate-300">
              <input type="checkbox" checked={bedingungen} onChange={(e) => setBedingungen(e.target.checked)} className="mt-1 h-4 w-4 accent-sky-500" />
              <span>I follow <a href={`https://x.com/${X_KONTO}`} target="_blank" rel="noreferrer" className={textLink}>@{X_KONTO}</a> on X, liked + reposted the cup post, tagged 2 friends and joined the <a href={einladung} target="_blank" rel="noreferrer" className={textLink}>CompHub Discord</a>.</span>
            </label>
          )}
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="submit" disabled={laeuft || (neu && !bedingungen)} className={hauptKnopf}>{neu ? 'Register' : 'Save teammates'}</button>
            {!neu && <button type="button" onClick={() => setBearbeiten(false)} className={randKnopf}>Cancel</button>}
          </div>
        </form>
      );
    }
    return (
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-full bg-emerald-500/15 text-lg text-emerald-400 ring-1 ring-emerald-400/30" aria-hidden>✓</span>
          <div>
            <p className="font-bold text-slate-100">You&apos;re registered{meine.platz ? ` - #${meine.platz} in sign-up order` : ''}</p>
            <p className="text-xs text-slate-400">Epic: {ich.epicName} · Teammates: {meine.mitspieler.length ? meine.mitspieler.join(', ') : 'none'}</p>
          </div>
        </div>
        {ich.stellung === 'drin' && <p className="cup-gold-kante cup-gold-rand mt-5 rounded-xl border bg-slate-950/60 px-4 py-3 text-sm font-semibold text-slate-100">🏆 You&apos;re in! Watch #cup-announcements on Discord for date, time and check-in.</p>}
        {ich.stellung === 'drin' && ich.vorfreund && (
          <p className={`mt-3 rounded-xl border px-4 py-3 text-sm ${ich.vorfreund.zustand === 'ja' ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200' : ich.vorfreund.zustand === 'nein' || ich.vorfreund.zustand === 'voll' ? 'border-rose-500/40 bg-rose-500/10 text-rose-200' : 'border-sky-500/40 bg-sky-500/10 text-sky-200'}`}>
            🤝 {ich.vorfreund.text}
            {(ich.vorfreund.zustand === 'nein' || ich.vorfreund.zustand === 'anfrage') && (
              <button type="button" disabled={laeuft} onClick={() => void schicke({ was: 'freund-erneut' })} className="mt-2 block rounded-full border border-current px-3 py-1 text-xs font-bold hover:opacity-80">Send again</button>
            )}
          </p>
        )}
        {ich.stellung === 'warteliste' && <p className="mt-5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 py-3 text-sm text-sky-200">You&apos;re on the waiting list - if a spot opens up, you are next in line.</p>}
        {ich.stellung === 'drin' && stand.cupTag && (
          <div className={`${innen} mt-5 px-4 py-4`}>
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
                : <button type="button" disabled={laeuft} onClick={() => void schicke({ was: 'hand' })} className={hauptKnopf}>✋ Raise hand</button>}
            </div>
          </div>
        )}
        {meine.gruppe.length > 0 && <p className="mt-3 text-xs text-slate-400">Your group: you + {meine.gruppe.join(', ')}</p>}
        {meine.fehlen.length > 0 && <p className="mt-1 text-xs text-sky-200/80">Not registered yet: {meine.fehlen.join(', ')} - ask them to register too.</p>}

        <h3 className="mt-7 text-xs font-bold uppercase tracking-[0.18em] text-slate-400">{offen ? (meineStimme ? 'Your vote' : 'Now vote the mode') : 'Mode'}</h3>
        <div className={`${innen} mt-3 flex flex-wrap items-center gap-3 px-4 py-3`}>
          <p className="flex-1 text-sm text-slate-300">
            {meineStimme
              ? <>You voted <b className="text-white">{MODI.find((m) => m.id === meineStimme)?.name}</b>{offen ? ' - you can change it until the vote closes.' : '.'}</>
              : offen ? 'You have not voted yet - most votes wins.' : `The vote is closed${gewonnen ? ` - ${gewonnen.name} it is` : ''}.`}
          </p>
          <button type="button" onClick={() => waehle('vote')} className={offen && !meineStimme ? hauptKnopf : randKnopf}>{offen ? (meineStimme ? 'Change vote' : 'Vote now →') : 'See the vote'}</button>
        </div>

        <h3 className="mt-7 text-xs font-bold uppercase tracking-[0.18em] text-slate-400">Optional</h3>
        <div className="mt-3 flex flex-wrap gap-3">
          {ich.discord
            ? <span className="rounded-full border border-emerald-500/40 px-4 py-2 text-xs font-semibold text-emerald-300">Discord linked ✓ - you get a DM when you&apos;re selected</span>
            : <a href="/api/auth/discord/authorize?zweck=verknuepfen&zurueck=/cup" className={randKnopf}>Link Discord (DM when you&apos;re selected)</a>}
          {ich.twitch
            ? <span className="rounded-full border border-emerald-500/40 px-4 py-2 text-xs font-semibold text-emerald-300">Twitch linked ✓ twitch.tv/{ich.twitch}</span>
            : <a href="/api/auth/twitch/authorize?zweck=verknuepfen&zurueck=/cup" className={randKnopf}>Link Twitch (cup-day streams)</a>}
        </div>
        <div className="mt-6 flex flex-wrap gap-4 text-xs">
          {offen && <button type="button" onClick={() => { setMitspieler(meine.mitspieler.join(', ')); setBearbeiten(true); }} className="font-semibold text-slate-400 hover:text-sky-300">Edit teammates</button>}
          <button type="button" disabled={laeuft} onClick={() => { if (window.confirm('Withdraw your registration? Your place in the sign-up order is lost.')) void schicke({ was: 'zurueckziehen' }); }}
            className="font-semibold text-slate-500 hover:text-rose-400">Withdraw</button>
        </div>
      </div>
    );
  };

  /* ------------------------------------------------------------ Bausteine der Reiter */
  const zielKarte = (
    <div className={`${karte} relative overflow-hidden`}>
      <p className="cup-kicker text-[11px]">Status</p>
      <p className="mt-2 text-base font-semibold text-slate-100 sm:text-lg">
        🔓 Starts when <a href={`https://x.com/${X_KONTO}`} target="_blank" rel="noreferrer" className={textLink}>@{X_KONTO}</a> reaches <b className="text-white">{ziel} followers</b> on X
      </p>
      {follower !== null && offen && (
        <>
          <div className="mt-4 h-3 overflow-hidden rounded-full bg-slate-800/80 ring-1 ring-sky-400/10">
            <div className="relative h-full rounded-full bg-gradient-to-r from-sky-600 via-sky-400 to-sky-300 shadow-[0_0_16px_rgba(56,189,248,.55)] transition-all" style={{ width: `${anteil}%` }}>
              <span className="absolute right-0 top-1/2 h-4 w-4 -translate-y-1/2 translate-x-1/2 rounded-full bg-amber-200 shadow-[0_0_14px_4px_rgba(251,191,36,.55)]" aria-hidden />
            </div>
          </div>
          <p className="mt-2 flex justify-between text-xs tabular-nums text-slate-400"><span><b className="text-slate-200">{follower}</b> / {ziel} followers</span><span>{anteil}%</span></p>
        </>
      )}
      {!offen && <p className="mt-3 text-sm font-bold text-sky-200">🎉 Reached - the cup is on{gewonnen ? ` (${gewonnen.name})` : ''}!</p>}
      <div className="mt-5 flex flex-wrap gap-2.5">
        <a href={`https://x.com/${X_KONTO}`} target="_blank" rel="noreferrer" className={kleinRand}>Follow @{X_KONTO}</a>
        <a href={einladung} target="_blank" rel="noreferrer" className={kleinRand}>Join the Discord</a>
      </div>
    </div>
  );

  const kacheln = (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {([
        [stand?.angemeldet ?? '–', 'Registered'],
        [stand ? gesamt : '–', 'Votes'],
        [gewonnen ? gewonnen.plaetze.split(' ')[0] : '25–100', gewonnen ? gewonnen.plaetze.split(' ')[1] : 'Slots'],
        ['5', 'Games'],
      ] as Array<[string | number, string]>).map(([wert, titel]) => (
        <div key={titel} className="cup-box px-3 py-5 text-center">
          <p className="schrift-anzeige whitespace-nowrap text-2xl font-extrabold tabular-nums text-white sm:text-3xl">{wert}</p>
          <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-sky-300/80">{titel}</p>
        </div>
      ))}
    </div>
  );

  const SCHRITTE: ReactNode[] = [
    <>Follow <a key="x" href={`https://x.com/${X_KONTO}`} target="_blank" rel="noreferrer" className={textLink}>@{X_KONTO}</a> on X, like + repost the cup post and tag 2 friends</>,
    <>Join the <a key="d" href={einladung} target="_blank" rel="noreferrer" className={textLink}>CompHub Discord</a></>,
    <>Create a free CompHub account and verify your Epic account</>,
    <>Register here - and vote the mode, one vote per CompHub account (Solos 100 · Duos 50 · Trios 33 · Squads 25)</>,
    <>At {ziel} followers the vote closes - spots go by sign-up order, everyone is notified (in or waiting list)</>,
    <>Selected teams claim their spot on the CompHub drop map - then 5 games in one custom lobby</>,
  ];

  const CUPTAG: Array<{ id: ReiterId; titel: string; icon: string; text: string }> = [
    { id: 'drop', icon: '🗺️', titel: 'Drop map', text: 'Selected teams claim their landing spot on the CompHub drop map. One team = dark, two or more = red (contested).' },
    { id: 'leaderboard', icon: '🏅', titel: 'Leaderboard', text: 'The live leaderboard of the cup - Top 10 and MVP come from it.' },
    { id: 'stats', icon: '📊', titel: 'Statistics', text: 'Damage, eliminations and placements of every player over the 5 games.' },
    { id: 'streams', icon: '📺', titel: 'Streams', text: 'Watch party: the Twitch streams of registered players who linked Twitch.' },
  ];
  const cupTagEintrag = (id: ReiterId) => CUPTAG.find((c) => c.id === id)!;

  const reiterListe: Array<CupReiterEintrag<ReiterId>> = [
    { id: 'overview', titel: 'Overview' },
    { id: 'register', titel: 'Register', hinweis: ich && !meine ? 'Open' : null },
    { id: 'vote', titel: 'Vote', hinweis: ich && offen && !meineStimme ? 'Open' : null },
    { id: 'prizes', titel: 'Prizes' },
    { id: 'rules', titel: 'Rules & FAQ' },
    ...CUPTAG.map((c) => ({ id: c.id, titel: c.titel, gesperrt: !cupTag })),
    ...(stand?.admin ? [{ id: 'admin' as const, titel: 'Admin', icon: '🛠️' }] : []),
  ];
  // Den Admin-Reiter gibt es nur fuer den Admin: ohne ihn zur Uebersicht.
  const aktiv: ReiterId = reiter === 'admin' && stand && !stand.admin ? 'overview' : reiter;

  /* ------------------------------------------------------------ Inhalt je Reiter */
  let inhalt: ReactNode = null;
  if (aktiv === 'overview') {
    inhalt = (
      <div className="space-y-8">
        <div className="grid items-start gap-5 lg:grid-cols-[1.2fr_1fr]">
          <div className="flex flex-col gap-3">
            {zielKarte}
            {kacheln}
          </div>
          <button type="button" onClick={() => waehle('prizes')} className={`${karte} cup-gold-kante cup-gold-rand group relative overflow-hidden text-left transition hover:-translate-y-0.5`}>
            <span className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[radial-gradient(circle,rgba(251,191,36,.14),transparent_70%)]" aria-hidden />
            <span className="cup-kicker relative block text-[11px]">Prize pool</span>
            <span className="schrift-anzeige cupb-geld relative mt-1 block text-6xl font-extrabold tabular-nums">$100</span>
            <span className="relative mt-1 block text-sm text-slate-400">5 games in one custom lobby · the community votes the mode · spots go by sign-up order</span>
            <span className="relative mt-5 block space-y-2">
              {[['👑', 'Every Victory Royale', '$20 + lifetime VIP'], ['🔟', 'Top 10', '3 months VIP'], ['💥', 'MVP', '+6 months VIP']].map(([i, t, w]) => (
                <span key={t} className={`${innen} flex items-center gap-3 px-3.5 py-2.5 text-sm`}>
                  <span aria-hidden>{i}</span><b className="text-slate-100">{t}</b><span className="ml-auto text-xs text-slate-400">{w}</span>
                </span>
              ))}
            </span>
            <span className={`${textLink} relative mt-4 inline-block text-sm`}>See all prizes →</span>
          </button>
        </div>

        <section className={karte}>
          <Kopf kicker="Step by step" titel="How it works" />
          <ol className="grid gap-3 text-sm text-slate-300 sm:grid-cols-2">
            {SCHRITTE.map((schritt, i) => (
              <li key={i} className={`${innen} flex gap-4 px-4 py-4`}>
                <span className="schrift-anzeige grid h-8 w-8 shrink-0 place-items-center rounded-full border border-sky-400/40 bg-sky-500/10 text-sm font-extrabold text-sky-300">{i + 1}</span>
                <span className="pt-1">{schritt}</span>
              </li>
            ))}
          </ol>
        </section>

        <section>
          <Kopf kicker="Cup day" titel={cupTag ? 'Cup day is live' : 'Unlocks on cup day'} unter={cupTag ? 'Drop map, leaderboard, statistics and streams are open.' : 'These sections open when the cup starts.'} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {CUPTAG.map((c) => (
              <button key={c.id} type="button" onClick={() => waehle(c.id)} className={`cup-box group px-4 py-4 text-left transition hover:-translate-y-0.5 hover:border-sky-400/50 ${cupTag ? '' : 'opacity-75'}`}>
                <span className="flex items-center gap-2">
                  <span className={`text-lg ${cupTag ? '' : 'grayscale'}`} aria-hidden>{c.icon}</span>
                  <span className="font-bold text-slate-100">{c.titel}</span>
                  <span className="ml-auto text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">{cupTag ? 'Open →' : '🔒'}</span>
                </span>
                <span className="mt-1.5 block text-xs text-slate-400">{c.text}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
    );
  } else if (aktiv === 'register') {
    inhalt = (
      <section className={`${karte} mx-auto max-w-3xl`}>
        <Kopf kicker="Sign-up" titel="Register" unter="Spots go by sign-up order. After registering you vote the mode." />
        {fehler && <p className="mb-5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">{fehler}</p>}
        {anmeldung()}
      </section>
    );
  } else if (aktiv === 'vote') {
    inhalt = (
      <section className={karte}>
        <Kopf kicker="Community vote" titel="Mode vote" unter={`Solos, Duos, Trios or Squads - the community votes: every CompHub account has one vote, no registration needed. It closes at ${ziel} followers. Most votes wins.`} />
        {fehler && <p className="mb-5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">{fehler}</p>}
        {abstimmung()}
      </section>
    );
  } else if (aktiv === 'prizes') {
    inhalt = (
      <div className="space-y-6">
        <section className={`${karte} cup-gold-kante relative overflow-hidden text-center`}>
          <span className="pointer-events-none absolute left-1/2 top-0 h-48 w-[34rem] max-w-full -translate-x-1/2 bg-[radial-gradient(ellipse_at_top,rgba(251,191,36,.16),transparent_70%)]" aria-hidden />
          <p className="cup-kicker relative text-[11px]">Prize pool</p>
          <p className="schrift-anzeige cupb-geld relative mt-2 text-7xl font-extrabold tabular-nums sm:text-8xl">$100</p>
          <p className="relative mt-2 text-sm font-semibold uppercase tracking-[0.2em] text-slate-400">over 5 games · $20 per Victory Royale</p>
        </section>
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            ['👑', 'Every Victory Royale', 'Its share of $20 (split within the team) + lifetime CompHub VIP for every winner.'],
            ['🔟', 'Top 10', '3 months CompHub VIP for every player of the top 10 teams.'],
            ['💥', 'MVP', 'Most damage / best stats over the cup: +6 months CompHub VIP.'],
          ].map(([icon, titel, text]) => (
            <div key={titel} className={`${karte} cup-gold-kante cup-gold-rand relative overflow-hidden`}>
              <span className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-[radial-gradient(circle,rgba(251,191,36,.14),transparent_70%)]" aria-hidden />
              <p className="relative text-3xl" aria-hidden>{icon}</p>
              <h3 className="schrift-anzeige relative mt-3 text-xl font-bold text-white">{titel}</h3>
              <p className="relative mt-1.5 text-sm text-slate-300">{text}</p>
            </div>
          ))}
        </div>
        <p className="text-xs text-slate-500">$100 prize pool over 5 games: $20 per Victory Royale.</p>
      </div>
    );
  } else if (aktiv === 'rules') {
    const FRAGEN: Array<[string, ReactNode]> = [
      ['Who can register?', <>Anyone with a free CompHub account and a verified Epic account. You play on your own verified Epic account.</>],
      ['How are spots given?', <>By sign-up order. At {ziel} followers the vote closes and everyone is notified - in or waiting list.</>],
      ['Do I need teammates?', <>No. Leave the field empty if you play alone or want to be teamed up with other registered players. Up to 3 names - they register too. If Solos wins, the field is ignored.</>],
      ['Which mode is played?', <>The one with the most votes from the community - every CompHub account has one vote: Solos (100 players), Duos (50 teams), Trios (33 teams) or Squads (25 teams).</>],
      ['How do I get into the lobby?', <>On cup day, selected players raise their hand here and the CompHub lobby bot brings the custom key to your party. You never need the key yourself.</>],
      ['Where do I get help?', <>Write in #cup-support on the <a href={einladung} target="_blank" rel="noreferrer" className={textLink}>CompHub Discord</a>.</>],
    ];
    inhalt = (
      <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <section className={`${karte} h-fit`}>
          <Kopf kicker="Fair play" titel="Rules" />
          <ul className="space-y-2.5 text-sm text-slate-300">
            {['Your own verified Epic account', 'No teaming', 'No stream sniping', 'No cheats or exploits', 'Land on your marked drop spot'].map((r) => (
              <li key={r} className={`${innen} flex items-center gap-3 px-4 py-3`}><span className="text-sky-400" aria-hidden>✓</span>{r}</li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-slate-400">
            Breaking the rules means disqualification. Full rules in #fair-play on the <a href={einladung} target="_blank" rel="noreferrer" className={textLink}>CompHub Discord</a>.
          </p>
        </section>
        <section className={karte}>
          <Kopf kicker="Questions" titel="FAQ" />
          <div className="space-y-2.5">
            {FRAGEN.map(([frage, antwort]) => (
              <details key={frage} className={`${innen} group px-4 py-3 [&_summary::-webkit-details-marker]:hidden`}>
                <summary className="flex cursor-pointer list-none items-center gap-3 text-sm font-bold text-slate-100">
                  {frage}<span className="ml-auto text-sky-400 transition group-open:rotate-45" aria-hidden>+</span>
                </summary>
                <p className="mt-2 text-sm text-slate-400">{antwort}</p>
              </details>
            ))}
          </div>
        </section>
      </div>
    );
  } else if (aktiv === 'drop' || aktiv === 'leaderboard' || aktiv === 'stats' || aktiv === 'streams') {
    const c = cupTagEintrag(aktiv);
    if (!cupTag) {
      inhalt = <Gesperrt icon={c.icon} titel={c.titel} text={c.text} />;
    } else if (aktiv === 'drop') {
      inhalt = (
        <section className={karte}>
          <Kopf kicker="Cup day" titel="Drop map" unter={c.text} rechts={stand?.karte ? <a href={stand.karte} className={hauptKnopf}>Open the drop map</a> : null} />
          {/* Der gemeinsame Baustein (app/components/drop/DropKarte): ausgewaehlte Spieler mit bestaetigtem Epic-Konto waehlen ihre Form. */}
          {stand?.drop ? (
            <DropKarte daten={stand.drop} solo={stand.modus === 'solo'} ansicht="spieler" eigenes={stand.drop.eigenes ?? null}
              beanspruchen={stand.drop.eigenes ? (form) => schicke({ was: 'drop', form }) : undefined} laeuft={laeuft}
              ohneRecht={!ich
                ? <>🔐 <Link href="/sign-in?weiter=/cup" prefetch={false} className="font-semibold underline">Sign in</Link> and verify with Epic to claim your spot.</>
                : !ich.epicVerifiziert
                  ? <>🔐 <b>Verify with Epic to claim your spot.</b> <a href="/api/auth/epic/authorize?zurueck=/cup" className="font-semibold underline">Connect Epic Games</a></>
                  : <>Only selected teams claim a drop spot - the map is read-only for you.</>} />
          ) : !stand?.karte && <p className="text-sm text-slate-400">The drop map comes soon.</p>}
        </section>
      );
    } else if (aktiv === 'leaderboard' || aktiv === 'stats') {
      inhalt = (
        <section className={karte}>
          <Kopf kicker="Cup day" titel={c.titel} unter={c.text} />
          {tag
            ? (aktiv === 'leaderboard'
              ? <CupLeaderboard spiele={tag.spiele} wertung={tag.wertung} solo={tag.modus === 'solo'} />
              : <div className="space-y-6"><CupStatistik spiele={tag.spiele} erlitten={tag.erlitten} /><CupSpielerStats spiele={tag.spiele} erlitten={tag.erlitten} solo={tag.modus === 'solo'} /></div>)
            : <p className={`${innen} px-4 py-10 text-center text-sm text-slate-400`}>Appears here once the first game is in.</p>}
        </section>
      );
    } else {
      inhalt = (
        <section className={karte}>
          <Kopf kicker="Cup day" titel="Streams - watch party" unter={c.text} />
          {stand?.streams.length ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {stand.streams.map((s) => (
                <div key={s.twitch} className="overflow-hidden rounded-xl border border-sky-400/15 bg-black">
                  <iframe title={`twitch.tv/${s.twitch}`} className="aspect-video w-full" allowFullScreen
                    src={`https://player.twitch.tv/?channel=${encodeURIComponent(s.twitch)}&parent=${typeof window !== 'undefined' ? window.location.hostname : 'www.thecomphub.com'}&muted=true`} />
                  <Link href={`/streams?kanal=${encodeURIComponent(s.twitch)}`} prefetch={false} className="block px-3 py-2 text-xs font-semibold text-slate-300 hover:text-sky-300">{s.epic} · twitch.tv/{s.twitch} - open in Streams</Link>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-slate-400">No registered player with a linked Twitch yet.</p>}
        </section>
      );
    }
  } else if (aktiv === 'admin' && stand?.admin) {
    inhalt = <CupAdmin stand={stand} neu={holen} />;
  }

  const statusText = !stand ? 'Loading…'
    : cupTag ? 'Cup day · live'
      : offen ? 'Registration open · vote live'
        : `Vote closed${gewonnen ? ` · ${gewonnen.name}` : ''}`;

  return (
    <CupHintergrund>
      <main className="min-h-screen text-slate-100">
        {/* ------------------------------------------------------------ Kopf: Buehne wie /awards, Gold nur als Licht */}
        <CupKopf>
          <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-14 text-center sm:pb-20 sm:pt-16">
            <Hinweis />
            <p className="inline-flex items-center gap-2 rounded-full border border-sky-400/40 bg-sky-400/10 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.24em] text-sky-300 backdrop-blur">
              Official community cup
            </p>
            <div className="mt-4"><Pokal /></div>
            <h1 className="schrift-anzeige awh-titel -mt-1 text-5xl sm:text-7xl">
              <span className="block text-sky-400 sm:inline">COMPHUB</span> <span className="cupb-glanz">CUP #1</span>
            </h1>
            <p className="mt-5 flex flex-wrap items-baseline justify-center gap-x-3 gap-y-1">
              <span className="schrift-anzeige cupb-geld text-5xl font-extrabold tabular-nums sm:text-6xl">$100</span>
              <span className="basis-full text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-300 sm:basis-auto sm:text-sm sm:tracking-[0.22em]">prize pool · 5 games · you vote the mode</span>
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <button type="button" onClick={() => waehle('register')} className={hauptKnopf}>{meine ? 'My registration' : 'Register now'}</button>
              <button type="button" onClick={() => waehle('vote')} className={`${randKnopf} cup-gold-rand`}>{meineStimme && offen ? '✓ Voted - change vote' : 'Vote the mode'}</button>
              {/* Auf dem Handy stehen X und Discord in der Status-Karte der Uebersicht. */}
              <span className="hidden sm:contents">
                <a href={`https://x.com/${X_KONTO}`} target="_blank" rel="noreferrer" className={randKnopf}>Follow @{X_KONTO}</a>
                <a href={einladung} target="_blank" rel="noreferrer" className={randKnopf}>Join the Discord</a>
              </span>
            </div>
            <span className="mt-6 inline-flex items-center gap-2 rounded-full border border-sky-400/40 bg-slate-950/60 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.18em] text-sky-300 backdrop-blur">
              <span className={`h-2 w-2 rounded-full ${cupTag ? 'bg-rose-500' : 'bg-sky-400'} animate-pulse motion-reduce:animate-none`} aria-hidden />{statusText}
              {follower !== null && offen && <span className="hidden text-slate-400 sm:inline">· {follower}/{ziel} followers</span>}
            </span>
          </div>
        </CupKopf>

        {/* ------------------------------------------------------------ Reiter */}
        <div ref={leisteAnker} />
        <CupReiter reiter={reiterListe} aktiv={aktiv} waehle={waehle}
          rechts={!meine && aktiv !== 'register' ? <button type="button" onClick={() => waehle('register')} className="rounded-full bg-sky-500 px-4 py-1.5 text-xs font-bold text-white shadow-lg shadow-sky-500/25 transition hover:bg-sky-400">Register</button> : null} />

        <div id="cup-reiterinhalt" role="tabpanel" aria-labelledby={`reiter-${aktiv}`} className="mx-auto min-h-[60vh] max-w-6xl px-4 pb-20 pt-8 sm:pt-10">
          <div key={aktiv} className="cup-inhalt">{inhalt}</div>
        </div>
        <Fusszeile />
      </main>
    </CupHintergrund>
  );
}
