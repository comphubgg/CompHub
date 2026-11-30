'use client';

/*
 * Die Waehler der Awards im Admin (Betreiber, 30.11.2026: "sehen, welche Konten wofuer gestimmt haben") - app/api/awards/waehler, nur Admin.
 *
 * Je Waehler: CompHub-Name, wie das Konto bestaetigt ist, Epic- und Discord-Name, Anlagedatum, Stimmen kompakt ("Vico ×3, Shxrk ×1", aufklappbar
 * Tag fuer Tag), letzte Stimme, Summe. Filter nach Kategorie und Nominiertem, Suche, nur Auffaellige, CSV. Hinweise (Welle, neu mit einer Stimme,
 * gemeinsamer Anschluss als Gruppe A/B ...) und "Stimmen nicht werten" mit Grund - umkehrbar, mit Verlauf.
 *
 * Gibt es das Konto nicht mehr, steht statt "(no account)" wie es verschwand ("account deleted", "deleted by admin", "account replaced") und, wenn
 * dieselbe Person heute ein Konto hat, "now: <Name>" - ein Klick springt zu dessen Zeile (und zurueck ueber "earlier account").
 */

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import type { Awards } from '@/lib/awards';

interface Zeile {
  ref: string;
  art: 'epic' | 'konto';
  konto: { name: string; angelegt: string | null; bestaetigung: string[]; epicName: string | null; discordName: string | null; gesperrt: boolean } | null;
  stimmen: Record<string, Record<string, string>>;
  gesamt: number;
  tage: string[];
  letzteStimme: number | null;
  gruppe: string | null;
  hinweise: Array<{ art: string; text: string }>;
  weg: { art: 'selbst' | 'admin' | 'ersetzt' | 'entfernt' | 'unbekannt'; seit: number | null; jetzt: { name: string; ref: string } | null } | null;
  vorher: string[];
  ausschluss: { aktiv: boolean; grund: string; seit: number; verlauf: Array<{ zeit: number; aktion: 'aus' | 'ein'; grund: string }> } | null;
}

