/*
 * Die Daten der Cup-Tag-Bereiche (Drop Map, Leaderboard, Statistik) - dieselbe Form fuer die Admin-Vorschau (/admin/juanito/cup, Beispieldaten aus
 * lib/cupVorschau) und spaeter fuer den echten Cup-Tag auf /cup. Die Bausteine in diesem Ordner kennen nur diese Form, nicht die Herkunft.
 */

export interface P { x: number; y: number }

/** Ein Spiel: je Team Platz und Spieler (wie lib/creator Spiel.teams - so rechnet lib/creatorWertung bestenliste direkt damit). */
export interface CupTagSpiel {
  nr: number;
  teams: Array<{ platz: number | null; spieler: Array<{ epicId: string | null; name: string; elims: number; schaden?: number }> }>;
}

export interface CupTagDropTeam {
  /** Wie die Zeile im Leaderboard (lib/creatorWertung bestenliste schluessel). */
  schluessel: string;
  spieler: string[];
  /** Die Stelle in Prozent des Kartenbilds - null: keine. */
  punkt: P | null;
  /** landung: aus den Landungen der Replays; ort: keine Landung, freier Ort aus der Ortsliste; verschoben: vom Admin gesetzt (bzw. vom Spieler). */
  quelle: 'landung' | 'ort' | 'verschoben' | null;
  original: P | null;
  landungen: number;
  form: number | null;
  umkaempft: boolean;
}

export interface CupTagDrop {
  bild: string | null;
  formen: Array<{ punkte: P[]; spieler: string[]; teams: number; gruppen: string[][] }>;
  teams: CupTagDropTeam[];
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
  gesperrt: boolean;
  drop: CupTagDrop;
}
