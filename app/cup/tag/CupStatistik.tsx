'use client';

/*
 * Die Statistik des Cup-Tags (Admin-Vorschau und spaeter /cup). Betreiber, 30.11.2026: "wie Osirions Event-Stats - Kacheln wie unsere Statistikseite":
 * je Kennzahl eine Kachel mit den Besten (app/components/StatKacheln im Aufbau nach Osirion, dieselbe Kachel wie die Player Stats der Cup-Seiten),
 * dazu der MVP (Cup-Regel: "most damage / best stats", +6 Monate VIP) und je Spiel die meisten Elims. Die ganze Tabelle steht unter "Player stats"
 * (CupSpielerStats). Nur Zahlen aus den Daten: fehlt ein Wert (z. B. erlittener Schaden nicht ausgewertet), steht "–" bzw. keine Zeile.
 * Assists und Knocks fuehren die Beispieldaten nicht - dafuer gibt es keine Kachel.
 */

import { useEffect, useMemo, useState } from 'react';
import type { CupTagSpiel } from './typen';
import { karte } from './stil';
import type { KachelListe, KachelSpieler } from '@/app/components/StatKacheln';
import StatistikKacheln from '@/app/components/event/StatistikKacheln';
import { OSIRION_KACHELN } from '@/app/components/SpielerStatsUebersicht';

interface Spieler {
  schluessel: string; name: string; team: string[];
  spiele: number; elims: number; schaden: number | null; erlitten: number | null; siege: number; plaetze: number[];
}
type Spalte = 'elims' | 'schaden' | 'erlitten' | 'schnitt' | 'siege' | 'quote';

const zahl = (n: number | null | undefined, stellen = 0) => (n === null || n === undefined || !Number.isFinite(n) ? '–' : n.toLocaleString('en-US', { maximumFractionDigits: stellen, minimumFractionDigits: stellen }));
const schnitt = (s: Spieler) => (s.plaetze.length ? s.plaetze.reduce((a, b) => a + b, 0) / s.plaetze.length : null);
const quote = (s: Spieler) => (s.schaden !== null && s.erlitten ? s.schaden / s.erlitten : null);
/** Wert zum Sortieren; fehlende Werte ans Ende. */
function wert(s: Spieler, sp: Spalte): number {
  const v = sp === 'elims' ? s.elims : sp === 'schaden' ? s.schaden : sp === 'erlitten' ? s.erlitten : sp === 'siege' ? s.siege : sp === 'quote' ? quote(s) : schnitt(s);
  if (v === null) return sp === 'schnitt' ? Infinity : -Infinity;
  return v;
}

export function spielerStats(spiele: CupTagSpiel[], erlitten: Record<string, number>): Spieler[] {
  const je = new Map<string, Spieler>();
  for (const sp of spiele) for (const t of sp.teams) {
    const namen = t.spieler.map((x) => x.name);
    for (const x of t.spieler) {
      const k = x.epicId ?? `n:${x.name.toLowerCase()}`;
      const s = je.get(k) ?? je.set(k, { schluessel: k, name: x.name, team: [], spiele: 0, elims: 0, schaden: null, erlitten: x.epicId && x.epicId in erlitten ? erlitten[x.epicId] : null, siege: 0, plaetze: [] }).get(k)!;
      s.name = x.name || s.name; s.team = namen.filter((n) => n !== x.name);
      s.spiele += 1; s.elims += x.elims;
      if (Number.isFinite(x.schaden)) s.schaden = (s.schaden ?? 0) + (x.schaden as number);
      if (t.platz) s.plaetze.push(t.platz);
      if (t.platz === 1) s.siege += 1;
    }
  }
  return [...je.values()];
}

/*
 * Ohne Abfrage (z. B. nur von Hand eingetragene Spiele): die Werte aus den Spielen selbst, unter den Feldnamen der Cup-Statistik
 * (OSIRION_KACHELN) - plus Durchschnittsplatz und Siege, die es dort nicht gibt.
 */
const EIGENE: KachelListe[] = [
  { feld: 'schnitt', titel: 'Best Avg Placement', nachkomma: 1, kleinBesser: true },
  { feld: 'siege', titel: 'Most Wins' },
];
const mvpVon = (alle: Spieler[]) => [...alle].filter((s) => s.schaden !== null).sort((a, b) => (b.schaden! - a.schaden!) || b.elims - a.elims);

