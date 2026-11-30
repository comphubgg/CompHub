import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { flagge } from '../../../teile/Glas';
import { zahl } from './gemeinsam';
import { type LbSpieler, spielerName } from './Bestenliste';
import { Hochkant } from './teile';
import type { Ueberblick, Zeile } from './spielerDaten';

/*
 * Die Player stats als Kacheln - Inhalt und Aufbau wie auf main (app/components/StatKacheln im Aufbau "vorbild", SpielerStatsUebersicht,
 * EventUebersicht in app/events/[id]; dort nach Osirions Vorbild), die Optik aus dem Design-System 3.0 des Hubs:
 *   Ueberblick   die Summen des Spieltags und die Plattformen als Ring
 *   Spitzen      je Kennzahl der Beste ("Top Damage ratio")
 *   Kachel       je Kennzahl die besten 10 mit Flagge, Knopf oben rechts fuer die ganze Rangliste (StatRangliste.tsx)
 * Wer unter der Maus steht, leuchtet in jeder Kachel auf, in der er vorkommt (wie auf main).
 */

export interface Kennzahl { feld: string; titel: string; nachkomma?: number; format?: 'zeit' | 'km'; genau?: boolean }

/*
 * Die Kennzahlen in der Reihenfolge von main (OSIRION_KACHELN): erst die zehn des Vorbilds, dann was es mehr gibt. Kennzahlen ohne Werte fallen weg.
 * main fuehrt "Gefarmtes Material" unter dem Feld `mats` - /api/cup-spieler schickt es als `matsFarmed`, darum fehlte die Kachel dort; hier steht sie.
 *
 * `genau`: die gekuerzte Liste von /api/cup-spieler (die besten ~600) enthaelt die Spitze dieser Kennzahl NICHT sicher. Geprueft 30.11.2026 gegen die
 * ganze Rangliste (kennzahl=..., alle Spieler) an Scott Pilgrim Cup Duos EU und PlayStation Cup Solo EU: Mats farmed, Builds placed, Headshots, Damage
 * from players und die Bau-Werte wichen ab (es fehlten Spieler), alle anderen stimmten Wert fuer Wert. Fuer diese Kacheln kommen die Top 10 aus der
 * ganzen Rangliste (spielerDaten.genauHolen).
 */
export const KENNZAHLEN: Kennzahl[] = [
  { feld: 'quote', titel: 'Damage ratio', nachkomma: 2 },
  { feld: 'damage', titel: 'Damage to players' },
  { feld: 'elims', titel: 'Eliminations' },
  { feld: 'clutch', titel: 'Solo clutch points' },
  { feld: 'timeInStorm', titel: 'Time in storm', format: 'zeit' },
  { feld: 'timeAlive', titel: 'Time alive', format: 'zeit' },
  { feld: 'distanz', titel: 'Distance traveled', format: 'km' },
  { feld: 'hits', titel: 'Hits to players' },
  { feld: 'matsFarmed', titel: 'Mats farmed', genau: true },
  { feld: 'builds', titel: 'Builds placed', genau: true },
  { feld: 'knocks', titel: 'Knocks' },
  { feld: 'elimsJeMatch', titel: 'Elims per match', nachkomma: 2 },
  { feld: 'kd', titel: 'K/D', nachkomma: 2 },
  { feld: 'headshots', titel: 'Headshots', genau: true },
  { feld: 'reboots', titel: 'Reboots & revives' },
  { feld: 'damageTaken', titel: 'Damage from players', genau: true },
  { feld: 'assists', titel: 'Assists', genau: true },
  { feld: 'bauHolz', titel: 'Wood built', genau: true },
  { feld: 'bauStein', titel: 'Stone built', genau: true },
  { feld: 'bauMetall', titel: 'Metal built', genau: true },
  { feld: 'bauWand', titel: 'Walls built', genau: true },
  { feld: 'bauBoden', titel: 'Floors built', genau: true },
  { feld: 'bauTreppe', titel: 'Stairs built', genau: true },
  { feld: 'bauDach', titel: 'Cones and roofs built', genau: true },
];
/** Wie viele Kacheln vor "Show more" stehen - zwei Reihen zu fuenf wie bei Osirion. */
export const ERSTE = 10;

