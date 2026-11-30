'use client';

/*
 * Punkte-Editor einer Session (Betreiber, 30.11.2026): Vorgabe ist Epics Standard (65 fuer den Victory Royale, Standard-Platztabelle, 1 je Elim -
 * lib/creatorWertung EPIC_STANDARD). Der Host aendert alles: Punkte je Platz (einzeln oder als Bereich "2-5"), je Elim, optional eine Elim-Grenze je
 * Spiel, die Zahl der Spiele; der Gleichstand bleibt wie bei Epic. Vorlagen: Epic standard, Placement only, Kill race, Custom.
 * Die Vorschau rechnet das Leaderboard sofort aus den schon gelesenen Spielen neu (nur Rechnen, kein Replay wird neu gelesen) - genauso wie die Seite.
 */

import { useMemo, useState } from 'react';
import { VORLAGEN, bereicheAus, platzAusBereichen, bestenliste, vorlageVon, wertungText } from '@/lib/creatorWertung.mjs';
import { knopf, randKnopf } from '../../Teile';

type Bereich = { von: number; bis: number; punkte: number };
interface SpielKurz { nr: number; teams: Array<{ platz: number | null; spieler: Array<{ name: string; elims: number; k?: string | null }> }> }
const zahlFeld = 'w-16 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-center text-sm tabular-nums text-slate-100 focus:border-sky-500 focus:outline-none';

