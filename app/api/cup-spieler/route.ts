import { NextResponse } from 'next/server';
import fs from '@/lib/ablageFs';
import path from 'path';
import { DATEN_ORT } from '@/lib/datenOrt';
import { zwischenspeichern } from '@/lib/zwischenspeicher';
import { gecacht, holeTop, type CupEintrag } from '@/lib/epicCups';
import { liesClutch, istLive } from '@/lib/clutchLive';
import { GLOBALS_TAGE, istGlobalsEvent, istGlobalsFenster } from '@/lib/globalsCup';
import { replayTag, replayTagFrisch, replayTage, verwerfeReplayTage } from '@/lib/replaySchlank';
import { auswertungsStand, vorrangAnfordern, tabelleNachbauen, TABELLE_GRENZE_MS } from '@/lib/replayVorrang';
import { istZeroBuild } from '@/lib/zeroBuild';
import { landQuellen } from '@/lib/landQuellen';
import { landPasst } from '@/lib/spielerFlagge.mjs';

/** Zeit im Sturm: alte Auswertungen hatten bei abgebrochenen Aufnahmen 1,8e308 Sekunden - so ein Wert zaehlt nicht (7.11.2026). */
const sturmOk = (v: number | undefined) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e6 ? v : 0);

// Werte je einzelnem Spieler - aus den Replays.
//
//   ?window=<windowId>[&saison=S42]
//
// Warum nicht aus dem Leaderboard: Epic zaehlt dort je Team. Bei einem Duo
// steht "9 Elims" fuer beide zusammen, und wer davon acht geholt hat, ist
// daraus nicht zu erfahren. Genau deshalb sammelt das Werkzeug ohnehin schon
// die Replays ein (scripts/replays-holen.mjs); dort steht jeder einzelne
// Abschuss mit Taeter, Opfer, Waffe und Zeit, und der planmaessige Lauf legt
// daraus je Spieltag ein _aggregat.json an.
//
// Diese Schnittstelle liest dieses Aggregat und gibt es mit den gepflegten
// Namen heraus. Gerechnet wird hier nichts nach - was der Sammler
// festgehalten hat, gilt.
//
// Ohne ausgewertete Replays gibt es hier nichts, und dann steht das auch so
// da, statt Teamwerte als Spielerwerte auszugeben.

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const ABLAGE = path.join(DATEN_ORT, 'replays');

/** Das alte Namensverzeichnis - nur noch, wenn Epic einen Namen nicht herausgibt. */
async function verzeichnis(): Promise<Map<string, string>> {
  const karte = new Map<string, string>();
  try {
    const roh = JSON.parse(await fs.readFile(path.join(DATEN_ORT, 'spieler-namen.json'), 'utf8')) as Record<string, { haupt?: string; namen?: string[] }>;
    for (const [id, e] of Object.entries(roh)) { const n = e.haupt || e.namen?.[0]; if (n) karte.set(id, n); }
  } catch { /* kein Verzeichnis da */ }
  return karte;
}

/**
 * Die Namen der Player Stats: das gepflegte Profil, sonst der heutige Epic-Name, ganz (Betreiber, 29.10.2026: "Edgy Axolo, du hast Edgy Ox ... wieso
 * wird sein Name immer abgeschnitten" - das alte Verzeichnis fuehrte einen gekuerzten Namen). Die Pros stehen taeglich erneuert in epic-namen.json, alle
 * anderen fragt namenNachholen bei Epic; erst wenn Epic schweigt, das Verzeichnis.
 */
async function namen(): Promise<Map<string, string>> {
  const karte = new Map<string, string>();
  try {
    const roh = JSON.parse(await fs.readFile(path.join(DATEN_ORT, 'epic-namen.json'), 'utf8')) as Record<string, string>;
    for (const [id, n] of Object.entries(roh)) if (n) karte.set(id, n);
  } catch { /* noch keine erneuerten Namen */ }

  // Ein selbst gepflegtes Profil schlaegt das Verzeichnis - der Betreiber
  // entscheidet, wie jemand heisst.
  try {
    const roh = JSON.parse(await fs.readFile(
      path.join(DATEN_ORT, 'spieler-profile.json'), 'utf8')) as
      Record<string, { id?: string; name?: string; anzeige?: string; land?: string }>;
    for (const [schluessel, pr] of Object.entries(roh)) {
      const id = pr.id || (/^[0-9a-f]{32}$/i.test(schluessel) ? schluessel : '');
      const n = pr.anzeige || pr.name;
      if (id && n) karte.set(id, n);
    }
  } catch { /* noch keine Profile */ }

  return karte;
}

/**
 * Die Laender aus den gepflegten Profilen - fuer die Flagge in der Liste. Ohne Profil-Land (16.11.2026) als Rueckfall die Flagge, die der Spieler in Fortnite
 * gewaehlt hat (Epics playerFlagTokens, lib/landQuellen "spiel") - nur, wenn sie zur Region des Spieltags passt. Das Profil geht immer vor.
 */
async function laender(region = ''): Promise<Map<string, string>> {
  const karte = new Map<string, string>();
  try {
    const roh = JSON.parse(await fs.readFile(
      path.join(DATEN_ORT, 'spieler-profile.json'), 'utf8')) as
      Record<string, { id?: string; land?: string }>;
    for (const [schluessel, pr] of Object.entries(roh)) {
      const id = pr.id || (/^[0-9a-f]{32}$/i.test(schluessel) ? schluessel : '');
      if (id && pr.land) karte.set(id, pr.land);
    }
  } catch { /* noch keine Profile */ }
  try {
    for (const [id, land] of Object.entries((await landQuellen()).spiel)) {
      const code = /^(en|sco|wal|nir)$/.test(land) ? 'GB' : land.toUpperCase();
      if (karte.has(id) || !/^[A-Z]{2}$/.test(code) || (region && !landPasst(code, region))) continue;
      karte.set(id, code);
    }
  } catch { /* ohne Spiel-Flaggen nur die Profile */ }
  return karte;
}

/**
 * Wann der Sammler zuletzt gelaufen ist - und ob er durchkam.
 *
 * scripts/replays-holen.mjs legt das nach jedem Lauf ab. Ohne diese Angabe
 * stand in der Oberflaeche nur "noch keine Replays, die kommen planmaessig".
 * Das war einmal schlicht falsch: der Lauf fragte auf dem falschen Port ins
 * Leere und holte tagelang nichts, waehrend die Oberflaeche zum Warten riet.
 */
