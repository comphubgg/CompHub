'use client';

/*
 * Eine Custom-Session (lib/creator) - in Reitern statt einer langen Seite (Betreiber, 30.11.2026, Vorbild die Event-Seite von Fortnite Tracker):
 *
 *   Overview      Datum, Modus, Karte, Wertung, Regeln, Anmeldung bzw. der eigene Stand
 *   Leaderboard   Rang (Medaillen 1-3), Flagge, Namen untereinander, Points / Matches / Wins; "nach Spiel N", Find player, Options
 *                 (Land, nur mein Team, Teams ohne Spiel ausblenden), Blaettern
 *   Matches       je Spiel Sieger, meiste Elims; ein Klick oeffnet Platzierungen und Endkarte des Spiels
 *   Player Stats  sortierbar: Elims, Schaden, Durchschnittsplatz, Siege, Spiele
 *   Team Stats    dasselbe je Team
 *   Drop Map      eigenen Drop setzen
 *   Streams       Twitch der angemeldeten Spieler (nur wenn es welche gibt)
 *
 * Bausteine: app/components/event (Reiterleiste, Werkzeugzeile, Leaderboard, Statistik-Tabelle) - dieselben sollen /cup und die Cup-Tag-Vorschau nehmen.
 * Der Reiter steht in der Adresse (?tab=, ?game=); Vorgabe: Leaderboard, sobald es Spiele gibt, sonst Overview. Alle 20 s neu bei sichtbarem Tab.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import Fusszeile from '@/app/components/Fusszeile';
import { sichtbarerTakt } from '@/app/lib/takt';
import { bestenliste, bereicheAus, preiseFuerRang, VORLAGEN } from '@/lib/creatorWertung.mjs';
import EventReiter, { useReiter, type Reiter } from '@/app/components/event/EventReiter';
import EventWerkzeuge, { optionKnopf } from '@/app/components/event/EventWerkzeuge';
import EventBestenliste, { Rang, type BestenZeile } from '@/app/components/event/EventBestenliste';
import EventTabelle, { type Spalte, type StatZeile } from '@/app/components/event/EventTabelle';
import EventRahmen from '@/app/components/event/EventRahmen';
import TeamFlagge from '@/components/TeamFlagge';
import EventStatistik, { type EventStatSpieler } from '@/app/components/event/EventStatistik';
import EventPreise, { platzText, type EventPreis } from '@/app/components/event/EventPreise';
import { knopf, randKnopf, eingabe, datum, HostedBadge, DropMap, EndKarte, type Drop, type Endkarte } from '../../Teile';
import SofortSpiele from '@/app/components/sofort/SofortSpiele';
import { MeineWerte, DemoLeiste, type DemoStand, type MeineZeile } from './MeineWerte';

type SpielSpieler = { name: string; elims: number; schaden: number | null; k: string | null; land: string | null; genommen?: number; treffer?: number; krit?: number; sturmSek?: number; strecke?: number };
interface Antwort {
  ok: boolean; fehler?: string;
  creator: { slug: string; name: string; avatar: string | null; twitch: string | null; demo: boolean; unlisted: boolean };
  session: {
    id: string; name: string; beginn: number; modus: string; modusName: string; spieleZahl: number; gespielt: number; zugang: 'offen' | 'freigabe' | 'qualifiziert';
    anmeldungOffen: boolean; phase: 'kommt' | 'live' | 'vorbei'; angemeldet: number; plaetze: number; demo: boolean;
    wertung: { platz: number[]; elim: number; elimMax: number | null }; vorlage: string; preise: EventPreis[]; qualiText: string; karteTitel: string; karteArt: 'br' | 'reload' | null; kalibriert: boolean;
    qualiQuelle: { session: string; topN: number; name: string | null } | null; qualifiziertZahl: number;
  };
  teams: Array<{ name: string | null; spieler: string[]; k: Array<string | null>; land: Array<string | null> }>;
  streams: Array<{ epic: string; twitch: string }>;
  warteZahl: number;
  drop: Drop;
  spiele: Array<{
    nr: number; quelle: 'replay' | 'manuell'; zeit: number; herkunft: string | null; menschen: number; laengeSek: number | null;
    teams: Array<{ platz: number | null; spieler: SpielSpieler[] }>;
    endkarte: Endkarte | null;
  }>;
  karteBild: string | null;
  ich: null | {
    name: string; epicVerifiziert: boolean; epicName: string | null; qualifiziert: boolean; k: string | null;
    anmeldung: null | { status: 'drin' | 'wartet' | 'abgelehnt'; team: string; drop: { x: number; y: number } | null; zeit: number };
    /** Der eigene Lobby-Bot (Vorab-Freundschaft), wenn man drin ist. */
    vorfreund?: { botName: string | null; zustand: string | null; text: string } | null;
  };
  verwalter: unknown;
  demo: DemoStand;
}
interface BZeile {
  schluessel: string; rang: number; punkte: number; elims: number; siege: number; schaden: number | null; schnittPlatz: number | null;
  spieler: Array<{ epicId: string | null; name: string; elims: number; schaden: number }>;
  spiele: Array<{ nr: number; platz: number | null; elims: number; punkte: number }>;
}

