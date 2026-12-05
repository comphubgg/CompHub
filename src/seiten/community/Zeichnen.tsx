import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAblage } from './kosmetik/daten';
import { AblageHinweis } from './kosmetik/Raster';

/*
 * Zeichnen auf der Karte (Neubau 5.12.2026, Betreiber: "wie fortnite.gg"). Stift oben rechts oeffnet die Leiste oben in der Mitte:
 * Stift, Linie, Polygon, Rechteck, Kreis, Pin mit Text, Text, Farbe, Rueckgaengig/Wiederholen, Loeschen; SAVE / DONE oben rechts.
 *   - Rechteck: aufziehen, danach ist es ein Viereck mit 4 Eckpunkten und Mittelpunkten - Punkte ziehen formt um, Klick auf einen Eckpunkt
 *     entfernt ihn, Ziehen an einem Mittelpunkt setzt einen neuen (dasselbe fuer Polygone). Linie: Endpunkte ziehen. Kreis: Mitte und Rand.
 *   - Pin: setzen, dann "Enter text" in einer Blase darueber; auf der Karte zeigt das Darueberfahren den Text.
 *   - Ohne Werkzeug: eine Form anklicken waehlt sie (ziehen verschiebt), Entf loescht, Esc hebt die Wahl auf.
 * Koordinaten in Bild-Einheiten 0..1000 (dieselbe Flaeche wie das Kartenbild), je Insel getrennt.
 *   - Gespeichert pro Konto (/api/user-storage "hub-karten-zeichnungen", useAblage), sonst im Browser - wie bisher; gespeicherte Zeichnungen von
 *     vor dem Neubau (ohne Insel) gehoeren zur Insel von heute.
 *   - Teilen: die Formen stecken (gerundet, kompakt) im Adress-Anker #zeichnung=... (die Insel steht in ?insel=).
 *   - Export als PNG: Karte.tsx zeichnet Bild + Marker + Namen + diese Formen auf ein Canvas (zeichneFormen unten).
 */

export type Werkzeug = 'stift' | 'linie' | 'polygon' | 'rechteck' | 'kreis' | 'pin' | 'text';
export interface Form { a: Werkzeug | 'pfeil'; f: string; p: Array<[number, number]>; t?: string; b?: number }
export interface Zeichnung { id: string; name: string; formen: Form[]; stand: string; insel?: string }
type P = [number, number];
export const FARBEN = ['#facc15', '#fb923c', '#f87171', '#f472b6', '#a78bfa', '#38bdf8', '#2dd4bf', '#a3e635', '#ffffff', '#0f172a'];
const WERKZEUGE: Array<[Werkzeug, string, string]> = [
  ['stift', 'Pen', 'M4 20c1.5-.2 2.6-.9 3.4-1.7L19 6.7a2 2 0 0 0-2.8-2.8L4.6 15.6C3.8 16.4 4.2 18.6 4 20zM14.5 5.6l2.8 2.8'],
  ['linie', 'Line', 'M6 18L18 6M6 18a1.6 1.6 0 1 0 0 .01M18 6a1.6 1.6 0 1 0 0 .01'],
  ['polygon', 'Polygon', 'M12 3.5l8 5.8-3 9.7H7L4 9.3z'],
  ['rechteck', 'Rectangle', 'M4.5 6.5h15v11h-15z'],
  ['kreis', 'Circle', 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16'],
  ['pin', 'Marker pin', 'M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11zM12 7.6a2.4 2.4 0 1 0 0 4.8a2.4 2.4 0 1 0 0-4.8'],
  ['text', 'Text', 'M5 6.5V5h14v1.5M12 5v14M9 19h6'],
];
const HINWEIS: Record<Werkzeug, string> = {
  stift: 'Drag to draw freehand', linie: 'Drag to draw a line', polygon: 'Click to add points · click the first point or double-click to finish',
  rechteck: 'Drag to draw a rectangle', kreis: 'Drag from the centre to size the circle', pin: 'Click to place a marker', text: 'Click where the text should go',
};

/* ---------------------------------------------- Kodieren fuer den Link */
export function kodieren(formen: Form[]): string {
  const kurz = formen.map((f) => [f.a, f.f, f.p.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]), f.t ?? '', f.b ?? 3]);
  return btoa(unescape(encodeURIComponent(JSON.stringify(kurz)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function dekodieren(s: string): Form[] | null {
  try {
    const roh = JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))))) as Array<[Werkzeug, string, P[], string, number]>;
    return roh.map(([a, f, p, t, b]) => ({ a, f, p, t: t || undefined, b }));
  } catch { return null; }
}

/** Ecken einer Flaechenform (altes Rechteck aus zwei Punkten -> vier Ecken). */
export function ecken(f: Form): P[] {
  if (f.a === 'rechteck' && f.p.length === 2) { const [[x1, y1], [x2, y2]] = f.p; return [[x1, y1], [x2, y1], [x2, y2], [x1, y2]]; }
  return f.p;
}
const istFlaeche = (f: Form) => f.a === 'polygon' || f.a === 'rechteck';

