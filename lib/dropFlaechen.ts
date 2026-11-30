/*
 * Die Stellen einer Drop Map als Formen (Betreiber, 30.11.2026: "die Standard-Formen wie bei Noble - wie unsere Trios-Drop-Maps").
 *
 * Jede Veranstaltung (Creator-Session, CompHub Cup, Admin-Vorschau) hat ihren eigenen Satz Formen. Ohne eigenen Satz gilt der Standard der Insel
 * (lib/dropStandard: die Formvorlage des Karten-Werkzeugs, sonst die Formen der veroeffentlichten Turnierkarten derselben Insel). Der Veranstalter
 * kann Formen loeschen, umformen, umbenennen, verschieben und neue zeichnen; "Reset to standard" holt den Standard zurueck.
 * Spieler beanspruchen eine Form (keinen freien Punkt): ein Team = dunkel, zwei oder mehr = rot (umkaempft).
 *
 * Nur Rechtecke (Betreiber, 30.11.2026: "immer nur Rechtecke/Quadrate - keine Sonderformen"): jeder Satz geht durch rechteckig() - der Standard,
 * gespeicherte Saetze mit alten Polygonen (beim Lesen, ohne die Ablage umzuschreiben) und alles, was der Veranstalter speichert.
 *
 * Hier nur das, was ohne Ablage geht (auch im Browser): pruefen, Rechtecke, Form unter einem Punkt, naechste Form. Alles in Prozent des Kartenbildes.
 */

import { entzerre, type Form } from '@/lib/dropFormen';

export interface DP { x: number; y: number }
export interface DropFlaeche { id: string; name?: string; punkte: DP[] }

/** Ein Team (Solos: ein Spieler) auf der Drop Map. */
export interface DropKartenTeam {
  schluessel: string;
  /** Teamname, wenn es einen gibt. */
  name?: string | null;
  spieler: string[];
  /**
   * Teams (Duos/Trios/Squads): wer das Team angemeldet hat - nur er setzt die Stelle, und auf der Karte steht nur sein Name (Betreiber, 30.11.2026).
   * Fehlt bei Solos (jeder ist sein eigenes Team).
   */
  kapitaen?: string | null;
  /** Id der beanspruchten Form - null: noch keine. */
  form: string | null;
  /** Woher die Stelle kommt: claim (Spieler), host (Veranstalter), landung (Landung aus dem Replay, auf die Form gelegt). */
  quelle?: 'claim' | 'host' | 'landung' | null;
}

/** Was app/components/drop/DropKarte zeigt - fuer jede Veranstaltung gleich. */
export interface DropKartenDaten {
  bild: string | null;
  formen: DropFlaeche[];
  teams: DropKartenTeam[];
  gesperrt: boolean;
  /** Ist der Satz noch der Standard der Insel (nicht vom Veranstalter geaendert)? */
  standard: boolean;
  /** Das Team dessen, der die Karte ansieht (schluessel in teams) - nur bestaetigt angemeldet. */
  eigenes?: string | null;
  /** Darf der Betrachter die Stelle seines Teams setzen? Nur der Kapitaen (bei Solos immer). */
  eigenesDarf?: boolean;
}

/** Ist die Form schon ein achsenparalleles Rechteck (4 Ecken, 2 x-Werte, 2 y-Werte)? */
export function istRechteck(f: { punkte: DP[] }): boolean {
  return f.punkte.length === 4 && new Set(f.punkte.map((q) => q.x)).size === 2 && new Set(f.punkte.map((q) => q.y)).size === 2;
}

const r2 = (v: number) => Math.round(v * 100) / 100;
/** Ein Kasten als vier Ecken im Uhrzeigersinn - so erkennen Karte und Zeichenflaeche ihn als Rechteck. */
export const rechteckEcken = (k: { x0: number; y0: number; x1: number; y1: number }): DP[] =>
  [{ x: r2(k.x0), y: r2(k.y0) }, { x: r2(k.x1), y: r2(k.y0) }, { x: r2(k.x1), y: r2(k.y1) }, { x: r2(k.x0), y: r2(k.y1) }];

