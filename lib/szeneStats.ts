// Die Statistik je Spieler - lesen und zusammenrechnen.
//
// Jeder Spieltag kommt aus unseren eigenen Daten (lib/szeneEigen): Teams, Platz, Matches und Eliminierungen aus Epics
// Bestenliste (epic-spieltage), Schaden, Treffer, Zeit, Strecke und Bauteile aus unserer eigenen Replay-Auswertung
// (clutch/, replays/). Diese Datei macht daraus, was eine Oberflaeche braucht: die Summe ueber beliebig viele Spieltage
// je Spieler.

import { kernname, ohneZierrat, lateinisch } from '@/lib/homoglyph';
import { JAHR_SAISONS, jahrVonSaison } from './saisonJahre';
import fs from '@/lib/ablageFs';
import { promises as echtesFs } from 'fs';
import { createHash } from 'crypto';
import path from 'path';
import { replayWert, replayKarte, aggregateSaison } from '@/lib/replayWerte';
import { liesJson, schreibJson } from '@/lib/ablage';
import { fertigeAntwort, ohneDateien } from '@/lib/antwortSpeicher';
import { istGrossesTurnier as grossesTurnier, istFinaleTag } from '@/lib/turnierArt';
import { gleichstandWerte, platzeMitGleichstand } from '@/lib/endstandGleichstand';
import { verdienst, verdienstRegelDa, lanSummen, lanEintraege, lanUnvollstaendig } from '@/lib/preisgeld';
import { liesVerdienstArchiv, archivEintraege, eintragJahr } from '@/lib/verdienstArchiv';
import { teamElimsListe } from '@/lib/elimsArchiv';
import { cupNameAusKennung, rundenName } from '@/lib/rundenName';
import { DATEN_ORT } from './datenOrt';
import { FREMD_GRENZE } from '@/lib/fremdquelleGrenze';
import { eigenKandidat, eigeneSpieler, type EigeneSpielerZeile } from '@/lib/szeneEigen';

/** Das Verzeichnis der eigenen Spieltage (nur die Eckdaten, ohne Spielerwerte) - der Stundenlauf schreibt es, die Seite liest es. */
const VERZEICHNIS_DATEI = 'antworten/statistik_tage.json';

/**
 * Wie eine Saison heisst.
 *
 * Epic zaehlt seine Saisons durch - S36, S39, S41 -, gesprochen wird in
 * Kapiteln: "CH6 S3". Die Zuordnung folgt Epics oeffentlichem Saisonkalender.
 */
/*
 * Ausgeschrieben, nicht "CH7 S4": der Betreiber will "immer Chapter und
 * danach die Season" lesen - und nie eine nackte Kennung wie "S37".
 */
export const SAISON_NAMEN: Record<string, string> = {
  // Vor Chapter 1 Season X tragen Epics Fenster keine Saisonnummer
  // (OnlineOpen_Week1_EU_Event2, ScallywagCup_EU_Event2); S8 und S9 sind
  // hier die Saison nach dem Datum, siehe saisonVonFenster.
  S8: 'Chapter 1 Season 8',
  S9: 'Chapter 1 Season 9',
  S10: 'Chapter 1 Season X',
  S11: 'Chapter 2 Season 1',
  S12: 'Chapter 2 Season 2',
  S13: 'Chapter 2 Season 3',
  S14: 'Chapter 2 Season 4',
  S15: 'Chapter 2 Season 5',
  S16: 'Chapter 2 Season 6',
  S17: 'Chapter 2 Season 7',
  S18: 'Chapter 2 Season 8',
  S19: 'Chapter 3 Season 1',
  S20: 'Chapter 3 Season 2',
  S21: 'Chapter 3 Season 3',
  S22: 'Chapter 3 Season 4',
  S23: 'Chapter 4 Season 1',
  S24: 'Chapter 4 Season 2',
  S25: 'Chapter 4 Season 3',
  S26: 'Chapter 4 Season 4',
  S27: 'Chapter 4 Season OG',
  S28: 'Chapter 5 Season 1',
  S29: 'Chapter 5 Season 2',
  S30: 'Chapter 5 Season 3',
  S31: 'Chapter 5 Season 4',
  S32: 'Chapter 2 Remix',
  S33: 'Chapter 6 Season 1',
  S34: 'Chapter 6 Season 2',
  S35: 'Galactic Battle',
  S36: 'Chapter 6 Season 3',
  S37: 'Chapter 6 Season 4',
  S38: 'The Simpsons',
  S39: 'Chapter 7 Season 1',
  S40: 'Chapter 7 Season 2',
  S41: 'Chapter 7 Season 3',
  S42: 'Chapter 7 Season 4',
  // Mini-Season ab dem 1.11.2026 (Update 43.00) - wie The Simpsons oder Galactic Battle unter ihrem eigenen Namen.
  S43: 'Treasure Hunters',
};

/**
 * Die Saison eines Fensters der Verdienst-Akte: aus der Kennung, und wo
 * die keine traegt (2019 vor Season X), nach dem Datum - Chapter 1
 * Season 8 lief bis zum 9. Mai 2019, Season 9 bis zum 1. August.
 */
export function saisonVonFenster(windowId: string, datum: string): string {
  const m = windowId.match(/^(S\d+)_/);
  if (m) return m[1];
  if (datum < '2019-05-09') return 'S8';
  if (datum < '2019-08-01') return 'S9';
  return '';
}

/** Der Anzeigename einer Saison - unbekannte bleiben, wie sie sind. */
export function saisonName(saison: string) {
  return SAISON_NAMEN[saison] ?? saison;
}

/** Die Kurzform "CH7S4" - fuer Dateinamen und Schluessel, nicht zum Lesen. */
export function saisonKurz(saison: string) {
  return saisonName(saison).replace(/Chapter\s*/i, 'CH').replace(/Season\s*/i, 'S').replace(/\s+/g, '');
}

/*
 * Welche Turniere in der Statistik stehen sollen.
 *
 * Der Betreiber wollte dort nur das, was zaehlt: Finale, und davon nur die
 * grossen - Performance Cup, Division 1, FNCS Grand Finals, EWC. Keine
 * Division 2 bis 5, keine Cash Cups, keine Reload Victory Cups. Seine
 * Begruendung ist einleuchtend: die Uebersicht soll die Szene abbilden und
 * nicht jeden offenen Cup, an dem zehntausend Leute teilnehmen.
 *
 * Zwei Fragen, getrennt beantwortet:
 *
 *   Ist es ein grosses Turnier?  -> am Namen
 *   Ist es ein Finale?           -> an Epics Kennzeichen, sonst am Namen
 *
 * Das Kennzeichen gibt es nur bei den Spieltagen, die aus Epics eigener
 * Bestenliste stammen. Beim gespiegelten Archiv der Szene-Quelle steht es
 * nirgends, dort bleibt der Name - und der traegt bei dieser Quelle
 * zuverlaessig "Finals", wenn es eins ist ("FNCS Division 1 Practice -
 * Week 1 - Finals").
 */
export { istGrossesTurnier, istFinaleTag } from '@/lib/turnierArt';

/** Ein Spieltag im Verzeichnis. */
export interface ArchivEintrag {
  region: string;
  season: string;
  datei: string;
  eventId: string;
  windowId: string;
  /** Der Klarname, den die Quelle vergibt - "FNCS Major 2 - Grand Finals Day 2". */
  name: string;
  spieler: number;
  matches: number;
  /** Wann die Quelle die Datei erzeugt hat. */
  datum?: number;
  /** Aus eigenen Daten gebaut (lib/szeneEigen) - nicht von der Szene-Quelle; manche Werte fehlen darin. */
  eigen?: boolean;
  /** Eigener Spieltag, bei dem noch nicht jeder Spieler Elims und Schaden hat - die Replays werden noch gelesen. */
  unvollstaendig?: boolean;
}

/** Die Rohwerte eines Spielers an einem Spieltag. */
export interface RohSpieler {
  username: string; epicId: string;
  eliminations: number; assists: number; rebootsAndRevives: number;
  shots: number; headshots: number; hitsToPlayers: number;
  damageDealt: number; damageTakenFromPlayers: number;
  healthHealed: number; shieldHealed: number;
  stormDamage: number; fallDamage: number;
  woodFarmed: number; stoneFarmed: number; metalFarmed: number;
  woodBuildsPlaced: number; stoneBuildsPlaced: number; metalBuildsPlaced: number;
  distanceOnFoot: number; distanceSkydiving: number;
  timeInStorm: number; timeAlive: number; matchesPlayed: number;
}

interface Datei extends ArchivEintrag { players: RohSpieler[] }

/** Was ein Spieler ueber alle gewaehlten Spieltage zusammen erreicht hat. */
export interface SpielerSumme {
  epicId: string;
  /** Nur in der Elims-Liste der Startansicht: Finals und Opens getrennt. */
  finalsElims?: number; opensElims?: number; finals?: number; opens?: number;
  opensMatches?: number;
  /** Der zuletzt gesehene Name - Pros wechseln ihre Schreibweise staendig. */
  name: string;
  /** Alle Namen, unter denen dieses Konto angetreten ist. */
  namen: string[];
  regionen: string[];
  events: number;
  matches: number;

  elims: number;
  assists: number;
  reboots: number;
  shots: number;
  hits: number;
  headshots: number;
  damage: number;
  damageTaken: number;
  heals: number;
  stormDamage: number;
  fallDamage: number;
  mats: number;
  builds: number;
  distanz: number;
  timeInStorm: number;
  timeAlive: number;

  // Abgeleitet - die Rechnung steht jeweils dabei.
  /** Ausgeteilter geteilt durch erlittenen Schaden. */
  quote: number;
  /** Treffer geteilt durch Schuesse, in Prozent. */
  genauigkeit: number;
  /** Eliminierungen je Match. */
  elimsProMatch: number;
  /** Schaden je Match. */
  damageProMatch: number;
  /** Matches aus Spieltagen der Szene-Quelle - fuer Material und Bauteile je Match (eigene Tage kennen beides nicht). */
  matchesVoll?: number;
  /** Matches aus Tagen, die Eliminierungen fuehren - Nenner fuer elimsProMatch (eigene Tage ohne gesicherte Kills zaehlen nicht mit). */
  matchesElims?: number;
  /** Matches aus Tagen mit Schaden - Nenner fuer damageProMatch. */
  matchesSchaden?: number;
  /** Matches aus Tagen mit Lebenszeit - Nenner fuer die Lebenszeit je Match. */
  matchesZeit?: number;
  /** Nur beim Zusammenrechnen: Treffer aus Tagen mit Schusszahl. */
  hitsMitSchuss?: number;
}

/* ------------------------------------------------------------ Verzeichnis */

/*
 * Die eigenen Spieltage (lib/szeneEigen): je Fenster die Spielerwerte im Speicher, das Verzeichnis dazu eine Viertelstunde gemerkt - das Lesen der
 * Epic-Spieltage, Replays und vollen Replays dauert, und die Werte aendern sich nur, wenn ein weiterer Spieltag fertig gelesen ist.
 */
const eigeneDateien = new Map<string, EigeneSpielerZeile[]>();
let eigeneMerker: { liste: ArchivEintrag[]; bis: number } | null = null;

/** Ein Aufbau zugleich (28.11.2026, wie liesEpicSpieltage): summen() und heimatRechnen() fragten im selben Promise.all und bauten beide. */
let eigeneLaeuft: Promise<ArchivEintrag[]> | null = null;

async function eigeneEintraege(): Promise<ArchivEintrag[]> {
  if (eigeneMerker && Date.now() < eigeneMerker.bis) return eigeneMerker.liste;
  if (eigeneLaeuft) return eigeneLaeuft;
  eigeneLaeuft = eigeneEintraegeBauen().finally(() => { eigeneLaeuft = null; });
  return eigeneLaeuft;
}

async function eigeneEintraegeBauen(): Promise<ArchivEintrag[]> {
  const kandidaten = (await liesEpicSpieltage()).filter((t) => eigenKandidat(t));
  const liste: ArchivEintrag[] = [];
  const doppelt = new Set<string>();
  let i = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (i < kandidaten.length) {
      const t = kandidaten[i++];
      // Ein Fenster nur einmal, auch wenn es unter den Epic-Spieltagen doppelt steht (Backlog D1).
      if (doppelt.has(t.windowId)) continue;
      doppelt.add(t.windowId);
      const werte = await eigeneSpieler(t).catch(() => null);
      if (!werte) continue;
      eigeneDateien.set(t.windowId, werte.players);
      liste.push({
        region: t.region, season: t.season, datei: `${t.windowId}.json`, eventId: t.eventId, windowId: t.windowId,
        name: [t.titel || cupNameAusKennung(t.windowId), rundenName(t.windowId, t.istFinale)].filter(Boolean).join(' - '),
        spieler: werte.players.length, matches: werte.matches, datum: t.datum ?? undefined, eigen: true,
        unvollstaendig: werte.players.some((x) => x.eliminations === undefined || x.damageDealt === undefined),
      });
    }
  }));
  eigeneMerker = { liste, bis: Date.now() + 15 * 60_000 };
  if (liste.length) await schreibJson(VERZEICHNIS_DATEI, liste).catch(() => undefined);
  return liste;
}

let verzeichnis: ArchivEintrag[] | null = null;
let verzeichnisBis = 0;

export async function liesVerzeichnis(): Promise<ArchivEintrag[]> {
  if (verzeichnis && Date.now() < verzeichnisBis) return verzeichnis;
  /*
   * Kein Verzeichnis ist ein Fehler, keine leere Liste.
   *
   * Frueher wurde daraus [] - und jede Auswertung zu "0 Spieler". Am
   * 25.9.2026 sah der Server des stuendlichen Laufs seinen Datenordner nicht,
   * rechnete so alle Bestenlisten leer vor, und die leeren Antworten ersetzten
   * die richtigen: die Statistik stand fuer alle mit 0 Spielern da. Ein
   * Fehler hier laesst die abgelegte Antwort unberuehrt.
   */
  let gelesen: ArchivEintrag[];
  if (!ohneDateien()) {
    // Wo die Epic-Spieltage und Replays liegen (Stundenlauf): die eigenen Spieltage rechnen und ihr Verzeichnis ablegen.
    gelesen = await eigeneEintraege();
  } else {
    gelesen = await liesJson<ArchivEintrag[]>(VERZEICHNIS_DATEI, []).catch(() => [] as ArchivEintrag[]);
  }
  if (!Array.isArray(gelesen) || !gelesen.length) throw new Error('Verzeichnis der Spieltage ist leer');
  verzeichnis = gelesen;
  verzeichnisBis = Date.now() + 60_000;
  return verzeichnis;
}

/** Welche Saisons und Regionen ueberhaupt im Archiv liegen. */
export async function auswahl() {
  const eintraege = await liesVerzeichnis();
  const imArchiv = [...new Set(eintraege.map((e) => e.season))];
  /*
   * Der Server sieht nur das Archiv, und das endet mit der Season 42 (die eigenen Spieltage liest nur der Stundenlauf). Die laufende Season fehlte deshalb in der Auswahl
   * (Betreiber, 6.11.2026), obwohl ihre Antworten vorgerechnet lagen. Neuere Seasons kommen aus der Namensliste und aus den Inseln, die lib/saisonKarte von selbst anlegt.
   */
  const nummer = (k: string) => Number(/^S(\d+)$/.exec(k)?.[1] ?? 0);
  const juengste = Math.max(0, ...imArchiv.map(nummer));
  const inseln = await liesJson<Record<string, string>>('insel-bilder.json', {}).catch(() => ({} as Record<string, string>));
  const bekannt = [...Object.keys(SAISON_NAMEN), ...Object.keys(inseln).map((k) => /^BR:(S\d+)$/.exec(k)?.[1] ?? '')];
  const kennungen = [...new Set([...imArchiv, ...bekannt.filter((k) => nummer(k) > juengste)])].sort((a, b) => nummer(b) - nummer(a));
  const regionen = [...new Set(eintraege.map((e) => e.region))].sort();
  return {
    // Kennung fuer die Abfrage, Name fuer die Anzeige.
    saisons: kennungen.map((k) => ({ kennung: k, name: saisonName(k) })),
    regionen,
    spieltage: eintraege.length,
  };
}

/* ------------------------------------------------------------- Einlesen */

const dateiCache = new Map<string, { daten: Datei | null; bis: number }>();
const HALTBAR = 5 * 60_000;

async function liesDatei(e: ArchivEintrag): Promise<Datei | null> {
  const schluessel = `${e.region}|${e.season}|${e.datei}`;
  const gemerkt = dateiCache.get(schluessel);
  if (gemerkt && Date.now() < gemerkt.bis) return gemerkt.daten;

  let daten: Datei | null = null;
  {
    const p = eigeneDateien.get(e.windowId);
    daten = p ? { ...e, players: p as unknown as RohSpieler[] } : null;
  }
  /*
   * Nur Gelungenes merken.
   *
   * Ein Fehlschlag - ein kurzer Aussetzer der Ablage - blieb zehn Minuten
   * als "keine Datei" stehen, und jede Rechnung in dieser Zeit kam ohne
   * diesen Spieltag heraus. Eine solche leere Antwort landete dann in der
   * Ablage der fertigen Antworten und stand dort: "Zu diesem Spieltag
   * liegen keine Einzelwerte vor", obwohl die Datei da war. Ein
   * Fehlschlag wird jetzt beim naechsten Mal einfach noch einmal versucht.
   */
  if (daten) {
    dateiCache.set(schluessel, { daten, bis: Date.now() + HALTBAR });
    // Abgelaufenes weg und hoechstens achtzig Dateien - vorher blieb jede je
    // gelesene Spieltagsdatei im Speicher, bis der Server (512 MB) starb.
    const jetzt = Date.now();
    for (const [k, v] of dateiCache) if (v.bis <= jetzt) dateiCache.delete(k);
    for (const k of dateiCache.keys()) {
      if (dateiCache.size <= 80) break;
      dateiCache.delete(k);
    }
  }
  return daten;
}

/* --------------------------------------------------------- Zusammenrechnen */

/**
 * Die Laufstrecke einer Zeile in Kilometern.
 *
 * Die Szene-Quelle zaehlt in Zentimetern, die eigenen Spieltage (Strecke aus den Server-Replays, lib/szeneEigen) in Metern. Vorher
 * wurde alles als Zentimeter gerechnet: ab S41 stand die Strecke hundertmal zu klein da (Peterbot S42: 3,4 km in 83 Matches statt
 * rund 340 km). Die Einheit wird je Zeile an der Geschwindigkeit erkannt - gelaufen wird mit 3 bis 7 m/s, also 300 bis 700 cm/s;
 * gemessen trennt eine Grenze von 30 je Sekunde beide Quellen weit (Meter hoechstens 6,5, Zentimeter mindestens 124). Ohne
 * Lebenszeit dasselbe je Match (Meter rund 4.000, Zentimeter rund 400.000).
 */
function streckeKm(p: { distanceOnFoot?: number; distanceSkydiving?: number; timeAlive?: number; matchesPlayed?: number }): number {
  const roh = (p.distanceOnFoot || 0) + (p.distanceSkydiving || 0);
  if (!roh) return 0;
  const zentimeter = p.timeAlive && p.timeAlive > 0
    ? roh / p.timeAlive > 30
    : roh / Math.max(1, p.matchesPlayed || 1) > 50_000;
  return zentimeter ? roh / 100_000 : roh / 1000;
}

/** Die Matches eines Tages zu den Nennern schlagen, deren Wert der Tag auch wirklich fuehrt (eigene Tage kennen nicht immer alles). */
function zaehleNenner(s: SpielerSumme, p: { matchesPlayed?: number; eliminations?: number; damageDealt?: number; timeAlive?: number }) {
  const m = p.matchesPlayed || 0;
  if (typeof p.eliminations === 'number') s.matchesElims = (s.matchesElims ?? 0) + m;
  if (typeof p.damageDealt === 'number') s.matchesSchaden = (s.matchesSchaden ?? 0) + m;
  if (typeof p.timeAlive === 'number') s.matchesZeit = (s.matchesZeit ?? 0) + m;
}

function leereSumme(epicId: string, name: string): SpielerSumme {
  return {
    epicId, name, namen: [], regionen: [], events: 0, matches: 0,
    elims: 0, assists: 0, reboots: 0, shots: 0, hits: 0, headshots: 0,
    damage: 0, damageTaken: 0, heals: 0, stormDamage: 0, fallDamage: 0,
    mats: 0, builds: 0, distanz: 0, timeInStorm: 0, timeAlive: 0,
    quote: 0, genauigkeit: 0, elimsProMatch: 0, damageProMatch: 0,
  };
}

