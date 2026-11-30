'use client';

/*
 * Das Creator-Admin (Betreiber, 30.11.2026): fuer das Konto mit den Creator-Rechten (Konto.creator, vom Admin vergeben) und den Admin.
 *
 *   Profil:    Name, Bio, Avatar, Banner, Twitch, Socials, gelistet oder nicht
 *   Sessions:  anlegen (Name, Datum/Uhrzeit, Modus, Zahl der Spiele, Karte, Wertung, Zugang, Plaetze, Qualifikationsregel),
 *              Anmeldung oeffnen/schliessen, beenden, loeschen
 *   Anmeldungen: zulassen, Warteliste, ablehnen, entfernen; Qualifizierte: Epic-Konto-Ids oder "Top N aus Session X"
 *   Ergebnisse: je Spiel das Replay hochladen (gelesen vom Dienst "live", lib/creatorReplay.mjs) oder von Hand eintragen
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { teamsAusAnmeldungen, wertungText } from '@/lib/creatorWertung.mjs';
import Punkte from './Punkte';
import Preise from './Preise';
import { karte, knopf, randKnopf, eingabe, datum } from '../../Teile';
import SperrlisteTafel, { type SperrEintragSicht } from '@/app/components/SperrlisteTafel';
import DropKarte from '@/app/components/drop/DropKarte';
import type { DropKartenDaten } from '@/lib/dropFlaechen';
import SofortSpiele from '@/app/components/sofort/SofortSpiele';

interface Karte { id: string; titel: string; art: 'br' | 'reload'; rahmen: unknown }
interface VAnmeldung { kontoId: string; epicId: string; epic: string; team: string; status: 'drin' | 'wartet' | 'abgelehnt'; zeit: number; drop: boolean }
interface VSession {
  session: {
    id: string; name: string; beginn: number; modus: string; modusName: string; spieleZahl: number; gespielt: number; zugang: 'offen' | 'freigabe' | 'qualifiziert';
    anmeldungOffen: boolean; phase: string; angemeldet: number; plaetze: number; wertung: { platz: number[]; elim: number; elimMax?: number | null }; preise?: Array<{ id: string; art: string; von: number | null; bis: number | null; name: string; text: string; betrag: string; bild: string | null }>; qualiText: string; karteTitel: string;
    qualiQuelle: { session: string; topN: number; name: string | null } | null; qualifiziertZahl: number;
  };
  spiele: Array<{ nr: number; quelle: 'replay' | 'manuell'; menschen: number; teams: Array<{ platz: number | null; spieler: Array<{ name: string; elims: number; k?: string | null }> }> }>;
  drop: DropKartenDaten;
  verwalter: {
    anmeldungen: VAnmeldung[]; qualifiziert: string[]; uploads: Array<{ name: string; nr: number; zeit: number; groesse: number }>;
    andereSessions: Array<{ id: string; name: string }>; zugang: string; plaetze: number; karte: string; beendet: boolean;
  };
}
interface Daten {
  ok: boolean; fehler?: string; admin: boolean;
  creator: { slug: string; name: string; bio: string; avatar: string | null; banner: string | null; twitch: string | null; socials: Record<string, string>; unlisted: boolean; demo?: boolean };
  karten: Karte[]; vorgabe: { platz: number[]; elim: number }; sessions: VSession[];
  sperrliste?: Record<string, SperrEintragSicht>;
}

const SOCIALS: Array<[string, string]> = [['x', 'X'], ['youtube', 'YouTube'], ['tiktok', 'TikTok'], ['instagram', 'Instagram'], ['discord', 'Discord invite'], ['website', 'Website']];
const MODI: Array<[string, string]> = [['solo', 'Solos'], ['duo', 'Duos'], ['trio', 'Trios'], ['squad', 'Squads']];
const ZUGAENGE: Array<[string, string]> = [['offen', 'Open - every verified Epic account'], ['freigabe', 'Invite-only - I approve every sign-up'], ['qualifiziert', 'Qualified only - Epic accounts on my list']];

const lokal = (ms: number) => { const d = new Date(ms); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const klein = 'rounded-lg border border-zinc-700 px-2.5 py-1 text-xs font-semibold text-slate-300 transition hover:border-sky-500/60 hover:text-sky-300 disabled:opacity-50';

function Feld({ titel, children, breit }: { titel: string; children: React.ReactNode; breit?: boolean }) {
  return <label className={`block text-xs font-semibold text-slate-400 ${breit ? 'sm:col-span-2' : ''}`}>{titel}<div className="mt-1">{children}</div></label>;
}

/* ------------------------------------------------------------ Session-Formular (neu und aendern) */

