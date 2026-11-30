// Zaehlen und Pruefen der Awards-Stimmen (lib/awards) - reine Funktionen ohne Speicher, damit sie sich testen lassen
// (scripts/test/awardsZaehlung.test.mjs).
//
// Eine Tagesdatei (awards-2026-stimmen/<tag>.json): { <kategorie>: { <waehler>: <nominierter> }, _zeit: { <kategorie>: { <waehler>: ms } } }.
// Schluessel mit "_" am Anfang sind keine Kategorien (seit 30.11.2026: der Zeitpunkt jeder Stimme fuer die Betrugspruefung).
//
// Ausgeschlossene Waehler (Betreiber, 30.11.2026: "Stimmen dieses Kontos nicht werten", umkehrbar, mit Grund) zaehlen nirgends: weder in den
// Zahlen noch beim Sieger. Waehler-Kennungen ("k:<konto>", "e:<epic>") verlassen diese Funktionen nur in waehlerAnalyse - und die ist nur fuer
// den Admin. auszaehlen liefert ausschliesslich Zahlen.

/** @typedef {Record<string, Record<string, string> | undefined> & { _zeit?: Record<string, Record<string, number>> }} Tagesstimmen */

/** Ist dieser Schluessel einer Tagesdatei eine Kategorie? */
export const istKategorie = (k) => typeof k === 'string' && !k.startsWith('_');

/**
 * Stimmen zaehlen - nur Zahlen, keine Kennungen.
 * @param {Record<string, Tagesstimmen>} alle  tag -> Tagesstimmen
 * @param {Set<string> | string[]} [ausgeschlossen]  Waehler, deren Stimmen nicht zaehlen
 * @param {Map<string, string>} [gleich]  Kennung eines geloeschten Kontos -> Kennung des heutigen Kontos derselben Person (lib/awardsZugang
 *   gleicheWaehler): am selben Tag in derselben Kategorie zaehlt dann nur die fruehere der beiden Stimmen (Betreiber, 30.11.2026 - Konto loeschen
 *   und neu anlegen gibt keine zweite Stimme).
 */
export function auszaehlen(alle, ausgeschlossen = new Set(), gleich = new Map()) {
  const raus = ausgeschlossen instanceof Set ? ausgeschlossen : new Set(ausgeschlossen);
  const person = (w) => gleich.get(w) ?? w;
  const z = { gesamt: {}, verlauf: {}, tage: {}, waehlerJeKategorie: {}, stimmen: 0, waehler: 0, ausgeschlosseneStimmen: 0, doppelteStimmen: 0 };
  const alleWaehler = new Set();
  const jeKat = new Map();
  for (const [tag, s] of Object.entries(alle ?? {})) {
    const tagWaehler = new Set();
    let tagStimmen = 0;
    for (const [k, wer] of Object.entries(s ?? {})) {
      if (!istKategorie(k) || !wer || typeof wer !== 'object') continue;
      const g = (z.gesamt[k] ??= {});
      const v = ((z.verlauf[k] ??= {})[tag] ??= {});
      const kw = jeKat.get(k) ?? new Set();
      jeKat.set(k, kw);
      const zeit = (s._zeit && s._zeit[k]) || {};
      // Frueheste Stimme zuerst (ohne Zeitpunkt: in der Reihenfolge der Datei) - sie gilt, wenn eine Person zweimal abgestimmt hat.
      const reihe = Object.entries(wer).map(([w, n], i) => ({ w, n, t: typeof zeit[w] === 'number' ? zeit[w] : Number.MAX_SAFE_INTEGER, i }))
        .sort((a, b) => a.t - b.t || a.i - b.i);
      const gezaehlt = new Set();
      for (const { w, n } of reihe) {
        if (typeof n !== 'string') continue;
        if (raus.has(w)) { z.ausgeschlosseneStimmen += 1; continue; }
        const p = person(w);
        if (gezaehlt.has(p)) { z.doppelteStimmen += 1; continue; }
        gezaehlt.add(p);
        g[n] = (g[n] ?? 0) + 1;
        v[n] = (v[n] ?? 0) + 1;
        tagWaehler.add(p); alleWaehler.add(p); kw.add(p);
        tagStimmen += 1;
      }
    }
    z.tage[tag] = { stimmen: tagStimmen, waehler: tagWaehler.size };
    z.stimmen += tagStimmen;
  }
  for (const [k, w] of jeKat) z.waehlerJeKategorie[k] = w.size;
  z.waehler = alleWaehler.size;
  return z;
}

