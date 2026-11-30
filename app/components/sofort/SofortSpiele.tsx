'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/*
 * Sofort-Analyse einer Creator-Session (lib/creatorSofort, app/api/creator/sofort): je erkanntem Spiel die Match-ID (ab dem Laden ins Spiel) und der Stand
 * der automatischen Auswertung ("Game 1 · analysing… · done in 38 s"). Holt alle 10 s selbst - unabhaengig vom Takt der Seite.
 * verwalter: auch verworfene Kandidaten mit Grund, dazu eine Ablage fuer das Replay (Ziehen und Ablegen) als Rueckfall - es geht an das naechste Spiel
 * ohne Ergebnis (derselbe Upload wie in den Results, app/api/creator/replay).
 */

interface SSpiel {
  matchId: string; nr: number | null; start: number; ende: number | null; status: string; quelle: string;
  replayLiveAb: number | null; replayFertig: number | null; fertigAm: number | null; fertigNachSek: number | null;
  melder?: number; grund?: string | null; treffer?: number | null;
}
interface SAntwort { ok: boolean; an: boolean; import: boolean; aktiv: boolean; spiele: SSpiel[] }

const minuten = (ms: number) => `${Math.max(0, Math.round(ms / 60_000))} min`;

function text(sp: SSpiel, jetzt: number, mitImport: boolean): { t: string; farbe: string } {
  switch (sp.status) {
    case 'laeuft': return { t: `Live · ${minuten(jetzt - sp.start)}${sp.replayLiveAb ? ' · Epic is recording the replay' : ''}`, farbe: 'text-rose-300' };
    case 'replay-da': return { t: mitImport ? 'Game over · replay ready' : 'Game over · replay ready (automatic import is off - upload below)', farbe: 'text-amber-200' };
    case 'laedt': return { t: 'Game over · loading Epic’s replay…', farbe: 'text-sky-300' };
    case 'liest': return { t: 'Analysing…', farbe: 'text-sky-300' };
    case 'fertig': return { t: sp.fertigNachSek !== null ? `Done ${sp.fertigNachSek} s after the game` : 'Done', farbe: 'text-emerald-300' };
    case 'schon-da': return { t: 'Already in the results', farbe: 'text-slate-400' };
    case 'fehler': return { t: 'Automatic analysis failed - upload the replay instead', farbe: 'text-amber-300' };
    case 'ohne-replay': return { t: 'Not a session game (no server replay - pub or creative)', farbe: 'text-slate-500' };
    case 'nicht-session': return { t: 'Not a session game (too few signed-up players in it)', farbe: 'text-slate-500' };
    default: return { t: sp.status, farbe: 'text-slate-400' };
  }
}

