import { bestenlisteVorrat } from '@/lib/bestenlisteVorrat';
import { replayIndex } from '@/lib/replayVoll';
import path from 'path';
import { NextResponse } from 'next/server';
import fs from '@/lib/ablageFs';
import { DATEN_ORT } from '@/lib/datenOrt';
import {
  gecacht, holeTop, getToken, loeseNamenAuf, EpicLoginNoetig, frischeFuer, type CupEintrag,
} from '@/lib/epicCups';
import {
  holeKatalog, punkteFuerRunde, regionAus, wertungVon, type WertungsRegel,
} from '@/lib/cupWertung';
import { zwischenspeichern } from '@/lib/zwischenspeicher';
import { istIdName, namenEinsetzen, namenSammeln, spaeter, teamsVereinigen } from '@/app/lib/rundenStand';
import { namenNachtragen } from '@/lib/namenNachtragen';
import { abgesagtFuer } from '@/lib/abgesagt';
import { replayTag } from '@/lib/replaySchlank';
import { ohneDateien } from '@/lib/antwortSpeicher';
import { istGlobalsFinale } from '@/lib/globalsGesamt';
import { GLOBALS_EVENT, GLOBALS_TAGE, tagTitel } from '@/lib/globalsCup';
import { antwortMitAktuellenFotos } from '@/lib/aktuelleFotos';

// Die einzelnen Runden eines Spieltags.
//
//   ?event=…&window=…&limit=500
//
// Epic fuehrt das Leaderboard je Team und haengt an jedes Team seine
// Rundenliste an: zu jeder gespielten Runde eine Sitzungskennung, die
// Endzeit und die gezaehlten Werte. Diese Kennung ist dieselbe, die
// anderswo "Match ID" heisst - Epic gibt sie aus, sie ist nicht erfunden.
//
// Umgedreht ergibt das, was der Betreiber sehen wollte: nicht "wie stand
// das Team am Ende des Tages", sondern "wer wurde in diesem einen Spiel
// welcher". Dafuer werden alle Rundenlisten aller Teams nach der
// Sitzungskennung gruppiert.
//
// Drei Groessen stehen nicht in Epics Antwort und werden hier hergeleitet -
// jede aus Epics eigenen Zahlen, keine geschaetzt:
//
//   Beginn der Runde   Endzeit minus Lebenszeit. Alle Teams einer Lobby
//                      starten gemeinsam; nachgemessen an einer echten
//                      Runde liegen die so errechneten Anfaenge sechs
//                      Sekunden auseinander. Genommen wird der mittlere.
//   Lobbygroesse       der hoechste vergebene Platz.
//   Noch im Spiel      der niedrigste vergebene Platz minus eins. Epic
//                      traegt ein Team erst ein, wenn es ausgeschieden ist;
//                      wer oberhalb des niedrigsten Platzes fehlt, lebt noch.
//
// Die Punkte einer Runde kommen aus Epics eigener Punktetabelle - siehe
// lib/cupWertung.ts.

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const TTL = 60_000;

/**
 * Wie lange eine Antwort gilt, solange eine Runde laeuft.
 *
 * Waehrend eines Spieltags will der Betreiber die Match-ID und den Stand
 * frueh sehen: "wenn Du die Delay-Zeit fixen koenntest, bis ein Livecup
 * angezeigt wird ... dass man schneller die Match ID ansehen kann." Eine
 * Minute war dafuer zu lang - der Tracker stand regelmaessig vorn.
 *
 * Fuenfzehn Sekunden. Kuerzer waere Unfug: Epic aktualisiert die Bestenliste
 * selbst nicht schneller, und jede Anfrage kostet dort mehrere Seiten.
 */
const TTL_LIVE = 8_000;

/**
 * Der beste bekannte Stand je Runde - teamweise vereinigt (app/lib/rundenStand).
 *
 * Bis 15.11.2026 wurde hier nur der niedrigste je gesehene Platz gemerkt und "noch im Spiel" daraus gerechnet, die Zeilen aber aus der gerade
 * beantworteten Abfrage. Kam die aus einer aelteren Quelle (Vorrat auf der Platte bei limit > 500, anderer limit-Schluessel), stand "30 / 39" ueber
 * einer Tabelle mit den Plaetzen 36-39 (Betreiber, FNCS Heat 2). Ausserdem flog bei mehr als 200 Runden die Haelfte der Eintraege in
 * Einfuegereihenfolge heraus - auch gerade laufende -, und die Zahl sprang wieder nach oben.
 *
 * Jetzt wird die ganze Aufstellung gemerkt und mit jeder neuen vereinigt: ein vergebener Platz bleibt, ein Team aus einem aelteren Stand geht nicht
 * verloren. Verbleibend, Lobby und Luecken werden danach aus genau dieser Aufstellung gerechnet. Zuletzt benutzte Runden bleiben (LRU).
 */
const besteRunde = new Map<string, Runde>();
const BESTE_HOECHSTENS = 30_000;

function rundeVereinigen(id: string, r: Runde): Runde {
  const alt = besteRunde.get(id);
  const neu: Runde = alt
    ? { ende: spaeter(alt.ende, r.ende), beginne: r.beginne.length ? r.beginne : alt.beginne, teams: teamsVereinigen(alt.teams, r.teams) }
    : r;
  besteRunde.delete(id);
  besteRunde.set(id, neu);
  if (besteRunde.size > BESTE_HOECHSTENS) {
    for (const k of besteRunde.keys()) { if (besteRunde.size <= BESTE_HOECHSTENS) break; besteRunde.delete(k); }
  }
  return neu;
}