const feld = 'rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none';
const knopf = 'rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-sky-500 hover:text-sky-300 disabled:opacity-40';
const DATUM = (s: string | number | null) => (s ? new Date(s).toLocaleString('en-GB', { timeZone: 'Europe/Berlin', dateStyle: 'medium', timeStyle: 'short' }) : '—');
const tagKurz = (tag: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${tag}T12:00:00Z`));
const HINWEIS_FARBE: Record<string, string> = { welle: 'border-rose-400/60 text-rose-200', anschluss: 'border-amber-400/60 text-amber-200', 'neu-einzeln': 'border-sky-400/50 text-sky-200', 'ohne-konto': 'border-zinc-500 text-slate-300', doppelt: 'border-rose-400/60 text-rose-200' };
const HINWEIS_NAME: Record<string, string> = { welle: 'burst', 'neu-einzeln': 'new · 1 vote', 'ohne-konto': 'no account', doppelt: 'voted twice' };
const WEG_NAME: Record<string, string> = { selbst: 'account deleted', admin: 'deleted by admin', ersetzt: 'account replaced', entfernt: 'account removed', unbekannt: 'account deleted' };
const WEG_TEXT: Record<string, string> = {
  selbst: 'The user deleted this account. Its votes still count.',
  admin: 'An admin deleted this account. Its votes still count.',
  ersetzt: 'This account disappeared when the same person signed in again and a new account was created in its place (storage bug, fixed 30 Nov 2026). Its votes still count.',
  entfernt: 'This account no longer exists (found in the account history). Its votes still count.',
  unbekannt: 'This account no longer exists. Its votes still count.',
};
/** Der Name einer Zeile: das Konto, sonst wie es verschwand. */
const zeilenName = (z: Zeile) => z.konto?.name ?? (z.weg ? `(${WEG_NAME[z.weg.art]}${z.weg.jetzt ? ` · now ${z.weg.jetzt.name}` : ''})` : '(no account)');

export interface Filter { kategorie: string; nominierter: string }

export default function WaehlerListe({ awards, filter, setFilter }: { awards: Awards; filter: Filter; setFilter: (f: Filter) => void }) {
  const [daten, setDaten] = useState<{ waehler: Zeile[]; gruppen: Record<string, number> } | null>(null);
  const [fehler, setFehler] = useState('');
  const [laedt, setLaedt] = useState(false);
  const [suche, setSuche] = useState('');
  const [nurAuffaellig, setNurAuffaellig] = useState(false);
  const [offen, setOffen] = useState<string | null>(null);
  const [meldung, setMeldung] = useState('');

  const laden = useCallback(async () => {
    setLaedt(true); setFehler('');
    try {
      const j = await (await fetch('/api/awards/waehler', { cache: 'no-store' })).json();
      if (!j?.ok) setFehler(j?.error || 'Could not load the voters.'); else setDaten({ waehler: j.waehler, gruppen: j.gruppen ?? {} });
    } catch { setFehler('Could not load the voters.'); }
    setLaedt(false);
  }, []);
  // Erst nach dem Zeichnen laden (kein setState direkt im Effekt).
  useEffect(() => { const t = setTimeout(() => { void laden(); }, 0); return () => clearTimeout(t); }, [laden]);

  const nomName = useMemo(() => {
    const m = new Map<string, string>();
    for (const k of awards.kategorien) for (const n of k.nominierte) m.set(`${k.id}|${n.id}`, n.name);
    return (k: string, n: string) => m.get(`${k}|${n}`) ?? n;
  }, [awards]);
  const katName = (id: string) => awards.kategorien.find((k) => k.id === id)?.name ?? id;
  const kat = awards.kategorien.find((k) => k.id === filter.kategorie);

  const zeilen = useMemo(() => {
    const q = suche.trim().toLowerCase();
    return (daten?.waehler ?? []).filter((z) => {
      if (filter.kategorie && !z.stimmen[filter.kategorie]) return false;
      if (filter.kategorie && filter.nominierter && !Object.values(z.stimmen[filter.kategorie] ?? {}).includes(filter.nominierter)) return false;
      if (nurAuffaellig && !z.hinweise.length && !z.ausschluss?.aktiv) return false;
      if (q && ![z.konto?.name, z.konto?.epicName, z.konto?.discordName, z.weg?.jetzt?.name].some((x) => x?.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [daten, filter, suche, nurAuffaellig]);

  /** "Vico ×3, Shxrk ×1" - fuer eine Kategorie oder (ohne Filter) alle. */
  const kompakt = (z: Zeile, nurKat?: string) => Object.entries(z.stimmen).filter(([k]) => !nurKat || k === nurKat).map(([k, tage]) => {
    const n = new Map<string, number>();
    for (const x of Object.values(tage)) n.set(x, (n.get(x) ?? 0) + 1);
    const text = [...n.entries()].sort((a, b) => b[1] - a[1]).map(([x, c]) => `${nomName(k, x)} ×${c}`).join(', ');
    return nurKat ? text : `${katName(k)}: ${text}`;
  }).join(nurKat ? '' : ' · ');

  const ausschliessen = async (z: Zeile, aus: boolean) => {
    const grund = aus ? window.prompt(`Reason for not counting the votes of ${z.konto?.name ?? z.weg?.jetzt?.name ?? 'this voter'}?`) : window.prompt('Note for counting the votes again (optional):') ?? '';
    if (aus && !grund) return;
    setMeldung('');
    const j = await (await fetch('/api/awards/waehler', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: z.ref, ausschliessen: aus, grund }) })).json().catch(() => null);
    if (!j?.ok) { setMeldung(j?.error || 'Not saved.'); return; }
    setDaten((d) => (d ? { ...d, waehler: d.waehler.map((x) => (x.ref === z.ref ? { ...x, ausschluss: j.ausschluss } : x)) } : d));
    setMeldung(aus ? 'Votes no longer counted (reload the dashboard for new totals).' : 'Votes counted again.');
  };

  const csv = () => {
    const kopf = ['account', 'confirmed via', 'epic name', 'discord name', 'created', 'category', 'day', 'nominee', 'total votes', 'last vote', 'flags', 'disqualified', 'reason'];
    const aus: string[][] = [kopf];
    for (const z of zeilen) {
      for (const [k, tage] of Object.entries(z.stimmen)) {
        if (filter.kategorie && k !== filter.kategorie) continue;
        for (const [tag, n] of Object.entries(tage)) {
          aus.push([zeilenName(z), (z.konto?.bestaetigung ?? []).join('+'), z.konto?.epicName ?? '', z.konto?.discordName ?? '', z.konto?.angelegt ?? '', katName(k), tag, nomName(k, n),
            String(z.gesamt), z.letzteStimme ? new Date(z.letzteStimme).toISOString() : (z.tage[z.tage.length - 1] ?? ''), z.hinweise.map((h) => h.art).join(' '), z.ausschluss?.aktiv ? 'yes' : '', z.ausschluss?.aktiv ? z.ausschluss.grund : '']);
        }
      }
    }
    const text = aus.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`﻿${text}`], { type: 'text/csv;charset=utf-8' }));
    a.download = `comphub-awards-voters${filter.kategorie ? `-${filter.kategorie}` : ''}${filter.nominierter ? `-${filter.nominierter}` : ''}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const auffaellig = (daten?.waehler ?? []).filter((z) => z.hinweise.length).length;
  /** Zur Zeile eines anderen Kontos derselben Person springen (Filter und Suche aus, damit sie sicher sichtbar ist). */
  const springe = (ref: string) => {
    setSuche(''); setNurAuffaellig(false); setFilter({ kategorie: '', nominierter: '' }); setOffen(ref);
    setTimeout(() => document.getElementById(`waehler-${ref}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
  };
  const raus = (daten?.waehler ?? []).filter((z) => z.ausschluss?.aktiv).length;

  return (
    <div id="waehler" className="mt-8 scroll-mt-24">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold uppercase tracking-[0.16em] text-slate-300">Voters <span className="ml-2 normal-case tracking-normal text-slate-500">({daten ? `${daten.waehler.length} voters · ${auffaellig} flagged · ${raus} disqualified` : '…'})</span></h3>
        <div className="flex gap-2">
          <button type="button" className={knopf} onClick={() => void laden()} disabled={laedt}>{laedt ? 'Loading…' : 'Reload'}</button>
          <button type="button" className={knopf} onClick={csv} disabled={!zeilen.length}>⬇ CSV</button>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select value={filter.kategorie} onChange={(e) => setFilter({ kategorie: e.target.value, nominierter: '' })} className={feld}>
          <option value="">All categories</option>
          {awards.kategorien.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
        </select>
        {kat && (
          <select value={filter.nominierter} onChange={(e) => setFilter({ ...filter, nominierter: e.target.value })} className={feld}>
            <option value="">All nominees</option>
            {kat.nominierte.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
          </select>
        )}
        <input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Search account / Epic / Discord name…" className={`${feld} w-64`} />
        <label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={nurAuffaellig} onChange={(e) => setNurAuffaellig(e.target.checked)} /> Flagged / disqualified only</label>
        {Object.keys(daten?.gruppen ?? {}).length > 0 && <span className="text-xs text-amber-200">Shared-connection groups: {Object.entries(daten?.gruppen ?? {}).map(([g, n]) => `${g} (${n})`).join(', ')}</span>}
      </div>
      {meldung && <p className="mt-2 text-xs text-sky-300">{meldung}</p>}
      {fehler && <p className="mt-3 text-sm text-rose-300">{fehler}</p>}
      {daten && (
        <div className="mt-3 overflow-x-auto rounded-xl border border-zinc-800">
          <table className="w-full min-w-[920px] text-left text-xs">
            <thead className="bg-zinc-900 text-[10px] uppercase tracking-[0.14em] text-slate-500">
              <tr><th className="px-3 py-2">Account</th><th className="px-3 py-2">Confirmed via</th><th className="px-3 py-2">Epic / Discord</th><th className="px-3 py-2">Created</th><th className="px-3 py-2">Votes{kat ? ` · ${kat.name}` : ''}</th><th className="px-3 py-2">Last vote</th><th className="px-3 py-2 text-right">Total</th><th className="px-3 py-2" /></tr>
            </thead>
            <tbody>
              {zeilen.slice(0, 500).map((z) => (
                <Fragment key={z.ref}>
                  <tr id={`waehler-${z.ref}`} className={`border-t border-zinc-800 align-top ${z.ausschluss?.aktiv ? 'bg-rose-950/30 text-slate-500 line-through decoration-rose-400/60' : 'text-slate-200'}`}>
                    <td className="px-3 py-2">
                      <button type="button" onClick={() => setOffen(offen === z.ref ? null : z.ref)} className="text-left font-semibold hover:text-sky-300">{offen === z.ref ? '▾' : '▸'} {z.konto?.name ?? <span className="italic text-slate-400">({z.weg ? WEG_NAME[z.weg.art] : 'no account'})</span>}</button>
                      {z.konto?.gesperrt && <span className="ml-1 text-[10px] text-rose-300">banned</span>}
                      {z.weg && (
                        <div className="mt-1 flex flex-wrap items-center gap-1 no-underline">
                          <span title={`${WEG_TEXT[z.weg.art]}${z.weg.seit ? ` (${DATUM(z.weg.seit)})` : ''}`} className="rounded-full border border-zinc-500 bg-zinc-800 px-1.5 py-0.5 text-[10px] text-slate-200">{WEG_NAME[z.weg.art]}</span>
                          {z.weg.jetzt && <button type="button" onClick={() => springe(z.weg!.jetzt!.ref)} className="text-[10px] text-sky-300 hover:underline" title="Same confirmed e-mail or sign-in as this voter">now: {z.weg.jetzt.name} →</button>}
                        </div>
                      )}
                      {z.vorher.length > 0 && (
                        <div className="mt-1 no-underline">{z.vorher.map((r) => <button key={r} type="button" onClick={() => springe(r)} className="text-[10px] text-sky-300 hover:underline" title="A deleted earlier account of the same person also voted">← earlier account</button>)}</div>
                      )}
                      {z.hinweise.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1 no-underline">
                          {z.hinweise.filter((h) => !(z.weg && h.art === 'ohne-konto')).map((h) => <span key={h.art} title={h.text} className={`rounded-full border px-1.5 py-0.5 text-[10px] ${HINWEIS_FARBE[h.art] ?? 'border-zinc-600 text-slate-300'}`}>{h.art === 'anschluss' ? `group ${z.gruppe}` : HINWEIS_NAME[h.art] ?? h.art}</span>)}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2">{(z.konto?.bestaetigung ?? []).join(', ') || '—'}</td>
                    <td className="px-3 py-2">{[z.konto?.epicName && `Epic: ${z.konto.epicName}`, z.konto?.discordName && `Discord: ${z.konto.discordName}`].filter(Boolean).join(' · ') || '—'}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{DATUM(z.konto?.angelegt ?? null)}</td>
                    <td className="px-3 py-2">{kompakt(z, filter.kategorie || undefined)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{z.letzteStimme ? DATUM(z.letzteStimme) : z.tage.length ? tagKurz(z.tage[z.tage.length - 1]) : '—'}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{z.gesamt}</td>
                    <td className="px-3 py-2 text-right no-underline">
                      {z.ausschluss?.aktiv
                        ? <button type="button" className={`${knopf} no-underline`} onClick={() => void ausschliessen(z, false)} title={`Disqualified: ${z.ausschluss.grund}`}>Count again</button>
                        : <button type="button" className={`${knopf} hover:border-rose-500 hover:text-rose-300`} onClick={() => void ausschliessen(z, true)}>Disqualify</button>}
                    </td>
                  </tr>
                  {offen === z.ref && (
                    <tr className="border-t border-zinc-900 bg-zinc-950/60 text-slate-300">
                      <td colSpan={8} className="px-6 py-3">
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                          {Object.entries(z.stimmen).map(([k, tage]) => (
                            <div key={k}>
                              <p className="font-semibold text-slate-200">{katName(k)}</p>
                              <ul className="mt-1 space-y-0.5">{Object.entries(tage).sort(([a], [b]) => a.localeCompare(b)).map(([tag, n]) => <li key={tag}><span className="text-slate-500">{tagKurz(tag)}</span> · {nomName(k, n)}</li>)}</ul>
                            </div>
                          ))}
                        </div>
                        {z.weg && <p className="mt-3 text-slate-400">{WEG_TEXT[z.weg.art]}{z.weg.seit ? ` Gone since ${DATUM(z.weg.seit)}.` : ''}{z.weg.jetzt ? ` The same person now uses the account “${z.weg.jetzt.name}”.` : ''}</p>}
                        {z.hinweise.length > 0 && <ul className="mt-3 space-y-0.5 text-amber-200">{z.hinweise.map((h) => <li key={h.art}>⚑ {h.text}</li>)}</ul>}
                        {z.ausschluss && z.ausschluss.verlauf.length > 0 && (
                          <div className="mt-3"><p className="text-[10px] uppercase tracking-[0.14em] text-slate-500">Audit</p>
                            <ul className="mt-1 space-y-0.5">{z.ausschluss.verlauf.map((v) => <li key={v.zeit}>{DATUM(v.zeit)} · {v.aktion === 'aus' ? 'disqualified' : 'counted again'} · {v.grund}</li>)}</ul>
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
          {zeilen.length === 0 && <p className="px-3 py-4 text-sm text-slate-500">No voters match.</p>}
          {zeilen.length > 500 && <p className="px-3 py-2 text-xs text-slate-500">Showing 500 of {zeilen.length} - narrow the filter or use CSV for all.</p>}
        </div>
      )}
    </div>
  );
}