export interface Filter {
  saison?: string;
  region?: string;
  /** Nur diese Saisons - fuer ein Jahr, das aus mehreren besteht. */
  saisons?: string[];
  /** Nur dieser eine Spieltag (windowId oder Dateiname ohne .json). */
  event?: string;
  /** Mehrere Spieltage zusammen - fuer die Summe einer Turnierreihe. */
  events?: string[];
}

/**
 * Alle Spieler ueber die gefilterten Spieltage zusammenrechnen.
 *
 * Gebuendelt wird ueber die Epic-Konto-ID, nicht ueber den Namen: dieselbe
 * Person tritt in einer Saison unter drei Schreibweisen an, und zwei
 * verschiedene Konten tragen gelegentlich denselben Namen.
 */
export async function summen(filter: Filter = {}) {
  const eintraege = (await liesVerzeichnis()).filter((e) =>
    (!filter.saison || e.season === filter.saison)
    && (!filter.region || e.region === filter.region)
    && (!filter.saisons?.length || filter.saisons.includes(e.season))
    && (!filter.event || e.windowId === filter.event
        || e.datei === `${filter.event}.json`)
    && (!filter.events?.length
        || filter.events.includes(e.windowId)
        || filter.events.includes(e.datei.replace(/\.json$/i, ''))));

  const nachKonto = new Map<string, SpielerSumme>();
  const namen = new Map<string, Set<string>>();
  const regionen = new Map<string, Set<string>>();

  /*
   * Derselbe Spieltag liegt gelegentlich zweimal im Archiv.
   *
   * Die LANs sind international, und die Quelle legt sie unter beiden
   * Regionen ab - BambiRaptor_Day1 und _Day2 unter EU und NAC,
   * Dinosauron_Day1 und _Day2 ebenso. Nachgemessen: dieselben hundert
   * Konten, dieselben Werte, Datei fuer Datei gleich.
   *
   * Gezaehlt wurden sie hier trotzdem beide. Wer an einer solchen LAN
   * gespielt hat, stand in jeder Bestenliste mit doppelten Werten dieses
   * Tages - waehrend sein Profil den Tag einmal fuehrt (verlauf() laesst
   * die Dublette seit jeher aus). Genau das hat der Betreiber gesehen:
   * "Die Liste in statistics mit Most Eliminations stimmen NICHT ueberein
   * mit den Infos ... im Profil steht 79 Kills und in der Liste 81."
   *
   * Erkannt wird eine Dublette an Fenster und Dateiname zusammen; nur die
   * erste zaehlt.
   */
  const gesehen = new Set<string>();

  for (const e of eintraege) {
    const kennung = `${e.windowId}|${e.datei}`;
    if (gesehen.has(kennung)) continue;
    gesehen.add(kennung);

    const datei = await liesDatei(e);
    if (!datei) continue;

    for (const p of datei.players) {
      const id = p.epicId || p.username;
      if (!id) continue;
      const s = nachKonto.get(id) ?? leereSumme(id, p.username);
      s.name = p.username || s.name;
      s.events += 1;
      s.matches += p.matchesPlayed || 0;
      zaehleNenner(s, p);
      s.elims += p.eliminations || 0;
      s.assists += p.assists || 0;
      s.reboots += p.rebootsAndRevives || 0;
      s.shots += p.shots || 0;
      s.hits += p.hitsToPlayers || 0;
      // Eigene Spieltage kennen keine Schuesse, kein Material, keine Bauteile: Genauigkeit und die Werte je Match zaehlen nur Tage, die sie haben.
      if (typeof p.shots === 'number') { s.hitsMitSchuss = (s.hitsMitSchuss ?? 0) + (p.hitsToPlayers || 0); s.matchesVoll = (s.matchesVoll ?? 0) + (p.matchesPlayed || 0); }
      s.headshots += p.headshots || 0;
      s.damage += p.damageDealt || 0;
      s.damageTaken += p.damageTakenFromPlayers || 0;
      s.heals += (p.healthHealed || 0) + (p.shieldHealed || 0);
      s.stormDamage += p.stormDamage || 0;
      s.fallDamage += p.fallDamage || 0;
      s.mats += (p.woodFarmed || 0) + (p.stoneFarmed || 0) + (p.metalFarmed || 0);
      s.builds += (p.woodBuildsPlaced || 0) + (p.stoneBuildsPlaced || 0)
                + (p.metalBuildsPlaced || 0);
      s.distanz += streckeKm(p);
      s.timeInStorm += p.timeInStorm || 0;
      s.timeAlive += p.timeAlive || 0;
      nachKonto.set(id, s);

      if (!namen.has(id)) namen.set(id, new Set());
      namen.get(id)!.add(p.username);
      if (!regionen.has(id)) regionen.set(id, new Set());
      regionen.get(id)!.add(e.region);
    }
  }

  const liste = [...nachKonto.values()].map((s) => {
    s.namen = [...(namen.get(s.epicId) ?? [])];
    s.regionen = [...(regionen.get(s.epicId) ?? [])];
    s.quote = s.damageTaken > 0 ? +(s.damage / s.damageTaken).toFixed(2) : 0;
    s.genauigkeit = s.shots > 0 ? +(((s.hitsMitSchuss ?? s.hits) / s.shots) * 100).toFixed(1) : 0;
    delete s.hitsMitSchuss;
    s.elimsProMatch = (s.matchesElims ?? 0) > 0 ? +(s.elims / s.matchesElims!).toFixed(2) : 0;
    s.damageProMatch = (s.matchesSchaden ?? 0) > 0 ? Math.round(s.damage / s.matchesSchaden!) : 0;
    s.damage = Math.round(s.damage);
    s.damageTaken = Math.round(s.damageTaken);
    s.heals = Math.round(s.heals);
    s.stormDamage = Math.round(s.stormDamage);
    s.fallDamage = Math.round(s.fallDamage);
    s.timeInStorm = Math.round(s.timeInStorm);
    s.timeAlive = Math.round(s.timeAlive);
    // Schon je Zeile in Kilometer umgerechnet (streckeKm).
    s.distanz = +s.distanz.toFixed(1);
    return s;
  });

  const aus = await liesVersteckt();
  return {
    spieler: aus.size ? liste.filter((x) => !aus.has(x.epicId)) : liste,
    spieltage: eintraege.length,
  };
}

/**
 * Alle Spieler ueber das ganze Archiv - einmal gerechnet und gemerkt.
 *
 * Gebraucht wird das fuer Vergleiche: wo steht ein Spieler im Feld? Die
 * gefilterte Auswahl taugt dafuer nicht. Eine Saison mit zwei Spieltagen
 * enthaelt kaum jemanden mit genug Matches, und dann stuende ueberall eine
 * Null. Der Vergleich laeuft deshalb immer gegen das gesamte Archiv,
 * unabhaengig davon, welche Saison oben gewaehlt ist.
 */
let gesamtMerker: { liste: SpielerSumme[]; bis: number } | null = null;

/**
 * Konten, die der Admin aus der Oberflaeche genommen hat.
 *
 * Geloescht wird nichts - die Werte im Archiv bleiben, wo sie sind. Diese
 * Liste sorgt nur dafuer, dass die betreffenden Konten nirgends mehr
 * auftauchen: nicht in Bestenlisten, nicht in der Suche, nicht in der
 * Bilderansicht.
 *
 * Gefiltert wird an genau einer Stelle - am Ende von `summen()`. Alles, was
 * die Oberflaeche zeigt, geht dort hindurch; eine zweite Stelle waere eine
 * Stelle, die man vergisst.
 */
const VERSTECKT = path.join(DATEN_ORT, 'spieler-versteckt.json');
let versteckt: { menge: Set<string>; bis: number } | null = null;

export async function liesVersteckt(): Promise<Set<string>> {
  if (versteckt && Date.now() < versteckt.bis) return versteckt.menge;
  const menge = new Set<string>();
  try {
    const roh = JSON.parse(await fs.readFile(VERSTECKT, 'utf8')) as
      Array<{ id?: string }>;
    for (const e of roh) if (e.id) menge.add(e.id);
  } catch { /* noch niemand versteckt */ }
  // Kurz gemerkt, damit ein Versteckt-Klick sofort greift.
  versteckt = { menge, bis: Date.now() + 5_000 };
  return menge;
}

export async function gesamtSummen(): Promise<SpielerSumme[]> {
  if (gesamtMerker && Date.now() < gesamtMerker.bis) return gesamtMerker.liste;
  /*
   * Ueber die Ablage der fertigen Antworten.
   *
   * Das ist die Summe ueber das ganze Archiv - neunhundert Dateien. Auf dem
   * Rechner des stuendlichen Laufs Sekunden, bei Vercel ueber das Netz
   * Minuten: genau daran hing das Spielerprofil ("Loading ..." und nach
   * sechzig Sekunden 504). Fuenfzig Minuten Frist, damit der stuendliche
   * Lauf sie jedes Mal neu rechnet; Vercel liest sie nur.
   */
  const spieler = await fertigeAntwort('szene|gesamt',
    async () => (await summen({})).spieler, ARCHIV_FRIST, false);
  gesamtMerker = { liste: spieler, bis: Date.now() + HALTBAR };
  return spieler;
}

/** Frist der Antworten ueber das ganze Archiv - siehe gesamtSummen. */
const ARCHIV_FRIST = 50 * 60_000;

/**
 * Wer war an einem Spieltag der Staerkste?
 *
 * Das Vorbild fuehrt an dieser Stelle eine Marke "EVENT MVP". Wen sie
 * auszeichnet, entscheidet ihr Rating - das haben wir nicht. Was sich
 * dagegen aus jeder Spieltagsdatei ablesen laesst: wer an diesem Tag die
 * meisten Eliminierungen hatte. Genau das steht hier, und die Marke heisst
 * deshalb auch "Tagesbester" und nicht "MVP".
 *
 * Bei Gleichstand bekommen ihn alle, die oben stehen - eine Stichentscheidung
 * waere geraten.
 */
export interface Tagessieg {
  event: string; windowId: string; region: string; season: string;
  elims: number; damage: number; builds: number; mats: number; matches: number;
}

let tagesMerker: { karte: Map<string, Tagessieg[]>; bis: number } | null = null;

export async function tagesbeste(): Promise<Map<string, Tagessieg[]>> {
  if (tagesMerker && Date.now() < tagesMerker.bis) return tagesMerker.karte;
  // Ebenfalls ueber das ganze Archiv - siehe gesamtSummen.
  const paare = await fertigeAntwort('szene|tagesbeste',
    async () => [...(await tagesbesteRechnen()).entries()], ARCHIV_FRIST, false);
  const karte = new Map<string, Tagessieg[]>(paare);
  tagesMerker = { karte, bis: Date.now() + HALTBAR };
  return karte;
}

async function tagesbesteRechnen(): Promise<Map<string, Tagessieg[]>> {
  const karte = new Map<string, Tagessieg[]>();
  for (const e of await liesVerzeichnis()) {
    const datei = await liesDatei(e);
    if (!datei?.players.length) continue;

    let hoechste = 0;
    for (const p of datei.players) {
      if ((p.eliminations || 0) > hoechste) hoechste = p.eliminations || 0;
    }
    if (hoechste <= 0) continue;

    for (const p of datei.players) {
      if (!p.epicId || (p.eliminations || 0) !== hoechste) continue;
      const liste = karte.get(p.epicId) ?? [];
      liste.push({
        event: e.name, windowId: e.windowId, region: e.region, season: e.season,
        elims: p.eliminations || 0,
        damage: Math.round(p.damageDealt || 0),
        builds: (p.woodBuildsPlaced || 0) + (p.stoneBuildsPlaced || 0)
          + (p.metalBuildsPlaced || 0),
        mats: (p.woodFarmed || 0) + (p.stoneFarmed || 0) + (p.metalFarmed || 0),
        matches: p.matchesPlayed || 0,
      });
      karte.set(p.epicId, liste);
    }
  }
  return karte;
}

/**
 * Platzierung und Mitspieler zu einem Spieltag.
 *
 * Die gespiegelten Werte der Quelle enthalten beides nicht - dort steht je
 * Spieler nur, was er getan hat, nicht wo er landete und mit wem er antrat.
 * Beides kommt aus Epics eigener Bestenliste und liegt unter
 * data/platzierungen/ (siehe scripts/platzierungen-holen.mjs).
 *
 * Gespeichert sind dort nur Konto-Ids. Das ist Absicht: Namen wechseln von
 * Turnier zu Turnier, die Id bleibt - und wer gerade wie heisst, steht
 * ohnehin im Archiv.
 */
export interface Platzierung {
  platz: number;
  punkte: number;
  /** Die Konto-Ids der Mitspieler, ohne den Spieler selbst. */
  mitspieler: string[];
}

const PLATZ_ABLAGE = path.join(DATEN_ORT, 'platzierungen');

interface PlatzDatei {
  teams: Array<{ platz: number; punkte: number; spieler: string[] }>;
}

const platzCache = new Map<string, {
  karte: Map<string, Platzierung> | null; bis: number;
}>();

/**
 * Mehrtaegige Finals: welcher Tag ist der letzte, und zaehlt sein Fenster
 * nur den Tag?
 *
 * Gemessen an Major 1 2025 EU, Major 1 2026 EU, Major 2 2026 EU und der
 * Solo Series 2026 EU: Epics Fenster "Final_Day2" fuehrt nur die Punkte
 * des zweiten Tages. Vico und Malibuca standen dort auf Platz fuenf und
 * waren Dritte des Finales - 246 plus 282 Punkte. Der Endstand ist die
 * Summe beider Tage, und genau der gehoert in Profil und Preisgeld.
 *
 * Dasselbe gilt fuer 2024 ("GrandFinalDay2") und 2023 ("GrandFinals_EU_Day2"):
 * hier stand einmal, Major 3 2024 fuehre am zweiten Tag schon die
 * Gesamtwertung - das war falsch. Malibuca, Major 3 2024 EU: Tag 1 204
 * Punkte (Platz 9), Tag 2 428 (Platz 3), Endstand 632 (Platz 4, 40.000);
 * mit dem Fenster allein stand er auf Platz 3. Fuer Brasilien dasselbe:
 * k1ng 309 plus 423 gleich 732, Erster. Geprueft an FN Tracker.
 */
function letzterTagEinesFinales(windowId: string): number | null {
  const m = windowId.match(/(?:_Final_Day|SoloSeriesCupFinal_Day|GrandFinalDay)(\d+)_/)
    ?? windowId.match(/_GrandFinals_[A-Z]+_Day(\d+)$/)
    // Die Globals (LAN) heissen nur mit Decknamen, z. B. "MannekenPis_Day2" - auch dort Endstand statt Tag 2 allein.
    // Gemessen an /api/globals-endstand: Shxrk/T3eny Tag 2 allein Platz 1 mit 304, Endstand Platz 2 mit 523.
    ?? windowId.match(/^[A-Za-z]+_Day(\d+)$/);
  return m && Number(m[1]) >= 2 ? Number(m[1]) : null;
}

/** Der Endstand ueber alle Tage: Punkte je Team summiert, danach die Plaetze. */
async function tagesSumme(season: string, windowId: string, tage: number) {
  const summe = new Map<string, { spieler: string[]; punkte: number }>();
  for (let t = 1; t <= tage; t++) {
    const tag = await platzKarte(season, windowId.replace(/Day\d+/, `Day${t}`), true);
    if (!tag) return null;
    const gesehen = new Set<string>();
    for (const [id, p] of tag) {
      const team = [id, ...p.mitspieler].sort();
      const k = team.join(',');
      if (gesehen.has(k)) continue;
      gesehen.add(k);
      const e = summe.get(k) ?? { spieler: team, punkte: 0 };
      e.punkte += p.punkte;
      summe.set(k, e);
    }
  }
  const liste = [...summe.values()].sort((a, b) => b.punkte - a.punkte);
  // Gleichstand wie bei Epic trennen (Siege, Elims je Spiel, mittlere Platzierung). Hier nie bei Epic
  // fragen - nur Vorrat und Gemerktes; fehlt es, bleibt der geteilte Platz (lib/endstandGleichstand).
  const gleichstand = liste.some((t, i) => i > 0 && t.punkte === liste[i - 1].punkte);
  const werte = gleichstand ? await gleichstandWerte(windowId, tage, { epic: false }) : null;
  const karte = new Map<string, Platzierung>();
  for (const t of platzeMitGleichstand(liste, werte)) {
    for (const id of t.spieler) {
      karte.set(id, { platz: t.platz, punkte: t.punkte, mitspieler: t.spieler.filter((x) => x !== id) });
    }
  }
  return karte;
}

/*
 * Eine Karte merken - und Abgelaufenes dabei wegwerfen (28.11.2026). Vorher blieb jede je gebaute Karte bis zum Ende des Vorgangs
 * im Speicher (die Frist galt nur fuers Lesen, geloescht wurde nie), ueber alle Saisons Millionen Eintraege.
 */
function platzMerken(schluessel: string, karte: Map<string, Platzierung> | null) {
  const jetzt = Date.now();
  for (const [k, v] of platzCache) if (v.bis <= jetzt) platzCache.delete(k);
  platzCache.set(schluessel, { karte, bis: jetzt + HALTBAR });
}

async function platzKarte(season: string, windowId: string, nurDerTag = false): Promise<Map<string, Platzierung> | null> {
  const schluessel = `${season}|${windowId}${nurDerTag ? '|tag' : ''}`;
  const gemerkt = platzCache.get(schluessel);
  if (gemerkt && Date.now() < gemerkt.bis) return gemerkt.karte;

  const letzterTag = nurDerTag ? null : letzterTagEinesFinales(windowId);
  if (letzterTag) {
    const gesamt = await tagesSumme(season, windowId, letzterTag);
    if (gesamt) {
      platzMerken(schluessel, gesamt);
      return gesamt;
    }
  }

  let karte: Map<string, Platzierung> | null = null;
  try {
    const daten = JSON.parse(await fs.readFile(
      path.join(PLATZ_ABLAGE, season, `${windowId}.json`), 'utf8')) as PlatzDatei;
    karte = new Map();
    for (const team of daten.teams ?? []) {
      for (const id of team.spieler) {
        karte.set(id, {
          platz: team.platz,
          punkte: team.punkte,
          mitspieler: team.spieler.filter((x) => x !== id),
        });
      }
    }
  } catch {
    /*
     * Nichts unter data/platzierungen - dann in den Epic-Spieltagen
     * nachsehen.
     *
     * Anlass: in "Letzte 3 Turniere" stand beim Division-1-Finale ein
     * Strich statt eines Platzes, obwohl der Cup gelaufen war. Zwei
     * Ablagen fuehren dieselbe Angabe, und gefragt wurde nur eine. Die
     * Platzierungen holt ein eigenes Skript, das nicht jedes Fenster
     * erwischt; die Epic-Spieltage kommen stuendlich und hatten den Platz
     * laengst.
     *
     * Dieselben Zahlen aus derselben Quelle - Epics Bestenliste. Nur der
     * Weg dorthin ist ein anderer.
     */
    try {
      const roh = JSON.parse(await fs.readFile(
        path.join(EPIC_ABLAGE, season, `${windowId}.json`), 'utf8')) as {
          teams?: Array<{ platz: number; punkte: number; spieler: string[] }>;
        };
      if (Array.isArray(roh.teams) && roh.teams.length) {
        karte = new Map();
        for (const team of roh.teams) {
          for (const id of team.spieler) {
            karte.set(id, {
              platz: team.platz,
              punkte: team.punkte,
              mitspieler: team.spieler.filter((x) => x !== id),
            });
          }
        }
      } else {
        karte = null;
      }
    } catch {
      // Auch dort nichts - Epic haelt alte Bestenlisten nicht ewig
      // bereit. Dann bleibt die Zeile eben ohne Platz.
      karte = null;
    }
  }
  platzMerken(schluessel, karte);
  return karte;
}

/** Wie viele Spieltage eine Platzierung haben - fuer eine schnelle Kontrolle. */
export async function platzierungenVorhanden(): Promise<number> {
  let n = 0;
  try {
    for (const saison of await fs.readdir(PLATZ_ABLAGE)) {
      try {
        n += (await fs.readdir(path.join(PLATZ_ABLAGE, saison))).length;
      } catch { /* kein Ordner */ }
    }
  } catch { /* noch nichts geholt */ }
  return n;
}

