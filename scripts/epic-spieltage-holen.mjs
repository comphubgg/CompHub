// Epics Spieltage holen und ablegen (data/epic-spieltage) - die Grundlage der Statistik.
//
// Was Epic hergibt, ist echt und nicht wenig:
//
//   - Platzierung und Punkte
//   - die Konto-Ids aller Teammitglieder
//   - wie viele Matches das Team gespielt hat
//
// Was Epic NICHT hergibt, ist alles je Spieler. Die Eliminierungen im
// Leaderboard gelten fuer das ganze Team; sie landen deshalb unter dem
// Namen "teamElims" und werden in der Turnierliste nicht angezeigt. Eine
// Zahl, die einmal "dieser Spieler" und einmal "dieses Duo" bedeutet, waere
// in derselben Spalte schlimmer als eine Luecke.
//
//   node scripts/epic-spieltage-holen.mjs            -> alles Fehlende
//   node scripts/epic-spieltage-holen.mjs --neu      -> auch Vorhandenes
//
// Wie bei den Platzierungen laeuft die Abfrage ueber die eigene
// Schnittstelle - der Entwicklungsserver muss laufen.

import { promises as fs } from 'fs';
import path from 'path';
import { abdruck, doppelWache } from '../lib/bestenlisteAbdruck.mjs';
import { sessionIdsAus } from '../lib/sessionVorrat.mjs';
import { nachholRang } from '../lib/nachholRang.mjs';

const BASIS = process.env.WERKZEUG_URL || 'http://localhost:3000';
const ABLAGE = path.join(process.cwd(), 'data', 'epic-spieltage');

const neu = process.argv.slice(2).includes('--neu');
/*
 * Ein Zeitrahmen statt "bis alles durch ist" (19.10.2026).
 *
 * Ein offener Cup hat zehntausend Teams; sein Fenster mit limit=10000 zu holen dauert gut anderthalb Minuten. Von gut dreihundert
 * Fenstern in zwei Wochen schaffte der Schritt im stuendlichen Lauf deshalb nie alle - er wurde nach 15 Minuten abgebrochen, und
 * alles, was in dieser Zeit schon geholt war, kam nie ans Release: seit dem 3.10. kamen keine neuen Spieltage mehr an. Jetzt:
 * die Finals zuerst (klein, wichtig), dann die neuesten; drei Abfragen gleichzeitig; und nach SPIELTAGE_MINUTEN (11) hoert der
 * Schritt von selbst auf, damit er fertig wird und das Geholte hochgeladen werden kann. Was fehlt, kommt im naechsten Lauf dran.
 */
const ENDE = Date.now() + (Number(process.env.SPIELTAGE_MINUTEN) || 11) * 60_000;
const GLEICHZEITIG = 3;
const warte = (ms) => new Promise((r) => setTimeout(r, ms));

/** Die Saison steckt im Namen des Fensters: S42_FNCSDivisionalCup_… */
function saisonAus(windowId, cupId) {
  const m = /^(S\d+)_/i.exec(windowId) || /^(s\d+)_/i.exec(cupId ?? '');
  return m ? m[1].toUpperCase() : null;
}

let epicPausiert = false;
async function json(url) {
  const antwort = await fetch(url, { signal: AbortSignal.timeout(240_000) });
  if (!antwort.ok) {
    // Epics 404 kommt als 500 mit "HTTP 404 bei https://events-public-service..." (siehe epic-fenster-suchen.mjs) - fuer die Reparatur unten.
    const text = await antwort.text().catch(() => '');
    // Die Seite meldet Epics Anmelde-Sperre (lib/epicSperre.mjs) - dann bricht der ganze Lauf ab, statt jedes Fenster einzeln anzufragen.
    if (/blockiert gerade die Anmeldung|lässt gerade keine weitere Anmeldung/i.test(text)) { epicPausiert = true; }
    throw new Error(`HTTP ${antwort.status}${/HTTP 404 bei https:\/\/events-public-service|not found/i.test(text) ? ' (Epic: 404)' : ''}${epicPausiert ? ' (Epic-Sperre)' : ''}`);
  }
  const daten = await antwort.json();
  if (daten.error) throw new Error(daten.error);
  return daten;
}

/*
 * Wie weit zurueck geschaut wird.
 *
 * Anlass (23.9.2026): der Solo Victory Cup hatte am 21.9. seinen letzten
 * Spieltag. Danach stand er nicht mehr unter "aktuell" - und genau von dort
 * holte dieses Skript seine Liste. Die Bestenliste des letzten Tages wurde
 * deshalb nie geholt: im Profil fehlte der Spieltag, und mit ihm das
 * Preisgeld. Der Betreiber: "er hat gestern im Solo Victory Cash Cup auch
 * 100 Euro gewonnen ... ich will wissen, wieso du die Stats noch nicht
 * hast."
 *
 * Jetzt kommt die Liste aus dem ganzen Katalog, aber nur zwei Wochen
 * zurueck: alles Aeltere liegt laengst als Datei, und Epic gibt es
 * ohnehin nicht mehr heraus.
 */
