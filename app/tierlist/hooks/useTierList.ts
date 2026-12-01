'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { TierKey, TierListEntry } from '../types';
import { STORAGE_KEYS, TIER_LABELS_DEFAULT } from '../utils/constants';
import { storageService } from '../services/storageService';
import { generateId } from '../utils/helpers';
import { ohneDubletten } from '../utils/dubletten';

interface TierListStateData {
  listId: string;
  listName: string;
  tierLabels: Record<TierKey, string>;
  entries: TierListEntry[];
  updatedAt: number;
  /*
   * Hat der Betrachter die Stufennamen selbst gesetzt?
   *
   * Dann ueberschreibt die offizielle Liste sie beim Laden nicht mehr. Wer
   * nie etwas umbenannt hat, bekommt weiterhin die Namen des Admins.
   */
  eigeneStufen?: boolean;
  /*
   * Aus welchem Speicher dieser Stand stammt (Konto-Liste oder Gast-Stand).
   *
   * Zurueckgeschrieben wird nur in denselben Speicher. Wechselt die Seite den Speicher (die Anmeldung steht fest), laeuft
   * das Sichern sonst noch einmal mit dem alten Stand - und schriebe die Konto-Liste in den Gast-Stand oder umgekehrt.
   */
  quelle?: Speicher;
}

/** Konto: die Liste des Kontos (tierlist:lists, geht beim Sichern zum Server). Gast: nur im Browser, je Modus. */
export type Speicher = 'konto' | 'gast';

const createDefaultList = (listId: string): TierListStateData => ({
  listId,
  listName: 'Tierlist',
  tierLabels: { ...TIER_LABELS_DEFAULT },
  entries: [],
  updatedAt: Date.now(),
});

