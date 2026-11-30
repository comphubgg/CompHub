import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Leer, Segment } from '../../../ds/Bausteine';
import { useWer } from '../../../teile/Anmeldung';
import { zahl } from './gemeinsam';
import type { Eintrag, LbSpieler } from './Bestenliste';
import { type Ergebnis, type RangSeite, type Ueberblick, genauHolen, holen, ueberblickHolen } from './spielerDaten';
import { ERSTE, Kachel, type KachelStand, type Kennzahl, KENNZAHLEN, Spitzen, UeberblickTafel, spitzeVon, wertVon } from './StatKacheln';
import StatRangliste from './StatRangliste';
import SpielerTabelle from './SpielerTabelle';

export { spielerStatsVorladen } from './spielerDaten';

/*
 * Player stats eines Spieltags - aufgebaut wie auf main (Betreiber, 30.11.2026: "die Stats auf V2 muessen aussehen wie auf meiner Main-Version, also wie
 * bei Osirion"): oben die Summen des Spieltags mit den Plattformen, darunter je Kennzahl der Beste, dann die Kacheln - je Kennzahl die besten 10 mit
 * Flagge, zwei Reihen zu fuenf, der Rest hinter "Show more", oben rechts in jeder Kachel die ganze Rangliste ueber alle Spieler (StatRangliste). Die
 * dichte Tabelle aller Spieler steht hinter "Full table" (SpielerTabelle). Optik: Design-System 3.0 (Flaechen, Akzentfarbe, Bebas-Titel).
 *
 * Tempo: nichts wartet auf alles.
 *   - Die Summen kommen aus /api/cup-stats (~2 s), die Tabelle steht sofort aus der Bestenliste der Cup-Seite.
 *   - Die Kacheln stehen sofort als Rahmen mit Titel; ihr Inhalt kommt aus /api/cup-spieler (7-30 s, die Cup-Seite holt es schon beim Oeffnen vor,
 *     spielerStatsVorladen) - bis dahin laeuft nur IN den Kacheln ein Platzhalter. Keine Kachel laesst sich allein aus der Bestenliste rechnen: Epic
 *     zaehlt dort je Team, und selbst im Solo weichen Elims und Ueberlebenszeit von den Replays ab (30.11.2026, PlayStation Cup EU: Elims bei 12 von
 *     569 Spielern, Zeit bei 412 von 569) - eine Kachel, die erst Epics Zahl und dann eine andere zeigt, waere falsch.
 *   - Kacheln mit `genau` (StatKacheln.tsx) holen danach ihre Top 10 aus der ganzen Rangliste, eine nach der anderen.
 */

type Ansicht = 'kacheln' | 'tabelle';