// 31 statt 14 Tage (12.12.2026): seit dem 8.12. sperrt Epic die Anmeldung - alles Verpasste soll nach dem Ende der Sperre nachkommen.
const RUECKBLICK_MS = 31 * 24 * 60 * 60 * 1000;
/** Wann eine frueh geholte Liste nach dem Ende eines Spieltags neu geholt wird. */
const NACHHOLEN_MS = [30 * 60 * 1000, 24 * 60 * 60 * 1000];

async function main() {
  const katalog = await json(`${BASIS}/api/cup-catalog?modus=alle`);

  /*
   * Frueher wurde uebersprungen, was die Szene-Quelle schon hat.
   *
   * Das ging von einer falschen Annahme aus: die Quelle fuehrt je Spieltag
   * die Einzelwerte der besten hundert, aber keine Endtabelle. Wer den
   * Endstand eines Finales sehen wollte - siebenhundert Teams mit Platz und
   * Punkten -, fand deshalb ausgerechnet bei den wichtigsten Spieltagen
   * nichts, weil sie in der Quelle standen.
   *
   * Jetzt wird jeder abgeschlossene Spieltag gespiegelt. Die beiden Ablagen
   * halten Verschiedenes, und beides wird gebraucht.
   */
  const offen = [];
  for (const cup of katalog.cups ?? []) {
    for (const fenster of Object.values(cup.regionen ?? {})) {
      for (const w of fenster) {
        if (w.status !== 'vorbei') continue;
        if (w.begin && Date.now() - w.begin > RUECKBLICK_MS) continue;
        const season = saisonAus(w.windowId, cup.id);
        if (!season) continue;
        offen.push({ ...w, season, titel: cup.titel, cupId: cup.id, art: cup.art });
      }
    }
  }

  // Erst die Stufe der Nachladung (lib/nachholRang.mjs: Skin-Cups, dann Cash-Cups, dann der Rest), darin die Finals zuerst, dann die neuesten.
  offen.sort((a, b) => nachholRang(a) - nachholRang(b) || Number(Boolean(b.istFinale)) - Number(Boolean(a.istFinale)) || (b.begin ?? 0) - (a.begin ?? 0));

  console.log(`${offen.length} vergangene Fenster ohne Datei der Quelle`);
  let geholt = 0; let vorhanden = 0; let nachgeholt = 0; let leer = 0; let zurueck = 0; const fehler = [];

  /*
   * Kopien reparieren (30.11.2026, lib/bestenlisteAbdruck.mjs): liegt dieselbe Liste unter mehreren Fenstern, wird jedes davon neu geholt -
   * hinter den fehlenden, die Finals zuerst. Abgelegt wird die neue Liste nur, wenn sie keinem anderen Fenster gehoert; kommt dieselbe Kopie
   * wieder, bleibt die Datei liegen und ist im naechsten Lauf wieder dran (die Rechnung des Preisgelds laesst sie bis dahin aus). Hat Epic das
   * Fenster nicht mehr (leer oder 404), wird die Kopie verworfen: die Datei behaelt ihren Kopf, aber keine Teams (siehe verwerfen).
   */
  const { abdrucke, kopien } = await kopienFinden();
  const wache = doppelWache();
  for (const k of kopien) offen.push({ ...k, kopie: true });
  if (kopien.length) console.log(`${kopien.length} Fenster mit kopierter Bestenliste - werden neu geholt (nach den fehlenden).`);
  let repariert = 0; let verworfen = 0; let nochKopie = 0;

  async function bearbeite(w) {
    const ordner = path.join(ABLAGE, w.season);
    const datei = path.join(ordner, `${w.windowId}.json`);
    if (w.kopie) return repariere(w, ordner, datei);
    if (!neu) {
      /*
       * Eine Liste, die waehrend des Cups oder kurz nach dem Ende geholt wurde, ist nicht der Endstand (Betreiber, 15.11.2026: Trios Cash Cup Event 2 EU,
       * geholt 27 Minuten nach dem Ende - 7.400 Teams, iL juanit0s Team auf #1,961; Epics Endstand: #2,038 bei gleichen 281 Punkten). Epic rechnet nach
       * dem Ende noch eine Weile nach. Darum: liegt die Datei vor, wurde aber vor Ende + 30 Minuten geholt, einmal neu holen - danach ist sie spaeter
       * geholt und bleibt liegen.
       */
      let alt = null;
      try { alt = JSON.parse(await fs.readFile(datei, 'utf8')); } catch { /* fehlt */ }
      if (alt) {
        const geholt = Date.parse(alt.geholt ?? '') || 0;
        // Zweimal nachholen: 30 Minuten nach dem Ende (Epic rechnet noch) und einen Tag danach (Epic streicht noch Teams - Event 1 EU, 2,5 Stunden
        // nach dem Ende geholt: #997, eine Woche spaeter bei Epic: #991).
        const faellig = !!w.end && NACHHOLEN_MS.some((t) => geholt < w.end + t && Date.now() >= w.end + t);
        if (!faellig) { vorhanden++; return; }
        nachgeholt++;
      }
    }
    const adresse = `${BASIS}/api/cup-leaderboard`
      + `?event=${encodeURIComponent(w.eventId)}`
      + `&window=${encodeURIComponent(w.windowId)}&limit=10000`;

    let daten;
    try {
      daten = await json(adresse);
    } catch {
      await warte(2500);
      try { daten = await json(adresse); } catch (err2) { fehler.push(`${w.windowId}: ${err2.message}`); return; }
    }

    const eintraege = daten.entries ?? [];
    if (!eintraege.length) { leer++; await warte(400); return; }
    const { datum, teams } = alsTeams(eintraege, w.begin);

    // Dieselbe Liste wie ein anderes Fenster - in diesem Lauf oder schon abgelegt: nicht ablegen (lib/bestenlisteAbdruck.mjs).
    const a = abdruck(teams);
    const anderes = wache.pruefe(w.windowId, teams) ?? [...(abdrucke.get(a) ?? [])].find((x) => x !== w.windowId);
    if (anderes) {
      fehler.push(`${w.windowId}: dieselbe Liste wie ${anderes} - nicht abgelegt`);
      return;
    }

    await fs.mkdir(ordner, { recursive: true });
    await fs.writeFile(datei, JSON.stringify({
      eventId: w.eventId, windowId: w.windowId, region: w.region,
      season: w.season, titel: w.titel, cupId: w.cupId,
      runde: w.runde ?? null, rundenTyp: w.rundenTyp ?? null,
      istFinale: Boolean(w.istFinale),
      datum,
      geholt: new Date().toISOString(),
      sessionIds: sessionIdsAus(eintraege), teams,
    }, null, 1), 'utf8');

    geholt++;
    console.log(`  ${w.season} ${w.region.padEnd(4)} ${w.windowId}`
      + ` - ${teams.length} Teams`);
    await warte(400);
  }

  /** Die alte (kopierte) Liste eines Fensters zaehlt nicht mehr als abgelegt. */
  const vergiss = (fenster) => { for (const l of abdrucke.values()) l.delete(fenster); };

  /** Ein Fenster mit kopierter Liste neu holen - siehe oben. */
  async function repariere(w, ordner, datei) {
    const adresse = `${BASIS}/api/cup-leaderboard?event=${encodeURIComponent(w.eventId)}&window=${encodeURIComponent(w.windowId)}&limit=10000`;
    let daten;
    try { daten = await json(adresse); } catch (err) {
      if (/Epic: 404/.test(err.message)) { await verwerfen(w, datei, 'Epic hat das Fenster nicht mehr (404)'); vergiss(w.windowId); verworfen++; return; }
      fehler.push(`${w.windowId} (Kopie): ${err.message}`);
      return;
    }
    const eintraege = daten.entries ?? [];
    if (!eintraege.length) { await verwerfen(w, datei, 'Epic liefert keine Liste mehr'); vergiss(w.windowId); verworfen++; return; }
    const { datum, teams } = alsTeams(eintraege, w.begin);
    const a = abdruck(teams);
    // Noch immer eine Liste, die (auch) einem anderen Fenster gehoert - liegen lassen, naechster Lauf.
    const andere = [...(abdrucke.get(a) ?? [])].filter((x) => x !== w.windowId);
    if (andere.length || wache.pruefe(w.windowId, teams)) { nochKopie++; return; }
    await fs.mkdir(ordner, { recursive: true });
    await fs.writeFile(datei, JSON.stringify({ ...w.kopf, datum, geholt: new Date().toISOString(), sessionIds: sessionIdsAus(eintraege), teams }, null, 1), 'utf8');
    vergiss(w.windowId);
    abdrucke.set(a, new Set([w.windowId]));
    repariert++;
    console.log(`  repariert ${w.windowId} - ${teams.length} Teams`);
    await warte(400);
  }

  let naechstes = 0;
  const arbeiter = async () => {
    while (naechstes < offen.length) {
      if (Date.now() > ENDE || epicPausiert) { zurueck = offen.length - naechstes; return; }
      await bearbeite(offen[naechstes++]);
    }
  };
  await Promise.all(Array.from({ length: GLEICHZEITIG }, arbeiter));
  if (zurueck) console.log(epicPausiert ? `Epic-Anmeldung pausiert (gemeinsame Sperre) - ${zurueck} Fenster kommen nach ihrem Ende dran.` : `Zeitrahmen aufgebraucht - ${zurueck} Fenster kommen im naechsten Lauf dran.`);

  console.log(`\nFertig: ${geholt} geholt (davon ${nachgeholt} als Endstand neu), ${vorhanden} lagen schon,`
    + ` ${leer} ohne Bestenliste`);
  if (kopien.length) console.log(`Kopierte Listen: ${repariert} repariert, ${verworfen} verworfen, ${nochKopie} noch immer eine Kopie.`);
  if (fehler.length) {
    console.log(`${fehler.length} Fehler, die ersten fuenf:`);
    for (const f of fehler.slice(0, 5)) console.log('   ', f);
  }
}

