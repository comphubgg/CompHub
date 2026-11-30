/*
 * Die Daten der Cup-Tag-Bereiche (Drop Map, Leaderboard, Statistik) - dieselbe Form fuer die Admin-Vorschau (/admin/juanito/cup, Beispieldaten aus
 * lib/cupVorschau) und spaeter fuer den echten Cup-Tag auf /cup. Die Bausteine in diesem Ordner kennen nur diese Form, nicht die Herkunft.
 */

import type { DropKartenDaten } from '@/lib/dropFlaechen';

/** Ein Spiel: je Team Platz und Spieler (wie lib/creator Spiel.teams - so rechnet lib/creatorWertung bestenliste direkt damit). */
export interface CupTagSpiel {
  nr: number;
  teams: Array<{ platz: number | null; spieler: Array<{ epicId: string | null; name: string; elims: number; schaden?: number }> }>;
}

export interface CupTagDaten {
  /** Woher die Daten stammen (Vorschau: die Beispiel-Lobby). */
  quelle: { titel: string; datum: string; replay: string | null; spieler: number; spieleZahl: number };
  modus: 'solo' | 'duo' | 'trio' | 'squad';
  /** Punkte je Platz (1..n) und je Elim. */
  wertung: { platz: number[]; elim: number };
  spiele: CupTagSpiel[];
  /** Erlittener Schaden je Epic-Konto (nur wo alle Spiele ausgewertet sind). */
  erlitten: Record<string, number>;
  /** Die Abfrage der Player Stats wie auf der Cup-Statistik (/api/cup-spieler?window=...&event=...) - alle Kennzahlen aus den Replays, mit Flaggen. */
  statQuelle?: string | null;
  /** Die Drop Map (Formen, Teams, Schloss) - app/components/drop/DropKarte. */
  drop: DropKartenDaten;
}