/** Einmal aufgeloeste Namen: eine Antwort, in der Epic gerade drosselte (429), zeigt sonst "142a7f94" statt des Namens. */
const bekannteNamen = new Map<string, string>();

/** Wann zu diesem Spieltag zuletzt eine laufende Runde gesehen wurde. */
const zuletztLive = new Map<string, number>();

/*
 * Solange nach der letzten Ausscheidung gilt eine Lobby als laufend.
 *
 * Bis 19.10.2026 zwanzig Minuten - und ein Match dauert selbst nur rund zwanzig: eine Runde stand noch vierzig Minuten nach ihrem Beginn auf "laeuft",
 * lange nachdem das Finale gespielt war (Betreiber: "bei Matches steht 40 Minuten live"). In einer laufenden Lobby scheidet alle paar Sekunden ein Team aus,
 * auch wenn wir nur einen Ausschnitt der Liste sehen, liegen selten mehr als drei, vier Minuten dazwischen. Acht Minuten lassen reichlich Spielraum.
 */
const LIVE_FENSTER = 8 * 60_000;

interface Zeile {
  platz: number | null;
  /** Der Platz am Ende des ganzen Spieltags - zum Wiedererkennen. */
  tagesPlatz: number;
  teamId: string | null;
  spieler: Array<{ id: string; name: string }>;
  /** null = unbekannt (Epic meldet nichts) - nie als 0 erfinden. */
  elims: number | null;
  wins: number | null;
  timeAlive: number | null;
  damage: number | null;
  /** Wann dieses Team ausgeschieden ist. */
  ende: string | null;
  /** Aus Epics Punktetabelle gerechnet - null, wenn es keine gibt. */
  punkte: number | null;
  /** Aus dem Replay nachgetragen, weil Epic dieses Match nicht fuehrt. */
  ausReplay?: boolean;
  /** Werte aus dem eigenen Replay - nur fuer den, der es aufgezeichnet hat. */
  eigen?: EigeneWerte | null;
}

interface Runde { ende: string | null; beginne: number[]; teams: Zeile[] }

/**
 * Wer laut Replay in welcher Lobby war.
 *
 * Epic traegt gelegentlich einzelne Matches eines Teams gar nicht in seine
 * Bestenliste ein. Weil eine Aufstellung genau aus dieser Bestenliste gebaut
 * wird, fehlt das Team dann in seiner Lobby - nachgemessen an einem
 * Reload-Duos-Finale: neun Plaetze in sieben von fuenfundvierzig Lobbys,
 * obwohl das ganze Feld mit 297 von 297 Teams geladen war.
 *
 * Im Server-Replay derselben Runde sind sie da. Die Auswertung legt deshalb
 * je Match die beteiligten Konten neben die uebrigen Werte - allerdings nur
 * fuer Finals, weil dieselbe Angabe ueber alle offenen Runden hinweg 128 MB
 * kosten wuerde und dort ohnehin die Zehntausend-Grenze der Bestenliste
 * regiert.
 *
 * Fehlt die Datei, aendert sich nichts: dann bleibt es bei dem, was Epic
 * hergibt.
 */
/**
 * Was aus einem eigenen Replay je Match herausgeloest wurde.
 *
 * Siehe scripts/eigene-replays.mjs. Diese Werte gibt es nur fuer die
 * Person, die das Replay aufgezeichnet hat - Epic veroeffentlicht sie
 * nirgends, und in einem Server-Replay stehen sie ebenfalls nicht. Wer sie
 * sehen will, laesst einmal meine-werte-holen.bat laufen.
 */
interface EigeneWerte {
  elims: number | null;
  assists: number | null;
  trefferquote: number | null;
  schadenWaffen: number | null;
  schadenSonst: number | null;
  schadenAnSpieler: number | null;
  schadenErhalten: number | null;
  schadenAnBauten: number | null;
  matsGefarmt: number | null;
  matsVerbaut: number | null;
  streckeMeter: number | null;
  wiederbelebt: number | null;
}

interface EigenesMatch {
  sitzung: string;
  konto: string;
  name: string | null;
  werte: EigeneWerte;
}

/**
 * Alle eigenen Werte, die auf diesem Stand vorliegen.
 *
 * Geordnet nach Match und Konto, damit sie beim Zusammensetzen einer
 * Aufstellung ohne Suchen danebengelegt werden koennen. Fehlt der Ordner,
 * fehlen eben die Werte - alles andere steht trotzdem da.
 */
async function eigeneWerte(): Promise<Map<string, Map<string, EigeneWerte>>> {
  const raus = new Map<string, Map<string, EigeneWerte>>();
  const wurzel = path.join(DATEN_ORT, 'eigene-matches');
  let konten: string[];
  try {
    konten = await fs.readdir(wurzel);
  } catch {
    return raus;
  }
  for (const konto of konten) {
    if (konto.startsWith('_')) continue;
    let dateien: string[];
    try {
      dateien = await fs.readdir(path.join(wurzel, konto));
    } catch { continue; }
    for (const d of dateien) {
      if (!d.endsWith('.json') || d.startsWith('_')) continue;
      try {
        const m = JSON.parse(
          await fs.readFile(path.join(wurzel, konto, d), 'utf8')) as EigenesMatch;
        if (!m?.sitzung || !m?.werte) continue;
        const sitzung = m.sitzung.toLowerCase();
        if (!raus.has(sitzung)) raus.set(sitzung, new Map());
        raus.get(sitzung)!.set((m.konto ?? konto).toLowerCase(), m.werte);
      } catch { /* eine kaputte Datei haelt den Rest nicht auf */ }
    }
  }
  return raus;
}