/** Eine Zeile im Verlauf eines Kontos - ein Spieltag. */
export interface VerlaufZeile {
  event: string; windowId: string; region: string; season: string;
  werte: RohSpieler;
  /** Wann der Spieltag lief - fuer die Sortierung. */
  datum: number;
  /** Aus Epics Bestenliste, wo vorhanden. */
  platz: number | null; punkte: number | null; mitspieler: string[];
}

/*
 * ------------------------------------------------------------ Die Akte
 *
 * Alles, was ein Profil ueber einen Spieler braucht, in einer Datei je
 * Konto: seine Zeilen aus dem Archiv und die Spieltage, die nur Epic kennt.
 *
 * Warum: bei Vercel liegen die Dateien nicht auf der Platte. Ein Profil las
 * dort fuer den Verlauf alle neunhundert Spieltage und fuer die Epic-Zeilen
 * alle Epic-Spieltage - achtzig Megabyte -, und nach sechzig Sekunden kam
 * ein 504. Der Betreiber: "die Spielerprofile laden bei mir nicht."
 *
 * Der stuendliche Lauf schreibt die Akten dort, wo die Dateien liegen, und
 * laedt nur die hoch, die sich geaendert haben. Vercel liest dann eine
 * einzige kleine Datei je Profil. Wo keine Akte liegt - ein Konto, das
 * seit dem letzten Lauf neu dazukam -, wird wie bisher gerechnet.
 */
export interface Akte {
  verlauf: VerlaufZeile[];
  epic: EpicZeile[];
  /** Wann die Akte geschrieben wurde. */
  stand: number;
}

const AKTEN = 'akten';

/*
 * Die zuletzt gelesenen Akten, eine Minute lang.
 *
 * Ein Profil liest die Akte seines Spielers nicht einmal, sondern je FNCS-
 * Saison erneut (fncsDetail), dazu fuer Verlauf, Epic-Zeilen, Tafel und
 * Erfolge - bei Vico gut zwanzigmal. Jedes Mal wurde dafuer das ganze
 * Aktenbuendel (rund zwei Megabyte) zerlegt. Auf Renders kleinem Rechner
 * (ein Zehntel eines Prozessorkerns) waren das Sekunden je Profil.
 */
const aktenMerker = new Map<string, { bis: number; wert: Promise<Akte | null> }>();

async function akteLesen(epicId: string): Promise<Akte | null> {
  if (!/^[0-9a-f]{32}$/.test(epicId)) return null;
  const jetzt = Date.now();
  const da = aktenMerker.get(epicId);
  if (da && da.bis > jetzt) return da.wert;
  // Akten von vor dem Umstieg auf eigene Daten gelten als nicht vorhanden (lib/fremdquelleGrenze).
  const wert = liesJson<Akte | null>(`${AKTEN}/${epicId}.json`, null).then((a) => (a && (a.stand ?? 0) < FREMD_GRENZE ? null : a));
  aktenMerker.set(epicId, { bis: jetzt + 60_000, wert });
  // Fehlschlag nicht merken - beim naechsten Mal neu versuchen.
  wert.catch(() => aktenMerker.delete(epicId));
  for (const [k, v] of aktenMerker) if (v.bis <= jetzt) aktenMerker.delete(k);
  while (aktenMerker.size > 12) aktenMerker.delete(aktenMerker.keys().next().value as string);
  return wert;
}

/**
 * Die Akten aller Konten im Archiv schreiben - nur die, die sich geaendert
 * haben. Gedacht fuer den stuendlichen Lauf auf einem Rechner mit Dateien.
 */
/**
 * Konten, die das Werkzeug kennt, ohne im Archiv der Szene zu stehen.
 *
 * Das eigene Epic-Konto des Betreibers etwa: es spielt Cups, steht aber in
 * keiner Rangliste der Szene - und bekam deshalb keine Akte. Sein Profil
 * las seine Spieltage stattdessen aus dem ganzen Ordner epic-spieltage;
 * bei Vercel lief das am 22.9.2026 in die Zeitgrenze, seit das Gerechnete
 * am Release liegt (vierhundert Abrufe statt einer Abfrage). Wer im
 * Werkzeug ein Profil hat, bekommt eine Akte - dann liest sein Profil eine
 * Datei wie jedes andere.
 */
async function bekannteKonten(): Promise<Set<string>> {
  const raus = new Set<string>();
  const dazu = (id: unknown) => {
    if (typeof id === 'string' && /^[0-9a-f]{32}$/i.test(id)) raus.add(id.toLowerCase());
  };
  // Die angemeldeten Konten mit verknuepftem Epic-Konto.
  const konten = await liesJson<Array<{ epicId?: string; epicAccountId?: string }>
    | { konten?: Array<{ epicId?: string; epicAccountId?: string }> }>('konten.json', []);
  for (const k of Array.isArray(konten) ? konten : (konten.konten ?? [])) {
    dazu(k.epicId); dazu(k.epicAccountId);
  }
  /*
   * Von Hand gepflegte Profile, die Spielerliste, die Fotozuordnung - und
   * epic-namen.json: darin steht jedes Konto, dessen Namen das Werkzeug
   * einmal aufgeloest hat, also jedes, das irgendwo im Werkzeug als Spieler
   * auftaucht. Genau darueber kommt auch das eigene Konto des Betreibers
   * herein.
   */
  for (const q of ['spieler-profile.json', 'players.json', 'spielerbilder.json', 'epic-namen.json']) {
    const roh = await liesJson<Record<string, unknown> | { profile?: Record<string, unknown> }>(q, {});
    const karte = (roh as { profile?: Record<string, unknown> }).profile ?? roh;
    for (const id of Object.keys(karte ?? {})) dazu(id);
  }
  return raus;
}

/*
 * Die Vorstufe der Akten (16.11.2026): je Epic-Spieltag nur, was eine Akte daraus braucht - Replay-Elims und -Knocks je
 * Konto, Schaden und Clutch -, klein unter data/_akten-vorstufe/ (der Unterstrich haelt sie aus Release und Supabase heraus,
 * der Zwischenspeicher des Laufs nimmt sie mit).
 *
 * Gemessen an Schale 7/8 mit dem Stand vom 16.11.: 1236 s, davon 644 s fuer replayKarte und 170 s fuer data/clutch - die
 * Aggregate (bis 156 MB) und Clutch-Dateien (bis 224 MB) jedes Spieltags, in jeder der acht Schalen neu gelesen. Auf dem
 * Laufrechner brach die Schale nach 1500 s ab, die Akten am Release blieben beim 6./7.11. stehen, und die Profile zeigten
 * weniger Events und Elims als die Listen (2049 von 3552 Konten). Jetzt liest das nur noch der erste, der einen Spieltag
 * braucht, und nur, wenn sich eine der Quelldateien geaendert hat (Groesse und Zeit, siehe vorstufeQuelle).
 *
 * Abgelegt werden nur die Konten, die in Epics Bestenliste dieses Tages stehen - nur nach denen fragt aktenSchreiben. Das sind
 * rund ein Drittel der Zeilen (gemessen: 5,8 von 16,5 Millionen); ganz waren es 1,3 GB, die jede Stunde mit dem
 * Zwischenspeicher des Laufs wandern. Aendert sich die Bestenliste, aendert sich die Kennung (teamKennung) und der Tag wird
 * neu gelesen.
 */
const VORSTUFE = path.join(DATEN_ORT, '_akten-vorstufe');

interface AktenVorstufe {
  /** Groesse und Zeit der Quellen (schlankes Replay | Aggregat | Clutch | Konten der Bestenliste) - aendert sich eine, wird neu gelesen. */
  quelle: string;
  /** [Konto, Elims, Knocks] - wie replayKarte. */
  replay: Array<[string, number, number]>;
  /** Konto -> [Schaden, erlitten (beide gerundet, wie in der Akte), Treffer, Krit] - wie data/clutch "schaden". */
  schaden: Record<string, [number, number, number, number]>;
  /** Clutch-Punkte je Konto, null wenn der Tag (noch) nicht gelesen ist - wie data/clutch "summe" (leer ist hier nicht null: dann 0). */
  clutch: Record<string, number> | null;
}

const vorstufeName = (s: string) => (s || '_').replace(/[^A-Za-z0-9_.-]/g, '_');

/** Groesse und Zeit genau der Dateien, die replayKarte (lib/replaySchlank) und vollWerte lesen; '-' fuer eine fehlende. */
async function vorstufeQuelle(season: string, windowId: string): Promise<string> {
  const wege = [
    path.join(DATEN_ORT, 'replays-schlank', season, `${windowId}.json`),
    path.join(DATEN_ORT, 'replays', season, windowId, '_aggregat.json'),
    path.join(DATEN_ORT, 'clutch', `${windowId}.json`),
  ];
  const teile = await Promise.all(wege.map(async (w) => {
    try {
      const s = await fs.stat(w);
      return `${s.size}@${Math.round(s.mtimeMs)}`;
    } catch { return '-'; }
  }));
  return teile.join('|');
}

/** Welche Konten in der Bestenliste des Tages stehen, als kurze Kennung. */
function teamKennung(tag: EpicSpieltag): { konten: Set<string>; kennung: string } {
  const konten = new Set<string>();
  const h = createHash('sha1');
  for (const t of tag.teams) for (const id of t.spieler) { konten.add(id); h.update(id); h.update(','); }
  return { konten, kennung: `${konten.size}#${h.digest('hex').slice(0, 16)}` };
}

async function aktenVorstufe(tag: EpicSpieltag): Promise<AktenVorstufe> {
  const { season, windowId } = tag;
  const { konten, kennung } = teamKennung(tag);
  const quelle = `${await vorstufeQuelle(season, windowId)}|${kennung}`;
  const datei = path.join(VORSTUFE, vorstufeName(season), `${vorstufeName(windowId)}.json`);
  try {
    const da = JSON.parse(await echtesFs.readFile(datei, 'utf8')) as AktenVorstufe;
    if (da?.quelle === quelle && Array.isArray(da.replay)) return da;
  } catch { /* noch keine oder unlesbar - dann neu */ }

  const karte = await replayKarte(season, windowId);
  const voll = await vollWerte(windowId);
  const neu: AktenVorstufe = {
    quelle,
    replay: [...karte].filter(([id]) => konten.has(id))
      .map(([id, w]): [string, number, number] => [id, w.elims, w.knocks]),
    schaden: Object.fromEntries(Object.entries(voll.schaden ?? {}).filter(([id]) => konten.has(id))
      .map(([id, x]): [string, [number, number, number, number]] => [id, [Math.round(x.dmg), Math.round(x.erlitten), x.treffer, x.krit]])),
    clutch: voll.summe && Object.keys(voll.summe).length
      ? Object.fromEntries(Object.entries(voll.summe).filter(([id]) => konten.has(id))) : null,
  };
  /*
   * Nur Gelungenes ablegen. Liegt eine Quelle da, und es kam nichts aus ihr heraus (unlesbar, gerade im Schreiben), wird
   * das Ergebnis diesmal benutzt, aber nicht gemerkt - der naechste Lauf liest die Datei noch einmal (AGENTS.md: ein
   * Fehlschlag ist kein Beweis). Ein leerer Spieltag ohne Quelle ist dagegen ein echtes Ergebnis.
   */
  const [schlank, aggregat, clutch] = quelle.split('|');
  const replayLeer = (schlank !== '-' || aggregat !== '-') && !karte.size;
  const clutchLeer = clutch !== '-' && !Object.keys(voll).length;
  if (!replayLeer && !clutchLeer) {
    try {
      await echtesFs.mkdir(path.dirname(datei), { recursive: true });
      const zwischen = `${datei}.${process.pid}.tmp`;
      await echtesFs.writeFile(zwischen, JSON.stringify(neu));
      await echtesFs.rename(zwischen, datei);
    } catch { /* nur ein Merkzettel - dann beim naechsten Mal neu */ }
  }
  return neu;
}

/**
 * Die Akten schreiben - wahlweise nur eine Schale der Konten.
 *
 * Alle Akten zugleich im Speicher zu halten (jeder Spieler, jeder Spieltag, die vollen Werte) brauchte mit dem
 * Archiv von 2026 mehr als der Laufrechner hat: seit dem 11.10.2026 stockte der stuendliche Lauf in genau diesem
 * Schritt (Speicher voll, Auslagerung, Zeitgrenze) und die Startseite zeigte Antworten, die tagelang alt waren.
 * Mit "teil" (k von n) liest jede Runde zwar alle Spieltage, behaelt aber nur die Konten, deren Kennung in diese
 * Schale faellt - der Speicher sinkt auf ein n-tel, das Ergebnis ist dasselbe, in n Laeufen statt einem.
 */
export async function aktenSchreiben(teil?: { k: number; n: number }): Promise<{ konten: number; geschrieben: number }> {
  const inSchale = (id: string): boolean => {
    if (!teil || teil.n <= 1) return true;
    return (parseInt(id.slice(0, 8), 16) || 0) % teil.n === teil.k - 1;
  };
  /*
   * Ohne die Verdienst-Akte keine Akten. Fehlt sie dem Laufrechner (die
   * Ablage antwortete nicht, das Release war nicht erreichbar), entstuenden
   * Akten ohne alles vor 2024 - und die gingen so ans Release. Der
   * Betreiber sah dann Vico mit 689.500 statt 898.630. Lieber gar nicht
   * schreiben als weniger.
   */
  if (!Object.keys((await liesVerdienstArchiv()).konten).length) {
    throw new Error('Verdienst-Akte fehlt - keine Akten geschrieben.');
  }
  const verzeichnis = await liesVerzeichnis();
  const akten = new Map<string, Akte>();
  const akte = (id: string) => {
    let a = akten.get(id);
    if (!a) { a = { verlauf: [], epic: [], stand: Date.now() }; akten.set(id, a); }
    return a;
  };

  const aktenGesehen = new Set<string>();
  for (const e of verzeichnis) {
    const datei = await liesDatei(e);
    if (!datei) continue;
    const karte = await platzKarte(e.season, e.windowId);
    for (const p of datei.players) {
      if (!p.epicId || !inSchale(p.epicId)) continue;
      /*
       * Ein LAN-Fenster (Globals, Summit, Reload Elite Championship) liegt
       * im Archiv der Szene je Region einmal - derselbe Spieltag, dieselben
       * Werte, siebenmal. In der Akte gehoert er einmal hinein, sonst zaehlt
       * das Profil das Preisgeld doppelt (Vico: Globals 2024 zweimal 80.000).
       */
      const a = akte(p.epicId);
      if (/^(Escargo|Bratwurst|Dinosauron|BambiRaptor|Acrocanthosaurus)/.test(e.windowId)
          && a.verlauf.some((z) => z.windowId === e.windowId)) continue;
      // Dieselbe Regel wie summen(): Fenster und Datei zusammen zaehlen einmal (Backlog D1 - S42_PerformanceEvaluation_Event6Round1_EU stand doppelt in Akten).
      const kennung = `${p.epicId}|${e.windowId}|${e.datei}`;
      if (aktenGesehen.has(kennung)) continue;
      aktenGesehen.add(kennung);
      const platz = await platzMitLan(karte, p.epicId);
      a.verlauf.push({
        event: e.name, windowId: e.windowId, region: e.region, season: e.season,
        werte: p, datum: e.datum ?? 0,
        platz: platz?.platz ?? null, punkte: platz?.punkte ?? null,
        mitspieler: platz?.mitspieler ?? [],
      });
    }
  }

  /*
   * Nur fuer Konten, die im Archiv stehen oder die das Werkzeug sonst
   * kennt - die Epic-Spieltage fuehren in offenen Runden dreihunderttausend
   * Konten, fuer die es kein Profil gibt.
   */
  const bekannt = await bekannteKonten();
  const imArchiv = new Set(verzeichnis.map((e) => e.windowId));
  const epicTage = await liesEpicSpieltage();
  const kopien = kopierteFenster(epicTage);
  for (const tag of epicTage) {
    if (imArchiv.has(tag.windowId)) continue;
    let vs: AktenVorstufe | null = null;
    let replays: Map<string, [number, number]> | null = null;
    const solo = soloElimsGelten(tag, kopien);
    for (const team of tag.teams) {
      for (const id of team.spieler) {
        if (!inSchale(id)) continue;
        const a = akten.get(id) ?? (bekannt.has(id) ? akte(id) : null);
        if (!a) continue;
        // Replay-Elims und -Knocks, Schaden und Clutch aus der Vorstufe (siehe aktenVorstufe) - dieselben Werte wie aus
        // replayKarte und data/clutch, ohne die grossen Dateien in jeder Schale neu zu lesen.
        vs ??= await aktenVorstufe(tag);
        replays ??= new Map(vs.replay.map(([k, e, kn]) => [k, [e, kn]]));
        const r = replays.get(id);
        // Solo: Epics Elims sind die des Spielers, genau - sie gehen dem Replay vor (siehe soloElimsGelten). Teams: das Replay je Spieler.
        const w = solo ? { elims: team.teamElims, knocks: r?.[1] ?? 0 } : r ? { elims: r[0], knocks: r[1] } : undefined;
        // Schaden und Clutch aus den vollen Replays, wo der Tag gelesen ist
        // (.github/workflows/clutch-rechnen.yml) - gezaehlt, nicht von Epic.
        const s = vs.schaden[id];
        const sch = s ? { dmg: s[0], erlitten: s[1], treffer: s[2], krit: s[3] } : undefined; // dmg und erlitten schon gerundet
        const cl = vs.clutch ? (vs.clutch[id] ?? 0) : undefined;
        a.epic.push({
          event: tag.windowId, windowId: tag.windowId, region: tag.region,
          season: tag.season, titel: tag.titel, datum: tag.datum,
          platz: team.platz, punkte: team.punkte, matches: team.matches,
          mitspieler: team.spieler.filter((x) => x !== id),
          nurEpic: true,
          ...(w ? { replayElims: w.elims, replayKnocks: w.knocks } : {}),
          ...(solo ? { elimsVonEpic: true as const } : {}),
          ...(sch ? { replaySchaden: sch } : {}),
          ...(typeof cl === 'number' ? { replayClutch: cl } : {}),
        });
      }
    }
  }

  /*
   * Dazu die alten Spieltage aus der Verdienst-Akte (2019 bis Mitte 2024):
   * Epics Bestenlisten dazu liegen nur auf dem Betreiber-Rechner, das
   * Ergebnis steht in data/verdienst-archiv.json. Was schon als Zeile da
   * ist, kommt nicht doppelt.
   */
  const archiv = await liesVerdienstArchiv();
  for (const [id, eintraege] of Object.entries(archiv.konten)) {
    if (!inSchale(id)) continue;
    const a = akten.get(id) ?? (bekannt.has(id) ? akte(id) : null);
    if (!a) continue;
    const da = new Set([...a.verlauf.map((z) => z.windowId), ...a.epic.map((z) => z.windowId)]);
    for (const [windowId, region, datum, platz, punkte, betrag, mitspieler] of eintraege) {
      if (da.has(windowId)) continue;
      a.epic.push({
        event: windowId, windowId, region, season: saisonVonFenster(windowId, datum),
        titel: [cupNameAusKennung(windowId), rundenName(windowId, false)].filter(Boolean).join(' · ') || windowId,
        datum: Date.parse(datum) || null,
        platz, punkte, matches: 0, mitspieler: mitspieler ?? [], nurEpic: true, verdienstArchiv: betrag,
      });
    }
  }

  let geschrieben = 0;
  for (const [id, a] of akten) {
    a.verlauf.sort((x, y) => y.datum - x.datum);
    a.epic.sort((x, y) => (y.datum ?? 0) - (x.datum ?? 0));
    const alt = await akteLesen(id);
    const gleich = alt
      && JSON.stringify({ verlauf: alt.verlauf, epic: alt.epic })
        === JSON.stringify({ verlauf: a.verlauf, epic: a.epic });
    if (gleich) continue;
    await schreibJson(`${AKTEN}/${id}.json`, a);
    geschrieben += 1;
  }
  return { konten: akten.size, geschrieben };
}

