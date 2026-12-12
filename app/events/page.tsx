'use client';

// Turnier-Uebersicht im Aufbau von Fortnite Tracker.
//
// Der Betreiber (24.9.2026): "Der Events-Tab soll optisch neu - wie bei
// Fortnite Tracker. Vor allem die Filterung: ... Katalog, Kalender ...
// Filter druecken oder einfach einen Button fuer Hide Ranked Cups ... Wenn
// ich auf Filter druecke, oeffnet sich unten dran eine Art Ding: filtern nach
// Name, Type, Status, Platform ... normalerweise sind immer alle Cups
// angezeigt, ausser die Ranked Cups und die vergangenen ... Hintergrund so wie
// bei Scrims mit Punkten und dahinter der Cup, der gerade live ist oder als
// naechstes kommt."
//
// Also:
//   - oben ein Kopf mit dem Bild des laufenden oder naechsten Cups, darueber
//     das Punkteraster der Scrims-Seite, rechts die Region, darunter vier
//     hervorgehobene Cups;
//   - zwei Reiter: Katalog und Kalender. "Leaderboard" wollte er nicht, und
//     "News" gibt es nicht: Epics Wettkampf-Blog steht hinter einer
//     Bot-Sperre, und seine offene Inhaltsschnittstelle fuehrt keine
//     Wettkampfmeldungen - erfinden kommt nicht in Frage;
//   - im Katalog "Filter" (klappt Suche, Typ, Status, Plattform auf) und
//     "Ranked Cups ausblenden", von Anfang an an; die Cups in Abschnitten
//     Live, Demnaechst und - auf Wunsch - Beendet.
//
// Ein Klick auf eine Kachel fuehrt wie bisher zur Cup-Seite; bei mehreren
// Regionen klappt erst die Auswahl der Region auf.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

import T from '@/app/components/T';
import { regionFarbe } from '@/lib/regionFarbe';
import { stufeKurz } from '@/lib/cupTitel';
import { useSprache } from '@/app/components/SprachProvider';
import { rundenName } from '@/lib/rundenName';
import LadeSchirm from '@/app/components/LadeSchirm';
import type { Sprache } from '@/app/lib/sprache';

interface Fenster {
  status: 'live' | 'kommt' | 'vorbei';
  begin: number;
  /** Fehlt bei nachgetragenen Turnieren. */
  end?: number;
  eventId: string; windowId: string; region: string;
  istFinale: boolean; matchCap?: number;
}
interface Cup {
  id: string; titel: string; untertitel?: string;
  bild?: string; farbe?: string; kapitel?: string; art: string; global: boolean;
  regionen: Record<string, Fenster[]>;
  naechsterStart: number | null;
  letzterStart: number | null;
  live: boolean; vorbei: boolean;
  /** Bei einer Ausgabe einer Reihe: die Kennung der ganzen Reihe (zum Oeffnen) und die Nummer der Ausgabe. */
  basisId?: string; ausgabe?: number;
  /** Eine einzelne beendete Stufe eines Cups (siehe stufenVon) - die Kachel oeffnet genau diesen Spieltag. */
  stufe?: boolean;
}

/* ================================================================ Einteilung */

/*
 * Jede Ausgabe einer Reihe ist ein eigener Cup.
 *
 * Epic fuehrt die FNCS Division 1 einer Season als einen Cup mit allen Wochen darin - die Kachel stand auf "Live", solange irgendeine Woche lief, und der
 * Cup der naechsten Woche war nirgends zu sehen. Der Betreiber (19.10.2026): jede Ausgabe soll als eigener Cup erscheinen, auch wenn die laufende noch live
 * ist. Die Nummer steht in Epics Kennung ("Event3" fuer die offene Runde, "Week3Final" fuer das Finale: beides Ausgabe 3). Eine Reihe wird nur geteilt,
 * wenn sie mindestens zwei Nummern hat; Fenster ohne Nummer gehen an die zeitlich naechste Ausgabe.
 */
function ausgabeVon(windowId: string): { nr: number; art: 'Week' | 'Event' } | null {
  const w = /Week(\d+)/i.exec(windowId ?? '');
  if (w) return { nr: Number(w[1]), art: 'Week' };
  const e = /Event(\d+)/i.exec(windowId ?? '');
  if (e) return { nr: Number(e[1]), art: 'Event' };
  return null;
}

function nachAusgaben(cups: Cup[]): Cup[] {
  const raus: Cup[] = [];
  const jetzt = Date.now();
  for (const c of cups) {
    if (c.global) { raus.push(c); continue; }
    const alle = Object.values(c.regionen).flat();
    const nummern = [...new Set(alle.map((f) => ausgabeVon(f.windowId)?.nr).filter((n): n is number => n !== undefined))];
    if (nummern.length < 2) { raus.push(c); continue; }

    // Wann jede Ausgabe ungefaehr stattfindet - fuer Fenster ohne Nummer.
    const mitte = new Map<number, number>();
    for (const n of nummern) {
      const zeiten = alle.filter((f) => ausgabeVon(f.windowId)?.nr === n).map((f) => f.begin);
      mitte.set(n, zeiten.reduce((a, b) => a + b, 0) / zeiten.length);
    }
    const art = new Map<number, 'Week' | 'Event'>();
    for (const f of alle) {
      const a = ausgabeVon(f.windowId);
      if (a && (a.art === 'Week' || !art.has(a.nr))) art.set(a.nr, a.art);
    }
    const zuNr = (f: Fenster): number => ausgabeVon(f.windowId)?.nr
      ?? nummern.reduce((best, n) => (Math.abs((mitte.get(n) ?? 0) - f.begin) < Math.abs((mitte.get(best) ?? 0) - f.begin) ? n : best), nummern[0]);

    for (const n of nummern.sort((a, b) => b - a)) {
      const regionen: Record<string, Fenster[]> = {};
      for (const [r, liste] of Object.entries(c.regionen)) {
        const teil = liste.filter((f) => zuNr(f) === n);
        if (teil.length) regionen[r] = teil;
      }
      const fenster = Object.values(regionen).flat();
      const kommend = fenster.filter((f) => f.begin > jetzt).map((f) => f.begin);
      const gewesen = fenster.filter((f) => f.begin && f.begin <= jetzt).map((f) => f.begin);
      raus.push({
        ...c,
        id: `${c.id}~${n}`, basisId: c.id, ausgabe: n,
        titel: `${c.titel} · ${art.get(n) ?? 'Event'} ${n}`,
        regionen,
        naechsterStart: kommend.length ? Math.min(...kommend) : null,
        letzterStart: gewesen.length ? Math.max(...gewesen) : null,
        live: fenster.some((f) => f.status === 'live'),
        vorbei: fenster.every((f) => f.status === 'vorbei'),
      });
    }
  }
  return raus;
}

/**
 * Die Zeile unter dem Cupnamen: Epics Untertitel, sonst der Zeitraum.
 */
function unterzeile(c: Cup, sprache: Sprache, t: (s: string) => string): string {
  const fenster = Object.values(c.regionen).flat();
  const teile: string[] = [];
  if (c.untertitel) teile.push(c.untertitel);
  const termine = fenster.map((f) => f.begin).filter(Boolean).sort((a, b) => a - b);
  if (termine.length) {
    const tag = (ms: number) => new Date(ms)
      .toLocaleDateString(sprache === 'en' ? 'en-GB' : 'de-DE', { day: '2-digit', month: '2-digit' });
    const von = tag(termine[0]);
    const bis = tag(termine[termine.length - 1]);
    teile.push(von === bis ? von : `${von} – ${bis}`);
  }
  if (!c.untertitel && fenster.some((f) => f.istFinale)) teile.push(t('mit Finale'));
  return teile.join(' · ');
}

/** Verlauf je Cup-Art - fuer Kacheln ohne Bild von Epic. */
const ART_FARBE: Record<string, string> = {
  championship: 'from-amber-700 to-amber-950',
  division: 'from-sky-700 to-sky-950',
  finals: 'from-violet-700 to-violet-950',
  cash: 'from-emerald-700 to-emerald-950',
  reload: 'from-orange-700 to-orange-950',
  victory: 'from-yellow-700 to-yellow-950',
  ranked: 'from-lime-800 to-lime-950',
  mobile: 'from-cyan-800 to-cyan-950',
  skin: 'from-fuchsia-800 to-fuchsia-950',
  sonstige: 'from-zinc-700 to-zinc-900',
};

const REGION_TEXT: Record<string, string> = {
  GLOBAL: 'Alle Regionen', EU: 'Europe', NAC: 'NA Central', NAW: 'NA West',
  BR: 'Brazil', ASIA: 'Asia', ME: 'Middle East', OCE: 'Oceania',
};
const REGIONEN = ['EU', 'NAC', 'NAW', 'BR', 'ASIA', 'ME', 'OCE'];

/*
 * Die Typen - wie im Vorbild, mit den Namen des Betreibers: "Workshop Cup"
 * ist der Performance Cup, "Shop Cup" der Skin-Cup. Ein Cup kann mehrere
 * Typen tragen ("Victory Cash Cup" ist beides).
 */
type Typ = 'cash' | 'fncs' | 'performance' | 'ranked' | 'skin' | 'victory' | 'andere';
const TYPEN: Array<[Typ, string]> = [
  ['cash', 'Cash Cup'], ['fncs', 'FNCS'], ['performance', 'Performance Cup'],
  ['ranked', 'Ranked Cup'], ['skin', 'Skin Cup'], ['victory', 'Victory Cup'], ['andere', 'Andere'],
];