interface ReplayTeam {
  platz: number | null;
  spieler: Array<{ id: string; name: string | null }>;
}
/**
 * Was im Aggregat je Match steht.
 *
 * Zwei Fassungen nebeneinander: "teams" stammt aus der tiefen Auswertung
 * und nennt die Platzierung, "konten" ist der aeltere Stand und nennt nur,
 * wer dabei war. Aeltere Fenster werden nicht neu geholt - Epic haelt
 * Replays einunddreissig Tage -, also muss beides gelesen werden koennen.
 */
type Besetzung = { teams?: ReplayTeam[]; konten?: string[] } | string[];

/**
 * Konto-Kennungen vergleichbar machen.
 *
 * Epics Bestenliste schreibt sie klein, der C#-Leser des Replays gross.
 * Ohne diese Angleichung trifft nichts aufeinander: jedes Team des Replays
 * gilt dann als unbekannt und wird noch einmal angelegt - gemessen sechzig
 * Zeilen in einer Lobby mit zwanzig Teams, und siebzehnhundert
 * "nachgetragene" Teams in einem Fenster, das genau neun vermisste.
 */
const kennung = (id: string | null | undefined) => (id ?? '').toLowerCase();

async function lobbyBesetzung(
  windowId: string,
): Promise<Record<string, Besetzung>> {
  const saison = /^(S\d+)_/i.exec(windowId)?.[1]?.toUpperCase() ?? '';
  if (!saison) return {};
  // Die schlanke Fassung (lib/replaySchlank) - die volle Auswertung ist bei
  // einem offenen Cup bis zu 54 MB und riss auf Render den Server um.
  const tag = await replayTag(saison, windowId).catch(() => null);
  return (tag?.lobbys ?? {}) as Record<string, Besetzung>;
}