export default function SofortSpiele({ slug, session, verwalter = false, naechsteFrei = null, nachUpload }: {
  slug: string; session: string; verwalter?: boolean; naechsteFrei?: number | null; nachUpload?: () => void;
}) {
  const [d, setD] = useState<SAntwort | null>(null);
  const [jetzt, setJetzt] = useState(() => Date.now());
  const [kopiert, setKopiert] = useState<string | null>(null);
  const [ablage, setAblage] = useState<string | null>(null);
  const [ueber, setUeber] = useState(false);
  const weg = useRef(false);

  const holen = useCallback(async () => {
    try {
      const r = await fetch(`/api/creator/sofort?slug=${encodeURIComponent(slug)}&session=${encodeURIComponent(session)}`, { cache: 'no-store', credentials: 'include' });
      const j = await r.json();
      if (!weg.current && j?.ok) { setD(j); setJetzt(Date.now()); }
    } catch { /* beim naechsten Takt */ }
  }, [slug, session]);
  useEffect(() => {
    weg.current = false;
    void Promise.resolve().then(holen);
    const uhr = setInterval(() => { if (document.visibilityState === 'visible') void holen(); }, 10_000);
    return () => { weg.current = true; clearInterval(uhr); };
  }, [holen]);

  const kopieren = (id: string) => { void navigator.clipboard?.writeText(id).then(() => { setKopiert(id); setTimeout(() => setKopiert(null), 1500); }).catch(() => {}); };

  // Rueckfall fuer den Host: die neueste .replay-Datei hier ablegen - sie geht an das naechste Spiel ohne Ergebnis.
  const hochladen = async (datei: File) => {
    if (!naechsteFrei) { setAblage('✗ Every game of this session already has a result.'); return; }
    if (!/\.replay$/i.test(datei.name)) { setAblage('✗ Drop the .replay file of the game.'); return; }
    const nr = naechsteFrei;
    setAblage(`Game ${nr}: uploading ${(datei.size / 1048576).toFixed(1)} MB…`);
    try {
      const r = await fetch(`/api/creator/replay?slug=${slug}&session=${session}&nr=${nr}&datei=${encodeURIComponent(datei.name)}`, { method: 'PUT', credentials: 'include', body: datei, headers: { 'Content-Type': 'application/octet-stream' } });
      const j = await r.json().catch(() => null);
      if (!j?.ok) { setAblage(`✗ ${j?.fehler ?? 'The upload did not work.'}`); return; }
      if (j.fertig) { setAblage(`Game ${nr}: read ✓ (already known file).`); nachUpload?.(); return; }
      const t0 = Date.now();
      for (;;) {
        await new Promise((ok) => setTimeout(ok, 1500));
        const g = await fetch(`/api/creator/replay?slug=${slug}&session=${session}&name=${j.name}`, { cache: 'no-store', credentials: 'include' }).then((x) => x.json()).catch(() => null);
        if (g?.fertig) { setAblage(g.ok ? `Game ${nr}: read ✓ in ${Math.round((Date.now() - t0) / 1000)} s - ${g.spieler ?? '?'} players.` : `✗ ${g.fehler ?? 'The replay could not be read.'}`); nachUpload?.(); return; }
        setAblage(`Game ${nr}: analysing… (${Math.round((Date.now() - t0) / 1000)} s)`);
        if (weg.current) return;
      }
    } catch { setAblage('✗ The upload broke off - please try again.'); }
  };

  if (!d || !d.an) return null;
  const spiele = [...d.spiele].sort((a, b) => (b.start - a.start));
  if (!spiele.length && !verwalter) return null;

  return (
    <section className="border-b border-zinc-800/70 px-4 py-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Live match detection</h3>
        {verwalter && <span className="text-[11px] text-slate-500">{d.aktiv ? 'running' : 'idle'} · automatic import {d.import ? 'on' : 'off'}</span>}
      </div>
      {verwalter && !spiele.length && (
        <p className="mt-1 text-xs text-slate-500">
          When signed-up players are friends with a CompHub bot, every game is detected as soon as they load in (Match ID below) and analysed from Epic’s server replay about a minute after it ends - no upload needed. Nothing detected yet.
        </p>
      )}
      {!!spiele.length && (
        <ul className="mt-2 space-y-1.5">
          {spiele.map((sp) => {
            const s = text(sp, jetzt, d.import);
            return (
              <li key={sp.matchId} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <b className="w-16 shrink-0 text-slate-200">{sp.nr ? `Game ${sp.nr}` : '–'}</b>
                <span className={`min-w-[12rem] flex-1 text-xs font-semibold ${s.farbe}`}>{s.t}{verwalter && sp.grund ? <span className="font-normal text-slate-500"> · {sp.grund}</span> : null}</span>
                <span className="flex items-center gap-2 text-[11px] text-slate-500">
                  Match ID <code className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-[11px] text-slate-300">{sp.matchId}</code>
                  <button type="button" onClick={() => kopieren(sp.matchId)} className="rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300 hover:border-sky-500 hover:text-sky-300">{kopiert === sp.matchId ? 'Copied' : 'Copy'}</button>
                  {verwalter && sp.melder !== undefined && <span>· seen via {sp.melder} player{sp.melder === 1 ? '' : 's'}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {verwalter && (
        <div
          onDragOver={(e) => { e.preventDefault(); setUeber(true); }}
          onDragLeave={() => setUeber(false)}
          onDrop={(e) => { e.preventDefault(); setUeber(false); const f = e.dataTransfer.files?.[0]; if (f) void hochladen(f); }}
          className={`mt-3 rounded-xl border border-dashed px-3 py-3 text-center text-xs ${ueber ? 'border-sky-400 bg-sky-500/10 text-sky-200' : 'border-zinc-700 text-slate-500'}`}
        >
          Fallback: drop the newest .replay file here right after a game{naechsteFrei ? ` - it goes to game ${naechsteFrei}` : ''}.
          {' '}<label className="cursor-pointer font-semibold text-sky-300 hover:text-sky-200">Pick file<input type="file" accept=".replay" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void hochladen(f); }} /></label>
          {ablage && <p className={`mt-1.5 ${ablage.startsWith('✗') ? 'text-rose-300' : 'text-sky-300'}`}>{ablage}</p>}
        </div>
      )}
      {!!spiele.length && <p className="mt-2 text-[11px] text-slate-600">The Match ID is Epic’s id of the game (copy it for tools that look a match up). To rewatch a game in Fortnite, open your own replay under Career → Replays.</p>}
    </section>
  );
}