/** Der Name der Serie ohne Stufe: "FNCS Solos Reload Heats" -> "fncs solos reload". */
function serieVon(titel: string): string {
  return titel.toLowerCase()
    .replace(/\b(last chance qualifiers?|lcq|qualifiers?|heats?|semi-?finals?|grand finals?|finals?|round \d+|day \d+)\b/g, '')
    .replace(/\s+/g, ' ').trim();
}

function typenVon(c: Cup): Set<Typ> {
  const text = `${c.titel} ${c.untertitel ?? ''}`;
  const t = new Set<Typ>();
  // PlayStation-Cups in die Ranked-Gruppe, damit der "Ranked Cups ausblenden"-Schalter sie mitsteuert (Betreiber, 23.11.2026).
  if (c.art === 'ranked' || /\branked\b/i.test(text) || /\bplaystation\b/i.test(text)) t.add('ranked');
  if (c.art === 'skin') t.add('skin');
  if (c.art === 'victory' || /victory/i.test(text)) t.add('victory');
  if (c.art === 'cash' || /cash cup/i.test(text)) t.add('cash');
  if (/fncs|global championship|division/i.test(text)) t.add('fncs');
  if (/performance/i.test(text)) t.add('performance');
  if (!t.size) t.add('andere');
  return t;
}

type Status = 'aktuell' | 'live' | 'kommt' | 'vorbei' | 'alle';

/*
 * Wo ein Cup gerade steht - hier gerechnet, nicht vom Server uebernommen.
 *
 * Der Katalog kommt zwischengespeichert, und sein "live" gilt fuer alle
 * Regionen zusammen. Der Betreiber (24.9.2026): der Mobile Cup stand oben
 * noch auf Live, obwohl er in Europa um 19:15 vorbei war, und mit Europa
 * gewaehlt hiess es "in 4 Minuten", obwohl Europa laengst durch war. Jedes
 * Fenster traegt Beginn und Ende; daraus ergibt sich der Stand fuer die
 * gewaehlte Region zu jeder Minute von selbst.
 */
interface Lage {
  status: 'live' | 'kommt' | 'vorbei';
  naechster: number | null;
  letzter: number | null;
  /** Bei "Alle Regionen": wo es gerade laeuft oder als Naechstes losgeht. */
  wo: string | null;
  /** Welche Stufe gerade laeuft oder als Naechste kommt ("Heat 2", "Fast Tracks") - wo die Kennung sie nennt. */
  stufe?: string | null;
}

/*
 * Aus welcher Season ein Cup ist - aus den Kennungen seiner Spieltage
 * ("S42_MadisonBeerIconCup_EU"), sonst aus der Kennung des Cups ("s42_lan").
 */
function saisonVon(c: Cup): number {
  const aus = Object.values(c.regionen).flat().map((f) => {
    const m = /^S(\d+)_/i.exec(f.windowId ?? '') ?? /_S(\d+)_/i.exec(f.eventId ?? '');
    return m ? Number(m[1]) : 0;
  });
  const hoechste = Math.max(0, ...aus);
  if (hoechste) return hoechste;
  const m = /^s(\d+)[_-]/i.exec(c.id);
  return m ? Number(m[1]) : 0;
}

/** Die Fenster eines Cups in dieser Region - bei "alle" alle. */
function fensterIn(c: Cup, region: string): Fenster[] {
  if (region === 'alle' || c.global) return Object.values(c.regionen).flat();
  return c.regionen[region] ?? [];
}

/** Hat dieser Cup gerade ein laufendes oder noch kommendes Fenster? (aus Beginn/Ende, Stand jetzt) */
function hatAktuelleFenster(c: Cup, jetzt: number): boolean {
  return Object.values(c.regionen).flat().some((f) => jetzt < f.begin || (typeof f.end === 'number' && jetzt <= f.end));
}

/** Laeuft dieses Fenster gerade? */
function laeuft(f: Fenster, jetzt: number): boolean {
  if (!f.begin || f.begin > jetzt) return false;
  if (f.end) return jetzt < f.end;
  // Ohne Endzeit (nachgetragene Turniere): Epics Stand, hoechstens vier Stunden.
  return f.status === 'live' && jetzt - f.begin < 4 * 3_600_000;
}

/** Wo ein einzelnes Fenster gerade steht. */
type FensterStand = 'live' | 'kommt' | 'vorbei';
function standVon(f: Fenster, jetzt: number): FensterStand {
  if (laeuft(f, jetzt)) return 'live';
  return f.begin > jetzt ? 'kommt' : 'vorbei';
}

/** Laesst die Status-Auswahl (Alle / Live & demnaechst / Beendet ...) diesen Stand durch? Gilt fuer Katalog und Kalender gleich. */
function zeigtStatus(status: Status, s: FensterStand): boolean {
  return status === 'alle' || status === s || (status === 'aktuell' && s !== 'vorbei');
}

/** Die Filter ausser dem Status - im Katalog, im Kalender und in der Zahl "heute" dieselben. */
interface Auswahl {
  worte: string[]; typ: 'alle' | Typ; plattform: Plattform; region: string; ohneRanked: boolean;
}
function passtZu(c: Cup, a: Auswahl): boolean {
  const typen = typenVon(c);
  if (a.ohneRanked && typen.has('ranked') && a.typ !== 'ranked') return false;
  if (a.typ !== 'alle' && !typen.has(a.typ)) return false;
  if (a.plattform === 'mobile' && !istMobile(c)) return false;
  if ((a.plattform === 'pc' || a.plattform === 'konsole') && istMobile(c)) return false;
  if (a.region !== 'alle' && !c.global && !c.regionen[a.region]) return false;
  if (a.worte.length) {
    const heu = `${c.titel} ${c.untertitel ?? ''} ${c.kapitel ?? ''}`.toLowerCase();
    if (!a.worte.every((w) => heu.includes(w))) return false;
  }
  return true;
}

/** Die Kennung einer Stufe: das Fenster ohne Region - "S43_..._Qual1Round1Day1_EU" und "..._NAC" sind dieselbe Stufe. */
const stufeSchluessel = (windowId: string) => windowId.replace(/_(EU|NAC|NAW|BR|ASIA|ME|OCE)(?=_|$)/i, '');

/*
 * Jede beendete Stufe als eigene Kachel unter "Beendet" (Betreiber, 4.11.2026: "Day One ist wie ein einzelner Cup ... genauso wie Performance Cups, Opens
 * und Finals - ich soll nicht auf den aktuellen gehen und den alten suchen muessen"). Vorher erschien ein Cup dort erst, wenn alle Tage vorbei waren: von
 * Day 1 der FNCS Solos Reload war nichts zu sehen, solange Day 2 noch kam. Ein Cup mit nur einer Stufe bleibt eine Kachel; die Zahl der Karten traegt das
 * nach und nach Zeichnen in Abschnitt.
 */
function stufenVon(c: Cup, region: string, jetzt: number, t: (s: string) => string): Cup[] {
  if (c.global) return [];
  const alle = Object.values(c.regionen).flat();
  if (new Set(alle.map((f) => stufeSchluessel(f.windowId))).size < 2) return [];
  const je = new Map<string, Fenster[]>();
  for (const f of fensterIn(c, region)) {
    if (!f.begin || f.begin > jetzt || laeuft(f, jetzt)) continue;
    const k = stufeSchluessel(f.windowId);
    je.set(k, [...(je.get(k) ?? []), f]);
  }
  return [...je.entries()].flatMap(([k, liste]) => {
    const erste = liste[0];
    // Was der Titel schon sagt ("· Event 2"), steht nicht noch einmal da.
    const name = rundenName(erste.windowId, erste.istFinale, t).split(' · ')
      .filter((teil) => !c.titel.includes(teil)).join(' · ');
    if (!name) return [];
    const regionen: Record<string, Fenster[]> = {};
    for (const f of liste) (regionen[f.region] ??= []).push(f);
    return [{
      ...c, id: `${c.id}~s~${k}`, basisId: c.basisId ?? c.id, stufe: true,
      titel: `${c.titel} · ${name}`, regionen,
      naechsterStart: null, letzterStart: Math.max(...liste.map((f) => f.begin)), live: false, vorbei: true,
    }];
  });
}

function lageVon(c: Cup, region: string, jetzt: number): Lage {
  const f = fensterIn(c, region);
  const live = f.filter((w) => laeuft(w, jetzt));
  const kommend = f.filter((w) => w.begin > jetzt).sort((a, b) => a.begin - b.begin);
  const gewesen = f.filter((w) => w.begin && w.begin <= jetzt).sort((a, b) => b.begin - a.begin);
  const regionen = (liste: Fenster[]) => [...new Set(liste.map((w) => w.region))];
  if (live.length) {
    return { status: 'live', naechster: kommend[0]?.begin ?? null, letzter: live[0].begin,
      wo: region === 'alle' && !c.global ? regionen(live).join(' · ') : null, stufe: stufeKurz(live[0].windowId) };
  }
  if (kommend.length) {
    return { status: 'kommt', naechster: kommend[0].begin, letzter: gewesen[0]?.begin ?? null,
      wo: region === 'alle' && !c.global ? kommend[0].region : null, stufe: stufeKurz(kommend[0].windowId) };
  }
  return { status: 'vorbei', naechster: null, letzter: gewesen[0]?.begin ?? null, wo: null };
}

