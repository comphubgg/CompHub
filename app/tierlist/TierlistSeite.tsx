'use client';

import React, { useCallback, useEffect, useState, useRef } from 'react';
import { useIsMounted } from '../lib/hooks/useIsMounted';
import { useAuth } from '../lib/hooks/useAuth';
import './styles/tierlist.css';
import { getDashboardAccountName } from '../lib/userStorage';
import { STORAGE_KEYS } from './utils/constants';

// Hooks
import {
  useTierList,
  useZeigerZiehen,
  useSearch,
  useMode,
} from './hooks';
import type { Speicher } from './hooks/useTierList';
import { ohneDubletten } from './utils/dubletten';

// Services
import { dataProvider, duoService, playerService, storageService } from './services';

// Components
import { TierList, Sidebar } from './components';
import { BilderAnbieter } from './components/BilderKontext';
import { PoolPlatzhalter } from './components/PlayerPool';

// Types & Utils
import { Player, Duo } from './types';
import { generateId, getSoloKey, getDuoKey, getTrioKey, artVon } from './utils/helpers';
import { getRegionFromCountryCode, TIER_LABELS_DEFAULT, TIER_COLORS, TIER_KEYS } from './utils/constants';
import { kernname, namensSchluessel, ohneZierrat } from '@/lib/homoglyph';
import type { NamensInfo } from '@/lib/tierlistNamen';
import type { TierlistStart } from '@/lib/tierlistStart';
import { mitFotoZuerst } from '@/lib/tierlistReihenfolge';
import { fotosEintragen } from './components/BilderKontext';

/** Wo der letzte Stand der Namensauskunft im Browser liegt (nur eine Bequemlichkeit fuer den naechsten Besuch). */
const INFO_MERKER = 'comphub-tierlist-namen-v1';

/** Die Spielernamen eines Eintrags. */
type NamenTraeger = {
  isDuo?: boolean; isTrio?: boolean;
  data?: { name?: unknown; player1?: { name?: unknown }; player2?: { name?: unknown }; player3?: { name?: unknown } };
};
function namenVon(eintrag: unknown): string[] {
  const e = eintrag as NamenTraeger;
  return (e?.isDuo || e?.isTrio
    ? [e.data?.player1?.name, e.data?.player2?.name, ...(e?.isTrio ? [e.data?.player3?.name] : [])]
    : [e?.data?.name]).map((n) => String(n ?? '').trim()).filter(Boolean);
}

import T from '@/app/components/T';
import { useT } from '@/app/components/SprachProvider';
import { sichtbarerTakt } from '@/app/lib/takt';

/** Ein Spieler aus dem Startstand, wie die Kacheln ihn fuehren. */
function spielerAus(p: { name?: unknown; land?: unknown } | undefined, region: string) {
  return {
    id: generateId(), name: String(p?.name ?? ''), region,
    countryCode: p?.land ? String(p.land).toLowerCase() : 'flag-GLOBE',
  };
}

/** Die gemeinsamen Trios aus dem Startstand (lib/tierlistStart) als Pool-Eintraege. */
function trioPoolAus(trios: TierlistStart['trios']): any[] {
  return trios.map((t) => {
    const [a, b, c] = t.spieler ?? [];
    const region = String(t.region ?? 'EU');
    return {
      schluessel: t.schluessel,
      quelle: t.quelle,
      data: {
        id: `trio-${t.schluessel}`,
        player1: spielerAus(a, region), player2: spielerAus(b, region), player3: spielerAus(c, region),
        region,
        // bestaetigt oder ein Trio, das sich ausprobiert - nur bei den aktuellen Trios gesetzt.
        ...(t.status ? { status: String(t.status) } : {}),
      },
    };
  });
}

/** Solo- und Duo-Pool aus dem Startstand. */
function soloDuoPoolAus(j: Pick<TierlistStart, 'solo' | 'duo'>): { solo: any[]; duo: any[] } {
  return {
    solo: (j.solo ?? []).map((e) => spielerAus(e.spieler?.[0], e.region ?? 'EU')),
    duo: (j.duo ?? []).map((e) => ({
      id: `duo-${generateId()}`, player1: spielerAus(e.spieler?.[0], e.region ?? 'EU'), player2: spielerAus(e.spieler?.[1], e.region ?? 'EU'), region: e.region ?? 'EU',
    })),
  };
}

/**
 * TierList Page: Main tier list application
 * Complete rebuild - fixed hook order stability
 *
 * start: der Startstand (Pool, Trios, Entfernt-Liste, Namensauskunft), den der Server gleich mit der Seite schickt (app/tierlist/page.tsx,
 * lib/tierlistStart) - dann steht der Pool, sobald die Seite im Browser laeuft, ohne eine weitere Anfrage. Fehlt er (der Server hatte ihn
 * noch nicht fertig), holt die Seite ihn selbst ueber /api/tierlist-start.
 *
 * ohneSitzung: der Server sah kein Anmelde-Cookie - dann ist der Besucher ein Gast, und die Seite nimmt gleich den Gast-Stand,
 * statt erst auf die Pruefung der Anmeldung zu warten (die dauert zwei Anfragen; so lange stuende sonst die falsche Liste da).
 */
