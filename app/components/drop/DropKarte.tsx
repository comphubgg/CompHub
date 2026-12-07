'use client';

/*
 * DIE Drop Map fuer Veranstaltungen (Betreiber, 30.11.2026) - ein Baustein fuer die Creator-Sessions (/c/<slug>/<session> und /c/<slug>/manage),
 * den Cup-Tag des CompHub Cups (/cup) und die Admin-Vorschau (/admin/juanito/cup).
 *
 * "Wirklich wie Noble: einfach eine Karte und daneben eine Spielerliste - Namen greifen und hineinziehen, kein Auswaehlen":
 *   - Karte + eine schlichte Liste daneben (auf dem Handy darunter). Die Karte oeffnet auf den Kasten um alle Formen (sonst fuellte die Insel nur ein
 *     Drittel und die Namen waren winzig); +/−, "Whole map" und Vollbild zoomen weiter.
 *   - Ziehen ist der Weg (Pointer-Ereignisse: Maus und Touch): Name aus der Liste auf eine Form -> der Name steht in der Form; Name auf der Karte auf
 *     eine andere Form -> umgezogen; Name zurueck auf die Liste oder auf "Remove" (erscheint nur beim Ziehen) -> von der Karte. Die Form unter dem
 *     Zeiger leuchtet. Auf dem Handy zusaetzlich: Name antippen, dann Form antippen.
 *   - Formen sind nur Rechtecke/Quadrate (lib/dropFlaechen rechteckig). Ein Team = dunkel, zwei oder mehr = rot (umkaempft); leere Formen dunkel.
 *   - Formen bearbeiten ist ein eigener, versteckter Modus ("Edit shapes"): Rechteck ziehen (Square: Quadrat), verschieben, an den Ecken
 *     groesser/kleiner, umbenennen, loeschen, "Reset to standard" - mit der Zeichenflaeche des Karten-Editors (app/admin/alte-maps/bearbeiten).
 *   - Spieler (bestaetigt, angemeldet, Karte offen): der eigene Name steht oben in der Liste ("You") und wird genauso gezogen (oder: Form antippen ->
 *     "Land here"). Andere bewegen kann er nicht. Gesperrt: niemand ausser dem Veranstalter.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Zeichenflaeche, { type ZForm, type ZModus } from '@/app/admin/alte-maps/bearbeiten/Zeichenflaeche';
import { kartenQuelle, kartenVorschau } from '@/app/globals-solos/Bausteine';
import { kartenSchrift, kartenName } from '@/app/lib/kartenStil';
import { rahmen as formRahmen, anker, einheitsGroesse, verteilteBeschriftungen, versatzBei, zeilenMitten, type Beschriftung } from '@/lib/prognoseKarte';
import { imPolygon, neueFlaechenId, rechteckEcken, type DropFlaeche, type DP, type DropKartenTeam, type DropKartenDaten } from '@/lib/dropFlaechen';

export type { DropKartenTeam, DropKartenDaten };
export interface DropHost {
  speichern: (formen: DropFlaeche[]) => Promise<boolean>;
  standard: () => Promise<void>;
  sperren: (zu: boolean) => Promise<void>;
  teamSetzen: (schluessel: string, form: string | null) => Promise<boolean>;
  /** Alle Teams von den Formen nehmen (leere Karte). */
  leeren?: () => Promise<void>;
}

const gold = 'inline-flex items-center justify-center gap-2 rounded-full bg-amber-400 px-4 py-2 text-sm font-bold text-zinc-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40';
const klein = 'rounded-full border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-bold text-slate-200 transition hover:border-amber-400 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-40';
const steuer = 'flex h-8 min-w-8 items-center justify-center rounded-md bg-black/75 px-2 text-xs font-bold text-slate-100 transition hover:bg-black/90';

export const teamText = (t: { name?: string | null; spieler: string[] }) => t.name || t.spieler.join(' · ');
/** Der Name eines Teams auf der Karte: bei Teams nur der Kapitaen (wer angemeldet hat), bei Solos der Spieler. */
const kartenText = (t: { kapitaen?: string | null; spieler: string[] }) => t.kapitaen || t.spieler.join(' ');
const formName = (f: DropFlaeche | null | undefined, i?: number) => f?.name || (i !== undefined && i >= 0 ? `Spot ${i + 1}` : 'this spot');

interface Sicht { x: number; y: number; s: number }

/**
 * Der Ausschnitt beim Oeffnen: der Kasten um alle Formen mit etwas Rand, quadratisch, im Bild gehalten. Ohne Formen: das ganze Bild.
 */
export function formenAusschnitt(formen: DropFlaeche[], rand = 2.5): Sicht {
  const p = formen.flatMap((f) => f.punkte);
  if (!p.length) return { x: 0, y: 0, s: 100 };
  const x0 = Math.min(...p.map((q) => q.x)) - rand, x1 = Math.max(...p.map((q) => q.x)) + rand;
  const y0 = Math.min(...p.map((q) => q.y)) - rand, y1 = Math.max(...p.map((q) => q.y)) + rand;
  const s = Math.min(100, Math.max(x1 - x0, y1 - y0, 15));
  return { x: Math.min(Math.max(0, (x0 + x1) / 2 - s / 2), 100 - s), y: Math.min(Math.max(0, (y0 + y1) / 2 - s / 2), 100 - s), s };
}

/** Teams je Form. */
function belegung(teams: DropKartenTeam[]) {
  const je = new Map<string, DropKartenTeam[]>();
  for (const t of teams) if (t.form) (je.get(t.form) ?? je.set(t.form, []).get(t.form)!).push(t);
  return je;
}

