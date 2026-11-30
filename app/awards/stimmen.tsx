'use client';

import { useCallback, useEffect, useState } from 'react';

/*
 * Der Stimm-Stand im Browser (app/api/awards/stimme): angemeldet? darf abstimmen? Fuer wen heute schon gestimmt? Wann der naechste Tag beginnt.
 * Gemeinsam fuer die Kategorie-Seite und die Detailseite eines Nominierten.
 */

export type Grund = 'abgemeldet' | 'unbestaetigt' | 'gesperrt' | null;
export type StimmStand =
  | { laedt: true }
  | { laedt: false; darf: boolean; grund: Grund; heute: string | null; naechsterTag: string | null; fehler?: string };

export function useStimme(kategorie: string, aktiv: boolean) {
  const [stand, setStand] = useState<StimmStand>({ laedt: true });
  const [sendet, setSendet] = useState(false);
  const [meldung, setMeldung] = useState('');

  useEffect(() => {
    if (!aktiv) return;
    let weg = false;
    fetch('/api/awards/stimme', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => {
        if (weg) return;
        setStand({ laedt: false, darf: !!j?.darf, grund: (j?.grund ?? null) as Grund, heute: j?.heute?.[kategorie] ?? null, naechsterTag: j?.naechsterTag ?? null, fehler: j?.ok === false ? j.error : undefined });
      })
      .catch(() => { if (!weg) setStand({ laedt: false, darf: false, grund: null, heute: null, naechsterTag: null, fehler: 'Voting is unavailable right now - please reload.' }); });
    return () => { weg = true; };
  }, [aktiv, kategorie]);

  const abstimmen = useCallback(async (nominierter: string) => {
    setSendet(true); setMeldung('');
    try {
      const r = await fetch('/api/awards/stimme', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kategorie, nominierter }) });
      const j = await r.json().catch(() => null);
      if (j?.ok) setStand((s) => ({ laedt: false, darf: true, grund: null, heute: nominierter, naechsterTag: j.naechsterTag ?? (s.laedt ? null : s.naechsterTag) }));
      else {
        setMeldung(j?.error || 'Your vote could not be saved - please try again.');
        if (j?.heute) setStand((s) => (s.laedt ? s : { ...s, heute: j.heute, naechsterTag: j.naechsterTag ?? s.naechsterTag }));
      }
    } catch { setMeldung('Your vote could not be saved - please try again.'); }
    setSendet(false);
  }, [kategorie]);

  return { stand, sendet, meldung, abstimmen };
}

/** Restzeit bis zum naechsten Abstimmtag ("in 5h 12m"). Bis zum ersten Zeichnen im Browser leer. */
export function Restzeit({ bis }: { bis: string | null }) {
  const [jetzt, setJetzt] = useState<number | null>(null);
  useEffect(() => {
    const erst = setTimeout(() => setJetzt(Date.now()), 0);
    const t = setInterval(() => setJetzt(Date.now()), 30_000);
    return () => { clearTimeout(erst); clearInterval(t); };
  }, []);
  if (!bis || jetzt === null) return null;
  const rest = Math.max(0, Date.parse(bis) - jetzt);
  const h = Math.floor(rest / 3_600_000);
  const m = Math.floor(rest / 60_000) % 60;
  return <span className="whitespace-nowrap"> (in {h ? `${h}h ` : ''}{m}m)</span>;
}

/** Der Hinweis ueber den Karten: anmelden, bestaetigen, schon gestimmt - oder nichts. */
export function StimmHinweis({ stand, kategorie, name, offen, zurueck }: { stand: StimmStand; kategorie: string; name: (id: string) => string; offen: boolean; zurueck: string }) {
  if (!offen || stand.laedt) return null;
  if (stand.fehler) return <p className="mb-6 text-sm text-rose-300">{stand.fehler}</p>;
  if (stand.grund === 'abgemeldet') {
    return (
      <div className="aw-box mb-6 flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-300"><b className="text-slate-100">Voting is open.</b> Sign in with your CompHub account to vote - once per category, every day.</p>
        <div className="flex shrink-0 gap-2">
          <a href={`/sign-in?weiter=${encodeURIComponent(zurueck)}`} className="rounded-xl bg-sky-500 px-5 py-2.5 text-center text-sm font-bold text-white transition hover:bg-sky-400">Sign in to vote</a>
        </div>
      </div>
    );
  }
  if (stand.grund === 'unbestaetigt') {
    return (
      <div className="aw-box mb-6 flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-300">Almost there: confirm your email address (check your inbox) or link Discord, Twitch, Google or Epic Games in your account to vote.</p>
        <a href="/account" className="shrink-0 rounded-xl border border-sky-400/50 px-5 py-2.5 text-center text-sm font-bold text-sky-300 transition hover:bg-sky-400/10">Open my account</a>
      </div>
    );
  }
  if (stand.grund === 'gesperrt') return <p className="mb-6 text-sm text-rose-300">This account cannot vote.</p>;
  if (stand.heute) {
    return (
      <p className="mb-6 rounded-xl border border-sky-400/40 bg-sky-400/10 px-4 py-3 text-sm font-semibold text-sky-200" data-kategorie={kategorie}>
        ✓ Today&apos;s vote is in: <b className="text-white">{name(stand.heute)}</b>. You can vote again tomorrow<Restzeit bis={stand.naechsterTag} /> - your votes add up every day.
      </p>
    );
  }
  return null;
}
