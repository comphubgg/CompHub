import type { Speicher } from '@/lib/ablage';
import { promises as platte } from 'fs';
import path from 'path';
import { DATEN_ORT } from '@/lib/datenOrt';
import { tagFuer as tagFuerRegel, tagsFuer as tagsFuerRegel } from '@/lib/releaseTags.mjs';

/*
 * Die zweite Ablage: GitHub Releases.
 *
 * Alles, was der Laufrechner erzeugt (fertige Antworten, Akten, Spieltage,
 * Werte der Szene, Tabellen), liegt zusaetzlich als Datei an einem Release
 * des Projekts - kostenlos, ohne Karte, ueber GitHubs CDN von ueberall
 * lesbar. Die Seite liest diese Dinge zuerst von dort und erst dann aus
 * Supabase.
 *
 * Der Grund: am 16. September 2026 war die Datenbank bei Supabase dreimal
 * am Tag nicht erreichbar, und mit ihr stand die ganze Seite - obwohl sich
 * keine dieser Zahlen oefter als stuendlich aendert. Der Betreiber: "Sie
 * darf nicht einfach auf einmal offline sein." Eine Stoerung dort trifft
 * jetzt nur noch, was die Seite selbst schreibt (Konten, Profile, Overlays),
 * nicht mehr die Statistik.
 *
 * Geloescht wird bei Supabase nichts; es ist die Zweitkopie und der
 * Rueckfall, wenn eine Datei am Release fehlt.
 *
 * Namen: ein Release-Anhang darf keine Schraegstriche und keine
 * Gleichheitszeichen tragen, GitHub wuerde sie stillschweigend durch Punkte
 * ersetzen. Darum "/" -> "__" und "=" -> "-eq-", in beide Richtungen
 * eindeutig (siehe anhangName / ablageName).
 *
 * Akten: achttausend kleine Dateien waeren achttausend Anhaenge. Sie liegen
 * deshalb in 256 Buendeln nach den ersten zwei Zeichen der Konto-Id
 * ("akten__3f.json" = { "<id>": Akte, ... }); ein Profil liest ein Buendel
 * von etwa einem halben Megabyte.
 */

/** Wo die Anhaenge liegen. Ueberschreibbar, falls das Projekt umzieht. */
const REPO = process.env.COMPHUB_GITHUB_REPO || 'comphubgg/CompHub';

/*
 * Ein Release traegt nur tausend Anhaenge (GitHub lehnt darueber mit
 * "Validation Failed" ab). Deshalb je Ordner ein eigenes Release, und bei den
 * grossen Ordnern ab Saison 42 je Saison eins; der Tag ergibt sich aus dem
 * Namen der Datei. Eine Regel fuer Seite und Skripte: lib/releaseTags.mjs.
 */
export const tagFuer: (name: string) => string = tagFuerRegel;
const tagsFuer: (name: string) => string[] = tagsFuerRegel;
const basis = (tag: string) => `https://github.com/${REPO}/releases/download/${tag}/`;

/**
 * Wie lange eine Anfrage hoechstens dauern darf.
 *
 * Dreissig Sekunden, nicht acht: seit die Replay-Auswertungen hier liegen
 * (bis fuenfzig Megabyte je Spieltag), braucht ein grosser Anhang laenger
 * als eine kleine Antwort.
 */
const LESEN_MS = 30_000;

/**
 * Was am Release liegt - alles, was der Laufrechner schreibt. Alles andere
 * (Konten, Profile, Overlays, Fotos, Sperren) gehoert Supabase allein.
 */
