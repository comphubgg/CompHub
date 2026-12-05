import { NextResponse } from 'next/server';
import { istKennungName } from '@/lib/kennungName';
import { ohneDateien } from '@/lib/antwortSpeicher';
import { verdienst, lanEintraege } from '@/lib/preisgeld';
import { fertigeAntwort, abgelegteAntwort, AblageNichtErreichbar, CDN_FRIST, CLUTCH_HOECHSTENS } from '@/lib/antwortSpeicher';
import fs from '@/lib/ablageFs';
import path from 'path';
import {
  auswahl, bildFuer, gesamtSummen, heimatRegionen, liesVerzeichnis, SAISON_NAMEN,
  saisonName, saisonKurz, startseite, summen, tagesbeste, verlauf, epicVerlauf,
  istGrossesTurnier, istFinaleTag, aktenSchreiben, jahresListen, verdienstPostenAlle, lanErgebnisse, type SpielerSumme,
  JAHR_SAISONS, summeAusVerlauf,
  clutchFuerSaison,
} from '@/lib/szeneStats';
import { DATEN_ORT } from '@/lib/datenOrt';
import { ARCHIV_MINDEST_MATCHES } from '@/lib/archivRegel';
import { getToken, loeseNamenAuf } from '@/lib/epicCups';
import { zwischenspeichern } from '@/lib/zwischenspeicher';
import { liesJson } from '@/lib/ablage';
import { landQuellen } from '@/lib/landQuellen';
import { landPasst } from '@/lib/spielerFlagge.mjs';
import { liesClutch } from '@/lib/clutchLive';
import { fncsTafel, andereErfolge, fncsFinalTag, fncsSoloFinalTag, mitLeerzeichen, type ProfilZeile } from '@/lib/profilTafeln';
import { spielerbildKlein, spielerbildGross, standAnhaengen, spielerbilderFrei, fotosImJsonSperren } from '@/lib/spielerbildKlein';
import { fotosImTextEinsetzen } from '@/lib/aktuelleFotos';
import { epicNamen } from '@/lib/epicNamenVorrat';

/**
 * Das Namensverzeichnis - Konto-Id auf die Namen, unter denen jemand
 * schon angetreten ist.
 *
 * Es stand in dieser Kette bisher nicht drin, obwohl es die groesste
 * Sammlung im Werkzeug ist. Ein Mitspieler, den die Szene-Quelle nicht
 * fuehrt, erschien deshalb als "0C54DF68" - die ersten acht Zeichen seiner
 * Konto-Id.
 */
async function liesNamensverzeichnis(): Promise<Map<string, string>> {
  const karte = new Map<string, string>();
  try {
    const roh = JSON.parse(await fs.readFile(
      path.join(DATEN_ORT, 'spieler-namen.json'), 'utf8')) as
      Record<string, { haupt?: string; namen?: string[] }>;
    for (const [id, e] of Object.entries(roh)) {
      const n = e.haupt || e.namen?.[0];
      if (n) karte.set(id, n);
    }
  } catch { /* noch kein Verzeichnis */ }
  return karte;
}

// Die Einzelwerte aus dem eigenen Archiv, zusammengerechnet.
//
//   GET                             -> was im Archiv liegt (Saisons, Regionen)
//   GET ?saison=S41&region=EU       -> alle Spieler dieser Auswahl, summiert
//   GET ?event=Escargo_Day1         -> nur dieser eine Spieltag
//   GET ?spieler=<epicId>           -> dazu der Verlauf Spieltag fuer Spieltag
//
// Gerechnet wird ueber die Epic-Konto-ID. Die Quelle wird in der Antwort
// benannt, damit sie in der Oberflaeche stehen kann - sie gehoert nicht uns.

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
/*
 * Diese Auskunft rechnet ueber alle Spieltage und braucht dafuer Zeit.
 *
 * Auf einem eigenen Server faellt das nicht auf. Bei Vercel endet eine
 * Funktion nach zehn Sekunden, wenn nichts anderes dasteht - und dann kommt
 * beim Besucher "An error occurred with your deployment" an statt der
 * Startseitenzahlen. Sechzig Sekunden sind die Obergrenze des kostenlosen
 * Tarifs; gebraucht werden sie nur beim ersten Aufruf, danach antwortet der
 * Zwischenspeicher.
 */
export const maxDuration = 60;

/** Woher die Zahlen kommen - steht in jeder Antwort. Nur unsere eigenen Quellen. */
const QUELLE = 'Epic Games tournament data, CompHub replay analysis, CompHub player database';

/**
 * Die eigenen Spielerprofile dazunehmen.
 *
 * Die Quelle fuehrt den Namen, unter dem jemand an dem Tag angetreten ist -
 * und Pros wechseln den staendig: derselbe Spieler heisst in einer Saison
 * "AURA shxrk", "aurora fv" und "shxrk". Wo ein gepflegtes Profil zu diesem
 * Konto vorliegt, gilt dessen Anzeigename und dessen Flagge; sonst der zuletzt
 * gesehene Turniername und keine Flagge.
 *
 * Nachgeschlagen wird ueber die Konto-ID, nie ueber den Namen - ein
 * Nachahmer traegt sonst die Flagge des Profis.
 */
interface Profil { id?: string; name: string; land?: string; x?: string; anzeige?: string }

let profile: Map<string, Profil> | null = null;
let profileStand = -1;

/*
 * Name und Land je Konto, wo kein Profil gepflegt ist (17.11.2026: nur noch unsere eigenen Quellen): Epics Anzeigename (epic-namen.json)
 * und die Flagge, die der Spieler in Fortnite gewaehlt hat (Epics playerFlagTokens, lib/landQuellen "spiel") - ein gepflegtes Profil geht
 * an jeder Stelle vor (pr?.land || sz?.land). Passt die Flagge nicht zur Heimatregion des Kontos (BR bei einem reinen EU-Spieler), bleibt sie weg.
 */
let szeneSpieler: Map<string, { name: string; land: string; landQuelle?: 'spiel' }> | null = null;
let szeneBis = 0;

async function liesSzeneSpieler() {
  if (szeneSpieler && Date.now() < szeneBis) return szeneSpieler;
  const karte = new Map<string, { name: string; land: string; landQuelle?: 'spiel' }>();
  try {
    const roh = await epicNamen();
    for (const [id, name] of Object.entries(roh)) {
      if (!name || istKennungName(name, id)) continue;
      karte.set(id.toLowerCase(), { name, land: '' });
    }
  } catch { /* ohne Epic-Namen */ }
  try {
    const [q, heimat] = await Promise.all([landQuellen(), heimatRegionen().catch(() => new Map<string, string>())]);
    for (const [id, land] of Object.entries(q.spiel)) {
      // Nur echte Laenderkuerzel (England & Co. als GB) - die Flaggen der Seite kennen nur zwei Buchstaben.
      const code = /^(en|sco|wal|nir)$/.test(land) ? 'GB' : land.toUpperCase();
      if (!/^[A-Z]{2}$/.test(code) || !landPasst(code, heimat.get(id) ?? '')) continue;
      const da = karte.get(id);
      if (da?.land) continue;
      karte.set(id, { name: da?.name ?? '', land: code, landQuelle: 'spiel' });
    }
  } catch { /* ohne Spiel-Flaggen */ }
  szeneSpieler = karte;
  szeneBis = Date.now() + 5 * 60_000;
  return karte;
}

/**
 * Die Spielerbilder.
 *
 * Die Fotos liegen unter public/spielerbilder (oder als Upload im Objektspeicher);
 * zugeordnet wird ueber die Konto-Id, nicht ueber den Dateinamen. Seit dem
 * 17.11.2026 nur freie Fotos (lib/fotoSperre.mjs) - sonst der Platzhalter.
 */
/**
 * Wann eine Datei zuletzt geaendert wurde.
 *
 * Die gemerkten Karten hingen frueher an einer Uhr: eine Minute lang wurde
 * der alte Stand ausgeliefert. Wer als Admin einen Namen aendert, sieht
 * dann "gespeichert", geht zurueck und findet den alten Namen wieder - der
 * Eindruck, es sei nichts passiert.
 *
 * Jetzt haengt der Merker an der Aenderungszeit der Datei. Solange sich
 * nichts aendert, wird nicht neu gelesen; sobald etwas geschrieben wird,
 * greift es sofort.
 */
async function geaendert(datei: string): Promise<number> {
  try {
    return (await fs.stat(datei)).mtimeMs;
  } catch {
    return 0;
  }
}

const BILDER_DATEI = path.join(DATEN_ORT, 'spielerbilder.json');
let bilder: Map<string, { pfad: string; gross: string; echt: boolean }> | null = null;
let bilderStand = -1;

async function liesBilder() {
  const stand = await geaendert(BILDER_DATEI);
  if (bilder && bilderStand === stand) return bilder;
  const karte = new Map<string, { pfad: string; gross: string; echt: boolean }>();
  try {
    // Ohne die gesperrten alten Fotos (17.11.2026, lib/fotoSperre.mjs).
    const roh = spielerbilderFrei(JSON.parse(await fs.readFile(
      path.join(DATEN_ORT, 'spielerbilder.json'), 'utf8')) as
      Array<{ datei: string; epicId: string; echtesFoto?: boolean }>);
    /*
     * Nur echte Fotos werden ausgeliefert.
     *
     * 121 Eintraege zeigen auf ein und dieselbe Datei: eine graue Silhouette,
     * die aus der Szene-Quelle stammt und ueber jeden gelegt wurde, zu dem
     * dort kein Bild lag. Das ergab im Werkzeug zwei verschiedene Leerbilder
     * nebeneinander - bei diesen 121 die Silhouette, bei allen uebrigen das
     * Fragezeichen, das die Oberflaeche selbst zeichnet. Zwei Anblicke fuer
     * denselben Sachverhalt: "zu diesem Spieler haben wir kein Foto".
     *
     * Deshalb bleibt die Silhouette hier liegen. Wer kein wirkliches Foto
     * hat, bekommt gar keins - und damit ueberall dasselbe Fragezeichen.
     * Kodiert wird der Dateiname, damit auch Sonderzeichen durchkommen.
     */
    for (const e of roh) {
      if (!e.epicId || !e.echtesFoto) continue;
      karte.set(e.epicId, {
        // Listen und Karten bekommen die kleine Fassung; das Profil nimmt das Original (gross).
        pfad: spielerbildKlein(e.datei),
        gross: spielerbildGross(e.datei),
        echt: true,
      });
    }
  } catch { /* noch keine angelegt */ }
  bilder = karte;
  bilderStand = stand;
  return karte;
}

const PROFIL_DATEI = path.join(DATEN_ORT, 'spieler-profile.json');
async function liesProfile(): Promise<Map<string, Profil>> {
  const stand = await geaendert(PROFIL_DATEI);
  if (profile && profileStand === stand) return profile;
  const karte = new Map<string, Profil>();
  try {
    const roh = JSON.parse(await fs.readFile(
      path.join(DATEN_ORT, 'spieler-profile.json'), 'utf8')) as Record<string, Profil>;
    for (const [schluessel, pr] of Object.entries(roh)) {
      const id = pr.id || (/^[0-9a-f]{32}$/i.test(schluessel) ? schluessel : '');
      if (id) karte.set(id, pr);
    }
  } catch { /* noch keine Profile gepflegt */ }
  profile = karte;
  profileStand = stand;
  return karte;
}

/*
 * Gerechnet wird hoechstens einmal je Stunde, nicht je Besucher.
 *
 * Diese Auskunft geht ueber neunhundert Spieltage. Auf einem eigenen Server
 * faellt das kaum auf; bei Vercel faengt jede Anfrage von vorn an, und die
 * Startseite brauchte eine Minute dreiundfuenfzig. Der Betreiber dazu: "Es
 * geht viel zu lange, viel, viel, viel zu lange."
 *
 * Schneller lesen waere die falsche Antwort gewesen. Richtig ist, nicht bei
 * jedem Aufruf zu rechnen: die Zahlen aendern sich, wenn neue Spieltage
 * dazukommen - also stuendlich. Das Ergebnis liegt deshalb fertig in der
 * Ablage; siehe lib/antwortSpeicher.ts, dort steht auch, warum eine zu alte
 * Antwort trotzdem sofort ausgeliefert und nur im Hintergrund erneuert wird.
 *
 * Der Schluessel ist die vollstaendige Abfrage, nach Namen sortiert - zwei
 * Aufrufe mit denselben Angaben in anderer Reihenfolge sind dieselbe Frage.
 */
/*
 * Der Vorrat, in dem gesucht wird.
 *
 * Die Suche in der Kopfzeile ging bisher bei jedem Tastendruck ueber das
 * ganze Archiv: gesamtSummen() rechnet jeden Spieler ueber jeden Spieltag
 * zusammen. Auf der Platte war das traege, bei Vercel unbrauchbar - gemessen
 * zweiundvierzig bis sechzig Sekunden, und jede zweite Anfrage endete im
 * Zeitfehler. Der Betreiber: "ich kann in Tournaments keinen Spieler suchen."
 *
 * Gesucht wird jetzt in einem fertigen Vorrat. Er entsteht einmal je Stunde
 * mit allen anderen Antworten, und die Suche filtert ihn nur noch - das ist
 * eine Zeile lesen statt neunhundert Dateien rechnen.
 *
 * Aufgehoben wird er zusaetzlich im laufenden Vorgang: wer tippt, stellt
 * mehrere Anfragen hintereinander, und zwei Megabyte je Tastendruck neu zu
 * holen und auszupacken waere unnoetig.
 */
interface SuchEintrag {
  epicId: string;
  name: string;
  namen: string[];
  anzeige: string;
  gepflegt: boolean;
  land: string | null;
  x: string | null;
  bild: string | null;
  echtesFoto: boolean;
  heimat: string;
  matches: number;
  [k: string]: unknown;
}

let suchVorrat: { stand: SuchEintrag[]; bis: number } | null = null;

/**
 * Namen vergleichbar machen: Fortnite-Namen tragen oft Doppelgaenger-Zeichen ("flickzy 10ǃ" mit ǃ statt !, "GоdL" mit kyrillischem о). Beim Suchen
 * zaehlen sie wie die normalen Buchstaben (Betreiber, 29.10.2026: "flickzy 10!" fand nichts).
 */
