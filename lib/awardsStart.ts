/*
 * Ab wann die CompHub Awards 2026 oeffentlich sind (Betreiber, 30.11.2026): seit dem 30.11.2026, 11:00 Uhr Berliner Zeit (Betreiber: "ab heute 11:00 oeffentlich, nicht erst morgen").
 *
 * Eigene Datei ohne Abhaengigkeiten, damit auch die Middleware sie lesen kann. Vorher sind /awards und alle Schnittstellen nur fuer den Admin
 * (echter 404). Oeffentlich wird es nur ueber diesen Zeitpunkt im Code - nie ueber einen Schalter im Editor.
 */

// Zum Ausprobieren auf dem eigenen Rechner (nie im Betrieb): AWARDS_AB=2026-01-01 setzt den Start in die Vergangenheit.
const PROBE = process.env.NODE_ENV !== 'production' ? process.env.AWARDS_AB : undefined;
export const OEFFENTLICH_AB = PROBE && Number.isFinite(Date.parse(PROBE)) ? PROBE : '2026-11-30T10:00:00.000Z';

export const awardsOeffentlich = (jetzt = Date.now()) => jetzt >= Date.parse(OEFFENTLICH_AB);