/* ---------------------------------------------- Zustand */
export function useZeichnen(insel: string) {
  const [werkzeug, setWerkzeugRoh] = useState<Werkzeug | null>(null);
  const [farbe, setFarbeRoh] = useState(FARBEN[0]);
  const [breite, setBreiteRoh] = useState(3);
  const [formenJe, setFormenJe] = useState<Record<string, Form[]>>({});
  const formen = formenJe[insel] ?? [];
  const [zurueck, setZurueck] = useState<Form[][]>([]); const [vor, setVor] = useState<Form[][]>([]);
  const [entwurf, setEntwurf] = useState<Form | null>(null);
  const [auswahl, setAuswahl] = useState<number | null>(null);
  const [eingabe, setEingabe] = useState<{ i: number; neu: boolean } | null>(null);
  const [offenId, setOffenId] = useState<string | null>(null);
  const [geteilt, setGeteilt] = useState(false);
  const ablage = useAblage<Zeichnung[]>('karten-zeichnungen', []);
  const unten = useRef(false);
  // Inselwechsel: Verlauf und Wahl gehoeren zur Insel (eine gerade geoeffnete Zeichnung bleibt offen)
  const vorige = useRef(insel); const naechsteOffen = useRef<string | null>(null);
  useEffect(() => {
    if (vorige.current === insel) return;
    vorige.current = insel;
    setZurueck([]); setVor([]); setEntwurf(null); setAuswahl(null); setEingabe(null); setOffenId(naechsteOffen.current); naechsteOffen.current = null;
  }, [insel]);
  // Geteilter Link: #zeichnung=...
  const geteiltGelesen = useRef(false);
  useEffect(() => {
    if (geteiltGelesen.current || !insel) return;
    geteiltGelesen.current = true;
    const m = window.location.hash.match(/zeichnung=([\w-]+)/);
    const f = m ? dekodieren(m[1]) : null;
    if (f?.length) { setFormenJe((x) => ({ ...x, [insel]: f })); setGeteilt(true); }
  }, [insel]);
  const roh = useCallback((neu: Form[]) => setFormenJe((x) => ({ ...x, [insel]: neu })), [insel]);
  /** Neue Formen setzen - mit Eintrag im Verlauf (Rueckgaengig) oder ohne (waehrend eines Ziehens). */
  const setzen = useCallback((neu: Form[], verlauf = true) => {
    if (verlauf) { setZurueck((z) => [...z.slice(-80), formen]); setVor([]); }
    roh(neu);
  }, [formen, roh]);
  const merken = useCallback(() => { setZurueck((z) => [...z.slice(-80), formen]); setVor([]); }, [formen]);
  const ersetzen = useCallback((i: number, f: Form) => roh(formen.map((x, k) => (k === i ? f : x))), [formen, roh]);

  function neueForm(f: Form, waehlen = true) { const i = formen.length; setzen([...formen, f]); setAuswahl(waehlen ? i : null); return i; }
  function polygonFertig() {
    if (entwurf?.a === 'polygon') { const p = entwurf.p.slice(0, -1); if (p.length >= 3) neueForm({ ...entwurf, p }); }
    setEntwurf(null);
  }
  /** Druck auf die Karte mit Werkzeug; `nah` = Fang-Abstand zum ersten Polygonpunkt in Bild-Einheiten */
  function runter(p: P, nah: number) {
    if (!werkzeug) return;
    setEingabe(null);
    if (werkzeug === 'pin') { const i = neueForm({ a: 'pin', f: farbe, p: [p], b: breite }); setEingabe({ i, neu: true }); return; }
    if (werkzeug === 'text') { const i = neueForm({ a: 'text', f: farbe, p: [p], t: '', b: breite }); setEingabe({ i, neu: true }); return; }
    if (werkzeug === 'polygon') {
      if (!entwurf) { setAuswahl(null); setEntwurf({ a: 'polygon', f: farbe, p: [p, p], b: breite }); return; }
      const erst = entwurf.p[0];
      if (entwurf.p.length > 3 && Math.hypot(erst[0] - p[0], erst[1] - p[1]) < nah) { polygonFertig(); return; }
      setEntwurf({ ...entwurf, p: [...entwurf.p.slice(0, -1), p, p] }); return;
    }
    setAuswahl(null);
    unten.current = true;
    setEntwurf({ a: werkzeug, f: farbe, p: [p, p], b: breite });
  }
  function bewegen(p: P) {
    if (!entwurf) return;
    if (entwurf.a === 'polygon') { setEntwurf({ ...entwurf, p: [...entwurf.p.slice(0, -1), p] }); return; }
    if (!unten.current) return;
    if (entwurf.a === 'stift') { const l = entwurf.p.at(-1)!; if (Math.hypot(l[0] - p[0], l[1] - p[1]) > 0.2) setEntwurf({ ...entwurf, p: [...entwurf.p, p] }); }
    else setEntwurf({ ...entwurf, p: [entwurf.p[0], p] });
  }
  function hoch() {
    if (!unten.current) return;
    unten.current = false;
    if (entwurf && entwurf.a !== 'polygon') {
      const [a, b] = [entwurf.p[0], entwurf.p.at(-1)!];
      const gross = Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.3;
      if (entwurf.a === 'stift') { if (entwurf.p.length > 1) neueForm(entwurf, false); }
      // Rechteck wird gleich zum Viereck mit 4 Eckpunkten (wie fortnite.gg: danach Punkte ziehen)
      else if (entwurf.a === 'rechteck') { if (gross) neueForm({ ...entwurf, a: 'polygon', p: ecken(entwurf) }); }
      else if (gross) neueForm(entwurf);
      setEntwurf(null);
    }
  }
  function abbrechen() { setEntwurf(null); unten.current = false; }
  function textSetzen(i: number, t: string) {
    const f = formen[i]; const neu = eingabe?.neu; setEingabe(null);
    if (!f) return;
    const text = t.trim().slice(0, 80);
    // leerer Text: neuer Text verschwindet wieder, ein Pin bleibt ohne Beschriftung
    if (f.a === 'text' && !text) { roh(formen.filter((_, k) => k !== i)); if (neu) setZurueck((z) => z.slice(0, -1)); setAuswahl(null); return; }
    if ((f.t ?? '') === text) return;
    if (!neu) merken();
    roh(formen.map((x, k) => (k === i ? { ...f, t: text || undefined } : x)));
  }
  function rueck() { if (entwurf) { setEntwurf(null); return; } if (!zurueck.length) return; setVor((v) => [formen, ...v]); roh(zurueck.at(-1)!); setZurueck((z) => z.slice(0, -1)); setAuswahl(null); setEingabe(null); }
  function wieder() { if (!vor.length) return; setZurueck((z) => [...z, formen]); roh(vor[0]); setVor((v) => v.slice(1)); setAuswahl(null); }
  function loeschen(i = auswahl) { if (i === null || !formen[i]) return; setzen(formen.filter((_, k) => k !== i)); setAuswahl(null); setEingabe(null); }
  function setWerkzeug(w: Werkzeug | null) { if (entwurf?.a === 'polygon') polygonFertig(); else setEntwurf(null); setWerkzeugRoh(w); setAuswahl(null); setEingabe(null); }
  function setFarbe(c: string) { setFarbeRoh(c); if (auswahl !== null && formen[auswahl]) setzen(formen.map((x, k) => (k === auswahl ? { ...x, f: c } : x))); }
  function setBreite(n: number) { setBreiteRoh(n); if (auswahl !== null && formen[auswahl]) roh(formen.map((x, k) => (k === auswahl ? { ...x, b: n } : x))); }
  function speichern(name?: string) {
    const id = offenId ?? `z${Date.now().toString(36)}`;
    const z: Zeichnung = { id, name: name || ablage.wert.find((x) => x.id === id)?.name || `Drawing ${ablage.wert.length + 1}`, formen, stand: new Date().toISOString(), insel };
    ablage.setzen((l) => [z, ...l.filter((x) => x.id !== id)].slice(0, 50));
    setOffenId(id); setGeteilt(false);
  }
  /** Gespeicherte Zeichnung auf ihre Insel legen (die Karte wechselt vorher dorthin). */
  function oeffnen(z: Zeichnung, zielInsel: string) { setFormenJe((x) => ({ ...x, [zielInsel]: z.formen })); naechsteOffen.current = zielInsel === insel ? null : z.id; setOffenId(z.id); setGeteilt(false); setAuswahl(null); }
  function neu() { setzen([]); setOffenId(null); setEntwurf(null); setAuswahl(null); }
  const link = () => { const u = new URL(window.location.href); u.hash = `zeichnung=${kodieren(formen)}`; return u.toString(); };
  return {
    werkzeug, setWerkzeug, farbe, setFarbe, breite, setBreite, formen, entwurf, auswahl, setAuswahl, eingabe, setEingabe, runter, bewegen, hoch, polygonFertig, abbrechen,
    textSetzen, rueck, wieder, kannRueck: zurueck.length > 0 || !!entwurf, kannVor: vor.length > 0, setzen, merken, ersetzen, speichern, oeffnen, neu, offenId, ablage, link, geteilt, loeschen,
  };
}
export type Zeichnen = ReturnType<typeof useZeichnen>;