/** Der Verlauf eines einzelnen Kontos, Spieltag fuer Spieltag. */
export async function verlauf(epicId: string, filter: Filter = {}): Promise<VerlaufZeile[]> {
  /*
   * Ohne Dateien auf der Platte aus der Akte - siehe oben. Fehlt sie,
   * wird gerechnet wie bisher.
   */
  if (ohneDateien()) {
    const akte = await akteLesen(epicId);
    return (akte?.verlauf ?? []).filter((z) =>
      (!filter.saison || z.season === filter.saison)
      && (!filter.saisons?.length || filter.saisons.includes(z.season))
      && (!filter.region || z.region === filter.region));
  }

  const eintraege = (await liesVerzeichnis()).filter((e) =>
    (!filter.saison || e.season === filter.saison)
    && (!filter.saisons?.length || filter.saisons.includes(e.season))
    && (!filter.region || e.region === filter.region));

  const zeilen: VerlaufZeile[] = [];
  const gesehen = new Set<string>();

  for (const e of eintraege) {
    // Ein LAN-Fenster liegt im Archiv je Region einmal - in den Verlauf
    // gehoert es einmal, sonst zaehlt das Preisgeld doppelt (siehe
    // aktenSchreiben; auf dem Betreiber-Rechner stand Queasy so bei
    // 1,63 statt 1,33 Millionen).
    if (/^(Escargo|Bratwurst|Dinosauron|BambiRaptor|Acrocanthosaurus)/.test(e.windowId)
        && zeilen.some((z) => z.windowId === e.windowId)) continue;
    // Wie summen(): Fenster und Datei zusammen nur einmal (Backlog D1).
    if (gesehen.has(`${e.windowId}|${e.datei}`)) continue;
    gesehen.add(`${e.windowId}|${e.datei}`);
    const datei = await liesDatei(e);
    if (!datei) continue;
    const p = datei.players.find((x) => x.epicId === epicId);
    if (!p) continue;
    const karte = await platzKarte(e.season, e.windowId);
    /*
     * An einem LAN fuehrt Epics Bestenliste das Turnierkonto ("[FNCSGC26]
     * BIG Vico"), die Szene-Quelle das echte Konto - der Platz steht also
     * unter dem Turnierkonto (lib/lanKonten).
     */
    const platz = await platzMitLan(karte, epicId);
    zeilen.push({
      event: e.name, windowId: e.windowId, region: e.region, season: e.season, werte: p,
      datum: e.datum ?? 0,
      platz: platz?.platz ?? null,
      punkte: platz?.punkte ?? null,
      mitspieler: platz?.mitspieler ?? [],
    });
  }
  // Der juengste Spieltag zuerst.
  //
  // Das Verzeichnis liegt nach Region und Dateiname sortiert vor, nicht nach
  // Zeit. "Die letzten drei Turniere" zeigte deshalb irgendwelche drei -
  // meist die aus der zuerst gelesenen Region.
  zeilen.sort((a, b) => b.datum - a.datum);
  return zeilen;
}

/**
 * Dieselbe Summe, aber aus den Zeilen eines Kontos.
 *
 * Wofuer: ein Profil ueber einen Zeitraum (ein Jahr, eine Saison) liess
 * summen() ueber alle Spieltage dieses Zeitraums laufen - bei Vercel
 * siebenhundertfuenfundsiebzig Dateien ueber das Netz. Gemessen am
 * 23.9.2026: nach sechzig Sekunden ein 504, und die Karte behielt die
 * Zahlen des vorigen Zeitraums stehen. Es sah aus, als widerspraechen sich
 * Liste und Profil.
 *
 * Die Zeilen liegen laengst vor - sie kommen aus der Akte des Kontos und
 * stehen im Profil ohnehin untereinander. Aus ihnen gerechnet stimmt die
 * Kopfzahl mit der Liste darunter immer ueberein, und zwar ohne eine
 * einzige weitere Datei.
 */
export function summeAusVerlauf(
  epicId: string, name: string, zeilen: VerlaufZeile[],
): SpielerSumme {
  const s = leereSumme(epicId, name);
  const namen = new Set<string>();
  const regionen = new Set<string>();

  for (const z of zeilen) {
    const p = z.werte;
    if (!p) continue;
    s.name = p.username || s.name;
    s.events += 1;
    s.matches += p.matchesPlayed || 0;
    zaehleNenner(s, p);
    s.elims += p.eliminations || 0;
    s.assists += p.assists || 0;
    s.reboots += p.rebootsAndRevives || 0;
    s.shots += p.shots || 0;
    s.hits += p.hitsToPlayers || 0;
    // Wie in summen(): eigene Spieltage ohne Schusszahl zaehlen nicht in die Genauigkeit, nicht in Material und Bauteile je Match.
    if (typeof p.shots === 'number') { s.hitsMitSchuss = (s.hitsMitSchuss ?? 0) + (p.hitsToPlayers || 0); s.matchesVoll = (s.matchesVoll ?? 0) + (p.matchesPlayed || 0); }
    s.headshots += p.headshots || 0;
    s.damage += p.damageDealt || 0;
    s.damageTaken += p.damageTakenFromPlayers || 0;
    s.heals += (p.healthHealed || 0) + (p.shieldHealed || 0);
    s.stormDamage += p.stormDamage || 0;
    s.fallDamage += p.fallDamage || 0;
    s.mats += (p.woodFarmed || 0) + (p.stoneFarmed || 0) + (p.metalFarmed || 0);
    s.builds += (p.woodBuildsPlaced || 0) + (p.stoneBuildsPlaced || 0)
              + (p.metalBuildsPlaced || 0);
    s.distanz += streckeKm(p);
    s.timeInStorm += p.timeInStorm || 0;
    s.timeAlive += p.timeAlive || 0;
    if (p.username) namen.add(p.username);
    if (z.region) regionen.add(z.region);
  }

  s.namen = [...namen];
  s.regionen = [...regionen];
  s.quote = s.damageTaken > 0 ? +(s.damage / s.damageTaken).toFixed(2) : 0;
  s.genauigkeit = s.shots > 0 ? +(((s.hitsMitSchuss ?? s.hits) / s.shots) * 100).toFixed(1) : 0;
  delete s.hitsMitSchuss;
  s.elimsProMatch = (s.matchesElims ?? 0) > 0 ? +(s.elims / s.matchesElims!).toFixed(2) : 0;
  s.damageProMatch = (s.matchesSchaden ?? 0) > 0 ? Math.round(s.damage / s.matchesSchaden!) : 0;
  s.damage = Math.round(s.damage);
  s.damageTaken = Math.round(s.damageTaken);
  s.heals = Math.round(s.heals);
  s.stormDamage = Math.round(s.stormDamage);
  s.fallDamage = Math.round(s.fallDamage);
  s.timeInStorm = Math.round(s.timeInStorm);
  s.timeAlive = Math.round(s.timeAlive);
  // Zentimeter in Kilometer - die Quelle zaehlt in Zentimetern.
  s.distanz = +s.distanz.toFixed(1);
  return s;
}

/* ------------------------------------------------------------ Startseite */

/** Wie viele Plaetze eine Bestenliste der Startansicht traegt. */
const LISTEN_LAENGE = 400;

/** Eine Bestenliste: Kennzahl, Titel, wie sie gerechnet wird. */
export const KENNZAHLEN: Array<{
  feld: keyof SpielerSumme; titel: string; nachkomma?: number; einheit?: string;
}> = [
  { feld: 'elims', titel: 'Meiste Eliminierungen' },
  { feld: 'damage', titel: 'Meister Schaden' },
  { feld: 'hits', titel: 'Meiste Treffer' },
  { feld: 'headshots', titel: 'Meiste Kopftreffer' },
  { feld: 'builds', titel: 'Meiste Bauteile' },
  { feld: 'quote', titel: 'Beste Schadensquote', nachkomma: 2 },
];

/**
 * Das Bild zu einem Turnier.
 *
 * Epic vergibt seine Grafiken je Cup, nicht je Spieltag - und im Archiv des
 * Werkzeugs liegen sie unter dem Cupnamen. Zugeordnet wird deshalb ueber
 * Stichworte im Turniernamen: "Reload Elite Series 4 - Heat 3" traegt die
 * Grafik der Reload Elite Series Championship, jede FNCS-Woche die der
 * Division-Cups. Wo nichts passt, bleibt es beim Farbfeld.
 *
 * Gesucht wird die Grafik im Archiv ueber ein zweites Stichwort, nicht ueber
 * einen festen Cupnamen: Epic nennt denselben Cup je nach Saison anders
 * ("Performance Evaluation Cup", "Performance Cup", einmal nur "Fortnite"),
 * und das Archiv auf dem Laufrechner ist ein anderes als das hier. Mit dem
 * festen Namen kam so keine einzige Performance-Kachel zu ihrem Bild. Das
 * Stichwort trifft den Cupnamen oder den Dateinamen der Grafik selbst
 * ("discoverytile-performanceevaluation").
 */
const BILD_STICHWORTE: Array<[RegExp, RegExp]> = [
  // Die Globals 2026 (MannekenPis): die Grafik der Cup-Seite. Nur dieses
  // Jahr - die Globals davor bekaemen sonst das Bild von 2026.
  [/global\s*championship\s*2026|mannekenpis/i, /^FNCS Global Championship$/i],
  [/performance|perf ?eval/i, /performance/i],
  [/escargo|reload elite/i, /reload elite series|reload-championship/i],
  [/fncs.*(major|last ?chance|grand)|grand ?finals/i, /last chance|major|global championship/i],
  [/fncs.*division|division/i, /division/i],
  [/shadow/i, /shadow/i],
  [/victory/i, /victory/i],
  [/cash/i, /cash ?cup/i],
  [/ranked/i, /ranked/i],
];

let bildKatalog: Array<[string, string]> | null = null;
let bildKatalogBis = 0;

/** Cupname und Grafik, je Cupname einmal - in der Reihenfolge des Archivs. */
async function katalogBilder(): Promise<Array<[string, string]>> {
  if (bildKatalog && Date.now() < bildKatalogBis) return bildKatalog;
  const liste: Array<[string, string]> = [];
  const gesehen = new Set<string>();
  try {
    const arch = JSON.parse(await fs.readFile(
      path.join(DATEN_ORT, 'cup-archiv.json'), 'utf8')) as
      Array<{ titel: string; bild?: string }>;
    for (const a of arch) {
      if (a.bild && !gesehen.has(a.titel)) { gesehen.add(a.titel); liste.push([a.titel, a.bild]); }
    }
  } catch { /* kein Archiv */ }
  bildKatalog = liste;
  bildKatalogBis = Date.now() + 5 * 60_000;
  return liste;
}

export async function bildFuer(name: string): Promise<string | null> {
  const katalog = await katalogBilder();
  // "Division 3" bekommt die Grafik der Division 3, nicht die der ersten.
  const division = name.match(/division\s*(\d)/i);
  if (division) {
    const genau = katalog.find(([titel]) => new RegExp(`division\\s*${division[1]}\\b`, 'i').test(titel));
    if (genau) return genau[1];
  }
  for (const [muster, suche] of BILD_STICHWORTE) {
    if (!muster.test(name)) continue;
    // Erst der Cupname, dann der Dateiname der Grafik.
    const nachTitel = katalog.find(([titel]) => suche.test(titel));
    if (nachTitel) return nachTitel[1];
    const nachDatei = katalog.find(([, bild]) => suche.test(bild.replace(/[-_]/g, ' ')));
    if (nachDatei) return nachDatei[1];
  }
  return null;
}

/**
 * Was auf der Startseite steht.
 *
 * Die juengsten Spieltage mit ihrem jeweils staerksten Spieler - die
 * Oberflaeche wechselt im Takt zwischen ihnen durch -, dazu die Bestenlisten
 * der Saison. Was die Quelle dort "MVP" nennt, richtet sich nach ihrem
 * Rating; das haben wir nicht. Hier fuehrt, wer die meisten Eliminierungen
 * hatte, und die Ueberschrift sagt das auch.
 */
