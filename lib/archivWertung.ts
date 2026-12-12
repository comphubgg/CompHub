import { speicher } from './ablage';
import { epicNamen } from './epicNamenVorrat';
import { abgesagtFuer } from './abgesagt';
import type { CupEintrag } from './epicCups';

type Team = { platz: number; punkte: number; teamElims: number; matches: number; spieler: string[] };
type Tag = { eventId: string; windowId: string; geholt: string; teams: Team[] };

// Bekannte Fenster auch bei Ausfall des Manifests lesen. Neue Fenster nur aus der eigenen Epic-Ablage.
// Keine neue Anmeldung, kein Schreiben, kein Rueckfluss in die Archiv-Sammler.
const fenster = /^S44_(?:PerformanceEvaluation_Event1Round[12]_(?:EU|NAE)|(?:RankedCupReloadDuos(?:_ZB)?_Event1|ReloadDuosCashCup_Event1Round1)_OCE|(?:RankedCupSolo(?:_ZB)?_Event1|TriosCashCup_Event1Round1)_(?:EU|NAE|NAW|ASIA|BR|ME|OCE))$/;

export async function archivWertung(event: string, windowId: string) {
  const saison = /^(S[1-9]\d{1,2})_[A-Za-z0-9_-]{1,150}$/.exec(windowId)?.[1];
  if (!saison || Number(saison.slice(1)) < 44 || !event.startsWith('epicgames_')) return null;
  const ordner = `epic-spieltage/${saison}`;
  try {
    if (!fenster.test(windowId) && !(await speicher.liste(ordner)).includes(`${windowId}.json`)) return null;
    const datei = await speicher.lies(`${ordner}/${windowId}.json`);
    if (!datei) return null;
    const d: Tag = JSON.parse(datei.toString('utf8'));
    if (d.eventId !== event || d.windowId !== windowId || !Number.isFinite(Date.parse(d.geholt))
      || !Array.isArray(d.teams) || !d.teams.length || d.teams.length > 10000
      || new Set(d.teams.map(t => t.platz)).size !== d.teams.length
      || !d.teams.every(t => Number.isInteger(t.platz) && t.platz > 0 && Number.isFinite(t.punkte)
        && Number.isInteger(t.teamElims) && t.teamElims >= 0 && Number.isInteger(t.matches) && t.matches >= 0
        && t.spieler.length && t.spieler.every(x => /^[a-f0-9]{32}$/i.test(x)))) return null;
    if ((await abgesagtFuer(windowId)).size) return null; // Ohne Einzelmatches keine Korrektur moeglich.
    const namen = await epicNamen();
    // Nicht erhobene Messwerte bleiben unbekannt (JSON null). Keine erfundenen Siege oder K/D.
    const unbekannt = Number.NaN;
    const entries = d.teams.sort((a,b) => a.platz - b.platz).map(t => ({
      archiv: true, rank: t.platz, points: t.punkte, games: t.matches, elims: t.teamElims,
      avgPoints: t.matches ? t.punkte / t.matches : unbekannt,
      avgElims: t.matches ? t.teamElims / t.matches : unbekannt,
      players: t.spieler.map(id => ({ id, name: namen[id] || id.slice(0,8) + '…' })),
      matches: [], teamId: null, bestPlace: null, wins: unbekannt, avgPlace: unbekannt,
      damage: unbekannt, damageTaken: unbekannt, headshots: unbekannt, timeAlive: unbekannt,
      damageSquad: unbekannt, matsGefarmt: unbekannt, matsVerbaut: unbekannt, strecke: unbekannt,
      kisten: unbekannt, heilung: unbekannt, schild: unbekannt, avgTimeAlive: unbekannt, kd: unbekannt,
    } satisfies CupEintrag & { archiv: true }));
    return { eventId: event, windowId, entries, updated: d.geholt, totalPages: 1, archiv: true };
  } catch { return null; }
}