async function letzterLauf() {
  try {
    return JSON.parse(await fs.readFile(
      path.join(ABLAGE, '_lauf.json'), 'utf8')) as {
        zeitpunkt?: string; art?: string; ok?: boolean; fehler?: string;
      };
  } catch { return null; }
}

/** Namen aus den gelesenen Replays (clutch/<Fenster>.json, Feld namen) - je Konto-Id klein geschrieben. */
const replayNamen = new Map<string, string>();
function replayNamenMerken(namen?: Record<string, string>) { for (const [id, n] of Object.entries(namen ?? {})) if (n) replayNamen.set(id.toLowerCase(), n); }

/** Namen bei Epic fuer Konten, die das Verzeichnis nicht kennt (100 je Anfrage, siehe loeseNamenAuf). */
async function namenNachholen(ids: string[], anzeige: Map<string, string>): Promise<void> {
  // Zuerst der Name aus dem Replay (9.11.2026): spart die Abfrage bei Epic, die bei grossen Cups gebremst wird - dann stand die gekuerzte Id da.
  for (const id of ids) { const n = id && !anzeige.has(id) ? replayNamen.get(id.toLowerCase()) : undefined; if (n) anzeige.set(id, n); }
  const offen = [...new Set(ids)].filter((id) => id && !anzeige.has(id));
  if (!offen.length) return;
  try {
    const { getToken, loeseNamenAuf } = await import('@/lib/epicCups');
    const { token } = await getToken();
    const aufgeloest = await loeseNamenAuf(offen, token);
    for (const [id, name] of Object.entries(aufgeloest)) {
      // Was Epic nicht kennt, kommt als gekuerzte Id zurueck - die soll nicht als Name durchgehen.
      if (name && name !== id.slice(0, 8)) anzeige.set(id, name);
    }
  } catch { /* ohne Epic-Anmeldung bleibt die gekuerzte Id stehen */ }
  // Was Epic nicht herausgab: der Name aus dem alten Verzeichnis, besser als die gekuerzte Id.
  const fehlt = offen.filter((id) => !anzeige.has(id));
  if (fehlt.length) {
    const alt = await verzeichnis();
    for (const id of fehlt) { const n = alt.get(id); if (n) anzeige.set(id, n); }
  }
}

/*
 * Die Plaetze einzelner Spieler in jeder Kennzahl (?raenge=<id>,<id>; Betreiber, 15.11.2026: /stats im Discord zeigt je Wert "(#n)" wie die Player Stats).
 * Dieselbe Rechnung wie seiteVon (gleicher Wert, gleicher Platz; nur Spieler mit einem Wert > 0 zaehlen) - ueber alle Spieler des Spieltags.
 */
const RANG_FELDER = ['kills', 'damage', 'damageTaken', 'quote', 'hits', 'headshots', 'genauigkeit', 'builds', 'mats', 'timeAlive', 'distanz', 'timeInStorm', 'knocks', 'clutch'];
function raengeVon(alle: Zeile[], ids: string[]) {
  const raus: Record<string, Record<string, { wert: number; rang: number; von: number }>> = {};
  const gesucht = new Set(ids.map((i) => i.toLowerCase()));
  for (const feld of RANG_FELDER) {
    const werte: number[] = [];
    const eigene = new Map<string, number>();
    for (const z of alle) {
      const v = Number(z[feld]);
      if (!Number.isFinite(v) || v <= 0) continue;
      werte.push(v);
      const id = z.epicId.toLowerCase();
      if (gesucht.has(id)) eigene.set(id, v);
    }
    for (const [id, v] of eigene) {
      let besser = 0;
      for (const w of werte) if (w > v) besser += 1;
      (raus[id] ??= {})[feld] = { wert: v, rang: besser + 1, von: werte.length };
    }
  }
  return raus;
}

/*
 * Eine Kennzahl ganz (Betreiber, 29.10.2026: "wenn ich Fullscreen gehe und auf All druecke, soll es wirklich alle laden, also bei Open Cups ...
 * alle 10.000 Spieler"). Sortiert wird ueber alle Spieler mit einem Wert; heraus geht eine Seite, mit dem Platz in dieser Kennzahl.
 */
type Zeile = Record<string, unknown> & { epicId: string };
const KLEIN_BESSER = new Set<string>([]);
function seiteVon<T extends Zeile>(alle: T[], feld: string, seite: number, pro: number, treffer: ((z: T) => boolean) | null) {
  const wert = (z: T) => Number(z[feld === 'elims' ? 'kills' : feld]);
  const sortiert = alle.filter((z) => Number.isFinite(wert(z)) && wert(z) > 0)
    .sort((a, b) => (KLEIN_BESSER.has(feld) ? wert(a) - wert(b) : wert(b) - wert(a)))
    // Gleicher Wert, gleicher Rang (1, 2, 2, 4) - wie die Team-Kacheln (chef-57). Vorher zaehlte der Rang nur die Zeilen durch.
    .map((z, i, a) => ({ z, i, gleich: i > 0 && wert(a[i - 1]) === wert(z) }))
    .reduce<Array<T & { statRang: number }>>((raus, { z, i, gleich }) => {
      raus.push({ ...z, statRang: gleich ? raus[i - 1].statRang : i + 1 });
      return raus;
    }, []);
  const gefiltert = treffer ? sortiert.filter(treffer) : sortiert;
  const seiten = Math.max(1, Math.ceil(gefiltert.length / pro));
  const nr = Math.min(Math.max(1, seite), seiten);
  return { gesamt: sortiert.length, gefunden: gefiltert.length, seiten, seite: nr, zeilen: gefiltert.slice((nr - 1) * pro, nr * pro) };
}

