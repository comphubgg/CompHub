'use client';

import { useMemo, useState } from 'react';
import { DOLLAR, ORDINAL, type Top3 } from '@/lib/saisonZeitleisteTypen';

/*
 * Die Saison als Zeitleiste: Monatsachse Januar bis Dezember, je Top-3-Platzierung ein Punkt (Gold, Silber, Bronze; Majors/LANs groesser mit
 * Platz-Ziffer). Antippen/Ueberfahren zeigt Event, Platz, Preisgeld und Tag in der Zeile darunter (feste Hoehe - nichts springt). Dieselben
 * Angaben stehen aufklappbar als Liste nach Monaten (Bildschirmleser, Tastatur, wer lieber liest).
 *
 * Reines HTML/CSS ohne Diagramm-Bibliothek; die Lage der Punkte rechnet die Komponente selbst (auf dem Server und im Browser gleich).
 * Daten: lib/saisonZeitleiste.ts. Wiederverwendbar - braucht nur die Platzierungen, das Jahr und den Datenstand.
 */

const MONATE = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FARBE: Record<1 | 2 | 3, string> = { 1: '#fcd34d', 2: '#cbd5e1', 3: '#e0a174' };
const NAME: Record<1 | 2 | 3, string> = { 1: 'Gold', 2: 'Silver', 3: 'Bronze' };
/** Abstand in Prozent der Breite, unter dem zwei Punkte uebereinander gestapelt werden (passt fuer 360 px Breite). */
const LUECKE = 4.4;
const STUFE = 17;
const KOPF = 10;

/** "21 Aug" - von Hand, damit Server und Browser gleich schreiben (Intl kuerzt September je nach Umgebung zu "Sept"). */
const tagFormat = { format: (d: Date) => `${d.getUTCDate()} ${MONATE[d.getUTCMonth()]}` };

function beschreibung(t: Top3): string {
  return [`${ORDINAL(t.platz)}`, t.titel, t.lan ? 'LAN' : null, t.preis > 0 ? `${DOLLAR(t.preis)}${t.wer.length > 1 ? ' each' : ''}` : null, tagFormat.format(new Date(t.datum)), t.wer.length ? t.wer.join(' & ') : null]
    .filter(Boolean).join(' · ');
}

/** Die beste Platzierung: Major/LAN vor Cup (ein 2. bei den Globals zaehlt mehr als ein Cup-Sieg), dann der Platz, dann das Preisgeld. */
export function bestePlatzierung(l: Top3[]): Top3 | null {
  return [...l].sort((a, b) => Number(b.gross) - Number(a.gross) || a.platz - b.platz || b.preis - a.preis || a.datum - b.datum)[0] ?? null;
}

export function zusammenfassung(l: Top3[]): string {
  if (!l.length) return '';
  const siege = l.filter((t) => t.platz === 1).length;
  const b = bestePlatzierung(l)!;
  return [`${l.length} top-3 finish${l.length === 1 ? '' : 'es'}`, siege ? `${siege} win${siege === 1 ? '' : 's'}` : null, `best: ${ORDINAL(b.platz)} ${b.titel}`]
    .filter(Boolean).join(' · ');
}

