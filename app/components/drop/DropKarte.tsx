'use client';

/*
 * DIE Drop Map fuer Veranstaltungen (Betreiber, 30.11.2026) - ein Baustein fuer die Creator-Sessions (/c/<slug>/<session> und /c/<slug>/manage),
 * den Cup-Tag des CompHub Cups (/cup) und die Admin-Vorschau (/admin/juanito/cup).
 *
 *   Formen:   der Standard-Satz der Insel ("wie bei Noble", lib/dropStandard) oder der eigene Satz der Veranstaltung. Gezeichnet mit denselben
 *             Bausteinen wie jede Turnierkarte: Ansicht = app/globals-solos/Bausteine Karte, Bearbeiten/Waehlen = die Zeichenflaeche des Karten-Editors
 *             (app/admin/alte-maps/bearbeiten/Zeichenflaeche). Ein Team = dunkel, zwei oder mehr = rot (umkaempft).
 *   Veranstalter (host): Formen waehlen, verschieben, an den Ecken umformen, umbenennen, loeschen, neue zeichnen (Rechteck/Polygon),
 *             "Reset to standard", Karte sperren/entsperren, ein Team auf eine Form setzen oder von ihr nehmen. Speichert von selbst.
 *   Spieler:  sieht, ob die Karte offen oder gesperrt ist, sein Team hervorgehoben, und beansprucht eine Form ("Claim a spot" / "Move my team");
 *             gesperrt geht das nicht.
 *   Zuschauer: nur die Karte.
 */

import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Karte } from '@/app/globals-solos/Bausteine';
import Zeichenflaeche, { type ZForm, type ZModus } from '@/app/admin/alte-maps/bearbeiten/Zeichenflaeche';
import type { SolosFenster } from '@/lib/globalsSolos';
import { neueFlaechenId, type DropFlaeche, type DP, type DropKartenTeam, type DropKartenDaten } from '@/lib/dropFlaechen';

export type { DropKartenTeam, DropKartenDaten };
export interface DropHost {
  speichern: (formen: DropFlaeche[]) => Promise<boolean>;
  standard: () => Promise<void>;
  sperren: (zu: boolean) => Promise<void>;
  teamSetzen: (schluessel: string, form: string | null) => Promise<boolean>;
  /** Alle Teams von den Formen nehmen (leere Karte). */
  leeren?: () => Promise<void>;
}

const gold = 'inline-flex items-center justify-center gap-2 rounded-full bg-amber-400 px-5 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40';
const rand = 'inline-flex items-center justify-center gap-2 rounded-full border border-zinc-700 bg-zinc-900/80 px-4 py-2 text-sm font-bold text-slate-200 transition hover:border-amber-400/70 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-40';
const klein = 'rounded-full border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-bold text-slate-200 transition hover:border-amber-400 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-40';

export const teamText = (t: { name?: string | null; spieler: string[] }) => t.name || t.spieler.join(' · ');
const formName = (f: DropFlaeche | null | undefined, i?: number) => f?.name || (i !== undefined ? `Spot ${i + 1}` : 'this spot');

/** Wie viele Teams je Form. */
function belegung(teams: DropKartenTeam[]) {
  const je = new Map<string, DropKartenTeam[]>();
  for (const t of teams) if (t.form) (je.get(t.form) ?? je.set(t.form, []).get(t.form)!).push(t);
  return je;
}

/** Der Hinweis ueber der Karte - so sieht ihn jeder Spieler. */
export function SperrHinweis({ gesperrt, solo }: { gesperrt: boolean; solo: boolean }) {
  return gesperrt ? (
    <div className="flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-100">
      <span className="text-lg leading-none" aria-hidden>🔒</span>
      <p><b>Drop map locked.</b> Drop spots are final - land on your marked spot.</p>
    </div>
  ) : (
    <div className="flex items-start gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100">
      <span className="text-lg leading-none" aria-hidden>🔓</span>
      <p><b>Drop map open.</b> Claim a spot for {solo ? 'yourself' : 'your team'} until the host locks the map. One {solo ? 'player' : 'team'} = dark, two or more = red (contested).</p>
    </div>
  );
}

