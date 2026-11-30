import { aendereJson, liesJson } from '@/lib/ablage';
import { sessionsVon, kartenWahl } from '@/lib/creator';
import { haeufung } from '@/lib/dropKarte';
import { flaechenPruefen, flaecheZu, rechteckig, type DropFlaeche, type DP, type DropKartenDaten } from '@/lib/dropFlaechen';
import { standardFlaechen } from '@/lib/dropStandard';
import { BR_RAHMEN } from '@/lib/zonenKarte';
import { liesClutch } from '@/lib/clutchLive';
import { bestenliste, STANDARD_PLATZ, STANDARD_ELIM } from '@/lib/creatorWertung.mjs';
import type { CupTagDaten, CupTagSpiel } from '@/app/cup/tag/typen';

/*
 * Vorschau des Cup-Tags fuer den Admin (Betreiber, 30.11.2026): /admin/juanito/cup zeigt, wie Drop Map, Leaderboard und Statistik am Cup-Tag aussehen,
 * und laesst die Admin-Knoepfe ausprobieren - mit Beispieldaten, nie mit echten Cup-Daten.
 *
 * Beispieldaten: dieselbe echte Lobby wie die Demo-Session der Creator-Seiten (creator-sessions/demo-creator.json, Session "pscupeu"): das PlayStation
 * Cup Final EU vom 25.11.2026, 6 Spiele, 79 Spieler, je Spiel Platz, Elims, Schaden und Landungen aus Epics Server-Replays (CompHub-Replay-Leser).
 * Erlittener Schaden steht nicht in der Session - er kommt aus der Auswertung derselben Replays (clutch/<Fenster>.json, wie "Most Damage Taken" auf
 * der Statistikseite). Nichts wird erfunden.
 *
 * Drop Map (Betreiber, 30.11.2026: "wie bei Noble"): die Standard-Formen der Season-43-Insel (lib/dropStandard), je Spieler sein Name in der Form,
 * in der seine uebliche Landung ueber alle 6 Spiele liegt (lib/dropKarte haeufung; ausserhalb jeder Form: die naechste, lib/dropFlaechen flaecheZu).
 * "Empty map" zeigt den Ausgangszustand: alle Formen leer. Der Admin kann Formen bearbeiten und Spieler setzen wie am Cup-Tag.
 *
 * Eigener Stand nur fuer die Vorschau (lib/ablage, Datei cup-tag-vorschau.json): Schloss, Formen, Zuordnungen. Er beruehrt weder comphub-cup.json
 * noch eine Turnierkarte noch die Demo-Session.
 */

export const VORSCHAU = {
  slug: 'demo-creator',
  session: 'pscupeu',
  fenster: 'S43_PlayStationCup_Final_EU',
  event: 'epicgames_S43_PlayStationCup_EU',
  titel: 'PlayStation Cup Final EU',
  datum: '25 Nov 2026',
  replay: '/replays/S43_PlayStationCup_Final_EU',
} as const;

const DATEI = 'cup-tag-vorschau.json';

interface Stand {
  gesperrt: boolean;
  /** Eigener Satz Formen der Vorschau - fehlt: der Standard der Insel. */
  formen?: DropFlaeche[];
  /** Vom Admin gesetzt: Team -> Form (null: von der Karte genommen). Geht vor die Landung. */
  zuordnung: Record<string, string | null>;
  /** "Empty map": keine Landungen vorbelegen. */
  leer?: boolean;
  geaendert: number;
}
const LEER: Stand = { gesperrt: false, zuordnung: {}, geaendert: 0 };

async function standLesen(): Promise<Stand> {
  const s = await liesJson<Partial<Stand>>(DATEI, LEER).catch(() => LEER);
  return {
    gesperrt: Boolean(s.gesperrt), zuordnung: s.zuordnung && typeof s.zuordnung === 'object' ? s.zuordnung : {},
    ...(Array.isArray(s.formen) ? { formen: s.formen } : {}), ...(s.leer ? { leer: true } : {}), geaendert: Number(s.geaendert) || 0,
  };
}

