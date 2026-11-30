import { aendereJson, liesJson } from '@/lib/ablage';
import { sessionsVon, kartenWahl, orteVon } from '@/lib/creator';
import { formenAusStellen, haeufung } from '@/lib/dropKarte';
import type { Kasten, P } from '@/lib/dropFormen';
import { BR_RAHMEN } from '@/lib/zonenKarte';
import { liesClutch } from '@/lib/clutchLive';
import { bestenliste, STANDARD_PLATZ, STANDARD_ELIM } from '@/lib/creatorWertung.mjs';
import type { CupTagDaten, CupTagDrop, CupTagSpiel } from '@/app/cup/tag/typen';

/*
 * Vorschau des Cup-Tags fuer den Admin (Betreiber, 30.11.2026): /admin/juanito/cup zeigt, wie Drop Map, Leaderboard und Statistik am Cup-Tag aussehen,
 * und laesst die Admin-Knoepfe ausprobieren - mit Beispieldaten, nie mit echten Cup-Daten.
 *
 * Beispieldaten: dieselbe echte Lobby wie die Demo-Session der Creator-Seiten (creator-sessions/demo-creator.json, Session "pscupeu"): das PlayStation
 * Cup Final EU vom 25.11.2026, 6 Spiele, 79 Spieler, je Spiel Platz, Elims, Schaden und Landungen aus Epics Server-Replays (CompHub-Replay-Leser).
 * Erlittener Schaden steht nicht in der Session - er kommt aus der Auswertung derselben Replays (clutch/<Fenster>.json, wie "Most Damage Taken" auf
 * der Statistikseite). Nichts wird erfunden.
 *
 * Drop Map: je Team der "uebliche" Landeplatz ueber alle 6 Spiele (lib/dropKarte haeufung, dieselbe Regel wie die automatische Drop-Karte), in Prozent
 * der Season-43-Karte. Teams ohne Landung bekommen einen freien Ort aus der Ortsliste der Insel (Turnierkarten) und sind markiert. Die Formen und
 * "umkaempft" (rot) rechnet formenAusStellen - dieselbe Funktion wie die Drop Map der Creator-Sessions.
 *
 * Eigener Stand nur fuer die Vorschau (lib/ablage, Datei cup-tag-vorschau.json): Schloss und verschobene Teams. Er beruehrt weder comphub-cup.json noch
 * eine Turnierkarte noch die Demo-Session.
 */

export const VORSCHAU = {
  slug: 'demo-creator',
  session: 'pscupeu',
  fenster: 'S43_PlayStationCup_Final_EU',
  titel: 'PlayStation Cup Final EU',
  datum: '25 Nov 2026',
  replay: '/replays/S43_PlayStationCup_Final_EU',
} as const;

const DATEI = 'cup-tag-vorschau.json';

interface Stand {
  gesperrt: boolean;
  verschoben: Record<string, P>;
  geaendert: number;
}
const LEER: Stand = { gesperrt: false, verschoben: {}, geaendert: 0 };

async function standLesen(): Promise<Stand> {
  const s = await liesJson<Partial<Stand>>(DATEI, LEER).catch(() => LEER);
  return { gesperrt: Boolean(s.gesperrt), verschoben: s.verschoben && typeof s.verschoben === 'object' ? s.verschoben : {}, geaendert: Number(s.geaendert) || 0 };
}

interface Grund {
  spiele: CupTagSpiel[];
  teams: Array<{ schluessel: string; spieler: Array<{ epicId: string | null; name: string }>; landung: P | null; landungen: number }>;
  bild: string | null;
  orte: Kasten[];
  spanne: number;
  erlitten: Record<string, number>;
}

/** Die Beispiel-Lobby: Spiele, Teams mit ihrem ueblichen Landeplatz, Kartenbild, Orte der Insel, erlittener Schaden. null: Demo-Session fehlt. */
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
  const landungenVon = new Map<string, P[]>();
  for (const sp of s.spiele) for (const l of sp.landungen ?? []) {
    if (!l.epicId) continue;
    (landungenVon.get(l.epicId) ?? landungenVon.set(l.epicId, []).get(l.epicId)!).push({ x: l.x, y: l.y });
  }
  const teams = zeilen.map((z) => {
    const punkte = z.spieler.flatMap((x) => (x.epicId ? landungenVon.get(x.epicId) ?? [] : []));
    const h = rahmen ? haeufung(punkte) : null;
    const landung = h && rahmen ? {
      x: Math.round(((h.mitte.x - rahmen.x0) / rahmen.spanne) * 10000) / 100,
      y: Math.round(((h.mitte.y - rahmen.y0) / rahmen.spanne) * 10000) / 100,
    } : null;
    return { schluessel: z.schluessel, spieler: z.spieler.map((x) => ({ epicId: x.epicId, name: x.name })), landung, landungen: punkte.length };
  });
  const karte = (await kartenWahl()).find((k) => k.id === s.karte) ?? null;
  const orte = karte ? await orteVon(karte.id) : [];
  // Erlittener Schaden: nur fuer Spieler, deren Spiele alle ausgewertet sind (wie app/api/cup-stats).
  const erlitten: Record<string, number> = {};
  const c = await liesClutch<{ schaden?: Record<string, { erlitten?: number }>; spiele?: Record<string, number> }>(VORSCHAU.fenster).catch(() => null);
  const gespielt = new Map<string, number>();
  for (const sp of spiele) for (const t of sp.teams) for (const x of t.spieler) if (x.epicId) gespielt.set(x.epicId, (gespielt.get(x.epicId) ?? 0) + 1);
  for (const [id, n] of gespielt) {
    const d = c?.schaden?.[id];
    if (d && typeof d.erlitten === 'number' && (c?.spiele?.[id] ?? 0) >= n) erlitten[id] = Math.round(d.erlitten);
  }
  return { spiele, teams, bild: karte?.bild ?? null, orte, spanne: rahmen?.spanne ?? 301_500, erlitten };
}