/* ---------------------------------------------- Ebene auf der Karte (Bildschirm-Pixel; Formen in Bild-Einheiten 0..1000) */
type GriffArt = 'ecke' | 'mitte' | 'form' | 'rand';
interface EbeneProps { z: Zeichnen; aktiv: boolean; zuSchirm: (p: P) => P; zuBild: (clientX: number, clientY: number) => P }
export function ZeichenEbene({ z, aktiv, zuSchirm, zuBild }: EbeneProps) {
  const alle = z.entwurf ? [...z.formen, z.entwurf] : z.formen;
  const [ueber, setUeber] = useState<number | null>(null);
  // Ziehen eines Griffs oder einer ganzen Form
  const zug = useRef<{ i: number; art: GriffArt; k: number; start: P; maus: [number, number]; form: Form; bewegt: boolean } | null>(null);
  function griffRunter(e: React.PointerEvent, i: number, art: GriffArt, k: number) {
    if (e.button > 0) return;
    e.stopPropagation(); e.preventDefault();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    const f = z.formen[i]; if (!f) return;
    z.setAuswahl(i); z.setEingabe(null);
    zug.current = { i, art, k, start: zuBild(e.clientX, e.clientY), maus: [e.clientX, e.clientY], form: f, bewegt: false };
  }
  function griffBewegen(e: React.PointerEvent) {
    const g = zug.current; if (!g) return;
    e.stopPropagation();
    if (!g.bewegt) { if (Math.hypot(e.clientX - g.maus[0], e.clientY - g.maus[1]) < 3) return; g.bewegt = true; z.merken(); }
    const p = zuBild(e.clientX, e.clientY); const dx = p[0] - g.start[0]; const dy = p[1] - g.start[1];
    const f = g.form;
    if (g.art === 'form') { z.ersetzen(g.i, { ...f, p: f.p.map(([x, y]) => [x + dx, y + dy]) }); return; }
    if (g.art === 'rand') { z.ersetzen(g.i, { ...f, p: [f.p[0], p] }); return; }
    const e0 = istFlaeche(f) ? ecken(f) : f.p;
    if (g.art === 'ecke') { z.ersetzen(g.i, { ...f, a: istFlaeche(f) ? 'polygon' : f.a, p: e0.map((q, k) => (k === g.k ? p : q)) }); return; }
    // Mittelpunkt: neuer Eckpunkt hinter Ecke k - ab jetzt wie eine Ecke ziehen
    const neu: P[] = [...e0.slice(0, g.k + 1), p, ...e0.slice(g.k + 1)];
    const form: Form = { ...f, a: 'polygon', p: neu };
    z.ersetzen(g.i, form);
    zug.current = { ...g, art: 'ecke', k: g.k + 1, form };
  }
  function griffHoch(e: React.PointerEvent) {
    const g = zug.current; zug.current = null; if (!g) return;
    e.stopPropagation();
    // Klick (ohne Ziehen) auf eine Ecke entfernt sie (mindestens 3 bleiben); Klick auf Pin/Text oeffnet den Text
    if (!g.bewegt && g.art === 'ecke' && istFlaeche(g.form) && ecken(g.form).length > 3) z.setzen(z.formen.map((x, k) => (k === g.i ? { ...g.form, a: 'polygon' as const, p: ecken(g.form).filter((_, j) => j !== g.k) } : x)));
    if (!g.bewegt && g.art === 'form' && (g.form.a === 'pin' || g.form.a === 'text')) z.setEingabe({ i: g.i, neu: false });
  }
  const greifbar = aktiv && !z.werkzeug;
  const griffe = { onPointerMove: griffBewegen, onPointerUp: griffHoch, onPointerCancel: griffHoch };
  const gewaehlt = aktiv && z.auswahl !== null ? z.formen[z.auswahl] : null;
  return (
    <g>
      {alle.map((f, i) => {
        const entw = !!z.entwurf && i === alle.length - 1;
        return (
          <FormSvg key={i} f={f} zuSchirm={zuSchirm} entwurf={entw} gewaehlt={aktiv && z.auswahl === i} zeigeText={ueber === i && z.eingabe?.i !== i}
            fangen={greifbar && !entw ? (e) => griffRunter(e, i, 'form', 0) : undefined} griffe={griffe}
            ueber={(an) => setUeber((u) => (an ? i : u === i ? null : u))} />
        );
      })}
      {z.entwurf?.a === 'polygon' && (() => { const [x, y] = zuSchirm(z.entwurf.p[0]); return <circle cx={x} cy={y} r={7} fill="#fff" fillOpacity={0.25} stroke="#fff" strokeWidth={2} pointerEvents="none" />; })()}
      {/* Griffe der gewaehlten Form: Ecken (gross) und Mittelpunkte (klein) */}
      {gewaehlt && z.auswahl !== null && (() => {
        const i = z.auswahl; const f = gewaehlt;
        const punkt = (p: P, art: GriffArt, k: number, klein = false) => {
          const [x, y] = zuSchirm(p);
          return (
            <circle key={`${art}${k}`} cx={x} cy={y} r={klein ? 4.4 : 6.4} fill={klein ? 'rgba(255,255,255,0.92)' : '#fff'} stroke="#0a0d14" strokeWidth={1.8}
              style={{ cursor: art === 'form' ? 'move' : art === 'mitte' ? 'copy' : 'pointer', pointerEvents: 'all' }} onPointerDown={(e) => griffRunter(e, i, art, k)} {...griffe} />
          );
        };
        if (istFlaeche(f)) {
          const e0 = ecken(f);
          return <g>{e0.map((p, k) => { const q = e0[(k + 1) % e0.length]; return punkt([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], 'mitte', k, true); })}{e0.map((p, k) => punkt(p, 'ecke', k))}</g>;
        }
        if (f.a === 'linie' || f.a === 'pfeil') return <g>{punkt(f.p[0], 'ecke', 0)}{punkt(f.p.at(-1)!, 'ecke', f.p.length - 1)}</g>;
        if (f.a === 'kreis') return <g>{punkt(f.p[0], 'form', 0, true)}{punkt(f.p[1], 'rand', 1)}</g>;
        return null;
      })()}
    </g>
  );
}