/** Die eigenen Stimmen eines Waehlers an einem Tag: kategorie -> nominierter (fuer /api/awards/stimme). */
export function meineStimmen(tag, waehler) {
  const aus = {};
  for (const [k, wer] of Object.entries(tag ?? {})) {
    if (!istKategorie(k) || !wer || typeof wer !== 'object') continue;
    if (typeof wer[waehler] === 'string') aus[k] = wer[waehler];
  }
  return aus;
}

/**
 * Der Sieger einer Kategorie: von Hand gesetzt, sonst wer die meisten (gewerteten) Stimmen hat; bei Gleichstand der weiter oben Stehende.
 * @param {{ sieger?: string | null, nominierte: Array<{ id: string, entwurf?: boolean }> }} k
 * @param {Record<string, number> | null | undefined} zahlen
 */
export function siegerVon(k, zahlen) {
  if (k.sieger && k.nominierte.some((n) => n.id === k.sieger)) return k.sieger;
  let best = null;
  let max = 0;
  for (const n of k.nominierte) {
    if (n.entwurf) continue;
    const z = zahlen?.[n.id] ?? 0;
    if (z > max) { max = z; best = n.id; }
  }
  return best;
}

/**
 * Die Waehler fuer den Admin: je Waehler seine Stimmen je Kategorie und Tag, dazu Hinweise auf Auffaelliges. Nur fuer /api/awards/waehler.
 *
 * Hinweise (Betreiber, 30.11.2026), ohne mehr preiszugeben als noetig:
 *   welle         mindestens 3 Konten, binnen 10 Minuten angelegt, die in einer Kategorie dasselbe waehlen
 *   neu-einzeln   heute (Berliner Tag) angelegt und genau eine Stimme
 *   anschluss     teilt einen Anschluss mit anderen Waehlern - nur als Gruppe "A", "B" ... mit Anzahl, nie die Adresse selbst
 *   ohne-konto    zur Kennung gibt es kein Konto mehr
 *
 * @param {Record<string, Tagesstimmen>} alle
 * @param {Map<string, { name: string, angelegt?: string | null, anschluesse?: string[] }>} konten  waehler -> Konto (die Anschluesse nur hier)
 * @param {{ heute: string, tagVon: (ms: number) => string }} o
 */