/**
 * Das CompHub-Logo oben rechts, immer ueber allem (auch ueber einer roten Form in der Ecke), am Rahmen festgemacht - zoomt nicht mit und faengt keine
 * Zeigerereignisse ab. Dasselbe Bild und Mass wie auf den Turnierkarten (app/globals-solos/Bausteine Karte).
 */
function LogoEcke() {
  return (
    <div aria-hidden className="pointer-events-none absolute right-3 top-3 z-30 flex flex-col items-end opacity-90" style={{ width: 'clamp(48px, 9%, 110px)' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logos/CompHub-Logo-frei.png" alt="" draggable={false} className="w-full drop-shadow-[0_2px_6px_rgba(0,0,0,0.55)]" />
      <span className="mt-0.5 whitespace-nowrap text-[10px] font-semibold text-white/85 drop-shadow-[0_1px_3px_rgba(0,0,0,0.6)] sm:text-[11px]">thecomphub.com</span>
    </div>
  );
}

/**
 * Das Wasserzeichen der Drop Map (Betreiber, 30.11.2026: "ich sehe kein Wasserzeichen im Hintergrund"): "thecomphub.com" schraeg und wiederholt ueber
 * die ganze sichtbare Flaeche - Meer UND Insel -, weiss mit dunkler Kontur, damit es auf Blau, Gruen und Orange gleich gut zu lesen ist, aber
 * deutlich schwaecher als die Namen. Am Rahmen festgemacht (zoomt nicht mit), Dichte nach der Rahmenbreite (cqw): eingepasst wie ganze Karte stehen
 * immer mehrere Zeichen im Bild. Liegt direkt auf dem Kartenbild, unter Formen und Namen.
 */
function Wasserzeichen() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute -inset-1/2 grid content-center justify-center"
        style={{ transform: 'rotate(-20deg)', gridTemplateColumns: 'repeat(9, max-content)', columnGap: '7cqw', rowGap: '6.5cqw', opacity: 0.5 }}>
        {Array.from({ length: 9 * 16 }, (_, i) => (
          <span key={i} className="whitespace-nowrap font-extrabold tracking-wide text-white"
            style={{
              fontSize: 'clamp(11px, 2.1cqw, 22px)',
              textShadow: '0 0 1px #000, 0 0 3px rgba(0,0,0,.9), 1px 1px 0 rgba(0,0,0,.8)',
              transform: Math.floor(i / 9) % 2 ? 'translateX(50%)' : undefined,
            }}>
            thecomphub.com
          </span>
        ))}
      </div>
    </div>
  );
}

/** Der Hinweis ueber der Karte - so sieht ihn jeder Spieler. */
export function SperrHinweis({ gesperrt, solo }: { gesperrt: boolean; solo: boolean }) {
  return gesperrt ? (
    <div className="flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-100">
      <span className="text-lg leading-none" aria-hidden>🔒</span>
      <p><b>Drop map locked.</b> Drop spots are final - land on your marked spot.</p>
    </div>
  ) : (
    <div className="flex items-start gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-100">
      <span className="text-lg leading-none" aria-hidden>🔓</span>
      <p><b>Drop map open.</b> Drag {solo ? 'your name' : 'your team'} onto a spot until the host locks the map. One {solo ? 'player' : 'team'} = dark, two or more = red (contested).</p>
    </div>
  );
}

/* ------------------------------------------------------------ Die Karte zum Platzieren */

interface FlaecheGriff {
  /** Die Form unter einem Bildschirmpunkt (null: keine / nicht ueber der Karte). */
  formBei: (cx: number, cy: number) => string | null;
  ueberKarte: (cx: number, cy: number) => boolean;
}

