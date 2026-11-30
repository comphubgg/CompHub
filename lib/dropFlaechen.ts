/*
 * Die Stellen einer Drop Map als Formen (Betreiber, 30.11.2026: "die Standard-Formen wie bei Noble - wie unsere Trios-Drop-Maps").
 *
 * Jede Veranstaltung (Creator-Session, CompHub Cup, Admin-Vorschau) hat ihren eigenen Satz Formen. Ohne eigenen Satz gilt der Standard der Insel
 * (lib/dropStandard: die Formvorlage des Karten-Werkzeugs, sonst die Formen der veroeffentlichten Turnierkarten derselben Insel). Der Veranstalter
 * kann Formen loeschen, umformen, umbenennen, verschieben und neue zeichnen; "Reset to standard" holt den Standard zurueck.
 * Spieler beanspruchen eine Form (keinen freien Punkt): ein Team = dunkel, zwei oder mehr = rot (umkaempft).
 *
 * Hier nur das, was ohne Ablage geht (auch im Browser): pruefen, Form unter einem Punkt, naechste Form. Alles in Prozent des Kartenbildes.
 */

export interface DP { x: number; y: number }
export interface DropFlaeche { id: string; name?: string; punkte: DP[] }

/** Ein Team (Solos: ein Spieler) auf der Drop Map. */
export interface DropKartenTeam {
  schluessel: string;
  /** Teamname, wenn es einen gibt. */
  name?: string | null;
  spieler: string[];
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
  /** Das Team dessen, der die Karte ansieht (schluessel in teams) - nur wenn er eine Stelle waehlen darf. */
  eigenes?: string | null;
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
  return { formen };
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
