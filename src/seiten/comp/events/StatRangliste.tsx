import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { zahl } from './gemeinsam';
import type { LbSpieler } from './Bestenliste';
import { Hochkant } from './teile';
import { type RangSeite, type Zeile, rangSeite } from './spielerDaten';
import { Flagge, type Kennzahl, KENNZAHLEN, MEDAILLE, Schimmer, landVon, nameVon, wertVon, zeige } from './StatKacheln';

/*
 * Eine Kennzahl der Player stats in voller Laenge - wie main (app/components/StatVollansicht, nach Osirions "Cumulative Leaderboard"): als Ansicht
 * im Reiter, kein Fenster daruebergelegt. Oben der Weg zurueck und die anderen Kennzahlen zum Umschalten, links die Rangliste ueber ALLE Spieler des
 * Spieltags (seitenweise von /api/cup-spieler?kennzahl=..., Suche auf dem Server), rechts alle Werte des gewaehlten Spielers.
 * Eine Seite rechnet der Server 3-18 s - waehrend des Wartens bleibt die alte Seite gedimmt stehen.
 */

/** Was neben der Kennzahl steht - was zu ihr gehoert (wie auf main). */
const DAZU: Record<string, string[]> = {
  quote: ['damage', 'damageTaken'], damage: ['quote', 'hits'], elims: ['knocks', 'elimsJeMatch'], clutch: ['elims', 'quote'],
  timeInStorm: ['timeAlive', 'spiele'], timeAlive: ['timeInStorm', 'spiele'], distanz: ['timeAlive', 'spiele'], hits: ['headshots', 'damage'],
  matsFarmed: ['builds', 'spiele'], builds: ['matsFarmed', 'spiele'], knocks: ['elims', 'kd'], elimsJeMatch: ['elims', 'spiele'], kd: ['elims', 'tode'],
  headshots: ['hits', 'damage'], reboots: ['timeAlive', 'spiele'], damageTaken: ['damage', 'quote'], assists: ['elims', 'damage'],
};
const NEBEN: Record<string, Kennzahl> = { spiele: { feld: 'spiele', titel: 'Games' }, tode: { feld: 'tode', titel: 'Deaths' } };

