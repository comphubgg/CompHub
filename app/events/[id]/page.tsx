'use client';

// Eigene Seite je Cup: Spieltage oben, Eventinfos, darunter das
// Leaderboard mit Suche und aufklappbaren Team-Details.
// Bewusst schlank gehalten - keine Power Rankings, keine Match-Listen,
// keine Streams.

import {
  Fragment, memo, use, useCallback, useEffect, useDeferredValue, useMemo,
  useRef, useState, type Dispatch, type SetStateAction,
} from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import TeamFlagge, { flaggenPfad } from '@/components/TeamFlagge';

import T from '@/app/components/T';
import LadeSchirm from '@/app/components/LadeSchirm';
import SpielerDetail from './SpielerDetail';
import { MatchHistoryFenster, VergleichFenster, type AktionTeam } from './TeamAktionen';
import { zielName } from '@/lib/cupTitel';
import { regionFarbe } from '@/lib/regionFarbe';
import { useT, useSprache } from '@/app/components/SprachProvider';
import { kartenTitel } from '@/lib/rundenName';
import CupArchiv from '@/app/components/CupArchiv';
import { inselAusPlaylist } from '@/lib/inseln';
import { istGlobalsEvent, GLOBALS_CUP_ALIAS, GLOBALS_CUP_ID } from '@/lib/globalsCup';
import { sichtbarerTakt } from '@/app/lib/takt';
import { rundenMischen } from '@/app/lib/rundenStand';
import { useLiveFenster, type LiveTeil } from '@/app/lib/useLiveFenster';
import { fortniteKarte, naheFortniteKarte, eigeneKarte } from '@/lib/bildAdressen';
import SpielerStatsUebersicht from '@/app/components/SpielerStatsUebersicht';
import AktualisierungsStand from '@/app/components/AktualisierungsStand';
import { useZugang } from '@/app/lib/zugang';
import WegPlan from '@/app/globals-solos/WegPlan';
import KarteImEvent, { LeereEventKarte } from './KarteImEvent';
import DropKarteImEvent from './DropKarteImEvent';
import type { DropAntwort, DropKarte } from '@/lib/dropKarte';
import WegKasten from './WegKasten';
import AuswertungsStand from './AuswertungsStand';
import Punktesystem from './Punktesystem';
import { SOLOS_REGIONEN } from '@/lib/solosRegionen';
/**
 * Regionen, fuer die von selbst eine Karte bereitsteht.
 *
 * Karten entstehen nur fuer Europa und NA Central - anderswo waeren es
 * Knoepfe, hinter denen nie jemand etwas eintraegt.
 */
const KARTEN_REGIONEN = ['EU', 'NAC'];

/**
 * Wie viele Punkte auf den Schnitt der frueheren Ausgaben aufgeschlagen werden, wenn die Seite sagt, wo die Qualifikationslinie voraussichtlich liegt.
 * Der Betreiber (20.10.2026): "du nimmst nicht den Durchschnitt, sondern den Durchschnitt plus um die 5 bis 10 Punkte - plus 5 waere am besten".
 * Dieselbe Zahl nimmt die Qualifikationslinie der Overlays (app/overlays/qual).
 */
const QUAL_ZUSCHLAG = 5;
/**
 * Die Prognose: Schnitt + 5 bei frueheren Ausgaben desselben Cups - aus aehnlichen Cups ohne Aufschlag (Betreiber, 3.11.2026: beim Solo Reload Test
 * Cup als Vorlage fuer die FNCS Solos Reload war "das plus 5 knapp zu hoch" - ein anderer Cup ist ohnehin eine Naeherung).
 */
// Dazu die gelernte Korrektur aus frueheren Spieltagen derselben Art (app/api/qualifikation, prognose-lernen.json).
// mitte: einmal waehrend des Spieltags nachgestellt (app/api/qualifikation) - die gilt dann.
const qualPrognose = (q: { schnitt: number | null; aehnlich?: boolean; korrektur?: number; mitte?: number | null }) => q.mitte ?? ((q.schnitt ?? 0) + (q.aehnlich ? 0 : QUAL_ZUSCHLAG) + (q.korrektur ?? 0));

interface Fenster {
  status: 'live' | 'kommt' | 'vorbei';
  begin: number;
  /** Fehlt bei nachgetragenen Turnieren. */
  end?: number;
  eventId: string; windowId: string;
  region: string; runde: number;
  istFinale: boolean; tokens: string[];
  /** Fester Name des Spieltags ("Kumulativ", "Day 1" bei den Globals). */
  anzeige?: string;
  /** Wie viele Teams sich qualifizieren - aus Epics Auszahlungstabelle. */
  qualifiziert?: number;
  /** Die Marken bis zu welchem Platz (FNCS-Heats: Finalist bis 15, Last Chance Lobby bis 25) und ab welchem Punktestand sofort. */
  marken?: Array<{ token: string; bis: number }>;
  sofortPunkte?: number;
  matchCap?: number;
  /**
   * Ranked Cups: je Rangstufe (Bronze bis Unreal) eine eigene Bestenliste,
   * jede unter ihrer Kennung - siehe lib/epicCups, CupFensterDetail.raenge.
   */
  raenge?: Array<{ kennung: string; name: string }>;
  /** Epics Playlist, etwa "Playlist_ShowdownTournament_NPM_Duos". */
  playlist?: string;
  /** Mobile, PC, PlayStation, Switch, Xbox - aus Epics Ereignisdaten. */
  plattformen?: string[];
  /** Nur mit Touch-Steuerung (Mobile Cups). */
  nurTouch?: boolean;
}

/*
 * Was sich aus Epics Playlist ueber den Spieltag sagen laesst - und nur das.
 *
 *   Playlist_ShowdownTournament_RE_JumpBearNoBuildSolo_PBM
 *     RE        Reload (Lobbys mit 40 Spielern)
 *     JumpBear  der Codename der Insel (lib/inseln)
 *     NoBuild   Zero Build
 *     Solo      Teamgroesse
 *     PBM       Points-Based Matchmaking
 *
 * Steht etwas nicht in der Playlist, steht es hier auch nicht.
 */
/**
 * Die Tage eines mehrtaegigen Finales (Day 1, Day 2 ...) in einer Region - daraus entsteht die Kachel "Kumulativ": beide Tage zusammen entscheiden den Sieger
 * (Betreiber, 28.10.2026: "bei den FNCS Solos Finals gibt es Day 1 und Day 2 und beide zusammen das kumulative Turnier - man muss umschalten koennen"). Die Globals haben
 * ihre eigene Kachel (anzeige "Kumulativ") und bleiben aussen vor.
 */
/*
 * Direkt nach einem grossen Spieltag fuehrt Epics Liste dasselbe Team mehrfach, bis Epic aufgeraeumt hat (Betreiber, 4.11.2026: "meine Friends stehen mehrmals drin").
 * Es bleibt die Zeile mit den meisten Punkten.
 */
function einmalJeTeam<E extends { points?: number; players: Array<{ id?: string }> }>(liste: E[]): E[] {
  const schluessel = (e: E) => e.players.map((p) => p.id ?? '').sort().join('+');
  const beste = new Map<string, E>();
  for (const e of liste) {
    const k = schluessel(e);
    const b = beste.get(k);
    if (k && (!b || (e.points ?? 0) > (b.points ?? 0))) beste.set(k, e);
  }
  return liste.filter((e) => { const k = schluessel(e); return !k || beste.get(k) === e; });
}

function kumTageVon(tage: Fenster[]): Fenster[] {
  if (tage.some((x) => x.anzeige === 'Kumulativ')) return [];
  const gruppen = new Map<string, Fenster[]>();
  for (const x of tage) {
    if (!/Day\d+/i.test(x.windowId) || !(x.istFinale || /final|Round\d+Day\d+/i.test(x.windowId))) continue;
    const k = x.windowId.replace(/Day\d+/i, 'Day#');
    gruppen.set(k, [...(gruppen.get(k) ?? []), x]);
  }
  const wahl = [...gruppen.values()].filter((g) => g.length > 1).sort((a, b) => b.length - a.length)[0];
  return wahl ? [...wahl].sort((a, b) => a.begin - b.begin) : [];
}

function spieltagAus(playlist?: string) {
  const p = playlist ?? '';
  const insel = inselAusPlaylist(p);
  const reload = insel.art === 'reload';
  return {
    insel,
    reload,
    zeroBuild: /NoBuild|ZeroBuild/i.test(p),
    pbm: /_PBM$/i.test(p),
    // Reload spielt in Lobbys zu 40, Battle Royale zu 100.
    maxSpieler: reload ? 40 : insel.art === 'br' ? 100 : null,
  };
}

/** "1 hour 15 minutes" / "1 Stunde 15 Minuten". */
function spieltagDauer(ms: number, en: boolean) {
  const min = Math.round(ms / 60_000);
  const h = Math.floor(min / 60);
  const m = min % 60;
  const teile = [];
  if (h) teile.push(en ? `${h} ${h === 1 ? 'hour' : 'hours'}` : `${h} ${h === 1 ? 'Stunde' : 'Stunden'}`);
  if (m) teile.push(en ? `${m} ${m === 1 ? 'minute' : 'minutes'}` : `${m} ${m === 1 ? 'Minute' : 'Minuten'}`);
  return teile.join(' ') || (en ? '0 minutes' : '0 Minuten');
}

/** "Starts in 6 hours" / "Beginnt in 6 Stunden". */
function startText(ms: number, jetzt: number, en: boolean) {
  const min = Math.max(0, Math.round((ms - jetzt) / 60_000));
  const h = Math.round(min / 60);
  const d = Math.round(h / 24);
  if (en) {
    if (min < 60) return `Starts in ${min} ${min === 1 ? 'minute' : 'minutes'}`;
    if (h < 48) return `Starts in ${h} ${h === 1 ? 'hour' : 'hours'}`;
    return `Starts in ${d} days`;
  }
  if (min < 60) return `Beginnt in ${min} ${min === 1 ? 'Minute' : 'Minuten'}`;
  if (h < 48) return `Beginnt in ${h} ${h === 1 ? 'Stunde' : 'Stunden'}`;
  return `Beginnt in ${d} Tagen`;
}

/**
 * Wie viele Spieler ein Team hat - aus Epics Playlist, sonst null.
 *
 * Gebraucht fuer das Preisgeld: Epics Betraege gelten je Spieler. Ein Duo
 * auf Platz 4 des Performance Evaluation Cups bekommt 400 USD je Spieler,
 * zusammen 800 - der Betreiber: "du kannst 800 Earnings hinschreiben, aber
 * man bekommt halt nur eins." Also stehen beide Zahlen da.
 */
function teamGroesseAus(playlist?: string): number | null {
  const p = (playlist ?? '').toLowerCase();
  if (/solo/.test(p)) return 1;
  if (/duo/.test(p)) return 2;
  if (/trio/.test(p)) return 3;
  if (/squad/.test(p)) return 4;
  return null;
}

/** Die Rangstufen in Epics Reihenfolge, so heissen sie im Spiel. */
const RANG_STUFEN = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Elite', 'Champion', 'Unreal'];
/**
 * Eine Zeile in der Aufstellung einer Runde - so liefert sie
 * /api/cup-matches.
 */
interface SpielZeile {
  platz: number | null;
  /** Der Platz am Ende des ganzen Spieltags, zum Wiedererkennen. */
  tagesPlatz: number;
  teamId: string | null;
  spieler: Array<{ id: string; name: string }>;
  /** null = unbekannt, dann steht ein Strich. */
  elims: number | null;
  wins: number | null;
  timeAlive: number | null;
  damage: number | null;
  /** Wann dieses Team ausgeschieden ist. */
  ende?: string | null;
  /** Aus Epics Punktetabelle gerechnet - null, wenn es keine gibt. */
  punkte?: number | null;
  /** Aus dem Replay nachgetragen - Epic fuehrt dieses Match nicht. */
  ausReplay?: boolean;
  /**
   * Werte aus dem eigenen Replay.
   *
   * Es gibt sie nur fuer die Person, die das Replay aufgezeichnet hat -
   * Epic veroeffentlicht Schaden, Trefferquote und Material zu einem
   * Turniermatch nirgends, und in einem Server-Replay stehen sie auch
   * nicht. Wer sie sehen will, laesst meine-werte-holen.bat laufen.
   */
  eigen?: {
    elims: number | null; assists: number | null; trefferquote: number | null;
    schadenWaffen: number | null; schadenSonst: number | null;
    schadenAnSpieler: number | null; schadenErhalten: number | null;
    schadenAnBauten: number | null; matsGefarmt: number | null;
    matsVerbaut: number | null; streckeMeter: number | null;
    wiederbelebt: number | null;
  } | null;
}

/** Eine einzelne Runde des Spieltags. */
interface Spiel {
  id: string;
  /** Gesamtwertung mehrerer Tage: der Tag ("Day 1") und sein Fenster, zu dem dieses Match gehoert. */
  tag?: string;
  fenster?: string;
  nummer: number;
  ende: string | null;
  laengsteLebenszeit: number | null;
  /*
   * Fehlt bei "schlanken" Lobbys: an Tagen mit ueber 300 Lobbys (Opens) schickt /api/cup-matches Lobbys mit weniger als 60 bekannten
   * Spielern und ohne Replay-Seite ohne Teams und ohne Sieger (schmal: true). Der Admin sieht alle Lobbys - ein ungeprueftes
   * sp.sieger.length warf dort und die ganze Seite fiel auf "500" (Betreiber, 02.12.2026: Match-IDs der Performance-Cup-Opens).
   */
  sieger?: string[];
  /** Ohne Teams und Sieger geschickt (siehe sieger). Die Match-ID (id) ist trotzdem vollstaendig. */
  schmal?: boolean;
  teams: SpielZeile[];
  /** Laufen die Platznummern lueckenlos von eins durch? */
  vollstaendig?: boolean;
  /** Wie viele Plaetze bis zum hoechsten gesehenen fehlen. */
  fehlend?: number;
  /** Laeuft diese Lobby gerade noch? */
  live?: boolean;
  /** Beginn der Runde - hergeleitet aus Endzeit minus Lebenszeit. */
  beginn?: string | null;
  /** Dauer in Sekunden, zum Zeitpunkt der Antwort. */
  dauer?: number | null;
  /** Der hoechste vergebene Platz - so gross war die Lobby. */
  lobby?: number | null;
  /** Wie viele Teams noch im Spiel sind. */
  verbleibend?: number;
  /** Wie viele Teams wir zu dieser Runde ueberhaupt sehen. */
  gesehen?: number;
  /** Vom Admin abgesagt - zaehlt nicht mehr (lib/abgesagt). */
  abgesagt?: boolean;
}

/** "18m 13s" - so steht die Dauer auch beim Vorbild. */
function dauerText(sekunden: number | null): string {
  if (sekunden === null || !Number.isFinite(sekunden)) return '—';
  const s = Math.max(0, Math.floor(sekunden));
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, '0')}s`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

/** Ein Platz in einer Bestenliste. */
interface StatPlatz { rank: number; statPlatz?: number; spieler: string[]; ids: string[]; wert: number }

/** Eine Kennzahl mit ihren Plaetzen - so liefert sie /api/cup-stats. */
interface Bestenliste {
  schluessel: string;
  titel: string;
  symbol: string;
  einheit: string | null;
  /** Wie viele Nachkommastellen die Werte dieser Liste haben. */
  nachkomma?: number;
  /** Sekunden - angezeigt wie bei Osirion als "2h 38m". */
  zeit?: boolean;
  /** Erst hinter "More" (zuerst die Kacheln, die Osirion zeigt). */
  mehr?: boolean;
  /** Die Spitze fuer die Kachel. */
  plaetze: StatPlatz[];
  /** Das ganze Feld - dahinter steht das Pluszeichen. */
  alle: StatPlatz[];
}

interface Cup {
  id: string; titel: string; beschreibung?: string; untertitel?: string;
  bild?: string; farbe?: string; art: string; global: boolean;
  regionen: Record<string, Fenster[]>;
  live: boolean;
  /** Region locked oder nicht, aus Epics Marken (lib/epicCups, RegionsSperre); fehlt = unbekannt, dann steht nichts da. */
  regionsSperre?: { gesperrt: boolean; beleg: string };
}
interface Spieler { id: string; name: string; img?: string | null; logo?: string | null }
/** Von Hand gepflegte Angaben zu einem Spieler - hier zaehlt nur das Land. */
interface Profil {
  land?: string; namen?: string[]; name?: string;
  /* Beim Setzen einer Flagge muessen diese Angaben mitgeschickt werden,
     sonst schreibt der Speichervorgang sie weg. */
  x?: string; region?: string; anzeige?: string;
  /** Twitch-Kanal, von Hand gepflegt - siehe app/api/spieler-profile. */
  twitch?: string;
}
interface Match {
  /** Epics Sitzungskennung - dieselbe, die als "Match ID" angezeigt wird. */
  sessionId?: string;
  placement?: number; elims?: number; timeAlive?: number; endTime?: string;
  /** Epics Punkte dieses Matches fuer Platz und Eliminierungen (lib/epicCups). */
  punktePlatz?: number; punkteElim?: number;
}
interface Eintrag {
  rank: number; points: number; elims: number; games: number; wins: number;
  avgPlace: number; avgPoints: number; avgElims: number; kd: number;
  bestPlace: number | null; timeAlive: number; damage: number;
  players: Spieler[]; matches: Match[];
  /** Ganze Liste (ganz=1): der Spielverlauf kommt erst beim Anklicken (siehe nachMatches). */
  matchesWeg?: boolean;
}

/*
 * Die Spalten des Leaderboards - an- und ausschaltbar ueber den "Options"-Knopf neben der Suche (Betreiber-Vorbild Fortnite Tracker, aber in der
 * eigenen Optik). Die Vorgabe ist das bisherige Bild: Rang, Spieler mit Flagge, Punkte, Elims, Siege, Ø Platz, Spiele und - wo es Preisgeld gibt -
 * Verdienst stehen an; die Zusatzspalten (Ø Punkte, Ø Elims, K/D, Ø Überlebenszeit) stehen anfangs aus. Je Browser gemerkt (localStorage).
 */
const LB_SPALTEN_STD = {
  rank: true, player: true, flagge: true, punkte: true, avgPunkte: false,
  elims: true, avgElims: false, kd: false, siege: true, avgPlatz: true,
  avgTimeAlive: false, spiele: true, verdienst: true,
};
type LbSpalten = typeof LB_SPALTEN_STD;
/** Reihenfolge und Beschriftung der Umschalter im Options-Feld. */
const LB_SPALTEN_FELDER: Array<{ key: keyof LbSpalten; label: string }> = [
  { key: 'rank', label: 'Rang' },
  { key: 'player', label: 'Spieler' },
  { key: 'flagge', label: 'Flagge' },
  { key: 'punkte', label: 'Punkte' },
  { key: 'avgPunkte', label: 'Ø Punkte' },
  { key: 'elims', label: 'Elims' },
  { key: 'avgElims', label: 'Ø Elims' },
  { key: 'kd', label: 'K/D' },
  { key: 'siege', label: 'Siege' },
  { key: 'avgPlatz', label: 'Ø Platz' },
  { key: 'avgTimeAlive', label: 'Ø Überlebenszeit' },
  { key: 'spiele', label: 'Spiele' },
  { key: 'verdienst', label: 'Verdienst' },
];
const LB_OPTIONEN_SCHLUESSEL = 'comphub:lb-optionen';

/**
 * Eine Kachel der Rundenliste - bewusst ein eigenes, gemerktes Bauteil.
 *
 * Ein Spieltag hat ueber zwanzigtausend davon. Standen sie unmittelbar in
 * der Ausgabe, liess jede Zustandsaenderung React alle noch einmal
 * durchgehen: das Oeffnen einer Lobby brauchte gemessen 1.667
 * Millisekunden, und waehrend die Liste weiterwuchs, geschah das alle
 * hundertzwanzig Millisekunden erneut. Genau daran scheiterten Klicks auf
 * die unteren Kacheln - der Betreiber: "ich konnte irgendwie nicht darauf
 * druecken unten."
 *
 * Mit memo prueft React nur noch, ob sich die Angaben dieser einen Kachel
 * geaendert haben, und ueberspringt sie sonst. Deshalb bekommt sie nur
 * Werte, die sich nicht bei jedem Durchlauf neu ergeben: "offen" statt der
 * geoeffneten Kennung, die fertige Dauer statt der Uhr, und mit "oeffnen"
 * die Zustandsfunktion selbst, die ueber die ganze Lebensdauer dieselbe
 * bleibt.
 */
const SpielKachel = memo(function SpielKachel({
  sp, offen, eineLobby, ort, dauer, namenVon, landVon, oeffnen, replay,
}: {
  sp: Spiel;
  /** Gibt es zu diesem Match eine eigene Seite (Replay mit allen Spielern)? */
  replay: boolean;
  offen: boolean;
  eineLobby: boolean;
  ort: string;
  dauer: number | null;
  namenVon: (spieler: Spieler) => string;
  /** Flagge des Spielers (nur Profis) - fuer die Sieger. */
  landVon?: (spieler: Spieler) => string | undefined;
  oeffnen: Dispatch<SetStateAction<string | null>>;
}) {
  return (
    <button
      onClick={() => oeffnen((v) => (v === sp.id ? null : sp.id))}
      className={`rounded-lg border px-3 py-2.5 text-left
                  transition ${sp.abgesagt ? 'opacity-70 ' : ''}${offen
        ? 'border-sky-600 bg-sky-950/20'
        : sp.abgesagt ? 'border-dashed border-rose-900/70 bg-zinc-950/60 hover:border-rose-700'
        : sp.live
          ? 'border-rose-900/60 bg-zinc-900/40 hover:border-rose-700'
          : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'}`}>
      {/* Erste Zeile: was es ist, und wann es anfing. */}
      <div className="flex items-start justify-between gap-2">
        <span className="flex items-center gap-1.5">
          {sp.live && (
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full
                               animate-ping rounded-full bg-rose-500
                               opacity-75" />
              <span className="relative inline-flex h-2 w-2
                               rounded-full bg-rose-500" />
            </span>
          )}
          {/*
            * "Match ended" statt "Lobby".
            *
            * Der Betreiber: "Es soll nie Lobby heissen. Es
            * soll eigentlich wie bei Fortnite Tracker sein -
            * match ended oder match live." Bei einem Finale,
            * in dem alle in derselben Lobby spielen, bleibt
            * die Rundennummer davor: dort meint "Runde 3"
            * fuer jeden dasselbe Spiel.
            */}
          <span className={`text-xs font-semibold uppercase
                            tracking-wide ${sp.live
            ? 'text-rose-400' : 'text-slate-300'}`}>
            {sp.live ? <T>Match läuft</T>
              : eineLobby ? <>{sp.tag ? `${sp.tag} · ` : ''}<T>Runde</T> {sp.nummer}</>
              : <T>Match beendet</T>}
          </span>
        </span>
        <span className="text-right">
          <span className="block text-xs font-semibold
                           tabular-nums text-slate-200">
            {(sp.live ? sp.beginn : sp.ende)
              ? new Date((sp.live ? sp.beginn : sp.ende)!)
                .toLocaleTimeString(ort,
                  { hour: '2-digit', minute: '2-digit' })
              : '—'}
          </span>
          <span className="block text-[10px] text-slate-600">
            {(sp.live ? sp.beginn : sp.ende)
              ? new Date((sp.live ? sp.beginn : sp.ende)!)
                .toLocaleDateString(ort,
                  { day: 'numeric', month: 'short' })
              : ''}
          </span>
        </span>
      </div>

      {/* Zweite Zeile: wie lange sie laeuft - und, wo es eine gibt, der Hinweis auf die Match-Seite. */}
      <p className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-slate-500">
        <span><T>Dauer</T> {dauerText(dauer)}</span>
        {replay && <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-sky-300">Replay</span>}
      </p>

      {/* Dritte Zeile: wer noch drin ist - oder wer gewann. */}
      <div className="mt-2 border-t border-zinc-800/80 pt-2">
        {sp.abgesagt ? (
          /* Das Match gab es - es zaehlt nur nicht. */
          <span className="text-[11px] font-semibold uppercase tracking-wide text-rose-400">
            <T>Match abgesagt</T>
            <span className="ml-1.5 font-normal normal-case tracking-normal text-slate-500">
              · <T>Punkte zählen nicht</T>
            </span>
          </span>
        ) : sp.live ? (
          <span className="flex items-center justify-between gap-2
                           text-[11px]">
            <span className="text-slate-400">
              <T>Teams noch im Spiel</T>
            </span>
            <span className="font-semibold tabular-nums
                             text-amber-400">
              {sp.verbleibend ?? 0}
              <span className="text-slate-600"> / {sp.lobby ?? '—'}</span>
            </span>
          </span>
        ) : (sp.sieger?.length ?? 0) > 0 ? (
          /* Wie beim Vorbild: ein Pokal, das Wort "Winners"
             und dahinter das Duo. */
          <span className="flex items-baseline gap-1.5
                           text-[11px] text-amber-400">
            <span className="not-italic">🏆</span>
            <span className="shrink-0 text-slate-500">
              <T>Sieger</T>:
            </span>
            {/* Sieger fett, mit dem Ingame-Namen (Betreiber, 30.10.2026: "so fett wie jetzt"); ohne Flagge (31.10.2026: "Flagge weg"). */}
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
              {(sp.sieger ?? []).map((n, k) => {
                const s = { name: n, id: sp.teams.find((x) => x.platz === 1)?.spieler[k]?.id ?? '' };
                return (
                  <span key={`${n}-${k}`} className="inline-flex min-w-0 items-center gap-1">
                    <b className="truncate font-extrabold tracking-wide text-slate-100">{namenVon(s)}</b>
                  </span>
                );
              })}
            </span>
          </span>
        ) : (
          /*
           * Kein Sieger heisst nicht "kein Sieger".
           *
           * Hier stand nur eine Zahl - "1 Teams" -, und der Betreiber
           * fragte zu Recht: wieso nur eins? Der Grund ist immer derselbe:
           * die Aufstellung entsteht aus der Bestenliste, und die reicht
           * bis Platz zehntausend. Wer diese Lobby gewonnen hat, liegt am
           * Tag weiter hinten und kommt in keiner Zeile vor. Das gehoert
           * dazugesagt statt einer nackten Zahl.
           */
          <span className="text-[11px] text-slate-600">
            {sp.gesehen ?? sp.teams.length}{' '}
            <T>von dieser Lobby im Leaderboard</T>
          </span>
        )}
      </div>
    </button>
  );
});

const REGION_TEXT: Record<string, string> = {
  GLOBAL: 'Alle Regionen', EU: 'Europe', NAC: 'NA Central', NAW: 'NA West',
  BR: 'Brazil', ASIA: 'Asia', ME: 'Middle East', OCE: 'Oceania',
};

/*
 * Datum, Uhrzeit und Zahlen richten sich nach der eingestellten Sprache.
 *
 * Vorher stand ueberall fest 'de-DE'. Wer auf Englisch gestellt hatte, las
 * trotzdem "Di., 25. Aug." und "1.476" - mitten in einer sonst englischen
 * Seite. Englisch bekommt en-GB und nicht en-US, weil die Turnierszene hier
 * Tag vor Monat und die 24-Stunden-Uhr liest.
 */
function ortVon(sprache: string) {
  return sprache === 'en' ? 'en-GB' : 'de-DE';
}
function tag(ms: number, ort = 'de-DE') {
  return new Date(ms).toLocaleDateString(ort,
    { weekday: 'short', day: '2-digit', month: 'short' });
}
function uhr(ms: number, ort = 'de-DE') {
  return new Date(ms).toLocaleTimeString(ort, { hour: '2-digit', minute: '2-digit' });
}
/**
 * Eine Durchschnittszahl mit fester Nachkommastelle.
 *
 * Der Betreiber: "mach die Folgezahlen bei Statistik, zum Beispiel average
 * placement, vier Punkt null anstatt vier."
 *
 * Der Grund fuer das Fehlen: die Zahl wird als Zahl gerechnet, und 17.00
 * ist als Zahl schlicht 17. In einer Spalte, in der darueber 15,09 und
 * 17,55 stehen, sieht die eine ganze Zahl aus wie ein anderes Mass.
 * Zwei Stellen, immer - dann steht die Spalte gerade.
 */
/** Die Event-Uebersicht ueber den Kacheln (app/api/cup-stats, ueberblick). */
interface Ueberblick {
  matches: number | null; gelesen: number | null; spieler: number; elims: number; damage: number | null; strecke: number | null; matsGefarmt: number | null;
  treffer: number | null; builds: number | null; edits: number | null; editStunden: number | null; plattformen: Record<string, number>;
}
const PLATTFORM: Record<string, { name: string; farbe: string }> = {
  WIN: { name: 'Windows', farbe: '#38bdf8' }, PS5: { name: 'PlayStation 5', farbe: '#2563eb' }, PSN: { name: 'PlayStation 4', farbe: '#1e3a8a' },
  XSX: { name: 'Xbox Series X|S', farbe: '#22c55e' }, XBL: { name: 'Xbox One', farbe: '#15803d' }, SWT: { name: 'Switch', farbe: '#ef4444' },
  SWT2: { name: 'Switch 2', farbe: '#f87171' },
  IOS: { name: 'iOS', farbe: '#e2e8f0' }, AND: { name: 'Android', farbe: '#84cc16' }, MAC: { name: 'Mac', farbe: '#a1a1aa' },
};

/** Gesamtzahlen des Spieltags und die Plattformen als Ring (Betreiber, 8.11.2026: "sieht so clean aus ... Windows, PlayStation 5 gleich nebendran"). */
function EventUebersicht({ u, ort }: { u: Ueberblick; ort: string }) {
  const zahl = (v: number | null, stellen = 0) => (v === null ? null : v.toLocaleString(ort, { maximumFractionDigits: stellen, minimumFractionDigits: stellen }));
  const felder: Array<[string, string | null]> = [
    ['Matches', zahl(u.matches)], ['Spieler', zahl(u.spieler)], ['Eliminierungen', zahl(u.elims)], ['Schaden an Spielern', zahl(u.damage)],
    ['Treffer', zahl(u.treffer)], ['Gebaute Teile', zahl(u.builds)], ['Gefarmte Mats', zahl(u.matsGefarmt)], ['Edits', zahl(u.edits)],
    ['Zeit beim Editieren', u.editStunden === null ? null : `${zahl(u.editStunden)} h`], ['Strecke', u.strecke === null ? null : `${zahl(u.strecke)} km`],
  ];
  const plattformen = Object.entries(u.plattformen).sort((a, b) => b[1] - a[1]);
  const gesamt = plattformen.reduce((a, [, n]) => a + n, 0);
  let winkel = 0;
  const bogen = (anteil: number) => {
    const a0 = winkel; winkel += anteil * Math.PI * 2; const a1 = winkel;
    const p = (a: number, r: number) => `${50 + r * Math.sin(a)} ${50 - r * Math.cos(a)}`;
    const gross = a1 - a0 > Math.PI ? 1 : 0;
    return `M ${p(a0, 46)} A 46 46 0 ${gross} 1 ${p(a1, 46)} L ${p(a1, 30)} A 30 30 0 ${gross} 0 ${p(a0, 30)} Z`;
  };
  return (
    /* Freie Kacheln ohne Rahmen drumherum und nur leicht abgerundet - wie die Summen vorher (Betreiber, 8.11.2026: "Kaestchen in einem Kaestchen gefaellt
       mir gar nicht ... viel zu rund"). */
    <div className="mb-5 grid gap-3 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="grid grid-cols-2 content-start gap-2 sm:grid-cols-3 xl:grid-cols-5">
        {felder.filter(([, w]) => w !== null).map(([titel, w]) => (
          <div key={titel} className="rounded-md border border-zinc-800 bg-zinc-900/50 px-3 py-2.5 text-center">
            {/* "Matches" bleibt so - die Uebersetzung kennt es als Kleinwort im Satz. */}
            <p className="truncate text-[11px] text-slate-400">{titel === 'Matches' ? titel : <T>{titel}</T>}</p>
            <p className="mt-0.5 truncate text-lg font-bold tabular-nums text-slate-50">{w}</p>
          </div>
        ))}
      </div>
      {gesamt > 0 && (
        <div className="flex items-center gap-4 rounded-md border border-zinc-800 bg-zinc-900/50 p-4">
          <svg viewBox="0 0 100 100" className="h-32 w-32 shrink-0" role="img" aria-label="Plattformen">
            {plattformen.length === 1
              ? <circle cx="50" cy="50" r="38" fill="none" stroke={PLATTFORM[plattformen[0][0]]?.farbe ?? '#64748b'} strokeWidth="16" />
              : plattformen.map(([k, n]) => <path key={k} d={bogen(n / gesamt)} fill={PLATTFORM[k]?.farbe ?? '#64748b'} />)}
          </svg>
          <ul className="min-w-0 flex-1 space-y-1 text-[12px]">
            {plattformen.map(([k, n]) => (
              <li key={k} className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: PLATTFORM[k]?.farbe ?? '#64748b' }} />
                <span className="min-w-0 flex-1 truncate text-slate-300">{PLATTFORM[k]?.name ?? k}</span>
                <span className="tabular-nums text-slate-400">{n.toLocaleString(ort)} ({((n / gesamt) * 100).toLocaleString(ort, { maximumFractionDigits: 1, minimumFractionDigits: 1 })} %)</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Sekunden wie bei Osirion: "2h 38m", unter einer Stunde "45m 12s". */
function stdMin(sek: number): string {
  const s = Math.round(sek); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m ${s % 60}s`;
}

function schnitt(wert: number, ort = 'de-DE', stellen = 2) {
  if (!Number.isFinite(wert) || wert === 0) return '–';
  return wert.toLocaleString(ort, {
    minimumFractionDigits: stellen, maximumFractionDigits: stellen,
  });
}

/** Eine Dezimalzahl mit festen Stellen im Zahlenformat der Seite (0 bleibt ein Wert); fehlt sie, steht ein Strich. */
function dezText(wert: number | null | undefined, ort: string, stellen = 2) {
  return typeof wert === 'number' && Number.isFinite(wert)
    ? wert.toLocaleString(ort, { minimumFractionDigits: stellen, maximumFractionDigits: stellen }) : '–';
}

/** Eine ganze Zahl im Zahlenformat der Seite; fehlt sie, steht ein Strich. */
function zahlText(wert: number | null | undefined, ort: string) {
  return typeof wert === 'number' && Number.isFinite(wert) ? wert.toLocaleString(ort) : '–';
}

function dauer(sek: number) {
  if (!sek) return '–';
  const m = Math.floor(sek / 60);
  return m < 1 ? `${Math.round(sek)}s` : `${m}m ${String(Math.round(sek % 60)).padStart(2, '0')}s`;
}

/** Wie viele Plaetze hoechstens geholt werden. Darueber wird die Tabelle
 *  unbrauchbar, und Epic gibt ohnehin nicht mehr Seiten heraus. */
const MAX_PLAETZE = 10_000;
/**
 * Wie viele Plaetze zuerst geholt werden.
 *
 * Fuenfhundert sind fuenf Seiten bei Epic und in wenigen Sekunden da. Sie
 * decken ab, was jemand beim Oeffnen sieht und was er als Erstes durchblaettert;
 * der Rest kommt nach, ohne dass er darauf wartet.
 */
/**
 * Wie die Bestenliste geholt wird: in Stuecken, nicht am Stueck.
 *
 * Epic gibt hundert Plaetze je Seite und hoechstens hundert Seiten heraus -
 * die zehntausend, die der Betreiber sehen will. Alles auf einmal zu
 * verlangen geht nicht: gemessen ueber hundert Sekunden, und jede Zeitgrenze
 * eines kostenlosen Tarifs liegt darunter. Die Anfrage kam schlicht nie an,
 * und in der Tabelle blieben die ersten fuenfhundert stehen.
 *
 * Deshalb Stueck fuer Stueck. Die ersten fuenf Seiten stehen nach wenigen
 * Sekunden da; danach kommen Zehnerpakete dazu, jedes wenige Sekunden, und
 * die Liste waechst waehrend des Lesens weiter bis ans Ende des Feldes.
 * Teuer ist dabei nicht das Blaettern, sondern das Aufloesen der Namen - und
 * die sind ab dem zweiten Paket zum grossen Teil schon gemerkt.
 */
const ERSTE_SEITEN = 5;
/** Was die Seite vom Datenstrom eines laufenden Spieltags hoeren will (app/lib/useLiveFenster). */
const LIVE_TEILE: LiveTeil[] = ['leaderboard', 'matches', 'qual'];
/*
 * Die Bestenliste beim Wiederkommen sofort (Betreiber, 7.11.2026: "du musst es wirklich 10-mal verschnellern"): die ersten Plaetze jedes gesehenen Spieltags bleiben fuer diese Sitzung
 * gemerkt und stehen da, waehrend der frische Stand kommt. Nur eine Bequemlichkeit: fehlt der Speicher, wird eben geladen.
 */
const SCHNELL_PLAETZE = 100;
const schnellSchluessel = (w: string) => `comphub-lb-${w}`;
const SCHNELL = new Map<string, unknown[]>();
function schnellLesen<E>(w: string): E[] | null {
  const da = SCHNELL.get(w);
  if (da) return da as E[];
  try { const roh = sessionStorage.getItem(schnellSchluessel(w)); return roh ? JSON.parse(roh) as E[] : null; } catch { return null; }
}
function schnellMerken(w: string, liste: unknown[]) {
  const anfang = liste.slice(0, SCHNELL_PLAETZE);
  SCHNELL.set(w, anfang);
  try { sessionStorage.setItem(schnellSchluessel(w), JSON.stringify(anfang)); } catch { /* voll oder gesperrt: dann bleibt es im Speicher der Seite */ }
}
const STUECK_SEITEN = 10;

/**
 * Wie viele Runden zuerst gezeichnet werden und wie viele danach je Schritt
 * dazukommen.
 *
 * Eine Runde ist eine Kachel mit Uhrzeit, Dauer und Siegern. Bei einer
 * Qualifikation sind es mehrere hundert; alle auf einmal zu zeichnen legt
 * die Seite fuer einen Moment lahm. Dreissig stehen sofort da, der Rest
 * kommt in Schritten nach, ohne dass jemand etwas anklicken muss.
 */
const ERSTE_SPIELE = 30;

/*
 * Die zuletzt geholten Runden je Spieltag (Event|Fenster bzw. Event|Tage) - bleibt beim Wechsel zwischen Seiten im Browser stehen, damit der
 * Matches-Reiter beim Zurueckkommen sofort etwas zeigt (Betreiber, 15.11.2026: "Matches sofort, nicht erst eine leere Box").
 */
const RUNDEN_VORRAT = new Map<string, Spiel[]>();

/**
 * Wie schnell die Rundenliste weiterwaechst - bis zum Ende, ohne Deckel.
 *
 * Hier stand einmal eine Obergrenze von dreihundert: darueber hinaus wuchs
 * die Liste nur noch beim Scrollen, aus Sorge, zwanzigtausend Kacheln
 * koennten den Browser belasten. Der Betreiber hat das zurueckgewiesen -
 * "wieso bleibt es nur so wenig? Es soll alle laden, alle
 * zwanzigtausendsechshundertzweiundvierzig". Die Entscheidung gehoert ihm,
 * die Grenze ist deshalb weg.
 *
 * Geblieben ist die Schrittweite. Fuenfzig Kacheln alle hundertzwanzig
 * Millisekunden sind rund vierhundert je Sekunde: ein voller Spieltag steht
 * damit in etwa einer Minute vollstaendig da, und dazwischen bleibt die
 * Seite bedienbar, weil zwischen den Schritten gezeichnet werden kann.
 *
 * Wer scrollt, wartet nicht auf diesen Takt: das Ende der Liste zieht beim
 * Erscheinen sofort einen groesseren Schwung nach.
 */
const SPIELE_SCHRITT = 50;
const SPIELE_TAKT = 120;
const SPIELE_SPRUNG = 400;

/**
 * Wie gross ein Schritt ist - er waechst mit der Liste mit.
 *
 * Mit fester Schrittweite wird das Fuellen immer langsamer, statt gleich
 * schnell zu bleiben: jeder Schritt laesst React die gesamte bisherige
 * Liste noch einmal durchgehen, und die ist beim zehntausendsten Eintrag
 * eben zehntausend lang. Gemessen mit festen fuenfzig: von 5.930 auf 8.180
 * in vierzig Sekunden - hochgerechnet ueber vier Minuten fuer einen
 * Spieltag, mit fallender Tendenz.
 *
 * Ein Schritt von rund einem Drittel des schon Gezeigten haelt die Zahl der
 * Durchlaeufe klein und damit die Gesamtzeit kurz. Nach oben ist er
 * gedeckelt, damit am Ende nicht ein einziger Sprung ueber Tausende von
 * Kacheln entsteht, der die Seite fuer einen Moment stehen laesst.
 */
function naechsterSchritt(gezeigt: number): number {
  return Math.min(Math.max(SPIELE_SCHRITT, Math.round(gezeigt * 0.35)), 1_200);
}

/**
 * Wie eine Stufe der Auszahlungstabelle heisst.
 *
 * Epic kennt drei Arten, und sie bedeuten voellig Verschiedenes:
 *
 *   rank        die Platzierung   -> "Top #500"
 *   value       erspielte Punkte  -> "8 Points"
 *   percentile  der obere Anteil  -> "Top 5 %"
 *
 * Hier stand fuer alle drei dasselbe: eine Raute und die Zahl. Bei einem
 * Skin-Cup, wo es den Gegenstand fuer acht Punkte gibt, las sich das als
 * "Platz 8" - der Betreiber hat darauf hingewiesen: "da steht Hashtag acht
 * bei mir, nicht acht Points, das macht schon einen grossen Unterschied."
 * Es ist auch keine Kleinigkeit: die eine Angabe ist fuer fast jeden
 * erreichbar, die andere fuer acht Teams weltweit.
 */
/*
 * Wie gross das Feld ist. Epic gibt hoechstens 10.000 Plaetze heraus; darueber hilft Epics Perzentil. Das ist abgerundet auf eine Stelle
 * (gemessen 16.11.2026, S42 FNCS Solos LCQ: EU 0,1 ab Platz 4.142 und 0,2 ab Platz 8.284; NAC 0,1/0,2/0,5/0,6/0,7 ab 1.425/2.850/7.124/8.549/9.974 - jeweils genau
 * Anteil x Feld). Rang / Perzentil am LETZTEN Platz ueberschaetzte deshalb bis aufs Doppelte (EU: 10.000 / 0,2 = 50.000 statt rund 41.400). Genau ist der
 * Platz, an dem das Perzentil auf einen neuen Wert springt: dort ist Rang = Perzentil x Feld.
 */
function feldGroesse(eintraege: Array<{ rank: number; percentile?: number }>): { zahl: number; genau: boolean } | null {
  if (!eintraege.length) return null;
  const sortiert = [...eintraege].sort((a, b) => a.rank - b.rank);
  if (sortiert.length < 10_000) return { zahl: sortiert[sortiert.length - 1].rank, genau: true };
  let vorher = -1; let schaetzung: number | null = null;
  for (const e of sortiert) {
    const p = e.percentile ?? 0;
    if (p > vorher && p > 0 && vorher >= 0) schaetzung = Math.round(e.rank / p);
    vorher = p;
  }
  return schaetzung ? { zahl: schaetzung, genau: false } : null;
}

function feldGroesseText(eintraege: Array<{ rank: number; percentile?: number }>, ort: string, t: (s: string) => string): string {
  const f = feldGroesse(eintraege);
  if (!f) return `${(10_000).toLocaleString(ort)}+`;
  return f.genau ? f.zahl.toLocaleString(ort) : `${t('etwa')} ${(Math.round(f.zahl / 100) * 100).toLocaleString(ort)}`;
}

function schwellenText(art: string, schwelle: number): string {
  if (art === 'percentile') return `Top ${(schwelle * 100).toFixed(0)} %`;
  if (art === 'value') return `${schwelle} Points`;
  return `Top #${schwelle}`;
}

/** Wie viele Zeilen je Schritt im Dokument stehen. */
/**
 * Wie viele Zeilen auf eine Seite duerfen.
 *
 * Zehntausend Plaetze auf einmal zu zeichnen laesst den Browser haengen -
 * jede Zeile ist aufklappbar und bringt ihr eigenes Innenleben mit. Mehr als
 * hundert steht deshalb bewusst nicht zur Wahl; darueber blaettert man.
 */
const ZEILEN_PRO_SEITE = [50, 100] as const;

/** Der Knopf zur Turnierkarte. Steht ueber und unter dem Leaderboard,
 *  damit man ihn nicht suchen muss. */
function KartenKnopf({ karte, aufVerstecken, mitInsel = false }: {
  karte: { id: string; titel: string; spiele?: string; bildTitel?: string;
    /** Eigenes Ziel - fuer die Karte, die es noch gar nicht gibt. */
    href?: string };
  /** Nur fuer Admins gesetzt - blendet die Karte oeffentlich aus. */
  aufVerstecken?: (id: string) => void;
  /** Mehrere Karten an einem Spieltag (Reload-Inseln): der Inselname unterscheidet sie. */
  mitInsel?: boolean;
}) {
  const t = useT();
  /*
   * Gestaltet wie die Spieltags-Kacheln daneben (Betreiber, 21.10.2026: "so sieht es haesslich aus, musst du selber wissen wie"): ein Kasten mit dem Kartenzeichen
   * links, "Karte" klein darueber und dem Namen gross, ein Pfeil rechts. Das Kreuz fuer den Admin sitzt unauffaellig in der Ecke und zeigt sich beim Darueberfahren.
   * Nur der Name des Turniers - ohne "Battle Royale" und ohne Tag (Betreiber, 28.9.2026); nur wenn ein Spieltag mehrere Karten hat (Reload-Inseln), steht der Inselname
   * klein darunter, sonst waeren sie nicht zu unterscheiden.
   */
  const name = karte.titel.split('·')[0].trim() || karte.bildTitel || t('Karte öffnen');
  const zusatz = karte.spiele ? `${t('Spiele')} ${karte.spiele}` : (mitInsel && karte.bildTitel ? karte.bildTitel : '');
  return (
    <span className="group relative inline-flex">
      <a href={karte.href ?? `/maps?id=${encodeURIComponent(karte.id)}`}
        className="flex min-w-[260px] max-w-[420px] items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900/40 py-2.5 pl-2.5 pr-4
                   transition hover:border-sky-500 hover:bg-sky-950/30">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-sky-500/15 text-sky-400">
          <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M2.5 5.5 7.5 3l5 2.5L17.5 3v11.5L12.5 17l-5-2.5L2.5 17z" />
            <path d="M7.5 3v11.5M12.5 5.5V17" />
          </svg>
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500"><T>Karte</T></span>
          <span className="block truncate text-sm font-bold text-slate-100">{name}</span>
          {zusatz && <span className="block truncate text-[11px] text-sky-400/80">{zusatz}</span>}
        </span>
        <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-sky-400" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M7 4l6 6-6 6" />
        </svg>
      </a>
      {aufVerstecken && (
        // Verstecken, nicht loeschen: Formen und Zuordnung bleiben erhalten und die Karte laesst sich im Editor jederzeit wieder hervorholen.
        <button type="button" onClick={() => aufVerstecken(karte.id)}
          title={t('Öffentlich ausblenden — die Karte bleibt erhalten')}
          className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-md text-[12px] leading-none text-slate-600 opacity-0
                     transition hover:bg-rose-950 hover:text-rose-300 group-hover:opacity-100 focus:opacity-100">
          ×
        </button>
      )}
    </span>
  );
}

export default function CupSeite({ params }: { params: Promise<{ id: string }> }) {
  const t = useT();
  // In dieser Next-Version sind Routen-Parameter ein Promise.
  const { id } = use(params);

  const [cup, setCup] = useState<Cup | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [region, setRegion] = useState<string>('');
  /*
   * Was in der Adresse steht, wenn die Seite geoeffnet wird.
   *
   * Einmal beim Aufbau gelesen und danach nicht mehr: wer auf der Seite
   * selbst eine andere Region oder einen anderen Spieltag waehlt, soll nicht
   * gleich wieder auf den Wunsch aus der Adresse zurueckgeworfen werden.
   */
  /*
   * Die Adresse ueber den Router lesen, nicht ueber window.location.
   *
   * Bei einem Klick in der Cup-Liste wechselt Next die Seite, bevor die
   * Adresszeile umgestellt ist - window.location zeigte hier also noch
   * "/events", ohne Region, und die Seite suchte sich selbst eine aus: die
   * mit dem laufenden Fenster. Der Betreiber: "wenn ich Europa druecke,
   * kommt Europa, egal ob in Brasilien ein Cup live ist."
   */
  const suchParameter = useSearchParams();
  const [ausAdresse] = useState(() => ({
    region: suchParameter?.get('region') ?? '',
    fenster: suchParameter?.get('fenster') ?? '',
  }));
  /** Der Wunsch aus der Adresse gilt genau einmal. */
  const adresseVerbraucht = useRef(false);
  const [fenster, setFenster] = useState<Fenster | null>(null);

  const [tabelle, setTabelleRoh] = useState<Eintrag[]>([]);
  /*
   * Namen nie als Zahlencode (Betreiber, 9.11.2026: "0c25deec + 1ac6b982" statt der Spieler, mitten im Cup ohne Neuladen). Bremst Epic die Namensabfrage,
   * schickt der Server fuer diese Konten nur die gekuerzte Id. Was diese Seite einmal als echten Namen gesehen hat, bleibt deshalb hier gemerkt und ersetzt
   * den Code - in der Bestenliste und in allen Statistik-Kacheln.
   */
  const bekannteNamen = useRef(new Map<string, string>());
  const nurCode = (name: string | undefined, id: string | undefined) => !!id && !!name && name === id.slice(0, 8);
  const namenFlicken = useCallback((liste: Eintrag[]) => liste.map((e) => {
    let anders = false;
    const players = e.players.map((p) => {
      if (!p.id) return p;
      if (!nurCode(p.name, p.id)) { bekannteNamen.current.set(p.id, p.name); return p; }
      const alt = bekannteNamen.current.get(p.id);
      if (alt) { anders = true; return { ...p, name: alt }; }
      return p;
    });
    return anders ? { ...e, players } : e;
  }), []);
  const setTabelle = useCallback((liste: Eintrag[]) => setTabelleRoh(einmalJeTeam(namenFlicken(liste))), [namenFlicken]);
  const statNamenFlicken = useCallback((listen: Bestenliste[]) => listen.map((b) => {
    const flick = (pl: StatPlatz) => {
      if (!pl.ids?.length) return pl;
      let anders = false;
      const spieler = pl.spieler.map((n, i) => {
        const id = pl.ids[i];
        if (!nurCode(n, id)) { if (id && n) bekannteNamen.current.set(id, n); return n; }
        const alt = bekannteNamen.current.get(id);
        if (alt) { anders = true; return alt; }
        return n;
      });
      return anders ? { ...pl, spieler } : pl;
    };
    return { ...b, plaetze: b.plaetze.map(flick), alle: (b.alle ?? []).map(flick) };
  }), []);
  const { sprache } = useSprache();
  const ort = ortVon(sprache);
  const [stand, setStand] = useState('');
  /** Die Turnierstatistik - nur zu einem Finale. */
  const [statistik, setStatistik] = useState<Bestenliste[]>([]);
  const [mehrKacheln, setMehrKacheln] = useState(false);
  const [ueberblick, setUeberblick] = useState<Ueberblick | null>(null);
  /** Wann Epic die Bestenliste zuletzt fortgeschrieben hat - "zuletzt aktualisiert". */
  const [statistikStand, setStatistikStand] = useState<string | null>(null);
  /** Die Teamwerte waren nicht zu holen: dann steht ein Hinweis da statt "leer", und nach 10 Sekunden geht es noch einmal los. */
  const [statistikFehlt, setStatistikFehlt] = useState(false);
  /** Ob die Kacheln (cup-stats) schon geantwortet haben - vorher zeigt ein Solo-Cup nicht die alte Uebersicht an ihrer Stelle. */
  const [statistikDa, setStatistikDa] = useState(false);
  const [statistikVersuch, setStatistikVersuch] = useState(0);
  /*
   * Von Hand neu laden (Betreiber, 27.10.2026: "fuer die VIPs ein kleines Reload-Zeichen neben Alle und Freunde - da druecke ich drauf und der ganze Cup mit Statistik, Matches und
   * Leaderboard geht auf den neuesten Stand, und die Uhrzeit wird auch neu"). neuNr stoesst Spielerwerte und Statistik an, handFrischBis laesst die Abrufe der naechsten
   * Sekunden an der Zwischenspeicherung vorbei (frisch=1), handStand ist die Uhrzeit des letzten Knopfdrucks.
   */
  const [neuNr, setNeuNr] = useState(0);
  const [handLaedt, setHandLaedt] = useState(false);
  const [handStand, setHandStand] = useState<number | null>(null);
  const handFrischBis = useRef(0);
  const spielerNeuGesehen = useRef(0);
  /** Die Gesamtwertung aller Tage eines mehrtaegigen Finales ist gewaehlt (Kachel "Kumulativ"). */
  const [kumAktiv, setKumAktiv] = useState(false);
  /**
   * Spieltage, zu denen bewusst keine Karte angeboten wird.
   *
   * Bei dreihundert Duos im Finale ergibt eine Karte keinen Sinn mehr -
   * der Admin nimmt das Angebot dort weg. Gespeichert wird nur die
   * Fenster-Kennung; zurueckholen laesst es sich jederzeit.
   */
  const [ohneKarte, setOhneKarte] = useState<string[]>([]);

  /*
   * Die einzelnen Runden des Spieltags.
   *
   * Der Betreiber wollte "Matches, dass man da draufdruecken kann, dann
   * sieht man, welcher Platz welcher Spieler in welchem Game wurde - plus
   * man kann die Match ID kopieren". Genau das steht hier.
   *
   * Geladen wird erst auf Verlangen: dafuer muss die ganze Bestenliste
   * geholt werden, weil Epic die Rundenlisten an die Teams haengt und nicht
   * an die Runden. Das jedes Mal beim Oeffnen einer Eventseite zu tun,
   * waere Arbeit fuer nichts.
   */
  const [spiele, setSpiele] = useState<Spiel[] | null>(null);
  const [absageFehler, setAbsageFehler] = useState('');
  const [spieleLaedt, setSpieleLaedt] = useState(false);
  const [offenesSpiel, setOffenesSpiel] = useState<string | null>(null);
  /** Match-ID -> Nummer der Replay-Seite, fuer die Matches dieses Spieltags mit mindestens 80 Spielern. */
  const [matchSeiten, setMatchSeiten] = useState<Record<string, number>>({});
  /**
   * Wie viele Runden gerade gezeigt werden.
   *
   * An einem Qualifikationstag sind es hunderte. Frueher standen sechzig da
   * und darunter ein Knopf "alle anzeigen" - der Betreiber wollte keinen
   * Knopf, sondern dass die Liste von allein weiterwaechst. Sie tut das
   * jetzt in kleinen Schritten, damit das Zeichnen die Seite nicht
   * blockiert, waehrend man schon liest.
   */
  const [sichtbareSpiele, setSichtbareSpiele] = useState(ERSTE_SPIELE);
  /** Wie gross die Bestenliste war, als die Runden geholt wurden. */
  const [spieleBasis, setSpieleBasis] = useState(0);
  /**
   * Stiess die Bestenliste an ihre Grenze, als die Runden gebaut wurden?
   *
   * Dann fehlen in jeder Aufstellung die Teams, die im Tagesranking hinter
   * den zehntausend liegen - auch dort, wo keine Luecke zu sehen ist.
   */
  const [spieleFeldGrenze, setSpieleFeldGrenze] = useState(false);
  /** Suche innerhalb der Runden - Sieger oder irgendein Mitspieler. */
  const [spielSuche, setSpielSuche] = useState('');
  /** Der Fuss der Rundenliste - daran haengt das Nachladen beim Scrollen. */
  const mehrRef = useRef<HTMLDivElement | null>(null);
  /** Alle Lobbys, nur die laufenden oder nur die beendeten. */
  const [spielFilter, setSpielFilter] = useState<'alle' | 'live' | 'fertig'>('alle');
  /*
   * Ein Sekundentakt fuer die laufenden Lobbys.
   *
   * Die Dauer wird nicht aus der Antwort uebernommen, sondern aus dem
   * hergeleiteten Beginn gerechnet - sonst stuende dort eine Zahl, die beim
   * Laden der Seite stimmte und danach stehenblieb.
   */
  const [jetzt, setJetzt] = useState(() => Date.now());

  /*
   * Was gerade zu sehen ist.
   *
   * Vorher stand alles untereinander: Bestenliste, Runden und
   * Turnierstatistik auf einer sehr langen Seite. Der Betreiber wollte es
   * wie bei der Quelle, die er sonst benutzt - eine Leiste, in der man
   * auswaehlt, statt alles gleichzeitig zu sehen.
   */
  const [reiter, setReiter] =
    useState<'liste' | 'runden' | 'spieler' | 'teams' | 'streams'
      | 'about' | 'archiv' | 'preis' | 'weg' | 'karte'>(() => {
      const r = suchParameter?.get('reiter') ?? '';
      // Ein Spieler aus der Adresse (?spieler=<Konto>, z. B. vom Discord-Knopf "Open on thecomphub.com") oeffnet gleich seine Team Stats.
      if (/^[0-9a-f]{32}$/i.test(suchParameter?.get('spieler') ?? '')) return 'teams';
      return (['runden', 'spieler', 'teams', 'streams', 'about', 'archiv', 'preis', 'weg', 'karte'] as const).find((x) => x === r) ?? 'liste';
    });
  /*
   * Was man auf der Seite waehlt, steht auch in der Adresse (Betreiber, 7.11.2026: "wenn ich auf Europa druecke, soll sich die URL aendern - neu laden und ich bin
   * immer noch auf Europa"). Region, Spieltag und Reiter; ohne neuen Eintrag im Verlauf, damit "Zurueck" weiter zur vorigen Seite fuehrt.
   */
  useEffect(() => {
    if (typeof window === 'undefined' || !region) return;
    const u = new URL(window.location.href);
    const setze = (k: string, v: string | undefined) => { if (v) u.searchParams.set(k, v); else u.searchParams.delete(k); };
    setze('region', region);
    if (fenster?.windowId && (fenster.region ?? region).toUpperCase() === region.toUpperCase()) setze('fenster', fenster.windowId);
    setze('reiter', reiter === 'liste' ? undefined : reiter);
    if (u.href !== window.location.href) window.history.replaceState(window.history.state, '', u.href);
  }, [region, fenster, reiter]);
  // Spieler, der unter "Team Stats" gleich offen sein soll - aus der Vollansicht einer Kennzahl der Player Stats ("Check details").
  const [detailStart, setDetailStart] = useState<{ id: string; name: string } | null>(() => {
    const sp = suchParameter?.get('spieler') ?? '';
    return /^[0-9a-f]{32}$/i.test(sp) ? { id: sp.toLowerCase(), name: suchParameter?.get('name') ?? '' } : null;
  });

  /*
   * Das Archiv zu diesem Cup - Fotos und Videos vom Event (lib/galerie).
   *
   * Der Reiter erscheint, sobald etwas drin ist; der Admin sieht ihn immer,
   * um dort hochzuladen. Gezaehlt wird gleich beim Aufbau, damit der Reiter
   * nicht erst nach einem Klick auftaucht.
   */
  const [archivAnzahl, setArchivAnzahl] = useState(0);
  useEffect(() => {
    let weg = false;
    fetch(`/api/galerie?cup=${encodeURIComponent(id)}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => { if (!weg) setArchivAnzahl(Array.isArray(j?.eintraege) ? j.eintraege.length : 0); })
      .catch(() => { /* dann ohne Reiter, bis der Admin etwas hochlaedt */ });
    return () => { weg = true; };
  }, [id]);

  /*
   * Wer bei diesem Spieltag mitspielen darf.
   *
   * Steht in Epics Ereignisdaten, aber als Kennungen; /api/cup-quali
   * uebersetzt sie. Geholt wird erst, wenn der Reiter offen ist - die meisten
   * schauen ihn nie an, und die Anfrage geht zu Epic.
   */
  const [quali, setQuali] = useState<Array<{ art: string; text: string }> | null>(null);
  /** "Show rules" unter About - die Teilnahmebedingungen, eingeklappt. */
  const [regelnOffen, setRegelnOffen] = useState(false);
  /** Name und Bild der Reload-Insel des Spieltags (lib/inseln, /api/karten-bild). */
  const [insel, setInsel] = useState<{ code: string; titel: string; bildId: string } | null>(null);
  const [aboutJetzt, setAboutJetzt] = useState(0);
  useEffect(() => {
    if (reiter !== 'about' || quali || !fenster) return;
    const p = new URLSearchParams({
      event: fenster.eventId, window: fenster.windowId,
    });
    fetch(`/api/cup-quali?${p.toString()}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => setQuali(Array.isArray(j?.zeilen) ? j.zeilen : []))
      .catch(() => setQuali([]));
  }, [reiter, quali, fenster]);

  // About: die Insel eines Reload-Spieltags mit Namen und Karte. Die Seite
  // besorgt sie selbst aus den Spieldateien, wenn es sie noch nicht gibt.
  useEffect(() => {
    // Auch fuer die Kachel "Map" oben (8.11.2026), nicht nur unter About.
    if (!fenster) return;
    const id = setTimeout(() => setAboutJetzt(Date.now()), 0);
    const code = inselAusPlaylist(fenster.playlist).schluessel;
    if (!code || code === 'BR' || insel?.code === code) return () => clearTimeout(id);
    let weg = false;
    fetch(`/api/karten-bild?insel=${encodeURIComponent(code)}`)
      .then((r) => r.json())
      .then((j) => { if (!weg && j?.ok) setInsel({ code, titel: j.titel, bildId: j.bildId }); })
      .catch(() => { /* dann ohne Kartenbild */ });
    return () => { weg = true; clearTimeout(id); };
  }, [reiter, fenster, insel?.code]);

  /*
   * Wer aus diesem Cup gerade sendet.
   *
   * Gefragt wird nur nach Kanaelen, die im Spielerprofil stehen - geraten
   * wird keiner. Aus einem Turniernamen den passenden Twitch-Kanal zu
   * erschliessen geht regelmaessig daneben, und ein fremder Stream unter
   * dem Namen eines Profis waere ein Fehler, den niemand bemerkt.
   */
  const [live, setLive] = useState<Record<string,
    { isLive: boolean; viewers: number; unbekannt?: boolean }> | null>(null);
  const [liveLaedt, setLiveLaedt] = useState(false);

  /*
   * Die Ordner der Multiview.
   *
   * Es sind dieselben, die auf der Startseite die Streams nebeneinander
   * legen (/api/dashboard). Wer hier auf das Plus drueckt, legt den Stream
   * genau dort ab - und findet ihn beim naechsten Aufruf der Multiview
   * wieder, ohne ihn noch einmal zu suchen.
   */
  const [ordner, setOrdner] = useState<Array<{
    id: string; name: string; streamers: Array<{ twitch: string; twitter: string }>;
  }> | null>(null);
  /** Zu welchem Kanal steht die Ordnerauswahl gerade offen? */
  const [ordnerFuer, setOrdnerFuer] = useState<string | null>(null);
  const [neuerOrdner, setNeuerOrdner] = useState('');
  const [ordnerStand, setOrdnerStand] = useState('');

  /** Der Titel am Plus - einmal uebersetzt statt in jeder Kachel. */
  const uebsOrdner = t('Zu einem Multiview-Ordner hinzufügen');

  /** Twitch-Kanaele je Spieler im Bearbeiten-Fenster. */
  const [twitchEntwurf, setTwitchEntwurf] = useState<string[]>([]);
  const [twitchVorschlag, setTwitchVorschlag] = useState<Record<number, Array<{
    login: string; name: string; live: boolean; bild: string; spiel: string;
  }>>>({});
  /** Was Twitch zur Suche gemeldet hat - meist nichts, sonst ein Grund. */
  const [twitchHinweis, setTwitchHinweis] = useState('');

  /*
   * Werte je einzelnem Spieler.
   *
   * Kommen aus den Replays, nicht aus dem Leaderboard - Epic zaehlt dort je
   * Team, und bei einem Duo waere nicht zu erkennen, wer die Elims geholt
   * hat. Auch das wird erst auf Verlangen geladen.
   */
  const [spielerWerte, setSpielerWerteRoh] = useState<{
    vorhanden: boolean; runden: number;
    /** Wie viele Runden dieser Spieltag insgesamt hat. */
    rundenGesamt?: number | null;
    /** Wann der Replay-Sammler zuletzt lief - siehe app/api/cup-spieler. */
    lauf?: { zeitpunkt?: string; art?: string; ok?: boolean; fehler?: string } | null;
    /** Ohne Replay-Werte: wie weit die Auswertung des Spieltags ist (null = noch nicht begonnen), und ob er Vorrang bekommen hat (lib/replayVorrang). */
    stand?: { ausgewertet: number; gesamt: number; offen?: number; ohneReplay?: number; zuletzt?: string | null } | null;
    /** Alles ausgewertet, aber die Tabelle fehlt noch: seit wann (letzter Schritt), ob das zu lange dauert und wann ihr Bau angestossen wurde. */
    tabelle?: { seit: string | null; zuLange: boolean; angestossen: string | null } | null;
    vorrang?: boolean;
    /** "szene": Werte der Szene-Quelle statt Replays (LAN, siehe app/api/cup-spieler). */
    quelle?: string;
    spieler: Array<{
      epicId: string; name: string; land: string; spiele: number;
      kills: number; knocks: number; tode: number; umgehauen: number;
      platz: number | null; partner: string[];
      assists?: number; damage?: number; damageTaken?: number;
      damageRatio?: number | null; genauigkeit?: number | null;
      clutch?: number | null;
      hits?: number; headshots?: number; mats?: number; builds?: number;
      distanz?: number; timeInStorm?: number; timeAlive?: number;
      /** Platz im ganzen Feld nach Kills (Replays). */
      rang?: number | null;
    }>;
    /** Gibt es zu diesem Spieltag Solo Clutch Points (aus den Server-Replays)? */
    clutch?: boolean;
    /** Wie viele Spieler es gibt - bei grossen Cups sind nur die besten 500 geladen. */
    gesamt?: number; gekuerzt?: boolean;
    /** Wann die Werte zuletzt gerechnet wurden (Replays). */
    aktualisiert?: string | null;
  } | null>(null);
  /* Auch unter Player Stats nie einen Zahlencode als Namen (Betreiber, 9.11.2026): die gemerkten Namen (siehe namenFlicken) ersetzen die gekuerzte Id. */
  const setSpielerWerte = useCallback((w: typeof spielerWerte) => {
    if (!w?.spieler?.length) { setSpielerWerteRoh(w); return; }
    const spieler = w.spieler.map((sp) => {
      if (!sp.epicId) return sp;
      if (sp.name && sp.name !== sp.epicId.slice(0, 8)) { bekannteNamen.current.set(sp.epicId, sp.name); return sp; }
      const alt = bekannteNamen.current.get(sp.epicId);
      return alt ? { ...sp, name: alt } : sp;
    });
    setSpielerWerteRoh({ ...w, spieler });
  }, []);
  /** Treffer der Suche auf dem Server - bei grossen Cups, siehe app/api/cup-spieler. */
  const [spielerTreffer, setSpielerTreffer] = useState<NonNullable<typeof spielerWerte>['spieler'] | null>(null);
  /** Die Stats im Hintergrund holen, wenn die Bestenliste steht. */
  const [vorladen, setVorladen] = useState(false);
  const [spielerLaedt, setSpielerLaedt] = useState(false);
  /** Die Spielerwerte waren nicht zu holen: Hinweis statt leerem Kasten, neuer Versuch nach 10 Sekunden. */
  const [spielerFehlt, setSpielerFehlt] = useState(false);
  const [spielerVersuch, setSpielerVersuch] = useState(0);
  const [spielerSuche, setSpielerSuche] = useState('');
  const [kopiert, setKopiert] = useState<string | null>(null);

  /** Was es zu gewinnen gibt - aus Epics Auszahlungstabelle. */
  const [preise, setPreise] = useState<{
    vorhanden: boolean; waehrung: string | null; gesamt: number | null;
    /*
     * Jede Stufe deckt eine Spanne von Plaetzen ab, nicht einen einzelnen.
     * "von" ist der erste, "schwelle" der letzte - siehe mitPlaetzen in
     * app/api/cup-preise.
     */
    geld: Array<{ art: string; schwelle: number; betrag: number;
      von?: number; plaetze?: number }>;
    gegenstaende: Array<{
      art: string; schwelle: number; name: string;
      kennung?: string; bild?: string | null; sorte?: string | null;
    }>;
    /** Wahr, wenn die Zahlen aus der gepflegten Datei stammen, nicht von Epic. */
    gepflegt?: boolean; quelle?: string | null; proPerson?: boolean;
    erlaeuterung?: string | null;
    wertung?: Array<{ was: string; schwelle: number; regel: string;
      punkte: number; jeStueck: boolean }>;
    /** Woher die Punktetabelle stammt: "epic", "replay" (aus der Replay-Auswertung) oder "epic-<Region>". */
    wertungQuelle?: string | null;
  } | null>(null);
  /**
   * Wie viele Punkte es voraussichtlich braucht.
   *
   * Epic nennt nur die Rangschwelle ("Top 300"). Die Punktzahl dazu kommt
   * aus den frueheren Ausgaben desselben Cups - gerechnet, nicht geraten.
   */
  const [qual, setQual] = useState<{
    schnitt: number | null; grundlage: number; schwelle?: number;
    /** Die Schwelle gilt fuer die Summe aller Tage dieser Runde (Round 1 Day 1 + Day 2). */
    kumuliert?: boolean;
    /** Was dieser Spieltag kostet - waehrend er laeuft der Stand von jetzt. */
    tatsaechlich?: number | null;
    /** Wahr, solange der Spieltag laeuft - dann ist "tatsaechlich" ein Zwischenstand. */
    laeuft?: boolean;
    /** Wahr, wenn die Schwelle aus dem Finalfeld gezaehlt wurde. */
    hergeleitet?: boolean;
    /** Schwelle = letzter Platz mit Belohnung (Skin-Cup); Ausgaben aus aehnlichen Cups statt aus demselben. */
    fuerBelohnung?: boolean; aehnlich?: boolean; ausVorlauf?: boolean; vortag?: boolean;
    /** Die Prognose waehrend des Spieltags und woraus sie besteht (app/api/qualifikation, mitteRechnen). */
    mitte?: number | null;
    mitteGrund?: { grenze: number; stand: number; spiele: number; vorab: number | null; hochgerechnet: number | null; anteil: number | null; gewicht: number; fertig: boolean } | null;
    mitteArt?: 'fest' | 'halbzeit' | 'einmal' | null;
    ausgaben: Array<{ windowId: string; datum: number; punkte: number | null; titel?: string | null }>;
    /** Gelernte Korrektur aus fertigen Spieltagen derselben Art: Punkte, als Anteil (andere Cup-Reihe als Vorlage) und woraus. */
    korrektur?: number; korrekturArt?: 'punkte' | 'anteil' | null;
    korrekturAus?: Array<{ windowId: string; prognose: number; tatsaechlich: number }>;
  } | null>(null);
  // Der letzte Platz, der noch eine Belohnung (Skin ...) bekommt - die Schwelle der Prognose bei Cups ohne Qualifikation.
  const belohnungsRang = useMemo(() => {
    const g = [...(preise?.gegenstaende ?? []), ...(preise?.geld ?? [])].filter((x) => x.art === 'rank' && x.schwelle >= 1);
    return g.length ? Math.max(...g.map((x) => x.schwelle)) : 0;
  }, [preise]);
  const belohnungsName = useMemo(() => {
    const g = (preise?.gegenstaende ?? []).filter((x) => x.art === 'rank' && x.schwelle === belohnungsRang);
    return g[0]?.name ?? null;
  }, [preise, belohnungsRang]);

  /*
   * Sofort statt Abfragetakt (Betreiber, 15.11.2026: "When the server has it, I want to see it on the page within 1 second"). Laeuft der Spieltag, haengt
   * die Seite am Datenstrom /api/live/stream (app/lib/useLiveFenster, lib/liveFenster): EIN Abruf im Server fragt Epic, und sobald er einen neuen Stand
   * hat, laedt die Seite Bestenliste, Matches und Quali-Linie nach - aus dem Speicher des Servers, ohne Anfrage bei Epic. Solange der Strom steht, ruhen
   * die Abfragetakte unten (5/10/60 s); bricht er ab, laufen sie wie bisher. liveV ist die Stand-Nummer (&sv=, gegen Zwischenspeicher auf dem Weg).
   */
  const [liveAn, setLiveAn] = useState(false);
  const [liveQualNr, setLiveQualNr] = useState(0);
  const liveV = useRef(0);
  const liveLaden = useRef<() => void>(() => {});
  const liveMatches = useRef<() => void>(() => {});

  useEffect(() => {
    let weg = false;
    /*
     * Auch ohne Epics Rangschwelle fragen.
     *
     * Vorher lief das nur, wenn "qualifiziert" gesetzt war - und das steht
     * bei den wenigsten Cups in Epics Auszahlungstabelle. Bei allen anderen
     * gab es gar keine Auskunft, obwohl sie sich herleiten laesst: wer in
     * der naechsten Runde antritt, ist der Kreis, der weitergekommen ist.
     * Die Schnittstelle zaehlt das selbst, wenn keine Schwelle mitkommt.
     */
    if (!fenster) { setQual(null); return undefined; }
    let uhr: number | undefined;
    /*
     * Solange der Spieltag laeuft, alle zwanzig Sekunden neu.
     *
     * Die Schnittstelle sagt mit "laeuft", ob ihre Zahl ein Zwischenstand
     * ist - dann wird sie im Takt der Bestenliste nachgeholt, auf jedem
     * Reiter, statt beim ersten Stand stehenzubleiben. Der Betreiber: "das
     * musst du live updaten und genauer updaten."
     */
    const holen = () => fetch(
      `/api/qualifikation?window=${encodeURIComponent(fenster.windowId)}`
      + `&region=${encodeURIComponent(fenster.region)}`
      + (fenster.qualifiziert ? `&schwelle=${fenster.qualifiziert}` : '')
      + (belohnungsRang ? `&belohnung=${belohnungsRang}` : '')
      + (liveV.current ? `&sv=${liveV.current}` : ''),
      { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => {
        if (weg) return;
        setQual(j?.vorhanden ? j : null);
        // Ein verborgener Tab fragt nicht - er holt beim Zurueckkommen nach.
        // Am Datenstrom: kein eigener Takt - der Strom meldet jeden neuen Stand (liveQualNr).
        if (j?.laeuft && !liveAn) uhr = window.setTimeout(() => {
          if (!document.hidden) { holen(); return; }
          const zurueck = () => {
            if (document.hidden) return;
            document.removeEventListener('visibilitychange', zurueck);
            if (!weg) holen();
          };
          document.addEventListener('visibilitychange', zurueck);
        }, 10_000);
      })
      .catch(() => {});
    holen();
    return () => { weg = true; if (uhr) window.clearTimeout(uhr); };
  }, [fenster, belohnungsRang, liveAn, liveQualNr]);

  /*
   * Finale ohne Weiterkommen (Betreiber, 18.11.2026: "for a final, either predict 1st place or nothing"): statt der Grenze die Punkte von Platz 1, aus
   * vergleichbaren frueheren Finals (app/api/sieger-prognose). ohneWeiterkommen sagt der Server - dann faellt die Grenz-Prognose weg, auch ohne Daten.
   */
  const [sieg, setSieg] = useState<{
    ohneWeiterkommen: boolean; vorhanden: boolean; wert: number | null; vorab: number | null; spiele: number;
    format: string; modus: string; grundlage: number; laeuft: boolean;
    finals: Array<{ windowId: string; titel: string | null; region: string | null; datum: number; punkte: number; spiele: number }>;
    live: { punkte: number; spiele: number; hochgerechnet: number | null; gewicht: number; fertig: boolean } | null;
  } | null>(null);
  useEffect(() => {
    let weg = false;
    if (!fenster || !/final/i.test(fenster.windowId) || fenster.qualifiziert) { setSieg(null); return undefined; }
    let uhr: number | undefined;
    const holen = () => fetch(`/api/sieger-prognose?window=${encodeURIComponent(fenster.windowId)}&region=${encodeURIComponent(fenster.region)}`
      + (liveV.current ? `&sv=${liveV.current}` : ''), { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => {
        if (weg) return;
        setSieg(j?.ohneWeiterkommen ? j : null);
        // Waehrend des Finales im Takt der Grenz-Prognose; am Datenstrom meldet liveQualNr jeden neuen Stand.
        if (j?.laeuft && !liveAn) uhr = window.setTimeout(() => { if (!document.hidden) holen(); }, 20_000);
      })
      .catch(() => {});
    holen();
    return () => { weg = true; if (uhr) window.clearTimeout(uhr); };
  }, [fenster, liveAn, liveQualNr]);

  /** Welcher Reiter im Preis-Block offen ist. */
  const [preisReiter, setPreisReiter] = useState<'preis' | 'wertung'>('preis');
  /** Wie viele Punkte ein Platz der Auszahlungstabelle gerade braucht (Rang -> Punkte), live aus Epics Bestenliste. */
  const [schwellen, setSchwellen] = useState<Record<string, number>>({});
  /** Welche Kennzahl in voller Laenge offen ist. */
  const [offeneListe, setOffeneListe] = useState<Bestenliste | null>(null);
  const [listenTiefe, setListenTiefe] = useState(50);
  /** Suchfeld der geoeffneten Kennzahl - bei tausenden Zeilen unverzichtbar. */
  const [listenSuche, setListenSuche] = useState('');
  const [listeLaedt, setListeLaedt] = useState(false);
  /** Wie viele Zeilen der offenen Liste gezeichnet sind - beim Scrollen mehr. */
  const [listenGezeigt, setListenGezeigt] = useState(500);

  /*
   * Ranked Cups: welche Rangstufe die Bestenliste zeigt.
   *
   * Der Betreiber: "Der Unreal Cup hat nicht die gleichen Spieler wie der
   * Bronze Cup" - ein Cup, acht Bestenlisten, und man soll waehlen koennen,
   * welche man sieht. Voreingestellt ist Unreal, die Stufe der Profis; die
   * Wahl bleibt beim Wechsel des Spieltags erhalten. Die Bestenliste des
   * Fensters selbst ist bei Ranked Cups leer (alle mit null Punkten),
   * deshalb geht jede Abfrage der Bestenliste ueber die Kennung der Stufe.
   */
  const [rang, setRang] = useState('Unreal');
  /**
   * Das Fenster, unter dessen Kennung die Bestenliste geholt wird: bei
   * Ranked Cups die gewaehlte Rangstufe, sonst das Fenster selbst. Auch
   * die Turnierstatistik und die Runden laufen darueber - der Betreiber:
   * "Most Victory Royales 2? Top 14 hat schon 8 Wins." Die kamen aus
   * Epics leerer Standardliste des Fensters, nicht aus der Rangstufe.
   */
  const lbFenster = useMemo<Fenster | null>(() => {
    if (!fenster?.raenge?.length) return fenster;
    const stufe = fenster.raenge.find((r) => r.name === rang)
      ?? fenster.raenge[fenster.raenge.length - 1];
    return { ...fenster, windowId: stufe.kennung };
  }, [fenster, rang]);

  const liveStrom = useLiveFenster(lbFenster?.eventId, lbFenster?.windowId, lbFenster?.status === 'live', LIVE_TEILE,
    useCallback((teil: LiveTeil, v: number) => {
      liveV.current = v;
      if (teil === 'leaderboard') liveLaden.current();
      else if (teil === 'matches') liveMatches.current();
      else setLiveQualNr((n) => n + 1);
    }, []), setLiveAn);

  /**
   * Eine Kennzahl oeffnen und dabei das ganze Feld nachladen.
   *
   * In der Uebersicht steckt je Kennzahl nur die Spitze - alle fuenfzehn in
   * voller Laenge mitzuschicken waeren bei einem grossen Cup mehrere
   * Megabyte bei jedem Aufruf. Beim Oeffnen wird deshalb genau diese eine
   * nachgeholt. Vorher standen dort hundert Zeilen, auch wenn "Alle"
   * gewaehlt war, und bei einem Cup mit zehntausend Teilnehmern sah das aus
   * wie ein Fehler.
   */
  const listeOeffnen = useCallback((b: Bestenliste) => {
    setOffeneListe(b); setListenTiefe(50); setListenSuche(''); setListenGezeigt(500);
    if (!lbFenster) return;
    setListeLaedt(true);
    /*
     * In zwei Stufen: erst tausend (wenige Sekunden), dann das ganze Feld.
     *
     * Die vollen zehntausend brauchen auf dem kostenlosen Host rund eine
     * Minute (hundert Seiten bei Epic, zehntausend Namen). Bis dahin standen
     * nur hundert da, auch unter "Alle" - der Betreiber: "wirklich alle ...
     * nicht nur 100".
     */
    const hole = (limit: number) => fetch(`/api/cup-stats?event=${encodeURIComponent(lbFenster.eventId)}`
      + `&window=${encodeURIComponent(lbFenster.windowId)}`
      + `&liste=${encodeURIComponent(b.schluessel)}&limit=${limit}&top=5`)
      .then((r) => r.json())
      .then((d) => {
        const voll = (d.bestenlisten ?? [])[0];
        if (voll?.alle?.length) {
          setOffeneListe((jetzt) => (jetzt && jetzt.schluessel === b.schluessel
            && voll.alle.length > jetzt.alle.length ? { ...jetzt, alle: voll.alle } : jetzt));
        }
      })
      .catch(() => { /* dann bleibt die kuerzere Liste stehen */ });
    void hole(1000).then(() => hole(10000)).finally(() => setListeLaedt(false));
  }, [lbFenster]);
  const [laedt, setLaedt] = useState(false);
  /** Der Spieltag, dessen ganze Liste gerade in der Tabelle steht. */
  const ganzGeladen = useRef('');
  const [suche, setSuche] = useState('');

  /*
   * Die Leaderboard-Optionen (Spalten + Seitenleiste), je Browser gemerkt. Vorgabe = das bisherige Bild. Gelesen wird gleich beim Aufbau aus dem
   * Speicher: die Tabelle und die Seitenleiste haengen an spaeter geladenen Daten, stehen also im Server-HTML noch nicht - daher kein Flackern beim Laden.
   */
  const lbOptLesen = () => {
    try {
      if (typeof window === 'undefined') return null;
      const roh = localStorage.getItem(LB_OPTIONEN_SCHLUESSEL);
      return roh ? JSON.parse(roh) as { spalten?: Partial<LbSpalten>; sidebarAus?: boolean } : null;
    } catch { return null; }
  };
  const [lbSpalten, setLbSpalten] = useState<LbSpalten>(() => {
    const j = lbOptLesen();
    return j?.spalten ? { ...LB_SPALTEN_STD, ...j.spalten } : LB_SPALTEN_STD;
  });
  const [lbSidebarAus, setLbSidebarAus] = useState<boolean>(() => lbOptLesen()?.sidebarAus === true);
  const [lbOptionenOffen, setLbOptionenOffen] = useState(false);
  /*
   * Wer in den Turnier-/Player-Stats-Kacheln unter der Maus steht, leuchtet in jeder Kachel blau auf, in der er vorkommt - wie bei den
   * Replay-Kacheln (StatKacheln). Vorher gab es das nur im fertigen Stand; bei einem laufenden Cup zeigt die Seite die Kacheln aus Epics
   * Werten, und die hatten das Hervorheben nicht. Gemerkt wird Epics Gesamtplatz des Teams - der ist in jeder Kachel derselbe.
   */
  const [statMarkiert, setStatMarkiert] = useState<number | null>(null);
  // Jede Aenderung an den Optionen je Browser merken.
  useEffect(() => {
    try { localStorage.setItem(LB_OPTIONEN_SCHLUESSEL, JSON.stringify({ spalten: lbSpalten, sidebarAus: lbSidebarAus })); } catch { /* voll oder gesperrt */ }
  }, [lbSpalten, lbSidebarAus]);
  /** "Letztes Match": in den Matches-Reiter wechseln und die neueste Lobby (laufend zuerst, sonst zuletzt beendet) gleich aufklappen. */
  const letztesMatchOeffnen = useCallback(() => {
    const neu = (spiele ?? []).filter((s) => !s.abgesagt).slice()
      .sort((a, b) => (Number(!!b.live) - Number(!!a.live)) || String(b.ende ?? '').localeCompare(String(a.ende ?? '')))[0];
    if (neu) setOffenesSpiel(neu.id);
    setReiter('runden');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [spiele]);

  /** Laeuft gerade eine tiefere Stufe der Bestenliste? */
  const [vertieft, setVertieft] = useState(false);
  /*
   * Laufende Nummer des Ladevorgangs.
   *
   * Sie entscheidet, wessen Ergebnis noch geschrieben werden darf - siehe
   * die Erklaerung im Ladevorgang selbst.
   */
  const laufNr = useRef(0);
  /** Der neueste Stand, den die Tabelle je Spieltag schon zeigte - aeltere Antworten (Zwischenspeicher) duerfen ihn nie ueberschreiben. */
  const neuesterStand = useRef<{ w: string; t: number }>({ w: '', t: 0 });
  /**
   * Die gepflegten Spielerprofile.
   *
   * Epic liefert keine Herkunft, und die einzige Rangliste, die welche fuehrt,
   * ordnet nachweislich falsch zu. Die Flagge kommt deshalb allein aus dem,
   * was von Hand eingetragen wurde - alles andere zeigt den Globus.
   */
  const [profile, setProfile] = useState<Record<string, Profil>>({});

  /* ------------------------------------------------------ Flaggen pflegen */

  /**
   * Welches Team steht gerade im Flaggenfenster?
   *
   * Epic liefert keine Herkunft, und die einzige Rangliste, die welche fuehrt,
   * ordnet nachweislich falsch zu. Wer sie kennt, traegt sie hier von Hand
   * ein - gespeichert wird zur Epic-Konto-Id, damit gleiche Namen nicht
   * durcheinandergeraten. Nur Flaggen: Namen bleiben, wie Epic sie fuehrt.
   */
  const [flaggenTeam, setFlaggenTeam] = useState<Eintrag | null>(null);
  const [flaggenEntwurf, setFlaggenEntwurf] = useState<string[]>([]);
  const [flaggen, setFlaggen] = useState<string[]>([]);
  const [flaggenSuche, setFlaggenSuche] = useState('');
  const [flaggenStand, setFlaggenStand] = useState('');
  const [offen, setOffen] = useState<number | null>(null);
  /** Karten je Spieltag, sofern der Admin welche hinterlegt hat. */
  /** Je Spieltag koennen mehrere Karten liegen - eine je Spielhaelfte. */
  const [istAdmin, setIstAdmin] = useState(false);
  const [karten, setKarten] = useState<Array<{ id: string; titel: string; spiele?: string;
    bildTitel?: string; eventId?: string; windowId: string; fremd?: boolean }>>([]);

  // ---- Cup finden ----------------------------------------------------
  useEffect(() => {
    let weg = false;
    (async () => {
      try {
        // Der Parameter heisst "modus", nicht "umfang". Mit dem falschen Namen
        // fiel die Abfrage auf "aktuell" zurueck und lieferte nur laufende und
        // kommende Cups - jeder beendete Cup galt dann als verschwunden.
        const r = await fetch('/api/cup-catalog?modus=alle');
        const d = await r.json();
        if (weg) return;
        if (!r.ok) throw new Error(d.error ?? 'nicht ladbar');
        // Alte Links auf Epics Eintrag der Globals fuehren zum einen Eintrag.
        const gesucht = id === GLOBALS_CUP_ALIAS ? GLOBALS_CUP_ID : id;
        const c = (d.cups as Cup[]).find((x) => x.id === gesucht);
        if (!c) {
          // Epic haelt vergangene Turniere nur wenige Tage vor. Der Satz nennt
          // deshalb nur, was sicher ist: hier liegt nichts vor.
          setFehler(t('Zu diesem Cup liegen keine Daten mehr vor.'));
          return;
        }
        setCup(c);
        const regionen = Object.keys(c.regionen);
        /*
         * Zuerst die Region aus der Adresse.
         *
         * Sie wurde bisher gar nicht gelesen: ein Klick auf "Europe" in einer
         * Cup-Kachel schickte zwar "?region=EU" mit, die Seite suchte sich
         * aber trotzdem selbst eine aus - meist die mit einem laufenden
         * Fenster, also eine ganz andere.
         */
        const gewuenscht = ausAdresse.region.trim().toUpperCase();
        if (gewuenscht && regionen.includes(gewuenscht)) {
          setRegion(gewuenscht);
        } else {
          // Sonst die Region mit laufendem Fenster, sonst die erste.
          const mitLive = regionen.find((r2) => c.regionen[r2].some((f) => f.status === 'live'));
          setRegion(mitLive ?? regionen[0] ?? '');
        }
      } catch (e) { if (!weg) setFehler((e as Error).message); }
    })();
    return () => { weg = true; };
  }, [id]);

  // ---- Spieltag waehlen ----------------------------------------------
  // Welche Spieltage haben eine Karte? Wird regelmaessig nachgeschaut, damit
  // eine frisch veroeffentlichte Karte ohne Neuladen der Seite auftaucht.
  useEffect(() => {
    if (!cup) return;
    let weg = false;
    // Ob hier der Admin sitzt, aendert sich nicht im Takt - einmal fragen.
    fetch('/api/auth/check-admin').then((r) => r.json())
      .then((j) => { if (!weg) setIstAdmin(j.isAdmin === true); }).catch(() => {});
    const holen = () => {
      fetch('/api/turnier-karten')
        .then((r) => r.json())
        .then((d) => {
          if (weg) return;
          const nach: typeof karten = [];
          for (const k of d.karten ?? []) {
            if (!k.windowId || !k.oeffentlich) continue;
            nach.push({
              id: k.id, titel: k.titel, spiele: k.spiele, bildTitel: k.bildTitel,
              eventId: k.eventId, windowId: k.windowId,
              // Landepunkte von Noble oder Vital (Automatik oder "Generate map") - sie weichen der eigenen Drop-Karte (lib/dropKarte).
              fremd: Boolean(k.automatisch) || (k.spots ?? []).some((sp: { quelle?: string }) => sp.quelle === 'noble' || sp.quelle === 'vital'),
            });
          }
          // Nach dem Inselnamen sortieren, damit die Reihenfolge bleibt.
          nach.sort((a, b) => (a.bildTitel ?? a.titel)
            .localeCompare(b.bildTitel ?? b.titel, 'de', { numeric: true }));
          setKarten(nach);
        })
        .catch(() => {});
    };
    holen();
    // Eine Minute, und nur bei sichtbarem Tab: frueher alle zwanzig
    // Sekunden, von jedem Zuschauer - siehe app/lib/takt.
    const stopp = sichtbarerTakt(holen, 60_000);
    return () => { weg = true; stopp(); };
  }, [cup]);

  /*
   * Welche Karten gehoeren zu einem Spieltag?
   *
   * Zuerst die, die unter genau diesem Spieltag gespeichert sind. Sonst gilt
   * eine Karte fuer das ganze Turnier: bei einem LAN (Globals, EWC) fuer
   * jeden Tag desselben Events, bei den Globals zusaetzlich fuer den zweiten
   * Katalogeintrag "FNCS Global Championship". Der Betreiber (26.9.2026):
   * "wieso die nicht einfach automatisch da ist ... fuer beide die gleiche
   * Map". Bei gewoehnlichen Cups bleibt es beim einzelnen Spieltag - dort
   * teilen sich Woche 1 bis 4 eine Event-Kennung, sind aber eigene Finals.
   */
  const kartenFuer = useCallback((f: { eventId: string; windowId: string }) => {
    const eigene = karten.filter((k) => k.windowId === f.windowId);
    if (eigene.length) return eigene;
    /*
     * Von anderen Tagen geborgte Karten: hoechstens eine je Insel.
     *
     * Bei Reload standen unter Tag 3 vier Knoepfe (zweimal Slurpush, zweimal
     * Stronghold), weil die Karten von Tag 1 und Tag 2 beide dazukamen. Der
     * Betreiber (11.10.2026): "es hat in Reload maximal zwei verschiedene
     * Karten, vier ist unmoeglich." Je Insel gilt die zuletzt gespeicherte; die
     * Liste ist nach Inselnamen sortiert, also bleibt die erste je Name stehen.
     */
    const jeInsel = (liste: typeof karten) => {
      const gesehen = new Set<string>();
      return liste.filter((k) => {
        const schluessel = (k.bildTitel ?? k.titel).toLowerCase();
        if (gesehen.has(schluessel)) return false;
        gesehen.add(schluessel);
        return true;
      });
    };
    if (istGlobalsEvent(f.eventId, f.windowId)) {
      return jeInsel(karten.filter((k) => istGlobalsEvent(k.eventId, k.windowId)));
    }
    if (cup?.global) return jeInsel(karten.filter((k) => k.eventId === f.eventId));
    return [];
  }, [karten, cup]);

  const kartenHier = useMemo(() => (fenster ? kartenFuer(fenster) : []), [fenster, kartenFuer]);

  /*
   * Die eigene Drop-Karte (Betreiber, 18.11.2026): bei jedem Spieltag mit einer einzigen Lobby (Finale, Last-Chance-Lobby, Heat ...) die Landepunkte aus den
   * eigenen Replays - vorher als Prognose, ab dem ersten gelesenen Spiel mit den echten Landungen (lib/dropKarte). Waehrend des Spieltags jede Minute neu.
   */
  const [dropStand, setDrop] = useState<DropKarte | null>(null);
  /** Fuer welchen Spieltag die Antwort schon da ist - bis dahin bleibt ein Reiter "Karte" aus der Adresse stehen. */
  const [dropFuer, setDropFuer] = useState('');
  useEffect(() => {
    if (!fenster) return undefined;
    // Nur fuer den Admin (Betreiber, 18.11.2026: nicht freigegeben) - alle anderen sehen wie vorher die Noble-/Hand-Karten oder den Hinweis.
    if (!istAdmin) { setDrop(null); setDropFuer(fenster.windowId); return undefined; }
    let weg = false;
    const w = fenster.windowId; const r = fenster.region;
    const holen = () => {
      fetch(`/api/drop-karte?window=${encodeURIComponent(w)}&region=${encodeURIComponent(r)}`)
        .then((x) => (x.ok ? x.json() : null))
        .then((j: DropAntwort | null) => { if (!weg) { setDrop(j && j.einzel && j.teams.length ? j : null); setDropFuer(w); } })
        .catch(() => { if (!weg) setDropFuer(w); });
    };
    holen();
    const stopp = fenster.status === 'live' ? sichtbarerTakt(holen, 60_000) : () => {};
    return () => { weg = true; stopp(); };
  }, [fenster, istAdmin]);
  // Nur die Antwort zu genau diesem Spieltag (beim Wechsel steht kurz noch die alte im Zustand).
  const drop = istAdmin && dropStand && fenster && dropStand.windowId === fenster.windowId ? dropStand : null;


  /**
   * Eine Karte oeffentlich ausblenden.
   *
   * Sie wird nicht geloescht - Formen und Zuordnung bleiben erhalten. Im
   * Karteneditor steht sie weiter in der Liste und laesst sich dort wieder
   * sichtbar schalten.
   */
  const verstecke = useCallback((id: string) => {
    fetch('/api/turnier-karten', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, oeffentlich: false }),
    }).then(() => {
      setKarten((alt) => alt.filter((k) => k.id !== id));
    }).catch(() => {});
  }, []);

  const tage = useMemo(
    () => (cup && region ? cup.regionen[region] ?? [] : []),
    [cup, region]);

  // Kumulativ: die Tage eines mehrtaegigen Finales zusammen - gewaehlt nur, wenn mindestens ein Tag gespielt wird oder gespielt ist.
  const kumTage = useMemo(() => kumTageVon(tage), [tage]);
  const kumDa = kumTage.length > 1 && kumTage.some((x) => x.status !== 'kommt');
  const kumLetzter = useMemo(() => [...kumTage].reverse().find((x) => x.status !== 'kommt') ?? kumTage[0], [kumTage]);
  /** Die Fensterkennungen, ueber die gerechnet wird - null, solange ein einzelner Tag gewaehlt ist. */
  const summenFenster = useMemo(() => (kumAktiv && kumDa ? kumTage.filter((x) => x.status !== 'kommt').map((x) => x.windowId) : null), [kumAktiv, kumDa, kumTage]);
  const summenText = summenFenster ? summenFenster.map(encodeURIComponent).join(',') : '';

  /**
   * Wie heisst welches Spielfenster?
   *
   * "Tag 1, Tag 2, Tag 3" durchzuzaehlen war falsch: bei der Performance
   * Evaluation liegen zwei Fenster am selben Abend - von 18 bis 20 Uhr die
   * Vorrunde und von 21 bis 23 Uhr das Finale desselben Spieltags. Als
   * "Tag 1" und "Tag 2" gelesen sah das aus wie zwei Turniertage.
   *
   * Epic sagt die Gliederung selbst, sie steht in der Kennung des Fensters:
   * "S42_PerformanceEvaluation_Event1Round2_EU" ist Event 1, Runde 2. Wo das
   * fehlt, wird nach Kalendertag gruppiert - zwei Fenster am selben Tag sind
   * zwei Runden dieses Tages, nicht zwei Tage.
   */
  const fensterNamen = useMemo(() => {
    const ausKennung = (w: string) => {
      const m = w.match(/Event(\d+)Round(\d+)/i);
      return m ? { tag: +m[1], runde: +m[2] } : null;
    };

    const gelesen = tage.map((f) => ausKennung(f.windowId));
    const gliederung: Array<{ tag: number; runde: number }> = gelesen.every(Boolean)
      ? gelesen as Array<{ tag: number; runde: number }>
      : (() => {
        // Ohne Kennung: nach Kalendertag buendeln.
        const tagNr = new Map<string, number>();
        return tage.map((f) => {
          const schluessel = new Date(f.begin).toDateString();
          if (!tagNr.has(schluessel)) tagNr.set(schluessel, tagNr.size + 1);
          const tagIndex = tagNr.get(schluessel)!;
          const runde = tage.filter((g) =>
            new Date(g.begin).toDateString() === schluessel && g.begin <= f.begin).length;
          return { tag: tagIndex, runde };
        });
      })();

    /** Wie viele Runden hat dieser Tag insgesamt? */
    const rundenJeTag = new Map<number, number>();
    for (const g of gliederung) {
      rundenJeTag.set(g.tag, Math.max(rundenJeTag.get(g.tag) ?? 0, g.runde));
    }

    // Feste Namen, wo es welche gibt - die Globals: Kumulativ, Day 1, Day 2.
    if (tage.length && tage.every((f) => f.anzeige)) {
      // Die letzte Runde eines Events ist dessen Finale ("Event1Round2" bei zwei Runden) - Epic kennzeichnet das nicht (Betreiber, 10.11.2026: "sag ob Finale oder nicht").
      const letzteRunde = new Map<string, number>();
      for (const f of tage) { const m = /Event(\d+)Round(\d+)/i.exec(f.windowId); if (m) letzteRunde.set(m[1], Math.max(letzteRunde.get(m[1]) ?? 0, Number(m[2]))); }
      return tage.map((f) => {
        const m = /Event(\d+)Round(\d+)/i.exec(f.windowId);
        const finale = f.istFinale || (!!m && Number(m[2]) > 1 && Number(m[2]) === letzteRunde.get(m[1]));
        return { finale, haupt: t(f.anzeige ?? ''), neben: finale ? t('Finale') : '' };
      });
    }

    /*
     * Die Gliederung aus Epics Kennung, wo sie eine hat - wie bei Fortnite
     * Tracker: "Qualifier 1" und darunter "Day 1 Round 1", "Round 2" ...
     * Der Betreiber (29.9.2026): es gibt mehrere Qualifier, "nicht einfach
     * verschiedene Tage".
     */
    const gegliedert = tage.map((f) => {
      const w = f.windowId;
      const q = /Qual(\d+)Round(\d+)(?:Day(\d+))?/i.exec(w);
      if (q) return { finale: false, haupt: `Qualifier ${q[1]}`, neben: `${q[3] ? `${t('Tag')} ${q[3]} ` : ''}${t('Runde')} ${q[2]}` };
      const h = /Heats?Stage_Heat(\d+)|_Heat(\d+)/i.exec(w);
      if (h) return { finale: false, haupt: `Heat ${h[1] ?? h[2]}`, neben: '' };
      if (/LastChanceQualifier/i.test(w)) return { finale: false, haupt: 'Last Chance', neben: 'Qualifier' };
      // Die Finalrunde der Last Chance heisst bei Epic "Lobby" - hier Finale (Betreiber, 19.10.2026).
      if (/LastChanceLobby/i.test(w)) return { finale: true, haupt: 'Last Chance', neben: t('Finale') };
      // Cash Cups und Co.: jeder Termin ist ein eigener Cup, kein Tag (Betreiber, 7.11.2026).
      // Events mit mehreren Runden (Performance Cup "Event2Round1", Victory Cups "Event1_Round2"): "Event 2" und darunter "Round 1" bzw. "Round 2 · Finals".
      const er = /Event(\d+)_?Round(\d+)/i.exec(w);
      if (er) {
        const letzte = Math.max(...tage.map((g) => { const x = /Event(\d+)_?Round(\d+)/i.exec(g.windowId); return x && x[1] === er[1] ? Number(x[2]) : 0; }));
        const fin = f.istFinale || (Number(er[2]) > 1 && Number(er[2]) === letzte);
        return { finale: fin, haupt: `Event ${er[1]}`, neben: `${t('Runde')} ${er[2]}${fin ? ` · ${t('Finale')}` : ''}` };
      }
      const ev = /_Event(\d+)(?:_|$)/i.exec(w);
      // Wie bei Fortnite Tracker "Event 1", "Event 2" (Betreiber, 14.11.2026: offene Cups mit einer Runde sind keine Finals).
      if (ev) return { finale: false, haupt: `Event ${ev[1]}`, neben: '' };
      const fd = /_Final_Day(\d+)/i.exec(w);
      if (fd) return { finale: true, haupt: t('Finale'), neben: `${t('Tag')} ${fd[1]}` };
      return null;
    });
    if (tage.length && gegliedert.every(Boolean)) return gegliedert as Array<{ finale: boolean; haupt: string; neben: string }>;

    return tage.map((f, i) => {
      const g = gliederung[i];
      const gesamt = rundenJeTag.get(g.tag) ?? 1;
      // Die letzte Runde eines Tages ist dessen Finale - so ist die
      // Performance Evaluation aufgebaut, und Epics eigenes Kennzeichen
      // steht bei diesen Fenstern nicht. Hat ein Tag nur eine Runde, gibt
      // es nichts zu unterscheiden und die Zeile bleibt leer.
      const finale = f.istFinale || (gesamt > 1 && g.runde === gesamt);
      return {
        finale,
        // Bei einem einzigen Spieltag steht dort nur "Spieltag" - ein Wort,
        // das nichts sagt. Dann bleibt die Zeile leer und das Datum spricht
        // fuer sich.
        haupt: rundenJeTag.size > 1
          ? `${t('Tag')} ${g.tag}` : (tage.length > 1 ? t('Spieltag') : ''),
        neben: gesamt > 1
          ? `${t('Runde')} ${g.runde}${finale ? ` · ${t('Finale')}` : ''}`
          : (f.istFinale ? t('Finale') : ''),
      };
    });
  }, [tage, t]);

  /**
   * Zu jedem Finale steht eine Karte bereit - auch wenn keine gespeichert ist.
   *
   * Sonst muesste der Admin erst eine anlegen, bevor sich ueberhaupt jemand
   * eintragen kann, und bis dahin sieht niemand etwas. Der Weg fuehrt in den
   * Editor auf genau diesen Spieltag; dort liegt die Formvorlage bereit und
   * die Teamliste holt sich selbst, sobald Epic die ersten Qualifizierten
   * kennt. Gespeichert wird erst, wenn wirklich jemand etwas verteilt.
   *
   * Nur fuer die Regionen, fuer die auch Karten gemacht werden - anderswo
   * waere es ein Knopf, hinter dem nie jemand etwas eintraegt.
   */
  const kartenZumZeigen: Array<{ id: string; titel: string; spiele?: string;
    bildTitel?: string; href?: string }> = useMemo(() => {
    if (kartenHier.length || !fenster) return kartenHier;
    if (!KARTEN_REGIONEN.includes(fenster.region)) return kartenHier;

    /*
     * Massgeblich ist dasselbe Kennzeichen, das auch die Beschriftung des
     * Spieltags benutzt - nicht Epics Feld allein. Beim Performance Cup und
     * bei den Reload-Cups steht dort naemlich nichts, obwohl die letzte
     * Runde des Tages sehr wohl das Finale ist; nur der Divisional Cup
     * traegt es selbst ein. An Epics Feld allein haette die Karte deshalb
     * genau bei einem einzigen Turnier gestanden.
     */
    // Hat der Admin das Angebot fuer diesen Spieltag weggenommen, bleibt es weg.
    if (ohneKarte.includes(fenster.windowId)) return kartenHier;
    // Der Bereich erscheint nur, wo es eine Karte mit Formen gibt (Betreiber, 19.10.2026); die bereitliegende leere Karte zum Anlegen sieht nur der Admin.
    if (!istAdmin) return kartenHier;
    // Ohne Bestenliste gibt es keine Teams zum Verteilen - eine Karte waere
    // ein leeres Versprechen.
    if (fenster.eventId.startsWith('manuell_')) return kartenHier;

    const i = tage.findIndex((x) => x.windowId === fenster.windowId);
    const istFinale = i >= 0 ? fensterNamen[i]?.finale : fenster.istFinale;
    if (!istFinale) return kartenHier;

    return [{
      id: `bereit:${fenster.windowId}`,
      titel: '',
      // Der echte Name des Spieltags statt eines allgemeinen "Karte oeffnen":
      // "FNCS Division 1 Practice · Week 1 · Finals".
      bildTitel: kartenTitel(cup?.titel, { ...fenster, istFinale }, t)
        || t('Karte öffnen'),
      href: `/maps?event=${encodeURIComponent(fenster.eventId)}`
        + `&window=${encodeURIComponent(fenster.windowId)}`,
    }];
  }, [kartenHier, fenster, tage, fensterNamen, cup, ohneKarte, t, istAdmin]);

  /**
   * Lohnt sich die Statistik zu diesem Spieltag?
   *
   * Zuerst hing sie am Wort "Finale". Das war zu eng: die Reload Elite Series
   * Championship - der Cup mit Abstand den meisten Kennzahlen, fuenfzehn
   * Stueck - heisst bei Epic schlicht "Escargo_Day1" bis "Day4" und traegt
   * nirgends ein Finalkennzeichen. Dort waere nie eine Statistik erschienen.
   *
   * Massgeblich ist deshalb nur noch, ob es ueberhaupt Zahlen geben kann: der
   * Spieltag laeuft oder ist vorbei. Vor dem Anpfiff bleibt der Block weg -
   * eine leere Bestenliste sagt nichts.
   */
  const zeigeStatistik = useMemo(
    () => !!fenster && fenster.status !== 'kommt', [fenster]);

  /**
   * Wie viele Runden bereits gespielt sind.
   *
   * Aus der Bestenliste selbst: die groesste Matchzahl aller Teams. Wer
   * fruehzeitig ausgeschieden ist, hat weniger; die Spitze hat alle.
   * Waehrend eines laufenden Fensters ist das genau die Zahl, die der
   * Betreiber sehen wollte - "standings after game five".
   */
  const gespielteRunden = useMemo(() => {
    let hoechste = 0;
    for (const e of tabelle) hoechste = Math.max(hoechste, e.games ?? 0);
    return hoechste;
  }, [tabelle]);

  /** Laeuft dieses Fenster gerade? */
  useEffect(() => {
    let weg = false;
    fetch('/api/karten-ausblenden').then((r) => r.json())
      .then((j) => { if (!weg) setOhneKarte(j.fenster ?? []); })
      .catch(() => {});
    return () => { weg = true; };
  }, []);

  /** Das Kartenangebot zu diesem Spieltag wegnehmen oder zurueckholen. */
  async function kartenAngebot(windowId: string, aus: boolean) {
    const r = await fetch('/api/karten-ausblenden', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ windowId, aus }),
    });
    if (!r.ok) return;
    const j = await r.json();
    setOhneKarte(j.fenster ?? []);
  }

  /** Ist der gewaehlte Spieltag ein Finale? Dieselbe Regel wie die Kachel. */
  const finaleJetzt = useMemo(() => {
    if (!fenster) return false;
    const i = tage.findIndex((x) => x.windowId === fenster.windowId);
    return i >= 0 ? Boolean(fensterNamen[i]?.finale) : Boolean(fenster.istFinale);
  }, [fenster, tage, fensterNamen]);

  useEffect(() => {
    let weg = false;
    // Ohne Spieltag nichts zu holen - der Zustand wird trotzdem ueber
    // dieselbe Kette zurueckgesetzt, damit im Effekt kein Zustand
    // unmittelbar gesetzt wird und beim Wechsel keine alten Preise stehen
    // bleiben.
    const holen = fenster
      ? fetch(`/api/cup-preise?window=${encodeURIComponent(fenster.windowId)}`
        + `&region=${encodeURIComponent(fenster.region)}`
        + `&event=${encodeURIComponent(fenster.eventId)}`
        // Die gepflegten Preisgelder gelten meist nur fuer das Finale.
        // Nicht Epics Feld, sondern dieselbe Erkennung wie die Kachel:
        // beim Performance Cup traegt Epic kein Finalkennzeichen, obwohl
        // die letzte Runde des Tages sehr wohl das Finale ist.
        + `&finale=${finaleJetzt ? '1' : '0'}`)
        .then((r) => r.json())
        .then((j) => (j?.error ? null : j))
      : Promise.resolve(null);
    holen.then((v) => { if (!weg) setPreise(v); })
      .catch(() => { if (!weg) setPreise(null); });
    return () => { weg = true; };
  }, [fenster, finaleJetzt]);

  const laeuftGerade = fenster?.status === 'live';

  /*
   * Die Punkte, die ein Platz gerade braucht (Betreiber, 19.10.2026: bei Skin-Cups "Top 1000 mit den Punkten, die es live braucht, wie bei Fortnite Tracker").
   * Gelesen wird die Bestenliste an genau den Plaetzen der Auszahlungstabelle; waehrend der Cup laeuft, jede Minute neu.
   */
  useEffect(() => {
    const raenge = [...new Set([...(preise?.gegenstaende ?? []), ...(preise?.geld ?? [])]
      .filter((g) => g.art === 'rank').map((g) => g.schwelle))].filter((n) => n >= 1 && n <= 10_000);
    if (!fenster || !raenge.length || fenster.status === 'kommt') { setSchwellen({}); return undefined; }
    let weg = false;
    const holen = () => fetch(`/api/cup-schwellen?event=${encodeURIComponent(fenster.eventId)}&window=${encodeURIComponent(fenster.windowId)}&raenge=${raenge.join(',')}` + (liveV.current ? `&sv=${liveV.current}` : ''))
      .then((r) => r.json())
      .then((j) => { if (!weg && j?.ok) setSchwellen(j.stand ?? {}); })
      .catch(() => { /* ohne Auskunft steht keine Zahl da */ });
    void holen();
    const uhr = fenster.status === 'live' && !liveAn ? setInterval(() => { void holen(); }, 60_000) : undefined;
    return () => { weg = true; if (uhr) clearInterval(uhr); };
  }, [fenster, preise, liveAn, liveQualNr]);

  /*
   * Bei einem mehrtaegigen Finale in der Gesamtwertung die Punkte je Platz aus der Gesamttabelle (Idee 27, 30.10.2026): Epics Fenster von Tag 2 kennt
   * nur die Punkte des Tages - dort stand "Top 1 · 279 Punkte", das Leaderboard nannte 452.
   */
  const schwellenSicht = useMemo(() => {
    if (!summenFenster || !tabelle.length) return schwellen;
    const raus: Record<string, number> = { ...schwellen };
    for (const k of Object.keys(schwellen)) {
      const e = tabelle.find((x) => x.rank === Number(k));
      if (e && typeof e.points === 'number') raus[k] = e.points;
    }
    return raus;
  }, [schwellen, summenFenster, tabelle]);

  /**
   * Die Turnierstatistik zum Finale.
   *
   * Dieselben Bestenlisten, die im Beitrags-Werkzeug entstehen - Most Points,
   * Most Eliminations, Most Damage und was das Turnier sonst mitschickt.
   * Bewusst nur je Team. Werte je einzelnem Spieler liegen bei einer
   * fremden Quelle, die nicht zu jedem Spieltag etwas hat - eine Ansicht, die
   * mal da ist und mal nicht, ist schlechter als eine, auf die man sich
   * verlassen kann.
   */
  useEffect(() => {
    if (!lbFenster || !zeigeStatistik) { setStatistik([]); setStatistikFehlt(false); setStatistikDa(true); return; }
    let weg = false;
    let nochmal: ReturnType<typeof setTimeout> | null = null;
    fetch(`/api/cup-stats?event=${encodeURIComponent(lbFenster.eventId)}`
        + `&window=${encodeURIComponent(lbFenster.windowId)}&top=10${summenFenster ? `&windows=${summenText}` : ''}${Date.now() < handFrischBis.current ? '&frisch=1' : ''}`)
      .then((r) => r.json())
      .then((d) => {
        if (weg) return;
        if (!Array.isArray(d?.bestenlisten)) throw new Error('keine Bestenlisten');
        setStatistikFehlt(false); setStatistikDa(true);
        setStatistik(statNamenFlicken(d.bestenlisten));
        setUeberblick(d.ueberblick ?? null);
        setStatistikStand(d.aktualisiert ?? null);
      })
      .catch(() => {
        if (weg) return;
        setStatistik([]); setStatistikDa(true);
        setStatistikFehlt(true);
        nochmal = setTimeout(() => { if (!weg) setStatistikVersuch((v) => v + 1); }, 10_000);
      });
    return () => { weg = true; if (nochmal) clearTimeout(nochmal); };
  }, [lbFenster, zeigeStatistik, neuNr, summenFenster, summenText, statistikVersuch]);

  /*
   * Die Kacheln weiter auffrischen: waehrend des Cups, noch eine Stunde danach und solange Replays fehlen (Betreiber, 8.11.2026: "musst du auch immer die
   * Statistics ... noch eine Stunde nach dem Cup updaten"). Vorher kamen sie nur beim Oeffnen und beim Reload-Knopf neu.
   */
  const statistikNachlauf = (() => {
    if (laeuftGerade) return true;
    const ende = lbFenster?.end;
    if (typeof ende !== 'number') return false;
    const seit = Date.now() - ende;
    if (seit < 0) return false;
    if (seit < 3_600_000) return true;
    return seit < 2 * 86_400_000 && !!ueberblick?.matches && (ueberblick.gelesen ?? 0) < ueberblick.matches;
  })();
  useEffect(() => {
    if (!statistikNachlauf || !zeigeStatistik) return undefined;
    return sichtbarerTakt(() => { setStatistikVersuch((v) => v + 1); }, 120_000);
  }, [statistikNachlauf, zeigeStatistik]);

  // Die Profile einmal holen - sie aendern sich waehrend eines Cups nicht.
  useEffect(() => {
    fetch('/api/spieler-profile').then((r) => r.json())
      .then((j) => setProfile(j.profile ?? {})).catch(() => {});
    fetch('/api/flaggen').then((r) => r.json())
      .then((j) => setFlaggen(j.flaggen ?? [])).catch(() => {});
  }, []);

  /**
   * Das Land eines Spielers.
   *
   * Gesucht wird zuerst ueber die Epic-Konto-Id, denn Namen sind nicht
   * eindeutig. Erst wenn dort nichts steht, zaehlen die beobachteten Namen.
   */
  /**
   * Ein Profil gilt nur ueber die Konto-Id.
   *
   * Hier stand ein Rueckfall ueber den Namen: wer keinem Profil per Id
   * zugeordnet war, bekam das Profil, dessen gepflegter Name zum
   * Kernnamen passte. Damit wurde "Batman Rax!!!!!!!!" (Unreal, Platz 998)
   * zum Profi Rax - Name, Flagge, Anzeige. Der Betreiber: "Du darfst nicht
   * irgendwelchen Leuten einfach die Pro-Rolle geben." Jeder Eintrag der
   * Bestenliste traegt seine Konto-Id; wer damit kein Profil hat, hat
   * keins. Namen sind nicht eindeutig, Ids sind es.
   */
  const profilVon = useCallback((sp: Spieler): Profil | undefined => {
    if (sp.id && profile[sp.id]) return profile[sp.id];
    return undefined;
  }, [profile]);

  const landVon = useCallback(
    (sp: Spieler): string | undefined => profilVon(sp)?.land, [profilVon]);

  /**
   * Wie dieser Spieler hier heisst.
   *
   * Der gepflegte Anzeigename gilt vor dem, was Epic gerade ausliefert.
   * Grund: ein Profi aendert seinen Ingame-Namen, wann er will - mal steht
   * ein Teamkuerzel davor, mal ein Turniertag, mal ein Zeichen, das kein
   * Mensch tippen kann. Die Zuordnung haengt an der Konto-Id, und die
   * aendert sich nie. Was der Betreiber einmal eingetragen hat, bleibt
   * deshalb stehen, auch wenn Epic morgen etwas anderes meldet.
   *
   * Ist nichts gepflegt, bleibt Epics Name - erfunden wird hier nichts.
   */
  const namenVon = useCallback(
    (sp: Spieler): string => profilVon(sp)?.anzeige || sp.name, [profilVon]);

  /*
   * Partner und Tagesplatz notfalls aus der Bestenliste.
   *
   * Das Aggregat der Replays kennt die Aufstellung nur, wenn Epics
   * Bestenliste zu diesem Spieltag schon gespiegelt ist - bei einem Cup von
   * gestern Abend ist sie das oft noch nicht, und dann stuende neben jedem
   * Namen weder Partner noch Platz. Die Bestenliste liegt in dieser Ansicht
   * aber ohnehin geladen vor; sie fuellt die Luecke, ohne eine einzige
   * zusaetzliche Abfrage.
   */
  /*
   * Fuer alles, was ueber das ganze Feld laeuft, eine nachlaufende Tabelle.
   *
   * Die Bestenliste kommt in Paketen herein; jedes davon setzt tabelle neu.
   * Haengt eine Berechnung ueber zwanzigtausend Spieler direkt daran, wird
   * sie zehnmal ausgefuehrt, und zwar vorrangig - waehrenddessen nimmt die
   * Seite keinen Klick und keinen Tastendruck an. Genau das hat der
   * Betreiber gemeldet: "es hat immer noch ein ziemlich grosses Delay, bis
   * ich zum Beispiel den Text anklicken kann."
   *
   * Mit dem nachlaufenden Wert bleibt die Bedienung vorn: React zeichnet
   * erst das, was jemand gerade anfasst, und arbeitet diese Karten danach
   * ab.
   */
  const tabelleTraege = useDeferredValue(tabelle);

  const teamAusListe = useMemo(() => {
    const karte = new Map<string, { platz: number; partner: string[] }>();
    // Gebraucht wird sie nur unter "Spieler-Stats". Sie trotzdem bei jedem
    // Paket ueber das ganze Feld zu bauen, ist Arbeit fuer einen Reiter,
    // den niemand offen hat.
    if (reiter !== 'spieler') return karte;
    for (const e of tabelleTraege) {
      for (const sp of e.players) {
        if (!sp.id) continue;
        karte.set(sp.id, {
          platz: e.rank,
          partner: e.players.filter((x) => x.id !== sp.id).map(namenVon),
        });
      }
    }
    return karte;
  }, [reiter, tabelleTraege, namenVon]);

  /**
   * Die Teams der Bestenliste als Zeilen fuer die Spieler-Stats - der Rueckfall fuer Cups ohne ausgewertete Replays.
   *
   * Der Betreiber (11.10.2026): jeder Cup soll Statistik haben, "manche haben gar keine Player Stats". Zu Cups, deren
   * Replays nicht ausgewertet werden (Ranked, Opens, Divisionen) liegt je Spieler nichts vor - aber Epics Bestenliste
   * fuehrt je Team Eliminierungen, Ueberlebenszeit und, wo der Cup sie mitschickt, Schaden, Strecke und Material. Das
   * sind echte Werte; sie stehen hier als Teamwerte und sind so beschriftet. Nur was Epic liefert (>0), sonst fehlt das Feld.
   */
  const teamZeilen = useMemo(() => {
    if (reiter !== 'spieler') return [];
    const pos = (v: unknown): number | undefined => (typeof v === 'number' && v > 0 ? v : undefined);
    return tabelleTraege.map((e) => {
      const roh = e as unknown as Record<string, unknown>;
      const schaden = pos(roh.damage);
      const erlitten = pos(roh.damageTaken);
      const strecke = pos(roh.strecke);
      return {
        epicId: e.players[0]?.id || `team-${e.rank}`,
        name: e.players.map(namenVon).join('  +  '),
        land: (e.players[0] ? landVon(e.players[0]) : '') ?? '',
        platz: e.rank, spiele: e.games, kills: e.elims, elims: e.elims,
        damage: schaden, damageTaken: erlitten, quote: schaden && erlitten ? schaden / erlitten : undefined,
        timeAlive: pos(roh.timeAlive), distanz: strecke ? strecke / 100 : undefined,
        mats: pos(roh.matsGefarmt), headshots: pos(roh.headshots),
      };
    });
  }, [reiter, tabelleTraege, namenVon, landVon]);

  function flaggenOeffnen(e: Eintrag) {
    setFlaggenTeam(e);
    setFlaggenSuche(''); setFlaggenStand('');
    setFlaggenEntwurf(e.players.map((sp) => profilVon(sp)?.land ?? ''));
    setTwitchEntwurf(e.players.map((sp) => profilVon(sp)?.twitch ?? ''));
    setTwitchVorschlag({});
  }

  /**
   * Twitch-Kanaele zu einem Namen vorschlagen lassen.
   *
   * Gesucht wird mit dem Namen, unter dem der Spieler bekannt ist. Was
   * zurueckkommt, ist ein Vorschlag und nichts weiter - erst ein Klick
   * traegt ihn ein.
   */
  async function twitchSuchen(k: number, begriff: string) {
    if (begriff.trim().length < 2) return;
    try {
      const j = await (await fetch(
        `/api/twitch-suche?q=${encodeURIComponent(begriff.trim())}`)).json();
      setTwitchVorschlag((a) => ({ ...a, [k]: j.kanaele ?? [] }));
      setTwitchHinweis(j.hinweis ?? '');
    } catch { /* dann eben ohne Vorschlag */ }
  }

  /**
   * Die eingestellten Laender festhalten.
   *
   * Die uebrigen gepflegten Angaben gehen mit, sonst fielen X-Konto und
   * Anzeigename beim Setzen einer Flagge stillschweigend weg.
   */
  async function flaggenSichern() {
    if (!flaggenTeam) return;
    setFlaggenStand('speichert …');
    for (let k = 0; k < flaggenTeam.players.length; k++) {
      const sp = flaggenTeam.players[k];
      const vorher = profilVon(sp);
      const land = (flaggenEntwurf[k] ?? '').trim().toUpperCase();
      const twitch = (twitchEntwurf[k] ?? '').trim();
      // Nur schreiben, wenn sich wirklich etwas geaendert hat - sonst
      // schriebe jedes Oeffnen des Fensters die Datei neu.
      if ((vorher?.land ?? '') === land && (vorher?.twitch ?? '') === twitch) continue;
      await fetch('/api/spieler-profile', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: sp.id || undefined, name: sp.name, land, twitch,
          x: vorher?.x ?? '', region: vorher?.region ?? '',
          anzeige: vorher?.anzeige ?? '',
        }),
      });
    }
    const j = await fetch('/api/spieler-profile').then((r) => r.json());
    setProfile(j.profile ?? {});
    setFlaggenTeam(null);
  }

  useEffect(() => {
    if (!tage.length) { setFenster(null); return; }

    /*
     * Der Spieltag aus der Adresse, wenn es ihn hier gibt - aber nur einmal.
     */
    if (!adresseVerbraucht.current && ausAdresse.fenster) {
      const gewuenscht = tage.find((f) => f.windowId === ausAdresse.fenster);
      if (gewuenscht) {
        adresseVerbraucht.current = true;
        setFenster(gewuenscht);
        return;
      }
    }
    adresseVerbraucht.current = true;

    /*
     * Sonst der Reihe nach: was laeuft, was zuletzt gelaufen ist, was als
     * Naechstes kommt.
     *
     * "find" liefert den ERSTEN passenden Eintrag, und die Spieltage stehen
     * in zeitlicher Reihenfolge - deshalb wird fuer den letzten gelaufenen
     * von hinten gesucht. Frueher stand hier der erste, und man landete bei
     * einem Cup mit vier Tagen immer auf Tag 1.
     *
     * Ein kommender Spieltag steht bewusst hinten an: er hat noch keine
     * Bestenliste, und dann ist die ganze Seite leer. Bei den
     * Division-Practice-Cups liegt der naechste Tag eine Woche in der
     * Zukunft - dort war nichts zu sehen, obwohl drei Tage gespielt sind.
     * Wer einen bestimmten Tag meint, kommt ohnehin ueber die Kachel: die
     * gibt ihn in der Adresse mit, und der Wunsch steht oben vor dieser
     * Regel.
     */
    // Bei den Globals zuerst die Wertung beider Tage zusammen.
    const kumuliert = tage.find((f) => f.anzeige === 'Kumulativ' && f.status !== 'kommt');
    const gewaehlt = tage.find((f) => f.status === 'live')
      ?? kumuliert
      ?? [...tage].reverse().find((f) => f.status === 'vorbei')
      ?? tage.find((f) => f.status === 'kommt')
      ?? tage[0];
    setFenster(gewaehlt);
    // Ein mehrtaegiges Finale, dessen Tage alle gespielt sind: gleich die Gesamtwertung zeigen - der Sieger ist der beider Tage zusammen.
    const kt = kumTageVon(tage);
    setKumAktiv(kt.length > 1 && kt.every((x) => x.status === 'vorbei') && !!gewaehlt && kt.some((x) => x.windowId === gewaehlt.windowId));
  }, [tage, ausAdresse.fenster]);


  /*
   * Beim Wechsel des Spieltags alles Alte wegwerfen.
   *
   * Sonst stuenden nach einem Klick auf einen anderen Tag noch die Runden
   * des vorigen da - und zwar ohne dass etwas darauf hinweist.
   */
  useEffect(() => {
    setSpiele(null); setOffenesSpiel(null); setKopiert(null);
    setSichtbareSpiele(ERSTE_SPIELE); setSpielSuche(''); setSpieleBasis(0);
    setSpieleFeldGrenze(false);
    setSpielerWerte(null); setLive(null);
  }, [fenster, kumAktiv]);

  /*
   * Die Runden werden geholt, sobald der Bereich offen ist - ohne Knopf.
   *
   * Vorher stand dort "Runden anzeigen" und man musste erst klicken. Der
   * Betreiber: "bei den Matches soll ich nicht immer Kollaps oder Show
   * Rounds machen, sondern es wird von alleine gezeigt."
   *
   * Geholt wird zweimal. Zuerst mit der Bestenliste, die gerade dasteht -
   * das sind die ersten Seiten, und die Runden sind damit in wenigen
   * Sekunden sichtbar. Sobald die Bestenliste fertig vertieft ist, noch
   * einmal mit dem vollen Feld: eine einzelne Lobby verteilt sich ueber die
   * ganze Liste, und erst dann ist sie vollstaendig.
   */
  /**
   * Wie oft schon still nachgeladen wurde.
   *
   * Hier stand "setSpiele(null)", und damit verschwand waehrend eines
   * laufenden Cups jede Minute die ganze Liste: erst leer, dann Ladezeichen,
   * dann wieder da. Der Betreiber wollte das nicht sehen - "die Seite soll
   * nicht immer reloaden, die Spieler sollen einfach hinzugefuegt werden,
   * nicht so neuladen. Das Nachladen wie im Hintergrund, aber nicht, dass
   * man optisch sieht, was war."
   *
   * Der Zaehler stoesst den Abruf an, ohne etwas wegzuwerfen. Was da ist,
   * bleibt stehen, bis die neue Antwort es ersetzt.
   */
  const [nachladen, setNachladen] = useState(0);
  /** Zaehlt fertige Vorab-Abrufe - stoesst den Abruf darunter an, wenn der Vorab-Abruf nichts lieferte. */
  const [vorabFertig, setVorabFertig] = useState(0);
  /** Welcher Stand des Zaehlers zuletzt geholt wurde. */
  const zuletztNachgeladen = useRef(0);

  /*
   * Vorab (Betreiber, 15.11.2026: der Matches-Reiter zeigte 1-5 s eine leere Box mit "dauert ein bis zwei Minuten"): die ersten Runden gleich beim Laden
   * der Seite holen - ohne auf den Reiter und ohne auf die Bestenliste zu warten, mit dem kleinsten Feld (500 Plaetze). Wer den Reiter oeffnet, sieht sie
   * sofort; der Abruf unten vervollstaendigt dann still mit dem vollen Feld. Schon einmal geholte Runden kommen aus RUNDEN_VORRAT.
   */
  const rundenSchluessel = lbFenster ? `${lbFenster.eventId}|${summenText || lbFenster.windowId}` : '';
  const vorabLaeuft = useRef(false);
  useEffect(() => {
    // Ein Spieltag, der noch kommt, hat keine Runden - dort fragt erst der geoeffnete Reiter.
    if (!lbFenster || !rundenSchluessel || lbFenster.status === 'kommt') return;
    const da = RUNDEN_VORRAT.get(rundenSchluessel);
    if (da) { setSpiele(da); return; }
    let weg = false;
    vorabLaeuft.current = true;
    setSpieleLaedt(true);
    fetch(`/api/cup-matches?event=${encodeURIComponent(lbFenster.eventId)}`
      + (summenFenster ? `&windows=${summenText}` : `&window=${encodeURIComponent(lbFenster.windowId)}`)
      + '&limit=500'
      + (liveV.current ? `&sv=${liveV.current}` : ''))
      .then((r) => r.json())
      .then((j) => {
        if (weg) return;
        setSpiele((alt) => {
          const neu = rundenMischen(alt, (j?.spiele ?? []) as Spiel[]);
          RUNDEN_VORRAT.set(rundenSchluessel, neu);
          return neu;
        });
        // Das Feld bis 500 ist damit abgedeckt - erst eine groessere Bestenliste holt noch einmal.
        setSpieleBasis(500);
        setSpieleFeldGrenze(Boolean(j?.feldGrenze));
      })
      .catch(() => { /* der Abruf unten versucht es mit der Bestenliste noch einmal */ })
      .finally(() => {
        if (weg) return;
        vorabLaeuft.current = false;
        setSpieleLaedt(false);
        setVorabFertig((n) => n + 1);
      });
    return () => { weg = true; vorabLaeuft.current = false; };
    // Nur je Spieltag - nicht bei jeder neuen Seite der Bestenliste.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rundenSchluessel]);

  useEffect(() => {
    if (reiter !== 'runden' || !lbFenster || !tabelle.length) return;
    // Der Vorab-Abruf laeuft noch - nicht dieselbe Anfrage ein zweites Mal.
    if (!spiele && vorabLaeuft.current) return;
    /*
     * Schon geholt, und der Unterbau ist seither nicht groesser geworden.
     *
     * Ein stilles Nachladen (nachladen) geht trotzdem durch - dort ist der
     * Unterbau derselbe, aber der Stand hat sich geaendert.
     */
    const stillesLaden = nachladen !== zuletztNachgeladen.current;
    if (spiele && !stillesLaden && (vertieft || tabelle.length <= spieleBasis)) return;
    zuletztNachgeladen.current = nachladen;
    let weg = false;
    // Beim stillen Nachladen kein Ladezeichen: die Liste steht ja da.
    if (!stillesLaden) setSpieleLaedt(true);
    setSpieleBasis(tabelle.length);
    fetch(`/api/cup-matches?event=${encodeURIComponent(lbFenster.eventId)}`
      /*
       * So viel wie das Feld hergibt, nicht mehr.
       *
       * Eine einzelne Lobby verteilt sich ueber die ganze Bestenliste - in
       * einer Runde standen Teams auf Tagesplatz 4 und auf 574 nebeneinander.
       * Mit einer festen Obergrenze fehlte deshalb die halbe Lobby.
       *
       * Wie gross das Feld ist, steht hier aber schon: die Bestenliste ist
       * geladen. Danach richtet sich die Anfrage, statt bei jedem kleinen
       * Finale zehntausend Plaetze zu verlangen.
       */
      + (summenFenster ? `&windows=${summenText}` : `&window=${encodeURIComponent(lbFenster.windowId)}`)
      + `&limit=${Math.min(MAX_PLAETZE, Math.max(500, tabelle.length))}`
      + (Date.now() < handFrischBis.current ? '&frisch=1' : '')
      + (liveV.current ? `&sv=${liveV.current}` : ''))
      .then((r) => r.json())
      .then((j) => {
        if (weg) return;
        /*
         * Nie rueckwaerts (Betreiber, FNCS Heat 2, 15.11.2026: "30 / 39", dann wieder "35 / 39", ein Name wechselte zur Id): die Antwort kann aus einer
         * aelteren Quelle kommen (Vorrat, CDN-Kopie). Jede Runde wird deshalb teamweise mit dem vereinigt, was schon dasteht; Ueberschrift und Zeilen
         * werden aus derselben Aufstellung gerechnet, ein bekannter Name bleibt (app/lib/rundenStand).
         */
        setSpiele((alt) => {
          const neu = rundenMischen(alt, (j?.spiele ?? []) as Spiel[]);
          RUNDEN_VORRAT.set(rundenSchluessel, neu);
          return neu;
        });
        setSpieleFeldGrenze(Boolean(j?.feldGrenze));
      })
      /*
       * Bei einem Fehler bleibt stehen, was da ist.
       *
       * Vorher wurde die Liste geleert - eine kurze Stoerung sah dann aus
       * wie "keine Runden", mitten im Stream.
       */
      .catch(() => { if (!weg && !spiele) setSpiele([]); })
      .finally(() => { if (!weg) setSpieleLaedt(false); });
    return () => { weg = true; };
  }, [reiter, lbFenster, spiele, tabelle.length, vertieft, spieleBasis, nachladen, summenFenster, summenText, rundenSchluessel, vorabFertig]);

  /*
   * Welche Matches eine eigene Seite haben (Replay-Auswertung mit allen Spielern, Zonen, Kill-Feed). Gefragt wird, wenn die Runden da sind
   * und wenn sich ihre Zahl aendert - ein laufender Spieltag bekommt ja stuendlich neue ausgewertete Matches.
   */
  const rundenZahl = spiele?.length ?? 0;
  useEffect(() => {
    if (reiter !== 'runden' || !lbFenster || !rundenZahl) { setMatchSeiten({}); return undefined; }
    let weg = false;
    // Gesamtwertung: die Match-Seiten aller Tage zusammen.
    Promise.all((summenFenster ?? [lbFenster.windowId]).map((w) => fetch(`/api/replay?fenster=${encodeURIComponent(w)}`)
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)))
      .then((js) => { if (!weg) setMatchSeiten(Object.assign({}, ...js.map((j) => j?.matches ?? {}))); })
      .catch(() => { if (!weg) setMatchSeiten({}); });
    return () => { weg = true; };
  }, [reiter, lbFenster, rundenZahl, summenFenster]);

  /** Wie viele Lobbys gerade laufen. */
  const laufende = useMemo(
    () => (spiele ?? []).filter((x) => x.live).length, [spiele]);

  /*
   * Welche Runden gezeigt werden - Filter und Suche zusammen.
   *
   * Das stand frueher mitten in der Ausgabe. Es gehoert hierher, weil das
   * Nachwachsen der Liste wissen muss, wie viele es ueberhaupt sind.
   *
   * Gesucht wird im Sieger und in jedem Mitspieler jeder Runde: der
   * Betreiber will nachsehen koennen, in welchen Lobbys ein bestimmter Name
   * vorkam, und die Frage faengt fast immer beim Sieger an.
   */
  const spielSucheTraege = useDeferredValue(spielSuche);

  /*
   * Der durchsuchbare Text einer Runde - einmal gebaut, danach nachgeschlagen.
   *
   * Vorher verglich die Suche bei jedem Tastendruck jeden Namen einzeln:
   * zwanzigtausend Runden mal bis zu fuenfzig Teams mal zwei Spieler, jeder
   * davon mit einem frischen toLowerCase. Das sind rund zwei Millionen
   * Zeichenketten je Buchstabe - gemessen zwei bis vier Sekunden, sobald ein
   * Spieltag vollstaendig geladen war.
   *
   * Der Text aendert sich aber nicht, waehrend jemand tippt. Er wird deshalb
   * je Runde einmal zusammengesetzt und gemerkt; danach kostet ein
   * Tastendruck einen einzigen Vergleich je Runde.
   */
  const suchIndex = useRef<{ quelle: Spiel[] | null; karte: Map<string, string> }>(
    { quelle: null, karte: new Map() });

  const suchtextVon = useCallback((x: Spiel): string => {
    // Neue Runden - alles Gemerkte gehoert zur alten Liste.
    if (suchIndex.current.quelle !== spiele) {
      suchIndex.current = { quelle: spiele, karte: new Map() };
    }
    const karte = suchIndex.current.karte;
    const da = karte.get(x.id);
    if (da !== undefined) return da;
    const teile: string[] = [...(x.sieger ?? [])];
    for (const tm of x.teams) for (const p of tm.spieler) teile.push(p.name);
    const wert = teile.join(' ').toLowerCase();
    karte.set(x.id, wert);
    return wert;
  }, [spiele]);

  /*
   * Und der Text wird schon vorbereitet, bevor jemand tippt.
   *
   * In Haeppchen mit Pausen dazwischen, damit die Seite waehrenddessen
   * bedienbar bleibt. Wer erst spaeter sucht, wartet dann auf gar nichts
   * mehr; wer sofort tippt, baut den Rest eben beim Suchen mit auf.
   */
  useEffect(() => {
    if (reiter !== 'runden' || !spiele?.length) return undefined;
    let i = 0;
    let uhr: ReturnType<typeof setTimeout>;
    let weg = false;
    const schritt = () => {
      if (weg) return;
      const bis = Math.min(i + 500, spiele.length);
      for (; i < bis; i += 1) suchtextVon(spiele[i]);
      if (i < spiele.length) uhr = setTimeout(schritt, 60);
    };
    uhr = setTimeout(schritt, 500);
    return () => { weg = true; clearTimeout(uhr); };
  }, [reiter, spiele, suchtextVon]);

  const spieleGefiltert = useMemo(() => {
    const q = spielSucheTraege.trim().toLowerCase();
    return (spiele ?? []).filter((x) => {
      if (spielFilter === 'live' && !x.live) return false;
      if (spielFilter === 'fertig' && x.live) return false;
      if (!q) return true;
      return suchtextVon(x).includes(q);
    });
  }, [spiele, spielFilter, spielSucheTraege, suchtextVon]);

  /*
   * Die Liste waechst von allein weiter.
   *
   * Ein Schritt je Zeichnung, mit einer kurzen Pause dazwischen: so bleibt
   * die Seite bedienbar, waehrend hinten weiter aufgefuellt wird. Ohne die
   * Pause waere es ein einziger grosser Zeichenvorgang und damit genau das,
   * was vermieden werden soll.
   */
  useEffect(() => {
    if (reiter !== 'runden') return undefined;
    if (sichtbareSpiele >= spieleGefiltert.length) return undefined;
    const uhr = setTimeout(
      () => setSichtbareSpiele((n) => n + naechsterSchritt(n)), SPIELE_TAKT);
    return () => clearTimeout(uhr);
  }, [reiter, sichtbareSpiele, spieleGefiltert.length]);

  /*
   * Und darueber hinaus, sobald das Ende der Liste in Sicht kommt.
   *
   * Der Fuss der Liste wird beobachtet; taucht er auf, kommen weitere
   * Runden dazu. Der Vorlauf von sechshundert Pixeln sorgt dafuer, dass
   * schon nachgelegt ist, bevor man unten ankommt - man scrollt also
   * durch, ohne je auf etwas zu warten oder etwas anzuklicken.
   */
  useEffect(() => {
    if (reiter !== 'runden') return undefined;
    const fuss = mehrRef.current;
    if (!fuss) return undefined;
    const beobachter = new IntersectionObserver(
      (eintraege) => {
        if (eintraege.some((e) => e.isIntersecting)) {
          setSichtbareSpiele((n) => n + SPIELE_SPRUNG);
        }
      },
      { rootMargin: '600px' });
    beobachter.observe(fuss);
    return () => beobachter.disconnect();
  }, [reiter, sichtbareSpiele, spieleGefiltert.length]);

  /*
   * Ein neuer Filter oder Suchbegriff faengt wieder vorn an - noch waehrend
   * gezeichnet wird, nicht erst danach.
   *
   * Als das ein Effekt war, lief die Reihenfolge falsch herum: erst wurde
   * mit der alten, moeglicherweise zwanzigtausend Eintraege langen Anzahl
   * gezeichnet, und erst hinterher auf dreissig zurueckgesetzt. Der teure
   * Durchlauf fand also jedes Mal statt - gemessen zwei bis vier Sekunden
   * je Tastendruck, solange die Liste vollstaendig geladen war.
   *
   * Ein Zustandswechsel waehrend des Zeichnens ist genau fuer diesen Fall
   * vorgesehen: React verwirft den angefangenen Durchlauf und beginnt ihn
   * sofort mit dem neuen Wert neu, ohne den teuren dazwischen auszugeben.
   */
  const [suchStand, setSuchStand] = useState('');
  const suchMarke = `${spielFilter}|${spielSucheTraege}`;
  if (suchStand !== suchMarke) {
    setSuchStand(suchMarke);
    setSichtbareSpiele(ERSTE_SPIELE);
  }

  /*
   * Die Uhr laeuft nur, solange sie gebraucht wird.
   *
   * Ein Sekundentakt ueber der ganzen Seite waere Unfug; er laeuft deshalb
   * nur, wenn der Matches-Bereich offen ist und wirklich eine Lobby laeuft.
   */
  useEffect(() => {
    if (reiter !== 'runden' || !laufende) return;
    const uhr = setInterval(() => setJetzt(Date.now()), 1000);
    return () => clearInterval(uhr);
  }, [reiter, laufende]);

  /*
   * Und alle sechzig Sekunden die Zahlen selbst nachholen.
   *
   * Die Dauer laeuft von allein weiter, aber wie viele Teams noch im Spiel
   * sind, weiss nur Epic. Die Schnittstelle merkt sich ihre Antwort ohnehin
   * eine Minute - oefter zu fragen brächte nichts.
   */
  // Am Datenstrom meldet der Server jedes neue Match sofort (liveMatches) - dann ruht dieser Takt.
  useEffect(() => { liveMatches.current = () => setNachladen((n) => n + 1); }, []);
  useEffect(() => {
    if (reiter !== 'runden' || !laufende || !fenster || liveStrom.live) return;
    /*
     * Waehrend eines Spieltags haeufiger.
     *
     * Die Schnittstelle gibt eine laufende Runde jetzt nach fuenfzehn
     * Sekunden neu heraus; alle zwanzig zu fragen holt das ab, ohne sie zu
     * ueberrennen.
     */
    return sichtbarerTakt(() => setNachladen((n) => n + 1), 5_000);
  }, [reiter, laufende, fenster, liveStrom.live]);

  /*
   * Ist das ein einzelner Spielraum oder ein ganzer Qualifikationstag?
   *
   * In einem Finale spielen alle in derselben Lobby: sechs Spiele heissen
   * sechs Sitzungen, und "Runde 3" meint fuer jeden dasselbe Spiel. An einem
   * Qualifikationstag laufen dagegen hunderte Lobbys nebeneinander - dort
   * sind es hundertachtundvierzig Sitzungen, obwohl jedes Team elf Spiele
   * hat. Dann ist eine Kachel eine Lobby und keine gemeinsame Runde, und sie
   * darf auch nicht so heissen.
   *
   * Erkennbar ist das an der Zahl: mehr Sitzungen als Spiele je Team heisst
   * mehrere Lobbys.
   */
  const eineLobby = useMemo(
    () => !!spiele && gespielteRunden > 0 && spiele.length <= gespielteRunden + 1,
    [spiele, gespielteRunden]);
  /*
   * Welche Lobbys gezeigt werden - und gezaehlt (8.11.2026: "Live 14", aber nur eine Kachel sichtbar). Bei vielen Lobbys nur die, deren Spieler fast alle bekannt
   * sind oder die eine eigene Replay-Seite haben; Reload-Lobbys haben hoechstens 40 Spieler, dort reichen 30.
   */
  /*
   * Die Grenze zaehlt Spieler, nicht Teams. Feste 60 passten nur fuer 100er-Lobbys; Squads mit hoechstens 20 Teams (80 Spieler) oder kleinere Lobbys
   * fielen sonst durch (Betreiber, 9.11.2026). Deshalb hoechstens 60 % der groessten Lobby dieses Spieltags - bei Reload weiter hoechstens 30.
   */
  const groessteLobby = useMemo(() => (spiele ?? []).reduce((m, sp) => Math.max(m, sp.teams.reduce((n, z) => n + z.spieler.length, 0)), 0), [spiele]);
  const lobbyGrenze = Math.min(/reload/i.test(`${fenster?.windowId ?? ''} ${cup?.titel ?? ''}`) ? 30 : 60, Math.max(8, Math.round(groessteLobby * 0.6)));
  // Der Admin sieht jede Lobby, auch die, in der Epic gerade erst wenige Teams nennt (Betreiber, 23.11.2026: "zeig mir immer alle fuer den Admin" - im Squad-Finale war nur eine von vielen live sichtbar). Namen fuellt der Server aus eigenen Daten nach (lib/namenNachtragen).
  const lobbySichtbar = (sp: Spiel) => eineLobby || istAdmin || !!matchSeiten[sp.id] || sp.teams.reduce((n, z) => n + z.spieler.length, 0) >= lobbyGrenze;

  /*
   * Die Suche in einem grossen Feld geht an den Server.
   *
   * Bei einem offenen Cup kommen nur die besten 500 an; wer dahinter liegt,
   * soll trotzdem zu finden sein - der Server sucht im ganzen Feld.
   */
  useEffect(() => {
    const q = spielerSuche.trim();
    if (reiter !== 'spieler' || !fenster || !spielerWerte?.gekuerzt || q.length < 2) {
      setSpielerTreffer(null);
      return;
    }
    let weg = false;
    const uhr = setTimeout(() => {
      fetch(`/api/cup-spieler?window=${encodeURIComponent(fenster.windowId)}`
        + `&event=${encodeURIComponent(fenster.eventId)}&q=${encodeURIComponent(q)}${summenFenster ? `&windows=${summenText}` : ''}`)
        .then((r) => r.json())
        .then((j) => { if (!weg) setSpielerTreffer(j?.spieler ?? []); })
        .catch(() => { if (!weg) setSpielerTreffer([]); });
    }, 350);
    return () => { weg = true; clearTimeout(uhr); };
  }, [reiter, fenster, spielerWerte?.gekuerzt, spielerSuche, summenFenster, summenText]);

  /*
   * Spielverlaeufe, die mit der ganzen Liste nicht mitkamen (ab Platz 301): beim Anklicken eines Teams einmal nachholen - ueber die Suche nach
   * seinen Konten (app/api/cup-leaderboard, ids=). Gemerkt je Platz, bis der Spieltag wechselt.
   */
  const [nachMatches, setNachMatches] = useState<Record<number, Match[]>>({});
  // Die Knoepfe im Team-Panel (./TeamAktionen).
  const [verlaufTeam, setVerlaufTeam] = useState<Eintrag | null>(null);
  const [vergleichTeam, setVergleichTeam] = useState<Eintrag | null>(null);
  const spieleVon = useCallback(async (e: AktionTeam): Promise<Match[]> => {
    if (!e.matchesWeg) return e.matches;
    if (nachMatches[e.rank]) return nachMatches[e.rank];
    const ids = e.players.map((p) => p.id).filter(Boolean).join(',');
    if (!ids || !lbFenster) return [];
    try {
      const j = await (await fetch(`/api/cup-leaderboard?event=${encodeURIComponent(lbFenster.eventId)}&window=${encodeURIComponent(lbFenster.windowId)}&ids=${encodeURIComponent(ids)}`)).json() as { entries?: Eintrag[] };
      const treffer = (j.entries ?? []).find((x) => x.rank === e.rank) ?? (j.entries ?? [])[0];
      setNachMatches((alt) => ({ ...alt, [e.rank]: treffer?.matches ?? [] }));
      return treffer?.matches ?? [];
    } catch { return []; }
  }, [nachMatches, lbFenster]);
  useEffect(() => { setNachMatches({}); }, [lbFenster?.windowId]);
  useEffect(() => {
    const e = tabelle.find((x) => x.rank === offen);
    if (!e?.matchesWeg || nachMatches[e.rank] || !lbFenster) return undefined;
    let weg = false;
    const ids = e.players.map((p) => (p as { id?: string }).id).filter(Boolean).join(',');
    if (!ids) return undefined;
    fetch(`/api/cup-leaderboard?event=${encodeURIComponent(lbFenster.eventId)}&window=${encodeURIComponent(lbFenster.windowId)}&ids=${encodeURIComponent(ids)}`)
      .then((r) => r.json())
      .then((j: { entries?: Eintrag[] }) => {
        if (weg) return;
        const treffer = (j.entries ?? []).find((x) => x.rank === e.rank) ?? (j.entries ?? [])[0];
        setNachMatches((alt) => ({ ...alt, [e.rank]: treffer?.matches ?? [] }));
      })
      .catch(() => { if (!weg) setNachMatches((alt) => ({ ...alt, [e.rank]: [] })); });
    return () => { weg = true; };
  }, [offen, tabelle, lbFenster, nachMatches]);

  /*
   * K/D im Team-Kasten wie bei Osirion: Elims durch die echten Tode aus den Replays (Betreiber, 7.11.2026: Focus stand bei 21,25 - 85 Elims durch 4 Spiele ohne Sieg;
   * im Reload stirbt man aber oefter als einmal je Spiel, Osirion zeigt 4,72). Nur wenn alle Spieler des Teams die echten Tode haben, sonst bleibt Epics Rechnung.
   */
  const [echteKd, setEchteKd] = useState<Record<string, number>>({});
  const [teamSchaden, setTeamSchaden] = useState<Record<string, number>>({});
  useEffect(() => {
    const e = tabelle.find((x) => x.rank === offen);
    const p = e?.players.find((x) => /^[0-9a-f-]{32,36}$/i.test(String((x as { id?: string }).id)));
    if (!e || !p || !lbFenster) return undefined;
    const key = `${lbFenster.windowId}|${e.rank}`;
    if (key in echteKd) return undefined;
    let weg = false;
    fetch(`/api/spieler-detail?event=${encodeURIComponent(lbFenster.eventId)}&window=${encodeURIComponent(lbFenster.windowId)}&id=${String((p as { id?: string }).id)}`)
      .then((r) => r.json())
      .then((j: { mitglieder?: Array<{ replay?: { kills?: number | null; tode?: number | null; killsNachAus?: number; damage?: number } | null }> }) => {
        if (weg) return;
        const m = j.mitglieder ?? [];
        const echt = m.length > 0 && m.every((x) => x.replay?.killsNachAus !== undefined && typeof x.replay?.tode === 'number');
        const kills = m.reduce((s, x) => s + (x.replay?.kills ?? 0), 0);
        const tode = m.reduce((s, x) => s + (x.replay?.tode ?? 0), 0);
        setEchteKd((alt) => ({ ...alt, [key]: echt ? kills / Math.max(1, tode) : NaN }));
        // Damage To Players im Team-Kasten statt Ø Punkte (Betreiber, 7.11.2026: "das ist schon wichtiger als Average Points").
        const mitSchaden = m.length > 0 && m.every((x) => typeof x.replay?.damage === 'number');
        setTeamSchaden((alt) => ({ ...alt, [key]: mitSchaden ? m.reduce((s, x) => s + (x.replay?.damage ?? 0), 0) : NaN }));
      })
      .catch(() => { /* dann Epics Rechnung */ });
    return () => { weg = true; };
  }, [offen, tabelle, lbFenster, echteKd]);
  const kdVon = (e: { rank: number; kd: number }) => { const v = lbFenster ? echteKd[`${lbFenster.windowId}|${e.rank}`] : undefined; return typeof v === 'number' && Number.isFinite(v) ? v : e.kd; };

  // Vor dem Laden der Spielerwerte bestimmt - Solo-Cups zeigen die Player Stats im Reiter "teams".
  const soloCup = useMemo(() => {
    if (tabelle.length > 0) return tabelle.every((e) => e.players.length === 1);
    const woran = `${cup?.titel ?? ''} ${cup?.untertitel ?? ''} ${id}`.toLowerCase();
    return /\bsolo/.test(woran);
  }, [tabelle, cup, id]);

  /*
   * Die Teamgroesse fuer den Untertitel "Werte je Duo/Trio/Squad" (Betreiber, 24.11.2026: ein Squads-Cup stand faelschlich als "Duo" da - die Zahl war fest verdrahtet).
   * Am verlaesslichsten aus der Bestenliste selbst (die groesste Aufstellung, falls einzelne Teams live noch unvollstaendig genannt sind), sonst aus Epics Playlist.
   */
  const teamGroesse = useMemo(() => {
    if (tabelle.length > 0) { const m = Math.max(...tabelle.map((e) => e.players.length)); if (m > 0) return m; }
    return teamGroesseAus(fenster?.playlist) ?? null;
  }, [tabelle, fenster]);

  useEffect(() => {
    // Ein Druck auf den Reload-Knopf holt die Werte noch einmal - still, ohne dass die Liste verschwindet.
    const vonHand = neuNr !== spielerNeuGesehen.current;
    // Bei einem Solo-Cup stehen die Player Stats im Reiter "teams" (dort heisst er Player Stats) - auch dort laden.
    if ((reiter !== 'spieler' && !(soloCup && reiter === 'teams') && !vorladen) || !fenster || (spielerWerte && !vonHand)) return;
    spielerNeuGesehen.current = neuNr;
    let weg = false;
    if (!spielerWerte) setSpielerLaedt(true);
    let nochmal: ReturnType<typeof setTimeout> | null = null;
    fetch(`/api/cup-spieler?window=${encodeURIComponent(fenster.windowId)}`
      + `&event=${encodeURIComponent(fenster.eventId)}${summenFenster ? `&windows=${summenText}` : ''}${Date.now() < handFrischBis.current ? '&frisch=1' : ''}`)
      .then((r) => r.json())
      .then((j) => {
        if (weg) return;
        if (!Array.isArray(j?.spieler)) throw new Error('keine Spielerliste');
        setSpielerFehlt(false);
        setSpielerWerte(j);
      })
      .catch(() => {
        if (weg || spielerWerte) return;
        setSpielerWerte(null);
        setSpielerFehlt(true);
        nochmal = setTimeout(() => { if (!weg) setSpielerVersuch((v) => v + 1); }, 10_000);
      })
      .finally(() => { if (!weg) setSpielerLaedt(false); });
    return () => { weg = true; if (nochmal) clearTimeout(nochmal); };
  }, [reiter, fenster, spielerWerte, neuNr, summenFenster, summenText, soloCup, spielerVersuch, vorladen]);

  // Wer die Bestenliste sieht, klickt als Naechstes auf die Stats: sie werden schon geholt, sobald die Tabelle steht - der Reiter ist dann sofort da.
  useEffect(() => {
    setVorladen(false);
    if (laedt || !fenster) return undefined;
    const uhr = setTimeout(() => setVorladen(true), 600);
    return () => clearTimeout(uhr);
  }, [laedt, fenster]);

  // Solange die Replays eines Spieltags ausgewertet werden, alle zwei Minuten nachsehen - die Werte erscheinen dann ohne Neuladen.
  // Waehrend der Spieltag laeuft (oder eben zu Ende ging) alle 45 s, auch wenn schon Werte da sind (14.11.2026: vorher blieben die Werte nach dem
  // ersten Laden stehen, bis jemand neu lud - "6 Matches gespielt, 3 ausgewertet").
  const spielerLive = !!fenster && (fenster.status === 'live' || (typeof fenster.end === 'number' && Date.now() - fenster.end < 3 * 3_600_000));
  useEffect(() => {
    if (reiter !== 'spieler' || !fenster || !spielerWerte || (spielerWerte.vorhanden && !spielerLive)) return undefined;
    const ende = fenster.end ?? fenster.begin ?? null;
    if (typeof ende === 'number' && Date.now() - ende > 31 * 86_400_000) return undefined;
    let weg = false;
    const uhr = setInterval(() => {
      fetch(`/api/cup-spieler?window=${encodeURIComponent(fenster.windowId)}&event=${encodeURIComponent(fenster.eventId)}${summenFenster ? `&windows=${summenText}` : ''}`)
        .then((r) => r.json())
        .then((j) => { if (!weg && j && !j.error) setSpielerWerte(j); })
        .catch(() => { /* beim naechsten Mal */ });
    }, spielerLive ? 45_000 : 120_000);
    return () => { weg = true; clearInterval(uhr); };
  }, [reiter, fenster, spielerWerte, summenFenster, summenText, spielerLive]);

  /*
   * Zu jedem Team dieses Spieltags der gepflegte Twitch-Kanal.
   *
   * Wer keinen hinterlegt hat, kommt hier nicht vor - und taucht deshalb
   * auch in der Streamliste nicht auf. Das ist gewollt: lieber eine kurze,
   * richtige Liste als eine lange mit falschen Kanaelen.
   */
  const mitTwitch = useMemo(() => {
    const raus: Array<{
      kanal: string; name: string; rang: number; punkte: number;
    }> = [];
    // Wie oben: nur unter "Streams" gebraucht.
    if (reiter !== 'streams') return raus;
    /*
     * Doppelte ueber eine Menge aussortieren, nicht ueber die Liste selbst.
     *
     * Vorher stand hier ein raus.some(...) je Spieler - also ein Durchlauf
     * durch alles schon Gefundene, zwanzigtausendmal. Das waechst im
     * Quadrat und war bei einem vollen Feld die teuerste Stelle der ganzen
     * Seite. Eine Menge beantwortet dieselbe Frage in einem Schritt.
     */
    const gesehen = new Set<string>();
    for (const e of tabelleTraege) {
      for (const sp of e.players) {
        const kanal = profilVon(sp)?.twitch?.trim();
        if (!kanal) continue;
        const schluessel = kanal.toLowerCase();
        if (gesehen.has(schluessel)) continue;
        gesehen.add(schluessel);
        raus.push({ kanal, name: namenVon(sp), rang: e.rank, punkte: e.points });
      }
    }
    return raus;
  }, [reiter, tabelleTraege, profilVon, namenVon]);

  useEffect(() => {
    if (reiter !== 'streams' || !mitTwitch.length || live) return;
    let weg = false;
    setLiveLaedt(true);
    fetch('/api/live-status', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usernames: mitTwitch.map((x) => x.kanal) }),
    })
      .then((r) => r.json())
      .then((j) => { if (!weg) setLive(j ?? {}); })
      .catch(() => { if (!weg) setLive({}); })
      .finally(() => { if (!weg) setLiveLaedt(false); });
    return () => { weg = true; };
  }, [reiter, mitTwitch, live]);

  useEffect(() => {
    if (reiter !== 'streams' || ordner) return;
    let weg = false;
    fetch('/api/dashboard').then((r) => r.json())
      .then((j) => { if (!weg) setOrdner(j?.folders ?? []); })
      .catch(() => { if (!weg) setOrdner([]); });
    return () => { weg = true; };
  }, [reiter, ordner]);

  /**
   * Einen Kanal in einen Ordner legen.
   *
   * Die Schnittstelle nimmt immer die ganze Liste entgegen, also wird sie
   * hier vollstaendig zurueckgeschrieben - mit genau einer Aenderung. Ein
   * Kanal, der schon drin ist, wird nicht doppelt eingetragen.
   */
  const inOrdner = useCallback(async (kanal: string, ziel: string, name?: string) => {
    const liste = ordner ?? [];
    const eintrag = { twitch: kanal.toLowerCase(), twitter: kanal.toLowerCase() };

    const neu = ziel === 'neu'
      ? [...liste, {
        id: `ordner-${Date.now().toString(36)}`,
        name: (name ?? '').trim() || 'Neuer Ordner',
        streamers: [eintrag],
      }]
      : liste.map((o) => (o.id === ziel && !o.streamers.some((x) =>
        x.twitch.toLowerCase() === eintrag.twitch)
        ? { ...o, streamers: [...o.streamers, eintrag] } : o));

    setOrdnerStand(t('speichert …'));
    try {
      const r = await fetch('/api/dashboard', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folders: neu }),
      });
      if (!r.ok) throw new Error(String(r.status));
      const j = await r.json();
      setOrdner(j?.data?.folders ?? neu);
      const wohin = ziel === 'neu'
        ? ((name ?? '').trim() || 'Neuer Ordner')
        : (liste.find((o) => o.id === ziel)?.name ?? '');
      setOrdnerStand(`${kanal} → ${wohin}`);
      setOrdnerFuer(null); setNeuerOrdner('');
    } catch {
      setOrdnerStand(t('Konnte nicht gespeichert werden.'));
    }
  }, [ordner, t]);

  /** Die Match-Id in die Zwischenablage - mit sichtbarer Rueckmeldung. */
  const idKopieren = useCallback((id: string) => {
    void navigator.clipboard.writeText(id)
      .then(() => { setKopiert(id); setTimeout(() => setKopiert(null), 1500); })
      .catch(() => setKopiert(null));
  }, []);

  // ---- Leaderboard ---------------------------------------------------
  const laden = useCallback(async (f: Fenster, tageListe?: string[] | null) => {
    // Beim Nachfassen und beim Reload bleibt die Tabelle stehen (Betreiber, 7.11.2026: nach dem Reload war sie 30 s leer) - und das offene Team bleibt offen.
    if (ganzGeladen.current !== f.windowId) { setLaedt(true); setOffen(null); }
    /*
     * Von Hand nachgetragene Turniere haben keine Bestenliste.
     *
     * Der FNCS Global Championship wird auf einer LAN gespielt; Epic legt
     * dafuer kein Leaderboard-Fenster an. Ohne diese Abkuerzung fragt die
     * Seite trotzdem und schreibt Epics rohe 404-Meldung samt Adresse in
     * die Anzeige - fuer Besucher unverstaendlich und haesslich dazu.
     */
    // Ausser beim Finale der Globals: dort rechnet die Schnittstelle Day 1
    // und Day 2 zusammen (app/api/cup-leaderboard, globalsGesamt).
    if (f.eventId.startsWith('manuell_') && !istGlobalsEvent(f.eventId)) {
      setTabelle([]);
      setStand(t('Keine Bestenliste — dieses Turnier wird auf einer LAN gespielt.'));
      setLaedt(false);
      return;
    }
    /*
     * Ein Spieltag, der noch nicht begonnen hat, hat keine Bestenliste.
     *
     * Bei Ranked Cups legt Epic die Liste einer Rangstufe erst mit dem
     * Start an; vorher antwortet es mit "Event window not found", und
     * genau das stand roh auf der Seite - mit Epics Adresse und Konto-Id.
     * Der Betreiber: "?". Also gar nicht erst fragen.
     */
    if (f.status === 'kommt') {
      setTabelle([]);
      setStand(t('Noch keine Ergebnisse — der Spieltag hat noch nicht begonnen.'));
      setLaedt(false);
      return;
    }
    /*
     * Erst der Anfang, dann Stufe um Stufe tiefer.
     *
     * Vorher holte diese Seite beim Oeffnen alle zehntausend Plaetze auf
     * einmal. Das sind bei Epic hundert Seiten und zwanzigtausend
     * aufzuloesende Namen; die Anfrage lief in Vercels Zeitgrenze und kam
     * gar nicht an. Angezeigt blieben die ersten fuenfhundert - und weil im
     * Geladenen gesucht wird, war jeder Spieler dahinter unauffindbar.
     *
     * Jetzt wird gestaffelt geladen: fuenfhundert stehen nach wenigen
     * Sekunden da, danach werden es zweitausend, fuenftausend, zehntausend.
     * Jede Stufe ersetzt die Tabelle, sobald sie da ist. Bricht eine ab,
     * bleibt die vorige stehen.
     */
    const holeStueck = async (von: number, seiten: number) => {
      const frisch = von === 0 && Date.now() < handFrischBis.current ? '&frisch=1' : '';
      // Mehrere Tage eines Finales zusammen: Epics Bestenlisten der Tage werden addiert (Punkte, Siege, Eliminierungen) und neu gereiht.
      const r = await fetch(tageListe && tageListe.length > 1
        ? `/api/cup-leaderboard?event=${encodeURIComponent(f.eventId)}&windows=${tageListe.map(encodeURIComponent).join(',')}${frisch}`
        : `/api/cup-leaderboard?event=${encodeURIComponent(f.eventId)}`
          + `&window=${encodeURIComponent(f.windowId)}&von=${von}&seiten=${seiten}${frisch}` + (liveV.current ? `&sv=${liveV.current}` : ''));
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? 'nicht ladbar');
      return d as { entries?: Eintrag[]; updated?: string; totalPages?: number };
    };

    /*
     * Wer gerade laedt, darf schreiben - und nur der.
     *
     * Die Bestenliste wird waehrend eines laufenden Cups im Minutentakt
     * nachgefasst, und ein Spieltagwechsel startet sie ohnehin neu. Ohne
     * diese Marke koennte eine langsame tiefe Stufe eines alten Aufrufs
     * die frische Tabelle eines neuen ueberschreiben - sichtbar als
     * Bestenliste des falschen Tages.
     */
    laufNr.current += 1;
    const meiner = laufNr.current;
    const nochMeins = () => laufNr.current === meiner;
    /*
     * Nie rueckwaerts (Betreiber, 14.11.2026: "steht 21:54, dann Reload und es geht auf 53 zurueck"). Die frische erste Seite und die ganze Liste aus dem
     * Vorrat kommen getrennt an; der Vorrat kann eine Minute aelter sein. Eine Antwort, die aelter ist als das, was schon dasteht, wird verworfen.
     */
    const nichtAelter = (updated?: string) => {
      const zeit = Date.parse(updated ?? '') || 0;
      if (neuesterStand.current.w === f.windowId && zeit && zeit < neuesterStand.current.t) return false;
      if (zeit) neuesterStand.current = { w: f.windowId, t: zeit };
      return true;
    };

    try {
      /*
       * Die ganze Liste in einer Antwort (app/api/cup-leaderboard, ganz=1) - vorbei gegangen oder laufend (Betreiber, 30.10.2026: "direkt alle 10k, nicht
       * mit der Zeit"). Vorbei: der Vorrat muss nach dem Ende gebaut sein; laufend: hoechstens zwei Minuten alt. Nur wenn der Server auch nach dem
       * Warten keine hat, geht es wie frueher in Stufen weiter.
       */
      if (!(tageListe && tageListe.length > 1)) {
        // Was schon einmal da war, steht sofort da.
        // Beim Nachfassen im laufenden Cup steht die ganze Tabelle schon da: dann nicht auf hundert Plaetze zurueckfallen.
        const nachfassen = ganzGeladen.current === f.windowId;
        const gemerkt = nachfassen ? null : schnellLesen<Eintrag>(f.windowId);
        if (gemerkt?.length) { setTabelle(gemerkt); setLaedt(false); }
        /*
         * Die erste Seite laeuft neben der ganzen Liste her (7.11.2026). Bisher wartete die Tabelle auf alle 10.000 Plaetze - fehlte der Vorrat, bis zu 55 Sekunden, waehrend die
         * ersten hundert Plaetze laengst bereitlagen. Wer zuerst kommt, steht da; die ganze Liste ersetzt die Seite, sobald sie kommt.
         */
        let ganzDa = false;
        if (!nachfassen) void holeStueck(0, 1).then((e) => {
          if (ganzDa || !nochMeins() || !e.entries?.length || !nichtAelter(e.updated)) return;
          setTabelle(e.entries);
          schnellMerken(f.windowId, e.entries);
          setStand(`${t('Stand')} ${new Date(e.updated ?? Date.now()).toLocaleTimeString(ort)}`);
          setLaedt(false);
          // Solange die ganze Liste kommt, steht das dabei: Suche und Friends sehen sonst nur die ersten Plaetze.
          setVertieft(true);
        }).catch(() => {});
        /*
         * Laufend oder seit weniger als sechs Stunden vorbei: der Vorrat darf hoechstens zwei Minuten alt sein, Epic traegt nach dem Ende noch lange nach
         * (Betreiber, 7.11.2026: um 22:03 stand noch "as of 21:38"). Der Server schickt dann sofort den vorhandenen und baut den neuen im Hintergrund.
         * Der Reload-Knopf verlangt einen neuen Bau, wartet aber nicht darauf: die alte Liste bleibt, die neue kommt beim naechsten Nachfassen.
         */
        const hand = Date.now() < handFrischBis.current;
        const laeuftJetzt = f.status !== 'vorbei' || Date.now() - (f.end ?? 0) < 6 * 3_600_000;
        const ab = hand ? Date.now() : laeuftJetzt ? Date.now() - 2 * 60_000 : (f.end ?? 0) + 10 * 60_000;
        const frischHand = '';
        if (hand && nachfassen) void holeStueck(0, 1).then((e) => {
          if (!nochMeins() || !e.entries?.length || !nichtAelter(e.updated)) return;
          // Die ersten Plaetze gleich frisch, der Rest folgt mit der ganzen Liste.
          setTabelleRoh((alt) => [...(e.entries ?? []), ...alt.filter((x) => x.rank > Math.max(...(e.entries ?? []).map((y) => y.rank)))]);
          setStand(`${t('Stand')} ${new Date(e.updated ?? Date.now()).toLocaleTimeString(ort)}`);
        }).catch(() => {});
        const g = await fetch(`/api/cup-leaderboard?event=${encodeURIComponent(f.eventId)}&window=${encodeURIComponent(f.windowId)}&ganz=1&ab=${Math.round(ab)}${laeuftJetzt || hand ? '&live=1' : ''}${frischHand}`)
          .then((r) => r.json()).catch(() => null) as { entries?: Eintrag[]; updated?: string } | null;
        if (!nochMeins()) return;
        if (g?.entries?.length && !nichtAelter(g.updated)) {
          // Aelter als die frische erste Seite, die schon dasteht: die frischen Plaetze bleiben, nur dahinter kommt der Rest aus der ganzen Liste.
          // Der Stand bleibt der neuere; beim naechsten Nachfassen kommt alles frisch.
          ganzDa = true;
          setTabelleRoh((alt) => {
            const bis = alt.length ? Math.max(...alt.map((y) => y.rank)) : 0;
            return [...alt, ...(g.entries ?? []).filter((x) => x.rank > bis)];
          });
          ganzGeladen.current = f.windowId;
          setVertieft(false); setLaedt(false);
          return;
        }
        if (g?.entries?.length) {
          ganzDa = true;
          setVertieft(false);
          ganzGeladen.current = f.windowId;
          setTabelle(g.entries);
          schnellMerken(f.windowId, g.entries);
          setStand(`${t('Stand')} ${new Date(g.updated ?? Date.now()).toLocaleTimeString(ort)}`);
          setLaedt(false);
          return;
        }
      }
      setVertieft(false);
      const erste = await holeStueck(0, ERSTE_SEITEN);
      if (!nochMeins() || !nichtAelter(erste.updated)) return;
      const anfang = erste.entries ?? [];
      setTabelle(anfang);
      // Ohne die Zahl - die steht daneben, mit dem passenden Wort. Zweimal
      // dieselbe Groesse, einmal gerundet und einmal genau, war die
      // haeufigste Nachfrage zu dieser Seite.
      setStand(anfang.length
        ? `${t('Stand')} ${new Date(erste.updated ?? Date.now()).toLocaleTimeString(ort)}`
        : t('Noch keine Ergebnisse'));
      setLaedt(false);

      /*
       * Der Rest des Feldes, ohne dass jemand darauf wartet.
       *
       * Gezaehlt wird in Seiten, nicht in Plaetzen: wie viele Eintraege auf
       * eine Seite gehen, entscheidet Epic, und bei einem kleinen Finale ist
       * die erste Seite schon die letzte. Schluss ist, wenn Epic keine
       * weitere Seite mehr nennt oder die zehntausend voll sind - mehr gibt
       * es dort nicht.
       */
      const seitenGesamt = erste.totalPages ?? 0;
      if (anfang.length && seitenGesamt > ERSTE_SEITEN) {
        void (async () => {
          setVertieft(true);
          let alle = anfang;
          let von = ERSTE_SEITEN;
          let ende = seitenGesamt;

          while (von < ende && alle.length < MAX_PLAETZE && nochMeins()) {
            let stueck;
            try {
              stueck = await holeStueck(von, STUECK_SEITEN);
            } catch {
              break; // dann bleibt stehen, was bis hierher angekommen ist
            }
            if (!nochMeins()) return;
            const neu = stueck.entries ?? [];
            if (!neu.length) break;
            alle = alle.concat(neu);
            setTabelle(alle);
            if (stueck.totalPages) ende = stueck.totalPages;
            von += STUECK_SEITEN;
          }
          if (nochMeins()) setVertieft(false);
        })();
      }
    } catch (e) {
      if (!nochMeins()) return;
      const meldung = (e as Error).message || '';
      /*
       * Eine Liste, die Epic (noch) nicht kennt, ist kein Fehler der Seite:
       * die Stufe eines Ranked Cups entsteht erst mit dem Start. Alles
       * andere kurz und lesbar - die rohe Adresse gehoert in die Konsole.
       */
      if (/not found|404/i.test(meldung)) {
        setStand(t('Noch keine Ergebnisse'));
      } else {
        console.error('Bestenliste:', meldung);
        setStand(t('Die Bestenliste ist gerade nicht erreichbar. Es wird gleich noch einmal versucht.'));
      }
      setTabelle([]);
      setLaedt(false);
    }
  }, []);

  /*
   * Waehrend eines laufenden Fensters die Bestenliste nachfassen.
   *
   * Eine Minute ist der richtige Takt: eine Runde dauert etwa zwoelf, und
   * Epic schreibt seine Bestenliste kurz nach jeder Runde fort. Haeufiger
   * waere Last ohne Gewinn, seltener saehe man das Ende einer Runde erst
   * mit Verspaetung.
   */
  // Alle 30 Sekunden, solange der Cup laeuft und noch sechs Stunden danach (Betreiber, 7.11.2026: "jede Minute oder alle 30 Sekunden").
  const kurzVorbei = !!lbFenster && lbFenster.status === 'vorbei' && Date.now() - (lbFenster.end ?? 0) < 6 * 3_600_000;
  useEffect(() => {
    if ((!laeuftGerade && !kurzVorbei) || !lbFenster || liveStrom.live) return undefined;
    return sichtbarerTakt(() => { void laden(lbFenster, summenFenster); }, 10_000);
  }, [laeuftGerade, kurzVorbei, lbFenster, laden, summenFenster, liveStrom.live]);

  useEffect(() => { if (lbFenster) laden(lbFenster, summenFenster); }, [lbFenster, laden, summenFenster]);
  // Der Datenstrom meldet einen neuen Stand: sofort nachfassen (useLiveFenster oben).
  useEffect(() => { liveLaden.current = () => { if (lbFenster) void laden(lbFenster, summenFenster); }; }, [lbFenster, laden, summenFenster]);

  /**
   * Ein Match absagen oder die Absage zuruecknehmen - nur der Admin, mit
   * Rueckfrage (lib/abgesagt). Das Match bleibt sichtbar, seine Punkte
   * zaehlen nicht mehr.
   */
  const absagen = async (sp: Spiel, ja: boolean) => {
    if (!lbFenster) return;
    const frage = ja
      ? t('Dieses Match absagen? Seine Punkte, Elims und das Spiel fallen für alle Teams aus dem Leaderboard. Das Match bleibt als „abgesagt“ sichtbar. Das Leaderboard zeigt es nach spätestens einer halben Minute.')
      : t('Die Absage zurücknehmen? Das Match zählt dann wieder.');
    if (!window.confirm(frage)) return;
    setAbsageFehler('');
    try {
      const r = await fetch('/api/cup-matches/absagen', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        // In der Gesamtwertung traegt jedes Match sein Fenster (der Tag, zu dem es gehoert).
        body: JSON.stringify({ windowId: (sp as { fenster?: string }).fenster ?? lbFenster.windowId, sessionId: sp.id, abgesagt: ja }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok) { setAbsageFehler(j?.error ?? `HTTP ${r.status}`); return; }
      setSpiele((v) => (v ? v.map((x) => (x.id === sp.id ? { ...x, abgesagt: ja } : x)) : v));
      void laden(lbFenster, summenFenster);
    } catch { setAbsageFehler(t('Keine Verbindung zum Server.')); }
  };

  useEffect(() => {
    if (!lbFenster || lbFenster.status !== 'live' || liveStrom.live) return;
    // Ein kleines Feld ist in einem Wimpernschlag geholt, zehntausend
    // Plaetze brauchen hundert Abfragen bei Epic. Deshalb wird ein grosses
    // Leaderboard seltener aufgefrischt, statt die Quelle im Minutentakt
    // mit hundert Anfragen zu belegen.
    // Kleines Feld alle 20 s (Betreiber, 8.11.2026: "seit 2 Minuten nicht updated"), grosses alle 90 s.
    const takt = tabelle.length > 1000 ? 90_000 : 5_000;
    return sichtbarerTakt(() => { void laden(lbFenster, summenFenster); }, takt);
  }, [lbFenster, laden, tabelle.length, summenFenster, liveStrom.live]);

  /*
   * Getippt wird sofort, gefiltert eine Spur spaeter.
   *
   * Bei zehntausend Zeilen kostet jeder Tastendruck einen vollstaendigen
   * Durchlauf durch das ganze Feld. React arbeitet den zuerst ab und zeichnet
   * das Eingabefeld erst danach neu - der Betreiber sah seinen eigenen Text
   * dadurch erst nach rund zehn Sekunden.
   *
   * useDeferredValue dreht die Reihenfolge um: das Eingabefeld haengt am
   * sofortigen Wert und steht ohne Verzoegerung da, die Tabelle am
   * nachlaufenden. Solange beide auseinanderliegen, wird gerade gefiltert -
   * daran haengt der Kringel neben dem Feld.
   */
  const sucheTraege = useDeferredValue(suche);
  const suchtGerade = suche !== sucheTraege;

  const gefiltertSuche = useMemo(() => {
    const q = sucheTraege.trim().toLowerCase();
    if (!q) return tabelle;
    /*
     * Gesucht wird in beiden Namen.
     *
     * Wer "vico" tippt, meint den Spieler - ob Epic ihn gerade als
     * "VicO" oder als "[EWC2026] FaZe VicO" fuehrt, ist ihm gleich. Und
     * wer den vollen Turniernamen kennt, soll ihn auch eingeben duerfen.
     */
    return tabelle.filter((e) => e.players.some((p) =>
      p.name.toLowerCase().includes(q)
      || namenVon(p).toLowerCase().includes(q)));
  }, [tabelle, sucheTraege, namenVon]);

  /**
   * Seitenweise blaettern statt endlos nachladen.
   *
   * Gesucht wird trotzdem im ganzen Feld und nicht nur auf der offenen
   * Seite - sonst faende man einen Spieler auf Platz 4000 nie.
   */
  const [proSeite, setProSeite] = useState<number>(ZEILEN_PRO_SEITE[0]);
  const [seite, setSeite] = useState(1);
  // Das eigene Team: wer sein Epic-Konto verknuepft hat, sieht sich in der Tabelle hervorgehoben (wie bei Osirion).
  const zugang = useZugang();
  const meineId = zugang.epicId;
  /** Der Reload-Knopf fuer VIPs: Bestenliste, Runden, Spielerwerte und Statistik des gewaehlten Spieltags auf den neuesten Stand. */
  const vonHandNeu = useCallback(() => {
    if (!lbFenster || handLaedt) return;
    handFrischBis.current = Date.now() + 45_000;
    setHandLaedt(true);
    setNeuNr((n) => n + 1);
    setNachladen((n) => n + 1);
    void laden(lbFenster, summenFenster).finally(() => { setHandStand(Date.now()); setHandLaedt(false); });
    // Der neue Bau laeuft auf dem Server; nach 20 und 45 Sekunden noch einmal nachsehen.
    setTimeout(() => { void laden(lbFenster, summenFenster); }, 20_000);
    setTimeout(() => { void laden(lbFenster, summenFenster); }, 45_000);
  }, [lbFenster, handLaedt, laden, summenFenster]);
  const handKnopf = (zugang.vip || zugang.admin) && lbFenster && lbFenster.status !== 'kommt' ? (
    <button type="button" onClick={vonHandNeu} disabled={handLaedt}
      title={handStand ? `${t('Zuletzt neu geladen:')} ${new Date(handStand).toLocaleTimeString(ort)}` : t('Bestenliste, Matches und Statistik auf den neuesten Stand bringen')}
      aria-label={t('Neu laden')}
      className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-zinc-800 bg-zinc-900/80 text-slate-400 transition hover:border-sky-500 hover:text-sky-400 disabled:opacity-60">
      <svg viewBox="0 0 20 20" className={`h-3.5 w-3.5 ${handLaedt ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 10a6 6 0 1 1-1.8-4.3" /><path d="M16 3.5v3.7h-3.7" /></svg>
    </button>
  ) : null;
  const teamName = useCallback((e: AktionTeam) => (e.players as Spieler[]).map(namenVon).join(' + '), [namenVon]);
  // Gesucht wird nach dem angezeigten und dem Ingame-Namen (Betreiber, 7.11.2026: "Focus" fand den Ersten nicht).
  const teamSuche = useCallback((e: AktionTeam) => (e.players as Spieler[]).map((p) => `${namenVon(p)} ${p.name ?? ''}`).join(' '), [namenVon]);
  const teamBild = useCallback((e: AktionTeam) => (e.players as Spieler[]).find((p) => p.img)?.img ?? null, []);
  const verlaufZu = useCallback(() => setVerlaufTeam(null), []);
  const vergleichZu = useCallback(() => setVergleichTeam(null), []);
  const istMein = useCallback((e: { players: Array<{ id?: string }> }) =>
    Boolean(meineId) && e.players.some((p) => String(p.id ?? '').replace(/-/g, '').toLowerCase() === meineId), [meineId]);

  /*
   * Das Freunde-Leaderboard (Betreiber, 4.10.2026: "zwischen normalem Leaderboard und Friends umschalten, um zu sehen, wie meine Freunde
   * platziert sind - wie bei Osirion"). Die Freunde gibt der Spieler im Dashboard selbst frei (Epic-Zustimmung, app/api/auth/epic/freunde).
   */
  const [freundeIds, setFreundeIds] = useState<Set<string>>(() => new Set());
  const [freundeGeladen, setFreundeGeladen] = useState(false);
  const [nurFreunde, setNurFreunde] = useState(false);
  useEffect(() => {
    if (!meineId) return undefined;
    let weg = false;
    let uhr: ReturnType<typeof setTimeout> | null = null;
    /*
     * Bis zu dreimal (Betreiber, 7.11.2026: manchmal hiess es, niemand aus der Freundesliste habe gespielt). Eine einzelne fehlgeschlagene Antwort sah bisher aus wie eine leere Liste.
     */
    const hole = (versuch: number) => {
      fetch('/api/auth/epic/freunde', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
        .then((j) => {
          if (weg) return;
          const ids: string[] = j?.ok ? j.ids ?? [] : [];
          if (ids.length) setFreundeIds(new Set<string>(ids));
          if (!ids.length && versuch < 3) { uhr = setTimeout(() => hole(versuch + 1), 2500 * versuch); return; }
          setFreundeGeladen(true);
        });
    };
    hole(1);
    return () => { weg = true; if (uhr) clearTimeout(uhr); };
  }, [meineId]);
  /*
   * Freunde: nur die Freunde, dazu der Spieler selbst - und jedes Team einmal.
   *
   * Ohne freigegebene Freunde blieb sonst nur der eigene Eintrag stehen ("das Friends Leaderboard zeigt nur mich, mehrfach"; Betreiber, 19.10.2026): eine Liste,
   * die aussieht, als wuerden Freunde fehlen. Jetzt bleibt sie leer, und der Hinweis darunter sagt, dass noch keine Freunde freigegeben sind.
   */
  const gefiltert = useMemo(() => {
    if (!nurFreunde) return gefiltertSuche;
    if (freundeIds.size === 0) return [];
    const gesehen = new Set<number>();
    return gefiltertSuche.filter((e) => {
      if (gesehen.has(e.rank)) return false;
      const ok = istMein(e) || e.players.some((p) => freundeIds.has(String(p.id ?? '').replace(/-/g, '').toLowerCase()));
      if (ok) gesehen.add(e.rank);
      return ok;
    });
  }, [nurFreunde, gefiltertSuche, freundeIds, istMein]);

  /*
   * Ranked Cups: welche Stufe - wie im Spiel, wo dieselbe Liste ein Menue
   * von Bronze bis Unreal hat. Nur die Stufen, die Epic zu diesem Spieltag
   * fuehrt. Steht ueber der Bestenliste und ueber den Runden.
   */
  const rangWahl = fenster?.raenge?.length ? (
    <label className="flex items-center gap-1.5 text-xs text-slate-500">
      <T>Rang</T>
      <select value={rang}
        onChange={(e) => { setRang(e.target.value); setSeite(1); }}
        className="rounded-lg border border-sky-500/60 bg-zinc-900/80 px-2 py-1
                   text-xs font-semibold text-sky-300 outline-none focus:border-sky-500">
        {[...fenster.raenge]
          .sort((a, b) => RANG_STUFEN.indexOf(a.name) - RANG_STUFEN.indexOf(b.name))
          .map((r) => (
            <option key={r.kennung} value={r.name}>{t(r.name)}</option>
          ))}
      </select>
    </label>
  ) : null;
  // Zurueckgesetzt wird dort, wo Suche oder Spieltag wechseln - ein Effekt
  // dafuer wuerde nur ein zweites Zeichnen hinterherschicken.

  const seitenZahl = Math.max(1, Math.ceil(gefiltert.length / proSeite));
  /**
   * Die tatsaechlich gezeigte Seite.
   *
   * Abgeleitet statt im Zustand gehalten: filtert eine Suche das Feld auf
   * zwei Treffer, waehrend Seite 12 offen ist, stuende sonst eine leere
   * Tabelle da, bis ein Effekt hinterherkorrigiert.
   */
  const seiteJetzt = Math.min(Math.max(1, seite), seitenZahl);
  const zeilen = useMemo(
    () => gefiltert.slice((seiteJetzt - 1) * proSeite, seiteJetzt * proSeite),
    [gefiltert, seiteJetzt, proSeite]);
  /** Das eigene Team in dieser Tabelle - mit seiner Stelle in der gefilterten Liste. */
  const meinTeam = useMemo(() => {
    if (!meineId) return null;
    const i = gefiltert.findIndex(istMein);
    return i >= 0 ? { e: gefiltert[i], index: i } : null;
  }, [meineId, gefiltert, istMein]);

  /**
   * Das Finale, in das sich aus diesem Fenster qualifiziert wird.
   *
   * Gesucht wird in derselben Region und derselben Runde ein Fenster mit
   * Finalkennzeichen. Findet sich keins, bleibt der Verweis weg - dann
   * steht nur die Zahl da.
   */
  const zielFinale = useMemo(() => {
    if (!fenster?.qualifiziert) return null;
    return tage.find((f) => f.istFinale
      && f.region === fenster.region
      && f.runde === fenster.runde
      && f.windowId !== fenster.windowId) ?? null;
  }, [tage, fenster]);

  /**
   * Welche Seitenzahlen stehen unter der Tabelle?
   *
   * Bei zweihundert Seiten kann nicht jede dastehen. Gezeigt werden Anfang,
   * Ende und die Umgebung der offenen Seite; dazwischen steht ein Zeichen
   * fuer die Luecke.
   */
  const seitenLeiste = useMemo(() => {
    const raus: Array<number | 'luecke'> = [];
    const nah = (n: number) => Math.abs(n - seiteJetzt) <= 1;
    for (let i = 1; i <= seitenZahl; i++) {
      if (i === 1 || i === seitenZahl || nah(i)) raus.push(i);
      else if (raus[raus.length - 1] !== 'luecke') raus.push('luecke');
    }
    return raus;
  }, [seitenZahl, seiteJetzt]);

  /** Ein Cup, in dem jeder allein antritt - dann zaehlt man Spieler, nicht Teams. */
  /*
   * Ist das ein Solo-Cup?
   *
   * Am sichersten an der Bestenliste: steht dort ueberall genau ein Spieler,
   * ist es einer. Solange sie noch nicht geladen ist - und beim ersten
   * Aufruf ist sie das nie -, half das aber nicht: dann stand bei einem
   * Solo-Cup weiterhin "Team-Stats" da, mitsamt einem zweiten, leeren
   * Reiter. Deshalb zusaetzlich der Name des Cups; "Solo Victory Cup" sagt
   * es ja bereits.
   */

  /*
   * Bei einem Solo-Cup gibt es den Reiter "Spieler-Stats" aus den Replays
   * nicht - dort sind die Kacheln bereits Spielerwerte. Wer von einem
   * Duo-Cup kommt und dort auf diesem Reiter stand, landete sonst auf einer
   * leeren Seite ohne Knopf zurueck.
   */
  /*
   * Vor einem Finale die Karte live nachziehen (app/api/karten-live): wer die Seite offen hat, stoesst es an, der Server fragt die Quelle hoechstens alle zwanzig Sekunden.
   * Nur von drei Stunden vor bis zehn Minuten nach dem Start, und nur fuer die zweite Runde der Performance Cups oder ein Final-Fenster.
   */
  const liveFinale = useMemo(() => {
    const jetzt = Date.now();
    return tage.find((f) => (f.istFinale || /final|PerformanceEvaluation_Event\d+Round2/i.test(f.windowId)) && f.begin - jetzt < 3 * 3_600_000 && jetzt < f.begin + 10 * 60_000)?.windowId ?? '';
  }, [tage]);
  useEffect(() => {
    if (!liveFinale) return undefined;
    const holen = () => { void fetch(`/api/karten-live?window=${encodeURIComponent(liveFinale)}`, { cache: 'no-store' }).catch(() => {}); };
    holen();
    return sichtbarerTakt(holen, 20_000);
  }, [liveFinale]);

  // Unter Kumulativ zaehlt nicht der Tag, sondern die Summe: die Punkte am Platz, der weiterkommt, ueber alle Tage der Runde (geschaetzt, app/api/cup-leaderboard).
  const [kumGrenze, setKumGrenze] = useState<number | null>(null);
  const kumSchwelle = qual?.schwelle ?? 0;
  const kumEvent = fenster?.eventId ?? '';
  useEffect(() => {
    setKumGrenze(null);
    if (!summenText.includes(',') || !kumSchwelle || !kumEvent) return undefined;
    let weg = false;
    fetch(`/api/cup-leaderboard?event=${encodeURIComponent(kumEvent)}&windows=${summenText}&grenze=${kumSchwelle}`)
      .then((r) => r.json()).then((j: { punkte?: number | null }) => { if (!weg) setKumGrenze(j?.punkte ?? null); }).catch(() => {});
    return () => { weg = true; };
  }, [summenText, kumSchwelle, kumEvent]);

  // Die Reiter "Weg ins Grand Final" und "Karte" gibt es nur, wo es sie gibt (FNCS Solos samt Reload-Reihe; eine hinterlegte Karte).
  const wegDa = !!cup && /fncssolos/i.test(cup.id);
  const kartenAnzahl = kartenZumZeigen.length + (drop ? 1 : 0);
  useEffect(() => {
    if (soloCup && reiter === 'spieler') setReiter('teams');
    // Ranked Cups haben diese Reiter nicht - siehe die Leiste unten.
    if (cup?.art === 'ranked' && ['spieler', 'archiv'].includes(reiter)) setReiter('liste');
    if (reiter === 'weg' && !wegDa) setReiter('liste');
    if (reiter === 'karte' && kartenAnzahl === 0 && fenster && dropFuer === fenster.windowId) setReiter('liste');
  }, [soloCup, reiter, cup?.art, wegDa, kartenAnzahl, fenster, dropFuer]);

  if (fehler) {
    return (
      <main className="flex-1 bg-zinc-950 px-4 py-10 text-slate-200">
        <div className="mx-auto max-w-2xl rounded-xl border border-zinc-800 bg-zinc-900/40 p-6 text-center">
          <p className="text-sm text-slate-400">{fehler}</p>
          <Link href="/events"
            className="mt-4 inline-block rounded-lg bg-sky-500 px-4 py-2 text-sm
                       font-semibold text-white hover:bg-sky-400">
            <T>Zurück zur Übersicht</T>
          </Link>
        </div>
      </main>
    );
  }

  /*
   * Solange der Cup noch gesucht wird: der gemeinsame Ladeschirm.
   *
   * Vorher stand in dieser Zeit die rohe Kennung als Titel
   * ("s42_fncssolos_qual") und darunter "No data." - das sieht aus wie ein
   * Cup ohne Ergebnisse, obwohl die Seite nur noch laedt.
   */
  if (!cup) {
    return (
      <main className="flex-1 bg-zinc-950 text-slate-200">
        <LadeSchirm />
      </main>
    );
  }

  return (
    <main className="flex-1 bg-zinc-950 text-slate-200">
      {/*
        * Kopf mit Turnierbild (Backlog C1, 16.11.2026): ein einheitlicher Kopf auf Handy und Desktop - Zurueck-Link als kleine Pille, der Titel
        * gross in der Anzeigeschrift und umbrechend statt abgeschnitten, darunter Untertitel und die Marken (Live, Finale) alle gleich hoch und
        * rund. "Finale" stand vorher in Gelb/Bernstein - nicht unsere Farbe, jetzt Blau wie der Rest der Seite.
        */}
      <div className="relative overflow-hidden border-b border-zinc-800">
        {cup?.bild && (
          <div aria-hidden className="absolute inset-0">
            <img src={cup.bild} alt="" className="h-full w-full object-cover object-center opacity-30" />
            <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/85 to-zinc-950/40" />
            <div className="absolute inset-0 bg-gradient-to-r from-zinc-950/80 via-transparent to-transparent" />
          </div>
        )}
        <div className="relative mx-auto max-w-[1400px] px-4 pb-6 pt-5 sm:pb-9 sm:pt-7">
          <Link href="/events"
            className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700/80 bg-zinc-950/60 px-3 py-1
                       text-xs font-medium text-slate-300 backdrop-blur transition hover:border-sky-500/70 hover:text-sky-400">
            <T>← Alle Events</T>
          </Link>

          <h1 className="schrift-anzeige mt-3 max-w-4xl break-words text-[1.75rem] font-extrabold leading-tight tracking-tight
                         text-slate-50 sm:mt-4 sm:text-4xl lg:text-[2.75rem]">
            {cup?.titel ?? id}
          </h1>
          {(cup?.untertitel || cup?.live || fenster?.istFinale) && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-sm text-slate-400 sm:mt-3">
              {cup?.untertitel && <span className="mr-1">{cup.untertitel}</span>}
              {cup?.live && (
                <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-rose-500/50 bg-rose-500/15 px-2.5
                                 text-[11px] font-bold uppercase tracking-wider text-rose-300">
                  <span className="relative flex h-1.5 w-1.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-500 opacity-75" />
                    <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-rose-500" />
                  </span>
                  <T>Live</T>
                </span>
              )}
              {fenster?.istFinale && (
                <span className="inline-flex h-6 items-center rounded-full border border-sky-500/50 bg-sky-500/15 px-2.5
                                 text-[11px] font-bold uppercase tracking-wider text-sky-300"><T>Finale</T></span>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-[1400px] px-4 py-5">

        {/* Region - entfaellt bei Events mit gemeinsamem Leaderboard */}
        {cup && Object.keys(cup.regionen).length > 1 && (
          <div className="mb-4 flex flex-wrap gap-1.5">
            {Object.keys(cup.regionen).map((r) => (
              // Jede Region in ihrer Farbe - dieselbe wie in der Statistik.
              <button key={r} onClick={() => setRegion(r)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  region === r ? regionFarbe(r).marke
                    : `bg-zinc-900/60 hover:brightness-125 ${regionFarbe(r).ruhig}`}`}>
                {REGION_TEXT[r] ?? r}
              </button>
            ))}
          </div>
        )}
        {/*
          * Der Weg ins Grand Final bei den FNCS Solos (Betreiber, 20.10.2026: "die Roadmap auch unter Events"): derselbe Plan wie auf der Seite FNCS Solos, fuer die
          * gewaehlte Region - Qualifier, Fast Track, Heats, Last Chance und Finale mit Spielerzahl und Punkteschwelle. Nicht bei den Reload-Reihen: dort gilt eine andere Saison.
          */}
        {cup?.global && (
          <p className="mb-4 text-xs text-slate-500">
            <T>Gemeinsames Leaderboard über alle Regionen — dieses Turnier wird nicht regional getrennt gewertet.</T>
          </p>
        )}

        {/* Spieltage
            Eine Reihe grosser Kacheln, waagerecht scrollbar. Der Versuch, das
            auf Datums-Chips und eine zweite Reihe fuer die Runden einzudampfen,
            war ein Rueckschritt: die Kachel traegt Tag, Runde, Finale, Datum,
            Uhrzeit und Spielzahl auf einen Blick, und genau das soll sie. Der
            stoerende weisse Rollbalken darunter war nie die Kachel, sondern der
            Balken selbst - der ist jetzt grau (siehe globals.css). */}
        {/*
          * Der Weg zur Karte - auf Hoehe der Spieltage, ganz rechts.
          *
          * Ausdruecklich hier und nicht oben beim Turniernamen: "auf dieser
          * Linie, wo auch der Tag steht, aber ganz rechts". Er gehoert zum
          * gewaehlten Spieltag, und genau der steht in dieser Reihe.
          *
          * Klein und rund, mit "Karte bauen" im Mouseover. Der Kartenbau
          * stellt sich ueber event und window selbst ein - anders als frueher
          * muss das Turnier nicht mehr aus einer Liste herausgesucht werden.
          */}
        {tage.length > 0 && (
          <div className="mb-5 flex items-stretch gap-2">
            <div className="flex flex-1 gap-2 overflow-x-auto pb-1">
            {tage.map((f, i) => {
              // Unter Kumulativ sind alle Tage markiert, die zusammengezaehlt werden (Betreiber, 4.11.2026: "nicht einfach gar keinen mehr").
              const aktiv = kumAktiv ? !!summenFenster?.includes(f.windowId) : fenster?.windowId === f.windowId;
              return (
                <button key={f.windowId}
                  onClick={() => { setKumAktiv(false); setFenster(f); setSeite(1); }}
                  className={`min-w-[132px] shrink-0 rounded-xl border px-3 py-2.5 text-left
                              transition ${aktiv
                                ? 'border-sky-500 bg-sky-950/40'
                                : 'border-zinc-800 bg-zinc-900/40 hover:border-zinc-700'}`}>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-100">
                      {fensterNamen[i]?.haupt ?? `${t('Tag')} ${i + 1}`}
                    </span>
                    {f.status === 'live' &&
                      <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />}
                    {!!kartenFuer(f).length && (
                      <span title={`${t('Karten zu diesem Spieltag')}: ${kartenFuer(f).length}`}
                        className="text-[10px] text-sky-400">◆</span>
                    )}
                  </div>
                  {!!fensterNamen[i]?.neben && (
                    <div className="mt-0.5 text-[11px] font-medium text-sky-400/80">
                      {fensterNamen[i].neben}
                    </div>
                  )}
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {tag(f.begin, ort)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {uhr(f.begin, ort)}
                    {f.matchCap ? ` · ${f.matchCap} ${t('Spiele')}` : ''}
                  </div>
                </button>
              );
            })}
            </div>

            {istAdmin && fenster?.eventId && fenster?.windowId && (
              <Link
                href={`/maps?event=${encodeURIComponent(fenster.eventId)}`
                  + `&window=${encodeURIComponent(fenster.windowId)}`}
                prefetch={false}
                title={t('Karte bauen')}
                aria-label={t('Karte bauen')}
                className="grid h-9 w-9 shrink-0 self-center place-items-center
                           rounded-full border border-zinc-700 bg-zinc-950/80
                           text-slate-400 transition hover:border-sky-500
                           hover:text-sky-400">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" strokeWidth="2" strokeLinecap="round"
                  aria-hidden>
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </Link>
            )}
          </div>
        )}


        {/* Eventinfos */}
        {fenster && (
          /*
           * Gleich grosse, kompakte Kacheln in zwei Reihen zu vier (Betreiber, 8.11.2026: "so sieht es haesslich aus ... Map, Duration ... noch was Viertes
           * oder Fuenftes reinklatschen"): Zeit, Dauer, Spiele, Karte, Format, Region, Weiterkommen und die Punkte dafuer getrennt.
           */
          <div className="mb-5 grid grid-cols-2 gap-2.5 sm:flex">
            {(() => { const basis = ([
              // Gesamtwertung: von Beginn des ersten bis Ende des letzten Tages, alle Spiele beider Tage.
              [t('Zeit'), (() => {
                const b = summenFenster ? kumTage[0].begin : fenster.begin;
                const e = typeof fenster.end === 'number' ? fenster.end : null;
                if (e === null) return `${tag(b, ort)}, ${uhr(b, ort)}`;
                return tag(b, ort) === tag(e, ort) ? `${tag(b, ort)} · ${uhr(b, ort)} – ${uhr(e, ort)}` : `${tag(b, ort)}, ${uhr(b, ort)} – ${tag(e, ort)}, ${uhr(e, ort)}`;
              })()],
              // Ohne Epics Obergrenze (LANs wie die Globals) zaehlt, was
              // gespielt ist - die hoechste Matchzahl der Bestenliste. Dort
              // stand "unbegrenzt", obwohl es zwoelf Games waren.
              [t('Spiele'), summenFenster && kumTage.every((x) => x.matchCap)
                ? String(kumTage.filter((x) => summenFenster.includes(x.windowId)).reduce((a, x) => a + (x.matchCap ?? 0), 0))
                : fenster.matchCap
                  ? String(fenster.matchCap)
                  : fenster.status !== 'kommt' && gespielteRunden ? String(gespielteRunden) : t('unbegrenzt')],
              // Die genaue Zahl, nicht die gerundete: dieselbe Groesse steht
              // im Kopf des Leaderboards, und dort stand 1476, waehrend hier
              // "1.000" behauptet wurde.
              /*
               * Wie viele weiterkommen, nicht wie viele mitspielen.
               *
               * Der Betreiber: "unter Teams kannst Du einfach immer
               * anzeigen, wenn's 'n Open Cup ist, wie viele Teams sich
               * qualifizieren für diesen Cup." Die Zahl steht in Epics
               * Auszahlungstabelle und ist je Cup verschieden - Top 50 bei
               * Division 1, Top 100 bei Division 3, Top 20 beim Cash Cup.
               *
               * Wo es nichts zu qualifizieren gibt - in einem Finale -,
               * steht weiterhin die Teilnehmerzahl. Eine erfundene Schwelle
               * waere schlimmer als gar keine.
               */
              /*
               * Epics Zahl geht vor; sonst die aus dem Finalfeld gezaehlte.
               *
               * Beides ist belegbar, keines geschaetzt - die eine steht in
               * der Auszahlungstabelle, die andere ist schlicht die Groesse
               * des Feldes in der naechsten Runde. Nur wo auch das fehlt,
               * bleibt es bei der Teilnehmerzahl.
               */
              /*
               * Ein Finale ohne Weiterkommen: das Preisgeld statt "Belohnung bis Top 100 · 4 Punkte" (Betreiber, 30.10.2026, Idee 24) - bei einem Finale
               * bekommt jeder etwas, die Schwelle sagt dort nichts.
               */
              (/final/i.test(fenster.windowId) && !fenster.qualifiziert && (preise?.gesamt ?? 0) > 0 && (preise?.geld.length ?? 0) > 0)
                ? [t('Preisgeld'), `${(preise?.gesamt ?? 0).toLocaleString(ort)} ${preise?.waehrung ?? 'USD'}`
                  + (() => { const erster = preise?.geld.find((x) => x.art === 'rank' && x.schwelle === 1); return erster ? ` · #1 ${erster.betrag.toLocaleString(ort)}` : ''; })()]
              : (fenster.qualifiziert || qual?.schwelle)
                ? [t(qual?.fuerBelohnung && !fenster.qualifiziert ? 'Belohnung bis' : 'Qualifizieren sich'),
                  `${t('Top')} ${(fenster.qualifiziert
                    ?? qual?.schwelle ?? 0).toLocaleString(ort)}${zielName(fenster.windowId) ? ` → ${zielName(fenster.windowId)}` : ''}`
                  /*
                   * Ist der Spieltag vorbei, steht hier die Zahl, die es
                   * wirklich gekostet hat - ohne "etwa". Ein Durchschnitt
                   * frueherer Ausgaben waere dann die schlechtere Auskunft,
                   * weil das Ergebnis ja vorliegt.
                   *
                   * Runde ueber mehrere Tage (FNCS Solos Reload Round 1 Day 1 + Day 2): kurz und pro Tag, sonst passt es nicht in die Kachel
                   * (Betreiber, 3.11.2026) - "Top 4,000 → Round 2 · 59 jetzt · ~326/Tag".
                   */
                  + (kumAktiv && kumGrenze ? ` · ~${kumGrenze.toLocaleString(ort)} ${t('Punkte')}`
                    : qual?.kumuliert
                    ? (typeof qual.tatsaechlich === 'number' ? ` · ${qual.tatsaechlich.toLocaleString(ort)} ${qual.laeuft ? t('jetzt') : t('Punkte')}` : '')
                      + (qual.schnitt ? ` · ~${qualPrognose(qual).toLocaleString(ort)}${t('/Tag')}` : '')
                    : typeof qual?.tatsaechlich === 'number'
                    ? ` · ${qual.tatsaechlich.toLocaleString(ort)} ${t('Punkte')}`
                      + (qual.laeuft ? ` (${t('gerade')})` + (qual.schnitt ? ` · ${t('Prognose')} ~${qualPrognose(qual).toLocaleString(ort)}` : '') : '')
                    : qual?.schnitt
                      ? ` · ${t('etwa')} ${qualPrognose(qual).toLocaleString(ort)} ${t('Punkte')}`
                      : '')]
                : [soloCup ? t('Spieler') : t('Teams'),
                  (() => {
                    // Epic gibt hoechstens 10.000 Plaetze heraus; ist die Liste voll, die Feldgroesse aus Epics Perzentil des letzten Platzes (28.10.2026: hier stand
                    // "10,000", waehrend Osirion Rang 4200 als Top 2,3 % zeigt).
                    // Waehrend die Liste noch tiefer laedt, keine hochzaehlende Zahl (Betreiber, 9.11.2026: "328 / 1293 / 3037 / 5000 / 8299 / 10000 soll nicht mehr da
                    // sein - alles instant wie auf jeder anderen Seite"): die Zahl erscheint einmal, wenn die ganze Liste da ist.
                    if (vertieft) return '–';
                    return tabelle.length ? feldGroesseText(tabelle, ort, t) : '–';
                  })()],
            ] as Array<[string, string]>);
              const st = spieltagAus(fenster.playlist);
              const groesse = teamGroesseAus(fenster.playlist);
              const format = groesse ? ({ 1: 'Solo', 2: 'Duo', 3: 'Trio', 4: 'Squad' } as Record<number, string>)[groesse] : null;
              const karte = st.reload ? insel?.titel ?? null : st.insel.art === 'br' ? 'Battle Royale' : null;
              const dauer = (sek: number) => { const m = Math.max(0, Math.round(sek / 60)); return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`; };
              const ende = typeof fenster.end === 'number' ? fenster.end : null;
              const [qualTitel, qualWert] = basis[2] ?? ['', ''];
              const [qualKurz, ...qualRest] = qualWert.split(' · ');
              /*
               * Eine Zeile (Betreiber, 8.11.2026: "maximal eine Linie ... Format raus ... Region egal"): Zeit, Dauer, Spiele, Karte, Weiterkommen, der Stand jetzt und die
               * Prognose als eigene Kachel mit Logo - getrennt statt mit Punkten aneinandergehaengt.
               */
              const einfach = !qual?.kumuliert && !kumAktiv;
              // Finale ohne Weiterkommen: keine Grenze, weder jetzt noch als Prognose - dort steht die Sieger-Prognose (sieg).
              const finaleOhneGrenze = !!sieg?.ohneWeiterkommen;
              const jetztWert = einfach && !finaleOhneGrenze && typeof qual?.tatsaechlich === 'number' ? qual.tatsaechlich : null;
              // Die Prognose bleibt auch nach dem Cup stehen, neben dem, was es am Ende gekostet hat (Betreiber, 8.11.2026).
              // Kommen (fast) alle weiter - Heats mit "Top 99" bei 40 Spielern je Heat -, sagt eine Grenze von ein paar Punkten nichts (stand "~3 Points" da).
              const prognoseRoh = einfach && !finaleOhneGrenze && qual?.schnitt ? qualPrognose(qual) : null;
              const prognoseWert = prognoseRoh !== null && prognoseRoh >= 20 ? prognoseRoh : null;
              /*
               * Woraus die Prognose waehrend des Spieltags besteht (Betreiber, 15.11.2026: die alte Sperre sprang ohne Erklaerung von 228 auf 173): Vorab-Prognose,
               * Grenze jetzt nach wie vielen Spielen, Hochrechnung und wie stark sie zaehlt - als Zeile unter der Zahl und ausfuehrlich beim Darueberfahren.
               */
              const mg = !finaleOhneGrenze && qual?.mitte != null ? qual.mitteGrund ?? null : null;
              /*
               * Eine Zahl je Cup (Betreiber, 19.11.2026: "323, 324, 314 bei jedem Neuladen"): unter der Zahl nur noch, ob sie fest ist oder einmal zur Halbzeit
               * angepasst wird - die Zeile "Vorab ... zaehlt 2 %" verwirrte. Woraus das eine Update besteht, steht beim Darueberfahren.
               */
              const mitteZeile = !finaleOhneGrenze && qual?.mitte != null && qual.mitteArt
                ? t(qual.mitteArt === 'fest' ? 'Fest für diesen Cup' : qual.mitteArt === 'einmal' ? 'Einmal zur Halbzeit angepasst' : 'Wird zur Halbzeit einmal angepasst')
                : null;
              const prognoseGrund = mg ? [
                mg.vorab !== null ? `${t('Vorab')} ${mg.vorab}` : null,
                `${t('Grenze jetzt')} ${mg.grenze} ${t('nach')} ${mg.stand.toLocaleString(ort, { maximumFractionDigits: 1 })}/${mg.spiele} ${t('Spielen')}`,
                mg.fertig ? t('alle Spiele gespielt')
                  : mg.hochgerechnet !== null ? `${t('hochgerechnet')} ${mg.hochgerechnet} (${t('zählt')} ${Math.round(mg.gewicht * 100)} %)` : t('nie unter der Grenze von jetzt'),
              ].filter(Boolean).join(' · ') : null;
              /*
               * Woraus die Vorab-Prognose besteht (Koordinator, 16.11.2026): Schnitt der Vorlage und die gelernte Korrektur aus Regionen, deren Spieltag derselben
               * Art schon fertig ist - "S42 FNCS Solos LCQ 365 x 1,07 (OCE: Prognose 341, Ergebnis 365)".
               */
              const vorabGrund = !finaleOhneGrenze && qual?.schnitt ? [
                `${qual.vortag ? t('Wert des Vortags') : qual.aehnlich ? t('Schnitt ähnlicher Cups') : t('Schnitt der letzten Ausgaben')} ${qual.schnitt}`
                  + (qual.ausgaben.some((a) => typeof a.punkte === 'number') ? ` (${qual.ausgaben.filter((a) => typeof a.punkte === 'number').map((a) => `${a.titel ? `${a.titel} ` : ''}${new Date(a.datum).toLocaleDateString(ort, { day: 'numeric', month: 'short' })} ${a.punkte}`).join(' · ')})` : ''),
                !qual.aehnlich ? `+ ${QUAL_ZUSCHLAG}` : null,
                qual.korrektur && qual.korrekturAus?.length
                  ? `${qual.korrekturArt === 'anteil'
                    ? `× ${(1 + qual.korrektur / qual.schnitt).toLocaleString(ort, { maximumFractionDigits: 2 })}`
                    : `${qual.korrektur > 0 ? '+' : '−'} ${Math.abs(qual.korrektur)}`} ${t('gelernt aus fertigen Spieltagen derselben Art')}: ${qual.korrekturAus.map((k) => `${/_([A-Z]+)$/.exec(k.windowId)?.[1] ?? k.windowId} ${t('Prognose')} ${k.prognose} → ${t('Ergebnis')} ${k.tatsaechlich}`).join(' · ')}`
                  : null,
              ].filter(Boolean).join(' ') : null;
              /*
               * Die Sieger-Prognose und ihre Grundlage ("based on 4 past Reload Solo finals (OCE, ME, NAC, ASIA)"); waehrend des Finales das Tempo des
               * Fuehrenden. Zu wenige vergleichbare Finals: keine Kachel (sieg.wert ist dann null).
               */
              const SIEG = t('Voraussichtliche Siegerpunkte');
              const siegWert = finaleOhneGrenze && typeof sieg?.wert === 'number' ? sieg.wert : null;
              const siegFormat = ({ solo: 'Solo', duo: 'Duo', trio: 'Trio', squad: 'Squad' } as Record<string, string>)[sieg?.format ?? ''] ?? '';
              const siegModus = (sieg?.modus ?? '').startsWith('reload') ? 'Reload' : (sieg?.modus ?? '').includes('|zb|') ? 'Zero Build' : 'Battle Royale';
              const siegRegionen = [...new Set((sieg?.finals ?? []).map((f) => f.region).filter((r): r is string => !!r && r !== fenster.region))];
              const siegGrund = siegWert !== null && sieg ? [
                t('aus {n} früheren {art}-Finals').replace('{n}', String(sieg.grundlage)).replace('{art}', `${siegModus} ${siegFormat}`.trim())
                  + (siegRegionen.length ? ` (${siegRegionen.join(', ')})` : ''),
                sieg.live && !sieg.live.fertig ? `${t('Platz 1 jetzt')} ${sieg.live.punkte} ${t('nach')} ${sieg.live.spiele}/${sieg.spiele} ${t('Spielen')}` : null,
                sieg.live?.fertig ? t('alle Spiele gespielt') : null,
              ].filter(Boolean).join(' · ') : null;
              const siegTitel = siegWert !== null && sieg ? [
                `${t('Median je Spiel, mal')} ${sieg.spiele} ${t('Spiele')}: ${sieg.finals.map((f) => `${f.titel ? `${f.titel} ` : ''}${f.region ?? ''} ${new Date(f.datum).toLocaleDateString(ort, { day: 'numeric', month: 'short' })} ${f.punkte} (${f.spiele} ${t('Spiele')})`).join(' · ')}`,
                sieg.live && sieg.vorab !== null && sieg.live.hochgerechnet !== null && !sieg.live.fertig
                  ? `${t('Vorab')} ${sieg.vorab} · ${t('hochgerechnet')} ${sieg.live.hochgerechnet} (${t('zählt')} ${Math.round(sieg.live.gewicht * 100)} %)` : null,
              ].filter(Boolean).join('\n') : null;
              const istPrognose = (l: string) => l === 'CompHub Prediction' || l === SIEG;
              const kacheln: Array<[string, string, string]> = [
                [basis[0][0], basis[0][1], 'sm:flex-[1.7]'],
                ...(ende ? [[fenster.status === 'live' ? t('Endet in') : t('Dauer'), dauer(fenster.status === 'live' ? (ende - Date.now()) / 1000 : (ende - fenster.begin) / 1000), 'sm:flex-1'] as [string, string, string]] : []),
                [basis[1][0], basis[1][1], 'sm:flex-[0.7]'],
                ...(karte ? [[t('Karte'), karte, 'sm:flex-[1.5]'] as [string, string, string]] : []),
                [qualTitel, einfach ? qualKurz : qualWert, 'sm:flex-[1.3]'],
                // Wer knapp dahinter landet, bekommt noch eine zweite Chance (Heats: 16-25 in die Last Chance Lobby) - und wer genug Punkte holt, ist sofort durch.
                ...(() => {
                  const q = fenster.qualifiziert ?? 0;
                  const lc = (fenster.marken ?? []).find((m) => /lastchance/i.test(m.token) && m.bis > q);
                  return lc && q ? [[t('Last Chance Qualifier'), `${q + 1}–${lc.bis}`, 'sm:flex-1'] as [string, string, string]] : [];
                })(),
                ...(fenster.sofortPunkte ? [[t('Sofort qualifiziert'), fenster.sofortPunkte >= 1000 ? t('Ein Spiel gewinnen') : `${fenster.sofortPunkte.toLocaleString(ort)} ${t('Punkte')}`, 'sm:flex-1'] as [string, string, string]] : []),
                ...(jetztWert !== null ? [[qual?.laeuft ? t('Qual-Grenze jetzt') : t('Qual-Grenze am Ende'), `${jetztWert.toLocaleString(ort)} ${t('Punkte')}`, 'sm:flex-1'] as [string, string, string]] : []),
                ...(prognoseWert !== null ? [['CompHub Prediction', `~${prognoseWert.toLocaleString(ort)} ${t('Punkte')}`, 'sm:flex-[1.4]'] as [string, string, string]] : []),
                ...(siegWert !== null ? [[SIEG, `~${siegWert.toLocaleString(ort)} ${t('Punkte')}`, 'sm:flex-[1.4]'] as [string, string, string]] : []),
              ];
              void format; void region;
              return kacheln.map(([l, v, breite]) => (
              <div key={l} className={`min-w-0 rounded-xl border px-3 py-2.5 ${breite} ${istPrognose(l) ? 'border-sky-500/40 bg-sky-500/[0.07]' : 'border-zinc-800 bg-zinc-900/40'}`}
                title={qual?.schnitt && qual.ausgaben.some((a) => typeof a.punkte === 'number') && (l === t('Qualifizieren sich') || l === t('Belohnung bis'))
                  ? `${qual.vortag ? t('Wert des Vortags') : qual.aehnlich ? t('Schnitt ähnlicher Cups') : t('Schnitt der letzten Ausgaben')} ${qual.schnitt}${qual.aehnlich ? '' : ` + ${QUAL_ZUSCHLAG}`}: ${qual.ausgaben.filter((a) => typeof a.punkte === 'number').map((a) => `${a.titel ? `${a.titel} ` : ''}${new Date(a.datum).toLocaleDateString(ort, { day: 'numeric', month: 'short' })} ${a.punkte}`).join(' · ')}`
                  : undefined}>
                <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-slate-500">
                  {istPrognose(l) && <img src="/logos/CompHub-Logo-96.webp" alt="" className="h-3.5 w-3.5 rounded-sm" />}
                  <span>{l}</span>
                </div>
                <div className={`mt-0.5 break-words text-sm font-semibold ${istPrognose(l) ? 'text-sky-300' : 'text-slate-100'}`}
                  title={l === 'CompHub Prediction' && prognoseGrund ? `${t('Hochgerechnet über den Verlauf ähnlicher Spieltage, gewichtet mit der Vorab-Prognose')}: ${prognoseGrund}${vorabGrund ? `\n${t('Vorab')}: ${vorabGrund}` : ''}`
                    : l === 'CompHub Prediction' && vorabGrund ? `${t('Vorab')}: ${vorabGrund}`
                    : l === SIEG && siegTitel ? siegTitel : v}>{v}</div>
                {l === 'CompHub Prediction' && (mitteZeile ?? prognoseGrund) && <div className="mt-0.5 break-words text-[10px] leading-tight text-slate-500">{mitteZeile ?? prognoseGrund}</div>}
                {l === SIEG && siegGrund && <div className="mt-0.5 break-words text-[10px] leading-tight text-slate-500">{siegGrund}</div>}
              </div>
            )); })()}
          </div>
        )}

        {istAdmin && fenster && ohneKarte.includes(fenster.windowId) && (
          <button onClick={() => kartenAngebot(fenster.windowId, false)}
            className="mb-5 rounded-lg border border-dashed border-zinc-700 px-3 py-1.5
                       text-[11px] text-slate-500 transition hover:border-sky-600
                       hover:text-sky-400">
            <T>Für diesen Spieltag wieder eine Karte anbieten</T>
          </button>
        )}

        {/* Was es zu gewinnen gibt.
            Steht nur da, wenn Epic zu diesem Spieltag wirklich eine
            Auszahlungstabelle fuehrt - bei Practice-Cups gibt es keine, und
            eine leere Ueberschrift waere ein falsches Versprechen. */}

        {/* Der Block "Wer durfte mitspielen?" ist bewusst entfernt.
            Epic fuehrt in den Zugangskennungen eines Fensters regelmaessig
            Marken aus fremden Turnieren und alten Saisons - bei der
            Performance Evaluation etwa Division-Kennungen aus S40. Was dort
            stand, war nachweislich falsch, und eine falsche Angabe ist
            schlechter als gar keine. */}

        {/*
          * Die Auswahlleiste.
          *
          * Ein Reiter, der nichts zu zeigen hat, bleibt trotzdem stehen und
          * sagt es beim Anklicken. Ihn zu verstecken hiesse, dass die Leiste
          * je nach Spieltag anders aussieht - und dass man sich fragt, ob es
          * die Ansicht ueberhaupt gibt.
          */}
        <div className="mb-3 flex flex-wrap items-center gap-1 overflow-x-auto
                        rounded-xl border border-zinc-800 bg-zinc-900/40 px-2 py-1.5">
          {/*
            * Bei einem Solo-Cup gibt es keine Teams.
            *
            * Epics Bestenliste ist dort schon je Spieler - die Kacheln unter
            * "Team-Stats" sind also in Wahrheit Spielerwerte. Sie deshalb
            * "Team-Stats" zu nennen und daneben eine zweite, magere
            * Spielerliste zu stellen, war doppelt falsch. Der Betreiber:
            * "Bei einem Solo Victory Cup gibt es keine Team-Stats, da gibt
            * es nur Player Stats. Die Team-Stats kannst du optisch lassen,
            * wie sie sind, einfach auf Player Stats machen."
            *
            * Bei Duos bleibt beides: die Kacheln zeigen das Team, die Liste
            * aus den Replays zeigt, wer davon die Elims geholt hat.
            */}
          {/*
            * Ranked Cups haben keine Werte je Spieler: die Szene-Quelle
            * fuehrt sie nicht, Epic liefert nur die Bestenliste. Ein
            * Reiter "Spieler-Stats", hinter dem nichts steht, ist keiner -
            * der Betreiber: "die Player Stats sind nicht da, die Team
            * Stats sind nicht da." Also nur, was es dort gibt.
            */}
          {(cup?.art === 'ranked'
            ? [
              ['liste', 'Leaderboard'],
              ['runden', 'Matches'],
              ['teams', soloCup ? 'Spieler-Stats' : 'Team-Stats'],
            ]
            : soloCup
            ? [
              ['liste', 'Leaderboard'],
              ['runden', 'Matches'],
              ['teams', 'Spieler-Stats'],
            ]
            : [
              ['liste', 'Leaderboard'],
              ['runden', 'Matches'],
              ['spieler', 'Spieler-Stats'],
              ['teams', 'Team-Stats'],
            ]).map(([id, name]) => (
            <button key={id}
              onClick={() => setReiter(id as typeof reiter)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                reiter === id
                  ? 'bg-sky-500/10 text-sky-400'
                  : 'text-slate-400 hover:text-slate-200'}`}>
              {name === 'Matches' || name === 'Streams'
                ? name : <T>{name}</T>}
            </button>
          ))}

          {/*
            * Die Teilnahmebedingungen.
            *
            * Sie gehoeren zum Cup und nicht zu einem Spieler, stehen also bei
            * den uebrigen Reitern - der Betreiber wollte unter Events sehen,
            * "wie man sich qualifizieren kann".
            */}
          {/* Weg ins Grand Final und Karte: gleichberechtigte Reiter neben Leaderboard, Matches usw.; About bleibt ganz hinten (Betreiber, 27.10.2026). */}
          {wegDa && (
            <button
              onClick={() => setReiter('weg')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                reiter === 'weg'
                  ? 'bg-sky-500/10 text-sky-400'
                  : 'text-slate-400 hover:text-slate-200'}`}>
              <T>Der Weg ins Grand Final</T>
            </button>
            )}
          {kartenAnzahl > 0 && (
            <button
              onClick={() => setReiter('karte')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                reiter === 'karte'
                  ? 'bg-sky-500/10 text-sky-400'
                  : 'text-slate-400 hover:text-slate-200'}`}>
              <T>Karte</T>
            </button>
            )}
          {preise?.vorhanden && (preise.geld.length > 0 || preise.gegenstaende.length > 0) && (
            <button
              onClick={() => setReiter('preis')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                reiter === 'preis'
                  ? 'bg-sky-500/10 text-sky-400'
                  : 'text-slate-400 hover:text-slate-200'}`}>
              <T>Preispool</T>
            </button>
          )}

          {/*
            * Das Archiv des Events - Fotos und Videos, siehe CupArchiv.
            *
            * Nur, wenn etwas drin ist - auch fuer den Admin. Der Betreiber:
            * "Archiv soll nur dann angezeigt werden, wenn ich als Admin ein
            * Archiv eroeffne, was hochlade. Sonst gar nicht." Zum Anlegen
            * fuehrt fuer ihn ein kleiner Verweis ins Archiv-Werkzeug; Ranked
            * Cups bekommen keins.
            */}
          {archivAnzahl > 0 && cup?.art !== 'ranked' && (
            <button
              onClick={() => setReiter('archiv')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                reiter === 'archiv'
                  ? 'bg-sky-500/10 text-sky-400'
                  : 'text-slate-400 hover:text-slate-200'}`}>
              <T>Archiv</T>
              <span className="ml-1.5 text-slate-500">{archivAnzahl}</span>
            </button>
          )}
          {/* Zum Anlegen nur bei Global- und LAN-Events (Betreiber, 19.10.2026). */}
          {istAdmin && archivAnzahl === 0 && cup?.art !== 'ranked' && cup?.global && (
            <a href={`/admin/archive?event=${encodeURIComponent(id)}`}
              title={t('Archiv zu diesem Cup anlegen')}
              className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600
                         transition hover:text-slate-300">
              <T>Archiv</T> +
            </a>
          )}

          {/* About steht immer ganz hinten. */}
          <button
            onClick={() => setReiter('about')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              reiter === 'about'
                ? 'bg-sky-500/10 text-sky-400'
                : 'text-slate-400 hover:text-slate-200'}`}>
            About
          </button>

          {/*
            * Der kurze Weg in das Beitragswerkzeug.
            *
            * Nur fuer den Admin, ganz rechts in der Leiste, und er nimmt Cup
            * und Spieltag mit. Der Betreiber hat den Umweg beanstandet: "ich
            * muss den Cup eingeben, dann den 23.10. auswaehlen, dann unter
            * Matchday gehen und das richtige Datum. Geht das noch
            * komplizierter?"
            */}
          {istAdmin && fenster?.eventId && fenster?.windowId && (
            <a
              /*
               * Nur der Spieltag - er ist eindeutig.
               *
               * Die Kennung des Ereignisses hilft dort nicht weiter: die
               * Auswahlliste im Beitragswerkzeug fuehrt die Kennung der
               * Cup-Gruppe, und die ist eine andere.
               */
              href={`/admin/tweets?fenster=${encodeURIComponent(fenster.windowId)}`}
              title={t('Beitrag zu diesem Spieltag')}
              className="ml-auto grid h-7 w-7 shrink-0 place-items-center
                         rounded-md text-base font-bold text-sky-400
                         transition hover:bg-sky-500/10">
              +
            </a>
          )}

        </div>
        {/* Der Preis-Reiter unter der Reiterleiste wie alle anderen (Idee 27, 30.10.2026 - vorher stand er darueber und die Leiste rutschte unter den Inhalt). */}
        {/* Seit dem 28.9.2026 ein eigener Reiter neben Leaderboard, Matches
            und Player Stats (Betreiber: "in der gleichen Liste ... dass man
            das so pop-upen kann"). */}
        {reiter === 'preis' && preise?.vorhanden
          && (preise.geld.length > 0 || preise.gegenstaende.length > 0) && (
          <section className="mb-5 rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
            {/*
              * Zwei Reiter: was es gibt, und wie gepunktet wird.
              *
              * Bisher erschienen sie nur bei Preisgeld. Bei einem Skin-Cup
              * gibt es kein Geld, sondern Gegenstaende - dort blieben die
              * Punkte deshalb unsichtbar, obwohl es sie gibt. Der Betreiber:
              * "weil man will ja die Points auch sehen." Jetzt zaehlt jede
              * Art von Preis, nicht nur die mit Waehrung.
              *
              * Ein leerer Reiter entsteht dabei nicht: beide Seiten muessen
              * etwas zu zeigen haben.
              */}
            {(preise.wertung?.length ?? 0) > 0
              && (preise.geld.length > 0 || preise.gegenstaende.length > 0) && (
              <div className="mb-3 inline-flex gap-1 rounded-lg border border-zinc-800 p-1">
                {([['preis', 'Preispool'], ['wertung', 'Punkte']] as const)
                  .map(([wert, name]) => (
                    <button key={wert} onClick={() => setPreisReiter(wert)}
                      className={`rounded px-3 py-1 text-xs transition ${
                        preisReiter === wert
                          ? 'bg-sky-500/15 text-sky-400' : 'text-slate-500'}`}>
                      <T>{name}</T>
                    </button>
                  ))}
              </div>
            )}

            {preisReiter === 'wertung' && (preise.wertung?.length ?? 0) > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {(preise.wertung ?? []).map((w, i) => (
                  <div key={`${w.was}-${w.schwelle}-${i}`}
                    className="flex items-center gap-2 rounded-full border
                               border-zinc-800 bg-zinc-950/60 px-3 py-1">
                    <span className="text-[11px] text-slate-400">
                      {w.was === 'Placement' && w.regel === 'lte'
                        ? (w.schwelle === 1 ? <T>Sieg</T>
                          : <><T>Platz</T> {w.schwelle}</>)
                        : w.was === 'Elimination' ? <T>je Elimination</T> : w.was}
                    </span>
                    <span className="text-xs font-semibold text-sky-400">+{w.punkte}</span>
                  </div>
                ))}
              </div>
            ) : (
            <>
            <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              {/* "Preisgeld" nur, wenn es welches gibt. Ein Skin-Cup zahlt
                  nichts aus; dort stuende sonst eine Ueberschrift ueber
                  einem leeren Bereich. */}
              <h2 className="text-sm font-semibold text-slate-100">
                {preise.geld.length > 0 ? <T>Preisgeld</T> : <T>Preispool</T>}
              </h2>
              {/* Die Summe ueber alle Plaetze, nicht ueber die Zeilen der
                  Tabelle - eine Stufe wie "Platz 21-40" wird zwanzigmal
                  ausgezahlt. Und der Zusatz gehoert genau einmal daneben:
                  "je Region" und "je Person" nebeneinander widersprachen
                  sich. */}
              {preise.gesamt !== null && (
                <span className="text-sm font-bold text-emerald-400">
                  {preise.gesamt.toLocaleString(ort)} {preise.waehrung ?? 'USD'}
                  <span className="ml-1 text-[11px] font-normal text-slate-500">
                    {preise.proPerson ? <T>je Person</T> : <T>je Region</T>}
                  </span>
                </span>
              )}
            </div>
            {preise.erlaeuterung && (
              <p className="mb-2 text-[11px] text-slate-500">{preise.erlaeuterung}</p>
            )}

            {preise.geld.length > 0 && (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {preise.geld.map((g) => (
                  <div key={`${g.art}-${g.schwelle}`}
                    className="flex items-center justify-between rounded-lg border
                               border-zinc-800 bg-zinc-950/60 px-3 py-2">
                    <span className="text-xs text-slate-400">
                      {/*
                        * "Top 7" statt "Platz 6-7".
                        *
                        * Eine Stufe gilt fuer alle Plaetze bis zu ihrer
                        * Schwelle - der Sechste bekommt dasselbe wie der
                        * Siebte. Geschrieben wird trotzdem nur die Schwelle,
                        * so wie Epic sie ankuendigt und wie es jeder liest.
                        * Die Spanne steckt in der Summe oben, nicht in der
                        * Zeile.
                        */}
                      {g.art === 'rank' ? <>Top {g.schwelle}{schwellenSicht[String(g.schwelle)] != null && (
                        <span className="ml-1.5 text-[10px] font-semibold tabular-nums text-sky-400">{schwellenSicht[String(g.schwelle)].toLocaleString(ort)} <T>Punkte</T></span>
                      )}</>
                        : g.art === 'percentile'
                          ? <><T>beste</T> {(g.schwelle * 100).toFixed(0)} %</>
                          : <>{g.schwelle.toLocaleString(ort)} <T>Punkte</T></>}
                    </span>
                    {/* Bei Teams der Betrag je Team gross, darunter je
                        Spieler - Epics Zahl gilt je Spieler. */}
                    {preise.proPerson !== false && (teamGroesseAus(fenster?.playlist) ?? 1) > 1 ? (
                      <span className="text-right leading-tight">
                        <span className="block text-sm font-semibold text-emerald-400">
                          {(g.betrag * (teamGroesseAus(fenster?.playlist) ?? 1)).toLocaleString(ort)}{' '}
                          {preise.waehrung ?? 'USD'}
                        </span>
                        <span className="block text-[10px] text-slate-500">
                          {g.betrag.toLocaleString(ort)} <T>pro Spieler</T>
                        </span>
                      </span>
                    ) : (
                      <span className="text-sm font-semibold text-emerald-400">
                        {g.betrag.toLocaleString(ort)} {preise.waehrung ?? 'USD'}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}

            {preise.gegenstaende.length > 0 && (
              <div className={preise.geld.length > 0 ? 'mt-3' : ''}>
                {/* Die Ueberschrift nur, wenn darueber schon Geld steht -
                    sonst ist sie eine zweite Ueberschrift ueber demselben. */}
                {preise.geld.length > 0 && (
                  <h3 className="mb-1.5 text-[11px] uppercase tracking-wider
                                 text-slate-500">
                    <T>Gegenstände</T>
                  </h3>
                )}
                {/*
                  * Kacheln statt einer Zeile aus Pillen.
                  *
                  * Bei einem Skin-Cup gewinnt man keinen Betrag, sondern
                  * genau diese Gegenstaende - und was man gewinnt, erkennt
                  * man am Bild, nicht am Namen. Das Bild war achtundzwanzig
                  * Pixel gross und damit ein Fleck. Der Betreiber: "dass man
                  * dieses Profilbild, also der Skin, 'n bisschen erkennt".
                  *
                  * Zwei je Reihe, das Bild links und gross, rechts daneben
                  * Stufe, Name und Art untereinander - dasselbe Raster wie
                  * die Preisgeld-Kacheln darueber, damit beides zusammen
                  * eine Flaeche bleibt.
                  */}
                {/*
                  * Nach Stufe gruppiert, wie bei Fortnite Tracker: eine
                  * Ueberschrift "Top #200" oder "5 Points", darunter alles,
                  * was es dafuer gibt - Bild, Name, Art. Vorher stand die
                  * Stufe an jedem Gegenstand einzeln, fuenfmal "Top #200".
                  */}
                <div className="grid items-start gap-3 sm:grid-cols-2">
                  {[...preise.gegenstaende.reduce((m, g) => {
                    const k = `${g.art}|${g.schwelle}`;
                    (m.get(k) ?? m.set(k, []).get(k)!).push(g);
                    return m;
                  }, new Map<string, typeof preise.gegenstaende>()).values()].map((gruppe) => (
                    <div key={`${gruppe[0].art}-${gruppe[0].schwelle}`}
                      className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-2">
                      <div className="mb-1.5 flex items-baseline gap-2 px-1 text-sm font-bold text-sky-400">
                        {schwellenText(gruppe[0].art, gruppe[0].schwelle)}
                        {gruppe[0].art === 'rank' && schwellenSicht[String(gruppe[0].schwelle)] != null && (
                          <span className="text-xs font-semibold tabular-nums text-emerald-400">
                            {schwellenSicht[String(gruppe[0].schwelle)].toLocaleString(ort)} <T>Punkte</T>
                            {laeuftGerade && <span className="ml-1.5 text-[9px] font-black uppercase tracking-wider text-red-400">live</span>}
                          </span>
                        )}
                      </div>
                      <div className="space-y-1.5">
                        {gruppe.map((g) => (
                          <div key={g.name} className="flex items-center gap-3 rounded-md bg-zinc-900/60 p-1.5">
                            {g.bild ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={g.bild} alt="" width={48} height={48} loading="lazy"
                                className="h-12 w-12 shrink-0 rounded-md bg-zinc-900 object-contain"
                                onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                            ) : <div className="h-12 w-12 shrink-0 rounded-md bg-zinc-900" />}
                            <div className="min-w-0">
                              <div className="truncate text-sm font-semibold text-slate-100">{g.name}</div>
                              {g.sorte && <div className="text-[11px] text-slate-500">{g.sorte}</div>}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            </>
            )}
          </section>
        )}


        {/*
          * Ansicht Cumulative / Session wie bei Fortnite Tracker (Betreiber, 28.10.2026: "ein Button ... pro Tag oder kumulativ, und nicht, als ob es ein eigener
          * Tag ist"). Bei mehrtaegigen Finals ueber Leaderboard, Matches, Player Stats, Team Stats und Karte; Session zeigt den Tag, der oben gewaehlt ist.
          */}
        {kumDa && (kumAktiv || kumTage.some((x) => x.windowId === fenster?.windowId)) && ['liste', 'runden', 'spieler', 'teams', 'karte'].includes(reiter) && (
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500"><T>Ansicht</T></span>
            <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-900/70 p-0.5">
              <button type="button"
                onClick={() => { setKumAktiv(true); setFenster(kumLetzter); setSeite(1); }}
                className={`rounded-md px-3.5 py-1.5 text-xs font-bold transition ${kumAktiv ? 'bg-sky-500 text-white' : 'text-slate-300 hover:text-white'}`}>
                <T>Kumulativ</T>
              </button>
              <button type="button"
                onClick={() => { if (kumAktiv) { setKumAktiv(false); setFenster(kumLetzter); setSeite(1); } }}
                className={`rounded-md px-3.5 py-1.5 text-xs font-bold transition ${!kumAktiv ? 'bg-sky-500 text-white' : 'text-slate-300 hover:text-white'}`}>
                Session
              </button>
            </div>
            <span className="text-xs text-slate-400">
              {kumAktiv
                ? kumTage.filter((x) => x.status !== 'kommt').map((x, j) => `${t('Tag')} ${/Day(\d+)/i.exec(x.windowId)?.[1] ?? j + 1}`).join(' + ')
                : (() => { const i = tage.findIndex((x) => x.windowId === fenster?.windowId); return i >= 0 ? (fensterNamen[i]?.neben || fensterNamen[i]?.haupt || '') : ''; })()}
            </span>
            {kumAktiv && /Round\d+Day\d+/i.test(kumTage[0]?.windowId ?? '') && (
              <span className="text-xs text-slate-500"><T>Epic zeigt je Tag nur die Top 10.000 – weiter hinten fehlen vielen Spielern die Punkte eines Tages.</T></span>
            )}
          </div>
        )}

        {/* ------------------------------------------------- Weg ins Grand Final und Karte (Reiter, 27.10.2026) */}
        {reiter === 'weg' && wegDa && (
          <WegKasten alsReiter region={(SOLOS_REGIONEN as readonly string[]).includes(region) ? region : 'EU'} />
        )}
        {reiter === 'karte' && drop && (() => {
          // Die eigene Drop-Karte zuerst; daneben nur von Hand gezeichnete Karten - keine Landepunkte von Noble oder Vital, wo es eigene gibt.
          const vonHand = kartenZumZeigen.filter((k) => !k.href && !karten.find((x) => x.id === k.id)?.fremd);
          return (
            <>
              <DropKarteImEvent d={drop} />
              {vonHand.length > 0 && <KarteImEvent key={`hand-${fenster?.windowId}`} alsReiter karten={vonHand} leer={null} />}
            </>
          );
        })()}
        {reiter === 'karte' && !drop && kartenZumZeigen.length > 0 && (() => {
          const knoepfe = (
            <div className="mb-5 flex flex-wrap gap-2">
              {kartenZumZeigen.map((k) => (
                <KartenKnopf key={k.id} karte={k} mitInsel={kartenZumZeigen.length > 1}
                  aufVerstecken={!istAdmin ? undefined
                    // Eine gespeicherte Karte wird ausgeblendet, ein blosses
                    // Angebot ganz weggenommen - es gibt ja noch nichts.
                    : k.href ? () => kartenAngebot(fenster?.windowId ?? '', true)
                      : verstecke} />
              ))}
            </div>
          );
          // Die gespeicherte Karte steht gleich auf der Seite (Betreiber, 26.10.2026); der Knopf bleibt, wo es nur ein Angebot gibt oder noch kein Team verteilt ist.
          const gespeichert = kartenZumZeigen.filter((k) => !k.href);
          // Ohne Landepunkte trotzdem die Insel in derselben Ansicht - der Knopf zum Anlegen nur fuer den Admin (31.10.2026).
          const leereKarte = <LeereEventKarte name={kartenZumZeigen[0]?.titel ?? ''} admin={istAdmin ? knoepfe : null} />;
          return gespeichert.length
            ? <KarteImEvent key={fenster?.windowId} alsReiter karten={gespeichert} leer={leereKarte} />
            : leereKarte;
        })()}

        {/* ------------------------------------------------- About */}
        {/*
          * About - wie auf Epics eigener Turnierseite: Map, Format, Matches,
          * Plattformen, Datum und Dauer. Der Betreiber (25.9.2026): "Das
          * erwarte ich eigentlich, wie es bei About aussieht ... Was du jetzt
          * gerade unter About hast, ist ja eigentlich Rules." Die Regeln
          * stehen deshalb darunter, hinter "Show rules". Alles kommt aus
          * Epics Ereignisdaten und der Playlist; was dort fehlt, fehlt hier.
          */}
        {reiter === 'about' && fenster && (() => {
          const st = spieltagAus(fenster.playlist);
          const groesse = teamGroesseAus(fenster.playlist);
          const format = groesse ? ({ 1: 'Solo', 2: 'Duo', 3: 'Trio', 4: 'Squad' } as Record<number, string>)[groesse] : null;
          const kartenName = st.reload ? insel?.titel ?? null : st.insel.art === 'br' ? 'Battle Royale' : null;
          // Ohne Ortsnamen und nah an der Insel (Betreiber, 2.11.2026: "mehr Zoom, weniger Wasser ... ohne Stadtnamen"); eine Reload-Insel
          // nimmt ihre enge Fassung "<id>-nah", wenn es sie gibt (sonst faellt das Bild unten auf das Original zurueck).
          const kartenBild = st.reload
            ? (insel ? `${eigeneKarte(`${insel.bildId}-nah`)}?v=2` : null)
            : st.insel.art === 'br' ? naheFortniteKarte() : null;
          const kartenErsatz = st.reload && insel ? eigeneKarte(insel.bildId) : null;
          const zeile = (titel: string, wert: React.ReactNode) => (
            <p className="text-sm leading-relaxed text-slate-300">
              <span className="font-bold text-slate-100">{titel}:</span> {wert}
            </p>
          );
          return (
            <section className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
              <div className="flex flex-col gap-5 md:flex-row">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <h2 className="text-base font-bold text-slate-100">{kartenTitel(cup?.titel, fenster, t)}</h2>
                  {/* Region lock - nur mit Beleg aus Epics Marken, sonst gar nicht (Betreiber, 16.11.2026). */}
                  {cup?.regionsSperre && (
                    <div className="mb-3 rounded-lg border border-zinc-800 bg-zinc-900/50 p-3" data-region-lock={cup.regionsSperre.gesperrt ? 'ja' : 'nein'}>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-bold text-slate-100">
                          {cup.regionsSperre.gesperrt ? t('Regionsgebunden') : t('Nicht regionsgebunden')}
                        </span>
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${cup.regionsSperre.gesperrt
                          ? 'border-rose-500/40 bg-rose-500/10 text-rose-300' : 'border-sky-500/40 bg-sky-500/10 text-sky-300'}`}>
                          {cup.regionsSperre.gesperrt ? t('Eine Region') : t('Mehrere Regionen')}
                        </span>
                      </div>
                      <p className="mt-1 text-sm leading-relaxed text-slate-300">
                        {cup.regionsSperre.gesperrt
                          ? t('Wer diesen Cup in einer Region spielt, ist für den ganzen Cup an diese Region gebunden und kann ihn in keiner anderen Region spielen.')
                          : t('Diesen Cup kannst du in mehreren Regionen spielen – etwa als EU-Spieler auch das Asia-Fenster, ohne für EU gesperrt zu werden.')}
                      </p>
                      <p className="mt-1 break-all text-[11px] leading-relaxed text-slate-500">{t('Quelle')}: Epic · {cup.regionsSperre.beleg}</p>
                    </div>
                  )}
                  {/* Epics eigene Beschreibung - worum es geht und wie die Runden
                      zusammenhaengen (Qualifier, Runden, wer weiterkommt). Der
                      Betreiber (29.9.2026): "bei About soll unbedingt so etwas
                      stehen ... bei jedem Cup". */}
                  {cup?.beschreibung && (
                    <div className="mb-3 rounded-lg border border-zinc-800 bg-zinc-900/50 p-3">
                      <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500"><T>Event-Info</T></p>
                      <p className="whitespace-pre-line text-sm leading-relaxed text-slate-300">{cup.beschreibung}</p>
                    </div>
                  )}
                  {st.pbm && (
                    <p className="text-sm font-bold text-emerald-400">Points-Based Matchmaking (ELO)</p>
                  )}
                  {kartenName && zeile(t('Karte'), kartenName)}
                  {(format || fenster.matchCap) && zeile(t('Format'), (
                    <>
                      {format && <>{format}{st.zeroBuild ? ' · Zero Build' : ''}{st.maxSpieler ? ` (max ${st.maxSpieler} ${t('Spieler')})` : ''}</>}
                      {format && fenster.matchCap ? <span className="text-slate-600">  |  </span> : null}
                      {fenster.matchCap ? <><span className="font-bold text-slate-100">Matches:</span> {fenster.matchCap}</> : null}
                    </>
                  ))}
                  {!!fenster.plattformen?.length && zeile(t('Plattformen'), fenster.nurTouch
                    ? t('Nur Mobile (Touch-Steuerung)')
                    : fenster.plattformen.join(', '))}
                  {zeile(t('Datum'), (
                    <>
                      {tag(fenster.begin, ort)}, {uhr(fenster.begin, ort)}
                      {typeof fenster.end === 'number' && (
                        <><span className="text-slate-600">  |  </span>
                          <span className="font-bold text-slate-100">{t('Dauer')}:</span> {spieltagDauer(fenster.end - fenster.begin, sprache === 'en')}</>
                      )}
                      <span className="text-slate-600">  |  </span>
                      {fenster.status === 'live' ? <span className="text-sky-400">{t('Läuft gerade')}</span>
                        : fenster.status === 'vorbei' ? t('Beendet')
                          : aboutJetzt ? startText(fenster.begin, aboutJetzt, sprache === 'en') : ''}
                    </>
                  ))}
                  {/* Wie viele mitspielen - erst ab dem Start bekannt, aus Epics Bestenliste (Betreiber, 16.11.2026). */}
                  {fenster.status !== 'kommt' && !vertieft && tabelle.length > 0
                    && zeile(soloCup ? t('Spieler') : t('Teams'), feldGroesseText(tabelle, ort, t))}
                  <AuswertungsStand windowId={fenster.windowId} />
                </div>
                {/* Die Karte des Spieltags, klein. */}
                {kartenBild && (
                  <div className="h-44 w-44 shrink-0 self-start overflow-hidden rounded-lg border border-zinc-800">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={kartenBild} alt={kartenName ?? ''} loading="lazy"
                      onError={(ev) => { const el = ev.currentTarget; if (kartenErsatz && !el.dataset.ersatz) { el.dataset.ersatz = '1'; el.src = kartenErsatz; } }}
                      className="h-full w-full object-cover" />
                  </div>
                )}
              </div>

              {/* Das Punktesystem aus Epics Daten (app/api/cup-preise "wertung"); ohne Tabelle "Scoring not published". */}
              {preise !== null && (
                <Punktesystem wertung={preise.wertung ?? []} quelle={preise.wertungQuelle} sofortPunkte={fenster.sofortPunkte} ort={ort} />
              )}

              {/* Die Teilnahmebedingungen - eingeklappt, wie "Show rules". */}
              <button type="button" onClick={() => setRegelnOffen((v) => !v)}
                className="mt-4 rounded-lg border border-zinc-800 px-3 py-1.5 text-xs font-semibold
                           text-slate-300 transition hover:border-sky-500 hover:text-sky-400">
                {regelnOffen ? t('Regeln ausblenden') : t('Regeln zeigen')}
              </button>
              {regelnOffen && (
                <div className="mt-3 border-t border-zinc-800 pt-3">
                  <h3 className="text-sm font-semibold text-slate-100">
                    <T>Wer mitspielen darf</T>
                  </h3>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                    <T>Direkt aus Epics Turnierdaten für genau diesen Spieltag — nichts davon ist geschätzt.</T>
                  </p>
                  {!quali && <LadeSchirm />}
                  {quali && !quali.length && (
                    <p className="mt-4 text-sm leading-relaxed text-slate-500">
                      <T>Zu diesem Spieltag nennt Epic keine Bedingungen.</T>
                    </p>
                  )}
                  {quali && quali.length > 0 && (
                    <ul className="mt-4 space-y-2">
                      {quali.map((z) => (
                        <li key={z.text} className="flex gap-2 text-sm leading-relaxed">
                          <span className={`shrink-0 font-bold ${
                            z.art === 'dabei' ? 'text-emerald-400'
                              : z.art === 'gesperrt' ? 'text-rose-400' : 'text-slate-600'}`}>
                            {z.art === 'dabei' ? '✓' : z.art === 'gesperrt' ? '✕' : '·'}
                          </span>
                          <span className={z.art === 'sonst'
                            ? 'text-slate-400' : 'text-slate-200'}>{z.text}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </section>
          );
        })()}

        {/* Leaderboard */}
        {reiter === 'liste' && (
        <section className="rounded-xl border border-zinc-800 bg-zinc-950/60">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b
                             border-zinc-800 px-4 py-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100"><T>Leaderboard</T>{summenFenster && <span className="rounded-full border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-300"><T>Kumulativ</T> · {summenFenster.map((w, j) => `${t('Tag')} ${/Day(\d+)/i.exec(w)?.[1] ?? j + 1}`).join(' + ')}</span>}</h2>
            <div className="flex flex-wrap items-center gap-3">
              {rangWahl}
              {/* Immer da - auch ohne Anmeldung oder Epic-Verknuepfung (Betreiber, 30.10.2026: "auf meinem Handy sehe ich das gar nicht"); der Hinweis
                  unter der Liste sagt dann, was fehlt. */}
              {(
                <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-900/80 p-0.5 text-xs font-semibold">
                  <button type="button" onClick={() => { setNurFreunde(false); setSeite(1); }}
                    className={`rounded-md px-3 py-1 transition ${!nurFreunde ? 'bg-sky-500 text-white shadow' : 'text-slate-400 hover:text-slate-100'}`}><T>Alle</T></button>
                  <button type="button" onClick={() => { setNurFreunde(true); setSeite(1); }}
                    className={`rounded-md px-3 py-1 transition ${nurFreunde ? 'bg-sky-500 text-white shadow' : 'text-slate-400 hover:text-slate-100'}`}><T>Freunde</T></button>
                </div>
              )}
              {handKnopf}
              {/* Ohne Ladezeichen im Feld. Der Betreiber wollte es gross
                  auf der Bestenliste sehen, nicht klein an der Eingabe -
                  dort verdeckt es beim Tippen ohnehin den Cursor. */}
              <input value={suche}
                onChange={(e) => { setSuche(e.target.value); setSeite(1); }}
                placeholder={t('Spieler suchen …')}
                className="w-52 rounded-lg border border-zinc-800 bg-zinc-900/80 px-3 py-1.5
                           text-xs text-slate-100 outline-none focus:border-sky-500" />
              {/*
                * "Options" neben der Suche - welche Spalten stehen, Seitenleiste an/aus, und ein Sprung zur neuesten Lobby. In der eigenen Optik
                * (Himmelblau als Akzent); je Browser gemerkt.
                */}
              <div className="relative">
                <button type="button" onClick={() => setLbOptionenOffen((o) => !o)}
                  aria-expanded={lbOptionenOffen}
                  className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${lbOptionenOffen
                    ? 'border-sky-500 bg-sky-500/10 text-sky-400'
                    : 'border-zinc-800 bg-zinc-900/80 text-slate-300 hover:border-sky-500 hover:text-sky-400'}`}>
                  <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
                    <path d="M2 4h8M2 8h12M2 12h6" strokeLinecap="round" />
                    <circle cx="12" cy="4" r="1.6" fill="currentColor" stroke="none" />
                    <circle cx="6" cy="12" r="1.6" fill="currentColor" stroke="none" />
                  </svg>
                  <T>Optionen</T>
                </button>
                {lbOptionenOffen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setLbOptionenOffen(false)} />
                    <div className="absolute right-0 z-50 mt-2 w-64 rounded-xl border border-zinc-700 bg-zinc-950 p-3 shadow-2xl">
                      <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500"><T>Spalten</T></p>
                      <div className="grid grid-cols-2 gap-0.5">
                        {LB_SPALTEN_FELDER.map(({ key, label }) => (
                          <label key={key} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-xs text-slate-300 transition hover:bg-zinc-900">
                            <input type="checkbox" checked={lbSpalten[key]}
                              onChange={() => setLbSpalten((s) => ({ ...s, [key]: !s[key] }))}
                              className="h-3.5 w-3.5 shrink-0 accent-sky-500" />
                            <span className="truncate"><T>{label}</T></span>
                          </label>
                        ))}
                      </div>
                      <div className="mt-2 space-y-0.5 border-t border-zinc-800 pt-2">
                        <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-xs text-slate-300 transition hover:bg-zinc-900">
                          <input type="checkbox" checked={lbSidebarAus}
                            onChange={() => setLbSidebarAus((v) => !v)}
                            className="h-3.5 w-3.5 shrink-0 accent-sky-500" />
                          <span><T>Seitenleiste ausblenden</T></span>
                        </label>
                        <button type="button" onClick={() => { letztesMatchOeffnen(); setLbOptionenOffen(false); }}
                          className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-xs font-semibold text-sky-300 transition hover:bg-sky-500/10">
                          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                            <path d="M2 8h9M8 4l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                          <T>Letztes Match</T>
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
              {/* Wie viele Zeilen je Seite - mehr als hundert gibt es nicht. */}
              <label className="flex items-center gap-1.5 text-xs text-slate-500">
                <T>Zeilen</T>
                <select value={proSeite}
                  onChange={(e) => { setProSeite(+e.target.value); setSeite(1); }}
                  className="rounded-lg border border-zinc-800 bg-zinc-900/80 px-2 py-1
                             text-xs text-slate-200 outline-none focus:border-sky-500">
                  {ZEILEN_PRO_SEITE.map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </label>
              <span className="text-xs text-slate-500">
                {stand}
                {tabelle.length > 0 && (
                  <> · {tabelle.length.toLocaleString(ort)}{' '}
                    {soloCup ? <T>Spieler</T> : <T>Teams</T>}</>
                )}
              </span>
            </div>
          </header>

          {/*
            * Das Ladezeichen der Bestenliste.
            *
            * Es stand klein im Suchfeld; der Betreiber wollte es gross an
            * der Liste sehen. Hier ist es auch die ehrlichere Stelle: es
            * gilt der Tabelle darunter, nicht der Eingabe. Es liegt als
            * Band ueber der Tabelle statt als Schleier darauf - die
            * Bestenliste soll waehrenddessen lesbar bleiben.
            */}
          {nurFreunde && freundeGeladen && freundeIds.size === 0 && (
            <p className="border-b border-zinc-800/70 bg-zinc-900/40 px-4 py-2.5 text-xs text-slate-400">
              <T>Du hast noch keine Epic-Freunde freigegeben.</T>{' '}
              <a href={`/api/auth/epic/freunde?start=1&zurueck=${encodeURIComponent(`/events/${id}`)}`} className="font-semibold text-sky-300 hover:underline"><T>Jetzt freigeben</T> →</a>
            </p>
          )}
          {/* Kein "lädt weitere … 5,885" mehr (Betreiber, 9.11.2026: "alles instant wie auf jeder anderen Seite") - die Liste waechst still im Hintergrund.
              Nur eine laufende Suche bekommt ihr Band. */}
          {!laedt && suchtGerade && (
            <div className="flex items-center justify-center gap-3 border-b
                            border-zinc-800/70 bg-zinc-900/40 px-4 py-2.5">
              <span className="block h-5 w-5 shrink-0 animate-spin rounded-full
                               border-2 border-zinc-700 border-t-sky-400" />
              <span className="text-xs text-slate-400"><T>Wird durchsucht …</T></span>
            </div>
          )}

          {laedt ? (
            <div className="space-y-1 p-4">
              {[...Array(12)].map((_, i) =>
                <div key={i} className="h-9 animate-pulse rounded bg-zinc-900/60" />)}
            </div>
          ) : gefiltert.length ? (() => {
            /*
             * Was der Platz gerade wert ist.
             *
             * Der Betreiber: "waehrend einem Live-Cup, dass man neben den
             * Placements sieht, wer wie viel gerade am Gewinn ist." Aus
             * Epics Auszahlungstabelle (oben, "Preispool"): jede Stufe deckt
             * die Plaetze von "von" bis "schwelle" ab. Steht kein Geld auf
             * dem Platz, bleibt die Zelle leer; ohne Tabelle fehlt die Spalte.
             */
            const geldStufen = (preise?.geld ?? []).filter((g) => g.art === 'rank');
            /*
             * Dazu die Zahlungen nach Punkten - Victory Cups, Cash Cups mit
             * "100 Punkte: 100 $". Der Betreiber: "jemand mit einem Win hat
             * hundertprozentig 100 Dollar, da kannst du bei den Earnings
             * einmal 100 Dollar hinschreiben." Es zaehlt die hoechste
             * erreichte Stufe, nicht die Summe aller: Epics Tabelle nennt
             * bei 200 Punkten 200 $, nicht 100 plus 200.
             */
            const punkteStufen = (preise?.geld ?? [])
              .filter((g) => g.art === 'value')
              .sort((a, b) => a.schwelle - b.schwelle);
            const preisFuer = (rank: number, punkte: number): number | null => {
              const g = geldStufen.find((s) => (s.von ?? s.schwelle) <= rank && rank <= s.schwelle);
              if (g) return g.betrag;
              let nachPunkten: number | null = null;
              for (const s of punkteStufen) if (punkte >= s.schwelle) nachPunkten = s.betrag;
              return nachPunkten;
            };
            /*
             * Mehrtaegige Finals (Day 1 + Day 2): Preisgeld gibt es nur fuer die Gesamtwertung (Betreiber, 28.10.2026: "nur in Kumulativ ... nicht in Day 2
             * einfach auch, dann ist es ja das Doppelte"). In der Ansicht eines einzelnen Tages steht keine Earnings-Spalte; in Kumulativ gilt die Tabelle des
             * letzten Tages fuer den Gesamtplatz.
             */
            const einTagEinerReihe = kumTage.length > 1 && !summenFenster && kumTage.some((x) => x.windowId === fenster?.windowId);
            const mitPreis = (geldStufen.length > 0 || punkteStufen.length > 0) && !einTagEinerReihe;
            const waehrung = preise?.waehrung ?? 'USD';
            // Wie viele Spalten gerade stehen - fuer die Qualifikationslinie und die Detailzeile auf dem Handy (colSpan).
            const lbSpaltenAnzahl = (lbSpalten.rank ? 1 : 0) + ((lbSpalten.player || lbSpalten.flagge) ? 1 : 0)
              + (lbSpalten.punkte ? 1 : 0) + (lbSpalten.avgPunkte ? 1 : 0) + (lbSpalten.elims ? 1 : 0) + (lbSpalten.avgElims ? 1 : 0)
              + (lbSpalten.kd ? 1 : 0) + (lbSpalten.siege ? 1 : 0) + (lbSpalten.avgPlatz ? 1 : 0) + (lbSpalten.avgTimeAlive ? 1 : 0)
              + (lbSpalten.spiele ? 1 : 0) + ((lbSpalten.verdienst && mitPreis) ? 1 : 0);
            /*
             * Die Details eines Teams - rechts neben der Liste.
             *
             * Der Betreiber (29.9.2026) nach dem Vorbild Fortnite Tracker:
             * "wenn ich auf ein Team draufklicke, ich die Statistics und
             * Match History ... rechts sehe ... Und nicht unten dran, weil
             * das ist so zerquetscht." Nur der Inhalt ist uebernommen, die
             * Optik bleibt die der Seite. Ohne Klick steht Platz eins da.
             */
            const platzText = (n: number) => (sprache === 'en'
              ? `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')} Place`
              : `${n}. Platz`);
            const teamPanel = (e: Eintrag) => {
              const betrag = mitPreis ? preisFuer(e.rank, e.points) : null;
              // Ab Platz 301 der ganzen Liste kommt der Spielverlauf erst beim Anklicken (nachMatches).
              const spieleListe = e.matchesWeg ? (nachMatches[e.rank] ?? []) : e.matches;
              // Game 1 oben, dann der Reihe nach - der Betreiber (29.9.2026):
              // "die oberste Runde ist die erste Runde ... nicht so oberst ist
              // die letzte Runde".
              const spieleSortiert = spieleListe.map((m, k) => ({ m, k }))
                .sort((a, b) => String(a.m.endTime ?? '').localeCompare(String(b.m.endTime ?? '')) || a.k - b.k)
                .map((x, i) => ({ ...x, nr: i + 1 }));
              const kachel = (titel: string, wert: string | number, gross = false) => (
                <div key={titel}>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500"><T>{titel}</T></div>
                  <div className={`${gross ? 'text-2xl' : 'text-base'} font-bold tabular-nums text-slate-100`}>{wert}</div>
                </div>
              );
              return (
                <div className="space-y-4 p-4">
                  <div className="flex items-baseline justify-between">
                    <span className={`text-3xl font-black tabular-nums ${e.rank <= 3 ? 'text-amber-400' : 'text-slate-500'}`}>#{e.rank}</span>
                    <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500"><T>Team-Details</T></span>
                  </div>
                  <div
                    onDoubleClick={istAdmin ? () => flaggenOeffnen(e) : undefined}
                    title={istAdmin ? 'Doppelklick: Flaggen und Twitch-Kanal dieses Duos' : undefined}
                    className={`space-y-2 ${istAdmin ? 'cursor-pointer' : ''}`}>
                    <div className="flex items-center gap-3">
                    <div className="min-w-0 flex-1 space-y-2">
                    {e.players.map((p) => (
                      <div key={p.id} className="flex items-center gap-2.5">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={flaggenPfad(landVon(p))} alt=""
                          title={landVon(p) ?? 'Herkunft nicht hinterlegt'}
                          className="h-6 w-6 shrink-0 rounded-full object-cover ring-1 ring-white/20" />
                        <div className="min-w-0 flex-1">
                          <span className="block truncate text-base font-bold text-sky-400">{namenVon(p)}</span>
                          {p.logo && <img src={p.logo} alt=""
                            className="mt-0.5 h-3.5 w-auto max-w-16 object-contain opacity-70" />}
                        </div>
                      </div>
                    ))}
                    </div>
                    </div>
                    {!!betrag && (
                      <p className="text-sm font-semibold text-emerald-400">
                        {betrag.toLocaleString(ort)} {waehrung}
                        {(teamGroesseAus(fenster?.playlist) ?? 1) > 1 && (
                          <span className="ml-1 text-[10px] font-normal text-slate-500">
                            {preise?.proPerson === false ? t('pro Team') : t('pro Spieler')}
                          </span>
                        )}
                      </p>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-3 border-t border-zinc-800 pt-4">
                    {kachel('Punkte', e.points, true)}
                    {kachel('Spiele', e.games, true)}
                    {kachel('Siege', e.wins, true)}
                    {(() => { const v = lbFenster ? teamSchaden[`${lbFenster.windowId}|${e.rank}`] : undefined; return typeof v === 'number' && Number.isFinite(v) ? kachel('Schaden an Spielern', Math.round(v).toLocaleString(ort)) : kachel('Ø Punkte', schnitt(e.avgPoints, ort)); })()}
                    {kachel('Ø Platz', schnitt(e.avgPlace, ort))}
                    {kachel('Ø Überlebenszeit', dauer(e.games ? e.timeAlive / e.games : 0))}
                    {kachel('Elims', e.elims)}
                    {kachel('Ø Elims', schnitt(e.avgElims, ort))}
                    {kachel('K/D', schnitt(kdVon(e), ort))}
                  </div>
                  {/* Betreiber, 7.11.2026: Spielverlauf und Vergleich als Fenster in der Mitte, daneben Stats. */}
                  <div className="space-y-2 border-t border-zinc-800 pt-4">
                    <button type="button" onClick={() => { void spieleVon(e); setVerlaufTeam(e); }}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900/70 px-3 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-zinc-500 hover:text-white">
                      <T>Spielverlauf</T>
                    </button>
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => setVergleichTeam(e)}
                        className="rounded-lg border border-zinc-700 bg-zinc-900/70 px-3 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-zinc-500 hover:text-white">
                        <T>Vergleichen</T>
                      </button>
                      {/* Betreiber, 7.11.2026: Stats statt "Live folgen" - ein Knopf je Team, er fuehrt in die Stats-Ansicht dieses Cups, nicht ins Spielerprofil. */}
                      <button type="button" title={t('Statistik dieses Teams')}
                        disabled={!e.players.some((p) => /^[0-9a-f-]{32,36}$/i.test(String(p.id)))}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          const p = e.players.find((x) => /^[0-9a-f-]{32,36}$/i.test(String(x.id)));
                          if (!p) return;
                          setDetailStart({ id: String(p.id), name: namenVon(p) }); setReiter('teams'); window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="rounded-lg border border-zinc-700 bg-zinc-900/70 px-3 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-zinc-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40">
                        <T>Stats</T>
                      </button>
                    </div>
                  </div>
                  <div className="border-t border-zinc-800 pt-4">
                    <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      <T>Spielverlauf</T> · {spieleListe.length}
                    </div>
                    <div className="space-y-1.5 lg:max-h-[calc(100vh-24rem)] lg:overflow-y-auto lg:pr-1">
                      {spieleSortiert.map(({ m, nr }) => (
                        <div key={nr}
                          className={`flex items-center justify-between gap-3 rounded-lg px-3 py-2 ${m.placement === 1
                            ? 'bg-amber-950/40' : 'bg-zinc-900/70'}`}>
                          <div className="min-w-0">
                            <div className={`text-sm font-bold ${m.placement === 1 ? 'text-amber-300' : 'text-slate-100'}`}>
                              {m.placement ? platzText(m.placement) : '–'}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              <span className="text-slate-600">{sprache === 'en' ? 'Game' : 'Spiel'} {nr}</span>
                              {m.endTime && Number.isFinite(Date.parse(m.endTime)) && (
                                <> · {new Date(m.endTime).toLocaleString(ort, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</>
                              )}
                            </div>
                          </div>
                          <div className="shrink-0 text-right">
                            <div className="text-sm font-bold tabular-nums text-slate-100">{m.elims ?? 0} Elims</div>
                            <div className="text-[11px] tabular-nums text-slate-500">{dauer(m.timeAlive ?? 0)}</div>
                          </div>
                        </div>
                      ))}
                      {!spieleListe.length && <p className="text-xs text-slate-600">{e.matchesWeg && !nachMatches[e.rank] ? <T>Wird geladen …</T> : <T>Keine Matchdaten.</T>}</p>}
                    </div>
                  </div>
                </div>
              );
            };
            const gezeigt = zeilen.find((x) => x.rank === offen) ?? zeilen[0];
            return (
            <div className="lg:flex lg:items-start">
            <div className="min-w-0 flex-1 overflow-x-auto">
              {meinTeam && (
                <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-4 py-2 text-xs">
                  <span className="font-semibold uppercase tracking-wider text-sky-300"><T>Mein Team</T></span>
                  <span className="text-slate-200">#{meinTeam.e.rank} · {meinTeam.e.points} <T>Punkte</T> · {meinTeam.e.elims} Elims</span>
                  <button type="button"
                    onClick={() => { setSeite(Math.floor(meinTeam.index / proSeite) + 1); setOffen(meinTeam.e.rank); }}
                    className="ml-auto rounded-md border border-sky-500/50 px-2.5 py-1 text-sky-300 transition hover:bg-sky-500/10">
                    <T>Zu meinem Team</T>
                  </button>
                </div>
              )}
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-800 text-[11px] uppercase
                                 tracking-wider text-slate-500">
                    {lbSpalten.rank && <th className="px-4 py-2 text-right font-medium">#</th>}
                    {(lbSpalten.player || lbSpalten.flagge) && <th className="px-3 py-2 text-left font-medium">Team</th>}
                    {lbSpalten.punkte && <th className="px-3 py-2 text-right font-medium"><T>Punkte</T></th>}
                    {lbSpalten.avgPunkte && <th className="px-3 py-2 text-right font-medium"><T>Ø Punkte</T></th>}
                    {lbSpalten.elims && <th className="px-3 py-2 text-right font-medium"><T>Elims</T></th>}
                    {lbSpalten.avgElims && <th className="px-3 py-2 text-right font-medium"><T>Ø Elims</T></th>}
                    {lbSpalten.kd && <th className="px-3 py-2 text-right font-medium">K/D</th>}
                    {lbSpalten.siege && <th className="px-3 py-2 text-right font-medium"><T>Siege</T></th>}
                    {lbSpalten.avgPlatz && <th className="px-3 py-2 text-right font-medium"><T>Ø Platz</T></th>}
                    {lbSpalten.avgTimeAlive && <th className="px-3 py-2 text-right font-medium"><T>Ø Überlebenszeit</T></th>}
                    {lbSpalten.spiele && <th className="px-4 py-2 text-right font-medium"><T>Spiele</T></th>}
                    {lbSpalten.verdienst && mitPreis && (
                      <th className="px-4 py-2 text-right font-medium" title={preise?.proPerson ? t('je Person') : undefined}>
                        <T>Verdienst</T>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {zeilen.map((e) => (
                    <Fragment key={e.rank}>
                      <tr onClick={() => setOffen(offen === e.rank ? null : e.rank)} tabIndex={0} role="button" onKeyDown={(ev) => { if (ev.target === ev.currentTarget && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); setOffen(offen === e.rank ? null : e.rank); } }}
                        className={`cursor-pointer border-b border-zinc-900 transition
                                    hover:bg-zinc-900/60 ${offen === e.rank ? 'bg-zinc-900/70' : ''}
                                    ${istMein(e) ? 'bg-sky-500/10 ring-1 ring-inset ring-sky-500/40' : ''}`}>
                        {lbSpalten.rank && <td className={`px-4 py-2 text-right font-bold tabular-nums ${
                          e.rank <= 3 ? 'text-amber-400' : 'text-sky-400'}`}>{e.rank}</td>}
                        {(lbSpalten.player || lbSpalten.flagge) && (
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            {/* Eine runde Flagge fuers Duo, diagonal geteilt.
                                Wo keine Herkunft gepflegt ist, steht der
                                Globus - eine leere Stelle sah nach Fehler aus. */}
                            {lbSpalten.flagge && <TeamFlagge groesse={26}
                              laender={e.players.map(landVon)} />}
                            {/*
                              * Hier standen die Profilbilder der Spieler.
                              *
                              * Sie sind auf Wunsch des Betreibers entfallen.
                              * Sie hingen an einer Zuordnung ueber den
                              * Dateinamen und lagen deshalb regelmaessig
                              * daneben; und wo kein Foto vorlag, blieb die
                              * Zeile leer - die Liste sah dadurch von Zeile
                              * zu Zeile anders aus. Flagge und Teamlogo
                              * bleiben, die stimmen.
                              */}
                            {lbSpalten.player && <span className="truncate text-slate-200">
                              {e.players.map(namenVon).join('  +  ')}
                            </span>}
                            {/*
                              * Hier stand einmal ein Play-Zeichen je Spieler
                              * mit hinterlegtem Twitch-Kanal.
                              *
                              * Es ist wieder weg. Der Betreiber: "Im
                              * Leaderboard muss dieses Twitch-Zeichen, dieses
                              * Play-Zeichen, nicht sein" - die Bestenliste ist
                              * eine Tabelle mit Zahlen, und wer gerade sendet,
                              * gehoert unter Streams. Dort steht es ohnehin,
                              * und zwar richtig: mit der Frage an Twitch, wer
                              * in diesem Moment live ist.
                              */}
                            {lbSpalten.player && e.players.find((p) => p.logo) && (
                              <img src={e.players.find((p) => p.logo)!.logo!} alt=""
                                className="ml-1 h-4 w-auto max-w-10 object-contain opacity-80" />
                            )}
                          </div>
                        </td>
                        )}
                        {lbSpalten.punkte && <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-100">
                          {e.points}
                        </td>}
                        {lbSpalten.avgPunkte && <td className="px-3 py-2 text-right tabular-nums text-slate-400">{schnitt(e.avgPoints, ort)}</td>}
                        {lbSpalten.elims && <td className="px-3 py-2 text-right tabular-nums text-slate-400">{e.elims}</td>}
                        {lbSpalten.avgElims && <td className="px-3 py-2 text-right tabular-nums text-slate-400">{schnitt(e.avgElims, ort)}</td>}
                        {lbSpalten.kd && <td className="px-3 py-2 text-right tabular-nums text-slate-400">{schnitt(kdVon(e), ort)}</td>}
                        {lbSpalten.siege && <td className="px-3 py-2 text-right tabular-nums text-slate-400">{e.wins}</td>}
                        {lbSpalten.avgPlatz && <td className="px-3 py-2 text-right tabular-nums text-slate-400">
                          {schnitt(e.avgPlace, ort)}
                        </td>}
                        {lbSpalten.avgTimeAlive && <td className="px-3 py-2 text-right tabular-nums text-slate-400">{dauer(e.games ? e.timeAlive / e.games : 0)}</td>}
                        {lbSpalten.spiele && <td className="px-4 py-2 text-right tabular-nums text-slate-400">{e.games}</td>}
                        {lbSpalten.verdienst && mitPreis && (() => {
                          const betrag = preisFuer(e.rank, e.points);
                          return (
                            <td className={`px-4 py-2 text-right font-semibold tabular-nums ${
                              betrag ? 'text-emerald-400' : 'text-slate-700'}`}>
                              {betrag ? `${betrag.toLocaleString(ort)} ${waehrung}` : '—'}
                              {/* Ob der Betrag je Spieler gilt oder fuer das ganze Team -
                                  Epics Tabellen nennen ihn je Spieler. */}
                              {!!betrag && (teamGroesseAus(fenster?.playlist) ?? 1) > 1 && (
                                <span className="ml-1 text-[10px] font-normal text-slate-500">
                                  {preise?.proPerson === false ? t('pro Team') : t('pro Spieler')}
                                </span>
                              )}
                            </td>
                          );
                        })()}
                      </tr>

                      {/* Team-Details: auf breiten Schirmen rechts neben der Liste
                          (siehe unten), auf dem Handy unter der Zeile. */}
                      {offen === e.rank && (
                        <tr className="border-b border-zinc-900 bg-zinc-950 lg:hidden">
                          <td colSpan={lbSpaltenAnzahl} className="p-0">
                            {teamPanel(e)}
                          </td>
                        </tr>
                      )}
                      {/*
                        * Die Qualifikationslinie - genau einmal, unter dem
                        * letzten Platz, der es schafft.
                        */}
                      {fenster?.qualifiziert === e.rank && (
                        <tr>
                          <td colSpan={lbSpaltenAnzahl} className="p-0">
                            <div className="flex items-center gap-3 border-y
                                            border-amber-500/40 bg-amber-500/10
                                            px-4 py-1">
                              <span aria-hidden className="h-px flex-1
                                                           bg-amber-500/30" />
                              <span className="shrink-0 text-[10px] font-semibold
                                               uppercase tracking-[0.14em]
                                               text-amber-400">
                                <T>Top</T> {e.rank}{' '}
                                {zielFinale ? (
                                  <button type="button"
                                    onClick={() => { setFenster(zielFinale); setSeite(1); }}
                                    className="underline decoration-dotted
                                               underline-offset-2 transition
                                               hover:text-amber-300">
                                    <T>qualifizieren sich für das Finale</T>
                                  </button>
                                ) : zielName(fenster.windowId) === 'Grand Finals' ? <T>qualifizieren sich für die Grand Finals</T>
                                  : zielName(fenster.windowId) === 'Heats' ? <T>qualifizieren sich für die Heats</T>
                                  : zielName(fenster.windowId) === 'Last Chance Finals' ? <T>qualifizieren sich für das Last Chance Finale</T>
                                  : <T>qualifizieren sich</T>}
                              </span>
                              <span aria-hidden className="h-px flex-1
                                                           bg-amber-500/30" />
                            </div>
                          </td>
                        </tr>
                      )}
                      {/* Die zweite Linie (14.11.2026, wie Fortnite Tracker): wer hinter den Qualifizierten bis zu dieser Grenze landet, kommt in den Last Chance Qualifier. */}
                      {(() => {
                        const q = fenster?.qualifiziert ?? 0;
                        const lc = (fenster?.marken ?? []).find((m) => /lastchance/i.test(m.token) && m.bis > q);
                        if (!q || !lc || lc.bis !== e.rank) return null;
                        return (
                          <tr>
                            <td colSpan={lbSpaltenAnzahl} className="p-0">
                              <div className="flex items-center gap-3 border-y border-sky-500/30 bg-sky-500/[0.06] px-4 py-1">
                                <span aria-hidden className="h-px flex-1 bg-sky-500/25" />
                                <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.14em] text-sky-300">
                                  <T>Top</T> {e.rank} <T>qualifizieren sich für den Last Chance Qualifier</T>
                                </span>
                                <span aria-hidden className="h-px flex-1 bg-sky-500/25" />
                              </div>
                            </td>
                          </tr>
                        );
                      })()}
                    </Fragment>
                  ))}
                </tbody>
              </table>
              {seitenZahl > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-3
                                border-t border-zinc-900 px-3 py-3">
                  <span className="text-xs text-slate-500">
                    <T>Platz</T> {((seiteJetzt - 1) * proSeite + 1).toLocaleString(ort)}
                    {' '}<T>bis</T>{' '}
                    {Math.min(seiteJetzt * proSeite, gefiltert.length).toLocaleString(ort)}
                    {' '}<T>von</T> {gefiltert.length.toLocaleString(ort)}
                  </span>

                  <div className="flex flex-wrap items-center gap-1">
                    <button onClick={() => setSeite(seiteJetzt - 1)}
                      disabled={seiteJetzt <= 1}
                      className="rounded-lg border border-zinc-800 px-2.5 py-1 text-xs
                                 text-slate-300 transition hover:border-sky-500
                                 disabled:cursor-not-allowed disabled:opacity-30">
                      ‹
                    </button>
                    {seitenLeiste.map((n, i) => (n === 'luecke' ? (
                      <span key={`l${i}`} className="px-1 text-xs text-slate-600">…</span>
                    ) : (
                      <button key={n} onClick={() => setSeite(n)}
                        className={`min-w-8 rounded-lg border px-2.5 py-1 text-xs
                                    tabular-nums transition ${n === seiteJetzt
                          ? 'border-sky-500 bg-sky-500/10 text-sky-400'
                          : 'border-zinc-800 text-slate-300 hover:border-zinc-600'}`}>
                        {n}
                      </button>
                    )))}
                    <button onClick={() => setSeite(seiteJetzt + 1)}
                      disabled={seiteJetzt >= seitenZahl}
                      className="rounded-lg border border-zinc-800 px-2.5 py-1 text-xs
                                 text-slate-300 transition hover:border-sky-500
                                 disabled:cursor-not-allowed disabled:opacity-30">
                      ›
                    </button>
                  </div>

                  {/* Bei vielen Seiten waere Klicken bis Seite 80 muehsam. */}
                  {seitenZahl > 5 && (
                    <form className="flex items-center gap-1.5"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const wert = new FormData(e.currentTarget).get('zuSeite');
                        const n = parseInt(String(wert ?? ''), 10);
                        if (Number.isFinite(n)) setSeite(Math.min(Math.max(1, n), seitenZahl));
                      }}>
                      <span className="text-xs text-slate-500"><T>Zu Seite</T></span>
                      <input name="zuSeite" inputMode="numeric"
                        placeholder={String(seiteJetzt)}
                        className="w-14 rounded-lg border border-zinc-800 bg-zinc-900/80
                                   px-2 py-1 text-center text-xs text-slate-100 outline-none
                                   placeholder:text-slate-600 focus:border-sky-500" />
                      <button type="submit"
                        className="rounded-lg border border-zinc-800 px-2.5 py-1 text-xs
                                   text-slate-300 transition hover:border-sky-500">
                        <T>Los</T>
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
            {gezeigt && !lbSidebarAus && (
              <aside className="hidden w-[340px] shrink-0 border-l border-zinc-800 lg:sticky lg:top-4 lg:block">
                {teamPanel(gezeigt)}
              </aside>
            )}
            </div>
            );
          })() : (
            <p className="p-8 text-center text-sm text-slate-500">
              {/*
                * Kein Treffer heisst nicht immer "nicht dabei".
                *
                * Gesucht wird in dem, was geladen ist. Solange noch tiefer
                * geladen wird, ist die richtige Auskunft "noch nicht
                * gefunden" - und nicht "gibt es nicht".
                */}
              {sucheTraege
                ? `${t('Kein Treffer für')} „${sucheTraege}“${vertieft
                    ? ' — ' + t('die Liste wird noch tiefer geladen …') : '.'}`
                : stand || t('Keine Daten.')}
            </p>
          )}
        </section>
        )}

        {/*
          * Die einzelnen Runden.
          *
          * Die Bestenliste beantwortet "wie stand das Team am Ende des
          * Tages". Diese Liste beantwortet die andere Frage: "wer wurde in
          * diesem einen Spiel welcher". Beides nebeneinander ist genau der
          * Blick, den man beim Auswerten braucht.
          */}
        {reiter === 'runden' && (!fenster || fenster.status === 'kommt') && (
          <p className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-8
                        text-center text-sm text-slate-500">
            <T>Dieser Spieltag hat noch nicht stattgefunden.</T>
          </p>
        )}

        {reiter === 'runden' && fenster && fenster.status !== 'kommt' && (() => {
          /*
           * Der Matches-Bereich.
           *
           * Vorbild ist die Ansicht, die der Betreiber kennt: eine laufende
           * Lobby nennt oben die Uhrzeit ihres Beginns samt Datum, darunter
           * wie lange sie schon laeuft, und daneben, wie viele Teams noch im
           * Spiel sind. Ein Klick oeffnet die Aufstellung - alle, die bisher
           * ausgeschieden sind, mit Platz, Punkten, Eliminierungen und
           * Spielzeit.
           *
           * Alle drei Groessen stehen so nicht in Epics Antwort; sie werden
           * in /api/cup-matches aus Epics eigenen Zahlen hergeleitet, und
           * die Herleitung steht dort beschrieben.
           */
          /*
           * An einem Tag mit vielen Lobbys (Opens) nennt Epic je Lobby nur die Teams der Bestenliste - oft zwei oder drei. Das ist keine Runde, die man ansehen kann
           * (Betreiber, 26.10.2026: "in jedem Battle-Royale-Match mindestens 80 Spieler, nicht irgendein Game mit zwei, drei"). Gezeigt werden dort nur Lobbys mit
           * mindestens 80 bekannten Spielern oder mit eigener Replay-Seite; wie viele fehlen, steht in einem Satz.
           */
          const spielerIn = (sp: Spiel) => sp.teams.reduce((n, z) => n + z.spieler.length, 0);
          // 60 statt 80 (7.11.2026): eine Trios-Lobby hat seit Season 43 hoechstens 78 Spieler, mit 80 blieb die Liste immer leer.
          const vollstaendig = (sp: Spiel) => !!matchSeiten[sp.id] || spielerIn(sp) >= lobbyGrenze;
          const ausgeblendet = (eineLobby || istAdmin) ? 0 : spieleGefiltert.filter((sp) => !vollstaendig(sp)).length;
          const gefiltert = (eineLobby || istAdmin) ? spieleGefiltert : spieleGefiltert.filter(vollstaendig);
          const gezeigt = gefiltert.slice(0, sichtbareSpiele);

          /*
           * Die Aufstellung einer Runde.
           *
           * Sie stand frueher unter dem ganzen Raster: wer auf die dritte
           * Kachel klickte, musste an neunundfuenfzig weiteren vorbeiscrollen,
           * um sie zu sehen. Der Betreiber: "dass ich sozusagen immer nach
           * unten scrollen muss, um das Leaderboard zu sehen von der Runde."
           *
           * Jetzt wird sie im Raster selbst ausgegeben, unmittelbar hinter der
           * geoeffneten Kachel und ueber die volle Breite. Wie viele Spalten
           * das Raster gerade hat, muss dafuer niemand wissen: eine Zelle, die
           * alle Spalten ueberspannt, rutscht von selbst in die naechste Reihe.
           */
          const aufstellung = (sp: Spiel) => {
            const mitPunkten = sp.teams.some((t) => typeof t.punkte === 'number');
            const mitSchaden = sp.teams.some((t) => (t.damage ?? 0) > 0);
            return (
                    <div className="mt-3 rounded-lg border border-zinc-800
                                    bg-zinc-950/80">
                      <div className="flex flex-wrap items-center justify-between gap-3
                                      border-b border-zinc-800 px-3 py-2">
                        <span className="flex flex-wrap items-baseline gap-2">
                          {sp.live && (
                            <span className="flex items-center gap-1.5 text-xs
                                             font-semibold uppercase text-rose-400">
                              <span className="relative flex h-2 w-2">
                                <span className="absolute inline-flex h-full w-full
                                                 animate-ping rounded-full bg-rose-500
                                                 opacity-75" />
                                <span className="relative inline-flex h-2 w-2
                                                 rounded-full bg-rose-500" />
                              </span>
                              Live {dauerText(dauerVon(sp))}
                            </span>
                          )}
                          <span className="text-xs font-semibold text-slate-200">
                            {eineLobby ? <><T>Runde</T> {sp.nummer}</>
                              : sp.live ? <T>Match läuft</T> : <T>Match beendet</T>}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {sp.beginn
                              ? new Date(sp.beginn).toLocaleString(ort)
                              : sp.ende ? new Date(sp.ende).toLocaleString(ort) : ''}
                          </span>
                          {sp.live && (
                            <span className="text-[11px] text-amber-400">
                              {sp.verbleibend ?? 0} / {sp.lobby ?? '—'}{' '}
                              <T>Teams noch im Spiel</T>
                            </span>
                          )}
                        </span>
                        <div className="flex items-center gap-2">
                          {/* Die Sitzungskennung von Epic - anderswo heisst
                              sie Match ID. Sie ist zum Weiterreichen da,
                              deshalb ein Knopf statt einer Zeile zum
                              Markieren. */}
                          <code className="rounded bg-zinc-900 px-2 py-1 text-[10px]
                                           text-slate-400">{sp.id}</code>
                          <button onClick={() => idKopieren(sp.id)}
                            className="rounded-lg border border-zinc-800 px-2.5 py-1
                                       text-[11px] text-slate-300 transition
                                       hover:border-sky-500 hover:text-sky-400">
                            {kopiert === sp.id ? <T>kopiert</T> : <T>Match-ID kopieren</T>}
                          </button>
                        </div>
                      </div>

                      {/*
                        * Fehlende Plaetze stehen ueber der Tabelle, nicht
                        * statt ihrer.
                        *
                        * Frueher blieb die Aufstellung ganz verborgen, sobald
                        * ein Platz fehlte - gemessen betraf das
                        * vierundneunzig von sechsundneunzig beendeten Lobbys,
                        * und der Betreiber sah nie eine. Der Grundsatz bleibt
                        * trotzdem gewahrt: ein Ausschnitt darf nur dann
                        * dastehen, wenn danebensteht, dass es einer ist.
                        */}
                      {sp.schmal ? (
                        /* Schlanke Lobby (siehe Spiel.sieger): keine Teams geschickt - das sagen statt einer leeren Tabelle. */
                        <p className="border-b border-zinc-900 px-3 py-2 text-[11px]
                                      leading-relaxed text-amber-500/80">
                          <T>Diese Lobby hat weniger als 60 bekannte Spieler — an Tagen mit so vielen Lobbys werden ihre Teams nicht mitgeladen. Die Match-ID oben ist vollständig.</T>
                        </p>
                      ) : sp.fehlend ? (
                        /*
                         * Warum ein Platz fehlt, haengt vom Cup ab.
                         *
                         * Bei einer Qualifikation liegt es an der Grenze der
                         * Bestenliste: sie reicht bis Platz zehntausend, wer
                         * dahinter steht, kommt in keiner Zeile vor.
                         *
                         * Bei einem Finale gilt das nicht - dort ist das
                         * ganze Feld geladen. Nachgemessen an einem
                         * Reload-Duos-Finale: 297 von 297 Teams da, und
                         * trotzdem fehlen neun Plaetze in sieben von
                         * fuenfundvierzig Lobbys, weil Epic zu sieben Teams
                         * je eine Runde ueberhaupt nicht eingetragen hat -
                         * sie stehen mit zwei von drei Spielen in der
                         * Bestenliste. Das ist eine Luecke in der Quelle,
                         * und sie so zu benennen ist das Einzige, was
                         * ehrlich ist. Sie der Zehntausend-Grenze
                         * zuzuschreiben waere schlicht falsch.
                         */
                        <p className="border-b border-zinc-900 px-3 py-2 text-[11px]
                                      leading-relaxed text-amber-500/80">
                          <T>Von dieser Lobby fehlen</T> {sp.fehlend}{' '}
                          {spieleFeldGrenze ? (
                            <T>Plätze — Epic gibt aus der Bestenliste nur die ersten
                            zehntausend heraus. Die Match-ID oben ist vollständig.</T>
                          ) : (
                            <T>Plätze — zu ihnen hat Epic keinen Eintrag geliefert,
                            obwohl das ganze Feld geladen ist. Die Match-ID oben ist
                            vollständig.</T>
                          )}
                        </p>
                      ) : spieleFeldGrenze && !sp.live ? (
                        /*
                         * Eine Aufstellung, die glatt endet, ist deshalb noch
                         * nicht vollstaendig.
                         *
                         * Sie wird aus den Teams der Bestenliste gebaut, und
                         * die reicht nur bis Platz zehntausend. Wer in seiner
                         * Lobby Neunter wurde, am Tag aber Zwoelftausendster
                         * ist, steht in keiner Zeile - und weil dann kein
                         * Platz uebersprungen wird, sah es bisher aus wie
                         * eine geschlossene Liste. Genau das hat der
                         * Betreiber gemeldet.
                         */
                        <p className="border-b border-zinc-900 px-3 py-2 text-[11px]
                                      leading-relaxed text-amber-500/80">
                          <T>Hier stehen nur die Teams dieser Lobby, die im Tagesranking
                          unter den ersten zehntausend liegen — weiter hinten platzierte
                          gibt Epic nicht heraus. Die Match-ID oben ist vollständig.</T>
                        </p>
                      ) : null}

                      <div className="max-h-96 overflow-auto">
                        <table className="w-full text-sm">
                          <thead className="sticky top-0 bg-zinc-950">
                            <tr className="border-b border-zinc-800 text-[11px]
                                           uppercase tracking-wider text-slate-500">
                              <th className="px-3 py-2 text-right font-medium">
                                <T>Platz</T>
                              </th>
                              <th className="px-3 py-2 text-left font-medium">Team</th>
                              {mitPunkten && (
                                <th className="px-3 py-2 text-right font-medium">
                                  <T>Punkte</T>
                                </th>
                              )}
                              <th className="px-3 py-2 text-right font-medium">
                                <T>Elims</T>
                              </th>
                              {mitSchaden && (
                                <th className="px-3 py-2 text-right font-medium">
                                  <T>Schaden</T>
                                </th>
                              )}
                              <th className="px-3 py-2 text-right font-medium">
                                <T>Spielzeit</T>
                              </th>
                              <th className="px-3 py-2 text-right font-medium">
                                <T>Tagesplatz</T>
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {/*
                              * Immer die ganze Lobby, in Platzreihenfolge.
                              *
                              * Wird gesucht, wird nichts mehr ausgeblendet:
                              * die Zeile des gesuchten Spielers wird nur blau
                              * hervorgehoben, damit der Betreiber sie im
                              * ganzen Feld sofort findet. Geprueft wird dabei
                              * der Ingame-Name (p.name) UND der angezeigte
                              * Name (namenVon), damit "vico" auch dann trifft,
                              * wenn im Konto "big gripey lover" steht.
                              */}
                            {sp.teams.map((t, i) => {
                              const suchBegriff = spielSucheTraege.trim().toLowerCase();
                              const istTreffer = suchBegriff.length > 0
                                && t.spieler.some((p) =>
                                  p.name.toLowerCase().includes(suchBegriff)
                                  || namenVon(p).toLowerCase().includes(suchBegriff));
                              return (
                              // Zwei Zeilen koennen dieselbe Team-Id tragen:
                              // in einer Qualifikation spielt ein Konto an
                              // einem Tag in mehreren Lobbys, und Epic
                              // vergibt die Id je Team, nicht je Sitzung.
                              // Ohne den Zusatz warf React Zeilen weg und
                              // brachte die Reihenfolge durcheinander.
                              //
                              // Die Klammer darum gibt es, weil zu einer
                              // Zeile eine zweite gehoeren kann: die mit den
                              // Werten aus dem eigenen Replay.
                              <Fragment key={`${t.teamId ?? 'x'}-${i}-gruppe`}>
                              <tr className={`border-b border-zinc-900/70 last:border-0
                                             ${istTreffer ? 'bg-sky-500/15' : ''}`}>
                                <td className={`px-3 py-1.5 text-right font-semibold
                                                tabular-nums ${istTreffer
                                  ? 'border-l-2 border-l-sky-400' : ''} ${t.platz === 1
                                  ? 'text-amber-400' : 'text-slate-400'}`}>
                                  {t.platz ?? '—'}
                                </td>
                                <td className="px-3 py-1.5 text-slate-200">
                                  {t.spieler.map(namenVon).join('  +  ')}
                                  {/*
                                    * Aus dem Replay nachgetragen.
                                    *
                                    * Dieses Team war nachweislich in der
                                    * Lobby, Epic fuehrt sein Match aber
                                    * nicht. Welchen Platz es belegte, sagt
                                    * das Replay nicht - deshalb steht dort
                                    * ein Strich und hier der Grund.
                                    */}
                                  {t.ausReplay && (
                                    <span className="ml-2 rounded border
                                                     border-sky-800/70 px-1.5 py-0.5
                                                     text-[10px] text-sky-400/90">
                                      <T>aus dem Replay</T>
                                    </span>
                                  )}
                                </td>
                                {mitPunkten && (
                                  <td className="px-3 py-1.5 text-right font-semibold
                                                 tabular-nums text-sky-400">
                                    {t.punkte ?? '—'}
                                  </td>
                                )}
                                <td className="px-3 py-1.5 text-right tabular-nums
                                               text-slate-300">
                                  {t.ausReplay || t.elims === null ? '—' : t.elims.toLocaleString(ort)}
                                </td>
                                {mitSchaden && (
                                  <td className="px-3 py-1.5 text-right tabular-nums
                                                 text-slate-300">
                                    {t.ausReplay || t.damage === null ? '—' : t.damage.toLocaleString(ort)}
                                  </td>
                                )}
                                <td className="px-3 py-1.5 text-right tabular-nums
                                               text-slate-400">
                                  {t.ausReplay || t.timeAlive === null || !(t.timeAlive > 0) ? '—' : `${Math.floor(Math.round(t.timeAlive) / 60)}:${String(Math.round(t.timeAlive) % 60).padStart(2, '0')}`}
                                </td>
                                <td className="px-3 py-1.5 text-right tabular-nums
                                               text-slate-600">
                                  {t.tagesPlatz}
                                </td>
                              </tr>
                              {/*
                                * Die eigenen Werte, wo es welche gibt.
                                *
                                * Sie stehen unter der Zeile, nicht in
                                * eigenen Spalten: es gibt sie nur fuer ein
                                * Team der Lobby, und zwoelf leere Spalten
                                * fuer alle anderen waeren das Gegenteil
                                * von Uebersicht.
                                */}
                              {t.eigen && (
                                <tr key={`${t.teamId ?? 'x'}-${i}-eigen`}
                                  className="border-b border-zinc-900/70 last:border-0
                                             bg-sky-950/20">
                                  <td colSpan={9} className="px-3 py-2">
                                    <div className="mb-1 text-[10px] uppercase
                                                    tracking-wider text-sky-500/80">
                                      <T>aus deinem eigenen Replay</T>
                                    </div>
                                    <div className="grid gap-x-4 gap-y-1 text-[11px]
                                                    sm:grid-cols-3 lg:grid-cols-4">
                                      {([
                                        ['Schaden an Spielern', t.eigen.schadenAnSpieler],
                                        ['Schaden erhalten', t.eigen.schadenErhalten],
                                        ['Schaden an Bauten', t.eigen.schadenAnBauten],
                                        ['Trefferquote', t.eigen.trefferquote === null
                                          ? null
                                          : `${dezText(t.eigen.trefferquote * 100, ort, 1)} %`],
                                        ['Waffenschaden', t.eigen.schadenWaffen],
                                        ['Sonstiger Schaden', t.eigen.schadenSonst],
                                        ['Material gefarmt', t.eigen.matsGefarmt],
                                        ['Material verbaut', t.eigen.matsVerbaut],
                                        ['Strecke', t.eigen.streckeMeter === null
                                          ? null : `${t.eigen.streckeMeter.toLocaleString(ort)} m`],
                                        ['Assists', t.eigen.assists],
                                        ['Wiederbelebt', t.eigen.wiederbelebt],
                                      ] as Array<[string, number | string | null]>)
                                        .filter(([, v]) => v !== null && v !== undefined)
                                        .map(([name, wert]) => (
                                          <div key={name}
                                            className="flex items-baseline justify-between
                                                       gap-2 border-b border-zinc-900/60 pb-0.5">
                                            <span className="text-slate-500">
                                              <T>{name}</T>
                                            </span>
                                            <span className="font-semibold tabular-nums
                                                             text-slate-200">
                                              {typeof wert === 'number'
                                                ? wert.toLocaleString(ort) : wert}
                                            </span>
                                          </div>
                                        ))}
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </Fragment>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      <p className="border-t border-zinc-900 px-3 py-2 text-[11px]
                                    text-slate-600">
                        {mitPunkten ? (
                          <T>Die Werte gelten je Team, so wie Epic sie meldet. Die
                          Punkte einer Runde nennt Epic nicht — sie sind aus Platz,
                          Eliminierungen und Epics eigener Punktetabelle dieses
                          Spieltags gerechnet.</T>
                        ) : (
                          <T>Die Werte gelten je Team, so wie Epic sie meldet. Punkte
                          einer einzelnen Runde gibt Epic nicht heraus — sie stehen
                          nur als Tagessumme in der Bestenliste.</T>
                        )}
                      </p>
                    </div>
            );
          };

          /** Wie lange eine Runde laeuft - laufend aus dem Beginn gerechnet. */
          const dauerVon = (sp: Spiel) => {
            if (sp.live && sp.beginn) {
              return Math.max(0, (jetzt - Date.parse(sp.beginn)) / 1000);
            }
            return sp.dauer ?? sp.laengsteLebenszeit ?? null;
          };

          return (
          <section className="rounded-xl border border-zinc-800 bg-zinc-950/60">
            <header className="flex flex-wrap items-center justify-between gap-3
                               border-b border-zinc-800 px-4 py-3">
              {/* Bewusst ohne Uebersetzung: "Matches" heisst in beiden
                  Sprachen so, und die Tabelle uebersetzt es kleingeschrieben
                  als Kennzahl ("matches played") - das ergaebe hier eine
                  kleingeschriebene Ueberschrift. */}
              <h2 className="text-sm font-semibold text-slate-100">Matches</h2>
              <div className="flex flex-wrap items-center gap-3">
                {/* Auch hier die Stufe - die Runden gehoeren zur gewaehlten Liste. */}
                {rangWahl}
                {handKnopf}
                {/* Der Filter, den der Betreiber wollte: laufend oder nicht. */}
                {spiele && spiele.length > 0 && (
                  <div className="flex gap-1 rounded-lg border border-zinc-800
                                  bg-zinc-900/60 p-1">
                    {([
                      ['alle', t('Alle'), spiele.filter(lobbySichtbar).length],
                      ['live', t('Live'), spiele.filter((x) => x.live && lobbySichtbar(x)).length],
                      ['fertig', t('Beendet'), spiele.filter((x) => !x.live && lobbySichtbar(x)).length],
                    ] as const).map(([wert, titel, zahl]) => (
                      <button key={wert}
                        onClick={() => setSpielFilter(wert)}
                        disabled={zahl === 0}
                        className={`flex items-center gap-1.5 rounded-md px-2.5 py-1
                                    text-xs font-medium transition
                                    disabled:cursor-not-allowed disabled:opacity-40 ${
                          spielFilter === wert ? 'bg-sky-500 text-white'
                                               : 'text-slate-400 hover:text-slate-200'}`}>
                        {wert === 'live' && zahl > 0 && (
                          <span className="relative flex h-1.5 w-1.5">
                            <span className="absolute inline-flex h-full w-full
                                             animate-ping rounded-full bg-rose-500
                                             opacity-75" />
                            <span className="relative inline-flex h-1.5 w-1.5
                                             rounded-full bg-rose-500" />
                          </span>
                        )}
                        {titel}
                        <span className="tabular-nums opacity-60">{zahl}</span>
                      </button>
                    ))}
                  </div>
                )}
                {/* Suche in den Runden. Sie steht dort, wo im Leaderboard
                    dasselbe Feld steht, und verhaelt sich genauso: der Text
                    erscheint sofort, gefiltert wird eine Spur spaeter. */}
                <div className="relative">
                  <input value={spielSuche}
                    onChange={(e) => setSpielSuche(e.target.value)}
                    placeholder={t('Sieger oder Spieler suchen …')}
                    className="w-52 rounded-lg border border-zinc-800 bg-zinc-900/80
                               px-3 py-1.5 pr-8 text-xs text-slate-100 outline-none
                               focus:border-sky-500" />
                  {spielSuche !== spielSucheTraege && (
                    <span className="pointer-events-none absolute right-2.5 top-1/2
                                     -translate-y-1/2">
                      <span className="block h-3 w-3 animate-spin rounded-full
                                       border border-slate-600 border-t-sky-400" />
                    </span>
                  )}
                </div>
              </div>
            </header>

            {(
              <div className="p-3">
                {spieleLaedt && !spiele && (
                  <div className="space-y-1">
                    {[...Array(3)].map((unbenutzt, i) =>
                      <div key={i} className="h-14 animate-pulse rounded bg-zinc-900/60" />)}
                    {/* Bei einer Qualifikation mit zehntausend Teilnehmern
                        dauert das ein bis zwei Minuten - ohne diesen Satz
                        sieht es aus, als haenge es. */}
                    <p className="pt-2 text-center text-[11px] text-slate-600">
                      <T>Bei einem großen Cup dauert das ein bis zwei Minuten.</T>
                    </p>
                  </div>
                )}

                {spiele && !spiele.length && (
                  <p className="p-4 text-center text-sm text-slate-500">
                    <T>Zu diesem Spieltag liefert Epic keine einzelnen Runden.</T>
                  </p>
                )}

                {spiele && spiele.length > 0 && !eineLobby && (
                  <p className="mb-2 text-[11px] leading-relaxed text-slate-500">
                    <T>An diesem Spieltag laufen viele Lobbys gleichzeitig. Jede
                    Kachel ist deshalb eine eigene Lobby und keine gemeinsame
                    Runde — geordnet nach dem Zeitpunkt, an dem sie zu Ende
                    war.</T>
                  </p>
                )}

                {spiele && spiele.length > 0 && !gefiltert.length && (
                  <p className="p-4 text-center text-sm text-slate-500">
                    {ausgeblendet > 0
                      ? <T>An diesem Spieltag laufen tausende Lobbys; Epic nennt je Lobby nur die Teams der Bestenliste. Hier erscheinen nur Lobbys, deren Spieler fast alle bekannt sind, oder mit eigenem Replay.</T>
                      : <T>Gerade läuft keine Lobby.</T>}
                  </p>
                )}
                {ausgeblendet > 0 && gefiltert.length > 0 && (
                  <p className="mb-2 text-[11px] leading-relaxed text-slate-500">
                    {ausgeblendet} <T>Lobbys sind ausgeblendet, weil Epic zu wenige ihrer Spieler nennt.</T>
                  </p>
                )}

                {gezeigt.length > 0 && (
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {gezeigt.map((sp) => (
                      <Fragment key={sp.id}>
                      <SpielKachel sp={sp} offen={sp.id === offenesSpiel} replay={!!matchSeiten[sp.id]}
                        eineLobby={eineLobby} ort={ort} dauer={dauerVon(sp)}
                        namenVon={namenVon} landVon={landVon} oeffnen={setOffenesSpiel} />
                      {sp.id === offenesSpiel && (
                        <div className="sm:col-span-2 lg:col-span-3">
                          {/*
                            * Nur der Admin, nur von Hand. Der Betreiber:
                            * "mach kein automatisch Cancel, sondern nur wenn
                            * es der Admin macht."
                            */}
                          {istAdmin && lbFenster && !sp.live && (
                            <div className="mb-2 flex flex-wrap items-center justify-end gap-3">
                              {absageFehler && <span className="text-xs text-rose-400">{absageFehler}</span>}
                              <button type="button"
                                onClick={() => void absagen(sp, !sp.abgesagt)}
                                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${sp.abgesagt
                                  ? 'border-emerald-700/60 text-emerald-300 hover:border-emerald-500'
                                  : 'border-rose-800/70 text-rose-300 hover:border-rose-500'}`}>
                                {sp.abgesagt ? <T>Absage zurücknehmen</T> : <T>Match absagen</T>}
                              </button>
                            </div>
                          )}
                          {/* Nur fuer freigeschaltete VIPs und den Admin: das eine Game, zurueck geht es hierher (app/match). */}
                          {lbFenster && matchSeiten[sp.id] && (zugang.admin || (zugang.vip && zugang.rechte.includes('replays'))) && (
                            <div className="mb-2 flex justify-end">
                              <Link href={`/match/${encodeURIComponent(lbFenster.windowId)}/${matchSeiten[sp.id]}?zurueck=${encodeURIComponent(typeof window !== 'undefined' ? window.location.pathname + window.location.search : `/events/${id}`)}`}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-600/60 bg-sky-950 px-3 py-1.5 text-xs font-semibold text-sky-200 transition hover:border-sky-400">
                                <T>Match-Seite öffnen</T> →
                              </Link>
                            </div>
                          )}
                          {aufstellung(sp)}
                        </div>
                      )}
                      </Fragment>
                    ))}
                  </div>
                )}

                {/*
                  * Der Fuss der Liste: Kringel, Text und ein Balken.
                  *
                  * Kein Knopf - angeklickt werden muss nichts. Der Balken
                  * zeigt, wie weit es ist; ohne ihn sieht ein Stand von
                  * tausend bei zwanzigtausend genauso aus wie einer von
                  * neunzehntausend. An diesem Absatz haengt ausserdem das
                  * Nachladen beim Scrollen.
                  */}
                {gezeigt.length < gefiltert.length && (
                  <div ref={mehrRef} className="mt-3 px-1 pb-1">
                    <div className="flex items-center justify-center gap-2
                                    text-[11px] text-slate-400">
                      <span className="block h-3.5 w-3.5 shrink-0 animate-spin
                                       rounded-full border-2 border-zinc-700
                                       border-t-sky-400" />
                      <T>Weitere Matches werden geladen …</T>
                      <span className="tabular-nums text-slate-500">
                        {gezeigt.length.toLocaleString(ort)} <T>von</T>{' '}
                        {gefiltert.length.toLocaleString(ort)}
                      </span>
                    </div>
                    <div className="mt-2 h-1 w-full overflow-hidden rounded-full
                                    bg-zinc-800">
                      <div className="h-full rounded-full bg-sky-500 transition-all
                                      duration-200"
                        style={{ width: `${Math.min(100, Math.round(
                          (gezeigt.length / Math.max(1, gefiltert.length)) * 100))}%` }} />
                    </div>
                  </div>
                )}

              </div>
            )}
          </section>
          );
        })()}

        {/*
          * Werte je einzelnem Spieler.
          *
          * Das ist die Ansicht, die aus dem Leaderboard grundsaetzlich nicht
          * zu bauen ist: Epic zaehlt je Team. Hier steht, wer von einem Duo
          * die Elims geholt hat - gezaehlt aus den Replays, die das Werkzeug
          * ohnehin einsammelt.
          */}
        {/*
          * Die Bestenlisten als Kacheln, je die zehn Besten - nach Osirions
          * Vorbild, in den eigenen Farben (app/components/StatKacheln).
          * Darunter bleibt die ganze Tabelle mit Suche.
          */}
        {/*
          * Solo Stats bei einem Solo-Cup, sonst Team Stats - wie bei Osirion: Konto waehlen oder verifizieren, Spieler suchen, die Werte des
          * Spielers und bei einem Team seiner Mitspieler nebeneinander. Unter "Player Stats" gibt es diese Suche nicht (Betreiber, 13.10.2026).
          */}
        {/* Kommt man ueber den Stats-Knopf, steht der Spieler oben - bei Solo-Cups lag er sonst unter der ganzen Uebersicht (Betreiber, 7.11.2026). */}
        {reiter === 'teams' && lbFenster && soloCup && !!detailStart && (
          <div className="mb-4">
            <SpielerDetail key={detailStart.id} eventId={lbFenster.eventId} windowId={lbFenster.windowId} rueckPfad={`/events/${id}`} solo={soloCup} startSpieler={detailStart} />
          </div>
        )}
        {/* Solo-Cup: oben dieselben Player Stats wie bei Duos und Trios (Betreiber, 29.10.2026: "Playerstats und dein Solo Cup ... wie bei Osirion"). */}
        {/* Die alte Uebersicht nur noch, wenn die Kacheln wie bei Osirion fehlen - sie verdraengte sie sonst, sobald die Spielerwerte da waren
            (Betreiber, 8.11.2026: "ganz kurz was da und jetzt ist es wieder weg"). */}
        {reiter === 'teams' && soloCup && !!spielerWerte?.spieler.length && statistikDa && !statistik.length && (
          <div className="mb-4">
            <SpielerStatsUebersicht
              spieler={spielerWerte.spieler.map((s) => ({ ...s, elims: s.kills, quote: s.damageRatio ?? 0 }))}
              matches={spielerWerte.runden}
              rundenGesamt={spielerWerte.rundenGesamt ?? null}
              streckeGeschaetzt={!!(spielerWerte as { streckeGeschaetzt?: boolean }).streckeGeschaetzt}
              aktualisiert={spielerWerte.aktualisiert ?? null}
              szene={spielerWerte.quelle === 'szene'}
              laeuft={laeuftGerade}
              endeMs={fenster?.end ?? fenster?.begin ?? null}
              schadenAusReplay={!!(spielerWerte as { schadenAusReplay?: boolean }).schadenAusReplay}
              gesamt={(spielerWerte as { gesamt?: number }).gesamt ?? null}
              summen={(spielerWerte as { summen?: Record<string, number> | null }).summen ?? null}
              schadenTeil={(spielerWerte as { schadenTeil?: { teams: number; matches: number; vonMindestens?: number } | null }).schadenTeil
                ?? ((r) => (r ? { teams: 0, matches: r.gelesen, vonMindestens: r.gesamt } : null))((spielerWerte as { replayStand?: { gelesen: number; gesamt: number } | null }).replayStand)}
              plattformen={(spielerWerte as { plattformen?: Record<string, number> | null }).plattformen ?? null}
              liveVorlaeufig={!!(spielerWerte as { liveVorlaeufig?: boolean }).liveVorlaeufig}
              quelle={fenster ? `/api/cup-spieler?window=${encodeURIComponent(fenster.windowId)}&event=${encodeURIComponent(fenster.eventId)}${summenFenster ? `&windows=${summenText}` : ''}` : undefined}
              zuDetails={(sp) => { setDetailStart(sp); }} />
          </div>
        )}
        {reiter === 'teams' && lbFenster && !(soloCup && (detailStart || statistik.length)) && (
          <SpielerDetail key={detailStart?.id ?? 'suche'} eventId={lbFenster.eventId} windowId={lbFenster.windowId} rueckPfad={`/events/${id}`} solo={soloCup} startSpieler={detailStart} />
        )}

        {/* Oben dieselbe Uebersicht wie unter Team Stats - alle Summen und die Plattformen (Betreiber, 8.11.2026: "viel zu wenig Stats"). */}
        {reiter === 'spieler' && !soloCup && ueberblick && <EventUebersicht u={ueberblick} ort={ort} />}
        {reiter === 'spieler' && !soloCup && !!spielerWerte?.spieler.length && (
          <div className="mb-4">
            <SpielerStatsUebersicht
              ohneSummen={!!ueberblick}
              spieler={spielerWerte.spieler.map((s) => ({ ...s, elims: s.kills, quote: s.damageRatio ?? 0 }))}
              matches={spielerWerte.runden}
              rundenGesamt={spielerWerte.rundenGesamt ?? null}
              streckeGeschaetzt={!!(spielerWerte as { streckeGeschaetzt?: boolean }).streckeGeschaetzt}
              aktualisiert={spielerWerte.aktualisiert ?? null}
              szene={spielerWerte.quelle === 'szene'}
              laeuft={laeuftGerade}
              endeMs={fenster?.end ?? fenster?.begin ?? null}
              schadenAusReplay={!!(spielerWerte as { schadenAusReplay?: boolean }).schadenAusReplay}
              gesamt={(spielerWerte as { gesamt?: number }).gesamt ?? null}
              summen={(spielerWerte as { summen?: Record<string, number> | null }).summen ?? null}
              schadenTeil={(spielerWerte as { schadenTeil?: { teams: number; matches: number; vonMindestens?: number } | null }).schadenTeil
                ?? ((r) => (r ? { teams: 0, matches: r.gelesen, vonMindestens: r.gesamt } : null))((spielerWerte as { replayStand?: { gelesen: number; gesamt: number } | null }).replayStand)}
              plattformen={(spielerWerte as { plattformen?: Record<string, number> | null }).plattformen ?? null}
              liveVorlaeufig={!!(spielerWerte as { liveVorlaeufig?: boolean }).liveVorlaeufig}
              quelle={fenster ? `/api/cup-spieler?window=${encodeURIComponent(fenster.windowId)}&event=${encodeURIComponent(fenster.eventId)}${summenFenster ? `&windows=${summenText}` : ''}` : undefined}
              zuDetails={(s) => { setDetailStart(s); setReiter('teams'); }} />
          </div>
        )}
        {/* Unter Player Stats nur Werte je Spieler, nie Epics Team-Werte (Betreiber, 28.10.2026: "bei Player Stats koennen nicht Team Stats sein") - die
            stehen unter Team Stats. Fehlen die Replays noch, steht im Kasten, wie weit ihre Auswertung ist. Sind die Werte da, gibt es die alte
            Tabelle nicht mehr (Betreiber, 30.10.2026: "diese Player-Stats-Liste machst du weg") - die ganze Liste je Kennzahl steckt im Vergroessern-Knopf. */}
        {reiter === 'spieler' && !soloCup && !spielerWerte?.spieler.length && (
          <section className="rounded-xl border border-zinc-800 bg-zinc-950/60">
            <header className="flex flex-wrap items-center justify-between gap-3
                               border-b border-zinc-800 px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-100">
                <T>Spieler-Stats</T>
              </h2>
              <div className="flex items-center gap-3">
                {handKnopf}
                <input value={spielerSuche}
                  onChange={(e) => setSpielerSuche(e.target.value)}
                  placeholder={t('Spieler suchen …')}
                  className="w-52 rounded-lg border border-zinc-800 bg-zinc-900/80 px-3
                             py-1.5 text-xs text-slate-100 outline-none
                             focus:border-sky-500" />
                {spielerWerte?.vorhanden && (
                  <span className="text-xs text-slate-500">
                    {(spielerWerte.gesamt ?? spielerWerte.spieler.length).toLocaleString(ort)} <T>Spieler</T>
                    {' · '}
                    {/*
                      * Wie viele Runden ausgewertet sind - und wie viele es
                      * gibt.
                      *
                      * Der Betreiber sah "46 Rounds" und einen Spitzenreiter
                      * mit fuenf Eliminierungen und hielt die Zahlen fuer
                      * falsch. Sie waren nicht falsch, sie waren
                      * unvollstaendig - und das stand nirgends.
                      */}
                    {spielerWerte.rundenGesamt
                      && spielerWerte.rundenGesamt > spielerWerte.runden ? (
                      <span className="text-amber-500/90">
                        {spielerWerte.runden} <T>von</T>{' '}
                        {spielerWerte.rundenGesamt} <T>Runden ausgewertet</T>
                      </span>
                    ) : (
                      <>{spielerWerte.runden} <T>Runden</T></>
                    )}
                  </span>
                )}
              </div>
            </header>

            {spielerFehlt && !spielerWerte && (
              <p className="p-8 text-center text-sm text-slate-500">
                <T>Die Zahlen sind gerade nicht erreichbar. Es wird gleich noch einmal versucht.</T>
              </p>
            )}

            {spielerLaedt && !spielerWerte && !spielerFehlt && (
              <div className="space-y-1 p-4">
                {[...Array(8)].map((unbenutzt, i) =>
                  <div key={i} className="h-8 animate-pulse rounded bg-zinc-900/60" />)}
              </div>
            )}

            {spielerWerte && !spielerWerte.vorhanden && (
              <div className="p-8 text-center text-sm leading-relaxed text-slate-500">
                {(() => {
                  const ende = fenster?.end ?? fenster?.begin ?? null;
                  const abgelaufen = typeof ende === 'number' && Date.now() - ende > 31 * 86_400_000;
                  if (abgelaufen) {
                    return <p><T>Werte je Spieler kommen aus den Server-Replays. Epic löscht sie nach 31 Tagen - für diesen Cup wurden sie nicht mehr gelesen.</T></p>;
                  }
                  const st = spielerWerte.stand;
                  const zeitVon = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString(ort, { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : null);
                  /*
                   * Nichts mehr offen (1.12.2026): "werden gerade ausgewertet: 3.069 / 3.069" mit voller Leiste war irrefuehrend - der Betreiber: "was
                   * heisst das??". Ist alles gelesen, wird nur noch die Tabelle gebaut; dauert das zu lange, steht das ehrlich da (der Server hat ihren Bau
                   * dann neu angestossen, app/api/cup-spieler). Gab Epic fuer kein Spiel ein Replay her, gibt es keine Werte je Spieler - auch das steht so da.
                   */
                  if (st && st.offen === 0 && st.ausgewertet > 0) {
                    const tb = spielerWerte.tabelle;
                    return (
                      <>
                        <p className="flex items-center justify-center gap-2 text-slate-300">
                          <span className={`h-2 w-2 animate-pulse rounded-full ${tb?.zuLange ? 'bg-amber-400' : 'bg-emerald-400'}`} />
                          <span><T>Alle</T> <b className="tabular-nums text-slate-100">{st.ausgewertet.toLocaleString(ort)}</b> <T>Spiele mit Replay sind ausgewertet - die Spielertabelle wird gebaut …</T></span>
                        </p>
                        {tb?.seit && (
                          <p className="mt-2 text-[12px]"><T>Letzter Schritt der Auswertung:</T> {zeitVon(tb.seit)}</p>
                        )}
                        {tb?.zuLange ? (
                          <p className="mt-2 text-[12px] text-amber-400">
                            <T>Das dauert länger als üblich. Der Bau der Tabelle wurde neu angestoßen</T>{tb.angestossen ? ` (${zeitVon(tb.angestossen)})` : ''}<T>; die Seite aktualisiert sich selbst.</T>
                          </p>
                        ) : (
                          <p className="mt-2 text-[12px]"><T>Das dauert meist nur wenige Minuten; die Seite aktualisiert sich selbst.</T></p>
                        )}
                      </>
                    );
                  }
                  if (st && st.offen === 0 && st.ausgewertet === 0) {
                    return (
                      <p className="text-slate-300">
                        <T>Für die</T> {st.gesamt.toLocaleString(ort)} <T>Spiele dieses Spieltags hat Epic keine Server-Replays geliefert - Werte je Spieler gibt es hier deshalb nicht. Die Werte je Team stehen unter Team Stats.</T>
                      </p>
                    );
                  }
                  return (
                    <>
                      <p className="flex items-center justify-center gap-2 text-slate-300">
                        <span className="h-2 w-2 animate-pulse rounded-full bg-sky-400" />
                        {st
                          ? <span><T>Die Replays dieses Spieltags werden gerade ausgewertet:</T> <b className="tabular-nums text-slate-100">{st.ausgewertet.toLocaleString(ort)} / {st.gesamt.toLocaleString(ort)}</b> <T>Spiele</T></span>
                          : <span><T>Die Auswertung der Replays dieses Spieltags ist angefordert.</T></span>}
                      </p>
                      {st && st.gesamt > 0 && (
                        <div className="mx-auto mt-3 h-1.5 max-w-sm overflow-hidden rounded-full bg-zinc-800">
                          <div className="h-full rounded-full bg-sky-500" style={{ width: `${Math.min(100, (st.ausgewertet / st.gesamt) * 100)}%` }} />
                        </div>
                      )}
                      <p className="mt-3 text-[12px]">
                        <T>Werte je Spieler stehen nur in den Replays - Epic zählt nur je Team (siehe Team Stats). Dieser Spieltag wird mit Vorrang gelesen; die Seite aktualisiert sich selbst.</T>
                      </p>
                    </>
                  );
                })()}
                {/*
                  * Wann der Sammler zuletzt lief.
                  *
                  * Ohne das riet die Seite zum Warten, auch wenn gar nichts
                  * mehr kam - der Sammler war stehengeblieben, und niemand
                  * konnte es sehen. Die Match-Ids stehen ja im Reiter
                  * daneben, das Replay dazu ist trotzdem nicht geholt.
                  * Nicht mehr, wenn nichts mehr offen ist (1.12.2026) - "stehen meist am Tag danach bereit" passte dann nicht.
                  */}
                {spielerWerte.stand?.offen === 0 ? null : spielerWerte.lauf ? (
                  <p className={`mt-2 text-[11px] ${spielerWerte.lauf.ok
                    ? 'text-slate-600' : 'text-amber-500'}`}>
                    <T>Der Replay-Sammler lief zuletzt</T>{' '}
                    {spielerWerte.lauf.zeitpunkt
                      ? new Date(spielerWerte.lauf.zeitpunkt).toLocaleString(ort)
                      : '—'}
                    {spielerWerte.lauf.ok === false && spielerWerte.lauf.fehler
                      ? ` — ${spielerWerte.lauf.fehler}` : ''}
                  </p>
                ) : (
                  <p className="mt-2 text-[11px] text-slate-600">
                    <T>Die Replays werden planmäßig eingesammelt und stehen
                    meist am Tag danach bereit.</T>
                  </p>
                )}
              </div>
            )}

            {spielerWerte?.vorhanden && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-zinc-800 text-[11px] uppercase
                                   tracking-wider text-slate-500">
                      <th className="px-4 py-2 text-right font-medium">#</th>
                      <th className="px-3 py-2 text-left font-medium"><T>Spieler</T></th>
                      <th className="px-3 py-2 text-right font-medium"><T>Elims</T></th>
                      <th className="px-3 py-2 text-right font-medium"><T>Knocks</T></th>
                      <th className="px-3 py-2 text-right font-medium"><T>Tode</T></th>
                      <th className="px-3 py-2 text-right font-medium"><T>Ø je Runde</T></th>
                      <th className="px-4 py-2 text-right font-medium"><T>Runden</T></th>
                    </tr>
                  </thead>
                  <tbody>
                    {(spielerTreffer ?? spielerWerte.spieler)
                      .filter((sp) => {
                        const q = spielerSuche.trim().toLowerCase();
                        if (!q || spielerTreffer) return true;
                        return sp.name.toLowerCase().includes(q)
                          || sp.partner.some((x) => x.toLowerCase().includes(q));
                      })
                      .map((sp0, i) => {
                        const aus = teamAusListe.get(sp0.epicId);
                        // Steht das Team in der geladenen Bestenliste, gilt deren Platz (Epic): der Platz aus den Replays
                        // rechnet nur mit den gesammelten Spielen und lag bei Duo-Cups ab Platz 18 um eins daneben.
                        const sp = aus
                          ? { ...sp0, platz: aus.platz, partner: sp0.platz === null ? aus.partner : sp0.partner }
                          : sp0;
                        return (
                        <tr key={sp.epicId}
                          className="border-b border-zinc-900/70 last:border-0">
                          <td className="px-4 py-1.5 text-right tabular-nums
                                         text-slate-500">{sp.rang ?? i + 1}</td>
                          <td className="px-3 py-1.5">
                            <span className="flex items-center gap-2">
                              {sp.land && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={`/flags/${sp.land.toLowerCase()}.png`} alt=""
                                  className="h-3.5 w-5 rounded-[2px] object-cover" />
                              )}
                              <span className="text-slate-200">{sp.name}</span>
                              {sp.partner.length > 0 && (
                                <span className="text-[11px] text-slate-600">
                                  <T>mit</T> {sp.partner.join(', ')}
                                  {sp.platz ? ` · #${sp.platz}` : ''}
                                </span>
                              )}
                            </span>
                          </td>
                          <td className="px-3 py-1.5 text-right tabular-nums
                                         font-semibold text-slate-100">{sp.kills}</td>
                          <td className="px-3 py-1.5 text-right tabular-nums
                                         text-slate-400">{sp.knocks}</td>
                          <td className="px-3 py-1.5 text-right tabular-nums
                                         text-slate-500">{sp.tode}</td>
                          <td className="px-3 py-1.5 text-right tabular-nums
                                         text-slate-400">
                            {sp.spiele ? dezText(sp.kills / sp.spiele, ort) : '—'}
                          </td>
                          <td className="px-4 py-1.5 text-right tabular-nums
                                         text-slate-500">{sp.spiele}</td>
                        </tr>
                        );
                      })}
                  </tbody>
                </table>
                <p className="border-t border-zinc-900 px-4 py-2 text-[11px]
                              text-slate-600">
                  <T>Aus den Replays dieses Spieltags gezählt, je Spieler. Ein Knock
                  ist das Umhauen, eine Elim das endgültige Ausschalten — beides
                  zusammen zu zählen ergäbe fast doppelt so viele Elims, wie das
                  Turnier kennt.</T>
                </p>
              </div>
            )}
          </section>
        )}

        {/*
          * Wer aus diesem Cup gerade sendet.
          *
          * Nur hinterlegte Kanaele, nur echte Live-Zustaende von Twitch.
          * Wer keinen Kanal gepflegt hat, fehlt - und die Zeile darunter
          * sagt, wie viele das sind, damit die Luecke nicht wie ein Fehler
          * aussieht.
          */}
        {reiter === 'streams' && (
          <section className="rounded-xl border border-zinc-800 bg-zinc-950/60">
            <header className="flex flex-wrap items-center justify-between gap-3
                               border-b border-zinc-800 px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-100">Streams</h2>
              <span className="text-xs text-slate-500">
                {mitTwitch.length} <T>hinterlegte Kanäle</T>
              </span>
            </header>

            {!mitTwitch.length ? (
              <p className="p-8 text-center text-sm leading-relaxed text-slate-500">
                <T>Zu keinem Spieler dieses Spieltags ist ein Twitch-Kanal
                hinterlegt. Klapp im Leaderboard ein Team auf und klick doppelt
                auf die Flaggen — dort schlägt Twitch passende Kanäle vor.
                Geraten wird keiner: „Sky“ gibt es auf Twitch hundertmal.</T>
              </p>
            ) : (
              <div className="p-3">
                {liveLaedt && !live && <LadeSchirm />}

                {live && (() => {
                  const sendet = mitTwitch.filter((x) =>
                    live[x.kanal.toLowerCase()]?.isLive);
                  // Unbekannt (Twitch nicht erreichbar) ist nicht "sendet niemand".
                  const ausfall = mitTwitch.some((x) => live[x.kanal.toLowerCase()]?.unbekannt);
                  const hinweis = ausfall && (
                    <p role="status" className="p-4 text-center text-sm text-slate-500">
                      {t('{bereich} ist gerade nicht erreichbar.').replace('{bereich}', t('Live-Status'))}
                    </p>
                  );
                  if (!sendet.length) {
                    return hinweis || (
                      <p className="p-4 text-center text-sm text-slate-500">
                        <T>Gerade sendet niemand von ihnen.</T>
                      </p>
                    );
                  }
                  return (
                    <>
                    {hinweis}
                    <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {sendet
                        .sort((a, b) =>
                          (live[b.kanal.toLowerCase()]?.viewers ?? 0)
                          - (live[a.kanal.toLowerCase()]?.viewers ?? 0))
                        .map((x) => (
                          <li key={x.kanal} className="relative">
                            {/*
                              * Das Plus.
                              *
                              * Es legt den Stream in einen Ordner der
                              * Multiview - deshalb sitzt es auf der Kachel
                              * und nicht daneben: der Griff und das Ziel
                              * gehoeren zusammen.
                              */}
                            <button type="button"
                              onClick={() => { setOrdnerStand('');
                                setOrdnerFuer(ordnerFuer === x.kanal ? null : x.kanal); }}
                              title={uebsOrdner}
                              className="absolute right-2 top-2 z-10 grid h-6 w-6
                                         place-items-center rounded-full border
                                         border-zinc-700 bg-zinc-950 text-sm
                                         text-slate-400 transition
                                         hover:border-purple-500 hover:text-purple-300">
                              +
                            </button>

                            {ordnerFuer === x.kanal && (
                              <div className="absolute right-2 top-9 z-20 w-56 overflow-hidden
                                              rounded-lg border border-zinc-700 bg-zinc-950
                                              shadow-lg shadow-black/60">
                                <p className="border-b border-zinc-800 px-3 py-1.5
                                              text-[10px] uppercase tracking-wider
                                              text-slate-500">
                                  <T>In welchen Ordner?</T>
                                </p>
                                <ul className="max-h-40 overflow-y-auto">
                                  {(ordner ?? []).map((o) => (
                                    <li key={o.id}>
                                      <button type="button"
                                        onClick={() => void inOrdner(x.kanal, o.id)}
                                        className="flex w-full items-center justify-between
                                                   gap-2 px-3 py-1.5 text-left text-xs
                                                   text-slate-300 transition
                                                   hover:bg-zinc-900">
                                        <span className="truncate">{o.name}</span>
                                        <span className="shrink-0 text-[10px] text-slate-600">
                                          {o.streamers.length}
                                        </span>
                                      </button>
                                    </li>
                                  ))}
                                </ul>
                                <div className="flex items-center gap-1 border-t
                                                border-zinc-800 p-2">
                                  <input value={neuerOrdner}
                                    onChange={(ev) => setNeuerOrdner(ev.target.value)}
                                    onKeyDown={(ev) => { if (ev.key === 'Enter') {
                                      void inOrdner(x.kanal, 'neu', neuerOrdner); } }}
                                    placeholder={t('Neuer Ordner …')}
                                    className="min-w-0 flex-1 rounded border border-zinc-800
                                               bg-zinc-900 px-2 py-1 text-[11px]
                                               text-slate-100 outline-none
                                               focus:border-purple-600" />
                                  <button type="button"
                                    disabled={!neuerOrdner.trim()}
                                    onClick={() => void inOrdner(x.kanal, 'neu', neuerOrdner)}
                                    className="rounded border border-zinc-700 px-2 py-1
                                               text-[11px] text-slate-300 transition
                                               hover:border-purple-500
                                               disabled:opacity-40">
                                    +
                                  </button>
                                </div>
                              </div>
                            )}

                            {/*
                              * Auf die eigene Streamerseite, nicht nach
                              * Twitch hinaus. Dort laeuft der Stream im
                              * Werkzeug, mit Chat und den Ordnern daneben.
                              */}
                            <a href={`/streams?kanal=${encodeURIComponent(x.kanal)}`}
                              className="flex items-center gap-3 rounded-lg border
                                         border-zinc-800 bg-zinc-950/60 px-3 py-2.5
                                         transition hover:border-purple-600">
                              <span aria-hidden
                                className="h-2 w-2 shrink-0 animate-pulse rounded-full
                                           bg-rose-500" />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm text-slate-100">
                                  {x.name}
                                </span>
                                <span className="block truncate text-[11px] text-slate-500">
                                  twitch.tv/{x.kanal}
                                </span>
                              </span>
                              <span className="shrink-0 text-right">
                                <span className="block text-[11px] text-slate-400">
                                  #{x.rang}
                                </span>
                                {/* Die Zuschauerzahl kommt nur ueber Twitchs
                                    Schnittstelle. Faellt die aus, wird der
                                    Live-Zustand von der oeffentlichen Seite
                                    gelesen - dort steht keine Zahl, und dann
                                    steht hier auch keine statt einer Null. */}
                                {(live[x.kanal.toLowerCase()]?.viewers ?? 0) > 0 && (
                                  <span className="block text-[11px] text-slate-600">
                                    {(live[x.kanal.toLowerCase()]?.viewers ?? 0)
                                      .toLocaleString(ort)}{' '}
                                    <T>Zuschauer</T>
                                  </span>
                                )}
                              </span>
                            </a>
                          </li>
                        ))}
                    </ul>
                    </>
                  );
                })()}

                {ordnerStand && (
                  <p className="mt-3 text-[11px] text-emerald-400">{ordnerStand}</p>
                )}

                <p className="mt-3 text-[11px] leading-relaxed text-slate-600">
                  <T>Das Plus legt einen Stream in einen Ordner der Multiview —
                  dieselben Ordner wie auf der Startseite. Beim nächsten Aufruf
                  der Multiview liegen sie dort nebeneinander.</T>
                </p>

                <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                  <T>Gezeigt werden nur Spieler, zu denen ein Twitch-Kanal
                  hinterlegt ist. Weitere trägst du nach, indem du im
                  Leaderboard ein Team aufklappst und doppelt auf die Flaggen
                  klickst.</T>
                </p>
              </div>
            )}
          </section>
        )}

        {/* ------------------------------------------------- Archiv */}
        {reiter === 'archiv' && cup && (() => {
          const fenster = Object.values(cup.regionen).flat();
          const beginne = fenster.map((f) => f.begin).filter(Boolean);
          const enden = fenster.map((f) => f.end ?? f.begin).filter(Boolean);
          const tag = (ms: number) => new Date(ms).toISOString().slice(0, 10);
          return (
            <CupArchiv cupId={cup.id} cupName={cup.titel} istAdmin={istAdmin}
              von={beginne.length ? tag(Math.min(...beginne)) : undefined}
              bis={enden.length ? tag(Math.max(...enden)) : undefined}
              aufAnzahl={setArchivAnzahl} />
          );
        })()}

        {reiter === 'teams' && !statistik.length && (
          <p className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-8
                        text-center text-sm text-slate-500">
            {statistikFehlt
              ? <T>Die Zahlen sind gerade nicht erreichbar. Es wird gleich noch einmal versucht.</T>
              : <T>Zu diesem Spieltag liegen noch keine Teamwerte vor.</T>}
          </p>
        )}

        {/* Turnierstatistik - nur unter einem Finale */}
        {reiter === 'teams' && statistik.length > 0 && !offeneListe && (
          <section>
            <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="text-sm font-semibold text-slate-100">
                {soloCup ? <T>Spieler-Stats</T> : <T>Turnierstatistik</T>}
              </h2>
              {/*
                * Hier stand ein roter Balken "Stand nach Runde 3".
                *
                * Der Betreiber hat ihn abgeraeumt: dass ein laufender Cup
                * noch nicht fertig ist, weiss ohnehin jeder, der ihn
                * anschaut - und die Rundenzahl war bei einem Open-Cup, in
                * dem jede Lobby anders weit ist, ohnehin nur die des
                * Spitzenreiters.
                */}
              <span className="text-[11px] text-slate-500">
                <T>Werte je</T> {soloCup ? t('Spieler (Einzahl)') : (({ 2: 'Duo', 3: 'Trio', 4: 'Squad' } as Record<number, string>)[teamGroesse ?? 2] ?? 'Duo')}<T>, direkt von Epic — nur was dieses Turnier mitschickt</T>
              </span>
            </div>
            {statistikStand && Number.isFinite(Date.parse(statistikStand)) && (
              <div className="mb-3"><AktualisierungsStand stand={statistikStand} art={statistikNachlauf ? 'laeuft' : 'fertig'} /></div>
            )}
            {ueberblick && <EventUebersicht u={ueberblick} ort={ort} />}
            {/* Die Spitze jeder Kennzahl auf einen Blick, wie Osirion unter den Event Stats (Betreiber, 9.11.2026: "wo ist das, was rot umkreist ist"). */}
            {statistik.filter((b) => !b.mehr && b.plaetze.length).length > 0 && (
              <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5" onMouseLeave={() => setStatMarkiert(null)}>
                {statistik.filter((b) => !b.mehr && b.plaetze.length).slice(0, 10).map((b) => {
                  const pl = b.plaetze[0];
                  return (
                    // Dieselben Kacheln wie die Uebersicht darueber (Betreiber, 9.11.2026: "gleich wie die oberen"), Titel in jedem Wort gross wie bei Osirion.
                    <div key={b.schluessel}
                      onMouseEnter={() => setStatMarkiert(pl.rank)}
                      className={`flex min-w-0 flex-col items-center rounded-md border px-3 py-2.5 text-center transition ${statMarkiert === pl.rank
                        ? 'border-sky-500/60 bg-sky-500/10' : 'border-zinc-800 bg-zinc-900/50'}`}>
                      <span className="max-w-full truncate text-[11px] text-slate-400">Top {b.titel.replace(/(^|\s)(\S)/g, (_m, a: string, c: string) => a + c.toUpperCase())}</span>
                      <span className="mt-1 flex max-w-full items-center gap-1.5 truncate text-sm font-extrabold text-slate-100">
                        <TeamFlagge groesse={14} laender={pl.spieler.map((n, k) => landVon({ name: n, id: pl.ids?.[k] }))} />
                        <span className="truncate">{pl.spieler.map((n, k) => namenVon({ name: n, id: pl.ids?.[k] ?? '' })).join(' + ')}</span>
                      </span>
                      <span className="mt-0.5 text-[12px] tabular-nums text-slate-400">
                        w/ <span className="font-semibold text-slate-200">{b.zeit ? stdMin(pl.wert) : pl.wert.toLocaleString(ort, { minimumFractionDigits: b.nachkomma ?? 0, maximumFractionDigits: b.nachkomma ?? 0 })}{b.einheit && !b.zeit ? ` ${b.einheit}` : ''}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            {/* Derselbe Aufbau wie die Player Stats (Betreiber, 29.10.2026: "die Team-Stats sollen auch so aussehen ... einfach fuer die Teams angepasst"). */}
            {/* Trios und Squads (Betreiber, 9.11.2026): nur Top 5, dafuer breitere Kacheln, damit alle vier Namen lesbar sind - ungekuerzt, notfalls umbrochen. */}
            {(() => { const grossTeams = statistik.some((b) => b.plaetze.some((pl) => pl.spieler.length >= 3)); return (
            <div className={`grid gap-4 sm:grid-cols-2 ${grossTeams ? 'xl:grid-cols-3' : 'lg:grid-cols-3 xl:grid-cols-5'}`} onMouseLeave={() => setStatMarkiert(null)}>
              {statistik.filter((b) => mehrKacheln || !b.mehr).map((b) => ({ ...b, plaetze: grossTeams ? b.plaetze.slice(0, 5) : b.plaetze })).map((b) => (
                <div key={b.schluessel}
                  className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950">
                  <div className="flex items-center gap-2 px-4 pb-3 pt-4">
                    <img src="/logos/CompHub-Logo.png" alt="" className="h-7 w-7 shrink-0 rounded-full border border-zinc-700 bg-zinc-900 object-cover p-0.5" />
                    {/* Ausgeschrieben, nie abgeschnitten (Betreiber, 8.11.2026: "MOST VICTORY ROYA..." darf nicht sein). */}
                    <h3 className="min-w-0 flex-1 text-balance text-center text-[14px] font-extrabold uppercase leading-tight tracking-wide text-slate-50">{b.titel}</h3>
                    {/* Die Kachel zeigt fuenf. Dahinter steht das ganze Feld - dieselbe Sortierung, nur ungekuerzt. */}
                    <button type="button" onClick={() => listeOeffnen(b)} disabled={b.alle.length <= b.plaetze.length}
                      title={`${t('Alle anzeigen')} (${b.alle.length})`}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-zinc-700 text-slate-300
                                 transition hover:border-sky-500 hover:text-sky-400 disabled:opacity-30">
                      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                        <path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" />
                      </svg>
                    </button>
                  </div>
                  <div className="px-3">
                    <div className="flex items-center gap-2.5 rounded-xl border border-zinc-800 bg-zinc-900/80 px-3 py-2 text-[12px] font-semibold text-slate-300">
                      <span className="w-5 shrink-0 text-center">#</span>
                      <span className="flex-1">{soloCup ? <T>Spielername</T> : <T>Team</T>}</span>
                      <span className="shrink-0"><T>Kennwert</T></span>
                    </div>
                  </div>
                  <ol className="px-3 pb-3">
                    {b.plaetze.map((pl, i) => (
                      <li key={`${b.schluessel}-${pl.rank}-${i}`}
                        onMouseEnter={() => setStatMarkiert(pl.rank)}
                        className={`mt-0.5 flex items-center gap-2.5 rounded-lg px-3 py-2 transition ${statMarkiert === pl.rank ? 'bg-sky-500/10 ring-1 ring-inset ring-sky-500/60' : ''}`}>
                        <span className={`w-5 shrink-0 text-center text-[13px] tabular-nums ${(pl.statPlatz ?? i + 1) === 1 ? 'font-bold text-sky-400' : 'text-slate-400'}`}>
                          {pl.statPlatz ?? i + 1}
                        </span>
                        <TeamFlagge groesse={20}
                          laender={pl.spieler.map((n, k) =>
                            landVon({ name: n, id: pl.ids?.[k] }))} />
                        <span className={`min-w-0 flex-1 text-[12px] text-slate-200 ${pl.spieler.length >= 3 ? 'break-words leading-snug' : 'truncate'}`}>
                          {/* Auch hier der gepflegte Name - sonst stuende in
                              der Turnierstatistik ein anderer als eine Zeile
                              darueber im Leaderboard. */}
                          {pl.spieler
                            .map((n, k) => namenVon({ name: n, id: pl.ids?.[k] ?? '' }))
                            .join('  +  ')}
                        </span>
                        <span className="shrink-0 text-[12px] font-semibold tabular-nums
                                         text-slate-100">
                          {b.zeit ? stdMin(pl.wert) : pl.wert.toLocaleString(ort, {
                            minimumFractionDigits: b.nachkomma ?? 0,
                            maximumFractionDigits: b.nachkomma ?? 0,
                          })}
                          {b.einheit && !b.zeit && <span className="ml-0.5 text-[10px]
                                                        font-normal text-slate-500">
                            {b.einheit}</span>}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
            ); })()}
            {statistik.some((b) => b.mehr) && (
              <button type="button" onClick={() => setMehrKacheln((x) => !x)}
                className="mx-auto mt-4 block rounded-lg border border-zinc-700 bg-zinc-900/70 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:border-zinc-500 hover:text-white">
                {mehrKacheln ? <T>Weniger anzeigen</T> : <T>Mehr anzeigen</T>} {mehrKacheln ? '▲' : '▼'}
              </button>
            )}
          </section>
        )}
        {/* Solo-Cup: die Spielersuche unter den Kacheln, oben steht wie bei Osirion die Uebersicht. */}
        {reiter === 'teams' && lbFenster && soloCup && !detailStart && statistik.length > 0 && !offeneListe && (
          <div className="mt-6">
            <SpielerDetail key="suche" eventId={lbFenster.eventId} windowId={lbFenster.windowId} rueckPfad={`/events/${id}`} solo={soloCup} startSpieler={null} />
          </div>
        )}

        {/* Eine Kennzahl in voller Laenge.
            Als Ueberlagerung statt als aufklappende Kachel: das Feld hat bei
            einem Finale ueber tausend Zeilen, und die haetten die Kachelreihe
            auseinandergerissen. */}
        {offeneListe && (
          <div className="mb-4">
            <button type="button" onClick={() => setOffeneListe(null)}
              className="mb-3 flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-sm font-semibold text-slate-200
                         transition hover:border-sky-500 hover:text-sky-400">
              <span aria-hidden="true">←</span> <T>Zurück zur Übersicht</T>
            </button>
            <div className="flex max-h-[80vh] w-full flex-col overflow-hidden
                            rounded-2xl border border-zinc-800 bg-zinc-950">
              <header className="flex flex-wrap items-center gap-3 border-b border-zinc-800
                                 px-4 py-3">
                {/* Ohne das fuehrende Emoji (Betreiber): in der Vollansicht steht nur der Titel. */}
                <h3 className="text-sm font-semibold text-slate-100">
                  {offeneListe.titel}
                </h3>
                <span className="text-xs text-slate-500">
                  {offeneListe.alle.length.toLocaleString(ort)}
                  {' '}{soloCup ? <T>Spieler</T> : <T>Teams</T>}
                  {listeLaedt ? ' …' : ''}
                </span>

                <input value={listenSuche}
                  onChange={(e) => { setListenSuche(e.target.value); setListenGezeigt(500); }}
                  placeholder={t('Spieler suchen …')}
                  className="w-44 rounded-lg border border-zinc-800 bg-zinc-900/80 px-3
                             py-1 text-xs text-slate-100 outline-none
                             focus:border-sky-500" />

                <div className="ml-auto flex items-center gap-1">
                  {([50, 100, 0] as const).map((n) => (
                    <button key={n} type="button" onClick={() => { setListenTiefe(n); setListenGezeigt(500); }}
                      className={`rounded-md border px-2.5 py-1 text-xs transition ${
                        listenTiefe === n
                          ? 'border-sky-500 bg-sky-500/10 text-sky-400'
                          : 'border-zinc-800 text-slate-400 hover:border-zinc-600'}`}>
                      {n === 0 ? <T>Alle</T> : `Top ${n}`}
                    </button>
                  ))}
                  <button type="button" onClick={() => setOffeneListe(null)}
                    className="ml-1 rounded-md border border-zinc-800 px-2.5 py-1 text-xs
                               text-slate-400 transition hover:border-rose-500/60
                               hover:text-rose-400">
                    ×
                  </button>
                </div>
              </header>

              {/* Epic gibt je Spieltag hoechstens zehntausend Plaetze heraus. */}
              {offeneListe.alle.length >= 10_000 && (
                <p className="border-b border-zinc-800 px-4 py-2 text-[11px] text-slate-500">
                  <T>Epic gibt je Spieltag nur die ersten 10.000 Plätze heraus, gesucht wird in diesen.</T>
                </p>
              )}
              <ol className="divide-y divide-zinc-900 overflow-y-auto"
                onScroll={(e) => {
                  const el = e.currentTarget;
                  if (el.scrollTop + el.clientHeight > el.scrollHeight - 400) setListenGezeigt((n) => n + 500);
                }}>
                {/*
                  * Wird gesucht, gilt die Tiefe nicht.
                  *
                  * Wer einen Namen eintippt, meint das ganze Feld - sonst
                  * faende er ihn nur, wenn er zufaellig unter den ersten
                  * fuenfzig steht.
                  */}
                {/*
                  * Der Platz bleibt der Platz, auch gefiltert.
                  *
                  * Vorher zaehlte die Liste nach dem Filtern neu durch: wer
                  * allein uebrig blieb, stand auf "1". Der Betreiber: "Der
                  * Platz darf sich nicht aendern, nur weil er alleine in der
                  * Liste ist." Gezaehlt wird deshalb vor dem Filtern.
                  */}
                {(() => {
                  const mitPlatz = offeneListe.alle.map((pl, idx) => ({ pl, platz: pl.statPlatz ?? idx + 1 }));
                  const s = listenSuche.trim().toLowerCase();
                  return s
                    ? mitPlatz.filter(({ pl }) => pl.spieler.some((n, k) =>
                      namenVon({ name: n, id: pl.ids?.[k] ?? '' }).toLowerCase().includes(s)
                      || n.toLowerCase().includes(s)))
                    : listenTiefe ? mitPlatz.slice(0, listenTiefe) : mitPlatz;
                })()
                  // Nach und nach zeichnen, nicht zehntausend Zeilen auf einmal.
                  .slice(0, listenGezeigt)
                  .map(({ pl, platz }) => (
                    <li key={`${pl.rank}-${platz}`} className="flex items-center gap-2.5 px-4 py-2">
                      <span className={`w-8 shrink-0 text-right text-xs font-bold tabular-nums ${
                        platz === 1 ? 'text-amber-400' : 'text-slate-600'}`}>
                        {platz}
                      </span>
                      <TeamFlagge groesse={22}
                        laender={pl.spieler.map((n, k) =>
                          landVon({ name: n, id: pl.ids?.[k] }))} />
                      <span className="min-w-0 flex-1 truncate text-[13px] text-slate-200">
                        {pl.spieler
                          .map((n, k) => namenVon({ name: n, id: pl.ids?.[k] ?? '' }))
                          .join('  +  ')}
                      </span>
                      <span className="shrink-0 text-[13px] font-semibold tabular-nums
                                       text-slate-100">
                        {offeneListe.zeit ? stdMin(pl.wert) : pl.wert.toLocaleString(ort, {
                          minimumFractionDigits: offeneListe.nachkomma ?? 0,
                          maximumFractionDigits: offeneListe.nachkomma ?? 0,
                        })}
                        {offeneListe.einheit && !offeneListe.zeit && (
                          <span className="ml-0.5 text-[10px] font-normal text-slate-500">
                            {offeneListe.einheit}
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
              </ol>
            </div>
          </div>
        )}

      </div>
      {/* Flaggen von Hand setzen - nur Flaggen, keine Namen.
          Gespeichert wird zur Epic-Konto-Id im selben Profil, aus dem auch
          die Beitragsseite liest. Die Flagge steht danach überall und
          überlebt das Neuladen. */}
      {flaggenTeam && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4"
          onClick={() => setFlaggenTeam(null)}>
          <div onClick={(ev) => ev.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl border border-zinc-800 bg-zinc-900
                       p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-slate-100">
                <T>Flaggen und Twitch</T>
                <span className="ml-2 text-[11px] font-normal text-slate-500">
                  {flaggenTeam.players.map(namenVon).join('  +  ')}
                </span>
              </h3>
              <button onClick={() => setFlaggenTeam(null)}
                className="text-slate-500 hover:text-slate-200">✕</button>
            </div>

            <input value={flaggenSuche} onChange={(ev) => setFlaggenSuche(ev.target.value)}
              placeholder={t('Kürzel suchen — de, ro, us …')}
              className="mb-3 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2
                         text-sm text-slate-100 outline-none placeholder:text-slate-600
                         focus:border-amber-600" />

            <div className="space-y-4">
              {flaggenTeam.players.map((sp, k) => {
                const gesetzt = (flaggenEntwurf[k] ?? '').toLowerCase();
                const q = flaggenSuche.trim().toLowerCase();
                const liste = q ? flaggen.filter((f) => f.includes(q)) : flaggen;
                return (
                  <div key={sp.id || sp.name}
                    className="rounded-xl border border-zinc-800 p-3">
                    <div className="mb-2 flex items-center gap-2.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={flaggenPfad(gesetzt || undefined)} alt=""
                        className="h-7 w-7 shrink-0 rounded-full object-cover
                                   ring-1 ring-white/20" />
                      <span className="min-w-0 flex-1 truncate text-sm text-slate-100">
                        {sp.name}
                      </span>
                      <input value={flaggenEntwurf[k] ?? ''} maxLength={2}
                        onChange={(ev) => setFlaggenEntwurf((a) => a.map((v, i) =>
                          (i === k ? ev.target.value.toUpperCase() : v)))}
                        placeholder="—"
                        className="w-14 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1
                                   text-center text-sm uppercase text-slate-100 outline-none
                                   focus:border-amber-600" />
                      {gesetzt && (
                        <button onClick={() => setFlaggenEntwurf((a) =>
                          a.map((v, i) => (i === k ? '' : v)))}
                          className="text-[11px] text-slate-500 hover:text-rose-400">
                          <T>leeren</T>
                        </button>
                      )}
                    </div>
                    {/*
                      * Der Twitch-Kanal.
                      *
                      * Steht hier, weil dieses Fenster ohnehin das ist, in
                      * dem der Betreiber einen Spieler pflegt. Der Knopf
                      * daneben fragt Twitchs eigene Kanalsuche - damit ist
                      * der richtige Kanal in zwei Klicks eingetragen, statt
                      * ihn abzutippen.
                      */}
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <span className="text-[11px] text-slate-500">twitch.tv/</span>
                      <input value={twitchEntwurf[k] ?? ''}
                        onChange={(ev) => setTwitchEntwurf((a) => a.map((v, i) =>
                          (i === k ? ev.target.value : v)))}
                        placeholder="—"
                        className="w-40 rounded-lg border border-zinc-800 bg-zinc-950
                                   px-2 py-1 text-sm text-slate-100 outline-none
                                   focus:border-purple-600" />
                      <button type="button"
                        onClick={() => void twitchSuchen(k, sp.name)}
                        className="rounded-lg border border-zinc-700 px-2 py-1
                                   text-[11px] text-slate-400 transition
                                   hover:border-purple-500 hover:text-purple-300">
                        <T>Kanal suchen</T>
                      </button>
                      {(twitchEntwurf[k] ?? '') && (
                        <button onClick={() => setTwitchEntwurf((a) =>
                          a.map((v, i) => (i === k ? '' : v)))}
                          className="text-[11px] text-slate-500 hover:text-rose-400">
                          <T>leeren</T>
                        </button>
                      )}
                    </div>
                    {twitchHinweis && !(twitchVorschlag[k] ?? []).length && (
                      <p className="mb-2 text-[11px] text-amber-500">{twitchHinweis}</p>
                    )}
                    {(twitchVorschlag[k] ?? []).length > 0 && (
                      <div className="mb-2 flex flex-wrap gap-1.5">
                        {(twitchVorschlag[k] ?? []).map((v) => (
                          <button key={v.login} type="button"
                            onClick={() => setTwitchEntwurf((a) => a.map((w, i) =>
                              (i === k ? v.login : w)))}
                            title={v.spiel || undefined}
                            className="flex items-center gap-1.5 rounded-lg border
                                       border-zinc-800 px-2 py-1 text-[11px]
                                       text-slate-300 transition
                                       hover:border-purple-500">
                            {v.bild && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={v.bild} alt=""
                                className="h-5 w-5 rounded-full object-cover" />
                            )}
                            <span>{v.name}</span>
                            {v.live && (
                              <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                            )}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto">
                      {liste.map((f) => (
                        <button key={f} title={f.toUpperCase()}
                          onClick={() => setFlaggenEntwurf((a) => a.map((v, i) =>
                            (i === k ? f.toUpperCase() : v)))}
                          className={`rounded-full p-0.5 transition ${gesetzt === f
                            ? 'ring-2 ring-amber-400'
                            : 'ring-1 ring-zinc-800 hover:ring-sky-500'}`}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={`/flags/${f}.png`} alt={f}
                            className="h-6 w-6 rounded-full object-cover" />
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-[11px] leading-snug text-slate-600">
                <T>Angeboten wird nur, was als Datei vorliegt —</T> {flaggen.length} <T>Flaggen. Leer heißt: Herkunft nicht bekannt, dann steht dort der Globus.</T>
              </p>
              <div className="flex shrink-0 items-center gap-2">
                {flaggenStand && (
                  <span className="text-[11px] text-slate-500">{flaggenStand}</span>
                )}
                <button onClick={() => setFlaggenTeam(null)}
                  className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs
                             text-slate-300 hover:border-zinc-500">
                  <T>Abbrechen</T>
                </button>
                <button onClick={flaggenSichern}
                  className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium
                             text-white transition hover:bg-amber-500">
                  <T>Speichern</T>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {verlaufTeam && (
        <MatchHistoryFenster team={verlaufTeam} name={verlaufTeam.players.map(namenVon).join(' + ')}
          spiele={verlaufTeam.matchesWeg ? (nachMatches[verlaufTeam.rank] ?? []) : verlaufTeam.matches}
          laedt={!!verlaufTeam.matchesWeg && !nachMatches[verlaufTeam.rank]} zu={verlaufZu} />
      )}
      {vergleichTeam && (
        <VergleichFenster team={vergleichTeam} alle={tabelle} nameVon={teamName} suchText={teamSuche} bildVon={teamBild} spieleVon={spieleVon} zu={vergleichZu}
          quelle={lbFenster ? `/api/cup-spieler?window=${encodeURIComponent(lbFenster.windowId)}&event=${encodeURIComponent(lbFenster.eventId)}` : null} />
      )}
    </main>
  );
}

