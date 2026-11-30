'use client';

/*
 * Sortierbare Statistik-Tabelle fuer Event-Seiten (Player Stats, Team Stats): erste Spalte Flagge + Namen untereinander (keine Bilder), danach die
 * Werte. Ein Klick auf eine Spaltenueberschrift sortiert (noch ein Klick: umgekehrt). Fehlende Werte stehen als "–" und immer am Ende.
 */

import { useMemo, useState, type ReactNode } from 'react';
import TeamFlagge from '@/components/TeamFlagge';
import Seitenwahl from './Seitenwahl';
import { passtSuche, type EventSpieler } from './EventBestenliste';

export interface Spalte { id: string; titel: string; kurz?: string; stellen?: number; /** kleiner ist besser (z. B. Durchschnittsplatz) */ kleinerBesser?: boolean; /** auch auf dem Handy zeigen */ mobil?: boolean; hilfe?: string }
export interface StatZeile { schluessel: string; spieler: EventSpieler[]; unter?: ReactNode; werte: Record<string, number | null>; markiert?: boolean }

const zahl = (v: number | null, stellen = 0) => (v === null || !Number.isFinite(v) ? '–' : v.toLocaleString('en-US', { maximumFractionDigits: stellen, minimumFractionDigits: stellen }));

export default function EventTabelle({ zeilen, spalten, start, suche = '', seitenGroesse = 25, namenTitel = 'Player', leer = 'No data yet.' }: {
  zeilen: StatZeile[]; spalten: Spalte[]; start: string; suche?: string; seitenGroesse?: number; namenTitel?: string; leer?: string;
}) {
  const [nach, setNach] = useState(start);
  const [umgekehrt, setUmgekehrt] = useState(false);
  const q = suche.trim().toLowerCase();
  const sp = spalten.find((s) => s.id === nach) ?? spalten[0];
  const sortiert = useMemo(() => {
    const richtung = (sp.kleinerBesser ? 1 : -1) * (umgekehrt ? -1 : 1);
    return zeilen.filter((z) => passtSuche(z.spieler, q)).sort((a, b) => {
      const x = a.werte[sp.id]; const y = b.werte[sp.id];
      if (x === null || x === undefined) return (y === null || y === undefined) ? 0 : 1;
      if (y === null || y === undefined) return -1;
      return (x - y) * richtung;
    });
  }, [zeilen, sp, umgekehrt, q]);
  const schluessel = `${q}|${nach}|${umgekehrt}`;
  const [blatt, setBlatt] = useState({ schluessel, seite: 0 });
  const seite = blatt.schluessel === schluessel ? blatt.seite : 0;
  const setSeite = (n: number) => setBlatt({ schluessel, seite: n });
  const seiten = Math.max(1, Math.ceil(sortiert.length / seitenGroesse));
  const zeigen = sortiert.slice(seite * seitenGroesse, (seite + 1) * seitenGroesse);
  if (!zeilen.length) return <p className="px-4 py-10 text-center text-sm text-slate-500">{leer}</p>;
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-zinc-950/60 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            <tr>
              <th className="w-10 py-2 pl-3 text-left sm:pl-4">#</th>
              <th className="py-2 pl-1 text-left">{namenTitel}</th>
              {spalten.map((s) => (
                <th key={s.id} className={`px-2 py-2 text-right ${s.mobil ? '' : 'hidden sm:table-cell'}`} title={s.hilfe}>
                  <button type="button" onClick={() => { if (nach === s.id) setUmgekehrt(!umgekehrt); else { setNach(s.id); setUmgekehrt(false); } }}
                    className={`uppercase tracking-[0.14em] ${nach === s.id ? 'text-sky-400' : 'hover:text-slate-300'}`}>
                    <span className="sm:hidden">{s.kurz ?? s.titel}</span><span className="hidden sm:inline">{s.titel}</span>{nach === s.id ? (umgekehrt !== Boolean(s.kleinerBesser) ? ' ↑' : ' ↓') : ''}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {zeigen.map((z, i) => (
              <tr key={z.schluessel} className={`border-t border-zinc-800/70 ${z.markiert ? 'bg-sky-500/10 shadow-[inset_3px_0_0_rgb(14_165_233)]' : 'hover:bg-white/[0.03]'}`}>
                <td className="py-2.5 pl-3 text-xs font-bold tabular-nums text-slate-500 sm:pl-4">{seite * seitenGroesse + i + 1}</td>
                <td className="max-w-[11rem] py-2.5 pl-1 sm:max-w-none">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="shrink-0"><TeamFlagge laender={z.spieler.map((s) => s.land ?? undefined)} groesse={22} /></span>
                    <span className="min-w-0">
                      {z.spieler.map((s, k) => <span key={k} className={`block truncate font-semibold ${q && s.name.toLowerCase().includes(q) ? 'text-sky-300' : 'text-slate-100'}`}>{s.name}</span>)}
                      {z.unter && <span className="block truncate text-[11px] text-slate-500">{z.unter}</span>}
                    </span>
                  </span>
                </td>
                {spalten.map((s) => (
                  <td key={s.id} className={`px-2 py-2.5 text-right tabular-nums ${s.mobil ? '' : 'hidden sm:table-cell'} ${nach === s.id ? 'font-bold text-slate-100' : 'text-slate-400'}`}>{zahl(z.werte[s.id] ?? null, s.stellen)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {seiten > 1 && <div className="border-t border-zinc-800 py-3 sm:px-4"><Seitenwahl seite={seite} seiten={seiten} setSeite={setSeite} /></div>}
      {!sortiert.length && <p className="px-4 py-8 text-center text-sm text-slate-500">Nobody called “{suche.trim()}”.</p>}
    </div>
  );
}
