/*
 * Dieselbe Bestenliste unter mehreren Fenstern - erkennen und nicht ablegen (30.11.2026).
 *
 * Am 11.10.2026 zwischen 01:56 und 02:01 UTC bekam der stuendliche Lauf von /api/cup-leaderboard fuer 370 verschiedene Fenster nur fuenf
 * verschiedene Listen zurueck (S30, S31, S33, S42: Icon Cups, Ranked Cups, FNCS-Solo-Qualifier, Reload Cash Cups, Performance Cups ...), und
 * epic-spieltage-holen.mjs und epic-fenster-suchen.mjs legten jede davon als Bestenliste ihres Fensters ab. So stand unter den drei Finals des
 * S42 PlayStation NickEh30 Icon Cup (NAC, ASIA, ZB ASIA - je hundert Spieler, sechs Spiele) dieselbe Liste mit 10.000 Spielern und bis zu zehn
 * Spielen; Epics Auszahlungstabelle (je Sieg 100 Punkte) zahlte darauf jedem mit 100 Punkten - 28,8 Millionen Dollar "Most earnings", die
 * nie gezahlt wurden. Wer welche Liste wirklich gehoert, ist im Nachhinein nicht zu erkennen.
 *
 * Zwei verschiedene Fenster haben nie dieselbe Liste - gleiche Konten auf gleichen Plaetzen mit gleichen Punkten. Deshalb:
 *   - abdruck(teams): der Fingerabdruck einer Liste (Platz, Punkte, Konten aller Teams);
 *   - doppelWache(): merkt sich je Lauf, welches Fenster welchen Abdruck hatte - kommt derselbe fuer ein anderes Fenster, wird keines von
 *     beiden abgelegt (die Holer: epic-spieltage-holen, epic-fenster-holen, epic-fenster-suchen, platzierungen-holen).
 * Die Rechnung des Preisgelds laesst solche Fenster ausserdem aus (lib/szeneStats geldRechnen, kopierteFenster).
 */
import { createHash } from 'node:crypto';

/** Der Fingerabdruck einer Bestenliste - leer fuer eine leere Liste (die ist nie "doppelt"). */
export function abdruck(teams) {
  if (!Array.isArray(teams) || !teams.length) return '';
  const h = createHash('sha1');
  for (const t of teams) h.update(`${t.platz}|${t.punkte}|${(t.spieler ?? []).join(',')};`);
  return `${teams.length}:${h.digest('hex')}`;
}

/**
 * Eine Wache fuer einen Lauf: pruefe(fenster, teams) gibt das andere Fenster zurueck, das schon dieselbe Liste hatte - sonst null.
 * vorher(abdruck -> fenster) kann schon abgelegte Listen mitgeben (eine Map), dann zaehlen auch die.
 */
export function doppelWache(vorher = new Map()) {
  const gesehen = new Map(vorher);
  return {
    pruefe(fenster, teams) {
      const a = abdruck(teams);
      if (!a) return null;
      const anderes = gesehen.get(a);
      if (anderes && anderes !== fenster) return anderes;
      gesehen.set(a, fenster);
      return null;
    },
  };
}

/**
 * Ist dieses Fenster nach seiner Kennung bestimmt kein Finale?
 *
 * "Round1" ist die erste Runde - das Finale ist die letzte (bei Performance- und Victory-Cups Round2). Der Name sagt dort nicht immer die
 * Wahrheit: das Verzeichnis der eigenen Spieltage nannte S41_PerformanceEvaluationReload_Event1Round1_EU "S41_..._Event1Round2_EU - Event 1 ·
 * Runde 2 · Finale - Event 1 · Runde 1" (der Titel kam vom Fenster der zweiten Runde), und lib/preisgeld zahlte darauf die Regel "nur Finale,
 * 400 $ je 100 Punkte" auf die Punkte der ersten Runde - 2.338 Konten bis Platz 1.169 von 1.282, 1,94 Millionen Dollar (S34 dasselbe: 460.000).
 */
export function keinFinaleNachKennung(windowId) {
  return /Round1(?!\d)/i.test(windowId ?? '');
}