/** Werte, die nicht aus den Replays kommen - bei unvollstaendig gelesenen Spieltagen ohne Sternchen. */
const OHNE_REPLAY = new Set(['elims', 'kills']);
export const MEDAILLE = ['#facc15', '#cbd5e1', '#f59e0b'];

/** "47m 3s" / "2h 2m" - wie auf main. */
function alsZeit(sek: number): string {
  const s = Math.max(0, Math.round(sek));
  const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m ${s % 60}s`;
}
/** Der Wert einer Kennzahl als Text; ohne Wert ein Strich. */
export function zeige(k: Pick<Kennzahl, 'format' | 'nachkomma'>, roh: unknown): string {
  const v = Number(roh);
  if (roh == null || !Number.isFinite(v)) return '—';
  if (k.format === 'zeit') return alsZeit(v);
  if (k.format === 'km') return `${zahl(v / 1000, 1)} km`;
  return zahl(v, k.nachkomma ?? 0);
}
/** Der Wert eines Spielers in einer Kennzahl - Eliminations sind die gezaehlten Kills (wie die ganze Rangliste auf dem Server). */
export const wertVon = (z: Zeile, feld: string): number => Number(z[feld === 'elims' && z.kills != null ? 'kills' : feld]);

/** Platz mit Gleichstand (1, 2, 2, 4) - wie die ganze Rangliste. */
export function mitRang(zeilen: Zeile[], feld: string): Array<Zeile & { statRang: number }> {
  const raus: Array<Zeile & { statRang: number }> = [];
  zeilen.forEach((z, i) => raus.push({ ...z, statRang: i > 0 && wertVon(zeilen[i - 1], feld) === wertVon(z, feld) ? raus[i - 1].statRang : i + 1 }));
  return raus;
}
/** Die Besten einer Kennzahl aus einer Liste (nur Werte ueber 0). */
export function spitzeVon(liste: Zeile[], feld: string, n = 10) {
  return mitRang(liste.filter((z) => wertVon(z, feld) > 0).sort((a, b) => wertVon(b, feld) - wertVon(a, feld)).slice(0, n), feld);
}

/*
 * Name und Land wie auf main aus /api/cup-spieler (gepflegte Namen, Epic-Anzeigename) - die Bestenliste der Cup-Seite kuerzt manche Namen ("21 jebz!" ->
 * "jebz!", vereinzelt nur Ziffern). Nur wenn die Abfrage keinen echten Namen hatte (dann steht der Anfang der Id da), der Name aus der Bestenliste.
 */
export const nameVon = (z: Zeile, info?: LbSpieler) => (z.name && z.name !== z.epicId.slice(0, 8) ? z.name : info ? spielerName(info) : z.name || z.epicId.slice(0, 8));
export const landVon = (z: Zeile, info?: LbSpieler) => z.land || info?.land || info?.spielLand || null;

/** Flagge; ohne bekanntes Land der Globus (wie auf main), damit die Namen buendig stehen. */
export function Flagge({ land, gross = false }: { land?: string | null; gross?: boolean }) {
  const mass = gross ? 'h-[14px] w-[21px]' : 'h-3 w-[18px]';
  return <img src={land ? flagge(land) : '/flags/flag-GLOBE.png'} alt="" loading="lazy" className={`${mass} shrink-0 rounded-[3px] object-cover ${land ? 'ring-1 ring-black/40' : 'opacity-60'}`} />;
}

/** Ruhiger Ladeschimmer (laeuft einmal quer ueber den Block). */
export function Schimmer() {
  return <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-1/3 animate-[glanz_1.9s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" />;
}

/* ================================================================ Ueberblick */
const PLATTFORM: Record<string, { name: string; kurz: string; farbe: string }> = {
  WIN: { name: 'Windows', kurz: 'Windows', farbe: '#38bdf8' }, PS5: { name: 'PlayStation 5', kurz: 'PS5', farbe: '#2563eb' }, PSN: { name: 'PlayStation 4', kurz: 'PS4', farbe: '#1e40af' },
  XSX: { name: 'Xbox Series X|S', kurz: 'Xbox', farbe: '#22c55e' }, XBL: { name: 'Xbox One', kurz: 'Xbox One', farbe: '#15803d' }, SWT: { name: 'Switch', kurz: 'Switch', farbe: '#ef4444' },
  SWT2: { name: 'Switch 2', kurz: 'Switch 2', farbe: '#f87171' }, IOS: { name: 'iOS', kurz: 'iOS', farbe: '#e2e8f0' }, AND: { name: 'Android', kurz: 'Android', farbe: '#84cc16' },
  MAC: { name: 'Mac', kurz: 'Mac', farbe: '#a1a1aa' },
};
// /api/cup-spieler nennt die Plattformen ausgeschrieben - gleiche Farben
const PLATTFORM_NAME: Record<string, string> = {
  Windows: 'WIN', 'PlayStation 5': 'PS5', 'PlayStation 4': 'PSN', 'Xbox Series X': 'XSX', Xbox: 'XBL', Switch: 'SWT', 'Switch 2': 'SWT2', iOS: 'IOS', Android: 'AND', Mac: 'MAC',
};

/**
 * Die Summen des Spieltags (main: EventUebersicht). Quelle /api/cup-stats; Eliminations aber aus den Summen von /api/cup-spieler - die Uebersicht zaehlt
 * dort nur Epics geholte Bestenliste (30.11.2026 gemessen: Scott Pilgrim Cup EU 8.050 statt 929.311, PlayStation Cup EU 4.173 statt 285.505).
 * Fehlt die Uebersicht, stehen die Summen von /api/cup-spieler da. `null` = laedt noch.
 */
export function UeberblickTafel({ u, summen, runden, gesamt, plattformen: plattAusSpieler, laedtSpieler }: {
  u: Ueberblick | null | undefined; summen?: Record<string, number> | null; runden?: number; gesamt?: number;
  plattformen?: Record<string, number> | null; laedtSpieler: boolean;
}) {
  const laedt = u === undefined;
  const s = summen ?? null;
  const km = (m: number | null | undefined) => (typeof m === 'number' ? `${zahl(m)} km` : null);
  const felder: Array<[string, string | null, boolean]> = [
    ['Matches', u?.matches != null ? zahl(u.matches) : runden ? zahl(runden) : null, laedt],
    ['Players', u?.spieler ? zahl(u.spieler) : gesamt ? zahl(gesamt) : null, laedt],
    ['Eliminations', s?.elims ? zahl(s.elims) : null, laedtSpieler],
    ['Damage to players', u?.damage != null ? zahl(u.damage) : s?.damage ? zahl(s.damage) : null, laedt],
    ['Hits', u?.treffer != null ? zahl(u.treffer) : s?.hits ? zahl(s.hits) : null, laedt],
    ['Builds placed', u?.builds != null ? zahl(u.builds) : null, laedt],
    ['Materials farmed', u?.matsGefarmt != null ? zahl(u.matsGefarmt) : null, laedt],
    ['Builds edited', u?.edits != null ? zahl(u.edits) : null, laedt],
    ['Time spent editing', u?.editStunden != null ? `${zahl(u.editStunden)} h` : null, laedt],
    ['Distance', u?.strecke != null ? km(u.strecke) : s?.distanz ? km(s.distanz / 1000) : null, laedt],
  ];
  // Ohne Wert und fertig geladen: weg (keine Kachel mit "0" oder Strich); waehrend des Ladens der Platzhalter.
  const sichtbar = felder.filter(([, w, l]) => w !== null || l);
  const platt = u?.plattformen && Object.keys(u.plattformen).length ? Object.entries(u.plattformen)
    : Object.entries(plattAusSpieler ?? {}).map(([n, c]) => [PLATTFORM_NAME[n] ?? n, c] as [string, number]);
  platt.sort((a, b) => b[1] - a[1]);
  const summe = platt.reduce((a, [, n]) => a + n, 0);
  if (!sichtbar.length && !summe) return null;
  // der Ring: waehrend des Ladens als Platzhalter, damit nichts springt
  const ring = summe > 0 ? <Ring platt={platt} summe={summe} /> : laedt ? <RingPlatzhalter /> : null;
  return (
    <div className={`grid gap-3 ${ring ? 'xl:grid-cols-[minmax(0,1fr)_330px]' : ''}`}>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] md:grid-cols-5">
        {sichtbar.map(([titel, w], i) => (
          <motion.div key={titel} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.03 }}
            className="group/w relative flex min-w-0 flex-col justify-center overflow-hidden bg-fl px-4 py-3.5 transition hover:bg-[#0f131d]">
            <span aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-akz/0 to-transparent transition duration-500 group-hover/w:via-akz/60" />
            <p className="truncate text-[9px] font-semibold uppercase tracking-[0.14em] text-white/40 sm:text-[9.5px] sm:tracking-[0.22em]">{titel}</p>
            {w !== null ? <p className="titel zahl mt-1.5 truncate text-[26px] lg:text-[30px]">{w}</p>
              : <span className="relative mt-2 block h-[22px] w-3/4 overflow-hidden rounded bg-white/[0.05]"><Schimmer /></span>}
          </motion.div>
        ))}
        {/* die letzte Reihe auffuellen, sonst scheint das Raster durch */}
        {sichtbar.length % 2 === 1 && <div className="bg-fl md:hidden" />}
        {[...Array((5 - (sichtbar.length % 5)) % 5)].map((_, i) => <div key={i} className="hidden bg-fl md:block" />)}
      </div>
      {ring}
    </div>
  );
}

function RingPlatzhalter() {
  return (
    <div className="relative flex items-center gap-4 overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
      <span className="h-[112px] w-[112px] shrink-0 rounded-full border-[14px] border-white/[0.05]" />
      <span className="flex-1 space-y-2.5">{[...Array(5)].map((_, i) => <span key={i} className="block h-2 rounded bg-white/[0.05]" style={{ width: `${85 - i * 9}%` }} />)}</span>
      <Schimmer />
    </div>
  );
}

/** Die Plattformen als Ring mit Legende. */
function Ring({ platt, summe }: { platt: Array<[string, number]>; summe: number }) {
  let winkel = 0;
  const bogen = (anteil: number) => {
    const a0 = winkel; winkel += anteil * Math.PI * 2; const a1 = winkel - 0.012;
    const p = (a: number, r: number) => `${(50 + r * Math.sin(a)).toFixed(3)} ${(50 - r * Math.cos(a)).toFixed(3)}`;
    const gross = a1 - a0 > Math.PI ? 1 : 0;
    return `M ${p(a0, 47)} A 47 47 0 ${gross} 1 ${p(a1, 47)} L ${p(a1, 33)} A 33 33 0 ${gross} 0 ${p(a0, 33)} Z`;
  };
  const farbe = (k: string) => PLATTFORM[k]?.farbe ?? '#64748b';
  return (
    <div className="relative flex items-center gap-4 overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
      <span aria-hidden className="pointer-events-none absolute -left-10 top-1/2 h-40 w-40 -translate-y-1/2 rounded-full bg-akz/[0.12] blur-3xl" />
      <div className="relative h-[112px] w-[112px] shrink-0">
        <svg viewBox="0 0 100 100" className="h-full w-full drop-shadow-[0_0_14px_rgba(56,189,248,0.35)]" role="img" aria-label="Players per platform">
          {platt.length === 1 ? <circle cx="50" cy="50" r="40" fill="none" stroke={farbe(platt[0][0])} strokeWidth="14" />
            : platt.map(([k, n]) => <path key={k} d={bogen(n / summe)} fill={farbe(k)} />)}
        </svg>
        <span className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="titel zahl text-[22px] leading-none">{zahl(Math.round((platt[0][1] / summe) * 100))}%</span>
          <span className="mt-0.5 max-w-[70px] truncate text-[8.5px] font-semibold uppercase tracking-[0.18em] text-white/45">{PLATTFORM[platt[0][0]]?.kurz ?? platt[0][0]}</span>
        </span>
      </div>
      <ul className="relative min-w-0 flex-1 space-y-[3px] text-[11.5px]">
        {platt.slice(0, 9).map(([k, n]) => (
          <li key={k} className="flex items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: farbe(k), boxShadow: `0 0 8px ${farbe(k)}` }} />
            <span className="min-w-0 flex-1 truncate text-white/70">{PLATTFORM[k]?.name ?? k}</span>
            <span className="zahl shrink-0 text-white/45">{zahl((n / summe) * 100, 1)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ================================================================ Spitzen: je Kennzahl der Beste */
export function Spitzen({ eintraege, spielerInfo, aufVoll, markiert, setMarkiert }: {
  eintraege: Array<{ k: Kennzahl; z: Zeile | null | undefined }>; spielerInfo: Map<string, LbSpieler>; aufVoll: (k: Kennzahl) => void;
  markiert: string | null; setMarkiert: (id: string | null) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5" onMouseLeave={() => setMarkiert(null)}>
      {eintraege.map(({ k, z }, i) => {
        const info = z ? spielerInfo.get(z.epicId) : undefined;
        const an = !!z && markiert === z.epicId;
        return (
          <motion.button key={k.feld} type="button" onClick={() => aufVoll(k)} onMouseEnter={() => setMarkiert(z?.epicId ?? null)} title={`Full ranking: ${k.titel}`}
            initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}
            className={`group/s relative isolate flex min-w-0 items-center gap-3 overflow-hidden rounded-xl border px-3.5 py-2.5 text-left transition duration-300 hover:-translate-y-0.5 ${an ? 'border-akz/60 bg-akz/[0.10]' : 'border-white/[0.07] bg-white/[0.022] hover:border-akz/35'}`}>
            <span aria-hidden className="pointer-events-none absolute -right-8 -top-10 -z-10 h-24 w-24 rounded-full bg-akz/[0.13] blur-2xl transition group-hover/s:bg-akz/25" />
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-[9px] font-bold uppercase leading-[1.35] tracking-[0.16em] text-akz sm:truncate sm:tracking-[0.2em]">Top {k.titel}</span>
              {z ? (
                <>
                  <span className="mt-1 flex min-w-0 items-center gap-1.5"><Flagge land={landVon(z, info)} /><span className="truncate text-[13px] font-bold text-white">{nameVon(z, info)}</span></span>
                  <span className="titel zahl mt-1 block text-[26px] leading-none text-white drop-shadow-[0_0_16px_rgb(var(--akz)/0.45)]">{zeige(k, wertVon(z, k.feld))}</span>
                </>
              ) : (
                <span className="relative mt-1.5 block overflow-hidden"><span className="block h-3 w-4/5 rounded bg-white/[0.06]" /><span className="mt-2 block h-5 w-1/2 rounded bg-white/[0.06]" /><Schimmer /></span>
              )}
            </span>
            {info?.img && <Hochkant p={info} mass="h-[52px] w-[38px]" rund="rounded-md" />}
          </motion.button>
        );
      })}
    </div>
  );
}

/* ================================================================ Eine Kachel */
export interface KachelStand { k: Kennzahl; zeilen: Array<Zeile & { statRang: number }> | null; ungefaehr?: boolean; laedtGenau?: boolean }

export function Kachel({ s, spielerInfo, markiert, setMarkiert, aufVoll, teil, verz = 0 }: {
  s: KachelStand; spielerInfo: Map<string, LbSpieler>; markiert: string | null; setMarkiert: (id: string | null) => void;
  aufVoll: (k: Kennzahl) => void; teil: boolean; verz?: number;
}) {
  const { k, zeilen } = s;
  const spitze = zeilen?.length ? wertVon(zeilen[0], k.feld) : 0;
  return (
    <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: verz, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className="group/k relative isolate min-w-0 overflow-hidden rounded-2xl border border-white/[0.07] bg-[linear-gradient(180deg,rgba(255,255,255,0.045),rgba(255,255,255,0.012)_38%,rgba(255,255,255,0.008))] shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_26px_50px_-34px_rgba(0,0,0,0.95)] transition duration-300 hover:border-akz/30">
      {/* Licht von oben in der Akzentfarbe - wird beim Ueberfahren heller */}
      <span aria-hidden className="pointer-events-none absolute -top-24 left-1/2 -z-10 h-40 w-[90%] -translate-x-1/2 rounded-full bg-akz/[0.10] blur-3xl transition duration-500 group-hover/k:bg-akz/[0.2]" />
      <span aria-hidden className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-akz/50 to-transparent opacity-60 transition group-hover/k:opacity-100" />
      <header className="flex items-center gap-2.5 px-4 pb-2.5 pt-3.5">
        <span className="h-[18px] w-1 shrink-0 rounded-full bg-akz shadow-[0_0_12px_rgb(var(--akz)/0.85)]" />
        <h3 className="titel min-w-0 flex-1 truncate text-[21px] leading-none">{k.titel}</h3>
        {s.laedtGenau && <span title="Ranking all players" className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-white/15 border-t-akz" />}
        <button type="button" onClick={() => aufVoll(k)} disabled={!zeilen?.length} aria-label={`Full ranking: ${k.titel}`} title="Full ranking"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.04] text-white/60 transition hover:border-akz/60 hover:bg-akz/10 hover:text-akz hover:shadow-[0_0_18px_-4px_rgb(var(--akz)/0.8)] disabled:pointer-events-none disabled:opacity-30">
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" /></svg>
        </button>
      </header>
      <div className="mx-3 flex items-center gap-2 rounded-lg bg-black/25 px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.2em] text-white/35">
        <span className="w-5 text-center">#</span><span className="flex-1">Player</span><span>Value</span>
      </div>
      <ol className="relative px-3 pb-3 pt-1" onMouseLeave={() => setMarkiert(null)}>
        {!zeilen ? (
          <>
            {[...Array(10)].map((_, i) => (
              <li key={i} className="flex h-[26px] items-center gap-2 px-2">
                <span className="h-2 w-3 rounded-sm bg-white/[0.06]" /><span className="h-3 w-[18px] rounded-[3px] bg-white/[0.05]" />
                <span className="h-2 rounded-sm bg-white/[0.06]" style={{ width: `${62 - ((i * 17) % 34)}%` }} /><span className="ml-auto h-2 w-9 rounded-sm bg-white/[0.07]" />
              </li>
            ))}
            <Schimmer />
          </>
        ) : zeilen.map((z) => {
          const info = spielerInfo.get(z.epicId);
          const an = markiert === z.epicId;
          const medaille = MEDAILLE[z.statRang - 1];
          const v = wertVon(z, k.feld);
          return (
            <li key={z.epicId} onMouseEnter={() => setMarkiert(z.epicId)}
              className={`relative flex h-[26px] items-center gap-2 rounded-md px-2 transition ${an ? 'bg-akz/[0.13] ring-1 ring-inset ring-akz/60' : ''}`}>
              {/* Balken im Verhaeltnis zum Besten */}
              <span aria-hidden className={`absolute inset-y-[3px] left-0 rounded-[5px] bg-gradient-to-r ${z.statRang === 1 ? 'from-akz/30 via-akz/[0.12] to-akz/[0.03] shadow-[inset_2px_0_0_rgb(var(--akz))]' : 'from-white/[0.075] via-white/[0.035] to-white/[0.01]'}`} style={{ width: `${spitze > 0 ? Math.max(6, (v / spitze) * 100) : 0}%` }} />
              <span className="titel zahl relative w-5 shrink-0 text-center text-[15px] leading-none" style={{ color: medaille ?? 'rgba(255,255,255,0.38)' }}>{z.statRang}</span>
              <span className="relative"><Flagge land={landVon(z, info)} /></span>
              <Link to={`/competitive/player/${z.epicId}`} className={`relative min-w-0 flex-1 truncate text-[12.5px] transition hover:text-akz ${z.statRang === 1 ? 'font-bold text-white' : 'font-medium text-white/80'}`}>{nameVon(z, info)}</Link>
              <span className={`zahl relative shrink-0 text-[12.5px] ${z.statRang === 1 ? 'font-extrabold text-white' : 'font-semibold text-white/90'}`}>
                {zeige(k, v)}{teil && !OHNE_REPLAY.has(k.feld) && !z.elimsAusReplay && <span className="text-amber-300" title="Not every game of this player has been read yet – the value will grow.">*</span>}
              </span>
            </li>
          );
        })}
      </ol>
      {s.ungefaehr && <p className="-mt-1 px-5 pb-3 text-[10px] leading-snug text-amber-300/80">From the top players only – the full ranking couldn't be loaded.</p>}
    </motion.section>
  );
}
