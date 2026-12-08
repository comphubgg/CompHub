import { VITAL_AUS } from '@/lib/vitalScrims';
import { NextResponse } from 'next/server';
import fs from '@/lib/ablageFs';
import path from 'path';
import { schreibGrund } from '@/lib/schreibfehler';
import { werSchreibt, darfKarteAendern } from '@/lib/werSchreibt';
import { DATEN_ORT } from '@/lib/datenOrt';
import { ersatzSeit, liesJson } from '@/lib/ablage';
import { istVitalKarte, mitSpotQuelle, spotQuelle } from '@/lib/kartenQuelle';

// Ablage der Turnierkarten: Spots samt zugeordneten Teams.
//
//   GET                  -> alle Karten
//   GET ?id=...          -> eine Karte
//   GET ?liste=1         -> Kurzfassung aller veroeffentlichten Karten (Seite
//                           "Tournament Maps" im Dashboard), ohne Formen und Teams
//   GET ?spieler=<epicId> -> die veroeffentlichten Karten, auf denen das Team
//                           dieses Spielers einen Spot hat (Reiter "Maps"
//                           im Spielerprofil) - nur lesen, nie verschieben
//   POST { karte }       -> anlegen oder ueberschreiben
//   DELETE ?id=...       -> loeschen
//
// Lesen darf jeder, aendern nur ein Admin. Die drei schreibenden Wege standen
// lange offen - was niemandem auffiel, solange nur der Betreiber die
// Kartenseite kannte. Wer sich selbst auf der Karte setzen will, nimmt
// /api/turnier-karten/mich; dort ist genau das erlaubt und sonst nichts.

export interface Spot {
  id: string;
  /** Ein Rechteck entsteht aus zwei Ecken, ein Polygon traegt seine Punkte selbst. */
  form: 'rechteck' | 'polygon';
  punkte: Array<{ x: number; y: number }>;   // Prozent auf dem Kartenbild
  name?: string;
  teams: string[];                            // Team-Ids
  /** Woher die Form stammt (Automatik, "Generate map") - von Hand gezeichnet: keine. Siehe lib/kartenQuelle. */
  quelle?: 'noble' | 'vital';
}

export interface KartenTeam {
  id: string;
  spieler: string[];
  farbe: string;
  /** Epic-Konto-IDs in der Reihenfolge der Namen - Grundlage des Schluessels. */
  ids?: string[];
  /** Kam mit "Generate map" von Noble Practice - bleibt beim Nachladen der Teamliste stehen. */
  quelle?: 'noble';
}

export interface Turnierkarte {
  id: string;
  titel: string;
  cupId?: string;
  cupTitel?: string;
  region?: string;
  /** Turnier und Spieltag, zu dem diese Karte gehoert. Darueber taucht bei
      den Events der Knopf "Karte anzeigen" auf. */
  eventId?: string;
  windowId?: string;
  /**
   * Fuer welche Spiele des Spieltags diese Karte gilt - etwa "Spiele 1-5".
   *
   * In manchen Turnieren wird ein Spieltag auf zwei verschiedenen Inseln
   * gespielt. Dann gehoeren zu einem Spieltag zwei Karten, und ohne diese
   * Angabe waere nicht zu erkennen, welche fuer welche Haelfte gilt.
   */
  spiele?: string;
  /** Welches Kartenbild - darueber unterscheiden sich zwei Karten eines Tages. */
  bildId?: string;
  /** Der Name des Kartenbildes, damit die Events-Seite ihn anzeigen kann. */
  bildTitel?: string;
  /**
   * Kam das Bild von selbst aus Epics Insel (lib/inseln), nicht vom
   * Betreiber? Dann darf die Karte dem folgen, wenn Epic die Insel vor dem
   * Spieltag noch wechselt - solange noch kein Team verteilt ist.
   */
  bildAutomatisch?: boolean;
  namenSichtbar: boolean;
  /** Gesperrt heisst: keine Aenderungen mehr, auch nicht als Admin. */
  gesperrt: boolean;
  spots: Spot[];
  teams: KartenTeam[];
  geaendert: number;
  oeffentlich: boolean;
}

const DATEI = path.join(DATEN_ORT, 'turnier-karten.json');