async function holeRoh(request: Request) {
  const p = new URL(request.url).searchParams;
  const event = p.get('event');
  const window_ = p.get('window');
  if (p.get('frisch') === '1' && window_) frischeFuer(window_);
  // Bis zum ganzen Feld: eine Lobby einer Qualifikation zieht sich durch
  // die gesamte Bestenliste, und eine halbe Aufstellung waere schlimmer
  // als gar keine.
  //
  // Auf dem Host der Seite hoechstens zweitausend: die Aufstellungen eines
  // Qualifiers mit zehntausend Teams waeren eine Antwort von rund 35 MB und
  // Minuten Rechenzeit bei 0,1 CPU - genug, um Render umzuwerfen. Was dann
  // unten fehlt, sagt die Seite dazu (feldGrenze).
  const limit = Math.min(parseInt(p.get('limit') ?? '500', 10) || 500, ohneDateien() ? 2_000 : 10_000);

  if (!event || !window_) {
    return NextResponse.json({ error: 'event und window sind noetig' }, { status: 400 });
  }

  try {
    /*
     * Laeuft gerade etwas, gilt die kurze Frist.
     *
     * Ob etwas laeuft, weiss man erst nach dem Rechnen - deshalb wird die
     * vorige Antwort befragt: stand dort eine laufende Runde, ist die
     * naechste Antwort schnell wieder faellig.
     */
    const vorher = zuletztLive.get(`${event}|${window_}`);
    // Live alle 3 s (Betreiber, Heat 2); die Seiten selbst haelt lib/epicCups (erste 3 s, tiefere 10 s), Epic wird also nicht oefter als dort gefragt.
    const frist = vorher && Date.now() - vorher < 30 * 60_000 ? 3_000 : TTL;
    // Grosse Listen aus dem Vorrat: der Weg ueber Epic sind hundert Seiten (37 Sekunden beim Trios Cash Cup am 7.11.2026).
    const vorrat = limit > 500 && p.get('frisch') !== '1' ? await bestenlisteVorrat(window_) : null;
    const daten = vorrat ? { entries: vorrat.slice(0, limit) } : await gecacht(`matches|${event}|${window_}|${limit}`, frist,
      () => holeTop(event, window_, limit));

    /*
     * Die Punktetabelle des Spieltags.
     *
     * Sie ist eine Beigabe: laesst sie sich nicht holen, bleiben die
     * Rundenpunkte leer und alles andere steht trotzdem da.
     */
    let wertung: WertungsRegel[] = [];
    try {
      const katalog = await holeKatalog(regionAus(window_));
      wertung = wertungVon(katalog, window_, event);
    } catch { /* ohne Tabelle keine Rundenpunkte */ }

    const abgesagt = await abgesagtFuer(window_);
    const runden = new Map<string, Runde>();
    /*
     * Zu jedem Konto sein Eintrag in der Bestenliste.
     *
     * Damit bekommt ein Team, das aus dem Replay nachgetragen wird, seinen
     * richtigen Namen, seinen Mitspieler und seinen Tagesplatz - alles aus
     * Epics eigenen Daten. Erfunden wird nichts; das Replay sagt nur, DASS
     * es in dieser Lobby war.
     */
    const nachKonto = new Map<string, CupEintrag>();
    for (const e of daten.entries as CupEintrag[]) {
      for (const sp of e.players) if (sp.id) nachKonto.set(kennung(sp.id), e);
    }

    for (const e of daten.entries as CupEintrag[]) {
      for (const m of e.matches) {
        if (!m.sessionId) continue;
        const r = runden.get(m.sessionId)
          ?? { ende: m.endTime ?? null, beginne: [], teams: [] };
        // Die spaeteste Endzeit der Runde - das ist ihr Ende.
        if (m.endTime && (!r.ende || m.endTime > r.ende)) r.ende = m.endTime;
        if (m.endTime && typeof m.timeAlive === 'number' && m.timeAlive > 0) {
          r.beginne.push(Date.parse(m.endTime) - m.timeAlive * 1000);
        }
        const platz = typeof m.placement === 'number' ? m.placement : null;
        r.teams.push({
          platz,
          tagesPlatz: e.rank,
          teamId: e.teamId,
          spieler: e.players.map((s) => ({ id: s.id, name: s.name })),
          elims: typeof m.elims === 'number' ? m.elims : null,
          wins: typeof m.wins === 'number' ? m.wins : null,
          timeAlive: typeof m.timeAlive === 'number' ? m.timeAlive : null,
          damage: typeof m.damage === 'number' ? m.damage : null,
          ende: m.endTime ?? null,
          // Ohne bekannte Elims lassen sich Elim-Punkte nicht rechnen: dann unbekannt.
          punkte: typeof m.elims !== 'number' && wertung.some((w) => w.was === 'Elimination')
            ? null
            : punkteFuerRunde(wertung, platz, typeof m.elims === 'number' ? m.elims : 0),
        });
        runden.set(m.sessionId, r);
      }
    }

    /*
     * Die Teams nachtragen, die Epic zu dieser Runde nicht gefuehrt hat.
     *
     * Sie bekommen keinen Platz - der laesst sich aus dem Replay nicht
     * gewinnen. Nachgemessen: ordnet man die Teams nach ihrem
     * Todeszeitpunkt, ergibt das in null von sieben Lobbys die echten
     * Plaetze; wer im Sturm stirbt oder ueberlebt, taucht in den
     * Ereignissen gar nicht auf. Ein Platz waere also geraten - der Name
     * dagegen ist belegt.
     */
    const besetzung = await lobbyBesetzung(window_);
    let nachgetragen = 0;
    /** Wie viele Plaetze aus dem Replay stammen statt aus der Bestenliste. */
    let plaetzeAusReplay = 0;

    /*
     * Die Namen der Konten, die Epic nicht in seiner Bestenliste fuehrt.
     *
     * Erst sammeln, dann in einem Zug aufloesen: Epic nimmt hundert Konten
     * je Abfrage, und einzeln nachzufragen waere je Lobby eine eigene
     * Runde bei einer Schnittstelle, die ohnehin ungern viel gefragt wird.
     */
    /** Die blossen Konten einer Besetzung - egal in welcher Fassung. */
    const kontenVon = (b: Besetzung): string[] => {
      if (Array.isArray(b)) return b;
      if (b.teams?.length) {
        return b.teams.flatMap((t) => t.spieler.map((p) => kennung(p.id)));
      }
      return (b.konten ?? []).map(kennung);
    };

    const namenNach = new Map<string, string>();
    const offen = new Set<string>();
    for (const [sitzung, b] of Object.entries(besetzung)) {
      const r = runden.get(sitzung);
      if (!r) continue;
      const da = new Set<string>();
      for (const t of r.teams) for (const sp of t.spieler) da.add(kennung(sp.id));
      for (const k of kontenVon(b)) if (!da.has(k) && !nachKonto.has(k)) offen.add(k);
    }
    if (offen.size) {
      try {
        const { token } = await getToken();
        const namen = await loeseNamenAuf([...offen], token);
        for (const [id, name] of Object.entries(namen)) namenNach.set(id, name);
      } catch { /* ohne Namen bleibt die gekuerzte Kennung */ }
    }
    for (const [sitzung, b] of Object.entries(besetzung)) {
      const r = runden.get(sitzung);
      if (!r) continue;

      /*
       * Wo das Replay die Platzierung kennt, gilt sie.
       *
       * Sie ist abgelesen, nicht abgeleitet - der C#-Leser gibt die
       * vollstaendige Aufstellung eines Matches heraus, nachgemessen
       * zwanzig Teams mit den Plaetzen eins bis zwanzig, lueckenlos. Epics
       * Bestenliste hat an derselben Stelle Loecher, weil sie einzelne
       * Matches eines Teams nicht fuehrt.
       *
       * Getroffen werden die Teams ueber die Konto-Kennung; wo Epic schon
       * einen Platz nennt, bleibt er stehen, damit sich beide Quellen nicht
       * gegenseitig ueberschreiben.
       */
      const ausReplay = !Array.isArray(b) ? (b.teams ?? []) : [];
      const platzFuer = new Map<string, number>();
      for (const t of ausReplay) {
        if (t.platz === null || t.platz === undefined) continue;
        for (const p of t.spieler) platzFuer.set(kennung(p.id), t.platz);
      }
      if (platzFuer.size) {
        for (const t of r.teams) {
          if (t.platz !== null && t.platz !== undefined) continue;
          for (const sp of t.spieler) {
            const p = platzFuer.get(kennung(sp.id));
            if (p !== undefined) { t.platz = p; plaetzeAusReplay += 1; break; }
          }
        }
      }

      const konten = kontenVon(b);
      const schonDa = new Set<string>();
      for (const t of r.teams) for (const sp of t.spieler) schonDa.add(kennung(sp.id));

      const neueTeams = new Set<CupEintrag>();
      /*
       * Konten, die Epic ueberhaupt nicht fuehrt.
       *
       * Sie sind der haeufigere Fall: nachgemessen an einem
       * Reload-Duos-Finale stehen von den Konten, die in einer
       * Lobby fehlen, null in der Bestenliste - auch nicht mit null
       * Punkten. Ihr Name laesst sich aber unmittelbar bei Epic
       * nachschlagen, und das ist derselbe Weg, ueber den jeder andere
       * Name dieser Seite kommt.
       */
      const unbekannt: string[] = [];
      for (const konto of konten) {
        if (schonDa.has(konto)) continue;
        const eintrag = nachKonto.get(konto);
        if (eintrag) neueTeams.add(eintrag);
        else unbekannt.push(konto);
      }
      for (const e of neueTeams) {
        const p = e.players.map((sp) => platzFuer.get(kennung(sp.id)))
          .find((x) => x !== undefined) ?? null;
        if (p !== null) plaetzeAusReplay += 1;
        r.teams.push({
          platz: p,
          tagesPlatz: e.rank,
          teamId: e.teamId,
          spieler: e.players.map((sp) => ({ id: sp.id, name: sp.name })),
          elims: null, wins: null, timeAlive: null, damage: null,
          ende: null, punkte: null,
          ausReplay: true,
        });
        nachgetragen += 1;
      }
      /*
       * Als Team, so wie das Replay sie gruppiert.
       *
       * Frueher stand hier je Konto eine eigene Zeile, weil weder Epic noch
       * die Ereignisse verraten, wer mit wem spielte - ein Duo erschien
       * dann zweimal mit demselben Platz. Die tiefe Auswertung des Replays
       * gruppiert die Spieler aber selbst; das ist abgelesen und nicht
       * geraten, also wird es genommen.
       */
      const offenNoch = new Set(unbekannt);
      for (const t of ausReplay) {
        const seine = t.spieler.filter((p) => offenNoch.has(kennung(p.id)));
        if (!seine.length) continue;
        for (const p of seine) offenNoch.delete(kennung(p.id));
        if (t.platz !== null && t.platz !== undefined) plaetzeAusReplay += 1;
        r.teams.push({
          platz: t.platz ?? null,
          tagesPlatz: 0,
          teamId: null,
          spieler: seine.map((p) => ({
            id: kennung(p.id),
            name: p.name ?? namenNach.get(kennung(p.id)) ?? kennung(p.id).slice(0, 8),
          })),
          elims: null, wins: null, timeAlive: null, damage: null,
          ende: null, punkte: null,
          ausReplay: true,
        });
        nachgetragen += 1;
      }
      // Was das Replay nicht gruppiert hat - aeltere Auswertungen ohne
      // Aufstellung -, bleibt einzeln stehen. Ein Platz steht dort nicht.
      for (const konto of offenNoch) {
        r.teams.push({
          platz: platzFuer.get(konto) ?? null,
          tagesPlatz: 0,
          teamId: null,
          spieler: [{ id: konto, name: namenNach.get(konto) ?? konto.slice(0, 8) }],
          elims: null, wins: null, timeAlive: null, damage: null,
          ende: null, punkte: null,
          ausReplay: true,
        });
        nachgetragen += 1;
      }
    }

    /*
     * Und die eigenen Werte danebenlegen, wo es welche gibt.
     *
     * Sie haengen an Match und Konto. Betroffen ist immer nur die Zeile
     * des eigenen Teams; alle anderen bleiben, wie Epic sie liefert - fuer
     * sie existieren diese Zahlen schlicht nicht.
     */
    /*
     * Mit dem besten bekannten Stand jeder Runde vereinigen (siehe besteRunde) und bekannte Namen einsetzen - vor allem anderen, damit alles
     * Weitere aus derselben Aufstellung kommt.
     */
    for (const [sitzung, r] of runden) runden.set(sitzung, rundeVereinigen(sitzung, r));
    for (const r of runden.values()) namenSammeln(r.teams, bekannteNamen);
    if (bekannteNamen.size > 200_000) bekannteNamen.clear();
    /*
     * Wer dann noch als Id dasteht, bekommt seinen Namen aus Heat-Aufstellung, eigenen Daten oder Epic (lib/namenNachtragen) - fuer ALLE Zeilen,
     * die laufende und die juengste Runde zuerst (Betreiber, Heat 2: Platz 1 stand als "b830d2ba").
     */
    const ohneName: string[] = [];
    for (const r of [...runden.values()].sort((a, b) => (b.ende ?? '').localeCompare(a.ende ?? ''))) {
      for (const t of r.teams) for (const sp of t.spieler) if (istIdName(sp.name, sp.id) && !bekannteNamen.has(kennung(sp.id))) ohneName.push(sp.id);
    }
    if (ohneName.length) {
      const gefunden = await namenNachtragen(ohneName, { region: regionAus(window_), heat: /Heat\d+/i.test(window_) });
      for (const [id, n] of gefunden) bekannteNamen.set(id, n);
    }
    for (const r of runden.values()) r.teams = r.teams.map((t) => namenEinsetzen(t, bekannteNamen));

    const eigene = await eigeneWerte();
    let mitEigenen = 0;
    if (eigene.size) {
      for (const [sitzung, r] of runden) {
        const jeKonto = eigene.get(sitzung.toLowerCase());
        if (!jeKonto) continue;
        for (const t of r.teams) {
          for (const sp of t.spieler) {
            const w = jeKonto.get(kennung(sp.id));
            if (w) { t.eigen = w; mitEigenen += 1; break; }
          }
        }
      }
    }

    const jetzt = Date.now();

    /*
     * Die Runden in ihrer Reihenfolge.
     *
     * Nummeriert wird nach der Endzeit, nicht nach der Reihenfolge, in der
     * Epic sie ausliefert - die haengt am Team, dessen Liste gerade gelesen
     * wurde. "Spiel 3" soll fuer alle dasselbe Spiel meinen.
     */
    const spiele = [...runden.entries()]
      .map(([id, r]) => ({
        id,
        ende: r.ende,
        beginne: r.beginne,
        teams: r.teams.sort((a, b) =>
          (a.platz ?? 9999) - (b.platz ?? 9999) || a.tagesPlatz - b.tagesPlatz),
      }))
      .sort((a, b) => (a.ende ?? '').localeCompare(b.ende ?? ''))
      .map((s, i) => {
        const plaetze = s.teams
          .map((x) => x.platz)
          .filter((n): n is number => typeof n === 'number');
        const hoechster = plaetze.length ? Math.max(...plaetze) : 0;
        const niedrigster = plaetze.length ? Math.min(...plaetze) : 0;

        /*
         * Der Beginn der Runde - der mittlere der errechneten Anfaenge.
         *
         * Der Mittelwert waere anfaellig: ein Team, dessen Lebenszeit Epic
         * abweichend zaehlt, zoege ihn mit. Der mittlere Wert nicht.
         */
        const sortiert = [...s.beginne].sort((a, b) => a - b);
        const beginn = sortiert.length
          ? sortiert[Math.floor(sortiert.length / 2)] : null;

        /*
         * Laeuft diese Lobby noch?
         *
         * Zwei Bedingungen zusammen: es gibt noch keinen ersten Platz, und
         * die letzte Ausscheidung liegt nicht lange zurueck. Ohne die zweite
         * gaelte jede Lobby, aus der wir nur einen Ausschnitt sehen, auf
         * ewig als laufend.
         */
        const letzteAenderung = s.ende ? Date.parse(s.ende) : 0;
        const live = niedrigster > 1
          && letzteAenderung > 0
          && jetzt - letzteAenderung < LIVE_FENSTER;

        /*
         * Ist diese Aufstellung vollstaendig?
         *
         * Epics Bestenliste gibt hoechstens zehntausend Plaetze heraus. In
         * einer Qualifikation mit mehr Teilnehmern fehlen deshalb genau die
         * Lobby-Mitglieder, die weiter hinten stehen - und dann steht eine
         * Liste da, in der auf Platz 2 der Platz 5 folgt.
         *
         * Der Betreiber dazu: "Wenn Du schon eine Lobby erstellst mit einer
         * Liste, dann jeden Spieler von eins bis hundert. Wenn Du mal nicht
         * alle hast, dann schreibst Du nur die Match-ID hin."
         *
         * Bei einer laufenden Lobby gilt das nicht: dort fehlen die Teams,
         * die noch leben, und das ist keine Luecke, sondern der Spielstand.
         * Erwartet werden deshalb nur die Plaetze unterhalb des niedrigsten
         * gesehenen.
         */
        const erwartet = hoechster - (live ? niedrigster : 1) + 1;
        /*
         * Doppelte Platznummern sind kein Loch.
         *
         * Epic vergibt bei einem Verbindungsabbruch schon einmal denselben
         * Platz zweimal. Frueher galt eine Lobby deshalb als unvollstaendig,
         * obwohl kein einziger Platz fehlte - von siebenundneunzig beendeten
         * Runden bestanden null die Pruefung, und die Aufstellung blieb
         * ueberall verborgen. Gezaehlt werden deshalb die verschiedenen
         * Plaetze, nicht die Zeilen.
         */
        const einmalig = new Set(plaetze);
        const vollstaendig = plaetze.length > 0 && einmalig.size >= erwartet;

        return {
          id: s.id,
          ende: s.ende,
          teams: s.teams,
          nummer: i + 1,
          /** Vom Admin abgesagt - zaehlt nicht (lib/abgesagt). */
          abgesagt: abgesagt.has(s.id),
          live,
          /** Beginn der Runde als ISO-Zeit - hergeleitet, siehe oben. */
          beginn: beginn ? new Date(beginn).toISOString() : null,
          /**
           * Wie lange die Runde laeuft beziehungsweise lief, in Sekunden.
           * Bei einer laufenden Lobby bis jetzt, sonst bis zur letzten
           * Ausscheidung.
           */
          dauer: beginn
            ? Math.max(0, Math.round(
              ((live ? jetzt : letzteAenderung || jetzt) - beginn) / 1000))
            : null,
          /** Der hoechste vergebene Platz - so gross war die Lobby. */
          lobby: hoechster || null,
          /**
           * Wie viele Teams noch im Spiel sind.
           *
           * Aus derselben Aufstellung wie die Zeilen (vereinigt, siehe besteRunde) - nie aus einer anderen Abfrage.
           */
          verbleibend: live ? Math.max(0, niedrigster - 1) : 0,
          /** Wie viele Teams wir zu dieser Runde ueberhaupt sehen. */
          gesehen: s.teams.length,
          vollstaendig,
          /** Wie viele Plaetze in der erwarteten Spanne fehlen. */
          fehlend: Math.max(0, erwartet - einmalig.size),
          // Alle Zeiten unbekannt: unbekannt (null), nicht 0.
          laengsteLebenszeit: s.teams.reduce<number | null>(
            (a, t) => (typeof t.timeAlive === 'number' ? Math.max(a ?? 0, t.timeAlive) : a), null),
          sieger: s.teams.find((t) => t.platz === 1)?.spieler.map((x) => x.name) ?? [],
        };
      })
      // Das Juengste zuerst: wer nachsieht, sucht die laufende oder die
      // gerade beendete Runde, nicht die von vor zwei Stunden.
      .sort((a, b) => (b.ende ?? '').localeCompare(a.ende ?? ''));

    /*
     * Merken, dass hier gerade gespielt wird.
     *
     * Danach richtet sich die Frist der naechsten Antwort: waehrend eines
     * Spieltags soll sie nach fuenfzehn Sekunden wieder faellig sein, sonst
     * nach einer Minute.
     */
    if (spiele.some((x) => x.live)) {
      zuletztLive.set(`${event}|${window_}`, Date.now());
    }

    /*
     * Reichte die Bestenliste ueberhaupt bis ans Ende des Feldes?
     *
     * Eine Lobby wird aus den Teams gebaut, die in der Bestenliste stehen.
     * Epic gibt daraus hoechstens zehntausend Plaetze heraus; wer im
     * Tagesranking dahinter liegt, kommt in keiner Aufstellung vor - auch
     * dann nicht, wenn er in seiner Lobby Dritter wurde.
     *
     * Bisher fiel das nur auf, wenn dadurch eine Luecke entstand ("auf
     * Platz 2 folgt Platz 7"). Endet eine Aufstellung dagegen glatt bei
     * acht, sieht sie vollstaendig aus und ist es nicht: die Plaetze
     * danach fehlen geschlossen. Der Betreiber hat genau das gemeldet -
     * "im Bild zwei wird nicht mal gesagt, dass da Stats fehlen".
     *
     * Kam die Bestenliste an ihre Grenze, gilt das fuer jede Aufstellung
     * dieses Spieltags, und die Anzeige sagt es dazu.
     */
    const feldGrenze = daten.entries.length >= limit;

    /*
     * Bei tausenden Lobbys zeigt die Seite nur die mit genug bekannten Spielern; der Rest kam trotzdem mit, ueber 30 MB fuer eine leere Liste. Diese Lobbys gehen nur noch als Zeile
     * ohne Teams heraus: die Zahlen stimmen, und der Browser hat nichts zu tun. Sieger als leere Liste statt undefined (02.12.2026): die
     * Eventseite las sieger.length ungeprueft - der Admin sieht alle Lobbys, die Seite fiel auf "500".
     */
    const ausgedient = (sp: { id?: string; teams?: Array<{ spieler?: unknown[] }> }, seiten: Record<string, unknown>) => !seiten[String(sp.id)]
      && (sp.teams ?? []).reduce((n, z) => n + (z.spieler?.length ?? 0), 0) < 60;
    const seiten = (spiele as unknown[]).length > 300 ? await replayIndex().catch(() => ({})) : null;
    const schlank = seiten ? (spiele as Array<Record<string, unknown>>).map((sp) => (ausgedient(sp as never, seiten) ? { ...sp, teams: [], sieger: [], schmal: true } : sp)) : spiele;

    const antwort = NextResponse.json({
      spiele: schlank,
      teams: daten.entries.length,
      /** Stiess die Bestenliste an ihre Grenze? Dann fehlen Plaetze unten. */
      feldGrenze,
      /** Wie viele Teams aus den Replays nachgetragen wurden. */
      nachgetragen,
      /** Wie viele Plaetze aus dem Replay stammen statt aus der Bestenliste. */
      plaetzeAusReplay,
      /** Zu wie vielen Zeilen eigene Replay-Werte vorliegen. */
      mitEigenen,
      /** Steht eine Punktetabelle zur Verfuegung? */
      mitPunkten: wertung.length > 0,
      hinweis: 'Values are per team, the way Epic reports them.',
    });
    // Fuer GET: eine laufende Runde bekommt im CDN keine veraltete Kopie (siehe cdnSpeichern).
    if (spiele.some((x) => x.live)) antwort.headers.set(LIVE_KOPF, '1');
    return antwort;
  } catch (e) {
    const login = e instanceof EpicLoginNoetig;
    return NextResponse.json(
      { error: (e as Error).message, needsLogin: login },
      { status: login ? 401 : 500 },
    );
  }
}

