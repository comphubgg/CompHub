import { STORAGE_KEYS } from '../utils/constants';
import { artVon } from '../utils/helpers';

const GAST_MODI = ['solo', 'duo', 'trio'] as const;
/** Was zuletzt je Modus geschrieben wurde - ein Modus, an dem sich nichts geaendert hat, wird nicht neu geschrieben. */
const gastZuletzt = new Map<string, string>();

export const storageService = {
  /*
   * Der Stand eines Gastes (Betreiber, 1.12.2026: abgemeldete Besucher duerfen Spieler ziehen).
   *
   * Getrennt von der Liste des Kontos (tierlist:lists): sonst mischte sich beim Anmelden der Gast-Stand in die Liste
   * des Kontos oder ueberschrieb sie still beim naechsten automatischen Sichern. Je Modus ein eigener Schluessel, damit
   * Solos, Duos und Trios unabhaengig bleiben. Zum Server geht davon nichts - erst nach dem Anmelden uebernimmt die Seite
   * ihn, und auch nur, wenn das Konto noch keine eigene Liste hat (TierlistSeite).
   */
  getGastEintraege(): Array<any> {
    if (typeof window === 'undefined') return [];
    const alle: any[] = [];
    for (const m of GAST_MODI) {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEYS.GAST + m);
        if (!raw) continue;
        gastZuletzt.set(m, raw);
        const stand = JSON.parse(raw) as { entries?: unknown };
        if (Array.isArray(stand?.entries)) alle.push(...stand.entries);
      } catch {
        // kaputt oder gesperrt - dann ohne diesen Modus
      }
    }
    return alle;
  },

  saveGastEintraege(entries: Array<any>) {
    if (typeof window === 'undefined') return;
    for (const m of GAST_MODI) {
      try {
        const eigene = entries.filter((e) => artVon(e) === m);
        const raw = JSON.stringify({ entries: eigene });
        if (gastZuletzt.get(m) === raw) continue;
        window.localStorage.setItem(STORAGE_KEYS.GAST + m, raw);
        gastZuletzt.set(m, raw);
      } catch {
        // voll oder gesperrt - dann bleibt der Stand nur bis zum Neuladen
      }
    }
  },

  /** Hat der Gast irgendwo einen Spieler eingestuft? */
  gastHatEinstufung(): boolean {
    return storageService.getGastEintraege().some((e) => e?.tier);
  },

  getTierLists(): Array<any> {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(STORAGE_KEYS.TIER_LISTS);
      if (!raw) return [];
      return JSON.parse(raw) as Array<any>;
    } catch {
      return [];
    }
  },

  saveTierLists(lists: Array<any>) {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEYS.TIER_LISTS, JSON.stringify(lists));
    } catch {
      // ignore
    }
  },

  getCurrentListId(): string {
    if (typeof window === 'undefined') return 'static-tierlist';
    try {
      return window.localStorage.getItem(STORAGE_KEYS.CURRENT_LIST_ID) || 'static-tierlist';
    } catch {
      return 'static-tierlist';
    }
  },

  setCurrentListId(listId: string) {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEYS.CURRENT_LIST_ID, listId);
    } catch {
      // ignore
    }
  },
};
