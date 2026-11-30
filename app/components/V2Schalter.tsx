'use client';

import { useEffect, useState } from 'react';

/*
 * Der Weg zu V2 (der Hub unter /v2, lib/v2Zugang) in der Kopfzeile - nur fuer Konten, die V2 oeffnen duerfen (der Server sagt es,
 * /api/v2/zugang). Alle anderen sehen nichts. Main bleibt fuer alle die Vorgabe: hier wird nie umgeleitet.
 *
 * Wer schon einmal in V2 war, dem merkt sich der Browser die Wahl (Cookie, gesetzt von app/v2): dann steht hier statt des Knopfs ein
 * kleiner Hinweis "You're on Main · open V2", der sich wegklicken laesst.
 */

const WAHL_COOKIE = 'comphub_v2_wahl';
let gefragt: Promise<boolean> | null = null;

export default function V2Schalter({ angemeldet }: { angemeldet: boolean }) {
  const [darf, setDarf] = useState(false);
  const [gewaehlt, setGewaehlt] = useState(false);

  useEffect(() => {
    // Nach dem Abmelden beim naechsten Anmelden neu fragen.
    if (!angemeldet) { gefragt = null; return undefined; }
    let weg = false;
    gefragt ??= fetch('/api/v2/zugang', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { darf: false }))
      .then((j: { darf?: boolean }) => j.darf === true)
      .catch(() => false);
    void gefragt.then((ja) => {
      if (weg) return;
      setDarf(ja);
      setGewaehlt(document.cookie.split('; ').some((c) => c === `${WAHL_COOKIE}=v2`));
    });
    return () => { weg = true; };
  }, [angemeldet]);

  if (!angemeldet || !darf) return null;

  if (gewaehlt) {
    return (
      <span className="flex items-center gap-1 whitespace-nowrap rounded-full border border-sky-500/40 bg-sky-500/10 py-1 pl-3 pr-1 text-xs font-semibold text-sky-300">
        <span className="hidden sm:inline">You&apos;re on Main ·</span>
        {/* /v2 ist keine Seite von Next (app/v2 route.ts) - ein voller Seitenwechsel, kein Link. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/v2" className="text-sky-200 underline-offset-2 hover:underline">open V2</a>
        <button type="button" aria-label="Stay on Main" title="Stay on Main"
          onClick={() => { document.cookie = `${WAHL_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`; setGewaehlt(false); }}
          className="grid h-5 w-5 place-items-center rounded-full text-sky-300/70 transition hover:bg-sky-500/20 hover:text-sky-100">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12" /><path d="M18 6L6 18" />
          </svg>
        </button>
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-html-link-for-pages -- /v2 ist keine Seite von Next (app/v2 route.ts)
    <a href="/v2" title="Switch to V2"
      className="whitespace-nowrap rounded-full border border-sky-500/50 px-3 py-1.5 text-xs font-semibold text-sky-300 transition hover:border-sky-400 hover:bg-sky-500/10 hover:text-sky-200">
      <span className="hidden sm:inline">Switch to </span>V2
    </a>
  );
}
