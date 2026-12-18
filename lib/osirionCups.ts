/*
 * Osirion als Ersatzquelle fuer die Ranglisten, solange Epic die Anmeldung unseres Servers sperrt (seit 8.12.2026, HTTP 403 HTML-Seite).
 *
 * Osirion ist ohnehin unsere Referenz (scripts/osirion-ref). Die oeffentliche API (fnapi.osirion.gg, ohne Schluessel) gibt je gewertetem Fenster
 * dieselben Epic-Werte, die auch Epics eigene Bestenliste liefert - dieselben Stat-Schluessel (PLACEMENT_STAT_INDEX, DamageDealt, TEAM_ELIMS_STAT_INDEX ...)
 * und dieselbe Sitzungsliste mit den Match-IDs (sessionId). Darum wird ein Osirion-Eintrag hier nur in unser RohEintrag-Format umgesetzt; formeEintrag in
 * lib/epicCups rechnet danach genau wie bei Epic. KEINE Umgehung von Epics Sperre: eine andere, offen angebotene Quelle - kein anderer Weg zu Epic.
 *
 * NICHT dabei (anders als bei Epic):
 *   - pointBreakdown (Punkte je Platz-/Elim-Stufe). Die Gesamtpunkte je Team stehen (pointsEarned), aber nicht, wie viele Punkte je Spiel aus Platz bzw.
 *     Elims kamen. Darum bleibt die Wertung (wertungAus) und die Spiel-Aufschluesselung (punktePlatz/punkteElim) bei dieser Quelle leer.
 *   - liveSessions (laufende, noch nicht gewertete Spiele). Match-IDs gibt es nur fuer bereits gewertete Spiele.
 *   - die rohe Replay-Datei (Clutch/Loot/Waffen) - die gibt nur Epic her bzw. Osirions kostenpflichtige Replay-API.
 */
import type { RohEintrag, RohEvent, RohEvents } from './epicCups';

const OSIRION = process.env.OSIRION_API_URL || 'https://fnapi.osirion.gg';

/** Ersatzquelle aus, wenn COMPHUB_OSIRION="aus". Sonst an: Ersatz, sobald Epic sperrt. */
export function osirionAn(): boolean {
  return (process.env.COMPHUB_OSIRION || '').toLowerCase() !== 'aus';
}
/** COMPHUB_OSIRION="an": Osirion auch dann nehmen, wenn Epic gar nicht gesperrt ist (Nachladen der Sperrzeit, Test). */
export function osirionErzwungen(): boolean {
  return (process.env.COMPHUB_OSIRION || '').toLowerCase() === 'an';
}

interface OsiSpieler { accountId?: string; username?: string; flagToken?: string | null; platform?: string | null; }
interface OsiEintrag {
  teamId?: string;
  players?: OsiSpieler[];
  pointsEarned?: number;
  score?: number;
  rank: number;
  percentile?: number;
  sessionHistory?: Array<{ sessionId?: string; endTime?: string; trackedStats?: Record<string, number> }>;
  unscoredSessions?: unknown[];
}
interface OsiAntwort {
  success?: boolean;
  leaderboard?: {
    leaderboardEventId?: string; leaderboardEventWindowId?: string;
    page?: number; totalPages?: number; updatedAt?: string;
    entries?: OsiEintrag[];
  };
}

// Osirion erlaubt 60 Ranglistenabfragen je Minute. Ein einfacher Zeitstempel-Ring haelt uns knapp darunter (ueber alle gleichzeitigen Aufrufe im Prozess).
const GRENZE = 55, FENSTER = 60_000;
let zeiten: number[] = [];
async function drossel(): Promise<void> {
  const jetzt = Date.now();
  zeiten = zeiten.filter((t) => jetzt - t < FENSTER);
  if (zeiten.length >= GRENZE) {
    await new Promise((r) => setTimeout(r, FENSTER - (jetzt - zeiten[0]) + 20));
    return drossel();
  }
  zeiten.push(Date.now());
}

