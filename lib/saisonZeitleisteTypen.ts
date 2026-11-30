/*
 * Die Typen der Saison-Zeitleiste (app/components/SaisonZeitleiste.tsx) - eigene Datei ohne Server-Abhaengigkeiten, damit die Oberflaeche sie
 * einbinden kann. Gerechnet wird in lib/saisonZeitleiste.ts.
 */

/** Eine Top-3-Platzierung eines Events (Endstand: letzte Runde, bei Finals ueber mehrere Tage der letzte Tag). */
export interface Top3 {
  /** Eindeutig je Event und Platz (fuer Duos/Orgs zusammengelegt). */
  key: string;
  /** Tag des Events (ms, UTC). */
  datum: number;
  platz: 1 | 2 | 3;
  titel: string;
  /** Region, "LAN" bei LAN-Events. */
  region: string;
  /** Preisgeld je Spieler in Dollar (0 = keins oder unbekannt). */
  preis: number;
  /** Major/LAN (Summit, Globals, EWC, FNCS Major, Reload Elite Series ...) - groesserer Punkt. */
  gross: boolean;
  lan: boolean;
  /** Wer dabei war (Duo: beide oder einer, Org: die Spieler der Org). Leer bei einem einzelnen Spieler. */
  wer: string[];
}

export interface Meilenstein {
  /** "JJJJ-MM-TT" oder "JJJJ-MM"; null nur bei Handeintraegen ohne Datum. */
  datum: string | null;
  text: string;
  /** Von Hand im Awards-Editor oder aus dem Archiv erzeugt. */
  von: 'hand' | 'archiv';
}

export interface KaderSpieler {
  name: string;
  /** "JJJJ-MM-TT" oder null (unbekannt). */
  seit: string | null;
  /** Im Jahr der Zeitleiste dazugekommen. */
  neu: boolean;
}

export interface Kader {
  aktuell: KaderSpieler[];
  /** Im Jahr gegangen; bis null = gegangen, Tag unbekannt (nur mit Beleg fuer das Jahr, siehe lib/saisonZeitleiste). */
  abgaenge: Array<{ name: string; bis: string | null }>;
  /** Erster Fortnite-Spieler der Org laut unseren Daten, wenn er im Jahr der Zeitleiste liegt ("JJJJ-MM-TT"). */
  neuInFortnite: string | null;
}

export interface Saison {
  jahr: number;
  /** Ob die Zeitleiste gezeigt wird (nur, wenn es Archivdaten fuer diese Art Nominierten gibt). */
  zeitleiste: boolean;
  top3: Top3[];
  meilensteine: Meilenstein[];
  kader: Kader | null;
  /** Stand der Daten (ms) - Monate danach erscheinen blasser. */
  stand: number;
}

export const ORDINAL = (p: number) => `${p}${p % 10 === 1 && p % 100 !== 11 ? 'st' : p % 10 === 2 && p % 100 !== 12 ? 'nd' : p % 10 === 3 && p % 100 !== 13 ? 'rd' : 'th'}`;
export const DOLLAR = (b: number) => `$${new Intl.NumberFormat('en-US').format(Math.round(b))}`;