const AM_RELEASE: Array<RegExp> = [
  // Nicht die Turnierliste (catalog_): die schreibt die Seite selbst alle
  // zehn Minuten frisch von Epic, ein stuendlicher Stand waere ein Rueckschritt.
  // Und nicht die Antwort je Spieler (szene_spieler=...): die rechnet die
  // Seite in Sekunden aus der Akte, und ein Stand von gestern am Release
  // wuerde zuerst ausgeliefert - mit den Zahlen von gestern.
  /^antworten\/(?!catalog_|szene_spieler=|szene_ansicht=profil)/,
  /^akten\//,
  /^epic-spieltage\//,
  /^platzierungen\//,
  /^spieler-kreis\//,
  /^tournament-leaderboards\//,
  /^power-rankings\//,
  // Die ausgewerteten Replays (je Spieltag ein _aggregat.json, bis zu
  // fuenfzig Megabyte): seit dem 22.9.2026 nur noch hier, siehe nurRelease.
  /^replays\//,
  // Solo Clutch Points je Spieltag (scripts/clutch-berechnen.mjs).
  /^clutch\//,
  /^clutch-je\//,
  /^clutch-tief(-je)?\//,
  /^replay-voll\//,
  /^replays-schlank\//,
  // Das Archiv der Scrims (scripts/scrims-holen.mjs) - nur hier, nie in Supabase.
  /^scrims\//,
  /^(verdienst-archiv|elims-archiv|elims-summen-alt|preisgeld-tabellen|wertung-tabellen|preisgelder|lan-preisgelder|epic-namen|cup-archiv|prognose-felder|lan-konten|fncs-endspiele|team-verlauf|waffen-bilder)\.json$/,
  // Vom Betreiber gepflegt, von der Seite viel gelesen: als Rueckfall, wenn
  // Supabase nicht antwortet. Gelesen wird zuerst die lebende Kopie dort.
  /^(prognosen|turnier-karten|karten-vorlagen|alte-maps|maps-bild|spieler-profile|spielerbilder|spieler-namen|orgtags|galerie)\.json$/,
];

export function amRelease(name: string): boolean {
  return AM_RELEASE.some((m) => m.test(name));
}

/*
 * Was Supabase gar nicht mehr sieht - weder gelesen noch geschrieben.
 *
 * Am 22.9.2026 sperrte Supabase das Projekt: fuenf Gigabyte Datenverkehr im
 * Monat, das kostenlose Kontingent, waren aufgebraucht. Verbraucht hatten
 * sie nicht die Konten und Tierlists, sondern das Gerechnete: die
 * Replay-Auswertungen (bis fuenfzig Megabyte je Spieltag, bei jedem Klick
 * auf die Runden eines Cups), der Cup-Katalog (jede Minute je Instanz) und
 * der stuendliche Lauf, der sich seinen ganzen Stand aus Supabase holte.
 * Der Betreiber: "nur das Noetigste, dort soll immer nur das Noetigste ab
 * jetzt sein." Das Noetigste ist, was Nutzer und Betreiber auf der Seite
 * selbst schreiben. Alles, was ein Lauf ausrechnet, liegt nur noch am
 * Release - GitHubs CDN kennt kein Kontingent.
 */
const NUR_RELEASE: Array<RegExp> = [
  /^antworten\/(?!catalog_|szene_spieler=|szene_ansicht=profil)/,
  /^akten\//,
  /^epic-spieltage\//,
  /^platzierungen\//,
  /^spieler-kreis\//,
  /^tournament-leaderboards\//,
  /^power-rankings\//,
  /^replays\//,
  // Solo Clutch Points je Spieltag (scripts/clutch-berechnen.mjs).
  /^clutch\//,
  /^clutch-je\//,
  /^clutch-tief(-je)?\//,
  /^replay-voll\//,
  /^replays-schlank\//,
  /^scrims\//,
  /^(verdienst-archiv|elims-archiv|elims-summen-alt|preisgeld-tabellen|wertung-tabellen|prognose-felder|lan-konten|fncs-endspiele|team-verlauf|waffen-bilder)\.json$/,
];

export function nurRelease(name: string): boolean {
  return NUR_RELEASE.some((m) => m.test(name));
}

