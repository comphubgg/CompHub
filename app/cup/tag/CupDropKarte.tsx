'use client';

/*
 * Die Drop Map des Cup-Tags (Betreiber, 30.11.2026) - fuer die Admin-Vorschau (/admin/juanito/cup) und spaeter den echten Cup-Tag auf /cup.
 *
 *   Admin:   Schloss (Lock / Unlock map), Teams ziehen oder Team waehlen und auf die Karte tippen, einzeln oder alles zuruecksetzen.
 *            Gesperrt bleibt die Karte auch fuer den Admin unberuehrt - wie im Karten-Werkzeug (app/maps: "zum Verteilen erst das Schloss oeffnen").
 *   Spieler: genau die Ansicht eines angemeldeten Spielers - Hinweis offen/gesperrt, die Karte wie jede Turnierkarte (app/globals-solos/Bausteine
 *            Karte) mit dem eigenen Team hervorgehoben und "Move my team" (gesperrt: aus).
 *
 * Eine Stelle mit einem Team ist dunkel, ab zwei Teams rot (umkaempft) - die Formen rechnet der Server (lib/dropKarte formenAusStellen).
 */

import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Karte } from '@/app/globals-solos/Bausteine';
import type { SolosFenster } from '@/lib/globalsSolos';
import type { CupTagDrop, P } from './typen';
import { karte, goldKnopf, randKnopf, kleinKnopf, teamName } from './stil';

export interface DropAktionen {
  sperren?: (zu: boolean) => Promise<void>;
  setzen: (schluessel: string, p: P) => Promise<boolean>;
  zuruecksetzen?: (schluessel?: string) => Promise<void>;
}

/** Der Hinweis ueber der Karte - so sieht ihn jeder Spieler. */
export function SperrHinweis({ gesperrt, solo }: { gesperrt: boolean; solo: boolean }) {
  return gesperrt ? (
    <div className="flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-100">
      <span className="text-lg leading-none" aria-hidden>🔒</span>
      <p><b>Drop map locked.</b> Drop spots are final - land on your marked spot. Breaking it means disqualification.</p>
    </div>
  ) : (
    <div className="flex items-start gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100">
      <span className="text-lg leading-none" aria-hidden>🔓</span>
      <p><b>Drop map open.</b> Claim or move your {solo ? '' : 'team’s '}spot until the admin locks the map. One {solo ? 'player' : 'team'} = dark, two or more = red (contested).</p>
    </div>
  );
}

/* ------------------------------------------------------------ Die Flaeche zum Ziehen und Setzen */

/** Der Ausschnitt um alle Stellen (quadratisch, mit Rand) - die ganze Karte hat viel Meer. */
function ausschnitt(drop: CupTagDrop) {
  const pkt = drop.teams.flatMap((t) => [t.original, t.punkt]).filter((p): p is P => Boolean(p));
  const ecken = drop.formen.flatMap((f) => f.punkte);
  const alle = [...pkt, ...ecken];
  if (!alle.length) return { x: 0, y: 0, s: 100 };
  const rand = 5;
  const x0 = Math.max(0, Math.min(...alle.map((p) => p.x)) - rand); const x1 = Math.min(100, Math.max(...alle.map((p) => p.x)) + rand);
  const y0 = Math.max(0, Math.min(...alle.map((p) => p.y)) - rand); const y1 = Math.min(100, Math.max(...alle.map((p) => p.y)) + rand);
  const s = Math.min(100, Math.max(40, x1 - x0, y1 - y0));
  return { x: Math.min(Math.max(0, (x0 + x1) / 2 - s / 2), 100 - s), y: Math.min(Math.max(0, (y0 + y1) / 2 - s / 2), 100 - s), s };
}