function FormSvg({ f, zuSchirm, entwurf, gewaehlt, zeigeText, fangen, griffe, ueber }: {
  f: Form; zuSchirm: (p: P) => P; entwurf: boolean; gewaehlt: boolean; zeigeText: boolean;
  fangen?: (e: React.PointerEvent) => void; griffe: Record<string, (e: React.PointerEvent) => void>; ueber: (an: boolean) => void;
}) {
  const b = f.b ?? 3;
  const pts = (istFlaeche(f) ? ecken(f) : f.p).map(zuSchirm);
  const gem = { stroke: f.f, strokeWidth: b, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const fang = fangen ? { onPointerDown: fangen, ...griffe, style: { cursor: 'move', pointerEvents: 'stroke' as const } } : { style: { pointerEvents: 'none' as const } };
  const flaecheFang = fangen ? { onPointerDown: fangen, ...griffe, style: { cursor: 'move', pointerEvents: 'all' as const } } : { style: { pointerEvents: 'none' as const } };
  // dunkle Kante unter jeder Linie - auf jedem Untergrund lesbar
  const kontur = (inhalt: (extra: object) => React.ReactNode) => <g pointerEvents="none">{inhalt({ stroke: 'rgba(5,7,12,0.55)', strokeWidth: b + 2.4, fill: 'none' })}{inhalt({})}</g>;
  const [a, e] = [pts[0], pts.at(-1)!];
  const glanz = gewaehlt ? { filter: 'drop-shadow(0 0 3px rgba(255,255,255,0.75))' } : undefined;
  switch (f.a) {
    case 'stift': {
      const d = `M${pts.map((q) => q.join(' ')).join('L')}`;
      return <g style={glanz}>{kontur((x) => <path d={d} {...gem} {...x} />)}{fangen && <path d={d} stroke="transparent" strokeWidth={14} fill="none" {...fang} />}</g>;
    }
    case 'linie': case 'pfeil': {
      const w = Math.atan2(e[1] - a[1], e[0] - a[0]); const l = 6 + b * 2;
      const spitze = f.a === 'pfeil' ? `M${e[0]} ${e[1]}L${e[0] - l * Math.cos(w - 0.45)} ${e[1] - l * Math.sin(w - 0.45)}L${e[0] - l * Math.cos(w + 0.45)} ${e[1] - l * Math.sin(w + 0.45)}Z` : null;
      return (
        <g style={glanz}>
          {kontur((x) => <line x1={a[0]} y1={a[1]} x2={e[0]} y2={e[1]} {...gem} {...x} />)}
          {spitze && <path d={spitze} fill={f.f} stroke="rgba(5,7,12,0.55)" strokeWidth={1} pointerEvents="none" />}
          {fangen && <line x1={a[0]} y1={a[1]} x2={e[0]} y2={e[1]} stroke="transparent" strokeWidth={14} {...fang} />}
        </g>
      );
    }
    case 'polygon': case 'rechteck': {
      const d = `M${pts.map((q) => q.join(' ')).join('L')}${entwurf ? '' : 'Z'}`;
      return <g style={glanz}><path d={d} fill={f.f} fillOpacity={0.2} stroke="none" {...flaecheFang} />{kontur((x) => <path d={d} {...gem} {...x} />)}</g>;
    }
    case 'kreis': {
      const r = Math.hypot(e[0] - a[0], e[1] - a[1]);
      return <g style={glanz}><circle cx={a[0]} cy={a[1]} r={r} fill={f.f} fillOpacity={0.18} stroke="none" {...flaecheFang} />{kontur((x) => <circle cx={a[0]} cy={a[1]} r={r} {...gem} {...x} />)}</g>;
    }
    case 'pin':
      return (
        <g transform={`translate(${a[0]} ${a[1]})`} style={glanz} onPointerEnter={() => ueber(true)} onPointerLeave={() => ueber(false)}>
          <g {...(fangen ? { onPointerDown: fangen, ...griffe, style: { cursor: 'move', pointerEvents: 'all' as const } } : { style: { pointerEvents: 'all' as const } })}>
            <ellipse cy={0} rx={4.5} ry={1.8} fill="rgba(0,0,0,0.45)" />
            <path d="M0 0C-4.6-6.4-9.4-10.6-9.4-16.2a9.4 9.4 0 0 1 18.8 0C9.4-10.6 4.6-6.4 0 0z" fill={f.f} stroke="#0a0d14" strokeWidth={1.8} />
            <circle cy={-16.2} r={3.4} fill="#0a0d14" />
          </g>
          {f.t && zeigeText && (
            <g pointerEvents="none">
              <rect x={13} y={-27} width={f.t.length * 6.9 + 18} height={22} rx={6} fill="rgba(15,18,27,0.94)" stroke="rgba(255,255,255,0.14)" />
              <text x={22} y={-12} fill="#fff" fontSize={12} fontWeight={700} fontFamily="Inter, system-ui, sans-serif">{f.t}</text>
            </g>
          )}
        </g>
      );
    case 'text':
      if (!f.t) return null;
      return (
        <text x={a[0]} y={a[1]} fill={f.f} fontSize={12 + b * 2} fontWeight={800} stroke="#06080f" strokeWidth={3.2} paintOrder="stroke" textAnchor="middle" dominantBaseline="middle"
          fontFamily="Inter, system-ui, sans-serif" style={{ ...(glanz ?? {}), cursor: fangen ? 'move' : undefined, pointerEvents: fangen ? 'all' : 'none' }} {...(fangen ? { onPointerDown: fangen, ...griffe } : {})}>{f.t}</text>
      );
    default: return null;
  }
}

/* ---------------------------------------------- Canvas (fuer den PNG-Export) */
export function zeichneFormen(c: CanvasRenderingContext2D, formen: Form[], zuPx: (p: P) => P) {
  for (const f of formen) {
    const b = f.b ?? 3; const pts = (istFlaeche(f) ? ecken(f) : f.p).map(zuPx); const [a, e] = [pts[0], pts.at(-1)!];
    c.save(); c.strokeStyle = f.f; c.fillStyle = f.f; c.lineWidth = b; c.lineCap = 'round'; c.lineJoin = 'round';
    const fuellen = (alpha: number) => { c.globalAlpha = alpha; c.fill(); c.globalAlpha = 1; c.stroke(); };
    c.beginPath();
    if (f.a === 'stift' || f.a === 'linie' || f.a === 'pfeil') {
      if (f.a === 'stift') pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); else { c.moveTo(a[0], a[1]); c.lineTo(e[0], e[1]); }
      c.stroke();
      if (f.a === 'pfeil') { const w = Math.atan2(e[1] - a[1], e[0] - a[0]); const l = 6 + b * 2; c.beginPath(); c.moveTo(e[0], e[1]); c.lineTo(e[0] - l * Math.cos(w - 0.45), e[1] - l * Math.sin(w - 0.45)); c.lineTo(e[0] - l * Math.cos(w + 0.45), e[1] - l * Math.sin(w + 0.45)); c.closePath(); c.fill(); }
    } else if (istFlaeche(f)) { pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); fuellen(0.2); }
    else if (f.a === 'kreis') { c.arc(a[0], a[1], Math.hypot(e[0] - a[0], e[1] - a[1]), 0, Math.PI * 2); fuellen(0.18); }
    else if (f.a === 'pin') {
      c.translate(a[0], a[1]); c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(-4.6, -6.4, -9.4, -10.6, -9.4, -16.2); c.arc(0, -16.2, 9.4, Math.PI, 0); c.bezierCurveTo(9.4, -10.6, 4.6, -6.4, 0, 0);
      c.fill(); c.strokeStyle = '#0a0d14'; c.lineWidth = 1.8; c.stroke(); c.beginPath(); c.arc(0, -16.2, 3.4, 0, Math.PI * 2); c.fillStyle = '#0a0d14'; c.fill();
      if (f.t) { c.font = '700 12px Inter, system-ui, sans-serif'; const w = c.measureText(f.t).width + 18; c.fillStyle = 'rgba(15,18,27,0.94)'; c.beginPath(); c.roundRect(13, -27, w, 22, 6); c.fill(); c.fillStyle = '#fff'; c.fillText(f.t, 22, -12); }
    } else if (f.a === 'text' && f.t) {
      c.font = `800 ${12 + b * 2}px Inter, system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = 3.2; c.strokeStyle = '#06080f'; c.strokeText(f.t, a[0], a[1]); c.fillText(f.t, a[0], a[1]);
    }
    c.restore();
  }
}

/* ---------------------------------------------- Werkzeugleiste oben in der Mitte (wie fortnite.gg) */
export const Strich = ({ d, k = 'h-[18px] w-[18px]' }: { d: string; k?: string }) => <svg viewBox="0 0 24 24" className={k} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>;
export function ZeichenLeiste({ z }: { z: Zeichnen }) {
  const [farbenOffen, setFarbenOffen] = useState(false);
  const knopf = (an: boolean) => `grid h-8 w-8 shrink-0 place-items-center rounded-lg transition sm:h-9 sm:w-9 ${an ? 'bg-akz text-[#04050a]' : 'text-white/75 hover:bg-white/10 hover:text-white'}`;
  const gewaehlt = z.auswahl !== null ? z.formen[z.auswahl] : null;
  const hinweis = z.entwurf?.a === 'polygon' ? HINWEIS.polygon
    : gewaehlt ? (gewaehlt.a === 'polygon' || gewaehlt.a === 'rechteck' ? 'Drag points to reshape, click to remove'
      : gewaehlt.a === 'pin' || gewaehlt.a === 'text' ? 'Drag to move · click to edit the text' : gewaehlt.a === 'kreis' ? 'Drag the edge point to resize' : gewaehlt.a === 'stift' ? 'Drag to move' : 'Drag the end points')
      : z.werkzeug ? HINWEIS[z.werkzeug] : 'Choose a tool to start drawing';
  return (
    <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}
      className="pointer-events-none absolute inset-x-0 top-3 z-30 flex flex-col items-center gap-1.5 px-2 sm:top-4">
      <div onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
        className="ohne-leiste pointer-events-auto flex max-w-full items-center gap-0.5 overflow-x-auto rounded-xl border border-white/10 bg-fl/95 p-1 shadow-[0_16px_40px_rgba(0,0,0,0.6)] backdrop-blur-xl">
        {WERKZEUGE.map(([k, t, d]) => <button key={k} type="button" title={t} aria-label={t} aria-pressed={z.werkzeug === k} onClick={() => z.setWerkzeug(z.werkzeug === k ? null : k)} className={knopf(z.werkzeug === k)}><Strich d={d} /></button>)}
        <span className="mx-1 h-6 w-px shrink-0 bg-white/10" />
        <button type="button" title="Colour" aria-label="Colour" aria-expanded={farbenOffen} onClick={() => setFarbenOffen((o) => !o)} className={knopf(false)}>
          <span className={`h-[18px] w-[18px] rounded-full border-2 shadow-[0_0_0_1px_rgba(0,0,0,0.6)] ${farbenOffen ? 'border-akz' : 'border-white/80'}`} style={{ background: z.farbe }} />
        </button>
        <span className="mx-1 h-6 w-px shrink-0 bg-white/10" />
        <button type="button" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!z.kannRueck} onClick={z.rueck} className={`${knopf(false)} disabled:opacity-25`}><Strich d="M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></button>
        <button type="button" title="Redo (Ctrl+Y)" aria-label="Redo" disabled={!z.kannVor} onClick={z.wieder} className={`${knopf(false)} disabled:opacity-25`}><Strich d="M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13" /></button>
      </div>
      <AnimatePresence>
        {farbenOffen && (
          <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-fl/95 px-2.5 py-2 shadow-[0_16px_40px_rgba(0,0,0,0.6)] backdrop-blur-xl">
            {FARBEN.map((f) => <button key={f} type="button" title={f} aria-label={`Colour ${f}`} onClick={() => z.setFarbe(f)} className={`h-6 w-6 rounded-full border-2 transition ${z.farbe === f ? 'scale-110 border-white' : 'border-white/15 hover:border-white/50'}`} style={{ background: f }} />)}
            <span className="mx-1 h-5 w-px bg-white/10" />
            <label className="flex items-center gap-2 text-[11px] font-semibold text-white/55">Size
              <input type="range" min={1} max={8} value={z.breite} onChange={(e) => z.setBreite(Number(e.target.value))} className="w-20" style={{ accentColor: 'rgb(var(--akz))' }} />
            </label>
          </motion.div>
        )}
      </AnimatePresence>
      <div onPointerDown={(e) => e.stopPropagation()} className="pointer-events-auto flex max-w-full items-center gap-1 rounded-lg bg-fl/90 py-1 pl-3 pr-1 text-xs font-semibold text-white/80 shadow-[0_10px_30px_rgba(0,0,0,0.5)] backdrop-blur">
        <span className="truncate py-1">{hinweis}</span>
        {z.entwurf?.a === 'polygon' && z.entwurf.p.length > 3 && <button type="button" onClick={z.polygonFertig} className="ml-1 shrink-0 rounded-md bg-akz px-2 py-1 text-[11px] font-bold text-[#04050a]">Finish</button>}
        {gewaehlt ? (
          <>
            <span className="mx-1 h-4 w-px shrink-0 bg-white/10" />
            <button type="button" title="Delete shape (Del)" aria-label="Delete shape" onClick={() => z.loeschen()} className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-red-300 hover:bg-red-500/15"><Strich d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13" k="h-4 w-4" /></button>
            <button type="button" title="Deselect (Esc)" aria-label="Deselect" onClick={() => z.setAuswahl(null)} className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-white/60 hover:bg-white/10 hover:text-white"><Strich d="M6 6l12 12M18 6L6 18" k="h-4 w-4" /></button>
          </>
        ) : <span className="w-2" />}
      </div>
    </motion.div>
  );
}

/** Texteingabe fuer Pin oder Text - eine Blase ueber der Stelle (wie fortnite.gg: "Enter text" + Haken). */
export function TextBlase({ z, ort }: { z: Zeichnen; ort: { x: number; y: number } }) {
  const i = z.eingabe?.i ?? -1; const f = z.formen[i];
  const [t, setT] = useState(f?.t ?? '');
  if (!f) return null;
  const pin = f.a === 'pin';
  return (
    <form onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); z.textSetzen(i, t); }}
      className="absolute z-30 flex -translate-x-1/2 -translate-y-full items-center gap-1.5 rounded-xl border border-white/10 bg-fl/95 p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.6)] backdrop-blur-xl"
      style={{ left: ort.x, top: ort.y - (pin ? 34 : 16) }}>
      <input autoFocus value={t} maxLength={80} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); z.textSetzen(i, f.t ?? ''); } }}
        placeholder="Enter text" aria-label="Label" className="w-40 rounded-lg border border-akz/50 bg-black/50 px-2.5 py-1.5 text-sm font-semibold text-white outline-none placeholder:text-white/35 focus:border-akz sm:w-52" />
      <button type="submit" aria-label="Confirm" className="grid h-8 w-8 place-items-center rounded-lg bg-akz text-[#04050a] hover:brightness-110"><Strich d="M5 12.5l4.5 4.5L19 7.5" /></button>
    </form>
  );
}

/** SAVE / DONE oben rechts, waehrend gezeichnet wird. SAVE fragt nach einem Namen. */
export function ZeichenAktionen({ z, fertig }: { z: Zeichnen; fertig: () => void }) {
  const [offen, setOffen] = useState(false);
  const [name, setName] = useState('');
  const [kopiert, setKopiert] = useState(false);
  const [gespeichert, setGespeichert] = useState(false);
  const alt = z.offenId ? z.ablage.wert.find((x) => x.id === z.offenId)?.name : undefined;
  return (
    <div className="relative flex items-start gap-1.5" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <button type="button" disabled={!z.formen.length} onClick={() => { setName(alt ?? ''); setOffen((o) => !o); }}
        className="flex h-9 items-center gap-1.5 rounded-xl border border-akz/40 bg-fl/95 px-3 text-xs font-extrabold uppercase tracking-wider text-akz shadow-[0_16px_40px_rgba(0,0,0,0.6)] backdrop-blur transition hover:bg-akz/10 disabled:opacity-40">
        <Strich d="M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6" k="h-4 w-4" />{gespeichert ? 'Saved' : 'Save'}
      </button>
      <button type="button" onClick={() => { setOffen(false); fertig(); }} className="h-9 rounded-xl bg-akz px-3.5 text-xs font-extrabold uppercase tracking-wider text-[#04050a] shadow-[0_16px_40px_rgba(0,0,0,0.6)] transition hover:brightness-110">Done</button>
      <AnimatePresence>
        {offen && (
          <motion.form initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
            onSubmit={(e) => { e.preventDefault(); z.speichern(name.trim() || undefined); setOffen(false); setGespeichert(true); setTimeout(() => setGespeichert(false), 1800); }}
            className="absolute right-0 top-11 z-40 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-white/10 bg-fl/95 p-3 shadow-[0_24px_60px_rgba(0,0,0,0.7)] backdrop-blur-xl">
            <p className="text-sm font-bold text-white">{z.offenId ? 'Save changes' : 'Save drawing'}</p>
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={`Drawing ${z.ablage.wert.length + 1}`} aria-label="Drawing name" className="eingabe mt-2 w-full !py-2" />
            <div className="mt-2"><AblageHinweis ort={z.ablage.ort} /></div>
            <div className="mt-3 flex gap-2">
              <button type="submit" className="knopf-prim flex-1 !py-2">Save</button>
              <button type="button" onClick={() => { navigator.clipboard?.writeText(z.link()).then(() => { setKopiert(true); setTimeout(() => setKopiert(false), 1500); }).catch(() => {}); }} className="knopf !py-2">{kopiert ? 'Copied' : 'Share link'}</button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  );
}

/** "My drawings" (Ordner-Knopf oben rechts): gespeicherte Zeichnungen oeffnen, teilen, loeschen. */
export function MeineZeichnungen({ z, oeffnen, inselName, starten }: { z: Zeichnen; oeffnen: (d: Zeichnung) => void; inselName: (id?: string) => string; starten: () => void }) {
  const l = z.ablage.wert;
  return (
    <div>
      <div className="flex items-center justify-between gap-2 px-1"><p className="titel text-xl">My drawings</p><span className="zahl text-xs text-white/40">{l.length}</span></div>
      <div className="mt-1 px-1"><AblageHinweis ort={z.ablage.ort} /></div>
      {z.geteilt && <p className="mt-2 rounded-xl border border-akz/30 bg-akz/10 px-3 py-2 text-xs text-white/85">Someone shared this drawing with you. Save it to keep a copy.</p>}
      <ul className="mt-2 max-h-72 space-y-0.5 overflow-y-auto">
        {l.map((d) => (
          <li key={d.id} className={`flex items-center gap-1 rounded-xl px-2 py-1.5 text-sm ${z.offenId === d.id ? 'bg-akz/10 ring-1 ring-akz/30' : 'hover:bg-white/[0.05]'}`}>
            <button type="button" onClick={() => oeffnen(d)} className="min-w-0 flex-1 text-left">
              <span className="block truncate font-semibold text-white/85">{d.name}</span>
              <span className="block truncate text-[10px] text-white/40">{inselName(d.insel)} · {d.formen.length} shapes · {new Date(d.stand).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
            </button>
            <button type="button" title="Copy share link" aria-label="Copy share link" onClick={() => { const u = new URL(window.location.href); if (d.insel) u.searchParams.set('insel', d.insel); u.hash = `zeichnung=${kodieren(d.formen)}`; navigator.clipboard?.writeText(u.toString()).catch(() => {}); }} className="grid h-7 w-7 place-items-center rounded-lg text-white/40 hover:bg-white/10 hover:text-white"><Strich d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" k="h-4 w-4" /></button>
            <button type="button" title="Delete" aria-label="Delete drawing" onClick={() => z.ablage.setzen((x) => x.filter((y) => y.id !== d.id))} className="grid h-7 w-7 place-items-center rounded-lg text-white/35 hover:bg-red-500/15 hover:text-red-300"><Strich d="M6 6l12 12M18 6L6 18" k="h-4 w-4" /></button>
          </li>
        ))}
      </ul>
      {!l.length && <p className="mt-2 px-1 text-xs leading-relaxed text-white/45">Plan your drop, rotations or loot route with the pencil – saved drawings show up here and can be shared as a link.</p>}
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={starten} className="knopf-prim flex-1 !py-2"><Strich d="M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3" k="h-4 w-4" />Draw</button>
        <button type="button" disabled={!z.formen.length} onClick={z.neu} className="knopf !py-2">New</button>
      </div>
    </div>
  );
}