/*
 * Was zuerst vom Release kommt: einzelne Dateien, die eine Seite fuer sich
 * liest - fertige Antworten, Akten, die grossen Einzeldateien. Ganze Ordner
 * (Spieltage, Werte der Szene) liest die Seite weiter zuerst aus Supabase,
 * weil die Tabelle dort einen Ordner in einer Anfrage liefert; das Release
 * kann nur Datei fuer Datei und ist dort der Rueckfall.
 */
const ZUERST: Array<RegExp> = [
  /^antworten\/(?!catalog_|szene_spieler=|szene_ansicht=profil)/,
  /^akten\//,
  /^replays\//,
  // Solo Clutch Points je Spieltag (scripts/clutch-berechnen.mjs).
  /^clutch\//,
  /^clutch-tief(-je)?\//,
  /^replay-voll\//,
  /^replays-schlank\//,
  /^(verdienst-archiv|elims-archiv|elims-summen-alt|preisgeld-tabellen|wertung-tabellen|preisgelder|lan-preisgelder|epic-namen|cup-archiv|prognose-felder|lan-konten|fncs-endspiele|team-verlauf|waffen-bilder)\.json$/,
];

export function releaseZuerst(name: string): boolean {
  return ZUERST.some((m) => m.test(name));
}

/** Aus dem Ablage-Namen der Name des Anhangs. */
export function anhangName(name: string): string {
  return name.replace(/\//g, '__').replace(/=/g, '-eq-');
}

/** Und zurueck. */
export function ablageName(anhang: string): string {
  return anhang.replace(/-eq-/g, '=').replace(/__/g, '/');
}

/** Akten liegen gebuendelt: die Datei zur Id und die Id in der Datei. */
export function aktenBuendel(name: string): { buendel: string; id: string } | null {
  const m = name.match(/^akten\/([0-9a-f]{32})\.json$/i);
  if (!m) return null;
  return { buendel: `akten__${m[1].slice(0, 2).toLowerCase()}.json`, id: m[1].toLowerCase() };
}

/* ------------------------------------------------------------ Lesen */

/** Kurzer Vorrat je Vorgang: dieselbe Datei nicht zweimal in einer Minute holen. */
const vorrat = new Map<string, { bis: number; wert: Buffer | null; tag?: string }>();
const VORRAT_MS = 60_000;
/*
 * Abgelaufen heisst nicht weg (16.11.2026, Betreiber: "die Seiten laden zu langsam").
 *
 * Bis hierhin wartete nach Ablauf der Minute der naechste Besucher, bis GitHub die Datei noch einmal geliefert hatte - bei den grossen Antworten
 * (mehrere Megabyte) eine bis drei Sekunden, und das jede Minute aufs Neue. Jetzt kommt eine abgelaufene Kopie sofort, und die Datei wird im
 * Hintergrund neu geholt (stale-while-revalidate): wer eine Minute nach dem Vorgaenger kommt, sieht hoechstens dessen Stand, wartet aber nicht.
 * Nur bis VERALTET_MS nach dem Holen - was laenger niemand gelesen hat, wird wie bisher abgewartet. Gleichzeitige Abrufe derselben Datei teilen
 * sich einen (vorher holte jeder Besucher seine eigene Kopie).
 */
const VERALTET_MS = 30 * 60_000;
const geholtAm = new Map<string, number>();
const unterwegs = new Map<string, Promise<Buffer | null>>();
/*
 * Und nie mehr als das hier im Speicher.
 *
 * Abgelaufene Eintraege wurden bis zum 29.9.2026 nie entfernt, nur
 * ueberschrieben. Jedes geoeffnete Profil holt ein Aktenbuendel von rund
 * zwei Megabyte - nach hundert Profilen lagen zweihundert Megabyte alter
 * Buendel im Speicher, und der Server (512 MB bei Render) starb. Genau dann
 * hing das Profil im Ladeschirm, und die ganze Seite gab 502.
 *
 * Bewusst weiter 40 MB (16.11.2026): der Server wuchs an diesem Tag nach jedem Start binnen Minuten auf ueber 5 GB und startete neu - auch ohne
 * diese Aenderungen (gemessen ueber /api/stand). Solange das nicht geklaert ist, kommt hier kein Speicher dazu. Eine Datei ueber 40 MB bleibt nie liegen.
 */
const VORRAT_BYTES = 40 * 1024 * 1024;
const VORRAT_DATEI_BYTES = 40 * 1024 * 1024;
function vorratAufraeumen(jetzt: number) {
  let summe = 0;
  for (const [k, v] of vorrat) {
    if ((geholtAm.get(k) ?? 0) + VERALTET_MS <= jetzt) { vorrat.delete(k); geholtAm.delete(k); continue; }
    summe += v.wert?.length ?? 0;
  }
  // Immer noch zu viel: die aeltesten zuerst (die Map haelt die Reihenfolge).
  for (const [k, v] of vorrat) {
    if (summe <= VORRAT_BYTES) break;
    summe -= v.wert?.length ?? 0;
    vorrat.delete(k);
    geholtAm.delete(k);
  }
}

/*
 * Die letzte gute Kopie jedes Anhangs auf der Platte (8.11.2026: GitHubs Ablage antwortete eine Weile auf jeden Abruf mit 504, die Startseite zeigte bei Spieltagen, Saisons
 * und Regionen nur Striche). Antwortet GitHub mit einem Fehler oder gar nicht, gilt diese Kopie - lieber ein Stand von vorhin als gar keiner. Nur bis 40 MB je Datei.
 */
const KOPIEN = path.join(DATEN_ORT, '.release-kopien');
const kopieName = (tag: string, anhang: string) => path.join(KOPIEN, `${tag}__${anhang}`.replace(/[^A-Za-z0-9._=-]/g, '_'));
async function letzteKopie(tag: string, anhang: string): Promise<Buffer | null> {
  try { return await platte.readFile(kopieName(tag, anhang)); } catch { /* dann der Datenordner */ }
  // Zuletzt der Datenordner des Rechners (aelter, aber besser als Striche).
  try { return await platte.readFile(path.join(DATEN_ORT, ablageName(anhang))); } catch { return null; }
}

/** Wie lange eine Kopie nach einem 404 noch gilt (siehe holeAnhangNeu). */
const ERSATZ_404_MS = 30 * 60_000;
async function juengereKopie(anhang: string, tag: string, jetzt: number): Promise<Buffer | null> {
  const imSpeicher = vorrat.get(anhang);
  if (imSpeicher?.wert && imSpeicher.tag === tag && jetzt - (geholtAm.get(anhang) ?? 0) < ERSATZ_404_MS) return imSpeicher.wert;
  try {
    const st = await platte.stat(kopieName(tag, anhang));
    if (jetzt - st.mtimeMs < ERSATZ_404_MS) return await platte.readFile(kopieName(tag, anhang));
  } catch { /* keine Kopie - dann fehlt die Datei wirklich */ }
  return null;
}

async function holeAnhang(anhang: string, tag: string): Promise<Buffer | null> {
  const jetzt = Date.now();
  const da = vorrat.get(anhang);
  if (da && da.bis > jetzt) return da.wert;
  // Abgelaufen, aber noch nicht zu alt: sofort die Kopie, frisch geholt wird im Hintergrund (siehe VERALTET_MS) - zuerst aus dem verlangten
  // Release, und fehlt die Datei dort, aus dem, von dem die Kopie stammt (Saison-Release vor dem alten, wie in lies).
  if (da?.wert && jetzt - (geholtAm.get(anhang) ?? 0) < VERALTET_MS) {
    const herkunft = da.tag;
    void geteilt(anhang, tag)
      .then((w) => (w === null && herkunft && herkunft !== tag ? geteilt(anhang, herkunft) : w))
      .then((w) => { if (w === null && vorrat.get(anhang) === da) { vorrat.delete(anhang); geholtAm.delete(anhang); } })
      .catch(() => { /* die Kopie bleibt */ });
    return da.wert;
  }
  return geteilt(anhang, tag);
}

/** Ein Abruf je Datei und Release zugleich - wer dazukommt, wartet auf denselben. */
function geteilt(anhang: string, tag: string): Promise<Buffer | null> {
  const schluessel = `${tag}|${anhang}`;
  let l = unterwegs.get(schluessel);
  if (!l) {
    l = holeAnhangNeu(anhang, tag).finally(() => { unterwegs.delete(schluessel); });
    unterwegs.set(schluessel, l);
  }
  return l;
}

function merke(anhang: string, wert: Buffer, jetzt: number, tag: string) {
  vorrat.delete(anhang);
  if (wert.length > VORRAT_DATEI_BYTES) { geholtAm.delete(anhang); return; }
  vorrat.set(anhang, { bis: jetzt + VORRAT_MS, wert, tag });
  geholtAm.set(anhang, jetzt);
  vorratAufraeumen(jetzt);
}

async function holeAnhangNeu(anhang: string, tag: string): Promise<Buffer | null> {
  const jetzt = Date.now();
  let r: Response;
  try {
    r = await fetch(basis(tag) + encodeURIComponent(anhang), {
      redirect: 'follow', cache: 'no-store', signal: AbortSignal.timeout(LESEN_MS),
    });
  } catch (e) {
    const kopie = await letzteKopie(tag, anhang);
    if (kopie) return kopie;
    throw e;
  }
  let wert: Buffer | null;
  if (r.status === 404) {
    /*
     * 404 nach einer Kopie von vorhin heisst meist: die Datei wird gerade ersetzt (1.12.2026). scripts/ablage-github.mjs laedt die neue Fassung als
     * "<name>.neu" hoch, loescht die alte und benennt dann um - dazwischen fehlt der Name ein, zwei Sekunden. Genau dort las die Seite die
     * Spielerwerte des Performance Evaluation All Cup EU und meldete "werden gerade ausgewertet: 3.069 / 3.069" ohne Tabelle. Deshalb gilt die
     * letzte Kopie aus diesem Release noch eine halbe Stunde (im Speicher oder auf der Platte) - nicht gemerkt, der naechste Abruf fragt wieder.
     * Ist die Datei wirklich weg, faellt sie spaetestens dann heraus.
     */
    wert = await juengereKopie(anhang, tag, jetzt);
    if (wert) return wert;
  } else if (!r.ok) {
    // Die Kopie im Speicher ist juenger als die auf der Platte (die wird hoechstens alle zehn Minuten geschrieben): die bleibt eine Minute.
    const imSpeicher = vorrat.get(anhang);
    if (imSpeicher?.wert && imSpeicher.tag === tag) { imSpeicher.bis = jetzt + VORRAT_MS; return imSpeicher.wert; }
    const kopie = await letzteKopie(tag, anhang);
    if (kopie) { merke(anhang, kopie, jetzt, tag); return kopie; }
    throw new Error(`GitHub-Ablage ${r.status} bei ${anhang}`);
  } else {
    wert = Buffer.from(await r.arrayBuffer());
    // Hoechstens alle zehn Minuten neu schreiben - der Vorrat oben holt grosse Dateien jede Minute.
    const neu = wert;
    if (neu.length <= 40 * 1024 * 1024) {
      void platte.stat(kopieName(tag, anhang)).then((st) => jetzt - st.mtimeMs > 10 * 60_000, () => true)
        .then((schreiben) => (schreiben ? platte.mkdir(KOPIEN, { recursive: true }).then(() => platte.writeFile(kopieName(tag, anhang), neu)) : undefined)).catch(() => {});
    }
  }
  // Nur Gefundenes merken - was fehlt, kann im naechsten Lauf da sein.
  if (wert) merke(anhang, wert, Date.now(), tag);
  return wert;
}

async function lies(name: string): Promise<Buffer | null> {
  const akte = aktenBuendel(name);
  if (akte) {
    const roh = await holeAnhang(akte.buendel, tagFuer(name));
    if (!roh) return null;
    const buendel = JSON.parse(roh.toString('utf8')) as Record<string, unknown>;
    const a = buendel[akte.id];
    return a === undefined ? null : Buffer.from(JSON.stringify(a, null, 1), 'utf8');
  }
  // Erst das Saison-Release, dann das alte: was vor dem Umzug dort lag, bleibt lesbar.
  let wert: Buffer | null = null;
  for (const tag of tagsFuer(name)) {
    wert = await holeAnhang(anhangName(name), tag);
    if (wert) break;
  }
  // Clutch-Dateien lagen bis zum 29.9.2026 am allgemeinen Release.
  if (!wert && /^clutch\//.test(name)) return holeAnhang(anhangName(name), 'daten');
  return wert;
}

/**
 * Nur ein Stueck einer Datei (HTTP Range) - fuer die Werte je Match (lib/jeSpiel.mjs): von zwanzig Megabyte braucht ein Klick rund hundert Kilobyte.
 * GitHubs Ablage beantwortet Range mit 206; ein 200 (ganze Datei) wird hier zurechtgeschnitten.
 */
export async function liesBereich(name: string, start: number, laenge: number): Promise<Buffer | null> {
  if (laenge <= 0) return Buffer.alloc(0);
  const anhang = anhangName(name);
  const schluessel = `${anhang}#${start}+${laenge}`;
  const jetzt = Date.now();
  const da = vorrat.get(schluessel);
  if (da && da.bis > jetzt) return da.wert;
  for (const tag of tagsFuer(name)) {
    const r = await fetch(basis(tag) + encodeURIComponent(anhang), {
      redirect: 'follow', cache: 'no-store', signal: AbortSignal.timeout(LESEN_MS), headers: { Range: `bytes=${start}-${start + laenge - 1}` },
    });
    if (r.status === 404) continue;
    if (!r.ok) throw new Error(`GitHub-Ablage ${r.status} bei ${anhang}`);
    let wert = Buffer.from(await r.arrayBuffer());
    if (r.status === 200) wert = wert.subarray(start, start + laenge);
    vorrat.set(schluessel, { bis: jetzt + VORRAT_MS, wert });
    geholtAm.set(schluessel, jetzt);
    vorratAufraeumen(jetzt);
    return wert;
  }
  return null;
}

/* ------------------------------------------------------------ Auflisten */

/**
 * Das Manifest eines Releases: Anhangname -> Pruefsumme, Groesse, Zeit.
 *
 * Damit laesst sich ein Ordner auflisten, ohne GitHubs API zu fragen (die
 * zaehlt Anfragen, das CDN nicht). Fuenf Minuten gemerkt - so oft aendert
 * der Laufrechner ohnehin nichts.
 */
/*
 * Der Stand einer Datei am Release, ohne sie zu laden (18.11.2026): Tag, Groesse und ETag aus einer Anfrage nach einem einzigen Byte. HEAD geht nicht - die
 * signierte Adresse, auf die GitHub weiterleitet, gilt nur fuer GET (401). Fuer lib/clutchLive: eine 200-340 MB grosse clutch/<w>.json wurde bei jedem
 * Aufruf neu geladen und geparst (2-3 s stehende Ereignisschleife je Datei), weil der Vorrat oben nur Dateien bis 40 MB haelt. Mit dem Stempel bleibt
 * das geparste Objekt, solange die Datei am Release dieselbe ist. null: nirgends gefunden; wirft bei einem Netzfehler.
 */
const stempelVorrat = new Map<string, { bis: number; wert: string | null }>();
const STEMPEL_MS = 60_000;
export async function releaseStempel(name: string): Promise<string | null> {
  const da = stempelVorrat.get(name);
  if (da && da.bis > Date.now()) return da.wert;
  const anhang = anhangName(name);
  const tags = [...tagsFuer(name), ...(/^clutch\//.test(name) ? ['daten'] : [])];
  let wert: string | null = null;
  for (const tag of tags) {
    const r = await fetch(basis(tag) + encodeURIComponent(anhang), {
      redirect: 'follow', cache: 'no-store', signal: AbortSignal.timeout(LESEN_MS), headers: { Range: 'bytes=0-0' },
    });
    try { await r.body?.cancel(); } catch { /* nur ein Byte */ }
    if (r.status === 404) continue;
    if (!r.ok) throw new Error(`GitHub-Ablage ${r.status} beim Stand von ${anhang}`);
    const gesamt = (r.headers.get('content-range') ?? '').split('/')[1] ?? r.headers.get('content-length') ?? '';
    wert = `${tag}|${gesamt}|${r.headers.get('etag') ?? ''}|${r.headers.get('last-modified') ?? ''}`;
    break;
  }
  stempelVorrat.set(name, { bis: Date.now() + STEMPEL_MS, wert });
  return wert;
}

const manifeste = new Map<string, { bis: number; namen: string[] }>();
const MANIFEST_MS = 5 * 60_000;
const FEHLT_MS = 60 * 60_000;

/** Wie beim Vorrat oben: ein abgelaufenes Manifest gilt sofort weiter, das neue kommt im Hintergrund (hoechstens VERALTET_MS nach dem Holen). */
const manifestGeholt = new Map<string, number>();
const manifestUnterwegs = new Map<string, Promise<string[]>>();
async function manifestNamen(tag: string): Promise<string[]> {
  const da = manifeste.get(tag);
  if (da && da.bis > Date.now()) return da.namen;
  let l = manifestUnterwegs.get(tag);
  if (!l) {
    l = manifestNeu(tag).then((namen) => { manifestGeholt.set(tag, Date.now()); return namen; }).finally(() => { manifestUnterwegs.delete(tag); });
    manifestUnterwegs.set(tag, l);
  }
  if (da && Date.now() - (manifestGeholt.get(tag) ?? 0) < VERALTET_MS) {
    l.catch(() => { /* das alte bleibt */ });
    return da.namen;
  }
  return l;
}

async function manifestNeu(tag: string): Promise<string[]> {
  const r = await fetch(basis(tag) + 'manifest.json', {
    redirect: 'follow', cache: 'no-store', signal: AbortSignal.timeout(LESEN_MS),
  });
  // Ein Release, das es (noch) nicht gibt - meist eine kuenftige Saison -, eine Stunde merken statt fuenf Minuten.
  if (r.status === 404) { manifeste.set(tag, { bis: Date.now() + FEHLT_MS, namen: [] }); return []; }
  if (!r.ok) throw new Error(`GitHub-Ablage ${r.status} beim Manifest ${tag}`);
  const roh = await r.json() as Record<string, unknown>;
  const namen = Object.keys(roh).filter((k) => k !== 'manifest.json').map(ablageName);
  manifeste.set(tag, { bis: Date.now() + MANIFEST_MS, namen });
  return namen;
}

/** Die Namen direkt unterhalb eines Ordners - wie readdir, aus dem Manifest. */
async function liste(ordner: string): Promise<string[]> {
  const praefix = ordner.replace(/\/+$/, '') + '/';
  const namen: string[] = [];
  // Alle Manifeste gleichzeitig: fuer epic-spieltage/ oder replays/ sind das bis zu 18 Releases, nacheinander wartete der erste
  // Besucher nach Ablauf des Zwischenspeichers die ganze Kette ab (je bis zu LESEN_MS).
  for (const teil of await Promise.all(tagsFuer(praefix).map((tag) => manifestNamen(tag)))) namen.push(...teil);
  const raus = new Set<string>();
  for (const n of namen) {
    if (!n.startsWith(praefix)) continue;
    const rest = n.slice(praefix.length);
    if (rest) raus.add(rest.split('/')[0]);
  }
  return [...raus];
}

/**
 * Der Leser fuer die Seite. Schreiben und Loeschen gibt es hier nicht -
 * das tut der Laufrechner ueber scripts/ablage-github.mjs.
 */
export const githubLeser: Pick<Speicher, 'lies' | 'liste'> = { lies, liste };