/*
 * Dieselben stabilen Team-Schluessel wie in der Kartenansicht.
 *
 * Gespeichert steht in einer aelteren Karte noch die Platznummer ("t18"); die
 * Ansicht hebt sie beim Laden anhand der mitgefuehrten Konto-IDs auf einen
 * Schluessel. Wer die Belegung nachfragt, bekommt sie deshalb in derselben
 * Sprache - sonst traegt der Abgleich Kennungen ein, die zu keinem Team der
 * Ansicht passen, und die Beschriftung verschwindet von der Karte.
 *
 * Faellt derselbe Schluessel auf zwei Teams (ein Konto in zwei Duos), bleiben
 * beide bei ihrer alten Kennung - genau wie in der Ansicht.
 */
function stabileIds(k: Turnierkarte): Map<string, string> {
  const schluessel = (ids?: string[]) => {
    const echte = (ids ?? []).filter(Boolean);
    return echte.length ? `k:${[...echte].sort().join('_')}` : null;
  };
  const zaehler = new Map<string, number>();
  for (const t of k.teams) {
    const sch = schluessel(t.ids);
    if (sch) zaehler.set(sch, (zaehler.get(sch) ?? 0) + 1);
  }
  const neu = new Map<string, string>();
  for (const t of k.teams) {
    const sch = schluessel(t.ids);
    neu.set(t.id, sch && zaehler.get(sch) === 1 ? sch : t.id);
  }
  return neu;
}

async function lies(): Promise<Turnierkarte[]> {
  try {
    // Karten mit Landepunkten von Vital Scrims gehen nicht hinaus, solange Vital nicht zugestimmt hat (lib/vitalScrims VITAL_AUS) - frueher nur die
    // automatisch gebauten, so blieben drei von Hand gespeicherte NA-Karten sichtbar (16.11.2026). Gespeichert bleiben sie (oeffentlich: false).
    return (JSON.parse(await fs.readFile(DATEI, 'utf8')) as Turnierkarte[])
      .filter((k) => !(VITAL_AUS && istVitalKarte(k)))
      // Die Quelle jeder Form, auch bei aelteren Karten (hergeleitet) - darueber nennt die Ansicht Noble Practice.
      .map((k) => mitSpotQuelle(k));
  } catch {
    return [];
  }
}

/*
 * Lesen, um danach zu schreiben - hier ist ein Fehler kein "leer".
 *
 * lies() macht aus jedem Fehler eine leere Liste; zum Anzeigen ist das
 * nachsichtig, zum Speichern verheerend: die neue Karte waere danach die
 * einzige, alle anderen weg. Nur eine Datei, die es wirklich nicht gibt,
 * gilt hier als leer.
 */
async function liesZumSchreiben(): Promise<Turnierkarte[]> {
  let roh: string;
  try {
    roh = await fs.readFile(DATEI, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException)?.code === 'ENOENT') return [];
    throw e;
  }
  return JSON.parse(roh) as Turnierkarte[];
}

/** Kam die Datei eben aus der Ersatzkopie? Siehe lib/ablage, ausErsatz. */
const ausErsatz = () => ersatzSeit('turnier-karten.json') !== null;

/** Wenn gerade nicht gespeichert werden darf, die Antwort dafuer. */
async function kartenZumSchreiben(): Promise<Turnierkarte[] | NextResponse> {
  try {
    const karten = await liesZumSchreiben();
    if (!ausErsatz()) return karten;
  } catch { /* unten */ }
  return NextResponse.json({
    error: 'Storage is not answering right now - nothing was saved, so your current '
      + 'map stays as it is. Try again in a moment.',
  }, { status: 424 });
}

async function schreib(karten: Turnierkarte[]) {
  await fs.mkdir(path.dirname(DATEI), { recursive: true });
  await fs.writeFile(DATEI, JSON.stringify(karten, null, 2), 'utf8');
}

/**
 * Speichern und, wenn es schiefgeht, sagen warum.
 *
 * Ohne das stand auf der Seite nur "Speichern fehlgeschlagen" - der wahre
 * Grund (kein Schreibrecht im Programmordner) blieb im Serverprotokoll
 * stehen, das niemand aufmacht.
 */