/**
 * Das Finale der Globals: die Matches beider Tage in einer Liste.
 *
 * Es hat bei Epic keine eigene Bestenliste (lib/globalsGesamt). Jeder Tag
 * wird wie sonst gerechnet; jedes Match traegt seinen Tag und sein Fenster
 * (etwa zum Absagen einer Runde), die Liste bleibt nach Zeit geordnet.
 */
async function globalsMatches(request: Request) {
  const teile = await Promise.all(GLOBALS_TAGE.map(async (t) => {
    const u = new URL(request.url);
    u.searchParams.set('event', GLOBALS_EVENT);
    u.searchParams.set('window', t.windowId);
    const r = await holeRoh(new Request(u));
    return { t, r, j: await r.clone().json() as Record<string, unknown> & { spiele?: Array<{ ende?: string | null }> } };
  }));
  const kaputt = teile.find((x) => !x.r.ok);
  if (kaputt) return kaputt.r;
  const zahl = (k: string) => teile.reduce((a, x) => a + (Number(x.j[k]) || 0), 0);
  const spiele = teile
    .flatMap(({ t, j }) => (j.spiele ?? []).map((s) => ({ ...s, tag: t.titel, fenster: t.windowId })))
    .sort((a, b) => (b.ende ?? '').localeCompare(a.ende ?? ''));
  return NextResponse.json({
    ...teile[teile.length - 1].j,
    spiele,
    teams: Math.max(...teile.map((x) => Number(x.j.teams) || 0)),
    feldGrenze: teile.some((x) => x.j.feldGrenze === true),
    nachgetragen: zahl('nachgetragen'),
    plaetzeAusReplay: zahl('plaetzeAusReplay'),
    mitEigenen: zahl('mitEigenen'),
    mitPunkten: teile.every((x) => x.j.mitPunkten === true),
    zusammengerechnet: GLOBALS_TAGE.map((t) => t.windowId),
  }, { headers: teile.some((x) => x.r.headers.get(LIVE_KOPF)) ? { [LIVE_KOPF]: '1' } : {} });
}

