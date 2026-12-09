'use client';

/*
 * "Solo Stats" und "Team Stats" eines Cups wie bei Osirion: oben ein Konto-Auswahlfeld (das eigene, verifizierte Epic-Konto - oder die
 * Karte "Verify with Epic Games") und eine Spielersuche; darunter die Werte des gewaehlten Spielers. Bei einem Team-Cup stehen die
 * Mitspieler nebeneinander (Duo: zwei Spalten, Trio: drei, Squad: vier - auf dem Handy bricht der Squad auf zwei mal zwei um), die eigene Spalte umrahmt, mit Pfeilen: wer bei einem Wert vorn liegt und wer
 * hinten. Bei einem Solo-Cup steht eine Spalte da, dazu rechts je Wert eine Kurve ueber die Matches.
 *
 * Der Betreiber (13.10.2026): "genau eins zu eins, nur mit meinen Farben ... bei Teams nebeneinander ... zu jedem einzelnen Stat eine
 * Zahl". Woher die Werte kommen (app/api/spieler-detail): Epics Bestenliste fuer jeden Cup (Platz, Punkte, je Match Platz, Eliminierungen,
 * Ueberlebenszeit - je Team), die Szene-Quelle fuer die Spieltage, die sie fuehrt, und die ausgewerteten Replays (je Spieler Eliminierungen,
 * Tode, Schaden, Treffer). Was eine Quelle nicht kennt, steht mit einem Strich da und einem Hinweis - es wird nichts erfunden.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import T from '@/app/components/T';
import { useT, useSprache } from '@/app/components/SprachProvider';
import LadeSchirm from '@/app/components/LadeSchirm';
import EpicMeldung from '@/app/components/EpicMeldung';
import TeamFlagge from '@/components/TeamFlagge';
import { useZugang } from '@/app/lib/zugang';

interface Match {
  sessionId?: string;
  placement?: number; elims?: number; timeAlive?: number; wins?: number;
  damage?: number; damageTaken?: number; headshots?: number; heilung?: number; schild?: number; strecke?: number;
  holzErhalten?: number; steinErhalten?: number; metallErhalten?: number;
  punktePlatz?: number; punkteElim?: number;
}
interface Eintrag {
  players?: unknown[];
  rank: number; points: number; elims: number; games: number; wins: number; kd: number; timeAlive: number;
  damage: number; damageTaken: number; headshots: number; matsGefarmt: number; strecke: number;
  punktePlatz?: number; punkteElims?: number; matches: Match[];
}
interface Replay { farmHolz?: number; farmStein?: number; farmMetall?: number; samHolz?: number; samStein?: number; samMetall?: number; killsNachAus?: number; jeSpiel?: Array<Array<string | number | null>>; schussEcht?: number; editOk?: number; schildHeilEcht?: number; schildWegEcht?: number; sturmSchaden?: number; busDank?: number; lebenWeg?: number; schadenAlle?: number; schadenBoden?: number; selbstHolz?: number; selbstStein?: number; selbstMetall?: number; editZahl?: number; editSek?: number; heilHp?: number; schildWeg?: number; schuss?: number; axt?: number; bauHolz?: number; bauStein?: number; bauMetall?: number; clutch?: number; lebenSek?: number; streckeM?: number; kills: number | null; knocks: number | null; tode: number | null; spiele: number | null; damage?: number; damageTaken?: number; hits?: number; headshots?: number; sturmSek?: number; wiederbelebt?: number; rebootet?: number }
interface Mitglied { id: string; name: string; land: string | null; ich: boolean; szene: Record<string, number> | null; replay: Replay | null }
interface Antwort {
  ok: boolean; error?: string; id: string; name: string; dabei: boolean; ausserhalbListe?: boolean; frischerStand?: boolean; epicStumm?: boolean;
  rank: number | null; gesamt: number; top: number | null; eintrag: Eintrag | null;
  mitglieder: Mitglied[]; aktualisiert: string | null; szeneStand: string | null; szeneMatches: number;
  replayTeil?: { matches?: number; vonMindestens?: number } | null;
  /** Die Spalten der Zeilen je Match (lib/jeSpiel.mjs). */
  jeSpalten?: string[];
  eigeneAuswertung?: { gelesen: number; sitzungen: number; gerechnet: string; grund: string | null; fassung?: number } | null;
}
interface Treffer { id: string; name: string; rank: number; points: number; team: string[] }

const num = (v: number, ort = 'en-GB') => Math.round(v).toLocaleString(ort);
const dez = (v: number, ort: string, n: number) => v.toLocaleString(ort, { minimumFractionDigits: n, maximumFractionDigits: n });
function dauer(s: number): string {
  const st = Math.floor(s / 3600); const mi = Math.floor((s % 3600) / 60);
  return st ? `${st}h ${mi}m` : `${mi}m ${Math.round(s % 60)}s`;
}

type Wert = number | null;
interface Ctx { e: Eintrag | null; solo: boolean; mitglieder: Mitglied[]; echtSolo: boolean; fenster?: string }
interface Zeile {
  titel: string;
  wert: (m: Mitglied, c: Ctx) => Wert;
  zeige: (v: number, ort: string) => string;
  /** Der Wert je Spiel fuer die Kurve - nur dort, wo Epic ihn je Spiel liefert (und nur bei Solo-Cups, sonst gilt er dem Team). */
  je?: (m: Match) => number | undefined;
  /** Rot statt blau: Schaden, den man genommen hat, Sturm. */
  rot?: boolean;
  /** Bei diesem Wert ist weniger besser (Pfeil und Farbe drehen sich). */
  weniger?: boolean;
  /** Nur zeigen, wenn jemand mehr als null hat (Betreiber, 7.11.2026: Clutch "wenn da was steht", sonst nicht). */
  nurMitWert?: boolean;
}
const pos = (v: number | undefined | null) => (typeof v === 'number' && v > 0 ? v : null);
const sz = (m: Mitglied, k: string): Wert => (m.szene && typeof m.szene[k] === 'number' ? m.szene[k] : null);

// Im Solo Epics Elims aus der Bestenliste - exakt und aktuell; die Replays hinken waehrend des Cups hinterher (8.11.2026: Chap 14 Elims, aus den Replays 3).
const kills = (m: Mitglied, c: Ctx): Wert => (c.solo && c.e && typeof c.e.elims === 'number' ? c.e.elims : null) ?? sz(m, 'eliminations') ?? (m.replay?.kills ?? null);
const dmg = (m: Mitglied, c: Ctx): Wert => sz(m, 'damageDealt') ?? (m.replay?.damage ?? null) ?? (c.solo ? pos(c.e?.damage) : null);
const dmgT = (m: Mitglied, c: Ctx): Wert => sz(m, 'damageTakenFromPlayers') ?? (m.replay?.damageTaken ?? null) ?? (c.solo ? pos(c.e?.damageTaken) : null);
const treffer = (m: Mitglied): Wert => sz(m, 'hitsToPlayers') ?? (m.replay?.hits ?? null);
/*
 * Wiederbelebungen (14.10.2026): "Got Revived" zaehlt, wie oft der Spieler vom Boden wieder aufstand, "Got Rebooted", wie oft er nach dem Tod zurueckkam -
 * beides aus dem Kill-Feed der Replays (Ursache 50). Die Szene-Quelle fuehrt nur die Summe (rebootsAndRevives); die Replay-Zaehlung liegt an vier
 * Finals bei 99 von 100 Spielern genau darauf. "Players Revived" und "Players Rebooted" sind die Zahlen des Mitspielers - nur im Duo eindeutig
 * (ab drei Spielern sagt das Replay nicht, wer geholfen hat). In einem Solo-Cup gibt es keinen Mitspieler: alles null.
 */
const wiederbelebt = (m: Mitglied): Wert => m.replay?.wiederbelebt ?? null;
const reboots = (m: Mitglied): Wert => m.replay?.rebootet ?? null;
const vomMitspieler = (m: Mitglied, c: Ctx, wert: (x: Mitglied) => Wert): Wert => {
  if (c.echtSolo) return 0;
  if (c.mitglieder.length !== 2) return null;
  const anderer = c.mitglieder.find((x) => x.id !== m.id);
  return anderer ? wert(anderer) : null;
};
const kopf = (m: Mitglied, c: Ctx): Wert => sz(m, 'headshots') ?? (m.replay?.headshots ?? null) ?? (c.solo ? pos(c.e?.headshots) : null);