const imOrt = (k: Kasten, p: P) => p.x >= k.x0 && p.x <= k.x1 && p.y >= k.y0 && p.y <= k.y1;

/** Die Drop Map aus Grund und Stand: Stelle je Team (verschoben > Landung > freier Ort), Formen und "umkaempft". */
function dropBauen(g: Grund, st: Stand): CupTagDrop {
  const belegt: P[] = g.teams.map((t) => st.verschoben[t.schluessel] ?? t.landung).filter((p): p is P => Boolean(p));
  // Freie Orte fuer Teams ohne Landung: in der Reihenfolge der Ortsliste, nur Orte, in denen noch niemand steht.
  const frei = g.orte.filter((k) => !belegt.some((p) => imOrt(k, p)));
  let naechster = 0;
  const stellen = g.teams.map((t) => {
    const verschoben = st.verschoben[t.schluessel];
    if (verschoben) return { p: verschoben, quelle: 'verschoben' as const };
    if (t.landung) return { p: t.landung, quelle: 'landung' as const };
    const k = frei[naechster++];
    return k ? { p: { x: Math.round(((k.x0 + k.x1) / 2) * 100) / 100, y: Math.round(((k.y0 + k.y1) / 2) * 100) / 100 }, quelle: 'ort' as const } : null;
  });
  const namen = (i: number) => g.teams[i].spieler.map((x) => x.name);
  const { formen, formVon } = formenAusStellen(stellen.map((x) => (x ? { p: x.p } : null)), namen, { x0: 0, y0: 0, spanne: g.spanne }, g.orte);
  return {
    bild: g.bild,
    formen,
    teams: g.teams.map((t, i) => ({
      schluessel: t.schluessel,
      spieler: t.spieler.map((x) => x.name),
      punkt: stellen[i]?.p ?? null,
      quelle: stellen[i]?.quelle ?? null,
      // Die Stelle ohne Verschieben (fuer "Reset" und den Vergleich).
      original: t.landung ?? (stellen[i]?.quelle === 'ort' ? stellen[i]!.p : null),
      landungen: t.landungen,
      form: formVon.get(i) ?? null,
      umkaempft: formVon.has(i) ? formen[formVon.get(i)!].teams > 1 : false,
    })),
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
    gesperrt: st.gesperrt,
    drop: dropBauen(g, st),
  };
}

/** Die Admin-Knoepfe der Vorschau: Schloss, Team verschieben, zuruecksetzen. Nur der Vorschau-Stand aendert sich. */
export async function cupVorschauAendern(k: Record<string, unknown>): Promise<{ ok: boolean; text: string }> {
  const was = String(k.was ?? '');
  if (was === 'sperren') {
    const zu = k.gesperrt === true;
    await aendereJson<Stand>(DATEI, LEER, (s) => { s.gesperrt = zu; s.geaendert = Date.now(); });
    return { ok: true, text: zu ? 'Map locked (preview)' : 'Map unlocked (preview)' };
  }
  if (was === 'setzen') {
    const schluessel = String(k.schluessel ?? '');
    const x = Number(k.x); const y = Number(k.y);
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 100 || y < 0 || y > 100) return { ok: false, text: 'That spot is outside the map.' };
    const g = await grundLaden();
    if (!g?.teams.some((t) => t.schluessel === schluessel)) return { ok: false, text: 'Unknown team.' };
    await aendereJson<Stand>(DATEI, LEER, (s) => {
      s.verschoben ??= {};
      s.verschoben[schluessel] = { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
      s.geaendert = Date.now();
    });
    return { ok: true, text: 'Team moved (preview)' };
  }
  if (was === 'zuruecksetzen') {
    const schluessel = k.schluessel ? String(k.schluessel) : null;
    await aendereJson<Stand>(DATEI, LEER, (s) => {
      if (schluessel) delete s.verschoben?.[schluessel];
      else { s.verschoben = {}; s.gesperrt = false; }
      s.geaendert = Date.now();
    });
    return { ok: true, text: schluessel ? 'Team back on its landing spot' : 'Preview reset: every team on its landing spot, map unlocked' };
  }
  return { ok: false, text: 'Unknown action.' };
}
