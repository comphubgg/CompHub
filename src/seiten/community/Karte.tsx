import { AnimatePresence, motion } from 'framer-motion';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Segment } from '../../ds/Bausteine';
import { Kipp, Regler } from './teileA';
import { Abzeichen, EBENEN, GRUPPEN_KARTE, NUR_LOKAL, SymbolVorlagen, chanceVon, ebeneVon, symbolBild, typVon, useOriginalSymbole } from './kartenSymbole';
import { MeineZeichnungen, Strich, TextBlase, ZeichenAktionen, ZeichenEbene, ZeichenLeiste, zeichneFormen, useZeichnen, type Zeichnung } from './Zeichnen';
import { waffeVon } from './waffenNamen';
import KartenLeinwand, { HINTERGRUND, bildLaden, meerSchleier, type BildInfo, type Sicht } from './karte/KartenLeinwand';
import { INSEL_GRUPPEN, benannt, orteVon, useInseln, type Insel, type Rahmen } from './karte/inseln';
import kistenDatei from './karte/kisten-aus-replays.json?url';
// Truhen je Insel aus unseren Cup-Replays (tools/kisten-aus-replays.mjs): jede Datei dort gilt von selbst fuer die Insel mit demselben Schluessel.
const KISTEN_DATEIEN = import.meta.glob('./karte/kisten/*.json', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
function kistenAdresse(insel: Insel | null | undefined): string | null {
  if (!insel?.kisten) return null;   // ohne eigenen Weltausschnitt traegt die Datei einen geschaetzten (rahmen)
  return KISTEN_DATEIEN[`./karte/kisten/${insel.kisten}.json`] ?? (insel.kisten === 'br-s43' ? kistenDatei : null);
}
const BEUTE_GELADEN = new Map<string, Promise<BeuteDatei>>();
import { kistenZusammenfassen } from './karte/kistenZusammenfassen';

/*
 * Interaktive Karte (Neubau 5.12.2026, Betreiber: "soll sich anfuehlen wie die Karte von fortnite.gg, nur im CompHub-Stil").
 *
 *   - Links eine schmale Leiste: oben die Insel-Auswahl (karte/inseln.ts - jede Insel, fuer die wir ein Bild haben, gruppiert nach Battle Royale /
 *     Reload / Blitz / Other), darunter direkt die Kategorien mit Anzahl und Auge (Loot, Movement, ..., Locations) - keine Reiter mehr.
 *   - Rechts die Karte: Bild ueber WebGL (karte/KartenLeinwand.tsx - bikubisch beim Vergroessern; ein schaerferes Bild gibt es nicht, siehe dort),
 *     Marker in Bildschirm-Pixeln, schwebende Werkzeuge oben rechts (Stift = Zeichnen, Ordner = meine Zeichnungen, Zahnrad, Download), Zoom unten rechts.
 *   - Marker wie fortnite.gg: weit draussen fallen gleichartige, sich ueberdeckende Objekte zu EINEM Symbol mit gelber Zahl zusammen (je Zoomstufe
 *     fest, damit beim Verschieben nichts springt), nah dran steht jedes Objekt einzeln. Klick auf einen Haufen zoomt hinein.
 *
 * Daten je Insel (nur, wo wir sie haben - Marker nur auf Inseln mit Weltausschnitt):
 *   - Truhen und Munitionskisten: unsere eigenen Cup-Replays (karte/kisten-aus-replays.json, Saison 43: wo Spieler in mindestens 3 von 80 Spielen
 *     eine Truhe/Kiste geoeffnet haben - ungefaehre Lage, nie geoeffnete fehlen; Punkte einer Truhe zusammengefasst, siehe karte/kistenZusammenfassen). Eigene Daten, gehen mit in den V2-Bau.
 *     Weitere Inseln (6.12.2026): karte/kisten/<schluessel>.json aus tools/kisten-aus-replays.mjs - "reload-SourSpawn" (Nitemare, 217 Games FNCS Solo
 *     Reload), "reload-PiperBoot" (Surf City, 84 Games Reload ZB Duos Cash Cups), "br-s44" sobald es S44-Replays mit Truhen gibt. Jede Datei dort
 *     gilt von selbst fuer die Insel mit demselben Schluessel (inseln.ts: kisten). Reload: Punkte ausserhalb der gezeigten Insel (Startinsel) fallen weg.
 *   - Orte: Epics Ortspunkte ueber /api/fortnite-map (heute) bzw. ?saison=N (eingefroren).
 *   - NUR LOKAL (nie online, nie im Repo, Betreiber-Regel): /hub-daten/objekte.json aus dem Export der Spieldateien (alle Objektarten mit
 *     Spawn-Chance, Format { objekte: [{ typ, x, y, z, x2?, y2?, chance?, name?, gruppe? }] }) fuer die Insel von heute, die Original-Symbole
 *     (kartenSymbole.tsx) und die 3D-Ansicht /hub-daten/3d/index.html (bekommt die Objekte per postMessage, tools/export-auftrag.md).
 *     Online fragt die Seite gar nicht erst danach (NUR_LOKAL).
 */

interface Objekt {
  typ: string; x: number; y: number; z?: number; x2?: number; y2?: number; chance?: number; name?: string; gruppe?: string; nr: number;
  beute?: { geoeffnet: number; anteil: number; loot: Array<{ item: string; n: number }> };
  /** Lage im Bild 0..1 */ fx: number; fy: number; fx2?: number; fy2?: number;
}
interface BeuteDatei { spiele: number; saison?: number; stand?: string; rahmen?: Rahmen; objekte: Array<{ typ: string; x: number; y: number; z?: number; geoeffnet: number; anteil: number; loot: Array<{ item: string; n: number }> }> }
interface Ort { id: string; name: string; x: number; y: number; fx: number; fy: number; gross: boolean }
interface Gruppe { id: string; typ: string; fx: number; fy: number; liste: Objekt[]; linie?: boolean }

/** Truhen aus den Replays: nur Stellen, die in mindestens so vielen Spielen geoeffnet wurden (darunter ist es oft verstreute Beute). */
const MIN_SPIELE = 3;
/** Tiefster Zoom: das Bild hoechstens so oft vergroessert (je Bildpunkt). fortnite.gg geht tiefer - mit eigenen Kacheln, die wir nicht haben. */
const MAX_VERGROESSERUNG = 6;
const GRID = 10; const SPALTEN = 'ABCDEFGHIJ';
const ORT_RAND = '1px 0 0 #05070c, -1px 0 0 #05070c, 0 1px 0 #05070c, 0 -1px 0 #05070c, 1px 1px 0 #05070c, -1px 1px 0 #05070c, 1px -1px 0 #05070c, -1px -1px 0 #05070c, 0 2px 4px rgba(0,0,0,0.6)';
const STAPEL_GELB = '#ffd21a';
const DREI_D = '/hub-daten/3d/index.html';
const START_EINST = { gruppieren: true, groesse: 100, deckkraft: 100, text: 100, hell: 100, kontrast: 100, saett: 100 };
const MUNITION: Record<string, string> = {
  AthenaAmmoDataBulletsMedium: 'Medium ammo', AthenaAmmoDataBulletsLight: 'Light ammo', AthenaAmmoDataBulletsHeavy: 'Heavy ammo', AthenaAmmoDataShells: 'Shells',
  AmmoDataRockets: 'Rockets', MetalItemData: 'Metal', StoneItemData: 'Brick', WoodItemData: 'Wood', AthenaAmmoDataEnergyCell: 'Energy cells',
};
const SELTEN_BEUTE: Record<string, [string, string]> = { C: ['Common', '#9ca3af'], UC: ['Uncommon', '#4ade80'], R: ['Rare', '#38bdf8'], VR: ['Epic', '#c084fc'], SR: ['Legendary', '#fb923c'], UR: ['Mythic', '#facc15'] };
function beuteName(item: string): { name: string; bild: string | null; selten?: [string, string] } {
  if (MUNITION[item]) return { name: MUNITION[item], bild: null };
  const w = waffeVon(item);
  const m = /_(C|UC|R|VR|SR|UR)(_Ore_T0\d|_T0\d)?$/i.exec(item);
  return { ...w, selten: m ? SELTEN_BEUTE[m[1].toUpperCase()] : undefined };
}
const imFeld = (fx: number, fy: number) => `${SPALTEN[Math.min(GRID - 1, Math.max(0, Math.floor(fx * GRID)))]}${Math.min(GRID, Math.max(1, Math.floor(fy * GRID) + 1))}`;
const meter = (cm: number) => `${Math.round(cm / 100).toLocaleString('en')} m`;
const zuBruch = (r: Rahmen, x: number, y: number) => [(x - r.x0) / r.spanne, (y - r.y0) / r.spanne] as const;
const jsonLaden = (u: string) => fetch(u, { cache: 'no-store' }).then((r) => { if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) throw new Error('fehlt'); return r.json(); });

/** Lage und Groesse des gelben Zahl-Kreises eines Haufens (relativ zur Markermitte) - null bei einem einzelnen Objekt. */
function zahlKreis(gross: number, n: number) {
  if (n < 2) return null;
  const text = n > 999 ? '999+' : String(n);
  const h = Math.max(13, Math.round(gross * 0.56)); const pt = h * 0.7;
  return { text, h, pt, b: text.length === 1 ? h : h + (text.length - 1) * pt * 0.58, dx: -gross * 0.34, dy: -gross * 0.3 };
}