/** Epics Eintraege als Teams der Ablage - und der Beginn des Spieltags (die frueheste Match-Endzeit, sonst der geplante Start). */
function alsTeams(eintraege, begin) {
  const zeiten = eintraege.flatMap((e) => (e.matches ?? [])
    .map((m) => Date.parse(m.endTime ?? '')).filter(Number.isFinite));
  const datum = zeiten.length ? Math.min(...zeiten) : (begin ?? null);
  const teams = eintraege.map((e) => ({
    platz: e.rank,
    punkte: e.points ?? 0,
    matches: e.games ?? e.matches?.length ?? 0,
    // Team-Wert, kein Spielerwert - der Name sagt es, damit ihn niemand
    // versehentlich in eine Spalte fuer Einzelwerte setzt.
    teamElims: e.elims ?? 0,
    spieler: (e.players ?? []).map((p) => p.id).filter(Boolean),
  })).filter((t) => t.spieler.length);
  return { datum, teams };
}

/*
 * Alle abgelegten Spieltage einmal lesen (eine Datei nach der anderen, behalten wird nur der Abdruck): welcher Abdruck gehoert zu welchen
 * Fenstern, und welche Fenster teilen ihn. Die Finals zuerst, dann die neuesten.
 */
async function kopienFinden() {
  const abdrucke = new Map();
  const koepfe = new Map();
  let saisons = [];
  try { saisons = await fs.readdir(ABLAGE); } catch { /* noch nichts abgelegt */ }
  for (const saison of saisons) {
    if (!/^S\d+$/.test(saison)) continue;
    let dateien = [];
    try { dateien = await fs.readdir(path.join(ABLAGE, saison)); } catch { continue; }
    for (const datei of dateien) {
      if (!datei.endsWith('.json') || datei.startsWith('_')) continue;
      let d;
      try { d = JSON.parse(await fs.readFile(path.join(ABLAGE, saison, datei), 'utf8')); } catch { continue; }
      const a = abdruck(d.teams);
      if (!a || !d.windowId) continue;
      (abdrucke.get(a) ?? abdrucke.set(a, new Set()).get(a)).add(d.windowId);
      const kopf = { ...d };
      delete kopf.teams; delete kopf.sessionIds;
      koepfe.set(d.windowId, { kopf, season: d.season || saison, datum: d.datum ?? 0 });
    }
  }
  const kopien = [];
  for (const fenster of abdrucke.values()) {
    if (fenster.size < 2) continue;
    for (const w of fenster) {
      const k = koepfe.get(w);
      kopien.push({ windowId: w, eventId: k.kopf.eventId, season: k.season, region: k.kopf.region, istFinale: k.kopf.istFinale, kopf: k.kopf, datum: k.datum });
    }
  }
  const finale = (k) => Number(Boolean(k.istFinale) || /final|round2/i.test(k.windowId));
  kopien.sort((a, b) => finale(b) - finale(a) || (b.datum ?? 0) - (a.datum ?? 0));
  return { abdrucke, kopien };
}

/** Eine Kopie verwerfen: Kopf bleibt (damit die Datei am Release ersetzt wird und kein Holer sie neu sucht), Teams und Datum nicht. */
async function verwerfen(w, datei, grund) {
  await fs.writeFile(datei, JSON.stringify({
    ...w.kopf, datum: null, geholt: new Date().toISOString(),
    verworfen: { grund: `Bestenliste war eine Kopie eines anderen Fensters (11.10.2026); ${grund}`, am: new Date().toISOString() },
    teams: [],
  }, null, 1), 'utf8');
  console.log(`  verworfen ${w.windowId} - ${grund}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
