import fs from '@/lib/ablageFs';
import path from 'path';
import { DATEN_ORT } from '@/lib/datenOrt';
import { liesJson } from '@/lib/ablage';
import { TRIOS_AKTUELL } from '@/lib/triosAktuell';

/*
 * Die Trios der Tierlist - aus app/api/tierlist-trios hierher gezogen (30.11.2026), damit auch der Startstand der Tierlist
 * (lib/tierlistStart) genau dieselbe Liste rechnet. Inhaltlich unveraendert; die Beschreibung der Quellen steht in der Route.
 */

const EIGENE = path.join(DATEN_ORT, 'tierlist-trios.json');
const AUTO = path.join(DATEN_ORT, 'antworten', 'tierlist_trios_auto.json');

export interface TrioMitglied { name: string; land?: string; id?: string }
export interface Trio {
  schluessel: string;
  spieler: TrioMitglied[];
  region?: string;
  quelle: 'admin' | 'auto' | 'aktuell';
  /** Nur bei "aktuell": bestaetigt oder ein Trio, das sich ausprobiert. */
  status?: 'bestaetigt' | 'testet';
  cup?: string;
  platz?: number;
  wann?: string;
}

export const namensTeil = (n: string) => String(n ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Derselbe Schluessel wie getTrioKey in der Tierlist. */
export function schluesselVon(namen: string[]): string {
  const teile = namen.map(namensTeil);
  if (teile.some((t) => !t)) return '';
  return `trio:${teile.sort().join('|')}`;
}

export async function liesEigene(): Promise<Trio[]> {
  try {
    const j = JSON.parse(await fs.readFile(EIGENE, 'utf8'));
    return Array.isArray(j?.trios) ? j.trios : [];
  } catch {
    return [];
  }
}

export async function schreibeEigene(trios: Trio[]) {
  await fs.mkdir(path.dirname(EIGENE), { recursive: true });
  await fs.writeFile(EIGENE, JSON.stringify({ trios }, null, 1), 'utf8');
}

let autoMerker: { bis: number; trios: Trio[]; stand: number | null } | null = null;

export async function liesAuto(): Promise<{ trios: Trio[]; stand: number | null }> {
  if (autoMerker && Date.now() < autoMerker.bis) return autoMerker;
  try {
    const j = JSON.parse(await fs.readFile(AUTO, 'utf8'));
    const trios: Trio[] = (j?.wert?.trios ?? []).map((t: Trio) => ({ ...t, quelle: 'auto' as const }));
    autoMerker = { bis: Date.now() + 5 * 60_000, trios, stand: j?.zeit ?? null };
  } catch {
    autoMerker = { bis: Date.now() + 60_000, trios: [], stand: null };
  }
  return autoMerker;
}

/**
 * Die aktuellen Trios (lib/triosAktuell) mit Anzeigenamen und Land aus den Profilen des Werkzeugs.
 *
 * Ein Profil kennt den Anzeigenamen und das Land zur Konto-Id; fehlt es, steht der Name aus der Aufstellung da.
 */
export async function liesAktuelle(): Promise<Trio[]> {
  let profile: Record<string, { anzeige?: string; name?: string; land?: string }> = {};
  try { profile = await liesJson('spieler-profile.json', {}); } catch { /* ohne Profile: Namen der Aufstellung */ }
  const raus: Trio[] = [];
  for (const t of TRIOS_AKTUELL) {
    const spieler: TrioMitglied[] = t.ids.map((id, i) => {
      const pr = profile[id];
      const land = (pr?.land ?? '').toUpperCase();
      return { id, name: pr?.anzeige || pr?.name || t.namen[i], ...(land ? { land } : {}) };
    });
    const schluessel = schluesselVon(spieler.map((s) => s.name));
    if (schluessel) raus.push({ schluessel, spieler, region: t.region, quelle: 'aktuell', status: t.status });
  }
  return raus;
}

/*
 * Was in der Trio-Tierlist steht: die aktuellen Trios und das, was der Admin selbst angelegt hat.
 *
 * Die vom stuendlichen Lauf errechneten Trios (tierlist_trios_auto.json) gehen nicht mehr in die Liste: aus allen Trios
 * der letzten Spieltage wurden "viel zu viele Leute" (Betreiber, 12.10.2026). Das Skript rechnet sie weiter, sie werden
 * nur nicht mehr gezeigt.
 */
export async function tierlistTrios(): Promise<{ trios: Trio[]; eigene: number; aktuell: number; stand: number | null }> {
  const [eigene, aktuell, auto] = await Promise.all([liesEigene(), liesAktuelle(), liesAuto()]);
  const gesehen = new Set(eigene.map((t) => t.schluessel));
  /*
   * Ein Spieler steht in genau einem Trio (Betreiber, 26.10.2026: "ein Spieler darf jeweils nur ein Team haben" - in der Liste standen Vico, Malibuca und Peterbot mehrfach in verschiedenen Trios).
   * Es gilt das Neueste: was der Admin zuletzt angelegt hat, dann die bestaetigten Aufstellungen, dann die, die sich ausprobieren. Ein Trio, das einen schon vergebenen Spieler enthaelt, faellt heraus.
   */
  const rang = (t: Trio) => (t.quelle === 'admin' ? 0 : t.status === 'bestaetigt' ? 1 : 2);
  const kandidaten = [...eigene, ...aktuell.filter((t) => t.schluessel && !gesehen.has(t.schluessel))]
    .sort((a, b) => rang(a) - rang(b) || (rang(a) === 0 ? String(b.wann ?? '').localeCompare(String(a.wann ?? '')) : 0));
  const vergeben = new Set<string>();
  const trios: Trio[] = [];
  for (const t of kandidaten) {
    const keys = t.spieler.map((m) => (m.id ? `id:${m.id}` : `n:${namensTeil(m.name)}`));
    const namen = t.spieler.map((m) => `n:${namensTeil(m.name)}`);
    if ([...keys, ...namen].some((k) => vergeben.has(k))) continue;
    [...keys, ...namen].forEach((k) => vergeben.add(k));
    trios.push(t);
  }
  return { trios, eigene: eigene.length, aktuell: aktuell.length, stand: auto.stand };
}
