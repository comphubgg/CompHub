import { bilder } from '@/lib/epicCups';
import { namensSchluessel } from '@/lib/homoglyph';
import { spielerbildGross } from '@/lib/spielerbildKlein';
import { fotoFuerKonto, kontoZuName, type FotoStand } from '@/lib/aktuelleFotos';

/*
 * Das Foto zu einem Namen - aus app/api/spielerbild hierher gezogen (30.11.2026), damit auch die Tierlist-Auskunft
 * (lib/tierlistNamen) mit genau derselben Suche entscheidet, ob ein Spieler ein Foto hat.
 */
export type Fotos = Awaited<ReturnType<typeof bilder>>;

/** Das Foto zu einem Namen - null, wenn es keines gibt. */
export function findeSpielerbild(b: Fotos, name: string, aktuell?: FotoStand): string | null {
  /*
   * Zuerst die aktuelle Quelle (17.11.2026, lib/aktuelleFotos): Name -> Konto -> Foto aus spielerbilder.json. Die Fotos aus dem Pool und die
   * hochgeladenen liegen nicht in public/spielerbilder - der Dateinamen-Weg unten fand sie nie, die Tierlist zeigte dort den Platzhalter.
   */
  if (aktuell) {
    const konto = kontoZuName(aktuell, name);
    const bild = konto ? fotoFuerKonto(aktuell, konto, true) : null;
    if (bild) return bild;
  }

  /*
   * Zuerst genau, dann grosszuegig.
   *
   * Ein Dateiname wie "pollo.jpg" darf nicht auf "pollo 9" von jemand
   * anderem passen, solange es eine genaue Entsprechung gibt. Deshalb erst
   * der Vergleich ueber den bereinigten Namen, und nur wenn der nichts
   * findet, der alte Weg ueber das Enthaltensein - dort stehen die
   * laengsten Schluessel vorn, damit "pollo 9" vor "pollo" greift.
   */
  const schluessel = namensSchluessel(name);
  const genau = b.players.find((p) => namensSchluessel(p.key) === schluessel);
  const treffer = genau
    ?? b.players.find((p) => name.toLowerCase().includes(p.key));
  return treffer ? spielerbildGross(treffer.file) : null;
}
