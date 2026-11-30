import { liesJson } from '@/lib/ablage';
import { liesOrgs, orgKennung, type Org } from '@/lib/orgs';
import { cupNameAusKennung } from '@/lib/rundenName';
import { JAHR_SAISONS } from '@/lib/saisonJahre';
import { kontoVerlauf } from '@/lib/spielerVerlauf';
import { DOLLAR, ORDINAL, type Kader, type Meilenstein, type Saison, type Top3 } from '@/lib/saisonZeitleisteTypen';

/*
 * Die Saison-Zeitleiste eines Spielers, Duos oder einer Org (Betreiber, 30.11.2026: "ein Diagramm, in welchen Cups er Top 3 war, was er erreicht
 * hat, Meilensteine - nicht zu voll"). Zuerst fuer die Awards-Detailseiten; die Darstellung (app/components/SaisonZeitleiste.tsx) nimmt nur das
 * Ergebnis dieser Datei und laesst sich so auch auf anderen Seiten einhaengen.
 *
 * Quellen - nur was die Seite selbst fuehrt, nichts geschaetzt:
 *   - Platzierungen, Preisgeld, Tag: der Turnierverlauf des Kontos (lib/spielerVerlauf, dieselbe Quelle wie der Verlauf im Spielerprofil und
 *     dieselbe Preisgeld-Rechnung wie "Most earnings"). Fehlt dort der Tag eines Spieltags, gilt der Beginn des Fensters aus cup-archiv.json.
 *     Ohne Tag faellt der Eintrag weg (er laesst sich keinem Monat zuordnen).
 *   - Orgs: orgs.json (Admin /admin/orgs, mit Liquipedia abgeglichen): "seit" je Spieler, ehemalige mit "seit"/"bis". Ergebnisse zaehlen fuer die
 *     Org nur zwischen Beitritt und Austritt; ohne Beitrittsdatum zaehlen sie nicht.
 *   - Meilensteine von Hand: das Feld "meilensteine" am Nominierten (Awards-Editor) - sie gehen vor.
 */

const JAHR = 2026;
const JAHR_START = Date.UTC(JAHR, 0, 1);
const JAHR_ENDE = Date.UTC(JAHR + 1, 0, 1);
const SAISONS = new Set(JAHR_SAISONS[JAHR] ?? []);
/** Hoechstens so viele Meilensteine ("nicht zu voll"). */
const MAX_MEILENSTEINE = 6;

/* ------------------------------------------------------------------ Kleinkram */

const tagText = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const imJahr = (ms: number | null | undefined): ms is number => typeof ms === 'number' && ms >= JAHR_START && ms < JAHR_ENDE;
const tagImJahr = (tag: string | null | undefined) => !!tag && tag.startsWith(`${JAHR}-`);

/**
 * Der Tag je windowId fuer Spieltage, deren Tag der Verlauf nicht kennt - dieselben Quellen wie die Preisgeld-Posten (lib/szeneStats geldRechnen):
 * Epics Bestenliste der Grand Finals (fncs-endspiele.json), dann der Fensterbeginn aus cup-archiv.json. Zehn Minuten im Speicher.
 */
let archivTage: { bis: number; wert: Promise<Map<string, number>> } | null = null;
function fensterTage(): Promise<Map<string, number>> {
  if (archivTage && archivTage.bis > Date.now()) return archivTage.wert;
  const wert = Promise.all([
    liesJson<{ endspiele?: Array<{ fenster?: string[]; datum?: number }> } | null>('fncs-endspiele.json', null).catch(() => null),
    liesJson<Array<{ windowId?: string; begin?: number }>>('cup-archiv.json', []).catch(() => []),
  ]).then(([endspiele, archiv]) => {
    const m = new Map<string, number>();
    for (const e of endspiele?.endspiele ?? []) for (const w of e.fenster ?? []) if (typeof e.datum === 'number' && !m.has(w)) m.set(w, e.datum);
    for (const f of Array.isArray(archiv) ? archiv : []) if (f.windowId && typeof f.begin === 'number' && !m.has(f.windowId)) m.set(f.windowId, f.begin);
    return m;
  });
  archivTage = { bis: Date.now() + 10 * 60_000, wert };
  return wert;
}