export function waehlerAnalyse(alle, konten, o) {
  /** @type {Map<string, { stimmen: Record<string, Record<string, string>>, zeiten: number[], tage: Set<string>, gesamt: number }>} */
  const wer = new Map();
  for (const [tag, s] of Object.entries(alle ?? {})) {
    const zeiten = (s && s._zeit) || {};
    for (const [k, liste] of Object.entries(s ?? {})) {
      if (!istKategorie(k) || !liste || typeof liste !== 'object') continue;
      for (const [w, n] of Object.entries(liste)) {
        if (typeof n !== 'string') continue;
        const e = wer.get(w) ?? { stimmen: {}, zeiten: [], tage: new Set(), gesamt: 0 };
        ((e.stimmen[k] ??= {})[tag] = n);
        const t = zeiten[k]?.[w];
        if (typeof t === 'number') e.zeiten.push(t);
        e.tage.add(tag);
        e.gesamt += 1;
        wer.set(w, e);
      }
    }
  }

  // Gruppen gemeinsamer Anschluesse (Union-Find ueber die Anschluesse der Waehler).
  const eltern = new Map();
  const finde = (x) => { while (eltern.get(x) !== x) { eltern.set(x, eltern.get(eltern.get(x))); x = eltern.get(x); } return x; };
  const verbinde = (a, b) => { const ra = finde(a); const rb = finde(b); if (ra !== rb) eltern.set(ra, rb); };
  const anschlussBesitzer = new Map();
  for (const w of wer.keys()) {
    eltern.set(w, w);
    for (const a of konten.get(w)?.anschluesse ?? []) {
      if (!a) continue;
      const vor = anschlussBesitzer.get(a);
      if (vor) verbinde(w, vor); else anschlussBesitzer.set(a, w);
    }
  }
  const gruppenGroesse = new Map();
  for (const w of wer.keys()) gruppenGroesse.set(finde(w), (gruppenGroesse.get(finde(w)) ?? 0) + 1);
  const gruppenName = new Map();
  const buchstabe = (i) => (i < 26 ? String.fromCharCode(65 + i) : `${String.fromCharCode(65 + Math.floor(i / 26) - 1)}${String.fromCharCode(65 + (i % 26))}`);
  [...gruppenGroesse.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1])
    .forEach(([wurzel], i) => gruppenName.set(wurzel, buchstabe(i)));

  // Wellen: je Kategorie und Nominiertem die Anlagezeiten der Waehler; 3+ binnen 10 Minuten.
  const welle = new Map(); // waehler -> groesste Welle
  const FENSTER = 10 * 60_000;
  const jeWahl = new Map();
  for (const [w, e] of wer) {
    const angelegt = Date.parse(konten.get(w)?.angelegt ?? '');
    if (!Number.isFinite(angelegt)) continue;
    for (const [k, tage] of Object.entries(e.stimmen)) {
      for (const n of new Set(Object.values(tage))) {
        const sch = `${k}|${n}`;
        const l = jeWahl.get(sch) ?? [];
        l.push({ w, angelegt });
        jeWahl.set(sch, l);
      }
    }
  }
  for (const l of jeWahl.values()) {
    l.sort((a, b) => a.angelegt - b.angelegt);
    let anfang = 0;
    for (let ende = 0; ende < l.length; ende++) {
      while (l[ende].angelegt - l[anfang].angelegt > FENSTER) anfang++;
      const n = ende - anfang + 1;
      if (n >= 3) for (let i = anfang; i <= ende; i++) welle.set(l[i].w, Math.max(welle.get(l[i].w) ?? 0, n));
    }
  }

  const aus = [];
  for (const [w, e] of wer) {
    const k = konten.get(w);
    const hinweise = [];
    if (!k) hinweise.push({ art: 'ohne-konto', text: 'No account found for this voter any more' });
    const wl = welle.get(w);
    if (wl) hinweise.push({ art: 'welle', text: `${wl} accounts created within 10 minutes voted the same nominee` });
    if (k?.angelegt && o.tagVon(Date.parse(k.angelegt)) === o.heute && e.gesamt === 1) hinweise.push({ art: 'neu-einzeln', text: 'Account created today, single vote' });
    const gruppe = gruppenName.get(finde(w)) ?? null;
    if (gruppe) hinweise.push({ art: 'anschluss', text: `Shares a connection with ${gruppenGroesse.get(finde(w)) - 1} other voter(s) - group ${gruppe}` });
    aus.push({
      waehler: w,
      stimmen: e.stimmen,
      gesamt: e.gesamt,
      tage: [...e.tage].sort(),
      letzteStimme: e.zeiten.length ? Math.max(...e.zeiten) : null,
      gruppe,
      gruppeGroesse: gruppe ? gruppenGroesse.get(finde(w)) : null,
      hinweise,
    });
  }
  aus.sort((a, b) => b.gesamt - a.gesamt || String(a.waehler).localeCompare(String(b.waehler)));
  return aus;
}
