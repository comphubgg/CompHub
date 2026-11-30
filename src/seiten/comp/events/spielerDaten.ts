/*
 * Daten der Player stats eines Spieltags - dieselben Abfragen wie die Event-Seite auf main (app/events/[id], SpielerStatsUebersicht, StatVollansicht):
 *   /api/cup-spieler?window=..&event=..             je Spieler alle Werte aus den Replays (die besten ~600 des Feldes), Summen, Plattformen
 *   /api/cup-spieler?...&kennzahl=<feld>&seite=&pro=  eine Kennzahl ueber ALLE Spieler, seitenweise (die ganze Rangliste einer Kachel)
 *   /api/cup-stats?event=..&window=..&top=10        die Event-Uebersicht (Matches, Spieler, Schaden, Treffer, Bauteile, Edits, Strecke, Plattformen)
 * Gleiche Adressen und gleiche Reihenfolge der Parameter wie main - dann trifft der Hub den 60-s-Zwischenspeicher der Seite mit.
 *
 * Tempo: /api/cup-spieler rechnet 7-30 s (gemessen 28.11. und 30.11.2026: Scott Pilgrim Cup EU 13-28 s), eine Kennzahl-Seite 3-18 s, /api/cup-stats
 * rund 2 s. Mehrere Abfragen gleichzeitig bremsen sich auf dem Server gegenseitig (30.11.: sechs Kennzahlen parallel je 42 s statt je 7 s) - darum laufen
 * die Kennzahl-Seiten, die der Hub von sich aus holt, eine nach der anderen (`genauHolen`), erst nachdem die Hauptantwort da ist.
 */

export interface Zeile {
  epicId: string; name: string; land?: string | null; rang?: number; platz?: number | null; spiele?: number; kills?: number; elims?: number; knocks?: number;
  tode?: number; kd?: number; elimsJeMatch?: number; clutch?: number | null; damage?: number; damageTaken?: number; quote?: number | null; hits?: number;
  headshots?: number; builds?: number; matsFarmed?: number; timeAlive?: number; distanz?: number; reboots?: number; timeInStorm?: number;
  elimsAusReplay?: boolean; partner?: string[]; statRang?: number; [feld: string]: unknown;
}
export interface Antwort {
  vorhanden: boolean; spieler: Zeile[]; gesamt?: number; runden?: number; rundenGesamt?: number; hinweis?: string; streckeGeschaetzt?: boolean;
  summen?: Record<string, number> | null; plattformen?: Record<string, number> | null; liveVorlaeufig?: boolean; aktualisiert?: string | null;
  schadenAusReplay?: boolean; gekuerzt?: boolean;
  schadenTeil?: { teams: number; matches: number; vonMindestens?: number } | null; replayStand?: { gelesen: number; gesamt: number } | null;
}
export type Ergebnis = { art: 'ok'; d: Antwort } | { art: 'anmelden' } | { art: 'fehler' };

/** Eine Seite der ganzen Rangliste einer Kennzahl. */
export interface RangSeite { zeilen: Zeile[]; gesamt: number; gefunden: number; seiten: number; seite: number }

/** Event-Uebersicht aus /api/cup-stats (Epics Werte, wo Epic sie fuehrt; Treffer, Bauteile, Edits aus den Replays). */
export interface Ueberblick {
  matches: number | null; gelesen: number | null; spieler: number; elims: number; damage: number | null; strecke: number | null; matsGefarmt: number | null;
  treffer: number | null; builds: number | null; edits: number | null; editStunden: number | null; plattformen: Record<string, number>;
}

const quelle = (eventId: string, windowId: string) => `/api/cup-spieler?window=${encodeURIComponent(windowId)}&event=${encodeURIComponent(eventId)}`;