const DOPPEL: Record<string, string> = { 'ǃ': '!', 'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'х': 'x', 'у': 'y', 'і': 'i', 'ј': 'j', 'ѕ': 's', 'к': 'k', 'м': 'm', 'т': 't', 'в': 'b', 'н': 'h' };
function vergleichbar(s: string): string {
  return (s ?? '').normalize('NFKC').toLowerCase().replace(/[ǃаеорсхуіјѕкмтвн]/g, (c) => DOPPEL[c] ?? c);
}

/** Die aktuellen Epic-Namen (epic-namen.json, einmal am Tag fuer alle Pros erneuert) - zehn Minuten im Vorgang. */
let namenVorrat: { stand: Record<string, string>; bis: number } | null = null;
async function aktuelleNamen(): Promise<Record<string, string>> {
  if (namenVorrat && Date.now() < namenVorrat.bis) return namenVorrat.stand;
  const stand = await epicNamen();
  namenVorrat = { stand, bis: Date.now() + 10 * 60_000 };
  return stand;
}

/** Die Konten des Spieler-Kreises mit Namen und Region - zehn Minuten im Vorgang. */
type KreisKonto = { epicId: string; name: string; region: string; matches: number; cups: number };
let kreisVorrat: { stand: Map<string, KreisKonto>; bis: number } | null = null;
async function kreisKarte(): Promise<Map<string, KreisKonto>> {
  if (kreisVorrat && Date.now() < kreisVorrat.bis) return kreisVorrat.stand;
  const liste = await liesJson<KreisKonto[]>('spieler-kreis/_index.json', []).catch(() => []);
  const stand = new Map(liste.map((k) => [k.epicId, k]));
  kreisVorrat = { stand, bis: Date.now() + 10 * 60_000 };
  return stand;
}

async function holeSuchIndex(): Promise<SuchEintrag[]> {
  if (suchVorrat && Date.now() < suchVorrat.bis) return suchVorrat.stand;

  const stand = await fertigeAntwort('szene|suchindex', async () => {
    // Gleichzeitig statt nacheinander - nach einem Neustart wartete jede Datei auf die vorige.
    const [gepflegt, szene, bildZu, heimat] = await Promise.all([liesProfile(), liesSzeneSpieler(), liesBilder(), heimatRegionen()]);
    return (await gesamtSummen()).map((x) => {
      const pr = gepflegt.get(x.epicId);
      const sz = szene.get(x.epicId);
      return {
        ...x,
        anzeige: pr?.anzeige || pr?.name || sz?.name || x.name,
        gepflegt: Boolean(pr?.anzeige || pr?.name),
        land: pr?.land || sz?.land || null,
        x: pr?.x ?? null,
        bild: bildZu.get(x.epicId)?.pfad ?? null,
        echtesFoto: bildZu.get(x.epicId)?.echt ?? false,
        heimat: heimat.get(x.epicId) ?? '',
      };
    }) as SuchEintrag[];
  });

  /*
   * Der Spieler-Kreis (scripts/spieler-kreis.mjs) haengt hinter dem Archiv. Nicht in der aufgehobenen Antwort: die rechnet nur der stuendliche Lauf neu, und die neuen
   * Profile fehlten deshalb in der Suche - ihr Link blieb auf "Profil wird geladen" stehen (5.11.2026).
   */
  const imArchiv = new Set(stand.map((x) => x.epicId));
  const ausKreis = [...(await kreisKarte()).values()].filter((k) => k.name && !imArchiv.has(k.epicId)).map((k) => ({
    epicId: k.epicId, name: k.name, namen: [k.name], matches: k.matches, events: k.cups, anzeige: k.name, gepflegt: false, land: null, x: null,
    bild: null, echtesFoto: false, heimat: k.region, regionen: [k.region], elims: 0, damage: 0,
  })) as unknown as SuchEintrag[];
  const mitKreis = [...stand, ...ausKreis];

  // Fuenf Minuten im Vorgang - laenger lohnt nicht, kuerzer hilft nicht.
  suchVorrat = { stand: mitKreis, bis: Date.now() + 5 * 60_000 };
  return mitKreis;
}

/*
 * Quoten-Listen (Schadensquote, Genauigkeit, je Match) mit derselben Mindestzahl an Matches wie die Startseite (lib/szeneStats:
 * die Haelfte der meisten Matches, hoechstens 20, mindestens 3). Vorher stand in der Spielerliste unter "Beste Schadensquote" ein
 * Spieler mit 16 Matches vorn, waehrend die Startseite fuer dieselbe Saison einen anderen Ersten zeigte. Wer zu wenige Matches hat,
 * faellt nicht heraus (die Liste bleibt vollstaendig), sondern steht hinter allen, die die Grenze erreichen.
 */
const QUOTEN_FELDER = new Set(['quote', 'genauigkeit', 'elimsProMatch', 'damageProMatch']);
function mindestFuer(zeilen: Array<Record<string, unknown>>, feld: string): number | null {
  if (!QUOTEN_FELDER.has(feld)) return null;
  const hoechste = zeilen.reduce((m, z) => Math.max(m, Number(z.matches) || 0), 0);
  return Math.max(3, Math.min(20, Math.round(hoechste / 2)));
}

/*
 * Eine Spielerliste, die nicht vorgerechnet liegt, aus einer vorgerechneten ableiten.
 *
 * Der Betreiber (11.10.2026): "Players" in der Statistik laedt endlos. Auf dem Server ohne Dateien
 * (Netlify) gibt es fuer jede Saison und Region nur die Liste nach Eliminierungen; jede andere
 * Sortierung ("Damage", "Quote" ...) und jede Suche im Feld lag nirgends vor und kam als 503 zurueck -
 * die Seite wartete auf eine Antwort, die nie kam. Die Zeilen der vorgerechneten Liste tragen schon
 * alle Kennzahlen, also wird hier nur neu sortiert, gefiltert und gekuerzt. Der Preis: es zaehlen die
 * 500 (ohne Region 300) Spieler mit den meisten Eliminierungen - wer weiter hinten steht, taucht
 * bei einer anderen Sortierung nicht auf.
 */
const LISTEN_SORTEN = ['elims', 'damage', 'matches', 'headshots', 'hits', 'assists',
  'quote', 'genauigkeit', 'mats', 'builds', 'timeAlive', 'elimsProMatch', 'damageProMatch', 'events'];

async function ausGrundliste(url: URL): Promise<Record<string, unknown> | null> {
  const p = url.searchParams;
  // Ein einzelner Spieltag oder eine Reihe ist keine Saisonliste: die Grundliste hat andere Zahlen.
  if (p.get('event') || p.get('events')) return null;
  const frei = (x: string | null) => (!x || x === 'alle' || x === 'all' ? '' : x);
  const saison = p.get('saison') ?? '';
  const region = frei(p.get('region'));
  const feldRoh = p.get('sort') ?? 'elims';
  const feld = LISTEN_SORTEN.includes(feldRoh) ? feldRoh : 'elims';
  const grenze = Math.min(2000, Math.max(1, parseInt(p.get('limit') ?? '200', 10) || 200));
  const suche = (p.get('q') ?? '').trim().toLowerCase();

  // Die Schluessel so, wie GET sie bildet: Angaben nach Namen sortiert.
  const schluessel = (limit: number) => 'szene|' + [
    ['limit', String(limit)], ...(region ? [['region', region]] : []),
    ...(saison ? [['saison', saison]] : []), ['sort', 'elims'],
  ].map(([k, v]) => `${k}=${v}`).join('|');

  type Zeile = Record<string, unknown> & { namen?: string[]; name?: string; anzeige?: string };
  type Liste = { success?: boolean; spieltage?: unknown; gesamt?: number; clutch?: boolean; spieler?: Zeile[] };
  let grund: Liste | null = null;
  for (const limit of [500, 300]) {
    try {
      const fertig = await abgelegteAntwort<Liste>(schluessel(limit));
      if (fertig?.spieler?.length) { grund = fertig; break; }
    } catch { /* naechster Versuch */ }
  }
  /*
   * Eine Season, fuer die es noch keine Liste je Region gibt: die Liste ohne Region nehmen und hier filtern (Betreiber, 7.11.2026: unter Players stand bei S43 "The numbers are not
   * reachable"). Der Stundenlauf legt die Regionen spaeter ab.
   */
  if (!grund?.spieler && region) {
    const ohneRegion = (limit: number) => 'szene|' + [['limit', String(limit)], ...(saison ? [['saison', saison]] : []), ['sort', 'elims']].map(([k, v]) => `${k}=${v}`).join('|');
    for (const limit of [500, 300]) {
      try {
        const fertig = await abgelegteAntwort<Liste>(ohneRegion(limit));
        if (fertig?.spieler?.length) {
          grund = { ...fertig, spieler: fertig.spieler.filter((z) => {
            const r = z.regionen as string[] | undefined;
            return Array.isArray(r) ? r.includes(region) : true;
          }) };
          break;
        }
      } catch { /* naechster Versuch */ }
    }
  }
  if (!grund?.spieler) return null;

  const enthaelt = (z: Zeile) => (z.namen ?? []).some((n) => n.toLowerCase().includes(suche))
    || String(z.anzeige ?? '').toLowerCase().includes(suche)
    || String(z.name ?? '').toLowerCase().includes(suche);
  const gefiltert = suche ? grund.spieler.filter(enthaelt) : grund.spieler;
  // Die Mindestzahl richtet sich nach der ganzen Grundliste, nicht nach den Suchtreffern.
  const mindestMatches = mindestFuer(grund.spieler, feld);
  const genug = (z: Zeile) => mindestMatches === null || (Number(z.matches) || 0) >= mindestMatches;
  const sortiert = [...gefiltert].sort((a, b) => Number(genug(b)) - Number(genug(a)) || Number(b[feld]) - Number(a[feld]));
  return {
    success: true,
    quelle: QUELLE,
    spieltage: grund.spieltage,
    // Ohne Suche zaehlt die ganze Gruppe; mit Suche nur, was in der Grundliste steht.
    gesamt: suche ? gefiltert.length : (grund.gesamt ?? gefiltert.length),
    sort: feld,
    mindestMatches,
    clutch: Boolean(grund.clutch),
    spieler: sortiert.slice(0, grenze),
    abgeleitet: true,
  };
}

/*
 * Wie "frisch" eine archivweite Antwort ist: der juengste gezaehlte Spieltag
 * und wie viele es sind. Daraus erkennt man einen Rueckschritt.
 *
 * Die Startansicht traegt die Spieltage als Liste ("grundlage.spieltage", je
 * mit "datum"); die Ranglisten je Saison/Region und die Jahresliste tragen nur
 * ihre Zahl ("spieltage"). Beide Formen lesen wir hier, der Rest ergibt kein
 * Signal (null) - dann wird wie bisher jede frische Antwort abgelegt.
 */
function datenSignal(wert: unknown): { tage: number; neuster: number } | null {
  const o = wert as Record<string, unknown> | null;
  if (!o || typeof o !== 'object') return null;
  const ausListe = (arr: unknown): { tage: number; neuster: number } | null => {
    if (!Array.isArray(arr)) return null;
    const daten = arr
      .map((x) => (x as { datum?: unknown })?.datum)
      .filter((d): d is number => typeof d === 'number');
    return { tage: arr.length, neuster: daten.length ? Math.max(...daten) : 0 };
  };
  const grund = (o.grundlage as { spieltage?: unknown } | undefined)?.spieltage;
  return ausListe(grund)
    ?? ausListe(o.spieltage)
    ?? (typeof o.spieltage === 'number' ? { tage: o.spieltage, neuster: 0 } : null);
}

/*
 * Darf eine frisch gerechnete Statistik-Antwort die abgelegte ersetzen?
 *
 * Die archivweiten Listen (Startansicht, Ranglisten je Saison und Region, das
 * Jahr) rechnet nur der stuendliche Lauf, und er legt das Ergebnis ohne
 * Rueckfrage ab. Faellt beim Lesen der neunhundert Spieltage einer aus, kommt
 * eine zu kurze Liste heraus - weniger Spieltage, ein aelterer juengster Tag -
 * und die ueberschrieb bisher den vollen Stand. Auf der Seite sprang "Stand"
 * dann auf ein altes Datum zurueck ("As of November 13"), obwohl frischere
 * Daten dalagen, und blieb dort, bis der naechste Lauf wieder vollstaendig las.
 *
 * Darum hier die Regel wie beim Cup-Katalog (katalogVerschlechtert): Ein
 * neuerer juengster Spieltag ist echter Fortschritt und gewinnt immer. Ein
 * aelterer juengster Tag - oder, bei gleichem Tag, weniger Spieltage - ist ein
 * Teilausfall: die neue Antwort wird einmal ausgeliefert, aber nicht abgelegt,
 * der volle Stand bleibt stehen. Fehlt ein Signal oder war der alte Stand leer,
 * wird wie bisher abgelegt.
 *
 * Ausnahme: eine neuere RECHEN_FASSUNG gewinnt immer (5.12.2026). Die Preisgeld-Korrektur vom 30.11. warf kopierte
 * Bestenlisten bewusst hinaus - die richtige Antwort hatte also WENIGER Spieltage und galt hier als Teilausfall. Fuer
 * 2026 kam sie erst live, als genug neue Cup-Tage dazukamen; die Listen fuer 2025 und "alle Zeit" (Startseite "Most
 * earnings all time") zeigten fuenf Tage spaeter noch die alten Summen und haetten sie fuer immer gezeigt - fuer ein
 * vergangenes Jahr kommt kein neuer Tag mehr. Wer eine Rechnung so aendert, dass Spieltage wegfallen, erhoeht die Zahl.
 */
const RECHEN_FASSUNG = 2;

function statistikVerschlechtert(neu: unknown, alt: unknown): boolean {
  const fassung = (x: unknown) => Number((x as { rechenFassung?: unknown } | null)?.rechenFassung) || 1;
  if (fassung(neu) > fassung(alt)) return false;
  const a = datenSignal(alt);
  const n = datenSignal(neu);
  if (!a || !n) return false;
  if (a.tage === 0 && a.neuster === 0) return false;
  if (n.neuster > a.neuster) return false;     // neuerer Tag: frisch, immer ablegen
  if (n.neuster < a.neuster) return true;       // aelterer juengster Tag: Rueckschritt
  return n.tage < a.tage;                        // gleicher Tag, weniger Spieltage: Teilausfall
}

async function holeRoh(request: Request) {
  const url = new URL(request.url);
  const ansicht = url.searchParams.get('ansicht') ?? '';

  /*
   * Der Vorrat selbst wird nur vorgerechnet, nie ausgeliefert - er ist zwei
   * Megabyte gross und fuer niemanden ausser der Suche von Nutzen. Die
   * stuendliche Aktion ruft ihn auf, damit er bereitliegt.
   */
  if (ansicht === 'suchindex') {
    const stand = await holeSuchIndex();
    return NextResponse.json({ success: true, eintraege: stand.length });
  }

  /*
   * Die Suche wird nicht aufgehoben.
   *
   * Sie ist billig - sie geht ueber das Verzeichnis, nicht ueber alle
   * Spieltage - und ihre Schluessel sind unbegrenzt: jeder getippte
   * Buchstabe waere eine eigene Zeile in der Ablage.
   */
  if (ansicht === 'suche') return berechne(request);
  // Das Schreiben der Akten ist eine Arbeit, keine Antwort - nie aufheben.
  if (ansicht === 'akten') return berechne(request);
  /*
   * Ein einzelner Spieltag wird auch nicht aufgehoben.
   *
   * Er ist billig - eine Datei - und die Ablage hat ihm geschadet: eine
   * leere Antwort aus einem Aussetzer blieb dort liegen, und auf der Seite
   * stand "keine Einzelwerte", obwohl die Datei da war. Frisch gerechnet
   * dauert er gut eine Sekunde.
   */
  if (url.searchParams.get('event')) return berechne(request);
  /*
   * Ebenso wenige Spieltage zusammen - die Tage einer LAN ("Beide Tage
   * zusammen" bei den Globals). Das sind zwei, drei Dateien. Vorher fiel die
   * Anfrage unter die Regel fuer archivweite Listen (sie traegt "sort"),
   * wurde nie vorgerechnet und kam als 503 zurueck; auf der Seite stand
   * "Zu diesem Spieltag liegen keine Einzelwerte vor" (Betreiber, 30.9.2026).
   */
  const mehrere = (url.searchParams.get('events') ?? '').split(',').filter(Boolean);
  /*
   * Bis zwoelf Spieltage: die Performance Cup hat in einer Saison acht, neun Tage. Bei mehr als sechs fiel die
   * Anfrage aus dieser Regel und wurde unten aus der Saisonliste der Region "abgeleitet" - mit den Zahlen aller
   * Spieltage der Region statt nur der Reihe (S42 EU: 20 Spieltage statt 8).
   */
  if (mehrere.length && mehrere.length <= 12) return berechne(request);

  /*
   * Die Antwort zu einem einzelnen Spieler wird wie jede andere abgelegt.
   *
   * Ein Versuch, sie beim Server ohne Dateien nur im Arbeitsspeicher zu
   * halten (um die Datenbank klein zu halten), machte jeden kalten Aufruf
   * zu einer Rechnung von zwanzig Sekunden - bei Vercel liegt jede der
   * vielen Dateien eine Netzrunde entfernt. Der Betreiber: "die Ladezeit
   * auf ein Profil von einem Pro ist viel zu lange." Also wieder die
   * fertige Antwort zuerst; dass die Ablage nicht unbegrenzt waechst,
   * erledigt der stuendliche Lauf (scripts/antworten-aufraeumen.mjs).
   */
  const startAnsicht = url.searchParams.get('ansicht') === 'start' && url.searchParams.get('clutch') !== 'alle';
  // Ein Profil mit "saison=alle" / "region=alle" rechnet exakt wie eines ohne den Zusatz (ohneFilter in berechne):
  // gleicher Schluessel, sonst traf es nie die vorgewaermte Antwort und rechnete kalt (30 s, dann 502/503).
  const profilOhneAnsicht = url.searchParams.has('spieler') && !url.searchParams.has('ansicht');
  const schluessel = 'szene|' + ([...url.searchParams.entries()]
    // "liste=<feld>" ist nur eine Sicht auf die abgelegte Startantwort, keine eigene Rechnung.
    .filter(([k]) => !(startAnsicht && k === 'liste'))
    .filter(([k, v]) => !(profilOhneAnsicht && (k === 'saison' || k === 'region') && (v === 'alle' || v === 'all')))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('|') || 'standard')
    /*
     * Kein eigener Schluessel fuer die neue Startansicht.
     *
     * Hier stand ein Zusatz, damit die alte abgelegte Antwort liegenbleibt
     * und einmal frisch gerechnet wird. Frisch rechnen kann die Startansicht
     * aber nur der Laufrechner der GitHub-Aktion, wo die Dateien liegen; auf
     * dem Server braucht sie ueber das Netz mehr als zehn Minuten, und die
     * Seite stand bis dahin leer. Unter dem alten Schluessel wird weiter die
     * letzte fertige Antwort ausgeliefert, bis die Aktion die neue ablegt.
     */
    + '';

  /*
   * Die Jahres- und Saisonlisten gehen ueber das ganze Archiv. Auf dem
   * Server ohne Dateien wird daraus nach fuenfzig Sekunden eine leere
   * Liste - und die lag dann als "frische" Antwort in der Ablage, bis der
   * naechste Lauf sie ueberschrieb. Genau so stand "2026" eine Minute lang
   * auf dem Ladeschirm und zeigte danach nichts. Solche Antworten rechnet
   * nur der Laufrechner; hier wird der letzte fertige Stand ausgeliefert,
   * auch wenn er ein paar Stunden alt ist.
   */
  const archivWeit = ['jahr', 'start', 'bilder', 'suche', 'verdienst-posten'].includes(url.searchParams.get('ansicht') ?? '')
    || url.searchParams.has('sort') || url.searchParams.has('q');
  if (archivWeit && ohneDateien()) {
    let fertig: unknown = null;
    try { fertig = await abgelegteAntwort<unknown>(schluessel); }
    catch { /* nicht erreichbar - unten 503, der Rand behaelt den letzten Stand */ }
    if (fertig) {
      return startAnsicht ? startAusliefern(fertig, url) : NextResponse.json(fertig, {
        headers: { 'Cache-Control': CDN_FRIST },
      });
    }
    // Eine Spielerliste in anderer Sortierung oder mit Suche: aus der vorgerechneten ableiten.
    if (!url.searchParams.has('ansicht') && !url.searchParams.has('spieler')) {
      const abgeleitet = await ausGrundliste(url);
      if (abgeleitet) {
        return NextResponse.json(abgeleitet, { headers: { 'Cache-Control': CDN_FRIST } });
      }
    }
    // Liegt nichts, wartet niemand eine Minute auf eine leere Liste.
    return NextResponse.json(
      { success: false, error: 'Diese Auswertung ist noch nicht vorgerechnet. Der stuendliche Lauf legt sie ab.' },
      { status: 424, headers: { 'Retry-After': '600' } });
  }
  try {
    const wert = await fertigeAntwort(schluessel, async () => {
      const antwort = await berechne(request);
      if (!antwort.ok) throw new Error(`Antwort ${antwort.status}`);
      const roh = await antwort.json() as unknown;
      // Mit der Fassung der Rechnung (statistikVerschlechtert): eine bewusste Korrektur verdraengt den alten Stand.
      return archivWeit && roh && typeof roh === 'object' && !Array.isArray(roh) ? { ...roh, rechenFassung: RECHEN_FASSUNG } : roh;
    }, url.searchParams.has('spieler') ? 15 * 60_000 : undefined, !archivWeit,
      // Das Profil eines Spielers: nach 15 Minuten im Hintergrund erneuert, nach drei Stunden nie mehr alt ausgeliefert.
      url.searchParams.has('spieler') ? 3 * 3_600_000 : undefined,
      undefined,
      // Eine zu kurze Neuberechnung (Teilausfall beim Lesen) darf den vollen Stand der archivweiten Listen nicht verdraengen - frische Daten gewinnen, ein Rueckschritt nicht.
      archivWeit ? statistikVerschlechtert : undefined);
    return startAnsicht ? startAusliefern(wert, url) : NextResponse.json(wert, {
      headers: { 'Cache-Control': CDN_FRIST },
    });
  } catch (e) {
    // Ablage nicht erreichbar: 503, nichts Leeres rechnen und nichts davon
    // am Rand behalten. Andere Fehler: dann eben ohne Ablage antworten.
    if (e instanceof AblageNichtErreichbar) {
      return NextResponse.json({ success: false, error: e.message },
        { status: 424, headers: { 'Retry-After': '120', 'Cache-Control': 'no-store' } });
    }
    const roh = await berechne(request);
    if (!startAnsicht || !roh.ok) return roh;
    return startAusliefern(await roh.json() as unknown, url);
  }
}

/** Wie viele Plaetze je Bestenliste in der Startantwort stehen; der Rest kommt mit "&liste=<feld>". */
const START_PLAETZE = 15;
/** Die Regionen, aus denen die Spielerkarten der Startseite (SpielerFaecher) je einen Spieler mit Foto nehmen. */
const FAECHER_REGIONEN = ['EU', 'NAC', 'NAW', 'BR', 'ME', 'ASIA', 'OCE'];

/**
 * Die Startantwort ausliefern.
 *
 * Abgelegt und gerechnet wird die volle Antwort (vierhundert Plaetze je Liste;
 * die Startvitrine liest sie so aus der Ablage). Ausgeliefert werden nur die
 * ersten fuenfzehn Plaetze mit der Gesamtzahl - 1,14 MB wurden so ein paar
 * Dutzend KB. "liste=<feld>" liefert eine Liste ganz, aus derselben Antwort.
 * Die Spielerkarten brauchen je Region den ersten mit Foto aus der ganzen
 * Elim-Liste; die kommen als "faecher" mit.
 */
function startAusliefern(wert: unknown, url: URL): NextResponse {
  const kopf = { 'Cache-Control': CDN_FRIST };
  const w = (wert ?? {}) as { listen?: Array<{ feld: string; plaetze?: Array<Record<string, unknown>> }> };
  const listen = Array.isArray(w.listen) ? w.listen : [];
  const feld = url.searchParams.get('liste');
  if (feld) {
    const l = listen.find((x) => x.feld === feld);
    if (!l) {
      return NextResponse.json({ success: false, error: 'Diese Liste gibt es in der Startansicht nicht.' },
        { status: 424, headers: { 'Cache-Control': 'no-store' } });
    }
    return NextResponse.json({ success: true, feld, plaetze: l.plaetze ?? [] }, { headers: kopf });
  }
  const elims = listen.find((l) => l.feld === 'elims')?.plaetze ?? [];
  /*
   * Bis zu vier je Region (16.11.2026): in den 400 Plaetzen der Elim-Liste haben BR, ASIA und OCE gerade niemanden und ME niemanden mit Foto,
   * mit einem je Region blieben nur drei, vier Karten. Die Seite fuellt aus diesen Kandidaten auf acht auf.
   */
  const faecher: Array<Record<string, unknown>> = [];
  for (const r of FAECHER_REGIONEN) {
    // Mit Foto zuerst, dann ohne (17.11.2026: die alten Fotos sind entfernt - die Karten zeigen dann den Platzhalter, statt ganz zu fehlen).
    const hier = elims.filter((p) => ((p.heimat as string) || (p.regionen as string[] | undefined)?.[0] || '') === r);
    faecher.push(...[...hier.filter((p) => p.bild), ...hier.filter((p) => !p.bild)].slice(0, 4));
  }
  return NextResponse.json({
    ...(wert as Record<string, unknown>),
    faecher,
    listen: listen.map((l) => ({ ...l, gesamt: (l.plaetze ?? []).length, plaetze: (l.plaetze ?? []).slice(0, START_PLAETZE) })),
  }, { headers: kopf });
}

async function berechne(request: Request) {
  const p = new URL(request.url).searchParams;
  /*
   * "alle" heisst hier: kein Filter.
   *
   * Die Oberflaeche bietet unter Saison und Region ein "alle" an und schickt
   * genau dieses Wort mit. Hier wurde es bis jetzt als Saisonkennung
   * genommen - und weil keine Saison "alle" heisst, kam eine leere Antwort
   * zurueck. Im Profil stand dann "In diesem Zeitraum ist dieser Spieler
   * nicht angetreten", obwohl gerade ueber alles gefragt worden war.
   */
  const ohneFilter = (x: string | null) =>
    (!x || x === 'alle' || x === 'all' ? undefined : x);
  const saison = ohneFilter(p.get('saison'));
  /*
   * Ein Jahr als Zeitraum - die Saisons, die dazu zaehlen (JAHR_SAISONS).
   * Der Betreiber: "macht auch Jahre, zum Beispiel eine zweite Period mit
   * 2025, 24, 23 ..." Gilt fuer das Profil und seinen Verlauf.
   */
  const jahr = Number(p.get('jahr') ?? 0);
  const saisons = !saison && JAHR_SAISONS[jahr] ? JAHR_SAISONS[jahr] : undefined;
  const region = ohneFilter(p.get('region'));
  const event = p.get('event') ?? undefined;
  // Mehrere Spieltage auf einmal - fuer die Summe einer Turnierreihe.
  const events = (p.get('events') ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const spieler = p.get('spieler') ?? undefined;
  const sortieren = p.get('sort') ?? 'elims';
  const grenze = Math.min(2000, Math.max(1, parseInt(p.get('limit') ?? '200', 10) || 200));
  const suche = (p.get('q') ?? '').trim().toLowerCase();

  try {
    /*
     * Die Akten schreiben - fuer den stuendlichen Lauf, der auf Dateien
     * arbeitet. Bei Vercel gibt es nichts zu schreiben; dort wuerde es
     * nur Minuten kosten.
     */
    if (p.get('ansicht') === 'akten') {
      if (ohneDateien()) {
        return NextResponse.json({ error: 'Akten werden nur dort geschrieben, wo die Dateien liegen.' },
          { status: 400 });
      }
      // "teil=2/4": nur diese Schale der Konten (siehe aktenSchreiben) - der Lauf ruft die Schalen einzeln.
      const tm = /^(\d+)\/(\d+)$/.exec(p.get('teil') ?? '');
      const teil = tm && Number(tm[2]) > 1 && Number(tm[1]) >= 1 && Number(tm[1]) <= Number(tm[2])
        ? { k: Number(tm[1]), n: Number(tm[2]) } : undefined;
      const ergebnis = await aktenSchreiben(teil);
      return NextResponse.json({ success: true, ...ergebnis });
    }

    /*
     * Das Jahr - ueber alle Saisons, mit Preisgeld. Ueber die Ablage der
     * fertigen Antworten (siehe GET unten), gerechnet vom stuendlichen Lauf.
     */
    /*
     * Das Preisgeld aller Zeiten je Konto, Posten fuer Posten (lib/szeneStats verdienstPostenAlle) - dieselbe Rechnung wie "Most earnings"
     * aller Zeiten. Nur fuer den Turnierverlauf (scripts/spieler-verlauf.mjs liest die abgelegte Antwort vom Release); gerechnet vom stuendlichen Lauf.
     */
    if (p.get('ansicht') === 'verdienst-posten') {
      return NextResponse.json({ success: true, ...(await verdienstPostenAlle()) });
    }

    if (p.get('ansicht') === 'jahr') {
      const jahrRoh = p.get('jahr') ?? '';
      const jahr = jahrRoh === 'alle' || jahrRoh === 'all' ? 0
        : (Number(jahrRoh) || new Date().getUTCFullYear());
      const volleListe = p.get('liste') === 'verdienst';
      // Gleichzeitig statt nacheinander - nach einem Neustart wartete jede Datei auf die vorige.
      const [daten, gepflegt, bildZu, heimat, szene] = await Promise.all([
        jahresListen(jahr, region, p.get('saison') ?? undefined, volleListe), liesProfile(), liesBilder(), heimatRegionen(), liesSzeneSpieler()]);
      /*
       * So schlank wie moeglich: die Antwort war 1,1 Megabyte (sieben Listen
       * zu vierhundert Plaetzen mit allen Werten), bei Vercel ueber zwei
       * Sekunden je Klick - der Betreiber: "viel, viel zu lange." Jetzt je
       * Liste zweihundert Plaetze, und je Platz nur, was die Karte und die
       * Liste zeigen: Name, Flagge, Bild, Heimat und die eine Kennzahl.
       */
      const schlank = (feld: string) => (s: SpielerSumme & { verdienst?: number }) => ({
        epicId: s.epicId,
        name: s.name,
        anzeige: gepflegt.get(s.epicId)?.anzeige || gepflegt.get(s.epicId)?.name
          || szene.get(s.epicId)?.name || s.name,
        gepflegt: Boolean(gepflegt.get(s.epicId)?.anzeige || gepflegt.get(s.epicId)?.name),
        land: gepflegt.get(s.epicId)?.land || szene.get(s.epicId)?.land || null,
        bild: bildZu.get(s.epicId)?.pfad ?? null,
        heimat: heimat.get(s.epicId) ?? s.regionen[0] ?? '',
        regionen: [heimat.get(s.epicId) ?? s.regionen[0] ?? ''],
        namen: [], events: s.events, matches: s.matches,
        [feld]: (s as unknown as Record<string, unknown>)[feld] ?? 0,
      });
      /*
       * "kurz": nur die fuenf mit dem meisten Preisgeld - fuer die
       * Startseite. Ein paar Kilobyte statt einer Viertelmegabyte.
       */
      if (p.get('kurz')) {
        const geld = daten.listen.find((l) => l.feld === 'verdienst');
        return NextResponse.json({
          success: true, jahr: daten.jahr, spieltage: daten.spieltage,
          plaetze: (geld?.plaetze ?? []).slice(0, 5).map(schlank('verdienst')),
          spieltageMitRegel: (geld as { spieltageMitRegel?: number } | undefined)?.spieltageMitRegel ?? 0,
        });
      }
      /*
       * "liste=verdienst": die ganze Preisgeldliste, jedes Konto mit Geld -
       * fuer die Seite hinter dem Plus, hundert je Seite. Bei "alle Zeit"
       * sind das ueber sechstausend Zeilen; deshalb eine eigene Antwort und
       * nicht Teil der Jahresantwort.
       */
      if (volleListe) {
        const geld = daten.listen.find((l) => l.feld === 'verdienst');
        return NextResponse.json({
          success: true, jahr: daten.jahr, region: daten.region, saison: daten.saison,
          plaetze: (geld?.plaetze ?? []).map(schlank('verdienst')),
        });
      }
      return NextResponse.json({
        success: true, quelle: QUELLE, ...daten,
        listen: daten.listen.map((l) => ({
          ...l, plaetze: l.plaetze.slice(0, 200).map(schlank(l.feld)),
        })),
      });
    }

    if (p.get('ansicht') === 'start') {
      /*
       * Die ganze Clutch-Liste der Saison als eigene Antwort ("&clutch=alle").
       *
       * In der Startantwort stehen nur die ersten zehn: alle Spieler der
       * Saison sind rund zwanzigtausend Zeilen, vier Megabyte - zu viel fuer
       * jeden Aufruf der Startseite. "Details" holt sie erst auf Klick; sie
       * wird wie die Startansicht vom stuendlichen Lauf vorgerechnet.
       */
      const nurClutch = p.get('clutch') === 'alle';
      // Gleichzeitig statt nacheinander - nach einem Neustart wartete jede Datei auf die vorige (die Namen aus dem ganzen Archiv gleich mit).
      const [daten, gepflegt, bildZu, heimat, szene, gesamtFuerNamen] = await Promise.all([
        nurClutch ? null : startseite(saison), liesProfile(), liesBilder(), heimatRegionen(), liesSzeneSpieler(), gesamtSummen()]);
      /*
       * Der Name haengt am Konto, nicht an der Saison.
       *
       * In Chapter 7 Season 3 stand oben "AURORA FV" - der Name, unter dem
       * das Konto damals antrat. Der Betreiber: "das ist Shark, das solltest
       * du wissen, es geht ueber die Account-ID." Also gilt der juengste
       * Name aus dem ganzen Archiv, wo kein gepflegter vorliegt.
       */
      const juengsteNamen = new Map(gesamtFuerNamen.map((x) => [x.epicId, x.name]));
      /*
       * Die Solo Clutch Points der Saison als Zeilen fuer die Tabelle auf der
       * Startseite. Namen wie in jeder anderen Liste: gepflegtes Profil,
       * Szeneliste, juengster Turniername, zuletzt Epic selbst - und nur wenn
       * auch das nichts kennt, die Kennung. Ohne Bild: bei tausenden Zeilen
       * waeren das ebenso viele Anfragen.
       */
      const clutchZeigen = async (
        c: { spieltage: number; soloDa: boolean; zeilen: Array<{ epicId: string; punkte: number; spiele: number; solo: number | null }> },
        nur: number | null,
      ) => {
        const zeilen = nur === null ? c.zeilen : c.zeilen.slice(0, nur);
        const nameVon = (id: string) => gepflegt.get(id)?.anzeige || gepflegt.get(id)?.name
          || szene.get(id)?.name || juengsteNamen.get(id) || '';
        const fehlt = zeilen.filter((z) => !nameVon(z.epicId)).map((z) => z.epicId);
        let epicNamen: Record<string, string> = {};
        if (fehlt.length) {
          try { const { token } = await getToken(); epicNamen = await loeseNamenAuf(fehlt, token); } catch { /* dann die Kennung */ }
        }
        return {
          spieltage: c.spieltage,
          soloDa: c.soloDa,
          /** Wie viele Spieler es insgesamt sind - die Tabelle zeigt nur die ersten. */
          gesamt: c.zeilen.length,
          zeilen: zeilen.map((z) => ({
            epicId: z.epicId,
            anzeige: nameVon(z.epicId) || epicNamen[z.epicId] || z.epicId.slice(0, 8),
            gepflegt: Boolean(gepflegt.get(z.epicId)?.anzeige || gepflegt.get(z.epicId)?.name),
            land: gepflegt.get(z.epicId)?.land || szene.get(z.epicId)?.land || null,
            heimat: heimat.get(z.epicId) ?? '',
            punkte: z.punkte, spiele: z.spiele, solo: z.solo,
          })),
        };
      };
      if (nurClutch) {
        const c = await clutchFuerSaison(saison);
        // Hoechstens CLUTCH_HOECHSTENS Zeilen (17.11.2026: 610.000 Zeilen, 127 MB je Antwort, liessen den Server auf 5 GB wachsen); "gesamt" bleibt die volle Zahl.
        return NextResponse.json({ success: true, quelle: QUELLE, saison: c.saison, clutch: await clutchZeigen(c, CLUTCH_HOECHSTENS) });
      }
      const schmuecken = (s: { epicId: string; name: string } | null) => (s ? {
        ...s,
        anzeige: gepflegt.get(s.epicId)?.anzeige || gepflegt.get(s.epicId)?.name
          || szene.get(s.epicId)?.name || juengsteNamen.get(s.epicId) || s.name,
        gepflegt: Boolean(gepflegt.get(s.epicId)?.anzeige || gepflegt.get(s.epicId)?.name),
        land: gepflegt.get(s.epicId)?.land || szene.get(s.epicId)?.land || null,
        bild: bildZu.get(s.epicId)?.pfad ?? null,
        echtesFoto: bildZu.get(s.epicId)?.echt ?? false,
        // Wer im Archiv keine Heimat hat, behaelt die aus der Liste selbst
        // (die Elims-Liste zaehlt sie je Saison aus).
        heimat: heimat.get(s.epicId) ?? (s as { heimat?: string }).heimat ?? '',
      } : null);

      /**
       * Die Spieler mit Foto, nach Heimatregion sortiert.
       *
       * Zwei Abschnitte der Startseite leben davon: die Profilkarten, die
       * regionweise durchwechseln, und die Duelle. Beide zeigen nur, wer ein
       * echtes Foto hat - eine graue Silhouette taugt fuer keins von beidem.
       *
       * Die Region ist die Heimatregion des Kontos ueber das ganze Archiv,
       * nicht die des einzelnen Spieltags: sonst stuende jemand, der einmal
       * in einer fremden Region angetreten ist, unter der falschen Flagge.
       *
       * Gerechnet wird ueber das ganze Archiv, nicht ueber die oben gewaehlte
       * Saison. Eine frisch begonnene Saison hat zwei Spieltage - dort haette
       * kaum jemand genug Matches, und beide Abschnitte blieben leer, obwohl
       * die Daten vorhanden sind. Die Bestenlisten darueber zeigen ohnehin
       * die laufende Saison.
       */
      // Erst sortieren, dann schmuecken: das Schmuecken macht aus der Summe
      // ein Anzeigeobjekt, und danach ist nicht mehr zu sortieren.
      const mitFoto = (await gesamtSummen())
        .filter((x) => bildZu.get(x.epicId)?.echt && x.matches >= 10)
        .sort((a, b) => b.elims - a.elims);

      const REGIONEN = ['EU', 'NAC', 'NAW', 'BR', 'OCE', 'ME', 'ASIA'];
      const profile = REGIONEN.map((r) => ({
        region: r,
        spieler: mitFoto
          .filter((x) => (heimat.get(x.epicId) ?? '') === r)
          .slice(0, 5)
          .map((x) => schmuecken(x)!),
      })).filter((g) => g.spieler.length > 0);

      /**
       * Die Duelle (Betreiber, 14.10.2026: "du vergleichst immer nur gerade zwei Spieler, das sollen immer verschiedenste Spieler sein").
       *
       * Vorher: Platz 1 gegen 2, 3 gegen 4 ... in der ersten Region, bis die fuenfzehn voll waren - also nur Europa, immer dieselben Paare. Jetzt:
       * erst die Besten verschiedener Regionen gegeneinander (EU gegen NAC, NAW gegen BR ...), dann in jeder Region die naechsten Plaetze, jeder Spieler
       * nur einmal; die Reihenfolge wechselt mit dem Tag. Vergleichbar bleibt es - es treten immer Spieler aus der Spitze ihrer Region an.
       */
      const duelle: Array<{ links: unknown; rechts: unknown }> = [];
      const jeRegion = REGIONEN.map((r) => mitFoto.filter((x) => (heimat.get(x.epicId) ?? '') === r).slice(0, 8)).filter((l) => l.length > 0);
      const vergeben = new Set<string>();
      const paar = (a?: (typeof mitFoto)[number], b?: (typeof mitFoto)[number]) => {
        if (!a || !b || vergeben.has(a.epicId) || vergeben.has(b.epicId)) return;
        vergeben.add(a.epicId); vergeben.add(b.epicId);
        duelle.push({ links: schmuecken(a), rechts: schmuecken(b) });
      };
      const spitzen = jeRegion.map((l) => l[0]);
      for (let i = 0; i + 1 < spitzen.length; i += 2) paar(spitzen[i], spitzen[i + 1]);
      for (let rang = 1; rang < 8; rang += 2) for (const l of jeRegion) paar(l[rang], l[rang + 1]);
      for (const l of jeRegion) paar(l[0], l[1]);
      // Die Reihenfolge wechselt mit dem Tag (wiederholbar: derselbe Tag ergibt dieselbe Folge).
      let h = 2166136261;
      for (const c of new Date().toISOString().slice(0, 10)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
      for (let i = duelle.length - 1; i > 0; i -= 1) { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; const j = (h >>> 0) % (i + 1); [duelle[i], duelle[j]] = [duelle[j], duelle[i]]; }

      return NextResponse.json({
        success: true, quelle: QUELLE,
        profile,
        duelle: duelle.slice(0, 15),
        ...(daten ? {
          saison: daten.saison,
          grundlage: daten.grundlage,
          kacheln: (() => {
            /*
             * Die Mitspieler bekommen ihre Namen.
             *
             * Im Abzug stehen nur Konto-Ids. Auf der Kachel soll neben dem
             * Spieler stehen, mit wem er angetreten ist - dieselbe Kette wie
             * ueberall: gepflegtes Profil, sonst die Szeneliste, sonst der
             * Turniername.
             */
            const nameZu = (id: string) => gepflegt.get(id)?.anzeige
              || gepflegt.get(id)?.name || szene.get(id)?.name || id.slice(0, 8);
            const alle = daten.kacheln.map((k) => ({
              ...k,
              spitze: schmuecken(k.spitze),
              stand: k.stand ? {
                platz: k.stand.platz,
                punkte: k.stand.punkte,
                mitspieler: k.stand.mitspieler.map((id) => ({
                  epicId: id, name: nameZu(id),
                  land: gepflegt.get(id)?.land || szene.get(id)?.land || null,
                })),
              } : null,
            }));
            // Nur wer ein Foto hat: eine Karte, deren halbe Flaeche eine
            // graue Silhouette ist, taugt nicht als Aufmacher. Gibt es noch
            // gar keine Fotos, wird nicht gefiltert - lieber Silhouetten als
            // eine leere Seite.
            const mitBild = alle.filter((k) => k.spitze?.echtesFoto);
            // Jeden Spieler nur einmal: dieselben Namen fuehren mehrere
            // Spieltage an, und der Wechsel zeigte sonst dreimal dasselbe
            // Gesicht hintereinander.
            const gesehen = new Set<string>();
            const einmalig = (mitBild.length ? mitBild : alle).filter((k) => {
              const id = k.spitze?.epicId;
              if (!id || gesehen.has(id)) return false;
              gesehen.add(id);
              return true;
            });
            return einmalig.slice(0, 15);
          })(),
          // Die ersten zehn der Clutch-Tabelle; alle Spieler kommen mit "&clutch=alle".
          clutch: await clutchZeigen(daten.clutch, 10),
          listen: await Promise.all(daten.listen.map(async (l) => {
            /*
             * Immer den AKTUELLEN Ingame-Namen zeigen, nicht den alten Cup-Namen aus dem Archiv
             * (Betreiber, 23.11.2026: "GodL Chap" stand noch, obwohl sein Epic-Name laengst neu war).
             * epic-namen.json wird einmal am Tag fuer alle Pros erneuert (scripts/pro-namen-erneuern.mjs).
             */
            const frischeNamen = await aktuelleNamen();
            for (const x of l.plaetze) { const f = frischeNamen[x.epicId]; if (f) x.name = f; }
            /*
             * Namen nachschlagen, die noch fehlen.
             *
             * Die Elims-Liste kommt zum Teil aus den eigenen Replays und
             * kennt dort nur Konto-Kennungen; wer nie in einem Finale
             * stand, hat im Archiv keinen Namen. Epic liefert ihn, und
             * der Speicher merkt ihn sich fuer das naechste Mal.
             */
            const ohneName = l.plaetze.filter((x) => !x.name).map((x) => x.epicId);
            if (ohneName.length) {
              try {
                const { token } = await getToken();
                const namen = await loeseNamenAuf(ohneName, token);
                for (const x of l.plaetze) if (!x.name && namen[x.epicId]) x.name = namen[x.epicId];
              } catch { /* dann bleibt die Kennung - besser als ein erfundener Name */ }
            }
            /*
             * Schlank: vierhundert Plaetze je Liste mit allen dreissig
             * Werten waren zwei Megabyte je Seitenaufruf. Die Liste
             * braucht Name, Flagge, Bild, Heimat und die Kennzahlen, die
             * sie zeigt - der Rest kommt beim Oeffnen des Profils.
             */
            const schlank = (x: Record<string, unknown> | null) => {
              if (!x) return null;
              const raus: Record<string, unknown> = {};
              for (const k of ['epicId', 'name', 'anzeige', 'gepflegt', 'land', 'x', 'bild',
                'echtesFoto', 'heimat', 'regionen', 'jeRegion', 'events', 'matches',
                'elims', 'damage', 'damageTaken', 'shots', 'quote', 'hits', 'headshots', 'builds',
                'elimsProMatch', 'damageProMatch', 'genauigkeit',
                'finalsElims', 'opensElims', 'finals', 'opens', 'opensMatches']) {
                if (x[k] !== undefined) raus[k] = x[k];
              }
              raus.namen = Array.isArray(x.namen) ? (x.namen as string[]).slice(0, 3) : [];
              return raus;
            };
            return { ...l, plaetze: l.plaetze.map((x) => schlank(schmuecken(x))) };
          })),
        } : {}),
      });
    }

    /**
     * Alle Spieler, zu denen ein echtes Foto vorliegt.
     *
     * Unabhaengig von Saison und Region - die Frage lautet hier nicht "wer
     * hat gut gespielt", sondern "von wem habe ich ueberhaupt ein Bild".
     */
    /**
     * Die Suche in der Kopfzeile.
     *
     * Sie sucht ueber das ganze Archiv, nicht nur ueber die oben gewaehlte
     * Saison - wer einen Namen eintippt, will diesen Spieler finden und
     * nicht erst herausfinden muessen, in welcher Saison er zuletzt
     * angetreten ist.
     *
     * Gesucht wird auf zwei Wegen: im Anzeigenamen und in allen Namen, unter
     * denen das Konto je angetreten ist. Wer "vico" tippt, findet auch "big
     * Vico".
     */
    if (p.get('ansicht') === 'suche') {
      const q = suche;
      if (q.length < 2) {
        return NextResponse.json({ success: true, quelle: QUELLE, spieler: [] });
      }
      // Auch der aktuelle Epic-Name zaehlt (Juu heisst gerade "juuzon ay лол7"), und Doppelgaenger-Zeichen zaehlen wie normale.
      const qv = vergleichbar(q);
      const jetzt = await aktuelleNamen();
      // Eine Epic-Konto-Id findet genau dieses Konto (2.11.2026: Team-Seiten verlinken nur noch ueber die Id - "eyni" fuehrte ueber den Namen
      // zu einem anderen Spieler, und ?spieler=<id> blieb bei der Liste haengen, weil die Suche Ids nicht kannte).
      const istId = /^[0-9a-f]{32}$/i.test(q.trim());
      // Der Name, unter dem eine Organisation den Spieler fuehrt - fuer Konten ohne gepflegtes Profil, deren Archivname veraltet sein kann
      // (eyni stand als "omni eynibot", heute "clue eyniǃ", bei CLUE "eyni").
      const orgName = new Map<string, string>();
      try {
        const { liesOrgs } = await import('@/lib/orgs');
        for (const o of await liesOrgs()) for (const sp of o.spieler) if (sp.epicId && sp.name) orgName.set(sp.epicId, sp.name);
      } catch { /* ohne Orgs bleibt der Archivname */ }
      // Der gelaeufige Name (lib/anzeigenamen, 17.11.2026): "916Gon" findet "FURIA 916Gon" - und der Epic-Name findet weiter den Spieler.
      const gelaeufig = await (await import('@/lib/anzeigenamen')).anzeigenamen().catch(() => new Map<string, string>());
      const treffer = (await holeSuchIndex())
        .filter((e) => (istId ? e.epicId.toLowerCase() === q.trim().toLowerCase()
          : [e.anzeige, e.name, jetzt[e.epicId] ?? '', ...e.namen, orgName.get(e.epicId) ?? '', gelaeufig.get(e.epicId.toLowerCase()) ?? ''].some((n) => vergleichbar(n).includes(qv))))
        // Gepflegte Profile (die Profis) zuerst, dann wer mehr gespielt hat: bei "twi" ist der gesuchte Spieler der mit Hunderten Matches,
        // nicht ein gleichnamiges Konto mit dreien.
        .sort((a, b) => Number(b.gepflegt) - Number(a.gepflegt) || b.matches - a.matches)
        .slice(0, 8)
        .map((e) => ({ ...e, ...(!e.gepflegt && orgName.get(e.epicId) ? { anzeige: orgName.get(e.epicId)! } : {}), aktuell: jetzt[e.epicId] ?? null }));

      return NextResponse.json({ success: true, quelle: QUELLE, spieler: treffer });
    }

    if (p.get('ansicht') === 'bilder') {
      // Gleichzeitig statt nacheinander - nach einem Neustart wartete jede Datei auf die vorige.
      const [bildZu, gepflegt, szene, heimat] = await Promise.all([liesBilder(), liesProfile(), liesSzeneSpieler(), heimatRegionen()]);

      /**
       * Wer wichtig ist, steht oben.
       *
       * Gemessen ueber das ganze Archiv, nicht ueber eine Saison: gefragt ist
       * nicht, wer gerade gut spielt, sondern von wem ein Bild fehlt, das
       * fehlen wuerde. Als Mass dienen die Eliminierungen ueber alles - wer
       * viele hat, ist entweder stark oder lange dabei, und beides macht ihn
       * fuer die Sammlung wichtig.
       *
       * Konten mit weniger als zehn Matches (lib/archivRegel) bleiben draussen; sonst
       * stuenden in der Liste der Fehlenden tausende Karteileichen.
       */
      // Wer ein Foto hat, ist immer dabei - auch mit wenigen Matches.
      //
      // Die Schwelle von zwanzig Matches haelt die Liste der Fehlenden frei
      // von Karteileichen. Auf die Gruppe "mit Bild" darf sie aber nicht
      // wirken: sonst verschwindet ein Foto aus der Ansicht, nur weil es auf
      // einem Konto mit wenig Spielzeit sitzt - und man sucht es, obwohl es
      // laengst da ist.
      const feld = (await gesamtSummen())
        .filter((x) => x.matches >= ARCHIV_MINDEST_MATCHES || bildZu.get(x.epicId)?.echt)
        .sort((a2, b2) => b2.elims - a2.elims);

      const spieler = feld.map((x) => {
        const pr = gepflegt.get(x.epicId);
        const sz = szene.get(x.epicId);
        const b3 = bildZu.get(x.epicId);
        return {
          epicId: x.epicId,
          anzeige: pr?.anzeige || pr?.name || sz?.name || x.name,
          gepflegt: Boolean(pr?.anzeige || pr?.name),
          land: pr?.land || sz?.land || null,
          heimat: heimat.get(x.epicId) ?? '',
          bild: b3?.echt ? b3.pfad : null,
          echtesFoto: Boolean(b3?.echt),
          matches: x.matches,
          events: x.events,
          elims: x.elims,
          damage: x.damage,
          quote: x.quote,
        };
      });

      return NextResponse.json({
        success: true, quelle: QUELLE, spieler,
        mit: spieler.filter((x) => x.echtesFoto).length,
        ohne: spieler.filter((x) => !x.echtesFoto).length,
      });
    }

    // Die Spieltage einer Saison, fuer die Turnieruebersicht.
    if (p.get('ansicht') === 'turniere') {
      const alle = await liesVerzeichnis();
      /*
       * Die Globals gehoeren keiner Region - alle Teams in einem Feld. Die
       * Quelle legt sie unter EU (manchmal zusaetzlich NAC) ab; gezeigt
       * werden sie unter jeder Region, und zwar nur einmal.
       */
      const lanGesehen = new Set<string>();
      const istLan = (e: { name: string; windowId: string }) =>
        /global\s*championship|globals/i.test(e.name) || /^(MannekenPis|Dinosauron|BambiRaptor)_/i.test(e.windowId);
      const gefiltert = alle
        .filter((e) => (!saison || e.season === saison))
        .filter((e) => {
          if (!region || e.region === region) {
            if (istLan(e)) lanGesehen.add(e.windowId);
            return true;
          }
          return false;
        });
      if (region) {
        for (const e of alle) {
          if ((saison && e.season !== saison) || !istLan(e) || lanGesehen.has(e.windowId)) continue;
          lanGesehen.add(e.windowId);
          gefiltert.push(e);
        }
      }

      /*
       * Nur die grossen Finale - so wollte es der Betreiber.
       *
       * "unter der Statistik page ... sollen nur Finale kommen plus nur
       * Performance Cups und Divisions Cups für Division eins Finale ...
       * aber keine Division vier, drei, zwei oder irgendwelche Duo Reload
       * Victory Cups". Die Uebersicht soll die Szene abbilden, nicht jeden
       * offenen Cup mit zehntausend Teilnehmern.
       *
       * Mit "?alle=1" kommt trotzdem die volle Liste - die Daten sind ja
       * da, sie stehen nur nicht im Weg.
       */
      /*
       * Was keine Statistik hat, wird nicht aufgelistet.
       *
       * Die Epic-Spieltage kamen dazu, damit ein gestern gelaufenes Finale
       * nicht fehlt. Gemessen an der laufenden Liste tragen sie aber keine
       * Einzelwerte: von zwoelf geprueften lieferten zwoelf null Spieler,
       * waehrend zwoelf aus der Szene-Quelle alle rund hundert lieferten.
       * Eine Kachel, die sich anklicken laesst und dann leer ist, ist keine
       * Auskunft, sondern eine Sackgasse - der Betreiber dazu: "dann liest
       * Du auch nur die auf, ueber die Du auch Statistik hast, sonst musst
       * Du ihn ja nicht mal auflisten."
       *
       * Sie verschwinden damit nicht aus dem Werkzeug: Platz und Punkte
       * stehen unter Events, und darauf weist die Statistikseite oben auch
       * hin, solange ein Cup laeuft.
       */
      const ohneFilter = p.get('alle') === '1';
      const gross = gefiltert.filter((t) => {
        if (ohneFilter) return true;
        // Eigene Spieltage (lib/szeneEigen) sind schon ausgesucht und haben Werte, auch die offenen Runden.
        if ((t as { eigen?: boolean }).eigen) return true;
        if (!istGrossesTurnier(t.name)) return false;
        return istFinaleTag(t.name,
          'istFinale' in t ? (t as { istFinale?: boolean }).istFinale : undefined,
          (t as { windowId?: string }).windowId);
      });

      const zusammen = gross
        .sort((a, b) => (b.datum ?? 0) - (a.datum ?? 0));

      const turniere = [];
      for (const t of zusammen) {
        const lanTag = (await lanEintraege()).find((l) => l.fenster.split('_')[0] === (t.windowId ?? '').split('_')[0]);
        turniere.push({ ...t, bild: await bildFuer(t.name), saisonName: saisonName(t.season),
          lan: lanTag ? { name: lanTag.name, ort: lanTag.ort ?? null } : null });
      }

      /*
       * Wie viele es so und so waeren.
       *
       * Der Schalter "alle Spieltage" bringt in einer frisch angefangenen
       * Saison nichts: die Szene-Quelle veroeffentlicht ihre Einzelwerte ein
       * bis zwei Tage nach einem Cup, und bis dahin sind die wenigen
       * vorhandenen Turniere ohnehin alle grosse Finale. Gemessen: in S40
       * werden aus 46 Turnieren 118, in S41 aus 69 124 - in der laufenden
       * S42 aus 13 dagegen 13.
       *
       * Wer den Schalter umlegt und nichts passieren sieht, haelt ihn fuer
       * kaputt. Deshalb kommen beide Zahlen mit heraus, und die Oberflaeche
       * kann sagen, dass es gerade nichts weiter gibt.
       */
      const zahlen = {
        alle: gefiltert.length,
        grosse: gefiltert.filter((t) => istGrossesTurnier(t.name)
          && istFinaleTag(t.name,
            'istFinale' in t ? (t as { istFinale?: boolean }).istFinale : undefined,
            (t as { windowId?: string }).windowId)).length,
      };

      /*
       * Das Finale einer LAN (Globals) als eigene Kachel: alle Tage zusammen.
       * Der Betreiber (28.9.2026): "Beide Tage, also Day 1, Day 2 und
       * Finals." Die Kachel traegt die Fenster der Tage ("events"); die
       * Zahlen rechnet dieselbe Summe wie fuer eine Turnierreihe.
       */
      const lanGruppen = new Map<string, typeof turniere>();
      for (const t of turniere) {
        const m = /^(MannekenPis|Dinosauron|BambiRaptor)_Day\d+$/.exec(t.windowId ?? '');
        if (!m) continue;
        if (!lanGruppen.has(m[1])) lanGruppen.set(m[1], []);
        lanGruppen.get(m[1])!.push(t);
      }
      /*
       * Und nur diese eine Kachel (Betreiber, 28.9.2026: "mach auch nur 1
       * Event fuer Globals, so dass man ueber Day 1 und 2 wechseln kann und
       * kumulativ"). Die Tage traegt sie mit; die Statistikseite schaltet
       * zwischen ihnen und der Summe um.
       */
      for (const [, tage] of lanGruppen) {
        if (tage.length < 2) continue;
        const sortiert = [...tage].sort((a, b) => (a.datum ?? 0) - (b.datum ?? 0));
        const letzter = sortiert[sortiert.length - 1];
        const finale = {
          ...letzter,
          datei: 'gesamt',
          name: letzter.name.replace(/\s*-?\s*Day\s*\d+$/i, '').replace(/Day\d+$/i, '').trim(),
          matches: tage.reduce((a, t) => a + (t.matches ?? 0), 0),
          events: sortiert.map((t) => t.windowId),
          tage: sortiert.map((t) => ({
            windowId: t.windowId, datei: t.datei,
            titel: `Day ${/Day\s*(\d+)/i.exec(t.windowId)?.[1] ?? ''}`.trim(),
            datum: t.datum ?? null, spieler: t.spieler, matches: t.matches,
          })),
          gesamt: true,
        };
        const stelle = turniere.indexOf(letzter);
        for (const t of tage) turniere.splice(turniere.indexOf(t), 1);
        turniere.splice(Math.min(stelle, turniere.length), 0, finale);
      }

      return NextResponse.json({ success: true, quelle: QUELLE, turniere, zahlen });
    }

    /*
     * Ohne jede Frage kommt die Auswahl selbst zurueck - welche Saisons und
     * welche Regionen es gibt. Genau das holt die Statistikseite beim ersten
     * Laden.
     *
     * Frueher genuegte dafuer, dass Saison und Region leer waren. Seit die
     * Oberflaeche oben ein "Alle Saisons" anbietet, ist eine leere Saison
     * aber eine echte Frage ueber das ganze Archiv - und sie bekam die
     * Auswahlliste statt der Spieler zurueck. Jetzt entscheidet, ob
     * ueberhaupt etwas gefragt wurde.
     */
    if (![...p.keys()].length) {
      return NextResponse.json({ success: true, quelle: QUELLE, ...(await auswahl()) });
    }

    const filter = { saison, saisons, region, event, events: events.length ? events : undefined };
    /*
     * Ohne jeden Filter ist das die Summe ueber das ganze Archiv - und die
     * liegt fertig in der Ablage (siehe gesamtSummen). Ein Profil ueber
     * "alle Saisons" las hier sonst bei Vercel neunhundert Dateien.
     */
    const ohneAuswahl = !saison && !saisons && !region && !event && !events.length;
    /*
     * Ein Profil ueber einen Zeitraum rechnet nicht mehr ueber das Archiv.
     *
     * Vorher lief hier summen({saisons}) - bei Vercel siebenhundert Dateien
     * ueber das Netz, nach sechzig Sekunden ein 504 (nachgemessen am
     * 23.9.2026 fuer "?spieler=...&jahr=2026"). Die Karte behielt dann die
     * Zahlen des vorigen Zeitraums, und es sah aus, als widerspraechen sich
     * Liste und Profil.
     *
     * Die Zahlen des Zeitraums entstehen jetzt aus den Zeilen des Kontos
     * selbst (summeAusVerlauf, weiter unten) - genau aus den Spieltagen,
     * die im Profil darunter stehen. Die Liste ueber das ganze Archiv
     * (gesamtSummen) wird trotzdem geholt: aus ihr kommen die Raenge und
     * die Namen der Mitspieler, und sie liegt fertig in der Ablage.
     */
    const { spieler: alle, spieltage } = (ohneAuswahl || spieler)
      ? {
        spieler: await gesamtSummen(),
        spieltage: ohneAuswahl
          ? (await liesVerzeichnis()).length
          : (await liesVerzeichnis()).filter((e) =>
            (!saison || e.season === saison)
            && (!saisons?.length || saisons.includes(e.season))
            && (!region || e.region === region)).length,
      }
      : await summen(filter);

    if (spieler) {
      // Wie lange die Teile des Profils brauchen - mitgeliefert als "messung",
      // um die Ladezeit auf Renders kleinem Rechner gezielt zu druecken.
      const t0 = Date.now();
      const messung: Record<string, number> = {};
      const mark = (teil: string) => { messung[teil] = Date.now() - t0; };
      /*
       * Ohne Auswahl steht die Summe fertig in der Liste; mit Auswahl wird
       * sie aus den Zeilen gerechnet (siehe unten, sobald sie da sind).
       */
      let eintrag = ohneAuswahl ? alle.find((s) => s.epicId === spieler) : undefined;

      /**
       * Wo steht dieser Spieler im Feld?
       *
       * Das Vorbild zeigt an dieser Stelle Punktwerte wie "FIREPOWER 99/100,
       * Top 1%" - abgeleitet aus seinem Rating, das wir nicht haben. Was sich
       * aber ohne jede Annahme rechnen laesst, ist der Rang: wie viele der
       * Mitspieler liegen unter ihm? Aus neun solchen Raengen wird ein Wert
       * von null bis hundert, und der bedeutet genau das, was danebensteht -
       * keine geheime Formel.
       *
       * Zwei Festlegungen halten den Vergleich ehrlich:
       *
       * Verglichen wird gegen das gesamte Archiv, nicht gegen die oben
       * gewaehlte Saison. Eine Saison mit zwei Spieltagen enthaelt fast
       * niemanden mit genug Matches - dort stuende sonst ueberall eine Null.
       *
       * Und verglichen wird je Match, nicht in Summe. Sonst gewaenne allein,
       * wer oefter angetreten ist.
       */
      const gesamt = await gesamtSummen();
      mark('gesamt');
      const gEintrag = gesamt.find((s) => s.epicId === spieler);
      const feld = gesamt.filter((s) => s.matches >= 10);
      /** Die Matches, durch die ein Wert geteilt wird - 0, wenn kein Tag den Wert fuehrt. */
      type Nenner = 'voll' | 'elims' | 'schaden' | 'zeit';
      const nennerFeld = { voll: 'matchesVoll', elims: 'matchesElims', schaden: 'matchesSchaden', zeit: 'matchesZeit' } as const;
      // Eine aeltere fertige Antwort kennt die Nenner noch nicht: dann gilt wie frueher die Gesamtzahl der Matches.
      /*
       * Einmal je Nenner, nicht je Spieler (17.11.2026): nennerVon laeuft fuer jeden Spieler des Felds in jedem Rang, und gesamt.some() lief dabei
       * jedes Mal ueber das ganze Archiv, wo der Nenner fehlt - quadratisch. Gemessen: ein kaltes Profil blockierte die Ereignisschleife 30 s
       * ("perzentile" 30.594 ms, /api/stand 29,96 s); acht Profile zugleich liessen die Seite ab 13:45 eine halbe Stunde nicht mehr antworten.
       */
      const bekannteNenner = new Map<Nenner, boolean>();
      const nennerBekannt = (n: Nenner) => {
        let b = bekannteNenner.get(n);
        if (b === undefined) { b = gesamt.some((s) => s[nennerFeld[n]] !== undefined); bekannteNenner.set(n, b); }
        return b;
      };
      const nennerVon = (s: typeof gesamt[number], nenner: Nenner | false) =>
        nenner === false || !nennerBekannt(nenner) ? s.matches : (s[nennerFeld[nenner]] ?? 0);
      /** Denselben Wert je Match - fuer den Spieler wie fuer das Feld. */
      const jeMatch = (holen: (s: typeof gesamt[number]) => number, nenner: Nenner | false = false) =>
        // Nur die Matches der Tage teilen, die den Wert fuehren (eigene Tage kennen Kills, Schaden, Zeit nicht immer).
        (s: typeof gesamt[number]) => { const n = nennerVon(s, nenner); return n > 0 ? holen(s) / n : 0; };
      const rang = (wert: number, holen: (s: typeof gesamt[number]) => number, bekannte = feld) => {
        if (!bekannte.length) return 0;
        const drunter = bekannte.filter((s) => holen(s) < wert).length;
        return Math.round((drunter / bekannte.length) * 100);
      };
      const rangUnter = (wert: number, holen: (s: typeof gesamt[number]) => number, bekannte: typeof gesamt) =>
        bekannte.length ? Math.round((bekannte.filter((s) => holen(s) < wert).length / bekannte.length) * 100) : null;
      /*
       * Kopftreffer, Material, Bauteile und Reboots kennen die eigenen Spieltage nicht (lib/szeneStats, matchesVoll) - diese Werte
       * je Match nur durch die Matches teilen, die sie haben. Vorher zogen die Finals ohne diese Angaben den Schnitt nach unten, und
       * wer viele eigene Spieltage hatte, rutschte im Vergleich zu Unrecht ab (der Vergleich tat es schon richtig).
       */
      // Fuehrt kein Tag des Spielers den Wert (Nenner 0), ist er unbekannt (auf der Seite ein Strich): dann kein Rang statt "0 %" - und im Feld
      // zaehlen nur Spieler, die den Wert fuehren, sonst stuende jeder Unbekannte als Schlechtester darunter.
      const rangJe = (holen: (s: typeof gesamt[number]) => number, nenner: Nenner | false = false): number | null => {
        if (!gEintrag || nennerVon(gEintrag, nenner) <= 0) return null;
        const pro = jeMatch(holen, nenner);
        return rang(pro(gEintrag), pro, feld.filter((s) => nennerVon(s, nenner) > 0));
      };
      const perzentile = gEintrag ? {
        elims: rangJe((s) => s.elims, 'elims'),
        damage: rangJe((s) => s.damage, 'schaden'),
        headshots: rangJe((s) => s.headshots, 'voll'),
        mats: rangJe((s) => s.mats, 'voll'),
        builds: rangJe((s) => s.builds, 'voll'),
        timeAlive: rangJe((s) => s.timeAlive, 'zeit'),
        reboots: rangJe((s) => s.reboots, 'voll'),
        // Quote und Trefferquote sind schon Verhaeltnisse - die bleiben, wie
        // sie sind, sonst teilte man zweimal.
        quote: rang(gEintrag.quote, (s) => s.quote),
        genauigkeit: rang(gEintrag.genauigkeit, (s) => s.genauigkeit),
        feldgroesse: feld.length,
      } : null;

      /**
       * Die Tage, an denen er der Staerkste war.
       *
       * Beim Vorbild heisst diese Marke "EVENT MVP" und richtet sich nach
       * ihrem Rating. Hier zaehlt, was in den Dateien steht: die meisten
       * Eliminierungen eines Spieltags.
       */
      mark('perzentile');
      const tage = (await tagesbeste()).get(spieler) ?? [];
      mark('tagesbeste');
      const tagesbest = tage
        .map((t) => ({ ...t, saisonName: saisonName(t.season) }))
        .sort((a, b) => b.elims - a.elims);

      /**
       * Zu den FNCS-Siegen so viel wie moeglich.
       *
       * Die offene Spielerliste fuehrt nur Saison und Platz. Alles Weitere -
       * Turniername, Werte - laesst sich nur dort ergaenzen, wo das eigene
       * Archiv die Saison ueberhaupt enthaelt; das sind CH7 S1 bis S4. Ein
       * Titel aus CH5 bleibt deshalb leer, und das steht dann auch als
       * Strich in der Zeile statt als geratene Zahl.
       *
       * Rating und Mitspieler stehen in keiner der beiden Quellen und
       * bleiben grundsaetzlich leer.
       */
      const kennungZu = new Map(Object.entries(SAISON_NAMEN)
        .map(([k]) => [saisonKurz(k).toUpperCase(), k]));
      const verzeichnis = await liesVerzeichnis();

      const fncsDetail = async (saisonLabel: string) => {
        const kennung = kennungZu.get(saisonLabel.replace(/\s+/g, '').toUpperCase());
        if (!kennung) return null;
        const tage = verzeichnis.filter((e) => e.season === kennung
          && /grand\s*final/i.test(e.name));
        if (!tage.length) return null;

        const zeilenDazu = (await verlauf(spieler, { saison: kennung }))
          .filter((z) => /grand\s*final/i.test(z.event));
        if (!zeilenDazu.length) return null;

        const n = (holen: (w: typeof zeilenDazu[number]['werte']) => number) =>
          zeilenDazu.reduce((summe, z) => summe + (holen(z.werte) || 0), 0);
        // Die Mitspieler stehen in Epics Bestenliste zu diesen Tagen - im
        // Verlauf sind sie deshalb schon aufgeloest. Genommen wird der Tag
        // mit den meisten Namen: an Tag zwei eines Grand Finals fehlt
        // gelegentlich ein Eintrag.
        const mitTeam = [...zeilenDazu]
          .sort((a2, b2) => b2.mitspieler.length - a2.mitspieler.length)[0];

        return {
          turnier: zeilenDazu[0].event.replace(/\s*-\s*Day\s*\d+$/i, ''),
          mitspieler: mitTeam.mitspieler,
          elims: n((w) => w.eliminations),
          damage: Math.round(n((w) => w.damageDealt)),
          builds: n((w) => w.woodBuildsPlaced) + n((w) => w.stoneBuildsPlaced)
            + n((w) => w.metalBuildsPlaced),
          mats: n((w) => w.woodFarmed) + n((w) => w.stoneFarmed)
            + n((w) => w.metalFarmed),
        };
      };

      /*
       * Die FNCS-Tafel und die Erfolge (lib/profilTafeln) - immer ueber alle
       * Zeiten, gleich welche Saison oben gewaehlt ist.
       */
      const [alleSzene, alleEpic, lanListen] = await Promise.all([
        verlauf(spieler).catch(() => []),
        epicVerlauf(spieler).catch(() => []),
        lanEintraege().catch(() => []),
      ]);
      mark('verlaufAlle');
      const profilZeilen: ProfilZeile[] = [
        ...alleSzene.map((z) => ({ windowId: z.windowId, season: z.season, titel: z.event, datum: z.datum ?? null, platz: z.platz ?? null, mitspieler: z.mitspieler ?? [] })),
        ...alleEpic.map((z) => ({ windowId: z.windowId, season: z.season, titel: z.titel, datum: z.datum ?? null, platz: z.platz ?? null, mitspieler: z.mitspieler ?? [] })),
      ];
      const lanFuerTafel = lanListen.map((e) => ({
        kennung: e.kennung, name: e.name, season: e.season, fenster: e.fenster,
        spieler: e.spieler.map((x) => ({ epicId: x.epicId, platz: x.platz })),
      }));
      const labelVon = (kennung: string) => mitLeerzeichen(saisonKurz(kennung));
      // Jede Saison mit einem FNCS-Finale in unseren eigenen Spieltagen (Epics Bestenlisten).
      const weitereFinals = [...new Set(verzeichnis
        .filter((e) => fncsFinalTag(e.windowId))
        .map((e) => e.season))];
      const solosFinals = [...new Set(verzeichnis.filter((e) => fncsSoloFinalTag(e.windowId)).map((e) => e.season))];
      const tafelRoh = fncsTafel({
        quelle: [], zeilen: profilZeilen, lan: lanFuerTafel, spieler,
        label: labelVon, solosFinals,
        kennungVon: (l) => kennungZu.get(l.replace(/\s+/g, '').toUpperCase()),
        weitereFinals,
      });
      /*
       * FNCS-Titel und Grand-Finals-Platzierungen - nur aus unseren eigenen Daten (17.11.2026): die Tafel oben, gebaut aus Epics Bestenlisten
       * der Grand Finals, die wir haben, und den LAN-Listen. Aeltere Finals ohne Epic-Bestenliste fehlen hier.
       */
      const fncs = tafelRoh.length ? {
        titel: tafelRoh.filter((z) => z.platz === 1).length,
        saisons: tafelRoh.filter((z) => z.platz > 0).map((z) => ({ saison: z.saison, platz: z.platz })),
      } : null;
      const fncsSiegeRoh = fncs
        ? await Promise.all(fncs.saisons.filter((x) => x.platz === 1)
          .map(async (x) => ({ saison: x.saison, ...(await fncsDetail(x.saison)) })))
        : [];

      /**
       * Die Mitspieler der FNCS-Siege mit Namen versehen.
       *
       * Sie kommen als Konto-Ids aus Epics Bestenliste; die Namen holt
       * dieselbe Zuordnung, die auch die Turnierliste benutzt.
       */
      mark('fncsDetail');
      const profileFuerSiege = await liesProfile();
      const szeneFuerSiege = await liesSzeneSpieler();
      const fncsSiege = await Promise.all(fncsSiegeRoh.map(async (x) => {
        const ids: string[] = (x as { mitspieler?: string[] }).mitspieler ?? [];
        const namen = await Promise.all(ids.map(async (id) => {
          const pr2 = profileFuerSiege.get(id);
          const sz2 = szeneFuerSiege.get(id);
          return {
            epicId: id,
            name: pr2?.anzeige || pr2?.name || sz2?.name || id.slice(0, 8),
            land: pr2?.land || sz2?.land || null,
          };
        }));
        return { ...x, mitspieler: namen };
      }));


      const erfolgeRoh = andereErfolge(profilZeilen, lanFuerTafel, spieler);
      const person = (id: string) => {
        const pr2 = profileFuerSiege.get(id);
        const sz2 = szeneFuerSiege.get(id);
        return { epicId: id, name: pr2?.anzeige || pr2?.name || sz2?.name || id.slice(0, 8), land: pr2?.land || sz2?.land || null };
      };
      const fncsTafelFertig = tafelRoh.map((z) => ({ ...z, mitspieler: z.mitspieler.map(person) }));
      const erfolge = erfolgeRoh.map((e) => ({ ...e, saisonName: saisonName(e.season), mitspieler: e.mitspieler.map(person) }));

      /**
       * Wo der Spieler im Feld steht - regional und weltweit.
       *
       * Das Vorbild fuehrt dafuer "Regional Ranking" und "Global Ranking".
       * Beide Zahlen lassen sich abzaehlen: die Liste nach Eliminierungen
       * sortieren und nachsehen, an welcher Stelle er steht. Regional heisst
       * dabei: unter denen mit derselben Heimatregion, nicht unter denen,
       * die zufaellig einmal dort angetreten sind.
       *
       * Gezaehlt wird ueber denselben Zeitraum, der oben gewaehlt ist - bei
       * "alle Saisons" also ueber das ganze Archiv.
       */
      mark('tafel');
      const heimatKarte = await heimatRegionen();
      mark('heimat');
      const meineRegion = heimatKarte.get(spieler) ?? '';
      const nachElims = [...alle].sort((a2, b2) => b2.elims - a2.elims);
      const rangGlobal = nachElims.findIndex((x) => x.epicId === spieler) + 1;
      const regional = nachElims.filter(
        (x) => (heimatKarte.get(x.epicId) ?? '') === meineRegion);
      const rangRegional = regional.findIndex((x) => x.epicId === spieler) + 1;

      const pr = (await liesProfile()).get(spieler);
      const rohZeilen = await verlauf(spieler, { saison, saisons, region });
      /*
       * Die Zahlen des gewaehlten Zeitraums - aus genau diesen Zeilen.
       *
       * Kein einziger Spieltag mehr als die Liste darunter zeigt, und kein
       * Spieltag weniger. Wer im Zeitraum nicht angetreten ist, bekommt
       * keine Summe; die Seite setzt dann Nullen.
       */
      /*
       * Auch ueber "alle Saisons" (Backlog D1, 16.11.2026): die Kopfzahlen aus denselben Zeilen, nicht aus der fertigen Gesamtliste. Die Liste
       * wird jeden Lauf neu gerechnet, die Akten mit den Zeilen nur, wenn ihre Schale in der Zeit fertig wird - am 16.11. lagen die Akten am
       * Release auf dem Stand vom 7.11., die Gesamtliste vom 16.11. Nachgezaehlt: 2.049 von 3.552 Konten zeigten im Profil oben mehr
       * Spieltage, Elims und Schaden, als die Turniere darunter zusammen ergaben (etwa 171 gegen 148 Spieltage, 1.842 gegen 1.405 Elims).
       * Nur wer gar keine Zeile hat, behaelt den Eintrag der Gesamtliste.
       */
      if (!ohneAuswahl || rohZeilen.length) {
        eintrag = rohZeilen.length
          ? summeAusVerlauf(spieler,
            alle.find((s) => s.epicId === spieler)?.name ?? '', rohZeilen)
          : undefined;
      }

      /**
       * Dazu die Spieltage, die nur Epic kennt.
       *
       * Die Quelle veroeffentlicht ein bis zwei Tage spaeter, manche Cups
       * gar nicht. Solange fehlte das Turnier im Profil ganz - obwohl es
       * gelaufen ist und Epic Platz und Mitspieler herausgibt. Diese Zeilen
       * tragen kein einziges Werteld: Schaden, Material und Bauteile kennt
       * Epic nicht, und die Eliminierungen dort gelten fuers ganze Team.
       */
      mark('verlauf');
      const rohEpic = await epicVerlauf(spieler, { saison, saisons, region });
      mark('epicVerlauf');

      /**
       * Die Mitspieler mit Namen und Flagge versehen.
       *
       * Im Abzug stehen nur Konto-Ids - Namen wechseln von Turnier zu
       * Turnier, die Id nicht. Der Anzeigename kommt deshalb erst hier
       * dazu, aus denselben Quellen wie beim Spieler selbst: gepflegtes
       * Profil, sonst die Szeneliste, sonst der Turniername.
       */
      const namensQuelle = await liesSzeneSpieler();
      const namensListe = await liesNamensverzeichnis();
      /*
       * Einmal laden, nicht je Mitspieler.
       *
       * Hier stand "(await liesProfile()).get(id)" in der Schleife ueber alle
       * Mitspieler aller Spieltage - und liesProfile fragt jedes Mal nach,
       * ob sich die Datei geaendert hat. Bei Vercel ist das eine Abfrage
       * an Supabase je Aufruf: hundert Mitspieler, zwanzig Sekunden.
       */
      const gepflegteProfile = await liesProfile();
      const nameZu = new Map<string, { name: string; land: string | null }>();
      /** Wer nirgends steht - fuer den lohnt die Nachfrage bei Epic. */
      const namenlos: string[] = [];
      for (const z of [...rohZeilen, ...rohEpic]) {
        for (const id of z.mitspieler) {
          if (nameZu.has(id)) continue;
          const pr2 = gepflegteProfile.get(id);
          const sz2 = namensQuelle.get(id);
          const ausArchiv = alle.find((x) => x.epicId === id)?.name;
          const gefunden = pr2?.anzeige || pr2?.name || sz2?.name || ausArchiv
            || namensListe.get(id);
          if (!gefunden) namenlos.push(id);
          nameZu.set(id, {
            name: gefunden || id.slice(0, 8),
            land: pr2?.land || sz2?.land || null,
          });
        }
      }

      /*
       * Und wer dann immer noch keinen Namen hat, wird bei Epic erfragt.
       *
       * In einem offenen Duos-Cup steht neben einem Profi irgendein Konto,
       * das keine unserer Listen kennt - im Profil stand dort dann
       * "0C54DF68". Epics Kontodienst nennt den aktuellen Anzeigenamen, und
       * genau dafuer ist er da; abgefragt werden alle offenen Ids in einem
       * Zug, und die Antwort haelt der Prozess vor. Bleibt die Antwort aus,
       * steht wieder die gekuerzte Id da - erfunden wird nichts.
       */
      if (namenlos.length) {
        try {
          const { token } = await getToken();
          const aufgeloest = await loeseNamenAuf(namenlos, token);
          for (const [id, name] of Object.entries(aufgeloest)) {
            if (!name || name === id.slice(0, 8)) continue;
            const vorher = nameZu.get(id);
            nameZu.set(id, { name, land: vorher?.land ?? null });
          }
        } catch { /* ohne Epic-Anmeldung bleibt die gekuerzte Id stehen */ }
      }
      /*
       * Dazu das Preisgeld je Spieltag, wo eine Regel gepflegt ist - siehe
       * lib/preisgeld. Abgeleitet aus Platz beziehungsweise Punkten; wo
       * keine Regel steht, bleibt es null.
       */
      mark('namen');
      const lanDesSpielers = await lanErgebnisse(spieler);
      const zeilen = await Promise.all(rohZeilen.map(async (z) => ({
        ...z,
        // Bei einer LAN kennt Epics Bestenliste nur Turnierkonten - der
        // Platz kommt aus der LAN-Datei.
        platz: z.platz ?? lanDesSpielers.find((l) => l.fenster === z.windowId)?.platz ?? null,
        lan: (await lanEintraege()).find((l) => l.fenster === z.windowId
          || l.fenster.replace(/_Day\d+$|_Finals_Day\d+$/i, '') === z.windowId.replace(/_Day\d+$|_Finals_Day\d+$/i, ''))
          ? { name: (await lanEintraege()).find((l) => l.fenster.split('_')[0] === z.windowId.split('_')[0])?.name ?? null,
              ort: (await lanEintraege()).find((l) => l.fenster.split('_')[0] === z.windowId.split('_')[0])?.ort ?? null }
          : null,
        verdienst: (await verdienst({
          windowId: z.windowId, region: z.region, name: z.event,
          platz: z.platz, punkte: z.punkte, epicId: spieler,
        }))?.betrag ?? null,
        mitspieler: z.mitspieler.map((id) => ({
          epicId: id,
          name: nameZu.get(id)?.name ?? id.slice(0, 8),
          land: nameZu.get(id)?.land ?? null,
        })),
      })));

      const epicZeilen = await Promise.all(rohEpic.map(async (z) => ({
        ...z,
        verdienst: z.verdienstArchiv ?? (await verdienst({
          windowId: z.windowId, region: z.region, name: z.titel,
          platz: z.platz, punkte: z.punkte, epicId: spieler,
        }))?.betrag ?? null,
        mitspieler: z.mitspieler.map((id) => ({
          epicId: id,
          name: nameZu.get(id)?.name ?? id.slice(0, 8),
          land: nameZu.get(id)?.land ?? null,
        })),
      })));

      mark('verdienst');
      /**
       * Ein Bild je Saison fuer die Bannerzeile ueber der Turnierliste.
       *
       * Zuerst stand dort die Grafik irgendeines Cups aus der Saison. Das war
       * falsch: ueber "Chapter 7 Season 3" prangte das Bild der Reload
       * Championship, und wer die Seite liest, haelt das fuer die Saison.
       *
       * Eine echte Saisongrafik gibt Epic nicht heraus. Deshalb kommt sie
       * jetzt aus public/saisonbilder/ - dort eine Datei S41.jpg oder
       * CH7S3.jpg ablegen, und sie erscheint. Liegt nichts da, bleibt das
       * Banner ohne Bild, statt ein fremdes zu zeigen.
       */
      const saisonBilder: Record<string, string | null> = {};
      const ORDNER = path.join(process.cwd(), 'public', 'saisonbilder');
      for (const kennung of new Set(
        [...zeilen, ...epicZeilen].map((z) => z.season))) {
        const kurz = saisonKurz(kennung);
        let gefunden: string | null = null;
        for (const stamm of [kennung, kurz]) {
          for (const endung of ['jpg', 'jpeg', 'png', 'webp']) {
            try {
              await fs.access(path.join(ORDNER, `${stamm}.${endung}`));
              gefunden = `/saisonbilder/${stamm}.${endung}`;
              break;
            } catch { /* weiter suchen */ }
          }
          if (gefunden) break;
        }
        saisonBilder[kennung] = gefunden;
      }
      /*
       * Auch ohne Zeile im Archiv der Quelle ein Profil.
       *
       * Die Quelle veroeffentlicht je Spieltag nur die besten hundert, und
       * fuer die laufende Saison bisher ueberhaupt nur die Finals. Wer
       * ausserhalb stand, hatte damit keinen Eintrag - und das Profil
       * meldete "In diesem Zeitraum ist dieser Spieler nicht angetreten",
       * obwohl Epic zehn Spieltage von ihm fuehrt.
       *
       * Der Ersatzeintrag traegt ausschliesslich, was Epic wirklich hergibt:
       * wie viele Spieltage und wie viele Matches. Schaden, Material und
       * Bauteile kennt Epic nicht, und die Eliminierungen dort gelten fuers
       * ganze Team - sie stehen deshalb gar nicht darin, statt als Null zu
       * erscheinen. "nurEpic" sagt der Oberflaeche, woran sie ist.
       */
      const szeneNamen = await liesSzeneSpieler();
      const grundlage = eintrag ?? (epicZeilen.length ? {
        epicId: spieler,
        name: szeneNamen.get(spieler)?.name || (await kreisKarte()).get(spieler)?.name || (await aktuelleNamen())[spieler] || spieler.slice(0, 8),
        namen: [] as string[],
        regionen: [...new Set(epicZeilen.map((z) => z.region).filter(Boolean))],
        events: epicZeilen.length,
        matches: epicZeilen.reduce((a, z) => a + (z.matches ?? 0), 0),
        nurEpic: true,
      } : null);

      return NextResponse.json({
        success: true, quelle: QUELLE,
        spieler: grundlage ? {
          ...grundlage,
          anzeige: pr?.anzeige || pr?.name
            || szeneNamen.get(spieler)?.name || grundlage.name,
          gepflegt: Boolean(pr?.anzeige || pr?.name),
          land: pr?.land || szeneNamen.get(spieler)?.land || null,
          x: pr?.x ?? null,
          bild: (await liesBilder()).get(spieler)?.gross ?? null,
          heimat: (await heimatRegionen()).get(spieler) ?? '',
        } : null,
        perzentile,
        rang: rangGlobal > 0 ? {
          global: rangGlobal, globalVon: nachElims.length,
          regional: rangRegional > 0 ? rangRegional : null,
          regionalVon: regional.length,
          region: meineRegion,
          /*
           * Der Rang zaehlt ueber das ganze Archiv, auch wenn oben ein
           * Zeitraum gewaehlt ist - er kommt aus der fertigen Gesamtliste.
           * Die Oberflaeche schreibt das dazu, statt es zu verschweigen.
           */
          alleSaisons: true,
        } : null,
        tagesbest,
        fncsSiege,
        // LAN-Ergebnisse mit Preisgeld - Summit, Reload Elite Championship, Globals.
        lan: lanDesSpielers,
        saisonBilder,
        saisonNamen: Object.fromEntries(
          [...new Set([...zeilen, ...epicZeilen].map((z) => z.season))]
            .map((k) => [k, saisonName(k)])),
        fncs,
        fncsTafel: fncsTafelFertig,
        erfolge,
        verlauf: zeilen,
        epicZeilen,
        messung: (mark('ende'), messung),
      });
    }

    // Sortieren nach dem verlangten Feld. Unbekanntes faellt auf die
    // Eliminierungen zurueck, statt eine leere Liste zu liefern.
    const feld = (['elims', 'damage', 'matches', 'headshots', 'hits', 'assists',
      'quote', 'genauigkeit', 'mats', 'builds', 'timeAlive', 'elimsProMatch',
      'damageProMatch', 'events'].includes(sortieren) ? sortieren : 'elims') as
      keyof typeof alle[number];

    const gefiltert = suche
      ? alle.filter((s) => s.namen.some((n) => n.toLowerCase().includes(suche)))
      : alle;

    // Quoten mit Mindestzahl an Matches wie auf der Startseite (mindestFuer) - die Grenze aus der ganzen Gruppe, nicht aus den Suchtreffern.
    const mindestMatches = mindestFuer(alle as unknown as Array<Record<string, unknown>>, feld as string);
    const genug = (z: { matches: number }) => mindestMatches === null || z.matches >= mindestMatches;
    const sortiert = [...gefiltert].sort((a, b) =>
      Number(genug(b)) - Number(genug(a)) || Number(b[feld]) - Number(a[feld]));

    // Gleichzeitig statt nacheinander - nach einem Neustart wartete jede Datei auf die vorige.
    const [gepflegt, bildZu, heimat, szene] = await Promise.all([liesProfile(), liesBilder(), heimatRegionen(), liesSzeneSpieler()]);
    const mitProfil = sortiert.slice(0, grenze).map((s) => {
      const pr = gepflegt.get(s.epicId);
      const sz = szene.get(s.epicId);
      return {
        ...s,
        anzeige: pr?.anzeige || pr?.name || sz?.name || s.name,
        // Von Hand gesetzt? Dann wird der Name unveraendert gezeigt - kein
        // Abschleifen, keine Sonderzeichen-Kosmetik.
        gepflegt: Boolean(pr?.anzeige || pr?.name),
        land: pr?.land || sz?.land || null,
        x: pr?.x ?? null,
        bild: bildZu.get(s.epicId)?.pfad ?? null,
        echtesFoto: bildZu.get(s.epicId)?.echt ?? false,
        // Nicht die Region des Spieltags, sondern die des Kontos.
        heimat: heimat.get(s.epicId) ?? s.regionen[0] ?? '',
      };
    });

    /*
     * Solo Clutch Points eines Spieltags, wo sie gerechnet sind
     * (scripts/clutch-berechnen.mjs, aus Epics Server-Replays). Die Replays
     * fuehren bei einem LAN die Turnierkonten - die Zuordnung zu den echten
     * Konten kommt aus lib/lanKonten.
     */
    let clutchDa = false;
    // Aus den Server-Replays gerechnet, wo vorhanden (scripts/clutch-berechnen.mjs).
    const clutchFenster = event ? [event] : events;
    if (clutchFenster.length) {
      const { liesLanKonten } = await import('@/lib/lanKonten');
      const lan = await liesLanKonten();
      const je = new Map<string, number>();
      for (const w of clutchFenster) {
        const c = await liesClutch<{ summe?: Record<string, number> }>(w).catch(() => null);
        if (!c?.summe) continue;
        clutchDa = true;
        for (const [id, pkt] of Object.entries(c.summe)) {
          const e = lan[id]?.echt ?? id;
          je.set(e, (je.get(e) ?? 0) + pkt);
        }
      }
      if (clutchDa) for (const z of mitProfil) (z as Record<string, unknown>).clutch = je.get(z.epicId) ?? 0;
    }

    return NextResponse.json({
      success: true,
      quelle: QUELLE,
      spieltage,
      gesamt: gefiltert.length,
      sort: feld,
      mindestMatches,
      clutch: clutchDa,
      spieler: mitProfil,
    });
  } catch (fehler) {
    return NextResponse.json(
      { success: false, error: (fehler as Error).message }, { status: 424 });
  }
}

/** Fuer alle gleich - Vercels Zwischenspeicher beantwortet Wiederholungen (lib/zwischenspeicher). */
/*
 * Clutch-Suche und -Blaettern (chef-27): "&clutch=suche&q=<name>" liefert hoechstens 50 Treffer samt Rang in der ganzen Liste,
 * "&clutch=seite&ab=<n>" hundert Zeilen ab der n-ten (0 = erste). Vorher lud die Seite dafuer die ganze Liste (rund 3 MB) in den
 * Browser. Geschnitten wird aus derselben Antwort wie "&clutch=alle" - die liegt vorgerechnet in der Ablage, also gibt es hier
 * nichts Neues vorzurechnen, und Suche und "Details" zeigen genau dieselben Zahlen. Die Liste bleibt fuenf Minuten im Speicher.
 */
type ClutchZeileAus = { anzeige?: string; name?: string } & Record<string, unknown>;
type ClutchAlle = { success?: boolean; error?: string; quelle?: string; saison?: string;
  clutch?: { zeilen?: ClutchZeileAus[] } & Record<string, unknown> };
const clutchVorrat = new Map<string, { bis: number; wert: ClutchAlle }>();
const clutchLaedt = new Map<string, Promise<ClutchAlle | null>>();

async function clutchTeil(request: Request, modus: 'suche' | 'seite'): Promise<Response> {
  const url = new URL(request.url);
  /*
   * Schluessel nur aus der Saison (17.11.2026): vorher war es die ganze Abfrage ohne q/ab - jeder Zusatz (?x=1) lud die ganze Liste neu,
   * und gleichzeitige Anfragen luden sie je fuer sich. Jetzt eine Ladung je Saison zugleich, hoechstens drei Saisons im Vorrat.
   */
  const saison = url.searchParams.get('saison') ?? '';
  const alleUrl = new URL('/api/szene-stats', url);
  alleUrl.searchParams.set('ansicht', 'start');
  if (saison) alleUrl.searchParams.set('saison', saison);
  alleUrl.searchParams.set('clutch', 'alle');
  const key = saison || '-';
  const gemerkt = clutchVorrat.get(key);
  let wert: ClutchAlle | null = gemerkt && gemerkt.bis > Date.now() ? gemerkt.wert : null;
  if (!wert) {
    let laden = clutchLaedt.get(key);
    if (!laden) {
      laden = (async () => {
        let w: ClutchAlle | null;
        try {
          const r = await GET(new Request(alleUrl.toString(), { headers: request.headers }));
          w = await r.json() as ClutchAlle;
        } catch {
          w = null;
        }
        if (w?.success && Array.isArray(w.clutch?.zeilen)) {
          if (w.clutch!.zeilen!.length > CLUTCH_HOECHSTENS) {
            w.clutch!.gesamt = typeof w.clutch!.gesamt === 'number' ? w.clutch!.gesamt : w.clutch!.zeilen!.length;
            w.clutch!.zeilen = w.clutch!.zeilen!.slice(0, CLUTCH_HOECHSTENS);
          }
          clutchVorrat.delete(key);
          clutchVorrat.set(key, { bis: Date.now() + 15 * 60_000, wert: w });
          while (clutchVorrat.size > 3) clutchVorrat.delete(clutchVorrat.keys().next().value as string);
        }
        return w;
      })().finally(() => { clutchLaedt.delete(key); });
      clutchLaedt.set(key, laden);
    }
    wert = await laden;
  }
  // Erwartbare Fehler: 200 mit "error" (der Lastverteiler macht aus 5xx eine Fehlerseite).
  if (!wert?.success || !Array.isArray(wert.clutch?.zeilen)) {
    return NextResponse.json({ success: false, error: wert?.error || 'Die Clutch-Liste ist gerade nicht erreichbar.' });
  }
  const { zeilen, ...rest } = wert.clutch!;
  const alle = zeilen as ClutchZeileAus[];
  const kopf = { success: true, quelle: wert.quelle, saison: wert.saison };
  if (modus === 'suche') {
    // Wie bisher im Browser: Kleinschreibung, "enthaelt" im angezeigten Namen; Rang = Platz in der ganzen Liste.
    const klein = (url.searchParams.get('q') ?? '').trim().toLowerCase();
    const treffer = klein.length < 2 ? [] : alle
      .map((z, i) => ({ z, rang: i + 1 }))
      .filter((x) => String(x.z.anzeige ?? x.z.name ?? '').toLowerCase().includes(klein))
      .slice(0, 50);
    return NextResponse.json({ ...kopf, clutch: { ...rest, gesamt: alle.length, treffer } }, {
      headers: { 'Cache-Control': CDN_FRIST } });
  }
  const ab = Math.max(0, Math.floor(Number(url.searchParams.get('ab'))) || 0);
  return NextResponse.json({ ...kopf, clutch: { ...rest, gesamt: alle.length, ab, zeilen: alle.slice(ab, ab + 100) } }, {
    headers: { 'Cache-Control': CDN_FRIST } });
}

export async function GET(request: Request) {
  {
    const p = new URL(request.url).searchParams;
    const modus = p.get('clutch');
    if (p.get('ansicht') === 'start' && (modus === 'suche' || modus === 'seite')) return clutchTeil(request, modus);
  }
  const antwort = await holeRoh(request);
  /*
   * Fertige Antworten aus der Zeit vor den kleinen Fotos tragen noch die Adresse des Originals
   * (bis 600 KB je Foto). Listen und Karten bekommen hier die kleine Fassung; das Profil eines
   * Spielers ("spieler=") zeigt sein Foto gross und bleibt, wie es ist.
   */
  if (antwort.ok && (antwort.headers.get('content-type') ?? '').includes('json')) {
    const roh = await antwort.text();
    // Gesperrte alte Fotos (17.11.2026, lib/fotoSperre.mjs) werden zu null - auch im Profil ("spieler="), das sonst unberuehrt bleibt.
    const text = fotosImJsonSperren(new URL(request.url).searchParams.has('spieler') ? roh : roh.replace(
      /"(bild|img)":"\/spielerbilder\/([A-Za-z0-9._-]+)\.(?:jpe?g|png)"/gi,
      (_m, feld: string, name: string) => `"${feld}":"/spielerbilder-klein/${name}.webp"`)
      // ... und das Kennzeichen des Foto-Inhalts dazu, damit ein neu zugeschnittenes Foto nicht Stunden im Browser haengt (lib/spielerbildKlein).
      .replace(/"(bild|img|pfad|gross)":"(\/spielerbilder(?:-klein)?\/[^"?]+)"/g,
        (_m, feld: string, url: string) => `"${feld}":"${standAnhaengen(url)}"`));
    const koepfe = new Headers(antwort.headers);
    koepfe.delete('content-length');
    /*
     * Und die Fotos von jetzt (17.11.2026, lib/aktuelleFotos): die Listen ueber das ganze Archiv (Preisgeld 2026, Startansicht) rechnet nur der
     * stuendliche Lauf - ein danach freigegebenes Foto (Vico, Pixie, SwizzY) stand bis dahin als null in der Antwort.
     */
    const aktuell = antwort.status === 200 ? await fotosImTextEinsetzen(text, new URL(request.url).searchParams.has('spieler')) : text;
    return zwischenspeichern(new NextResponse(aktuell, { status: antwort.status, headers: koepfe }), 60);
  }
  return zwischenspeichern(antwort, 60);
}
