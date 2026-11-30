'use client';

/*
 * "My Stats" einer Session (Betreiber, 30.11.2026): was ein angemeldeter Spieler ueber sich selbst sieht - Rang und Punkte, je Spiel Platz, Elims,
 * Schaden und Punkte (mit Link ins Match), das beste Spiel und sein Rang in jeder Statistik-Kachel. Fuer jeden Spieler einer Session, der in einem
 * gelesenen oder eingetragenen Spiel vorkommt; der Demo-Spielermodus (DemoLeiste) nutzt dieselbe Ansicht.
 *
 * Dazu DemoLeiste: auf Demo-Sessions "Try it as a player" (angemeldet), "Sign in to try it as a player" (abgemeldet), waehrend des Modus der Chip
 * "Demo player mode · Leave demo".
 */

import Link from 'next/link';
import { EVENT_KACHELN, type EventStatSpieler } from '@/app/components/event/EventStatistik';
import { Rang } from '@/app/components/event/EventBestenliste';

export interface MeineZeile {
  rang: number; punkte: number; platzPunkte: number; elimPunkte: number; elims: number; siege: number; schnittPlatz: number | null;
  spieler: Array<{ epicId: string | null; name: string }>;
  spiele: Array<{ nr: number; platz: number | null; elims: number; punkte: number }>;
}

const zahl = (v: number | null | undefined, stellen = 0) => (v === null || v === undefined || !Number.isFinite(v) ? '–' : v.toLocaleString('en-US', { maximumFractionDigits: stellen, minimumFractionDigits: stellen }));
const box = 'rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-3';