/**
 * Die Matches mehrerer Tage eines Finales in einer Liste (?windows=a,b, Betreiber 28.10.2026: kumulatives Turnier) - wie bei den Globals: jeder Tag wird wie sonst gerechnet, jedes Match
 * traegt seinen Tag und sein Fenster, die Liste bleibt nach Zeit geordnet.
 */
async function tageMatches(request: Request, event: string, windows: string[]) {
  const teile = await Promise.all(windows.map(async (w) => {
    const u = new URL(request.url);
    u.searchParams.set('event', event);
    u.searchParams.set('window', w);
    u.searchParams.delete('windows');
    const r = await holeRoh(new Request(u));
    return { w, r, j: await r.clone().json() as Record<string, unknown> & { spiele?: Array<{ ende?: string | null }> } };
  }));
  const kaputt = teile.find((x) => !x.r.ok);
  if (kaputt) return kaputt.r;
  const zahl = (k: string) => teile.reduce((a, x) => a + (Number(x.j[k]) || 0), 0);
  const spiele = teile
    .flatMap(({ w, j }) => (j.spiele ?? []).map((s) => ({ ...s, tag: tagTitel(w), fenster: w })))
    .sort((a, b) => (b.ende ?? '').localeCompare(a.ende ?? ''));
  return NextResponse.json({
    ...teile[teile.length - 1].j,
    spiele,
    teams: Math.max(...teile.map((x) => Number(x.j.teams) || 0)),
    feldGrenze: teile.some((x) => x.j.feldGrenze === true),
    nachgetragen: zahl('nachgetragen'),
    plaetzeAusReplay: zahl('plaetzeAusReplay'),
    mitEigenen: zahl('mitEigenen'),
    mitPunkten: teile.every((x) => x.j.mitPunkten === true),
    zusammengerechnet: windows,
  }, { headers: teile.some((x) => x.r.headers.get(LIVE_KOPF)) ? { [LIVE_KOPF]: '1' } : {} });
}

