import { liesJson } from '@/lib/ablage';
import { rechteckig, type DropFlaeche, type DP } from '@/lib/dropFlaechen';

/*
 * Der Standard-Satz Formen einer Insel (Betreiber, 30.11.2026: "die Standard-Formen wie bei Noble - dieselben wie unsere Trios-Drop-Maps").
 * Keine Form wird hier gezeichnet - es sind die Formen, die die Seite schon zeigt:
 *
 *   1. die Formvorlage des Karten-Werkzeugs zu diesem Kartenbild (karten-vorlagen.json, /api/karten-vorlage - "einmal gezeichnet, bleiben sie liegen");
 *   2. sonst die Formen der veroeffentlichten Turnierkarten derselben Insel (turnier-karten.json, gleiches bildId - z. B. die Trios-Karten der
 *      Performance Evaluation mit Nobles Formen): neueste Karte zuerst, eine Form, die eine schon genommene Stelle zu mehr als 30 % ueberdeckt, faellt weg.
 *      So entsteht je Ort genau eine Form, und Orte, die nur eine aeltere Karte kennt, kommen dazu.
 */

interface Spot { id?: string; punkte?: DP[]; name?: string }
interface Kasten { x0: number; y0: number; x1: number; y1: number }

const kasten = (p: DP[]): Kasten => ({ x0: Math.min(...p.map((q) => q.x)), y0: Math.min(...p.map((q) => q.y)), x1: Math.max(...p.map((q) => q.x)), y1: Math.max(...p.map((q) => q.y)) });
const flaeche = (k: Kasten) => Math.max(0, k.x1 - k.x0) * Math.max(0, k.y1 - k.y0);
function ueberdeckt(a: Kasten, b: Kasten): number {
  const s = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  return s / (Math.min(flaeche(a), flaeche(b)) || 1);
}

const gueltig = (s: Spot): s is Spot & { punkte: DP[] } => Array.isArray(s.punkte) && s.punkte.length >= 3
  && s.punkte.every((q) => Number.isFinite(q?.x) && Number.isFinite(q?.y));

/** Der Standard-Satz fuer ein Kartenbild (Id wie in kartenbilder/karten.json, z. B. battle-royale-s43). Leer, wenn die Insel keine Formen kennt. */
export async function standardFlaechen(bildId: string): Promise<DropFlaeche[]> {
  const vorlagen = await liesJson<Record<string, { spots?: Spot[] }>>('karten-vorlagen.json', {}).catch(() => ({} as Record<string, { spots?: Spot[] }>));
  const vorlage = (vorlagen[bildId]?.spots ?? []).filter(gueltig);
  if (vorlage.length) return rechteckig(vorlage.map((s, i) => ({ id: `s${i + 1}`, ...(s.name ? { name: String(s.name).slice(0, 32) } : {}), punkte: s.punkte.map((q) => ({ x: q.x, y: q.y })) })));

  const karten = await liesJson<Array<{ bildId?: string; oeffentlich?: boolean; geaendert?: number; spots?: Spot[] }>>('turnier-karten.json', []).catch(() => []);
  const gleich = karten.filter((k) => k.bildId === bildId && (k.spots ?? []).length);
  const oeffentlich = gleich.filter((k) => k.oeffentlich !== false);
  const quelle = (oeffentlich.length ? oeffentlich : gleich).sort((a, b) => (b.geaendert ?? 0) - (a.geaendert ?? 0));
  const raus: Array<{ k: Kasten; f: DropFlaeche }> = [];
  for (const karte of quelle) for (const s of (karte.spots ?? []).filter(gueltig)) {
    const k = kasten(s.punkte);
    if (!flaeche(k) || raus.some((r) => ueberdeckt(r.k, k) > 0.3)) continue;
    raus.push({ k, f: { id: `s${raus.length + 1}`, ...(s.name ? { name: String(s.name).slice(0, 32) } : {}), punkte: s.punkte.map((q) => ({ x: q.x, y: q.y })) } });
  }
  // Von oben links nach unten rechts - feste Reihenfolge, damit die Ids von Aufruf zu Aufruf gleich bleiben.
  raus.sort((a, b) => a.k.y0 - b.k.y0 || a.k.x0 - b.k.x0);
  // Nur Rechtecke (Betreiber, 30.11.2026): Nobles Polygone werden Rechtecke, Ueberdeckungen aufgeloest.
  return rechteckig(raus.map((r, i) => ({ ...r.f, id: `s${i + 1}` })));
}