async function holeRoh(request: Request) {
  const p = new URL(request.url).searchParams;
  const fenster = p.get('window');
  if (p.get('frisch') === '1') verwerfeReplayTage();
  if (!fenster) {
    return NextResponse.json({ error: 'window ist noetig' }, { status: 400 });
  }
  const saison = p.get('saison')
    ?? /^(S\d+)_/i.exec(fenster)?.[1]?.toUpperCase() ?? '';

  // Das Finale der Globals: beide Tage.
  const event = p.get('event');
  const kennzahl = (p.get('kennzahl') ?? '').trim();
  const seite = Number(p.get('seite')) || 1;
  const pro = Math.min(Math.max(Number(p.get('pro')) || 50, 10), 200);
  const raengeIds = (p.get('raenge') ?? '').split(',').map((x) => x.trim().toLowerCase()).filter((x) => /^[0-9a-f]{32}$/.test(x)).slice(0, 4);
  // Mehrere Tage eines Finales zusammen (?windows=a,b, Betreiber 28.10.2026: kumulatives Turnier); sonst nur der Spieltag - oder bei den Globals ihre zwei Tage.
  const tageWunsch = (p.get('windows') ?? '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 6);
  const tage = tageWunsch.length > 1 ? tageWunsch : istGlobalsEvent(event, fenster) && !istGlobalsFenster(fenster)
    ? GLOBALS_TAGE.map((t) => t.windowId) : [fenster];

  const [anzeige, land] = await Promise.all([namen(), laender(fenster)]);
  let repRoh = tage.length === 1 && saison ? await replayTag(saison, fenster) : (tageWunsch.length > 1 && saison ? await replayTage(saison, tageWunsch) : null);
  /*
   * Ohne schlanke Fassung, aber alles ausgewertet (1.12.2026, Performance Evaluation All Cup EU Runde 1: "werden gerade ausgewertet: 3.069 / 3.069",
   * keine Tabelle): die Ablaeufe ersetzen die Datei am Release mit "hochladen, alte loeschen, umbenennen" - genau in diese Sekunde fiel das Lesen
   * (die Vorrang-Anfrage dieser Schnittstelle stand auf 20:33:20.873, die neue Fassung war um 20:33:21 umbenannt). Dann einmal kurz warten und
   * frisch lesen, statt "fehlt" zu melden.
   */
  const stand = !repRoh?.spieler.length && tage.length === 1 && saison ? await auswertungsStand(saison, fenster) : null;
  if (stand && stand.offen === 0 && stand.ausgewertet > 0) {
    await new Promise((r) => setTimeout(r, 2_000));
    repRoh = await replayTagFrisch(saison, fenster);
  }
  /*
   * Tode im Solo ohne Reload: die Replays zaehlen nur Tode durch Gegner - Sturm und Fall fehlen. Im Solo stirbt aber jeder in jedem Spiel,
   * das er nicht gewinnt. Vorher stand deshalb ein viel zu hohes K/D da (FNCS Solo Final EU, beide Tage: Shxrk 35 Kills, 6 Tode in
   * 12 Spielen -> 5,83; Bestenliste und Kacheln derselben Seite: 3,2). Jetzt: Tode mindestens Spiele minus Siege, die Siege aus Epics
   * Bestenliste - nur bei kleinen Feldern (Finals), damit grosse offene Runden nicht hunderte Seiten abfragen.
   */
  const rep = await (async () => {
    if (!repRoh?.spieler.length || !event || repRoh.spieler.length > 300 || tage.some((w) => /reload/i.test(w))) return repRoh;
    if (!repRoh.teams?.length || !repRoh.teams.every((x) => (x.spieler?.length ?? 1) <= 1)) return repRoh;
    try {
      const siege = new Map<string, { spiele: number; siege: number }>();
      for (const w of tage) {
        const d = await gecacht(`stats|${event}|${w}|300`, 45_000, () => holeTop(event, w, 300));
        for (const e of (d.entries ?? []) as CupEintrag[]) {
          if (e.players.length !== 1) continue;
          const id = e.players[0].id.toLowerCase();
          const da = siege.get(id) ?? { spiele: 0, siege: 0 };
          da.spiele += e.games || 0; da.siege += e.wins || 0;
          siege.set(id, da);
        }
      }
      if (!siege.size) return repRoh;
      return {
        ...repRoh,
        spieler: repRoh.spieler.map((x) => {
          const s = siege.get(x.epicId.toLowerCase());
          // Nur wenn Epic dieselbe Zahl an Spielen kennt - sonst passt die Untergrenze nicht zu den gezaehlten Kills.
          return s && s.spiele === x.matches ? { ...x, gestorben: Math.max(x.gestorben, s.spiele - s.siege) } : x;
        }),
      };
    } catch {
      return repRoh;
    }
  })();
  if (!rep?.spieler.length) {
    /*
     * Noch keine Werte je Spieler. Ist noch etwas offen (oder hat die Auswertung nicht begonnen), bekommt der Spieltag Vorrang bei den Replay-Rechnern
     * (lib/replayVorrang). Ist nichts mehr offen, gibt es nichts mehr zu lesen: dann fehlt nur die Tabelle - nach TABELLE_GRENZE_MS ohne sie wird
     * ihr Bau angestossen, und die Seite sagt das (app/events/[id]/page.tsx), statt "wird ausgewertet" zu zeigen.
     */
    const st = stand ?? (tage.length === 1 && saison ? await auswertungsStand(saison, fenster) : null);
    if (tage.length === 1 && saison && (!st || st.offen > 0)) void vorrangAnfordern(fenster, event);
    const zuletztMs = st?.zuletzt ? Date.parse(st.zuletzt) : NaN;
    const tabelle = st && st.offen === 0 && st.ausgewertet > 0
      ? { seit: st.zuletzt, zuLange: !Number.isFinite(zuletztMs) || Date.now() - zuletztMs > TABELLE_GRENZE_MS, angestossen: null as string | null }
      : null;
    if (tabelle?.zuLange) tabelle.angestossen = tabelleNachbauen(fenster)?.angestossen ?? null;
    return NextResponse.json({
      vorhanden: false, spieler: [], runden: 0, lauf: await letzterLauf(),
      stand: st, tabelle,
      vorrang: tage.length === 1 && !!saison && (!st || st.offen > 0),
    });
  }

  /*
   * Nur die Zeilen, die gezeigt werden.
   *
   * Ein offener Cup hat bis zu 85.000 Spieler mit Kill oder Knock. Alle an
   * den Browser zu schicken und alle Namen bei Epic zu erfragen (tausend
   * Abfragen) waere fuer die Seite wie fuer Render zu viel. Es gehen die
   * besten `limit` heraus; eine Suche (`q`) sucht auf dem Server im ganzen
   * Feld - in den bekannten Namen und, ueber Epics Namensaufloesung, nach dem
   * genauen Epic-Namen, auch weit hinter Platz 10.000.
   */
  const limit = Math.min(Math.max(Number(p.get('limit')) || 500, 50), 2000);
  const q = (p.get('q') ?? '').trim().toLowerCase();
  let auswahl = rep.spieler;
  if (q) {
    const ids = new Set(rep.spieler
      .filter((x) => (anzeige.get(x.epicId) ?? '').toLowerCase().includes(q) || x.epicId === q)
      .map((x) => x.epicId));
    if (q.length >= 3) {
      try {
        const { getToken } = await import('@/lib/epicCups');
        const { token } = await getToken();
        const r = await fetch('https://account-public-service-prod.ol.epicgames.com/account/api/public/account/displayName/'
          + encodeURIComponent(q), { headers: { Authorization: token }, signal: AbortSignal.timeout(8_000) });
        if (r.ok) {
          const konto = await r.json() as { id?: string; displayName?: string };
          if (konto.id) { ids.add(konto.id); if (konto.displayName) anzeige.set(konto.id, konto.displayName); }
        }
      } catch { /* ohne Epic bleibt es bei den bekannten Namen */ }
    }
    auswahl = rep.spieler.filter((x) => ids.has(x.epicId));
  }
  /*
   * Solo Clutch Points auch hier, wo sie fuer diesen Spieltag gerechnet sind
   * (.github/workflows/clutch-rechnen.yml, jeder Team-Spieltag bis 60
   * Matches). Der Betreiber: "Clutch Points muessen immer dort sein."
   */
  type ClutchDatei = {
    summe?: Record<string, number>;
    schaden?: Record<string, { dmg: number; erlitten: number; treffer: number; krit: number; sturm?: number; wiederbelebt?: number; rebootet?: number;
      bauHolz?: number; bauStein?: number; bauMetall?: number; bauWand?: number; bauBoden?: number; bauTreppe?: number; bauDach?: number; bauSpiele?: number }>;
    /** Epics eigener Schaden der Top 10.000 in Solo-Cups (scripts/epic-schaden-holen.mjs) - hat Vorrang vor dem Replay-Wert, der dort rund 5 % zu hoch liegt. */
    epicDmg?: Record<string, number>;
    /** Dasselbe fuer Ueberlebenszeit (s), Strecke (m) und Kopftreffer - unsere Replay-Zeit lag bei Reload ueber der Dauer des Cups (3h 52m bei 2h 30m). */
    epicZeit?: Record<string, number>; epicStrecke?: Record<string, number>; epicKopf?: Record<string, number>;
    /** Team-Cups: die Zeit des ganzen Teams je Spieler (scripts/epic-schaden-holen.mjs) - laenger kann niemand aus dem Team gelebt haben. */
    epicTeamZeit?: Record<string, number>;
    /** Ueberlebenszeit je Spieler in Sekunden (scripts/clutch-leben.mjs). */
    leben?: Record<string, number>;
    /** Wie viele Spiele je Spieler gelesen sind. */
    spiele?: Record<string, number>;
    /** Noch nicht jedes Match voll gelesen (scripts/clutch-zusammen.mjs) - Werte nur bei Spielern, deren Spiele alle gelesen sind. */
    teilweise?: { teams: number; matches: number; vonMindestens?: number };
    /** Der Spieltag wird gerade neu gelesen (scripts/clutch-zusammen.mjs, UMBAU) - die Werte hier sind die alten, bis der neue Stand ganz ist. */
    umbau?: { seit: string; gelesen: number; von: number | null; fassung: number | null };
    /** Plattform je Spieler aus den vollen Replays (WIN, PS5, XSX, SWT, IOS ...). */
    plattform?: Record<string, string>;
    /** Laufstrecke je Spieler [zu Fuss, Luft] in Metern aus den Positionsproben der Replays (lib/replayPositionen). */
    strecke?: Record<string, [number, number]>;
    namen?: Record<string, string>;
  } | null;
  // Ob ein Tag aus dem Live-Stand des Servers kommt (lib/clutchLive) - dann steht auf der Seite "live - vorlaeufig".
  let ausLiveStand = false;
  const clutchEinzeln = (w: string) => liesClutch<NonNullable<ClutchDatei>>(w).then((c) => { replayNamenMerken(c?.namen); if (istLive(c)) ausLiveStand = true; return c; }).catch(() => null);
  // Mehrere Tage zusammen: Clutch-Punkte und Schaden je Spieler addiert.
  const clutchDatei: ClutchDatei = tage.length > 1
    ? (await Promise.all(tage.map(clutchEinzeln))).reduce<ClutchDatei>((a, c) => {
      // Teilweise gelesene Tage (grosse offene Runden) taugen nicht fuer Summen ueber mehrere Tage.
      if (!c || c.teilweise) return a;
      const raus = a ?? { summe: {}, schaden: {}, leben: {}, spiele: {} };
      if (c.umbau) raus.umbau = c.umbau;
      for (const [id, v] of Object.entries(c.leben ?? {})) raus.leben![id] = (raus.leben![id] ?? 0) + (c.epicZeit?.[id] ?? v);
      // Spiele je Spieler mit: ohne sie gelten Elims aus dem vollen Auslesen (killsEcht) ueber mehrere Tage nicht als ganz gelesen.
      for (const [id, v] of Object.entries(c.spiele ?? {})) raus.spiele![id] = (raus.spiele![id] ?? 0) + v;
      for (const [id, v] of Object.entries(c.summe ?? {})) raus.summe![id] = (raus.summe![id] ?? 0) + v;
      for (const [id, d] of Object.entries(c.schaden ?? {})) {
        const da = raus.schaden![id] ?? { dmg: 0, erlitten: 0, treffer: 0, krit: 0, sturm: 0, wiederbelebt: 0, rebootet: 0 };
        raus.schaden![id] = {
          dmg: da.dmg + (c.epicDmg?.[id] ?? d.dmg), erlitten: da.erlitten + d.erlitten, treffer: da.treffer + d.treffer, krit: da.krit + d.krit,
          sturm: (da.sturm ?? 0) + sturmOk(d.sturm), wiederbelebt: (da.wiederbelebt ?? 0) + (d.wiederbelebt ?? 0), rebootet: (da.rebootet ?? 0) + (d.rebootet ?? 0),
          ...(() => {
            const e = d as { killsEcht?: number; todeEcht?: number; invSpiele?: number }; const f = da as typeof e;
            return typeof e.killsEcht === 'number' ? { killsEcht: (f.killsEcht ?? 0) + e.killsEcht, todeEcht: (f.todeEcht ?? 0) + (e.todeEcht ?? 0), invSpiele: (f.invSpiele ?? 0) + (e.invSpiele ?? 0) } : {};
          })(),
        };
      }
      return raus;
    }, null)
    : await clutchEinzeln(fenster);
  // Leer bei Solo-Tagen (dort gibt es keine Clutch-Punkte) - dann gar keine Zahl.
  const clutchVon = clutchDatei?.summe && Object.keys(clutchDatei.summe).length
    ? new Map(Object.entries(clutchDatei.summe)) : null;
  /*
   * Schaden, Treffer und Kopftreffer aus den vollen Replays, wo der Spieltag
   * gelesen ist (tools/replay-voll, SchadenLeser) - gezaehlt ohne Treffer auf
   * Umgehauene; an den Globals gegen Epics Werte geprueft: im Mittel 6 %
   * darunter. Die Anzeige sagt, dass es gezaehlt ist.
   */
  const schadenVon = clutchDatei?.schaden
    ? new Map(Object.entries(clutchDatei.schaden).map(([id, d]) => [id, { ...d, dmg: clutchDatei.epicDmg?.[id] ?? d.dmg, krit: d.krit }] as const)) : null;
  // Im Solo ohne Reload gibt es weder Reboot noch Wiederbeleben (Betreiber, 31.10.2026: "wie kann es in einem Solo-Cup Reboots geben?").
  const soloOhneReload = !tage.some((w) => /reload/i.test(w))
    && (rep?.teams?.length ? rep.teams.every((x) => (x.spieler?.length ?? 1) <= 1) : tage.every((w) => /solo/i.test(w)));
  // Bei einem teilweise gelesenen Spieltag zaehlt ein Wert nur, wenn jedes Spiel dieses Spielers gelesen ist - sonst waere er zu niedrig.
  const teil = clutchDatei?.teilweise ?? null;
  /*
   * Nie Zahlen aus verschieden vielen Spielen mischen (Betreiber, 15.11.2026, FNCS Solos Reload Heat 2 EU): die schlanken Replay-Werte (Elims, Spiele) kannten schon
   * 8 Spiele, die volle Auswertung (Schaden, Treffer, Kopftreffer, Bauteile, erlittener Schaden) erst 7 - die Ratio teilte Epics 8-Spiele-Schaden durch 7 Spiele
   * erlittenen Schaden. Darum gilt ein Spieler nur als ganz gelesen, wenn die volle Auswertung so viele seiner Spiele kennt wie die Elims - auch ohne "teilweise".
   * Alte Dateien ohne Spiele je Spieler bleiben bei der alten Regel.
   */
  const spieleBekannt = !!clutchDatei?.spiele && Object.keys(clutchDatei.spiele).length > 0;
  const ganzGelesen = (id: string, spiele: number) => (!teil && !spieleBekannt) || (clutchDatei?.spiele?.[id.toLowerCase()] ?? 0) >= spiele;
  /** Wie weit die volle Auswertung ist, wenn sie hinter den Elims (schlanke Werte) liegt: "Replay 7/8 Spiele" auf der Seite. */
  const gelesenSpiele = tage.length === 1 && typeof (clutchDatei as { gesamt?: number } | null)?.gesamt === 'number' ? (clutchDatei as { gesamt: number }).gesamt : null;
  const replayStand = gelesenSpiele !== null && (rep?.matches ?? 0) > gelesenSpiele ? { gelesen: gelesenSpiele, gesamt: rep!.matches ?? 0 } : null;
  const nurEpicZeit = tage.length === 1 && /reload/i.test(tage[0]) && Object.keys(clutchDatei?.epicZeit ?? {}).length > 0;
  const lebenVon = clutchDatei?.leben && Object.keys(clutchDatei.leben).length
    ? new Map(Object.entries(nurEpicZeit ? clutchDatei.epicZeit! : { ...clutchDatei.leben, ...(clutchDatei.epicZeit ?? {}) })
      .map(([id, s]) => [id, Math.min(s, clutchDatei.epicTeamZeit?.[id] ?? s)] as const)) : null;
  // Strecke nur fuer einen einzelnen Tag (die Summe mehrerer Tage fuehrt der Zusammenbau oben nicht mit).
  // Fassung 19 (15.11.2026): die Strecke am Boden aus dem Leser (schaden[id].streckeBoden, wie Epic gerechnet) vor den alten Proben; Epics eigener Wert zuerst.
  const streckeBoden = Object.fromEntries(Object.entries(clutchDatei?.schaden ?? {}).flatMap(([id, w]) => typeof (w as unknown as { streckeBoden?: number }).streckeBoden === 'number' ? [[id, [(w as unknown as { streckeBoden: number }).streckeBoden, 0] as [number, number]]] : []));
  const streckeVon = tage.length === 1 && ((clutchDatei?.strecke && Object.keys(clutchDatei.strecke).length) || Object.keys(streckeBoden).length) ? new Map(Object.entries({ ...(clutchDatei?.strecke ?? {}), ...streckeBoden, ...Object.fromEntries(Object.entries(clutchDatei?.epicStrecke ?? {}).map(([id, m]) => [id, [m, 0] as [number, number]])) })) : null;
  /*
   * Bei Team-Cups nennt Epic keine Strecke, und zwischen den Positionsproben alle zehn Sekunden fehlen die Kurven. An 10.000 Spielern der FNCS Solos Reload ergaben die Proben 68,5 % von
   * Epics Strecke (Fuss und Luft zusammen, 6.11.2026), beim Performance Cup 69,6 % von Osirion: darum hochgerechnet und auf der Seite als geschaetzt gekennzeichnet.
   */
  const streckeGeschaetzt = !!streckeVon && !Object.keys(clutchDatei?.epicStrecke ?? {}).length && !Object.keys(streckeBoden).length;
  const streckeFaktor = streckeGeschaetzt ? 1 / 0.685 : 1;
  /*
   * Plattformen des Spieltags (Betreiber, 30.10.2026: einbauen, wenn es echte Statistiken sind): aus dem Feld Platform jedes vollen Replays, je Spieler
   * einmal gezaehlt - nur wenn jedes Match gelesen ist; ein halb gelesener Spieltag zeigte ein schiefes Bild.
   */
  const plattformen = (() => {
    const p = tage.length > 1 ? null : clutchDatei?.plattform;
    if (!p || teil || !Object.keys(p).length) return null;
    const GRUPPE: Record<string, string> = { WIN: 'Windows', MAC: 'Mac', PS5: 'PlayStation 5', PSN: 'PlayStation 4', PS4: 'PlayStation 4', XSX: 'Xbox Series X', XBL: 'Xbox', XB1: 'Xbox',
      SWT: 'Switch', SWT2: 'Switch 2', IOS: 'iOS', AND: 'Android' };
    const raus: Record<string, number> = {};
    for (const code of Object.values(p)) { const g = GRUPPE[code.toUpperCase()] ?? code; raus[g] = (raus[g] ?? 0) + 1; }
    return raus;
  })();

  /*
   * Elims und Tode aus dem vollen Auslesen (killsEcht / todeEcht, lib/vollSchaden.mjs) statt aus dem Kill-Feed der schlanken Replay-Werte (15.11.2026).
   * Der Kill-Feed schreibt eine Elim oft dem falschen Mitspieler zu: Trios Cash Cup Event 2 EU, iL juanit0 / mysëlf rev0ked / youngster Bane - Feed 24 / 20 / 14,
   * killsEcht 24 / 20 / 13 = 57, genau Epics Elimination-Punkte. Nur wenn das volle Auslesen dieselbe Zahl Spiele kennt und jedes davon den Kill-Zaehler
   * hat (invSpiele, dieselbe Regel wie app/api/spieler-detail) - sonst bleibt es beim Feed.
   */
  const mitEcht = <T extends { epicId: string; matches: number; kills: number; gestorben: number }>(x: T): T => {
    const id = x.epicId.toLowerCase();
    const d = clutchDatei?.schaden?.[id] as { killsEcht?: number; todeEcht?: number; invSpiele?: number } | undefined;
    const sp = clutchDatei?.spiele?.[id] ?? 0;
    if (typeof d?.killsEcht !== 'number' || !sp || sp !== x.matches || (d.invSpiele ?? 0) < sp || !ganzGelesen(x.epicId, x.matches)) return x;
    return { ...x, kills: d.killsEcht, gestorben: typeof d.todeEcht === 'number' ? d.todeEcht : x.gestorben };
  };
  const spielerEcht = rep.spieler.map(mitEcht).sort((a, b) => b.kills - a.kills || b.knocks - a.knocks);
  if (!q) auswahl = spielerEcht;
  else auswahl = auswahl.map(mitEcht);

  /** Alle Werte eines Spielers aus Replays und vollen Replays - ohne Namen und Team (die kommen nur fuer gezeigte Zeilen dazu). */
  const werte = (x0: (typeof rep.spieler)[number]) => { const x = mitEcht(x0); return {
    epicId: x.epicId,
    spiele: x.matches,
    kills: x.kills,
    elims: x.kills,
    knocks: x.knocks,
    tode: x.gestorben,
    umgehauen: x.umgehauen,
    // Erst ab fuenf Spielen - sonst fuehrt einer mit einem einzigen guten Spiel.
    ...(x.matches >= 5 ? { elimsJeMatch: x.kills / x.matches, kd: x.kills / Math.max(1, x.gestorben) } : {}),
    clutch: clutchVon && ganzGelesen(x.epicId, x.matches) ? (clutchVon.get(x.epicId.toLowerCase()) ?? 0) : null,
    // Ueberlebenszeit ab dem Absprung, ohne die Zeit zwischen Tod und Reboot (lib/clutchLeben.mjs).
    ...(lebenVon && ganzGelesen(x.epicId, x.matches) && lebenVon.has(x.epicId.toLowerCase()) ? { timeAlive: lebenVon.get(x.epicId.toLowerCase()) } : {}),
    // Strecke aus Positionsproben alle 10 s, dazwischen Luftlinie - ein Mindestwert (31.10.2026; die Reihenfolge trifft Osirion, die km liegen darunter).
    ...(streckeVon && ganzGelesen(x.epicId, x.matches) && streckeVon.has(x.epicId.toLowerCase())
      ? { distanz: Math.round(((streckeVon.get(x.epicId.toLowerCase())![0] ?? 0) + (streckeVon.get(x.epicId.toLowerCase())![1] ?? 0)) * streckeFaktor) } : {}),
    ...(() => {
      const d = schadenVon?.get(x.epicId.toLowerCase());
      if (!d) return {};
      if (!ganzGelesen(x.epicId, x.matches)) {
        // Epics Schaden gilt fuer alle Spiele, die Epic zaehlt - der darf stehen; alles aus der vollen Auswertung (und die Ratio) erst, wenn sie aufgeholt hat.
        const epic = clutchDatei?.epicDmg?.[x.epicId.toLowerCase()];
        return typeof epic === 'number' ? { damage: Math.round(epic), damageAusEpic: true, replaySpiele: clutchDatei?.spiele?.[x.epicId.toLowerCase()] ?? 0 } : {};
      }
      return {
        damage: Math.round(d.dmg), damageTaken: Math.round(d.erlitten),
        // Dasselbe Feld wie in der Statistik (quote) - so liest die Kachel "Damage Ratio" beide.
        damageRatio: d.erlitten > 0 && x.matches >= 3 ? d.dmg / d.erlitten : null, quote: d.erlitten > 0 && x.matches >= 3 ? d.dmg / d.erlitten : null,
        hits: d.treffer, headshots: d.krit, schadenAusReplay: true,
        // Gebaute Teile nur, wenn jedes gelesene Spiel sie mitbringt - sonst waere die Zahl zu klein. Solo, siehe scripts/clutch-berechnen.mjs.
        /*
         * Selbst gesetzte Teile aus dem Inventar-Leser (wie Osirions "Builds Placed"; 8.11.2026: die Kachel zeigte 10.027 - alle Teile, die einem Spieler gehoeren, auch ersetzte
         * und bearbeitete - Osirions Bester hatte 3.903). Nur wenn jedes Spiel diesen Wert hat.
         */
        ...(typeof (d as { selbstHolz?: number }).selbstHolz === 'number' && ((d as { invSpiele?: number }).invSpiele ?? 0) >= (clutchDatei?.spiele?.[x.epicId.toLowerCase()] ?? Infinity) ? (() => {
          const w = d as { selbstHolz?: number; selbstStein?: number; selbstMetall?: number };
          return { builds: (w.selbstHolz ?? 0) + (w.selbstStein ?? 0) + (w.selbstMetall ?? 0), bauHolz: w.selbstHolz, bauStein: w.selbstStein, bauMetall: w.selbstMetall };
        })()
        : (d.bauSpiele ?? 0) > 0 && (d.bauSpiele ?? 0) >= (clutchDatei?.spiele?.[x.epicId.toLowerCase()] ?? Infinity) ? {
          builds: (d.bauHolz ?? 0) + (d.bauStein ?? 0) + (d.bauMetall ?? 0), bauHolz: d.bauHolz, bauStein: d.bauStein, bauMetall: d.bauMetall,
          bauWand: d.bauWand, bauBoden: d.bauBoden, bauTreppe: d.bauTreppe, bauDach: d.bauDach,
        } : {}),
        /*
         * Mats Farmed (16.11.2026, Event MVP der Cup-Seite): nur mit der Spitzhacke Abgebautes, dieselbe Regel wie die Kachel in app/api/cup-stats (Leser-Fassung 19,
         * MatsExakt) - nur ein einzelner Tag, nur wenn jedes Spiel des Spielers den Inventar-Leser hatte, nie im Zero Build.
         */
        ...(tage.length === 1 && !istZeroBuild(tage[0]) && typeof (d as { farmHolz?: number }).farmHolz === 'number'
          && ((d as { invSpiele?: number }).invSpiele ?? 0) >= (clutchDatei?.spiele?.[x.epicId.toLowerCase()] ?? Infinity) ? (() => {
            const w = d as { farmHolz?: number; farmStein?: number; farmMetall?: number };
            return { matsFarmed: (w.farmHolz ?? 0) + (w.farmStein ?? 0) + (w.farmMetall ?? 0) };
          })() : {}),
        // Zeit im Sturm und Reboots/Revives aus demselben Lauf (an vier Finals geprueft).
        ...(typeof d.sturm === 'number' ? { timeInStorm: Math.round(d.sturm) } : {}),
        ...(typeof d.wiederbelebt === 'number' && !soloOhneReload ? { reboots: (d.wiederbelebt ?? 0) + (d.rebootet ?? 0) } : {}),
      };
    })(),
    ...(x !== x0 ? { elimsAusReplay: true } : {}),
  }; };

  /** Team (Platz, Mitspieler) fuer eine Menge Spieler. */
  const teamsFuer = (ids: Set<string>) => {
    const raus = new Map<string, { partner: string[]; platz: number | null }>();
    for (const t of rep.teams ?? []) {
      if (!(t.spieler ?? []).some((id) => ids.has(id))) continue;
      for (const id of t.spieler ?? []) {
        raus.set(id, { partner: (t.spieler ?? []).filter((x) => x !== id), platz: typeof t.platz === 'number' ? t.platz : null });
      }
    }
    return raus;
  };

  if (raengeIds.length) return NextResponse.json({ raenge: raengeVon(rep.spieler.map(werte), raengeIds), quelle: 'replay' });

  // Eine Kennzahl ganz, seitenweise - ueber alle Spieler des Spieltags, nicht nur die gezeigten.
  if (kennzahl) {
    const imFeld = q ? new Set(auswahl.map((x) => x.epicId)) : null;
    const s1 = seiteVon(rep.spieler.map(werte), kennzahl, seite, pro, imFeld ? (z) => imFeld.has(z.epicId) : null);
    const ids = new Set(s1.zeilen.map((z) => z.epicId));
    const teams = teamsFuer(ids);
    await namenNachholen([...ids, ...[...ids].flatMap((id) => teams.get(id)?.partner ?? [])], anzeige);
    return NextResponse.json({
      kennzahl, ...s1, schadenTeil: teil, replayStand,
      zeilen: s1.zeilen.map((z) => ({
        ...z, name: anzeige.get(z.epicId) ?? z.epicId.slice(0, 8), land: land.get(z.epicId) ?? '',
        platz: teams.get(z.epicId)?.platz ?? null,
        partner: (teams.get(z.epicId)?.partner ?? []).map((id) => anzeige.get(id) ?? id.slice(0, 8)),
      })),
    });
  }

  // Die besten nach Eliminierungen - dazu die Spitze bei Knocks, Eliminierungen je Match und K/D (ab fuenf Spielen), damit jede Bestenliste stimmt.
  const gezeigt = (() => {
    const basis = auswahl.slice(0, limit);
    if (q) return basis;
    const drin = new Set(basis.map((x) => x.epicId));
    const mit = (liste: typeof auswahl) => { for (const x of liste) if (!drin.has(x.epicId)) { drin.add(x.epicId); basis.push(x); } };
    const genug = spielerEcht.filter((x) => x.matches >= 5);
    mit([...spielerEcht].sort((a, b) => b.knocks - a.knocks).slice(0, 25));
    mit([...genug].sort((a, b) => b.kills / b.matches - a.kills / a.matches).slice(0, 25));
    mit([...genug].sort((a, b) => b.kills / Math.max(1, b.gestorben) - a.kills / Math.max(1, a.gestorben)).slice(0, 25));
    /*
     * Die Spitze jeder Kennzahl aus den vollen Replays (Betreiber, 29.10.2026: "wieso sind die einzigen Stats Elimination, Knocks ... und KD?").
     * Bei grossen Tagen sind nur die besten Teams voll gelesen; die Liste oben (nach Kills) traf deren Spieler oft nicht, und die Kacheln blieben leer.
     */
    const voll = spielerEcht.filter((x) => ganzGelesen(x.epicId, x.matches));
    const spitze = (wert: (x: (typeof voll)[number]) => number | null | undefined) =>
      mit(voll.filter((x) => (wert(x) ?? 0) > 0).sort((a, b) => (wert(b) ?? 0) - (wert(a) ?? 0)).slice(0, 25));
    const sch = (x: (typeof voll)[number]) => schadenVon?.get(x.epicId.toLowerCase());
    if (schadenVon) {
      spitze((x) => sch(x)?.dmg);
      spitze((x) => { const d = sch(x); return d && d.erlitten > 0 && x.matches >= 3 ? d.dmg / d.erlitten : null; });
      spitze((x) => { const d = sch(x); return d?.bauSpiele ? (d.bauHolz ?? 0) + (d.bauStein ?? 0) + (d.bauMetall ?? 0) : null; });
      spitze((x) => sch(x)?.treffer);
      spitze((x) => sch(x)?.sturm);
      if (!soloOhneReload) spitze((x) => { const d = sch(x); return d ? (d.wiederbelebt ?? 0) + (d.rebootet ?? 0) : null; });
    }
    if (clutchVon) spitze((x) => clutchVon.get(x.epicId.toLowerCase()));
    if (lebenVon) spitze((x) => lebenVon.get(x.epicId.toLowerCase()));
    if (streckeVon) spitze((x) => { const v = streckeVon.get(x.epicId.toLowerCase()); return v ? v[0] + v[1] : null; });
    return basis;
  })();

  const zumTeam = teamsFuer(new Set(gezeigt.map((x) => x.epicId)));

  // Namen bei Epic nur fuer die gezeigten Zeilen und ihre Mitspieler.
  const offen = [...new Set([
    ...gezeigt.map((x) => x.epicId),
    ...gezeigt.flatMap((x) => zumTeam.get(x.epicId)?.partner ?? []),
  ])].filter((id) => id && !anzeige.has(id));
  await namenNachholen(offen, anzeige);

  // Der Platz im ganzen Feld (nach Kills) - auch fuer Treffer einer Suche.
  const rangVon = new Map(spielerEcht.map((x, i) => [x.epicId, i + 1]));
  const spieler = gezeigt.map((x, i) => {
    const team = zumTeam.get(x.epicId);
    return {
      ...werte(x),
      rang: rangVon ? rangVon.get(x.epicId) ?? null : i + 1,
      name: anzeige.get(x.epicId) ?? x.epicId.slice(0, 8),
      land: land.get(x.epicId) ?? '',
      platz: team?.platz ?? null,
      partner: (team?.partner ?? []).map((id) => anzeige.get(id) ?? id.slice(0, 8)),
    };
  });

  /** Die Summen ueber alle Spieler des Spieltags (nicht nur die gezeigten) - fuer die Kacheln oben unter "Alle Spieler". */
  const summen: Record<string, number> | null = q ? null : spielerEcht.reduce<Record<string, number>>((a, x) => {
    a.spiele += x.matches || 0; a.elims += x.kills || 0; a.knocks += x.knocks || 0; a.tode += x.gestorben || 0; a.umgehauen += x.umgehauen || 0;
    return a;
  }, { spiele: 0, elims: 0, knocks: 0, tode: 0, umgehauen: 0 });
  /*
   * Dazu alles aus den vollen Replays - nur wenn jedes Match gelesen ist, sonst waere die Summe zu klein. Vorher fehlte das: die Kachel "Schaden" gab es
   * unter "Alle Spieler" gar nicht, obwohl die Werte aller 48.000 Spieler vorlagen (Betreiber, 4.11.2026, Vergleich mit Osirion).
   */
  if (summen && !teil && !replayStand) {
    if (schadenVon) {
      const plus = (feld: string, w: number) => { summen[feld] = (summen[feld] ?? 0) + w; };
      for (const d of schadenVon.values()) {
        plus('damage', d.dmg); plus('damageTaken', d.erlitten); plus('hits', d.treffer); plus('headshots', d.krit);
        if (typeof d.sturm === 'number') plus('timeInStorm', d.sturm);
        if (!soloOhneReload) plus('reboots', (d.wiederbelebt ?? 0) + (d.rebootet ?? 0));
      }
      for (const k of ['damage', 'damageTaken', 'timeInStorm']) if (typeof summen[k] === 'number') summen[k] = Math.round(summen[k]);
    }
    if (lebenVon) summen.timeAlive = [...lebenVon.values()].reduce((a, v) => a + v, 0);
    if (streckeVon) summen.distanz = Math.round([...streckeVon.values()].reduce((a, v) => a + (v[0] ?? 0) + (v[1] ?? 0), 0) * streckeFaktor);
  }
  // Alle, die gespielt haben - auch ohne Kill oder Knock (die Liste oben fuehrt nur Spieler mit Kill oder Knock).
  const alleSpieler = !teil && clutchDatei?.spiele ? Math.max(rep.spieler.length, Object.keys(clutchDatei.spiele).length) : rep.spieler.length;

  return NextResponse.json({
    vorhanden: true,
    clutch: !!clutchVon,
    schadenAusReplay: !!schadenVon,
    runden: rep.matches ?? 0,
    rundenGesamt: rep.rundenGesamt,
    gerechnet: rep.gerechnet ?? null,
    aktualisiert: rep.gerechnet ?? null,
    spieler,
    /** Wie viele Spieler mit Kill oder Knock es insgesamt gibt - gezeigt sind die besten. */
    gesamt: q ? auswahl.length : alleSpieler,
    gekuerzt: !q && rep.spieler.length > gezeigt.length,
    summen,
    schadenTeil: teil,
    replayStand,
    plattformen,
    streckeGeschaetzt,
    suche: q || null,
    ...(ausLiveStand ? { liveVorlaeufig: true } : {}),
    hinweis: 'Counted from the replays of this match day, per player.',
  });
}

/*
 * Antworten im Speicher des Servers (Betreiber, 6.12.2026, Perf Eval S44: "ich warte seit 2-3 Minuten, es ist immer noch nicht geladen"). Eine Antwort
 * kostet bei grossen Cups rund 30 Sekunden (2.200 Spieler, Replays, Namen); Cloudflare legt /api/ nicht ab ("DYNAMIC"), also rechnete jeder Besucher
 * alles neu - und waehrend eines Cups gleichzeitig. Jetzt: dieselbe Adresse wird nur einmal gleichzeitig gerechnet (alle Wartenden bekommen dasselbe
 * Ergebnis), 60 Sekunden lang gilt die Antwort als frisch, danach bis 15 Minuten als Vorrat - der Besucher bekommt sie sofort, im Hintergrund wird neu
 * gerechnet. ?frisch=1 rechnet immer neu.
 */
interface Gespeichert { zeit: number; status: number; typ: string; text: string }
const VORRAT = new Map<string, Gespeichert>();
const LAEUFT = new Map<string, Promise<Gespeichert>>();
const FRISCH_MS = 60_000, VORRAT_MS = 15 * 60_000;

function rechne(schluessel: string, request: Request): Promise<Gespeichert> {
  const da = LAEUFT.get(schluessel);
  if (da) return da;
  const p = (async () => {
    const r = await holeRoh(request);
    const g: Gespeichert = { zeit: Date.now(), status: r.status, typ: r.headers.get('content-type') ?? 'application/json', text: await r.text() };
    if (g.status === 200) {
      if (VORRAT.size > 300) VORRAT.clear();
      VORRAT.set(schluessel, g);
    }
    return g;
  })().finally(() => LAEUFT.delete(schluessel));
  LAEUFT.set(schluessel, p);
  return p;
}

const alsAntwort = (g: Gespeichert) => new Response(g.text, { status: g.status, headers: { 'Content-Type': g.typ } });

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get('frisch') === '1') return zwischenspeichern(await holeRoh(request), 60);
  const schluessel = [...url.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('&');
  const da = VORRAT.get(schluessel);
  const alter = da ? Date.now() - da.zeit : Infinity;
  if (da && alter < FRISCH_MS) return zwischenspeichern(alsAntwort(da), 60);
  if (da && alter < VORRAT_MS) {
    rechne(schluessel, request).catch(() => { /* der Vorrat bleibt */ });
    return zwischenspeichern(alsAntwort(da), 60);
  }
  return zwischenspeichern(alsAntwort(await rechne(schluessel, request)), 60);
}