let orgMerker: { bis: number; wert: Promise<Org[]> } | null = null;
function orgs(): Promise<Org[]> {
  if (orgMerker && orgMerker.bis > Date.now()) return orgMerker.wert;
  const wert = liesOrgs().catch(() => [] as Org[]);
  orgMerker = { bis: Date.now() + 10 * 60_000, wert };
  return wert;
}

/**
 * Ein Event aus mehreren Spieltagen: Runde 1/2 eines Cups, Tag 1/2 eines Finals, die Tage einer LAN. Victory Cups heissen "Round2_Day2" - dort
 * ist jeder Tag ein eigener Cup, deshalb faellt "Day" nur bei Finals und LAN-Kennungen weg.
 */
function eventKennung(w: string): string {
  let k = w.replace(/_?Round\d+/gi, '');
  if (/final/i.test(w) || /^[A-Za-z]+(_Finals?)?_Day\d+$/.test(w)) k = k.replace(/_Day\d+/gi, '');
  return k;
}

const GROSS = /FNCS Major|Grand Final|Global Championship|Summit|EWC|Esports World Cup|Elite Series|Championship|LAN/i;
const KLEIN = /Last Chance|LCL|Practice|Division|Qualifier|Performance|Victory|Cash Cup|Ranked/i;

/** Der Titel fuer die Anzeige: ohne Kennungs-Reste, bei Cups mit Nummer ("Week 3", "Event 9"). */
function anzeigeTitel(w: string, titel: string, region: string): string {
  let t = titel && /\s/.test(titel) ? titel : (cupNameAusKennung(w) || titel || w);
  t = t.replace(/\s*\(Battle Royale\)/g, '').replace(/\s+/g, ' ').trim();
  if (/Major\d_Final/i.test(w) && !/final/i.test(t)) t = `${t} Grand Finals`;
  const nr = /(Week|Event)(\d+)/.exec(w);
  if (nr && !new RegExp(`${nr[1]} ${nr[2]}`, 'i').test(t)) t = `${t} · ${nr[1]} ${nr[2]}`;
  // Weltweite Events ohne Region (die Global Championship steht im Verlauf unter "EU").
  if (region && region !== 'LAN' && !/\b(EU|NAC|NAW|BR|ASIA|OCE|ME)\b/.test(t) && !/Global Championship|Summit|EWC|World Cup/i.test(t)) t = `${t} (${region})`;
  return t;
}

/* ------------------------------------------------------------------ Ergebnisse eines Kontos */

interface Ergebnis {
  key: string; datum: number | null; platz: number; titel: string; region: string; preis: number; gross: boolean; lan: boolean;
  /** Steht fuer den Endstand des Events (letzte Runde, Finale, Preisgeld oder LAN). */
  zaehlt: boolean;
}

/** Je Event der Endstand eines Kontos im Wettkampfjahr (Saisons des Jahres, dazu Kalendertage des Jahres). */
async function ergebnisseVon(epicId: string): Promise<Ergebnis[]> {
  const [{ stand, konto }, tage] = await Promise.all([kontoVerlauf(epicId), fensterTage()]);
  if (!stand || !konto) return [];
  const jeEvent = new Map<string, Array<{ w: string; datum: number | null; platz: number; preis: number; finale: boolean; lan: boolean; titel: string; region: string }>>();
  for (const [d, platz, , , preis] of konto.z) {
    const t = stand.tage[d];
    if (!t) continue;
    // Nur Saisons des Jahres - alte Grand Finals (S28 ...) liegen unter "LAN" mit dem Tag ihres Imports.
    const lanKennung = t.s === 'LAN' && !/(^|_)S\d+_/.test(t.w);
    if (!SAISONS.has(t.s) && !lanKennung) continue;
    // LAN nur, wo der Verlauf es so fuehrt (Region oder Saison "LAN" - die LAN-Preislisten), nicht nach dem Namen geraten.
    const lan = t.r === 'LAN' || t.s === 'LAN';
    const k = `${eventKennung(t.w)}|${t.r}`;
    const l = jeEvent.get(k) ?? jeEvent.set(k, []).get(k)!;
    l.push({ w: t.w, datum: t.d || tage.get(t.w) || null, platz, preis: preis || 0, finale: !!t.fi, lan, titel: t.t, region: t.r });
  }
  const aus: Ergebnis[] = [];
  for (const [k, l] of jeEvent) {
    // Der Endstand: der spaeteste Spieltag des Events (bei gleichem Tag die hoehere Runde).
    l.sort((a, b) => (a.datum ?? 0) - (b.datum ?? 0) || a.w.localeCompare(b.w, 'en', { numeric: true }));
    const e = l[l.length - 1];
    const titel = anzeigeTitel(e.w, e.titel, e.lan ? 'LAN' : e.region);
    aus.push({
      key: k, datum: e.datum, platz: e.platz, titel, region: e.lan ? 'LAN' : e.region, preis: l.reduce((s, x) => s + x.preis, 0),
      gross: e.lan || (GROSS.test(titel) && !KLEIN.test(titel)), lan: e.lan,
      zaehlt: e.finale || e.preis > 0 || e.lan,
    });
  }
  return aus;
}

