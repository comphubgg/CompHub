'use client';

/*
 * Der Kopf einer Event-Seite (Betreiber, 12.12.2026): links Regionen, Titel mit Region, die gewaehlte Session, die Eckdaten, "Show Requirements"
 * und Epics Beschreibung; rechts das Turnierbild mit dem Ablauf aller Sessions der Region. Darin laesst sich nur das Bild scrollen; eine Session
 * mit Weiterkommen zeigt einen Pfeil zur Runde, in die man kommt ("top 33"). Ueberfahren hebt hervor, Anklicken waehlt den Spieltag.
 * Was unter den Reitern steht, bleibt wie es war.
 */

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import T from '@/app/components/T';
import { useT } from '@/app/components/SprachProvider';
import { useZugang } from '@/app/lib/zugang';
import { regionFarbe } from '@/lib/regionFarbe';

export interface KopfFenster {
  status: 'live' | 'kommt' | 'vorbei';
  begin: number;
  end?: number;
  eventId: string;
  windowId: string;
  istFinale: boolean;
  tokens: string[];
  qualifiziert?: number;
  marken?: Array<{ token: string; bis: number }>;
  plattformen?: string[];
  nurTouch?: boolean;
}

export interface KopfName { haupt: string; neben: string; finale: boolean }

interface Props {
  titel: string;
  bild?: string;
  beschreibung?: string;
  untertitel?: string;
  live?: boolean;
  regionen: string[];
  region: string;
  setRegion: (r: string) => void;
  regionText: Record<string, string>;
  /** Regionen, in denen gerade gespielt wird - dort steht ein roter Punkt. */
  regionLive: Record<string, boolean>;
  tage: KopfFenster[];
  namen: KopfName[];
  fenster: KopfFenster | null;
  istAktiv: (f: KopfFenster) => boolean;
  waehle: (f: KopfFenster) => void;
  /** Die Eckdaten des gewaehlten Spieltags (Karte, Format, Datum ...), fertig gesetzt. */
  eckdaten: ReactNode;
  /** Knoepfe neben "Show Requirements" (Admin: Karte bauen). */
  knoepfe?: ReactNode;
  ort: string;
  tag: (ms: number, ort: string) => string;
  uhr: (ms: number, ort: string) => string;
}

/** Eine Verbindung im Ablauf: wer bis zu welchem Platz von einer Session in die naechste kommt. */
interface Kante { von: string; nach: string; bis: number | null }

/** Der Name einer Session in einer Zeile: "Event 1 - Round 1". */
function nameVon(n: KopfName | undefined, ersatz: string) {
  if (!n) return ersatz;
  return n.neben ? `${n.haupt} - ${n.neben}` : n.haupt;
}

/*
 * Wer wohin kommt.
 *
 * Zuerst Epics Marken: das Fenster, das eine Marke vergibt, fuehrt zu dem Fenster, das sie verlangt. Fehlt das, die Gliederung in der Kennung
 * ("Event2Round1" -> "Event2Round2"), aber nur, wenn Epic eine Zahl fuer das Weiterkommen nennt - sonst wird kein Pfeil erfunden.
 */
function kantenVon(tage: KopfFenster[]): Kante[] {
  const raus: Kante[] = [];
  const schon = new Set<string>();
  for (const w of tage) {
    for (const m of w.marken ?? []) {
      for (const z of tage) {
        if (z.windowId === w.windowId || !z.tokens?.includes(m.token)) continue;
        const k = `${w.windowId}>${z.windowId}`;
        if (schon.has(k)) continue;
        schon.add(k);
        raus.push({ von: w.windowId, nach: z.windowId, bis: m.bis ?? null });
      }
    }
  }
  for (const w of tage) {
    if (raus.some((k) => k.von === w.windowId) || !w.qualifiziert) continue;
    const er = /^(.*Event\d+_?Round)(\d+)(.*)$/i.exec(w.windowId);
    if (!er) continue;
    const ziel = tage.find((z) => z.windowId === `${er[1]}${Number(er[2]) + 1}${er[3]}`);
    if (ziel) raus.push({ von: w.windowId, nach: ziel.windowId, bis: w.qualifiziert });
  }
  return raus;
}

