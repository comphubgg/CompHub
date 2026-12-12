import { NextResponse, after } from 'next/server';
import {
  turnierOptik, nameAusFenstern, gecacht, cupsGruppiert, REGIONEN, REGION_TEXT, STANDARD_ARTEN,
  schreibeArchiv, leseArchiv, archivCups, EpicLoginNoetig,
  katalogVerschlechtert, katalogAktuell, epicKatalogErfolgStand,
  type CupArt, type CupGruppe,
} from '@/lib/epicCups';
import { AblageNichtErreichbar, fertigeAntwort, FRISCH_LIVE_MS } from '@/lib/antwortSpeicher';
import { mitDezemberCups } from '@/lib/dezemberCups';
import { ergaenzeTurniere } from '@/lib/turnierAnzeige';
import { globalsVereint } from '@/lib/globalsCup';
import { groesseAus, istZeroBuild } from '@/lib/cupTitel';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

/*
 * Laufend, kommt, vorbei - vom Stand jetzt.
 *
 * Der Katalog wird abgelegt und bis zu einige Minuten alt ausgeliefert.
 * Seine Zustaende wurden aber beim Rechnen bestimmt; ein Cup, der seither
 * angefangen hat, stuende noch als "kommt" da. Beginn und Ende stehen an
 * jedem Fenster - daraus laesst sich der Zustand jederzeit neu ablesen,
 * ohne irgendetwas zu holen.
 */
function zustaendeJetzt(cups: CupGruppe[]): CupGruppe[] {
  const jetzt = Date.now();
  return cups.map((c) => {
    let live = false; let vorbei = false; let naechster: number | null = null;
    const regionen: CupGruppe['regionen'] = {};
    for (const [r, liste] of Object.entries(c.regionen ?? {})) {
      regionen[r] = liste.map((w) => {
        if (typeof w.end !== 'number') return w;
        const status: typeof w.status =
          jetzt >= w.begin && jetzt < w.end ? 'live' : jetzt < w.begin ? 'kommt' : 'vorbei';
        return status === w.status ? w : { ...w, status };
      });
      for (const w of regionen[r]) {
        if (w.status === 'live') live = true;
        if (w.status === 'vorbei') vorbei = true;
        if (w.status === 'kommt' && (naechster === null || w.begin < naechster)) naechster = w.begin;
      }
    }
    return { ...c, regionen, live, vorbei, naechsterStart: live ? c.naechsterStart : naechster };
  });
}

/*
 * Namen, an denen man die Kacheln unterscheidet (Betreiber, 19.10.2026: zweimal "Performance Evaluation" am selben Tag, einmal gar nur "Fortnite").
 *
 * Epic fuehrt die Performance Evaluation als zwei Reihen - Duos in drei Regionen, Trios in zweien - und nennt die eine nur "Fortnite". Ein Titel
 * "Fortnite" wird aus den Fensterkennungen gelesen; tragen mehrere Cups denselben Titel, steht die Teamgroesse dahinter ("... Cup · Duos").
 */
/** Sieht der Titel aus wie Epics interne Kennung ("s42_arenas_fightnight")? Dann hat Epic keinen Anzeigenamen geliefert. */
const istKennung = (t: string) => /^[a-z0-9]+(_[a-z0-9]+)+$/i.test(t.trim());

