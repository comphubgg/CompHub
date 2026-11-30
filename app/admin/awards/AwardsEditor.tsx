'use client';

/*
 * Editor der CompHub Awards 2026 (lib/awards, app/api/awards) - nur fuer den Admin.
 *
 *   - Dashboard: Stimmen gesamt, verschiedene Waehler, heute; Stimmen je Tag; je Kategorie die Nominierten mit Foto, Stimmen, Anteil und Verlauf.
 *     Nur hier sichtbar - oeffentlich erst mit der Enthuellung.
 *   - Zeitplan in Berliner Zeit: Abstimmung (Start/Ende) und je Kategorie der Enthuellungs-Zeitpunkt, mit "Verteilen" (ein Award je Tag, bei mehr
 *     Kategorien als Tagen an den ersten Tagen zwei).
 *   - Nominierte: Spieler ueber dieselbe Suche wie oben auf der Startseite (Foto, Flagge, X, Team kommen mit), Duos aus zwei Spielern, Personen/Orgs
 *     von Hand mit Bild-Upload und Socials, Spielzuege mit Clip. Je Nominiertem "Why nominated", Werte 2026 und Clips. Entwuerfe sieht nur der Admin,
 *     bis er sie bestaetigt ("Confirm").
 *   - Teilbilder fuer X (app/api/awards/bild): je Kategorie "Nominees - vote now" und "Winner" zum Herunterladen.
 * Gespeichert wird erst mit "Save".
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import LadeSchirm from '@/app/components/LadeSchirm';
import type { Awards, Clip, Kategorie, Mitglied, Nominierter, NominiertenArt, Socials, Zaehlung } from '@/lib/awards';
import { berlinZuUtc, utcZuBerlin } from '@/lib/awardsZeit';
import WaehlerListe, { type Filter } from './WaehlerListe';

interface Treffer {
  epicId: string; name: string; anzeige?: string; land?: string | null; bild?: string | null; x?: string | null;
  events?: number; matches?: number; elimsProMatch?: number; region?: string; heimat?: string; ausIndex?: boolean;
}
interface OrgEintrag { name: string; logo: string | null; spieler: Array<{ epicId: string | null }> }

const PHASE: Record<string, string> = { vorher: 'Before voting', nominierung: 'Nominations', zwischen: 'Before voting', abstimmung: 'Voting open', auswertung: 'Voting closed - daily reveals', ergebnis: 'All results public' };
const LEER_SOCIALS: Socials = { twitch: null, tiktok: null, youtube: null, instagram: null, kick: null };
const ZAHL = new Intl.NumberFormat('en-US');

const kennung = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const eindeutig = (basis: string, vergeben: string[]) => { let id = kennung(basis) || 'n'; while (vergeben.includes(id)) id = `${id}-2`; return id; };

/** ISO (UTC) <-> datetime-local in Berliner Zeit. */
const zuFeld = (iso: string | null) => utcZuBerlin(iso);
const ausFeld = (v: string) => (v ? new Date(berlinZuUtc(v)).toISOString() : null);

function zahlenZeile(t: Treffer): string | null {
  const teile: string[] = [];
  if (t.events) teile.push(`${t.events} events`);
  if (t.elimsProMatch) teile.push(`${t.elimsProMatch.toFixed(2)} elims/match`);
  return teile.join(' · ') || null;
}

const feld = 'w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none';
const knopf = 'rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-sky-500 hover:text-sky-300 disabled:opacity-40';

function verschieben<T>(liste: T[], i: number, um: number): T[] {
  const j = i + um;
  if (j < 0 || j >= liste.length) return liste;
  const neu = [...liste];
  [neu[i], neu[j]] = [neu[j], neu[i]];
  return neu;
}

const neuerNominierter = (art: NominiertenArt, name: string): Omit<Nominierter, 'id'> => ({
  art, name, entwurf: false, epicId: null, team: null, teamLogo: null, land: null, bild: null, statZeile: null, x: null, link: null,
  warum: null, stats: [], clips: [], mitglieder: [], socials: { ...LEER_SOCIALS },
});