const alsTop3 = (e: Ergebnis, wer: string[] = []): Top3 => ({
  key: `${e.key}|${e.platz}`, datum: e.datum as number, platz: e.platz as 1 | 2 | 3, titel: e.titel, region: e.region, preis: e.preis, gross: e.gross, lan: e.lan, wer,
});
const istTop3 = (e: Ergebnis) => e.zaehlt && e.platz >= 1 && e.platz <= 3 && imJahr(e.datum);

/** Top-3 mehrerer Konten zusammengelegt: dasselbe Event mit demselben Platz ist eine Platzierung (Duo, Org-Spieler im selben Team). */
function zusammenlegen(je: Array<{ name: string; ergebnisse: Ergebnis[] }>): Top3[] {
  const m = new Map<string, Top3>();
  for (const { name, ergebnisse } of je) {
    for (const e of ergebnisse) {
      if (!istTop3(e)) continue;
      const t = alsTop3(e, [name]);
      const da = m.get(t.key);
      if (da) { if (!da.wer.includes(name)) da.wer.push(name); } else m.set(t.key, t);
    }
  }
  return [...m.values()].sort((a, b) => a.datum - b.datum);
}

/* ------------------------------------------------------------------ Meilensteine */

const kurzTag = tagText;

/** Erzeugte Meilensteine aus Platzierungen: Titel, erster Sieg, erste LAN, groesster Zahltag. */
function ausErgebnissen(ergebnisse: Ergebnis[], top3: Top3[], wer?: (t: Top3) => string): Meilenstein[] {
  const raus: Array<Meilenstein & { rang: number; key: string }> = [];
  const vorn = (t: Top3) => (wer ? `${wer(t)} ` : '');
  const siege = top3.filter((t) => t.platz === 1);
  // Titel bei Majors/LANs - die groessten zuerst.
  for (const t of [...siege].filter((x) => x.gross).sort((a, b) => b.preis - a.preis).slice(0, 3)) {
    raus.push({ datum: kurzTag(t.datum), text: `${vorn(t)}${wer ? 'won' : 'Won'} ${t.titel}${t.preis > 0 ? ` · ${DOLLAR(t.preis)}` : ''}`, von: 'archiv', rang: 1, key: t.key });
  }
  // Podest bei einem Major/LAN ohne Sieg - das beste (hoechstens eins, damit es nicht voll wird).
  const podest = top3.filter((t) => t.gross && t.platz > 1).sort((a, b) => a.platz - b.platz || b.preis - a.preis)[0];
  if (podest) raus.push({ datum: kurzTag(podest.datum), text: `${vorn(podest)}${ORDINAL(podest.platz)} at ${podest.titel}${podest.preis > 0 ? ` · ${DOLLAR(podest.preis)}` : ''}`, von: 'archiv', rang: 2, key: podest.key });
  const erster = siege[0];
  if (erster && !raus.some((r) => r.key === erster.key)) {
    raus.push({ datum: kurzTag(erster.datum), text: `First win of ${JAHR}: ${erster.titel}${wer ? ` (${wer(erster)})` : ''}`, von: 'archiv', rang: 4, key: erster.key });
  }
  const gewertet = ergebnisse.filter((e) => e.zaehlt && imJahr(e.datum)).sort((a, b) => (a.datum as number) - (b.datum as number));
  const lan = gewertet.find((e) => e.lan);
  if (lan && !raus.some((r) => r.key.startsWith(`${lan.key}|`))) {
    raus.push({ datum: kurzTag(lan.datum as number), text: `First LAN of the year: ${ORDINAL(lan.platz)} at ${lan.titel}`, von: 'archiv', rang: 2, key: `${lan.key}|${lan.platz}` });
  }
  const zahltag = [...gewertet].sort((a, b) => b.preis - a.preis)[0];
  if (zahltag && zahltag.preis > 0 && !raus.some((r) => r.key.startsWith(`${zahltag.key}|`))) {
    raus.push({ datum: kurzTag(zahltag.datum as number), text: `Biggest payday: ${DOLLAR(zahltag.preis)} for ${ORDINAL(zahltag.platz)} at ${zahltag.titel}`, von: 'archiv', rang: 3, key: `${zahltag.key}|${zahltag.platz}` });
  }
  return raus.sort((a, b) => a.rang - b.rang).map(({ datum, text, von }) => ({ datum, text, von }));
}