export default function StatRangliste({ eventId, windowId, k, stand, auswahl, spielerInfo, zurueck, wechseln }: {
  eventId: string; windowId: string; k: Kennzahl; stand: string; auswahl: Kennzahl[]; spielerInfo: Map<string, LbSpieler>;
  zurueck: () => void; wechseln: (k: Kennzahl) => void;
}) {
  const [seite, setSeite] = useState(1);
  const [suche, setSuche] = useState('');
  const [frage, setFrage] = useState('');
  const [daten, setDaten] = useState<RangSeite | null>(null);
  const [laedt, setLaedt] = useState(true);
  const [fehler, setFehler] = useState(false);
  const [nochmal, setNochmal] = useState(0);
  const [gewaehlt, setGewaehlt] = useState<Zeile | null>(null);
  const oben = useRef<HTMLDivElement>(null);

  const kennung = useMemo(() => new Map([...KENNZAHLEN, ...Object.values(NEBEN)].map((x) => [x.feld, x])), []);
  const dazu = (DAZU[k.feld] ?? ['elims', 'spiele']).map((f) => kennung.get(f)).filter((x): x is Kennzahl => !!x);

  // (eine neue Kennzahl baut die Ansicht neu auf - key im Aufrufer)
  useEffect(() => { oben.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, []);
  // die Suche erst nach einer kurzen Pause schicken
  useEffect(() => { const u = setTimeout(() => { setFrage(suche.trim()); setSeite(1); }, 350); return () => clearTimeout(u); }, [suche]);
  useEffect(() => {
    let weg = false;
    setLaedt(true); setFehler(false);
    rangSeite(eventId, windowId, k.feld, seite, frage, stand).then((s) => {
      if (weg) return;
      setLaedt(false);
      if (!s) { setFehler(true); return; }
      setDaten(s);
      setGewaehlt((alt) => s.zeilen.find((z) => z.epicId === alt?.epicId) ?? s.zeilen[0] ?? null);
    });
    return () => { weg = true; };
  }, [eventId, windowId, k.feld, seite, frage, stand, nochmal]);
  // mit Escape zurueck
  useEffect(() => {
    const taste = (e: KeyboardEvent) => { if (e.key === 'Escape') zurueck(); };
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  }, [zurueck]);

  const g = gewaehlt;
  const gInfo = g ? spielerInfo.get(g.epicId) : undefined;
  const gWerte = g ? [NEBEN.spiele, ...KENNZAHLEN].filter((x) => g[x.feld === 'elims' ? 'kills' : x.feld] != null && Number.isFinite(wertVon(g, x.feld))) : [];

  return (
    <div ref={oben} className="scroll-mt-28 space-y-4">
      {/* ------------------------------------------------ Kopf: zurueck, Titel, Anzahl, andere Kennzahlen */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <button type="button" onClick={zurueck} className="knopf !px-3.5"><span aria-hidden>←</span> Back to the overview</button>
        <div className="flex min-w-0 items-center gap-3">
          <span className="h-7 w-1 shrink-0 rounded-full bg-akz shadow-[0_0_14px_rgb(var(--akz)/0.8)]" />
          <div className="min-w-0">
            <p className="ueber !text-[10px] !tracking-[0.28em]">Leaderboard</p>
            <h2 className="titel truncate text-[34px]">{k.titel}</h2>
          </div>
        </div>
        {daten && <span className="zahl text-sm text-white/45 sm:ml-auto"><span className="font-semibold text-white/80">{zahl(daten.gesamt)}</span> players with a value</span>}
      </div>
      <div className="ohne-leiste -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
        {auswahl.map((x) => <button key={x.feld} type="button" onClick={() => wechseln(x)} className={`chip ${x.feld === k.feld ? 'chip-an' : ''}`}>{x.titel}</button>)}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* ------------------------------------------------ Rangliste */}
        <div className="min-w-0 overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.015] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
          <div className="flex items-center gap-3 border-b border-white/[0.06] p-3">
            <input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Search a player…" className="eingabe w-full !py-2 sm:max-w-xs" />
            {laedt && <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-white/15 border-t-akz" aria-label="Loading" />}
            {daten && frage && <span className="zahl hidden shrink-0 text-xs text-white/40 sm:inline">{zahl(daten.gefunden)} found</span>}
          </div>
          <div className="relative">
            <table className="w-full table-fixed border-separate border-spacing-0 text-[13px]">
              <thead>
                <tr className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">
                  <th className="w-12 py-2.5 pl-3 text-left sm:w-14 sm:pl-4">#</th>
                  <th className="py-2.5 pr-2 text-left">Player</th>
                  <th className="w-[88px] px-2 py-2.5 text-right text-akz sm:w-28">{k.titel}</th>
                  {dazu.map((x) => <th key={x.feld} className="hidden w-28 px-2 py-2.5 text-right md:table-cell">{x.titel}</th>)}
                  <th className="w-16 py-2.5 pl-2 pr-3 text-right sm:w-24 sm:pr-4">Place</th>
                </tr>
              </thead>
              <tbody className={`transition ${laedt && daten ? 'opacity-45' : ''}`}>
                {(daten?.zeilen ?? []).map((z) => {
                  const info = spielerInfo.get(z.epicId);
                  const an = g?.epicId === z.epicId;
                  const rang = z.statRang ?? 0;
                  return (
                    <tr key={z.epicId} onClick={() => setGewaehlt(z)} tabIndex={0} aria-selected={an}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setGewaehlt(z); } }}
                      className={`cursor-pointer transition ${an ? 'bg-akz/[0.11]' : 'hover:bg-white/[0.035]'}`}>
                      <td className={`relative border-t border-white/[0.05] py-2 pl-3 sm:pl-4 ${an ? 'shadow-[inset_3px_0_0_rgb(var(--akz))]' : ''}`}>
                        <span className="titel zahl text-[19px] leading-none" style={{ color: MEDAILLE[rang - 1] ?? 'rgba(255,255,255,0.5)' }}>{zahl(rang)}</span>
                      </td>
                      <td className="border-t border-white/[0.05] py-2 pr-2">
                        <span className="flex min-w-0 items-center gap-2">
                          <Flagge land={landVon(z, info)} gross />
                          <span className="min-w-0">
                            <span className="block truncate font-semibold text-white">{nameVon(z, info)}</span>
                            {!!z.partner?.length && <span className="block truncate text-[11px] text-white/35">w/ {z.partner.join(', ')}</span>}
                          </span>
                        </span>
                      </td>
                      <td className="zahl border-t border-white/[0.05] px-2 py-2 text-right font-bold text-white">{zeige(k, wertVon(z, k.feld))}</td>
                      {dazu.map((x) => <td key={x.feld} className="zahl hidden border-t border-white/[0.05] px-2 py-2 text-right text-white/60 md:table-cell">{zeige(x, wertVon(z, x.feld))}</td>)}
                      <td className="zahl border-t border-white/[0.05] py-2 pl-2 pr-3 text-right text-white/60 sm:pr-4">{typeof z.platz === 'number' ? `#${zahl(z.platz)}` : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!daten && laedt && (
              <div className="relative overflow-hidden">
                {[...Array(12)].map((_, i) => <div key={i} className="flex h-[49px] items-center gap-3 border-t border-white/[0.05] px-4"><span className="h-4 w-6 rounded bg-white/[0.06]" /><span className="h-3 rounded bg-white/[0.05]" style={{ width: `${40 - ((i * 13) % 22)}%` }} /><span className="ml-auto h-3 w-14 rounded bg-white/[0.06]" /></div>)}
                <Schimmer />
                <p className="absolute inset-x-0 top-6 text-center text-xs text-white/45">Ranking every player of this match day – this can take a few seconds…</p>
              </div>
            )}
            {!laedt && !fehler && !daten?.zeilen.length && <p className="px-4 py-10 text-center text-sm text-white/45">No player found.</p>}
            {fehler && (
              <p className="px-4 py-10 text-center text-sm text-white/50">
                The server didn't answer (maybe it's restarting).{' '}
                <button type="button" onClick={() => setNochmal((n) => n + 1)} className="font-semibold text-akz hover:underline">Try again</button>
              </p>
            )}
          </div>
          {daten && daten.seiten > 1 && (
            <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] p-3">
              <button type="button" disabled={seite <= 1 || laedt} onClick={() => setSeite((n) => Math.max(1, n - 1))} className="knopf !px-3"><span aria-hidden>←</span><span className="hidden sm:inline">Previous</span></button>
              <span className="zahl text-xs text-white/50">Page <span className="font-semibold text-white">{zahl(daten.seite)}</span> of {zahl(daten.seiten)}</span>
              <button type="button" disabled={seite >= daten.seiten || laedt} onClick={() => setSeite((n) => n + 1)} className="knopf !px-3"><span className="hidden sm:inline">Next</span><span aria-hidden>→</span></button>
            </div>
          )}
        </div>

        {/* ------------------------------------------------ der gewaehlte Spieler mit allen Werten */}
        <aside className="relative h-fit overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.02] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] lg:sticky lg:top-[112px]">
          <span aria-hidden className="pointer-events-none absolute -top-20 left-1/2 h-40 w-[90%] -translate-x-1/2 rounded-full bg-akz/[0.14] blur-3xl" />
          <AnimatePresence mode="wait">
            {g ? (
              <motion.div key={g.epicId} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="relative p-5">
                <div className="flex items-center gap-3">
                  {gInfo?.img && <Hochkant p={gInfo} mass="h-16 w-12" rund="rounded-lg" />}
                  <div className="min-w-0">
                    <p className="ueber !text-[10px]">Rank in {k.titel}</p>
                    <p className="titel zahl text-5xl" style={{ color: MEDAILLE[(g.statRang ?? 0) - 1] }}>#{zahl(g.statRang)}<span className="ml-1.5 text-xl text-white/35">/ {zahl(daten?.gesamt)}</span></p>
                  </div>
                </div>
                <Link to={`/competitive/player/${g.epicId}`} className="mt-3 flex items-center gap-2 border-y border-white/[0.07] py-2.5 text-[15px] font-bold text-white transition hover:text-akz">
                  <Flagge land={landVon(g, gInfo)} gross /><span className="truncate">{nameVon(g, gInfo)}</span><span aria-hidden className="ml-auto text-white/40">→</span>
                </Link>
                {!!g.partner?.length && <p className="mt-2 truncate text-xs text-white/45">with {g.partner.join(', ')}</p>}
                <dl className="mt-3 space-y-px text-[13px]">
                  {gWerte.map((x) => (
                    <div key={x.feld} className={`flex items-center justify-between gap-3 rounded-md px-2 py-[5px] ${x.feld === k.feld ? 'bg-akz/[0.12] ring-1 ring-inset ring-akz/40' : 'odd:bg-white/[0.025]'}`}>
                      <dt className={x.feld === k.feld ? 'font-semibold text-akz' : 'text-white/55'}>{x.titel}</dt>
                      <dd className="zahl font-semibold text-white">{zeige(x, wertVon(g, x.feld))}</dd>
                    </div>
                  ))}
                  {typeof g.platz === 'number' && (
                    <div className="flex items-center justify-between gap-3 rounded-md px-2 py-[5px]"><dt className="text-white/55">Placement</dt><dd className="zahl font-semibold text-white">#{zahl(g.platz)}</dd></div>
                  )}
                </dl>
              </motion.div>
            ) : (
              <p className="relative px-5 py-10 text-center text-sm text-white/45">{laedt ? 'Loading…' : 'No player found.'}</p>
            )}
          </AnimatePresence>
        </aside>
      </div>
    </div>
  );
}