const ZUGANG = { offen: 'Open sign-up', freigabe: 'Host approves every sign-up', qualifiziert: 'Qualified players only' };
const REITER_IDS = ['overview', 'leaderboard', 'mine', 'matches', 'stats', 'players', 'teams', 'prizes', 'drop', 'streams'] as const;
type ReiterId = typeof REITER_IDS[number];
const fakt = 'rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-3';

function Hinweis() {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => { void Promise.resolve().then(() => {
    const e = new URLSearchParams(window.location.search).get('epic');
    if (e) setText(e === 'verbunden' ? 'Epic account verified ✓ - you can sign up now.' : e === 'vergeben' ? 'This Epic account is already linked to another CompHub account.' : 'Epic verification did not go through. Please try again.');
  }); }, []);
  if (!text) return null;
  return <div className="rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 py-3 text-center text-sm text-sky-200">{text}</div>;
}

/** Die Spiele in der Form von lib/creatorWertung bestenliste (Schluessel statt Epic-Konto). */
const fuerWertung = (spiele: Antwort['spiele']) => spiele.map((sp) => ({
  nr: sp.nr, teams: sp.teams.map((t) => ({ platz: t.platz, spieler: t.spieler.map((x) => ({ epicId: x.k, name: x.name, elims: x.elims, ...(x.schaden !== null ? { schaden: x.schaden } : {}) })) })),
}));
const rechne = (spiele: Antwort['spiele'], wertung: Antwort['session']['wertung']) => bestenliste(fuerWertung(spiele), wertung) as unknown as BZeile[];

/* ------------------------------------------------------------ Streams */