/**
 * Preisgeld-Schwelle: die hoechste runde Summe, die das Preisgeld des Wettkampfjahres im Lauf des Jahres ueberschritten hat. Nur wenn jeder
 * bezahlte Posten einen Tag hat - sonst liesse sich nicht sagen, wann sie fiel.
 */
function schwelle(ergebnisse: Ergebnis[]): Meilenstein | null {
  const bezahlt = ergebnisse.filter((e) => e.preis > 0);
  if (!bezahlt.length || bezahlt.some((e) => e.datum === null)) return null;
  bezahlt.sort((a, b) => (a.datum as number) - (b.datum as number));
  let summe = 0;
  let best: Meilenstein | null = null;
  for (const e of bezahlt) {
    const vorher = summe;
    summe += e.preis;
    for (const s of [100_000, 250_000, 500_000, 1_000_000]) {
      if (vorher < s && summe >= s && imJahr(e.datum)) best = { datum: kurzTag(e.datum as number), text: `Passed ${DOLLAR(s)} in ${JAHR} prize money`, von: 'archiv' };
    }
  }
  return best;
}

/** Wechsel zu einer Org im Jahr (orgs.json, "seit" des aktuellen Kaders). */
function beitritte(epicIds: string[], alle: Org[]): Meilenstein[] {
  const raus: Meilenstein[] = [];
  for (const o of alle) {
    for (const s of o.spieler) {
      if (s.epicId && epicIds.includes(s.epicId) && s.rolle !== 'creator' && tagImJahr(s.seit)) raus.push({ datum: s.seit, text: `Joined ${o.name}`, von: 'archiv' });
    }
  }
  return raus;
}

/** Hand vor Archiv: ein erzeugter Meilenstein am selben Tag faellt weg; dann hoechstens MAX_MEILENSTEINE, nach Datum. */
function mischen(hand: Meilenstein[], erzeugt: Meilenstein[]): Meilenstein[] {
  const handTage = new Set(hand.map((h) => h.datum).filter(Boolean));
  const rest = erzeugt.filter((e) => !e.datum || !handTage.has(e.datum));
  const gesehen = new Set<string>();
  const alle = [...hand, ...rest].filter((m) => { const k = m.text.toLowerCase(); if (gesehen.has(k)) return false; gesehen.add(k); return true; })
    .slice(0, MAX_MEILENSTEINE);
  return alle.sort((a, b) => (a.datum ?? '9999').localeCompare(b.datum ?? '9999'));
}

/* ------------------------------------------------------------------ Nominierte */

export interface ZeitleistenEingabe {
  art: 'spieler' | 'duo' | 'person' | 'clip';
  name: string;
  epicId?: string | null;
  mitglieder?: Array<{ name: string; epicId: string | null }>;
  /** Kategorie-Kennung - Orgs werden an ihr erkannt. */
  kategorie: string;
  /** Epic-Id -> gespeichertes Team der Spieler-Nominierten (Beleg, dass ein Ehemaliger ohne "bis" im Jahr noch bei der Org war). */
  teamsDerSpieler?: Record<string, string>;
  /** Von Hand gepflegte Meilensteine (Awards-Editor). */
  meilensteine?: Meilenstein[] | Array<{ datum: string | null; text: string }>;
}

const leer = (hand: Meilenstein[]): Saison | null => (hand.length ? { jahr: JAHR, zeitleiste: false, top3: [], meilensteine: mischen(hand, []), kader: null, stand: Date.now() } : null);

