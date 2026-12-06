import { useEffect, useState } from 'react';
import { BR_RAHMEN } from '../../admin/port/lib/zonenKarte';
import { RELOAD_INSELN } from '../../admin/port/app/replays/inselKarten';

/*
 * Die Inseln der Karten-Auswahl (Betreiber 5.12.2026: "wie fortnite.gg" - oben in der Seitenleiste eine Liste aller Inseln, gruppiert).
 *
 * Gelistet wird NUR, wofuer wir ein Bild haben - keine toten Eintraege:
 *   - Battle Royale: die Insel jeder Saison aus insel-bilder.json ("BR:S<N>" -> kartenbilder/<id>.png, Bild /bilder/karte-s<N>.png) und die Insel
 *     von heute (fortnite-api.com ueber /bilder/karte-leer.png). Ist die Insel von heute dieselbe wie die neueste abgelegte Saison (gleiche
 *     Ortsnamen), steht sie nur einmal da ("Season 43 · Current island").
 *   - Reload / Blitz / Sonstige: jedes hochgeladene Bild aus kartenbilder/karten.json, dessen Titel nicht "Battle Royale" ist. Varianten derselben
 *     Insel ("-png" = eigenes Bild, "-nah" = Ausschnitt) zaehlen einmal; genommen wird das Bild, das insel-bilder.json der Insel zuordnet.
 *     Battle-Royale-Bilder ohne Saison-Zuordnung (z. B. "CH7 S4", dasselbe Bild wie S42) bleiben weg - welche Saison sie zeigen, sagt keine Quelle.
 *   Beides kommt aus /api/karten-bild (oeffentlich: { karten, inseln }).
 *
 * Weltausschnitt je Insel (Weltkoordinate in cm -> Bild): Battle Royale wie lib/zonenKarte auf main (BR_RAHMEN je Saison, neuere noch nicht
 * gemessene Saisons den der juengsten gemessenen, aeltere die alte Annahme -135.000..+135.000); Reload nur, wo geeicht (RELOAD_INSELN: Nitemare
 * Island; RELOAD_HUB unten: Surf City). Ohne Rahmen zeigt die Insel nur ihr Bild (keine Marker, keine Koordinaten).
 */

export interface Rahmen { x0: number; y0: number; spanne: number }
export type InselGruppe = 'Battle Royale' | 'Reload' | 'Blitz' | 'Other';
export const INSEL_GRUPPEN: InselGruppe[] = ['Battle Royale', 'Reload', 'Blitz', 'Other'];
export interface Insel {
  id: string;
  gruppe: InselGruppe;
  name: string;
  unter?: string;
  bild: string;
  rahmen: Rahmen | null;
  /** Battle-Royale-Saison (fuer Ortsnamen und unsere Replay-Truhen) */
  saison?: number;
  /** die Insel von heute */
  heute?: boolean;
  /** Schluessel unserer Replay-Truhen (karte/kisten/<schluessel>.json): "br-s44", "reload-SourSpawn" ... - Reload auch ohne gemessenen Rahmen: dann
   *  bringt die Datei einen aus den Replays geschaetzten mit (tools/kisten-aus-replays.mjs, Feld rahmen). */
  kisten?: string;
}

/*
 * Weltausschnitt weiterer Reload-Inseln, hier im Hub an unseren eigenen Replays geeicht (6.12.2026; RELOAD_INSELN auf main kennt nur Nitemare):
 *   Surf City (PiperBoot): 84 Games der Reload ZB Duos Cash Cups (S43), 31.000 Truhen und die Spielerorte gegen die Landflaeche des Bildes
 *   (2.048 px) - Gittersuche ueber Mitte und Spanne: 91 % der Spielerorte und 95 % der Truhen auf Land, die Orte decken 70 % der Insel ab;
 *   Truhen fallen auf Haeuser und Orte, die Spieler reichen bis an die Kueste. Genauigkeit ~1 % der Spanne (rund 10-20 px im Bild).
 */
const RELOAD_HUB: Record<string, Rahmen> = {
  PiperBoot: { x0: -104_150, y0: -120_000, spanne: 208_300 },
};

const BR_STANDARD: Rahmen = { x0: -135_000, y0: -135_000, spanne: 270_000 };
const JUENGSTE_GEMESSEN = Math.max(...Object.keys(BR_RAHMEN).map(Number));
export function brRahmen(saison: number | null): Rahmen {
  if (saison === null) return BR_RAHMEN[JUENGSTE_GEMESSEN];
  return BR_RAHMEN[saison] ?? (saison > JUENGSTE_GEMESSEN ? BR_RAHMEN[JUENGSTE_GEMESSEN] : BR_STANDARD);
}

interface Kartenbild { id: string; titel: string }
export interface Ort { id: string; name: string; x: number; y: number }
export const benannt = (o: { id: string }) => /\.POI\./.test(o.id);

/** "Battle Royale - CH7 S3" -> "Chapter 7 · Season 3" */
function kapitel(titel: string | undefined) {
  const m = /CH\s*(\d+)\s*S\s*(\d+)/i.exec(titel ?? '');
  return m ? `Chapter ${m[1]} · Season ${m[2]}` : undefined;
}
const ohneZusatz = (t: string) => t.replace(/^(Reload|Blitz|Battle Royale)\s*[-–:]\s*/i, '').replace(/\s*\(.*\)\s*$/, '').trim();
const grundId = (id: string) => id.replace(/-(png|nah)$/, '');
const namensSet = (l: Ort[]) => new Set(l.map((o) => o.name.toLowerCase()));

async function json<T>(u: string): Promise<T | null> {
  try { const r = await fetch(u); if (!r.ok) return null; return await r.json() as T; } catch { return null; }
}