/** Kopf der Antwort: mindestens eine Runde laeuft gerade. */
const LIVE_KOPF = 'X-Runde-Live';

/*
 * Laeuft eine Runde, haelt das CDN die Antwort hoechstens 2 s und gibt danach KEINE veraltete Kopie mehr heraus (kein stale-while-revalidate):
 * mit swr bekam ein Besucher nach einem neueren Stand wieder einen aelteren - "30 / 39", dann "35 / 39" (Betreiber, FNCS Heat 2, 15.11.2026).
 */
function cdnSpeichern(r: Response): Response {
  return r.headers.get(LIVE_KOPF) ? zwischenspeichern(r, 2, 0) : zwischenspeichern(r, 5);
}

/** Fuer alle gleich - Vercels Zwischenspeicher beantwortet Wiederholungen (lib/zwischenspeicher). */
async function holeGET(request: Request) {
  const p = new URL(request.url).searchParams;
  const tageListe = (p.get('windows') ?? '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 6);
  // 60 s im CDN liessen nach einem Neuladen ein schon gesehenes Game wieder verschwinden (Betreiber, Heat 2, 15.11.2026) - jetzt hoechstens 5 s.
  if (tageListe.length > 1 && p.get('event')) return cdnSpeichern(await tageMatches(request, p.get('event') as string, tageListe));
  if (istGlobalsFinale(p.get('event'), p.get('window'))) {
    return cdnSpeichern(await globalsMatches(request));
  }
  // Der Reload-Knopf (frisch=1) geht nie an einen Zwischenspeicher: wer drueckt, will den Stand von Epic jetzt.
  if (new URL(request.url).searchParams.get('frisch') === '1') {
    const r = await holeRoh(request);
    try { r.headers.set('Cache-Control', 'no-store'); r.headers.set('CDN-Cache-Control', 'no-store'); } catch { /* unveraenderlich */ }
    return r;
  }
  return cdnSpeichern(await holeRoh(request));
}

/** Jede Antwort mit den Spielerfotos von jetzt, nicht von der Rechnung (lib/aktuelleFotos). */
export async function GET(request: Request) {
  return antwortMitAktuellenFotos(await holeGET(request));
}