export interface OsirionSeite {
  page: number; totalPages: number; updatedTime: string;
  entries: RohEintrag[]; namen: Record<string, string>;
}

/**
 * Eine Ranglisten-Seite eines gewerteten Fensters von Osirion, schon als RohEintrag[] (+ die Namen je Konto, die Osirion gleich mitschickt). eventId und
 * windowId sind dieselben Kennungen wie bei Epic - Osirion reicht sie unveraendert durch (scoreLocations[].leaderboardEventId / leaderboardEventWindowId).
 * null, wenn Osirion das Fenster nicht kennt.
 */
export async function holeSeiteOsirion(eventId: string, windowId: string, page = 0): Promise<OsirionSeite | null> {
  const url = `${OSIRION}/v1/tournaments/leaderboard?leaderboardEventId=${encodeURIComponent(eventId)}`
    + `&leaderboardEventWindowId=${encodeURIComponent(windowId)}&page=${page}`;
  let letzter = 0;
  for (let versuch = 0; versuch < 3; versuch++) {
    await drossel();
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
    if (res.status === 429) {
      const ra = Number(res.headers.get('retry-after')) || 2;
      await new Promise((r) => setTimeout(r, Math.min(ra, 30) * 1000));
      letzter = 429;
      continue;
    }
    if (!res.ok) throw new Error(`Osirion HTTP ${res.status}`);
    const data = await res.json() as OsiAntwort;
    const lb = data.leaderboard;
    if (!lb) return null;
    const namen: Record<string, string> = {};
    const entries: RohEintrag[] = (lb.entries ?? []).map((o) => {
      const ids: string[] = [];
      const flaggen: Record<string, string> = {};
      for (const p of o.players ?? []) {
        if (!p.accountId) continue;
        ids.push(p.accountId);
        if (p.username) namen[p.accountId] = p.username;
        if (p.flagToken) flaggen[p.accountId] = p.flagToken;
      }
      return {
        rank: o.rank,
        pointsEarned: o.pointsEarned ?? 0,
        ...(typeof o.percentile === 'number' ? { percentile: o.percentile } : {}),
        ...(o.teamId ? { teamId: o.teamId } : {}),
        teamAccountIds: ids,
        ...(Object.keys(flaggen).length ? { playerFlagTokens: flaggen } : {}),
        sessionHistory: (o.sessionHistory ?? []).map((s) => ({
          sessionId: s.sessionId, endTime: s.endTime, trackedStats: s.trackedStats,
        })),
      };
    });
    return {
      page: lb.page ?? page,
      totalPages: lb.totalPages ?? 1,
      updatedTime: lb.updatedAt ?? new Date().toISOString(),
      entries, namen,
    };
  }
  throw new Error(`Osirion HTTP ${letzter || 'Zeitueberschreitung'}`);
}

/* ---- Katalog (Phase 2): die Cup-Liste einer Region von Osirion ------------------------------------------------
 * Solange Epic unseren Server sperrt, kommt auch der Cup-Katalog (welche Turniere es ueberhaupt gibt, mit ihren
 * Fenstern/Zeiten) nicht mehr durch. Osirion liefert unter /v1/tournaments?region=.. dieselben Epic-Rohdaten, aus
 * denen cupsGruppiert die Cups baut. Hier nur ins RohEvents-Format von lib/epicCups umgesetzt - gerechnet/gruppiert
 * wird danach genau wie bei Epic.
 *
 * Unterschied zu Epics Katalog: Osirion fuehrt matchCap/playlistId direkt am Fenster (nicht ueber ein separates
 * eventTemplate). Darum wird je Fenster eine Vorlage mit eventTemplateId = eventWindowId erzeugt und das Fenster auf
 * dieselbe Id gesetzt - so greift der caps/playlists-Lookup in cupsGruppiert unveraendert.
 *
 * NICHT dabei: payoutTables (Preisgeld/Punkteschema) und resolvedWindowLocations - die gibt die freie API nicht her.
 * Fehlen sie, bleiben in cupsGruppiert nur die optionalen Felder (qualifiziert/marken/sofortPunkte/raenge) leer; es
 * stuerzt nichts ab.
 */