interface Grund {
  spiele: CupTagSpiel[];
  teams: Array<{ schluessel: string; spieler: Array<{ epicId: string | null; name: string }>; landung: DP | null; landungen: number }>;
  bild: string | null;
  bildId: string;
  erlitten: Record<string, number>;
}

/** Die Beispiel-Lobby: Spiele, Teams mit ihrem ueblichen Landeplatz (Prozent der Karte), Kartenbild, erlittener Schaden. null: Demo-Session fehlt. */
async function grundLaden(): Promise<Grund | null> {
  const s = (await sessionsVon(VORSCHAU.slug)).find((x) => x.id === VORSCHAU.session);
  if (!s || !s.spiele.length) return null;
  const spiele: CupTagSpiel[] = [...s.spiele].sort((a, b) => a.nr - b.nr).map((sp) => ({
    nr: sp.nr,
    teams: sp.teams.map((t) => ({ platz: t.platz, spieler: t.spieler.map((x) => ({ epicId: x.epicId, name: x.name, elims: x.elims, ...(Number.isFinite(x.schaden) ? { schaden: x.schaden } : {}) })) })),
  }));
  // Teams ueber alle Spiele wie im Leaderboard (Union-Find ueber die Epic-Konten).
  const zeilen = bestenliste(spiele, { platz: STANDARD_PLATZ, elim: STANDARD_ELIM }) as Array<{ schluessel: string; spieler: Array<{ epicId: string | null; name: string }> }>;
  const saison = Number(s.karte.match(/s(\d+)$/)?.[1]);
  const rahmen = BR_RAHMEN[saison] ?? null;
  const landungenVon = new Map<string, DP[]>();
  for (const sp of s.spiele) for (const l of sp.landungen ?? []) {
    if (!l.epicId) continue;
    (landungenVon.get(l.epicId) ?? landungenVon.set(l.epicId, []).get(l.epicId)!).push({ x: l.x, y: l.y });
  }
  const teams = zeilen.map((z) => {
    const punkte = z.spieler.flatMap((x) => (x.epicId ? landungenVon.get(x.epicId) ?? [] : []));
    const h = rahmen ? haeufung(punkte) : null;
    const landung = h && rahmen ? { x: ((h.mitte.x - rahmen.x0) / rahmen.spanne) * 100, y: ((h.mitte.y - rahmen.y0) / rahmen.spanne) * 100 } : null;
    return { schluessel: z.schluessel, spieler: z.spieler.map((x) => ({ epicId: x.epicId, name: x.name })), landung, landungen: punkte.length };
  });
  const karte = (await kartenWahl()).find((k) => k.id === s.karte) ?? null;
  // Erlittener Schaden: nur fuer Spieler, deren Spiele alle ausgewertet sind (wie app/api/cup-stats).
  const erlitten: Record<string, number> = {};
  const c = await liesClutch<{ schaden?: Record<string, { erlitten?: number }>; spiele?: Record<string, number> }>(VORSCHAU.fenster).catch(() => null);
  const gespielt = new Map<string, number>();
  for (const sp of spiele) for (const t of sp.teams) for (const x of t.spieler) if (x.epicId) gespielt.set(x.epicId, (gespielt.get(x.epicId) ?? 0) + 1);
  for (const [id, n] of gespielt) {
    const d = c?.schaden?.[id];
    if (d && typeof d.erlitten === 'number' && (c?.spiele?.[id] ?? 0) >= n) erlitten[id] = Math.round(d.erlitten);
  }
  return { spiele, teams, bild: karte?.bild ?? null, bildId: s.karte, erlitten };
}