/** Die Karte zum Anschauen (wie jede Turnierkarte), das eigene Team hervorgehoben. */
function Ansicht({ daten, markiert }: { daten: DropKartenDaten; markiert?: string[] }) {
  const fenster = useMemo<SolosFenster>(() => {
    const je = belegung(daten.teams);
    return {
      windowId: 'drop-karte', name: 'Drop map', art: 'finale', start: null, end: null, spieler: [],
      formen: daten.formen.map((f) => {
        const auf = je.get(f.id) ?? [];
        return { punkte: f.punkte, spieler: auf.flatMap((t) => t.spieler), teams: auf.length, gruppen: auf.map((t) => t.spieler) };
      }),
    };
  }, [daten.formen, daten.teams]);
  return (
    <div className="overflow-hidden rounded-2xl">
      <Karte f={fenster} bild={daten.bild} rotAb={2} verteilen markiert={markiert} leerDunkel />
    </div>
  );
}

/** Zeichenflaeche mit den Teams als Namen auf den Formen. */
function zFormen(formen: DropFlaeche[], teams: DropKartenTeam[]): ZForm[] {
  const je = belegung(teams);
  return formen.map((f) => ({ id: f.id, punkte: f.punkte, teams: (je.get(f.id) ?? []).map((t) => t.spieler) }));
}

/* ------------------------------------------------------------ Veranstalter */