interface OsiFenster {
  eventWindowId: string; beginTime: string; endTime: string;
  round?: number; playlistId?: string; matchCap?: number;
  metadata?: Record<string, unknown>;
  requireAllTokens?: string[]; requireAnyTokens?: string[]; additionalRequirements?: string[];
}
interface OsiTurnier {
  eventId: string;
  eventGroup?: string;
  regions?: string[];
  platforms?: string[];
  displayData?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  eventWindows?: OsiFenster[];
}
interface OsiKatalog { success?: boolean; region?: string; tournaments?: OsiTurnier[]; }

const alsText = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined);

// Osirion-Katalog je Region kurz zwischenspeichern (Antwort ist ~3 MB; cupsGruppiert ruft je Region einmal auf).
const katalogCache = new Map<string, { bis: number; daten: RohEvents }>();
const KATALOG_TTL = 60_000;

/** Der Cup-Katalog einer Region von Osirion, schon als RohEvents (events + synthetische templates). Region-String wird unveraendert durchgereicht. */
export async function holeKatalogOsirion(region: string): Promise<RohEvents> {
  const schluessel = region.toUpperCase();
  const c = katalogCache.get(schluessel);
  if (c && Date.now() < c.bis) return c.daten;

  const url = `${OSIRION}/v1/tournaments?region=${encodeURIComponent(region)}&lang=en`;
  let data: OsiKatalog | null = null;
  let letzter = 0;
  for (let versuch = 0; versuch < 3; versuch++) {
    await drossel();
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(30_000) });
    if (res.status === 429) {
      const ra = Number(res.headers.get('retry-after')) || 2;
      await new Promise((r) => setTimeout(r, Math.min(ra, 30) * 1000));
      letzter = 429;
      continue;
    }
    if (!res.ok) throw new Error(`Osirion Katalog HTTP ${res.status}`);
    data = await res.json() as OsiKatalog;
    break;
  }
  if (!data) throw new Error(`Osirion Katalog HTTP ${letzter || 'Zeitueberschreitung'}`);

  const events: RohEvent[] = [];
  const templates: NonNullable<RohEvents['templates']> = [];
  for (const t of data.tournaments ?? []) {
    if (!t?.eventId) continue;
    const dd = t.displayData ?? {};
    const titel = alsText(dd.titleLine1) ?? alsText(dd.longFormatTitle) ?? alsText(t.metadata?.webId);
    const fenster = (t.eventWindows ?? []).map((w) => {
      if (w.matchCap || w.playlistId) {
        templates.push({ eventTemplateId: w.eventWindowId, matchCap: w.matchCap, playlistId: w.playlistId });
      }
      return {
        eventWindowId: w.eventWindowId,
        beginTime: w.beginTime,
        endTime: w.endTime,
        round: w.round,
        eventTemplateId: w.eventWindowId,
        metadata: w.metadata,
        requireAllTokens: w.requireAllTokens,
        requireAnyTokens: w.requireAnyTokens,
        additionalRequirements: w.additionalRequirements,
      };
    });
    events.push({
      eventId: t.eventId,
      displayDataId: alsText(dd.tournamentDisplayId) ?? t.eventId,
      titelHint: titel,
      regions: t.regions,
      platforms: t.platforms,
      metadata: t.metadata,
      eventWindows: fenster,
    });
  }

  const daten: RohEvents = { events, templates, payoutTables: {}, resolvedWindowLocations: {} };
  katalogCache.set(schluessel, { bis: Date.now() + KATALOG_TTL, daten });
  return daten;
}
