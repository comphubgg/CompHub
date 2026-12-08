'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

/*
 * Ein einziges Werbefeld oben auf der Seite (Betreiber, 8.12.2026: "nur so klein wie bei Osirion auf einem Feld, nicht auf der ganzen Seite").
 * AdSense-Anzeigenblock "Banner oben" (Slot 5180292919), feste Groesse: 728x90 am PC, 320x100 am Handy - nie breiter. Automatische Anzeigen sind in
 * AdSense aus; das Skript selbst laedt der Kopf jeder Seite (app/layout.tsx).
 *
 * Kein leerer Kasten: das Feld bleibt zusammengeklappt, bis Google wirklich eine Anzeige hineinsetzt (data-ad-status="filled", globals.css .werbe-feld).
 * Nicht auf Seiten zum Arbeiten oder Einbetten (Admin, Karten, Overlays, Anmeldung, V2).
 */
const OHNE = /^\/(admin|maps|tournament-maps|overlays|pov-ansicht|login|sign-in|password|auth|v2|twitch-bot|account)(\/|$)/;

export default function WerbeBanner() {
  const pfad = usePathname() ?? '/';
  if (OHNE.test(pfad)) return null;
  // Je Seite ein frisches Feld - AdSense fuellt jedes <ins> nur einmal.
  return <Feld key={pfad} />;
}

function Feld() {
  const ref = useRef<HTMLModElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || el.dataset.adsbygoogleStatus) return;
    const breit = window.matchMedia('(min-width: 768px)').matches;
    el.style.width = breit ? '728px' : '320px';
    el.style.height = breit ? '90px' : '100px';
    try {
      const w = window as unknown as { adsbygoogle?: unknown[] };
      (w.adsbygoogle = w.adsbygoogle || []).push({});
    } catch { /* Werbeblocker oder Skript noch nicht da - dann eben ohne */ }
  }, []);
  return (
    <div className="werbe-feld flex justify-center px-4 pt-3" aria-label="Advertisement">
      <ins ref={ref} className="adsbygoogle" style={{ display: 'inline-block' }}
        data-ad-client="ca-pub-4448122294277507" data-ad-slot="5180292919" />
    </div>
  );
}