export function MeineWerte({ zeile, gesamt, ich, statSpieler, schadenJeSpiel, spieleZahl, oeffne, demo }: {
  zeile: MeineZeile;
  /** Wie viele Teams/Spieler im Leaderboard stehen. */
  gesamt: number;
  /** Der eigene Schluessel (Statistik-Kacheln). */
  ich: string;
  statSpieler: EventStatSpieler[];
  /** Schaden je Spiel (nr -> Schaden) - nur, wo das Replay ihn hat. */
  schadenJeSpiel: Record<number, number | null>;
  spieleZahl: number;
  oeffne: (nr: number) => void;
  demo: boolean;
}) {
  const bestes = [...zeile.spiele].sort((a, b) => b.punkte - a.punkte || (a.platz ?? 999) - (b.platz ?? 999))[0];
  // Rang in jeder Kachel - dieselbe Sortierung wie die Kacheln (groesser besser, beim Durchschnittsplatz kleiner).
  const wert = (s: EventStatSpieler, feld: string): number | null => {
    if (feld === 'quote') return s.schaden && s.genommen ? s.schaden / s.genommen : null;
    const v = (s as unknown as Record<string, number | null | undefined>)[feld];
    return v === undefined || v === null || !Number.isFinite(v) || v <= 0 ? null : v;
  };
  const kacheln = EVENT_KACHELN.map((k) => {
    const mit = statSpieler.filter((s) => wert(s, k.feld) !== null)
      .sort((a, b) => (k.kleinBesser ? wert(a, k.feld)! - wert(b, k.feld)! : wert(b, k.feld)! - wert(a, k.feld)!));
    const i = mit.findIndex((s) => s.schluessel === ich);
    return { k, rang: i >= 0 ? i + 1 : null, von: mit.length, wert: i >= 0 ? wert(mit[i], k.feld) : null };
  }).filter((x) => x.von > 0);
  const zeit = (sek: number) => `${Math.floor(sek / 60)}m ${Math.round(sek % 60)}s`;
  const format = (feld: string, v: number | null, nachkomma?: number, art?: string) => (v === null ? '–' : art === 'zeit' ? zeit(v) : art === 'km' ? `${zahl(v / 1000, 1)} km` : zahl(v, nachkomma));
  return (
    <div className="space-y-5 py-4 sm:px-4">
      <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-sky-500/40 bg-sky-500/[0.08] px-5 py-4">
        <Rang rang={zeile.rang} />
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-sky-300">{demo ? 'You (demo) · playing as' : 'You'}</p>
          <p className="truncate text-xl font-extrabold text-slate-100">{zeile.spieler.map((s) => s.name).join(' · ')}</p>
          <p className="text-xs text-slate-400">#{zeile.rang} of {gesamt} · {zeile.spiele.length} of {spieleZahl} games played</p>
        </div>
        <dl className="grid grid-cols-4 gap-3 text-center">
          {([['Points', zahl(zeile.punkte)], ['Wins', zeile.siege], ['Elims', zeile.elims], ['Avg place', zahl(zeile.schnittPlatz, 1)]] as Array<[string, string | number]>).map(([t, w]) => (
            <div key={t}><dt className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">{t}</dt><dd className="text-lg font-extrabold tabular-nums text-slate-100">{w}</dd></div>
          ))}
        </dl>
      </div>

      <div>
        <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Your games</h3>
        <div className="mt-2 overflow-hidden rounded-xl border border-zinc-800">
          <table className="w-full text-sm">
            <thead className="bg-zinc-950/60 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
              <tr><th className="py-2 pl-3 text-left">Game</th><th className="px-2 py-2 text-left">Place</th><th className="px-2 py-2 text-right">Elims</th><th className="hidden px-2 py-2 text-right sm:table-cell">Damage</th><th className="px-2 py-2 text-right">Points</th><th className="py-2 pr-3 text-right" /></tr>
            </thead>
            <tbody>
              {[...zeile.spiele].sort((a, b) => a.nr - b.nr).map((g) => (
                <tr key={g.nr} className={`border-t border-zinc-800/70 ${bestes && g.nr === bestes.nr ? 'bg-amber-400/[0.06]' : ''}`}>
                  <td className="py-2 pl-3 font-bold text-slate-200">Game {g.nr}{bestes && g.nr === bestes.nr && <span className="ml-2 rounded bg-amber-400/15 px-1.5 text-[10px] font-bold uppercase text-amber-300">Best game</span>}</td>
                  <td className="px-2 py-2"><Rang rang={g.platz} /></td>
                  <td className="px-2 py-2 text-right tabular-nums text-slate-300">{g.elims}</td>
                  <td className="hidden px-2 py-2 text-right tabular-nums text-slate-400 sm:table-cell">{zahl(schadenJeSpiel[g.nr] ?? null)}</td>
                  <td className="px-2 py-2 text-right font-extrabold tabular-nums text-sky-300">{g.punkte}</td>
                  <td className="py-2 pr-3 text-right"><button type="button" onClick={() => oeffne(g.nr)} className="text-xs font-bold text-sky-400 hover:underline">Match →</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-500">{zahl(zeile.platzPunkte)} placement points + {zahl(zeile.elimPunkte)} elim points.</p>
      </div>

      {kacheln.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Your rank in each stat</h3>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {kacheln.map(({ k, rang, von, wert: w }) => (
              <div key={k.feld} className={box}>
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">{k.titel}</p>
                <p className="mt-1 text-lg font-extrabold tabular-nums text-slate-100">{rang ? `#${rang}` : '–'} <span className="text-xs font-semibold text-slate-500">of {von}</span></p>
                <p className="text-xs tabular-nums text-slate-400">{format(k.feld, w, k.nachkomma, k.format)}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export interface DemoStand { moeglich: boolean; aktiv: boolean; als: { name: string; rang: number | null } | null; auswahl: Array<{ k: string; name: string; rang: number }>; landung: boolean }

/** Banner "Try it as a player" (nur Demo-Sessions) und der Chip waehrend des Modus. */
export function DemoLeiste({ demo, angemeldet, pfad, laeuft, starten, beenden }: {
  demo: DemoStand; angemeldet: boolean; pfad: string; laeuft: boolean;
  starten: (als?: string) => void; beenden: () => void;
}) {
  if (!demo.moeglich) return null;
  if (demo.aktiv) {
    // Oben in der Seite immer; ab Tablet zusaetzlich unten links am Rand (auf dem Handy wuerde er die Karte verdecken).
    const chip = (extra: string) => (
      <div className={`items-center gap-2 rounded-full border border-amber-400/60 bg-zinc-950/95 px-4 py-2 text-xs font-bold text-amber-200 shadow-xl backdrop-blur ${extra}`}>
        <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" aria-hidden />
        <span className="min-w-0 truncate">Demo player mode{demo.als ? ` · as ${demo.als.name}` : ''}</span>
        <button type="button" disabled={laeuft} onClick={beenden} className="ml-1 shrink-0 rounded-full bg-amber-400 px-3 py-1 text-zinc-950 hover:bg-amber-300">Leave demo</button>
      </div>
    );
    return <>{chip('flex w-fit max-w-full')}{chip('fixed bottom-4 left-4 z-50 hidden max-w-[22rem] sm:flex')}</>;
  }
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-400/40 bg-amber-400/[0.08] px-5 py-4">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-amber-200">Try it as a player</p>
        <p className="text-xs text-amber-100/70">See this demo session as a signed-up, selected player: your row, your stats, your drop spot. Only you see it, nothing counts, and you can leave any time.</p>
      </div>
      {!angemeldet ? (
        <Link href={`/sign-in?weiter=${pfad}`} prefetch={false} className="rounded-full bg-amber-400 px-4 py-2 text-sm font-bold text-zinc-950 hover:bg-amber-300">Sign in to try it as a player</Link>
      ) : demo.auswahl.length ? (
        <div className="flex flex-wrap gap-2">
          {demo.auswahl.map((a) => (
            <button key={a.k} type="button" disabled={laeuft} onClick={() => starten(a.k)} className="rounded-full border border-amber-400/60 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-400 hover:text-zinc-950">
              Play as {a.name} (#{a.rang})
            </button>
          ))}
        </div>
      ) : (
        <button type="button" disabled={laeuft} onClick={() => starten()} className="rounded-full bg-amber-400 px-4 py-2 text-sm font-bold text-zinc-950 hover:bg-amber-300">Try it as a player</button>
      )}
    </div>
  );
}