const tagKurz = (tag: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${tag}T12:00:00Z`));

export default function AwardsEditor() {
  const [awards, setAwards] = useState<Awards | null>(null);
  const [phase, setPhase] = useState('');
  const [zaehlung, setZaehlung] = useState<Zaehlung | null>(null);
  const [heute, setHeute] = useState('');
  const [fehler, setFehler] = useState('');
  const [geaendert, setGeaendert] = useState(false);
  const [speichert, setSpeichert] = useState(false);
  const [meldung, setMeldung] = useState('');
  const [offen, setOffen] = useState<string | null>(null);
  const [orgs, setOrgs] = useState<OrgEintrag[] | null>(null);

  const laden = useCallback(() => fetch('/api/awards', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
    if (!j?.ok) { setFehler(j?.error || 'Could not load the awards.'); return; }
    setAwards(j.awards); setPhase(j.phase); setZaehlung(j.zaehlung ?? null); setHeute(j.heute ?? ''); setGeaendert(false); setFehler('');
  }).catch(() => setFehler('Could not load the awards.')), []);
  useEffect(() => { void laden(); }, [laden]);
  useEffect(() => {
    fetch('/api/orgs').then((r) => r.json()).then((j) => setOrgs(Array.isArray(j?.orgs) ? j.orgs : [])).catch(() => setOrgs([]));
  }, []);

  // Vor dem Verlassen mit ungespeicherten Aenderungen warnen.
  useEffect(() => {
    if (!geaendert) return;
    const w = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', w);
    return () => window.removeEventListener('beforeunload', w);
  }, [geaendert]);

  const aendern = (f: (a: Awards) => Awards) => { setAwards((a) => (a ? f(a) : a)); setGeaendert(true); setMeldung(''); };
  const katAendern = (id: string, f: (k: Kategorie) => Kategorie) => aendern((a) => ({ ...a, kategorien: a.kategorien.map((k) => (k.id === id ? f(k) : k)) }));

  const speichern = async () => {
    if (!awards) return;
    setSpeichert(true); setMeldung('');
    try {
      // basis: der Stand, auf dem diese Aenderungen beruhen - hat jemand anders (oder ein zweiter Tab) inzwischen gespeichert, lehnt der Server ab.
      const r = await fetch('/api/awards', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ awards, basis: awards.geaendert ?? null }) });
      const j = await r.json().catch(() => null);
      if (!j?.ok) { setMeldung(`Not saved: ${j?.error || `HTTP ${r.status}`}`); return; }
      setAwards(j.awards); setPhase(j.phase); setGeaendert(false); setMeldung('Saved.');
    } catch { setMeldung('Not saved: no connection.'); } finally { setSpeichert(false); }
  };

  const teamVon = useMemo(() => {
    const m = new Map<string, { team: string; logo: string | null }>();
    for (const o of orgs ?? []) for (const s of o.spieler ?? []) if (s.epicId) m.set(s.epicId.toLowerCase(), { team: o.name, logo: o.logo });
    return m;
  }, [orgs]);

  if (fehler) return <main className="mx-auto max-w-5xl px-6 py-16 text-rose-300">{fehler}</main>;
  if (!awards) return <LadeSchirm />;

  const entwuerfe = awards.kategorien.reduce((a, k) => a + k.nominierte.filter((n) => n.entwurf).length, 0);
  const bestaetigt = awards.kategorien.reduce((a, k) => a + k.nominierte.filter((n) => !n.entwurf).length, 0);

  const neueKategorie = () => {
    const id = eindeutig('new-category', awards.kategorien.map((k) => k.id));
    aendern((a) => ({ ...a, kategorien: [...a.kategorien, { id, name: 'New category', beschreibung: '', art: 'community', sonderpreis: false, nominierte: [], sieger: null, enthuellung: null, vorschlag: false, notiz: null }] }));
    setOffen(id);
  };

  return (
    <main className="mx-auto max-w-6xl px-4 pb-32 pt-8 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-zinc-800 bg-zinc-950 p-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-300">Admin only</p>
          <h1 className="mt-1 text-3xl font-bold text-slate-100">CompHub Awards 2026</h1>
          <p className="mt-1 text-sm text-slate-400">
            Phase: <b className="text-sky-300">{PHASE[phase] ?? phase}</b> · {bestaetigt} confirmed nominee{bestaetigt === 1 ? '' : 's'}
            {entwuerfe > 0 && <> · <b className="text-amber-300">{entwuerfe} draft{entwuerfe === 1 ? '' : 's'} waiting for your confirmation</b> (drafts are invisible to the public)</>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/awards" target="_blank" className={knopf}>Open /awards ↗</Link>
          <button type="button" onClick={() => void laden()} disabled={speichert} className={knopf}>Reload</button>
        </div>
      </header>

      <Dashboard awards={awards} zaehlung={zaehlung} heute={heute} />

      <Zeitplan awards={awards} aendern={aendern} />

      <section className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-800 bg-zinc-950 px-5 py-3">
          <h2 className="text-sm font-bold uppercase tracking-[0.16em] text-slate-300">Categories &amp; nominees ({awards.kategorien.length})</h2>
          <div className="flex gap-2">
            {entwuerfe > 0 && (
              <button type="button" className={`${knopf} border-amber-400/50 text-amber-200`} onClick={() => {
                if (window.confirm(`Confirm all ${entwuerfe} draft nominees? They become public (after you press Save).`)) aendern((a) => ({ ...a, kategorien: a.kategorien.map((k) => ({ ...k, nominierte: k.nominierte.map((n) => ({ ...n, entwurf: false })) })) }));
              }}>Confirm all drafts</button>
            )}
            <button type="button" onClick={neueKategorie} className={knopf}>+ Category</button>
          </div>
        </div>
        <ol className="mt-4 space-y-3">
          {awards.kategorien.map((k, i) => (
            <KategorieZeile
              key={k.id}
              k={k}
              andereIds={awards.kategorien.filter((x) => x.id !== k.id).map((x) => x.id)}
              offen={offen === k.id}
              umschalten={() => setOffen(offen === k.id ? null : k.id)}
              idGeaendert={setOffen}
              hoch={i > 0 ? () => aendern((a) => ({ ...a, kategorien: verschieben(a.kategorien, i, -1) })) : undefined}
              runter={i < awards.kategorien.length - 1 ? () => aendern((a) => ({ ...a, kategorien: verschieben(a.kategorien, i, 1) })) : undefined}
              loeschen={() => { if (window.confirm(`Delete "${k.name}" with ${k.nominierte.length} nominee(s)?`)) aendern((a) => ({ ...a, kategorien: a.kategorien.filter((x) => x.id !== k.id) })); }}
              aendern={(f) => katAendern(k.id, f)}
              stimmen={zaehlung?.gesamt[k.id] ?? {}}
              teamVon={teamVon}
            />
          ))}
        </ol>
      </section>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-zinc-800 bg-zinc-950/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <span className={`text-sm ${geaendert ? 'text-amber-300' : meldung.startsWith('Not') ? 'text-rose-300' : 'text-slate-400'}`}>
            {geaendert ? 'Unsaved changes' : meldung || 'Everything saved'}
          </span>
          <button type="button" onClick={() => void speichern()} disabled={!geaendert || speichert} className="rounded-xl bg-sky-500 px-6 py-2.5 text-sm font-bold text-white transition hover:bg-sky-400 disabled:opacity-40">
            {speichert ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </main>
  );
}

/* ------------------------------------------------------------------ Dashboard */

function Kachel({ titel, wert, unter }: { titel: string; wert: string; unter?: string }) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 px-4 py-3">
      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500">{titel}</p>
      <p className="mt-1 text-3xl font-bold tabular-nums text-slate-100">{wert}</p>
      {unter && <p className="text-xs text-slate-500">{unter}</p>}
    </div>
  );
}

/** Stimmen je Tag als schlichte Saeulen (eine Reihe, Sky). Hover zeigt Tag, Stimmen und Waehler. */
function Tagessaeulen({ tage }: { tage: Array<[string, { stimmen: number; waehler: number }]> }) {
  const max = Math.max(1, ...tage.map(([, t]) => t.stimmen));
  return (
    <div>
      <p className="text-xs font-semibold text-slate-400">Votes per day</p>
      <div className="mt-2 flex h-32 items-end gap-1 border-b border-zinc-700">
        {tage.map(([tag, t]) => (
          <div key={tag} className="group relative flex h-full max-w-[56px] flex-1 items-end" title={`${tagKurz(tag)}: ${ZAHL.format(t.stimmen)} votes · ${ZAHL.format(t.waehler)} voters`}>
            <div className="w-full rounded-t-[4px] bg-sky-400 transition group-hover:bg-sky-300" style={{ height: `${Math.max(2, (t.stimmen / max) * 100)}%` }} />
            <span className="pointer-events-none absolute -top-6 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-slate-200 group-hover:block">{ZAHL.format(t.stimmen)}</span>
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1 text-[10px] text-slate-500">
        {tage.map(([tag], i) => <span key={tag} className="max-w-[56px] flex-1 text-center">{i === 0 || i === tage.length - 1 || tage.length <= 10 ? tagKurz(tag) : ''}</span>)}
      </div>
    </div>
  );
}

/** Verlauf eines Nominierten ueber die Tage (eine Linie, kumuliert). */
function Linie({ werte, max }: { werte: number[]; max: number }) {
  if (werte.length < 2) return null;
  const w = 120; const h = 28;
  const pkte = werte.map((v, i) => `${(i / (werte.length - 1)) * w},${h - 2 - (v / Math.max(1, max)) * (h - 4)}`).join(' ');
  return <svg width={w} height={h} className="shrink-0" aria-hidden><polyline points={pkte} fill="none" stroke="#38bdf8" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" /></svg>;
}

function Dashboard({ awards, zaehlung, heute }: { awards: Awards; zaehlung: Zaehlung | null; heute: string }) {
  const [kat, setKat] = useState<string>('');
  const [waehlerFilter, setWaehlerFilter] = useState<Filter>({ kategorie: '', nominierter: '' });
  const [waehlerZeigen, setWaehlerZeigen] = useState(false);
  // Ein Klick auf einen Nominierten zeigt die Konten, die fuer ihn gestimmt haben (Betreiber, 30.11.2026).
  const zeigeWaehler = (kategorie: string, nominierter: string) => {
    setWaehlerFilter({ kategorie, nominierter });
    setWaehlerZeigen(true);
    setTimeout(() => document.getElementById('waehler')?.scrollIntoView({ behavior: 'smooth' }), 50);
  };
  const tage = Object.entries(zaehlung?.tage ?? {}).sort(([a], [b]) => a.localeCompare(b));
  const heuteWert = zaehlung?.tage[heute];
  const k = awards.kategorien.find((x) => x.id === kat) ?? awards.kategorien[0];
  return (
    <section className="mt-8 rounded-2xl border border-zinc-800 bg-zinc-950/60 p-5">
      <h2 className="text-sm font-bold uppercase tracking-[0.16em] text-slate-300">Votes dashboard <span className="ml-2 normal-case tracking-normal text-slate-500">(only you - public only per reveal)</span></h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-4">
        <Kachel titel="Votes total" wert={ZAHL.format(zaehlung?.stimmen ?? 0)} />
        <Kachel titel="Unique voters" wert={ZAHL.format(zaehlung?.waehler ?? 0)} />
        <Kachel titel="Votes today" wert={ZAHL.format(heuteWert?.stimmen ?? 0)} unter={heute ? `${tagKurz(heute)} (Berlin)` : undefined} />
        <Kachel titel="Voters today" wert={ZAHL.format(heuteWert?.waehler ?? 0)} />
      </div>
      {tage.length > 0 ? <div className="mt-6"><Tagessaeulen tage={tage} /></div> : <p className="mt-4 text-sm text-slate-500">No votes yet - voting opens {awards.phasen.abstimmung.start ? new Date(awards.phasen.abstimmung.start).toLocaleString('en-GB', { timeZone: 'Europe/Berlin', dateStyle: 'medium', timeStyle: 'short' }) : 'TBA'} (Berlin).</p>}

      {k && (
        <div className="mt-6">
          <div className="flex flex-wrap items-center gap-2">
            <select value={k.id} onChange={(e) => setKat(e.target.value)} className={`${feld} max-w-xs`}>
              {awards.kategorien.map((x) => <option key={x.id} value={x.id}>{x.name} ({ZAHL.format(Object.values(zaehlung?.gesamt[x.id] ?? {}).reduce((a, b) => a + b, 0))} votes)</option>)}
            </select>
            <span className="text-xs text-slate-500">{ZAHL.format(zaehlung?.waehlerJeKategorie[k.id] ?? 0)} unique voters in this category</span>
          </div>
          <Rangliste k={k} zaehlung={zaehlung} tage={tage.map(([t]) => t)} waehlen={(n) => zeigeWaehler(k.id, n)} />
          {(zaehlung?.ausgeschlosseneStimmen ?? 0) > 0 && <p className="mt-2 text-xs text-rose-300">{ZAHL.format(zaehlung?.ausgeschlosseneStimmen ?? 0)} votes of disqualified voters are not counted.</p>}
        </div>
      )}
      {waehlerZeigen
        ? <WaehlerListe awards={awards} filter={waehlerFilter} setFilter={setWaehlerFilter} />
        : <button type="button" className={`${knopf} mt-6`} onClick={() => setWaehlerZeigen(true)}>Show voters (who voted for what) →</button>}
    </section>
  );
}

function Rangliste({ k, zaehlung, tage, waehlen }: { k: Kategorie; zaehlung: Zaehlung | null; tage: string[]; waehlen: (nominierter: string) => void }) {
  const g = zaehlung?.gesamt[k.id] ?? {};
  const gesamt = Object.values(g).reduce((a, b) => a + b, 0);
  const reihe = [...k.nominierte].sort((a, b) => (g[b.id] ?? 0) - (g[a.id] ?? 0));
  const kumuliert = (id: string) => { let s = 0; return tage.map((t) => (s += zaehlung?.verlauf[k.id]?.[t]?.[id] ?? 0)); };
  const maxKum = Math.max(1, ...reihe.map((n) => g[n.id] ?? 0));
  if (!reihe.length) return <p className="mt-3 text-sm text-slate-500">No nominees in this category yet.</p>;
  return (
    <ul className="mt-3 space-y-1.5">
      {reihe.map((n, i) => {
        const z = g[n.id] ?? 0;
        const anteil = gesamt ? (z / gesamt) * 100 : 0;
        const bild = n.mitglieder[0]?.bild ?? n.bild ?? n.clips[0]?.poster ?? null;
        return (
          <li key={n.id} role="button" tabIndex={0} onClick={() => waehlen(n.id)} onKeyDown={(e) => { if (e.key === 'Enter') waehlen(n.id); }} className="flex cursor-pointer items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 py-2 hover:border-sky-500/60" title={`${n.name}: ${z} votes (${anteil.toFixed(1)}%) - click to see who voted`}>
            <span className="w-5 text-right text-xs font-bold text-slate-500">{i + 1}</span>
            {bild
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={bild} alt="" className="h-9 w-9 shrink-0 rounded-md object-cover object-top" />
              : <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-zinc-800 text-[9px] font-bold text-slate-400">{n.name.slice(0, 6)}</span>}
            <span className="w-40 truncate text-sm font-semibold text-slate-100">{n.name}{n.entwurf && <span className="ml-1 text-[10px] text-amber-300">draft</span>}</span>
            <span className="relative h-2 flex-1 overflow-hidden rounded-full bg-zinc-800"><span className="absolute inset-y-0 left-0 rounded-full bg-sky-400" style={{ width: `${anteil}%` }} /></span>
            <span className="w-24 text-right text-xs tabular-nums text-slate-300">{ZAHL.format(z)} · {anteil.toFixed(1)}%</span>
            <Linie werte={kumuliert(n.id)} max={maxKum} />
          </li>
        );
      })}
    </ul>
  );
}

/* ------------------------------------------------------------------ Zeitplan */

function Zeitplan({ awards, aendern }: { awards: Awards; aendern: (f: (a: Awards) => Awards) => void }) {
  const [von, setVon] = useState('2026-12-21');
  const [bis, setBis] = useState('2026-12-31');
  const [uhr, setUhr] = useState('19:00');
  const verteilen = () => {
    const tage: string[] = [];
    for (let t = Date.parse(`${von}T12:00:00Z`); t <= Date.parse(`${bis}T12:00:00Z`) && tage.length < 60; t += 86_400_000) tage.push(new Date(t).toISOString().slice(0, 10));
    const n = awards.kategorien.length;
    if (!tage.length || !n) return;
    // Je Tag einer; reichen die Tage nicht, bekommen die ERSTEN Tage zwei (die grossen Awards am Ende bleiben allein).
    const doppelt = Math.max(0, n - tage.length);
    const plan: string[] = [];
    tage.forEach((t, i) => { const anzahl = i < doppelt ? 2 : 1; for (let j = 0; j < anzahl && plan.length < n; j++) plan.push(t); });
    while (plan.length < n) plan.push(tage[tage.length - 1]);
    // Die Liste steht nach Bedeutung (oben Player of the Year) - enthuellt wird von unten nach oben, die oberste Kategorie zuletzt (Finale).
    aendern((a) => ({ ...a, kategorien: a.kategorien.map((k, i) => ({ ...k, enthuellung: new Date(berlinZuUtc(`${plan[a.kategorien.length - 1 - i]}T${uhr}`)).toISOString() })) }));
  };
  const setzePhase = (teil: 'start' | 'ende', v: string | null) => aendern((a) => ({ ...a, phasen: { ...a.phasen, abstimmung: { ...a.phasen.abstimmung, [teil]: v } } }));
  const letzte = awards.kategorien.map((k) => k.enthuellung).filter((x): x is string => !!x).sort().pop() ?? null;
  return (
    <section className="mt-8 rounded-2xl border border-zinc-800 bg-zinc-950/60 p-5">
      <h2 className="text-sm font-bold uppercase tracking-[0.16em] text-slate-300">Schedule <span className="ml-2 normal-case tracking-normal text-slate-500">(Berlin time)</span></h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <label className="block text-xs font-semibold text-slate-400">Voting opens
          <input type="datetime-local" value={zuFeld(awards.phasen.abstimmung.start)} onChange={(e) => setzePhase('start', ausFeld(e.target.value))} className={`${feld} mt-1`} />
        </label>
        <label className="block text-xs font-semibold text-slate-400">Voting closes (exclusive - 21 Dec 00:00 = end of 20 Dec)
          <input type="datetime-local" value={zuFeld(awards.phasen.abstimmung.ende)} onChange={(e) => setzePhase('ende', ausFeld(e.target.value))} className={`${feld} mt-1`} />
        </label>
        <label className="block text-xs font-semibold text-slate-400">All results public (after the last reveal)
          <input type="datetime-local" value={zuFeld(awards.phasen.ergebnis.datum)} onChange={(e) => aendern((a) => ({ ...a, phasen: { ...a.phasen, ergebnis: { datum: ausFeld(e.target.value) } } }))} className={`${feld} mt-1`} />
          {letzte && awards.phasen.ergebnis.datum !== letzte && <button type="button" className="mt-1 text-[11px] text-sky-400 hover:text-sky-300" onClick={() => aendern((a) => ({ ...a, phasen: { ...a.phasen, ergebnis: { datum: letzte } } }))}>= last reveal ({zuFeld(letzte).replace('T', ' ')})</button>}
        </label>
      </div>
      <div className="mt-5 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
        <p className="text-xs font-semibold text-slate-300">Reveal plan: one award per day, from the bottom of the category list upwards - the top category (Player of the Year) is the finale. If there are more categories than days, the first days get two.</p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="text-xs text-slate-400">From<input type="date" value={von} onChange={(e) => setVon(e.target.value)} className={`${feld} mt-1`} /></label>
          <label className="text-xs text-slate-400">To<input type="date" value={bis} onChange={(e) => setBis(e.target.value)} className={`${feld} mt-1`} /></label>
          <label className="text-xs text-slate-400">Time<input type="time" value={uhr} onChange={(e) => setUhr(e.target.value)} className={`${feld} mt-1`} /></label>
          <button type="button" className={knopf} onClick={verteilen}>Distribute reveals</button>
        </div>
        <ol className="mt-4 grid gap-1 text-xs sm:grid-cols-2">
          {awards.kategorien.map((k) => (
            <li key={k.id} className="flex items-center justify-between gap-2 rounded-md bg-zinc-950/60 px-2 py-1">
              <span className="truncate text-slate-300">{k.name}</span>
              <input type="datetime-local" value={zuFeld(k.enthuellung)} onChange={(e) => aendern((a) => ({ ...a, kategorien: a.kategorien.map((x) => (x.id === k.id ? { ...x, enthuellung: ausFeld(e.target.value) } : x)) }))} className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[11px] text-slate-200" />
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ Kategorie */

function KategorieZeile({ k, andereIds, offen, umschalten, idGeaendert, hoch, runter, loeschen, aendern, stimmen, teamVon }: {
  k: Kategorie; andereIds: string[]; offen: boolean; umschalten: () => void; idGeaendert: (id: string) => void; hoch?: () => void; runter?: () => void; loeschen: () => void;
  aendern: (f: (k: Kategorie) => Kategorie) => void; stimmen: Record<string, number>; teamVon: Map<string, { team: string; logo: string | null }>;
}) {
  const gesamt = Object.values(stimmen).reduce((a, b) => a + b, 0);
  const entwuerfe = k.nominierte.filter((n) => n.entwurf).length;
  const nominierteAendern = (f: (n: Nominierter[]) => Nominierter[]) => aendern((x) => ({ ...x, nominierte: f(x.nominierte) }));
  const hinzu = (n: Omit<Nominierter, 'id'>) => nominierteAendern((liste) => [...liste, { ...n, id: eindeutig(n.name, liste.map((x) => x.id)) }]);
  const spielerAus = (t: Treffer): Omit<Nominierter, 'id'> => {
    const team = teamVon.get(t.epicId.toLowerCase());
    return { ...neuerNominierter('spieler', t.anzeige || t.name), epicId: t.epicId, land: t.land ?? null, bild: t.bild ?? null, x: t.x ?? null, statZeile: zahlenZeile(t), team: team?.team ?? null, teamLogo: team?.logo ?? null };
  };

  return (
    <li className="rounded-2xl border border-zinc-800 bg-zinc-950/60">
      <div className="flex flex-wrap items-center gap-3 p-4">
        <button type="button" onClick={umschalten} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <span className="text-slate-500">{offen ? '▾' : '▸'}</span>
          <span className="truncate font-semibold text-slate-100">{k.name}</span>
          {k.vorschlag && <span className="rounded-full border border-amber-400/40 px-2 py-0.5 text-[11px] text-amber-300">Proposed extra</span>}
          <span className="text-xs text-slate-500">
            {k.nominierte.length} nominee{k.nominierte.length === 1 ? '' : 's'}
            {entwuerfe ? <span className="text-amber-300"> ({entwuerfe} draft)</span> : null}
            {gesamt ? ` · ${gesamt} vote${gesamt === 1 ? '' : 's'}` : ''}
            {k.enthuellung ? ` · reveal ${zuFeld(k.enthuellung).replace('T', ' ')}` : ''}
          </span>
        </button>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={hoch} disabled={!hoch} className={knopf} aria-label="Move up">↑</button>
          <button type="button" onClick={runter} disabled={!runter} className={knopf} aria-label="Move down">↓</button>
          <Link href={`/awards/${k.id}`} target="_blank" className={knopf}>Page ↗</Link>
          <button type="button" onClick={loeschen} className={`${knopf} hover:border-rose-500 hover:text-rose-300`}>Delete</button>
        </div>
      </div>

      {offen && (
        <div className="space-y-5 border-t border-zinc-800 p-4">
          {k.notiz && <p className="rounded-lg border border-amber-400/30 bg-amber-400/5 px-3 py-2 text-xs text-amber-200">{k.notiz}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-slate-400">Name
              <input value={k.name} onChange={(e) => aendern((x) => ({ ...x, name: e.target.value }))} className={`${feld} mt-1`} />
            </label>
            <label className="block text-xs font-semibold text-slate-400">Address (/awards/…) - changing it breaks links and detaches votes
              <input defaultValue={k.id} onBlur={(e) => { const neu = kennung(e.target.value); if (neu && neu !== k.id && !andereIds.includes(neu)) { aendern((x) => ({ ...x, id: neu })); idGeaendert(neu); } else e.target.value = k.id; }} className={`${feld} mt-1 font-mono`} />
            </label>
            <label className="block text-xs font-semibold text-slate-400 sm:col-span-2">Description
              <textarea value={k.beschreibung} onChange={(e) => aendern((x) => ({ ...x, beschreibung: e.target.value }))} rows={2} className={`${feld} mt-1`} />
            </label>
            <label className="block text-xs font-semibold text-slate-400">Reveal (Berlin time)
              <input type="datetime-local" value={zuFeld(k.enthuellung)} onChange={(e) => aendern((x) => ({ ...x, enthuellung: ausFeld(e.target.value) }))} className={`${feld} mt-1`} />
            </label>
            <label className="block text-xs font-semibold text-slate-400">Winner (empty = most votes; shown from the reveal)
              <select value={k.sieger ?? ''} onChange={(e) => aendern((x) => ({ ...x, sieger: e.target.value || null }))} className={`${feld} mt-1`}>
                <option value="">- most community votes -</option>
                {k.nominierte.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
              </select>
            </label>
            <label className="block text-xs font-semibold text-slate-400 sm:col-span-2">Admin note (never public)
              <input value={k.notiz ?? ''} onChange={(e) => aendern((x) => ({ ...x, notiz: e.target.value || null }))} className={`${feld} mt-1`} />
            </label>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-3">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Graphics for X (1920×1080, saved state) - one graphic per nominee: “⬇ Graphic” on each nominee below</p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              {([['uebersicht', 'Nominees overview'], ['sieger', 'Winner']] as const).map(([art, titel]) => (
                <div key={art}>
                  <a href={`/api/awards/bild?kategorie=${k.id}&art=${art}`} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/awards/bild?kategorie=${k.id}&art=${art}`} alt={titel} loading="lazy" className="aspect-video w-full rounded-lg border border-zinc-800 bg-zinc-900 object-cover" />
                  </a>
                  <a href={`/api/awards/bild?kategorie=${k.id}&art=${art}&download=1`} className="mt-1 inline-block text-xs font-semibold text-sky-400 hover:text-sky-300">⬇ Download “{titel}”</a>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Nominees</h3>
              {entwuerfe > 0 && <button type="button" className={`${knopf} border-amber-400/50 text-amber-200`} onClick={() => nominierteAendern((l) => l.map((n) => ({ ...n, entwurf: false })))}>Confirm all {entwuerfe} drafts in this category</button>}
            </div>
            {k.nominierte.length === 0 && <p className="mt-2 text-sm text-slate-500">No nominees yet.</p>}
            <ul className="mt-3 space-y-2">
              {k.nominierte.map((n, i) => (
                <NominierterZeile
                  key={n.id}
                  n={n}
                  kategorie={k.id}
                  stimmen={stimmen[n.id] ?? 0}
                  gesamt={gesamt}
                  aendern={(f) => nominierteAendern((l) => l.map((x) => (x.id === n.id ? f(x) : x)))}
                  hoch={i > 0 ? () => nominierteAendern((l) => verschieben(l, i, -1)) : undefined}
                  runter={i < k.nominierte.length - 1 ? () => nominierteAendern((l) => verschieben(l, i, 1)) : undefined}
                  entfernen={() => { if (window.confirm(`Remove ${n.name}?`)) nominierteAendern((l) => l.filter((x) => x.id !== n.id)); }}
                />
              ))}
            </ul>
            <div className="mt-4 grid gap-3 lg:grid-cols-[2fr_1fr]">
              <SpielerSuche platzhalter="+ Player: search by name…" waehlen={(t) => hinzu(spielerAus(t))} />
              <div className="flex flex-wrap items-start gap-2">
                {([['duo', '+ Duo'], ['person', '+ Person / org'], ['clip', '+ Play / clip']] as Array<[NominiertenArt, string]>).map(([art, text]) => (
                  <button key={art} type="button" className={knopf} onClick={() => hinzu(neuerNominierter(art, art === 'clip' ? 'New play' : art === 'duo' ? 'New duo' : 'New nominee'))}>{text}</button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </li>
  );
}

/* ------------------------------------------------------------------ Nominierter */

/** Ein Vorschaubild aus dem gewaehlten Video schneiden (bei 40 % der Laenge), als JPEG - im Browser, ohne Server. */
function vorschauAus(datei: File): Promise<Blob | null> {
  return new Promise((fertig) => {
    const v = document.createElement('video');
    const url = URL.createObjectURL(datei);
    const ende = (b: Blob | null) => { URL.revokeObjectURL(url); fertig(b); };
    v.muted = true; v.preload = 'auto'; v.src = url;
    v.onloadedmetadata = () => { v.currentTime = Math.max(0, (v.duration || 1) * 0.4); };
    v.onseeked = () => {
      const c = document.createElement('canvas');
      c.width = v.videoWidth; c.height = v.videoHeight;
      c.getContext('2d')?.drawImage(v, 0, 0);
      c.toBlob((b) => ende(b), 'image/jpeg', 0.85);
    };
    v.onerror = () => ende(null);
    setTimeout(() => ende(null), 20_000);
  });
}

/**
 * Ein Video fuer einen Nominierten: als Datei (mp4, direkt an den Release "medien", mit Vorschaubild aus dem Video) oder als oeffentlicher
 * Google-Drive-Link (der Ablauf awards-medien.yml wandelt es auf 720p um - ein paar Minuten, dann spielt es).
 */
function VideoHochladen({ name, fertig }: { name: string; fertig: (c: { url: string; titel: string; poster: string | null }) => void }) {
  const [stand, setStand] = useState('');
  const [drive, setDrive] = useState('');
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className={`${knopf} inline-flex cursor-pointer items-center`}>
        {stand || '⬆ Upload video (mp4)'}
        <input type="file" accept="video/mp4,video/quicktime,.mp4,.mov,.m4v" className="hidden" onChange={async (e) => {
          const datei = e.target.files?.[0];
          e.target.value = '';
          if (!datei) return;
          setStand('Preparing…');
          let poster: string | null = null;
          try {
            const b = await vorschauAus(datei);
            if (b) {
              const f = new FormData(); f.append('datei', new File([b], 'vorschau.jpg', { type: 'image/jpeg' }));
              const j = await (await fetch('/api/awards/hochladen', { method: 'POST', body: f })).json().catch(() => null);
              if (j?.ok) poster = j.url;
            }
          } catch { /* ohne Vorschaubild */ }
          setStand(`Uploading ${Math.round(datei.size / 1e6)} MB…`);
          try {
            const f = new FormData(); f.append('datei', datei);
            const r = await fetch('/api/awards/video', { method: 'POST', body: f });
            const j = await r.json().catch(() => null);
            if (j?.ok) { fertig({ url: j.url, titel: datei.name.replace(/\.[^.]+$/, ''), poster }); setStand('Uploaded ✓ - press Save'); } else setStand(j?.error || `Failed (HTTP ${r.status})`);
          } catch { setStand('Failed - try a Google Drive link'); }
        }} />
      </label>
      <input value={drive} onChange={(e) => setDrive(e.target.value)} placeholder="…or public Google Drive link" className={`${feld} w-64 text-xs`} />
      <button type="button" className={knopf} disabled={!drive.trim()} onClick={async () => {
        setStand('Starting conversion…');
        try {
          const r = await fetch('/api/awards/video', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ drive, name }) });
          const j = await r.json().catch(() => null);
          if (j?.ok) { fertig({ url: j.url, titel: name, poster: j.poster ?? null }); setDrive(''); setStand('Converting (~5 min) - press Save; it plays once ready'); } else setStand(j?.error || `Failed (HTTP ${r.status})`);
        } catch { setStand('Failed'); }
      }}>Add from Drive</button>
    </div>
  );
}