/**
 * Jeder Satz als Rechtecke: eine Form, die kein Rechteck ist, wird ihr umschliessendes Rechteck. Gab es solche Formen, werden danach Ueberdeckungen
 * aufgeloest (lib/dropFormen entzerre - die Linie in der Mitte der Ueberdeckung, jede Form behaelt ihre Mindestgroesse), damit ein Kasten nicht die
 * Nachbarstelle schluckt. Ein reiner Rechteck-Satz bleibt, wie er ist (der Veranstalter darf bewusst ueberlappen lassen).
 */
export function rechteckig(formen: DropFlaeche[]): DropFlaeche[] {
  if (formen.every(istRechteck)) return formen;
  const fs: Form[] = formen.map((f) => {
    const xs = f.punkte.map((q) => q.x), ys = f.punkte.map((q) => q.y);
    return { kasten: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }, ecke: null };
  });
  entzerre(fs);
  return formen.map((f, i) => ({ ...f, punkte: rechteckEcken(fs[i].kasten) }));
}

const MAX_FORMEN = 120;
const MAX_ECKEN = 64;

const rund = (v: number) => Math.round(Math.min(100, Math.max(0, v)) * 100) / 100;

/** Einen Satz Formen von aussen pruefen (Speichern durch den Veranstalter). */
export function flaechenPruefen(roh: unknown): { formen?: DropFlaeche[]; fehler?: string } {
  if (!Array.isArray(roh)) return { fehler: 'No shapes sent.' };
  if (roh.length > MAX_FORMEN) return { fehler: `At most ${MAX_FORMEN} shapes.` };
  const ids = new Set<string>();
  const formen: DropFlaeche[] = [];
  for (const f of roh as Array<Record<string, unknown>>) {
    const id = String(f?.id ?? '').trim().slice(0, 40);
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id) || ids.has(id)) return { fehler: 'Every shape needs its own id.' };
    ids.add(id);
    const punkte = (Array.isArray(f?.punkte) ? f.punkte : []) as Array<Record<string, unknown>>;
    if (punkte.length < 3 || punkte.length > MAX_ECKEN) return { fehler: `A shape needs 3 to ${MAX_ECKEN} corners.` };
    const p = punkte.map((q) => ({ x: Number(q?.x), y: Number(q?.y) }));
    if (p.some((q) => !Number.isFinite(q.x) || !Number.isFinite(q.y))) return { fehler: 'A corner is not a number.' };
    const name = String(f?.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 32);
    formen.push({ id, ...(name ? { name } : {}), punkte: p.map((q) => ({ x: rund(q.x), y: rund(q.y) })) });
  }
  return { formen: rechteckig(formen) };
}

/** Liegt der Punkt in der Flaeche? Strahlenverfahren. */
export function imPolygon(p: DP, ecken: DP[]): boolean {
  let drin = false;
  for (let i = 0, j = ecken.length - 1; i < ecken.length; j = i++) {
    const a = ecken[i], b = ecken[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) drin = !drin;
  }
  return drin;
}

/** Abstand eines Punkts zum Rand einer Form (0, wenn er drin liegt). */
function abstand(p: DP, ecken: DP[]): number {
  if (imPolygon(p, ecken)) return 0;
  let best = Infinity;
  for (let i = 0, j = ecken.length - 1; i < ecken.length; j = i++) {
    const a = ecken[j], b = ecken[i];
    const dx = b.x - a.x, dy = b.y - a.y;
    const l = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l));
    best = Math.min(best, Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)));
  }
  return best;
}

/**
 * Die Form zu einem Punkt (z. B. einer Landung aus dem Replay): die Form, in der er liegt, sonst die naechste - aber nur bis `weit` Prozent
 * entfernt (sonst null: der Punkt gehoert zu keiner Stelle).
 */
export function flaecheZu(p: DP, formen: DropFlaeche[], weit = 6): DropFlaeche | null {
  let best: DropFlaeche | null = null;
  let d = Infinity;
  for (const f of formen) {
    const a = abstand(p, f.punkte);
    if (a === 0) return f;
    if (a < d) { d = a; best = f; }
  }
  return d <= weit ? best : null;
}

/** Eine neue, freie Id fuer eine Form. */
export function neueFlaechenId(formen: DropFlaeche[]): string {
  for (let i = formen.length + 1; ; i++) {
    const id = `f${i}`;
    if (!formen.some((f) => f.id === id)) return id;
  }
}
