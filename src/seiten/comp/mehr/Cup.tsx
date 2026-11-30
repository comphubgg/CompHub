import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Flaeche, Kennzahl, Zaehler } from '../../../ds/Bausteine';
import { useWer } from '../../../teile/Anmeldung';
import { playerAdresse, schauenPfad } from '../../../teile/StreamFenster';
import { MARKE } from '../../streamer/ov/ort';

/*
 * COMPHUB CUP #1 auf V2 (Paritaet mit V1 /cup, Stand 30.11.2026 - app/cup/CupSeite.tsx auf main). Dieselbe Schnittstelle (/api/comphub-cup:
 * GET Stand, POST { was: 'stimme' | 'anmelden' | 'zurueckziehen' | 'hand' | 'freund-erneut' | 'drop' }), keine eigene Logik dahinter.
 * Neu komponiert im Design 3.0: Buehne mit Preisgeld und Ziel-Leiste, Reiter als sichtbare Zeile (Overview, Register, Vote, Prizes, Rules & FAQ,
 * dann die Cup-Tag-Reiter Drop map / Leaderboard / Statistics / Streams - gesperrt mit Schloss bis zum Cup-Tag), Reiter in der Adresse (?tab=).
 * Am Cup-Tag zeigen Drop map, Leaderboard und Statistics vorerst die Bausteine der echten Seite im Rahmen (/site/cup?tab=…), bis sie hier nativ stehen.
 * Der Admin-Reiter (CupAdmin) gehoert zum Admin-Bereich - hier nur der Weg dorthin.
 */

type Modus = 'solo' | 'duo' | 'trio' | 'squad';
type ReiterId = 'overview' | 'register' | 'vote' | 'prizes' | 'rules' | 'drop' | 'leaderboard' | 'stats' | 'streams';
const IDS: ReiterId[] = ['overview', 'register', 'vote', 'prizes', 'rules', 'drop', 'leaderboard', 'stats', 'streams'];
const MODI: Array<{ id: Modus; name: string; plaetze: string }> = [
  { id: 'solo', name: 'Solos', plaetze: '100 players' }, { id: 'duo', name: 'Duos', plaetze: '50 teams' },
  { id: 'trio', name: 'Trios', plaetze: '33 teams' }, { id: 'squad', name: 'Squads', plaetze: '25 teams' },
];
const X_KONTO = 'CompHub_gg';
const CUPTAG: Array<{ id: ReiterId; titel: string; text: string }> = [
  { id: 'drop', titel: 'Drop map', text: 'Selected teams claim their landing spot on the CompHub drop map. One team = dark, two or more = red (contested).' },
  { id: 'leaderboard', titel: 'Leaderboard', text: 'The live leaderboard of the cup – Top 10 and MVP come from it.' },
  { id: 'stats', titel: 'Statistics', text: 'Damage, eliminations and placements of every player over the 5 games.' },
  { id: 'streams', titel: 'Streams', text: 'Watch party: the Twitch streams of registered players who linked Twitch.' },
];

interface Ich {
  name: string; epicVerifiziert: boolean; epicName?: string | null; stimme?: Modus | null; discord?: boolean | string | null; twitch?: string | null; hand?: boolean;
  stellung?: 'drin' | 'warteliste' | null; vorfreund?: { zustand: string; text: string; botName?: string | null } | null;
  lobby?: { zustand: string; text: string; bot?: string | null; leiter?: boolean } | null;
  anmeldung?: { platz?: number | null; mitspieler: string[]; gruppe: string[]; fehlen: string[] } | null;
}
interface Stand {
  phase: string; modus: Modus | null; cupTag: boolean; karte: string | null; ziel: number; follower: number | null; angemeldet: number;
  stimmen: { zahl: Record<Modus, number>; gesamt: number }; streams: Array<{ twitch: string; epic: string }>; lobbyWeg: { modus: string; befoerdern?: boolean };
  ich: Ich | null; admin: unknown;
}

const zurueck = () => (typeof window === 'undefined' ? '/cup' : window.location.pathname);

function Rueckmeldung() {
  // Rueckmeldungen der Verknuepfungen (?epic=…, ?twitch=…, ?discord=…) - einmal anzeigen (wie V1).
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const t = p.get('twitch'); const d = p.get('discord'); const e = p.get('epic');
    const dienst = t ? 'Twitch' : d ? 'Discord' : ''; const wert = t ?? d;
    if (dienst && wert) setText(wert === 'verknuepft' ? `${dienst} linked to your CompHub account ✓` : wert === 'anderes-konto' ? `This ${dienst} account is already linked to another CompHub account. Write in #cup-support on Discord.` : `Sign in to your CompHub account first, then link ${dienst}.`);
    else if (e) setText(e === 'verbunden' ? 'Epic account verified ✓' : e === 'vergeben' ? 'This Epic account is already linked to another CompHub account. Write in #cup-support on Discord.' : 'Epic verification did not go through. Try again, or write in #cup-support on Discord.');
  }, []);
  if (!text) return null;
  return <div className="mb-4 rounded-xl border border-akz/40 bg-akz/10 px-4 py-3 text-sm text-white/85">{text}</div>;
}