export default function Punkte({ wertung, spieleZahl, spiele, senden }: {
  wertung: { platz: number[]; elim: number; elimMax?: number | null };
  spieleZahl: number;
  spiele: SpielKurz[];
  senden: (felder: Record<string, unknown>) => Promise<boolean>;
}) {
  const [bereiche, setBereiche] = useState<Bereich[]>(() => bereicheAus(wertung.platz) as Bereich[]);
  const [elim, setElim] = useState(String(wertung.elim));
  const [cap, setCap] = useState(wertung.elimMax ? String(wertung.elimMax) : '');
  const [zahl, setZahl] = useState(String(spieleZahl));
  const geprueft = platzAusBereichen(bereiche);
  const jetzt = { platz: geprueft.platz ?? [], elim: Number(elim) || 0, elimMax: cap ? Number(cap) : null };
  const vorlage = vorlageVon(jetzt);
  const nimm = (id: keyof typeof VORLAGEN) => {
    const v = VORLAGEN[id];
    setBereiche(bereicheAus(v.platz) as Bereich[]); setElim(String(v.elim)); setCap(v.elimMax ? String(v.elimMax) : '');
  };
  const setze = (i: number, feld: keyof Bereich, wert: string) => setBereiche(bereiche.map((b, j) => (j === i ? { ...b, [feld]: Number(wert) } : b)));
  // Die Vorschau: dieselbe Rechnung wie das Leaderboard der Seite, aus den schon gelesenen Spielen.
  const platzText = JSON.stringify(jetzt.platz);
  const vorschau = useMemo(() => {
    if (geprueft.fehler || !spiele.length) return [];
    const w = { platz: JSON.parse(platzText) as number[], elim: jetzt.elim, elimMax: jetzt.elimMax };
    const als = spiele.map((sp) => ({ nr: sp.nr, teams: sp.teams.map((t) => ({ platz: t.platz, spieler: t.spieler.map((x) => ({ epicId: x.k ?? null, name: x.name, elims: x.elims })) })) }));
    return (bestenliste(als, w) as unknown as Array<{ rang: number; punkte: number; platzPunkte: number; elimPunkte: number; spieler: Array<{ name: string }> }>).slice(0, 5);
  }, [spiele, geprueft.fehler, jetzt.elim, jetzt.elimMax, platzText]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(Object.entries(VORLAGEN) as Array<[keyof typeof VORLAGEN, { name: string }]>).map(([id, v]) => (
          <button key={id} type="button" onClick={() => nimm(id)} className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${vorlage === id ? 'border-sky-500 bg-sky-500 text-white' : 'border-zinc-700 text-slate-300 hover:border-sky-500/60'}`}>{v.name}</button>
        ))}
        <span className={`rounded-full border px-3 py-1.5 text-xs font-bold ${vorlage === 'eigen' ? 'border-sky-500 bg-sky-500 text-white' : 'border-zinc-800 text-slate-500'}`}>Custom</span>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <p className="text-xs font-semibold text-slate-400">Points per placement</p>
          <div className="mt-2 max-h-72 space-y-1.5 overflow-y-auto pr-1">
            {bereiche.map((b, i) => (
              <div key={i} className="flex items-center gap-1.5 text-sm text-slate-400">
                <span className="w-10 text-xs">Place</span>
                <input aria-label="From place" inputMode="numeric" value={b.von} onChange={(e) => setze(i, 'von', e.target.value)} className={zahlFeld} />
                <span>–</span>
                <input aria-label="To place" inputMode="numeric" value={b.bis} onChange={(e) => setze(i, 'bis', e.target.value)} className={zahlFeld} />
                <span className="ml-1 text-xs">pts</span>
                <input aria-label="Points" inputMode="decimal" value={b.punkte} onChange={(e) => setze(i, 'punkte', e.target.value)} className={zahlFeld} />
                <button type="button" aria-label="Remove row" onClick={() => setBereiche(bereiche.filter((_, j) => j !== i))} className="px-1 text-slate-500 hover:text-rose-400">×</button>
              </div>
            ))}
          </div>
          <button type="button" onClick={() => { const bis = Math.max(0, ...bereiche.map((b) => b.bis)); setBereiche([...bereiche, { von: bis + 1, bis: bis + 1, punkte: 0 }]); }} className="mt-2 text-xs font-semibold text-sky-400 hover:underline">+ Add row</button>
          <div className="mt-4 flex flex-wrap items-end gap-4 text-xs text-slate-400">
            <label>Points per elim<input inputMode="decimal" value={elim} onChange={(e) => setElim(e.target.value)} className={`${zahlFeld} mt-1 block`} /></label>
            <label>Elim cap per game<input inputMode="numeric" value={cap} onChange={(e) => setCap(e.target.value)} placeholder="none" className={`${zahlFeld} mt-1 block`} /></label>
            <label>Games<input inputMode="numeric" value={zahl} onChange={(e) => setZahl(e.target.value)} className={`${zahlFeld} mt-1 block`} /></label>
          </div>
          <p className={`mt-3 text-xs ${geprueft.fehler ? 'text-rose-300' : 'text-slate-500'}`}>{geprueft.fehler ?? wertungText(jetzt)}</p>
          <p className="mt-1 text-xs text-slate-500">Ties stay Epic&apos;s: wins, then elims per game, then average placement.</p>
        </div>
        <div>
          <p className="text-xs font-semibold text-slate-400">Leaderboard with this scoring{spiele.length ? ` (${spiele.length} games already read - recalculated instantly)` : ''}</p>
          {vorschau.length ? (
            <ol className="mt-2 divide-y divide-zinc-800 rounded-xl border border-zinc-800 text-sm">
              {vorschau.map((z) => (
                <li key={`${z.rang}-${z.spieler[0]?.name}`} className="flex items-center gap-2 px-3 py-2">
                  <span className="w-6 font-black tabular-nums text-slate-400">{z.rang}</span>
                  <span className="min-w-0 flex-1 truncate font-semibold text-slate-100">{z.spieler.map((x) => x.name).join(' · ')}</span>
                  <span className="text-[11px] tabular-nums text-slate-500">{z.platzPunkte} + {z.elimPunkte}</span>
                  <span className="w-12 text-right font-extrabold tabular-nums text-sky-300">{z.punkte}</span>
                </li>
              ))}
            </ol>
          ) : <p className="mt-2 rounded-xl border border-zinc-800 px-3 py-6 text-center text-xs text-slate-500">{geprueft.fehler ? 'Fix the scoring to see the preview.' : 'No games yet - the preview appears after game 1.'}</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="button" disabled={Boolean(geprueft.fehler)} className={knopf} onClick={() => void senden({ bereiche, elim: Number(elim), elimMax: cap ? Number(cap) : null, spieleZahl: Number(zahl) })}>Save scoring</button>
        <button type="button" className={randKnopf} onClick={() => { setBereiche(bereicheAus(wertung.platz) as Bereich[]); setElim(String(wertung.elim)); setCap(wertung.elimMax ? String(wertung.elimMax) : ''); setZahl(String(spieleZahl)); }}>Reset</button>
      </div>
    </div>
  );
}
