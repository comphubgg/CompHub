import { kernname, ohneZierrat } from '@/lib/homoglyph';

/*
 * Die Reihenfolge im Pool der Tierlist (Betreiber, 30.11.2026) - an einer Stelle fuer den Server (lib/tierlistStart, auch fuer
 * den Hub unter /v2) und die Seite (app/tierlist), damit beide genau gleich sortieren:
 *
 *   1. alle mit echtem Profilfoto, A-Z
 *   2. darunter alle ohne Foto, A-Z
 *
 * Duo und Trio gelten als "mit Foto", sobald mindestens einer im Team ein echtes Foto hat. Der Platzhalter
 * (/spielerbild-platzhalter.svg) zaehlt nie als Foto - die Namensauskunft (lib/tierlistNamen) liefert ihn ohnehin nicht,
 * die Pruefung hier faengt es trotzdem ab.
 *
 * A-Z nach dem Namen, der auf der Kachel steht (gepflegt, sonst ohne Orgtag und Zierrat), ohne Zeichen davor, Gross und
 * klein gleich, Ziffern vor Buchstaben und als Zahl ("2" vor "10").
 */

/** Was die Reihenfolge je Name braucht: gepflegter Anzeigename (a) und Foto (b). */
export interface ReihenInfo { a?: string; b?: string }

const SORTIERUNG = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

/** Ein echtes Foto - nicht leer und nicht die Silhouette. */
export function istEchtesFoto(b: string | null | undefined): boolean {
  return Boolean(b) && !/spielerbild-platzhalter/i.test(String(b));
}

/** Der Name, nach dem sortiert wird - wie die Kachel ihn zeigt, alle Spieler eines Teams hintereinander. */
export function sortierName(namen: string[], info: (name: string) => ReihenInfo | undefined): string {
  return namen
    .map((n) => info(n)?.a || ohneZierrat(kernname(n)).trim() || n)
    .join(' ')
    .replace(/^[^\p{L}\p{N}]+/u, '');
}

/** Die Liste in der Pool-Reihenfolge (neue Liste, die alte bleibt unberuehrt). */
export function mitFotoZuerst<T>(liste: T[], namenVon: (eintrag: T) => string[], info: (name: string) => ReihenInfo | undefined): T[] {
  return liste
    .map((eintrag) => {
      const namen = namenVon(eintrag);
      return { eintrag, foto: namen.some((n) => istEchtesFoto(info(n)?.b)), name: sortierName(namen, info) };
    })
    .sort((a, b) => (a.foto === b.foto ? 0 : a.foto ? -1 : 1) || SORTIERUNG.compare(a.name, b.name))
    .map((x) => x.eintrag);
}