/** Ein Spieler oder ein Duo (mehrere Konten). */
export async function saisonFuerSpieler(konten: Array<{ name: string; epicId: string }>, hand: Meilenstein[] = []): Promise<Saison | null> {
  const je = await Promise.all(konten.map(async (k) => ({ name: k.name, ergebnisse: await ergebnisseVon(k.epicId).catch(() => [] as Ergebnis[]) })));
  if (!je.some((j) => j.ergebnisse.length)) return leer(hand);
  const duo = konten.length > 1;
  const top3 = zusammenlegen(je).map((t) => ({ ...t, wer: duo ? t.wer : [] }));
  const alleOrgs = await orgs();
  let erzeugt: Meilenstein[];
  if (duo) {
    // Fuer ein Duo zaehlen nur gemeinsame Platzierungen als Titel; wer allein war, steht dabei.
    const gemeinsam = je[0].ergebnisse.filter((e) => je.slice(1).every((j) => j.ergebnisse.some((x) => x.key === e.key && x.platz === e.platz)));
    erzeugt = ausErgebnissen(gemeinsam, top3.filter((t) => t.wer.length === konten.length));
  } else {
    erzeugt = [...ausErgebnissen(je[0].ergebnisse, top3), ...beitritte(konten.map((k) => k.epicId), alleOrgs)];
    const s = schwelle(je[0].ergebnisse);
    if (s) erzeugt.push(s);
  }
  return { jahr: JAHR, zeitleiste: true, top3, meilensteine: mischen(hand, erzeugt), kader: null, stand: Date.now() };
}

/** Die Org zu einem Nominierten: gleiche Kennung oder gleicher Name. */
function orgZu(alle: Org[], name: string, id?: string): Org | null {
  const k = orgKennung(name);
  return alle.find((o) => o.id === id || o.id === k || orgKennung(o.name) === k) ?? null;
}