export default function TierListPage({ start = null, ohneSitzung = false }: { start?: TierlistStart | null; ohneSitzung?: boolean }) {
  // 1. Always call component state hooks in deterministic order
  const isMounted = useIsMounted();
  const { user, previewMode, loading: anmeldungLaedt } = useAuth();
  const isGuest = !user;
  /*
   * Gaeste ziehen mit (Betreiber, 1.12.2026: "signed-out guests may drag players in the tierlist").
   *
   * Ihr Stand liegt getrennt von der Konto-Liste im Browser (storageService, Gast-Stand je Modus) und geht nie zum Server.
   * Solange die Anmeldung noch geprueft wird, entscheidet der Hinweis des Servers; danach die Pruefung selbst.
   */
  const speicher: Speicher = user ? 'konto' : (anmeldungLaedt && !ohneSitzung ? 'konto' : 'gast');
  /** Steht fest, dass niemand angemeldet ist? (Waehrend der Pruefung gilt noch niemand als Gast.) */
  const gast = !user && !anmeldungLaedt;
  const speicherRef = useRef(speicher);
  speicherRef.current = speicher;

  // List initialization
  const [listId, setListId] = useState<string>('static-tierlist');

  // Core hooks
  const txt = useT();
  const { mode, switchMode } = useMode('solo');
  const MODUS_ADRESSE = { solo: 'solos', duo: 'duos', trio: 'trios' } as const;
  /** Modus wechseln und die Adresse mitziehen, damit ein Neuladen oder Teilen im selben Modus landet. */
  const modusWechseln = (m: 'solo' | 'duo' | 'trio') => {
    switchMode(m);
    try { window.history.replaceState(null, '', `/tierlist/${MODUS_ADRESSE[m]}${window.location.search}`); } catch { /* ohne Verlauf bleibt die Adresse */ }
  };
  const { searchQuery, setSearchQuery, clearSearch } = useSearch();

  // Tier list state (stabiler Hook-Aufruf)
  const tierListState = useTierList(listId, mode, speicher);

  /*
   * Ziehen und Ablegen ueber Pointer Events (hooks/useZeigerZiehen) statt
   * ueber natives HTML5-Drag. Zuverlaessig an jeder Stelle, schnell (das
   * Abbild laeuft ueber den Stil, nicht ueber den Zustand) und traegt auch
   * Finger. Ein Klick ohne Zug auf eine eingestufte Kachel holt sie zurueck
   * in den Pool.
   */
  const {
    beginnen: kachelZeigerStart,
    ziehId,
    zielStufe,
  } = useZeigerZiehen({
    platziere: (id, stufe, vorId) => tierListState.platziere(id, stufe, vorId),
    klick: (id, bereich) => { if (bereich === 'stufe') tierListState.removeEntry(id); },
  });

  const [clipboardMessage, setClipboardMessage] = useState<string | null>(null);

  /*
   * Was die Seite zu jedem gezeigten Namen weiss: Land, gepflegter Anzeigename, Konto und Foto (30.11.2026).
   *
   * Vorher holte die Seite dafuer vier ganze Verzeichnisse - das Land je Namen (/api/spieler-laender?namen=1, 10 MB), das
   * Namensverzeichnis (zweimal 620 KB), alle Profile (250 KB) und die Power-Ranking-Plaetze - und durchsuchte fuer jede
   * Flagge jeder Kachel alle Profile. Gemessen bei 10 Mbit/s und vierfach gedrosseltem Rechner: die Liste stand erst nach
   * 6-9 s still, ein wiederholter Besuch 7,5 s leer. Jetzt rechnet der Server dieselben Regeln (lib/tierlistNamen) nur fuer
   * die Namen, die hier stehen; Pool und Trios bringen ihre gleich mit (?info=1), der Rest kommt gesammelt ueber
   * /api/tierlist-namen. Der letzte Stand liegt im Browser, damit ein wiederholter Besuch sofort Flaggen und Reihenfolge hat.
   */
  // Der Merker wird gleich beim Anlegen gelesen: vor dem ersten echten Zeichnen steht ohnehin das Geruest (isMounted).
  // Was der Startstand mitbringt, gilt vor dem Merker und braucht keine Nachfrage.
  const [info, setInfo] = useState<Record<string, NamensInfo>>(() => {
    const mit = start?.info ?? {};
    if (typeof window === 'undefined') return mit;
    try {
      const roh = window.localStorage.getItem(INFO_MERKER);
      const alt = roh ? JSON.parse(roh) as Record<string, NamensInfo> : null;
      return alt && typeof alt === 'object' ? { ...alt, ...mit } : mit;
    } catch { return mit; /* ohne Merker wird nachgefragt */ }
  });
  const infoGefragt = useRef<Set<string>>(new Set(Object.keys(start?.info ?? {})));
  const infoErgaenzen = useCallback((neu: Record<string, NamensInfo> | undefined) => {
    if (!neu || !Object.keys(neu).length) return;
    for (const n of Object.keys(neu)) infoGefragt.current.add(n);
    setInfo((alt) => ({ ...alt, ...neu }));
  }, []);
  // Den Stand merken - verzoegert, damit das Schreiben nicht beim Laden mitlaeuft.
  useEffect(() => {
    if (!Object.keys(info).length) return;
    const uhr = window.setTimeout(() => {
      // Nur, was in der Liste steht - der Merker waechst sonst mit jedem je gesehenen Namen.
      const behalten: Record<string, NamensInfo> = {};
      for (const e of tierListState.entries) for (const n of namenVon(e)) if (info[n]) behalten[n] = info[n];
      try { window.localStorage.setItem(INFO_MERKER, JSON.stringify(behalten)); } catch { /* voll oder gesperrt - dann ohne */ }
    }, 1500);
    return () => window.clearTimeout(uhr);
  }, [info, tierListState.entries]);
  /** Fuer diese Namen nachfragen (frisch: nach einer Aenderung durch den Admin am Server neu lesen). */
  const infoLaden = useCallback(async (namen: string[], frisch = false) => {
    const liste = [...new Set(namen.map((n) => String(n ?? '').trim()).filter(Boolean))];
    if (!liste.length) return;
    for (const n of liste) infoGefragt.current.add(n);
    try {
      const r = await fetch('/api/tierlist-namen', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ namen: liste, ...(frisch ? { frisch: true } : {}) }),
      });
      const j = await r.json() as { info?: Record<string, NamensInfo> };
      // Auch Namen ohne Treffer eintragen: dann gilt der Name als geklaert (keine Flagge, kein Foto).
      infoErgaenzen(Object.fromEntries(liste.map((n) => [n, j.info?.[n] ?? {}])));
    } catch {
      // Beim naechsten Anlauf noch einmal versuchen.
      for (const n of liste) infoGefragt.current.delete(n);
    }
  }, [infoErgaenzen]);
  /** Die Profile nur dort, wo sie gebraucht werden: beim Pflegen durch den Admin (die uebrigen Angaben gehen mit). */
  const profilVon = useCallback(async (name: string) => {
    const schluessel = String(name ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
    try {
      const j = await (await fetch('/api/spieler-profile?anzeigenamen=1', { cache: 'no-store' })).json();
      return Object.values((j?.profile ?? {}) as Record<string, { land?: string; name?: string; namen?: string[]; anzeige?: string; x?: string; region?: string }>)
        .find((pr) => [...(pr.namen ?? []), pr.name ?? '', pr.anzeige ?? '']
          .some((n) => String(n).toLowerCase().replace(/[^a-z0-9]/g, '') === schluessel));
    } catch { return undefined; }
  }, []);

  /**
   * Die Herkunft eines Spielers festhalten.
   *
   * Geschrieben wird ins Profil und nicht in den Tierlist-Eintrag: dieselbe
   * Flagge steht dann auch im Leaderboard und auf den Turnierkarten. Die
   * uebrigen gepflegten Angaben gehen mit, sonst faellt beim Setzen einer
   * Flagge das X-Konto weg.
   */
  const landSetzen = useCallback(async (name: string, land: string) => {
    const sauber = String(name ?? '').trim();
    if (!sauber) return;
    const vorher = await profilVon(sauber);

    await fetch('/api/spieler-profile', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: sauber,
        land: land.toUpperCase(),
        x: (vorher as any)?.x ?? '',
        region: (vorher as any)?.region ?? '',
        anzeige: vorher?.anzeige ?? '',
      }),
    });
    // Alle gezeigten Namen frisch nachschlagen - die Aenderung kann ueber das Konto auch andere Schreibweisen treffen.
    await infoLaden([...Object.keys(info), sauber], true);
  }, [profilVon, infoLaden, info]);

  /**
   * Den Anzeigenamen zu einem Spieler festhalten - fuer alle.
   *
   * Genau wie bei der Flagge wird ins Profil geschrieben und nicht in den
   * Tierlist-Eintrag. Das hat zwei Gruende:
   *
   * 1. Es gilt ueberall. Der Betreiber wollte, "wenn ich als Admin die Duos
   *    umbenenne, dann wird das umbenannt fuer jeden" - und zwar nicht nur
   *    hier, sondern auch dort, wo derselbe Spieler sonst auftaucht.
   * 2. Der echte Turniername bleibt stehen. An ihm haengen die Flagge, der
   *    Platz aus den Power Rankings und das Zusammenlegen von Dubletten.
   *    Wuerde er ueberschrieben, waere der Spieler danach nicht mehr
   *    zuzuordnen - und ein zweites Umbenennen haette keinen Anker mehr.
   */
  const nameSetzen = useCallback(async (rohName: string, anzeige: string) => {
    const sauber = String(rohName ?? '').trim();
    const neu = String(anzeige ?? '').trim();
    if (!sauber) return;
    const vorher = await profilVon(sauber);

    await fetch('/api/spieler-profile', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: sauber,
        // Derselbe Name wie vorher heisst: die Abweichung ist aufgehoben.
        anzeige: neu === sauber ? '' : neu,
        land: (vorher as any)?.land ?? '',
        x: (vorher as any)?.x ?? '',
        region: (vorher as any)?.region ?? '',
      }),
    });
    // Alle gezeigten Namen frisch nachschlagen - die Aenderung kann ueber das Konto auch andere Schreibweisen treffen.
    await infoLaden([...Object.keys(info), sauber], true);
  }, [profilVon, infoLaden, info]);

  /** Ein Eintrag der Namensauskunft - genau unter dem Namen, sonst unter dem Namen ohne Leerraum aussen. */
  const infoVon = useCallback((name: string): NamensInfo | undefined => {
    const roh = String(name ?? '');
    return info[roh] ?? info[roh.trim()];
  }, [info]);

  /**
   * Der gepflegte Anzeigename zu einem Turniernamen, falls es einen gibt.
   *
   * Die Regeln sind dieselben wie vorher hier (erst das Profil, das den Namen fuehrt, dann ueber das Konto - "hvk pixie 67"
   * findet so "Pixie"); sie laufen jetzt auf dem Server (lib/tierlistNamen), die Seite liest nur das Ergebnis.
   */
  const anzeigeVon = useCallback((name: string): string | undefined => infoVon(name)?.a, [infoVon]);

  /*
   * Das Konto je Namensschluessel fuer das Zusammenlegen von Dubletten (utils/dubletten) - aus derselben Auskunft.
   * Mehrdeutige Namen liefert der Server gar nicht erst aus; sie bleiben beim Namensvergleich.
   */
  const { setzeKonten } = tierListState;
  useEffect(() => {
    const konten: Record<string, string> = {};
    for (const [n, i] of Object.entries(info)) if (i.k) konten[namensSchluessel(n)] = i.k;
    setzeKonten(konten);
  }, [info, setzeKonten]);

  /**
   * Die Flagge zu einem Namen.
   *
   * Zuerst das gepflegte Profil - was von Hand eingetragen wurde, gilt.
   * Findet sich dort nichts, greift die Namensliste der Schnittstelle: sie
   * kennt zu 3538 Konten ein Land aus der Szene-Quelle und rechnet sie auf
   * alle Namen um, unter denen ein Konto je angetreten ist.
   *
   * Vorher endete die Suche beim gepflegten Profil - rund 235 Spieler hatten
   * damit eine Flagge, alle uebrigen keine, obwohl ihr Land laengst bekannt
   * war.
   *
   * Mehrdeutige Namen liefert die Schnittstelle gar nicht erst aus. Sie
   * bleiben ohne Flagge, statt eine falsche zu bekommen.
   */
  /*
   * Wen der Betreiber aus der Tierlist genommen hat.
   *
   * Jede Tierlist gehoert einem Konto und wird als Ganzes gespeichert. Loescht
   * der Betreiber ein Duo bei sich, verschwindet es deshalb nur aus seiner
   * eigenen Liste - in den gespeicherten Listen der anderen steht es weiter.
   * Diese gemeinsame Liste ist die Antwort darauf: was hier drinsteht, blendet
   * jede Ansicht aus, egal wem sie gehoert.
   */
  // Kommt mit dem Startstand (lib/tierlistStart); ohne bleibt alles sichtbar - besser als eine leere Liste.
  const [entfernt, setEntfernt] = useState<Set<string>>(() => new Set(start?.entfernt ?? []));

  /** Der Schluessel, unter dem ein Eintrag in der Entfernt-Liste steht. */
  const entfernSchluessel = useCallback((entry: any): string => (
    entry?.isTrio ? getTrioKey(entry.data)
      : entry?.isDuo ? getDuoKey(entry.data as any) : getSoloKey(entry?.data)
  ), []);

  /*
   * Die gemeinsamen Trios - fuer jedes Konto dieselben.
   *
   * Trios sind fuer 2027 der Hauptmodus. Der Betreiber (29.9.2026): die
   * Trios aus dem Performance Cup "automatisch generieren mit Flagge",
   * "immer wieder updaten", und was er selbst hinzufuegt, "speichert es die
   * fuer immer und ueberall". /api/tierlist-trios fuehrt beides: was der
   * stuendliche Lauf aus den Trio-Spieltagen rechnet und was der Admin
   * angelegt hat.
   *
   * Anders als bei Solos und Duos steht damit auch in einer frischen Liste
   * schon etwas. Die Trios landen im Pool, nie in einer Stufe - einsortiert
   * wird von Hand.
   */
  const [trioPool, setTrioPool] = useState<any[] | null>(() => (start ? trioPoolAus(start.trios ?? []) : null));
  const trioPoolSchluessel = React.useMemo(
    () => new Set((trioPool ?? []).map((t) => t.schluessel)), [trioPool]);

  /*
   * Die Flagge zu einem Namen: erst das gepflegte Profil, dann die Szene-Quelle ueber alle Namen eines Kontos - dieselben
   * Regeln wie vorher, jetzt auf dem Server (lib/tierlistNamen). Mehrdeutige Namen bleiben ohne Flagge.
   */
  const landVon = useCallback((name: string): string | undefined => infoVon(name)?.l, [infoVon]);
  const [cloudSaveMessage, setCloudSaveMessage] = useState<string | null>(null);
  /** Ist die Antwort von /api/tierlists da (oder gescheitert)? Vorher steht nie "leer" da. */
  const [kontoGeprueft, setKontoGeprueft] = useState(false);
  /*
   * Eine Liste unter einem Titel ablegen.
   *
   * Der Betreiber (2.10.2026): oben links ein Speichern-Knopf im Stil von Duos,
   * Solo und Trios; nach dem Druck einen Titel eingeben ("Solos 22. 2026"), und
   * wenn es geklappt hat, steht gruen "Gespeichert". Im Archiv liegen dann
   * mehrere Listen, und jede oeffnet direkt im richtigen Modus.
   */
  const [ablegenOffen, setAblegenOffen] = useState(false);
  const [ablegenTitel, setAblegenTitel] = useState('');
  const [ablegenStand, setAblegenStand] = useState<'ok' | 'fehler' | 'anmelden' | null>(null);
  const [uploadStatusMessage, setUploadStatusMessage] = useState<string | null>(null);
  const [isCloudSaving, setIsCloudSaving] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [showImportTextArea, setShowImportTextArea] = useState(false);
  const [importText, setImportText] = useState('');
  const isInitialCloudSave = useRef(true);
  /** Laeuft gerade die Uebernahme des Gast-Standes? Dann wartet das automatische Sichern (siehe unten). */
  const gastUebernahmeLaeuft = useRef(false);
  const uploadStatusTimer = useRef<number | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const currentUser = user?.name?.trim().toLowerCase() || '';

  /*
   * Fehlende Trios aus dem gemeinsamen Pool in die eigene Liste holen.
   *
   * Nur im Trio-Modus und nur, was noch nicht darin steht. Die Liste kann
   * nach dem Laden noch vom Server ersetzt werden - dann fehlen sie wieder,
   * und dieser Schritt holt sie erneut. Einsortiert wird nichts: alles
   * landet ohne Stufe im Pool.
   */
  useEffect(() => {
    if (mode !== 'trio' || !trioPool?.length) return;
    const da = new Set(tierListState.entries
      .filter((e: any) => e.isTrio).map((e: any) => getTrioKey(e.data)));
    const neu = trioPool.filter((t) => t.schluessel && !da.has(t.schluessel) && !entfernt.has(t.schluessel));
    if (!neu.length) return;
    tierListState.addEntries(neu.map((t) => ({ id: generateId(), data: t.data, vonPool: true })));
  }, [mode, trioPool, tierListState.entries, entfernt, isGuest]);

  /*
   * Alte Trios aus der eigenen Liste raeumen.
   *
   * Der Betreiber (12.10.2026): "alle alten anderen Trios" raus, es standen "viel zu viele Leute" darin. Was aus dem
   * Pool in die Liste kam (vonPool) und dort nicht mehr im Pool steht, geht wieder - aber nur, wenn es noch ohne Stufe
   * im Pool liegt. Wer ein altes Trio selbst eingestuft hat, behaelt es; das ist seine Arbeit.
   */
  useEffect(() => {
    if (mode !== 'trio' || isGuest || !trioPool?.length) return;
    const alt = new Set<string>();
    for (const e of tierListState.entries as any[]) {
      if (e.isTrio && e.vonPool && !e.tier && !trioPoolSchluessel.has(getTrioKey(e.data))) alt.add(e.id);
    }
    if (alt.size) tierListState.loescheEintraege(alt);
  }, [mode, isGuest, trioPool, trioPoolSchluessel, tierListState.entries]);

  /*
   * Solos und Duos aus dem gemeinsamen Pool (app/api/tierlist-pool, 30.10.2026) - wie die Trios. Die alte Spielerliste hing an der Supabase-Datenbank,
   * die nicht mehr antwortet; Solo und Duo standen deshalb oft leer, abgemeldet immer ("auch wenn man ausgeloggt ist, soll da Leute drin sein").
   * Auch Gaeste bekommen den Pool zum Einsortieren - selbst anlegen koennen sie weiterhin nicht (createDisabled).
   */
  const [soloDuoPool, setSoloDuoPool] = useState<{ solo: any[]; duo: any[] } | null>(() => (start ? soloDuoPoolAus(start) : null));

  /*
   * Der Startstand in einer Anfrage (30.11.2026, /api/tierlist-start) - statt Pool Solo, Pool Duo, Trios und Entfernt-Liste einzeln.
   * Normalerweise liegt er schon der Seite bei (start); geholt wird er nur, wenn er dort fehlte, und nach einer Aenderung durch den
   * Admin (frisch: am Server neu gerechnet). Scheitert es zweimal, gilt der Pool als leer, damit nicht ewig Platzhalter stehen.
   */
  const startLaden = useCallback(async (frisch = false) => {
    for (let versuch = 0; versuch < 2; versuch++) {
      try {
        const r = await fetch(`/api/tierlist-start${frisch ? '?frisch=1' : ''}`, frisch ? { cache: 'no-store' } : undefined);
        if (!r.ok) throw new Error(String(r.status));
        const j = await r.json() as Partial<TierlistStart>;
        infoErgaenzen(j.info);
        if (Array.isArray(j.trios)) setTrioPool(trioPoolAus(j.trios));
        setSoloDuoPool(soloDuoPoolAus({ solo: j.solo ?? [], duo: j.duo ?? [] }));
        if (Array.isArray(j.entfernt)) setEntfernt(new Set(j.entfernt));
        return;
      } catch {
        if (versuch === 0) await new Promise((r) => { window.setTimeout(r, 2500); });
      }
    }
    setSoloDuoPool((alt) => alt ?? { solo: [], duo: [] });
  }, [infoErgaenzen]);
  useEffect(() => {
    if (!start) void startLaden();
    // Nur beim Oeffnen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!soloDuoPool || (mode !== 'solo' && mode !== 'duo')) return;
    const vorhanden = new Set(tierListState.entries
      .filter((e: any) => !e.isTrio && (mode === 'duo' ? e.isDuo : !e.isDuo))
      .map((e: any) => (mode === 'duo' ? getDuoKey(e.data) : getSoloKey(e.data))));
    const kandidaten = mode === 'duo' ? soloDuoPool.duo : soloDuoPool.solo;
    const neu = kandidaten.filter((d: any) => {
      const k = mode === 'duo' ? getDuoKey(d) : getSoloKey(d);
      return k && !vorhanden.has(k) && !entfernt.has(k);
    });
    if (neu.length) { tierListState.addEntries(neu.map((d: any) => ({ id: generateId(), data: d, vonPool: true }))); return; }
    // Was aus dem Pool kam, dort nicht mehr steht und noch nicht einsortiert ist, geht wieder (z. B. Duos mit gekuerzten Konto-Ids statt Namen).
    const imPool = new Set(kandidaten.map((d: any) => (mode === 'duo' ? getDuoKey(d) : getSoloKey(d))));
    const alt = new Set<string>();
    for (const e of tierListState.entries as any[]) {
      if (e.vonPool && !e.tier && !e.isTrio && (mode === 'duo' ? e.isDuo : !e.isDuo)
        && !imPool.has(mode === 'duo' ? getDuoKey(e.data) : getSoloKey(e.data))) alt.add(e.id);
    }
    if (alt.size) tierListState.loescheEintraege(alt);
  }, [mode, soloDuoPool, tierListState.entries, entfernt]);

  /*
   * Namen, zu denen noch keine Auskunft vorliegt - gesammelt in einer Nachfrage.
   *
   * Erst wenn der Pool da ist: er bringt die Auskunft fuer seine Spieler selbst mit, gefragt wird nur nach dem Rest (selbst
   * Angelegtes, aeltere Eintraege der eigenen Liste). Was aus dem Browser-Merker stammt, wird dabei einmal je Besuch erneuert.
   */
  useEffect(() => {
    if (!soloDuoPool) return;
    const fehlen = new Set<string>();
    for (const e of tierListState.entries as any[]) {
      for (const n of namenVon(e)) if (!infoGefragt.current.has(n)) fehlen.add(n);
    }
    if (!fehlen.size) return;
    const uhr = window.setTimeout(() => { void infoLaden([...fehlen]); }, 150);
    return () => window.clearTimeout(uhr);
  }, [soloDuoPool, tierListState.entries, infoLaden]);

  /*
   * Die Fotos aus der Auskunft gleich in den Foto-Speicher der Kacheln (components/BilderKontext) - unter dem rohen und dem
   * angezeigten Namen, so wie die Kachel nachschlaegt. Im Foto-Modus braucht es dann fuer diese Namen keine eigene Nachfrage.
   */
  useEffect(() => {
    const fotos: Record<string, string | null> = {};
    for (const [n, i] of Object.entries(info)) {
      fotos[n] = i.b ?? null;
      fotos[i.a || ohneZierrat(kernname(n)).trim() || n] = i.b ?? null;
    }
    fotosEintragen(fotos);
  }, [info]);

  // Static list ID Sync
  useEffect(() => {
    setListId('static-tierlist');
  }, []);

  // Try to load shared cloud-stored tierlists and apply them if present
  useEffect(() => {
    const getLocalLatestUpdatedAt = () => {
      const localLists = storageService.getTierLists();
      return localLists.reduce((max: number, list: any) => {
        // Eine leere Liste ist kein Stand, den es zu bewahren gaebe.
        //
        // Beim ersten Aufruf legt der Browser eine leere Liste mit dem
        // Zeitstempel von jetzt an. Zaehlte die mit, waere der lokale Stand
        // immer neuer als der offizielle - ein frischer Besucher bekaeme die
        // gepflegte Tierlist nie zu sehen, obwohl sie vorliegt.
        if (!Array.isArray(list.entries) || list.entries.length === 0) return max;
        /*
         * Dasselbe fuer eine Liste, in der nur der Pool steht (nichts eingestuft, nichts selbst angelegt).
         *
         * Kommt der Pool vor der Liste vom Konto an - seit die Seite schnell ist, die Regel (30.11.2026 gemessen) -, fuellt er die
         * leere Liste mit dem Zeitstempel von jetzt. Zaehlte das mit, galt der Stand auf dem Konto als aelter und die eigene
         * Tierlist erschien auf einem neuen Geraet nie.
         */
        if (!list.entries.some((e: any) => e?.tier || !e?.vonPool)) return max;
        return Math.max(max, list.updatedAt || 0);
      }, 0);
    };

    const tryLoadCloud = async () => {
      // Ein Gast hat keine Liste auf dem Server - nicht nachfragen (auch nicht jede Minute).
      if (speicherRef.current === 'gast') { setKontoGeprueft(true); return; }
      try {
        const response = await fetch('/api/tierlists', { cache: 'no-store' });
        if (!response.ok) return;

        const data = await response.json();
        const cloudLists = Array.isArray(data?.lists)
          ? (data.lists as Array<{ updatedAt?: number; listId?: string; entries?: any[] }>)
          : [];
        if (cloudLists.length === 0) return;

        const localLists = storageService.getTierLists();
        const cloudLatestUpdatedAt = cloudLists.reduce((max: number, list) => Math.max(max, list.updatedAt || 0), 0);
        const localLatestUpdatedAt = getLocalLatestUpdatedAt();
        if (cloudLatestUpdatedAt <= localLatestUpdatedAt) return;

        const mergedLists = cloudLists.map(cloudList => {
          const localList = localLists.find(list => list.listId === cloudList.listId);
          const filteredCloudEntries = Array.isArray(cloudList.entries) ? cloudList.entries : [];
          // Was beim Konto schon gesichert ist, steht nicht zweimal da.
          const localOnlyEntries = Array.isArray(localList?.entries)
            ? localList.entries.filter((entry: any) => entry.localOnly
              && !filteredCloudEntries.some((c: any) => c?.id === entry.id))
            : [];
          return {
            ...cloudList,
            entries: [...filteredCloudEntries, ...localOnlyEntries],
            /*
             * Selbst vergebene Stufennamen ueberleben das Zusammenfuehren.
             *
             * Vorher gewann hier immer die offizielle Liste, und wer seine
             * Stufen umbenannt hatte, fand beim naechsten Laden wieder
             * S A B C D E F vor. Wer nie etwas umbenannt hat, bekommt
             * weiterhin die offiziellen Namen - also die des Admins.
             */
            ...((localList as { eigeneStufen?: boolean; tierLabels?: unknown })
              ?.eigeneStufen
              ? {
                tierLabels: (localList as { tierLabels?: unknown }).tierLabels,
                eigeneStufen: true,
              }
              : {}),
          };
        });

        const preservedLocalLists = localLists
          .filter(localList => !mergedLists.some(cloudList => cloudList.listId === localList.listId))
          .map(localList => ({
            ...localList,
            entries: Array.isArray(localList.entries)
              ? localList.entries.filter((entry: any) => entry.localOnly)
              : [],
          }));

        storageService.saveTierLists([...mergedLists, ...preservedLocalLists] as any);
        // Aus dem Archiv geoeffnet: die dort gewaehlte Liste, wenn es sie gibt.
        const wunsch = new URLSearchParams(window.location.search).get('liste');
        const nextListId = (wunsch && cloudLists.some((l) => l.listId === wunsch) ? wunsch : null)
          || data?.currentListId || cloudLists[0].listId;
        storageService.setCurrentListId(nextListId);
        setListId(nextListId);
        // Eine aus dem Archiv geoeffnete Liste kommt in dem Modus, in dem sie gespeichert wurde.
        const gewaehlt = wunsch ? (cloudLists as Array<{ listId?: string; modus?: string }>).find((l) => l.listId === wunsch) : undefined;
        if (gewaehlt?.modus === 'solo' || gewaehlt?.modus === 'duo' || gewaehlt?.modus === 'trio') {
          if (!/\/tierlist\/(solos|duos|trios)/.test(window.location.pathname)) switchMode(gewaehlt.modus);
        }
        window.dispatchEvent(new Event('tierlist-cloud-sync'));
      } catch (err) {
        // ignore
      } finally {
        // Ab hier steht fest, was auf dem Konto liegt - erst dann darf "leer" dastehen (siehe laedtNoch).
        setKontoGeprueft(true);
      }
    };

    void tryLoadCloud();

    // Frueher alle fuenf Sekunden, auch in verborgenen Tabs. Eine Tierlist
    // aendert man in diesem Tab; aus einem anderen Geraet reicht eine Minute.
    const stopp = sichtbarerTakt(() => { void tryLoadCloud(); }, 60_000);

    return () => {
      stopp();
    };
  }, []);

  // Der Modus aus der Adresse (/tierlist/trios) - einmal beim Oeffnen.
  useEffect(() => {
    const pfad = window.location.pathname;
    const wunsch = new URLSearchParams(window.location.search).get('modus');
    const m = /\/tierlist\/trios/.test(pfad) || wunsch === 'trio' ? 'trio'
      : /\/tierlist\/duos/.test(pfad) || wunsch === 'duo' ? 'duo'
        : /\/tierlist\/solos/.test(pfad) || wunsch === 'solo' ? 'solo' : null;
    if (m) switchMode(m);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Check admin status via API
  useEffect(() => {
    const checkAdminStatus = async () => {
      try {
        const response = await fetch('/api/auth/check-admin', {
          cache: 'no-store',
          credentials: 'same-origin',
        });
        if (response.ok) {
          const data = await response.json();
          setIsAdmin(data.isAdmin === true);
          return;
        }
        setIsAdmin(false);
      } catch (error) {
        console.warn('Failed to check admin status:', error);
        const isLocalDev = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
        if (isLocalDev) {
          const dashboardName = getDashboardAccountName();
          setIsAdmin((user?.name || '').toLowerCase() === 'admin-juanito' || dashboardName === 'admin-juanito');
        } else {
          setIsAdmin(false);
        }
      }
    };

    checkAdminStatus();
  }, [user]);

  /*
   * Wer auf seinem Konto speichern darf: der Admin und jeder Angemeldete.
   *
   * Der Betreiber (1.10.2026): jeder Nutzer soll ein privates Archiv im
   * Dashboard haben, und dort stehen auch seine Tierlists. Dafuer muessen sie
   * auf dem Konto liegen - vorher sicherte sich nur der Admin, alle anderen
   * hatten ihre Liste nur in diesem Browser. Die Ablage ist je Konto
   * (/api/tierlists), niemand sieht die Liste eines anderen.
   */
  const darfSpeichern = isAdmin || !isGuest;

  /** Eine Kopie des Standes unter einem Titel ablegen - sie landet im Archiv. */
  const unterTitelAblegen = async () => {
    const titel = ablegenTitel.trim().slice(0, 80);
    if (!titel) return;
    if (!darfSpeichern) { setAblegenStand('anmelden'); return; }
    const alle = storageService.getTierLists();
    const kopie = {
      listId: `liste-${Date.now().toString(36)}`,
      listName: titel,
      /* Der Modus, in dem sie gespeichert wurde: das Archiv oeffnet sie dort. */
      modus: mode,
      tierLabels: JSON.parse(JSON.stringify(tierListState.tierLabels)),
      entries: JSON.parse(JSON.stringify(tierListState.entries)),
      eigeneStufen: true,
      updatedAt: Date.now(),
    };
    storageService.saveTierLists([...alle, kopie]);
    const ok = await saveTierlistsToCloud();
    setAblegenStand(ok ? 'ok' : 'fehler');
    if (ok) { setAblegenTitel(''); window.setTimeout(() => { setAblegenStand(null); setAblegenOffen(false); }, 3500); }
  };

  const saveTierlistsToCloud = async (): Promise<boolean> => {
    if (!darfSpeichern) {
      setCloudSaveMessage('Sign in to save your tierlist');
      return false;
    }

    setCloudSaveMessage(null);
    setIsCloudSaving(true);

    try {
      const lists = storageService.getTierLists();
      const currentListId = storageService.getCurrentListId();
      // Beim Admin ohne die nur lokalen Eintraege (sein Stand ist die offizielle Liste);
      // bei allen anderen ist die ganze Liste ihre eigene und wird vollstaendig gesichert.
      const sharedLists = isAdmin ? lists.map((list: any) => ({
        ...list,
        entries: Array.isArray(list.entries)
          ? list.entries.filter((entry: any) => !entry.localOnly)
          : [],
      })) : lists;
      const response = await fetch('/api/tierlists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lists: sharedLists, currentListId }),
      });
      const result = await response.json();

      if (!response.ok || !result?.success) {
        const error = result?.error || 'Cloud save failed';
        setCloudSaveMessage(`Cloud save failed: ${error}`);
        return false;
      }

      setCloudSaveMessage('Global tierlist saved successfully');
      return true;
    } catch (error: any) {
      setCloudSaveMessage(`Cloud save failed: ${error?.message || 'unknown error'}`);
      return false;
    } finally {
      setIsCloudSaving(false);
      window.setTimeout(() => setCloudSaveMessage(null), 4000);
    }
  };

  useEffect(() => {
    if (!darfSpeichern) return;
    if (isInitialCloudSave.current) {
      isInitialCloudSave.current = false;
      return;
    }

    // Eine leere Liste wird nie hochgeschrieben.
    //
    // Beim Aufruf steht der Zustand kurz auf leer, bis die offizielle Liste
    // eintrifft. Lief in diesem Moment das automatische Sichern los, schrieb
    // ein einziger geoeffneter Reiter die gepflegte Liste fuer alle weg -
    // genau so sind schon einmal Hunderte Eintraege verschwunden. Leeren
    // laesst sich die Liste weiterhin, aber nur ueber "Reset", das
    // ausdruecklich sichert.
    if (!tierListState.entries.length) return;

    const timeout = window.setTimeout(() => {
      // Sonst kaeme der Stand von vor der Uebernahme womoeglich nach ihr an; danach wird ohnehin neu gesichert.
      if (gastUebernahmeLaeuft.current) return;
      void saveTierlistsToCloud();
    }, 1000);

    return () => window.clearTimeout(timeout);
  }, [darfSpeichern, tierListState.entries, tierListState.tierLabels, tierListState.listName]);

  /*
   * Nach dem Anmelden: den Stand, den man als Gast gezogen hat, aufs Konto holen (Betreiber, 1.12.2026).
   *
   * Nur wenn das Konto noch keine eigene Liste hat - also nichts eingestuft und nichts selbst angelegt (eine Liste, in der nur
   * der Pool steht, zaehlt nicht; die entsteht schon beim blossen Oeffnen). Hat das Konto eine, bleibt sie, wie sie ist: nichts
   * wird still ueberschrieben, und auch der Gast-Stand im Browser bleibt liegen. Kam der Gast ueber "Save" zur Anmeldung, sagt
   * die Seite ihm, was geschah.
   */
  const [gastMeldung, setGastMeldung] = useState<'uebernommen' | 'behalten' | 'fehler' | null>(null);
  const gastGeprueft = useRef(false);
  useEffect(() => {
    if (anmeldungLaedt || !user || gastGeprueft.current) return;
    gastGeprueft.current = true;
    let vonSpeichern = false;
    try {
      vonSpeichern = window.localStorage.getItem(STORAGE_KEYS.GAST_ANMELDEN) === '1';
      window.localStorage.removeItem(STORAGE_KEYS.GAST_ANMELDEN);
    } catch { /* ohne Merker keine Meldung */ }
    const gastEintraege = storageService.getGastEintraege();
    if (!gastEintraege.some((e: any) => e?.tier)) return;
    gastUebernahmeLaeuft.current = true;
    void (async () => {
      try {
        const antwort = await fetch('/api/tierlists', { cache: 'no-store' });
        const daten = await antwort.json().catch(() => null);
        if (!antwort.ok || !daten?.angemeldet) return;
        const listen: any[] = Array.isArray(daten.lists) ? daten.lists : [];
        const hauptId: string = daten.currentListId || 'static-tierlist';
        const haupt = listen.find((l) => l?.listId === hauptId);
        const eigene = (Array.isArray(haupt?.entries) ? haupt.entries : []) as any[];
        if (eigene.some((e) => e?.tier || !e?.vonPool)) {
          if (vonSpeichern) setGastMeldung('behalten');
          return;
        }
        // Gast-Stand vorn: beim Zusammenlegen gewinnt der eingestufte Eintrag; die Pool-Eintraege des Kontos bleiben dabei
        // (sonst lehnte der Server das Sichern ab - es saehe aus, als verschwaenden auf einmal die meisten Eintraege).
        const uebernommen = {
          ...(haupt ?? {}),
          listId: hauptId,
          listName: haupt?.listName || 'Tierlist',
          tierLabels: haupt?.tierLabels || { ...TIER_LABELS_DEFAULT },
          entries: ohneDubletten([...gastEintraege, ...eigene]),
          updatedAt: Date.now(),
        };
        const alle = [...listen.filter((l) => l?.listId !== hauptId), uebernommen];
        const gesichert = await fetch('/api/tierlists', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lists: alle, currentListId: hauptId }),
        });
        const ergebnis = await gesichert.json().catch(() => null);
        if (!gesichert.ok || !ergebnis?.success) { setGastMeldung('fehler'); return; }
        storageService.saveTierLists(alle);
        storageService.setCurrentListId(hauptId);
        setListId(hauptId);
        window.dispatchEvent(new Event('tierlist-cloud-sync'));
        setGastMeldung('uebernommen');
      } catch {
        setGastMeldung('fehler');
      } finally {
        gastUebernahmeLaeuft.current = false;
      }
    })();
  }, [anmeldungLaedt, user]);
  useEffect(() => {
    if (!gastMeldung) return;
    const uhr = window.setTimeout(() => setGastMeldung(null), 12000);
    return () => window.clearTimeout(uhr);
  }, [gastMeldung]);

  /** Zur Anmeldung und danach zurueck in die Tierlist, im selben Modus. */
  const anmeldeZiel = (): string => {
    const pfad = typeof window !== 'undefined' ? window.location.pathname : '';
    return `/sign-in?weiter=${encodeURIComponent(/^\/tierlist(\/(solos|duos|trios))?$/.test(pfad) ? pfad : '/tierlist')}`;
  };
  const zurAnmeldung = () => {
    try { window.localStorage.setItem(STORAGE_KEYS.GAST_ANMELDEN, '1'); } catch { /* dann ohne Meldung danach */ }
  };

  const readFileAsText = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(file);
    });
  };

  const exportTierData = async () => {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      listName: tierListState.listName,
      listId,
      entries: tierListState.entries.map((entry: any) => {
        if (entry.isTrio) {
          const t = entry.data as any;
          return {
            type: 'trio',
            tier: entry.tier,
            region: t.region,
            players: [t.player1, t.player2, t.player3].map((p: any) => ({
              name: p?.name, region: p?.region, countryCode: p?.countryCode,
            })),
          };
        }
        if (entry.isDuo) {
          const duo = entry.data as Duo;
          return {
            type: 'duo',
            tier: entry.tier,
            region: duo.region,
            player1: {
              name: duo.player1.name,
              region: duo.player1.region,
              countryCode: duo.player1.countryCode,
              twitterHandle: duo.player1.twitterHandle,
            },
            player2: {
              name: duo.player2.name,
              region: duo.player2.region,
              countryCode: duo.player2.countryCode,
              twitterHandle: duo.player2.twitterHandle,
            },
            isGlobal: duo.isGlobal,
          };
        }

        const player = entry.data as Player;
        return {
          type: 'solo',
          tier: entry.tier,
          name: player.name,
          region: player.region,
          countryCode: player.countryCode,
          twitterHandle: player.twitterHandle,
          isGlobal: player.isGlobal,
        };
      }),
    };

    const exportText = JSON.stringify(payload, null, 2);
    const blob = new Blob([exportText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const fileName = `tierlist-${new Date().toISOString().slice(0, 10)}.json`;
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setClipboardMessage(`Tierlist saved as ${fileName}`);
  };

  const importTierData = async (jsonText: string): Promise<boolean> => {
    if (previewMode || isGuest) {
      setClipboardMessage('Please log in as VIP to import tier data');
      return false;
    }

    if (!isAdmin) {
      setClipboardMessage('Only admin can import tier data');
      return false;
    }

    if (!jsonText) {
      setClipboardMessage('Import cancelled');
      return false;
    }

    try {
      const data = JSON.parse(jsonText);
      if (!data || !Array.isArray(data.entries)) throw new Error('Invalid import format');

      const existingSoloKeys = new Set<string>(
        tierListState.entries
          .filter((entry: any) => !entry.isDuo && entry?.data && typeof entry.data === 'object')
          .map((entry: any) => getSoloKey(entry.data))
          .filter(Boolean)
      );

      const existingDuoKeys = new Set<string>(
        tierListState.entries
          .filter((entry: any) => entry.isDuo && entry?.data && typeof entry.data === 'object')
          .map((entry: any) => getDuoKey(entry.data))
          .filter(Boolean)
      );

      const importedSoloKeys = new Set<string>();
      const importedDuoKeys = new Set<string>();

      const importEntities: Array<Player | Duo> = [];

      for (const entry of data.entries) {
        if (!entry || typeof entry !== 'object') continue;

        if (entry.type === 'duo') {
          if (!entry.player1?.name || !entry.player2?.name) continue;
          const potential = {
            id: generateId(),
            player1: {
              id: generateId(),
              name: String(entry.player1.name),
              region: String(entry.player1.region || 'EU'),
              countryCode: String(entry.player1.countryCode || 'us'),
              twitterHandle: entry.player1.twitterHandle,
            },
            player2: {
              id: generateId(),
              name: String(entry.player2.name),
              region: String(entry.player2.region || 'EU'),
              countryCode: String(entry.player2.countryCode || 'us'),
              twitterHandle: entry.player2.twitterHandle,
            },
            region: String(entry.region || 'EU'),
            isGlobal: !!entry.isGlobal,
            createdBy: !isAdmin ? currentUser || undefined : undefined,
          } as Duo;
          const key = getDuoKey(potential);
          if (!key || existingDuoKeys.has(key) || importedDuoKeys.has(key)) continue;
          importedDuoKeys.add(key);
          importEntities.push(potential);
        } else if (entry.type === 'solo') {
          if (!entry.name) continue;
          const potential = {
            id: generateId(),
            name: String(entry.name),
            region: String(entry.region || 'EU'),
            countryCode: String(entry.countryCode || 'us'),
            twitterHandle: entry.twitterHandle,
            isGlobal: !!entry.isGlobal,
            createdBy: !isAdmin ? currentUser || undefined : undefined,
          } as Player;
          const key = getSoloKey(potential);
          if (!key || existingSoloKeys.has(key) || importedSoloKeys.has(key)) continue;
          importedSoloKeys.add(key);
          importEntities.push(potential);
        }
      }

      if (importEntities.length === 0) throw new Error('No valid entries found in import data');
      tierListState.addEntries(importEntities, { localOnly: !isAdmin });

      if (isAdmin) {
        const saved = await saveTierlistsToCloud();
        if (saved) {
          setUploadStatusMessage(`Imported ${importEntities.length} entries and saved online`);
        } else {
          setClipboardMessage(`Imported ${importEntities.length} entries locally but failed to save online`);
        }
      } else {
        setUploadStatusMessage(`Imported ${importEntities.length} entries locally`);
      }

      return true;
    } catch (error: any) {
      console.error('Failed to import tierlist data', error);
      setClipboardMessage(`Import failed: ${error?.message || 'invalid data'}`);
      return false;
    }
  };

  const openImportPicker = () => {
    if (!isAdmin) return;
    if (importInputRef.current) {
      importInputRef.current.click();
    }
  };

  useEffect(() => {
    if (!uploadStatusMessage) return;
    if (uploadStatusTimer.current) {
      window.clearTimeout(uploadStatusTimer.current);
    }
    uploadStatusTimer.current = window.setTimeout(() => {
      setUploadStatusMessage(null);
      uploadStatusTimer.current = null;
    }, 5000);
    return () => {
      if (uploadStatusTimer.current) {
        window.clearTimeout(uploadStatusTimer.current);
        uploadStatusTimer.current = null;
      }
    };
  }, [uploadStatusMessage]);

  const handleImportText = async () => {
    if (!importText.trim()) {
      setClipboardMessage('Import cancelled');
      return;
    }
    await importTierData(importText);
  };

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      await importTierData(text);
    } catch (error: any) {
      console.error('Failed to read import file', error);
      setClipboardMessage(`Import failed: ${error?.message || 'could not read file'}`);
    }
  };

  /**
   * Wie viele der Beteiligten eine Flagge haben - 0, 1 oder 2.
   *
   * Dieselbe Aufloesung wie in der Kachel: erst das gepflegte Profil, dann
   * das Kuerzel im Eintrag.
   */
  const flaggenZahl = useCallback((entry: any): number => {
    const hat = (name?: string, kuerzel?: string) =>
      (landVon(String(name ?? '').trim()) ?? (kuerzel || undefined)) ? 1 : 0;
    if (entry?.isDuo || entry?.isTrio) {
      return hat(entry.data?.player1?.name, entry.data?.player1?.countryCode)
        + hat(entry.data?.player2?.name, entry.data?.player2?.countryCode)
        + (entry?.isTrio ? hat(entry.data?.player3?.name, entry.data?.player3?.countryCode) : 0);
    }
    return hat(entry?.data?.name, entry?.data?.countryCode);
  }, [landVon]);


  /*
   * Sind die Flaggen dieses Eintrags schon geklaert?
   *
   * Die Auskunft kommt erst nach dem ersten Zeichnen. So lange sieht ein Eintrag flaggenlos aus - ohne diese Sperre waere
   * die Liste beim Aufbau kurz leer und fuellte sich dann ruckartig. Vorher galt die Sperre fuer alle zugleich (bis die
   * Verzeichnisse da waren), jetzt je Eintrag: erst wenn zu jedem seiner Namen eine Antwort vorliegt. Faellt die Auskunft
   * aus, bleibt die Liste lieber vollstaendig als leer.
   */
  const flaggenGeklaert = (entry: any): boolean => {
    const namen = namenVon(entry);
    return namen.length > 0 && namen.every((n) => info[n] !== undefined);
  };

  const filteredEntries = tierListState.entries.filter((entry: any) => {
    /*
     * Was der Betreiber entfernt hat, ist fuer alle weg.
     *
     * Diese Regel steht bewusst ganz vorn und kennt keine Ausnahme - auch
     * nicht fuer selbst Angelegtes. Wer als Betreiber einen Eintrag
     * herausnimmt, will ihn nirgends mehr sehen.
     */
    const weg = entfernSchluessel(entry);
    if (weg && entfernt.has(weg)) return false;

    /*
     * Wen niemand kennt, muss auch nicht in der Liste stehen.
     *
     * Der Betreiber dazu: "Leute ohne Flagge kannst Du entfernen, weil die
     * kennt legit niemand - hat eh viel zu viele Duos gerade. Mach nur die,
     * die mindestens einen im Team mit Flagge haben."
     *
     * Die Flagge ist das brauchbarste Zeichen dafuer, dass jemand ein
     * bekannter Spieler ist: sie steht nur an Konten, deren Herkunft
     * jemand gepflegt hat. Bei einem Duo genuegt einer von beiden - der
     * Mitspieler eines bekannten Spielers gehoert dazu.
     *
     * Ausgeblendet, nicht geloescht: die Flaggen haengen an Quellen, die
     * beim Laden auch mal ausbleiben koennen. Ein Filter laesst sich
     * zuruecknehmen, geloeschte Eintraege nicht.
     */
    /*
     * Selbst Angelegtes bleibt immer stehen.
     *
     * Der Filter oben ist fuer die automatisch geladenen Duos gedacht, von
     * denen es hunderte gibt. Wer dagegen selbst einen Namen eintippt, hat
     * sich dabei etwas gedacht - den darf keine Regel wieder ausblenden.
     * Genau das geschah bisher: ein neu angelegter Spieler ohne Flagge war
     * gespeichert, aber unsichtbar, und beim zweiten Versuch hiess es, es
     * gebe ihn schon.
     */
    const selbstAngelegt = Boolean(
      entry.vonHand || entry.localOnly || entry.data?.createdBy,
    );
    if (!selbstAngelegt && !entry.tier && flaggenGeklaert(entry)
        && flaggenZahl(entry) === 0) {
      return false;
    }

    /*
     * Ein automatisches Trio, das es so nicht mehr gibt.
     *
     * Der stuendliche Lauf fuehrt je Spieler nur sein juengstes Trio. Hat
     * einer gewechselt, faellt das alte aus dem Pool - hier verschwindet es
     * dann auch, solange es niemand einsortiert hat. Was in einer Stufe
     * steht, bleibt: das ist eine Entscheidung des Nutzers.
     */
    if (entry.isTrio && entry.vonPool && !entry.tier && trioPool
        && !trioPoolSchluessel.has(getTrioKey(entry.data))) {
      return false;
    }

    if (entry.localOnly) {
      const entryOwner = String(entry.data?.createdBy || '').trim().toLowerCase();
      return Boolean(currentUser && entryOwner === currentUser && artVon(entry) === mode);
    }
    return artVon(entry) === mode;
  });

  /*
   * Die Reihenfolge im Pool (Betreiber, 30.11.2026): zuerst alle mit Foto, A-Z nach Namen, darunter alle ohne Foto, ebenfalls A-Z.
   *
   * Davor ordnete der Pool nach Region und Power-Ranking-Platz (dafuer lud die Seite die ganze Rangliste, 146 KB).
   *
   * "Mit Foto" heisst: die Kachel zeigt ein echtes Foto, nicht die Silhouette - entschieden mit derselben Suche wie die Kachel
   * (lib/tierlistNamen, Feld b), aus den Daten und nicht aus dem Laden der Bilder, damit nichts springt. Ein Duo oder Trio
   * zaehlt als "mit Foto", sobald mindestens einer ein Foto hat. Die Reihenfolge gilt auch ohne Fotos (Schalter aus) und fuer
   * die Suche, die nur aus dieser Liste filtert.
   *
   * A-Z nach dem Namen, der auf der Kachel steht (gepflegt, sonst ohne Orgtag und Zierrat), ohne Zeichen davor, Gross und
   * klein gleich, Ziffern vor Buchstaben (Intl.Collator, "2" vor "10").
   */
  const filteredPoolEntries = mitFotoZuerst(filteredEntries.filter((entry: any) => !entry.tier), namenVon, infoVon);
  const poolEntryCount = filteredPoolEntries.length;

  // Das Ziehen, Ablegen und das Klick-zurueck-in-den-Pool laufen jetzt ueber
  // den Pointer-Haken oben (useZeigerZiehen) und die eine Setz-Funktion
  // tierListState.platziere. Die frueheren HTML5-Drag-Handler sind entfallen.

  // Create player/duo
  const getUsedDuoKeys = (): Set<string> => {
    return new Set(
      tierListState.entries.flatMap((entry: any) => {
        if (!entry.isDuo) return [];
        return [getDuoKey(entry.data as any)].filter(Boolean);
      })
    );
  };

  const getUsedDuoNames = (): Set<string> => {
    return new Set(
      tierListState.entries.flatMap((entry: any) => {
        if (!entry.isDuo) return [];
        const duo = entry.data as any;
        return [duo.player1?.name, duo.player2?.name]
          .filter(Boolean)
          .map(name => String(name).trim().toLowerCase());
      })
    );
  };

  const getUsedSoloPlayerKeys = (): Set<string> => {
    return new Set(
      tierListState.entries.flatMap((entry: any) => {
        if (entry.isDuo || entry.isTrio || !entry?.data || typeof entry.data !== 'object') return [];
        return [getSoloKey(entry.data)].filter(Boolean);
      })
    );
  };

  const handleCreatePlayer = async (name: string, region: any, countryCode: string) => {
    if (previewMode) return;

    const playerCandidate = {
      id: generateId(),
      name: String(name).trim(),
      region,
      countryCode,
    };

    const soloPlayerKeys = getUsedSoloPlayerKeys();
    const playerKey = getSoloKey(playerCandidate);
    if (playerKey && soloPlayerKeys.has(playerKey)) {
      throw new Error('A solo player with the same name already exists');
    }

    let player: any;
    if (isAdmin) {
      const saved = await playerService.addPlayer(name.trim(), region, countryCode);
      if (!saved) {
        throw new Error('Failed to save player online');
      }
      player = {
        id: generateId(),
        name: String(saved.name).trim(),
        region: saved.region,
        countryCode: saved.countryCode,
        twitterHandle: saved.twitterHandle,
        isGlobal: saved.isGlobal,
      };
    } else {
      player = {
        id: generateId(),
        name: String(name).trim(),
        region,
        countryCode,
        createdBy: currentUser || undefined,
      };
    }

    tierListState.addEntry(player, false, { localOnly: !isAdmin, vonHand: true });
  };

  const handleCreateDuo = async (
    player1: string,
    player2: string,
    countryCode1: string,
    countryCode2: string
  ) => {
    if (previewMode) return;

    const normalized1 = player1.trim().toLowerCase();
    const normalized2 = player2.trim().toLowerCase();
    if (normalized1 === normalized2) {
      throw new Error('A duo requires two different player names');
    }

    const usedNames = getUsedDuoNames();
    if (usedNames.has(normalized1) || usedNames.has(normalized2)) {
      throw new Error('Each player name may only be used once in the current duo list');
    }

    try {
      console.log('[handleCreateDuo] creating duo', { player1, player2, countryCode1, countryCode2 });
      const region1 = getRegionFromCountryCode(countryCode1);
      const region2 = getRegionFromCountryCode(countryCode2);
      let duo;
      if (isAdmin) {
        /*
         * Sofort anzeigen, das Speichern laeuft im Hintergrund (Betreiber, 20.10.2026: "die hat so viel Delay, bis das Duo hinzugefuegt ist"). Der Server
         * brauchte bisher einige Sekunden, bis er antwortete - so lange stand das Duo nicht da. Klappt das Speichern nicht, wird es wieder herausgenommen.
         */
        duo = {
          id: `${player1}:${player2}`,
          player1: { name: player1, countryCode: countryCode1 },
          player2: { name: player2, countryCode: countryCode2 },
          region: '',
        } as any;
        const duoId = (duo as any).id as string;
        void duoService.createDuo(player1, player2, countryCode1, countryCode2).then((gespeichert) => {
          if (gespeichert) return;
          tierListState.loescheEintraege(new Set([duoId]));
          if (typeof window !== 'undefined') window.alert(txt('The duo could not be saved and was removed again.'));
        });
      } else {
        duo = {
          id: generateId(),
          player1: { id: generateId(), name: player1, region: region1, countryCode: countryCode1 },
          player2: { id: generateId(), name: player2, region: region2, countryCode: countryCode2 },
          region: region1,
          createdBy: currentUser || undefined,
        } as any;
      }

      if (duo) {
        console.log('[handleCreateDuo] duo prepared, adding to state', duo);
        tierListState.addEntry(duo, true, { localOnly: !isAdmin, vonHand: true });
        console.log('[handleCreateDuo] addEntry called');
      }
    } catch (error) {
      console.error('Error creating duo:', error);
      throw error;
    }
  };

  /*
   * Ein Trio anlegen.
   *
   * Beim Admin geht es in den gemeinsamen Bestand (/api/tierlist-trios) und
   * steht damit bei jedem Konto - "fuer immer und ueberall", bis er es
   * loescht. Alle anderen legen es nur fuer sich an.
   */
  const handleCreateTrio = async (namen: [string, string, string], laender: [string, string, string]) => {
    if (previewMode) return;
    const saubere = namen.map((n) => String(n).trim()) as [string, string, string];
    const spieler = (i: number) => ({
      id: generateId(), name: saubere[i],
      region: getRegionFromCountryCode(laender[i]), countryCode: laender[i],
    });
    const trio: any = {
      id: generateId(),
      player1: spieler(0), player2: spieler(1), player3: spieler(2),
      region: getRegionFromCountryCode(laender[0]),
      ...(isAdmin ? {} : { createdBy: currentUser || undefined }),
    };
    if (isAdmin) {
      // Sofort anzeigen, das Speichern laeuft im Hintergrund (wie beim Duo); schlaegt es fehl, wird das Trio wieder herausgenommen.
      tierListState.addEntry(trio, 'trio', { localOnly: false, vonHand: true });
      void (async () => {
        try {
          const antwort = await fetch('/api/tierlist-trios', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              spieler: saubere.map((name, i) => ({
                name, land: /^[a-z]{2}$/i.test(laender[i]) ? laender[i].toUpperCase() : undefined,
              })),
              region: trio.region,
            }),
          });
          if (!antwort.ok) {
            const j = await antwort.json().catch(() => ({}));
            throw new Error(j?.error || 'Failed to save trio online');
          }
          // Stand er schon einmal in der Entfernt-Liste, gilt das Anlegen als Zuruecknahme.
          const schluessel = getTrioKey(trio);
          if (entfernt.has(schluessel)) {
            await fetch(`/api/tierlist-entfernt?schluessel=${encodeURIComponent(schluessel)}`, { method: 'DELETE' }).catch(() => {});
            setEntfernt((alt) => { const n = new Set(alt); n.delete(schluessel); return n; });
          }
          void startLaden(true);

        } catch (fehler) {
          tierListState.loescheEintraege(new Set([trio.id]));
          if (typeof window !== 'undefined') window.alert((fehler as Error)?.message || txt('The trio could not be saved and was removed again.'));
        }
      })();
      return;
    }
    tierListState.addEntry(trio, 'trio', { localOnly: !isAdmin, vonHand: true });
  };

  const handleDeleteEntry = async (entryId: string) => {
    const entry = tierListState.entries.find((e: any) => e.id === entryId);
    if (!entry) return;

    const entryOwner = String((entry.data as any).createdBy || '').trim().toLowerCase();
    const canDelete = isAdmin || Boolean(
      currentUser &&
      (entry.localOnly || (entryOwner && entryOwner === currentUser))
    );
    if (!canDelete) return;

    if (isAdmin) {
      if (entry.isTrio) {
        const schluessel = getTrioKey(entry.data);
        if (schluessel) {
          await fetch(`/api/tierlist-trios?schluessel=${encodeURIComponent(schluessel)}`, { method: 'DELETE' })
            .catch(() => {});
        }
      } else if (entry.isDuo) {
        const duo = entry.data as any;
        const deleted = await duoService.deleteDuo(duo.player1.name, duo.player2.name, duo.region);
        if (!deleted) {
          console.warn('Failed to delete duo from backend, removing locally only');
        }
      } else {
        const player = entry.data as any;
        const deleted = await playerService.deletePlayer(player.name, player.region);
        if (!deleted) {
          console.warn('Failed to delete player from backend, removing locally only');
        }
      }

      /*
       * Und in die gemeinsame Liste eintragen.
       *
       * Die beiden Aufrufe darueber nehmen den Eintrag aus der Quelle, aus der
       * neue Listen entstehen. Sie erreichen aber nicht die Listen, die andere
       * Konten schon gespeichert haben - dort stuende das Duo weiter. Erst
       * dieser Vermerk sorgt dafuer, dass es ueberall verschwindet.
       */
      const schluessel = entfernSchluessel(entry);
      if (schluessel) {
        try {
          await fetch('/api/tierlist-entfernt', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              schluessel,
              name: entry.isTrio
                ? `${(entry.data as any).player1?.name} & ${(entry.data as any).player2?.name} & ${(entry.data as any).player3?.name}`
                : entry.isDuo
                  ? `${(entry.data as any).player1?.name} & ${(entry.data as any).player2?.name}`
                  : (entry.data as any).name,
            }),
          });
          setEntfernt((alt) => new Set(alt).add(schluessel));
        } catch { /* dann greift es beim naechsten Laden */ }
      }
    }

    tierListState.deleteEntry(entryId);
  };

  /*
   * Stabile Huellen fuer die Kachel-Funktionen.
   *
   * Das ist der Schluessel zum sofortigen Aufnehmen: beim Beginn eines Zugs
   * aendert sich nur, WELCHE Kachel gezogen wird (ziehId). Bekommen die
   * Kacheln dabei aber bei jedem Zeichnen frische Funktionen (ein neues
   * "() => loeschen(id)" je Kachel, eine neue umbenennen-Funktion aus dem
   * Hook), aendern sich ihre Eigenschaften trotzdem - und das React.memo
   * greift nicht, alle Hunderte Kacheln zeichnen neu, und das Aufnehmen
   * haengt eine Sekunde. Mit diesen Huellen bleibt die Funktion dieselbe,
   * waehrend die Kachel ihre eigene Id selbst mitgibt.
   */
  const loeschRef = useRef(handleDeleteEntry);
  loeschRef.current = handleDeleteEntry;
  const onDeleteStabil = useCallback((id: string) => { void loeschRef.current(id); }, []);

  const umbenennenAktiv = isAdmin ? nameSetzen : tierListState.umbenennenNachName;
  const umbenennenRef = useRef(umbenennenAktiv);
  umbenennenRef.current = umbenennenAktiv;
  const onRenameStabil = useCallback(
    (roh: string, neu: string, welcher?: 1 | 2 | 3) => { void umbenennenRef.current(roh, neu, welcher); }, []);

  const landAktiv = isAdmin ? landSetzen : tierListState.landNachName;
  const landAktivRef = useRef(landAktiv);
  landAktivRef.current = landAktiv;
  const onLandStabil = useCallback(
    (name: string, land: string) => { void landAktivRef.current(name, land); }, []);

  // Safe client-side render check after all hooks are executed
  // Vor dem ersten Zeichnen im Browser das Geruest statt einer leeren Seite (30.11.2026) - Stufen und Pool stehen sofort.
  if (!isMounted) return <TierlistGeruest />;

  /*
   * Laedt die Liste noch? Dann Platzhalter-Kacheln statt "Your tier list is empty".
   *
   * Der Hinweis stand vorher schon da, waehrend Pool und eigene Liste noch unterwegs waren (Betreiber, 30.11.2026: "es dauert
   * bis zu 30 Sekunden, bis es normal laedt"). Jetzt erst, wenn der Pool da ist und - angemeldet - die Liste vom Konto.
   */
  const poolHatWas = mode === 'trio' ? Boolean(trioPool?.length)
    : Boolean((mode === 'duo' ? soloDuoPool?.duo : soloDuoPool?.solo)?.length);
  const laedtNoch = tierListState.entries.length === 0 && (
    !soloDuoPool
    // Der Pool ist da, aber noch nicht in die Liste uebernommen (das geschieht im naechsten Schritt).
    || poolHatWas
    || anmeldungLaedt || (!isGuest && !kontoGeprueft));

  return (
    <BilderAnbieter>
    <div className="tierlist-page new">
      <div className="page-wrapper">
        <div className="tierlist-panel">
          <div className="tierlist-header" style={{ flexWrap: 'wrap', justifyContent: 'space-between' }}>
            {/* Die Ueberschrift "Tierlist" ist entfernt - man sieht ja, wo
                man ist, und die Zeile kostete nur Hoehe. */}
            {/* Speichern oben links, im selben Stil wie die Modus-Knoepfe. */}
            <button
              type="button"
              className={`tierlist-button ${ablegenOffen ? 'tierlist-button-primary' : 'tierlist-button-secondary'}`}
              onClick={() => { setAblegenOffen((v) => !v); setAblegenStand(null); }}
            >
              <T>Save</T>
            </button>
            <div className="tierlist-controls">
              <button
                type="button"
                className="reset-btn"
                onClick={() => tierListState.resetTierAssignments()}
              >
                <T>Reset</T>
              </button>
              <button
                type="button"
                className={`tierlist-button ${mode === 'trio' ? 'tierlist-button-primary' : 'tierlist-button-secondary'}`}
                onClick={() => modusWechseln('trio')}
              >
                Trios
              </button>
              <button
                type="button"
                className={`tierlist-button ${mode === 'duo' ? 'tierlist-button-primary' : 'tierlist-button-secondary'}`}
                onClick={() => modusWechseln('duo')}
              >
                Duos
              </button>
              <button
                type="button"
                className={`tierlist-button ${mode === 'solo' ? 'tierlist-button-primary' : 'tierlist-button-secondary'}`}
                onClick={() => modusWechseln('solo')}
              >
                Solo
              </button>
            </div>
            {/* Ein Gast sichert nicht: "Save" fuehrt zur Anmeldung und danach zurueck hierher (siehe Uebernahme oben). */}
            {ablegenOffen && gast && (
              <div role="status" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 10, flexBasis: '100%' }}>
                <span style={{ color: '#fbbf24', fontWeight: 600 }}><T>Sign in to save your tier list</T></span>
                <span style={{ color: '#94a3b8', fontSize: 13 }}><T>Until then it stays in this browser.</T></span>
                <a href={anmeldeZiel()} onClick={zurAnmeldung} className="tierlist-button tierlist-button-primary"><T>Sign in</T></a>
              </div>
            )}
            {ablegenOffen && !gast && (
              <form
                style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 10, flexBasis: '100%' }}
                onSubmit={(e) => { e.preventDefault(); void unterTitelAblegen(); }}
              >
                <input
                  value={ablegenTitel}
                  onChange={(e) => { setAblegenTitel(e.target.value); setAblegenStand(null); }}
                  placeholder={txt('Title, for example “Solos 22 2026”')}
                  maxLength={80}
                  autoFocus
                  style={{ minWidth: 240, padding: '8px 12px', borderRadius: 8, border: '1px solid #3f3f46', background: '#0a0a0a', color: '#e2e8f0', fontSize: 14 }}
                />
                <button type="submit" disabled={!ablegenTitel.trim() || isCloudSaving} className="tierlist-button tierlist-button-primary">
                  <T>Save</T>
                </button>
                {ablegenStand === 'ok' && <span style={{ color: '#4ade80', fontWeight: 600 }}><T>Saved</T> ✓ <span style={{ color: '#94a3b8', fontWeight: 400 }}><T>You will find it in the dashboard under My archive.</T></span></span>}
                {ablegenStand === 'fehler' && <span style={{ color: '#f87171' }}><T>Saving did not work. Please try again in a moment.</T></span>}
                {ablegenStand === 'anmelden' && (
                  <span style={{ color: '#fbbf24' }}>
                    <T>Sign in to save your tier list</T>{' '}
                    <a href={anmeldeZiel()} onClick={zurAnmeldung} style={{ textDecoration: 'underline' }}><T>Sign in</T></a>
                  </span>
                )}
              </form>
            )}
            {gastMeldung && (
              <div
                role="status"
                style={{
                  marginTop: 10, flexBasis: '100%', fontSize: 14,
                  color: gastMeldung === 'uebernommen' ? '#4ade80' : gastMeldung === 'behalten' ? '#fbbf24' : '#f87171',
                }}
              >
                <T>{gastMeldung === 'uebernommen'
                  ? 'The tier list you made as a guest is now saved to your account.'
                  : gastMeldung === 'behalten'
                    ? 'Your account already has a tier list, so it was kept. The one you made as a guest is still in this browser.'
                    : 'Your guest tier list could not be saved to your account. It will be tried again next time you open the tier list.'}</T>
              </div>
            )}
            {/* Der Dateiimport ist entfernt.
                Eine Tierlist aus einer fremden Datei zu laden hat sich nicht
                bewaehrt: was dabei hereinkam, war weder geprueft noch mit den
                gepflegten Profilen abgeglichen. Angelegt wird von Hand, und
                die Grundausstattung kommt aus den Turnierdaten. */}
          </div>
          <TierList
            entries={filteredEntries}
            // Auch Gaeste sehen die offiziellen Stufennamen. Vorher stand
            // hier fuer sie fest S A B C D E F - benannte der Admin eine
            // Stufe um, sah das ausser ihm niemand. Aendern darf ein Gast
            // sie weiterhin nicht, dafuer sorgt disableLabelEdit.
            tierLabels={tierListState.tierLabels}
            ziehId={ziehId}
            zielStufe={zielStufe}
            onTierLabelChange={tierListState.setTierLabel}
            onPointerDown={kachelZeigerStart}
            isAdmin={isAdmin}
            currentUser={currentUser}
            onRename={onRenameStabil}
            landVon={landVon}
            anzeigeVon={anzeigeVon}
            onLand={onLandStabil}
            disableLabelEdit={isGuest}
          />
        </div>

        <Sidebar
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          poolEntries={filteredPoolEntries}
          ziehId={ziehId}
          poolZiel={zielStufe === 'pool'}
          onPoolPointerDown={kachelZeigerStart}
          currentMode={mode}
          onSwitchMode={switchMode}
          onReset={tierListState.resetTierAssignments}
          onCreatePlayer={handleCreatePlayer}
          onCreateDuo={handleCreateDuo}
          onCreateTrio={handleCreateTrio}
          existingEntries={tierListState.entries}
          isAdmin={isAdmin}
          currentUser={currentUser}
          onRenameEntry={onRenameStabil}
          landVon={landVon}
          anzeigeVon={anzeigeVon}
          onLand={onLandStabil}
          onDeleteEntry={onDeleteStabil}
          /*
           * Warum nichts dasteht - statt "All players assigned".
           *
           * Eine ganz leere Liste sah frueher aus wie ein Datenverlust ("Ich
           * sehe einfach keinen einzigen Spieler in der Tierlist, das ist ein
           * Disaster").
           */
          laedt={laedtNoch}
          // Ein Gast wird zum Ziehen eingeladen, nicht mehr zum Anmelden - einsortieren darf er jetzt auch ohne Konto.
          leerHinweis={tierListState.entries.length === 0 && !laedtNoch
            ? (isGuest
              ? 'Drag players from the pool into the tiers to build your tier list'
              : 'Your tier list is empty – add players below')
            : undefined}
          // Ohne Anmeldung nichts anlegen: Neue Spieler, Duos und Trios
          // gehoeren zu einem Konto. Ziehen darf ein Gast trotzdem - das
          // regelt der Pool selbst, nicht dieser Schalter.
          createDisabled={previewMode || isGuest}
        />
      </div>
    </div>
    </BilderAnbieter>
  );
}

/*
 * Das Geruest der Seite, solange sie im Browser noch nicht laeuft: die sieben Stufen und ein Pool aus Platzhaltern.
 * Dieselben Klassen wie die echte Seite, damit beim Uebergang nichts springt.
 */
function TierlistGeruest() {
  return (
    <div className="tierlist-page new" aria-busy="true">
      <div className="page-wrapper">
        <div className="tierlist-panel">
          <div className="tierlist-header" style={{ flexWrap: 'wrap', justifyContent: 'space-between', minHeight: 40 }} />
          <div className="flex flex-col gap-3 w-full">
            {TIER_KEYS.map((tier) => (
              <div key={tier} className={`tier-row ${TIER_COLORS[tier]}`}>
                <div className="tier-label">{TIER_LABELS_DEFAULT[tier]}</div>
                <div className="tier-content" />
                <div className="tier-count" />
              </div>
            ))}
          </div>
        </div>
        <aside className="sidebar">
          <div className="sidebar-card sidebar-search"><div className="tl-geruest-zeile" /></div>
          <div className="sidebar-card sidebar-pool"><div className="duo-pool"><PoolPlatzhalter /></div></div>
        </aside>
      </div>
    </div>
  );
}