/** Eine Kennung lesbar: "s42_arenas_fightnight" -> "Arenas Fight Night". Zusammengeschriebene Woerter, die Epic oft so fuehrt, werden getrennt. */
const ZUSAMMEN: Record<string, string> = { fightnight: 'Fight Night', cashcup: 'Cash Cup', zerobuild: 'Zero Build', lastchance: 'Last Chance', grandfinal: 'Grand Final', grandfinals: 'Grand Finals' };
function lesbar(kennung: string): string {
  return kennung.trim().replace(/^s\d+_/i, '').split('_').filter(Boolean)
    .map((w) => ZUSAMMEN[w.toLowerCase()] ?? (w.length <= 3 && /^(fncs|lcq|ewc|ttv|vcc)$/i.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .join(' ');
}

function benenne(cups: CupGruppe[]): CupGruppe[] {
  // Epic liefert Titel gelegentlich mit Tabulator oder doppelten Leerzeichen (Arenas Performance Evaluation) - erst glaetten.
  cups = cups.map((c) => ({ ...c, titel: c.titel.replace(/\s+/g, ' ').trim() }));
  const erstes = (c: CupGruppe) => Object.values(c.regionen ?? {}).flat()[0];
  // Epics Anzeigenamen je Turnierkennung - fuer Eintraege, denen Epic keinen Namen gab, aber ein anderer Eintrag desselben Turniers einen hat.
  const nameJeTurnier = new Map<string, string>();
  for (const c of cups) {
    const ev = erstes(c)?.eventId;
    if (ev && !istKennung(c.titel) && c.titel.trim().toLowerCase() !== 'fortnite' && !nameJeTurnier.has(ev)) nameJeTurnier.set(ev, c.titel);
  }
  // Ein Eintrag ohne Namen, dessen Spielfenster alle schon ein benannter Eintrag fuehrt, ist derselbe Cup noch einmal (Fight Night, 29.10.2026).
  const fensterBenannt = new Set(cups.filter((c) => !istKennung(c.titel)).flatMap((c) => Object.values(c.regionen ?? {}).flat().map((w) => w.windowId)));
  const ohneDoppelte = cups.filter((c) => {
    if (!istKennung(c.titel)) return true;
    const eigene = Object.values(c.regionen ?? {}).flat().map((w) => w.windowId);
    return !eigene.length || eigene.some((w) => !fensterBenannt.has(w));
  });
  const roh = ohneDoppelte.map((c) => {
    if (istKennung(c.titel)) {
      const ev = erstes(c)?.eventId;
      return { ...c, titel: (ev && nameJeTurnier.get(ev)) || lesbar(c.titel) };
    }
    if (c.titel.trim().toLowerCase() !== 'fortnite') return c;
    const ids = Object.values(c.regionen ?? {}).flat().map((w) => w.windowId);
    const n = nameAusFenstern(ids);
    return n ? { ...c, titel: n } : c;
  });
  // Das Bild, das der Betreiber fuer den Mobile Test Cup geschickt hat (19.10.2026).
  for (let i = 0; i < roh.length; i++) if (/mobiles*tests*cup/i.test(roh[i].titel)) roh[i] = { ...roh[i], bild: '/cups/mobile-test-cup.jpg' };
  // Die Arenas (Cash Cups, Fight Night) fuehrt Epic ohne Vorschaubild - das offizielle Bild der Ankuendigung, das der Betreiber geschickt hat (26.10.2026), steht stattdessen da.
  for (let i = 0; i < roh.length; i++) if (/arenas?/i.test(roh[i].id) && !roh[i].bild) roh[i] = { ...roh[i], bild: '/cups/arenas-fight-night.webp' };
  // PlayStation Cup Zero Build: Epic liefert fuer den normalen UND den Zero-Build-PS-Cup dasselbe generische Banner - der Betreiber hat das offizielle Zero-Build-Banner geschickt (24.11.2026). Nur der ZB-Cup bekommt es; der normale behaelt Epics Bild.
  for (let i = 0; i < roh.length; i++) if (/playstation/i.test(roh[i].id) && /(_zb\b|\bzb\b|zero.?build)/i.test(`${roh[i].id} ${roh[i].titel}`)) roh[i] = { ...roh[i], bild: '/cups/playstation-cup-zero-build.webp' };
  // Trios Cash Cup: Epic fuehrt nur die allgemeine Cash-Cup-Kachel - das offizielle Bild mit den drei Skins, das der Betreiber geschickt hat (8.12.2026), steht stattdessen da.
  for (let i = 0; i < roh.length; i++) if (/trios?_?cash|trios?\b.*cash cup/i.test(`${roh[i].id} ${roh[i].titel}`) && !/arenas?/i.test(roh[i].id)) roh[i] = { ...roh[i], bild: '/cups/trios-cash-cup.webp' };
  const je = new Map<string, number>();
  for (const c of roh) { const k = c.titel.trim().toLowerCase(); je.set(k, (je.get(k) ?? 0) + 1); }
  const benannt = roh.map((c) => {
    if ((je.get(c.titel.trim().toLowerCase()) ?? 0) < 2) return c;
    const w = erstes(c);
    const g = groesseAus(w?.playlist, w?.eventId, c.id);
    return g && !new RegExp(g, 'i').test(c.titel) ? { ...c, titel: `${c.titel} · ${g}` } : c;
  });
  /*
   * Die Spielart steht im Namen, ausgeschrieben wie bei Fortnite Tracker (Betreiber, 26.10.2026: "nicht ZB, sondern Zero Build ausgeschrieben - 'Slender Man Cup Zero Build Reload',
   * 'Solo Reload Ranked Cup (Zero Build)' -, ein bisschen offensichtlicher und erklaerlicher"; und "bei normal einfach normal lassen"): Zero Build, Reload oder beides in Klammern hinter dem
   * Titel. Gelesen aus Playlist, Kennung und Untertitel - nichts geraten. Steht das Wort schon im Titel (Epics eigene Namen wie "Solo Reload Ranked Cup (Battle Royale)"), bleibt er.
   */
  return benannt.map((c) => {
    const w = erstes(c);
    const quelle = `${w?.playlist ?? ''} ${w?.eventId ?? ''} ${c.id} ${(c as { untertitel?: string }).untertitel ?? ''}`;
    const zb = istZeroBuild(quelle);
    const reload = /reload/i.test(quelle);
    const fehlt = [zb && !istZeroBuild(c.titel) ? 'Zero Build' : '', reload && !/reload/i.test(c.titel) ? 'Reload' : ''].filter(Boolean);
    // Auch die Cups mit Bauen sagen es (Betreiber, 26.10.2026: "ob Zero Build oder nicht Zero Build im Titel"): "(Battle Royale)" - bei den FNCS-Reihen (Championship, Division) ist es ohnehin klar.
    // Nicht bei Cups auf einer eigenen Insel (Playlist "VK_Play", z. B. die Arenas-Cups - Boxfights im Bauen-Modus, keine BR-Karte; Betreiber, 2.11.2026).
    const eigeneInsel = /VK_Play|Creative|Arena/i.test(`${w?.playlist ?? ''} ${c.id} ${c.titel}`);
    if (!fehlt.length && !zb && !reload && !eigeneInsel && c.art !== 'championship' && c.art !== 'division' && !/battle royale|\(br\)/i.test(c.titel) && (w?.playlist || w?.eventId)) fehlt.push('Battle Royale');
    return fehlt.length ? { ...c, titel: `${c.titel} (${fehlt.join(' ')})` } : c;
  });
}

// Alle Cups, je Turnier ueber die Regionen zusammengefasst - mit Titel,
// Kachelbild und Farbe von Epic.
//
//   ?modus=aktuell   -> Standard-Cups, nur laufend und kommend (Voreinstellung)
//   ?modus=standard  -> Standard-Cups ueber alle Zeiten, auch vergangene
//   ?modus=alle      -> wirklich alles, auch Ranked, Mobile und Skin-Cups
//   ?modus=vorbei    -> nur, was schon gelaufen ist
//   ?modus=alle-aktuell -> wie "alle" (jede Art, auch kleine Divisionen), aber nur laufend und kommend
//
// Ausser bei "aktuell" kommen die Cups aus dem eigenen Archiv dazu: Epics
// Ereignisliste ist ein rollendes Fenster und laesst Vergangenes fallen.
//   ?arten=division,finals   -> feine Auswahl, sticht den Modus
//   ?regions=EU,NAC

/*
 * Ein Spieltag gehoert nur zu der Region, die seine Kennung nennt.
 *
 * Epic fuehrt den Duo-Performance-Cup als ein NA-Turnier, das NA Central und NA West offensteht; der Katalog legte dieselben Fenster
 * ("..._NAC") deshalb unter beiden Regionen ab. Der Betreiber (29.10.2026): auf der Event-Seite stand jeder Tag zweimal, und "Generate map"
 * waehlte unter NA West einfach NAC. Steht derselbe Spieltag schon unter seiner eigenen Region, faellt die Kopie weg; eine Region ohne
 * eigene Spieltage verschwindet aus dem Cup.
 */
function ohneFremdeFenster(cups: CupGruppe[]): CupGruppe[] {
  return cups.map((c) => {
    const regionen = Object.entries(c.regionen ?? {});
    let geaendert = false;
    const neu: CupGruppe['regionen'] = {};
    for (const [r, liste] of regionen) {
      const eigene = liste.filter((w) => {
        const endung = /_([A-Z]{2,4})$/.exec(w.windowId)?.[1];
        const fremd = endung && endung !== r && (REGIONEN as readonly string[]).includes(endung)
          && (c.regionen?.[endung] ?? []).some((x) => x.windowId === w.windowId);
        if (fremd) geaendert = true;
        return !fremd;
      });
      if (eigene.length) neu[r] = eigene;
    }
    return geaendert ? { ...c, regionen: neu } : c;
  });
}

/*
 * Waechter: liefert Epic seit > 15 Minuten keinen Katalog mehr, einmal melden.
 *
 * Normal wird der Katalog unter Besuch alle paar Minuten im Hintergrund erneuert; jeder
 * geglueckte Abruf setzt epicKatalogErfolgStand. Bleibt das stehen (Anmeldung abgelaufen,
 * Drosselung, Zeitueberschreitung), liefert die Seite zwar weiter den letzten guten Stand -
 * aber niemand saehe, dass seit einer Weile nichts Frisches mehr kommt. Darum hier eine
 * Logzeile (hoechstens alle 5 Min.) und hoechstens stuendlich eine Zeile in #admin-alarm.
 */
const WACHE = ((globalThis as { __comphubKatalogWache?: { log: number; alarm: number } })
  .__comphubKatalogWache ??= { log: 0, alarm: 0 });

function nachKatalogWachen(alle: CupGruppe[]): void {
  const stand = epicKatalogErfolgStand();
  if (!stand) return;                         // In diesem Prozess noch kein Erfolg - nichts zu vergleichen.
  const stille = Date.now() - stand;
  if (stille <= 15 * 60_000) return;          // Frisch genug.
  const jetzt = Date.now();
  const min = Math.round(stille / 60_000);
  const aktuell = katalogAktuell(alle);
  if (jetzt - WACHE.log > 5 * 60_000) {
    WACHE.log = jetzt;
    console.warn(`[cup-catalog] Epic liefert seit ${min} Min. keinen Katalog mehr - `
      + `ausgeliefert: ${aktuell} laufende/kommende Cups (letzter guter Stand).`);
  }
  if (jetzt - WACHE.alarm < 60 * 60_000) return;   // Kein Dauerfeuer.
  WACHE.alarm = jetzt;
  try {
    after(async () => {
      try {
        const { schickeAlarm } = await import('@/lib/discord');
        await schickeAlarm({
          titel: 'Events: Epic liefert keinen Katalog',
          text: `Epic hat seit ${min} Minuten keinen Cup-Katalog geliefert (Anmeldung abgelaufen, `
            + `gedrosselt oder Zeitueberschreitung). Ausgeliefert wird der letzte gute Stand mit `
            + `${aktuell} laufenden/kommenden Cups. Faellt er auf 0, zeigt die Events-Seite nur noch `
            + `Beendetes. Pruefen: npm run epic-login bzw. Epic-Status.`,
        });
      } catch { /* ohne Discord bleibt die Logzeile */ }
    });
  } catch { /* ausserhalb einer Anfrage gibt es after nicht - dann nur die Logzeile */ }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const gewaehlt = (searchParams.get('regions') ?? '').split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((s) => (REGIONEN as readonly string[]).includes(s));
  const regionen = gewaehlt.length ? gewaehlt : REGIONEN;

  const modus = searchParams.get('modus') ?? 'aktuell';
  const arten = (searchParams.get('arten') ?? '').split(',')
    .map((s) => s.trim()).filter(Boolean) as CupArt[];

  try {
    /*
     * Erst der Arbeitsspeicher, dann die Ablage, erst zuletzt Epic.
     *
     * Bei Vercel faengt jede neue Instanz mit leerem Speicher an - und holte
     * dann den ganzen Katalog von Epic: sieben Regionen, ein paar Megabyte,
     * gemessen sechzehn Sekunden. Der Betreiber: "braucht jetzt wirklich
     * fuenf Jahre, um ueberhaupt die Cups zu laden." Jetzt liegt der fertige
     * Katalog in der Ablage; eine kalte Instanz liest ihn dort in einem
     * Zug und erneuert ihn im Hintergrund, wenn er aelter als fuenf Minuten
     * ist. Gewartet wird nur noch, wenn wirklich gar nichts da ist.
     */
    /*
     * Rueckfall (8.12.2026): sperrt Epic die Anmeldung des Servers und liegt kein fertiger Katalog in der Ablage, stand auf dem Events-Tab nur "Loading".
     * Dann die Cups aus dem eigenen Archiv (cup-archiv.json) - es fuehrt auch die kommenden Spieltage, live/kommt/vorbei rechnet archivCups nach der Uhr.
     * Ohne Archiv bleibt es beim Fehler. Eine fehlende Anmeldung (EpicLoginNoetig) geht wie bisher durch.
     */
    const notfallAusArchiv = async (e: unknown) => {
      if (e instanceof EpicLoginNoetig) throw e;
      const ersatz = await archivCups().catch(() => []);
      if (!ersatz.length) throw e;
      console.warn(`Cup-Katalog aus dem Archiv (${ersatz.length} Cups): ${String((e as Error)?.message ?? e).slice(0, 120)}`);
      return ersatz;
    };
    const schluessel = `catalog|${regionen.join(',')}`;
    const alle = zustaendeJetzt(await gecacht(schluessel, 60_000, async () => {
      try {
        // katalogVerschlechtert: ein teil-gescheiterter (zu kurzer) Katalog ohne Live/Demnaechst
        // ersetzt den letzten guten nicht - er wird ausgeliefert, aber nicht abgelegt.
        return await fertigeAntwort(schluessel, () => cupsGruppiert(regionen), FRISCH_LIVE_MS,
          true, undefined, undefined, katalogVerschlechtert);
      } catch (e) {
        // Die Ablage antwortet nicht - dann direkt von Epic, das ist hier
        // ohnehin die Quelle. Vorher stand auf der Turnierseite eine
        // Fehlerseite von Vercel statt der Liste.
        if (e instanceof AblageNichtErreichbar) return cupsGruppiert(regionen).catch(() => notfallAusArchiv(e));
        return notfallAusArchiv(e);
      }
    }));

    // Waechter: liefert Epic seit > 15 Minuten keinen Katalog mehr, obwohl Cups liefen, einmal melden.
    nachKatalogWachen(alle);

    // Jeden Durchlauf mitschreiben, damit die Vergangenheit waechst.
    // Epic selbst haelt vergangene Cups nur wenige Tage vor.
    // Das Archiv ist ein Zusatz: scheitert sein Schreiben (GitHub drosselt, 20.10.2026), darf das die Liste nicht kippen - vorher stand auf dem Events-Tab
    // "Ablage (GitHub) gedrosselt bis ..." statt der Cups.
    let neuImArchiv = 0;
    let archivFehler = false;
    try { neuImArchiv = await schreibeArchiv(alle); } catch { archivFehler = true; }

    // "alle" laesst jede Art durch, die beiden anderen Modi zeigen die
    // Standard-Arten - "aktuell" zusaetzlich nur, was noch bevorsteht.
    const erlaubt: CupArt[] = arten.length ? arten
      : modus === 'alle' || modus === 'alle-aktuell' ? [] : STANDARD_ARTEN;

    /*
     * Vergangene Cups liegen nur noch im eigenen Archiv - Epic gibt sie nach
     * wenigen Tagen nicht mehr heraus.
     *
     * Auch "aktuell" liest mit. Frueher blieb das Archiv dort aussen vor,
     * weil dort ohnehin nur Vergangenes vermutet wurde. Von Hand
     * nachgetragene Turniere stehen aber ebenfalls nur im Archiv - der
     * FNCS Global Championship etwa, den Epic als LAN gar nicht als Fenster
     * fuehrt. Er waere damit ausgerechnet in der Ansicht unsichtbar
     * gewesen, in die er gehoert. Was vorbei ist, faellt unten ohnehin
     * durch die Pruefung.
     */
    let ausArchiv: Awaited<ReturnType<typeof archivCups>> = [];
    try { ausArchiv = await archivCups(new Set(alle.map((c) => c.id))); } catch { archivFehler = true; }
    // Die Globals als ein Eintrag (Kumulativ, Day 1, Day 2) - lib/globalsCup.
    // Auch gespeicherte Zeitplaene bekommen die aktuellen, frei verfuegbaren Epic-Bilder.
    const { zusammen, ohneTermin } = ergaenzeTurniere(
      mitDezemberCups(ohneFremdeFenster(benenne(globalsVereint([...alle, ...ausArchiv]))), regionen), await turnierOptik());

    /*
     * Von den Divisionen zaehlt nur die erste.
     *
     * Epic fuehrt Division 1 bis 5, und jede davon in sieben Regionen - in
     * der Uebersicht sind das zwei Dutzend Kacheln, von denen den Betreiber
     * genau eine interessiert: "unter Cup und Upcoming soll nur Division
     * eins sein". Unter "alles" bleibt trotzdem alles sichtbar; weggeworfen
     * wird nichts, nur die Voreinstellung ist aufgeraeumt.
     */
    const kleineDivision = (c: CupGruppe) =>
      /division\s*[2-9]/i.test(c.titel ?? '');

    const passt = (c: CupGruppe) => {
      if (erlaubt.length && !erlaubt.includes(c.art)) return false;
      if (modus !== 'alle' && modus !== 'alle-aktuell' && kleineDivision(c)) return false;
      if (modus === 'aktuell' || modus === 'alle-aktuell') return c.live || c.naechsterStart !== null;
      if (modus === 'vorbei') return c.vorbei;
      return true;
    };

    const cups = zusammen.filter(passt);

    // Zaehlung je Art, damit die Oberflaeche echte Zahlen anzeigen kann.
    const proArt: Record<string, number> = {};
    for (const c of zusammen) proArt[c.art] = (proArt[c.art] ?? 0) + 1;

    let archiv: Awaited<ReturnType<typeof leseArchiv>> = [];
    try { archiv = await leseArchiv(); } catch { archivFehler = true; }

    return NextResponse.json({
      cups,
      ohneTermin,
      proArt,
      // Wahr, wenn das Archiv der vergangenen Cups gerade nicht gelesen werden konnte - die laufenden und kommenden stehen trotzdem da.
      ...(archivFehler ? { archivFehler: true } : {}),
      regionen: Object.fromEntries(regionen.map((r) => [r, REGION_TEXT[r] ?? r])),
      live: zusammen.filter((c) => c.live).length,
      archiv: (() => {
        // "959 Spieltage" war irrefuehrend: das Archiv haelt je Region ein
        // eigenes Fenster, ein Turniertag zaehlt also siebenmal. Was ein
        // Mensch "Spieltag" nennt, ist der Kalendertag - und davon gibt es
        // ein Siebtel.
        const tag = (ms: number) => new Date(ms).toISOString().slice(0, 10);
        return {
          eintraege: archiv.length,
          neu: neuImArchiv,
          cups: ausArchiv.length,
          turniere: new Set([...archiv.map(e => e.id), ...zusammen.filter(c => c.vorbei).map(c => c.id)]).size,
          tage: new Set(archiv.filter((e) => e.begin).map((e) => tag(e.begin))).size,
        };
      })(),
    }, { headers: { 'Cache-Control': 'public, max-age=30, s-maxage=60, stale-while-revalidate=600' } });
  } catch (e) {
    const login = e instanceof EpicLoginNoetig;
    return NextResponse.json(
      { error: (e as Error).message, needsLogin: login },
      { status: login ? 401 : 500 },
    );
  }
}