/** Eine Org: Ergebnisse ihrer Spieler waehrend ihrer Zeit dort, Kader des Jahres. */
export async function saisonFuerOrg(name: string, id: string | undefined, hand: Meilenstein[] = [], teamsDerSpieler: Record<string, string> = {}): Promise<Saison | null> {
  const o = orgZu(await orgs(), name, id);
  if (!o) return leer(hand);
  const pros = o.spieler.filter((s) => s.rolle === 'pro');
  // Wer fuer die Org gespielt hat, mit Zeitraum - nur mit Konto UND Beitrittstag (sonst laesst sich nichts zuordnen).
  const zeitraeume = [
    ...pros.filter((s) => s.epicId && s.seit).map((s) => ({ name: s.name, epicId: s.epicId as string, ab: Date.parse(`${s.seit}T00:00:00Z`), bis: Infinity })),
    ...(o.ehemalige ?? []).filter((e) => e.epicId && e.seit && e.bis && e.bis >= `${JAHR}-01-01`)
      .map((e) => ({ name: e.name, epicId: e.epicId as string, ab: Date.parse(`${e.seit}T00:00:00Z`), bis: Date.parse(`${e.bis}T23:59:59Z`) })),
  ];
  const je = await Promise.all(zeitraeume.map(async (z) => ({
    name: z.name,
    ergebnisse: (await ergebnisseVon(z.epicId).catch(() => [] as Ergebnis[])).filter((e) => e.datum !== null && e.datum >= z.ab && e.datum <= z.bis),
  })));
  const top3 = zusammenlegen(je);

  const alleTage = [...pros.map((s) => s.seit), ...(o.ehemalige ?? []).map((e) => e.seit)];
  const erster = alleTage.length && alleTage.every(Boolean) ? (alleTage as string[]).sort()[0] : null;
  const kader: Kader = {
    aktuell: pros.map((s) => ({ name: s.name, seit: s.seit, neu: tagImJahr(s.seit) }))
      .sort((a, b) => Number(b.neu) - Number(a.neu) || (a.seit ?? '9999').localeCompare(b.seit ?? '9999')),
    /*
     * Gegangen im Jahr: mit "bis" im Jahr. Ein Ehemaliger ohne "bis" (Tag unbekannt) steht nur dabei, wenn belegt ist, dass er im Jahr noch
     * da war - sein Spieler-Nominierter traegt diese Org als Team 2026 (Peterbot, Team Falcons). Ergebnisse zaehlen fuer solche Spieler nicht
     * (oben: ohne "bis" kein Zeitraum), weil sich nicht sagen laesst, bis wann.
     */
    abgaenge: (o.ehemalige ?? [])
      .filter((e) => tagImJahr(e.bis) || (!e.bis && !!e.epicId && !!teamsDerSpieler[e.epicId] && orgKennung(teamsDerSpieler[e.epicId]) === orgKennung(o.name)))
      .map((e) => ({ name: e.name, bis: e.bis ?? null }))
      .sort((a, b) => (a.bis ?? '9999').localeCompare(b.bis ?? '9999')),
    neuInFortnite: tagImJahr(erster) ? erster : null,
  };

  const wer = (t: Top3) => t.wer.join(' & ');
  const erzeugt: Meilenstein[] = [];
  if (kader.neuInFortnite) erzeugt.push({ datum: kader.neuInFortnite, text: `First Fortnite roster on record: ${pros.filter((s) => s.seit === kader.neuInFortnite).map((s) => s.name).join(' & ') || o.name}`, von: 'archiv' });
  for (const t of top3.filter((x) => x.platz === 1 && x.gross).sort((a, b) => b.preis - a.preis).slice(0, 3)) {
    erzeugt.push({ datum: kurzTag(t.datum), text: `${wer(t)} won ${t.titel}${t.preis > 0 ? ` · ${DOLLAR(t.preis * t.wer.length)}${t.wer.length > 1 ? ' total' : ''}` : ''}`, von: 'archiv' });
  }
  if (erzeugt.length < 3) {
    for (const t of top3.filter((x) => x.gross && x.platz > 1).sort((a, b) => b.preis - a.preis).slice(0, 3 - erzeugt.length)) {
      erzeugt.push({ datum: kurzTag(t.datum), text: `${wer(t)} ${ORDINAL(t.platz)} at ${t.titel}`, von: 'archiv' });
    }
  }
  const neu = kader.aktuell.filter((s) => s.neu && s.seit !== kader.neuInFortnite);
  if (neu.length) erzeugt.push({ datum: neu.map((s) => s.seit as string).sort().slice(-1)[0], text: `Signed ${neu.sort((a, b) => (b.seit as string).localeCompare(a.seit as string))[0].name}`, von: 'archiv' });
  return { jahr: JAHR, zeitleiste: true, top3, meilensteine: mischen(hand, erzeugt), kader, stand: Date.now() };
}

/** Hand-Meilensteine in saubere Form. */
export function handMeilensteine(l: ZeitleistenEingabe['meilensteine']): Meilenstein[] {
  return (l ?? []).filter((m) => m && m.text).map((m) => ({ datum: m.datum || null, text: m.text, von: 'hand' as const }));
}

/** Die Org-Kategorie(n): dort ist ein "person"-Nominierter eine Org. */
const ORG_KATEGORIE = /organi[sz]ation|(^|-)orgs?(-|$)/;

/**
 * Die Saison fuer einen Awards-Nominierten - oder null, wenn es nichts zu zeigen gibt (dann faellt der ganze Abschnitt weg).
 * Spieler und Duos: Zeitleiste und Meilensteine aus dem Archiv. Orgs: dazu der Kader. Creator, Spielzuege und alle anderen ohne Saisondaten:
 * nur Meilensteine von Hand.
 */
export async function saisonFuerNominierten(n: ZeitleistenEingabe & { id?: string }): Promise<Saison | null> {
  const hand = handMeilensteine(n.meilensteine);
  try {
    if (n.art === 'spieler' && n.epicId) return await saisonFuerSpieler([{ name: n.name, epicId: n.epicId }], hand);
    if (n.art === 'duo') {
      const konten = (n.mitglieder ?? []).filter((m): m is { name: string; epicId: string } => !!m.epicId);
      if (konten.length) return await saisonFuerSpieler(konten, hand);
    }
    if (n.art === 'person' && ORG_KATEGORIE.test(n.kategorie)) return await saisonFuerOrg(n.name, n.id, hand, n.teamsDerSpieler);
  } catch { /* ohne Archiv: nur Handeintraege */ }
  return leer(hand);
}