function Kopf({ ueber, titel, unter, rechts }: { ueber: string; titel: ReactNode; unter?: ReactNode; rechts?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end gap-x-6 gap-y-3">
      <div className="min-w-0 flex-1"><p className="ueber">{ueber}</p><h2 className="titel mt-1 text-4xl">{titel}</h2>{unter && <p className="mt-1.5 max-w-2xl text-sm text-white/55">{unter}</p>}</div>
      {rechts}
    </div>
  );
}

export default function CupSeite() {
  const { wer, oeffnen } = useWer();
  const [stand, setStand] = useState<Stand | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const [mitspieler, setMitspieler] = useState('');
  const [bedingungen, setBedingungen] = useState(false);
  const [bearbeiten, setBearbeiten] = useState(false);
  const [suche, setSuche] = useSearchParams();
  const roh = suche.get('tab') as ReiterId | null;
  const reiter: ReiterId = roh && IDS.includes(roh) ? roh : 'overview';
  const waehle = (id: ReiterId) => { const p = new URLSearchParams(suche); if (id === 'overview') p.delete('tab'); else p.set('tab', id); setSuche(p, { replace: true }); };

  const holen = useCallback(async () => {
    try { const r = await fetch('/api/comphub-cup', { cache: 'no-store', credentials: 'include' }); if (r.ok) setStand(await r.json()); } catch { /* beim naechsten Takt */ }
  }, []);
  // alle 20 s (nur sichtbarer Tab), und neu, sobald sich die Anmeldung aendert
  useEffect(() => {
    void holen();
    const i = setInterval(() => { if (document.visibilityState === 'visible') void holen(); }, 20_000);
    return () => clearInterval(i);
  }, [holen, wer?.userName]);
  // Cup-Tag: solange die Hand oben ist oder der Lobby-Bot arbeitet, alle 4 s
  const lobbyLaeuft = Boolean(stand?.ich?.hand || (stand?.ich?.lobby && !['fertig', 'fehler', 'abgebrochen'].includes(stand.ich.lobby.zustand)));
  useEffect(() => {
    if (!lobbyLaeuft) return undefined;
    const i = setInterval(() => { if (document.visibilityState === 'visible') void holen(); }, 4_000);
    return () => clearInterval(i);
  }, [lobbyLaeuft, holen]);

  const schicke = async (koerper: Record<string, unknown>) => {
    setLaeuft(true); setFehler(null);
    try {
      const r = await fetch('/api/comphub-cup', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(koerper) });
      const j = await r.json().catch(() => ({}));
      if (j?.stand) setStand(j.stand);
      if (!j?.ok) setFehler(j?.fehler ?? 'That did not work – please try again.');
      return Boolean(j?.ok);
    } catch { setFehler('No connection – please try again.'); return false; } finally { setLaeuft(false); }
  };

  const ich = stand?.ich ?? null; const meine = ich?.anmeldung ?? null;
  const offen = stand ? stand.phase !== 'geschlossen' : true;
  const follower = stand?.follower ?? null; const ziel = stand?.ziel ?? 500;
  const anteil = follower ? Math.min(100, Math.round((follower / ziel) * 100)) : 0;
  const gesamt = stand?.stimmen.gesamt ?? 0;
  const gewonnen = stand?.modus ? MODI.find((m) => m.id === stand.modus) : null;
  const cupTag = Boolean(stand?.cupTag);
  const meineStimme = (ich?.stimme ?? null) as Modus | null;
  const status = !stand ? 'Loading' : cupTag ? 'Cup day · live' : offen ? 'Registration open · vote live' : `Vote closed${gewonnen ? ` · ${gewonnen.name}` : ''}`;

  /* ------------------------------------------------------------ Abstimmung: jedes Konto eine Stimme, jede Kachel ein Knopf */
  const abstimmung = (
    <div>
      {offen && <p className="mb-4 text-sm font-semibold text-white/80">Pick a mode – one vote per account, you can change it until the vote closes.</p>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {MODI.map((m, i) => {
          const n = stand?.stimmen.zahl?.[m.id] ?? 0; const prozent = gesamt ? Math.round((n / gesamt) * 100) : 0;
          const gewaehlt = meineStimme === m.id; const sieger = stand?.modus === m.id;
          const knopf = 'mt-4 w-full justify-center !rounded-full';
          return (
            <motion.div key={m.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}
              className={`relative flex flex-col overflow-hidden rounded-2xl border px-4 pb-4 pt-5 ${gewaehlt || sieger ? 'border-amber-300/50 bg-amber-300/[0.06]' : 'border-white/[0.07] bg-black/30'}`}>
              <motion.span className="absolute bottom-0 left-0 h-[3px] rounded-r-full bg-akz shadow-[0_0_10px_rgb(var(--akz)/0.8)]" initial={{ width: 0 }} animate={{ width: `${prozent}%` }} transition={{ duration: 0.8 }} />
              <span className="titel text-4xl">{m.name}</span>
              <span className="text-xs text-white/45">{m.plaetze}</span>
              <span className="zahl mt-3 text-sm font-bold text-akz">{n} vote{n === 1 ? '' : 's'} · {prozent}%</span>
              <span className="flex-1" />
              {!offen ? (sieger ? <span className={`knopf ${knopf} !border-amber-300/60 !text-amber-200`}>🏆 Winner</span> : null)
                : !stand ? <span className={`knopf ${knopf} opacity-50`}>…</span>
                : !ich ? <button type="button" onClick={() => oeffnen('konto')} className={`knopf-prim ${knopf}`}>Sign in to vote</button>
                : gewaehlt ? <span className={`knopf ${knopf} !border-amber-300/70 !bg-amber-300/10 !text-amber-100`} aria-live="polite">✓ Your vote</span>
                : <button type="button" disabled={laeuft} onClick={() => void schicke({ was: 'stimme', modus: m.id })} className={`${meineStimme ? 'knopf' : 'knopf-prim'} ${knopf}`}>{meineStimme ? 'Change' : 'Vote'}<span className="sr-only"> {m.name}</span></button>}
            </motion.div>
          );
        })}
      </div>
      <p className="mt-4 text-xs text-white/40">
        {offen ? `${gesamt} vote${gesamt === 1 ? '' : 's'} so far · live count · ${ich ? 'one vote per account, change it any time until the vote closes' : 'sign in to vote – no registration needed'}` : `The vote is closed${gewonnen ? ` – ${gewonnen.name} it is` : ''}.`}
      </p>
    </div>
  );

  /* ------------------------------------------------------------ Anmeldung je nach Stand */
  const anmeldung = (() => {
    if (!stand) return <p className="text-sm text-white/45">Loading …</p>;
    if (!ich) return (
      <div><p className="text-sm text-white/70">You need a free CompHub account with a verified Epic account to register.</p>
        <div className="mt-5 flex flex-wrap gap-3"><button type="button" onClick={() => oeffnen('registrieren')} className="knopf-prim">Create account</button><button type="button" onClick={() => oeffnen('konto')} className="knopf">Sign in</button></div></div>
    );
    if (!ich.epicVerifiziert) return (
      <div><p className="text-sm text-white/70">Signed in as <b className="text-white">{ich.name}</b>. Next: verify your Epic account – the cup is played on it.</p>
        <p className="mt-1 text-xs text-white/40">Official Epic Games login – CompHub never sees your password.</p>
        <div className="mt-5"><a href={`/api/auth/epic/authorize?zurueck=${encodeURIComponent(zurueck())}`} className="knopf-prim">Verify with Epic</a></div></div>
    );
    if (!meine || bearbeiten) {
      const neu = !meine;
      return (
        <form onSubmit={async (e) => { e.preventDefault(); if (await schicke({ was: 'anmelden', mitspieler, bedingungen })) { setBearbeiten(false); setBedingungen(false); } }}>
          <p className="text-sm text-white/70">Epic account: <b className="text-white">{ich.epicName ?? 'verified'}</b> <span className="text-emerald-300">✓ verified</span></p>
          {neu && !offen && <p className="mt-2 text-sm text-akz">The selection is done – you can still register for the waiting list.</p>}
          <label className="mt-5 block text-sm font-semibold text-white" htmlFor="mitspieler">Teammates (optional)</label>
          <input id="mitspieler" value={mitspieler} onChange={(e) => setMitspieler(e.target.value)} maxLength={80} placeholder="Their Epic names, separated by commas" className="eingabe mt-1.5 w-full" />
          <p className="mt-1.5 text-xs text-white/40">Leave it empty if you play alone or want to be teamed up with other registered players. Up to 3 names – they register too, and you stay together as far as the voted mode allows. If Solos wins, this field is ignored.</p>
          {neu && (
            <label className="mt-5 flex items-start gap-3 text-sm text-white/70">
              <input type="checkbox" checked={bedingungen} onChange={(e) => setBedingungen(e.target.checked)} className="mt-1 h-4 w-4 accent-[rgb(var(--akz))]" />
              <span>I follow <a href={`https://x.com/${X_KONTO}`} target="_blank" rel="noreferrer" className="knopf-leer">@{X_KONTO}</a> on X, liked + reposted the cup post, tagged 2 friends and joined the <a href={MARKE.discord} target="_blank" rel="noreferrer" className="knopf-leer">CompHub Discord</a>.</span>
            </label>
          )}
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="submit" disabled={laeuft || (neu && !bedingungen)} className="knopf-prim">{neu ? 'Register' : 'Save teammates'}</button>
            {!neu && <button type="button" onClick={() => setBearbeiten(false)} className="knopf">Cancel</button>}
          </div>
        </form>
      );
    }
    return (
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-full bg-emerald-500/15 text-lg text-emerald-300 ring-1 ring-emerald-400/30" aria-hidden>✓</span>
          <div><p className="font-bold text-white">You&apos;re registered{meine.platz ? ` – #${meine.platz} in sign-up order` : ''}</p>
            <p className="text-xs text-white/45">Epic: {ich.epicName} · Teammates: {meine.mitspieler.length ? meine.mitspieler.join(', ') : 'none'}</p></div>
        </div>
        {ich.stellung === 'drin' && <p className="mt-5 rounded-xl border border-amber-300/40 bg-amber-300/[0.06] px-4 py-3 text-sm font-semibold text-white">🏆 You&apos;re in! Watch #cup-announcements on Discord for date, time and check-in.</p>}
        {ich.stellung === 'drin' && ich.vorfreund && (
          <div className={`mt-3 rounded-xl border px-4 py-3 text-sm ${ich.vorfreund.zustand === 'ja' ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200' : ich.vorfreund.zustand === 'nein' || ich.vorfreund.zustand === 'voll' ? 'border-rose-500/40 bg-rose-500/10 text-rose-200' : 'border-akz/40 bg-akz/10 text-white/80'}`}>
            🤝 {ich.vorfreund.text}
            {(ich.vorfreund.zustand === 'nein' || ich.vorfreund.zustand === 'anfrage') && <button type="button" disabled={laeuft} onClick={() => void schicke({ was: 'freund-erneut' })} className="mt-2 block rounded-full border border-current px-3 py-1 text-xs font-bold hover:opacity-80">Send again</button>}
          </div>
        )}
        {ich.stellung === 'warteliste' && <p className="mt-5 rounded-xl border border-akz/40 bg-akz/10 px-4 py-3 text-sm text-white/80">You&apos;re on the waiting list – if a spot opens up, you are next in line.</p>}
        {ich.stellung === 'drin' && cupTag && (
          <div className="mt-5 rounded-2xl border border-white/[0.07] bg-black/30 px-4 py-4">
            <p className="text-sm font-bold text-white">Cup day lobby</p>
            {stand.lobbyWeg.modus === 'eigen'
              ? <p className="mt-1 text-xs text-white/50">Not in the lobby? Raise your hand – your CompHub lobby bot{ich.vorfreund?.botName ? <> (<b className="text-white/80">{ich.vorfreund.botName}</b>)</> : null} sends you a party invite in Fortnite with the key already set. Accept it; once the bot has left the party, ready up. You never need the key.</p>
              : (
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-white/50">
                  <li>Get into your party with your team – <b className="text-white/80">you as party leader</b> – and raise your hand.</li>
                  <li>Your lobby bot{ich.vorfreund?.botName ? <> <b className="text-white/80">{ich.vorfreund.botName}</b></> : null} <b className="text-white/80">asks to join your party</b>: accept that notification in Fortnite (it is not the friend request).</li>
                  {stand.lobbyWeg.befoerdern && <li>When the bot is in your party: select it in the lobby → <b className="text-white/80">Promote to Party Leader</b>. It sets the key and gives leader straight back.</li>}
                  <li>As soon as the bot has <b className="text-white/80">left your party</b>, ready up. You never see the key. You get these steps by Discord DM too.</li>
                </ol>
              )}
            {ich.lobby && (
              <p className={`mt-3 rounded-lg border px-3 py-2 text-sm ${ich.lobby.zustand === 'fertig' ? 'border-emerald-500/50 text-emerald-200' : ich.lobby.zustand === 'fehler' ? 'border-rose-500/50 text-rose-200' : 'border-akz/50 text-white/80'}`}>
                {ich.lobby.text}{ich.lobby.bot && <span className="block text-xs text-white/45">Bot: <b className="text-white/80">{ich.lobby.bot}</b>{ich.lobby.leiter ? ' · you will be party leader' : ''}</span>}
              </p>
            )}
            <div className="mt-3">{ich.hand
              ? <button type="button" disabled={laeuft} onClick={() => void schicke({ was: 'hand', runter: true })} className="knopf">✋ Hand raised – lower it</button>
              : <button type="button" disabled={laeuft} onClick={() => void schicke({ was: 'hand' })} className="knopf-prim">✋ Raise hand</button>}</div>
          </div>
        )}
        {meine.gruppe.length > 0 && <p className="mt-3 text-xs text-white/45">Your group: you + {meine.gruppe.join(', ')}</p>}
        {meine.fehlen.length > 0 && <p className="mt-1 text-xs text-akz/80">Not registered yet: {meine.fehlen.join(', ')} – ask them to register too.</p>}
        <p className="mt-7 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/40">{offen ? (meineStimme ? 'Your vote' : 'Now vote the mode') : 'Mode'}</p>
        <div className="mt-2 flex flex-wrap items-center gap-3 rounded-2xl border border-white/[0.07] bg-black/30 px-4 py-3">
          <p className="flex-1 text-sm text-white/70">{meineStimme ? <>You voted <b className="text-white">{MODI.find((m) => m.id === meineStimme)?.name}</b>{offen ? ' – you can change it until the vote closes.' : '.'}</> : offen ? 'You have not voted yet – most votes wins.' : `The vote is closed${gewonnen ? ` – ${gewonnen.name} it is` : ''}.`}</p>
          <button type="button" onClick={() => waehle('vote')} className={offen && !meineStimme ? 'knopf-prim' : 'knopf'}>{offen ? (meineStimme ? 'Change vote' : 'Vote now →') : 'See the vote'}</button>
        </div>
        <p className="mt-7 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/40">Optional</p>
        <div className="mt-2 flex flex-wrap gap-3">
          {ich.discord ? <span className="chip !border-emerald-500/40 !text-emerald-300">Discord linked ✓ – you get a DM when you&apos;re selected</span>
            : <a href={`/api/auth/discord/authorize?zweck=verknuepfen&zurueck=${encodeURIComponent(zurueck())}`} className="knopf">Link Discord (DM when you&apos;re selected)</a>}
          {ich.twitch ? <span className="chip !border-emerald-500/40 !text-emerald-300">Twitch linked ✓ twitch.tv/{ich.twitch}</span>
            : <a href={`/api/auth/twitch/authorize?zweck=verknuepfen&zurueck=${encodeURIComponent(zurueck())}`} className="knopf">Link Twitch (cup-day streams)</a>}
        </div>
        <div className="mt-6 flex flex-wrap gap-4 text-xs">
          {offen && <button type="button" onClick={() => { setMitspieler(meine.mitspieler.join(', ')); setBearbeiten(true); }} className="font-semibold text-white/50 hover:text-akz">Edit teammates</button>}
          <button type="button" disabled={laeuft} onClick={() => { if (window.confirm('Withdraw your registration? Your place in the sign-up order is lost.')) void schicke({ was: 'zurueckziehen' }); }} className="font-semibold text-white/40 hover:text-rose-300">Withdraw</button>
        </div>
      </div>
    );
  })();

  const SCHRITTE: ReactNode[] = [
    <>Follow <a href={`https://x.com/${X_KONTO}`} target="_blank" rel="noreferrer" className="knopf-leer">@{X_KONTO}</a> on X, like + repost the cup post and tag 2 friends</>,
    <>Join the <a href={MARKE.discord} target="_blank" rel="noreferrer" className="knopf-leer">CompHub Discord</a></>,
    <>Create a free CompHub account and verify your Epic account</>,
    <>Register here – and vote the mode, one vote per CompHub account (Solos 100 · Duos 50 · Trios 33 · Squads 25)</>,
    <>At {ziel} followers the vote closes – spots go by sign-up order, everyone is notified (in or waiting list)</>,
    <>Selected teams claim their spot on the CompHub drop map – then 5 games in one custom lobby</>,
  ];
  const PREISE: Array<[string, string, string, string]> = [
    ['👑', 'Every Victory Royale', '$20 + lifetime VIP', 'Its share of $20 (split within the team) + lifetime CompHub VIP for every winner.'],
    ['🔟', 'Top 10', '3 months VIP', '3 months CompHub VIP for every player of the top 10 teams.'],
    ['💥', 'MVP', '+6 months VIP', 'Most damage / best stats over the cup: +6 months CompHub VIP.'],
  ];
  const reiterListe: Array<{ id: ReiterId; titel: string; zu?: boolean; offen?: boolean }> = [
    { id: 'overview', titel: 'Overview' }, { id: 'register', titel: 'Register', offen: !!ich && !meine }, { id: 'vote', titel: 'Vote', offen: !!ich && offen && !meineStimme },
    { id: 'prizes', titel: 'Prizes' }, { id: 'rules', titel: 'Rules & FAQ' }, ...CUPTAG.map((c) => ({ id: c.id, titel: c.titel, zu: !cupTag })),
  ];

  /* ------------------------------------------------------------ Inhalt je Reiter */
  let inhalt: ReactNode = null;
  if (reiter === 'overview') {
    inhalt = (
      <div className="space-y-5">
        <Flaeche fest className="p-6">
          <Kopf ueber="Step by step" titel="How it works" />
          <ol className="grid gap-3 text-sm text-white/70 sm:grid-cols-2 xl:grid-cols-3">
            {SCHRITTE.map((s, i) => (
              <li key={i} className="flex gap-4 rounded-2xl border border-white/[0.06] bg-black/30 px-4 py-4">
                <span className="titel zahl text-4xl leading-none text-akz">{String(i + 1).padStart(2, '0')}</span><span className="pt-0.5">{s}</span>
              </li>
            ))}
          </ol>
        </Flaeche>
        <section>
          <Kopf ueber="Cup day" titel={cupTag ? 'Cup day is live' : 'Unlocks on cup day'} unter={cupTag ? 'Drop map, leaderboard, statistics and streams are open.' : 'These sections open when the cup starts.'} />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {CUPTAG.map((c) => (
              <button key={c.id} type="button" onClick={() => waehle(c.id)} className={`fl-fest fl-klick px-5 py-4 text-left ${cupTag ? '' : 'opacity-75'}`}>
                <span className="flex items-center gap-2"><span className="font-bold text-white">{c.titel}</span><span className="ml-auto text-[10px] font-bold uppercase tracking-[0.14em] text-white/40">{cupTag ? 'Open →' : '🔒 Locked'}</span></span>
                <span className="mt-1.5 block text-xs text-white/50">{c.text}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
    );
  } else if (reiter === 'register') {
    inhalt = <Flaeche fest className="mx-auto max-w-3xl p-6 sm:p-8"><Kopf ueber="Sign-up" titel="Register" unter="Spots go by sign-up order. After registering you vote the mode." />{fehler && <p className="mb-5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">{fehler}</p>}{anmeldung}</Flaeche>;
  } else if (reiter === 'vote') {
    inhalt = <Flaeche fest className="p-6 sm:p-8"><Kopf ueber="Community vote" titel="Mode vote" unter={`Solos, Duos, Trios or Squads – every CompHub account has one vote, no registration needed. It closes at ${ziel} followers. Most votes wins.`} />{fehler && <p className="mb-5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">{fehler}</p>}{abstimmung}</Flaeche>;
  } else if (reiter === 'prizes') {
    inhalt = (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <Flaeche fest className="relative grid place-content-center overflow-hidden p-8 text-center">
          <span className="pointer-events-none absolute left-1/2 top-0 h-48 w-[34rem] max-w-full -translate-x-1/2 bg-[radial-gradient(ellipse_at_top,rgba(251,191,36,.16),transparent_70%)]" aria-hidden />
          <p className="ueber relative">Prize pool</p>
          <p className="titel relative mt-2 text-9xl text-amber-200">$<Zaehler wert={100} /></p>
          <p className="relative mt-2 text-xs font-semibold uppercase tracking-[0.2em] text-white/45">over 5 games · $20 per Victory Royale</p>
        </Flaeche>
        <div className="grid gap-3">
          {PREISE.map(([i, t, kurz, text], k) => (
            <Flaeche fest key={t} verz={k * 0.05} className="flex items-center gap-5 p-5">
              <span className="text-4xl" aria-hidden>{i}</span>
              <div className="min-w-0 flex-1"><p className="titel text-3xl">{t}</p><p className="text-sm text-white/55">{text}</p></div>
              <span className="hidden shrink-0 rounded-full border border-amber-300/40 bg-amber-300/10 px-3 py-1 text-xs font-bold text-amber-200 sm:inline">{kurz}</span>
            </Flaeche>
          ))}
        </div>
      </div>
    );
  } else if (reiter === 'rules') {
    const FRAGEN: Array<[string, ReactNode]> = [
      ['Who can register?', <>Anyone with a free CompHub account and a verified Epic account. You play on your own verified Epic account.</>],
      ['How are spots given?', <>By sign-up order. At {ziel} followers the vote closes and everyone is notified – in or waiting list.</>],
      ['Do I need teammates?', <>No. Leave the field empty if you play alone or want to be teamed up with other registered players. Up to 3 names – they register too. If Solos wins, the field is ignored.</>],
      ['Which mode is played?', <>The one with the most votes from the community – every CompHub account has one vote: Solos (100 players), Duos (50 teams), Trios (33 teams) or Squads (25 teams).</>],
      ['How do I get into the lobby?', <>On cup day, selected players raise their hand here and the CompHub lobby bot brings the custom key to your party. You never need the key yourself.</>],
      ['Where do I get help?', <>Write in #cup-support on the <a href={MARKE.discord} target="_blank" rel="noreferrer" className="knopf-leer">CompHub Discord</a>.</>],
    ];
    inhalt = (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <Flaeche fest className="h-fit p-6">
          <Kopf ueber="Fair play" titel="Rules" />
          <ul className="space-y-2">{['Your own verified Epic account', 'No teaming', 'No stream sniping', 'No cheats or exploits', 'Land on your marked drop spot'].map((r) => <li key={r} className="flex items-center gap-3 rounded-xl bg-black/30 px-4 py-3 text-sm text-white/75"><span className="text-akz" aria-hidden>✓</span>{r}</li>)}</ul>
          <p className="mt-4 text-sm text-white/50">Breaking the rules means disqualification. Full rules in #fair-play on the <a href={MARKE.discord} target="_blank" rel="noreferrer" className="knopf-leer">CompHub Discord</a>.</p>
        </Flaeche>
        <Flaeche fest className="p-6">
          <Kopf ueber="Questions" titel="FAQ" />
          <div className="space-y-2">{FRAGEN.map(([f, a]) => (
            <details key={f} className="group rounded-xl bg-black/30 px-4 py-3 [&_summary::-webkit-details-marker]:hidden">
              <summary className="flex cursor-pointer list-none items-center gap-3 text-sm font-bold text-white">{f}<span className="ml-auto text-akz transition group-open:rotate-45" aria-hidden>+</span></summary>
              <p className="mt-2 text-sm text-white/55">{a}</p>
            </details>
          ))}</div>
        </Flaeche>
      </div>
    );
  } else {
    const c = CUPTAG.find((x) => x.id === reiter)!;
    if (!cupTag) {
      inhalt = (
        <Flaeche fest className="p-6">
          <Kopf ueber="Cup day" titel={c.titel} unter={c.text} rechts={<span className="chip">🔒 Locked</span>} />
          <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-white/10 px-3 py-14 text-center"><span className="text-3xl opacity-60" aria-hidden>🔒</span><p className="text-sm font-semibold text-white/55">This cup hasn&apos;t started yet</p><p className="text-xs text-white/35">Unlocks on cup day.</p></div>
        </Flaeche>
      );
    } else if (reiter === 'streams') {
      inhalt = (
        <Flaeche fest className="p-6">
          <Kopf ueber="Cup day" titel="Streams – watch party" unter={c.text} />
          {stand?.streams.length ? (
            <div className="grid gap-4 md:grid-cols-2">
              {stand.streams.map((s) => (
                <div key={s.twitch} className="overflow-hidden rounded-2xl bg-black ring-1 ring-white/[0.07]">
                  <iframe title={`twitch.tv/${s.twitch}`} className="aspect-video w-full" allowFullScreen src={playerAdresse(s.twitch, true)} />
                  {/* Link statt <a href>: bleibt unter /v2 (Grundpfad des Routers) und laedt die Seite nicht neu */}
                  <Link to={schauenPfad(s.twitch)} className="block px-3 py-2 text-xs font-semibold text-white/60 hover:text-akz">{s.epic} · twitch.tv/{s.twitch} – open in Live Streams</Link>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-white/45">No registered player with a linked Twitch yet.</p>}
        </Flaeche>
      );
    } else {
      // Drop map / Leaderboard / Statistics: vorerst der Baustein der echten Seite im Rahmen (gleiche Herkunft, gleiche Anmeldung)
      inhalt = (
        <Flaeche fest className="overflow-hidden p-0">
          <div className="p-6 pb-0"><Kopf ueber="Cup day" titel={c.titel} unter={c.text} rechts={reiter === 'drop' && stand?.karte ? <a href={stand.karte} className="knopf-prim">Open the drop map</a> : null} /></div>
          <iframe title={c.titel} src={`/site/cup?tab=${reiter === 'stats' ? 'stats' : reiter}`} className="h-[80vh] w-full border-0 bg-transparent" />
        </Flaeche>
      );
    }
  }

  return (
    <div className="space-y-5">
      <Rueckmeldung />
      {/* ------------------------------------------------ Buehne: Name, Preisgeld, Knoepfe links · Ziel und Zahlen rechts */}
      <section className="fl-fest relative isolate overflow-hidden">
        <div className="pointer-events-none absolute -left-32 -top-40 -z-10 h-[480px] w-[480px] rounded-full bg-akz/20 blur-[120px]" aria-hidden />
        <div className="pointer-events-none absolute -bottom-40 right-0 -z-10 h-[420px] w-[420px] rounded-full bg-amber-400/10 blur-[120px]" aria-hidden />
        <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:p-10">
          <motion.div initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5 }} className="min-w-0">
            <p className="ueber">Official community cup</p>
            <h1 className="titel mt-2 text-7xl sm:text-8xl"><span className="text-akz">CompHub</span> Cup #1</h1>
            <p className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1"><span className="titel text-7xl text-amber-200">$100</span><span className="text-xs font-semibold uppercase tracking-[0.2em] text-white/50">prize pool · 5 games · you vote the mode</span></p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => waehle('register')} className="knopf-prim !px-6 !py-3">{meine ? 'My registration' : 'Register now'}</button>
              <button type="button" onClick={() => waehle('vote')} className="knopf !px-6 !py-3">{meineStimme && offen ? '✓ Voted – change vote' : 'Vote the mode'}</button>
              <a href={`https://x.com/${X_KONTO}`} target="_blank" rel="noreferrer" className="knopf">Follow @{X_KONTO}</a>
              <a href={MARKE.discord} target="_blank" rel="noreferrer" className="knopf">Join the Discord</a>
            </div>
            <span className="mt-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/40 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.18em] text-akz">
              <span className={`h-2 w-2 animate-pulse rounded-full ${cupTag ? 'bg-red-500' : 'bg-akz'}`} aria-hidden />{status}
            </span>
          </motion.div>
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1, duration: 0.5 }} className="flex min-w-0 flex-col justify-center gap-5">
            <div className="rounded-2xl border border-white/[0.07] bg-black/35 p-5">
              <p className="ueber">Status</p>
              <p className="mt-2 text-[15px] font-semibold text-white">Starts when <a href={`https://x.com/${X_KONTO}`} target="_blank" rel="noreferrer" className="knopf-leer">@{X_KONTO}</a> reaches <b>{ziel} followers</b> on X</p>
              {follower !== null && offen && (
                <>
                  <div className="mt-4 h-3 overflow-hidden rounded-full bg-white/[0.07]"><motion.div className="relative h-full rounded-full bg-akz shadow-[0_0_16px_rgb(var(--akz)/0.6)]" initial={{ width: 0 }} animate={{ width: `${anteil}%` }} transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }} /></div>
                  <p className="zahl mt-2 flex justify-between text-xs text-white/50"><span><b className="text-white">{follower}</b> / {ziel} followers</span><span>{anteil}%</span></p>
                </>
              )}
              {!offen && <p className="mt-3 text-sm font-bold text-akz">🎉 Reached – the cup is on{gewonnen ? ` (${gewonnen.name})` : ''}!</p>}
            </div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4 lg:grid-cols-2 2xl:grid-cols-4">
              <Kennzahl label="Registered" wert={stand ? stand.angemeldet : null} />
              <Kennzahl label="Votes" wert={stand ? gesamt : null} />
              <Kennzahl label={gewonnen ? gewonnen.plaetze.split(' ')[1] : 'Slots'} wert={gewonnen ? gewonnen.plaetze.split(' ')[0] : '25–100'} />
              <Kennzahl label="Games" wert={5} />
            </div>
          </motion.div>
        </div>
      </section>

      {/* ------------------------------------------------ Reiter: eine sichtbare Zeile, Cup-Tag-Reiter mit Schloss */}
      <nav className="fl-fest ohne-leiste flex gap-1 overflow-x-auto p-1.5" role="tablist">
        {reiterListe.map((r) => (
          <button key={r.id} type="button" role="tab" aria-selected={reiter === r.id} onClick={() => waehle(r.id)}
            className={`relative shrink-0 rounded-xl px-4 py-2 text-sm font-semibold transition ${reiter === r.id ? 'text-[#04050a]' : r.zu ? 'text-white/35 hover:text-white/60' : 'text-white/65 hover:text-white'}`}>
            {reiter === r.id && <motion.span layoutId="cup-reiter" className="absolute inset-0 rounded-xl bg-akz" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
            <span className="relative inline-flex items-center gap-1.5">{r.zu && <span aria-hidden>🔒</span>}{r.titel}{r.offen && <span className="h-1.5 w-1.5 rounded-full bg-amber-300" title="Open for you" />}</span>
          </button>
        ))}
        {!!stand?.admin && <a href="/site/cup?tab=admin" className="ml-auto shrink-0 rounded-xl px-4 py-2 text-sm font-semibold text-amber-200 hover:text-amber-100">Admin ↗</a>}
      </nav>

      <AnimatePresence mode="wait">
        <motion.div key={reiter} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} className="min-h-[40vh]">{inhalt}</motion.div>
      </AnimatePresence>
    </div>
  );
}