/*
 * Die Zeilen des Ablaufs: jede Session, die nicht schon als Ziel einer anderen steht, beginnt eine Zeile; dahinter die Kette, in die sie
 * fuehrt (Round 1 -> Round 2 -> ...). Zeitlich geordnet nach dem Beginn der ersten Session.
 */
function zeilenVon(tage: KopfFenster[], kanten: Kante[]): string[][] {
  const nachVon = new Map<string, string[]>();
  for (const k of kanten) nachVon.set(k.von, [...(nachVon.get(k.von) ?? []), k.nach]);
  const istZiel = new Set(kanten.map((k) => k.nach));
  const platziert = new Set<string>();
  const zeilen: string[][] = [];
  const sortiert = [...tage].sort((a, b) => a.begin - b.begin);
  for (const w of sortiert) {
    if (platziert.has(w.windowId) || istZiel.has(w.windowId)) continue;
    const zeile = [w.windowId];
    platziert.add(w.windowId);
    let letzte = w.windowId;
    for (;;) {
      const naechste = (nachVon.get(letzte) ?? []).find((n) => !platziert.has(n));
      if (!naechste) break;
      zeile.push(naechste);
      platziert.add(naechste);
      letzte = naechste;
    }
    zeilen.push(zeile);
  }
  // Ziele, deren Quelle schon in einer anderen Zeile steckt (ein Finale fuer mehrere Qualifier), bekommen eine eigene Zeile.
  for (const w of sortiert) if (!platziert.has(w.windowId)) { zeilen.push([w.windowId]); platziert.add(w.windowId); }
  return zeilen.sort((a, b) => (tage.find((x) => x.windowId === a[0])?.begin ?? 0) - (tage.find((x) => x.windowId === b[0])?.begin ?? 0));
}

