/*
 * Reihenfolge der Nachladung (Betreiber, 12.12.2026): zuerst laufende Cups, dann Skin-Cups, dann Cash-Cups, dann der Rest.
 *
 * Seit dem 8.12.2026 sperrt Epic die Anmeldung unserer Rechner; alles seither Verpasste wird nachgeholt, sobald die gemeinsame Sperre (lib/epicSperre.mjs)
 * wieder "frei" meldet. Innerhalb einer Stufe bleibt die Reihenfolge des Aufrufers (bei den Replays das aelteste zuerst - dessen Frist von 31 Tagen
 * laeuft als naechstes ab). "art" kommt aus dem Cup-Katalog (lib/epicCups.ts bestimmeArt); fehlt sie (aeltere Zustaende), entscheidet der Name.
 */
export function nachholRang(f, jetzt = Date.now()) {
  if (!f) return 3;
  const live = f.status === 'live' || f.live === true
    || (Number(f.begin) <= jetzt && jetzt <= Number(f.end));
  if (live) return 0;
  const art = String(f.art ?? '').toLowerCase();
  const s = `${f.windowId ?? ''} ${f.titel ?? ''} ${f.cupId ?? ''}`.toLowerCase();
  if (art === 'skin' || /shopcup|icon cup|iconcup/.test(s)) return 1;
  if (art === 'cash' || /cashcup|cash cup|shadowcup|shadow cup|\bvcc\b/.test(s)) return 2;
  return 3;
}

/** Vergleich fuer Array.sort - stabil, die Reihenfolge innerhalb einer Stufe bleibt. */
export const nachRang = (a, b) => nachholRang(a) - nachholRang(b);