function BildHochladen({ fertig }: { fertig: (url: string) => void }) {
  const [stand, setStand] = useState('');
  return (
    <label className={`${knopf} inline-flex cursor-pointer items-center`}>
      {stand || 'Upload image'}
      <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
        const datei = e.target.files?.[0];
        if (!datei) return;
        setStand('Uploading…');
        const f = new FormData();
        f.append('datei', datei);
        try {
          const r = await fetch('/api/awards/hochladen', { method: 'POST', body: f });
          const j = await r.json().catch(() => null);
          if (j?.ok) { fertig(j.url); setStand('Uploaded ✓'); } else setStand(j?.error || 'Failed');
        } catch { setStand('Failed'); }
        e.target.value = '';
      }} />
    </label>
  );
}

const statsText = (n: Nominierter) => n.stats.map((s) => `${s.label}: ${s.wert}`).join('\n');
const statsAus = (t: string) => t.split('\n').map((z) => { const i = z.indexOf(':'); return i > 0 ? { label: z.slice(0, i).trim(), wert: z.slice(i + 1).trim() } : null; }).filter((s): s is { label: string; wert: string } => !!s && !!s.label && !!s.wert);

function NominierterZeile({ n, kategorie, stimmen, gesamt, aendern, hoch, runter, entfernen }: {
  n: Nominierter; kategorie: string; stimmen: number; gesamt: number; aendern: (f: (n: Nominierter) => Nominierter) => void; hoch?: () => void; runter?: () => void; entfernen: () => void;
}) {
  const [offen, setOffen] = useState(false);
  const [stats, setStats] = useState(statsText(n));
  const setze = (f: keyof Nominierter) => (e: { target: { value: string } }) => aendern((x) => ({ ...x, [f]: e.target.value || null }));
  const social = (art: keyof Socials) => (e: { target: { value: string } }) => aendern((x) => ({ ...x, socials: { ...x.socials, [art]: e.target.value || null } }));
  const clipAendern = (i: number, f: (c: Clip) => Clip) => aendern((x) => ({ ...x, clips: x.clips.map((c, j) => (j === i ? f(c) : c)) }));
  const mitgliedAendern = (f: (m: Mitglied[]) => Mitglied[]) => aendern((x) => {
    const mitglieder = f(x.mitglieder);
    return { ...x, mitglieder, name: x.art === 'duo' && (x.name === 'New duo' || x.name === x.mitglieder.map((m) => m.name).join(' & ')) ? mitglieder.map((m) => m.name).join(' & ') || x.name : x.name };
  });
  const bild = n.mitglieder[0]?.bild ?? n.bild ?? n.clips[0]?.poster ?? null;
  return (
    <li className={`rounded-xl border bg-zinc-900/60 ${n.entwurf ? 'border-amber-400/50' : 'border-zinc-800'}`}>
      <div className="flex flex-wrap items-center gap-3 p-2.5">
        {bild
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={bild} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover object-top" />
          : <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-zinc-800 text-xs text-slate-500">{n.art === 'clip' ? '▶' : '—'}</span>}
        <button type="button" onClick={() => setOffen(!offen)} className="min-w-0 flex-1 text-left">
          <span className="block truncate text-sm font-semibold text-slate-100">
            {n.entwurf && <span className="mr-1.5 rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-950">Draft</span>}
            {n.name} {n.land && <span className="text-xs text-slate-500">{n.land}</span>}
          </span>
          <span className="block truncate text-xs text-slate-500">{[{ spieler: 'Player', duo: 'Duo', clip: 'Play', person: 'Person / org' }[n.art], n.team, n.statZeile].filter(Boolean).join(' · ')}</span>
        </button>
        {gesamt > 0 && <span className="text-xs font-semibold text-sky-300">{stimmen} ({Math.round((stimmen / gesamt) * 100)}%)</span>}
        <div className="flex gap-1">
          {n.entwurf
            ? <button type="button" onClick={() => aendern((x) => ({ ...x, entwurf: false }))} className={`${knopf} border-amber-400/60 text-amber-200`}>Confirm</button>
            : <button type="button" onClick={() => aendern((x) => ({ ...x, entwurf: true }))} className={knopf} title="Hide from the public again">To draft</button>}
          <button type="button" onClick={hoch} disabled={!hoch} className={knopf} aria-label="Move up">↑</button>
          <button type="button" onClick={runter} disabled={!runter} className={knopf} aria-label="Move down">↓</button>
          <a href={`/api/awards/bild?kategorie=${kategorie}&nominierter=${n.id}&download=1`} className={knopf} title="Download this nominee's graphic for X (saved state)">⬇ Graphic</a>
          <button type="button" onClick={() => setOffen(!offen)} className={knopf}>{offen ? 'Done' : 'Edit'}</button>
          <button type="button" onClick={entfernen} className={`${knopf} hover:border-rose-500 hover:text-rose-300`}>✕</button>
        </div>
      </div>
      {offen && (
        <div className="grid gap-2 border-t border-zinc-800 p-3 sm:grid-cols-2">
          <label className="block text-xs text-slate-400">Name<input value={n.name} onChange={(e) => aendern((x) => ({ ...x, name: e.target.value }))} className={`${feld} mt-1`} /></label>
          <label className="block text-xs text-slate-400">Team / org<input value={n.team ?? ''} onChange={setze('team')} className={`${feld} mt-1`} /></label>
          <label className="block text-xs text-slate-400">Country (2 letters)<input value={n.land ?? ''} maxLength={2} onChange={(e) => aendern((x) => ({ ...x, land: e.target.value.toUpperCase() || null }))} className={`${feld} mt-1`} /></label>
          <label className="block text-xs text-slate-400">X handle (without @)<input value={n.x ?? ''} onChange={setze('x')} className={`${feld} mt-1`} /></label>

          {n.art === 'duo' && (
            <div className="space-y-2 rounded-lg border border-zinc-800 p-2 sm:col-span-2">
              <p className="text-xs font-semibold text-slate-400">Duo players (photo, flag and X come from our data)</p>
              {n.mitglieder.map((m, i) => (
                <div key={`${m.name}-${i}`} className="flex items-center gap-2 text-sm text-slate-200">
                  {m.bild
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={m.bild} alt="" className="h-8 w-8 rounded object-cover object-top" />
                    : <span className="h-8 w-8 rounded bg-zinc-800" />}
                  <span className="flex-1">{m.name} {m.x && <span className="text-xs text-slate-500">@{m.x}</span>}</span>
                  <button type="button" className={knopf} onClick={() => mitgliedAendern((l) => l.filter((_, j) => j !== i))}>✕</button>
                </div>
              ))}
              {n.mitglieder.length < 4 && <SpielerSuche platzhalter="+ Add player to duo…" waehlen={(t) => mitgliedAendern((l) => [...l, { name: t.anzeige || t.name, epicId: t.epicId, bild: t.bild ?? null, x: t.x ?? null, land: t.land ?? null }])} />}
            </div>
          )}

          {n.art !== 'duo' && (
            <div className="block text-xs text-slate-400 sm:col-span-2">
              Image {n.epicId ? '(players: our photo pool is used automatically when it has one)' : '(upload, or an https:// / /… address)'}
              <div className="mt-1 flex gap-2">
                <input value={n.bild ?? ''} onChange={setze('bild')} className={feld} />
                <BildHochladen fertig={(url) => aendern((x) => ({ ...x, bild: url }))} />
              </div>
            </div>
          )}
          <label className="block text-xs text-slate-400 sm:col-span-2">Stat line (on the card)<input value={n.statZeile ?? ''} onChange={setze('statZeile')} placeholder="e.g. $394,750 prize money · #2 Global Championship" className={`${feld} mt-1`} /></label>
          <label className="block text-xs text-slate-400 sm:col-span-2">Why nominated (detail page)
            <textarea value={n.warum ?? ''} onChange={(e) => aendern((x) => ({ ...x, warum: e.target.value || null }))} rows={4} className={`${feld} mt-1`} />
          </label>
          <label className="block text-xs text-slate-400 sm:col-span-2">Key 2026 stats - one per line, “Label: value”
            <textarea value={stats} onChange={(e) => { setStats(e.target.value); const s = statsAus(e.target.value); aendern((x) => ({ ...x, stats: s })); }} rows={4} className={`${feld} mt-1 font-mono text-xs`} />
          </label>
          {/* Meilensteine von Hand: gehen auf der Detailseite vor den erzeugten (lib/saisonZeitleiste); ohne Eintrag kein Feld in den Daten. */}
          <div className="space-y-2 rounded-lg border border-zinc-800 p-2 sm:col-span-2">
            <p className="text-xs font-semibold text-slate-400">Milestones (optional, “2026 season” on the detail page) - date as 2026-05-31 or 2026-05. Yours come first and replace a generated one on the same day; without a date they are listed last, without text they are dropped.</p>
            {(n.meilensteine ?? []).map((m, i) => (
              <div key={i} className="grid gap-1.5 sm:grid-cols-[140px_1fr_auto]">
                <input value={m.datum ?? ''} onChange={(e) => aendern((x) => ({ ...x, meilensteine: (x.meilensteine ?? []).map((y, j) => (j === i ? { ...y, datum: e.target.value || null } : y)) }))} placeholder="2026-05-31" className={`${feld} font-mono text-xs`} />
                <input value={m.text} onChange={(e) => aendern((x) => ({ ...x, meilensteine: (x.meilensteine ?? []).map((y, j) => (j === i ? { ...y, text: e.target.value } : y)) }))} placeholder="e.g. Signed with BIG" maxLength={160} className={feld} />
                <button type="button" className={knopf} onClick={() => aendern((x) => ({ ...x, meilensteine: (x.meilensteine ?? []).filter((_, j) => j !== i) }))}>✕</button>
              </div>
            ))}
            {(n.meilensteine ?? []).length < 12 && <button type="button" className={knopf} onClick={() => aendern((x) => ({ ...x, meilensteine: [...(x.meilensteine ?? []), { datum: null, text: '' }] }))}>+ Milestone</button>}
          </div>
          {(['twitch', 'tiktok', 'youtube', 'instagram', 'kick'] as Array<keyof Socials>).map((art) => (
            <label key={art} className="block text-xs capitalize text-slate-400">{art} (handle or link)<input value={n.socials[art] ?? ''} onChange={social(art)} className={`${feld} mt-1`} /></label>
          ))}
          <label className="block text-xs text-slate-400">Other link (optional)<input value={n.link ?? ''} onChange={setze('link')} placeholder="https://" className={`${feld} mt-1`} /></label>

          <div className="space-y-2 rounded-lg border border-zinc-800 p-2 sm:col-span-2">
            <p className="text-xs font-semibold text-slate-400">Clips (video address: /media/… from our release, or https://…mp4)</p>
            {n.clips.map((c, i) => (
              <div key={i} className="grid gap-1.5 sm:grid-cols-[2fr_2fr_1fr_auto]">
                <input value={c.titel} onChange={(e) => clipAendern(i, (x) => ({ ...x, titel: e.target.value }))} placeholder="Title" className={feld} />
                <input value={c.url} onChange={(e) => clipAendern(i, (x) => ({ ...x, url: e.target.value }))} placeholder="/media/….mp4" className={`${feld} font-mono text-xs`} />
                <input value={c.quelle ?? ''} onChange={(e) => clipAendern(i, (x) => ({ ...x, quelle: e.target.value || null }))} placeholder="Source (Twitch)" className={feld} />
                <button type="button" className={knopf} onClick={() => aendern((x) => ({ ...x, clips: x.clips.filter((_, j) => j !== i) }))}>✕</button>
                <input value={c.poster ?? ''} onChange={(e) => clipAendern(i, (x) => ({ ...x, poster: e.target.value || null }))} placeholder="Poster image (optional)" className={`${feld} font-mono text-xs sm:col-span-4`} />
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={knopf} onClick={() => aendern((x) => ({ ...x, clips: [...x.clips, { url: '', titel: '', quelle: 'Twitch', poster: null }] }))}>+ Clip (link)</button>
              <VideoHochladen name={n.name} fertig={(c) => aendern((x) => ({ ...x, clips: [...x.clips, { url: c.url, titel: c.titel || n.name, quelle: 'Twitch', poster: c.poster }] }))} />
            </div>
          </div>
          <p className="self-end text-xs text-slate-500 sm:col-span-2">{n.epicId ? <>Epic account <span className="font-mono">{n.epicId}</span></> : 'No Epic account linked'}</p>
        </div>
      )}
    </li>
  );
}

/** Dieselbe Suche wie KopfSuche (Startseite): erst die gepflegten Profile, dann jeder aus unseren Bestenlisten. */
function SpielerSuche({ waehlen, platzhalter }: { waehlen: (t: Treffer) => void; platzhalter: string }) {
  const [frage, setFrage] = useState('');
  const [treffer, setTreffer] = useState<Treffer[]>([]);
  const [stand, setStand] = useState<'leer' | 'laedt' | 'fertig' | 'fehler'>('leer');

  useEffect(() => {
    const q = frage.trim();
    if (q.length < 2) return;
    const abbruch = new AbortController();
    const zeiger = setTimeout(async () => {
      try {
        const index = q.length >= 3
          ? fetch(`/api/spieler-verlauf?q=${encodeURIComponent(q)}`, { signal: abbruch.signal }).then((x) => x.json()).catch(() => null)
          : Promise.resolve(null);
        const r = await fetch(`/api/szene-stats?ansicht=suche&q=${encodeURIComponent(q)}`, { signal: abbruch.signal });
        const j = await r.json();
        if (!j || j.success === false || !Array.isArray(j.spieler)) throw new Error('Antwort');
        const profile = (j.spieler as Treffer[]).slice(0, 8);
        const da = new Set(profile.map((x) => x.epicId));
        const aus = (((await index)?.treffer ?? []) as Treffer[]).filter((x) => !da.has(x.epicId)).map((x) => ({ ...x, ausIndex: true }));
        setTreffer([...profile, ...aus].slice(0, 10));
        setStand('fertig');
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
        setTreffer([]); setStand('fehler');
      }
    }, 250);
    return () => { clearTimeout(zeiger); abbruch.abort(); };
  }, [frage]);

  return (
    <div className="relative">
      <input value={frage} onChange={(e) => { setFrage(e.target.value); setStand(e.target.value.trim().length >= 2 ? 'laedt' : 'leer'); }} placeholder={platzhalter} className={feld} />
      {frage.trim().length >= 2 && (
        <div className="absolute inset-x-0 top-full z-30 mt-1 max-h-80 overflow-auto rounded-xl border border-zinc-700 bg-zinc-950 shadow-xl">
          {stand === 'laedt' && <p className="px-3 py-2 text-xs text-slate-500">Searching…</p>}
          {stand === 'fehler' && <p className="px-3 py-2 text-xs text-rose-300">Search not reachable right now.</p>}
          {stand === 'fertig' && treffer.length === 0 && <p className="px-3 py-2 text-xs text-slate-500">No player found.</p>}
          {treffer.map((t) => (
            <button key={t.epicId} type="button" onClick={() => { waehlen(t); setFrage(''); }} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-zinc-800">
              {t.bild
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={t.bild} alt="" className="h-8 w-8 rounded-md object-cover" />
                : <span className="h-8 w-8 rounded-md bg-zinc-800" />}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-slate-100">{t.anzeige || t.name}{t.land ? <span className="ml-1.5 text-xs text-slate-500">{t.land}</span> : null}</span>
                <span className="block truncate text-xs text-slate-500">{[t.heimat || t.region, t.events ? `${t.events} events` : null, t.ausIndex ? 'from leaderboards' : null].filter(Boolean).join(' · ')}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