function Flaeche({ daten, teams, hervor, ziel, eigenes, ziehbar, beimGreifen, beimTippen, griffRef, kopfRechts }: {
  daten: DropKartenDaten;
  teams: DropKartenTeam[];
  /** Form, die leuchtet (Ziel beim Ziehen). */
  hervor: string | null;
  /** Form, die als gewaehlt markiert ist (Antippen auf dem Handy). */
  ziel: string | null;
  eigenes: string | null;
  ziehbar: (schluessel: string) => boolean;
  beimGreifen: (schluessel: string, e: React.PointerEvent) => void;
  beimTippen: (form: string) => void;
  griffRef: React.MutableRefObject<FlaecheGriff | null>;
  kopfRechts?: ReactNode;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  const huelle = useRef<HTMLDivElement | null>(null);
  const start = useMemo(() => formenAusschnitt(daten.formen), [daten.formen]);
  const [sicht, setSicht] = useState<Sicht | null>(null);
  const v = sicht ?? start;
  const pan = useRef<{ sx: number; sy: number; v: Sicht; bewegt: boolean } | null>(null);
  const je = useMemo(() => belegung(teams), [teams]);

  const punktBei = useCallback((cx: number, cy: number): DP | null => {
    const r = box.current?.getBoundingClientRect();
    if (!r || !r.width || cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) return null;
    return { x: v.x + ((cx - r.left) / r.width) * v.s, y: v.y + ((cy - r.top) / r.height) * v.s };
  }, [v]);
  const formBei = useCallback((cx: number, cy: number) => {
    const p = punktBei(cx, cy);
    return p ? ([...daten.formen].reverse().find((f) => imPolygon(p, f.punkte))?.id ?? null) : null;
  }, [punktBei, daten.formen]);
  useEffect(() => { griffRef.current = { formBei, ueberKarte: (cx, cy) => punktBei(cx, cy) !== null }; }, [griffRef, formBei, punktBei]);

  const zoom = (f: number) => setSicht(() => {
    const s = Math.min(100, Math.max(6, v.s * f));
    const mx = v.x + v.s / 2, my = v.y + v.s / 2;
    return { s, x: Math.min(Math.max(0, mx - s / 2), 100 - s), y: Math.min(Math.max(0, my - s / 2), 100 - s) };
  });
  const bild = (x: number) => `${((x - v.x) / v.s) * 100}%`;

  // Breite der Flaeche in Pixeln - fuer die kleinste lesbare Schrift auf dem Handy.
  const [breitePx, setBreitePx] = useState(800);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => setBreitePx(e.contentRect.width || 800));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const z = 100 / v.s;
  // Die Zeilen je Form: ein Team allein - jeder Spieler eine Zeile; mehrere Teams - je Team eine Zeile (die Spieler nebeneinander), wie jede Karte.
  const zeilenJe = useMemo(() => Object.fromEntries(daten.formen.map((f) => {
    const auf = je.get(f.id) ?? [];
    // Teams stehen nur mit dem Namen ihres Kapitaens auf der Karte (Betreiber, 30.11.2026); Solos mit dem Spieler.
    const zeilen = auf.length === 1 && !auf[0].kapitaen
      ? auf[0].spieler.map((n) => ({ team: auf[0].schluessel, text: kartenName(n), alle: auf[0].spieler }))
      : auf.map((t) => ({ team: t.schluessel, text: t.kapitaen ? kartenName(t.kapitaen) : t.spieler.map((n) => kartenName(n)).join(' '), alle: t.spieler }));
    return [f.id, zeilen];
  })) as Record<string, Array<{ team: string; text: string; alle: string[] }>>, [daten.formen, je]);
  const groesse = useMemo(() => einheitsGroesse(daten.formen.map((f) => ({ id: f.id, form: 'rechteck', punkte: f.punkte })),
    Object.fromEntries(Object.entries(zeilenJe).map(([id, zs]) => [id, zs.map((x) => x.text)])), (k) => [k]), [daten.formen, zeilenJe]);
  // Auf dem Handy nie kleiner als 8 px - die Rechnung laeuft mit derselben Groesse wie die Schrift.
  const schrift = Math.max(groesse, (8 / Math.max(breitePx, 1)) * 100);
  const zeilenLage = useMemo(() => {
    const beschriftungen: Beschriftung[] = daten.formen.filter((f) => zeilenJe[f.id]?.length).map((f) => {
      const r = formRahmen(f.punkte);
      const a = anker(f.punkte);
      return { id: f.id, oben: r.oben, hoehe: r.hoehe, breite: r.breite, ax: a.x, ay: a.y, verteilt: false, punkte: f.punkte,
        zeilen: zeilenJe[f.id].map((x) => ({ x: a.x, breite: x.text.length * 0.68 * schrift })) };
    });
    const verteilt = verteilteBeschriftungen(beschriftungen, schrift, 1.45, (b) => (je.get(b.id)?.length ?? 0) > 1);
    const fertig = beschriftungen.map((b) => ({ ...b, verteilt: verteilt.has(b.id) }));
    const vers = versatzBei(fertig, schrift, 1.45, z);
    return fertig.flatMap((b) => zeilenMitten(b, schrift, z).map((m, i) => ({
      form: b.id, i, team: zeilenJe[b.id][i].team, text: zeilenJe[b.id][i].text, alle: zeilenJe[b.id][i].alle,
      x: m.x - z * v.x + (vers[b.id]?.x ?? 0), y: m.y - z * v.y + (vers[b.id]?.y ?? 0),
    })));
  }, [daten.formen, zeilenJe, je, schrift, z, v.x, v.y]);
  const masz = (l: number) => `${(l / v.s) * 100}%`;

  return (
    <div ref={huelle} className="relative">
      <div ref={box}
        className={`${kartenSchrift.variable} relative aspect-square w-full select-none overflow-hidden rounded-2xl border border-zinc-800 bg-[#0b3a66]`}
        style={{ containerType: 'inline-size', touchAction: 'pan-y' }}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return; // ein greifbarer Name haelt das Ereignis selbst an
          pan.current = { sx: e.clientX, sy: e.clientY, v, bewegt: false };
          (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          const p = pan.current;
          if (!p) return;
          const r = box.current!.getBoundingClientRect();
          const dx = ((e.clientX - p.sx) / r.width) * p.v.s, dy = ((e.clientY - p.sy) / r.height) * p.v.s;
          if (!p.bewegt && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 6) return;
          p.bewegt = true;
          if (p.v.s >= 100) return;
          setSicht({ s: p.v.s, x: Math.min(Math.max(0, p.v.x - dx), 100 - p.v.s), y: Math.min(Math.max(0, p.v.y - dy), 100 - p.v.s) });
        }}
        onPointerUp={(e) => {
          const p = pan.current;
          pan.current = null;
          if (p && !p.bewegt) { const f = formBei(e.clientX, e.clientY); if (f) beimTippen(f); }
        }}
        onPointerCancel={() => { pan.current = null; }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {/* Vorschaubild darunter (lib/kartenVorschau) - sofort die Insel, das scharfe Bild legt sich darueber. */}
        {kartenVorschau(daten.bild) && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={kartenVorschau(daten.bild)!} alt="" aria-hidden draggable={false} fetchPriority="high" className="pointer-events-none absolute max-w-none"
            onError={(ev) => { ev.currentTarget.style.display = 'none'; }}
            style={{ left: bild(0), top: bild(0), width: masz(100), height: masz(100) }} />
        )}
        <img src={kartenQuelle(daten.bild)} alt="Map" draggable={false} className="pointer-events-none absolute max-w-none"
          style={{ left: bild(0), top: bild(0), width: masz(100), height: masz(100) }} />
        {/* Ebenen (Betreiber, 30.11.2026): Kartenbild -> Wasserzeichen direkt darauf, UNTER Formen und Namen -> Formen -> Namen -> Logo ganz oben. */}
        <Wasserzeichen />
        <svg viewBox={`${v.x} ${v.y} ${v.s} ${v.s}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
          {daten.formen.map((f) => {
            const n = je.get(f.id)?.length ?? 0;
            const rot = n >= 2;
            const leuchtet = f.id === hervor || f.id === ziel;
            return (
              <polygon key={f.id} points={f.punkte.map((q) => `${q.x},${q.y}`).join(' ')}
                fill={leuchtet ? 'rgba(56,189,248,0.38)' : rot ? 'rgba(255,0,0,0.38)' : n ? 'rgba(0,0,0,0.42)' : 'rgba(0,0,0,0.3)'}
                stroke={leuchtet ? '#38bdf8' : rot ? '#d32f2f' : '#000'} strokeWidth={leuchtet ? 3.5 : 2.25} vectorEffect="non-scaling-stroke" />
            );
          })}
        </svg>
        {/*
          * Die Namen in den Formen nach den Regeln unserer Trios-Drop-Maps (dieselbe Rechnung wie app/globals-solos/Bausteine Karte, lib/prognoseKarte):
          * ein Team allein - seine Spieler untereinander mittig in der Form; mehrere Teams (rot) - je Team eine Zeile, ueber die Hoehe verteilt (oben,
          * Mitte, unten - verteilteBeschriftungen), ausser die verteilten Namen kaemen den Namen einer Nachbarstelle zu nah: dann mittig. Was sich dann
          * noch ueberdeckt, schiebt versatzBei als Ganzes auseinander.
          */}
        {zeilenLage.map((zl) => {
          const darf = ziehbar(zl.team);
          return (
            <span key={`${zl.form}-${zl.team}-${zl.i}`} data-name={zl.team} title={zl.alle.join(' · ')}
              onPointerDown={darf ? (e) => beimGreifen(zl.team, e) : undefined}
              className={`karten-name pointer-events-auto absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded px-0.5 ${darf ? 'cursor-grab touch-none hover:bg-white/15' : ''} ${zl.team === eigenes ? 'text-sky-300' : ''}`}
              style={{ left: `${zl.x}%`, top: `${zl.y}%`, fontSize: `${schrift}cqw` }}>
              {zl.text}
            </span>
          );
        })}
        <div className="absolute bottom-2 right-2 z-20 flex flex-col gap-1">
          <button type="button" className={steuer} onClick={() => zoom(1 / 1.5)} aria-label="Zoom in" title="Zoom in">+</button>
          <button type="button" className={steuer} onClick={() => zoom(1.5)} aria-label="Zoom out" title="Zoom out">−</button>
          <button type="button" className={steuer} aria-label="Full screen" title="Full screen"
            onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void huelle.current?.requestFullscreen?.(); }}>⛶</button>
        </div>
        <div className="absolute bottom-2 left-2 z-20 flex gap-1">
          {v.s < 100 && <button type="button" className={steuer} onClick={() => setSicht({ x: 0, y: 0, s: 100 })}>Whole map</button>}
          {(v.s !== start.s || v.x !== start.x || v.y !== start.y) && <button type="button" className={steuer} onClick={() => setSicht(null)}>Fit island</button>}
        </div>
        {kopfRechts && <div className="absolute left-2 top-2 z-20">{kopfRechts}</div>}
        <LogoEcke />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ Die Liste neben der Karte */

function Liste({ daten, teams, solo, eigenes, ziehbar, gewaehlt, beimGreifen, listeRef }: {
  daten: DropKartenDaten; teams: DropKartenTeam[]; solo: boolean; eigenes: string | null;
  ziehbar: (schluessel: string) => boolean; gewaehlt: string | null;
  beimGreifen: (schluessel: string, e: React.PointerEvent) => void;
  listeRef: React.MutableRefObject<HTMLDivElement | null>;
}) {
  const [suche, setSuche] = useState('');
  const je = useMemo(() => belegung(teams), [teams]);
  const q = suche.trim().toLowerCase();
  const liste = teams.filter((t) => !q || teamText(t).toLowerCase().includes(q))
    .sort((a, b) => Number(b.schluessel === eigenes) - Number(a.schluessel === eigenes) || Number(Boolean(a.form)) - Number(Boolean(b.form)) || teamText(a).localeCompare(teamText(b)));
  const platziert = teams.filter((t) => t.form).length;
  return (
    <div ref={listeRef} className="flex min-w-0 flex-col rounded-2xl border border-zinc-800 bg-zinc-950/60 p-2 lg:max-h-[min(78vh,56rem)]">
      <input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder={`Search ${solo ? 'players' : 'teams'}…`}
        className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-sm text-slate-100 placeholder:text-slate-600 focus:border-sky-500 focus:outline-none" />
      <p className="px-1 pb-1 pt-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">{platziert}/{teams.length} on the map</p>
      <ul className="max-h-72 min-h-0 flex-1 overflow-y-auto lg:max-h-none">
        {liste.map((t) => {
          const f = t.form ? daten.formen.find((x) => x.id === t.form) : null;
          const rot = f ? (je.get(f.id)?.length ?? 0) > 1 : false;
          const darf = ziehbar(t.schluessel);
          const ich = t.schluessel === eigenes;
          return (
            <li key={t.schluessel} data-name={t.schluessel}
              onPointerDown={darf ? (e) => beimGreifen(t.schluessel, e) : undefined}
              style={darf ? { touchAction: 'pan-y' } : undefined}
              className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition ${darf ? 'cursor-grab hover:bg-white/[0.06]' : ''}
                ${gewaehlt === t.schluessel ? 'bg-amber-400/15 ring-1 ring-amber-400/70' : ich ? 'bg-sky-500/10 ring-1 ring-sky-500/50' : ''}`}>
              {darf && <span className="text-slate-600" aria-hidden>⠿</span>}
              <span className={`min-w-0 flex-1 ${f ? 'text-slate-500' : 'font-semibold text-slate-100'}`}>
                {ich && <span className="mr-1 rounded bg-sky-500 px-1 text-[10px] font-bold uppercase text-zinc-950">You</span>}
                {t.kapitaen ? (
                  <>
                    <span className="block truncate">{t.kapitaen}{t.name ? <span className="font-normal text-slate-500"> · {t.name}</span> : null}</span>
                    <span className="block truncate text-[11px] font-normal text-slate-500">with {t.spieler.filter((n) => n !== t.kapitaen).join(', ')}</span>
                  </>
                ) : (
                  <>
                    {t.name ? <span className="block truncate">{t.name}</span> : null}
                    {(t.name ? t.spieler : [teamText(t)]).map((n) => <span key={n} className={`block truncate ${t.name ? 'text-xs' : ''}`}>{n}</span>)}
                  </>
                )}
              </span>
              {f && (
                <span className={`flex shrink-0 items-center gap-1 text-[10px] font-bold uppercase ${rot ? 'text-rose-300' : 'text-slate-500'}`}>
                  {rot && <span className="h-1.5 w-1.5 rounded-full bg-red-500" aria-label="contested" />}
                  {formName(f, daten.formen.indexOf(f))}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------ Formen bearbeiten (versteckter Modus) */

function FormenBearbeiten({ daten, teams, host, fertig }: { daten: DropKartenDaten; teams: DropKartenTeam[]; host: DropHost; fertig: () => void }) {
  const [entwurf, setEntwurf] = useState<DropFlaeche[] | null>(null);
  const [modus, setModus] = useState<ZModus>('waehlen');
  const [quadrat, setQuadrat] = useState(false);
  const [wahl, setWahl] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const uhr = useRef<number | null>(null);
  const formen = entwurf ?? daten.formen;
  const [start] = useState(() => { const a = formenAusschnitt(daten.formen); return { x0: a.x, y0: a.y, x1: a.x + a.s, y1: a.y + a.s }; });
  const je = belegung(teams);
  const gewaehlt = formen.find((f) => f.id === wahl) ?? null;

  const aendern = (neu: DropFlaeche[]) => {
    setEntwurf(neu);
    setStatus('Saving…');
    if (uhr.current !== null) window.clearTimeout(uhr.current);
    uhr.current = window.setTimeout(async () => {
      uhr.current = null;
      const ok = await host.speichern(neu);
      setStatus(ok ? 'Saved ✓' : '⚠ Not saved');
      if (ok) setEntwurf(null);
    }, 700);
  };
  const loeschen = () => {
    if (!gewaehlt) return;
    const auf = je.get(gewaehlt.id)?.length ?? 0;
    if (auf && !window.confirm(`Delete this spot? ${auf} on it lose${auf === 1 ? 's' : ''} their spot.`)) return;
    aendern(formen.filter((f) => f.id !== gewaehlt.id));
    setWahl(null);
  };
  const zForm: ZForm[] = formen.map((f) => ({ id: f.id, punkte: f.punkte, teams: (je.get(f.id) ?? []).map((t) => t.spieler) }));
  const werkzeug = (m: ZModus, titel: string) => (
    <button type="button" onClick={() => setModus(m)} aria-pressed={modus === m}
      className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${modus === m ? 'bg-sky-500 text-zinc-950' : 'text-slate-300 hover:text-sky-300'}`}>{titel}</button>
  );
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-full border border-zinc-700 bg-zinc-950 p-1" role="toolbar" aria-label="Shape tools">
          {werkzeug('waehlen', 'Select / move')}
          {werkzeug('rechteck', '+ Rectangle')}
        </div>
        <label className="flex items-center gap-1.5 text-xs text-slate-300">
          <input type="checkbox" checked={quadrat} onChange={(e) => setQuadrat(e.target.checked)} className="accent-sky-500" /> Square
        </label>
        <button type="button" className={klein}
          onClick={() => { if (window.confirm('Reset the spots to the standard set? Your own spots are replaced; teams on a removed spot lose it.')) { setEntwurf(null); setWahl(null); void host.standard(); } }}>
          ↺ Reset to standard
        </button>
        <button type="button" className={`${klein} border-sky-500/60 text-sky-300`} onClick={fertig}>Done</button>
        {status && <span className="text-xs text-slate-400">{status}</span>}
      </div>
      {gewaehlt ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-2">
          <input aria-label="Spot name" value={gewaehlt.name ?? ''} maxLength={32} placeholder={formName(gewaehlt, formen.indexOf(gewaehlt))}
            onChange={(e) => aendern(formen.map((f) => (f.id === gewaehlt.id ? { ...f, name: e.target.value } : f)))}
            className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-sm text-slate-100 focus:border-sky-400 focus:outline-none" />
          <button type="button" className={`${klein} border-rose-500/50 text-rose-300`} onClick={loeschen}>Delete spot</button>
        </div>
      ) : (
        <p className="text-[11px] text-slate-500">{modus === 'rechteck' ? `Drag on the map to draw a ${quadrat ? 'square' : 'rectangle'}.` : 'Tap a spot to select it (rename, delete), drag it to move, drag a corner to resize.'}</p>
      )}
      <div className="relative mx-auto" style={{ maxWidth: 'min(100%, calc(100vh - 9rem))' }}>
      <Zeichenflaeche bild={daten.bild} formen={zForm} wahl={wahl} modus={modus} leerDunkel ausschnitt={start} logo={false}
        onWahl={setWahl}
        onNeueForm={(punkte: DP[]) => {
          const xs = punkte.map((q) => q.x), ys = punkte.map((q) => q.y);
          let x0 = Math.min(...xs), y0 = Math.min(...ys), x1 = Math.max(...xs), y1 = Math.max(...ys);
          if (quadrat) { const s = Math.max(x1 - x0, y1 - y0); x1 = Math.min(100, x0 + s); y1 = Math.min(100, y0 + s); x0 = x1 - s; y0 = y1 - s; }
          const id = neueFlaechenId(formen);
          aendern([...formen, { id, punkte: rechteckEcken({ x0, y0, x1, y1 }) }]);
          setWahl(id); setModus('waehlen');
        }}
        onFormAendern={(id, punkte) => {
          // Bleibt ein Rechteck (beim Quadrat: gleiche Seiten).
          const xs = punkte.map((q) => q.x), ys = punkte.map((q) => q.y);
          let k = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
          if (quadrat) { const s = Math.max(k.x1 - k.x0, k.y1 - k.y0); k = { ...k, x1: k.x0 + s, y1: k.y0 + s }; }
          aendern(formen.map((f) => (f.id === id ? { ...f, punkte: rechteckEcken(k) } : f)));
        }}
        onLoeschen={loeschen}
        onModus={(m) => setModus(m === 'polygon' ? 'rechteck' : m)} />
        <LogoEcke />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ Das Ganze */

export default function DropKarte({ daten, solo, ansicht, eigenes = null, beanspruchen, host, laeuft = false, kopf, ohneRecht }: {
  daten: DropKartenDaten;
  solo: boolean;
  ansicht: 'host' | 'spieler' | 'zuschauer';
  /** Spieler: das eigene Team (schluessel). */
  eigenes?: string | null;
  beanspruchen?: (form: string | null) => Promise<boolean>;
  host?: DropHost;
  laeuft?: boolean;
  /** Steht in der Spieleransicht ueber dem Hinweis. */
  kopf?: ReactNode;
  /** Wer keine Stelle waehlen darf (nicht angemeldet, Epic nicht bestaetigt …): warum - die Karte bleibt nur zum Anschauen. */
  ohneRecht?: ReactNode;
}) {
  const istHost = ansicht === 'host' && Boolean(host);
  // Bei Teams nur der Kapitaen (daten.eigenesDarf); bei Solos jeder fuer sich.
  const darfSelbst = ansicht === 'spieler' && Boolean(eigenes && beanspruchen) && !daten.gesperrt && daten.eigenesDarf !== false;
  // Gesetzt, aber vom Server noch nicht bestaetigt - so springt nach dem Loslassen nichts zurueck.
  /*
   * Optimistisch (Betreiber, 30.11.2026: "nach dem ersten Namen blockiert es"): ein gesetzter Name steht sofort da, gespeichert wird im Hintergrund
   * der Reihe nach (eine Warteschlange - nie zwei Saves zugleich, nie ein Ziehen blockiert). Der lokale Wert gilt, bis sein Save fertig ist (dann
   * hat der Aufrufer die frischen Daten schon geholt); ein fehlgeschlagener Save zeigt "Not saved - Retry" statt die Karte anzuhalten.
   */
  const [lokal, setLokal] = useState<Record<string, { form: string | null; nr: number }>>({});
  const [offen, setOffen] = useState<Record<string, string | null>>({});
  const teams = useMemo(() => daten.teams.map((t) => (t.schluessel in lokal ? { ...t, form: lokal[t.schluessel].form } : t)), [daten.teams, lokal]);
  const [bearbeiten, setBearbeiten] = useState(false);
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);
  const [landen, setLanden] = useState<string | null>(null);
  const [fehler, setFehler] = useState('');
  const [zug, setZug] = useState<{ team: string; sx: number; sy: number; cx: number; cy: number; los: boolean; ziel: string | null; weg: boolean } | null>(null);
  const griffRef = useRef<FlaecheGriff | null>(null);
  const listeRef = useRef<HTMLDivElement | null>(null);
  const wegRef = useRef<HTMLDivElement | null>(null);

  // Nie vom Speichern abhaengig: waehrend ein Save laeuft, darf weiter gezogen werden.
  const ziehbar = useCallback((k: string) => (istHost ? true : darfSelbst && k === eigenes), [istHost, darfSelbst, eigenes]);

  const schlange = useRef<Promise<void>>(Promise.resolve());
  const zaehler = useRef(0);
  const speichernRef = useRef({ istHost, host, beanspruchen });
  useEffect(() => { speichernRef.current = { istHost, host, beanspruchen }; }, [istHost, host, beanspruchen]);
  const setzen = useCallback((team: string, form: string | null) => {
    const nr = ++zaehler.current;
    setFehler('');
    setLokal((l) => ({ ...l, [team]: { form, nr } }));
    setOffen((o) => { const n = { ...o }; delete n[team]; return n; });
    schlange.current = schlange.current.then(async () => {
      const sp = speichernRef.current;
      let ok = false;
      try { ok = sp.istHost ? await sp.host!.teamSetzen(team, form) : await sp.beanspruchen!(form); } catch { ok = false; }
      // Nur loesen, wenn seither kein neuerer Wert fuer dieses Team gesetzt wurde.
      setLokal((l) => { if (l[team]?.nr !== nr) return l; const n = { ...l }; delete n[team]; return n; });
      if (!ok) setOffen((o) => ({ ...o, [team]: form }));
    });
    return schlange.current;
  }, []);

  // Ziehen ueber das ganze Fenster (Maus und Touch): Ziel unter dem Zeiger, beim Loslassen setzen, verschieben oder herunternehmen.
  // Die Handler kommen sofort beim Greifen ans Fenster (nicht erst nach dem naechsten Zeichnen) - sonst ginge ein schneller Klick verloren.
  const zugRef = useRef(zug);
  const teamsRef = useRef(teams);
  const setzenRef = useRef(setzen);
  const gewaehltRef = useRef(gewaehlt);
  useEffect(() => { teamsRef.current = teams; setzenRef.current = setzen; gewaehltRef.current = gewaehlt; }, [teams, setzen, gewaehlt]);
  const abraeumen = useRef<(() => void) | null>(null);
  useEffect(() => () => abraeumen.current?.(), []);

  const greifen = (team: string, e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    if (e.pointerType === 'mouse') e.preventDefault();
    setLanden(null);
    abraeumen.current?.();
    const start = { team, sx: e.clientX, sy: e.clientY, cx: e.clientX, cy: e.clientY, los: false, ziel: null as string | null, weg: false };
    zugRef.current = start;
    setZug(start);
    const drueber = (el: HTMLElement | null, x: number, y: number) => { const r = el?.getBoundingClientRect(); return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; };
    const bewegt = (ev: PointerEvent) => {
      const z = zugRef.current;
      if (!z) return;
      const los = z.los || Math.hypot(ev.clientX - z.sx, ev.clientY - z.sy) > 6;
      const weg = los && (drueber(wegRef.current, ev.clientX, ev.clientY) || drueber(listeRef.current, ev.clientX, ev.clientY));
      const neu = { ...z, cx: ev.clientX, cy: ev.clientY, los, weg, ziel: los && !weg ? (griffRef.current?.formBei(ev.clientX, ev.clientY) ?? null) : null };
      zugRef.current = neu;
      setZug(neu);
      if (los && ev.cancelable) ev.preventDefault();
    };
    const los = () => {
      const z = zugRef.current;
      abraeumen.current?.();
      zugRef.current = null;
      setZug(null);
      if (!z) return;
      const t = teamsRef.current.find((x) => x.schluessel === z.team);
      if (!z.los) {
        // Nur angetippt. Ist schon ein anderer Name gewaehlt und steht der angetippte auf einer Form, gilt das Tippen der Form (dorthin setzen) -
        // sonst waehlt das Tippen diesen Namen (danach eine Form antippen).
        const g = gewaehltRef.current;
        if (g && g !== z.team && t?.form) { void setzenRef.current(g, t.form); setGewaehlt(null); }
        else setGewaehlt(g === z.team ? null : z.team);
      }
      else if (z.ziel) { if (t?.form !== z.ziel) void setzenRef.current(z.team, z.ziel); setGewaehlt(null); }
      else if (z.weg && t?.form) { void setzenRef.current(z.team, null); setGewaehlt(null); }
    };
    window.addEventListener('pointermove', bewegt, { passive: false });
    window.addEventListener('pointerup', los);
    window.addEventListener('pointercancel', los);
    abraeumen.current = () => {
      window.removeEventListener('pointermove', bewegt);
      window.removeEventListener('pointerup', los);
      window.removeEventListener('pointercancel', los);
      abraeumen.current = null;
    };
  };
  const tippen = (form: string) => {
    if (istHost && gewaehlt) { void setzen(gewaehlt, form); setGewaehlt(null); return; }
    if (darfSelbst) setLanden(form);
  };

  if (!daten.bild) return <p className="text-sm text-slate-400">No map picked yet.</p>;
  if (!daten.formen.length && !istHost) return <p className="text-sm text-slate-400">The host has not set up the drop spots yet.</p>;

  const mein = teams.find((t) => t.schluessel === eigenes) ?? null;
  const meineForm = mein?.form ? daten.formen.find((f) => f.id === mein.form) ?? null : null;
  const umkaempft = [...belegung(teams).values()].filter((l) => l.length > 1).length;
  const gezogen = zug?.los ? teams.find((t) => t.schluessel === zug.team) : null;
  const landenForm = landen ? daten.formen.find((f) => f.id === landen) ?? null : null;

  return (
    <div className="space-y-3">
      {ansicht === 'spieler' && kopf}
      <SperrHinweis gesperrt={daten.gesperrt} solo={solo} />
      {ansicht === 'spieler' && !mein && ohneRecht && (
        <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-sm text-amber-100">{ohneRecht}</div>
      )}
      {istHost && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={laeuft} className={daten.gesperrt ? `${klein} border-amber-400 text-amber-300` : klein} onClick={() => void host!.sperren(!daten.gesperrt)}>
            {daten.gesperrt ? '🔓 Unlock map' : '🔒 Lock map'}
          </button>
          {host!.leeren && (
            <button type="button" disabled={laeuft || !teams.some((t) => t.form)} className={klein}
              onClick={() => { if (window.confirm(`Take every ${solo ? 'player' : 'team'} off the map? The spots stay.`)) void host!.leeren!(); }}>Empty map</button>
          )}
          <button type="button" className={`${klein} ${bearbeiten ? 'border-sky-500 bg-sky-500 text-zinc-950 hover:text-zinc-950' : ''}`} aria-pressed={bearbeiten}
            onClick={() => setBearbeiten(!bearbeiten)}>✎ Edit shapes</button>
          <span className="text-xs text-slate-500">{daten.formen.length} spots{daten.standard ? ' (standard)' : ''} · <span className={umkaempft ? 'text-rose-300' : ''}>{umkaempft} contested</span></span>
        </div>
      )}
      {mein && ansicht === 'spieler' && (
        <p className="text-sm text-slate-300">
          {meineForm ? <>{solo ? 'Your' : 'Your team’s'} spot: <b className="text-slate-100">{formName(meineForm, daten.formen.indexOf(meineForm))}</b>{(belegung(teams).get(meineForm.id)?.length ?? 0) > 1 && <span className="text-rose-300"> - contested</span>}. </> : null}
          {darfSelbst ? 'Drag your name from the list onto a spot (or tap a spot).' : null}
          {mein.kapitaen && daten.eigenesDarf === false && <span className="text-slate-400">Your team · {meineForm ? `claimed by ${mein.kapitaen}` : 'no spot yet'}. Only <b className="text-slate-200">{mein.kapitaen}</b> (who registered your team) can move your team&apos;s spot.</span>}
        </p>
      )}
      {fehler && <p className="text-sm text-rose-300">{fehler}</p>}
      {Object.keys(offen).length > 0 && (
        <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-100">
          ⚠ {Object.keys(offen).length} change{Object.keys(offen).length === 1 ? '' : 's'} not saved.
          <button type="button" className="ml-2 font-bold underline" onClick={() => { for (const [t, f] of Object.entries(offen)) void setzen(t, f); }}>Retry</button>
        </p>
      )}
      {gewaehlt && istHost && (
        <p className="rounded-lg border border-amber-400/50 bg-amber-400/10 px-3 py-1.5 text-xs text-amber-100">
          Tap a spot for <b>{teamText(teams.find((t) => t.schluessel === gewaehlt) ?? { spieler: [] })}</b>.
          {teams.find((t) => t.schluessel === gewaehlt)?.form && <button type="button" className="ml-2 underline" onClick={() => { void setzen(gewaehlt, null); setGewaehlt(null); }}>Remove from map</button>}
          <button type="button" className="ml-2 underline" onClick={() => setGewaehlt(null)}>Cancel</button>
        </p>
      )}
      {landenForm && darfSelbst && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-sky-500/50 bg-sky-500/10 px-3 py-2 text-sm text-sky-100">
          Land on <b>{formName(landenForm, daten.formen.indexOf(landenForm))}</b>?
          <button type="button" className={gold} disabled={laeuft} onClick={() => { void setzen(eigenes!, landenForm.id); setLanden(null); }}>Land here</button>
          <button type="button" className={klein} onClick={() => setLanden(null)}>Cancel</button>
        </div>
      )}

      {istHost && bearbeiten ? (
        <FormenBearbeiten daten={daten} teams={teams} host={host!} fertig={() => setBearbeiten(false)} />
      ) : (
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_17rem]">
          <Flaeche daten={daten} teams={teams} hervor={zug?.ziel ?? null} ziel={landen} eigenes={eigenes} ziehbar={ziehbar}
            beimGreifen={greifen} beimTippen={tippen} griffRef={griffRef} />
          <Liste daten={daten} teams={teams} solo={solo} eigenes={ansicht === 'spieler' ? eigenes : null} ziehbar={ziehbar}
            gewaehlt={gewaehlt} beimGreifen={greifen} listeRef={listeRef} />
        </div>
      )}

      {/* Beim Ziehen: der Name folgt dem Zeiger; "Remove" erscheint nur, wenn der Name schon auf der Karte steht. */}
      {gezogen && (
        <>
          <div className="pointer-events-none fixed z-[90] -translate-x-1/2 -translate-y-1/2 rounded-md bg-zinc-950/90 px-2 py-1 text-xs font-bold text-white shadow-lg ring-1 ring-sky-400"
            style={{ left: zug!.cx, top: zug!.cy }}>
            {kartenText(gezogen)}{zug!.ziel ? ` → ${formName(daten.formen.find((f) => f.id === zug!.ziel), daten.formen.findIndex((f) => f.id === zug!.ziel))}` : ''}
          </div>
          {gezogen.form && (
            <div ref={wegRef} className={`fixed bottom-4 left-1/2 z-[80] -translate-x-1/2 rounded-full border-2 border-dashed px-6 py-3 text-sm font-bold shadow-xl ${zug!.weg ? 'border-rose-400 bg-rose-500/30 text-rose-100' : 'border-rose-500/60 bg-zinc-950/90 text-rose-200'}`}>
              🗑 Drop here to remove from the map
            </div>
          )}
        </>
      )}
    </div>
  );
}
