/*
 * Truhen aus den Replays zu einer Stelle je Truhe zusammenfassen (Betreiber 5.12.2026: "zoomed in, every chest shows as one chest icon").
 *
 * Die Replay-Auswertung (kisten-aus-replays.json) legt Punkte, die naeher als ~4 m beieinander liegen, schon zusammen - die Lage ist aber die
 * ungefaehre Stelle beim Oeffnen, deshalb zerfaellt eine Truhe oft in mehrere Punkte 4-8 m auseinander. Gemessen an den 80 S43-Cup-Replays
 * (5.12.2026): um oft geoeffnete Truhen (>= 15 Spiele) liegen schwaechere Punkte derselben Art und Etage zwischen 4 und 8 m rund 2,5-mal so dicht
 * wie weiter weg; ab ~8-9 m ist es der normale Abstand zu anderen Truhen. Daher:
 *   - gleiche Art (Truhe / Munitionskiste), waagrecht hoechstens RADIUS_CM, Hoehe hoechstens ETAGE_CM auseinander (ein Stockwerk ist ~384 cm,
 *     Truhen uebereinander in einem Haus bleiben also getrennt);
 *   - die am oefteren geoeffnete Stelle ist der Anker (ihre Lage gilt), schwaechere Punkte gehen an den naechsten Anker - keine Ketten;
 *   - nie mehr als "in allen Spielen geoeffnet": wuerde die Summe die Zahl der Spiele uebersteigen, kann es nicht dieselbe Truhe sein, der Punkt
 *     bleibt eigen. Geoeffnet-Zahlen und Beute werden addiert.
 */

export const RADIUS_CM = 800;
export const ETAGE_CM = 250;

export interface BeuteObjekt { typ: string; x: number; y: number; z?: number; geoeffnet: number; anteil: number; loot: Array<{ item: string; n: number }> }

export function kistenZusammenfassen<T extends BeuteObjekt>(objekte: T[], spiele: number): T[] {
  const sortiert = [...objekte].sort((a, b) => b.geoeffnet - a.geoeffnet);
  const anker: T[] = [];
  const raster = new Map<string, number[]>();
  const zelle = (typ: string, x: number, y: number) => `${typ}:${Math.floor(x / RADIUS_CM)}:${Math.floor(y / RADIUS_CM)}`;
  for (const o of sortiert) {
    const cx = Math.floor(o.x / RADIUS_CM); const cy = Math.floor(o.y / RADIUS_CM);
    let best = -1; let bestD = Infinity;
    for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) {
      for (const i of raster.get(`${o.typ}:${cx + dx}:${cy + dy}`) ?? []) {
        const a = anker[i];
        const d = Math.hypot(a.x - o.x, a.y - o.y);
        if (d >= RADIUS_CM || d >= bestD) continue;
        if (Math.abs((a.z ?? 0) - (o.z ?? 0)) >= ETAGE_CM) continue;
        if (spiele > 0 && a.geoeffnet + o.geoeffnet > spiele) continue;
        best = i; bestD = d;
      }
    }
    if (best < 0) {
      const k = zelle(o.typ, o.x, o.y);
      raster.set(k, [...(raster.get(k) ?? []), anker.length]);
      anker.push({ ...o, loot: [...(o.loot ?? [])] });
      continue;
    }
    const a = anker[best];
    a.geoeffnet += o.geoeffnet;
    a.anteil = spiele > 0 ? a.geoeffnet / spiele : a.anteil + o.anteil;
    const m = new Map(a.loot.map((l) => [l.item, l.n]));
    for (const l of o.loot ?? []) m.set(l.item, (m.get(l.item) ?? 0) + l.n);
    a.loot = [...m].map(([item, n]) => ({ item, n })).sort((p, q) => q.n - p.n);
  }
  return anker;
}