export interface InselDaten { liste: Insel[]; orteHeute: Ort[]; standHeute: string | null }

/** Die Inseln der Auswahl (einmal je Sitzung geladen). */
let laden: Promise<InselDaten> | null = null;
function inselnLaden(): Promise<InselDaten> {
  laden ??= (async () => {
    const [kb, heute] = await Promise.all([
      json<{ karten?: Kartenbild[]; inseln?: Record<string, string> }>('/api/karten-bild'),
      json<{ orte?: Ort[]; stand?: string }>('/api/fortnite-map'),
    ]);
    const karten = kb?.karten ?? []; const zuordnung = kb?.inseln ?? {};
    const titelVon = (id: string) => karten.find((k) => k.id === id)?.titel;
    const orteHeute = heute?.orte ?? [];
    const liste: Insel[] = [];

    // Battle Royale: neueste Saison zuerst
    const saisons = Object.keys(zuordnung).map((k) => Number(/^BR:S(\d+)$/.exec(k)?.[1])).filter((n) => Number.isInteger(n) && n > 0).sort((a, b) => b - a);
    // Ist die Insel von heute die neueste abgelegte? (gleiche Ortsnamen - mindestens 80 % in beide Richtungen)
    let heuteIst: number | null = null;
    if (saisons.length && orteHeute.length) {
      const fest = await json<{ orte?: Ort[]; eingefroren?: boolean }>(`/api/fortnite-map?saison=${saisons[0]}`);
      const a = namensSet(orteHeute); const b = namensSet(fest?.orte ?? []);
      const gleich = [...a].filter((n) => b.has(n)).length;
      if (b.size && gleich >= 0.8 * Math.max(a.size, b.size)) heuteIst = saisons[0];
    }
    if (heuteIst === null) liste.push({ id: 'heute', gruppe: 'Battle Royale', name: 'Current island', unter: 'Today’s map', bild: '/bilder/karte-leer.png', rahmen: brRahmen(null), heute: true });
    for (const n of saisons) {
      const id = zuordnung[`BR:S${n}`];
      if (n === heuteIst) {
        liste.push({ id: `br-s${n}`, gruppe: 'Battle Royale', name: `Season ${n}`, unter: 'Current island', bild: '/bilder/karte-leer.png', rahmen: brRahmen(n), saison: n, heute: true, kisten: `br-s${n}` });
        continue;
      }
      liste.push({ id: `br-s${n}`, gruppe: 'Battle Royale', name: `Season ${n}`, unter: kapitel(titelVon(id)), bild: `/bilder/karte-s${n}.png`, rahmen: brRahmen(n), saison: n, kisten: `br-s${n}` });
    }

    // Reload, Blitz und alles andere
    const codeVon = new Map(Object.entries(zuordnung).filter(([k]) => !k.startsWith('BR')).map(([k, v]) => [v, k]));
    const gesehen = new Set<string>();
    const sortiert = [...karten].sort((a, b) => Number(codeVon.has(b.id)) - Number(codeVon.has(a.id)) || Number(a.id !== grundId(a.id)) - Number(b.id !== grundId(b.id)));
    for (const k of sortiert) {
      if (/^battle royale/i.test(k.titel) || /^battle-royale/.test(k.id)) continue;
      const g = grundId(k.id); if (gesehen.has(g)) continue; gesehen.add(g);
      const gruppe: InselGruppe = /^reload/i.test(k.titel) ? 'Reload' : /^blitz/i.test(k.titel) ? 'Blitz' : 'Other';
      const code = codeVon.get(k.id);
      const geeicht = code ? RELOAD_INSELN[code] ?? RELOAD_HUB[code] : undefined;
      liste.push({ id: g, gruppe, name: ohneZusatz(k.titel) || k.titel, bild: `/bilder/karten/${encodeURIComponent(k.id)}.png`, rahmen: geeicht ? { x0: geeicht.x0, y0: geeicht.y0, spanne: geeicht.spanne } : null, ...(code ? { kisten: `reload-${code}` } : {}) });
    }
    const rang = (i: Insel) => INSEL_GRUPPEN.indexOf(i.gruppe);
    liste.sort((a, b) => rang(a) - rang(b) || (a.gruppe === 'Battle Royale' ? 0 : a.name.localeCompare(b.name)));
    // Notfall: ohne Antwort der Seite wenigstens die Karte von heute
    if (!liste.length) liste.push({ id: 'heute', gruppe: 'Battle Royale', name: 'Current island', bild: '/bilder/karte-leer.png', rahmen: brRahmen(null), heute: true });
    return { liste, orteHeute, standHeute: heute?.stand ?? null };
  })();
  return laden;
}

export function useInseln() {
  const [d, setD] = useState<InselDaten | null>(null);
  useEffect(() => { let weg = false; inselnLaden().then((x) => { if (!weg) setD(x); }).catch(() => {}); return () => { weg = true; }; }, []);
  return d;
}

/** Ortsnamen einer Insel: heute aus fortnite-api.com, eine vergangene Saison eingefroren (/api/fortnite-map?saison=N), sonst keine. */
const ORTE = new Map<string, Promise<Ort[]>>();
export function orteVon(insel: Insel, heute: Ort[]): Promise<Ort[]> {
  if (insel.heute) return Promise.resolve(heute);
  if (!insel.saison || !insel.rahmen) return Promise.resolve([]);
  const k = String(insel.saison);
  let p = ORTE.get(k);
  if (!p) { p = json<{ orte?: Ort[]; eingefroren?: boolean }>(`/api/fortnite-map?saison=${insel.saison}`).then((j) => (j?.eingefroren ? j.orte ?? [] : [])); ORTE.set(k, p); }
  return p;
}