/* ---------------------------------------------------------------- Hauptabfrage mit Zwischenspeicher */
const vorrat = new Map<string, { zeit: number; p: Promise<Ergebnis> }>();
export function abfragen(eventId: string, windowId: string, q = ''): Promise<Ergebnis> {
  const ab = new AbortController();
  const uhr = setTimeout(() => ab.abort(), 120_000);
  return fetch(`${quelle(eventId, windowId)}${q ? `&q=${encodeURIComponent(q)}` : ''}`, { signal: ab.signal })
    .then(async (r): Promise<Ergebnis> => {
      if (r.status === 401 || r.status === 403) return { art: 'anmelden' };
      if (!r.ok) return { art: 'fehler' };
      return { art: 'ok', d: await r.json() };
    })
    .catch((): Ergebnis => ({ art: 'fehler' }))
    .finally(() => clearTimeout(uhr));
}
/** Holt die Player stats eines Spieltags (oder nimmt die gemerkte Antwort, solange sie juenger als `alter` ms ist). */
export function holen(eventId: string, windowId: string, alter = 10 * 60_000): Promise<Ergebnis> {
  const k = `${eventId}|${windowId}`;
  const da = vorrat.get(k);
  if (da && Date.now() - da.zeit < alter) return da.p;
  const p = abfragen(eventId, windowId).then((e) => { if (e.art === 'fehler') vorrat.delete(k); return e; });
  vorrat.set(k, { zeit: Date.now(), p });
  return p;
}
/** Fuer die Cup-Seite: die Antwort schon holen, bevor jemand den Reiter oeffnet. */
export function spielerStatsVorladen(eventId: string, windowId: string) { void holen(eventId, windowId); }

/* ---------------------------------------------------------------- Eine Kennzahl ueber alle Spieler */
const seitenVorrat = new Map<string, { zeit: number; p: Promise<RangSeite | null> }>();
/** Eine Seite der Rangliste (`stand` = Zeitstempel der Hauptantwort: neuer Stand, neue Liste). Fehlschlag: null, und beim naechsten Mal neu. */
export function rangSeite(eventId: string, windowId: string, feld: string, seite = 1, q = '', stand = ''): Promise<RangSeite | null> {
  const k = [eventId, windowId, feld, seite, q, stand].join('|');
  const da = seitenVorrat.get(k);
  if (da && Date.now() - da.zeit < 10 * 60_000) return da.p;
  const ab = new AbortController();
  const uhr = setTimeout(() => ab.abort(), 90_000);
  const p = fetch(`${quelle(eventId, windowId)}&kennzahl=${encodeURIComponent(feld)}&seite=${seite}&pro=50${q ? `&q=${encodeURIComponent(q)}` : ''}`, { signal: ab.signal })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: RangSeite | null) => (j && Array.isArray(j.zeilen) ? j : null))
    .catch(() => null)
    .finally(() => clearTimeout(uhr));
  p.then((s) => { if (!s) seitenVorrat.delete(k); });
  seitenVorrat.set(k, { zeit: Date.now(), p });
  return p;
}
/*
 * Die genauen Top 10 fuer Kennzahlen, deren Spitze die gekuerzte Liste nicht sicher enthaelt (siehe GENAU in StatKacheln.tsx): eine nach der anderen,
 * damit sie die Hauptabfrage und sich gegenseitig nicht bremsen. Erste Seite mit pro=50 - dieselbe Adresse wie Seite 1 der ganzen Rangliste.
 */
let kette: Promise<unknown> = Promise.resolve();
const wartend = new Map<string, Promise<RangSeite | null>>();
export function genauHolen(eventId: string, windowId: string, feld: string, stand = ''): Promise<RangSeite | null> {
  const k = [eventId, windowId, feld, 1, '', stand].join('|');
  if (seitenVorrat.has(k)) return rangSeite(eventId, windowId, feld, 1, '', stand);
  const da = wartend.get(k);
  if (da) return da;
  const p = kette.then(() => rangSeite(eventId, windowId, feld, 1, '', stand)).finally(() => wartend.delete(k));
  wartend.set(k, p);
  kette = p.catch(() => null);
  return p;
}

/* ---------------------------------------------------------------- Event-Uebersicht */
const ueberVorrat = new Map<string, { zeit: number; p: Promise<Ueberblick | null> }>();
export function ueberblickHolen(eventId: string, windowId: string, alter = 10 * 60_000): Promise<Ueberblick | null> {
  const k = `${eventId}|${windowId}`;
  const da = ueberVorrat.get(k);
  if (da && Date.now() - da.zeit < alter) return da.p;
  const p = fetch(`/api/cup-stats?event=${encodeURIComponent(eventId)}&window=${encodeURIComponent(windowId)}&top=10`)
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { ueberblick?: Ueberblick | null } | null) => j?.ueberblick ?? null)
    .catch(() => null);
  p.then((u) => { if (!u) ueberVorrat.delete(k); });
  ueberVorrat.set(k, { zeit: Date.now(), p });
  return p;
}