/*
 * Ist das die Grundausgabe eines Cups - nicht Mobile, nicht Zero Build?
 *
 * Fuer das Bild im Kopf. Der Betreiber: "benutz immer das Thumbnail, wo
 * nicht Mobile ist ... immer den normalen Madison Beer Icon Cup, ohne Zero
 * Build oben dran oder Mobile oben dran."
 */
function istGrundausgabe(c: Cup): boolean {
  if (istMobile(c)) return false;
  const text = `${c.id} ${c.titel} ${c.untertitel ?? ''}`;
  if (/zero\s*build|(^|[_\s])zb($|[_\s])/i.test(text)) return false;
  return !Object.values(c.regionen).flat().some((f) => /_ZB_|zerobuild/i.test(f.eventId));
}

/*
 * Die Plattform. Epics eigene Plattformliste taugt dafuer nicht - bei den
 * Mobile-Cups fehlen dort ausgerechnet iOS und Android. Verlaesslich ist
 * Epics Benennung: Mobile-Cups tragen "Mobile" in Kennung und Titel. Alle
 * anderen Cups sind fuer PC und Konsole offen.
 */
type Plattform = 'alle' | 'pc' | 'konsole' | 'mobile';
function istMobile(c: Cup): boolean {
  return c.art === 'mobile' || /mobile/i.test(c.titel)
    || Object.values(c.regionen).flat().some((f) => /mobile/i.test(f.eventId));
}

/* ================================================================== Zeiten */

function restzeit(ms: number, t: (s: string) => string) {
  const d = ms - Date.now();
  if (d <= 0) return null;
  const mit = (satz: string, n: number) => t(satz).replace('{n}', String(n));
  const std = Math.floor(d / 3_600_000);
  if (std < 1) return mit('in {n} Min.', Math.max(1, Math.floor(d / 60_000)));
  if (std < 48) return mit('in {n} Std.', std);
  return mit('in {n} Tagen', Math.floor(std / 24));
}

function vergangen(ms: number, t: (s: string) => string) {
  const tage = Math.floor((Date.now() - ms) / 86_400_000);
  if (tage < 1) return t('heute');
  if (tage === 1) return t('gestern');
  return t('vor {n} Tagen').replace('{n}', String(tage));
}

/* ============================================================= Kleine Teile */

/** Der Hintergrund der Scrims-Seite: feine Punkte, ein Schimmer im Blau. */
const PUNKTE = {
  backgroundImage:
    'radial-gradient(rgba(148,163,184,0.10) 1px, transparent 1px),'
    + 'radial-gradient(60% 50% at 50% 0%, rgba(14,165,233,0.10), transparent 70%)',
  backgroundSize: '22px 22px, 100% 100%',
} as const;

/** Die Marke oben links - Live ohne Rot, mit pulsierendem Punkt im Blau. */
function Marke({ lage, t }: { lage: Lage; t: (s: string) => string }) {
  const s = lage.status;
  const grund = s === 'live' ? 'Live'
    : s === 'kommt' && lage.naechster ? restzeit(lage.naechster, t)
      : lage.letzter ? vergangen(lage.letzter, t) : t('beendet');
  // Bei "Alle Regionen" dazu, wo - sonst liest sich ein Live in Brasilien
  // wie ein Live in Europa.
  // Dazu die Stufe, wo es eine gibt: "LIVE · HEAT 2", "IN 2 H · HEAT 1 · OCE".
  const text = [grund, lage.stufe, lage.wo].filter(Boolean).join(' · ');
  return (
    <span className={`inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[9px]
                      font-bold uppercase tracking-wider ring-1 ring-white/15 backdrop-blur-sm ${
      s === 'live' ? 'text-white' : s === 'kommt' ? 'text-sky-300' : 'text-slate-400'}`}>
      {s === 'live' && (
        <span className="relative flex h-1.5 w-1.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky-400 opacity-75
                           motion-reduce:animate-none" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-sky-400" />
        </span>
      )}
      {text}
    </span>
  );
}

function Bild({ c, klasse }: { c: Cup; klasse: string }) {
  if (c.bild) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={c.bild} alt="" loading="lazy" className={`${klasse} object-cover`} />;
  }
  // Nur falls Epic wirklich kein Bild liefert: ein generisches Banner (Pokal + Name, Farbton je Typ),
  // damit keine Kachel leer wirkt (Betreiber, 23.11.2026).
  return (
    <div className={`${klasse} relative flex flex-col items-center justify-center gap-2 overflow-hidden bg-gradient-to-br px-4 ${
      ART_FARBE[c.art] ?? 'from-zinc-800 to-zinc-900'}`}>
      <span aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.10]"
        style={{ backgroundImage: 'repeating-linear-gradient(135deg, #fff 0 2px, transparent 2px 24px)' }} />
      <svg aria-hidden viewBox="0 0 24 24" fill="currentColor" className="h-9 w-9 text-white/85 drop-shadow">
        <path d="M19 5h-2V3H7v2H5a2 2 0 0 0-2 2v1a4 4 0 0 0 4 4h.26A6 6 0 0 0 11 14.91V17H8a1 1 0 0 0 0 2h8a1 1 0 0 0 0-2h-3v-2.09A6 6 0 0 0 16.74 12H17a4 4 0 0 0 4-4V7a2 2 0 0 0-2-2ZM7 10a2 2 0 0 1-2-2V7h2Zm12-2a2 2 0 0 1-2 2V7h2Z" />
      </svg>
      <span className="relative text-center text-sm font-bold uppercase tracking-wide text-white/90 drop-shadow">{c.titel}</span>
    </div>
  );
}

/** Eine Auswahl im Filterfeld - Beschriftung klein darueber, wie im Vorbild. */
function Wahl<W extends string>({ titel, wert, setzen, optionen }: {
  titel: string; wert: W; setzen: (w: W) => void; optionen: Array<[W, string]>;
}) {
  const { t } = useSprache();
  return (
    <label className="block">
      <span className="mb-1 block text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
        <T>{titel}</T>
      </span>
      <select value={wert} onChange={(e) => setzen(e.target.value as W)}
        className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm font-semibold
                   text-slate-100 outline-none focus:border-sky-500">
        {optionen.map(([w, text]) => <option key={w} value={w}>{t(text)}</option>)}
      </select>
    </label>
  );
}

/* ================================================================== Seite */