function Flaeche({ drop, wahl, beweglich, beiWahl, beiSetzen, nur }: {
  drop: CupTagDrop;
  wahl: string | null;
  /** Darf dieses Team gezogen werden? */
  beweglich: (schluessel: string) => boolean;
  beiWahl: (schluessel: string | null) => void;
  beiSetzen: (schluessel: string, p: P) => void;
  /** Nur diese Teams als Punkte zeigen (Spieler: das eigene). */
  nur?: string | null;
}) {
  const svg = useRef<SVGSVGElement | null>(null);
  // Der Ausschnitt bleibt fest, solange die Daten dieselben Teams haben - sonst springt die Karte beim Ziehen.
  const [fest] = useState(() => ausschnitt(drop));
  const [zug, setZug] = useState<{ schluessel: string; p: P; start: P; bewegt: boolean } | null>(null);
  const m = fest.s / 100;
  const punktBei = (e: { clientX: number; clientY: number }): P | null => {
    const r = svg.current?.getBoundingClientRect();
    if (!r || !r.width) return null;
    const x = fest.x + ((e.clientX - r.left) / r.width) * fest.s;
    const y = fest.y + ((e.clientY - r.top) / r.height) * fest.s;
    return { x: Math.round(Math.min(100, Math.max(0, x)) * 100) / 100, y: Math.round(Math.min(100, Math.max(0, y)) * 100) / 100 };
  };
  const gewaehlt = drop.teams.find((t) => t.schluessel === wahl) ?? null;
  const zeigen = drop.teams.filter((t) => t.punkt && (!nur || t.schluessel === nur));
  return (
    <svg ref={svg} viewBox={`${fest.x} ${fest.y} ${fest.s} ${fest.s}`}
      className={`block aspect-square w-full select-none rounded-2xl border border-zinc-800 bg-[#0b3a66] ${wahl && beweglich(wahl) ? 'cursor-crosshair' : ''}`}
      onClick={(e) => {
        if (!wahl || !beweglich(wahl)) return;
        const p = punktBei(e);
        if (p) beiSetzen(wahl, p);
      }}>
      {drop.bild && <image href={drop.bild} x="0" y="0" width="100" height="100" preserveAspectRatio="none" />}
      {drop.formen.map((f, i) => (
        <polygon key={i} points={f.punkte.map((q) => `${q.x},${q.y}`).join(' ')}
          fill={f.teams > 1 ? 'rgba(255,0,0,0.4)' : 'rgba(0,0,0,0.4)'} stroke={f.teams > 1 ? '#d32f2f' : '#000'} strokeWidth={0.18 * m}>
          <title>{`${f.teams > 1 ? 'Contested: ' : ''}${f.spieler.join(', ')}`}</title>
        </polygon>
      ))}
      {zeigen.map((t) => {
        const ist = t.schluessel === wahl;
        const p = zug?.schluessel === t.schluessel ? zug.p : t.punkt!;
        const farbe = t.quelle === 'ort' ? '#a78bfa' : t.quelle === 'verschoben' ? '#38bdf8' : '#f8fafc';
        return (
          <g key={t.schluessel}>
            {/* Die Trefferflaeche ist groesser als der Punkt - auf dem Handy trifft der Finger sonst nicht. */}
            <circle cx={p.x} cy={p.y} r={1.9 * m} fill="transparent"
              style={{ touchAction: beweglich(t.schluessel) ? 'none' : 'auto', cursor: beweglich(t.schluessel) ? 'grab' : 'pointer' }}
              onClick={(e) => { e.stopPropagation(); }}
              onPointerDown={(e) => {
                e.stopPropagation();
                if (!beweglich(t.schluessel)) { beiWahl(ist ? null : t.schluessel); return; }
                (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                setZug({ schluessel: t.schluessel, p: t.punkt!, start: t.punkt!, bewegt: false });
              }}
              onPointerMove={(e) => {
                if (zug?.schluessel !== t.schluessel) return;
                const q = punktBei(e);
                if (!q) return;
                const bewegt = zug.bewegt || Math.hypot(q.x - zug.start.x, q.y - zug.start.y) > 0.4 * m;
                setZug({ ...zug, p: bewegt ? q : zug.p, bewegt });
              }}
              onPointerUp={() => {
                if (zug?.schluessel !== t.schluessel) return;
                const z = zug;
                setZug(null);
                if (z.bewegt) { beiWahl(t.schluessel); beiSetzen(t.schluessel, z.p); } else beiWahl(ist ? null : t.schluessel);
              }}
              onPointerCancel={() => setZug(null)}>
              <title>{teamName(t.spieler)}</title>
            </circle>
            <circle cx={p.x} cy={p.y} r={(ist ? 1.15 : 0.7) * m} fill={ist ? '#fbbf24' : farbe}
              stroke={t.umkaempft ? '#dc2626' : '#09090b'} strokeWidth={(t.umkaempft ? 0.32 : 0.22) * m} pointerEvents="none" />
          </g>
        );
      })}
      {gewaehlt?.punkt && (
        <text x={(zug?.schluessel === gewaehlt.schluessel ? zug.p : gewaehlt.punkt).x} y={(zug?.schluessel === gewaehlt.schluessel ? zug.p : gewaehlt.punkt).y - 1.8 * m}
          textAnchor="middle" fontSize={2.3 * m} fontWeight={800} fill="#fde68a" stroke="#09090b" strokeWidth={0.45 * m} paintOrder="stroke" pointerEvents="none">
          {teamName(gewaehlt.spieler).slice(0, 28)}
        </text>
      )}
    </svg>
  );
}

/* ------------------------------------------------------------ Admin */

function AdminAnsicht({ drop, gesperrt, solo, aktionen, laeuft }: { drop: CupTagDrop; gesperrt: boolean; solo: boolean; aktionen: DropAktionen; laeuft: boolean }) {
  const [wahl, setWahl] = useState<string | null>(null);
  const [suche, setSuche] = useState('');
  const umkaempft = drop.teams.filter((t) => t.umkaempft).length;
  const verschoben = drop.teams.filter((t) => t.quelle === 'verschoben').length;
  const ausOrt = drop.teams.filter((t) => t.quelle === 'ort');
  const ohne = drop.teams.filter((t) => !t.punkt);
  const liste = useMemo(() => {
    const q = suche.trim().toLowerCase();
    return [...drop.teams].filter((t) => !q || t.spieler.some((n) => n.toLowerCase().includes(q)))
      .sort((a, b) => Number(b.umkaempft) - Number(a.umkaempft) || teamName(a.spieler).localeCompare(teamName(b.spieler)));
  }, [drop.teams, suche]);
  const gewaehlt = drop.teams.find((t) => t.schluessel === wahl) ?? null;
  const wort = solo ? 'player' : 'team';
  return (
    <div className="space-y-4">
      <SperrHinweis gesperrt={gesperrt} solo={solo} />
      <div className="flex flex-wrap items-center gap-2">
        {aktionen.sperren && (
          <button type="button" disabled={laeuft} className={gesperrt ? goldKnopf : randKnopf}
            onClick={() => void aktionen.sperren!(!gesperrt)}>{gesperrt ? '🔓 Unlock map' : '🔒 Lock map'}</button>
        )}
        {aktionen.zuruecksetzen && (
          <button type="button" disabled={laeuft || (!verschoben && !gesperrt)} className={randKnopf}
            onClick={() => { if (window.confirm('Reset the preview? Every team goes back to its landing spot and the map unlocks.')) void aktionen.zuruecksetzen!(); }}>
            ↺ Reset to original
          </button>
        )}
        <span className="text-xs text-slate-400">
          {drop.formen.length} spots · <span className="text-rose-300">{umkaempft} {wort}s contested</span> · {verschoben} moved
        </span>
      </div>
      <p className="text-xs text-slate-400">
        {gesperrt
          ? 'The map is locked - unlock it to move teams (locked spots stay untouched, also for the admin).'
          : `Drag a dot to another spot - or pick a ${wort} in the list (or tap its dot), then tap the map.`}
      </p>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div>
          <Flaeche drop={drop} wahl={wahl} beweglich={() => !gesperrt && !laeuft} beiWahl={setWahl}
            beiSetzen={(k, p) => { void aktionen.setzen(k, p); }} />
          <p className="mt-2 text-[11px] text-slate-500">
            <span className="text-slate-200">●</span> landing spot from the replays · <span className="text-sky-300">●</span> moved · <span className="text-violet-300">●</span> no landing data - spot from the POI list · red ring / red spot = contested · <span className="text-amber-300">●</span> selected
          </p>
        </div>
        <div className="min-w-0">
          {gewaehlt && (
            <div className="mb-3 rounded-xl border border-amber-400/50 bg-amber-400/10 px-3 py-2.5 text-sm">
              <p className="font-bold text-amber-200">{teamName(gewaehlt.spieler)}</p>
              <p className="mt-0.5 text-xs text-slate-300">
                {gewaehlt.quelle === 'verschoben' ? 'Moved by the admin' : gewaehlt.quelle === 'ort' ? 'No landing data - spot from the POI list' : `Landing spot from ${gewaehlt.landungen} landing${gewaehlt.landungen === 1 ? '' : 's'}`}
                {gewaehlt.umkaempft ? ' · contested' : ''}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {!gesperrt && <span className="text-[11px] text-amber-200/90">Tap the map to move it.</span>}
                {gewaehlt.quelle === 'verschoben' && aktionen.zuruecksetzen && !gesperrt && (
                  <button type="button" disabled={laeuft} className={kleinKnopf} onClick={() => void aktionen.zuruecksetzen!(gewaehlt.schluessel)}>Back to landing spot</button>
                )}
                <button type="button" className={kleinKnopf} onClick={() => setWahl(null)}>Deselect</button>
              </div>
            </div>
          )}
          <input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder={`Search ${wort}s…`}
            className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-amber-400 focus:outline-none" />
          <ul className="mt-2 max-h-[22rem] overflow-y-auto rounded-xl border border-zinc-800 text-sm lg:max-h-[34rem]">
            {liste.map((t) => (
              <li key={t.schluessel}>
                <button type="button" onClick={() => setWahl(wahl === t.schluessel ? null : t.schluessel)}
                  className={`flex w-full items-center gap-2 border-b border-zinc-800/70 px-3 py-1.5 text-left transition hover:bg-white/[0.04] ${wahl === t.schluessel ? 'bg-amber-400/10' : ''}`}>
                  <span className={`h-2 w-2 shrink-0 rounded-full ${t.umkaempft ? 'bg-red-500' : t.quelle === 'ort' ? 'bg-violet-400' : t.quelle === 'verschoben' ? 'bg-sky-400' : 'bg-zinc-500'}`} aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-slate-200">{teamName(t.spieler)}</span>
                  {t.quelle === 'verschoben' && <span className="text-[10px] font-bold uppercase text-sky-300">moved</span>}
                  {t.quelle === 'ort' && <span className="text-[10px] font-bold uppercase text-violet-300">POI</span>}
                  {t.umkaempft && <span className="text-[10px] font-bold uppercase text-rose-300">contested</span>}
                </button>
              </li>
            ))}
          </ul>
          {(ausOrt.length > 0 || ohne.length > 0) && (
            <p className="mt-2 text-[11px] text-slate-500">
              {ausOrt.length > 0 && <>No landing data, spot from the POI list: {ausOrt.map((t) => teamName(t.spieler)).join(', ')}. </>}
              {ohne.length > 0 && <>No spot: {ohne.map((t) => teamName(t.spieler)).join(', ')}.</>}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ Spieler */

function SpielerAnsicht({ drop, gesperrt, solo, eigenes, aktionen, laeuft, kopf }: {
  drop: CupTagDrop; gesperrt: boolean; solo: boolean; eigenes: string | null; aktionen?: DropAktionen; laeuft: boolean; kopf?: ReactNode;
}) {
  const [waehlen, setWaehlen] = useState(false);
  const mein = drop.teams.find((t) => t.schluessel === eigenes) ?? null;
  const fenster = useMemo<SolosFenster>(() => ({ windowId: 'cup-tag', name: 'CompHub Cup drop map', art: 'finale', start: null, end: null, spieler: [], formen: drop.formen }), [drop.formen]);
  const wort = solo ? 'spot' : 'team';
  return (
    <div className="space-y-4">
      {kopf}
      <SperrHinweis gesperrt={gesperrt} solo={solo} />
      {mein && (
        <div className={`flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 ${mein.umkaempft ? 'border-rose-500/40 bg-rose-500/10' : 'border-sky-500/30 bg-sky-500/10'}`}>
          <p className="min-w-0 flex-1 text-sm text-slate-100">
            <b>{solo ? 'Your drop spot' : 'Your team’s drop spot'}</b>{mein.punkt ? '' : ': not set yet'}
            {mein.umkaempft && <span className="text-rose-200"> - contested: another {solo ? 'player' : 'team'} lands there too.</span>}
            {!mein.umkaempft && mein.punkt && <span className="text-slate-300"> - highlighted on the map.</span>}
          </p>
          <button type="button" className={goldKnopf} disabled={gesperrt || laeuft || !aktionen}
            title={gesperrt ? 'The admin locked the drop map' : undefined}
            onClick={() => setWaehlen(!waehlen)}>
            {gesperrt ? `🔒 Move my ${wort}` : waehlen ? 'Cancel' : `Move my ${wort}`}
          </button>
        </div>
      )}
      {waehlen && !gesperrt && mein && aktionen ? (
        <div>
          <p className="mb-2 text-xs text-slate-400">Tap the map where you land (or drag your dot). Red = someone else lands there too.</p>
          <Flaeche drop={drop} wahl={mein.schluessel} nur={mein.schluessel} beweglich={(k) => k === mein.schluessel && !laeuft} beiWahl={() => undefined}
            beiSetzen={async (k, p) => { if (await aktionen.setzen(k, p)) setWaehlen(false); }} />
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl">
          <Karte f={fenster} bild={drop.bild} rotAb={2} verteilen markiert={mein?.spieler} />
        </div>
      )}
    </div>
  );
}

/** Die Drop Map: Admin-Ansicht (Schloss, Verschieben) oder genau die Ansicht eines Spielers. */
export default function CupDropKarte({ drop, gesperrt, solo, ansicht, eigenes = null, aktionen, laeuft = false, kopf }: {
  drop: CupTagDrop;
  gesperrt: boolean;
  solo: boolean;
  ansicht: 'admin' | 'spieler';
  /** Spieleransicht: das eigene Team (schluessel). */
  eigenes?: string | null;
  aktionen?: DropAktionen;
  laeuft?: boolean;
  /** Spieleransicht: etwas ueber dem Hinweis (in der Vorschau die Wahl "You are"). */
  kopf?: ReactNode;
}) {
  if (!drop.bild) return <div className={karte}><p className="text-sm text-slate-400">No map picked yet.</p></div>;
  return ansicht === 'admin' && aktionen
    ? <AdminAnsicht drop={drop} gesperrt={gesperrt} solo={solo} aktionen={aktionen} laeuft={laeuft} />
    : <SpielerAnsicht drop={drop} gesperrt={gesperrt} solo={solo} eigenes={eigenes} aktionen={aktionen} laeuft={laeuft} kopf={kopf} />;
}