export default function SpielerStats({ eventId, windowId, live, spielerInfo, tabelle }: {
  eventId: string; windowId: string; live: boolean; spielerInfo: Map<string, LbSpieler>; tabelle: Eintrag[];
}) {
  const [erg, setErg] = useState<Ergebnis | null>(null);
  const [seit, setSeit] = useState(Date.now());
  const [sek, setSek] = useState(0);
  const [nochmal, setNochmal] = useState(0);
  const [ueber, setUeber] = useState<Ueberblick | null | undefined>(undefined);
  const [ansicht, setAnsicht] = useState<Ansicht>('kacheln');
  const [voll, setVoll] = useState<Kennzahl | null>(null);
  const [alle, setAlle] = useState(false);
  const [markiert, setMarkiert] = useState<string | null>(null);
  const [genau, setGenau] = useState<Record<string, { stand: string; s: RangSeite | null }>>({});
  const { oeffnen } = useWer();

  // ---- Replay-Werte holen (aus dem Vorrat); live nach Ende der vorigen Abfrage jede Minute neu
  useEffect(() => {
    let weg = false; let takt: ReturnType<typeof setTimeout> | undefined;
    setErg(null); setSeit(Date.now()); setSek(0);
    const runde = (alter?: number) => {
      holen(eventId, windowId, alter).then((e) => {
        if (weg) return;
        // Ein Fehler beim Nachfassen ersetzt keine Antwort, die schon dasteht.
        setErg((alt) => (e.art === 'fehler' && alt?.art === 'ok' ? alt : e));
        if (live) takt = setTimeout(() => runde(55_000), 60_000);
      });
    };
    runde(live ? 55_000 : undefined);
    return () => { weg = true; if (takt) clearTimeout(takt); };
  }, [eventId, windowId, live, nochmal]);
  // die Uhr, solange gewartet wird
  useEffect(() => {
    if (erg) return;
    const i = setInterval(() => setSek(Math.round((Date.now() - seit) / 1000)), 1000);
    return () => clearInterval(i);
  }, [erg, seit]);
  // ---- Summen des Spieltags (schnell); live jede Minute neu
  useEffect(() => {
    let weg = false; let takt: ReturnType<typeof setTimeout> | undefined;
    setUeber(undefined);
    const runde = (alter?: number) => ueberblickHolen(eventId, windowId, alter).then((u) => {
      if (weg) return;
      setUeber((alt) => u ?? (alt === undefined ? null : alt));
      if (live) takt = setTimeout(() => runde(55_000), 60_000);
    });
    runde(live ? 55_000 : undefined);
    return () => { weg = true; if (takt) clearTimeout(takt); };
  }, [eventId, windowId, live]);
  // anderer Spieltag: zurueck zur Uebersicht
  useEffect(() => { setVoll(null); setAlle(false); }, [eventId, windowId]);

  const d = erg?.art === 'ok' ? erg.d : null;
  const hatReplay = !!d?.vorhanden && !!d.spieler?.length;
  const teilweise = !!d?.rundenGesamt && (d.rundenGesamt ?? 0) > (d.runden ?? 0);
  const stand = d?.aktualisiert ?? '';
  const spieler = useMemo(() => d?.spieler ?? [], [d]);
  // Kennzahlen mit Werten; solange die Antwort fehlt, die ersten zehn als Rahmen
  const mitWerten = useMemo(() => (hatReplay ? KENNZAHLEN.filter((k) => spieler.some((z) => wertVon(z, k.feld) > 0)) : KENNZAHLEN.slice(0, ERSTE)), [hatReplay, spieler]);
  const gezeigt = alle ? mitWerten : mitWerten.slice(0, ERSTE);
  const schluessel = (feld: string) => `${eventId}|${windowId}|${feld}`;

  /*
   * ---- Die genauen Top 10 der Kacheln, deren Spitze die gekuerzte Liste nicht sicher hat - der Reihe nach (spielerDaten.genauHolen). Gemerkt je
   * Kennzahl mit dem Stand, zu dem sie gehoeren: kommt live ein neuer Stand, bleibt die alte Liste stehen (mit Kreisel), bis die neue da ist.
   */
  const genauFelder = gezeigt.filter((k) => k.genau).map((k) => k.feld).join(',');
  useEffect(() => {
    if (!hatReplay || !genauFelder) return;
    let weg = false;
    for (const feld of genauFelder.split(',')) {
      const k = `${eventId}|${windowId}|${feld}`;
      genauHolen(eventId, windowId, feld, stand).then((s) => {
        if (weg) return;
        // ein Fehlschlag beim Nachfassen ersetzt keine Liste, die schon dasteht
        setGenau((g) => (g[k]?.stand === stand || (!s && g[k]?.s) ? g : { ...g, [k]: { stand, s } }));
      });
    }
    return () => { weg = true; };
  }, [hatReplay, genauFelder, eventId, windowId, stand]);

  const kachel = (k: Kennzahl): KachelStand => {
    if (!hatReplay) return { k, zeilen: null };
    if (!k.genau) return { k, zeilen: spitzeVon(spieler, k.feld) };
    const e = genau[schluessel(k.feld)];
    if (!e) return { k, zeilen: null, laedtGenau: true };
    const neu = e.stand !== stand;
    if (!e.s) return { k, zeilen: spitzeVon(spieler, k.feld), ungefaehr: true, laedtGenau: neu };
    return { k, laedtGenau: neu, zeilen: e.s.zeilen.filter((z) => wertVon(z, k.feld) > 0).slice(0, 10).map((z, i) => ({ ...z, statRang: z.statRang ?? i + 1 })) };
  };
  const spitzen = mitWerten.slice(0, ERSTE).map((k) => ({ k, z: kachel(k).zeilen?.[0] ?? null }));

  // ---- Stand der Replay-Werte in einer Zeile
  const aktualisiert = stand && Number.isFinite(Date.parse(stand)) ? new Date(stand).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;
  const zustand = !erg ? (
    <span className="flex items-center gap-2 text-xs text-white/55">
      <span className="h-3 w-3 animate-spin rounded-full border-2 border-white/15 border-t-akz" />
      Reading replay stats <span className="zahl text-white/35">{sek}s</span>{sek > 12 && <span className="hidden text-white/35 md:inline">– big cups take up to 30 s</span>}
    </span>
  ) : erg.art === 'anmelden' ? (
    <span className="text-xs text-white/55">Replay stats need a CompHub account. <button type="button" onClick={() => oeffnen('konto')} className="font-semibold text-akz hover:underline">Sign in</button></span>
  ) : erg.art === 'fehler' ? (
    <span className="text-xs text-white/55">Replay stats aren't reachable right now. <button type="button" onClick={() => setNochmal((n) => n + 1)} className="font-semibold text-akz hover:underline">Retry</button></span>
  ) : !hatReplay ? (
    <span className="text-xs text-white/50">Per-player replay values are not read for this match day yet.</span>
  ) : (
    <span className="zahl flex flex-wrap items-center gap-x-2 text-xs text-white/50">
      <span className={`h-1.5 w-1.5 rounded-full ${live || teilweise ? 'animate-pulse bg-amber-300' : 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]'}`} />
      {teilweise ? <span className="text-amber-300/90">{zahl(d!.runden)} of {zahl(d!.rundenGesamt)} games read</span> : <span>{zahl(d!.runden)} games read</span>}
      {d!.liveVorlaeufig && <span className="text-amber-300/90">· live, provisional</span>}
      {aktualisiert && <span className="text-white/35">· updated {aktualisiert}</span>}
    </span>
  );

  if (voll) {
    return (
      <div className="p-3 sm:p-5">
        <StatRangliste key={voll.feld} eventId={eventId} windowId={windowId} k={voll} stand={stand} auswahl={mitWerten} spielerInfo={spielerInfo} zurueck={() => setVoll(null)} wechseln={setVoll} />
      </div>
    );
  }

  const kachelnZeigen = !erg || hatReplay;
  return (
    <div className="space-y-4 p-3 sm:p-5">
      {/* ------------------------------------------------ Werkzeugzeile: Ansicht, Stand der Replays */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
        <Segment id="ps-ansicht" klein wert={ansicht} onWahl={setAnsicht} wahl={[{ k: 'kacheln', titel: 'Overview' }, { k: 'tabelle', titel: 'Full table' }]} />
        {zustand}
        <Link to="/competitive/how-it-works" className="ml-auto text-[11px] text-white/35 transition hover:text-akz">How we count</Link>
      </div>

      {ansicht === 'tabelle' ? <SpielerTabelle eventId={eventId} windowId={windowId} erg={erg} spielerInfo={spielerInfo} tabelle={tabelle} /> : (
        <>
          <UeberblickTafel u={ueber} summen={d?.summen} runden={d?.runden} gesamt={d?.gesamt} plattformen={d?.plattformen} laedtSpieler={!erg} />

          {kachelnZeigen ? (
            <>
              <Spitzen eintraege={spitzen} spielerInfo={spielerInfo} aufVoll={hatReplay ? setVoll : () => {}} markiert={markiert} setMarkiert={setMarkiert} />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                {gezeigt.map((k, i) => (
                  <Kachel key={k.feld} s={kachel(k)} spielerInfo={spielerInfo} markiert={markiert} setMarkiert={setMarkiert} aufVoll={setVoll} teil={teilweise} verz={Math.min(i, 10) * 0.035} />
                ))}
              </div>
              {hatReplay && mitWerten.length > ERSTE && (
                <div className="flex justify-center">
                  <button type="button" onClick={() => setAlle((x) => !x)} className="knopf !px-5">
                    {alle ? 'Show less' : <>Show more <span className="zahl text-white/45">({mitWerten.length - ERSTE})</span></>}
                  </button>
                </div>
              )}
            </>
          ) : (
            <Leer text={erg?.art === 'ok' ? 'Per-player replay values are not read for this match day yet – placement and points are in the full table.' : erg?.art === 'anmelden' ? 'Replay stats need a CompHub account.' : "Replay stats aren't reachable right now."}>
              {erg?.art === 'ok' ? <button type="button" onClick={() => setAnsicht('tabelle')} className="knopf">Open the full table</button>
                : erg?.art === 'anmelden' ? <button type="button" onClick={() => oeffnen('konto')} className="knopf-prim">Sign in</button>
                  : <button type="button" onClick={() => setNochmal((n) => n + 1)} className="knopf">Retry</button>}
            </Leer>
          )}
        </>
      )}

      {/* ------------------------------------------------ woher die Zahlen kommen */}
      <p className="text-[11px] leading-relaxed text-white/35">
        {teilweise && <><span className="text-amber-300">*</span> Not every game of this player has been read from the replays yet – replay values are provisional. </>}
        Every value is per player, counted from the server replays of this match day{ansicht === 'tabelle' ? ' (place, points and wins are the team’s)' : ''}.
        {d?.schadenAusReplay && ' In solo cups the top 10,000 players show Epic’s own damage and headshots.'}
        {d?.streckeGeschaetzt && ' Distance is estimated – Epic doesn’t report it in team cups, it is projected from the replay positions.'}
        {d?.schadenTeil && (d.schadenTeil.teams > 0
          ? ` Damage, hits and headshots: from the full replays of all ${zahl(d.schadenTeil.matches)} games of the best ${zahl(d.schadenTeil.teams)} teams.`
          : ` Damage, hits and headshots: ${zahl(d.schadenTeil.matches)} of ${zahl(d.schadenTeil.vonMindestens ?? d.schadenTeil.matches)} games fully read, the rest follows.`)}
      </p>
    </div>
  );
}