export default function Karte() {
  const [suchParam, setSuchParam] = useSearchParams();
  const inseln = useInseln();
  const inselId = suchParam.get('insel');
  const insel: Insel | null = useMemo(() => (inseln ? inseln.liste.find((i) => i.id === inselId) ?? inseln.liste.find((i) => i.heute) ?? inseln.liste[0] : null), [inseln, inselId]);
  const waehleInsel = useCallback((id: string) => {
    setSuchParam((p) => { const n = new URLSearchParams(p); n.set('insel', id); return n; }, { replace: true });
  }, [setSuchParam]);
  const original = useOriginalSymbole();
  const [ansicht, setAnsicht] = useState<'2d' | '3d'>('2d');

  /* ---------------------------------------------- Daten */
  const [bildInfo, setBildInfo] = useState<{ src: string; info: BildInfo } | null>(null);
  const [bildFehler, setBildFehler] = useState<string | null>(null);
  const [orteRoh, setOrteRoh] = useState<Array<{ id: string; name: string; x: number; y: number }>>([]);
  useEffect(() => { if (!insel || !inseln) return; let weg = false; setOrteRoh([]); orteVon(insel, inseln.orteHeute).then((o) => { if (!weg) setOrteRoh(o); }).catch(() => {}); return () => { weg = true; }; }, [insel, inseln]);
  const orte: Ort[] = useMemo(() => {
    const r = insel?.rahmen; if (!r || bildInfo?.src !== insel?.bild) return [];   // Namen erst mit dem Bild
    return orteRoh.map((o) => { const [fx, fy] = zuBruch(r, o.x, o.y); return { ...o, fx, fy, gross: benannt(o) }; }).filter((o) => o.fx > 0 && o.fx < 1 && o.fy > 0 && o.fy < 1);
  }, [orteRoh, insel, bildInfo]);
  // Export der Spieldateien - nur lokal, nur fuer die Insel von heute
  const [exportRoh, setExportRoh] = useState<Array<Omit<Objekt, 'fx' | 'fy' | 'nr'>> | null>(null);
  const [exportStand, setExportStand] = useState<{ build?: string; am?: string; probe?: string } | null>(null);
  useEffect(() => {
    if (!NUR_LOKAL) { setExportRoh([]); return; }
    const probe = new URLSearchParams(window.location.search).get('probe') === '1';
    jsonLaden(probe ? '/hub-daten/objekte-beispiel.json' : '/hub-daten/objekte.json').then((j) => {
      const liste = (Array.isArray(j) ? j : j?.objekte ?? []) as Objekt[];
      setExportRoh(liste.filter((o) => Number.isFinite(o?.x) && Number.isFinite(o?.y)).map((o) => ({ ...o, typ: typVon(String(o.typ ?? '')) })));
      if (!Array.isArray(j)) setExportStand({ build: typeof j?.build === 'string' ? j.build : undefined, am: typeof j?.exportedAt === 'string' ? j.exportedAt : undefined, probe: j?.probe ? String(j.hinweis ?? 'Sample data') : undefined });
    }).catch(() => setExportRoh([]));
  }, []);
  // Truhen aus unseren Cup-Replays, je Insel eine Datei (S43 lokal erst der Stand der Ablage, sonst die mitgebaute Datei)
  const beuteAdresse = kistenAdresse(insel);
  const [beuteRoh, setBeuteRoh] = useState<{ adresse: string; datei: BeuteDatei } | null>(null);
  useEffect(() => {
    if (!beuteAdresse) return undefined;
    let weg = false;
    let p = BEUTE_GELADEN.get(beuteAdresse);
    if (!p) {
      const roh: Promise<BeuteDatei> = NUR_LOKAL && beuteAdresse === kistenDatei ? jsonLaden('/hub-daten/kisten-aus-replays.json').catch(() => jsonLaden(kistenDatei)) : jsonLaden(beuteAdresse);
      p = roh.then((j: BeuteDatei) => ({ ...j, objekte: kistenZusammenfassen((j.objekte ?? []).filter((o) => Number.isFinite(o.x) && Number.isFinite(o.y)), j.spiele ?? 0) }));
      p.catch(() => BEUTE_GELADEN.delete(beuteAdresse!));
      BEUTE_GELADEN.set(beuteAdresse, p);
    }
    p.then((datei) => { if (!weg) setBeuteRoh({ adresse: beuteAdresse, datei }); }).catch(() => {});
    return () => { weg = true; };
  }, [beuteAdresse]);
  const beute = beuteRoh && beuteRoh.adresse === beuteAdresse ? beuteRoh.datei : null;
  // Weltausschnitt: der gemessene der Insel, sonst der aus unseren Replays geschaetzte der Truhen-Datei (tools/kisten-aus-replays.mjs)
  const weltRahmen: Rahmen | null = insel?.rahmen ?? (beute?.rahmen && Number.isFinite(beute.rahmen.spanne) ? beute.rahmen : null);
  // Was ausserhalb der gezeigten Insel liegt (die Startinsel der Reload-Karten, offenes Meer), bleibt weg - gemessen an der Landmaske des Bildes.
  const maskeDaten = useMemo(() => {
    if (!bildInfo || bildInfo.src !== insel?.bild) return null;
    const m = bildInfo.info.maske; const g = m.getContext('2d'); if (!g) return null;
    return { n: m.width, d: g.getImageData(0, 0, m.width, m.height).data };
  }, [bildInfo, insel]);
  const mitExport = !!insel?.heute && !!exportRoh?.length;
  const objekte: Objekt[] = useMemo(() => {
    const r = weltRahmen; if (!r) return [];
    const mit = (o: Omit<Objekt, 'fx' | 'fy' | 'nr'>, nr: number): Objekt => {
      const [fx, fy] = zuBruch(r, o.x, o.y);
      const zwei = typeof o.x2 === 'number' && typeof o.y2 === 'number' ? zuBruch(r, o.x2, o.y2) : null;
      return { ...o, nr, fx, fy, ...(zwei ? { fx2: zwei[0], fy2: zwei[1] } : {}) };
    };
    if (mitExport) return exportRoh!.map(mit);
    if (beute) {
      const aufLand = (o: Objekt) => {
        if (!maskeDaten) return false;
        const { n, d } = maskeDaten; const px = Math.floor(o.fx * n); const py = Math.floor(o.fy * n);
        return px >= 0 && py >= 0 && px < n && py < n && d[(py * n + px) * 4] > 100;
      };
      return beute.objekte.filter((b) => b.geoeffnet >= MIN_SPIELE).map((b, i) => mit({ typ: b.typ === 'ammo_box' ? 'ammo' : 'chest', x: b.x, y: b.y, z: b.z, beute: { geoeffnet: b.geoeffnet, anteil: b.anteil, loot: b.loot } }, i)).filter(aufLand);
    }
    return [];
  }, [insel, mitExport, exportRoh, beute, maskeDaten, weltRahmen]);
  const ausReplays = !mitExport && objekte.length > 0;

  /* ---------------------------------------------- Sichtbarkeit (Kategorien) */
  const [aus, setAus] = useState<Record<string, boolean>>({});
  const an = useCallback((typ: string) => !aus[typ], [aus]);
  const zaehlen = useMemo(() => { const m: Record<string, number> = {}; for (const o of objekte) m[o.typ] = (m[o.typ] ?? 0) + 1; return m; }, [objekte]);
  const ortZahl = useMemo(() => ({ ort: orte.filter((o) => o.gross).length, landmarke: orte.filter((o) => !o.gross).length }), [orte]);
  const [einst, setEinst] = useState(START_EINST);
  const [gitter, setGitter] = useState(false);
  const [minChance, setMinChance] = useState(0);
  const mitChance = useMemo(() => objekte.some((o) => chanceVon(o) !== null), [objekte]);
  const sichtbar = useMemo(() => objekte.filter((o) => { if (aus[o.typ]) return false; const c = chanceVon(o); return !c || c.wert * 100 >= minChance - 1e-9; }), [objekte, aus, minChance]);

  /* ---------------------------------------------- Verschieben und Zoomen */
  const rahmen = useRef<HTMLDivElement>(null);
  const [groesse, setGroesse] = useState({ b: 0, h: 0 });
  const [sicht, setSicht] = useState<Sicht>({ s: 1, tx: 0, ty: 0 });
  const basis = Math.max(1, Math.min(groesse.b, groesse.h));
  const kante = basis * sicht.s;
  const natur = bildInfo?.info.breite ?? 2048;
  const grenzen = useCallback((s: number) => Math.min((natur * MAX_VERGROESSERUNG) / basis, Math.max(0.45, s)), [natur, basis]);
  useEffect(() => {
    const el = rahmen.current; if (!el) return undefined;
    const ro = new ResizeObserver(() => setGroesse({ b: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); return () => ro.disconnect();
  }, [ansicht]);
  const animation = useRef<number | null>(null);
  const fliegen = useCallback((ziel: Sicht, ms = 320) => {
    if (animation.current) cancelAnimationFrame(animation.current);
    const von = { ...sichtRef.current }; const t0 = performance.now();
    const schritt = (t: number) => {
      const k = Math.min(1, (t - t0) / ms); const e = 1 - (1 - k) ** 3;
      // Zoom logarithmisch, Lage so, dass der Zielpunkt gleichmaessig wandert
      const s = von.s * (ziel.s / von.s) ** e;
      const f = (ziel.s === von.s) ? e : (s - von.s) / (ziel.s - von.s);
      setSicht({ s, tx: von.tx + (ziel.tx - von.tx) * f, ty: von.ty + (ziel.ty - von.ty) * f });
      animation.current = k < 1 ? requestAnimationFrame(schritt) : null;
    };
    animation.current = requestAnimationFrame(schritt);
  }, []);
  const sichtRef = useRef(sicht); sichtRef.current = sicht;
  /** Sicht, die den Bildausschnitt (Anteile 0..1) mit Rand fuellt. */
  const sichtAuf = useCallback((l: number, o: number, r: number, u: number, rand = 0.06): Sicht => {
    const b = groesse.b || 800; const h = groesse.h || 800;
    const k = Math.min(b * (1 - 2 * rand) / Math.max(0.001, r - l), h * (1 - 2 * rand) / Math.max(0.001, u - o));
    const s = grenzen(k / basis); const kk = s * basis;
    return { s, tx: b / 2 - ((l + r) / 2) * kk, ty: h / 2 - ((o + u) / 2) * kk };
  }, [groesse, basis, grenzen]);
  const startSicht = useCallback(() => { const land = bildInfo?.info.land; return land ? sichtAuf(land.l, land.o, land.r, land.u, 0.05) : sichtAuf(0, 0, 1, 1, 0.02); }, [bildInfo, sichtAuf]);
  // Neue Insel bzw. erste Groesse: auf die Landflaeche einpassen
  // Aendert sich die Groesse (Vollbild, Fenster, Seitenleiste), wird neu eingepasst, solange niemand die Sicht bewegt hat - sonst bleibt die Mitte
  // stehen (Betreiber 6.12.2026: im Vollbild lag die Insel klein oben links)
  const eingepasst = useRef<string | null>(null);
  const passend = useRef<Sicht | null>(null);
  const vorGroesse = useRef(groesse);
  useEffect(() => {
    const alt = vorGroesse.current; vorGroesse.current = groesse;
    if (!bildInfo || !groesse.b || !insel || bildInfo.src !== insel.bild) return;
    if (eingepasst.current !== insel.id || sichtRef.current === passend.current) {
      eingepasst.current = insel.id; const v = startSicht(); passend.current = v; setSicht(v); return;
    }
    if (alt.b && (alt.b !== groesse.b || alt.h !== groesse.h)) setSicht((v) => ({ ...v, tx: v.tx + (groesse.b - alt.b) / 2, ty: v.ty + (groesse.h - alt.h) / 2 }));
  }, [bildInfo, groesse, insel, startSicht]);
  const zoomen = useCallback((faktor: number, mx?: number, my?: number, weich = false) => {
    const v = sichtRef.current; const s = grenzen(v.s * faktor);
    const px = mx ?? groesse.b / 2; const py = my ?? groesse.h / 2;
    const ziel = { s, tx: px - (px - v.tx) * (s / v.s), ty: py - (py - v.ty) * (s / v.s) };
    if (weich) fliegen(ziel, 260); else { if (animation.current) { cancelAnimationFrame(animation.current); animation.current = null; } setSicht(ziel); }
  }, [groesse, grenzen, fliegen]);
  useEffect(() => {
    const el = rahmen.current; if (!el) return undefined;
    const rad = (e: WheelEvent) => {
      e.preventDefault(); const r = el.getBoundingClientRect();
      const d = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      zoomen(Math.exp(-Math.max(-160, Math.min(160, d)) * 0.0024), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', rad, { passive: false });
    return () => el.removeEventListener('wheel', rad);
  }, [zoomen]);

  /* ---------------------------------------------- Zeichnen */
  const z = useZeichnen(insel?.id ?? '');
  const [zeichnen, setZeichnen] = useState(false);
  useEffect(() => { if (z.geteilt) setZeichnen(true); }, [z.geteilt]);
  const zuBild = useCallback((cx: number, cy: number): [number, number] => {
    const rr = rahmen.current!.getBoundingClientRect(); const v = sichtRef.current; const k = basis * v.s;
    return [((cx - rr.left - v.tx) / k) * 1000, ((cy - rr.top - v.ty) / k) * 1000];
  }, [basis]);
  const zuSchirm = useCallback((p: [number, number]): [number, number] => [sicht.tx + (p[0] / 1000) * kante, sicht.ty + (p[1] / 1000) * kante], [sicht, kante]);
  const zeichnenStarten = () => { setAnsicht('2d'); setZeichnen(true); setOffen(null); };
  const zeichnenFertig = () => { z.setWerkzeug(null); setZeichnen(false); };
  useEffect(() => {
    if (!zeichnen) return undefined;
    const taste = (e: KeyboardEvent) => {
      const imFeld = (e.target as HTMLElement)?.closest?.('input, textarea, [contenteditable]');
      if (imFeld) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) z.wieder(); else z.rueck(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); z.wieder(); return; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && z.auswahl !== null) { e.preventDefault(); z.loeschen(); return; }
      if (e.key === 'Escape') { if (z.entwurf) z.abbrechen(); else if (z.auswahl !== null) z.setAuswahl(null); else if (z.werkzeug) z.setWerkzeug(null); }
      if (e.key === 'Enter' && z.entwurf?.a === 'polygon') z.polygonFertig();
    };
    window.addEventListener('keydown', taste); return () => window.removeEventListener('keydown', taste);
  }, [zeichnen, z]);

  /* ---------------------------------------------- Zeiger: ziehen, zwei Finger, zeichnen */
  const zeiger = useRef(new Map<number, { x: number; y: number }>());
  const ziehen = useRef<{ x: number; y: number; tx: number; ty: number; bewegt: boolean } | null>(null);
  const zwei = useRef<{ d: number; mx: number; my: number; v: Sicht } | null>(null);
  const gezogen = useRef(false);
  const [maus, setMaus] = useState<{ fx: number; fy: number } | null>(null);
  const lokal = (e: { clientX: number; clientY: number }) => { const r = rahmen.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  function runter(e: React.PointerEvent) {
    if (e.pointerType === 'mouse' && e.button > 0) return;
    // Zeiger erst festhalten, wenn wirklich gezogen oder gezeichnet wird - sonst landet der Klick auf dem Rahmen statt auf dem Haufen darunter
    zeiger.current.set(e.pointerId, lokal(e));
    if (zeiger.current.size === 2) {
      const [a, b] = [...zeiger.current.values()];
      z.abbrechen(); ziehen.current = null;
      zwei.current = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, v: sichtRef.current };
      return;
    }
    gezogen.current = false;
    if (zeichnen && z.werkzeug) { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); const p = zuBild(e.clientX, e.clientY); z.runter(p, (12 / kante) * 1000); return; }
    ziehen.current = { x: e.clientX, y: e.clientY, tx: sicht.tx, ty: sicht.ty, bewegt: false };
  }
  function bewegen(e: React.PointerEvent) {
    const p = lokal(e);
    if (zeiger.current.has(e.pointerId)) zeiger.current.set(e.pointerId, p);
    setMaus({ fx: (p.x - sicht.tx) / kante, fy: (p.y - sicht.ty) / kante });
    const zw = zwei.current;
    if (zw && zeiger.current.size >= 2) {
      const [a, b] = [...zeiger.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y); const mx = (a.x + b.x) / 2; const my = (a.y + b.y) / 2;
      const s = grenzen(zw.v.s * (d / Math.max(1, zw.d)));
      setSicht({ s, tx: mx - (zw.mx - zw.v.tx) * (s / zw.v.s), ty: my - (zw.my - zw.v.ty) * (s / zw.v.s) });
      gezogen.current = true; return;
    }
    if (zeichnen && z.werkzeug) { z.bewegen(zuBild(e.clientX, e.clientY)); return; }
    const zg = ziehen.current; if (!zg) return;
    const dx = e.clientX - zg.x; const dy = e.clientY - zg.y;
    if (!zg.bewegt && Math.abs(dx) + Math.abs(dy) > 4) { zg.bewegt = true; gezogen.current = true; (e.currentTarget as Element).setPointerCapture?.(e.pointerId); if (animation.current) { cancelAnimationFrame(animation.current); animation.current = null; } }
    if (zg.bewegt) setSicht((v) => ({ ...v, tx: zg.tx + dx, ty: zg.ty + dy }));
  }
  function hoch(e: React.PointerEvent) {
    zeiger.current.delete(e.pointerId);
    if (zeiger.current.size < 2) zwei.current = null;
    const zg = ziehen.current; ziehen.current = null;
    z.hoch();
    // Klick auf freie Karte: Wahl aufheben
    if (zg && !zg.bewegt && !gezogen.current) { setFest(null); if (zeichnen) z.setAuswahl(null); }
  }

  /* ---------------------------------------------- Marker und Haufen */
  const symbolPx = Math.round(Math.min(32, Math.max(19, 16.5 + kante * 0.0017)) * (einst.groesse / 100));
  // Haufen je Zoomstufe (halbe Zweierpotenzen): innerhalb einer Stufe stehen sie fest, beim Hineinzoomen ruecken sie auseinander
  const stufe = Math.round(Math.log2(Math.max(64, kante)) * 2) / 2;
  const gruppen = useMemo(() => {
    const sk = 2 ** stufe;
    // herausgezoomt grosszuegig (wie fortnite.gg), ab Originalgroesse nur noch Symbole, die sich deutlich ueberdecken (z. B. Truhen uebereinander auf mehreren Etagen)
    const rad = !einst.gruppieren ? 0 : sk >= natur ? symbolPx * 0.75 : Math.max(30, symbolPx * 1.55);
    const stapel: Array<{ typ: string; ax: number; ay: number; sx: number; sy: number; liste: Objekt[] }> = [];
    const raster = new Map<string, number[]>();
    for (const o of sichtbar) {
      if (o.fx2 !== undefined) continue;
      const px = o.fx * sk; const py = o.fy * sk;
      let ziel = -1;
      if (rad) {
        const cx = Math.floor(px / rad); const cy = Math.floor(py / rad);
        for (let dx = -1; dx <= 1 && ziel < 0; dx += 1) for (let dy = -1; dy <= 1 && ziel < 0; dy += 1) {
          for (const i of raster.get(`${o.typ}:${cx + dx}:${cy + dy}`) ?? []) if (Math.hypot(stapel[i].ax - px, stapel[i].ay - py) < rad) { ziel = i; break; }
        }
        if (ziel < 0) { const k = `${o.typ}:${cx}:${cy}`; raster.set(k, [...(raster.get(k) ?? []), stapel.length]); }
      }
      if (ziel < 0) { ziel = stapel.length; stapel.push({ typ: o.typ, ax: px, ay: py, sx: 0, sy: 0, liste: [] }); }
      const st = stapel[ziel]; st.sx += o.fx; st.sy += o.fy; st.liste.push(o);
    }
    const rang = (t: string) => EBENEN.findIndex((e) => e.typ === t);
    return stapel.map((g): Gruppe => ({ id: g.liste.length > 1 ? `s:${g.typ}:${g.liste[0].nr}:${g.liste.length}` : `o:${g.liste[0].nr}`, typ: g.typ, fx: g.sx / g.liste.length, fy: g.sy / g.liste.length, liste: g.liste }))
      .sort((a, b) => rang(b.typ) - rang(a.typ) || a.liste.length - b.liste.length);
  }, [sichtbar, stufe, symbolPx, einst.gruppieren, natur]);
  const linien = useMemo(() => sichtbar.filter((o) => o.fx2 !== undefined).map((o): Gruppe => ({ id: `l:${o.nr}`, typ: o.typ, fx: (o.fx + o.fx2!) / 2, fy: (o.fy + o.fy2!) / 2, liste: [o], linie: true })), [sichtbar]);
  const [ueber, setUeber] = useState<string | null>(null);
  const [fest, setFest] = useState<string | null>(null);
  const tippId = fest ?? ueber;
  const tipp = useMemo(() => (tippId ? [...gruppen, ...linien].find((g) => g.id === tippId) ?? null : null), [tippId, gruppen, linien]);
  const geschwister = useMemo(() => {
    const o = tipp?.liste.length === 1 ? tipp.liste[0] : null;
    return o?.gruppe ? objekte.filter((x) => x.gruppe === o.gruppe && x.nr !== o.nr) : [];
  }, [tipp, objekte]);
  const gruppenGroesse = useMemo(() => { const m = new Map<string, number>(); for (const o of objekte) if (o.gruppe) m.set(o.gruppe, (m.get(o.gruppe) ?? 0) + 1); return m; }, [objekte]);
  const markerKlick = useCallback((g: Gruppe) => {
    if (gezogen.current) return;
    if (g.liste.length > 1) {
      // Haufen: so weit hineinzoomen, dass er zerfaellt; liegen die Objekte selbst ganz nah noch aufeinander, die Liste festhalten
      const xs = g.liste.map((o) => o.fx); const ys = g.liste.map((o) => o.fy);
      const breite = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 1e-6);
      const v = sichtRef.current; const maxS = grenzen(Infinity);
      if (v.s >= maxS * 0.98) { setFest((f) => (f === g.id ? null : g.id)); return; }
      const zielKante = Math.max(basis * v.s * 2.2, (symbolPx * 3.2) / breite);
      const s = grenzen(zielKante / basis); const k = s * basis;
      setFest(null);
      fliegen({ s, tx: groesse.b / 2 - g.fx * k, ty: groesse.h / 2 - g.fy * k });
      return;
    }
    setFest((f) => (f === g.id ? null : g.id));
  }, [basis, grenzen, symbolPx, groesse, fliegen]);

  /* ---------------------------------------------- Orte */
  const [gewaehlt, setGewaehlt] = useState<Ort | null>(null);
  useEffect(() => { setGewaehlt(null); setFest(null); setUeber(null); }, [insel?.id]);
  function hin(o: Ort) {
    setAnsicht('2d');
    const s = grenzen(Math.max(sichtRef.current.s, 4)); const k = s * basis;
    fliegen({ s, tx: groesse.b / 2 - o.fx * k, ty: groesse.h / 2 - o.fy * k }, 420);
    setGewaehlt(o);
  }
  const umOrt = useMemo(() => {
    if (!gewaehlt) return [];
    const m: Record<string, number> = {};
    for (const o of objekte) if (Math.hypot(o.x - gewaehlt.x, o.y - gewaehlt.y) < 12_000) m[o.typ] = (m[o.typ] ?? 0) + 1;
    return EBENEN.filter((e) => m[e.typ]).map((e) => ({ typ: e.typ, titel: e.titel, n: m[e.typ] }));
  }, [gewaehlt, objekte]);

  /* ---------------------------------------------- Leiste: Suche, Kategorien, Popups */
  const [suche, setSuche] = useState('');
  const [zu, setZu] = useState<Record<string, boolean>>({});
  const [offen, setOffen] = useState<null | 'einst' | 'zeichnungen'>(null);
  const [inselOffen, setInselOffen] = useState(false);
  const kategorien = useMemo(() => {
    const q = suche.trim().toLowerCase();
    const passt = (t: string) => !q || t.toLowerCase().includes(q);
    const l: Array<{ gruppe: string; kacheln: Array<{ typ: string; titel: string; n: number }> }> = [];
    for (const g of GRUPPEN_KARTE) {
      const kacheln = EBENEN.filter((e) => e.gruppe === g && zaehlen[e.typ] && passt(e.titel)).map((e) => ({ typ: e.typ, titel: e.titel, n: zaehlen[e.typ] }));
      if (kacheln.length) l.push({ gruppe: g, kacheln });
    }
    const orteK = [{ typ: 'ort', titel: 'Named Locations', n: ortZahl.ort }, { typ: 'landmarke', titel: 'Landmarks', n: ortZahl.landmarke }].filter((k) => k.n && passt(k.titel));
    if (orteK.length) l.push({ gruppe: 'Locations', kacheln: orteK });
    return l;
  }, [zaehlen, ortZahl, suche]);
  const ortTreffer = useMemo(() => { const q = suche.trim().toLowerCase(); return q.length < 2 ? [] : orte.filter((o) => o.name.toLowerCase().includes(q)).slice(0, 6); }, [suche, orte]);
  const alleTypen = useMemo(() => [...Object.keys(zaehlen), 'ort', 'landmarke'], [zaehlen]);

  /* ---------------------------------------------- 2D / 3D (3D nur lokal) */
  const [dreiD, setDreiD] = useState(false);
  useEffect(() => {
    if (!NUR_LOKAL) return;
    fetch(DREI_D, { cache: 'no-store' }).then((r) => (r.ok ? r.text() : '')).then((t) => setDreiD(!!t && !t.includes('/src/main.tsx') && /<(html|canvas|script|body)/i.test(t))).catch(() => {});
  }, []);
  const dreiRahmen = useRef<HTMLIFrameElement>(null);
  const objekteSenden = useCallback(() => {
    const w = dreiRahmen.current?.contentWindow; if (!w || !weltRahmen) return;
    w.postMessage({
      type: 'comphub-objekte', version: 1, build: exportStand?.build ?? null, rahmen: weltRahmen, ebenen: EBENEN.filter((e) => an(e.typ)).map((e) => e.typ), minChance: minChance / 100,
      objekte: objekte.map(({ nr: _nr, fx: _a, fy: _b, fx2: _c, fy2: _d, beute: _e, ...o }) => { const c = chanceVon(o); return { ...o, chance: c ? c.wert : undefined, chanceStandard: c?.standard || undefined }; }),
    }, window.location.origin);
  }, [objekte, exportStand, an, minChance, weltRahmen]);
  useEffect(() => { if (ansicht === '3d') objekteSenden(); }, [ansicht, objekteSenden]);
  useEffect(() => {
    const bitte = (e: MessageEvent) => { if (e.origin === window.location.origin && e.data?.type === 'comphub-objekte-bitte') objekteSenden(); };
    window.addEventListener('message', bitte); return () => window.removeEventListener('message', bitte);
  }, [objekteSenden]);

  /* ---------------------------------------------- Vollbild, Seitenhoehe */
  const seite = useRef<HTMLDivElement>(null);
  const [oben, setOben] = useState(102);
  useEffect(() => {
    const messen = () => { const el = seite.current; if (el) setOben(Math.round(el.getBoundingClientRect().top + window.scrollY)); };
    messen(); const t = [150, 600, 1500, 3000].map((ms) => setTimeout(messen, ms)); document.fonts?.ready.then(messen).catch(() => {});
    window.addEventListener('resize', messen); return () => { t.forEach(clearTimeout); window.removeEventListener('resize', messen); };
  }, []);
  const kartenFlaeche = useRef<HTMLDivElement>(null);
  const [voll, setVoll] = useState(false);
  useEffect(() => { const f = () => setVoll(!!document.fullscreenElement); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);

  /* ---------------------------------------------- Bild herunterladen: die aktuelle Ansicht mit allen sichtbaren Ebenen als PNG */
  const [bildLaeuft, setBildLaeuft] = useState(false);
  async function bildSpeichern() {
    if (bildLaeuft || !insel) return;
    setBildLaeuft(true);
    try {
      const B = groesse.b; const H = groesse.h; const dpr = 2;
      const c = document.createElement('canvas'); c.width = B * dpr; c.height = H * dpr;
      const g = c.getContext('2d')!; g.scale(dpr, dpr);
      const { img, info } = await bildLaden(insel.bild);
      g.fillStyle = `rgb(${HINTERGRUND.join(',')})`; g.fillRect(0, 0, B, H);
      // Bild mit derselben Landmaske wie auf dem Schirm (die Maske traegt ihren Wert im Rot-Kanal -> als Deckkraft)
      const ins = document.createElement('canvas'); ins.width = B * dpr; ins.height = H * dpr;
      const ig = ins.getContext('2d')!; ig.scale(dpr, dpr); ig.imageSmoothingEnabled = true; ig.imageSmoothingQuality = 'high';
      ig.filter = `brightness(${einst.hell}%) contrast(${einst.kontrast}%) saturate(${einst.saett}%)`; ig.drawImage(img, sicht.tx, sicht.ty, kante, kante); ig.filter = 'none';
      ig.drawImage(meerSchleier(info.maske), sicht.tx, sicht.ty, kante, kante);
      const mk = document.createElement('canvas'); mk.width = info.maske.width; mk.height = info.maske.height;
      const mg = mk.getContext('2d')!; mg.drawImage(info.maske, 0, 0); const md = mg.getImageData(0, 0, mk.width, mk.height);
      for (let i = 0; i < md.data.length; i += 4) md.data[i + 3] = md.data[i];
      mg.putImageData(md, 0, 0);
      ig.globalCompositeOperation = 'destination-in'; ig.drawImage(mk, sicht.tx, sicht.ty, kante, kante);
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(ins, 0, 0); g.restore();
      g.globalAlpha = einst.deckkraft / 100; g.lineCap = 'round';
      for (const l of linien) {
        const o = l.liste[0]; const [x1, y1, x2, y2] = [sicht.tx + o.fx * kante, sicht.ty + o.fy * kante, sicht.tx + o.fx2! * kante, sicht.ty + o.fy2! * kante];
        for (const [farbe, w] of [['rgba(5,7,12,0.7)', 5], ['#eef2f7', 2.4]] as const) { g.strokeStyle = farbe; g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
      }
      const bilder = new Map<string, HTMLImageElement>();
      await Promise.all([...new Set(gruppen.map((x) => x.typ))].map(async (t) => { const im = new Image(); im.src = symbolBild(t); try { await im.decode(); bilder.set(t, im); } catch { /* ohne Bild */ } }));
      for (const gr of gruppen) {
        const x = sicht.tx + gr.fx * kante; const y = sicht.ty + gr.fy * kante;
        if (x < -40 || y < -40 || x > B + 40 || y > H + 40) continue;
        const im = bilder.get(gr.typ); if (im) g.drawImage(im, x - symbolPx / 2, y - symbolPx / 2, symbolPx, symbolPx);
        const b = zahlKreis(symbolPx, gr.liste.length);
        if (b) {
          const bx = x + b.dx; const by = y + b.dy; const r0 = b.h / 2;
          g.beginPath(); g.roundRect(bx - b.b / 2, by - r0, b.b, b.h, b.h * 0.32); g.fillStyle = STAPEL_GELB; g.fill(); g.lineWidth = 1.7; g.strokeStyle = '#0b0904'; g.stroke();
          g.fillStyle = '#15110a'; g.font = `900 ${b.pt}px Inter, system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(b.text, bx, by + 0.5); g.textAlign = 'start'; g.textBaseline = 'alphabetic';
        }
      }
      g.globalAlpha = 1;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      for (const o of orteSicht) {
        const x = sicht.tx + o.fx * kante; const y = sicht.ty + o.fy * kante; const pt = ortPt(o);
        g.font = `800 ${pt.toFixed(1)}px Inter, system-ui, sans-serif`; g.lineWidth = 2.6; g.strokeStyle = '#05070c'; g.fillStyle = o.gross ? '#fff' : 'rgba(255,255,255,0.85)';
        const t = o.name.toUpperCase(); g.strokeText(t, x, y); g.fillText(t, x, y);
      }
      g.textAlign = 'start'; g.textBaseline = 'alphabetic';
      zeichneFormen(g, z.formen, zuSchirm);
      g.fillStyle = 'rgba(6,8,15,0.75)'; g.fillRect(B - 230, H - 30, 222, 22);
      g.fillStyle = '#2dd4bf'; g.font = '800 11px Inter, system-ui, sans-serif'; g.fillText(`thecomphub.com · ${new Date().toLocaleDateString('en-GB')}`, B - 220, H - 15);
      const blob: Blob | null = await new Promise((ok) => c.toBlob(ok, 'image/png'));
      if (blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `comphub-map-${insel.id}-${new Date().toISOString().slice(0, 10)}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
    } catch { /* Bild nicht ladbar - nichts tun */ } finally { setBildLaeuft(false); }
  }

  /* ---------------------------------------------- Ortsnamen auf der Karte */
  const ortPt = (o: Ort) => (o.gross ? Math.min(15, Math.max(10, 8.4 + kante * 0.0011)) : Math.min(12, Math.max(8.5, 7 + kante * 0.0009))) * (einst.text / 100);
  const orteSicht = useMemo(() => orte.filter((o) => (o.gross ? an('ort') : an('landmarke') && kante >= 1700)), [orte, an, kante]);

  const imBild = (fx: number, fy: number, rand = 40) => { const x = sicht.tx + fx * kante; const y = sicht.ty + fy * kante; return x > -rand && x < groesse.b + rand && y > -rand && y < groesse.h + rand; };
  const sichtbareGruppen = gruppen.filter((g) => imBild(g.fx, g.fy));
  const inselName = useCallback((id?: string) => { const i = inseln?.liste.find((x) => x.id === (id ?? inseln?.liste.find((y) => y.heute)?.id)); return i ? `${i.gruppe === 'Battle Royale' ? '' : `${i.gruppe} · `}${i.name}` : 'Island'; }, [inseln]);
  function zeichnungOeffnen(d: Zeichnung) {
    const ziel = d.insel && inseln?.liste.some((i) => i.id === d.insel) ? d.insel : inseln?.liste.find((i) => i.heute)?.id ?? insel?.id ?? '';
    if (ziel && ziel !== insel?.id) waehleInsel(ziel);
    z.oeffnen(d, ziel); setOffen(null);
  }
  const prozent = Math.round((kante / natur) * 100);

  const knopf = (aktiv = false) => `grid h-9 w-9 place-items-center rounded-lg transition ${aktiv ? 'bg-akz text-[#04050a]' : 'text-white/75 hover:bg-white/10 hover:text-white'}`;
  const schwebend = 'rounded-xl border border-white/10 bg-fl/90 p-1 shadow-[0_16px_40px_rgba(0,0,0,0.6)] backdrop-blur';
  const halt = { onPointerDown: (e: React.PointerEvent) => e.stopPropagation(), onDoubleClick: (e: React.MouseEvent) => e.stopPropagation(), onWheel: (e: React.WheelEvent) => e.stopPropagation() };

  /* ============================================================================================== Aufbau */
  const leiste = (
    <aside className="order-2 flex min-h-0 flex-col border-white/[0.07] bg-fl xl:order-1 xl:w-[300px] xl:shrink-0 xl:border-r">
      {/* Insel-Auswahl */}
      <div className="relative border-b border-white/[0.07] p-3">
        <button type="button" onClick={() => setInselOffen((o) => !o)} aria-expanded={inselOffen} aria-haspopup="listbox"
          className="flex w-full items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-left transition hover:border-white/20 hover:bg-white/[0.07]">
          <Strich d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14" k="h-4 w-4 shrink-0 text-akz" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-bold text-white">{insel ? (insel.gruppe === 'Battle Royale' ? `Battle Royale · ${insel.name}` : `${insel.gruppe} · ${insel.name}`) : 'Loading islands …'}</span>
            {insel?.unter && <span className="block truncate text-[11px] text-white/45">{insel.unter}</span>}
          </span>
          <svg viewBox="0 0 20 20" className={`h-4 w-4 shrink-0 text-white/50 transition ${inselOffen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 8l5 5 5-5" /></svg>
        </button>
        <AnimatePresence>
          {inselOffen && inseln && (
            <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} role="listbox"
              className="absolute inset-x-3 top-[calc(100%-4px)] z-50 max-h-[min(70vh,560px)] overflow-y-auto rounded-xl border border-white/10 bg-[#0d1019] p-1.5 shadow-[0_24px_60px_rgba(0,0,0,0.75)]">
              {INSEL_GRUPPEN.map((gr) => {
                const l = inseln.liste.filter((i) => i.gruppe === gr); if (!l.length) return null;
                return (
                  <div key={gr} className="border-white/[0.07] [&:not(:first-child)]:mt-1 [&:not(:first-child)]:border-t [&:not(:first-child)]:pt-1">
                    {gr !== 'Battle Royale' || inseln.liste.some((i) => i.gruppe !== 'Battle Royale') ? <p className="px-2.5 pb-1 pt-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-white/35">{gr}</p> : null}
                    {l.map((i) => (
                      <button key={i.id} type="button" role="option" aria-selected={i.id === insel?.id} onClick={() => { waehleInsel(i.id); setInselOffen(false); }}
                        className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition ${i.id === insel?.id ? 'bg-white/[0.08]' : 'hover:bg-white/[0.05]'}`}>
                        <span className="min-w-0 flex-1">
                          <span className={`block truncate text-sm font-semibold ${i.id === insel?.id ? 'text-white' : 'text-white/80'}`}>{i.name}</span>
                          {i.unter && <span className="block truncate text-[10px] text-white/40">{i.unter}</span>}
                        </span>
                        {i.id === insel?.id && <Strich d="M5 12.5l4.5 4.5L19 7.5" k="h-4 w-4 shrink-0 text-akz" />}
                      </button>
                    ))}
                  </div>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
        {dreiD && <div className="mt-2"><Segment id="karte-ansicht" klein wert={ansicht} wahl={[{ k: '2d', titel: '2D map' }, { k: '3d', titel: '3D island' }]} onWahl={setAnsicht} /></div>}
        <div className="relative mt-2">
          <Strich d="M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15zM16 16l4.5 4.5" k="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
          <input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Search markers…" aria-label="Search markers" className="eingabe w-full !py-2 !pl-9" />
        </div>
        <div className="mt-2 grid grid-cols-2 gap-1.5">
          {([['Show all', false, 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'], ['Hide all', true, 'M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3 3.9M6.6 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7a10 10 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2']] as const).map(([t, w, d]) => (
            <button key={t} type="button" onClick={() => setAus(Object.fromEntries(alleTypen.map((k) => [k, w])))} className="flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.07] bg-white/[0.03] py-1.5 text-xs font-semibold text-white/70 transition hover:bg-white/[0.07] hover:text-white">
              <Strich d={d} k="h-3.5 w-3.5" />{t}
            </button>
          ))}
        </div>
      </div>
      {/* Kategorien */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3 pt-1">
        {ortTreffer.length > 0 && (
          <div className="mt-2">
            <p className="px-1 text-[10px] font-bold uppercase tracking-[0.2em] text-white/35">Places</p>
            {ortTreffer.map((o) => (
              <button key={o.id} type="button" onClick={() => hin(o)} className="mt-0.5 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-white/80 hover:bg-white/[0.05]">
                <Abzeichen typ={o.gross ? 'ort' : 'landmarke'} groesse={20} ohneAufkleber /><span className="min-w-0 flex-1 truncate font-semibold">{o.name}</span><span className="zahl text-[11px] text-white/35">{imFeld(o.fx, o.fy)}</span>
              </button>
            ))}
          </div>
        )}
        {kategorien.map(({ gruppe, kacheln }) => {
          const aktiv = kacheln.filter((k) => an(k.typ)).length;
          return (
            <section key={gruppe} className="mt-3">
              <div className="flex items-center gap-1.5 px-1">
                <button type="button" onClick={() => setZu((x) => ({ ...x, [gruppe]: !x[gruppe] }))} aria-expanded={!zu[gruppe]} className="flex flex-1 items-center gap-1.5 text-left">
                  <svg viewBox="0 0 20 20" className={`h-3.5 w-3.5 text-white/40 transition ${zu[gruppe] ? '-rotate-90' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 8l5 5 5-5" /></svg>
                  <span className="text-[13px] font-extrabold text-white">{gruppe}</span>
                  <span className="zahl text-[11px] font-semibold text-white/35">{aktiv} / {kacheln.length}</span>
                </button>
                <button type="button" title={aktiv ? 'Hide all in this group' : 'Show all in this group'} aria-label={aktiv ? `Hide ${gruppe}` : `Show ${gruppe}`}
                  onClick={() => setAus((a) => ({ ...a, ...Object.fromEntries(kacheln.map((k) => [k.typ, !!aktiv])) }))}
                  className={`grid h-7 w-7 place-items-center rounded-lg transition ${aktiv ? 'text-white/80 hover:bg-white/10' : 'text-white/30 hover:bg-white/10'}`}>
                  <Strich d={aktiv ? 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z' : 'M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3 3.9M6.6 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7a10 10 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2'} k="h-4 w-4" />
                </button>
              </div>
              {!zu[gruppe] && (
                <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                  {kacheln.map((k) => {
                    const ja = an(k.typ);
                    return (
                      <button key={k.typ} type="button" onClick={() => setAus((a) => ({ ...a, [k.typ]: !a[k.typ] }))} aria-pressed={ja}
                        className={`flex min-h-[40px] items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition ${ja ? 'border-akz/40 bg-akz/[0.1] hover:bg-akz/[0.16]' : 'border-white/[0.07] bg-white/[0.03] hover:bg-white/[0.06]'}`}>
                        <Abzeichen typ={k.typ} groesse={24} className={ja ? '' : 'opacity-45 grayscale-[0.4]'} />
                        <span className={`min-w-0 flex-1 text-[12px] font-bold leading-tight ${ja ? 'text-white' : 'text-white/55'}`}>{k.titel}</span>
                        <span className={`zahl text-[11px] font-semibold ${ja ? 'text-akz' : 'text-white/35'}`}>{k.n.toLocaleString('en')}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
        {mitChance && <div className="mt-3 rounded-xl bg-black/30 py-1"><Regler titel="Min. spawn chance" wert={minChance} min={0} max={100} schritt={5} einheit=" %" setzen={setMinChance} start={0} /></div>}
        {insel && !kategorien.length && !suche && (
          <p className="mt-4 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-3 text-xs leading-relaxed text-white/55">
            {weltRahmen ? 'No markers for this island yet.' : 'No markers for this island yet – explore the map and draw on it with the pencil.'}
          </p>
        )}
        {suche && !kategorien.length && !ortTreffer.length && <p className="mt-4 px-1 text-xs text-white/45">Nothing matches “{suche}”.</p>}
      </div>
      <p className="border-t border-white/[0.07] px-4 py-2.5 text-[10.5px] leading-relaxed text-white/35">
        {ausReplays && beute ? <>Chests &amp; ammo boxes: spots opened in ≥{MIN_SPIELE} of our {beute.spiele} Season {beute.saison ?? 43} {insel?.gruppe === 'Reload' ? 'Reload ' : ''}cup replays (approximate{!insel?.rahmen && weltRahmen ? '; map alignment estimated from the same replays' : ''}). </> : null}
        {mitExport ? <>Objects from our own export of the game files{exportStand?.build ? ` · build ${exportStand.build.replace(/^\+\+Fortnite\+Release-/, '')}` : ''} (local only). </> : null}
        {insel?.heute && inseln?.standHeute ? <>Map {new Date(inseln.standHeute).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} · </> : null}
        Scroll to zoom, drag to move.
      </p>
    </aside>
  );

  const tippKarte = tipp && (() => {
    const x = sicht.tx + tipp.fx * kante; const y = sicht.ty + tipp.fy * kante;
    const abstand = tipp.linie ? 10 : symbolPx * 0.5 + 8; const unten = y < 260;
    return (
      <motion.div key={tipp.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }} {...halt}
        className={`absolute z-20 w-max min-w-[220px] max-w-[280px] -translate-x-1/2 rounded-2xl border border-white/10 bg-fl/95 p-3 text-left shadow-[0_24px_60px_rgba(0,0,0,0.7)] backdrop-blur-xl ${unten ? '' : '-translate-y-full'} ${fest ? '' : 'pointer-events-none'}`}
        style={{ left: Math.min(Math.max(x, 150), groesse.b - 150), top: unten ? y + abstand : y - abstand }}>
        <MarkerInfo g={tipp} rahmen={weltRahmen} spiele={beute?.spiele ?? 0} gruppenGroesse={gruppenGroesse} schliessen={fest ? () => setFest(null) : undefined} />
      </motion.div>
    );
  })();

  return (
    <div ref={seite} className="flex flex-col xl:h-[calc(100dvh-var(--oben))] xl:min-h-[520px] xl:flex-row" style={{ '--oben': `${oben}px` } as React.CSSProperties}>
      <div ref={kartenFlaeche} className="relative order-1 h-[64svh] min-h-[380px] min-w-0 shrink-0 overflow-hidden bg-[#0b1220] xl:order-2 xl:h-auto xl:min-h-0 xl:flex-1 xl:shrink">
        {ansicht === '3d' ? (
          <iframe ref={dreiRahmen} title="The island in 3D" src={DREI_D} onLoad={objekteSenden} className="absolute inset-0 h-full w-full border-0 bg-black" allow="fullscreen" />
        ) : (
          <div ref={rahmen} className={`absolute inset-0 touch-none select-none overflow-hidden ${zeichnen && z.werkzeug ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}
            onPointerDown={runter} onPointerMove={bewegen} onPointerUp={hoch} onPointerCancel={hoch} onPointerLeave={() => setMaus(null)}
            onDoubleClick={(e) => { if (zeichnen && z.werkzeug) { if (z.entwurf?.a === 'polygon') z.polygonFertig(); return; } const p = lokal(e); zoomen(2, p.x, p.y, true); }}>
            {insel && <KartenLeinwand src={insel.bild} sicht={sicht} kante={kante} filter={einst} geladen={(info) => setBildInfo({ src: insel.bild, info })} fehler={() => setBildFehler(insel.bild)} />}
            {insel && bildInfo?.src !== insel.bild && (
              <div className="pointer-events-none absolute inset-0 z-[5] grid place-items-center">
                <div className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-fl/90 px-4 py-2.5 text-sm font-semibold text-white/80 shadow-[0_16px_40px_rgba(0,0,0,0.6)] backdrop-blur">
                  {bildFehler === insel.bild ? <>Couldn’t load the map of {insel.name}. <span className="text-white/50">Try again later.</span></>
                    : <><span className="h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-akz" />Loading {insel.name} …</>}
                </div>
              </div>
            )}
            {/* Gitter */}
            {gitter && (
              <svg className="pointer-events-none absolute inset-0 h-full w-full">
                {Array.from({ length: GRID + 1 }, (_, i) => { const v = (i / GRID) * kante; return <g key={i} stroke="rgba(255,255,255,0.3)" strokeWidth={1}><line x1={sicht.tx + v} y1={sicht.ty} x2={sicht.tx + v} y2={sicht.ty + kante} /><line x1={sicht.tx} y1={sicht.ty + v} x2={sicht.tx + kante} y2={sicht.ty + v} /></g>; })}
                {Array.from({ length: GRID * GRID }, (_, i) => <text key={i} x={sicht.tx + ((i % GRID) / GRID) * kante + 5} y={sicht.ty + (Math.floor(i / GRID) / GRID) * kante + 14} fill="rgba(255,255,255,0.6)" fontSize={11} fontWeight={700}>{SPALTEN[i % GRID]}{Math.floor(i / GRID) + 1}</text>)}
              </svg>
            )}
            {/* Marker - eine SVG-Ebene in Bildschirm-Pixeln (Symbole per <use>) */}
            <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
              <SymbolVorlagen original={original} />
              <g opacity={einst.deckkraft / 100}>
                {linien.filter((l) => imBild(l.fx, l.fy, 400)).map((l) => {
                  const o = l.liste[0]; const [x1, y1, x2, y2] = [sicht.tx + o.fx * kante, sicht.ty + o.fy * kante, sicht.tx + o.fx2! * kante, sicht.ty + o.fy2! * kante];
                  const akt = tipp?.id === l.id; const breite = Math.min(4, Math.max(2, 1.2 + kante * 0.0004));
                  return (
                    <g key={l.id} className="cursor-pointer" style={{ pointerEvents: zeichnen ? 'none' : 'auto' }} onPointerEnter={() => setUeber(l.id)} onPointerLeave={() => setUeber((u) => (u === l.id ? null : u))} onClick={() => markerKlick(l)}>
                      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={14} />
                      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#05070c" strokeOpacity={0.7} strokeWidth={breite + 2.6} strokeLinecap="round" />
                      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={akt ? 'rgb(var(--akz))' : '#eef2f7'} strokeWidth={breite} strokeLinecap="round" />
                      {[[x1, y1], [x2, y2]].map(([x, y], k) => <circle key={k} cx={x} cy={y} r={3.6} fill={akt ? 'rgb(var(--akz))' : '#fff'} stroke="#05070c" strokeWidth={1.6} />)}
                    </g>
                  );
                })}
                {geschwister.length > 0 && tipp && (
                  <g pointerEvents="none">
                    {geschwister.map((x) => <circle key={x.nr} cx={sicht.tx + x.fx * kante} cy={sicht.ty + x.fy * kante} r={symbolPx * 0.55} fill="rgb(var(--akz) / 0.12)" stroke="rgb(var(--akz))" strokeWidth={1.6} strokeDasharray="3 3" />)}
                  </g>
                )}
                <MarkerEbene gruppen={sichtbareGruppen} tx={sicht.tx} ty={sicht.ty} kante={kante} gr={symbolPx} aktiv={tipp && !tipp.linie ? tipp.id : null} gesperrt={zeichnen} setUeber={setUeber} klick={markerKlick} />
              </g>
            </svg>
            {/* Ortsnamen - wie fortnite.gg klein, weiss, mit duennem dunklem Rand; Nebenorte erst naeher dran */}
            {orteSicht.map((o) => imBild(o.fx, o.fy, 120) && (
              <button key={o.id} type="button" onPointerDown={(e) => e.stopPropagation()} onClick={() => hin(o)}
                className={`group absolute -translate-x-1/2 -translate-y-1/2 ${zeichnen ? 'pointer-events-none' : ''}`} style={{ left: sicht.tx + o.fx * kante, top: sicht.ty + o.fy * kante }}>
                <span className={`whitespace-nowrap font-extrabold uppercase leading-none tracking-[0.04em] transition-colors ${gewaehlt?.id === o.id ? 'text-akz' : o.gross ? 'text-white' : 'text-[#d6e2ff]'} group-hover:text-akz`}
                  style={{ fontSize: ortPt(o), textShadow: ORT_RAND }}>{o.name}</span>
              </button>
            ))}
            {/* Zeichnungen - ueber allem */}
            <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
              <ZeichenEbene z={z} aktiv={zeichnen} zuSchirm={zuSchirm} zuBild={zuBild} />
            </svg>
            <AnimatePresence>{tippKarte}</AnimatePresence>
            {z.eingabe && z.formen[z.eingabe.i] && (() => { const [x, y] = zuSchirm(z.formen[z.eingabe.i].p[0]); return <TextBlase key={z.eingabe.i} z={z} ort={{ x, y }} />; })()}
          </div>
        )}

        {/* Zeichnen: Leiste oben in der Mitte */}
        <AnimatePresence>{zeichnen && ansicht === '2d' && <ZeichenLeiste z={z} />}</AnimatePresence>

        {/* Oben links: gewaehlter Ort */}
        <AnimatePresence>
          {gewaehlt && !zeichnen && (
            <motion.div key={gewaehlt.id} {...halt} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }}
              className="absolute left-3 top-3 z-10 w-[min(300px,calc(100%-5.5rem))] rounded-2xl border border-white/10 bg-fl/95 p-3.5 shadow-[0_24px_60px_rgba(0,0,0,0.7)] backdrop-blur-xl sm:left-4 sm:top-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-akz">{gewaehlt.gross ? 'Named location' : 'Landmark'}</p>
                  <h3 className="titel mt-1 truncate text-2xl">{gewaehlt.name}</h3>
                </div>
                <button type="button" aria-label="Close" onClick={() => setGewaehlt(null)} className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-white/45 hover:bg-white/10 hover:text-white"><Strich d="M6 6l12 12M18 6L6 18" k="h-4 w-4" /></button>
              </div>
              <dl className="mt-2.5 grid grid-cols-3 gap-1.5 text-center">
                {[['Grid', imFeld(gewaehlt.fx, gewaehlt.fy)], ['X', meter(gewaehlt.x)], ['Y', meter(gewaehlt.y)]].map(([k, v]) => (
                  <div key={k} className="rounded-lg bg-black/40 px-2 py-1.5"><dt className="text-[9px] font-semibold uppercase tracking-[0.2em] text-white/40">{k}</dt><dd className="zahl text-sm font-bold text-white">{v}</dd></div>
                ))}
              </dl>
              {umOrt.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {umOrt.map((u) => <span key={u.typ} title={u.titel} className="zahl inline-flex items-center gap-1.5 rounded-lg bg-black/40 py-1 pl-1 pr-2 text-xs font-bold text-white"><Abzeichen typ={u.typ} groesse={20} />{u.n}</span>)}
                  <span className="text-[10px] text-white/40">within 120 m</span>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
        {exportStand?.probe && <div className="absolute bottom-14 left-3 z-10 rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-2 text-[11px] font-semibold text-amber-100 backdrop-blur">SAMPLE DATA · {exportStand.probe}</div>}

        {/* Oben rechts: Stift, dann Ordner / Einstellungen / Download (wie fortnite.gg); beim Zeichnen SAVE / DONE daneben */}
        {/* Handy: beim Zeichnen unter die Werkzeugleiste, sonst stoesst SAVE / DONE an sie */}
        <div className={`absolute right-3 z-30 flex items-start gap-2 sm:right-4 sm:top-4 ${zeichnen && ansicht === '2d' ? 'top-[6.5rem]' : 'top-3'}`} {...halt}>
          {zeichnen && ansicht === '2d' && <ZeichenAktionen z={z} fertig={zeichnenFertig} />}
          <div className="flex flex-col items-end gap-2">
            <div className={schwebend}><button type="button" title={zeichnen ? 'Stop drawing' : 'Draw on the map'} aria-label="Draw" aria-pressed={zeichnen} onClick={() => (zeichnen ? zeichnenFertig() : zeichnenStarten())} className={knopf(zeichnen)}><Strich d="M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3" /></button></div>
            <div className={`${schwebend} ${zeichnen && ansicht === '2d' ? 'hidden sm:flex' : 'flex'} flex-col`}>
              <button type="button" title="My drawings" aria-label="My drawings" aria-pressed={offen === 'zeichnungen'} onClick={() => setOffen((o) => (o === 'zeichnungen' ? null : 'zeichnungen'))} className={knopf(offen === 'zeichnungen')}><Strich d="M3.5 7a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" /></button>
              <button type="button" title="Settings" aria-label="Settings" aria-pressed={offen === 'einst'} onClick={() => setOffen((o) => (o === 'einst' ? null : 'einst'))} className={knopf(offen === 'einst')}><Strich d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></button>
              <button type="button" title={bildLaeuft ? 'Saving …' : 'Download this view as PNG'} aria-label="Download this view as PNG" onClick={bildSpeichern} className={knopf(false)}><Strich d="M12 4v11M7 11l5 5 5-5M5 20h14" /></button>
            </div>
          </div>
          <AnimatePresence>
            {offen && (
              <motion.div initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 8 }}
                className="absolute right-14 top-12 z-40 w-72 max-w-[calc(100vw-6rem)] rounded-2xl border border-white/10 bg-fl/95 p-3 text-sm shadow-[0_24px_60px_rgba(0,0,0,0.7)] backdrop-blur-xl">
                {offen === 'zeichnungen' ? <MeineZeichnungen z={z} oeffnen={zeichnungOeffnen} inselName={inselName} starten={zeichnenStarten} /> : (
                  <>
                    <div className="flex items-center justify-between px-2.5"><p className="titel text-xl">Settings</p><button type="button" onClick={() => setEinst(START_EINST)} className="knopf-leer !text-xs">Reset</button></div>
                    <p className="mt-2 px-2.5 text-[10px] font-semibold uppercase tracking-[0.25em] text-white/40">Markers</p>
                    <Kipp titel="Group nearby markers" an={einst.gruppieren} umschalten={() => setEinst((v) => ({ ...v, gruppieren: !v.gruppieren }))} />
                    <Kipp titel="Grid" unter="A1 – J10" an={gitter} umschalten={() => setGitter((v) => !v)} />
                    {([['groesse', 'Size', 60, 180], ['deckkraft', 'Opacity', 20, 100], ['text', 'Text size', 60, 180]] as const).map(([k, t, a, b]) => (
                      <Regler key={k} titel={t} wert={einst[k]} min={a} max={b} einheit=" %" setzen={(n) => setEinst((v) => ({ ...v, [k]: n }))} start={100} />
                    ))}
                    <p className="mt-2 px-2.5 text-[10px] font-semibold uppercase tracking-[0.25em] text-white/40">Map image</p>
                    {([['hell', 'Brightness'], ['kontrast', 'Contrast'], ['saett', 'Saturation']] as const).map(([k, t]) => (
                      <Regler key={k} titel={t} wert={einst[k]} min={30} max={200} einheit=" %" setzen={(n) => setEinst((v) => ({ ...v, [k]: n }))} start={START_EINST[k]} />
                    ))}
                  </>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Unten rechts: Zoom und Vollbild */}
        {ansicht === '2d' && (
          <div className={`absolute bottom-3 right-3 z-10 flex flex-col sm:bottom-4 sm:right-4 ${schwebend}`} {...halt}>
            <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => zoomen(1.6, undefined, undefined, true)} className={knopf()}><Strich d="M12 5v14M5 12h14" /></button>
            <button type="button" title="Zoom out" aria-label="Zoom out" onClick={() => zoomen(1 / 1.6, undefined, undefined, true)} className={knopf()}><Strich d="M5 12h14" /></button>
            <button type="button" title="Fit the island" aria-label="Fit the island" onClick={() => fliegen(startSicht(), 420)} className={knopf()}><Strich d="M4 9V5a1 1 0 0 1 1-1h4M20 9V5a1 1 0 0 0-1-1h-4M4 15v4a1 1 0 0 0 1 1h4M20 15v4a1 1 0 0 1-1 1h-4M9 12h6M12 9v6" /></button>
            <button type="button" title={voll ? 'Leave full screen' : 'Full screen'} aria-label={voll ? 'Leave full screen' : 'Full screen'} onClick={() => (document.fullscreenElement ? document.exitFullscreen() : kartenFlaeche.current?.requestFullscreen?.())} className={knopf()}>
              <Strich d={voll ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} />
            </button>
          </div>
        )}
        {ansicht === '2d' && (
          <div className="zahl pointer-events-none absolute bottom-3 left-3 flex gap-1.5 text-[11px] font-semibold sm:bottom-4 sm:left-4">
            <span className="rounded-lg border border-white/10 bg-fl/85 px-2.5 py-1.5 text-white/75 backdrop-blur" title="Image pixels shown per screen pixel">{prozent} %</span>
            {maus && weltRahmen && maus.fx >= 0 && maus.fx <= 1 && maus.fy >= 0 && maus.fy <= 1 && (
              <span className="hidden rounded-lg border border-white/10 bg-fl/85 px-2.5 py-1.5 text-white/75 backdrop-blur sm:inline">{imFeld(maus.fx, maus.fy)} · X {meter(maus.fx * weltRahmen.spanne + weltRahmen.x0)} · Y {meter(maus.fy * weltRahmen.spanne + weltRahmen.y0)}</span>
            )}
          </div>
        )}
      </div>
      {leiste}
    </div>
  );
}

/**
 * Alle Marker als eine Ebene (Bildschirm-Pixel, Symbole per <use>). Gemerkt: beim Verschieben aendert sich nur tx/ty.
 * Haufen: Symbol der Art mit gelbem Zahl-Kreis oben links (wie fortnite.gg).
 */
const MarkerEbene = memo(function MarkerEbene({ gruppen, tx, ty, kante, gr, aktiv, gesperrt, setUeber, klick }: {
  gruppen: Gruppe[]; tx: number; ty: number; kante: number; gr: number; aktiv: string | null; gesperrt: boolean; setUeber: (f: (u: string | null) => string | null) => void; klick: (g: Gruppe) => void;
}) {
  return (
    <g>
      {gruppen.map((g) => {
        const n = g.liste.length; const an = aktiv === g.id; const gross = an ? Math.round(gr * 1.22) : gr;
        const x = tx + g.fx * kante; const y = ty + g.fy * kante;
        const b = zahlKreis(gross, n);
        return (
          <g key={g.id} className="cursor-pointer" style={{ pointerEvents: gesperrt ? 'none' : 'auto' }} onPointerEnter={() => setUeber(() => g.id)} onPointerLeave={() => setUeber((u) => (u === g.id ? null : u))} onClick={() => klick(g)}>
            {an && <rect x={x - gross / 2 - 2} y={y - gross / 2 - 2} width={gross + 4} height={gross + 4} rx={gross * 0.3} fill="none" stroke="rgb(var(--akz))" strokeWidth={2} />}
            <use href={`#ks-${g.typ}`} x={x - gross / 2} y={y - gross / 2} width={gross} height={gross} />
            {b && (
              <g pointerEvents="none">
                <rect x={x + b.dx - b.b / 2} y={y + b.dy - b.h / 2 + 1.2} width={b.b} height={b.h} rx={b.h * 0.32} fill="#000" opacity={0.45} />
                <rect x={x + b.dx - b.b / 2} y={y + b.dy - b.h / 2} width={b.b} height={b.h} rx={b.h * 0.32} fill={STAPEL_GELB} stroke="#0b0904" strokeWidth={1.7} />
                <rect x={x + b.dx - b.b / 2 + 1.4} y={y + b.dy - b.h / 2 + 1.2} width={b.b - 2.8} height={b.h * 0.34} rx={b.h * 0.17} fill="#fff" opacity={0.28} />
                <text x={x + b.dx} y={y + b.dy + b.pt * 0.36} textAnchor="middle" fontSize={b.pt} fontWeight={900} fill="#15110a" fontFamily="Inter, system-ui, sans-serif">{b.text}</text>
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
});

function MarkerInfo({ g, rahmen, spiele, gruppenGroesse, schliessen }: { g: Gruppe; rahmen: Rahmen | null; spiele: number; gruppenGroesse: Map<string, number>; schliessen?: () => void }) {
  const e = ebeneVon(g.typ); const n = g.liste.length; const o = g.liste[0];
  const feld = imFeld(g.linie ? o.fx : g.fx, g.linie ? o.fy : g.fy);
  const c = n === 1 ? chanceVon(o) : null;
  const plaetze = o.gruppe ? gruppenGroesse.get(o.gruppe) ?? 1 : 0;
  const davon = o.gruppe && c && !c.standard ? Math.round(c.wert * plaetze) : null;
  const zelle = (k: string, v: string) => <div key={k} className="rounded-lg bg-black/40 px-1.5 py-1"><dt className="text-[9px] uppercase tracking-wider text-white/40">{k}</dt><dd className="zahl text-xs font-bold text-white">{v}</dd></div>;
  const b = n === 1 ? o.beute : undefined;
  const summe = b ? b.loot.reduce((a, l) => a + l.n, 0) || 1 : 1;
  return (
    <div>
      <div className="flex items-center gap-2.5">
        <Abzeichen typ={g.typ} groesse={34} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold leading-tight text-white">{n > 1 ? `${n} ${e.titel.toLowerCase()}` : (o.name && o.name !== 'needs key' ? o.name : e.einzeln)}</p>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-white/50">{n > 1 ? (schliessen ? `Grid ${feld} · same spot` : `Grid ${feld} · click to zoom in`) : `${e.gruppe} · grid ${feld}`}</p>
        </div>
        {schliessen && <button type="button" aria-label="Close" onClick={schliessen} className="self-start text-white/40 hover:text-white"><Strich d="M6 6l12 12M18 6L6 18" k="h-4 w-4" /></button>}
      </div>
      {c && (
        <div className="mt-2.5 rounded-lg bg-black/40 px-2.5 py-1.5">
          <div className="flex items-baseline justify-between gap-3 text-[11px]">
            <span className="font-semibold uppercase tracking-wider text-white/45">Spawn chance</span>
            <span className="zahl text-base font-extrabold text-akz">{c.wert >= 1 ? 'Always' : `${Math.round(c.wert * 100)}%`}</span>
          </div>
          <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-akz" style={{ width: `${Math.round(c.wert * 100)}%` }} /></div>
          {c.standard && <p className="mt-1 text-[10px] text-white/40">Base chance for every {e.einzeln.toLowerCase()}</p>}
        </div>
      )}
      {b && (
        <div className="mt-2.5">
          <div className="rounded-lg bg-black/40 px-2.5 py-1.5">
            <div className="flex items-baseline justify-between gap-3 text-[11px]">
              <span className="font-semibold uppercase tracking-wider text-white/45">Looted in cups</span>
              <span className="zahl text-base font-extrabold text-akz">{Math.round(b.anteil * 100)}%</span>
            </div>
            <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-akz" style={{ width: `${Math.round(b.anteil * 100)}%` }} /></div>
            <p className="mt-1 text-[10px] text-white/40">Opened in {b.geoeffnet} of {spiele} cup games</p>
          </div>
          {b.loot.length > 0 && (
            <ul className="mt-2 space-y-1">
              {b.loot.slice(0, 5).map((l) => {
                const w = beuteName(l.item);
                return (
                  <li key={l.item} className="relative flex items-center gap-2 overflow-hidden rounded-lg px-1.5 py-0.5 text-[11px]">
                    <span className="absolute inset-y-0 left-0 bg-white/[0.06]" style={{ width: `${(l.n / summe) * 100}%` }} />
                    {w.bild ? <img src={w.bild} alt="" className="relative h-5 w-5 object-contain" /> : <span className="relative h-5 w-5" />}
                    <span className="relative min-w-0 flex-1 truncate font-semibold text-white/85">{w.name}</span>
                    {w.selten && <span className="relative text-[9px] font-bold" style={{ color: w.selten[1] }}>{w.selten[0]}</span>}
                    <span className="zahl relative text-white/50">×{l.n}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
      {o.gruppe && n === 1 && (
        <p className="mt-2 rounded-lg bg-akz/10 px-2.5 py-1.5 text-[11px] text-white/75">
          {davon !== null ? <><b className="zahl text-white">{davon} of {plaetze}</b> spots of this group spawn</> : <>One of <b className="zahl text-white">{plaetze}</b> spots in this group</>}
        </p>
      )}
      {n === 1 && rahmen && (
        <dl className="mt-2 grid grid-cols-3 gap-1.5 text-center">
          {g.linie && o.x2 !== undefined && o.y2 !== undefined
            ? [zelle('Length', meter(Math.hypot(o.x2 - o.x, o.y2 - o.y))), zelle('From', feld), zelle('To', imFeld(o.fx2!, o.fy2!))]
            : [zelle('X', meter(o.x)), zelle('Y', meter(o.y)), zelle('Height', o.z !== undefined ? meter(o.z) : '–')]}
        </dl>
      )}
      {n > 1 && schliessen && (
        <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto pr-1">
          {g.liste.slice(0, 30).map((x, i) => {
            const cx = chanceVon(x);
            return (
              <li key={x.nr} className="zahl flex items-center gap-2 rounded-lg bg-black/40 px-2 py-1 text-[11px]">
                <span className="w-4 text-white/40">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate font-semibold text-white/85">{x.name && x.name !== 'needs key' ? x.name : e.einzeln}</span>
                {cx && <span className="font-bold text-akz">{cx.wert >= 1 ? 'Always' : `${Math.round(cx.wert * 100)}%`}</span>}
                {x.beute && <span className="font-bold text-akz">{Math.round(x.beute.anteil * 100)}%</span>}
                <span className="text-white/45">{x.z !== undefined ? meter(x.z) : ''}</span>
              </li>
            );
          })}
        </ul>
      )}
      {n === 1 && o.name === 'needs key' && <p className="mt-2 text-[11px] text-amber-200/80">Needs a key</p>}
      {b && <p className="mt-1.5 text-[10px] text-white/35">From our own cup replays · position approximate</p>}
    </div>
  );
}