export default function EventsPage() {
  const { sprache, t } = useSprache();
  const router = useRouter();
  const [cups, setCups] = useState<Cup[]>([]);
  const [archiv, setArchiv] = useState({ turniere: 0, tage: 0 });
  const [fehler, setFehler] = useState<string | null>(null);
  const [loginNoetig, setLoginNoetig] = useState(false);
  const [laedt, setLaedt] = useState(true);
  /*
   * Vergangene Cups kommen erst auf Wunsch (Absprache mit dem Betreiber): zuerst nur Live und Demnaechst (modus=alle-aktuell, 20 KB statt 1,3 MB).
   * Sobald "Beendet", der Kalender oder die Suche gebraucht wird, wird einmal der ganze Katalog nachgeladen und bleibt dann.
   */
  const [mitVergangenen, setMitVergangenen] = useState(false);
  const [vergLaedt, setVergLaedt] = useState(false);

  const [reiter, setReiter] = useState<'katalog' | 'kalender'>('katalog');
  const [filterOffen, setFilterOffen] = useState(false);
  /** Von Anfang an an - die Ranked Cups sind die unwichtigsten. */
  const [ohneRanked, setOhneRanked] = useState(true);
  const [suche, setSuche] = useState('');
  const [typ, setTyp] = useState<'alle' | Typ>('alle');
  const [status, setStatus] = useState<Status>('alle');
  const [plattform, setPlattform] = useState<Plattform>('alle');
  const [region, setRegionRoh] = useState('alle');
  /*
   * Unter "Beendet" nur die laufende Season - der Betreiber (25.9.2026): "bei
   * Finished nur diese Season ... aber man kann auch auf Show More gehen, und
   * nachher zeigt es alle anderen auch an. Wenn man ganz unten ist."
   */
  const [aeltereZeigen, setAeltereZeigen] = useState(false);
  /*
   * Die Uhr der Seite: jede halbe Minute weiter, damit "Live", "in 5 Min."
   * und "beendet" von selbst umspringen, ohne dass jemand neu laedt.
   */
  const [jetzt, setJetzt] = useState(() => Date.now());
  useEffect(() => {
    const uhr = setInterval(() => setJetzt(Date.now()), 30_000);
    return () => clearInterval(uhr);
  }, []);
  /*
   * Die gewaehlte Region bleibt beim naechsten Besuch stehen. Eingelesen
   * wird sie, sobald der Katalog da ist - vorher gibt es ohnehin nichts zu
   * zeigen.
   */
  const regionGelesen = useRef(false);
  const gemerkteRegion = () => {
    if (regionGelesen.current) return;
    regionGelesen.current = true;
    try {
      const gemerkt = localStorage.getItem('events-region');
      if (gemerkt && (gemerkt === 'alle' || REGIONEN.includes(gemerkt))) setRegionRoh(gemerkt);
    } catch { /* ohne Speicher eben "alle" */ }
  };
  const setRegion = (r: string) => {
    setRegionRoh(r);
    try { localStorage.setItem('events-region', r); } catch { /* egal */ }
  };

  // Gefiltert wird hier, nicht beim Server. Alle fuenf Minuten frisch, damit neue Fenster und Zeiten von selbst ankommen.
  // Erst nur Live und Demnaechst; mit Vergangenen ist es der ganze Katalog (eine Obermenge, daher ohne Doppelte).
  /*
   * Die Seite stand immer wieder mit "Die Zahlen sind gerade nicht erreichbar" da (Betreiber, 5.11.2026: "dieser Fehler darf nie mehr vorkommen"). Eine einzelne
   * Abfrage scheitert immer mal: der Server startet neu, eine Ausweichseite ist gesperrt, die Antwort ist kein JSON. Deshalb wird mehrmals gefragt, und der letzte gute
   * Katalog liegt im Browser: er steht sofort da und bleibt stehen. Die Meldung kommt nur noch, wenn nichts zu zeigen ist und alle Versuche gescheitert sind.
   */
  const hatCups = useRef(false);
  useEffect(() => { hatCups.current = cups.length > 0; }, [cups.length]);
  useEffect(() => {
    try {
      const gemerkt = localStorage.getItem('events-katalog');
      if (gemerkt) {
        const liste = JSON.parse(gemerkt) as Cup[];
        if (Array.isArray(liste) && liste.length) { setCups((alt) => (alt.length ? alt : nachAusgaben(liste))); setLaedt(false); }
      }
    } catch { /* dann eben ohne */ }
  }, []);

  useEffect(() => {
    let weg = false;
    const fragen = async () => {
      /*
       * Jeder Versuch hoechstens 12 Sekunden, und Wiederholungen ueber gut drei Minuten (Betreiber, 7.11.2026: die Seite lud "einfach legit nur"). Beim Umschalten
       * auf einen neuen Bau ist der Server bis zu drei Minuten weg; eine Anfrage ohne Frist blieb dann haengen und der Ladeschirm fuer immer stehen.
       */
      for (const pause of [0, 1500, 4000, 8000, 15000, 30000, 30000, 30000, 30000, 30000]) {
        if (pause) await new Promise((fertig) => setTimeout(fertig, pause));
        if (weg) return null;
        try {
          const r = await fetch(`/api/cup-catalog?modus=${mitVergangenen ? 'alle' : 'alle-aktuell'}`, { signal: AbortSignal.timeout(12_000) });
          const d = await r.json();
          if (r.ok || d?.needsLogin) return { r, d };
        } catch { /* gleich noch einmal */ }
      }
      return null;
    };
    const holen = async (erstesMal: boolean) => {
      if (mitVergangenen && erstesMal) setVergLaedt(true);
      try {
        const antwort = await fragen();
        if (weg) return;
        if (!antwort) { if (!hatCups.current) setFehler('nicht ladbar'); return; }
        const { r, d } = antwort;
        if (!r.ok) {
          setLoginNoetig(Boolean(d.needsLogin));
          setFehler(d.error ?? 'nicht ladbar');
        } else {
          // Ein spaeterer Abruf, der klappt, loescht die alte Fehlermeldung (sie blieb sonst bis zum Neuladen stehen).
          setFehler(null); setLoginNoetig(false);
          gemerkteRegion();
          const jetztMs = Date.now();
          /*
           * Nur einen Katalog mit laufenden/kommenden Cups im Browser merken. Liefert der Server bei einem
           * Epic-Ausfall einen leeren oder nur-beendeten (dann stehen hier beim naechsten Besuch zuerst die
           * alten Cups), soll das den letzten guten nicht ueberschreiben.
           */
          try {
            if (!mitVergangenen && d.cups?.length && (d.cups as Cup[]).some((c) => hatAktuelleFenster(c, jetztMs))) {
              localStorage.setItem('events-katalog', JSON.stringify(d.cups));
            }
          } catch { /* Speicher voll oder gesperrt */ }
          const neu = nachAusgaben(d.cups ?? []);
          /*
           * Schon geladene (kommende) Cups bleiben, was neu kommt, ersetzt Cups gleicher Kennung - keine Doppelten.
           * Aber einen Cup mit laufenden/kommenden Fenstern nicht durch eine aeltere, nur-beendete Fassung ersetzen:
           * faellt der Server bei einem Epic-Ausfall auf das Archiv zurueck, duerfen Live und Demnaechst nicht verschwinden.
           */
          setCups((alt) => {
            const je = new Map(alt.map((c) => [c.id, c]));
            for (const c of neu) {
              const da = je.get(c.id);
              if (da && hatAktuelleFenster(da, jetztMs) && !hatAktuelleFenster(c, jetztMs)) continue;
              je.set(c.id, c);
            }
            return [...je.values()];
          });
          setArchiv({ turniere: d.archiv?.turniere ?? 0, tage: d.archiv?.tage ?? 0 });
        }
      } catch (e) { if (!weg && !hatCups.current) setFehler((e as Error).message); }
      finally { if (!weg) { setLaedt(false); setVergLaedt(false); } }
    };
    void holen(true);
    const uhr = setInterval(() => void holen(false), 5 * 60_000);
    return () => { weg = true; clearInterval(uhr); };
  }, [mitVergangenen]);

  /** Der Stand jedes Cups fuer die gewaehlte Region, jetzt. */
  const lage = useMemo(() => new Map(cups.map((c) => [c.id, lageVon(c, region, jetzt)])), [cups, region, jetzt]);
  const lageZu = (c: Cup): Lage => {
    const lokal = lage.get(c.id) ?? lageVon(c, region, jetzt);
    if (region === 'alle' || c.global || lokal.status !== 'kommt') return lokal;
    // Der Countdown und das Klickziel bleiben regional. Die Marke nennt laufende Regionen separat.
    const live = Object.keys(c.regionen).filter(r => r !== region && c.regionen[r].some(w => laeuft(w, jetzt)));
    return live.length ? { ...lokal, wo: `Live ${live.join(' · ')}` } : lokal;
  };

  /** Alles ausser dem Status - daraus entstehen die Abschnitte. */
  const auswahl = useMemo<Auswahl>(() => ({
    worte: suche.toLowerCase().split(/\s+/).filter(Boolean), typ, plattform, region, ohneRanked,
  }), [suche, typ, plattform, region, ohneRanked]);
  const gefiltert = useMemo(() => cups.filter((c) => passtZu(c, auswahl)), [cups, auswahl]);

  const abschnitte = useMemo(() => {
    const von = (c: Cup) => lage.get(c.id) ?? lageVon(c, region, jetzt);
    const live = gefiltert.filter((c) => von(c).status === 'live')
      .sort((a, b) => (von(a).letzter ?? 0) - (von(b).letzter ?? 0));
    const kommt = gefiltert.filter((c) => von(c).status === 'kommt')
      .sort((a, b) => (von(a).naechster ?? 0) - (von(b).naechster ?? 0));
    // Beendete Stufen zaehlen einzeln, auch wenn der Cup selbst noch laeuft oder weitergeht; ein Cup, der in Stufen zerfaellt, steht nicht zusaetzlich da.
    const stufen = gefiltert.flatMap((c) => stufenVon(c, region, jetzt, t));
    const zerlegt = new Set(gefiltert.filter((c) => stufen.some((x) => x.id.startsWith(`${c.id}~s~`))).map((c) => c.id));
    const vorbeiAlle = [...gefiltert.filter((c) => von(c).status === 'vorbei' && !zerlegt.has(c.id)), ...stufen]
      .sort((a, b) => (von(b).letzter ?? 0) - (von(a).letzter ?? 0));
    /*
     * Die laufende Season ist die hoechste, in der schon etwas stattgefunden hat.
     *
     * Mit allen Cups gerechnet, zaehlte die naechste Season mit - ihre Cups stehen im Katalog, sobald Epic sie ankuendigt, aber gespielt ist noch keiner.
     * Seither (Season 43 seit dem 19.10.) war "Beendet" leer: kein beendeter Cup gehoert zur Season 43, und weil die leere Liste auch das
     * "Mehr anzeigen" mit versteckte, kam man an keinen heran.
     */
    const aktuelleSaison = Math.max(0, ...cups
      .filter((c) => Object.values(c.regionen).flat().some((f) => f.begin && f.begin <= jetzt))
      .map(saisonVon));
    // Wer sucht, sucht auch in den aelteren Seasons.
    const vorbei = aeltereZeigen || suche.trim() ? vorbeiAlle
      : vorbeiAlle.filter((c) => saisonVon(c) === aktuelleSaison);
    const zeig = (s: FensterStand) => zeigtStatus(status, s);
    return [
      { schluessel: 'live', titel: 'Live', cups: zeig('live') ? live : [] },
      { schluessel: 'kommt', titel: 'Demnächst', cups: zeig('kommt') ? kommt : [] },
      { schluessel: 'vorbei', titel: 'Beendet', cups: zeig('vorbei') ? vorbei : [],
        // Was die aelteren Seasons noch bringen - fuer "Show more".
        mehr: zeig('vorbei') && !aeltereZeigen && !suche.trim() ? vorbeiAlle.length - vorbei.length : 0 },
    // Auch ein leerer Abschnitt bleibt, wenn hinter "Mehr anzeigen" noch etwas wartet.
    ].filter((a) => a.cups.length || ('mehr' in a && a.mehr));
  }, [gefiltert, status, lage, region, jetzt, cups, aeltereZeigen, suche, t]);

  /** Der Kopf: was gerade laeuft, dann was als Naechstes kommt. */
  const hervor = useMemo(() => {
    const von = (c: Cup) => lage.get(c.id) ?? lageVon(c, region, jetzt);
    const basis = cups.filter((c) => !typenVon(c).has('ranked')
      && (region === 'alle' || c.global || c.regionen[region]));
    /*
     * Nach Wichtigkeit (Betreiber: Listen nach Relevanz ordnen; 30.10.2026 standen "Arenas Fight Night" und "Arenas Test Cup" vor FNCS Solos Reload):
     * FNCS, Globals, Division, Majors und LANs zuerst, Arena-, Test- und Mobile-Cups zuletzt - innerhalb gleicher Wichtigkeit nach Zeit.
     */
    const gewicht = (c: Cup) => (/FNCS|Global|Championship|Division|Major|LAN|Elite/i.test(c.titel) ? 0 : /Arena|Test|Fight Night|Mobile/i.test(c.titel) ? 2 : 1);
    const vorn = [
      ...basis.filter((c) => von(c).status === 'live').sort((a, b) => gewicht(a) - gewicht(b)),
      ...basis.filter((c) => von(c).status === 'kommt')
        .sort((a, b) => gewicht(a) - gewicht(b) || (von(a).naechster ?? 0) - (von(b).naechster ?? 0)),
    ]
      /*
       * Je Serie nur die naechste Stufe (31.10.2026): oben standen viermal dieselben "SOLOS"-Kacheln - Qualifiers, Heats, Last Chance Qualifier
       * und Finals von FNCS Solos Reload. Die weiteren Stufen stehen weiter unten in der Liste.
       */
      .filter((c, i, a) => a.findIndex((x) => serieVon(x.titel) === serieVon(c.titel)) === i)
      .slice(0, 4);
    // Kommen weniger als vier, fuellen die zuletzt beendeten wichtigen Cups auf (mit "Beendet"-Marke) - eine halb leere Reihe sah kaputt aus.
    if (vorn.length < 4) {
      const zuletzt = basis.filter((c) => von(c).status === 'vorbei' && gewicht(c) < 2 && !vorn.some((v) => serieVon(v.titel) === serieVon(c.titel)))
        .sort((a, b) => gewicht(a) - gewicht(b) || (von(b).letzter ?? 0) - (von(a).letzter ?? 0))
        .filter((c, i, a) => a.findIndex((x) => serieVon(x.titel) === serieVon(c.titel)) === i);
      vorn.push(...zuletzt.slice(0, 4 - vorn.length));
    }
    return vorn;
  }, [cups, region, lage, jetzt]);
  /*
   * Das Bild im Kopf: der Cup, der gerade laeuft - sonst der naechste -, und
   * davon die Grundausgabe, nicht Mobile oder Zero Build. Nur wenn es nichts
   * anderes gibt, nimmt es eine der beiden.
   */
  const kopfBild = (hervor.find((c) => c.bild && istGrundausgabe(c))
    ?? hervor.find((c) => c.bild))?.bild ?? null;

  /*
   * Die Zahl "heute" zaehlt genau, was der Kalender fuer heute zeigt.
   *
   * Der Betreiber (2.12.2026): oben stand "2 events today", der Kalender darunter sagte "Nothing scheduled". Die Zahl nahm jeden Cup, der irgendwo auf der Welt
   * heute ein Fenster hat; der Kalender zeigt nur die Fenster der gewaehlten Region (die bleibt im Browser gemerkt, hier Europa) - die beiden Cups von heute liefen
   * nur in NA und Brasilien. Jetzt gelten Region, Ranked-Haken und Status fuer beide gleich, und was die Filter heute wegnehmen, steht als eigener Zusatz daneben.
   */
  const heute = useMemo(() => {
    const tag = new Date(jetzt).toDateString();
    const heuteIn = (c: Cup, nurRegion: boolean, mitStatus: boolean) => Object.entries(c.regionen).some(([r, liste]) =>
      (!nurRegion || region === 'alle' || c.global || r === region)
      && liste.some((f) => f.begin && new Date(f.begin).toDateString() === tag && (!mitStatus || zeigtStatus(status, standVon(f, jetzt)))));
    let gezeigt = 0, ranked = 0, andere = 0, nachStatus = 0;
    const andereRegionen = new Set<string>();
    for (const c of cups) {
      // Suche, Typ und Plattform sind ausdruecklich gewaehlt - was sie wegnehmen, zaehlt nicht als "versteckt".
      if (!passtZu(c, { ...auswahl, region: 'alle', ohneRanked: false }) || !heuteIn(c, false, false)) continue;
      if (passtZu(c, auswahl) && heuteIn(c, true, true)) { gezeigt++; continue; }
      if (!passtZu(c, { ...auswahl, region: 'alle' })) { ranked++; continue; }
      if (!passtZu(c, auswahl) || !heuteIn(c, true, false)) {
        andere++;
        for (const [r, liste] of Object.entries(c.regionen)) {
          if (liste.some((f) => f.begin && new Date(f.begin).toDateString() === tag)) andereRegionen.add(r);
        }
        continue;
      }
      nachStatus++;
    }
    const statusGrund = status === 'vorbei' ? 'noch nicht vorbei' : status === 'aktuell' ? 'schon vorbei' : 'durch den Status ausgeblendet';
    const teile = [
      andere ? `+${andere} ${t('in anderen Regionen')} (${[...andereRegionen].sort().join(', ')})` : '',
      ranked ? `+${ranked} ${t('Ranked, ausgeblendet')}` : '',
      nachStatus ? `+${nachStatus} ${t(statusGrund)}` : '',
    ].filter(Boolean);
    // Kurz fuer die Marke oben: dieselben Gruende, ohne die Liste der Regionen.
    const kurz = [
      andere ? `+${andere} ${t('in anderen Regionen')}` : '',
      ranked ? `+${ranked} ${t('Ranked, ausgeblendet')}` : '',
      nachStatus ? `+${nachStatus} ${t(statusGrund)}` : '',
    ].filter(Boolean).join(' · ');
    return { gezeigt, kurz, lang: teile.join(' · '), versteckt: andere + ranked + nachStatus };
  }, [cups, auswahl, region, status, jetzt, t]);

  // Beendet, Kalender, Suche - oder zu wenige kommende Cups fuer die Kopfreihe (die fuellt sie mit zuletzt beendeten auf).
  // Auch unter "Alle": dort steht "Beendet" unter "Demnaechst", und ohne den ganzen Katalog hoerte die Liste einfach auf (Betreiber, 4.11.2026).
  const brauchtVergangene = status === 'vorbei' || (status === 'alle' && !laedt) || reiter === 'kalender' || suche.trim() !== '' || (!laedt && hervor.length < 4);
  if (brauchtVergangene && !mitVergangenen) setMitVergangenen(true);

  const filterZahl = [typ !== 'alle', status !== 'alle', plattform !== 'alle']
    .filter(Boolean).length;

  /*
   * Ein Klick auf einen Cup fuehrt direkt hinein - mit Europa.
   *
   * Vorher klappte bei "Alle Regionen" unter der Kachel eine Liste auf, aus
   * der man erst eine Region waehlen musste. Der Betreiber (1.10.2026):
   * "wenn ich da drauf druecke, komme ich einfach auf den Cup, automatisch
   * auf Europa, und nachher kann ich im Cup die Region wechseln." Gewaehlt
   * ist die Region aus dem Filter, sonst Europa, sonst die erste des Cups.
   */
  const oeffnen = (c: Cup) => {
    const regionen = Object.keys(c.regionen);
    const basis = c.basisId ?? c.id;
    // Eine einzelne Stufe: genau dieser Spieltag - in der gewaehlten Region, sonst Europa.
    if (c.stufe) {
      const r = c.regionen[region] ? region : c.regionen.EU ? 'EU' : regionen[0];
      const w = c.regionen[r]?.[0];
      router.push(`/events/${basis}${w ? `?region=${r}&fenster=${encodeURIComponent(w.windowId)}` : ''}`);
      return;
    }
    if (c.global || regionen.length <= 1) {
      const w1 = c.ausgabe !== undefined ? (regionen[0] ? c.regionen[regionen[0]] : []) : [];
      const f1 = w1.find((x) => laeuft(x, jetzt)) ?? w1.find((x) => x.begin > jetzt) ?? w1[w1.length - 1];
      router.push(`/events/${basis}${regionen[0] && f1 && c.ausgabe !== undefined ? `?region=${regionen[0]}&fenster=${encodeURIComponent(f1.windowId)}` : ''}`);
      return;
    }
    /*
     * Ohne gewaehlte Region fuehrt die Kachel dorthin, wo der Cup gerade laeuft (Betreiber, 19.10.2026: "wenn da Live steht, muss ich in die Region
     * kommen, in der er live ist"); laeuft er nirgends, in die Region, die als Naechste dran ist - Europa nur, wo es selbst live oder als Naechstes dran ist.
     */
    const live = regionen.filter((x) => c.regionen[x].some((w) => laeuft(w, jetzt)));
    const kommend = regionen
      .map((x) => ({ x, begin: Math.min(...c.regionen[x].filter((w) => w.begin > jetzt).map((w) => w.begin)) }))
      .filter((k) => Number.isFinite(k.begin)).sort((a, b) => a.begin - b.begin);
    const r = region !== 'alle' && c.regionen[region] ? region
      : live.length ? (live.includes('EU') ? 'EU' : live[0])
      : kommend.length ? (kommend.some((k) => k.x === 'EU') ? 'EU' : kommend[0].x)
      : c.regionen.EU ? 'EU' : regionen[0];
    const liste = c.regionen[r];
    // Bei einer Ausgabe, die schon vorbei ist, das letzte Fenster (das Finale), statt gar keines.
    const w = liste.find((x) => laeuft(x, jetzt)) ?? liste.find((x) => x.begin > jetzt)
      ?? (c.ausgabe !== undefined ? liste[liste.length - 1] : undefined);
    router.push(`/events/${basis}?region=${r}${w ? `&fenster=${encodeURIComponent(w.windowId)}` : ''}`);
  };

  return (
    <main className="relative flex-1 bg-zinc-950 text-slate-200" style={PUNKTE}>
      {/* ---------------------------------------------------------- Kopf */}
      <section className="relative overflow-hidden border-b border-zinc-900">
        {kopfBild && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={kopfBild} alt="" aria-hidden
            className="absolute inset-0 h-full w-full object-cover opacity-35"
            // Der Kopf ist flach und breit; mittig beschnitten fiel das
            // Gesicht oben heraus. Oberes Drittel zeigen - der Betreiber:
            // "das Gesicht links sehen, so leicht ... ein bisschen nach unten
            // verschieben".
            style={{ objectPosition: '50% 20%' }} />
        )}
        <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-zinc-950/40 via-zinc-950/70 to-zinc-950" />
        <div aria-hidden className="absolute inset-0" style={PUNKTE} />

        <div className="relative mx-auto max-w-[1500px] px-4 pb-6 pt-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-3xl font-black tracking-tight text-white sm:text-4xl">
                <T>Fortnite Events</T>
              </h1>
              <p className="mt-1 max-w-2xl text-sm font-semibold text-slate-300">
                <T>Bestenlisten und Statistiken zu allen Fortnite-Turnieren - direkt von Epic.</T>
                {archiv.turniere > 0 && (
                  <span className="font-normal text-slate-400">
                    {' '}<T>Im Archiv liegen</T> {archiv.turniere} <T>Turniere an</T> {archiv.tage} <T>Tagen.</T>
                  </span>
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                  <T>Region</T>
                </span>
                <select value={region} onChange={(e) => setRegion(e.target.value)}
                  className="rounded-lg border border-zinc-700 bg-zinc-900/90 px-3 py-2 text-sm font-semibold
                             text-slate-100 outline-none focus:border-sky-500">
                  <option value="alle">{t('Alle Regionen')}</option>
                  {REGIONEN.map((r) => <option key={r} value={r}>{REGION_TEXT[r]}</option>)}
                </select>
              </label>
              <div className="flex gap-1 rounded-lg border border-zinc-800 bg-zinc-900/80 p-1">
                <span className="rounded-md bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-white">
                  <T>Fortnite Events</T>
                </span>
                <Link href="/scrims"
                  className="rounded-md px-3.5 py-1.5 text-xs font-semibold text-slate-400 transition hover:text-slate-200">
                  <T>Scrims</T>
                </Link>
              </div>
            </div>
          </div>

          {/* Die vier hervorgehobenen Cups - was live ist, dann was kommt. */}
          {hervor.length > 0 && (
            <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {hervor.map((c) => (
                <button key={c.id} type="button" onClick={() => oeffnen(c)}
                  className="group overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950/80 text-left
                             shadow-xl transition hover:border-sky-500/60">
                  <div className="relative aspect-video overflow-hidden">
                    <Bild c={c} klasse="h-full w-full transition duration-300 group-hover:scale-105" />
                    <div className="absolute left-2 top-2"><Marke lage={lageZu(c)} t={t} /></div>
                  </div>
                  <p className="line-clamp-2 min-h-[3.4rem] px-3 py-2.5 text-sm font-bold leading-snug text-slate-100">{c.titel}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      <div className="mx-auto max-w-[1500px] px-4 py-6">
        {/* -------------------------------------------- Filter und Haken */}
        <div className="mb-3 flex flex-wrap items-center gap-3">
          {/* Die drei Reiter offen oben: Alles, Live und demnaechst, Beendet.
              Der Betreiber (2.10.2026): "ein vergangener Cup ist im Past-Reiter
              einzeln, ich sehe nie einen, sondern muss immer auf Upcoming und
              dann nach hinten scrollen." Die Auswahl lag im Filtermenue; jetzt
              ist sie ein Knopf mit einem Klick. */}
          <div className="flex overflow-hidden rounded-lg border border-zinc-700 bg-zinc-900/80">
            {([['alle', 'Alle'], ['aktuell', 'Live & demnächst'], ['vorbei', 'Beendet']] as const).map(([k, titel]) => (
              <button key={k} type="button" onClick={() => setStatus(k)}
                className={`px-3.5 py-2 text-sm font-semibold transition ${status === k
                  ? 'bg-sky-500/15 text-sky-300' : 'text-slate-300 hover:text-white'}`}>
                <T>{titel}</T>
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setFilterOffen((v) => !v)}
            className={`flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-semibold transition ${
              filterOffen ? 'border-sky-500 bg-sky-500/10 text-sky-300'
                : 'border-zinc-700 bg-zinc-900/80 text-slate-200 hover:border-sky-500'}`}>
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M3 6h18M6 12h12M10 18h4" strokeLinecap="round" />
            </svg>
            <T>Filter</T>{filterZahl > 0 && ` (${filterZahl})`}
          </button>
          <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-200">
            <input type="checkbox" checked={ohneRanked} onChange={(e) => setOhneRanked(e.target.checked)}
              className="h-4 w-4 accent-sky-500" />
            <T>Ranked Cups ausblenden</T>
          </label>
          {/* Die Suche offen oben, nicht im Filtermenue - der Betreiber
              (29.9.2026): "wieso auch immer gibt es keine Suchliste unter
              meinem Events-Tab". Sie lag zugeklappt im Filter. */}
          <div className="relative ml-auto w-full sm:w-80">
            <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
              fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" strokeLinecap="round" />
            </svg>
            <input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder={t('Name des Turniers')}
              aria-label={t('Suche')}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-900 py-2 pl-9 pr-3 text-sm text-slate-100
                         outline-none placeholder:text-slate-600 focus:border-sky-500" />
          </div>
        </div>

        {filterOffen && (
          <div className="mb-4 grid gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4
                          sm:grid-cols-2 lg:grid-cols-4">
            <Wahl titel="Typ" wert={typ} setzen={setTyp}
              optionen={[['alle', 'Alle'], ...TYPEN] as Array<['alle' | Typ, string]>} />
            <Wahl titel="Status" wert={status} setzen={setStatus} optionen={[
              ['alle', 'Alle'], ['aktuell', 'Live & demnächst'], ['live', 'Live'],
              ['kommt', 'Demnächst'], ['vorbei', 'Beendet'],
            ]} />
            <Wahl titel="Plattform" wert={plattform} setzen={setPlattform} optionen={[
              ['alle', 'Alle'], ['pc', 'PC'], ['konsole', 'Konsole'], ['mobile', 'Mobile'],
            ]} />
          </div>
        )}

        {/* ------------------------------------------------------ Reiter */}
        <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/50">
          <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/80 pl-4">
            <div className="flex">
              {([['katalog', 'Katalog'], ['kalender', 'Kalender']] as const).map(([k, titel]) => (
                <button key={k} type="button" onClick={() => setReiter(k)}
                  className={`border-b-2 px-4 py-3 text-sm font-bold transition ${reiter === k
                    ? 'border-sky-400 text-sky-300' : 'border-transparent text-slate-300 hover:text-white'}`}>
                  <T>{titel}</T>
                </button>
              ))}
            </div>
            <span title={heute.lang || undefined}
              className="mr-3 rounded-md bg-zinc-800 px-3 py-1 text-right text-xs text-slate-300">
              {heute.gezeigt} {heute.gezeigt === 1 ? <T>Turnier heute</T> : <T>Turniere heute</T>}
              {/* Schmal nur die Zahl, die Gruende stehen im Kalender unter "Heute" und im Hinweis beim Darueberfahren. */}
              {heute.kurz && <span className="hidden text-slate-500 sm:inline"> · {heute.kurz}</span>}
              {heute.versteckt > 0 && <span className="text-slate-500 sm:hidden"> · +{heute.versteckt} {t('ausgeblendet')}</span>}
            </span>
          </div>

          <div className="p-4">
            {loginNoetig && (
              <div className="mb-4 rounded-xl border border-amber-700/40 bg-amber-950/30 p-4 text-sm">
                <p className="font-semibold text-amber-300"><T>Epic ist noch nicht verbunden</T></p>
              </div>
            )}
            {/* Ausfall: ehrlicher Hinweis statt der rohen Fehlermeldung - und unten kein "Keine Cups", das waere eine Behauptung. */}
            {fehler && !loginNoetig && (
              <p role="alert" className="mb-4 text-sm text-rose-400">
                <T>Die Zahlen sind gerade nicht erreichbar. Es wird gleich noch einmal versucht.</T>
              </p>
            )}

            {laedt || vergLaedt ? <LadeSchirm /> : reiter === 'katalog' ? (
              abschnitte.length ? (
                <div className="space-y-8">
                  {abschnitte.map((a) => (
                    <Abschnitt key={a.schluessel} titel={a.titel} cups={a.cups}
                      lageZu={lageZu}
                      mehr={'mehr' in a ? a.mehr : 0} mehrZeigen={() => setAeltereZeigen(true)}
                      oeffnen={oeffnen} />
                  ))}
                </div>
              ) : fehler && !cups.length ? null : (
                <p className="py-10 text-center text-sm text-slate-500"><T>Keine Cups in dieser Auswahl.</T></p>
              )
            ) : fehler && !cups.length ? null : (
              <Kalender key={status} cups={gefiltert} sprache={sprache} region={region} status={status} jetzt={jetzt}
                heuteHinweis={heute.lang} oeffnen={oeffnen} alleZeigen={() => setStatus('alle')} />
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

/* ============================================================ Abschnitte */

function Abschnitt({ titel, cups, oeffnen, lageZu, mehr = 0, mehrZeigen }: {
  titel: string; cups: Cup[];
  oeffnen: (c: Cup) => void;
  /** Der Stand je Cup fuer die gewaehlte Region - siehe lageVon. */
  lageZu: (c: Cup) => Lage;
  /** Wie viele Cups aelterer Seasons hinter "Show more" warten. */
  mehr?: number; mehrZeigen?: () => void;
}) {
  const { sprache, t } = useSprache();
  /*
   * Nach und nach zeichnen: die beendeten sind hunderte. Erst vierundzwanzig,
   * jedes Mal, wenn das Ende ins Bild kommt, vierundzwanzig mehr.
   */
  const [zahl, setZahl] = useState(24);
  const ende = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ende.current;
    if (!el || zahl >= cups.length) return;
    const b = new IntersectionObserver((e) => {
      if (e.some((x) => x.isIntersecting)) setZahl((z) => z + 24);
    }, { rootMargin: '400px' });
    b.observe(el);
    return () => b.disconnect();
  }, [zahl, cups.length]);

  return (
    <section>
      <h2 className="mb-3 flex items-center gap-3">
        <span className="rounded-lg bg-sky-500/15 px-3 py-1 text-lg font-black uppercase italic tracking-wide
                         text-sky-300 ring-1 ring-sky-500/30">
          <T>{titel}</T>
        </span>
        <span className="rounded-md bg-zinc-800 px-2 py-0.5 text-xs font-bold tabular-nums text-slate-300">
          {cups.length}
        </span>
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {cups.slice(0, zahl).map((c) => {
          const regionen = Object.keys(c.regionen);
          return (
            <article key={c.id}
              className="group overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950/70 transition hover:border-zinc-600">
              <button type="button" onClick={() => oeffnen(c)} className="block w-full text-left">
                <div className="relative aspect-video overflow-hidden bg-zinc-900">
                  <Bild c={c} klasse="h-full w-full transition duration-300 group-hover:scale-105" />
                  <div className="absolute inset-0 bg-gradient-to-t from-zinc-950/80 via-transparent to-transparent" />
                  <div className="absolute left-2 top-2"><Marke lage={lageZu(c)} t={t} /></div>
                  <span className="absolute right-2 top-2 rounded-full bg-black/70 px-2 py-0.5 text-[9px]
                                   font-semibold uppercase tracking-wider text-slate-200 ring-1 ring-white/10">
                    {c.global ? t('global') : istMobile(c) ? t('Mobile')
                      : `${regionen.length} ${t(regionen.length === 1 ? 'Region' : 'Regionen')}`}
                  </span>
                </div>
                <div className="px-3 pb-3 pt-2">
                  <h3 className="line-clamp-2 text-sm font-bold leading-snug text-slate-100">{c.titel}</h3>
                  <p className="truncate text-xs text-slate-500">{unterzeile(c, sprache, t)}</p>
                </div>
              </button>
            </article>
          );
        })}
      </div>
      {zahl < cups.length && <div ref={ende} aria-hidden className="h-px" />}
      {/* Ganz unten, wenn diese Season durch ist: die aelteren dazu. */}
      {zahl >= cups.length && mehr > 0 && mehrZeigen && (
        <div className="mt-5 flex justify-center">
          <button type="button" onClick={mehrZeigen}
            className="rounded-lg border border-zinc-700 bg-zinc-900/80 px-5 py-2.5 text-sm font-semibold
                       text-slate-200 transition hover:border-sky-500 hover:text-sky-300">
            <T>Mehr anzeigen</T>
            <span className="ml-2 text-xs font-normal text-slate-500">
              {mehr} <T>aus früheren Seasons</T>
            </span>
          </button>
        </div>
      )}
    </section>
  );
}

/* ================================================================ Kalender */

/*
 * Ein echter Kalender ueber die Zeit, Woche fuer Woche - nicht mehr nur die naechsten vierzehn Tage.
 *
 * Der Betreiber (2.12.2026): "Der Kalender sagt fuer die naechsten Tage nichts. Dann soll er die vergangenen zeigen - im Katalog sieht man die vergangenen, so
 * soll es im Kalender auch sein." Gezeigt werden drei Kalenderwochen (Montag bis Sonntag), mit "Frueher" / "Spaeter" blaettert man um je drei Wochen, "Heute"
 * springt zurueck. Unter "Alle" stehen letzte, diese und naechste Woche da (die letzten Tage also oben, heute hervorgehoben), unter "Beendet" die drei Wochen bis
 * heute, unter "Live & demnaechst" diese und die zwei folgenden. Es gelten alle Filter des Katalogs, auch der Status - je Fenster, nicht je Cup: von einem Cup mit
 * zwei Tagen steht unter "Beendet" nur der Tag, der schon vorbei ist. Ist der gezeigte Zeitraum leer, stehen die naechsten Cups davor und danach da, mit Sprung
 * in ihre Woche - statt eines leeren Kastens. Zeiten in der Ortszeit des Betrachters.
 */
const SPANNE = 3;
const WOCHE_MS = 7 * 86_400_000;

function tagesBeginn(ms: number): Date {
  const d = new Date(ms); d.setHours(0, 0, 0, 0);
  return d;
}
function montagVon(ms: number): Date {
  const d = tagesBeginn(ms);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}
/** Kalendertage weiter - ueber setDate, damit die Zeitumstellung keinen Tag verschiebt. */
function plusTage(d: Date, n: number): Date {
  const x = new Date(d); x.setDate(x.getDate() + n);
  return x;
}

interface Termin { cup: Cup; region: string; f: Fenster; stand: FensterStand }
interface TagEintrag { cup: Cup; zeiten: Termin[] }

/** Die Termine nach Tag und je Tag nach Cup, in zeitlicher Folge. */
function nachTagen(termine: Termin[]): Array<{ tag: number; cups: TagEintrag[] }> {
  const je = new Map<number, Map<string, TagEintrag>>();
  for (const x of termine) {
    const k = tagesBeginn(x.f.begin).getTime();
    const tagMap = je.get(k) ?? je.set(k, new Map()).get(k)!;
    const e = tagMap.get(x.cup.id) ?? tagMap.set(x.cup.id, { cup: x.cup, zeiten: [] }).get(x.cup.id)!;
    e.zeiten.push(x);
  }
  return [...je.entries()].sort((a, b) => a[0] - b[0])
    .map(([tag, m]) => ({
      tag,
      cups: [...m.values()]
        .map((e) => ({ ...e, zeiten: e.zeiten.sort((x, y) => x.f.begin - y.f.begin) }))
        .sort((x, y) => x.zeiten[0].f.begin - y.zeiten[0].f.begin),
    }));
}

function Kalender({ cups, sprache, region, status, jetzt, heuteHinweis, oeffnen, alleZeigen }: {
  cups: Cup[]; sprache: Sprache; region: string; status: Status; jetzt: number;
  /** Was die Filter heute wegnehmen ("+2 in anderen Regionen ...") - steht unter dem heutigen Tag. */
  heuteHinweis: string;
  oeffnen: (c: Cup) => void;
  /** Status auf "Alle" stellen - wenn unter "Live & demnaechst" nichts mehr kommt, fuehrt das zu den vergangenen. */
  alleZeigen: () => void;
}) {
  const { t } = useSprache();
  const ort = sprache === 'en' ? 'en-GB' : 'de-DE';
  // Die erste der drei Wochen, von dieser Woche aus gezaehlt.
  const basis = status === 'vorbei' ? -(SPANNE - 1) : status === 'alle' ? -1 : 0;
  const [versatz, setVersatz] = useState(0);
  const [sprung, setSprung] = useState(0);
  const heuteRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (sprung) heuteRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [sprung]);

  /** Jedes Fenster, das Region und Status durchlassen - zeitlich geordnet. */
  const termine = useMemo(() => {
    const liste: Termin[] = [];
    for (const c of cups) {
      for (const [r, fenster] of Object.entries(c.regionen)) {
        if (region !== 'alle' && !c.global && r !== region) continue;
        for (const f of fenster) {
          if (!f.begin) continue;
          const stand = standVon(f, jetzt);
          if (zeigtStatus(status, stand)) liste.push({ cup: c, region: r, f, stand });
        }
      }
    }
    return liste.sort((a, b) => a.f.begin - b.f.begin);
  }, [cups, region, status, jetzt]);

  const diese = montagVon(jetzt);
  const erste = plusTage(diese, (basis + versatz * SPANNE) * 7);
  const ende = plusTage(erste, SPANNE * 7);
  const heuteMs = tagesBeginn(jetzt).getTime();
  const imBereich = termine.filter((x) => x.f.begin >= erste.getTime() && x.f.begin < ende.getTime());
  const davor = [...termine].reverse().find((x) => x.f.begin < erste.getTime());
  const danach = termine.find((x) => x.f.begin >= ende.getTime());
  const tage = nachTagen(imBereich);
  const heuteDrin = heuteMs >= erste.getTime() && heuteMs < ende.getTime();

  /** Zur Woche eines Termins blaettern. */
  const hin = (ms: number) => {
    const w = Math.round((montagVon(ms).getTime() - diese.getTime()) / WOCHE_MS);
    setVersatz(Math.floor((w - basis) / SPANNE));
  };
  /** Ein einzelner Tag eines naechstgelegenen Cups - fuer den leeren Zeitraum. */
  const tagVon = (x: Termin) => nachTagen(termine.filter((y) => tagesBeginn(y.f.begin).getTime() === tagesBeginn(x.f.begin).getTime()))[0];
  const datum = (d: Date | number, mitJahr = false) => new Date(d)
    .toLocaleDateString(ort, { day: 'numeric', month: 'short', ...(mitJahr ? { year: 'numeric' } : {}) });

  const knopf = 'rounded-lg border border-zinc-700 bg-zinc-900/80 px-3 py-1.5 text-sm font-semibold text-slate-200 transition '
    + 'hover:border-sky-500 hover:text-sky-300 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-zinc-700 disabled:hover:text-slate-200';

  return (
    <div className="space-y-6">
      {/* ------------------------------------------- Blaettern */}
      <div className="flex items-center justify-between gap-2">
        <button type="button" className={`${knopf} shrink-0`} disabled={!davor} onClick={() => setVersatz((v) => v - 1)}>
          ← <T>Früher</T>
        </button>
        <div className="flex min-w-0 flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <span className="text-center text-xs font-bold tabular-nums text-slate-300 sm:text-sm">
            {datum(erste)} – {datum(plusTage(ende, -1), true)}
          </span>
          <button type="button" className={knopf}
            onClick={() => { setVersatz(0); setSprung((n) => n + 1); }}>
            <T>Heute</T>
          </button>
        </div>
        <button type="button" className={`${knopf} shrink-0`} disabled={!danach} onClick={() => setVersatz((v) => v + 1)}>
          <T>Später</T> →
        </button>
      </div>

      {!imBereich.length ? (
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/40 p-4">
          <p className="text-center text-sm text-slate-400"><T>In diesem Zeitraum steht nichts an.</T></p>
          {heuteDrin && heuteHinweis && (
            <p className="mt-1 text-center text-xs text-slate-500"><T>Heute</T>: {heuteHinweis}</p>
          )}
          {!davor && !danach ? (
            <div className="mt-1 text-center text-xs text-slate-500">
              <p><T>Nichts Passendes, weder davor noch danach.</T></p>
              {status !== 'alle' && (
                <button type="button" onClick={alleZeigen}
                  className="mt-3 rounded-lg border border-zinc-700 bg-zinc-900/80 px-3 py-1.5 text-sm font-semibold text-slate-200 transition hover:border-sky-500 hover:text-sky-300">
                  <T>Auch vergangene zeigen</T>
                </button>
              )}
            </div>
          ) : (
            <div className="mt-4 space-y-5">
              {([[davor, 'Zuletzt'], [danach, 'Als Nächstes']] as const).map(([x, titel]) => x && (
                <div key={titel}>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500"><T>{titel}</T></span>
                    <button type="button" onClick={() => hin(x.f.begin)}
                      className="text-xs font-semibold text-sky-400 transition hover:text-sky-300">
                      {titel === 'Zuletzt' && '← '}<T>Zur Woche</T> {datum(montagVon(x.f.begin))}{titel === 'Als Nächstes' && ' →'}
                    </button>
                  </div>
                  <TagKasten d={tagVon(x)} heuteMs={heuteMs} ort={ort} region={region} oeffnen={oeffnen} t={t} />
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        Array.from({ length: SPANNE }, (_, w) => {
          const montag = plusTage(erste, w * 7);
          const sonntag = plusTage(montag, 6);
          const naechster = plusTage(montag, 7).getTime();
          const wocheTage = tage.filter((d) => d.tag >= montag.getTime() && d.tag < naechster);
          const mitHeute = heuteMs >= montag.getTime() && heuteMs < naechster;
          // Heute steht immer da, auch ohne Cup - damit man sieht, wo man ist.
          if (mitHeute && !wocheTage.some((d) => d.tag === heuteMs)) {
            wocheTage.push({ tag: heuteMs, cups: [] });
            wocheTage.sort((a, b) => a.tag - b.tag);
          }
          return (
            <section key={montag.getTime()}>
              <h3 className="mb-3 flex items-center gap-3 border-b border-zinc-800 pb-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">
                <span className="tabular-nums">{datum(montag)} – {datum(sonntag)}</span>
                {mitHeute && <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-sky-300"><T>Diese Woche</T></span>}
              </h3>
              {wocheTage.length ? (
                <div className="space-y-5">
                  {wocheTage.map((d) => (
                    <TagKasten key={d.tag} d={d} heuteMs={heuteMs} ort={ort} region={region} oeffnen={oeffnen} t={t}
                      hinweis={d.tag === heuteMs ? heuteHinweis : ''}
                      anker={d.tag === heuteMs ? heuteRef : undefined} />
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-600"><T>In dieser Woche nichts.</T></p>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}

/** Ein Tag im Kalender: Kopf mit Datum, darunter je Cup eine Zeile mit den Startzeiten je Region. */
function TagKasten({ d, heuteMs, ort, region, oeffnen, t, hinweis = '', anker }: {
  d: { tag: number; cups: TagEintrag[] }; heuteMs: number; ort: string; region: string;
  oeffnen: (c: Cup) => void; t: (s: string) => string;
  hinweis?: string; anker?: React.RefObject<HTMLElement | null>;
}) {
  const istHeute = d.tag === heuteMs;
  const vorbei = d.tag < heuteMs;
  /*
   * Ein Tag, der ganz vorbei ist, oeffnet genau diesen Spieltag (wie die einzelnen Stufen unter "Beendet") - sonst fuehrte der Klick auf einen Cup
   * von vor zwei Wochen zu seinem naechsten Termin. Laeuft oder kommt noch etwas, wie im Katalog.
   */
  const klick = ({ cup, zeiten }: TagEintrag) => {
    if (cup.global || zeiten.some((z) => z.stand !== 'vorbei')) { oeffnen(cup); return; }
    const z = zeiten.find((x) => x.region === region) ?? zeiten.find((x) => x.region === 'EU') ?? zeiten[0];
    oeffnen({ ...cup, stufe: true, regionen: { [z.region]: [z.f] } });
  };
  return (
    <section ref={anker} className={istHeute ? '-mx-2 rounded-xl bg-sky-500/[0.06] p-2 ring-1 ring-sky-500/40' : ''}>
      <h4 className={`mb-2 flex items-center gap-2 text-sm font-black uppercase tracking-wide ${
        istHeute ? 'text-sky-300' : vorbei ? 'text-slate-400' : 'text-sky-300'}`}>
        {istHeute && <span className="rounded bg-sky-500 px-1.5 py-0.5 text-[10px] text-white">{t('Heute')}</span>}
        {new Date(d.tag).toLocaleDateString(ort, { weekday: 'long', day: '2-digit', month: 'long' })}
      </h4>
      {d.cups.length ? (
        <div className="divide-y divide-zinc-800/80 overflow-hidden rounded-xl border border-zinc-800">
          {d.cups.map((e) => (
            <button key={e.cup.id} type="button" onClick={() => klick(e)}
              className="flex w-full items-center gap-3 bg-zinc-950/60 px-3 py-2 text-left transition hover:bg-zinc-900">
              {/* Schmal ohne Bild - sonst blieb fuer den Namen kaum Platz. */}
              <span className="hidden shrink-0 sm:block">
                <Bild c={e.cup} klasse={`h-10 w-16 rounded-md ${vorbei ? 'opacity-70' : ''}`} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block line-clamp-2 text-sm font-bold leading-snug text-slate-100">{e.cup.titel}</span>
                <span className="block truncate text-xs text-slate-500">{e.cup.untertitel}</span>
              </span>
              <span className="flex max-w-[55%] flex-wrap justify-end gap-1.5">
                {e.zeiten.map((z) => (
                  <span key={`${z.region}-${z.f.windowId}-${z.f.begin}`}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] tabular-nums ${
                      z.stand === 'live' ? 'border-sky-500/60 text-white' : z.stand === 'vorbei' ? 'border-zinc-800 text-slate-500' : 'border-zinc-700 text-slate-300'}`}>
                    {z.stand === 'live' && <span className="h-1.5 w-1.5 rounded-full bg-sky-400" aria-label="Live" />}
                    <span className={`font-semibold ${regionFarbe(z.region).schrift}`}>{z.region}</span>
                    {new Date(z.f.begin).toLocaleTimeString(ort, { hour: '2-digit', minute: '2-digit' })}
                  </span>
                ))}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-zinc-800 px-3 py-3 text-sm text-slate-500">{t('Heute steht nichts an.')}</p>
      )}
      {hinweis && <p className="mt-1.5 text-xs text-slate-500">{t('Außerdem heute:')} {hinweis}</p>}
    </section>
  );
}