export default function EventKopf(p: Props) {
  const t = useT();
  const zugang = useZugang();
  const [mehrText, setMehrText] = useState(false);
  const [bedingungen, setBedingungen] = useState(false);
  const [ueber, setUeber] = useState<string | null>(null);
  const ablauf = useRef<HTMLDivElement | null>(null);

  /*
   * Nur die Season des gewaehlten Spieltags (Betreiber, 12.12.2026): Epic fuehrt beim Performance Evaluation Cup die Fenster aus S43 und S44
   * unter einem Ereignis - "Event 1 - Round 1" stand dann zweimal da, einmal vom November. Ohne Season in der Kennung bleibt alles.
   */
  const saisonVon = (w: string) => /^S(\d+)_/i.exec(w)?.[1] ?? null;
  const gewaehlteSaison = p.fenster ? saisonVon(p.fenster.windowId) : null;
  const sichtbar = useMemo(
    () => (gewaehlteSaison ? p.tage.filter((f) => saisonVon(f.windowId) === gewaehlteSaison) : p.tage),
    [p.tage, gewaehlteSaison]);
  const kanten = useMemo(() => kantenVon(sichtbar), [sichtbar]);
  const zeilen = useMemo(() => zeilenVon(sichtbar, kanten), [sichtbar, kanten]);
  const nachId = useMemo(() => new Map(p.tage.map((f, i) => [f.windowId, { f, i }])), [p.tage]);
  const mehrereRegionen = p.regionen.length > 1;
  const i = p.fenster ? p.tage.findIndex((x) => x.windowId === p.fenster?.windowId) : -1;
  const sessionName = i >= 0 ? nameVon(p.namen[i], '') : '';

  // Die gewaehlte Session in die Mitte des Bildes rollen - nur das Bild, nie die Seite.
  useEffect(() => {
    const kasten = ablauf.current;
    const el = kasten?.querySelector<HTMLElement>('[data-aktiv="1"]');
    if (!kasten || !el) return;
    kasten.scrollTop = Math.max(0, el.offsetTop - kasten.clientHeight / 2 + el.clientHeight / 2);
  }, [p.fenster?.windowId, p.region, zeilen]);

  return (
    <div className="relative border-b border-zinc-800">
      <div className="mx-auto flex max-w-[1400px] flex-col gap-6 px-4 pb-6 pt-5 lg:flex-row lg:items-start lg:gap-10 lg:pb-8 lg:pt-7">
        {/* ---------------------------------------------------------- links */}
        <div className="min-w-0 flex-1">
          <Link href="/events"
            className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700/80 bg-zinc-950/60 px-3 py-1
                       text-xs font-medium text-slate-300 transition hover:border-sky-500/70 hover:text-sky-400">
            <T>← Alle Events</T>
          </Link>

          {mehrereRegionen && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {p.regionen.map((r) => (
                <button key={r} type="button" onClick={() => p.setRegion(r)} title={p.regionText[r] ?? r}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition ${
                    p.region === r ? regionFarbe(r).marke : `bg-zinc-900/60 hover:brightness-125 ${regionFarbe(r).ruhig}`}`}>
                  {p.regionLive[r] && <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />}
                  {r}
                </button>
              ))}
            </div>
          )}

          <h1 className="schrift-anzeige mt-3 break-words text-[1.75rem] font-extrabold leading-tight tracking-tight text-slate-50 sm:text-4xl">
            {p.titel}
            {mehrereRegionen && p.region && <span className="ml-2 font-bold text-slate-500">[{p.region}]</span>}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {sessionName && <span className="text-lg font-bold text-slate-400 sm:text-xl">{sessionName}</span>}
            {p.untertitel && <span className="text-sm text-slate-500">{p.untertitel}</span>}
            {p.fenster?.status === 'live' && (
              <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-rose-500/50 bg-rose-500/15 px-2.5
                               text-[11px] font-bold uppercase tracking-wider text-rose-300">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-500 opacity-75" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-rose-500" />
                </span>
                <T>Live</T>
              </span>
            )}
          </div>

          <div className="mt-4 space-y-1">{p.eckdaten}</div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {p.fenster && (
              <button type="button" onClick={() => setBedingungen(true)}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2 text-sm font-semibold text-slate-100
                           transition hover:border-sky-500 hover:bg-sky-500/10 hover:text-white">
                <T>Teilnahmebedingungen zeigen</T>
              </button>
            )}
            {p.knoepfe}
          </div>

          {p.beschreibung && (
            <div className="mt-4 max-w-2xl">
              <p className={`whitespace-pre-line text-sm leading-relaxed text-slate-300 ${mehrText ? '' : 'line-clamp-4'}`}>{p.beschreibung}</p>
              {p.beschreibung.length > 280 && (
                <button type="button" onClick={() => setMehrText((v) => !v)} className="mt-1 text-xs font-semibold text-sky-400 hover:underline">
                  {mehrText ? t('Weniger anzeigen') : t('Mehr anzeigen')}
                </button>
              )}
              <p className="mt-1.5 text-xs italic text-slate-500">
                <span className="font-semibold not-italic">Disclaimer:</span> <T>Diese Beschreibung stammt von Epic Games und kann veraltet sein.</T>
              </p>
            </div>
          )}
        </div>

        {/* ---------------------------------------------------- rechts: Ablauf */}
        {p.tage.length > 0 && (
          <div className="relative aspect-[4/3] w-full shrink-0 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900 sm:aspect-[16/9] lg:w-[620px]">
            {p.bild && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.bild} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover" />
            )}
            <div aria-hidden className="absolute inset-0 bg-zinc-950/60" />
            <div ref={ablauf}
              className="ablauf-rollen absolute inset-0 overflow-y-auto overscroll-contain px-4 pb-12 pt-6 sm:px-8">
              <div className="relative flex min-h-full flex-col justify-center gap-7">
                {zeilen.map((zeile) => (
                  <div key={zeile[0]} className="flex items-end justify-center">
                    {zeile.map((wid, j) => {
                      const e = nachId.get(wid);
                      if (!e) return null;
                      const { f, i: nr } = e;
                      const aktiv = p.istAktiv(f);
                      const hell = aktiv || ueber === wid;
                      const kante = j > 0 ? kanten.find((k) => k.von === zeile[j - 1] && k.nach === wid) : null;
                      const kanteHell = j > 0 && (p.istAktiv(nachId.get(zeile[j - 1])!.f) || aktiv || ueber === wid || ueber === zeile[j - 1]);
                      const name = nameVon(p.namen[nr], f.windowId);
                      return (
                        <div key={wid} className="flex min-w-0 items-end">
                          {j > 0 && (
                            <div className="flex w-16 shrink-0 flex-col items-center pb-[18px] sm:w-28">
                              <span className={`mb-0.5 text-[10px] font-semibold ${kanteHell ? 'text-sky-300' : 'text-transparent'}`}>
                                {kante?.bis ? `top ${kante.bis.toLocaleString(p.ort)}` : ''}
                              </span>
                              <svg viewBox="0 0 100 10" preserveAspectRatio="none" className="h-2.5 w-full" aria-hidden>
                                <line x1="0" y1="5" x2="92" y2="5" stroke={kanteHell ? '#38bdf8' : '#e2e8f0'} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
                                <path d="M90 1 L100 5 L90 9 Z" fill={kanteHell ? '#38bdf8' : '#e2e8f0'} />
                              </svg>
                            </div>
                          )}
                          <div className="flex min-w-0 flex-col items-center" data-aktiv={aktiv ? '1' : undefined}>
                            <span className="mb-1 whitespace-nowrap text-[10px] font-semibold text-slate-200 [text-shadow:0_1px_2px_rgba(0,0,0,.8)]">
                              {hell ? `${p.tag(f.begin, p.ort)} · ${p.uhr(f.begin, p.ort)}` : p.tag(f.begin, p.ort)}
                            </span>
                            <button type="button" title={name}
                              onClick={() => p.waehle(f)}
                              onMouseEnter={() => setUeber(wid)} onMouseLeave={() => setUeber((u) => (u === wid ? null : u))}
                              className={`flex h-10 w-32 items-center justify-center gap-1.5 rounded-lg border-2 px-2 text-xs font-semibold
                                          backdrop-blur-sm transition sm:w-40 ${aktiv
                                            ? 'border-sky-400 bg-sky-500/25 text-white'
                                            : ueber === wid
                                              ? 'border-sky-400/80 bg-zinc-950/70 text-white'
                                              : 'border-slate-200/50 bg-zinc-950/60 text-slate-200'}`}>
                              {f.status === 'live' && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />}
                              <span className={hell ? 'whitespace-normal text-center leading-tight' : 'truncate'}>{name}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
            {kanten.length > 0 && (
              <div className="pointer-events-none absolute bottom-2 left-2 flex items-center gap-2 rounded-md bg-zinc-950/80 px-2.5 py-1 text-[10px] text-slate-300">
                <svg width="22" height="8" viewBox="0 0 22 8" aria-hidden><line x1="0" y1="4" x2="17" y2="4" stroke="#e2e8f0" strokeWidth="1.5" /><path d="M16 0 L22 4 L16 8 Z" fill="#e2e8f0" /></svg>
                <T>Gut platzieren, um weiterzukommen</T>
              </div>
            )}
          </div>
        )}
      </div>

      {bedingungen && p.fenster && (
        <Bedingungen fenster={p.fenster} tage={p.tage} namen={p.namen} kanten={kanten} epicId={zugang.epicId}
          ort={p.ort} zu={() => setBedingungen(false)} />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ Teilnahmebedingungen */

type Stand = 'ok' | 'nein' | 'offen' | 'unklar';

function Zeichen({ s }: { s: Stand | 'info' }) {
  if (s === 'ok') return <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-500 text-[11px] font-black text-zinc-950">✓</span>;
  if (s === 'nein') return <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-rose-500 text-[11px] font-black text-zinc-950">✕</span>;
  if (s === 'unklar' || s === 'offen') return <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-amber-400 text-[11px] font-black text-zinc-950">?</span>;
  return <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-sky-500 text-[11px] font-black text-zinc-950">i</span>;
}

function Bedingungen({ fenster, tage, namen, kanten, epicId, ort, zu }: {
  fenster: KopfFenster; tage: KopfFenster[]; namen: KopfName[]; kanten: Kante[]; epicId: string; ort: string; zu: () => void;
}) {
  const t = useT();
  const [quali, setQuali] = useState<{ ok: boolean; zeilen: Array<{ art: string; text: string }> } | null>(null);
  const [ergebnis, setErgebnis] = useState<{ fuer: string; stand: Stand; rang?: number | null } | null>(null);
  const [kontoName, setKontoName] = useState('');
  const [liste, setListe] = useState(false);
  const rueck = typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/events';

  // Woher die Marke kommt, die dieser Spieltag verlangt - eine Session desselben Cups in dieser Region.
  const quelle = useMemo(() => {
    const k = kanten.find((x) => x.nach === fenster.windowId);
    if (!k) return null;
    const f = tage.find((x) => x.windowId === k.von);
    if (!f) return null;
    const nr = tage.indexOf(f);
    return { f, bis: k.bis, name: nameVon(namen[nr], f.windowId) };
  }, [kanten, fenster.windowId, tage, namen]);

  useEffect(() => {
    let weg = false;
    const q = new URLSearchParams({ event: fenster.eventId, window: fenster.windowId });
    fetch(`/api/cup-quali?${q.toString()}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => { if (!weg) setQuali({ ok: !!j?.ok, zeilen: Array.isArray(j?.zeilen) ? j.zeilen : [] }); })
      .catch(() => { if (!weg) setQuali({ ok: false, zeilen: [] }); });
    return () => { weg = true; };
  }, [fenster.eventId, fenster.windowId]);

  /*
   * Die eigene Qualifikation pruefen: der Platz des Kontos in der Session, die die Marke vergibt. Liefert Epic gerade keine Bestenliste,
   * steht das so da - nie "nicht qualifiziert", wenn es sich nicht pruefen liess.
   */
  const pruefSchluessel = epicId && quelle && quelle.f.status !== 'kommt' ? `${epicId}|${quelle.f.windowId}` : '';
  useEffect(() => {
    if (!pruefSchluessel || !quelle) return undefined;
    let weg = false;
    fetch(`/api/spieler-detail?event=${encodeURIComponent(quelle.f.eventId)}&window=${encodeURIComponent(quelle.f.windowId)}&id=${epicId}`)
      .then((r) => r.json())
      .then((j: { ok?: boolean; dabei?: boolean; rank?: number | null; name?: string; epicStumm?: boolean }) => {
        if (weg) return;
        if (j?.name) setKontoName(j.name);
        if (!j?.ok || j.epicStumm) { setErgebnis({ fuer: pruefSchluessel, stand: 'unklar' }); return; }
        if (j.dabei && typeof j.rank === 'number') {
          const drin = quelle.bis ? j.rank <= quelle.bis : false;
          setErgebnis({ fuer: pruefSchluessel, stand: quelle.f.status === 'live' && !drin ? 'offen' : drin ? 'ok' : 'nein', rang: j.rank });
          return;
        }
        setErgebnis({ fuer: pruefSchluessel, stand: quelle.f.status === 'live' ? 'offen' : 'nein', rang: null });
      })
      .catch(() => { if (!weg) setErgebnis({ fuer: pruefSchluessel, stand: 'unklar' }); });
    return () => { weg = true; };
  }, [pruefSchluessel, quelle, epicId]);
  // Kommt die Quelle erst noch, gibt es nichts zu pruefen; sonst gilt nur das Ergebnis fuer genau dieses Konto und diese Session.
  const pruefung: { stand: Stand; rang?: number | null } | null = !epicId || !quelle ? null
    : quelle.f.status === 'kommt' ? { stand: 'offen' }
      : ergebnis?.fuer === pruefSchluessel ? ergebnis : null;

  useEffect(() => {
    const taste = (e: KeyboardEvent) => { if (e.key === 'Escape') zu(); };
    document.addEventListener('keydown', taste);
    return () => document.removeEventListener('keydown', taste);
  }, [zu]);

  const status: { text: string; farbe: string } = !quelle
    ? { text: t('Offen für alle – die Punkte unten prüft das Spiel'), farbe: 'text-sky-300' }
    : !epicId
      ? { text: t('Verifiziere dein Epic-Konto, um deine Qualifikation zu prüfen'), farbe: 'text-slate-300' }
      : !pruefung
        ? { text: t('Wird geprüft …'), farbe: 'text-slate-400' }
        : pruefung.stand === 'ok'
          ? { text: t('Qualifiziert – du kannst spielen'), farbe: 'text-emerald-400' }
          : pruefung.stand === 'nein'
            ? { text: t('Nicht qualifiziert'), farbe: 'text-rose-400' }
            : pruefung.stand === 'offen'
              ? { text: t('Die Qualifikation läuft noch'), farbe: 'text-amber-300' }
              : { text: t('Lässt sich gerade nicht prüfen – Epic liefert keine Bestenliste'), farbe: 'text-amber-300' };

  // Die Marken-Zeile aus Epics Daten steht schon als eigene Zeile mit Pruefung da.
  const zeilen = (quali?.zeilen ?? []).filter((z) => !(quelle && /^You (also )?need/i.test(z.text)));

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) zu(); }}>
      <div role="dialog" aria-modal="true" className="relative w-full max-w-md rounded-xl border border-zinc-700 bg-zinc-900 p-5 shadow-2xl">
        <button type="button" onClick={zu} aria-label={t('Schließen')}
          className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-md border border-zinc-700 text-slate-300 transition hover:border-sky-500 hover:text-white">✕</button>
        <h2 className="text-center text-lg font-bold text-slate-50"><T>Teilnahmebedingungen</T></h2>

        <div className="mt-4 flex items-center gap-2 text-sm">
          <span className="font-semibold text-slate-300"><T>Konto</T>:</span>
          {epicId ? (
            <div className="relative">
              <button type="button" onClick={() => setListe((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1 font-semibold text-slate-100 hover:border-sky-500">
                {kontoName || t('Dein Epic-Konto')} <span className="text-slate-500">▾</span>
              </button>
              {liste && (
                <div className="absolute left-0 top-full z-10 mt-1 w-56 overflow-hidden rounded-md border border-zinc-700 bg-zinc-950 text-sm shadow-xl">
                  <span className="block bg-sky-500/10 px-3 py-2 font-semibold text-sky-300">{kontoName || t('Dein Epic-Konto')}</span>
                  <a href={`/api/auth/epic/authorize?zurueck=${encodeURIComponent(rueck)}`} className="block px-3 py-2 text-slate-300 hover:bg-zinc-800"><T>Anderes Konto verifizieren</T></a>
                </div>
              )}
            </div>
          ) : (
            <a href={`/api/auth/epic/authorize?zurueck=${encodeURIComponent(rueck)}`} className="font-semibold text-sky-400 hover:underline"><T>Epic-Games-Konto verifizieren</T></a>
          )}
        </div>
        <p className="mt-2 text-sm"><span className="font-semibold text-slate-300">Status:</span> <span className={`font-semibold ${status.farbe}`}>{status.text}</span></p>

        <ul className="mt-4 space-y-2.5 text-sm">
          {quelle && (
            <li className="flex items-start gap-2.5">
              <Zeichen s={epicId && pruefung ? pruefung.stand : 'info'} />
              <span className="text-slate-200">
                {`${t('Top')} ${quelle.bis ? quelle.bis.toLocaleString(ort) : ''} ${t('in')} ${quelle.name}`.replace(/\s+/g, ' ')}
                {typeof pruefung?.rang === 'number' && <span className="text-slate-400"> · {t('dein Platz')} {pruefung.rang.toLocaleString(ort)}</span>}
              </span>
            </li>
          )}
          {!!fenster.plattformen?.length && (
            <li className="flex items-start gap-2.5">
              <Zeichen s="info" />
              <span className="text-slate-200">
                {fenster.nurTouch ? t('Nur Mobile (Touch-Steuerung)') : `${t('Plattformen')}: ${fenster.plattformen.join(', ')}`}
              </span>
            </li>
          )}
          {zeilen.map((z) => (
            <li key={z.text} className="flex items-start gap-2.5">
              <Zeichen s="info" />
              <span className={z.art === 'gesperrt' ? 'text-rose-200' : 'text-slate-200'}>{t(z.text)}</span>
            </li>
          ))}
        </ul>
        {quali && !quali.ok && (
          <p className="mt-4 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-200">
            <T>Weitere Bedingungen (Kontostufe, Zwei-Faktor, Regeln) liefert Epic gerade nicht. Sie erscheinen hier, sobald Epic wieder antwortet.</T>
          </p>
        )}
        {!quali && <p className="mt-4 text-xs text-slate-500"><T>Wird geladen …</T></p>}
        <p className="mt-4 text-[11px] leading-relaxed text-slate-500">
          <T>Blaue Punkte prüft das Spiel selbst beim Beitreten. Geprüft wird hier nur, was sich aus der Bestenliste belegen lässt.</T>
        </p>
      </div>
    </div>
  );
}