export default function SaisonZeitleiste({ top3, jahr, stand }: { top3: Top3[]; jahr: number; stand: number }) {
  const start = Date.UTC(jahr, 0, 1);
  const laenge = Date.UTC(jahr + 1, 0, 1) - start;
  const lage = (ms: number) => Math.min(99.2, Math.max(0.8, ((ms - start) / laenge) * 100));

  // Punkte setzen: erst die Majors/LANs (sie bleiben unten auf der Achse), dann die Cups - bei zu wenig Abstand eine Stufe hoeher.
  const { punkte, stufen } = useMemo(() => {
    const reihen: number[][] = [];
    const geordnet = [...top3].sort((a, b) => Number(b.gross) - Number(a.gross) || a.datum - b.datum);
    const p = geordnet.map((t) => {
      const x = lage(t.datum);
      let s = 0;
      while ((reihen[s] ?? []).some((y) => Math.abs(y - x) < LUECKE)) s += 1;
      (reihen[s] ??= []).push(x);
      return { t, x, s };
    });
    return { punkte: p, stufen: Math.max(1, reihen.length) };
    // lage haengt nur an jahr
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [top3, jahr]);

  const beste = bestePlatzierung(top3);
  const [aktiv, setAktiv] = useState<string | null>(beste?.key ?? null);
  const gewaehlt = top3.find((t) => t.key === aktiv) ?? null;
  const zukunft = stand < Date.UTC(jahr + 1, 0, 1) ? lage(stand) : 100;
  const hoehe = KOPF + stufen * STUFE + 6;
  const jeMonat = MONATE.map((m, i) => ({ m, l: top3.filter((t) => new Date(t.datum).getUTCMonth() === i).sort((a, b) => a.datum - b.datum) })).filter((x) => x.l.length);

  return (
    <div>
      <div className="relative">
        <div className="relative rounded-xl border border-sky-400/15 bg-slate-950/40" style={{ height: hoehe }}>
          {/* Monatsgitter */}
          {MONATE.map((m, i) => (
            <span key={m} className="absolute inset-y-0 border-l border-sky-300/10" style={{ left: `${(Date.UTC(jahr, i, 1) - start) / laenge * 100}%` }} />
          ))}
          {/* Was noch kommt, blasser */}
          {zukunft < 100 && <span className="absolute inset-y-0 right-0 rounded-r-xl bg-[repeating-linear-gradient(135deg,rgba(148,163,184,.06)_0_6px,transparent_6px_12px)]" style={{ left: `${zukunft}%` }} />}
          <span className="absolute inset-x-0 bottom-[11px] border-t border-sky-300/20" />
          {punkte.map(({ t, x, s }) => {
            const g = t.gross ? 18 : 10;
            const an = t.key === aktiv;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setAktiv(t.key)}
                onMouseEnter={() => setAktiv(t.key)}
                onFocus={() => setAktiv(t.key)}
                aria-label={beschreibung(t)}
                aria-pressed={an}
                className={`absolute grid place-items-center rounded-full font-black leading-none text-slate-950 outline-none motion-safe:transition-transform hover:scale-125 focus-visible:ring-2 focus-visible:ring-sky-300 ${an ? 'z-10 scale-125 ring-2 ring-white/80' : ''}`}
                style={{
                  left: `${x}%`, bottom: 11 + s * STUFE, width: g, height: g, marginLeft: -g / 2, marginBottom: -g / 2,
                  background: FARBE[t.platz], fontSize: 10,
                  boxShadow: t.gross ? `0 0 0 2px rgba(2,6,23,.9), 0 0 12px ${FARBE[t.platz]}66` : '0 0 0 2px rgba(2,6,23,.9)',
                }}
              >
                {t.gross ? t.platz : null}
              </button>
            );
          })}
        </div>
        {/* Monatsnamen */}
        <div className="relative mt-1.5 h-4 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">
          {MONATE.map((m, i) => {
            const mitte = (Date.UTC(jahr, i, 15) - start) / laenge * 100;
            return <span key={m} className="absolute -translate-x-1/2" style={{ left: `${mitte}%` }}><span className="sm:hidden">{m[0]}</span><span className="hidden sm:inline">{m}</span></span>;
          })}
        </div>
      </div>

      {/* Angaben zum gewaehlten Punkt - feste Hoehe */}
      <p className="mt-2 flex min-h-[2.75rem] sm:min-h-[1.5rem] items-start gap-2 text-sm leading-snug text-slate-200" aria-live="polite">
        {gewaehlt ? (
          <>
            <span className="mt-1 inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: FARBE[gewaehlt.platz] }} aria-hidden />
            <span>
              <span className="font-bold" style={{ color: FARBE[gewaehlt.platz] }}>{ORDINAL(gewaehlt.platz)}</span>{' '}
              <span className="font-semibold">{gewaehlt.titel}</span>
              <span className="text-slate-400">{[gewaehlt.lan ? 'LAN' : null, gewaehlt.preis > 0 ? `${DOLLAR(gewaehlt.preis)}${gewaehlt.wer.length > 1 ? ' each' : ''}` : null, tagFormat.format(new Date(gewaehlt.datum)), gewaehlt.wer.length ? gewaehlt.wer.join(' & ') : null].filter(Boolean).map((x) => ` · ${x}`).join('')}</span>
            </span>
          </>
        ) : <span className="text-slate-500">Tap a marker for details.</span>}
      </p>

      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
        <span className="font-semibold text-slate-300">{zusammenfassung(top3)}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] uppercase tracking-[0.12em] text-slate-500">
        {([1, 2, 3] as const).map((p) => (
          <span key={p} className="flex items-center gap-1.5"><span className="inline-block h-2 w-2 rounded-full" style={{ background: FARBE[p] }} />{ORDINAL(p)}</span>
        ))}
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-full border border-slate-400/60" />Major / LAN</span>
      </div>

      <details className="group mt-3">
        <summary className="cursor-pointer list-none text-xs font-semibold text-sky-300 hover:text-sky-200 [&::-webkit-details-marker]:hidden">
          <span className="motion-safe:transition-transform group-open:rotate-90 inline-block">›</span> All {top3.length} top-3 finishes by month
        </summary>
        <ol className="mt-2 space-y-2 text-sm">
          {jeMonat.map(({ m, l }) => (
            <li key={m}>
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">{m} {jahr}</p>
              <ul className="mt-1 space-y-0.5">
                {l.map((t) => (
                  <li key={t.key} className="flex gap-2 text-slate-300">
                    <span className="mt-1.5 inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: FARBE[t.platz] }} aria-hidden />
                    <span><span className="sr-only">{NAME[t.platz]}: </span>{beschreibung(t)}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}