function HostAnsicht({ daten, solo, host, laeuft }: { daten: DropKartenDaten; solo: boolean; host: DropHost; laeuft: boolean }) {
  // Der Entwurf gilt, bis der Server ihn gespeichert hat - so springt beim Ziehen nichts zurueck.
  const [entwurf, setEntwurf] = useState<DropFlaeche[] | null>(null);
  const [modus, setModus] = useState<ZModus>('waehlen');
  const [wahl, setWahl] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [teamWahl, setTeamWahl] = useState<string | null>(null);
  const [suche, setSuche] = useState('');
  const uhr = useRef<number | null>(null);
  const formen = entwurf ?? daten.formen;
  const je = belegung(daten.teams);
  const gewaehlt = formen.find((f) => f.id === wahl) ?? null;
  const wort = solo ? 'player' : 'team';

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
    if (auf && !window.confirm(`Delete this shape? ${auf} ${wort}${auf === 1 ? '' : 's'} on it lose their spot.`)) return;
    aendern(formen.filter((f) => f.id !== gewaehlt.id));
    setWahl(null);
  };
  const umkaempft = [...je.values()].filter((l) => l.length > 1).length;
  const ohne = daten.teams.filter((t) => !t.form || !formen.some((f) => f.id === t.form));
  const werkzeug = (m: ZModus, titel: string) => (
    <button type="button" onClick={() => setModus(m)} aria-pressed={modus === m}
      className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${modus === m ? 'bg-sky-500 text-zinc-950' : 'text-slate-300 hover:text-sky-300'}`}>{titel}</button>
  );

  return (
    <div className="space-y-4">
      <SperrHinweis gesperrt={daten.gesperrt} solo={solo} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={laeuft} className={daten.gesperrt ? gold : rand} onClick={() => void host.sperren(!daten.gesperrt)}>
          {daten.gesperrt ? '🔓 Unlock map' : '🔒 Lock map'}
        </button>
        <button type="button" disabled={laeuft || (daten.standard && !entwurf)} className={rand}
          onClick={() => { if (window.confirm('Reset the shapes to the standard set? Your own shapes are replaced; teams on a removed shape lose their spot.')) { setEntwurf(null); setWahl(null); void host.standard(); } }}>
          ↺ Reset to standard
        </button>
        {host.leeren && (
          <button type="button" disabled={laeuft || !daten.teams.some((t) => t.form)} className={rand}
            onClick={() => { if (window.confirm(`Take every ${wort} off the map? The shapes stay.`)) void host.leeren!(); }}>
            Empty map
          </button>
        )}
        <span className="text-xs text-slate-400">
          {formen.length} shapes{daten.standard && !entwurf ? ' (standard)' : ' (edited)'} · {daten.teams.length - ohne.length}/{daten.teams.length} {wort}s placed · <span className="text-rose-300">{umkaempft} contested</span>
          {status && <span className="ml-2 text-slate-300">{status}</span>}
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-zinc-700 bg-zinc-950 p-1" role="toolbar" aria-label="Shape tools">
              {werkzeug('waehlen', 'Select / move')}
              {werkzeug('rechteck', '+ Rectangle')}
              {werkzeug('polygon', '+ Polygon')}
            </div>
            <span className="text-[11px] text-slate-500">
              {modus === 'waehlen' ? 'Tap a shape to select it, drag it to move, drag a corner to reshape.' : modus === 'rechteck' ? 'Drag on the map to draw a rectangle.' : 'Tap the corners; tap the first corner (or double-tap) to close.'}
            </span>
          </div>
          <Zeichenflaeche bild={daten.bild} formen={zFormen(formen, daten.teams)} wahl={wahl} modus={modus} leerDunkel
            onWahl={(id) => {
              // Erst ein Team gewaehlt, dann eine Form getippt: das Team kommt auf diese Form.
              if (teamWahl && id) { void host.teamSetzen(teamWahl, id); setTeamWahl(null); }
              setWahl(id);
            }}
            onNeueForm={(punkte: DP[]) => {
              const id = neueFlaechenId(formen);
              aendern([...formen, { id, punkte }]);
              setWahl(id); setModus('waehlen');
            }}
            onFormAendern={(id, punkte) => aendern(formen.map((f) => (f.id === id ? { ...f, punkte } : f)))}
            onLoeschen={loeschen}
            onModus={setModus} />
        </div>
        <div className="min-w-0 space-y-3">
          {gewaehlt ? (
            <div className="rounded-xl border border-sky-500/40 bg-sky-500/10 p-3 text-sm">
              <label className="block text-[10px] font-bold uppercase tracking-[0.14em] text-sky-300" htmlFor="form-name">Shape name</label>
              <input id="form-name" value={gewaehlt.name ?? ''} maxLength={32} placeholder={formName(gewaehlt, formen.indexOf(gewaehlt))}
                onChange={(e) => aendern(formen.map((f) => (f.id === gewaehlt.id ? { ...f, name: e.target.value } : f)))}
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-sm text-slate-100 focus:border-sky-400 focus:outline-none" />
              <p className="mt-2 text-xs text-slate-300">
                {(je.get(gewaehlt.id) ?? []).length
                  ? <>On it: {(je.get(gewaehlt.id) ?? []).map((t) => teamText(t)).join(', ')}{(je.get(gewaehlt.id) ?? []).length > 1 && <span className="text-rose-300"> - contested</span>}</>
                  : `No ${wort} on this spot.`}
              </p>
              <label className="mt-2 block text-[10px] font-bold uppercase tracking-[0.14em] text-sky-300" htmlFor="team-hier">Move a {wort} here</label>
              <select id="team-hier" value="" disabled={laeuft}
                onChange={(e) => { if (e.target.value) void host.teamSetzen(e.target.value, gewaehlt.id); }}
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-sm text-slate-100">
                <option value="">Pick a {wort}…</option>
                {[...daten.teams].sort((a, b) => teamText(a).localeCompare(teamText(b))).filter((t) => t.form !== gewaehlt.id)
                  .map((t) => <option key={t.schluessel} value={t.schluessel}>{teamText(t)}</option>)}
              </select>
              {(je.get(gewaehlt.id) ?? []).length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(je.get(gewaehlt.id) ?? []).map((t) => (
                    <button key={t.schluessel} type="button" disabled={laeuft} className={klein} onClick={() => void host.teamSetzen(t.schluessel, null)}>Remove {teamText(t)} ×</button>
                  ))}
                </div>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={`${klein} border-rose-500/50 text-rose-300`} onClick={loeschen}>Delete shape</button>
                <button type="button" className={klein} onClick={() => setWahl(null)}>Deselect</button>
              </div>
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-zinc-700 px-3 py-3 text-xs text-slate-400">
              Select a shape to rename it, delete it or move a {wort} onto it - or pick a {wort} below, then tap a shape. Add new spots with “+ Rectangle”
              or “+ Polygon”. Changes save automatically.
            </p>
          )}
          <div className="rounded-xl border border-zinc-800 p-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Put a {wort} on the map</p>
            {teamWahl
              ? <p className="mt-1 text-xs text-amber-200">Now tap a shape for <b>{teamText(daten.teams.find((t) => t.schluessel === teamWahl) ?? { spieler: [] })}</b>. <button type="button" className="ml-1 underline" onClick={() => setTeamWahl(null)}>Cancel</button></p>
              : <input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder={`Search ${wort}s…`}
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-sm text-slate-100 placeholder:text-slate-600 focus:border-amber-400 focus:outline-none" />}
            <ul className="mt-2 max-h-56 overflow-y-auto text-sm">
              {[...daten.teams].filter((t) => !suche.trim() || teamText(t).toLowerCase().includes(suche.trim().toLowerCase()))
                .sort((a, b) => Number(Boolean(a.form)) - Number(Boolean(b.form)) || teamText(a).localeCompare(teamText(b)))
                .map((t) => {
                  const f = formen.find((x) => x.id === t.form);
                  return (
                    <li key={t.schluessel}>
                      <button type="button" onClick={() => { setTeamWahl(teamWahl === t.schluessel ? null : t.schluessel); setWahl(null); setModus('waehlen'); }}
                        className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-left transition hover:bg-white/[0.05] ${teamWahl === t.schluessel ? 'bg-amber-400/15 text-amber-200' : 'text-slate-200'}`}>
                        <span className="min-w-0 flex-1 truncate">{teamText(t)}</span>
                        <span className={`shrink-0 text-[10px] font-bold uppercase ${f ? ((je.get(f.id)?.length ?? 0) > 1 ? 'text-rose-300' : 'text-slate-500') : 'text-amber-300/80'}`}>
                          {f ? formName(f, formen.indexOf(f)) : 'no spot'}
                        </span>
                      </button>
                    </li>
                  );
                })}
            </ul>
          </div>
          {ohne.length > 0 && (
            <div className="rounded-xl border border-zinc-800 p-3">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">No spot yet ({ohne.length})</p>
              <p className="mt-1 max-h-40 overflow-y-auto text-xs text-slate-300">{ohne.map((t) => teamText(t)).join(' · ')}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ Spieler */

function SpielerAnsicht({ daten, solo, eigenes, beanspruchen, laeuft, kopf, ohneRecht }: {
  daten: DropKartenDaten; solo: boolean; eigenes: string | null; beanspruchen?: (form: string | null) => Promise<boolean>; laeuft: boolean; kopf?: ReactNode;
  ohneRecht?: ReactNode;
}) {
  const [waehlen, setWaehlen] = useState(false);
  const [wahl, setWahl] = useState<string | null>(null);
  const mein = daten.teams.find((t) => t.schluessel === eigenes) ?? null;
  const meineForm = mein?.form ? daten.formen.find((f) => f.id === mein.form) ?? null : null;
  const auf = meineForm ? daten.teams.filter((t) => t.form === meineForm.id).length : 0;
  const gewaehlt = daten.formen.find((f) => f.id === wahl) ?? null;
  const dortSchon = gewaehlt ? daten.teams.filter((t) => t.form === gewaehlt.id && t.schluessel !== eigenes) : [];
  const wort = solo ? 'spot' : 'team';
  return (
    <div className="space-y-4">
      {kopf}
      <SperrHinweis gesperrt={daten.gesperrt} solo={solo} />
      {!mein && ohneRecht && (
        <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">{ohneRecht}</div>
      )}
      {mein && (
        <div className={`flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 ${auf > 1 ? 'border-rose-500/40 bg-rose-500/10' : 'border-sky-500/30 bg-sky-500/10'}`}>
          <p className="min-w-0 flex-1 text-sm text-slate-100">
            {meineForm
              ? <><b>{solo ? 'Your drop spot' : 'Your team’s drop spot'}: {formName(meineForm, daten.formen.indexOf(meineForm))}</b>
                {auf > 1 ? <span className="text-rose-200"> - contested: {auf - 1} other {solo ? 'player' : 'team'}{auf > 2 ? 's' : ''} land there too.</span> : <span className="text-slate-300"> - highlighted on the map.</span>}</>
              : <b>{solo ? 'You have' : 'Your team has'} no drop spot yet.</b>}
          </p>
          {beanspruchen && (
            <button type="button" className={gold} disabled={daten.gesperrt || laeuft}
              title={daten.gesperrt ? 'The host locked the drop map' : undefined}
              onClick={() => { setWaehlen(!waehlen); setWahl(null); }}>
              {daten.gesperrt ? `🔒 ${meineForm ? `Move my ${wort}` : 'Claim a spot'}` : waehlen ? 'Cancel' : meineForm ? `Move my ${wort}` : 'Claim a spot'}
            </button>
          )}
        </div>
      )}
      {waehlen && !daten.gesperrt && mein && beanspruchen ? (
        <div>
          <p className="mb-2 text-xs text-slate-400">Tap the shape where you land. Red = someone else already lands there (contested).</p>
          <Zeichenflaeche bild={daten.bild} formen={zFormen(daten.formen, daten.teams)} wahl={wahl} modus="waehlen" bearbeitbar={false} leerDunkel
            onWahl={setWahl} onNeueForm={() => undefined} onFormAendern={() => undefined} onLoeschen={() => undefined} onModus={() => undefined} />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="button" className={gold} disabled={!gewaehlt || laeuft || gewaehlt.id === mein.form}
              onClick={async () => { if (gewaehlt && await beanspruchen(gewaehlt.id)) { setWaehlen(false); setWahl(null); } }}>
              {gewaehlt ? `Claim ${formName(gewaehlt, daten.formen.indexOf(gewaehlt))}` : 'Pick a shape on the map'}
            </button>
            {gewaehlt && dortSchon.length > 0 && <span className="text-xs text-rose-300">Contested: {dortSchon.map((t) => teamText(t)).join(', ')} already there.</span>}
            {meineForm && <button type="button" disabled={laeuft} className="text-xs font-semibold text-slate-400 hover:text-rose-400"
              onClick={async () => { if (await beanspruchen(null)) setWaehlen(false); }}>Give up my spot</button>}
          </div>
        </div>
      ) : (
        <Ansicht daten={daten} markiert={meineForm ? mein?.spieler : undefined} />
      )}
    </div>
  );
}

/** Die Drop Map einer Veranstaltung: Veranstalter (Formen und Teams), Spieler (beanspruchen) oder Zuschauer. */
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
  /**
   * Spieler ohne eigenes Team auf der Karte (nicht angemeldet, Epic nicht bestaetigt …): warum er keine Stelle waehlen kann, z. B.
   * "Verify with Epic to claim your spot" - die Karte bleibt nur zum Anschauen.
   */
  ohneRecht?: ReactNode;
}) {
  if (!daten.bild) return <p className="text-sm text-slate-400">No map picked yet.</p>;
  if (!daten.formen.length && ansicht !== 'host') return <p className="text-sm text-slate-400">The host has not set up the drop spots yet.</p>;
  if (ansicht === 'host' && host) return <HostAnsicht daten={daten} solo={solo} host={host} laeuft={laeuft} />;
  if (ansicht === 'spieler') return <SpielerAnsicht daten={daten} solo={solo} eigenes={eigenes} beanspruchen={beanspruchen} laeuft={laeuft} kopf={kopf} ohneRecht={ohneRecht} />;
  return (
    <div className="space-y-4">
      <SperrHinweis gesperrt={daten.gesperrt} solo={solo} />
      <Ansicht daten={daten} />
    </div>
  );
}