function Streams({ streams }: { streams: Antwort['streams'] }) {
  const [live, setLive] = useState<Record<string, { isLive: boolean; viewers: number; title?: string }>>({});
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);
  useEffect(() => {
    if (!streams.length) return undefined;
    const holen = () => fetch('/api/live-status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usernames: streams.map((s) => s.twitch) }) })
      .then((r) => r.json()).then((j) => setLive(j ?? {})).catch(() => {});
    void holen();
    return sichtbarerTakt(() => { void holen(); }, 60_000);
  }, [streams]);
  const liste = [...streams].sort((a, b) => Number(Boolean(live[b.twitch]?.isLive)) - Number(Boolean(live[a.twitch]?.isLive)) || (live[b.twitch]?.viewers ?? 0) - (live[a.twitch]?.viewers ?? 0));
  const aktiv = gewaehlt ?? liste.find((s) => live[s.twitch]?.isLive)?.twitch ?? null;
  const parent = typeof window !== 'undefined' ? window.location.hostname : 'www.thecomphub.com';
  return (
    <div className="grid gap-4 py-4 sm:px-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="overflow-hidden rounded-xl border border-zinc-800 bg-black">
        {aktiv
          ? <iframe key={aktiv} title={`twitch.tv/${aktiv}`} className="aspect-video w-full" allowFullScreen src={`https://player.twitch.tv/?channel=${encodeURIComponent(aktiv)}&parent=${parent}&muted=true`} />
          : <p className="grid aspect-video place-items-center px-4 text-center text-sm text-slate-500">Nobody is live right now - pick a channel to watch.</p>}
      </div>
      <ul className="divide-y divide-zinc-800 rounded-xl border border-zinc-800">
        {liste.map((s) => {
          const l = live[s.twitch];
          return (
            <li key={s.twitch}>
              <button type="button" onClick={() => setGewaehlt(s.twitch)} className={`flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm transition hover:bg-white/[0.03] ${aktiv === s.twitch ? 'bg-sky-500/10' : ''}`}>
                <span className={`h-2 w-2 shrink-0 rounded-full ${l?.isLive ? 'animate-pulse bg-rose-500' : 'bg-zinc-600'}`} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-slate-100">{s.epic}</span>
                  <span className="block truncate text-xs text-slate-500">twitch.tv/{s.twitch}{l?.isLive ? ` · ${l.viewers} viewers` : ''}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------ Seite */

export default function SessionSeite({ slug, session }: { slug: string; session: string }) {
  const [d, setD] = useState<Antwort | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const [team, setTeam] = useState('');
  const [bearbeiten, setBearbeiten] = useState(false);
  const [suche, setSuche] = useState('');
  const [bis, setBis] = useState<number | null>(null);
  const [nurIch, setNurIch] = useState(false);
  const [ohneSpiel, setOhneSpiel] = useState(true);
  const [land, setLand] = useState('');
  const [alleChips, setAlleChips] = useState(false);
  const params = useSearchParams();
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

  const hatSpiele = Boolean(d?.spiele.length);
  const mitStreams = Boolean(d?.streams.length); const mitPreisen = Boolean(d?.session.preise.length);
  const meinK = d?.ich?.k ?? null;
  const mitMir = Boolean(meinK && d?.spiele.some((sp) => sp.teams.some((t) => t.spieler.some((x) => x.k === meinK))));
  const erlaubt = useMemo(() => REITER_IDS.filter((r) => (r !== 'streams' || mitStreams) && (r !== 'prizes' || mitPreisen) && (r !== 'mine' || mitMir)), [mitStreams, mitPreisen, mitMir]);
  const [reiter, waehle] = useReiter<ReiterId>(erlaubt, hatSpiele ? 'leaderboard' : 'overview');
  const spielNr = Number(params.get('game')) || null;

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

  /* ------------------------------------------------------------ Gerechnetes */
  const nummern = useMemo(() => (d?.spiele ?? []).map((s) => s.nr).sort((a, b) => a - b), [d]);
  const letzte = nummern[nummern.length - 1] ?? 0;
  const stand = bis && nummern.includes(bis) ? bis : letzte;
  const landVon = useMemo(() => {
    const m = new Map<string, string | null>();
    for (const sp of d?.spiele ?? []) for (const t of sp.teams) for (const x of t.spieler) if (x.k && x.land) m.set(x.k, x.land);
    for (const t of d?.teams ?? []) t.k.forEach((k, i) => { if (k && t.land[i]) m.set(k, t.land[i]); });
    return m;
  }, [d]);
  const zeilen = useMemo(() => (d ? rechne(d.spiele.filter((s) => s.nr <= stand), d.session.wertung) : []), [d, stand]);
  const vorher = useMemo(() => {
    if (!d) return null;
    const vor = nummern.filter((n) => n < stand);
    if (!vor.length) return null;
    return new Map(rechne(d.spiele.filter((s) => s.nr <= vor[vor.length - 1]), d.session.wertung).map((z) => [z.schluessel, z.rang]));
  }, [d, nummern, stand]);
  const meinTeam = useMemo(() => {
    const ich = d?.ich?.k;
    if (!ich || !d) return new Set<string>();
    const t = d.teams.find((x) => x.k.includes(ich));
    return new Set((t?.k ?? [ich]).filter(Boolean) as string[]);
  }, [d]);
  // Die eigene Zeile im Leaderboard (nach dem gewaehlten Spiel) - fuer "You · #N" und My Stats.
  const meineZeile = useMemo(() => (meinTeam.size ? zeilen.find((z) => z.spieler.some((x) => x.epicId && meinTeam.has(x.epicId))) ?? null : null), [zeilen, meinTeam]);
  const laender = useMemo(() => [...new Set([...landVon.values()].filter(Boolean) as string[])].sort(), [landVon]);

  const bestenZeilen: BestenZeile[] = useMemo(() => {
    if (!d) return [];
    const meins = (keys: Array<string | null>) => keys.some((k) => k && meinTeam.has(k));
    const raus: BestenZeile[] = zeilen.map((z) => ({
      schluessel: z.schluessel, rang: z.rang, punkte: z.punkte, spiele: z.spiele.length, siege: z.siege, elims: z.elims,
      spieler: z.spieler.map((s) => ({ name: s.name, land: s.epicId ? landVon.get(s.epicId) ?? null : null })),
      diff: vorher?.has(z.schluessel) ? vorher.get(z.schluessel)! - z.rang : null,
      markiert: meins(z.spieler.map((s) => s.epicId)),
      // Im Geld: die Platz-Preise des Creators fuer diesen Rang (nie CompHub-Leistungen).
      marken: (preiseFuerRang(d.session.preise, z.rang) as EventPreis[]).map((p) => (
        <span key={p.id} className="rounded bg-amber-400/15 px-1.5 text-[10px] font-bold uppercase tracking-wide text-amber-300" title={`Prize by ${d.creator.name}`}>🎁 {p.betrag || p.name}</span>
      )),
    }));
    // Angemeldete Teams ohne Spiel (Option "... without games").
    if (!ohneSpiel) {
      const imBoard = new Set(zeilen.flatMap((z) => z.spieler.map((s) => s.epicId)).filter(Boolean) as string[]);
      d.teams.forEach((t, i) => {
        if (t.k.some((k) => k && imBoard.has(k))) return;
        raus.push({ schluessel: `anm-${i}`, rang: null, punkte: null, spiele: 0, siege: 0, elims: 0, spieler: t.spieler.map((n, j) => ({ name: n, land: t.land[j] })), markiert: meins(t.k) });
      });
    }
    return raus.filter((z) => (!nurIch || z.markiert) && (!land || z.spieler.some((s) => s.land === land)));
  }, [d, zeilen, vorher, ohneSpiel, nurIch, land, landVon, meinTeam]);

  const spielerStats: StatZeile[] = useMemo(() => {
    const je = new Map<string, { name: string; land: string | null; elims: number; schaden: number | null; siege: number; plaetze: number[]; spiele: number; team: string[]; k: string | null }>();
    for (const sp of d?.spiele ?? []) for (const t of sp.teams) for (const x of t.spieler) {
      const key = x.k ?? `n:${x.name.toLowerCase()}`;
      const s = je.get(key) ?? je.set(key, { name: x.name, land: x.land, elims: 0, schaden: null, siege: 0, plaetze: [], spiele: 0, team: [], k: x.k }).get(key)!;
      s.name = x.name || s.name; s.elims += x.elims; s.spiele += 1;
      if (x.schaden !== null) s.schaden = (s.schaden ?? 0) + x.schaden;
      if (t.platz) s.plaetze.push(t.platz);
      if (t.platz === 1) s.siege += 1;
      s.team = t.spieler.filter((y) => y !== x).map((y) => y.name);
    }
    return [...je.entries()].map(([key, s]) => ({
      schluessel: key, spieler: [{ name: s.name, land: s.land }], unter: d?.session.modus !== 'solo' && s.team.length ? `with ${s.team.join(', ')}` : undefined,
      markiert: Boolean(s.k && meinTeam.has(s.k)),
      werte: { elims: s.elims, schaden: s.schaden, schnitt: s.plaetze.length ? s.plaetze.reduce((a, b) => a + b, 0) / s.plaetze.length : null, siege: s.siege, spiele: s.spiele, elimsJe: s.spiele ? s.elims / s.spiele : null, best: s.plaetze.length ? Math.min(...s.plaetze) : null },
    })).filter((z) => !land || z.spieler[0].land === land);
  }, [d, land, meinTeam]);

  const statSpieler: EventStatSpieler[] = useMemo(() => {
    const je = new Map<string, EventStatSpieler & { plaetze: number[] }>();
    const plus = (a: number | null | undefined, b: number | undefined) => (Number.isFinite(b) ? (a ?? 0) + (b as number) : a ?? null);
    for (const sp of d?.spiele ?? []) for (const t of sp.teams) for (const x of t.spieler) {
      const key = x.k ?? `n:${x.name.toLowerCase()}`;
      const s = je.get(key) ?? je.set(key, { schluessel: key, name: x.name, land: x.land, spiele: 0, elims: 0, siege: 0, schnitt: null, plaetze: [] }).get(key)!;
      s.name = x.name || s.name; s.spiele += 1; s.elims += x.elims;
      if (t.platz) s.plaetze.push(t.platz);
      if (t.platz === 1) s.siege += 1;
      s.schaden = plus(s.schaden, x.schaden ?? undefined); s.genommen = plus(s.genommen, x.genommen); s.treffer = plus(s.treffer, x.treffer);
      s.krit = plus(s.krit, x.krit); s.sturmSek = plus(s.sturmSek, x.sturmSek); s.strecke = plus(s.strecke, x.strecke);
    }
    return [...je.values()].map((s) => ({ ...s, schnitt: s.plaetze.length ? s.plaetze.reduce((a, b) => a + b, 0) / s.plaetze.length : null }));
  }, [d]);

  const teamStats: StatZeile[] = useMemo(() => (d ? rechne(d.spiele, d.session.wertung) : []).map((z) => {
    const plaetze = z.spiele.map((s) => s.platz).filter((p): p is number => Boolean(p));
    return {
      schluessel: z.schluessel, spieler: z.spieler.map((s) => ({ name: s.name, land: s.epicId ? landVon.get(s.epicId) ?? null : null })),
      markiert: z.spieler.some((s) => s.epicId && meinTeam.has(s.epicId)),
      werte: { punkte: z.punkte, elims: z.elims, siege: z.siege, schnitt: z.schnittPlatz, schaden: z.schaden, spiele: z.spiele.length, best: plaetze.length ? Math.min(...plaetze) : null },
    };
  }).filter((z) => !land || z.spieler.some((s) => s.land === land)), [d, landVon, land, meinTeam]);

  if (!d) return <main className="grid min-h-screen place-items-center bg-zinc-950 px-4 text-sm text-slate-400">{fehler || 'Loading…'}</main>;
  const s = d.session;
  const solo = s.modus === 'solo';
  const ich = d.ich;
  const meine = ich?.anmeldung ?? null;
  const wort = solo ? 'players' : 'teams';
  const istMeins = (keys: Array<string | null>) => keys.some((k) => k && meinTeam.has(k));

  const reiterListe: Array<Reiter<ReiterId>> = [
    { id: 'overview', titel: 'Overview' },
    { id: 'leaderboard', titel: 'Leaderboard', live: s.phase === 'live' },
    ...(mitMir ? [{ id: 'mine' as const, titel: 'My Stats' }] : []),
    { id: 'matches', titel: 'Matches', zahl: d.spiele.length || null },
    { id: 'stats', titel: 'Statistics' },
    { id: 'players', titel: 'Player Stats' },
    { id: 'teams', titel: 'Team Stats' },
    ...(s.preise.length ? [{ id: 'prizes' as const, titel: 'Prize Pool' }] : []),
    { id: 'drop', titel: 'Drop Map' },
    ...(d.streams.length ? [{ id: 'streams' as const, titel: 'Streams', zahl: d.streams.length }] : []),
  ];

  /* ------------------------------------------------------------ Anmeldung */
  const anmeldung = () => {
    if (s.phase === 'vorbei') return <p className="text-sm text-slate-400">This session is over{zeilen[0] ? ` - won by ${zeilen[0].spieler.map((x) => x.name).join(' · ')}` : ''}.</p>;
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
          {meine.status === 'drin' && <p className="mt-3 text-sm text-slate-300">Claim your drop spot in the <button type="button" onClick={() => waehle('drop')} className="font-semibold text-sky-400 hover:underline">Drop Map</button> tab. The host shares the custom lobby (matchmaking key) on stream or in their Discord.</p>}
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

  /* ------------------------------------------------------------ Reiter */
  const optionen = (mitSpiel: boolean) => (
    <>
      {mitSpiel && nummern.length > 1 && (
        <span className="flex flex-wrap items-center gap-1">
          <span className="mr-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">After game</span>
          {nummern.map((n) => <button key={n} type="button" onClick={() => setBis(n === letzte ? null : n)} className={optionKnopf(n === stand)}>{n}</button>)}
        </span>
      )}
      {laender.length > 1 && (
        <select value={land} onChange={(e) => setLand(e.target.value)} aria-label="Country" className="h-8 rounded-full border border-zinc-700 bg-zinc-950 px-3 text-xs font-bold text-slate-300">
          <option value="">All countries</option>
          {laender.map((l) => <option key={l} value={l}>{l.toUpperCase()}</option>)}
        </select>
      )}
      {mitSpiel && meinTeam.size > 0 && <button type="button" onClick={() => setNurIch(!nurIch)} className={optionKnopf(nurIch)}>Only my {solo ? 'row' : 'team'}</button>}
      {mitSpiel && d.teams.length > 0 && <button type="button" onClick={() => setOhneSpiel(!ohneSpiel)} className={optionKnopf(ohneSpiel)}>Hide {wort} without games</button>}
    </>
  );
  const filterZahl = (stand !== letzte ? 1 : 0) + (land ? 1 : 0) + (nurIch ? 1 : 0) + (!ohneSpiel ? 1 : 0);

  const inhalt = () => {
    if (reiter === 'overview') {
      return (
        <div className="grid gap-4 py-4 sm:px-4 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-4">
            <div className={fakt}>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold text-slate-100">Sign up</h2>
                <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 text-[11px] font-semibold text-slate-300">{ZUGANG[s.zugang]}</span>
                {s.phase !== 'vorbei' && <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${s.anmeldungOffen ? 'bg-emerald-500/15 text-emerald-300' : 'bg-zinc-800 text-slate-400'}`}>{s.anmeldungOffen ? 'Open' : 'Closed'}</span>}
              </div>
              {fehler && <p className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">{fehler}</p>}
              <div className="mt-3">{anmeldung()}</div>
            </div>
            <div className={fakt}>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold text-slate-100">Scoring</h2>
                <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-bold text-sky-300">{(VORLAGEN as Record<string, { name: string }>)[s.vorlage]?.name ?? 'Custom'}</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {(bereicheAus(s.wertung.platz) as Array<{ von: number; bis: number; punkte: number }>).slice(0, alleChips ? undefined : 12).map((b) => (
                  <span key={b.von} className="rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs tabular-nums text-slate-300"><b className="text-slate-100">{platzText(b)}</b> {b.punkte}</span>
                ))}
                {!alleChips && bereicheAus(s.wertung.platz).length > 12 && <button type="button" onClick={() => setAlleChips(true)} className="rounded-lg border border-zinc-800 px-2 py-1 text-xs font-semibold text-sky-400">+{bereicheAus(s.wertung.platz).length - 12} more</button>}
                <span className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-2 py-1 text-xs font-bold tabular-nums text-sky-200">{s.wertung.elim} per elim{s.wertung.elimMax ? ` · max ${s.wertung.elimMax} per game` : ''}</span>
              </div>
              <p className="mt-2 text-xs text-slate-500">{s.spieleZahl} games · ties: wins, then elims per game, then average placement (like Epic).</p>
              {s.qualiText && <p className="mt-2 text-sm text-slate-300"><b className="text-slate-100">Qualification:</b> {s.qualiText}</p>}
              {s.zugang === 'qualifiziert' && <p className="mt-2 text-xs text-slate-500">{s.qualifiziertZahl} qualified Epic account{s.qualifiziertZahl === 1 ? '' : 's'}{s.qualiQuelle ? ` - top ${s.qualiQuelle.topN} of “${s.qualiQuelle.name ?? 'an earlier session'}”` : ''}.</p>}
            </div>
          </div>
          <dl className="grid grid-cols-2 content-start gap-2">
            {([['Date', datum(s.beginn)], ['Mode', s.modusName], ['Map', s.karteTitel], ['Games', `${s.gespielt} / ${s.spieleZahl}`], ['Signed up', `${s.angemeldet} / ${s.plaetze}`], ['Access', ZUGANG[s.zugang].replace(' every sign-up', '')]] as Array<[string, string]>).map(([t, w]) => (
              <div key={t} className={fakt}><dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">{t}</dt><dd className="mt-0.5 truncate text-sm font-bold text-slate-100">{w}</dd></div>
            ))}
            {d.teams.length > 0 && (
              <div className={`${fakt} col-span-2`}>
                <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Signed up ({d.teams.length} {wort}{d.warteZahl ? ` · ${d.warteZahl} waiting` : ''})</dt>
                <dd className="mt-1 max-h-40 space-y-0.5 overflow-y-auto text-sm text-slate-300">{d.teams.map((t, i) => <p key={i} className="truncate">{t.name ? <b className="text-sky-300">{t.name}: </b> : null}{t.spieler.join(' · ')}</p>)}</dd>
              </div>
            )}
          </dl>
        </div>
      );
    }
    if (reiter === 'leaderboard') {
      return (
        <>
          <EventWerkzeuge suche={suche} setSuche={setSuche} optionen={optionen(true)} aktiveFilter={filterZahl} />
          <EventBestenliste zeilen={bestenZeilen} suche={suche} ich={meineZeile?.schluessel ?? null}
            titel="Leaderboard"
            unter={`${zeilen.length} ${wort} · ${hatSpiele ? (stand === letzte ? `after ${letzte} of ${s.spieleZahl} games` : `standings after game ${stand} of ${letzte}`) : 'no games yet'}`}
            leer={hatSpiele ? 'Nothing matches these options.' : 'No results yet - the leaderboard fills after game 1.'} />
        </>
      );
    }
    if (reiter === 'matches') {
      const sp = spielNr ? d.spiele.find((x) => x.nr === spielNr) : null;
      if (sp) {
        return (
          <div className="py-4 sm:px-4">
            <button type="button" onClick={() => waehle('matches', { game: null })} className="text-xs font-semibold text-slate-400 hover:text-sky-300">← All matches</button>
            <h2 className="mt-2 text-lg font-extrabold text-slate-100">Game {sp.nr} <span className="text-sm font-semibold text-slate-500">· {sp.menschen} players{sp.laengeSek ? ` · ${Math.round(sp.laengeSek / 60)} min` : ''} · {sp.quelle === 'replay' ? 'from the replay' : 'entered by the host'}</span></h2>
            {sp.herkunft && <p className="mt-1 text-xs text-amber-200/80">Data source: {sp.herkunft}</p>}
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <div className="overflow-hidden rounded-xl border border-zinc-800">
                <table className="w-full table-fixed text-sm">
                  <thead className="bg-zinc-950/60 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                    <tr><th className="w-16 py-2 pl-3 text-left">Place</th><th className="py-2 pl-1 text-left">{solo ? 'Player' : 'Team'}</th><th className="w-14 px-1 py-2 text-right">Elims</th><th className="hidden w-20 py-2 pl-1 pr-3 text-right sm:table-cell">Damage</th></tr>
                  </thead>
                  <tbody>
                    {sp.teams.map((t, i) => {
                      const schaden = t.spieler.some((x) => x.schaden !== null) ? t.spieler.reduce((a, x) => a + (x.schaden ?? 0), 0) : null;
                      return (
                        <tr key={i} className={`border-t border-zinc-800/70 ${istMeins(t.spieler.map((x) => x.k)) ? 'bg-sky-500/10' : ''}`}>
                          <td className="py-2 pl-3"><Rang rang={t.platz} /></td>
                          <td className="py-2 pl-1"><span className="flex min-w-0 items-center gap-2.5"><TeamFlagge laender={t.spieler.map((x) => x.land ?? undefined)} groesse={20} /><span className="min-w-0">{t.spieler.map((x, j) => <span key={j} className="block truncate font-semibold text-slate-100">{x.name}</span>)}</span></span></td>
                          <td className="px-1 py-2 text-right tabular-nums text-slate-300">{t.spieler.reduce((a, x) => a + x.elims, 0)}</td>
                          <td className="hidden py-2 pl-1 pr-3 text-right tabular-nums text-slate-400 sm:table-cell">{schaden === null ? '–' : schaden.toLocaleString('en-US')}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Final map</h3>
                {sp.endkarte && d.karteBild ? <EndKarte bild={d.karteBild} k={sp.endkarte} />
                  : <p className="rounded-xl border border-zinc-800 px-4 py-8 text-center text-sm text-slate-500">{sp.quelle === 'manuell' ? 'Entered by hand - a final map needs the replay of the game.' : 'This map is not calibrated for positions yet.'}</p>}
              </div>
            </div>
          </div>
        );
      }
      // Sofort-Analyse (lib/creatorSofort): erkannte Spiele mit Match-ID und Stand der Auswertung - zeigt nichts, solange nichts erkannt ist.
      const sofort = <SofortSpiele slug={slug} session={session} />;
      if (!d.spiele.length) return <>{sofort}<p className="px-4 py-10 text-center text-sm text-slate-500">No matches played yet.</p></>;
      return (
        <>{sofort}
        <ul className="divide-y divide-zinc-800/70">
          {[...d.spiele].sort((a, b) => b.nr - a.nr).map((x) => {
            const sieger = x.teams.find((t) => t.platz === 1);
            const top = x.teams.flatMap((t) => t.spieler.map((y) => ({ ...y, platz: t.platz ?? 999 }))).sort((a, b) => b.elims - a.elims || a.platz - b.platz)[0];
            return (
              <li key={x.nr}>
                <button type="button" onClick={() => waehle('matches', { game: String(x.nr) })} className="flex w-full flex-wrap items-center gap-x-6 gap-y-2 px-4 py-4 text-left transition hover:bg-white/[0.03]">
                  <span className="w-20 shrink-0"><span className="block text-sm font-black text-slate-100">Game {x.nr}</span><span className="block text-[11px] text-slate-500">{x.menschen} players{x.laengeSek ? ` · ${Math.round(x.laengeSek / 60)} min` : ''}</span></span>
                  <span className="min-w-[10rem] flex-1">
                    <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-amber-300/80">👑 Victory Royale</span>
                    <span className="flex items-center gap-2"><TeamFlagge laender={(sieger?.spieler ?? []).map((y) => y.land ?? undefined)} groesse={18} /><span className="truncate font-semibold text-slate-100">{sieger ? sieger.spieler.map((y) => y.name).join(' · ') : '–'}</span></span>
                  </span>
                  <span className="min-w-[8rem]">
                    <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Most elims</span>
                    <span className="block truncate text-sm font-semibold text-slate-200">{top ? `${top.name} · ${top.elims}` : '–'}</span>
                  </span>
                  {(() => {
                    const mein = meinK ? x.teams.find((t) => t.spieler.some((y) => y.k === meinK)) : null;
                    return mein ? <span className="rounded-lg border border-sky-500/50 bg-sky-500/10 px-2.5 py-1 text-xs font-bold text-sky-200">You: #{mein.platz ?? '?'} · {mein.spieler.reduce((a, y) => a + y.elims, 0)} elim{mein.spieler.reduce((a, y) => a + y.elims, 0) === 1 ? '' : 's'}</span> : null;
                  })()}
                  <span className="ml-auto text-xs font-bold text-sky-400">Placements & final map →</span>
                </button>
              </li>
            );
          })}
        </ul>
        </>
      );
    }
    if (reiter === 'mine' && meineZeile && meinK) {
      const schadenJeSpiel: Record<number, number | null> = {};
      for (const sp of d.spiele) {
        const t = sp.teams.find((x) => x.spieler.some((y) => y.k === meinK));
        schadenJeSpiel[sp.nr] = t && t.spieler.some((y) => y.schaden !== null) ? t.spieler.reduce((a, y) => a + (y.schaden ?? 0), 0) : null;
      }
      return <MeineWerte zeile={meineZeile as unknown as MeineZeile} gesamt={zeilen.length} ich={meinK} statSpieler={statSpieler} schadenJeSpiel={schadenJeSpiel}
        spieleZahl={s.spieleZahl} demo={d.demo.aktiv} oeffne={(nr) => waehle('matches', { game: String(nr) })} />;
    }
    if (reiter === 'stats') {
      return (
        <div className="py-4 sm:px-4">
          <EventStatistik spieler={statSpieler} />
          {hatSpiele && <p className="mt-3 text-xs text-slate-500">From the replays of {d.spiele.filter((x) => x.quelle === 'replay').length} of {d.spiele.length} games. Damage, hits and distance only cover what the replay recorded (in a host replay: players near the recording player).</p>}
        </div>
      );
    }
    if (reiter === 'prizes') return <EventPreise preise={s.preise} von={d.creator.name} />;
    if (reiter === 'players' || reiter === 'teams') {
      const spieler = reiter === 'players';
      const spalten: Spalte[] = spieler
        ? [
          { id: 'elims', titel: 'Elims', mobil: true },
          { id: 'schaden', titel: 'Damage', kurz: 'Dmg', mobil: true, hilfe: 'Damage to players (from the replays)' },
          { id: 'schnitt', titel: 'Avg place', kurz: 'Avg', stellen: 1, kleinerBesser: true, mobil: true },
          { id: 'siege', titel: 'Wins' },
          { id: 'elimsJe', titel: 'Elims / game', stellen: 2 },
          { id: 'best', titel: 'Best place', kleinerBesser: true },
          { id: 'spiele', titel: 'Matches' },
        ]
        : [
          { id: 'punkte', titel: 'Points', kurz: 'Pts', mobil: true },
          { id: 'elims', titel: 'Elims', mobil: true },
          { id: 'siege', titel: 'Wins', mobil: true },
          { id: 'schnitt', titel: 'Avg place', stellen: 1, kleinerBesser: true },
          { id: 'schaden', titel: 'Damage' },
          { id: 'best', titel: 'Best place', kleinerBesser: true },
          { id: 'spiele', titel: 'Matches' },
        ];
      return (
        <>
          <EventWerkzeuge suche={suche} setSuche={setSuche} optionen={laender.length > 1 ? optionen(false) : undefined} aktiveFilter={land ? 1 : 0} />
          <EventTabelle key={reiter} zeilen={spieler ? spielerStats : teamStats} spalten={spalten} start={spieler ? 'elims' : 'punkte'} suche={suche}
            namenTitel={spieler || solo ? 'Player' : 'Team'} leer="No games yet - stats fill after game 1." />
          {spieler && hatSpiele && <p className="px-4 pt-3 text-xs text-slate-500">Damage comes from the replays; in a host replay it only covers players near the recording player, so it can be missing.</p>}
        </>
      );
    }
    if (reiter === 'drop') {
      return (
        <div className="py-4 sm:px-4">
          <p className="mb-3 text-sm text-slate-400">{s.karteTitel} · {d.drop.teams.filter((t) => t.form !== null).length} of {d.teams.length} {wort} placed</p>
          {d.demo.aktiv && d.demo.landung && <p className="mb-3 rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 py-2.5 text-sm text-sky-100">Your spot: where {d.demo.als?.name ?? 'you'} landed most often in this session (from the replays). The session is over, so the map is read-only.</p>}
          {d.demo.aktiv && !d.spiele.length && <p className="mb-3 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-sm text-amber-100">Demo: drag your name onto a spot, drag it to another one to move, or off the map to remove it. Only you see your demo spot{s.phase === 'kommt' ? ' - when the host locks the map, nobody can move any more' : ''}.</p>}
          <DropMap drop={d.drop} titel={s.name} solo={solo}
            eigener={meine?.status === 'drin' && s.phase !== 'vorbei' ? meine.drop : undefined}
            setzen={(p) => schicke({ was: 'drop', punkt: p })} />
          {fehler && <p className="mt-3 text-sm text-rose-300">{fehler}</p>}
        </div>
      );
    }
    return <Streams streams={d.streams} />;
  };

  return (
    <main className="min-h-screen bg-zinc-950 text-slate-200">
      <div className="mx-auto max-w-[1300px] space-y-5 px-4 py-6">
        <div className="flex flex-wrap items-center gap-3">
          <Link href={`/c/${slug}`} prefetch={false} className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-sky-400">
            <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M13 4l-6 6 6 6" /></svg>{d.creator.name}
          </Link>
          <span className="ml-auto"><HostedBadge /></span>
        </div>
        <Hinweis />
        <DemoLeiste demo={d.demo} angemeldet={Boolean(ich)} pfad={pfad} laeuft={laeuft}
          starten={(als) => { void schicke({ was: 'demo-start', als }).then((ok) => { if (ok) waehle(d.spiele.length ? 'mine' : 'overview'); }); }}
          beenden={() => { void schicke({ was: 'demo-ende' }); }} />

        <section className="relative overflow-hidden rounded-3xl border border-zinc-800 bg-zinc-900 p-5 sm:p-7">
          <span aria-hidden className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-sky-500/15 blur-3xl" />
          <div className="relative">
            <p className="text-[11px] font-black uppercase tracking-[0.3em] text-sky-300">{d.creator.name} · Custom games</p>
            <h1 className="mt-1 text-3xl font-black uppercase leading-[0.95] tracking-tight text-white sm:text-5xl">{s.name}</h1>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-semibold">
              {s.phase === 'live' && <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3 py-1 font-bold uppercase tracking-wider text-white"><span className="h-2 w-2 animate-pulse rounded-full bg-white" />Live</span>}
              {s.phase === 'vorbei' && <span className="rounded-full bg-zinc-800 px-3 py-1 font-bold uppercase tracking-wider text-slate-300">Finished</span>}
              {(d.creator.demo || s.demo) && <span className="rounded-full bg-amber-400/15 px-3 py-1 font-bold uppercase tracking-wider text-amber-300">Demo</span>}
              <span className="rounded-full border border-zinc-700 px-3 py-1 text-slate-300">{datum(s.beginn)}</span>
              <span className="rounded-full border border-zinc-700 px-3 py-1 text-slate-300">{s.modusName}</span>
              <span className="rounded-full border border-zinc-700 px-3 py-1 text-slate-300">{s.karteTitel}</span>
              <span className="rounded-full border border-zinc-700 px-3 py-1 text-slate-300">{s.gespielt}/{s.spieleZahl} games</span>
            </div>
            {(d.creator.demo || s.demo) && (
              <p className="mt-3 max-w-3xl text-xs text-amber-200/80">A sample session to show how creator sessions work.{d.spiele.some((x) => x.herkunft) ? ' The results are real: a real tournament lobby read from Epic’s server replays (source under each match), scored with this session’s scoring.' : ''}</p>
            )}
          </div>
        </section>

        <div>
          <EventReiter reiter={reiterListe} aktiv={reiter} waehle={(r) => waehle(r, { game: null })} label="Session"
            rechts={d.verwalter ? <Link href={`/c/${slug}/manage#s-${s.id}`} prefetch={false} className="rounded-full border border-zinc-700 px-3 py-1.5 text-xs font-bold text-slate-300 hover:border-sky-500 hover:text-sky-300">Manage</Link> : null} />
          <EventRahmen>{inhalt()}</EventRahmen>
        </div>
      </div>
      <Fusszeile />
    </main>
  );
}