async function schreibOderSage(karten: Turnierkarte[]) {
  try {
    await schreib(karten);
    return null;
  } catch (e) {
    return NextResponse.json(
      { error: schreibGrund(e, DATEI) }, { status: 424 });
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  const event = searchParams.get('event');
  const window_ = searchParams.get('window');
  const karten = await lies();

  /*
   * Die Karten eines Spielers - fuer den Reiter "Maps" im Profil (Betreiber,
   * 1.10.2026: pro Spieler eine Geschichte der Karten mit seiner Platzierung
   * vor jedem Cup, wie auf einer Vergleichsseite). Gelesen wird, was der Betreiber
   * selbst gelegt hat: das Team, in dem die Konto-ID des Spielers steht, und
   * der Spot, auf dem es liegt. Es wird nichts abgeleitet und nichts gelegt;
   * ein Team ohne Spot taucht nicht auf. Nur veroeffentlichte Karten.
   */
  if (searchParams.get('liste') === '1') {
    /*
     * Wann der Cup war - aus dem Cup-Archiv, nicht aus der letzten Aenderung
     * der Karte (die steht dort, wo der Betreiber zuletzt daran gearbeitet
     * hat, und waere als Datum falsch).
     */
    const beginVon = new Map<string, number>();
    const bildVon = new Map<string, string>();
    try {
      for (const c of await liesJson<Array<{ windowId?: string; begin?: number; bild?: string }>>('cup-archiv.json', [])) {
        if (c.windowId && c.begin) beginVon.set(c.windowId, c.begin);
        // Das Kachelbild, das Epic fuer den Cup verwendet - als Vorschaubild der Karte.
        if (c.windowId && c.bild && /^https:\/\//.test(c.bild)) bildVon.set(c.windowId, c.bild);
      }
    } catch { /* ohne Datum und Bild bleibt es bei der Reihenfolge der Bearbeitung */ }
    const kurz = karten
      .filter((k) => k.oeffentlich && k.spots.some((sp) => sp.teams.length))
      .map((k) => ({
        id: k.id, titel: k.titel, cupTitel: k.cupTitel ?? null, region: k.region ?? null,
        windowId: k.windowId ?? null, spiele: k.spiele ?? null, bildTitel: k.bildTitel ?? null,
        teams: k.teams.length, platziert: k.spots.reduce((a, sp) => a + sp.teams.length, 0),
        geaendert: k.geaendert,
        datum: (k.windowId ? beginVon.get(k.windowId) : undefined) ?? null,
        // Trios Cash Cup: das offizielle Bild, das der Betreiber geschickt hat (8.12.2026), statt Epics allgemeiner Cash-Cup-Kachel.
        bild: (/trios?\b.*cash cup|cash cup.*trios?\b/i.test(`${k.cupTitel ?? ''} ${k.titel}`) ? '/cups/trios-cash-cup.webp' : undefined) ?? (k.windowId ? bildVon.get(k.windowId) : undefined) ?? null,
      }))
      .sort((a, b) => (b.datum ?? b.geaendert) - (a.datum ?? a.geaendert));
    return NextResponse.json({ karten: kurz }, { headers: { 'Cache-Control': 'no-store' } });
  }

  const spielerId = (searchParams.get('spieler') ?? '').toLowerCase();
  if (spielerId) {
    const raus: Array<{
      id: string; titel: string; cupTitel: string | null; region: string | null;
      windowId: string | null; spiele: string | null; bildTitel: string | null;
      spot: string | null; mitspieler: string[]; geaendert: number;
    }> = [];
    for (const k of karten) {
      if (!k.oeffentlich) continue;
      const team = k.teams.find((t) => (t.ids ?? []).some((x) => x.toLowerCase() === spielerId));
      if (!team) continue;
      const schluessel = stabileIds(k).get(team.id) ?? team.id;
      const spotNr = k.spots.findIndex((sp) => sp.teams.includes(schluessel) || sp.teams.includes(team.id));
      if (spotNr < 0) continue;
      const sp = k.spots[spotNr];
      raus.push({
        id: k.id, titel: k.titel, cupTitel: k.cupTitel ?? null, region: k.region ?? null,
        windowId: k.windowId ?? null, spiele: k.spiele ?? null, bildTitel: k.bildTitel ?? null,
        spot: sp.name?.trim() || null, mitspieler: team.spieler, geaendert: k.geaendert,
      });
    }
    raus.sort((a, b) => b.geaendert - a.geaendert);
    return NextResponse.json({ karten: raus }, { headers: { 'Cache-Control': 'no-store' } });
  }

  if (id) {
    const k = karten.find((x) => x.id === id);
    if (!k) return NextResponse.json({ error: 'Unknown map' }, { status: 404 });
    /*
     * Nur die Belegung, ohne Formen, Teams und Namen.
     *
     * Die offene Karte fragt das alle paar Sekunden nach, damit ein Pro, der
     * sich woanders hinsetzt, sofort bei allen anderen wandert. Die ganze
     * Karte dafuer zu schicken waere ein Vielfaches an Daten fuer eine
     * Handvoll geaenderter Zeichen.
     */
    /*
     * Der Stand einer Karte, wie ihn eine offene Ansicht braucht.
     *
     * Die Ansicht fragt das im Takt von Sekunden nach, damit jede Aenderung
     * des Betreibers - ein Team umgesetzt, eine Form geloescht, ein Titel
     * geaendert - bei allen ankommt, ohne dass jemand neu laedt. Hat sich
     * seit dem mitgeschickten Stand nichts getan, geht nur diese eine Zeile
     * zurueck statt der ganzen Karte.
     */
    if (searchParams.get('nur') === 'stand') {
      const seit = Number(searchParams.get('seit') ?? 0);
      // Aus der Ersatzkopie kommt ein aelterer Stand. Einer offenen Karte
      // wird er nicht untergeschoben - sie behaelt, was sie hat.
      if (seit && ausErsatz()) {
        return NextResponse.json({ geaendert: seit, unveraendert: true, ersatz: true });
      }
      if (seit && seit === k.geaendert) {
        return NextResponse.json({ geaendert: k.geaendert, unveraendert: true });
      }
      const stabil = stabileIds(k);
      return NextResponse.json({
        geaendert: k.geaendert,
        titel: k.titel,
        spiele: k.spiele ?? '',
        bildId: k.bildId ?? '',
        gesperrt: k.gesperrt ?? false,
        teams: k.teams.map((t) => ({ ...t, id: stabil.get(t.id) ?? t.id })),
        spots: k.spots.map((sp) => ({
          ...sp, teams: sp.teams.map((t) => stabil.get(t) ?? t),
        })),
      });
    }
    return NextResponse.json(ausErsatz() ? { ...k, ersatz: true } : k);
  }

  // Gibt es zu diesem Spieltag eine Karte? Die Events-Seite fragt so nach.
  if (event && window_) {
    const treffer = karten.filter((k) =>
      k.eventId === event && k.windowId === window_ && k.oeffentlich);
    return NextResponse.json({ karten: treffer, ersatz: ausErsatz() || undefined });
  }
  // Neueste zuerst - beim Speichern ist das die, an der gerade gearbeitet wurde.
  return NextResponse.json({
    karten: karten.sort((a, b) => b.geaendert - a.geaendert),
    // Die Ablage antwortet nicht, das ist der letzte gesicherte Stand -
    // die Seiten sagen das dazu, statt ihn wie den aktuellen aussehen zu lassen.
    ersatz: ausErsatz() || undefined,
  });
}

/** Ein Nein mit Grund - dreimal gebraucht, einmal geschrieben. */
async function nurAdmin() {
  if (darfKarteAendern(await werSchreibt())) return null;
  return NextResponse.json(
    { error: 'Only an admin can change maps.' }, { status: 403 });
}

/** Aus welcher Quelle "Generate map" die Formen nahm: die erste Form mit Quelle entscheidet. */
function quelleDerFormen(k: Partial<Turnierkarte>): string {
  for (const sp of k.spots ?? []) { const q = spotQuelle(k, sp); if (q) return q; }
  return 'auto';
}

export async function POST(request: Request) {
  const abgewiesen = await nurAdmin();
  if (abgewiesen) return abgewiesen;
  const eingang = await request.json() as Partial<Turnierkarte> & { basis?: number | null; ausQuelle?: boolean };
  if (!eingang.id || !eingang.titel) {
    return NextResponse.json({ error: 'id und titel fehlen' }, { status: 400 });
  }

  const geaendert = Date.now();
  const karte: Turnierkarte & { automatisch?: { stand: number; quelle: string } } = {
    id: eingang.id,
    titel: eingang.titel,
    cupId: eingang.cupId,
    cupTitel: eingang.cupTitel,
    region: eingang.region,
    eventId: eingang.eventId,
    windowId: eingang.windowId,
    // Diese drei fehlten hier: das Kartenbild wurde beim Speichern
    // stillschweigend verworfen. Dadurch wusste keine gespeicherte Karte
    // mehr, auf welcher Insel sie liegt.
    bildId: eingang.bildId,
    bildTitel: eingang.bildTitel,
    bildAutomatisch: eingang.bildAutomatisch ?? false,
    spiele: eingang.spiele,
    namenSichtbar: eingang.namenSichtbar ?? true,
    gesperrt: eingang.gesperrt ?? false,
    spots: eingang.spots ?? [],
    teams: eingang.teams ?? [],
    geaendert,
    oeffentlich: eingang.oeffentlich ?? false,
    // "Generate map" ist keine Handarbeit (5.11.2026: sonst blieb die Finalkarte danach stehen, waehrend Noble weiterlief).
    // Die echte Quelle (noble/vital) statt nur "auto" - siehe lib/kartenQuelle.
    ...(eingang.ausQuelle ? { automatisch: { stand: geaendert, quelle: quelleDerFormen(eingang) } } : {}),
  };
  // Formen von Vital ("Generate map" in NA/ME/OCE) duerfen gespeichert, aber nicht veroeffentlicht werden, solange Vital nicht zugestimmt hat.
  if (VITAL_AUS && karte.oeffentlich && istVitalKarte(karte)) karte.oeffentlich = false;

  const gelesen = await kartenZumSchreiben();
  if (gelesen instanceof NextResponse) return gelesen;
  const karten = gelesen;
  const i = karten.findIndex((x) => x.id === karte.id);

  /*
   * Nur speichern, was auf dem aktuellen Stand aufbaut.
   *
   * Der Editor schickt mit, welchen Stand der Karte er geladen hat ("basis").
   * Liegt hier inzwischen ein neuerer, wird nichts geschrieben. Am 24.9.2026
   * zeigte die Seite waehrend eines Supabase-Ausfalls eine alte Kopie der
   * Globals-Karte ohne ein einziges Team; ein offenes Fenster mit diesem
   * Stand haette beim naechsten Selbstspeichern alle fuenfzig Zuordnungen
   * ueberschrieben. Ein Fenster ohne "basis" stammt von vor dieser Regel -
   * auch das wird abgewiesen, ein Neuladen genuegt.
   */
  if (i >= 0) {
    const basis = Number(eingang.basis) || 0;
    if (!basis || karten[i].geaendert > basis) {
      return NextResponse.json({
        error: 'This map changed since this page loaded it (or the page was showing an older copy). '
          + 'Nothing was saved, so the current map is safe - reload the page and edit again.',
        veraltet: true, aktuell: karten[i].geaendert,
      }, { status: 409 });
    }
  }
  if (i >= 0) karten[i] = karte; else karten.push(karte);
  const schiefgegangen = await schreibOderSage(karten);
  if (schiefgegangen) return schiefgegangen;
  return NextResponse.json({ ok: true, karte });
}

/**
 * Eine Karte oeffentlich zeigen oder verstecken.
 *
 * Bewusst kein Loeschen: eine versteckte Karte behaelt Formen und Zuordnung
 * und laesst sich jederzeit wieder hervorholen. Weg ist sie nur, wenn sie
 * ausdruecklich geloescht wird.
 *
 *   PATCH { id, oeffentlich }
 */
export async function PATCH(request: Request) {
  const abgewiesen = await nurAdmin();
  if (abgewiesen) return abgewiesen;
  const { id, oeffentlich } = await request.json() as
    { id?: string; oeffentlich?: boolean };
  if (!id || typeof oeffentlich !== 'boolean') {
    return NextResponse.json({ error: 'id und oeffentlich sind noetig' }, { status: 400 });
  }

  const gelesen = await kartenZumSchreiben();
  if (gelesen instanceof NextResponse) return gelesen;
  const karten = gelesen;
  const k = karten.find((x) => x.id === id);
  if (!k) return NextResponse.json({ error: 'Unknown map' }, { status: 404 });
  if (oeffentlich && VITAL_AUS && istVitalKarte(k)) {
    return NextResponse.json({
      error: 'This map uses drop spots from Vital Scrims and stays private until Vital agrees (COMPHUB_VITAL_KARTEN=1).',
    }, { status: 409 });
  }

  k.oeffentlich = oeffentlich;
  const schiefgegangen = await schreibOderSage(karten);
  if (schiefgegangen) return schiefgegangen;
  return NextResponse.json({ ok: true, karte: k });
}

export async function DELETE(request: Request) {
  const abgewiesen = await nurAdmin();
  if (abgewiesen) return abgewiesen;
  const id = new URL(request.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'id fehlt' }, { status: 400 });
  const gelesen = await kartenZumSchreiben();
  if (gelesen instanceof NextResponse) return gelesen;
  const karten = gelesen;
  const rest = karten.filter((x) => x.id !== id);
  if (rest.length === karten.length) {
    return NextResponse.json({ error: 'Unknown map' }, { status: 404 });
  }
  const schiefgegangen = await schreibOderSage(rest);
  if (schiefgegangen) return schiefgegangen;
  return NextResponse.json({ ok: true });
}