export default function CupStatistik({ spiele, erlitten, quelle, solo }: { spiele: CupTagSpiel[]; erlitten: Record<string, number>; quelle?: string | null; solo: boolean }) {
  const alle = useMemo(() => spielerStats(spiele, erlitten), [spiele, erlitten]);
  const [tabelle, setTabelle] = useState(false);
  /*
   * Die Player Stats wie auf der Statistik eines Cups: aus derselben Abfrage (/api/cup-spieler - alle Kennzahlen aus den Replays, gepflegte Namen,
   * Flaggen). Ohne Abfrage oder wenn sie nicht antwortet: die Werte aus den Spielen (Elims, Schaden, erlittener Schaden, Quote, Platz, Siege).
   */
  const [abfrage, setAbfrage] = useState<{ quelle: string; spieler: KachelSpieler[] } | null>(null);
  useEffect(() => {
    if (!quelle) return;
    let weg = false;
    fetch(quelle, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null))
      .then((j: { spieler?: KachelSpieler[] } | null) => { if (!weg && Array.isArray(j?.spieler) && j.spieler.length) setAbfrage({ quelle, spieler: j.spieler }); })
      .catch(() => undefined);
    return () => { weg = true; };
  }, [quelle]);
  const ausSpielen = useMemo<KachelSpieler[]>(() => alle.map((s) => ({
    epicId: s.schluessel, name: s.name,
    elims: s.elims, damage: s.schaden ?? 0, damageTaken: s.erlitten ?? 0, quote: quote(s) ?? 0, schnitt: schnitt(s) ?? 0, siege: s.siege,
  })), [alle]);
  const kacheln = abfrage && abfrage.quelle === quelle ? abfrage.spieler : ausSpielen;
  const listen = abfrage && abfrage.quelle === quelle ? OSIRION_KACHELN : [...OSIRION_KACHELN, ...EIGENE];
  // MVP: der meiste Schaden ueber den Cup (Gleichstand: mehr Elims) - aus denselben Werten wie die Kacheln.
  const mvp = useMemo(() => [...kacheln].filter((s) => Number(s.damage) > 0)
    .sort((a, b) => Number(b.damage) - Number(a.damage) || Number(b.elims) - Number(a.elims)).slice(0, 3), [kacheln]);
  // Je Spiel der Spieler mit den meisten Elims (bei Gleichstand der bessere Platz).
  const jeSpiel = useMemo(() => [...spiele].sort((a, b) => a.nr - b.nr).map((sp) => {
    const kandidaten = sp.teams.flatMap((t) => t.spieler.map((x) => ({ name: x.name, elims: x.elims, platz: t.platz ?? 999 })));
    const best = kandidaten.sort((a, b) => b.elims - a.elims || a.platz - b.platz)[0] ?? null;
    return { nr: sp.nr, best };
  }), [spiele]);
  const summe = { elims: alle.reduce((a, s) => a + s.elims, 0), schaden: alle.reduce((a, s) => a + (s.schaden ?? 0), 0) };

  if (!alle.length) return <p className="text-sm text-slate-400">No games yet - statistics fill after game 1.</p>;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {([
          [alle.length, 'Players'],
          [spiele.length, 'Games'],
          [zahl(summe.elims), 'Eliminations'],
          [zahl(summe.schaden), 'Damage to players'],
        ] as Array<[string | number, string]>).map(([w, t]) => (
          <div key={t} className="rounded-2xl border border-zinc-800 bg-zinc-950/60 px-3 py-4 text-center">
            <p className="schrift-anzeige text-2xl font-extrabold tabular-nums text-amber-400">{w}</p>
            <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">{t}</p>
          </div>
        ))}
      </div>

      {mvp[0] && (
        <div className={`${karte} border-amber-400/50 bg-gradient-to-br from-amber-400/15 via-zinc-900/85 to-zinc-900/85`}>
          <div className="flex flex-wrap items-center gap-4">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-amber-400 text-2xl" aria-hidden>💥</span>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300">MVP · most damage · +6 months VIP</p>
              <p className="schrift-anzeige truncate text-2xl font-extrabold text-slate-100">{mvp[0].name}</p>
              <p className="text-sm text-slate-300 tabular-nums">
                {zahl(Number(mvp[0].damage))} damage · {Number(mvp[0].elims) || 0} elims{Number(mvp[0].damageTaken) > 0 ? ` · ${zahl(Number(mvp[0].damageTaken))} taken` : ''}
              </p>
            </div>
            {mvp.length > 1 && (
              <ol className="text-xs text-slate-400" start={2}>
                {mvp.slice(1).map((s, i) => <li key={s.epicId} className="tabular-nums">#{i + 2} {s.name} · {zahl(Number(s.damage))}</li>)}
              </ol>
            )}
          </div>
        </div>
      )}

      <StatistikKacheln spieler={kacheln} listen={listen} quelle={abfrage && abfrage.quelle === quelle ? quelle : undefined} />

      <div>
        <h4 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Most elims per game</h4>
        <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
          {jeSpiel.map(({ nr, best }) => (
            <div key={nr} className="min-w-[8rem] shrink-0 rounded-xl border border-zinc-800 bg-zinc-950/60 px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Game {nr}</p>
              <p className="truncate text-sm font-bold text-slate-100">{best?.name ?? '–'}</p>
              <p className="text-xs tabular-nums text-amber-300">{best ? `${best.elims} elims` : ''}{best && best.platz < 999 ? <span className="text-slate-500"> · #{best.platz}</span> : null}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
        <span>All values from the replays of the games.</span>
        <button type="button" onClick={() => setTabelle(!tabelle)} aria-expanded={tabelle} className="font-semibold text-amber-300 hover:underline">
          {tabelle ? 'Hide full table' : 'Full table'}
        </button>
      </div>
      {tabelle && <CupSpielerStats spiele={spiele} erlitten={erlitten} solo={solo} />}
    </div>
  );
}

/** Die ganze Tabelle je Spieler, sortierbar (Reiter "Player stats"). */
export function CupSpielerStats({ spiele, erlitten, solo }: { spiele: CupTagSpiel[]; erlitten: Record<string, number>; solo: boolean }) {
  const alle = useMemo(() => spielerStats(spiele, erlitten), [spiele, erlitten]);
  const [nach, setNach] = useState<Spalte>('schaden');
  const [mehr, setMehr] = useState(false);
  const sortiert = useMemo(() => [...alle].sort((a, b) => {
    const d = nach === 'schnitt' ? wert(a, nach) - wert(b, nach) : wert(b, nach) - wert(a, nach);
    return (Number.isNaN(d) ? 0 : d) || b.elims - a.elims;
  }), [alle, nach]);
  const mvp = useMemo(() => mvpVon(alle).slice(0, 1), [alle]);
  const zeigen = mehr ? sortiert : sortiert.slice(0, 20);
  const kopf = (sp: Spalte, titel: string, extra = '') => (
    <th className={`px-2 py-2 text-right sm:px-3 ${extra}`}>
      <button type="button" onClick={() => setNach(sp)} className={`uppercase tracking-[0.12em] ${nach === sp ? 'text-amber-300' : 'hover:text-slate-300'}`}>{titel}{nach === sp ? ' ↓' : ''}</button>
    </th>
  );
  if (!alle.length) return <p className="text-sm text-slate-400">No games yet - player stats fill after game 1.</p>;
  return (
      <div>
        <div className="overflow-x-auto rounded-xl border border-zinc-800">
          <table className="w-full text-sm">
            <thead className="bg-zinc-950/80 text-[11px] text-slate-500">
              <tr>
                <th className="px-2 py-2 text-left uppercase tracking-[0.12em] sm:px-3">Player</th>
                {kopf('schaden', 'Dmg')}
                {kopf('elims', 'Elims')}
                {kopf('erlitten', 'Taken', 'hidden sm:table-cell')}
                {kopf('quote', 'Ratio', 'hidden md:table-cell')}
                {kopf('schnitt', 'Avg pl.')}
                {kopf('siege', '👑', 'hidden sm:table-cell')}
                <th className="hidden px-3 py-2 text-right uppercase tracking-[0.12em] md:table-cell">Games</th>
              </tr>
            </thead>
            <tbody>
              {zeigen.map((s) => {
                const istMvp = mvp[0]?.schluessel === s.schluessel;
                return (
                  <tr key={s.schluessel} className={`border-t border-zinc-800/80 ${istMvp ? 'bg-amber-400/[0.08]' : 'odd:bg-white/[0.02]'}`}>
                    <td className="max-w-[10rem] px-2 py-2 sm:max-w-none sm:px-3">
                      <span className="block truncate font-semibold text-slate-100">{istMvp && <span aria-label="MVP">💥 </span>}{s.name}</span>
                      {!solo && s.team.length > 0 && <span className="block truncate text-[11px] text-slate-500">with {s.team.join(', ')}</span>}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums text-slate-200 sm:px-3">{zahl(s.schaden)}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-slate-200 sm:px-3">{s.elims}</td>
                    <td className="hidden px-3 py-2 text-right tabular-nums text-slate-400 sm:table-cell">{zahl(s.erlitten)}</td>
                    <td className="hidden px-3 py-2 text-right tabular-nums text-slate-400 md:table-cell">{zahl(quote(s), 2)}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-slate-400 sm:px-3">{zahl(schnitt(s), 1)}</td>
                    <td className="hidden px-3 py-2 text-right tabular-nums text-slate-400 sm:table-cell">{s.siege || ''}</td>
                    <td className="hidden px-3 py-2 text-right tabular-nums text-slate-500 md:table-cell">{s.spiele}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Damage = damage to players, Taken = damage taken, Ratio = damage / taken (both from the replays). Tap a column to sort.
          {sortiert.length > 20 && <button type="button" onClick={() => setMehr(!mehr)} className="ml-2 font-semibold text-amber-300 hover:underline">{mehr ? 'Show top 20' : `Show all ${sortiert.length}`}</button>}
        </p>
      </div>
  );
}