/** Die Drop Map aus Grund und Stand: Formen (eigene oder Standard), je Team seine Form (Admin > Landung im Replay, auf die Form gelegt). */
async function dropBauen(g: Grund, st: Stand): Promise<DropKartenDaten> {
  const formen = rechteckig(st.formen ?? await standardFlaechen(g.bildId));
  const da = new Set(formen.map((f) => f.id));
  return {
    bild: g.bild,
    formen,
    gesperrt: st.gesperrt,
    standard: !st.formen,
    teams: g.teams.map((t) => {
      const name = t.spieler.map((x) => x.name);
      if (t.schluessel in st.zuordnung) {
        const f = st.zuordnung[t.schluessel];
        return { schluessel: t.schluessel, spieler: name, form: f && da.has(f) ? f : null, quelle: f && da.has(f) ? 'host' as const : null };
      }
      const f = !st.leer && t.landung ? flaecheZu(t.landung, formen) : null;
      return { schluessel: t.schluessel, spieler: name, form: f?.id ?? null, quelle: f ? 'landung' as const : null };
    }),
  };
}

/** Alles fuer /admin/juanito/cup. null: die Demo-Session ist nicht da. */
export async function cupVorschauDaten(): Promise<CupTagDaten | null> {
  const [g, st] = await Promise.all([grundLaden(), standLesen()]);
  if (!g) return null;
  return {
    quelle: { titel: VORSCHAU.titel, datum: VORSCHAU.datum, replay: VORSCHAU.replay, spieler: g.teams.reduce((a, t) => a + t.spieler.length, 0), spieleZahl: g.spiele.length },
    modus: 'solo',
    wertung: { platz: [...STANDARD_PLATZ], elim: STANDARD_ELIM },
    spiele: g.spiele,
    erlitten: g.erlitten,
    statQuelle: `/api/cup-spieler?window=${encodeURIComponent(VORSCHAU.fenster)}&event=${encodeURIComponent(VORSCHAU.event)}`,
    drop: await dropBauen(g, st),
  };
}

/** Die Admin-Knoepfe der Vorschau. Nur der Vorschau-Stand aendert sich. */
export async function cupVorschauAendern(k: Record<string, unknown>): Promise<{ ok: boolean; text: string }> {
  const was = String(k.was ?? '');
  const aendern = (f: (s: Stand) => void) => aendereJson<Stand>(DATEI, LEER, (s) => { s.zuordnung ??= {}; f(s); s.geaendert = Date.now(); });
  if (was === 'sperren') {
    const zu = k.gesperrt === true;
    await aendern((s) => { s.gesperrt = zu; });
    return { ok: true, text: zu ? 'Map locked (preview)' : 'Map unlocked (preview)' };
  }
  if (was === 'formen') {
    const p = flaechenPruefen(k.formen);
    if (p.fehler) return { ok: false, text: p.fehler };
    await aendern((s) => { s.formen = p.formen; });
    return { ok: true, text: 'Shapes saved (preview)' };
  }
  if (was === 'standard') {
    await aendern((s) => { delete s.formen; });
    return { ok: true, text: 'Shapes back to the standard set (preview)' };
  }
  if (was === 'team') {
    const schluessel = String(k.schluessel ?? '');
    const form = k.form === null || k.form === undefined || k.form === '' ? null : String(k.form);
    const g = await grundLaden();
    if (!g?.teams.some((t) => t.schluessel === schluessel)) return { ok: false, text: 'Unknown player.' };
    await aendern((s) => { s.zuordnung[schluessel] = form; });
    return { ok: true, text: form ? 'Placed on the shape (preview)' : 'Taken off the map (preview)' };
  }
  if (was === 'leeren') {
    await aendern((s) => { s.leer = true; s.zuordnung = {}; });
    return { ok: true, text: 'Empty map: every shape is free (preview)' };
  }
  if (was === 'zuruecksetzen') {
    await aendern((s) => { s.gesperrt = false; s.zuordnung = {}; delete s.leer; delete s.formen; });
    return { ok: true, text: 'Preview reset: standard shapes, every player on the shape of their replay landing, map unlocked' };
  }
  return { ok: false, text: 'Unknown action.' };
}