export function useTierList(listId: string, mode: 'solo' | 'duo' | 'trio', speicher: Speicher = 'konto') {
  const [listState, setListState] = useState<TierListStateData>(createDefaultList(listId));
  const [isLoaded, setIsLoaded] = useState(false);

  /*
   * Welcher Name zu welchem Konto gehoert.
   *
   * Wird zum Zusammenlegen gebraucht und liegt hier statt in der Seite, weil
   * genau hier zusammengelegt wird. Als Ref, damit der Ladevorgang unten
   * darauf zugreifen kann, ohne dass jede Aenderung ihn neu ausloest.
   */
  const konten = useRef<Record<string, string>>({});

  /*
   * Die Konten kommen jetzt von der Seite (30.11.2026).
   *
   * Vorher holte dieser Haken dafuer das ganze Namensverzeichnis (/api/spieler-namen?nachName=1, 620 KB) - und die Seite
   * dasselbe noch einmal. Jetzt liefert die Namensauskunft (/api/tierlist-namen) das Konto je Name, den die Liste wirklich
   * enthaelt, und die Seite reicht es hier herein. Was vorher nur ueber den Namen zusammenfiel, faellt danach auch ueber das
   * Konto zusammen - der vorhandene Stand wird nachgezogen, genau wie vorher beim Eintreffen des Verzeichnisses.
   */
  const setzeKonten = useCallback((neu: Record<string, string>) => {
    const alt = konten.current;
    const gleich = Object.keys(neu).length === Object.keys(alt).length && Object.entries(neu).every(([k, v]) => alt[k] === v);
    if (gleich) return;
    konten.current = neu;
    setListState((vorher) => {
      const entries = ohneDubletten(vorher.entries, konten.current);
      return entries.length === vorher.entries.length ? vorher : { ...vorher, entries };
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const ausSpeicher = () => {
      if (speicher === 'gast') {
        // Der Gast-Stand: nur Eintraege, Stufennamen bleiben S A B C D E F (umbenennen darf ein Gast nicht).
        setListState({
          ...createDefaultList(listId),
          entries: ohneDubletten(storageService.getGastEintraege(), konten.current),
          quelle: 'gast',
        });
        setIsLoaded(true);
        return;
      }
      const lists = storageService.getTierLists();
      const existing = lists.find(list => list.listId === listId);
      if (existing) {
        setListState({
          listId: existing.listId,
          listName: existing.listName || 'Tierlist',
          tierLabels: existing.tierLabels || { ...TIER_LABELS_DEFAULT },
          eigeneStufen: Boolean((existing as { eigeneStufen?: boolean }).eigeneStufen),
          /*
           * Hier faellt dieselbe Person zusammen, egal woher die Liste kam.
           *
           * Der Ort ist mit Absicht gewaehlt: dies ist die einzige Stelle,
           * durch die jeder Stand geht - der aus dem Browserspeicher, der
           * frisch geholte und der aus der fertigen Anwendung, die ihre
           * eigenen Daten unter %APPDATA% fuehrt. Was hier zusammenfaellt,
           * wird gleich darauf auch so zurueckgeschrieben.
           */
          entries: ohneDubletten(existing.entries || [], konten.current),
          updatedAt: existing.updatedAt || Date.now(),
          quelle: 'konto',
        });
        storageService.setCurrentListId(existing.listId);
      } else {
        setListState({ ...createDefaultList(listId), quelle: 'konto' });
        storageService.setCurrentListId(listId);
      }
      setIsLoaded(true);
    };

    ausSpeicher();

    // Die Seite holt die offizielle Liste erst nach dem ersten Zeichnen und
    // meldet das mit diesem Ereignis. Ohne Zuhoerer blieb der Zustand auf dem
    // leeren Stand von eben stehen - und der zweite Effekt schrieb ihn gleich
    // wieder ueber die frisch geholten Daten. Genau deshalb sah die Tierlist
    // in einem frischen Browser immer leer aus.
    window.addEventListener('tierlist-cloud-sync', ausSpeicher);
    return () => window.removeEventListener('tierlist-cloud-sync', ausSpeicher);
  }, [listId, speicher]);

  useEffect(() => {
    if (typeof window === 'undefined' || !isLoaded) return;
    // Nur in den Speicher, aus dem der Stand kam (siehe quelle).
    if (listState.quelle !== speicher) return;
    if (speicher === 'gast') {
      storageService.saveGastEintraege(listState.entries);
      return;
    }
    storageService.setCurrentListId(listId);
    const lists = storageService.getTierLists();
    // Die Herkunft bleibt hier - sie gehoert nicht in die gespeicherte Liste (und nicht zum Server).
    const stand: Partial<TierListStateData> = { ...listState };
    delete stand.quelle;
    const nextLists = [...lists.filter(item => item.listId !== listId), {
      ...stand,
      listId,
      updatedAt: Date.now(),
    }];
    storageService.saveTierLists(nextLists);
  }, [isLoaded, listId, speicher, listState.quelle, listState.entries, listState.tierLabels, listState.listName]);

  const entries = listState.entries;
  const tierLabels = listState.tierLabels;

  /*
   * Eine Stufe umbenennen.
   *
   * Dabei wird vermerkt, dass die Namen von Hand gesetzt wurden
   * ("eigeneStufen"). Ohne diesen Vermerk ueberschrieb die offizielle Liste
   * sie beim naechsten Laden - der Betreiber: "wenn die Seite neu laedt, ist
   * es wieder S A B C D E F". Beim Admin macht der Vermerk keinen
   * Unterschied, seine Namen sind ja die offiziellen.
   */
  const setTierLabel = (tier: TierKey, label: string) => {
    setListState(prev => ({
      ...prev,
      eigeneStufen: true,
      tierLabels: {
        ...prev.tierLabels,
        [tier]: label,
      },
    }));
  };

  const saveList = (nextList: Partial<TierListStateData>) => {
    setListState(prev => ({
      ...prev,
      ...nextList,
      // Jede Aenderung geht hier durch - so kann auch ein Hinzufuegen keine
      // Dublette anlegen, nicht erst das naechste Laden sie wegraeumen.
      ...(nextList.entries ? { entries: ohneDubletten(nextList.entries, konten.current) } : {}),
      updatedAt: Date.now(),
    }));
  };

  const moveToTier = (entryId: string, tier: TierKey) => {
    saveList({
      entries: entries.map(entry =>
        entry.id === entryId ? { ...entry, tier } : entry
      ),
    });
  };

  /**
   * Eine Kachel an eine Stelle setzen - der eine Weg fuer alles.
   *
   * `stufe` ist die Zielstufe oder null fuer den Pool. `vorId` ist die Kachel,
   * vor der sie landen soll (die Kachel, auf der beim Ziehen zuletzt der
   * Zeiger stand) - oder null fuer ans Ende der Gruppe. Damit deckt eine
   * Funktion jeden Fall ab: Pool -> Stufe, Stufe -> Stufe, Stufe -> Pool, und
   * jede Stelle darin (Anfang, Mitte, Ende, leerer Rest). Das Zeiger-Ziehen
   * (app/tierlist/hooks/useZeigerZiehen) ruft nur noch dies auf.
   */
  const platziere = (entryId: string, stufe: TierKey | null, vorId: string | null) => {
    const liste = entries.slice();
    const i = liste.findIndex(e => e.id === entryId);
    if (i === -1) return;
    const [eintrag] = liste.splice(i, 1);
    const neuer = { ...eintrag, tier: stufe };
    let ziel: number;
    if (vorId && vorId !== entryId) {
      ziel = liste.findIndex(e => e.id === vorId);
      if (ziel === -1) ziel = liste.length;
    } else {
      // Ans Ende der Zielgruppe: hinter die letzte Kachel mit derselben Stufe
      // (bzw. den letzten Pool-Eintrag). Ohne eine solche Kachel ans Ende.
      ziel = liste.length;
      for (let k = liste.length - 1; k >= 0; k--) {
        if ((liste[k].tier ?? null) === (stufe ?? null)) { ziel = k + 1; break; }
      }
    }
    liste.splice(ziel, 0, neuer);
    saveList({ entries: liste });
  };

  const reorderInTier = (draggedId: string, targetId: string, tier: TierKey) => {
    const tierEntries = entries.filter(entry => entry.tier === tier);
    const draggedIndex = tierEntries.findIndex(item => item.id === draggedId);
    const targetIndex = tierEntries.findIndex(item => item.id === targetId);
    if (draggedIndex === -1 || targetIndex === -1 || draggedIndex === targetIndex) return;

    const nextTierEntries = [...tierEntries];
    const [draggedEntry] = nextTierEntries.splice(draggedIndex, 1);
    nextTierEntries.splice(targetIndex, 0, draggedEntry);

    const reordered = entries.map(entry => {
      if (entry.tier !== tier) return entry;
      const next = nextTierEntries.find(item => item.id === entry.id);
      return next ?? entry;
    });

    saveList({ entries: reordered });
  };

  const reorderInPool = (draggedId: string, targetId: string | null) => {
    const poolEntries = entries.filter(entry => !entry.tier);
    const draggedIndex = poolEntries.findIndex(item => item.id === draggedId);
    if (draggedIndex === -1) return;
    const nextPool = [...poolEntries];
    const [draggedEntry] = nextPool.splice(draggedIndex, 1);

    if (targetId) {
      const targetIndex = nextPool.findIndex(item => item.id === targetId);
      if (targetIndex === -1) return;
      nextPool.splice(targetIndex, 0, draggedEntry);
    } else {
      nextPool.push(draggedEntry);
    }

    const reordered = [
      ...nextPool,
      ...entries.filter(entry => entry.tier),
    ];

    saveList({ entries: reordered });
  };

  /*
   * Neue Eintraege an den aktuellen Stand anhaengen - ueber den Vorgaenger-Zustand, nicht ueber die Liste dieses Zeichnens.
   *
   * Der Pool ruft dies aus einem Effekt auf. Kam seine Antwort sehr schnell (aus dem Browser-Zwischenspeicher, seit die Seite
   * nicht mehr sekundenlang rechnet), lief der Effekt noch mit der leeren Liste von vor dem Laden aus dem Browserspeicher - und
   * schrieb den Pool ueber die eigene Liste: nach dem Neuladen waren alle Einstufungen fort (30.11.2026 beim Messen gefunden).
   * Dubletten, die so entstehen koennen, raeumt ohneDubletten wie ueberall weg; die eingestufte Fassung bleibt.
   */
  const addEntries = (newEntries: Array<any>, options?: { localOnly?: boolean }) => {
    const neue = newEntries.map(entry => {
          const data = entry?.data ? entry.data : entry;
          const isDuo = Boolean(data && typeof data === 'object' && 'player1' in data && 'player2' in data);
          const isTrio = Boolean(isDuo && 'player3' in data);
          return {
            id: entry.id || generateId(),
            tier: null,
            isDuo: isDuo && !isTrio,
            ...(isTrio ? { isTrio: true } : {}),
            data,
            localOnly: options?.localOnly,
            ...(entry.vonPool ? { vonPool: true } : {}),
          };
        });
    setListState(prev => ({
      ...prev,
      entries: ohneDubletten([...prev.entries, ...neue], konten.current),
      updatedAt: Date.now(),
    }));
  };

  /*
   * Ein Eintrag, den jemand selbst angelegt hat.
   *
   * Der Merker `vonHand` entscheidet spaeter darueber, ob der Flaggenfilter
   * ihn treffen darf. Wer einen Namen selbst eintippt, will ihn sehen - auch
   * ohne Flagge, auch wenn ihn sonst niemand kennt. Ohne den Merker
   * verschwand ein gerade angelegter Spieler sofort wieder aus der Liste,
   * blieb aber gespeichert: beim naechsten Anlegen hiess es dann, es gebe
   * ihn schon, obwohl nichts zu sehen war.
   */
  const addEntry = (
    entry: any, isDuo: boolean | 'trio',
    options?: { localOnly?: boolean; vonHand?: boolean },
  ) => {
    saveList({
      entries: [...entries, {
        id: entry.id, tier: null, isDuo: isDuo === true,
        ...(isDuo === 'trio' ? { isTrio: true } : {}),
        data: entry,
        localOnly: options?.localOnly, vonHand: options?.vonHand,
      }],
    });
  };

  const deleteEntry = (entryId: string) => {
    saveList({ entries: entries.filter(entry => entry.id !== entryId) });
  };

  /** Mehrere Eintraege auf einmal entfernen - einzeln wuerde jeder Aufruf die Liste vom Anfang an ueberschreiben. */
  const loescheEintraege = (ids: Set<string>) => {
    if (!ids.size) return;
    setListState(prev => ({ ...prev, entries: prev.entries.filter((e: any) => !ids.has(e.id)), updatedAt: Date.now() }));
  };

  const clearList = () => {
    saveList({ entries: [] });
  };

  /**
   * Alles zurueck auf Anfang.
   *
   * "Reset" hat vorher nur die Kacheln aus den Stufen geraeumt und die
   * selbst vergebenen Stufennamen stehen lassen. Der Betreiber erwartet das
   * andere: "wenn ich auf Reset druecke, dass die Tierlist wirklich
   * resettet wird - auch diese Texte, wo man manuell eingeben kann, das ist
   * wieder auf S A B C D E F." Ein Reset, der die Haelfte des vorigen
   * Standes behaelt, ist keiner.
   */
  const resetTierAssignments = () => {
    saveList({
      entries: entries.map(entry => ({ ...entry, tier: null })),
      tierLabels: { ...TIER_LABELS_DEFAULT },
    });
  };

  const removeEntry = (entryId: string) => {
    saveList({ entries: entries.map(entry => entry.id === entryId ? { ...entry, tier: null } : entry) });
  };

  /**
   * Einen Spieler umbenennen.
   *
   * Bei einem Duo sagt "welcher", ob der erste oder der zweite gemeint ist.
   * Geaendert wird nur der Name - Herkunft und Zuordnung bleiben, wo sie
   * sind. Wer kein Admin ist, aendert damit seine eigene Ansicht; die
   * offizielle Liste schreibt nur der Admin fort.
   */
  const renameEntry = (entryId: string, name: string, welcher?: 1 | 2 | 3) => {
    const sauber = name.trim();
    if (!sauber) return;
    setListState(prev => ({
      ...prev,
      entries: prev.entries.map((eintrag: any) => {
        if (eintrag.id !== entryId) return eintrag;
        if (eintrag.isDuo || eintrag.isTrio) {
          const feld = welcher === 3 ? 'player3' : welcher === 2 ? 'player2' : 'player1';
          return {
            ...eintrag,
            data: {
              ...eintrag.data,
              [feld]: { ...eintrag.data[feld], name: sauber },
            },
          };
        }
        return { ...eintrag, data: { ...eintrag.data, name: sauber } };
      }),
      updatedAt: Date.now(),
    }));
  };

  /*
   * Dasselbe ueber den Namen statt ueber die Eintrags-Id.
   *
   * Die Kachel kennt nur den Namen, den sie anzeigt - die Id liegt eine
   * Ebene hoeher. Der Admin-Weg nimmt ebenfalls den Namen, damit beide
   * dieselbe Form haben und sich in der Oberflaeche austauschen lassen.
   *
   * Geaendert wird ausschliesslich der eigene Stand: diese Funktion fasst
   * nur die Liste im Browser an. Die gepflegten Profile, die fuer alle
   * gelten, schreibt weiterhin nur der Admin fort.
   */
  const passt = (n: unknown, gesucht: string) =>
    String(n ?? '').trim().toLowerCase() === gesucht;

  const umbenennenNachName = (rohName: string, neu: string, welcher?: 1 | 2 | 3) => {
    const gesucht = String(rohName ?? '').trim().toLowerCase();
    const sauber = String(neu ?? '').trim();
    if (!gesucht || !sauber) return;
    setListState((prev) => ({
      ...prev,
      entries: prev.entries.map((e: any) => {
        if (e.isDuo || e.isTrio) {
          const feld = welcher === 3 ? 'player3' : welcher === 2 ? 'player2' : 'player1';
          if (!passt(e.data?.[feld]?.name, gesucht)) return e;
          return { ...e, data: { ...e.data,
            [feld]: { ...e.data[feld], name: sauber } } };
        }
        if (!passt(e.data?.name, gesucht)) return e;
        return { ...e, data: { ...e.data, name: sauber } };
      }),
      updatedAt: Date.now(),
    }));
  };

  /** Die Flagge eines eigenen Eintrags - ebenfalls nur im eigenen Stand. */
  const landNachName = (rohName: string, land: string) => {
    const gesucht = String(rohName ?? '').trim().toLowerCase();
    if (!gesucht) return;
    const code = String(land ?? '').trim();
    setListState((prev) => ({
      ...prev,
      entries: prev.entries.map((e: any) => {
        if (e.isDuo || e.isTrio) {
          let d = e.data;
          for (const feld of ['player1', 'player2', 'player3'] as const) {
            if (d?.[feld] && passt(d[feld].name, gesucht)) {
              d = { ...d, [feld]: { ...d[feld], countryCode: code } };
            }
          }
          return d === e.data ? e : { ...e, data: d };
        }
        if (!passt(e.data?.name, gesucht)) return e;
        return { ...e, data: { ...e.data, countryCode: code } };
      }),
      updatedAt: Date.now(),
    }));
  };

  return {
    entries,
    tierLabels,
    setzeKonten,
    renameEntry,
    umbenennenNachName,
    landNachName,
    listName: listState.listName,
    setTierLabel,
    moveToTier,
    platziere,
    reorderInTier,
    reorderInPool,
    addEntries,
    addEntry,
    deleteEntry,
    loescheEintraege,
    clearList,
    resetTierAssignments,
    removeEntry,
  };
}