export async function startseite(saison?: string, wieViele = 25, jeTag = 3) {
  const alle = await liesVerzeichnis();
  const gefiltert = saison ? alle.filter((e) => e.season === saison) : alle;
  if (!gefiltert.length) return null;

  const juengste = [...gefiltert]
    .sort((a, b) => (b.datum ?? 0) - (a.datum ?? 0))
    .slice(0, wieViele);

  /**
   * Mehrere Spieler je Spieltag.
   *
   * Zuerst stand nur der Erste eines jeden Spieltags im Wechsel. In einer
   * frisch begonnenen Saison mit zwei Spieltagen wechselte die Seite deshalb
   * zwischen genau zwei Gesichtern hin und her. Jetzt kommen die besten drei
   * eines jeden Tages hinein - bei sieben Regionen ergibt das auch am Anfang
   * eine ordentliche Runde.
   */
  const kacheln: Array<{
    turnier: ArchivEintrag & { bild: string | null };
    spitze: SpielerSumme;
    /** Der wievielte dieses Spieltags - eins ist der Beste. */
    platz: number;
    /** Platz, Punkte und Mitspieler dieses Spieltags - siehe unten. */
    stand: { platz: number; punkte: number; mitspieler: string[] } | null;
  }> = [];
  /*
   * Erst sammeln, dann mischen.
   *
   * Vorher wurden die Kacheln Spieltag fuer Spieltag angehaengt. Weil die
   * Spieltage nach Datum sortiert sind und eine Region ihre Fenster am
   * selben Abend spielt, kam dabei ein Block heraus: erst alle NAC, dann
   * alle EU, dann Asia. Der Betreiber wollte es gemischt - "mach es ein
   * bisschen einen Mixmax".
   *
   * Also zuerst je Spieltag die besten drei einsammeln und danach nach
   * Rang durchgehen: alle Ersten, dann alle Zweiten, dann alle Dritten.
   * Innerhalb einer Runde wird die Reihenfolge um den Rang versetzt, damit
   * nicht bei jedem Durchgang dieselbe Region beginnt.
   *
   * Gemischt wird ohne Zufall. Ein Zufallswert saehe hier harmlos aus,
   * wuerde aber bei jeder Anfrage eine andere Reihenfolge liefern - und
   * das faellt genau dann auf, wenn Server und Browser dieselbe Seite
   * zeichnen sollen.
   */
  const jeSpieltag: Array<Array<{
    turnier: ArchivEintrag & { bild: string | null };
    spitze: SpielerSumme;
    platz: number;
    /**
     * Wie der Spieltag fuer ihn ausging.
     *
     * Der Betreiber zur Startkachel: "die Ranks nicht da, die Points nicht
     * da, wo das das Wichtigste ist eigentlich." Beides steht in derselben
     * gespiegelten Bestenliste, aus der auch die Turniertabelle im Profil
     * ihren Platz nimmt - es wurde hier nur nie mitgenommen.
     */
    stand: { platz: number; punkte: number; mitspieler: string[] } | null;
  }>> = [];

  for (const t of juengste) {
    const { spieler: feld } = await summen({
      saison: t.season, region: t.region, event: t.windowId,
    });
    const besten = [...feld].sort((a, b) => b.elims - a.elims).slice(0, jeTag);
    if (!besten.length) continue;
    const bild = await bildFuer(t.name);
    const plaetze = await platzKarte(t.season, t.windowId);
    /*
     * Platz und Punkte auch bei einem LAN.
     *
     * Der Betreiber (2.10.2026): "du hast jede Statistik ausser Placement und
     * Points, das ist das Einfachste, was du rausfinden kannst." An den Globals
     * fuehrt Epics Bestenliste die Turnierkonten ("[FNCSGC26] ..."), die Kachel
     * das echte Konto - ein direkter Blick in die Bestenliste fand nichts, und
     * Rang und Punkte standen als Strich da. platzMitLan schlaegt ueber die
     * Zuordnung der LAN-Konten nach, wie es das Profil schon tat.
     */
    const staende = await Promise.all(besten.map((sp) => platzMitLan(plaetze, sp.epicId)));
    jeSpieltag.push(besten.map((spitze, i) => ({
      turnier: { ...t, bild },
      spitze,
      platz: i + 1,
      stand: staende[i] ?? null,
    })));
  }

  for (let rang = 0; rang < jeTag; rang += 1) {
    const runde = jeSpieltag
      .map((tag) => tag[rang])
      .filter(Boolean);
    // Versetzt beginnen: Runde eins faengt vorne an, Runde zwei einen
    // Spieltag spaeter, und so fort.
    const versatz = runde.length ? rang % runde.length : 0;
    for (let i = 0; i < runde.length; i += 1) {
      kacheln.push(runde[(i + versatz) % runde.length]);
    }
  }

  // Die Bestenlisten der Saison.
  const { spieler: saisonFeld } = await summen({ saison: juengste[0].season });
  /**
   * Wie viele Matches jemand fuer die Quotenliste gespielt haben muss.
   *
   * Bei Quoten braucht es eine Untergrenze, sonst fuehrt jemand mit einem
   * einzigen guten Match die Liste an. Zwanzig Matches waren dafuer die
   * Zahl - nur hat eine frisch begonnene Saison mit zwei Spieltagen
   * niemanden, der so weit kommt, und die Karte blieb leer.
   *
   * Die Grenze richtet sich deshalb nach der Saison selbst: die Haelfte
   * dessen, was der Fleissigste gespielt hat, hoechstens zwanzig und
   * mindestens drei. Die Zahl steht in der Antwort, damit die Oberflaeche
   * sie nennen kann - eine stillschweigend verschobene Huerde waere eine
   * andere Liste, die nur so aussieht wie dieselbe.
   */
  const hoechsteMatches = saisonFeld.reduce((m, s) => Math.max(m, s.matches), 0);
  const mindestMatches = Math.max(3, Math.min(20, Math.round(hoechsteMatches / 2)));

  const listen = KENNZAHLEN.map((k) => ({
    feld: String(k.feld),
    titel: k.titel,
    nachkomma: k.nachkomma ?? 0,
    einheit: k.einheit ?? null,
    /*
     * Die Untergrenze als Zahl, nicht als Satz.
     *
     * Hier stand "ab 8 Matches" - ein deutscher Text mitten in der Antwort,
     * der auf der englischen Seite genauso dastand. Die Oberflaeche kann
     * ihn selbst bauen und uebersetzen; sie braucht nur die Zahl.
     */
    mindestMatches: k.feld === 'quote' ? mindestMatches : null,
    plaetze: [...saisonFeld]
      // Nur wer einen Wert hat (16.11.2026): ohne Kopftreffer in den eigenen Spieltagen stand "Meiste Kopftreffer" mit 400 Nullen da.
      .filter((s) => Number(s[k.feld]) > 0 && (k.feld === 'quote' ? s.matches >= mindestMatches : true))
      .sort((a, b) => Number(b[k.feld]) - Number(a[k.feld]))
      /*
       * Vierhundert statt sechzig.
       *
       * Die Kachel zeigt weiterhin nur fuenf. Hinter dem Plus daneben soll
       * aber das ganze Feld stehen - der Betreiber: "in Europa alleine
       * gibt's ja schon ueber hundert; sagen wir dreihundert spielen aktiv,
       * dann solltest du sicher dreihundert haben." Vierhundert gibt Luft,
       * ohne die Antwort aufzublaehen.
       */
      .slice(0, LISTEN_LAENGE),
  })).filter((l) => l.feld === 'elims' || l.plaetze.length > 0); // Keine leere Kachel: was unsere Daten nicht fuehren (Material, Schuesse ...), faellt weg.

  /*
   * Die Eliminierungen ueber alle ausgewerteten Spieltage - je Spieler.
   *
   * Die Szene-Quelle kennt nur Finals. Die eigenen Replays kennen jeden
   * Spieltag, den der Sammler eingesammelt hat, Opens eingeschlossen, und
   * zaehlen darin je Konto, wer wen ausgeschaltet hat - keine Teamzahl.
   * Der Betreiber: "die sollten auch von gestern Duo Victory Cash da sein,
   * von den Performance- und Division-Cups; da hast du mindestens die
   * Eliminierungen." Genau die kommen hier zusammen:
   *
   *   * jeder eigene ausgewertete Spieltag eines grossen Turniers - Division
   *     1, Performance Cup, FNCS-Finals und EWC, Opens wie Finals. Nicht die
   *     Victory- und Cash-Cups: die standen kurz mit drin, und die Liste
   *     lief auf ueber tausend Eliminierungen hinaus - der Betreiber: "pass
   *     es wieder an, dass es nur von der Season ist und nur von Performance
   *     Cups, Opens und Finals, und von Division Cups.
   *   * dazu die Finals der Szene-Quelle, soweit die eigenen Replays sie
   *     nicht abdecken - zweimal zaehlen darf ein Tag nicht.
   *
   * Nur diese eine Liste. Schaden, Treffer, Material kennen die eigenen
   * Replays nicht; dort bleibt es bei den Finals der Szene-Quelle.
   */
  const dieSaison = juengste[0].season;
  /*
   * Welche Quelle bei einem Finale gilt.
   *
   * Bis zum 23.9.2026 galt bei jedem Finale die eigene Replay-Auswertung,
   * und die Szene-Quelle nur, wo es keine gab. Das Profil und die
   * Spielerkarten zaehlen aber aus der Szene-Quelle - und beide Zaehlungen
   * weichen um ein, zwei Eliminierungen je Tag voneinander ab. Der
   * Betreiber: "bei Darm steht im Profil 79 Kills und in der Liste 81, das
   * kann auch nicht sein." Nachgerechnet: die sieben Finals der Saison
   * ergeben in der Szene-Quelle 12+8+6+11+12+17+13 = 79, in den Replays 81.
   *
   * Jetzt gilt bei einem Finale, das die Szene-Quelle fuehrt, ihre Zahl -
   * dieselbe wie auf der Karte und im Profil. Die eigenen Replays zaehlen
   * die Opens und die Finals, die die Szene-Quelle nicht hat.
   */
  const szeneFenster = new Set(alle.filter((e) => e.season === dieSaison).map((e) => e.windowId));
  const istFinalFenster = (t: { titel: string; windowId: string }) =>
    istFinaleTag(t.titel, undefined, t.windowId) || /final/i.test(t.windowId);
  const eigene = (await aggregateSaison(dieSaison))
    .filter((t) => grossesTurnier(t.titel))
    .filter((t) => !(istFinalFenster(t) && szeneFenster.has(t.windowId)));
  const eigeneFenster = new Set(eigene.map((t) => t.windowId));

  /*
   * Gezaehlt wird je Region, und in die Liste kommt die Heimatregion.
   *
   * Vorher wurden alle Regionen eines Spielers zusammengezaehlt: wer in NAC,
   * NAW und ASIA antrat, stand mit 440 Eliminierungen oben - der Betreiber:
   * "das kann gar nicht sein, es gab maximal zwoelf Cups." Je Region stimmt
   * die Zahl; die Summe ueber Regionen ist ein anderer Wettbewerb. Heimat
   * ist die Region mit den meisten gezaehlten Spieltagen; bei Gleichstand
   * die mit den meisten Eliminierungen. Die uebrigen Regionen stehen
   * daneben in "jeRegion", damit die Seite sie zeigen kann.
   */
  /*
   * Finals und Opens getrennt gezaehlt, damit die Zahl nachvollziehbar ist:
   * der Betreiber sah 372 und sagte "erster Platz hat 85 Kills" - die 85
   * sind die Finals allein. Beides steht jetzt nebeneinander.
   */
  /*
   * Gezaehlt und sortiert wird nach den Finals. Die Opens stehen daneben.
   *
   * Der Betreiber, zweimal: "395 Kills in einer Season, das geht nicht -
   * Curve sollte einer der ersten sein mit 85." Die 85 sind die Finals.
   * Die Opens sind echt (eigene Replays, je Spieler), aber ein anderer
   * Wettbewerb mit zehn Matches je Spieltag; sie stehen als Zusatz dabei,
   * nicht in der Rangfolge.
   */
  type RegionSumme = {
    elims: number; matches: number; events: number;
    finalsElims: number; opensElims: number; finals: number; opens: number;
    opensMatches: number;
  };
  const jeRegion = new Map<string, Map<string, RegionSumme>>();
  const zaehle = (id: string, elims: number, matches: number, region: string, finale: boolean) => {
    const z = jeRegion.get(id) ?? new Map<string, RegionSumme>();
    const r = z.get(region) ?? {
      elims: 0, matches: 0, events: 0, finalsElims: 0, opensElims: 0, finals: 0, opens: 0,
      opensMatches: 0,
    };
    if (finale) {
      r.elims += elims; r.matches += matches; r.events += 1;
      r.finalsElims += elims; r.finals += 1;
    } else {
      r.opensElims += elims; r.opens += 1; r.opensMatches += matches;
    }
    z.set(region, r);
    jeRegion.set(id, z);
  };
  for (const t of eigene) {
    // Der Titel des Aggregats ist der Cupname ("FNCS Division 1 Practice");
    // ob es das Finale war, sagt die Fensterkennung ("…Week1Final_OCE").
    const finale = istFinalFenster(t);
    for (const k of t.spieler) zaehle(k.epicId, k.kills ?? 0, k.matches ?? 0, t.region, finale);
  }

  type Nachweis = {
    name: string; region: string; datum: number | null;
    quelle: 'eigene' | 'statistik'; ausgewertet: number | null; gesamt: number | null;
  };
  const nachweis: Nachweis[] = eigene.map((t) => ({
    name: t.titel, region: t.region, datum: t.datum,
    quelle: 'eigene', ausgewertet: t.ausgewertet, gesamt: t.gesamt,
  }));

  const szeneTage = alle.filter((e) => e.season === dieSaison && !eigeneFenster.has(e.windowId));
  /*
   * Eine LAN (Globals) zaehlt fuer jeden Spieler in seiner Heimatregion.
   *
   * Im Archiv steht der Globals-Tag unter einer Region (EU), gespielt haben
   * aber alle Regionen. Mit der Region des Eintrags landeten die Kills eines
   * NAC-Spielers bei "EU" und fehlten in seiner Heimat - die Liste zeigte
   * Peterbot ohne Globals (Betreiber, 30.9.2026: "Globals fehlen ja richtig
   * viele Kills"). "*" heisst: in die Heimat. Steht derselbe LAN-Tag unter
   * mehreren Regionen, zaehlt er je Spieler nur einmal.
   */
  const istLan = (e: { windowId: string; name?: string }) =>
    /^(MannekenPis|Dinosauron|BambiRaptor)_Day\d+$/.test(e.windowId) || /global championship/i.test(e.name ?? '');
  const lanGezaehlt = new Set<string>();
  const lanFenster = new Set<string>();
  for (const e of szeneTage) {
    const lan = istLan(e);
    if (lan && lanFenster.has(e.windowId)) continue;
    const { spieler: feld } = await summen({ saison: dieSaison, region: e.region, event: e.windowId });
    for (const s of feld) {
      if (lan) {
        const k = `${e.windowId}|${s.epicId}`;
        if (lanGezaehlt.has(k)) continue;
        lanGezaehlt.add(k);
      }
      zaehle(s.epicId, s.elims, s.matches, lan ? '*' : e.region, true);
    }
    if (lan) lanFenster.add(e.windowId);
    nachweis.push({
      name: e.name, region: lan ? 'LAN' : e.region, datum: e.datum ?? null,
      quelle: 'statistik', ausgewertet: e.matches, gesamt: null,
    });
  }

  const elimsListe = listen.find((l) => l.feld === 'elims');
  if (elimsListe && jeRegion.size) {
    const archivNamen = new Map(saisonFeld.map((s) => [s.epicId, s.name]));
    const saisonWerte = new Map(saisonFeld.map((s) => [s.epicId, s]));
    const gespeichert = await liesJson<Record<string, string>>('epic-namen.json', {});
    const heimatKarte = await heimatRegionen();
    const plaetze = [...jeRegion.entries()].map(([id, z]) => {
      const regionen = [...z.entries()]
        .sort((a, b) => (b[1].events + b[1].opens) - (a[1].events + a[1].opens)
          || b[1].elims - a[1].elims);
      // Die LAN ("*") ist keine eigene Region - sie zaehlt mit, steckt aber in der Heimat.
      const ohneLan = regionen.filter(([r]) => r !== '*');
      /*
       * Die Summe ueber ALLE Regionen und die LAN - so zaehlt man es ueblicherweise.
       *
       * Der Betreiber (1.10.2026) zeigte deren Liste ("Most Eliminations, CH7
       * S4, All Regions") als das, "wie die Liste eigentlich aussehen sollte":
       * Peterbot 132 = NAC 104 + NAW 11 + Globals 17. Die Zahlen von Twi (101),
       * Mace (90), Scroll (82) und Curve (110) ergeben sich genauso - nachgerechnet
       * aus den Spieltagen. Wer in NAC und NAW antritt, hat in beiden Finals
       * gespielt; beide Tage zaehlen. (Die Warnung von frueher - 440 Elims in
       * NAC, NAW und ASIA - galt der Summe aus Finals UND Opens; hier sind es
       * nur die Finals.)
       *
       * Die Region im Kopf der Zeile ist die, in der er diese Saison am
       * meisten gespielt hat - nicht die Heimat aus dem Archiv: bei Veno stand
       * dort "EU", gezaehlt wurden deshalb nur seine 14 Elims von den Globals,
       * und er fehlte in der Liste, obwohl er mit 130 Zweiter ist.
       */
      const summe: RegionSumme = {
        elims: 0, matches: 0, events: 0, finalsElims: 0, opensElims: 0, finals: 0, opens: 0, opensMatches: 0,
      };
      for (const [, r] of regionen) {
        summe.elims += r.elims; summe.matches += r.matches; summe.events += r.events;
        summe.finalsElims += r.finalsElims; summe.opensElims += r.opensElims;
        summe.finals += r.finals; summe.opens += r.opens; summe.opensMatches += r.opensMatches;
      }
      const heimat = ohneLan[0]?.[0] ?? heimatKarte.get(id) ?? '*';
      const s = leereSumme(id, '');
      s.elims = summe.elims; s.matches = summe.matches; s.events = summe.events;
      s.finalsElims = summe.finalsElims; s.opensElims = summe.opensElims;
      s.finals = summe.finals; s.opens = summe.opens; s.opensMatches = summe.opensMatches;
      s.name = archivNamen.get(id) ?? gespeichert[id] ?? '';
      s.namen = s.name ? [s.name] : [];
      s.regionen = ohneLan.map(([r]) => r);
      s.elimsProMatch = s.matches ? s.elims / s.matches : 0;
      /*
       * Schaden, Treffer, Bauteile und Quote aus derselben Saisonsumme wie die Schadensliste. Vorher standen hier Nullen aus
       * leereSumme: Peterbot hatte in der Elims-Liste "0 Schaden", in der Schadensliste derselben Antwort 42.853.
       */
      const w = saisonWerte.get(id);
      if (w) {
        for (const k of ['shots', 'hits', 'headshots', 'damage', 'damageTaken', 'mats', 'builds', 'quote', 'genauigkeit', 'damageProMatch'] as const) {
          s[k] = w[k];
        }
      }
      // Die Aufteilung je Region; die LAN steckt in der Heimat, damit die Summe stimmt.
      const lan = z.get('*');
      const jeRegionSumme: Record<string, RegionSumme> = Object.fromEntries(ohneLan);
      if (lan && jeRegionSumme[heimat]) {
        const d = jeRegionSumme[heimat];
        jeRegionSumme[heimat] = {
          ...d, elims: d.elims + lan.elims, matches: d.matches + lan.matches, events: d.events + lan.events,
          finalsElims: d.finalsElims + lan.finalsElims, finals: d.finals + lan.finals,
        };
      }
      return { ...s, heimat, jeRegion: jeRegionSumme };
    })
      .filter((s) => s.elims > 0 || (s.opensElims ?? 0) > 0)
      .sort((a, b) => b.elims - a.elims || (b.opensElims ?? 0) - (a.opensElims ?? 0))
      .slice(0, LISTEN_LAENGE);
    elimsListe.plaetze = plaetze;
  }

  /*
   * In allen Listen dieselbe Region im Kopf der Zeile: die, in der der
   * Spieler diese Saison am meisten gespielt hat. Vorher kam sie aus dem
   * ganzen Archiv - bei Veno "EU", obwohl er diese Saison NAC spielt und
   * eine andere Liste ihn als NAC fuehrt. (Hat jemand sein Land von Hand
   * eingetragen, aendert das nichts: hier geht es nur um die Region des
   * Wettbewerbs.)
   */
  const saisonRegion = new Map<string, string>();
  for (const [id, z] of jeRegion) {
    const beste = [...z.entries()].filter(([r]) => r !== '*')
      .sort((a, b) => (b[1].events + b[1].opens) - (a[1].events + a[1].opens) || b[1].elims - a[1].elims)[0];
    if (beste) saisonRegion.set(id, beste[0]);
  }
  for (const l of listen) {
    for (const p of l.plaetze as Array<{ epicId?: string; heimat?: string }>) {
      const r = p.epicId ? saisonRegion.get(p.epicId) : undefined;
      if (r) p.heimat = r;
    }
  }

  /*
   * Die Grundlage - zum Nachpruefen auf der Seite.
   *
   * Der Betreiber: "mach irgendwie eine Art in den Tools, dass ich wirklich
   * sehe, dass es stimmt." Also steht je Spieltag dabei, woher er kommt
   * und wie viele seiner Matches ausgewertet sind.
   */
  nachweis.sort((a, b) => (b.datum ?? 0) - (a.datum ?? 0));
  const grundlage = { jeSpieler: true, spieltage: nachweis };

  const clutch = await clutchDerSaison(dieSaison, alle);

  return { kacheln, listen, saison: dieSaison, grundlage, clutch };
}

/* ------------------------------------------------------------ Das Jahr */

/**
 * Die Bestenlisten eines Kalenderjahres - ueber alle Saisons hinweg.
 *
 * Der Betreiber: "unter Statistics zum Beispiel Year 2026 - Statistiken von
 * allen Cups insgesamt von jedem Spieler: Most earnings this year, Most
 * eliminations, Most damage, Most headshots ..." Gerechnet wird aus dem
 * Archiv der Szene-Quelle (Finals) und, fuer das Preisgeld, aus Platz und
 * Punkten je Spieltag mit der gepflegten Tabelle (lib/preisgeld).
 *
 * Was es nicht gibt, steht nicht da: Clutches, Schaden je Spieler aus
 * Opens - dazu liefert keine Quelle Zahlen.
 */
/**
 * Welche Saisons zu einem Jahr gehoeren.
 *
 * Das Archiv kennt zu aelteren Spieltagen kein Datum - "datum" ist dort der
 * Tag, an dem die Quelle die Datei erzeugt hat, und der liegt fuer alles
 * vor Juli 2026 auf demselben Spiegelungstag. Ein Kalenderjahr laesst sich
 * daraus nicht schneiden. Gezaehlt wird deshalb nach Saisons: ein Kapitel
 * beginnt Ende November oder Anfang Dezember des Vorjahres und laeuft bis
 * in den November - das Jahr 2026 sind Chapter 7 Season 1 bis 4 und S43 (Treasure Hunters). Die Seite
 * sagt das dazu.
 */
export { JAHR_SAISONS, jahrVonSaison };

/** Ein Spieltag, der in der Preisgeldrechnung vorkam - Kopfangaben fuer den Turnierverlauf (scripts/spieler-verlauf.mjs). */
export interface GeldFenster {
  w: string; e: string; t: string; r: string; s: string;
  /** Tag (ms) - aus Epics Spieltagen, sonst dem Cup-Archiv; null, wo keiner gesichert ist. */
  d: number | null;
  /** Teams in der Liste (0 = unbekannt: Verdienst-Akte, LAN). */
  n: number;
  q: 'tag' | 'akte' | 'lan';
}
/** [Fenster, Betrag je Person, Platz, Punkte, Mitspieler] - Platz und Punkte wie gewertet (bei Finals ueber mehrere Tage der Endstand). */
export type GeldPosten = [string, number, number | null, number | null, string[]];

/** Die Spieltage unter data/platzierungen - mit Event, Region und Namen aus der Datei selbst (zehn Minuten gemerkt). */
let platzFensterMerker: { liste: Array<{ season: string; windowId: string; eventId: string; region: string; name: string }>; bis: number } | null = null;
async function platzFenster() {
  if (platzFensterMerker && Date.now() < platzFensterMerker.bis) return platzFensterMerker.liste;
  const liste: Array<{ season: string; windowId: string; eventId: string; region: string; name: string }> = [];
  let saisonOrdner: string[] = [];
  try { saisonOrdner = await fs.readdir(PLATZ_ABLAGE); } catch { /* der Ordner muss nicht existieren */ }
  for (const season of saisonOrdner) {
    if (!/^S\d+$/.test(season)) continue;
    let dateien: string[] = [];
    try { dateien = await fs.readdir(path.join(PLATZ_ABLAGE, season)); } catch { continue; }
    for (const datei of dateien) {
      if (!datei.endsWith('.json') || datei.startsWith('_')) continue;
      const windowId = datei.slice(0, -5);
      let kopf: { eventId?: string; region?: string; name?: string; season?: string } = {};
      try { kopf = JSON.parse(await fs.readFile(path.join(PLATZ_ABLAGE, season, datei), 'utf8')); } catch { continue; }
      liste.push({
        season: kopf.season || season, windowId, eventId: kopf.eventId ?? '',
        region: kopf.region ?? (/_(EU|NAC|NAW|BR|ASIA|ME|OCE)(?:_|$)/.exec(windowId)?.[1] ?? ''),
        name: kopf.name || cupNameAusKennung(windowId) || windowId,
      });
    }
  }
  platzFensterMerker = { liste, bis: Date.now() + 10 * 60_000 };
  return liste;
}

/** Alle Saisons, die "alle Zeit" beim Preisgeld umfasst: jedes Jahr, das Verzeichnis und jede Saison der Epic-Spieltage (ohne den Ordner "LAN"). */
async function alleGeldSaisons(verzeichnisSaisons: string[]): Promise<string[]> {
  const epic = ohneDateien() ? [] : (await liesEpicSpieltage()).map((t) => t.season);
  return [...new Set([...verzeichnisSaisons, ...Object.values(JAHR_SAISONS).flat(), ...epic.filter((s) => /^S\d+$/.test(s))])].sort();
}

/**
 * Das Preisgeld je Konto fuer einen Zeitraum - die eine Rechnung hinter "Most earnings" (jahresListen) und hinter dem Preisgeld im
 * Turnierverlauf des Profils (verdienstPostenAlle).
 *
 *   1. Die Spieltage des Verzeichnisses (Finals, Platzierungen aus Epics Bestenliste) und die uebrigen Epic-Spieltage: Platz und Punkte
 *      (bei Finals ueber mehrere Tage der Endstand, platzKarte) mit Epics Auszahlungstabelle (lib/preisgeld). Ein Fenster zaehlt einmal.
 *   2. Die Verdienst-Akte fuer Fenster, die oben nicht vorkamen (2019 bis 2024, Epics alte Bestenlisten).
 *   3. Die LANs aus der gepflegten Datei (veroeffentlichte Preislisten), nur ganz zugeordnete.
 *
 * Mit `posten` kommt zu jedem Konto jeder Posten mit Fenster, Platz und Punkten - auch unbezahlte Plaetze kleiner Finallisten (hoechstens 500
 * Konten), damit Grand Finals ohne Geld im Verlauf nicht fehlen. Die Summe der Posten ist genau der Betrag der Liste.
 */