function SessionForm({ karten, vorgabe, alt, senden, abbrechen }: {
  karten: Karte[]; vorgabe: { platz: number[]; elim: number }; alt?: VSession['session'] & { karte: string };
  senden: (f: Record<string, unknown>) => Promise<boolean>; abbrechen?: () => void;
}) {
  const [f, setF] = useState(() => ({
    name: alt?.name ?? '', beginn: lokal(alt?.beginn ?? Date.now() + 86_400_000), modus: alt?.modus ?? 'trio', spieleZahl: String(alt?.spieleZahl ?? 5),
    karte: alt?.karte ?? karten[0]?.id ?? '', plaetze: String(alt?.plaetze ?? 100), zugang: alt?.zugang ?? 'offen', qualiText: alt?.qualiText ?? '',
  }));
  return (
    <form onSubmit={async (e) => {
      e.preventDefault();
      const ok = await senden({ ...f, beginn: new Date(f.beginn).getTime(), spieleZahl: Number(f.spieleZahl), plaetze: Number(f.plaetze) });
      if (ok && !alt) setF({ ...f, name: '' });
    }} className="grid gap-3 sm:grid-cols-2">
      <Feld titel="Session name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={60} placeholder="e.g. Friday Trios Customs #3" className={eingabe} /></Feld>
      <Feld titel="Date and time (your time zone)"><input type="datetime-local" value={f.beginn} onChange={(e) => setF({ ...f, beginn: e.target.value })} className={eingabe} /></Feld>
      <Feld titel="Mode"><select value={f.modus} onChange={(e) => setF({ ...f, modus: e.target.value })} className={eingabe}>{MODI.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></Feld>
      <Feld titel="Number of games"><input type="number" min={1} max={20} value={f.spieleZahl} onChange={(e) => setF({ ...f, spieleZahl: e.target.value })} className={eingabe} /></Feld>
      <Feld titel="Map"><select value={f.karte} onChange={(e) => setF({ ...f, karte: e.target.value })} className={eingabe}>{karten.map((k) => <option key={k.id} value={k.id}>{k.titel}</option>)}</select></Feld>
      <Feld titel="Player slots (max. players)"><input type="number" min={2} max={100} value={f.plaetze} onChange={(e) => setF({ ...f, plaetze: e.target.value })} className={eingabe} /></Feld>
      {!alt && <p className="text-xs text-slate-500 sm:col-span-2">Scoring starts as Epic standard ({wertungText(vorgabe).split(' · ').slice(0, 3).join(' · ')} …, {vorgabe.elim} per elim) - change it under “Scoring” after creating the session.</p>}
      <Feld titel="Access"><select value={f.zugang} onChange={(e) => setF({ ...f, zugang: e.target.value as typeof f.zugang })} className={eingabe}>{ZUGAENGE.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></Feld>
      <Feld titel="Qualification rule (shown on the page, optional)"><input value={f.qualiText} onChange={(e) => setF({ ...f, qualiText: e.target.value })} maxLength={400} placeholder="e.g. Top 10 of Friday Trios qualify for the final" className={eingabe} /></Feld>
      <div className="flex flex-wrap gap-3 sm:col-span-2">
        <button type="submit" className={knopf}>{alt ? 'Save session' : 'Create session'}</button>
        {abbrechen && <button type="button" onClick={abbrechen} className={randKnopf}>Cancel</button>}
      </div>
    </form>
  );
}

/* ------------------------------------------------------------ Ergebnisse von Hand */

function Manuell({ v, nr, senden, fertig }: { v: VSession; nr: number; senden: (k: Record<string, unknown>) => Promise<boolean>; fertig: () => void }) {
  const teams = teamsAusAnmeldungen(Object.fromEntries(v.verwalter.anmeldungen.map((a) => [a.kontoId, a])), v.session.modus) as Array<{ name: string | null; mitglieder: VAnmeldung[] }>;
  const alt = v.spiele.find((s) => s.nr === nr);
  const [zeilen, setZeilen] = useState(() => teams.map((t) => {
    const frueher = alt?.teams.find((x) => x.spieler.some((sp) => t.mitglieder.some((m) => m.epic === sp.name)));
    return { name: t.name ?? '', spieler: t.mitglieder.map((m) => ({ epicId: m.epicId, name: m.epic })), platz: String(frueher?.platz ?? ''), elims: String(frueher ? frueher.spieler.reduce((a, x) => a + x.elims, 0) : '') };
  }));
  const [frei, setFrei] = useState('');
  return (
    <form className="mt-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3" onSubmit={async (e) => {
      e.preventDefault();
      const eintraege = zeilen.filter((z) => z.platz).map((z) => ({ platz: Number(z.platz), elims: Number(z.elims) || 0, spieler: z.spieler }));
      // Weitere Teams ohne Anmeldung: "Platz; Elims; Name, Name" je Zeile.
      for (const zeile of frei.split('\n').map((x) => x.trim()).filter(Boolean)) {
        const [platz, elims, namen] = zeile.split(';').map((x) => x.trim());
        eintraege.push({ platz: Number(platz), elims: Number(elims) || 0, spieler: (namen ?? '').split(',').map((n) => ({ epicId: '', name: n.trim() })).filter((x) => x.name) });
      }
      if (await senden({ was: 'manuell', nr, teams: eintraege })) fertig();
    }}>
      <p className="text-xs text-slate-400">Placement and eliminations per {v.session.modus === 'solo' ? 'player' : 'team'} for game {nr}. Leave the placement empty for those who did not play.</p>
      <div className="mt-2 max-h-80 space-y-1.5 overflow-y-auto pr-1">
        {zeilen.map((z, i) => (
          <div key={i} className="flex items-center gap-2 text-sm">
            <input aria-label="Placement" inputMode="numeric" value={z.platz} onChange={(e) => setZeilen(zeilen.map((x, j) => (j === i ? { ...x, platz: e.target.value } : x)))} placeholder="#" className="w-14 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-center text-sm" />
            <input aria-label="Eliminations" inputMode="numeric" value={z.elims} onChange={(e) => setZeilen(zeilen.map((x, j) => (j === i ? { ...x, elims: e.target.value } : x)))} placeholder="elims" className="w-16 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-center text-sm" />
            <span className="min-w-0 flex-1 truncate text-slate-300">{z.name ? <b className="text-sky-300">{z.name}: </b> : null}{z.spieler.map((s) => s.name).join(' · ')}</span>
          </div>
        ))}
        {!zeilen.length && <p className="text-xs text-slate-500">No confirmed sign-ups - add the teams below.</p>}
      </div>
      <textarea value={frei} onChange={(e) => setFrei(e.target.value)} rows={2} placeholder={'Other teams, one per line: placement; elims; name, name\ne.g. 4; 6; PlayerOne, PlayerTwo'} className={`${eingabe} mt-2 font-mono text-xs`} />
      <button type="submit" className={`${knopf} mt-2`}>Save game {nr}</button>
    </form>
  );
}

/* ------------------------------------------------------------ Eine Session */

function SessionVerwalten({ slug, v, d, senden, neu }: { slug: string; v: VSession; d: Daten; senden: (k: Record<string, unknown>) => Promise<boolean>; neu: () => Promise<void> }) {
  const s = v.session;
  const [bearbeiten, setBearbeiten] = useState(false);
  const [dropOffen, setDropOffen] = useState(false);
  const [teil, setTeil] = useState<'punkte' | 'preise' | null>(null);
  const [manuell, setManuell] = useState<number | null>(null);
  const [ids, setIds] = useState('');
  const [vonSession, setVonSession] = useState(v.verwalter.andereSessions[0]?.id ?? '');
  const [topN, setTopN] = useState('10');
  const [upload, setUpload] = useState<Record<number, string>>({});
  const warte = useRef(new Set<string>());

  // Ausstehende Uploads nachfragen, bis der Leser fertig ist.
  const pruefe = useCallback(async (name: string, nr: number) => {
    if (warte.current.has(name)) return;
    warte.current.add(name);
    try {
      for (let i = 0; i < 300; i += 1) {
        const r = await fetch(`/api/creator/replay?slug=${slug}&session=${s.id}&name=${name}`, { cache: 'no-store', credentials: 'include' });
        const j = await r.json().catch(() => ({}));
        if (j?.fertig) {
          setUpload((u) => ({ ...u, [nr]: j.ok ? (j.schon ? 'Done.' : `Read ✓ - ${j.spieler ?? '?'} players imported into game ${nr}.`) : `✗ ${j.fehler ?? 'The replay could not be read.'}` }));
          await neu();
          return;
        }
        setUpload((u) => ({ ...u, [nr]: `Reading the replay… (${Math.round((Date.now() - (j?.seit ?? Date.now())) / 1000)} s)` }));
        await new Promise((w) => setTimeout(w, 1500));
      }
    } finally { warte.current.delete(name); }
  }, [slug, s.id, neu]);
  useEffect(() => { for (const u of v.verwalter.uploads) void pruefe(u.name, u.nr); }, [v.verwalter.uploads, pruefe]);

  const hochladen = async (nr: number, datei: File) => {
    if (!/\.replay$/i.test(datei.name)) { setUpload((u) => ({ ...u, [nr]: '✗ Pick the .replay file of the game.' })); return; }
    setUpload((u) => ({ ...u, [nr]: `Uploading ${(datei.size / 1048576).toFixed(1)} MB…` }));
    try {
      const r = await fetch(`/api/creator/replay?slug=${slug}&session=${s.id}&nr=${nr}&datei=${encodeURIComponent(datei.name)}`, { method: 'PUT', credentials: 'include', body: datei, headers: { 'Content-Type': 'application/octet-stream' } });
      const j = await r.json().catch(() => ({}));
      if (!j?.ok) { setUpload((u) => ({ ...u, [nr]: `✗ ${j?.fehler ?? 'The upload did not work.'}` })); return; }
      if (j.fertig) { setUpload((u) => ({ ...u, [nr]: `Read ✓ (already known file) - ${j.spieler ?? '?'} players imported into game ${nr}.` })); await neu(); return; }
      void pruefe(j.name, nr);
    } catch { setUpload((u) => ({ ...u, [nr]: '✗ The upload broke off - please try again.' })); }
  };

  const [bereit, setBereit] = useState<boolean | null>(null);
  useEffect(() => {
    let weg = false;
    fetch('/api/creator/replay?bereit=1', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (!weg) setBereit(Boolean(j?.bereit)); }).catch(() => { if (!weg) setBereit(false); });
    return () => { weg = true; };
  }, []);
  const anmeldungen = v.verwalter.anmeldungen;
  return (
    <article id={`s-${s.id}`} className={`${karte} scroll-mt-24`}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-slate-400">{datum(s.beginn)} · {s.modusName} · {s.spieleZahl} games · {s.karteTitel}</p>
          <h3 className="schrift-anzeige mt-1 text-xl font-extrabold">{s.name}</h3>
          <p className="mt-1 text-xs text-slate-500">{wertungText(s.wertung)}</p>
        </div>
        <Link href={`/c/${slug}/${s.id}`} prefetch={false} className={klein}>Open page</Link>
        <button type="button" className={klein} onClick={() => { void navigator.clipboard?.writeText(`${window.location.origin}/c/${slug}/${s.id}`); }}>Copy invite link</button>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={s.anmeldungOffen ? randKnopf : knopf} onClick={() => void senden({ was: 'session-aendern', session: s.id, felder: { anmeldungOffen: !s.anmeldungOffen } })}>{s.anmeldungOffen ? 'Close sign-ups' : 'Open sign-ups'}</button>
        <button type="button" className={randKnopf} onClick={() => setBearbeiten(!bearbeiten)}>{bearbeiten ? 'Close settings' : 'Edit settings'}</button>
        <button type="button" className={randKnopf} onClick={() => setTeil(teil === 'punkte' ? null : 'punkte')}>{teil === 'punkte' ? 'Close scoring' : 'Scoring'}</button>
        <button type="button" className={randKnopf} onClick={() => setTeil(teil === 'preise' ? null : 'preise')}>{teil === 'preise' ? 'Close prizes' : `Prizes${s.preise?.length ? ` (${s.preise.length})` : ''}`}</button>
        <button type="button" className={randKnopf} onClick={() => void senden({ was: 'session-aendern', session: s.id, felder: { beendet: !v.verwalter.beendet } })}>{v.verwalter.beendet ? 'Reopen session' : 'Mark as finished'}</button>
        <button type="button" className="ml-auto text-xs font-semibold text-slate-500 hover:text-rose-400" onClick={() => { if (window.confirm(`Delete "${s.name}" with all sign-ups and results?`)) void senden({ was: 'session-loeschen', session: s.id }); }}>Delete</button>
      </div>
      {bearbeiten && <div className="mt-4"><SessionForm karten={d.karten} vorgabe={d.vorgabe} alt={{ ...s, karte: v.verwalter.karte }} abbrechen={() => setBearbeiten(false)}
        senden={async (f) => { const ok = await senden({ was: 'session-aendern', session: s.id, felder: f }); if (ok) setBearbeiten(false); return ok; }} /></div>}
      {teil === 'punkte' && (
        <div className="mt-4 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
          <h4 className="mb-3 text-sm font-bold text-slate-200">Scoring</h4>
          <Punkte wertung={s.wertung} spieleZahl={s.spieleZahl} spiele={v.spiele} senden={(f) => senden({ was: 'session-aendern', session: s.id, felder: f })} />
        </div>
      )}
      {teil === 'preise' && (
        <div className="mt-4 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
          <h4 className="mb-2 text-sm font-bold text-slate-200">Prize pool</h4>
          <Preise slug={slug} creatorName={d.creator.name} preise={s.preise ?? []} senden={(f) => senden({ was: 'session-aendern', session: s.id, felder: f })} />
        </div>
      )}

      {s.zugang === 'qualifiziert' && (
        <div className="mt-5 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
          <h4 className="text-sm font-bold text-slate-200">Qualified Epic accounts ({v.verwalter.qualifiziert.length})</h4>
          {s.qualiQuelle && <p className="mt-1 text-xs text-slate-500">Last import: top {s.qualiQuelle.topN} of “{s.qualiQuelle.name ?? s.qualiQuelle.session}”</p>}
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <Feld titel="Top N of session"><select value={vonSession} onChange={(e) => setVonSession(e.target.value)} className={`${eingabe} min-w-[12rem]`}>
              {v.verwalter.andereSessions.length ? v.verwalter.andereSessions.map((x) => <option key={x.id} value={x.id}>{x.name}</option>) : <option value="">no session with results yet</option>}
            </select></Feld>
            <Feld titel="N"><input type="number" min={1} max={100} value={topN} onChange={(e) => setTopN(e.target.value)} className={`${eingabe} w-20`} /></Feld>
            <button type="button" disabled={!vonSession} className={knopf} onClick={() => void senden({ was: 'quali', session: s.id, vonSession, topN: Number(topN) })}>Add top {topN}</button>
          </div>
          <textarea value={ids} onChange={(e) => setIds(e.target.value)} rows={2} placeholder="Or paste Epic account ids (32 characters each), separated by spaces or new lines" className={`${eingabe} mt-3 font-mono text-xs`} />
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={!ids.trim()} className={klein} onClick={async () => { if (await senden({ was: 'quali', session: s.id, ids })) setIds(''); }}>Add ids</button>
            <button type="button" className={klein} onClick={() => { if (window.confirm('Clear the whole qualified list?')) void senden({ was: 'quali', session: s.id, ids: '', ersetzen: true }); }}>Clear list</button>
          </div>
          {v.verwalter.qualifiziert.length > 0 && <p className="mt-2 max-h-20 overflow-y-auto break-all font-mono text-[10px] text-slate-500">{v.verwalter.qualifiziert.join(' ')}</p>}
        </div>
      )}

      <div className="mt-5">
        <h4 className="text-sm font-bold text-slate-200">Sign-ups ({anmeldungen.filter((a) => a.status === 'drin').length} in · {anmeldungen.filter((a) => a.status === 'wartet').length} waiting)</h4>
        {anmeldungen.length ? (
          <ul className="mt-2 divide-y divide-zinc-800 rounded-xl border border-zinc-800">
            {anmeldungen.map((a) => (
              <li key={a.kontoId} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                <span className={`h-2 w-2 rounded-full ${a.status === 'drin' ? 'bg-emerald-400' : a.status === 'wartet' ? 'bg-sky-400' : 'bg-rose-400'}`} aria-hidden />
                <span className="min-w-0 flex-1 truncate font-semibold text-slate-200">{a.epic}{a.team ? <span className="font-normal text-slate-400"> · {a.team}</span> : null}{a.drop ? <span className="ml-1 text-xs text-sky-300">📍</span> : null}</span>
                <span className="text-[10px] text-slate-500">{datum(a.zeit)}</span>
                {a.status !== 'drin' && <button type="button" className={klein} onClick={() => void senden({ was: 'anmeldung', session: s.id, kontoId: a.kontoId, status: 'drin' })}>Accept</button>}
                {a.status === 'drin' && <button type="button" className={klein} onClick={() => void senden({ was: 'anmeldung', session: s.id, kontoId: a.kontoId, status: 'wartet' })}>To waiting list</button>}
                {a.status !== 'abgelehnt' && <button type="button" className={klein} onClick={() => void senden({ was: 'anmeldung', session: s.id, kontoId: a.kontoId, status: 'abgelehnt' })}>Decline</button>}
                <button type="button" className="text-xs text-slate-500 hover:text-rose-400" onClick={() => void senden({ was: 'anmeldung', session: s.id, kontoId: a.kontoId, status: 'entfernen' })}>Remove</button>
              </li>
            ))}
          </ul>
        ) : <p className="mt-1 text-xs text-slate-500">Nobody yet. Share the invite link - it only leads to the sign-up; every spot is bound to a verified Epic account.</p>}
      </div>

      {/* Die Drop Map der Session: Formen (Standard der Insel oder eigene), Teams setzen, Schloss - app/components/drop/DropKarte. */}
      <div className="mt-5">
        <button type="button" className="text-sm font-bold text-slate-200 hover:text-sky-300" onClick={() => setDropOffen(!dropOffen)} aria-expanded={dropOffen}>
          {dropOffen ? '▾' : '▸'} Drop map ({v.drop.teams.filter((t) => t.form).length}/{v.drop.teams.length} placed{v.drop.gesperrt ? ' · locked' : ''})
        </button>
        {dropOffen && (
          <div className="mt-3">
            <DropKarte daten={v.drop} solo={s.modus === 'solo'} ansicht="host" host={{
              speichern: (formen) => senden({ was: 'drop-karte', session: s.id, art: 'formen', formen }),
              standard: async () => { await senden({ was: 'drop-karte', session: s.id, art: 'standard' }); },
              sperren: async (zu) => { await senden({ was: 'drop-karte', session: s.id, art: 'sperren', gesperrt: zu }); },
              teamSetzen: (team, form) => senden({ was: 'drop-karte', session: s.id, art: 'team', team, form }),
              leeren: async () => { await senden({ was: 'drop-karte', session: s.id, art: 'leeren' }); },
            }} />
          </div>
        )}
      </div>

      <div className="mt-5">
        <h4 className="text-sm font-bold text-slate-200">Results</h4>
        <p className="mt-1 text-xs text-slate-500">After each game upload your replay of it (turn on Settings → Game → Record Replays; on PC the files are in %LOCALAPPDATA%\FortniteGame\Saved\Demos). Placements, elims and positions are read automatically - or enter them by hand.</p>
        {bereit === false && <p className="mt-1 text-xs text-amber-300">Replay reading is not available on the server right now - uploads wait until it is back (or enter results by hand).</p>}
        {/* Sofort-Analyse (lib/creatorSofort): Match-ID je Spiel ab dem Start, automatische Auswertung, Ablage fuer das Replay als Rueckfall. */}
        <div className="mt-2 overflow-hidden rounded-xl border border-zinc-800">
          <SofortSpiele slug={slug} session={s.id} verwalter naechsteFrei={Array.from({ length: s.spieleZahl }, (_, i) => i + 1).find((nr) => !v.spiele.some((x) => x.nr === nr)) ?? null} nachUpload={() => { void neu(); }} />
        </div>
        <ul className="mt-2 space-y-2">
          {Array.from({ length: s.spieleZahl }, (_, i) => i + 1).map((nr) => {
            const sp = v.spiele.find((x) => x.nr === nr);
            return (
              <li key={nr} className="rounded-xl border border-zinc-800 px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <b className="w-16 text-slate-200">Game {nr}</b>
                  <span className="min-w-0 flex-1 text-xs text-slate-400">{sp ? `${sp.quelle === 'replay' ? 'From replay' : 'Entered by hand'} · ${sp.menschen} players · won by ${sp.teams.find((t) => t.platz === 1)?.spieler.map((x) => x.name).join(' · ') ?? '?'}` : 'no result yet'}</span>
                  <label className={`${klein} cursor-pointer`}>
                    Upload replay
                    <input type="file" accept=".replay" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void hochladen(nr, f); }} />
                  </label>
                  <button type="button" className={klein} onClick={() => setManuell(manuell === nr ? null : nr)}>{manuell === nr ? 'Close' : 'Enter by hand'}</button>
                  {sp && <button type="button" className="text-xs text-slate-500 hover:text-rose-400" onClick={() => { if (window.confirm(`Remove the result of game ${nr}?`)) void senden({ was: 'spiel-loeschen', session: s.id, nr }); }}>Remove</button>}
                </div>
                {upload[nr] && <p className={`mt-1.5 text-xs ${upload[nr].startsWith('✗') ? 'text-rose-300' : 'text-sky-300'}`}>{upload[nr]}</p>}
                {manuell === nr && <Manuell v={v} nr={nr} senden={(k) => senden({ ...k, session: s.id })} fertig={() => setManuell(null)} />}
              </li>
            );
          })}
        </ul>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------ Seite */

export default function Verwalten({ slug }: { slug: string }) {
  const [d, setD] = useState<Daten | null>(null);
  const [fehler, setFehler] = useState('');
  const [meldung, setMeldung] = useState<{ text: string; gut: boolean } | null>(null);
  const [profil, setProfil] = useState<Daten['creator'] | null>(null);

  const holen = useCallback(async () => {
    try {
      const r = await fetch(`/api/creator?slug=${encodeURIComponent(slug)}&verwalten=1`, { cache: 'no-store', credentials: 'include' });
      const j = await r.json();
      if (j?.ok) { setD(j); setProfil((p) => p ?? j.creator); } else setFehler(j?.fehler ?? 'This page could not be loaded.');
    } catch { setFehler('No connection - please reload.'); }
  }, [slug]);
  useEffect(() => { void Promise.resolve().then(holen); }, [holen]);

  const senden = useCallback(async (k: Record<string, unknown>) => {
    setMeldung(null);
    try {
      const r = await fetch('/api/creator', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug, ...k }) });
      const j = await r.json().catch(() => ({}));
      setMeldung(j?.ok ? { text: j?.zahl !== undefined ? `Saved - ${j.zahl} qualified.` : 'Saved.', gut: true } : { text: j?.fehler ?? 'Not saved.', gut: false });
      await holen();
      return Boolean(j?.ok);
    } catch { setMeldung({ text: 'No connection - not saved.', gut: false }); return false; }
  }, [slug, holen]);

  if (!d || !profil) {
    return (
      <main className="grid min-h-screen place-items-center bg-zinc-950 px-4 text-center text-sm text-slate-400">
        <div>
          <p>{fehler || 'Loading…'}</p>
          {fehler && <p className="mt-4"><Link href={`/sign-in?weiter=/c/${slug}/manage`} prefetch={false} className={knopf}>Sign in</Link></p>}
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-zinc-950 px-4 pb-16 pt-20 text-slate-100 sm:pt-24">
      <div className="mx-auto max-w-4xl space-y-8">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-sky-500">Creator admin</p>
            <h1 className="schrift-anzeige mt-1 text-3xl font-extrabold">{d.creator.name}</h1>
            <p className="mt-1 text-sm text-slate-400">thecomphub.com/{slug}</p>
          </div>
          <Link href={`/c/${slug}`} prefetch={false} className={randKnopf}>View page</Link>
        </div>
        {meldung && <p className={`sticky top-16 z-20 rounded-xl border px-4 py-2.5 text-sm ${meldung.gut ? 'border-emerald-500/40 bg-emerald-950/90 text-emerald-200' : 'border-rose-500/40 bg-rose-950/90 text-rose-200'}`}>{meldung.text}</p>}

        <section className={karte}>
          <h2 className="schrift-anzeige text-xl font-extrabold">Profile</h2>
          <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void senden({ was: 'profil', felder: profil }); }}>
            <Feld titel="Name"><input value={profil.name} onChange={(e) => setProfil({ ...profil, name: e.target.value })} maxLength={40} className={eingabe} /></Feld>
            <Feld titel="Twitch channel (live status + player on your page)"><input value={profil.twitch ?? ''} onChange={(e) => setProfil({ ...profil, twitch: e.target.value })} placeholder="login" className={eingabe} /></Feld>
            <Feld titel="Bio" breit><textarea value={profil.bio} onChange={(e) => setProfil({ ...profil, bio: e.target.value })} maxLength={600} rows={3} className={eingabe} /></Feld>
            <Feld titel="Avatar image link (https://, empty = Twitch picture)"><input value={profil.avatar ?? ''} onChange={(e) => setProfil({ ...profil, avatar: e.target.value })} className={eingabe} /></Feld>
            <Feld titel="Banner image link (https://, empty = Twitch banner)"><input value={profil.banner ?? ''} onChange={(e) => setProfil({ ...profil, banner: e.target.value })} className={eingabe} /></Feld>
            {SOCIALS.map(([k, n]) => (
              <Feld key={k} titel={`${n} link`}><input value={profil.socials[k] ?? ''} onChange={(e) => setProfil({ ...profil, socials: { ...profil.socials, [k]: e.target.value } })} placeholder="https://" className={eingabe} /></Feld>
            ))}
            <label className="flex items-center gap-2 text-sm text-slate-300 sm:col-span-2">
              <input type="checkbox" checked={profil.unlisted} onChange={(e) => setProfil({ ...profil, unlisted: e.target.checked })} className="h-4 w-4 accent-sky-500" />
              Unlisted - not in search engines, only people with the link find the page
            </label>
            <div className="sm:col-span-2"><button type="submit" className={knopf}>Save profile</button></div>
          </form>
        </section>

        <section className={karte}>
          <h2 className="schrift-anzeige text-xl font-extrabold">New custom session</h2>
          <div className="mt-4"><SessionForm karten={d.karten} vorgabe={d.vorgabe} senden={(f) => senden({ was: 'session-neu', felder: f })} /></div>
          <p className="mt-3 text-xs text-slate-500">New sessions start with sign-ups closed - open them when you are ready.</p>
        </section>

        <SperrlisteTafel titel={`Ban list · ${d.creator.name}`} liste={d.sperrliste ?? {}} senden={async (was, daten) => {
          const r = await fetch('/api/creator', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug, was, ...daten }) });
          const j = await r.json().catch(() => null);
          if (was !== 'epic-suche') await holen();
          return j ? { ...j, text: j.text ?? j.fehler } : null;
        }} />

        <section className="space-y-4">
          <h2 className="schrift-anzeige text-2xl font-extrabold">Sessions ({d.sessions.length})</h2>
          {d.sessions.map((v) => <SessionVerwalten key={v.session.id} slug={slug} v={v} d={d} senden={senden} neu={holen} />)}
        </section>
      </div>
    </main>
  );
}