/*
 * Die Werte, die es bei jedem Spieler gibt (Betreiber, 19.10.2026: "nur die wichtigsten Stats - Points, Matches, Wins, Average Time Alive, Average Placement,
 * Average Points, Eliminations, Average Eliminations und K/D; Schaden nur, wo er stimmt - und fuer jeden Spieler dieselben, keine Zeilen mit Strichen").
 * Alle aus Epics Bestenliste, deshalb bei jedem Platz da. Kopftreffer, Material, Heilung, Genauigkeit und Bauen fehlen bewusst: keine Quelle fuehrt sie fuer
 * jeden Spieler verlaesslich.
 */
// Im Team nie Epics Team-Zahl als Wert eines Spielers (Betreiber, 28.10.2026: "Teamstats, die bei beiden gleich sind, musst du nicht zeigen"); kills()
// faellt nur im Solo auf die Bestenliste zurueck.
const elimsVon = (m: Mitglied, c: Ctx): Wert => kills(m, c);
/*
 * Die Reihenfolge wie bei Osirion (Betreiber, 7.11.2026: "ganz genau die gleichen" - und Points, Matches, Wins "muss legit nicht stehen", die stehen oben im Kopf).
 * Was hier steht, kommt zuerst, in dieser Reihenfolge; was Osirion nicht hat, haengt unten dran ("klatscht einfach unten dran").
 */
const REIHE = ['Eliminations', 'Damage To Players', 'Damage From Players', 'Damage Ratio', 'K/D Ratio', 'Health Healed', 'Shield Healed',
  'Player Accuracy', 'Headshots', 'Edit Accuracy', 'Avg Edit Time', 'Mats Farmed', 'Time Alive', 'Assists', 'Overshield Healed', 'Hits To Players', 'Shots',
  'Overall Accuracy', 'Weakpoint Accuracy', 'Players Revived', 'Got Revived', 'Players Rebooted', 'Got Rebooted', 'Wood Farmed', 'Stone Farmed', 'Metal Farmed',
  'Mats Collected', 'Wood Collected', 'Stone Collected', 'Metal Collected', 'Time in Storm', 'Storm Damage Taken', 'Surge Hits', 'Distance Traveled',
  'Deaths', 'Player Eliminations (After Out)', 'Damage Done', 'Damage To Knocked Players', 'Health Taken', 'Shield Taken', 'Own Builds Placed', 'Wood Builds Placed',
  'Stone Builds Placed', 'Metal Builds Placed', 'Builds Edited', 'Edit Attempts', 'Time spent Editing', 'Thanked Bus Driver'];
/** Nur im Kopf, nicht in der Tabelle (Solo). Im Team stehen sie im Team-Kasten. */
const NUR_KOPF = new Set(['Points', 'Matches', 'Wins']);
const rang = (titel: string) => { const i = REIHE.indexOf(titel); return i < 0 ? REIHE.length : i; };

const KERN: Zeile[] = [
  { titel: 'Points', wert: (_m, c) => (c.e ? c.e.points : null), zeige: num, je: (m) => (m.punktePlatz === undefined && m.punkteElim === undefined ? undefined : (m.punktePlatz ?? 0) + (m.punkteElim ?? 0)) },
  { titel: 'Matches', wert: (_m, c) => (c.e ? c.e.games : null), zeige: num },
  { titel: 'Wins', wert: (_m, c) => (c.e ? c.e.wins : null), zeige: num, je: (m) => m.wins },
  { titel: 'Avg Time Alive', wert: (_m, c) => (c.e && c.e.games && c.e.timeAlive ? c.e.timeAlive / c.e.games : null), zeige: (v) => dauer(v), je: (m) => m.timeAlive },
  { titel: 'Avg Placement', wert: (_m, c) => {
    const p = (c.e?.matches ?? []).map((x) => x.placement).filter((v): v is number => typeof v === 'number' && v > 0);
    return p.length ? p.reduce((s, v) => s + v, 0) / p.length : null;
  }, zeige: (v, ort) => dez(v, ort, 2), je: (m) => m.placement, weniger: true },
  { titel: 'Avg Points', wert: (_m, c) => (c.e && c.e.games ? c.e.points / c.e.games : null), zeige: (v, ort) => dez(v, ort, 1) },
  { titel: 'Eliminations', wert: elimsVon, zeige: num, je: (m) => m.elims },
  // Wie Epic und Osirion: Tode sind die Spiele ohne Sieg (Performance-Finale: Darm 14 Elims, 2 Niederlagen, K/D 7). Wer im Spiel stirbt und vom Team zurueckgeholt wird, zaehlt nicht.
  // Wie Osirion: Elims durch die eigenen Tode (Performance-Finale 14/2, 12/3, 5/2). Ohne volles Auslesen bleibt nur Epics Zahl der Spiele ohne Sieg.
  { titel: 'K/D Ratio', wert: (m, c) => {
    const k = elimsVon(m, c);
    if (k === null) return null;
    if (m.replay?.killsNachAus !== undefined) return k / Math.max(1, m.replay.tode ?? 0);
    // Im Reload stirbt man oft mehrmals je Spiel: die Spiele ohne Sieg waren als Tode viel zu wenig (Betreiber, 8.11.2026: 5,40 statt Osirions 2,25).
    if (c.e && c.e.games && /reload/i.test(c.fenster ?? '')) return null;
    return c.e && c.e.games ? k / Math.max(1, c.e.games - c.e.wins) : null;
  }, zeige: (v, ort) => dez(v, ort, 2) },
];