async function geldRechnen(o: {
  jahr: number; saisons: string[]; alleSaisons: string[]; region?: string; eintraege: ArchivEintrag[];
  /** Nur fuer die LANs mit gewaehlter Region: steht das Konto in dieser Region? */
  inRegion?: (id: string) => boolean;
  posten?: boolean;
}) {
  const { jahr, saisons, alleSaisons, region, eintraege } = o;
  const imArchiv = new Set(eintraege.map((e) => e.windowId));
  const epicTage = await liesEpicSpieltage();
  const weitere = epicTage
    .filter((t) => !imArchiv.has(t.windowId) && saisons.includes(t.season)
      && (!region || t.region === region))
    .map((t) => ({ season: t.season, windowId: t.windowId, eventId: t.eventId,
      region: t.region, name: t.titel }));
  /*
   * Dazu die Spieltage, deren Platzierungen aus Epics Bestenliste vorliegen (data/platzierungen, scripts/platzierungen-holen.mjs), die aber weder
   * im Verzeichnis noch unter den Epic-Spieltagen stehen: die Grand Finals der Majors, die Solo Series, die Global Championship. Bis zum
   * 17.11.2026 fuehrte sie das Verzeichnis; seit es nur noch die eigenen Spieltage kennt, fehlten sie hier ganz - und mit ihnen das groesste
   * Preisgeld jedes Jahres (Vico, Major 2 2026 EU).
   */
  const schon = new Set([...imArchiv, ...weitere.map((t) => t.windowId)]);
  const mitPlatzDatei = await platzFenster();
  for (const t of mitPlatzDatei) {
    if (schon.has(t.windowId) || !saisons.includes(t.season) || (region && t.region !== region)) continue;
    schon.add(t.windowId);
    weitere.push(t);
  }
  const geld = new Map<string, number>();
  const posten = new Map<string, GeldPosten[]>();
  const fenster = new Map<string, GeldFenster>();
  const merke = (id: string, p: GeldPosten) => { if (o.posten) (posten.get(id) ?? posten.set(id, []).get(id)!).push(p); };
  let datumVon: Map<string, number> | null = null;
  let cupTag: Map<string, number> | null = null;
  if (o.posten) {
    datumVon = new Map(epicTage.filter((t) => t.datum).map((t) => [t.windowId, t.datum as number]));
    // Der Tag eines Grand Finals: aus Epics Bestenliste der Endspiele (data/fncs-endspiele.json, scripts/fncs-endspiele-holen.mjs).
    const endspiele = await liesJson<{ endspiele?: Array<{ fenster?: string[]; datum?: number }> } | null>('fncs-endspiele.json', null).catch(() => null);
    for (const e of endspiele?.endspiele ?? []) {
      for (const w of e.fenster ?? []) if (typeof e.datum === 'number' && !datumVon.has(w)) datumVon.set(w, e.datum);
    }
    cupTag = new Map();
    for (const f of await liesJson<Array<{ windowId?: string; begin?: number }>>('cup-archiv.json', []).catch(() => [])) {
      if (f.windowId && typeof f.begin === 'number') cupTag.set(f.windowId, f.begin);
    }
  }
  /*
   * Kopierte Bestenlisten zahlen nichts (30.11.2026). Am 11.10.2026 legte ein Lauf unter 370 Fenstern nur fuenf verschiedene Listen ab
   * (lib/bestenlisteAbdruck.mjs) - darunter die drei Finals des S42 PlayStation NickEh30 Icon Cup mit derselben Liste von 10.000 Spielern:
   * 28,8 Millionen Dollar fuer Plaetze, die nie gespielt wurden. Ein Fenster, dessen Epic-Spieltag Wort fuer Wort unter einem anderen Fenster
   * liegt (kopierteFenster), zaehlt hier nicht - ausser seine Platzierungen kommen aus einer eigenen Datei (data/platzierungen), die geht vor.
   * Holt scripts/epic-spieltage-holen.mjs die echte Liste nach, ist das Fenster keine Kopie mehr und zaehlt wieder.
   */
  const platzDatei = new Set(mitPlatzDatei.map((t) => t.windowId));
  const kopien = kopierteFenster(epicTage);
  let mitRegel = 0;
  for (const e of [...eintraege, ...weitere]) {
    if (kopien.has(e.windowId) && !platzDatei.has(e.windowId)) continue;
    /*
     * Erst nachsehen, ob der Spieltag ueberhaupt eine Preisgeldregel hat, dann die Platzkarte bauen (28.11.2026).
     *
     * Vorher wurde fuer jeden Spieltag die volle Karte gebaut und gemerkt - je Konto ein Eintrag mit eigener Mitspielerliste, bei
     * einem Trio-Cash-Cup 30.000 - und erst am ersten Eintrag gemerkt, dass es keine Regel gibt. Gemessen an den Epic-Spieltagen
     * vom 28.11.: S43 allein 2,8 Millionen Eintraege, 0,8 GB, S42 8 Millionen, 2,2 GB; "alle Zeit" ueber alle 3.326 Spieltage. Seit dem
     * Nachholen alter Spieltage (18. bis 21.11.) lief der Server des Vorrechnens damit (und mit dem Aufwaermen, instrumentation-node.ts)
     * in "heap out of memory" - die Liste von S43 blieb beim 19.11. stehen (ohne FNCS Solos Reload Final, Trios Cash Cup #3,
     * Performance Evaluation Cup #4). Ohne Regel gibt verdienst() fuer jeden Platz null (verdienstRegelDa prueft dieselben Quellen),
     * das Ergebnis bleibt also dasselbe.
     */
    if (!(await verdienstRegelDa({ windowId: e.windowId, eventId: e.eventId, region: e.region, name: e.name }))) continue;
    const karte = await platzKarte(e.season, e.windowId);
    if (!karte) continue;
    let dieserTag = false;
    const klein = karte.size <= 500;
    for (const [id, p] of karte) {
      const v = await verdienst({
        windowId: e.windowId, eventId: e.eventId, region: e.region, name: e.name,
        platz: p.platz, punkte: p.punkte,
      });
      if (!v) break; // keine Regel fuer diesen Spieltag - alle Konten gleich
      dieserTag = true;
      geld.set(id, (geld.get(id) ?? 0) + v.betrag);
      if (v.betrag > 0 || klein) merke(id, [e.windowId, v.betrag, p.platz, p.punkte, p.mitspieler]);
    }
    if (dieserTag) mitRegel += 1;
    if (dieserTag && o.posten) {
      fenster.set(e.windowId, {
        w: e.windowId, e: e.eventId ?? '', t: e.name ?? '', r: e.region ?? '', s: e.season,
        d: datumVon!.get(e.windowId) ?? cupTag!.get(e.windowId) ?? ('datum' in e && typeof e.datum === 'number' ? e.datum : null),
        n: new Set([...karte.values()].map((x) => x.platz)).size, q: 'tag',
      });
    }
  }
  /*
   * Dazu die Verdienst-Akte: alle Jahre, die das Archiv der Szene nicht
   * kennt (2019 bis 2023), und fuer 2024 die Spieltage vor Chapter 5
   * Season 3. Bei "alle Zeit" (jahr 0) zaehlt die ganze Akte - sonst fehlte
   * dort alles vor Chapter 5 Season 3, und der Betreiber sah Malibuca mit 340
   * statt 1.070 Tausend. Ein Jahr sind seine Saisons (JAHR_SAISONS), auch
   * hier - nicht das Kalenderjahr. Eine gewaehlte Saison nimmt genau ihre Fenster.
   */
  const archiv = await liesVerdienstArchiv();
  // Ohne die Akte keine Jahresliste - sie waere falsch und laege dann als fertige Antwort am Release (siehe aktenSchreiben).
  if (!Object.keys(archiv.konten).length) throw new Error('Verdienst-Akte fehlt - keine Jahresliste.');
  const liveFenster = new Set([...eintraege, ...weitere].map((e) => e.windowId));
  // Welche Spieltage der Akte hier zaehlen - fuer "N von M Spieltagen mit Tabelle".
  const aktenFenster = new Set<string>();
  for (const [id, liste] of Object.entries(archiv.konten)) {
    for (const e of liste) {
      if (liveFenster.has(e[0])) continue;
      if (region && e[1] !== region) continue;
      const saisonDesFensters = saisonVonFenster(e[0], e[2]);
      if (saisons.length === 1 && alleSaisons.length > 1) {
        if (saisonDesFensters !== saisons[0]) continue;
      } else if (jahr > 0) {
        const jahrDesFensters = jahrVonSaison(saisonDesFensters) || eintragJahr(e);
        if (jahrDesFensters !== jahr) continue;
      }
      geld.set(id, (geld.get(id) ?? 0) + e[5]);
      aktenFenster.add(e[0]);
      merke(id, [e[0], e[5], e[3] ?? null, e[4] ?? null, e[6] ?? []]);
      if (o.posten && !fenster.has(e[0])) {
        fenster.set(e[0], {
          w: e[0], e: '', t: cupNameAusKennung(e[0]) || '', r: e[1] ?? '', s: saisonDesFensters,
          d: Date.parse(e[2]) || null, n: 0, q: 'akte',
        });
      }
    }
  }
  mitRegel += aktenFenster.size;
  // Dazu die LAN-Events - je Konto, aus der gepflegten Datei (nur ganz zugeordnete, wie lanSummen).
  const lans = await lanSummen(saisons);
  for (const [id, betrag] of lans) {
    if (region && o.inRegion && !o.inRegion(id)) continue;
    geld.set(id, (geld.get(id) ?? 0) + betrag);
  }
  if (o.posten) {
    for (const e of await lanEintraege()) {
      if (!saisons.includes(e.season) || e.offen?.length) continue;
      for (const s of e.spieler) {
        if (region && o.inRegion && !o.inRegion(s.epicId)) continue;
        merke(s.epicId, [e.fenster, s.betrag, s.platz ?? null, null, e.spieler.filter((x) => x.platz === s.platz && x.epicId !== s.epicId).map((x) => x.epicId)]);
      }
      if (!fenster.has(e.fenster) || fenster.get(e.fenster)!.q !== 'tag') {
        fenster.set(e.fenster, {
          w: e.fenster, e: '', t: e.name, r: 'LAN', s: e.season,
          d: cupTag!.get(e.fenster) ?? datumVon!.get(e.fenster) ?? (e.datum ? Date.parse(e.datum) : null),
          n: new Set(e.spieler.map((x) => x.platz)).size, q: 'lan',
        });
      }
    }
  }
  const lanTage = lans.size ? eintraege.filter((e) =>
    ['Escargo_Day4', 'Bratwurst_Finals_Day3', 'Dinosauron_Day2', 'BambiRaptor_Day2'].includes(e.windowId)).length : 0;
  mitRegel += lanTage;
  return { geld, posten, fenster, mitRegel, nurAkte: aktenFenster.size, weitere: weitere.length };
}

/**
 * Das Preisgeld aller Zeiten je Konto, Posten fuer Posten - fuer den Turnierverlauf im Profil (scripts/spieler-verlauf.mjs liest die
 * vorgerechnete Antwort "ansicht=verdienst-posten" vom Release). Dieselbe Rechnung wie "Most earnings" aller Zeiten (jahresListen(0)):
 * die Summe der Posten eines Kontos ist genau sein Betrag dort.
 */
export async function verdienstPostenAlle() {
  const verzeichnis = await liesVerzeichnis();
  const alleSaisons = [...new Set(verzeichnis.map((e) => e.season))].sort();
  const saisons = await alleGeldSaisons(alleSaisons);
  const r = await geldRechnen({ jahr: 0, saisons, alleSaisons, eintraege: verzeichnis, posten: true });
  const liste = [...r.fenster.values()];
  const nr = new Map(liste.map((f, i) => [f.w, i]));
  const konten: Record<string, Array<[number, number, number | null, number | null, string[]]>> = {};
  for (const [id, l] of r.posten) {
    konten[id] = l.filter((p) => nr.has(p[0])).map((p) => [nr.get(p[0])!, p[1], p[2], p[3], p[4]]);
  }
  const summen: Record<string, number> = {};
  for (const [id, b] of r.geld) if (b > 0) summen[id] = b;
  return { erstellt: new Date().toISOString(), fenster: liste, konten, summen };
}

export async function jahresListen(jahr: number, region?: string, nurSaison?: string,
  /**
   * Die Preisgeldliste ungekuerzt - fuer die eigene Antwort "liste=verdienst".
   * Der Betreiber: "mach bitte mehr als 200 Leute, ich habe ja viel mehr Leute
   * in meinem Archiv" - bei "alle Zeit" sind es ueber sechstausend Konten.
   */
  volleVerdienstListe = false) {
  // 0 heisst: alle Saisons, die das Archiv hat.
  const alleSaisons = jahr === 0
    ? [...new Set((await liesVerzeichnis()).map((e) => e.season))].sort()
    : (JAHR_SAISONS[jahr] ?? []);
  // Innerhalb des Jahres eine einzelne Saison - der Betreiber: "wenn ich
  // in 2026 reingehe und die Season auswaehle, kommen die Statistiken nur
  // von dieser Season."
  const saisons = nurSaison && alleSaisons.includes(nurSaison) ? [nurSaison] : alleSaisons;
  // Ein Jahr ohne Saisons im Archiv (2019 bis 2023): keine Szene-Werte,
  // nur das Preisgeld aus der Verdienst-Akte weiter unten.
  const { spieler: feld, spieltage } = (jahr === 0 || alleSaisons.length)
    ? await summen({ saisons, region }) : { spieler: [] as SpielerSumme[], spieltage: 0 };
  const eintraege = (await liesVerzeichnis()).filter((e) =>
    (!region || e.region === region) && saisons.includes(e.season));

  /*
   * Preisgeld je Konto: Platz und Punkte je Spieltag aus Epics Bestenliste,
   * bewertet mit Epics Auszahlungstabelle (lib/preisgeld).
   *
   * Nicht nur die Spieltage des Archivs - das Archiv fuehrt nur Finals.
   * Victory Cups, Cash Cups und was Epic sonst noch bezahlt, liegen als
   * Epic-Spieltage auf der Platte; auch sie zaehlen. Der Betreiber: "du
   * sollst wirklich herausfinden, von wo welche Earnings kommen." Ein
   * Fenster zaehlt einmal, auch wenn es in beiden Ablagen liegt.
   */
  /*
   * Die Rechnung selbst steht in geldRechnen - dieselbe fuer diese Liste und fuer die Posten je Konto, aus denen der Turnierverlauf im Profil sein
   * Preisgeld nimmt (verdienstPostenAlle). So koennen Profil und "Most earnings" nicht mehr auseinanderlaufen (Betreiber, 17.11.2026: Vico im Profil
   * 167.105 Dollar gesamt, in der Liste 365.025 allein fuer 2026).
   *
   * "Alle Zeit" rechnet ueber jede Saison, die irgendein Jahr kennt, und jede Saison der Epic-Spieltage - nicht nur die Saisons des Verzeichnisses.
   * Vorher fehlten dort die Epic-Spieltage der Saisons ohne eigene Finals (S28, S29, S32, S35, S38, S43), die in ihrem Jahr sehr wohl zaehlten:
   * ein Jahr konnte mehr zeigen als alle Zeit.
   */
  const geldSaisons = jahr === 0 ? await alleGeldSaisons(alleSaisons) : saisons;
  const geldEintraege = jahr === 0 ? (await liesVerzeichnis()).filter((e) => !region || e.region === region) : eintraege;
  const regionVon = new Map(feld.map((s) => [s.epicId, s.regionen ?? []]));
  const gerechnet = await geldRechnen({
    jahr, saisons: geldSaisons, alleSaisons, region, eintraege: geldEintraege,
    inRegion: (id) => (regionVon.get(id) ?? []).includes(region ?? ''),
  });
  const { geld, nurAkte } = gerechnet;
  const weitereZahl = gerechnet.weitere;
  const mitRegel = gerechnet.mitRegel;

  /*
   * Mindestzahl Matches fuer die Quotenliste: ein Zehntel der Matches des aktivsten Spielers, wenigstens 10. Vorher fest 10 - fuer
   * ein ganzes Jahr sind das zwei Spieltage, und 2026 fuehrten Konten mit 12 Matches die "Beste Schadensquote" vor Spielern mit
   * dreihundert. Fuer eine einzelne Saison im Jahr wird die Grenze von selbst kleiner. Die Seite zeigt die Zahl an.
   */
  const quoteMindest = Math.max(10, Math.round(feld.reduce((m, s) => Math.max(m, s.matches), 0) / 10));
  const listen = KENNZAHLEN.map((k) => ({
    feld: String(k.feld), titel: k.titel, nachkomma: k.nachkomma ?? 0,
    einheit: k.einheit ?? null,
    mindestMatches: k.feld === 'quote' ? quoteMindest : null,
    plaetze: [...feld]
      .filter((s) => Number(s[k.feld]) > 0 && (k.feld === 'quote' ? s.matches >= quoteMindest : true))
      .sort((a, b) => Number(b[k.feld]) - Number(a[k.feld]))
      .slice(0, LISTEN_LAENGE),
  })).filter((l) => l.feld === 'elims' || l.plaetze.length > 0);
  const namen = new Map(feld.map((s) => [s.epicId, s]));

  /*
   * Die Team-Eliminierungen aus Epics Bestenlisten - fuer jedes Jahr, vor
   * allem aber fuer 2019 bis 2023, wo das Archiv der Szene nichts hat.
   *
   * Der Betreiber: "Team-elims statistics 2019 to 2023 from Epic
   * leaderboards." Epic fuehrt je Team die Eliminierungen des ganzen
   * Teams; jedes Mitglied zaehlt sie hier fuer sich. Fertig gerechnet in
   * data/elims-archiv.json (scripts/elims-archiv.mjs), je Jahr, Saison und
   * Region - dieselbe Wahl wie beim Preisgeld: eine Saison im Jahr nimmt
   * genau ihre Liste, sonst das Jahr, bei "alle Zeit" die 0.
   */
  const elimsZeitraum = saisons.length === 1 && alleSaisons.length > 1 ? saisons[0] : jahr;
  const teamElims = await teamElimsListe(elimsZeitraum, region);

  // Alte Jahre haben keine Szene-Werte - Name, Land und Bild kommen dann
  // aus der Gesamtsumme aller Zeiten.
  const gebraucht = new Set([...geld.keys(), ...teamElims.plaetze.map((p) => p.epicId)]);
  if ([...gebraucht].some((id) => !namen.has(id))) {
    /*
     * Nur Name, Land, Bild und Region aus der Gesamtsumme - die Zahlen nicht.
     * Vorher stand bei Konten ohne Szene-Werte im Zeitraum (2019 bis 2023, oder
     * eine Saison, die das Archiv fuer sie nicht hat) ihre Gesamtzahl an
     * Spieltagen und Matches in der Zeile: Peterbot 2022 "147 Spieltage, 772
     * Matches" (alle Zeit) statt der Zahlen dieses Zeitraums.
     */
    for (const s of await gesamtSummen()) {
      if (!namen.has(s.epicId) && gebraucht.has(s.epicId)) {
        namen.set(s.epicId, { ...s, ...leereSumme(s.epicId, s.name), namen: s.namen, regionen: s.regionen });
      }
    }
  }
  const geldPlaetze = [...geld.entries()]
    .filter(([, betrag]) => betrag > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, volleVerdienstListe ? undefined : LISTEN_LAENGE);
  /*
   * Wer nur in der Verdienst-Akte steht (ein Spieler von 2019, den das
   * Archiv der Szene nie fuehrte), hat hier keinen Namen - in der Liste
   * stand dann "User-4fff30c195". Die Namen kommen aus dem Vorrat
   * (epic-namen.json) und sonst einmal von Epic; gerechnet wird diese
   * Liste nur dort, wo die Dateien liegen, also darf das dauern.
   */
  const namenlos = [...new Set([...geldPlaetze.map(([id]) => id), ...teamElims.plaetze.map((p) => p.epicId)])]
    .filter((id) => !namen.get(id)?.name);
  const nachgeschlagen = new Map<string, string>();
  if (namenlos.length && !ohneDateien()) {
    try {
      const { getToken, loeseNamenAuf } = await import('@/lib/epicCups');
      const { token } = await getToken();
      for (const [id, name] of Object.entries(await loeseNamenAuf(namenlos, token))) {
        if (name && name !== id.slice(0, 8)) nachgeschlagen.set(id, name);
      }
    } catch { /* dann bleibt die gekuerzte Id stehen */ }
  }
  const verdienstListe = {
    feld: 'verdienst', titel: 'Meistes Preisgeld', nachkomma: 0, einheit: ' $',
    mindestMatches: null,
    plaetze: geldPlaetze
      .map(([id, betrag]) => {
        const s = namen.get(id) ?? leereSumme(id, '');
        const name = s.name || nachgeschlagen.get(id) || '';
        return { ...s, name, namen: s.namen?.length ? s.namen : (name ? [name] : []), verdienst: betrag };
      }),
    /** Wie viele der Spieltage ueberhaupt eine Preisgeldregel haben. */
    spieltageMitRegel: mitRegel,
    /** LANs dieses Zeitraums, deren Preisliste noch nicht ganz Konten zugeordnet ist - sie zaehlen hier nicht (lib/preisgeld, lanSummen). */
    lanOhneZuordnung: await lanUnvollstaendig(jahr === 0 ? await alleGeldSaisons(alleSaisons) : saisons),
  };
  /*
   * Je Platz die Team-Eliminierungen, dazu Matches und Spieltage aus
   * derselben Quelle - "events" und "matches" der Zeile meinen hier also
   * Epics Bestenlisten, nicht das Archiv der Szene.
   */
  const teamElimsListeFertig = {
    feld: 'teamElims', titel: 'Meiste Team-Eliminierungen', nachkomma: 0, einheit: null as string | null,
    mindestMatches: null as number | null,
    plaetze: teamElims.plaetze.map((p) => {
      const s = namen.get(p.epicId) ?? leereSumme(p.epicId, '');
      const name = s.name || nachgeschlagen.get(p.epicId) || '';
      return {
        ...s, name, namen: s.namen?.length ? s.namen : (name ? [name] : []),
        // Ohne Szene-Werte keine Region - dann die aus Epics Listen.
        regionen: s.regionen?.length ? s.regionen : (p.region ? [p.region] : []),
        teamElims: p.teamElims, matches: p.matches, events: p.spieltage,
      };
    }),
    /** Wie viele Spieltage von Epics Bestenlisten in dieser Liste stecken. */
    spieltageEpic: teamElims.spieltage,
  };

  return {
    // Alle Spieltage, die fuers Preisgeld angesehen wurden - Archiv und
    // Epic-Spieltage; die Seite sagt "N von M Spieltagen mit Tabelle".
    // Epics Bestenlisten decken alles ab, was hier gerechnet wird - ihre
    // Zahl ist die ehrliche Zahl der Spieltage, wo das Archiv leer ist (2020:
    // "0 Spieltage" neben 937 gezaehlten).
    jahr, region: region ?? null,
    spieltage: Math.max(geldEintraege.length + weitereZahl + nurAkte, teamElims.spieltage, mitRegel), saisons,
    saison: saisons.length === 1 && alleSaisons.length > 1 ? saisons[0] : null,
    saisonenDesJahres: alleSaisons.map((k) => ({ kennung: k, name: saisonName(k) })),
    listen: [verdienstListe, teamElimsListeFertig, ...listen],
    regionen: [...new Set(eintraege.map((e) => e.region))].sort(),
  };
}

