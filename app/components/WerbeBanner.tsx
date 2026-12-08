'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

/*
 * Ein einziges Werbefeld oben auf der Seite (Betreiber, 8.12.2026: "nur so klein wie bei Osirion auf einem Feld, nicht auf der ganzen Seite").
 * AdSense-Anzeigenblock "Banner oben" (Slot 5180292919), feste Groesse 320x50, oben rechts - nie breiter. Automatische Anzeigen sind in
 * AdSense aus; das Skript selbst laedt der Kopf jeder Seite (app/layout.tsx).
 *
 * Kein leerer Kasten: das Feld bleibt zusammengeklappt, bis Google wirklich eine Anzeige hineinsetzt (data-ad-status="filled", globals.css .werbe-feld).
 */
// Nur auf wenigen Seiten (Betreiber, 8.12.2026: "musst es nicht auf alle Seiten packen"): Events samt Cup-Seiten, Statistics, Rankings. Die Startseite bleibt frei.
const NUR = /^\/(events|statistics|rankings|power-rankings)(\/|$)/;

export default function WerbeBanner() {
  const pfad = usePathname() ?? '/';
  if (!NUR.test(pfad)) return null;
  // Je Seite ein frisches Feld - AdSense fuellt jedes <ins> nur einmal.
  return <Feld key={pfad} />;
}

function Feld() {
  const ref = useRef<HTMLModElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || el.dataset.adsbygoogleStatus) return;
    try {
      const w = window as unknown as { adsbygoogle?: unknown[] };
      (w.adsbygoogle = w.adsbygoogle || []).push({});
    } catch { /* Werbeblocker oder Skript noch nicht da - dann eben ohne */ }
  }, []);
  // Klein und oben rechts (Betreiber, 8.12.2026: "ein Drittel so klein, leicht mini, nicht ueber die ganze Seite"): feste 320x50 schon beim ersten
  // Zeichnen und ohne data-ad-format - so waehlt AdSense genau diese Groesse und zieht das Feld nicht auf die volle Breite.
  return (
    <div className="werbe-feld mx-auto flex w-full max-w-7xl justify-end px-4 pt-2" aria-label="Advertisement">
      <ins ref={ref} className="adsbygoogle"
        style={{ display: 'inline-block', width: 320, height: 50, maxWidth: '100%' }}
        data-ad-client="ca-pub-4448122294277507" data-ad-slot="5180292919" />
    </div>
  );
}