/** Dazu nur, was fuer alle Spieler der Ansicht vorliegt - sonst stuenden bei dem einen Zeilen, die dem anderen fehlen. */
const ZUSATZ: Zeile[] = [
  // Betreiber, 7.11.2026: "3 Statistics von 30 ... das ist peinlich". Alles, was die Replays je Spieler hergeben, steht hier.
  { titel: 'Knocks', wert: (m) => m.replay?.knocks ?? null, zeige: num },
  { titel: 'Player Eliminations (After Out)', wert: (m) => m.replay?.killsNachAus ?? null, zeige: num, nurMitWert: true },
  { titel: 'Deaths', wert: (m) => m.replay?.tode ?? null, zeige: num, rot: true, weniger: true },
  { titel: 'Damage To Players', wert: dmg, zeige: num, je: (m) => m.damage },
  { titel: 'Damage per Match', wert: (m, c) => { const a = dmg(m, c); return a !== null && c.e?.games ? a / c.e.games : null; }, zeige: num },
  { titel: 'Damage From Players', wert: dmgT, zeige: num, je: (m) => m.damageTaken, rot: true, weniger: true },
  { titel: 'Damage Ratio', wert: (m, c) => { const a = dmg(m, c); const b = dmgT(m, c); return a !== null && b ? a / b : null; }, zeige: (v, ort) => dez(v, ort, 2) },
  { titel: 'Damage Done', wert: (m) => (m.replay?.schadenAlle === undefined ? null : Math.round(m.replay.schadenAlle)), zeige: num },
  { titel: 'Damage To Knocked Players', wert: (m) => (m.replay?.schadenBoden === undefined ? null : Math.round(m.replay.schadenBoden)), zeige: num },
  { titel: 'Health Taken', wert: (m) => (m.replay?.lebenWeg === undefined ? null : Math.round(m.replay.lebenWeg)), zeige: num, rot: true, weniger: true },
  { titel: 'Shield Taken', wert: (m) => m.replay?.schildWegEcht ?? m.replay?.schildWeg ?? null, zeige: num, rot: true, weniger: true },
  { titel: 'Storm Damage Taken', wert: (m) => (m.replay?.sturmSchaden === undefined ? null : Math.round(m.replay.sturmSchaden)), zeige: num, rot: true, weniger: true },
  { titel: 'Thanked Bus Driver', wert: (m) => m.replay?.busDank ?? null, zeige: num },
  { titel: 'Hits To Players', wert: treffer, zeige: num },
  // Geschaetzt aus dem Strom, die Seite sagt das dazu.
  { titel: 'Health Healed', wert: (m) => m.replay?.heilHp ?? null, zeige: num },
  { titel: 'Shield Healed', wert: (m) => m.replay?.schildHeilEcht ?? m.replay?.schildWeg ?? null, zeige: num },
  // Schuesse sind die gemessene Munition aus dem Magazin, ohne Korrekturfaktor (Betreiber, 7.11.2026: nichts an fremde Zahlen anpassen).
  { titel: 'Player Accuracy', wert: (m) => { const s = m.replay?.schussEcht; const h = treffer(m); return s && h !== null ? (h / s) * 100 : null; }, zeige: (v, ort) => `${dez(v, ort, 2)} %` },
  { titel: 'Shots', wert: (m) => m.replay?.schussEcht ?? null, zeige: num },
  // Ohne einen Edit (Zero Build) 0 wie bei Osirion, statt die Zeile wegzulassen.
  { titel: 'Edit Accuracy', wert: (m) => (m.replay?.editZahl === 0 ? 0 : m.replay?.editZahl && m.replay.editOk !== undefined ? Math.min(100, (m.replay.editOk / m.replay.editZahl) * 100) : null), zeige: (v, ort) => `${dez(v, ort, 2)} %` },
  // Wie Osirion: Gesamtzeit durch gelungene Edits.
  { titel: 'Avg Edit Time', wert: (m) => { if (m.replay?.editZahl === 0) return 0; const n = m.replay?.editOk || m.replay?.editZahl; return n ? (m.replay?.editSek ?? 0) / n : null; }, zeige: (v, ort) => `${dez(v, ort, 1)} s`, weniger: true },
  { titel: 'Mats Farmed', wert: (m) => (m.replay?.farmHolz === undefined ? null : (m.replay.farmHolz ?? 0) + (m.replay.farmStein ?? 0) + (m.replay.farmMetall ?? 0)), zeige: num },
  { titel: 'Wood Farmed', wert: (m) => m.replay?.farmHolz ?? null, zeige: num },
  { titel: 'Stone Farmed', wert: (m) => m.replay?.farmStein ?? null, zeige: num },
  { titel: 'Metal Farmed', wert: (m) => m.replay?.farmMetall ?? null, zeige: num },
  { titel: 'Mats Collected', wert: (m) => (m.replay?.samHolz === undefined ? null : (m.replay.samHolz ?? 0) + (m.replay.samStein ?? 0) + (m.replay.samMetall ?? 0)), zeige: num },
  { titel: 'Wood Collected', wert: (m) => m.replay?.samHolz ?? null, zeige: num },
  { titel: 'Stone Collected', wert: (m) => m.replay?.samStein ?? null, zeige: num },
  { titel: 'Metal Collected', wert: (m) => m.replay?.samMetall ?? null, zeige: num },
  { titel: 'Own Builds Placed', wert: (m) => (m.replay?.selbstHolz === undefined ? null : (m.replay.selbstHolz ?? 0) + (m.replay.selbstStein ?? 0) + (m.replay.selbstMetall ?? 0)), zeige: num },
  { titel: 'Wood Builds Placed', wert: (m) => m.replay?.selbstHolz ?? null, zeige: num },
  { titel: 'Stone Builds Placed', wert: (m) => m.replay?.selbstStein ?? null, zeige: num },
  { titel: 'Metal Builds Placed', wert: (m) => m.replay?.selbstMetall ?? null, zeige: num },
  // Osirion zaehlt nur gelungene Edits (8.11.2026, elf Trio-Matches: 151/151, 94/94, 86/86 ...); die Versuche stehen darunter.
  { titel: 'Builds Edited', wert: (m) => m.replay?.editOk ?? m.replay?.editZahl ?? null, zeige: num },
  { titel: 'Edit Attempts', wert: (m) => m.replay?.editZahl ?? null, zeige: num },
  { titel: 'Time spent Editing', wert: (m) => (typeof m.replay?.editZahl === 'number' ? (m.replay.editZahl ? m.replay.editSek ?? 0 : 0) : null), zeige: (v) => dauer(v) },
  { titel: 'Pickaxe Hits', wert: (m) => m.replay?.axt ?? null, zeige: num },
  { titel: 'Headshots', wert: kopf, zeige: num },
  { titel: 'Headshot Rate', wert: (m, c) => { const a = kopf(m, c); const b = treffer(m); return a !== null && b ? (a / b) * 100 : null; }, zeige: (v, ort) => `${dez(v, ort, 1)} %` },
  { titel: 'Solo Clutch Points', wert: (m) => m.replay?.clutch ?? null, zeige: num, nurMitWert: true },
  // Solo: Epics Zeit (Reload: wer stirbt und zurueckkommt, lebt weiter - der Kill-Feed sah nur das erste Leben; Focus, FNCS Solo Reload: 2h 35m wie Osirion statt 1h 33m).
  // Auch im Team Epics Zeit aus der Bestenliste - so zeigt es Osirion (Betreiber, 8.11.2026, ME-Cup: 1h 23m = 7 Matches x 11:46; selbst gezaehlt standen 44 Minuten da,
  // weil jede Wartezeit nach einem Tod im Reload abgezogen wurde).
  { titel: 'Time Alive', wert: (m, c) => (c.e?.timeAlive ? c.e.timeAlive : m.replay?.lebenSek ?? null), zeige: (v) => dauer(v), je: (m) => m.timeAlive },
  { titel: 'Distance Traveled', wert: (m) => m.replay?.streckeM ?? null, zeige: (v, ort) => `${dez(v / 1000, ort, 1)} km` },
  { titel: 'Time in Storm', wert: (m) => sz(m, 'timeInStorm') ?? (m.replay?.sturmSek ?? null), zeige: (v) => dauer(v), rot: true, weniger: true },
  { titel: 'Builds Placed', wert: (m) => (m.replay?.bauHolz === undefined ? null : (m.replay.bauHolz ?? 0) + (m.replay.bauStein ?? 0) + (m.replay.bauMetall ?? 0)), zeige: num },
  { titel: 'Wood Placed', wert: (m) => m.replay?.bauHolz ?? null, zeige: num },
  { titel: 'Stone Placed', wert: (m) => m.replay?.bauStein ?? null, zeige: num },
  { titel: 'Metal Placed', wert: (m) => m.replay?.bauMetall ?? null, zeige: num },
  { titel: 'Players Revived', wert: (m, c) => vomMitspieler(m, c, wiederbelebt), zeige: num },
  { titel: 'Got Revived', wert: (m, c) => (c.echtSolo ? 0 : wiederbelebt(m)), zeige: num },
  { titel: 'Players Rebooted', wert: (m, c) => vomMitspieler(m, c, reboots), zeige: num },
  { titel: 'Got Rebooted', wert: (m, c) => (c.echtSolo ? 0 : reboots(m)), zeige: num },
];

/** Werte, die Epic je Team fuehrt: bei einem Team in jeder Spalte gleich - dort stehen sie einmal im Team-Kasten, mit Verlauf je Spiel. */
const TEAM_TITEL = new Set(['Points', 'Matches', 'Wins', 'Avg Time Alive', 'Avg Placement', 'Avg Points', 'Builds Placed', 'Wood Placed', 'Stone Placed', 'Metal Placed']);

/** Placement- und Eliminationspunkte ueber die Spiele, aufsummiert - gefuellte Flaechen wie bei Osirion, die Beschriftung am Ende der Linie. */
function PunkteKurve({ platz, elim }: { platz: Array<number | null>; elim: Array<number | null> }) {
  const t = useT();
  const n = platz.length;
  const max = Math.max(1, ...platz.map((v) => v ?? 0), ...elim.map((v) => v ?? 0));
  const x = (i: number) => (n > 1 ? (i / (n - 1)) * 300 : 0);
  const y = (v: number) => 70 - (v / max) * 62;
  // Fehlt ein Match, bleibt die Linie dort offen (eine Luecke statt eines Einbruchs auf 0): jeder zusammenhaengende Abschnitt ist ein eigener Weg.
  const abschnitte = (w: Array<number | null>) => {
    const out: Array<Array<[number, number]>> = []; let akt: Array<[number, number]> = [];
    w.forEach((v, i) => { if (v === null) { if (akt.length) out.push(akt); akt = []; } else akt.push([x(i), y(v)]); });
    if (akt.length) out.push(akt);
    return out;
  };
  const linie = (w: Array<number | null>) => abschnitte(w).map((a) => (a.length === 1 ? `M${a[0][0]},${a[0][1]} h0.01` : a.map(([px, py], i) => `${i ? 'L' : 'M'}${px},${py}`).join(' '))).join(' ');
  const flaeche = (w: Array<number | null>) => abschnitte(w).filter((a) => a.length > 1).map((a) => `${a.map(([px, py], i) => `${i ? 'L' : 'M'}${px},${py}`).join(' ')} L${a[a.length - 1][0]},70 L${a[0][0]},70 Z`).join(' ');
  const letzter = (w: Array<number | null>) => { for (let i = w.length - 1; i >= 0; i -= 1) { const v = w[i]; if (v !== null) return v; } return 0; };
  const oben = (w: Array<number | null>) => `${Math.max(0, (y(letzter(w)) / 72) * 100 - 14)}%`;
  return (
    <div className="relative">
      <svg viewBox="0 0 300 72" preserveAspectRatio="none" className="h-32 w-full">
        <path d={flaeche(platz)} fill="#a1a1aa" fillOpacity={0.14} />
        <path d={linie(platz)} fill="none" stroke="#d4d4d8" strokeWidth={1.6} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        <path d={flaeche(elim)} fill="#38bdf8" fillOpacity={0.2} />
        <path d={linie(elim)} fill="none" stroke="#38bdf8" strokeWidth={1.8} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        <line x1="0" x2="300" y1="70" y2="70" stroke="#52525b" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="absolute right-1 text-[10px] font-semibold text-slate-300" style={{ top: oben(platz) }}>Placement</span>
      <span className="absolute right-1 text-[10px] font-semibold text-sky-300" style={{ top: oben(elim) }}>Elimination</span>
    </div>
  );
}