/**
 * Das Preisgeld eines Tages - fuer den Admin-Kanal (#admin-zahlen).
 *
 * Der Betreiber wollte dort "neue earnings an spezielle Spieler" sehen.
 * Genommen werden Epics Spieltage, deren erstes Match nach "seit" endete,
 * gerechnet wie in jahresListen: Endstand je Fenster (platzKarte) mit
 * Epics Auszahlungstabelle (verdienst). Ohne Tabelle kein Betrag - dann
 * steht der Spieltag nur in "spieltage", nicht in "mitTabelle".
 */
/** Ein bezahlter Spieltag eines Kontos - mit Datum, fuer "seit dem Beitritt". */
export interface VerdienstPosten {
  /** Millisekunden; null, wo die Quelle keinen Zeitpunkt nennt. */
  datum: number | null;
  betrag: number;
  titel: string;
  windowId: string;
}

/**
 * Das Preisgeld eines Jahres je Konto, Posten fuer Posten mit Datum.
 *
 * Fuer die E-Sports-Organisationen: der Betreiber will sehen, was ein Spieler
 * fuer seine Org gewonnen hat - "wenn du weisst, wann die Spieler gejoint
 * sind", zaehlt erst ab dann. Dieselbe Rechnung wie die Jahresliste
 * "Most earnings" (jahresListen): Archiv-Finals und die uebrigen
 * Epic-Spieltage mit Epics Auszahlungstabelle, dazu die Verdienst-Akte fuer
 * Fenster, die dort nicht mehr liegen, und die LAN-Preisgelder. Nur, dass
 * hier jeder Betrag seinen Tag behaelt.
 */
export async function verdienstPosten(jahr: number, ids: Set<string>): Promise<Record<string, VerdienstPosten[]>> {
  /*
   * Seit 17.11.2026 aus geldRechnen - genau die Posten, die "Most earnings" dieses Jahres zaehlt (vorher eine eigene Kopie der Rechnung,
   * die nach dem Wegfall des alten Verzeichnisses die Grand Finals ebenso verlor und LANs mit offener Zuordnung mitzaehlte).
   */
  const saisons = JAHR_SAISONS[jahr] ?? [];
  const verzeichnis = await liesVerzeichnis();
  const alleSaisons = [...new Set(verzeichnis.map((e) => e.season))].sort();
  const r = await geldRechnen({
    jahr, saisons, alleSaisons, eintraege: verzeichnis.filter((e) => saisons.includes(e.season)), posten: true,
  });
  const raus: Record<string, VerdienstPosten[]> = {};
  for (const id of ids) {
    for (const [w, betrag] of r.posten.get(id) ?? []) {
      if (betrag <= 0) continue;
      const f = r.fenster.get(w);
      (raus[id] ??= []).push({ datum: f?.d ?? null, betrag, titel: f?.t || cupNameAusKennung(w) || w, windowId: w });
    }
  }
  for (const liste of Object.values(raus)) liste.sort((a, b) => (b.datum ?? 0) - (a.datum ?? 0));
  return raus;
}

export async function tagesVerdienst(seit: number) {
  const tage = (await liesEpicSpieltage()).filter((t) => (t.datum ?? 0) >= seit);
  type Eintrag = { betrag: number; fenster: Array<{ windowId: string; titel: string; region: string; platz: number; betrag: number }> };
  const geld = new Map<string, Eintrag>();
  let mitTabelle = 0;
  for (const t of tage) {
    const karte = await platzKarte(t.season, t.windowId);
    if (!karte) continue;
    let einer = false;
    for (const [id, p] of karte) {
      const v = await verdienst({
        windowId: t.windowId, eventId: t.eventId, region: t.region, name: t.titel,
        platz: p.platz, punkte: p.punkte,
      });
      if (!v) break; // keine Regel fuer diesen Spieltag - alle Konten gleich
      if (v.betrag <= 0) continue;
      einer = true;
      const e = geld.get(id) ?? { betrag: 0, fenster: [] };
      e.betrag += v.betrag;
      e.fenster.push({ windowId: t.windowId, titel: t.titel, region: t.region, platz: p.platz, betrag: v.betrag });
      geld.set(id, e);
    }
    if (einer) mitTabelle += 1;
  }
  const namen = new Map((await gesamtSummen()).map((s) => [s.epicId, s.name]));
  const spitze = [...geld.entries()].sort((a, b) => b[1].betrag - a[1].betrag).slice(0, 15);
  const namenlos = spitze.map(([id]) => id).filter((id) => !namen.get(id));
  if (namenlos.length && !ohneDateien()) {
    try {
      const { getToken, loeseNamenAuf } = await import('@/lib/epicCups');
      const { token } = await getToken();
      for (const [id, name] of Object.entries(await loeseNamenAuf(namenlos, token))) {
        if (name && name !== id.slice(0, 8)) namen.set(id, name);
      }
    } catch { /* dann die gekuerzte Id */ }
  }
  return {
    spieltage: tage.length,
    mitTabelle,
    konten: geld.size,
    summe: [...geld.values()].reduce((a, e) => a + e.betrag, 0),
    spieler: spitze.map(([id, e]) => ({
      epicId: id, name: namen.get(id) || id.slice(0, 8), betrag: e.betrag,
      fenster: e.fenster.sort((a, b) => b.betrag - a.betrag),
    })),
  };
}

/** Die LAN-Ergebnisse eines Kontos - Platz und Preisgeld je LAN. */
export async function lanErgebnisse(epicId: string) {
  const raus: Array<{ kennung: string; name: string; season: string; fenster: string; ort: string | null; platz: number; betrag: number; waehrung: string;
    /** Tag der LAN (ms) - aus der Datei oder dem Cup-Archiv; und die Mitspieler (gleicher Platz) mit ihrem Namen aus der Liste. Fuer den TikTok-Rueckblick. */
    datum: number | null; mit: Array<{ epicId: string; name: string }> }> = [];
  let archivTag: Map<string, number> | null = null;
  for (const e of await lanEintraege()) {
    const s = e.spieler.find((x) => x.epicId === epicId);
    if (!s) continue;
    if (!e.datum && !archivTag) {
      archivTag = new Map();
      for (const f of await liesJson<Array<{ windowId?: string; begin?: number }>>('cup-archiv.json', []).catch(() => [])) if (f.windowId && typeof f.begin === 'number') archivTag.set(f.windowId, f.begin);
    }
    raus.push({
      kennung: e.kennung, name: e.name, season: e.season, fenster: e.fenster, ort: e.ort ?? null, platz: s.platz, betrag: s.betrag, waehrung: e.waehrung ?? 'USD',
      datum: e.datum ? Date.parse(e.datum) : archivTag?.get(e.fenster) ?? null,
      // Der Name ohne Orgtag und Zierrat ("XP42 Braydz" -> "Braydz") - die LAN-Listen tragen den rohen Epic-Namen.
      mit: e.spieler.filter((x) => x.platz === s.platz && x.epicId !== epicId).map((x) => ({ epicId: x.epicId, name: lateinisch(ohneZierrat(kernname(x.name ?? '')).trim() || (x.name ?? '')) })),
    });
  }
  return raus.sort((a, b) => a.platz - b.platz);
}

/* --------------------------------------------------------- Heimatregion */

/**
 * In welcher Region ein Konto tatsaechlich zu Hause ist.
 *
 * Die Region einer Datei sagt nur, wo dieser eine Spieltag lief. Filtert man
 * die Seite auf EU, traegt anschliessend jeder Spieler die Marke "EU" - auch
 * peterbot, der in zweiundvierzig NAC-Spieltagen antrat und in zweien in
 * Europa. Deshalb wird die Heimat einmal ueber das ganze Archiv ausgezaehlt:
 * es gilt die Region, in der das Konto am haeufigsten gespielt hat.
 */
let heimat: Map<string, string> | null = null;
let heimatBis = 0;

export async function heimatRegionen(): Promise<Map<string, string>> {
  if (heimat && Date.now() < heimatBis) return heimat;
  // Ueber das ganze Archiv - siehe gesamtSummen.
  const paare = await fertigeAntwort('szene|heimat',
    async () => [...(await heimatRechnen()).entries()], ARCHIV_FRIST, false);
  heimat = new Map(paare);
  heimatBis = Date.now() + 10 * 60_000;
  return heimat;
}

async function heimatRechnen(): Promise<Map<string, string>> {
  const zaehler = new Map<string, Map<string, number>>();
  for (const e of await liesVerzeichnis()) {
    const datei = await liesDatei(e);
    if (!datei) continue;
    for (const p of datei.players) {
      if (!p.epicId) continue;
      const je = zaehler.get(p.epicId) ?? new Map<string, number>();
      je.set(e.region, (je.get(e.region) ?? 0) + 1);
      zaehler.set(p.epicId, je);
    }
  }

  const karte = new Map<string, string>();
  for (const [id, je] of zaehler) {
    const beste = [...je.entries()].sort((a, b) => b[1] - a[1])[0];
    if (beste) karte.set(id, beste[0]);
  }

  /*
   * Eine von Hand gesetzte Region gilt vor der gezaehlten.
   *
   * Gezaehlt wird, wo jemand am haeufigsten angetreten ist - das trifft
   * fast immer zu, aber eben nicht immer. Der Betreiber: "es kann ja sein,
   * dass man jemand in eine andere Region ruft. Zum Beispiel dieser Spieler
   * ist jetzt grad in NAC." Wer wechselt, spielt dort erst wenige Male; die
   * Zaehlung haengt dann noch monatelang an der alten Region.
   *
   * Was er im Profil einträgt, gewinnt deshalb. Trägt er nichts ein, bleibt
   * es bei der Zaehlung - geraten wird nichts.
   */
  try {
    const profile = JSON.parse(await fs.readFile(
      path.join(DATEN_ORT, 'spieler-profile.json'), 'utf8')) as
      Record<string, { id?: string; region?: string }>;
    for (const [schluessel, p] of Object.entries(profile)) {
      const id = p.id || schluessel;
      const r = (p.region ?? '').trim().toUpperCase();
      if (r && /^[0-9a-f]{32}$/.test(id)) karte.set(id, r);
    }
  } catch { /* ohne Profile bleibt es bei der Zaehlung */ }
  return karte;
}

/* -------------------------------------- Spieltage, die nur Epic kennt */

/**
 * Turniere, zu denen die Szene-Quelle (noch) nichts veroeffentlicht hat.
 *
 * Die Quelle spiegelt jeden Spieltag mit allen Einzelwerten, braucht dafuer
 * aber ein bis zwei Tage - und nicht jeder Cup erscheint dort ueberhaupt.
 * Bis dahin fehlte der Spieltag im Profil vollstaendig, obwohl er gelaufen
 * ist: das Turnier stand im Kalender, in der Laufbahn des Spielers aber
 * nicht.
 *
 * Epic fuehrt diese Fenster weiter und gibt heraus, wer wo stand und mit
 * wem. Genau das - und nur das - steht in data/epic-spieltage.
 *
 * Ausdruecklich NICHT dabei: Schaden, Material, Bauteile, Treffer. Epic
 * kennt sie nicht (nachgeprueft an einem Fenster, das beide Quellen haben:
 * Epic meldet Schaden 0, die Quelle 3550,24 fuer denselben Spieler). Die
 * Eliminierungen im Leaderboard gelten fuers ganze Team und bleiben deshalb
 * aus der Anzeige heraus.
 */
const EPIC_ABLAGE = path.join(DATEN_ORT, 'epic-spieltage');

export interface EpicSpieltag {
  eventId: string; windowId: string; region: string; season: string;
  titel: string; cupId: string;
  runde: number | null; rundenTyp: string | null; istFinale: boolean;
  datum: number | null;
  teams: Array<{
    platz: number; punkte: number; matches: number;
    teamElims: number; spieler: string[];
  }>;
}

/*
 * Eliminierungen eines Solo-Spieltags aus Epics Bestenliste (18.11.2026).
 *
 * Bei Solos ist Epics "Team" ein Spieler, seine Elims sind also genau die des Spielers - so rechnet es auch lib/szeneEigen fuer die grossen
 * Turniere. Die Epic-Zeilen der Akten nahmen dagegen nur das schnelle Replay, und das zaehlt an halb geladenen Tagen zu wenig: Malibuca S42
 * Reload Solo Victory Cup Event 3 Runde 1 hatte 4 statt Epics 60, Event 4 Runde 1 30 statt 52, Solo Victory Cup Event 2 Runde 1 38 statt 52;
 * ohne Replay (Vico S42 Arena Perf Eval, Epic 10) stand gar nichts da, und der Vergleich liess den Tag weg.
 *
 * Ausgenommen sind Bestenlisten, die Wort fuer Wort unter mehreren Fenstern liegen: S42 FNCS Solo Qualifiers - elf Fenster (EU, NAC, NAW,
 * Qual1 und Qual2) mit derselben Liste, demselben Datum und 8.242 Teams, Malibuca darin elfmal Platz 659 mit 28 Elims. Welches Fenster die
 * Liste wirklich gehoert, ist nicht zu erkennen; dort bleibt es beim Replay.
 */
function kopierteFenster(tage: EpicSpieltag[]): Set<string> {
  const je = new Map<string, Set<string>>();
  for (const t of tage) {
    const kopf = t.teams.slice(0, 3).map((x) => `${x.platz}:${x.punkte}:${x.teamElims}:${x.spieler.join(',')}`).join(';');
    const k = `${t.datum}|${t.teams.length}|${kopf}`;
    je.set(k, (je.get(k) ?? new Set()).add(t.windowId));
  }
  const raus = new Set<string>();
  for (const fenster of je.values()) if (fenster.size > 1) for (const w of fenster) raus.add(w);
  return raus;
}

function soloElimsGelten(tag: EpicSpieltag, kopien: Set<string>): boolean {
  return tag.teams.length > 0 && tag.teams.every((t) => t.spieler.length === 1 && typeof t.teamElims === 'number')
    && !kopien.has(tag.windowId);
}

let epicListe: EpicSpieltag[] | null = null;
let epicBis = 0;
/*
 * Ein Laden zugleich (28.11.2026). Wer fragt, waehrend gelesen wird, wartet auf dasselbe Laden. Vorher las jeder gleichzeitige Aufruf alle
 * 3.326 Dateien selbst - beim Vorrechnen etwa die Startabfrage und das Aufwaermen des Servers (instrumentation-node.ts) nebeneinander:
 * gemessen 5,5 GB lebend in liesEpicSpieltage statt 2,0 GB fuer eine Liste, der Server starb an "heap out of memory".
 */
let epicLaedt: Promise<EpicSpieltag[]> | null = null;

async function liesEpicSpieltage(): Promise<EpicSpieltag[]> {
  if (epicListe && Date.now() < epicBis) return epicListe;
  if (epicLaedt) return epicLaedt;
  epicLaedt = epicSpieltageLaden().finally(() => { epicLaedt = null; });
  return epicLaedt;
}

async function epicSpieltageLaden(): Promise<EpicSpieltag[]> {
  /*
   * Nie auf dem Host der Seite.
   *
   * Alle Spieltage zusammen sind 390 Megabyte (Stand 28.9.2026, jede
   * Qualifikation mit zehntausend Teams). Render gibt der Seite 512 MB: das
   * Laden riss den Server um, und bis er neu stand, hing die ganze Seite fuer
   * alle - ausgeloest schon durch einen Klick auf die Player-Stats der
   * Globals. Dort, wo die Daten nur am Release liegen, rechnet das der
   * stuendliche Lauf vor; hier gibt es lieber einen Fehler als einen Absturz.
   */
  if (ohneDateien()) {
    throw new Error('Epic match days are only read by the hourly job, not on the site host.');
  }

  const geladen: EpicSpieltag[] = [];
  /*
   * Jede Konto-Id nur einmal im Speicher (28.11.2026). JSON.parse legt fuer jedes Vorkommen eine eigene Zeichenkette an - am 28.11.
   * 3.326 Dateien mit 14,1 Mio. Teams, aber nur 3,8 Mio. verschiedenen Konten: 2,9 GB Heap, mit geteilten Ids 2,2 GB (gemessen).
   * Die Werte bleiben dieselben, nur die Kopien fallen weg.
   */
  const ids = new Map<string, string>();
  const eine = (id: string) => { const da = ids.get(id); if (da !== undefined) return da; ids.set(id, id); return id; };
  try {
    for (const saison of await fs.readdir(EPIC_ABLAGE)) {
      const ordner = path.join(EPIC_ABLAGE, saison);
      let dateien: string[] = [];
      try { dateien = await fs.readdir(ordner); } catch { continue; }
      for (const datei of dateien) {
        if (!datei.endsWith('.json')) continue;
        try {
          const tag = JSON.parse(
            await fs.readFile(path.join(ordner, datei), 'utf8')) as EpicSpieltag & { verworfen?: unknown };
          // Als Kopie einer anderen Liste verworfen (scripts/epic-spieltage-holen.mjs, lib/bestenlisteAbdruck.mjs) - kein Spieltag.
          if (tag.verworfen) continue;
          if (Array.isArray(tag.teams)) {
            for (const team of tag.teams) if (Array.isArray(team.spieler)) team.spieler = team.spieler.map(eine);
          }
          geladen.push(tag);
        } catch { /* eine unlesbare Datei haelt den Rest nicht auf */ }
      }
    }
  } catch { /* der Ordner muss nicht existieren */ }

  epicListe = geladen;
  epicBis = Date.now() + 10 * 60_000;
  return geladen;
}

/**
 * Die Spieltage, die Epic kennt und die Szene-Quelle (noch) nicht -
 * aufbereitet fuer die Turnieruebersicht.
 *
 * Der Betreiber hatte zu Recht beanstandet, dass ein Cup, der gerade zu
 * Ende war, in der Statistik nicht auftauchte. Der Grund: die Uebersicht
 * las ausschliesslich das Archiv aus der Szene-Quelle, und die
 * veroeffentlicht erst ein bis zwei Tage spaeter. Epic dagegen fuehrt das
 * Fenster sofort.
 *
 * Diese Zeilen tragen deshalb "nurEpic". Was fehlt, fehlt sichtbar: Schaden,
 * Material und Bauteile kennt Epic nicht, und eine Kachel, die das
 * verschweigt, waere schlimmer als eine, die es dazuschreibt.
 */