/*
 * Die Kurve je Stat aus den Werten je Match (lib/jeSpiel.mjs). w(Spalte) ist der Wert dieser Spalte im Match.
 */
type JeW = (name: string) => number | undefined;
const teile = (a: number | undefined, b: number | undefined, mal = 1) => (a === undefined || !b ? undefined : (a / b) * mal);
const summe = (...x: Array<number | undefined>) => (x.every((v) => v === undefined) ? undefined : x.reduce<number>((s, v) => s + (v ?? 0), 0));
const JE_KURVE: Record<string, (w: JeW) => number | undefined> = {
  Eliminations: (w) => w('killsEcht'),
  'Damage To Players': (w) => w('dmg'),
  'Damage From Players': (w) => w('erlitten'),
  'Damage Ratio': (w) => teile(w('dmg'), w('erlitten')),
  'K/D Ratio': (w) => (w('killsEcht') === undefined || w('todeEcht') === undefined ? undefined : (w('killsEcht') ?? 0) / Math.max(1, w('todeEcht') ?? 0)),
  Deaths: (w) => w('todeEcht'),
  'Player Eliminations (After Out)': (w) => w('killsNachAus'),
  'Health Healed': (w) => w('heilHp'),
  'Shield Healed': (w) => w('schildHeilEcht'),
  'Player Accuracy': (w) => teile(w('treffer'), w('schussEcht'), 100),
  Headshots: (w) => w('krit'),
  'Headshot Rate': (w) => teile(w('krit'), w('treffer'), 100),
  'Edit Accuracy': (w) => teile(w('editOk'), w('editZahl'), 100),
  'Avg Edit Time': (w) => teile(w('editSek'), w('editOk')),
  'Mats Farmed': (w) => summe(w('farmHolz'), w('farmStein'), w('farmMetall')) ?? w('matsAlt'),
  'Wood Farmed': (w) => w('farmHolz'), 'Stone Farmed': (w) => w('farmStein'), 'Metal Farmed': (w) => w('farmMetall'),
  'Mats Collected': (w) => summe(w('samHolz'), w('samStein'), w('samMetall')),
  'Wood Collected': (w) => w('samHolz'), 'Stone Collected': (w) => w('samStein'), 'Metal Collected': (w) => w('samMetall'),
  'Time Alive': (w) => w('leben'),
  'Hits To Players': (w) => w('treffer'),
  Shots: (w) => w('schussEcht'),
  'Got Revived': (w) => w('wiederbelebt'),
  'Got Rebooted': (w) => w('rebootet'),
  'Time in Storm': (w) => w('sturm'),
  'Storm Damage Taken': (w) => w('sturmSchaden'),
  'Distance Traveled': (w) => w('strecke'),
  'Damage Done': (w) => w('dmgAlle'),
  'Damage To Knocked Players': (w) => (w('dmgAlle') === undefined || w('dmg') === undefined ? undefined : Math.max(0, (w('dmgAlle') ?? 0) - (w('dmg') ?? 0))),
  'Health Taken': (w) => w('lebenWeg'),
  'Shield Taken': (w) => w('schildWegEcht'),
  'Own Builds Placed': (w) => summe(w('selbstHolz'), w('selbstStein'), w('selbstMetall')),
  'Wood Builds Placed': (w) => w('selbstHolz'), 'Stone Builds Placed': (w) => w('selbstStein'), 'Metal Builds Placed': (w) => w('selbstMetall'),
  'Builds Edited': (w) => w('editOk') ?? w('editZahl'),
  'Edit Attempts': (w) => w('editZahl'),
  'Time spent Editing': (w) => w('editSek'),
  'Pickaxe Hits': (w) => w('axt'),
  'Thanked Bus Driver': (w) => w('busDank'),
};

/** Wie viele Zeilen zuerst zu sehen sind - der Rest steht hinter "More" (wie bei Osirion). */
const ZUERST = 13;

/** Eine Kurve ueber die Spiele - gefuellte Flaeche wie bei Osirion; ohne Werte nur die Grundlinie. */
function Welle({ werte, rot, kumuliert }: { werte: Array<number | undefined>; rot?: boolean; kumuliert: boolean }) {
  const farbe = rot ? '#f87171' : '#38bdf8';
  if (werte.length < 2 || werte.every((v) => !v)) return <svg viewBox="0 0 300 26" preserveAspectRatio="none" className="h-[26px] w-full"><line x1="0" x2="300" y1="25" y2="25" stroke="#3f3f46" strokeWidth="1" /></svg>;
  // Ein fehlender Wert bleibt null: dort reisst die Linie ab. Kumuliert zaehlt die laufende Summe nur die bekannten Werte; der Punkt des fehlenden Matches bleibt leer.
  let reihe: Array<number | null> = werte.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : null));
  if (kumuliert) { let a = 0; reihe = reihe.map((v) => (v === null ? null : (a += v))); }
  const bekannt = reihe.filter((v): v is number => v !== null);
  const max = Math.max(...bekannt, 1); const min = kumuliert ? 0 : Math.min(...bekannt, 0);
  const x = (i: number) => (i / (reihe.length - 1)) * 300;
  const y = (v: number) => 24 - ((v - min) / Math.max(1e-9, max - min)) * 22;
  const abschnitte: Array<Array<[number, number]>> = []; let akt: Array<[number, number]> = [];
  reihe.forEach((v, i) => { if (v === null) { if (akt.length) abschnitte.push(akt); akt = []; } else akt.push([x(i), y(v)]); });
  if (akt.length) abschnitte.push(akt);
  const kurve = (a: Array<[number, number]>) => {
    let d = `M${a[0][0]},${a[0][1]}`;
    for (let i = 1; i < a.length; i += 1) { const cx = (a[i - 1][0] + a[i][0]) / 2; d += ` C${cx},${a[i - 1][1]} ${cx},${a[i][1]} ${a[i][0]},${a[i][1]}`; }
    return d;
  };
  const lang = abschnitte.filter((a) => a.length > 1);
  const einzeln = abschnitte.filter((a) => a.length === 1);
  return (
    <svg viewBox="0 0 300 26" preserveAspectRatio="none" className="h-[26px] w-full">
      {lang.map((a, k) => <path key={`f${k}`} d={`${kurve(a)} L${a[a.length - 1][0]},25 L${a[0][0]},25 Z`} fill={farbe} fillOpacity={0.22} />)}
      {lang.map((a, k) => <path key={`l${k}`} d={kurve(a)} fill="none" stroke={farbe} strokeWidth={1.6} vectorEffect="non-scaling-stroke" />)}
      {einzeln.map((a, k) => <path key={`p${k}`} d={`M${a[0][0]},${a[0][1]} h0.01`} fill="none" stroke={farbe} strokeWidth={3} strokeLinecap="round" vectorEffect="non-scaling-stroke" />)}
      <line x1="0" x2="300" y1="25" y2="25" stroke="#3f3f46" strokeWidth="1" />
    </svg>
  );
}

function vorMinuten(iso: string | null, jetzt: number): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso); if (!Number.isFinite(ms)) return null;
  const m = Math.max(0, Math.round((jetzt - ms) / 60000));
  return m < 1 ? 'just now' : m === 1 ? '1 minute ago' : m < 90 ? `${m} minutes ago` : `${Math.round(m / 60)} hours ago`;
}

const TAKT_MS = 5 * 60_000;

export default function SpielerDetail({ eventId, windowId, rueckPfad, solo, startSpieler, kompakt = false }: {
  eventId: string; windowId: string; rueckPfad: string; solo: boolean;
  /** Ein Spieler, der gleich geoeffnet sein soll (Klick auf die Bestenliste). */
  startSpieler?: { id: string; name: string } | null;
  /** Ohne Konto-Auswahl und Suche - nur die Werte des vorgegebenen Spielers (das Fenster ueber der Bestenliste). */
  kompakt?: boolean;
}) {
  const t = useT();
  const ort = useSprache().sprache === 'en' ? 'en-GB' : 'de-DE';
  const zugang = useZugang();
  const [offen, setOffen] = useState(false);
  const [suche, setSuche] = useState('');
  const [treffer, setTreffer] = useState<Treffer[] | null>(null);
  const [sucht, setSucht] = useState(false);
  /** Spieler, die das Verzeichnis zum Suchwort kennt, die aber nicht in dieser Bestenliste stehen. */
  const [bekannt, setBekannt] = useState<string[]>([]);
  // Epic hat bei der Suche nicht geantwortet: dann ist "nicht gefunden" nicht pruefbar.
  const [stumm, setStumm] = useState(false);
  const [wahl, setWahl] = useState<{ id: string; name: string } | null>(null);
  const [daten, setDaten] = useState<Antwort | null>(null);
  const [laedt, setLaedt] = useState(false);
  const [fehler, setFehler] = useState('');
  const [kumuliert, setKumuliert] = useState(false);
  const [mehr, setMehr] = useState(false);
  const [jetzt, setJetzt] = useState(() => Date.now());
  const [geholt, setGeholt] = useState(0);
  const [eigenerName, setEigenerName] = useState('');
  const rahmen = useRef<HTMLDivElement | null>(null);
  const [trennFehler, setTrennFehler] = useState('');
  /** Die Auswertung der eigenen Lobbys (lib/eigeneAuswertung): bestellt, fertig oder abgewiesen. */
  const [auswertung, setAuswertung] = useState<{ stand: 'angefragt' | 'fertig' | 'fehler'; fehler?: string } | null>(null);
  const bestellt = useRef(new Set<string>());

  // Draussen klicken schliesst die Liste.
  useEffect(() => {
    const zu = (e: MouseEvent) => { if (rahmen.current && !rahmen.current.contains(e.target as Node)) setOffen(false); };
    document.addEventListener('mousedown', zu);
    return () => document.removeEventListener('mousedown', zu);
  }, []);

  // Der Name des eigenen, verifizierten Kontos - fuer den Eintrag in der Liste.
  useEffect(() => {
    if (!zugang.epicId || !eventId || !windowId) return undefined;
    let weg = false;
    fetch(`/api/spieler-detail?event=${encodeURIComponent(eventId)}&window=${encodeURIComponent(windowId)}&id=${zugang.epicId}`)
      .then((r) => r.json()).then((j: Antwort) => { if (!weg && j?.ok && j.name) setEigenerName(j.name); }).catch(() => { /* ohne Namen bleibt die Kurzform */ });
    return () => { weg = true; };
  }, [zugang.epicId, eventId, windowId]);

  // Die Suche - erst nach einer kurzen Tipppause.
  useEffect(() => {
    const q = suche.trim();
    if (q.length < 2) { setTreffer(null); return undefined; }
    let weg = false; setSucht(true);
    const uhr = setTimeout(() => {
      fetch(`/api/spieler-detail?event=${encodeURIComponent(eventId)}&window=${encodeURIComponent(windowId)}&q=${encodeURIComponent(q)}`)
        .then((r) => r.json()).then((j) => { if (!weg) { setTreffer(j?.ok ? j.treffer : []); setBekannt(j?.bekannt ?? []); setStumm(!!j?.epicStumm); } })
        .catch(() => { if (!weg) { setTreffer([]); setStumm(true); } })
        .finally(() => { if (!weg) setSucht(false); });
    }, 150);
    return () => { weg = true; clearTimeout(uhr); setSucht(false); };
  }, [suche, eventId, windowId]);

  const laden = useCallback((id: string, still = false) => {
    if (!still) { setLaedt(true); setDaten(null); }
    setFehler('');
    return fetch(`/api/spieler-detail?event=${encodeURIComponent(eventId)}&window=${encodeURIComponent(windowId)}&id=${id}`)
      .then((r) => r.json())
      .then((j: Antwort) => { if (j?.ok) { setDaten(j); setGeholt(Date.now()); } else setFehler(j?.error ?? 'Epic liefert gerade nichts.'); })
      .catch(() => setFehler('Epic liefert gerade nichts.'))
      .finally(() => setLaedt(false));
  }, [eventId, windowId]);

  useEffect(() => { if (wahl) void laden(wahl.id); }, [wahl, laden]);

  /*
   * Wer seine eigenen Werte ansieht und in diesem Cup weder Schaden noch Treffer hat, bestellt damit die Auswertung seiner Lobbys (einmal je Cup):
   * ein paar Replays statt der tausenden des ganzen Cups. Der Ablauf braucht meist 10 bis 30 Minuten; solange fragt die Seite jede Minute nach.
   */
  useEffect(() => {
    if (!daten || !daten.dabei || !zugang.epicId) return;
    const ich = daten.mitglieder.find((m) => m.id === zugang.epicId);
    if (!ich) return;
    // Eine Auswertung in aelterer Fassung (Fassung 5 = Damage mit dem verbesserten Leser, 28.10.2026; AKTUELLE_FASSUNG in lib/eigeneAuswertung) wird neu bestellt -
    // die alten Werte bleiben bis dahin stehen.
    const veraltet = !!daten.eigeneAuswertung && (daten.eigeneAuswertung.fassung ?? 0) < 5;
    if (!veraltet && (ich.replay?.damage != null || ich.szene?.damageDealt != null || daten.eigeneAuswertung)) { setAuswertung(daten.eigeneAuswertung ? { stand: 'fertig' } : null); return; }
    const key = `${eventId}|${windowId}|${zugang.epicId}`;
    if (bestellt.current.has(key)) return;
    bestellt.current.add(key);
    fetch('/api/eigene-auswertung', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ eventId, windowId }) })
      .then((r) => r.json())
      .then((j) => setAuswertung(j?.ok ? { stand: j.stand === 'fertig' ? 'fertig' : 'angefragt' } : { stand: 'fehler', fehler: j?.error }))
      .catch(() => setAuswertung({ stand: 'fehler', fehler: 'Die Bestellung ließ sich gerade nicht senden.' }));
  }, [daten, zugang.epicId, eventId, windowId]);
  useEffect(() => {
    if (!wahl || auswertung?.stand !== 'angefragt') return undefined;
    const uhr = setInterval(() => { void laden(wahl.id, true); }, 60_000);
    return () => clearInterval(uhr);
  }, [wahl, auswertung, laden]);
  // Erneuern im Takt, solange der Spieler offen ist - Epic zaehlt waehrend eines Cups weiter.
  useEffect(() => {
    if (!wahl) return undefined;
    const uhr = setInterval(() => { void laden(wahl.id, true); }, TAKT_MS);
    return () => clearInterval(uhr);
  }, [wahl, laden]);
  useEffect(() => { const u = setInterval(() => setJetzt(Date.now()), 15_000); return () => clearInterval(u); }, []);
  // Anderer Cup oder Spieltag: die Auswahl faellt weg.
  useEffect(() => { setWahl(null); setDaten(null); setTreffer(null); setSuche(''); setMehr(false); setAuswertung(null); }, [eventId, windowId]);
  // Ein vorgegebener Spieler gilt nach dem Zuruecksetzen oben.
  useEffect(() => { if (startSpieler) setWahl(startSpieler); }, [startSpieler, eventId, windowId]);

  const e = daten?.eintrag ?? null;
  const spiele = e?.matches ?? [];
  const nr = useMemo(() => spiele.map((_m, i) => i + 1), [spiele]);
  const mitglieder = daten?.mitglieder ?? [];
  const team = !solo && mitglieder.length > 1;
  // Der gewaehlte Spieler (Betreiber, 7.11.2026): Klick auf eine Spalte macht sie blau, rechts stehen seine Werte je Spiel.
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);
  const aktiv = mitglieder.find((m) => m.id === gewaehlt) ?? mitglieder.find((m) => m.ich) ?? mitglieder[0];
  const eigeneSpiele = aktiv?.replay?.jeSpiel;
  const jeSpalten = daten?.jeSpalten ?? [];
  /*
   * Die Kurve eines Stats ueber die Matches (Betreiber, 7.11.2026: "rechts hat ueberall so eine Art Diagramm"): aus den Werten je Match des gewaehlten Spielers;
   * wo die fehlen, Epics Wert je Match (Solo: Elims, Zeit, Platz). Ein Match ohne Wert bleibt eine Luecke.
   */
  const kurve = (z: Zeile): Array<number | undefined> => {
    const f = JE_KURVE[z.titel] as ((w: JeW) => number | undefined) | undefined;
    const ausReplay = f && eigeneSpiele?.length ? spiele.map((m) => {
      const r = m.sessionId ? eigeneSpiele.find((x) => x[0] === m.sessionId) : undefined;
      if (!r) return undefined;
      const v = f((name) => { const i = jeSpalten.indexOf(name); const x = i < 0 ? undefined : r[i + 1]; return typeof x === 'number' ? x : undefined; });
      return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
    }) : [];
    // Solo: Epics Zeit je Match ist genauer (siehe Time Alive).
    if (z.je && (!ausReplay.some((v) => v !== undefined) || (!team && z.titel === 'Time Alive'))) return spiele.map((m) => z.je?.(m));
    return ausReplay;
  };
  const ctx: Ctx = { e, solo: !team, mitglieder, echtSolo: solo, fenster: windowId };
  const verifizieren = `/api/auth/epic/authorize?zurueck=${encodeURIComponent(rueckPfad)}`;
  const trennen = async () => {
    setTrennFehler('');
    try {
      const r = await fetch('/api/auth/epic/trennen', { method: 'POST' });
      const j = await r.json().catch(() => ({} as { fehler?: string }));
      if (r.ok) { window.location.reload(); return; }
      setTrennFehler(j?.fehler || t('Das Trennen hat nicht geklappt.'));
    } catch { setTrennFehler(t('Das Trennen hat nicht geklappt.')); }
  };
  const naechste = geholt ? Math.max(0, Math.ceil((geholt + TAKT_MS - jetzt) / 60000)) : null;
  const letzte = vorMinuten(daten?.aktualisiert ?? null, jetzt);
  // Solo: der Kern immer, Zusatz nur mit Wert. Team: nur, was je Spieler verschieden ist und fuer alle Spieler vorliegt - die Team-Werte stehen im Team-Kasten.
  const zeilen = useMemo(() => [
    ...KERN.filter((z) => (team ? !TEAM_TITEL.has(z.titel) && mitglieder.every((m) => z.wert(m, ctx) !== null) : !NUR_KOPF.has(z.titel))),
    ...ZUSATZ.filter((z) => !(team && TEAM_TITEL.has(z.titel)) && mitglieder.length > 0 && mitglieder.every((m) => z.wert(m, ctx) !== null)
      && (!z.nurMitWert || mitglieder.some((m) => (z.wert(m, ctx) ?? 0) > 0))),
  ].sort((a, b) => rang(a.titel) - rang(b.titel)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mitglieder, e, solo]);

  // Laufende Summe nur ueber bekannte Werte; fehlt der Wert eines Matches, bleibt der Punkt leer (null) statt 0.
  const kumPlatz = useMemo(() => { let a = 0; return spiele.map((m) => (m.punktePlatz === undefined ? null : (a += m.punktePlatz))); }, [spiele]);
  const kumElim = useMemo(() => { let a = 0; return spiele.map((m) => (m.punkteElim === undefined ? null : (a += m.punkteElim))); }, [spiele]);
  const teamReihen = useMemo(() => [...KERN.filter((z) => TEAM_TITEL.has(z.titel)), ...ZUSATZ.filter((z) => TEAM_TITEL.has(z.titel) && !!mitglieder[0] && z.wert(mitglieder[0], ctx) !== null)],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mitglieder, e]);

  /** Der Pfeil eines Werts im Vergleich zu den Mitspielern: vorn gruen nach oben, hinten rot nach unten (bei "weniger ist besser" andersherum). */
  const pfeil = (z: Zeile, werte: Wert[], i: number) => {
    const v = werte[i];
    const alle = werte.filter((x): x is number => x !== null);
    if (v === null || alle.length < 2) return null;
    const hoch = Math.max(...alle); const tief = Math.min(...alle);
    if (hoch === tief) return null;
    const vorn = z.weniger ? v === tief : v === hoch;
    const hinten = z.weniger ? v === hoch : v === tief;
    if (!vorn && !hinten) return null;
    return <span className={`ml-1.5 text-[10px] ${vorn ? 'text-emerald-400' : 'text-rose-400'}`}>{v === hoch ? '▲' : '▼'}</span>;
  };

  const kasten = 'rounded-xl border bg-zinc-950/40';
  const spaltenWerte = (z: Zeile) => mitglieder.map((m) => z.wert(m, ctx));

  return (
    <div className="mb-6">
      <EpicMeldung />

      {/* ------------------------------------------------ Auswahl und Suche */}
      <div className={kompakt ? 'hidden' : 'flex flex-wrap items-start gap-3'} ref={rahmen}>
        <div className="relative w-64">
          <button type="button" onClick={() => setOffen((o) => !o)}
            className={`flex w-full items-center justify-between rounded-lg border bg-zinc-900/80 px-3 py-2 text-left text-sm font-semibold text-slate-100 transition ${offen ? 'border-sky-400' : 'border-zinc-700 hover:border-sky-500/60'}`}>
            <span className="truncate">{wahl ? wahl.name : t('Konto auswählen')}</span>
            <span className="ml-2 text-slate-500">▾</span>
          </button>
          {offen && (
            <div className="absolute left-0 right-0 z-30 mt-1 overflow-hidden rounded-lg border border-zinc-700 bg-zinc-900 shadow-2xl">
              <p className="bg-sky-600 px-3 py-2 text-sm font-semibold text-white">{t('Konto auswählen')}</p>
              {zugang.epicId ? (
                <>
                  <button type="button" onClick={() => { setWahl({ id: zugang.epicId, name: eigenerName || zugang.name || zugang.epicId.slice(0, 8) }); setOffen(false); }}
                    className="block w-full px-3 py-2.5 text-left text-sm text-slate-100 transition hover:bg-sky-500/10">
                    {eigenerName || zugang.name || zugang.epicId.slice(0, 8)}
                  </button>
                  {/* Die Verifizierung bleibt fuer immer - bis jemand sie hier oder im Dashboard selbst trennt. */}
                  <button type="button" onClick={() => void trennen()}
                    className="block w-full border-t border-zinc-800 px-3 py-2 text-left text-xs text-slate-400 transition hover:bg-rose-500/10 hover:text-rose-300">
                    <T>Verbindung mit Epic trennen</T>
                  </button>
                  {trennFehler && <p className="px-3 pb-2 text-[11px] text-rose-300">{trennFehler}</p>}
                </>
              ) : (
                <a href={verifizieren} className="flex items-center gap-3 px-3 py-3 transition hover:bg-sky-500/10">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/icons/epic.svg" alt="" className="h-7 w-7 shrink-0" />
                  <span>
                    <span className="block text-sm font-bold text-slate-100"><T>Epic-Games-Konto verifizieren</T></span>
                    <span className="block text-[11px] text-slate-400"><T>Melde dich mit Epic Games an, um hier deine eigenen Stats zu sehen.</T></span>
                  </span>
                </a>
              )}
            </div>
          )}
        </div>

        <div className="relative w-64">
          <input value={suche} onChange={(ev) => setSuche(ev.target.value)} placeholder={t('Spieler suchen …')}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-900/80 px-3 py-2 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-sky-400" />
          {suche.trim().length >= 2 && (
            <div className="absolute left-0 right-0 z-30 mt-1 max-h-72 overflow-y-auto rounded-lg border border-zinc-700 bg-zinc-900 shadow-2xl">
              {sucht && <p className="px-3 py-2 text-xs text-slate-400"><T>Wird durchsucht …</T></p>}
              {!sucht && treffer && treffer.length === 0 && (stumm
                ? <p className="px-3 py-2 text-xs text-amber-200/90"><T>Epic liefert gerade keine Bestenliste – ob der Spieler dabei war, lässt sich im Moment nicht prüfen. Die Daten kommen automatisch nach.</T></p>
                : bekannt.length
                ? <p className="px-3 py-2 text-xs text-slate-300">{bekannt.join(', ')}: <T>steht nicht in der Bestenliste dieses Cups.</T></p>
                : <p className="px-3 py-2 text-xs text-slate-400"><T>Kein Spieler gefunden.</T></p>)}
              {(treffer ?? []).map((x) => (
                <button key={`${x.id}-${x.rank}`} type="button" onClick={() => { setWahl({ id: x.id, name: x.name }); setSuche(''); setTreffer(null); }}
                  className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm transition hover:bg-sky-500/10">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-slate-100">{x.name}</span>
                    {x.team.length > 0 && <span className="block truncate text-[11px] text-slate-500">+ {x.team.join(' · ')}</span>}
                  </span>
                  <span className="shrink-0 text-[11px] tabular-nums text-slate-500">#{x.rank} · {x.points} {t('Punkte')}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ------------------------------------------------ Der Spieler und sein Team */}
      {!wahl && !kompakt && <p className="mt-4 text-sm text-slate-500"><T>Wähle ein Konto oder suche einen Spieler, um seine Werte in diesem Cup zu sehen.</T></p>}
      {wahl && laedt && <div className="mt-4"><LadeSchirm /></div>}
      {wahl && fehler && !laedt && <p className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/5 px-4 py-3 text-sm text-rose-300"><T>{fehler}</T></p>}
      {wahl && daten && !laedt && !daten.dabei && (
        <p className="mt-4 rounded-xl border border-white/[0.08] bg-zinc-900/50 px-4 py-3 text-sm text-slate-300">
          <b className="text-slate-100">{daten.name || wahl.name}</b>{' '}
          {daten.epicStumm
            ? <T>— Epic liefert gerade keine Bestenliste, deshalb lässt sich im Moment nicht prüfen, ob er dabei war. Die Werte kommen automatisch nach, sobald Epic wieder antwortet.</T>
            : daten.frischerStand
            ? <T>steht noch nicht in der Bestenliste dieses Cups — solange der Cup läuft, kann es dauern, bis du auftauchst; nach dem Cup kommen die Werte aus den Replays.</T>
            : <T>war in diesem Cup nicht dabei.</T>}
        </p>
      )}

      {wahl && daten && !laedt && daten.dabei && (e || daten.ausserhalbListe) && (
        <div className="mt-4 rounded-2xl border border-white/[0.08] bg-zinc-950/70 p-4">
          {/* Oben wie bei Osirion: links der Kopf (Spieler, Rang, Punkte und ihre Aufteilung), rechts der Verlauf der Punkte (Betreiber, 28.10.2026). */}
          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <div className="rounded-xl border border-white/[0.06] bg-zinc-900/40 p-4">
                {/* Eine Spalte je Mitglied - Duo zwei, Trio drei, Squad vier nebeneinander. Vorher griff fuer alles ab drei "grid-cols-3", dann
                    stand bei einem Squad der vierte Spieler allein unter den ersten dreien statt neben ihnen. Auf Handybreite bricht der Squad auf zwei mal zwei um. */}
                <div className={`grid items-center gap-x-4 border-b border-white/[0.06] pb-3 ${!team ? 'grid-cols-1' : mitglieder.length >= 4 ? 'grid-cols-2 sm:grid-cols-4' : mitglieder.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
                  {mitglieder.map((m, i) => {
                    // Trennlinie links jeder Spalte ausser der ersten. Beim Squad, der auf dem Handy zweispaltig umbricht, traegt der dritte Spieler (erste Spalte der zweiten Reihe) die Linie erst ab sm, sonst saesse sie am linken Rand.
                    const vierer = team && mitglieder.length >= 4;
                    const trenner = i === 0 ? '' : vierer && i === 2 ? 'sm:border-l sm:border-white/[0.08]' : 'border-l border-white/[0.08]';
                    return (
                    <p key={m.id} className={`flex items-center justify-center gap-2 text-center text-[14px] font-bold text-slate-50 ${trenner}`}>
                      <span className="truncate">{m.name}</span>
                      <TeamFlagge groesse={16} laender={[m.land ?? undefined]} />
                    </p>
                    );
                  })}
                </div>
                <div className="mt-3 flex items-baseline justify-between gap-3">
                  <p className="flex items-baseline gap-2">
                    {/* Unter den besten 10.000 zeigt Epic keinen Platz - die Werte kommen dann allein aus den Replays (Betreiber, 8.11.2026). */}
                    {e ? <span className="text-2xl font-black text-slate-50">Rank #{daten.rank}</span>
                      : <span className="text-[15px] font-bold text-slate-300"><T>Ausserhalb der Top 10.000</T></span>}
                    {e && daten.top !== null && <span className="text-[13px] font-semibold text-slate-400">Top {daten.top} %</span>}
                  </p>
                  {e && <p className="text-2xl font-black tabular-nums text-slate-50">{num(e.points, ort)} points</p>}
                </div>
                <div className="mt-2 space-y-1 border-t border-white/[0.06] pt-2 text-[13px]">
                  {/* Epic laesst einen Teil weg, wenn er 0 ist (8 Spieler im FNCS Solo Final EU ohne Elim-Punkte): steht der andere da, gilt der fehlende als 0, statt die Zeile zu verstecken. */}
                  {e && (e.punktePlatz !== undefined || e.punkteElims !== undefined) && <p className="flex justify-between"><span className="text-slate-400">Placement</span><span className="tabular-nums text-slate-200">{num(e.punktePlatz ?? 0, ort)} points</span></p>}
                  {e && (e.punktePlatz !== undefined || e.punkteElims !== undefined) && <p className="flex justify-between"><span className="text-sky-300">Elimination</span><span className="tabular-nums text-slate-200">{num(e.punkteElims ?? 0, ort)} points</span></p>}
                </div>
              </div>
              <p className="mt-2 flex justify-between px-1 text-[11px] text-slate-500">
                <span>Last update <b className="text-slate-300">{letzte ?? '–'}</b></span>
                <span>Next update <b className="text-slate-300">in {naechste ?? '–'} {naechste === 1 ? 'minute' : 'minutes'}</b></span>
              </p>
            </div>
            {spiele.length > 1 && e && (e.punktePlatz !== undefined || e.punkteElims !== undefined) && (
              <div className="flex flex-col justify-end">
                <PunkteKurve platz={kumPlatz} elim={kumElim} />
                <p className="flex justify-between text-[10px] tabular-nums text-slate-500">{nr.map((n) => <span key={n}>{n}</span>)}</p>
                <p className="text-center text-[10px] text-slate-500">Match number</p>
              </div>
            )}
          </div>

          {/* Die Auswertung der eigenen Lobbys: laeuft, fertig oder nicht moeglich. */}
          {zugang.epicId && mitglieder.some((m) => m.id === zugang.epicId) && auswertung?.stand === 'angefragt' && (
            <p className="mt-4 flex items-start gap-2 rounded-xl border border-sky-500/30 bg-sky-500/[0.06] px-3 py-2.5 text-[12px] text-sky-100">
              <span className="mt-1 h-2 w-2 shrink-0 animate-pulse rounded-full bg-sky-400" />
              <span><T>Wir werten gerade die Replays deiner Spiele in diesem Cup aus - Schaden, Treffer und Kopftreffer kommen dazu. Das dauert meist 10 bis 30 Minuten; diese Seite aktualisiert sich selbst.</T></span>
            </p>
          )}
          {auswertung?.stand === 'fehler' && auswertung.fehler && (
            <p className="mt-4 rounded-xl border border-white/[0.08] bg-zinc-900/50 px-3 py-2.5 text-[12px] text-slate-400"><T>{auswertung.fehler}</T></p>
          )}
          {daten.eigeneAuswertung && daten.eigeneAuswertung.gelesen < daten.eigeneAuswertung.sitzungen && (
            <p className="mt-4 rounded-xl border border-white/[0.08] bg-zinc-900/50 px-3 py-2.5 text-[12px] text-slate-400">
              {daten.eigeneAuswertung.gelesen} / {daten.eigeneAuswertung.sitzungen} <T>Spiele ließen sich auswerten - bei Epic liegen nicht mehr alle Replays. Schaden und Treffer zählen nur diese Spiele.</T>
            </p>
          )}

          {/* Solange das volle Auslesen laeuft, sind alle Replay-Werte Teilsummen: das muss hier stehen, sonst sehen sie falsch aus (Betreiber, 7.11.2026). */}
          {/* Noch nicht alle Matches dieses Spielers gelesen: das muss ueber den Werten stehen (Betreiber, 8.11.2026: "das kannst du so nicht zeigen"). */}
          {!daten.replayTeil?.matches && e && e.games > 0 && mitglieder.some((m) => typeof m.replay?.spiele === 'number' && (m.replay.spiele ?? 0) < e.games) && (
            <div className="mt-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
              <p className="font-semibold text-amber-300"><T>Noch nicht fertig</T></p>
              <p className="mt-0.5 text-amber-100/80">
                {Math.min(...mitglieder.map((m) => m.replay?.spiele ?? 0))} / {e.games} <T>Matches dieses Spielers ausgewertet. Punkte, Elims und Platz sind aktuell von Epic; Treffer, Heilung und die übrigen Replay-Werte steigen noch.</T>
              </p>
            </div>
          )}
          {daten.replayTeil?.matches && (
            <div className="mt-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
              <p className="font-semibold text-amber-300"><T>Noch nicht fertig</T></p>
              <p className="mt-0.5 text-amber-100/80">{daten.replayTeil.matches.toLocaleString(ort)} / {(daten.replayTeil.vonMindestens ?? 0).toLocaleString(ort)} <T>Matches ausgewertet. Damage, Heilung und die übrigen Replay-Werte sind Zwischenstände und steigen noch.</T></p>
            </div>
          )}

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {/* ------------------------------------------------ links: je Spieler eine Spalte */}
            <div>
              {zeilen.length > 0 ? (
                <div className="flex gap-2 overflow-x-auto">
                  <div className="w-[150px] shrink-0">
                    <p className="flex h-[40px] items-center px-2 text-[13px] font-bold text-slate-200">Stat</p>
                    {(mehr ? zeilen : zeilen.slice(0, ZUERST)).map((z) => (
                      <p key={z.titel} className="flex h-[34px] items-center px-2 text-[13px] font-semibold text-slate-300">{z.titel}</p>
                    ))}
                  </div>
                  {mitglieder.map((m, i) => (
                    <div key={m.id} role={team ? 'button' : undefined} tabIndex={team ? 0 : undefined}
                      onClick={team ? () => setGewaehlt(m.id) : undefined}
                      onKeyDown={team ? (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); setGewaehlt(m.id); } } : undefined}
                      className={`min-w-[130px] flex-1 ${kasten} ${team ? 'cursor-pointer transition hover:border-sky-500/40' : ''} ${m.id === aktiv?.id || !team ? 'border-sky-500/70' : 'border-white/[0.06]'}`}>
                      <p className={`flex h-[40px] items-center justify-center border-b border-white/[0.06] px-2 text-center text-[13px] font-bold ${m.id === aktiv?.id || !team ? 'text-slate-50' : 'text-slate-400'}`}>
                        <span className="truncate">{m.name}</span>
                      </p>
                      {(mehr ? zeilen : zeilen.slice(0, ZUERST)).map((z) => {
                        const werte = spaltenWerte(z);
                        const w = werte[i];
                        return (
                          <p key={z.titel} className="flex h-[34px] items-center justify-center border-b border-white/[0.03] px-2 text-[13px] last:border-b-0">
                            {w === null
                              ? <span className="text-slate-600">–</span>
                              : <><span className={`font-bold tabular-nums ${m.id === aktiv?.id || !team ? (z.rot ? 'text-rose-300' : 'text-slate-50') : 'text-slate-400'}`}>{z.zeige(w, ort)}</span>{team ? pfeil(z, werte, i) : null}</>}
                          </p>
                        );
                      })}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-xl border border-white/[0.06] bg-zinc-900/40 px-4 py-3 text-[12px] text-slate-400">
                  <T>Werte je Spieler stehen nur in den Replays - für diesen Cup liegen sie noch nicht vor. Epic zählt Punkte, Eliminierungen und Zeit je Team (rechts).</T>
                </p>
              )}
              {zeilen.length > ZUERST && (
                <button type="button" onClick={() => setMehr((x) => !x)} className="mx-auto mt-2 block text-[12px] font-semibold text-slate-400 transition hover:text-sky-300">
                  {mehr ? <T>Weniger anzeigen</T> : <T>Mehr anzeigen</T>} {mehr ? '▲' : '▼'}
                </button>
              )}
            </div>

            {/* ------------------------------------------------ rechts: Verlauf je Spiel */}
            <div>
              {!team && spiele.length > 1 && (
                <>
                  <div className="flex h-[40px] items-center justify-end">
                    <label title={t('Zeigt die laufende Summe über die Matches statt des Werts je Match')} className="flex cursor-pointer items-center gap-1.5 text-[12px] text-slate-400"><input type="checkbox" checked={kumuliert} onChange={(ev) => setKumuliert(ev.target.checked)} className="accent-sky-400" /> Cumulative</label>
                  </div>
                  {(mehr ? zeilen : zeilen.slice(0, ZUERST)).map((z) => (
                    <div key={z.titel} className="flex h-[34px] items-end border-b border-white/[0.03]">
                      <Welle werte={kurve(z)} rot={z.rot} kumuliert={kumuliert} />
                    </div>
                  ))}
                  <p className="flex justify-between text-[10px] tabular-nums text-slate-500">{nr.map((n) => <span key={n}>{n}</span>)}</p>
                </>
              )}
              {team && !!eigeneSpiele?.length && spiele.length > 1 && (
                <div className="mb-4">
                  <div className="flex h-[40px] items-center justify-between">
                    <span className="truncate text-[13px] font-bold text-sky-300">{aktiv?.name} · <T>je Spiel</T></span>
                    <label title={t('Zeigt die laufende Summe über die Matches statt des Werts je Match')} className="flex cursor-pointer items-center gap-1.5 text-[12px] text-slate-400"><input type="checkbox" checked={kumuliert} onChange={(ev) => setKumuliert(ev.target.checked)} className="accent-sky-500" /> Cumulative</label>
                  </div>
                  {(mehr ? zeilen : zeilen.slice(0, ZUERST)).map((z) => (
                    <div key={z.titel} className="flex h-[34px] items-end border-b border-white/[0.03]">
                      <Welle werte={kurve(z)} rot={z.rot} kumuliert={kumuliert} />
                    </div>
                  ))}
                  <p className="flex justify-between text-[10px] tabular-nums text-slate-500">{nr.map((n) => <span key={n}>{n}</span>)}</p>
                </div>
              )}
              {team && (
                <div className="rounded-xl border border-white/[0.06] bg-zinc-900/40">
                  <div className="flex h-[40px] items-center justify-between border-b border-white/[0.06] px-3">
                    <span className="text-[13px] font-bold text-slate-200"><T>Team je Spiel</T></span>
                    {spiele.length > 1 && <label title={t('Zeigt die laufende Summe über die Matches statt des Werts je Match')} className="flex cursor-pointer items-center gap-1.5 text-[12px] text-slate-400"><input type="checkbox" checked={kumuliert} onChange={(ev) => setKumuliert(ev.target.checked)} className="accent-sky-400" /> Cumulative</label>}
                  </div>
                  {teamReihen.map((z) => {
                    const w = z.wert(mitglieder[0], ctx);
                    if (w === null) return null;
                    return (
                      <div key={z.titel} className="grid h-[34px] grid-cols-[130px_70px_minmax(0,1fr)] items-center gap-2 border-b border-white/[0.03] px-3 last:border-b-0">
                        <span className="text-[13px] font-semibold text-slate-300">{z.titel}</span>
                        <span className="text-right text-[13px] font-bold tabular-nums text-slate-50">{z.zeige(w, ort)}</span>
                        {z.je && spiele.length > 1 ? <Welle werte={spiele.map((m) => z.je?.(m))} rot={z.rot} kumuliert={kumuliert} /> : <span />}
                      </div>
                    );
                  })}
                  {spiele.length > 1 && <p className="flex justify-between px-3 pb-1 pl-[218px] text-[10px] tabular-nums text-slate-500">{nr.map((n) => <span key={n}>{n}</span>)}</p>}
                </div>
              )}
            </div>
          </div>

          <p className="mt-3 text-[11px] leading-relaxed text-slate-600">
            {mitglieder.some((m) => m.szene)
              ? <><T>Schaden, Treffer, Sturm und Strecke stammen aus unserer eigenen Replay-Auswertung und gelten je Spieltag zusammen, nicht je Match.</T> </>
              : daten.eigeneAuswertung
                ? <><T>Schaden, Treffer und Kopftreffer sind aus den Replays deiner Lobbys gezählt; Eliminierungen, Zeit und Punkte kommen von Epic.</T> </>
              : mitglieder.some((m) => m.replay)
                ? <><T>Eliminierungen, Tode, Schaden und Treffer sind aus den ausgewerteten Replays dieses Spieltags gezählt.</T> {mitglieder.some((m) => m.replay?.editZahl !== undefined) && <T>Health Healed, Shots, Accuracy, Mats, Builds und Edit Accuracy sind aus dem Replay geschätzt und können leicht abweichen.</T>} </>
                : <><T>Für diesen Cup liefert Epic Platz, Punkte, Eliminierungen und Überlebenszeit je Match; die übrigen Werte gibt es hier nur, wenn eine Quelle sie für diesen Spieltag führt.</T> </>}
            {team && <T>Epic zählt Punkte, Eliminierungen und Zeit je Team.</T>}
          </p>
        </div>
      )}
    </div>
  );
}