export async function epicTurniere(filter: Filter = {}): Promise<Array<{
  region: string; season: string; datei: string; windowId: string;
  name: string; spieler: number; matches: number; datum?: number;
  nurEpic: true; istFinale: boolean; eventId: string;
}>> {
  const imArchiv = new Set((await liesVerzeichnis()).map((e) => e.windowId));
  const raus = [];
  for (const tag of await liesEpicSpieltage()) {
    if (imArchiv.has(tag.windowId)) continue;
    if (filter.saison && tag.season !== filter.saison) continue;
    if (filter.saisons?.length && !filter.saisons.includes(tag.season)) continue;
    if (filter.region && tag.region !== filter.region) continue;
    raus.push({
      region: tag.region,
      season: tag.season,
      // Es gibt keine Datei in der Szene-Ablage - der Fenstername ist der
      // Schluessel, unter dem die Oberflaeche die Kachel wiederfindet.
      datei: `${tag.windowId}.epic`,
      windowId: tag.windowId,
      eventId: tag.eventId,
      name: tag.titel,
      // Wie viele Konten in diesem Fenster standen. Teams mal Mitglieder -
      // Epic zaehlt Teams, die Uebersicht zeigt Teilnehmer.
      spieler: tag.teams.reduce((n, x) => n + x.spieler.length, 0),
      matches: tag.teams.reduce((n, x) => Math.max(n, x.matches), 0),
      datum: tag.datum ?? undefined,
      nurEpic: true as const,
      istFinale: tag.istFinale,
    });
  }
  return raus;
}

/** Eine Zeile fuer die Turnierliste - ohne Einzelwerte, mit klarer Herkunft. */
/*
 * Der Spieler-Kreis (scripts/spieler-kreis.mjs): wer regelmaessig gut platziert ist, aber nicht im Archiv der Szene steht, hat keine Akte - seine Spieltage
 * liegen je ersten zwei Zeichen der Konto-Id in einer Datei. Fuenf Minuten gemerkt, hoechstens zwanzig Dateien.
 */
const kreisMerker = new Map<string, { bis: number; wert: Promise<Record<string, EpicZeile[]>> }>();
async function kreisZeilen(epicId: string): Promise<EpicZeile[] | null> {
  const k = epicId.slice(0, 2).toLowerCase();
  const jetzt = Date.now();
  let da = kreisMerker.get(k);
  if (!da || da.bis <= jetzt) {
    da = { bis: jetzt + 5 * 60_000, wert: liesJson<Record<string, EpicZeile[]>>(`spieler-kreis/${k}.json`, {}).catch(() => ({})) };
    kreisMerker.set(k, da);
    while (kreisMerker.size > 20) kreisMerker.delete(kreisMerker.keys().next().value as string);
  }
  // Im alten Archiv steht als Titel nur die Kennung des Fensters.
  return (await da.wert)[epicId]?.map((z) => (z.titel && z.titel !== z.windowId ? z
    : { ...z, titel: [cupNameAusKennung(z.windowId), rundenName(z.windowId, false)].filter(Boolean).join(' · ') || z.windowId })) ?? null;
}

export interface EpicZeile {
  event: string; windowId: string; region: string; season: string;
  titel: string; datum: number | null;
  platz: number; punkte: number; matches: number;
  mitspieler: string[];
  /** Immer true - die Anzeige erkennt daran, dass Werte fehlen muessen. */
  nurEpic: true;
  /** Preisgeld aus der Verdienst-Akte (alte Spieltage) - je Person. */
  verdienstArchiv?: number;
  /**
   * Eigene Eliminierungen aus dem Replay, wenn eines ausgewertet ist.
   *
   * Epics Bestenliste zaehlt sie nur je Team; das eigene Replay zaehlt sie
   * je Konto. Wo also ein Replay vorliegt, muss die Zeile nicht leer
   * bleiben. Schaden, Material und Bauteile stehen im Replay nicht - die
   * bleiben leer, denn geraten wird nichts.
   *
   * An Solo-Spieltagen steht hier Epics Zahl (je Spieler genau, siehe soloElimsGelten), sonst das Replay je Spieler.
   */
  replayElims?: number;
  replayKnocks?: number;
  /** replayElims stammt aus Epics Solo-Bestenliste, nicht aus dem Replay. */
  elimsVonEpic?: true;
}

export async function epicVerlauf(
  epicId: string, filter: Filter = {},
): Promise<EpicZeile[]> {
  /*
   * Ohne Dateien auf der Platte aus der Akte - siehe dort.
   *
   * Und nur daraus: den ganzen Ordner epic-spieltage zu lesen, wenn eine
   * Akte fehlt, kostete bei Vercel vierhundert Abrufe und lief in die
   * Zeitgrenze (22.9.2026). Jedes Konto, das ein Profil im Werkzeug hat,
   * bekommt eine Akte (siehe bekannteKonten); fehlt sie trotzdem, ist es
   * ein Konto, zu dem das Werkzeug nichts fuehrt.
   */
  const passtKreis = (z: { season: string; region: string }) =>
    (!filter.saison || z.season === filter.saison)
    && (!filter.saisons?.length || filter.saisons.includes(z.season))
    && (!filter.region || z.region === filter.region);
  if (!(await akteLesen(epicId))) {
    const kreis = await kreisZeilen(epicId);
    if (kreis) return kreis.filter(passtKreis);
  }
  if (ohneDateien()) {
    const akte = await akteLesen(epicId);
    const passt = passtKreis;
    if (akte) return akte.epic.filter(passt);
    /*
     * Ohne Akte bleibt die Verdienst-Akte: sie fuehrt je Konto jeden
     * bezahlten Spieltag und ist eine einzige Datei. Damit steht im Profil
     * eines Kontos, das keine Akte hat, wenigstens jeder Spieltag mit
     * Preisgeld - statt einer leeren Seite oder einer Zeitgrenze.
     */
    const raus: EpicZeile[] = [];
    for (const [windowId, region, datum, platz, punkte, betrag, mitspieler] of await archivEintraege(epicId)) {
      const season = saisonVonFenster(windowId, datum);
      if (!passt({ season, region })) continue;
      raus.push({
        event: windowId, windowId, region, season,
        titel: [cupNameAusKennung(windowId), rundenName(windowId, false)].filter(Boolean).join(' · ') || windowId,
        datum: Date.parse(datum) || null,
        platz, punkte, matches: 0, mitspieler: mitspieler ?? [], nurEpic: true, verdienstArchiv: betrag,
      });
    }
    raus.sort((a, b) => (b.datum ?? 0) - (a.datum ?? 0));
    return raus;
  }

  // Was die Quelle inzwischen doch veroeffentlicht hat, gehoert nicht mehr
  // hierher - sonst stuende der Spieltag zweimal in der Liste, einmal mit
  // und einmal ohne Werte.
  const imArchiv = new Set((await liesVerzeichnis()).map((e) => e.windowId));

  const zeilen: EpicZeile[] = [];
  const epicTage = await liesEpicSpieltage();
  const kopien = kopierteFenster(epicTage);
  /** Solo-Elims aus Epics Bestenliste, je Fenster (siehe soloElimsGelten) - wie in aktenSchreiben. */
  const soloElims = new Map<string, number>();
  for (const tag of epicTage) {
    if (imArchiv.has(tag.windowId)) continue;
    if (filter.saison && tag.season !== filter.saison) continue;
    if (filter.saisons?.length && !filter.saisons.includes(tag.season)) continue;
    if (filter.region && tag.region !== filter.region) continue;

    const team = tag.teams.find((t) => t.spieler.includes(epicId));
    if (!team) continue;
    if (soloElimsGelten(tag, kopien)) soloElims.set(tag.windowId, team.teamElims);

    zeilen.push({
      event: tag.windowId, windowId: tag.windowId, region: tag.region,
      season: tag.season, titel: tag.titel, datum: tag.datum,
      platz: team.platz, punkte: team.punkte, matches: team.matches,
      mitspieler: team.spieler.filter((id) => id !== epicId),
      nurEpic: true,
    });
  }
  /*
   * Und dazu, was die eigenen Replays zaehlen.
   *
   * Erst hier, nachdem feststeht, welche Zeilen ueberhaupt bleiben - so
   * wird je Spieltag hoechstens eine Datei angefasst.
   */
  for (const z of zeilen) {
    const w = await replayWert(z.season, z.windowId, epicId);
    const solo = soloElims.get(z.windowId);
    if (typeof solo === 'number') {
      z.replayElims = solo;
      z.replayKnocks = w?.knocks ?? 0;
      z.elimsVonEpic = true;
      continue;
    }
    if (!w) continue;
    z.replayElims = w.elims;
    z.replayKnocks = w.knocks;
  }

  /*
   * Dazu die alten Spieltage aus der Verdienst-Akte - genau wie beim
   * Schreiben der Akten (aktenSchreiben). Ohne diesen Schritt zeigte das
   * Profil auf dem Betreiber-Rechner nur die Spieltage seit 2024, bei
   * Vercel (aus der Akte) aber alles seit 2019 - zwei verschiedene Summen
   * fuer denselben Spieler.
   */
  const da = new Set([...imArchiv, ...zeilen.map((z) => z.windowId)]);
  for (const [windowId, region, datum, platz, punkte, betrag, mitspieler] of await archivEintraege(epicId)) {
    if (da.has(windowId)) continue;
    if (filter.saison && saisonVonFenster(windowId, datum) !== filter.saison) continue;
    if (filter.saisons?.length && !filter.saisons.includes(saisonVonFenster(windowId, datum))) continue;
    if (filter.region && region !== filter.region) continue;
    zeilen.push({
      event: windowId, windowId, region, season: saisonVonFenster(windowId, datum),
      titel: [cupNameAusKennung(windowId), rundenName(windowId, false)].filter(Boolean).join(' · ') || windowId,
      datum: Date.parse(datum) || null,
      platz, punkte, matches: 0, mitspieler: mitspieler ?? [], nurEpic: true, verdienstArchiv: betrag,
    });
  }

  zeilen.sort((a, b) => (b.datum ?? 0) - (a.datum ?? 0));
  return zeilen;
}

/**
 * Die Werte der Szene-Quelle fuer einzelne Spieltage, je Spieler summiert.
 *
 * Fuer die Spieler-Stats einer Cup-Seite, wenn es keine Replays gibt - bei
 * einem LAN wie den Globals spielen die Profis nicht auf ihren Konten, und
 * Replays gibt es von dort nicht. Die Szene-Quelle fuehrt die Werte trotzdem,
 * unter den echten Konten (siehe lib/lanKonten).
 */
export async function szeneFenster(windowIds: string[]): Promise<{ matches: number; spieler: RohSpieler[]; aktualisiert: string | null } | null> {
  const verz = await liesVerzeichnis();
  const summe = new Map<string, RohSpieler>();
  let matches = 0; let gefunden = 0;
  // Wann die Quelle die Werte zuletzt erzeugt hat ("generatedAt" je Datei) -
  // das "zuletzt aktualisiert" der Spieler-Stats.
  let aktualisiert: string | null = null;
  for (const w of windowIds) {
    const e = verz.find((x) => x.windowId === w);
    if (!e) continue;
    const d = await liesDatei(e);
    if (!d) continue;
    gefunden += 1; matches += d.matches ?? 0;
    const erzeugt = (d as unknown as { generatedAt?: string }).generatedAt;
    if (erzeugt && Number.isFinite(Date.parse(erzeugt))
      && (!aktualisiert || Date.parse(erzeugt) > Date.parse(aktualisiert))) aktualisiert = erzeugt;
    for (const p of d.players) {
      const da = summe.get(p.epicId);
      if (!da) { summe.set(p.epicId, { ...p }); continue; }
      const ziel = da as unknown as Record<string, unknown>;
      for (const [k, v] of Object.entries(p)) {
        if (typeof v === 'number' && typeof ziel[k] === 'number') ziel[k] = (ziel[k] as number) + v;
      }
      da.username = p.username;
    }
  }
  return gefunden ? { matches, spieler: [...summe.values()], aktualisiert } : null;
}

/** Epics Aufstellung eines Spieltags (Teams, Punkte, Platz) - oder null. */
export async function epicTag(windowId: string): Promise<EpicSpieltag | null> {
  if (epicListe && Date.now() < epicBis) return epicListe.find((t) => t.windowId === windowId) ?? null;
  // Die eine Datei lesen statt aller (siehe liesEpicSpieltage): sie liegt als
  // <windowId>.json im Ordner ihrer Saison - die aus der Kennung zuerst,
  // sonst die neueste zuerst (die Globals heissen "MannekenPis_Day1").
  const ausKennung = /^(S\d+)_/i.exec(windowId)?.[1]?.toUpperCase();
  const ordner = await fs.readdir(EPIC_ABLAGE).catch(() => [] as string[]);
  const reihe = [...new Set([ausKennung, ...[...ordner].sort().reverse()].filter((x): x is string => !!x))];
  for (const saison of reihe) {
    try {
      return JSON.parse(await fs.readFile(path.join(EPIC_ABLAGE, saison, `${windowId}.json`), 'utf8')) as EpicSpieltag;
    } catch { /* nicht in dieser Saison */ }
  }
  return null;
}

/** Schaden und Clutch eines Spieltags aus data/clutch/<windowId>.json (leer, wenn nicht gelesen). */
async function vollWerte(windowId: string) {
  try {
    return JSON.parse(await fs.readFile(path.join(DATEN_ORT, 'clutch', `${windowId}.json`), 'utf8')) as {
      schaden?: Record<string, { dmg: number; erlitten: number; treffer: number; krit: number }>; summe?: Record<string, number>;
      /** Je Match: Konto -> Punkte. Wer darin steht, hatte in diesem Match Clutch-Punkte. */
      matches?: Array<{ spieler?: Record<string, number> }>;
      /** Sekunden allein im Team (seit 1.10.2026; aeltere Tage haben sie noch nicht). */
      solo?: Record<string, number>;
    };
  } catch { return {}; }
}

export interface ClutchZeile { epicId: string; punkte: number; spiele: number; solo: number | null }

/**
 * Solo Clutch Points der ganzen Saison, je Spieler.
 *
 * Der Betreiber (1.10.2026): unter den Saisonwerten der Startseite soll eine
 * Tabelle stehen wie auf einer Vergleichsseite - Rang, Spieler, Region, Punkte,
 * Solo-Zeit - und ein "Details" mit allen Spielern der Saison.
 *
 * Summiert werden die Spieltage, die aus den Replays gerechnet sind
 * (data/clutch/<windowId>.json, Ablauf "Clutch rechnen") - gezaehlt wie
 * bei der Kachel "Meiste Solo Clutch Points": Turnierkonten eines LANs
 * zaehlen fuer das echte Konto. Die Solo-Zeit steht nur dann in der
 * Antwort, wenn jeder dieser Tage sie fuehrt; sonst waere sie fuer manche
 * Spieler eine halbe Summe, die wie eine ganze aussieht.
 */
/*
 * Im Vorrechnen des Stundenlaufs je Saison zehn Minuten gemerkt (16.11.2026): Teil 1 fragt die Clutch-Summe von S43 viermal binnen
 * acht Minuten an (Startansicht ohne und mit Saison, je mit und ohne "clutch=alle"), und jedes Mal wurden alle Clutch-Dateien der
 * Saison neu gelesen - gemessen 2,8 GB je Durchgang (Messlauf 43869136304). Die Dateien aendern sich waehrend des Vorrechnens nicht.
 * Auf der Seite bleibt es wie bisher (kein Merker).
 */
const clutchMerker = new Map<string, { bis: number; wert: ReturnType<typeof clutchDerSaisonRechnen> }>();

export async function clutchDerSaison(saison: string, verzeichnis: ArchivEintrag[]) {
  if (process.env.COMPHUB_VORRECHNEN !== '1' || ohneDateien()) return clutchDerSaisonRechnen(saison, verzeichnis);
  const jetzt = Date.now();
  const da = clutchMerker.get(saison);
  if (da && da.bis > jetzt) return da.wert;
  const wert = clutchDerSaisonRechnen(saison, verzeichnis);
  clutchMerker.set(saison, { bis: jetzt + 10 * 60_000, wert });
  wert.catch(() => clutchMerker.delete(saison));
  return wert;
}

async function clutchDerSaisonRechnen(saison: string, verzeichnis: ArchivEintrag[]) {
  const fenster = new Set<string>();
  for (const e of verzeichnis) if (e.season === saison) fenster.add(e.windowId);
  try { for (const t of await liesEpicSpieltage()) if (t.season === saison) fenster.add(t.windowId); } catch { /* nur die vom Archiv */ }

  await lanUmkehr();
  const echtes = (id: string) => lanUmkehrMerker?.vorwaerts.get(id) ?? id;
  const je = new Map<string, { punkte: number; spiele: number; solo: number }>();
  let tage = 0; let mitSolo = 0;
  for (const w of fenster) {
    const c = await vollWerte(w);
    if (!c.summe || !Object.keys(c.summe).length) continue;
    tage += 1;
    if (c.solo) mitSolo += 1;
    for (const [id, pkt] of Object.entries(c.summe)) {
      const e = echtes(id);
      const z = je.get(e) ?? { punkte: 0, spiele: 0, solo: 0 };
      z.punkte += pkt;
      z.solo += c.solo?.[id] ?? 0;
      je.set(e, z);
    }
    for (const m of c.matches ?? []) {
      for (const [id, pkt] of Object.entries(m.spieler ?? {})) {
        if (pkt > 0) { const z = je.get(echtes(id)); if (z) z.spiele += 1; }
      }
    }
  }
  const soloDa = tage > 0 && mitSolo === tage;
  const zeilen: ClutchZeile[] = [...je.entries()]
    .filter(([, z]) => z.punkte > 0)
    .map(([epicId, z]) => ({ epicId, punkte: z.punkte, spiele: z.spiele, solo: soloDa ? z.solo : null }))
    .sort((a, b) => b.punkte - a.punkte);
  return { zeilen, spieltage: tage, soloDa };
}

/** Dieselbe Rechnung fuer die Saison, die die Startseite zeigt (die juengste, wenn keine genannt ist). */
export async function clutchFuerSaison(saison?: string) {
  const alle = await liesVerzeichnis();
  const gefiltert = saison ? alle.filter((e) => e.season === saison) : alle;
  const dieSaison = [...gefiltert].sort((a, b) => (b.datum ?? 0) - (a.datum ?? 0))[0]?.season ?? saison ?? '';
  return { saison: dieSaison, ...(await clutchDerSaison(dieSaison, alle)) };
}

/** Echtes Konto -> seine Turnierkonten an LANs (lib/lanKonten, umgedreht). */
let lanUmkehrMerker: { bis: number; wert: Map<string, string[]>; vorwaerts: Map<string, string> } | null = null;
async function lanUmkehr(): Promise<Map<string, string[]>> {
  if (lanUmkehrMerker && Date.now() < lanUmkehrMerker.bis) return lanUmkehrMerker.wert;
  const lan = await liesJson<Record<string, { echt: string }>>('lan-konten.json', {}).catch(() => ({} as Record<string, { echt: string }>));
  const wert = new Map<string, string[]>();
  const vorwaerts = new Map<string, string>();
  for (const [lanId, z] of Object.entries(lan)) {
    if (!z?.echt) continue;
    if (!wert.has(z.echt)) wert.set(z.echt, []);
    wert.get(z.echt)!.push(lanId);
    vorwaerts.set(lanId, z.echt);
  }
  lanUmkehrMerker = { bis: Date.now() + 10 * 60_000, wert, vorwaerts };
  return wert;
}

/**
 * Der Platz eines Kontos an einem Spieltag - auch an einem LAN.
 *
 * Dort fuehrt Epics Bestenliste das Turnierkonto ("[FNCSGC26] BIG Vico"),
 * die Szene-Quelle das echte Konto. Gesucht wird deshalb auch unter den
 * Turnierkonten des Spielers, und die Mitspieler kommen als echte Konten
 * zurueck. Der Betreiber (29.9.2026) zu den Zeilen der Globals-Tage ohne
 * Platz, Punkte und Mitspieler: "Du kannst es nicht einfach leer lassen."
 * Vorher tat das nur verlauf() mit Dateien - die Akte, aus der das Profil
 * auf dem Server liest, schrieb die LAN-Tage ohne Platz.
 */
async function platzMitLan(karte: Map<string, Platzierung> | null, epicId: string): Promise<Platzierung | null> {
  if (!karte) return null;
  let platz = karte.get(epicId) ?? null;
  if (!platz) {
    for (const lanId of (await lanUmkehr()).get(epicId) ?? []) {
      const x = karte.get(lanId);
      if (x) { platz = x; break; }
    }
  }
  if (!platz) return null;
  const echt = lanUmkehrMerker?.vorwaerts;
  return echt?.size ? { ...platz, mitspieler: platz.mitspieler.map((id) => echt.get(id) ?? id) } : platz;
}
