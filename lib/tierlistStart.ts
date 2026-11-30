import { createHash } from 'crypto';
import path from 'path';
import fs from '@/lib/ablageFs';
import { DATEN_ORT } from '@/lib/datenOrt';
import { ueberdauernd } from '@/lib/ueberdauernd';
import { soloPool, duoPool, type PoolEintrag } from '@/lib/tierlistPool';
import { namensInfo, type NamensInfo } from '@/lib/tierlistNamen';
import { tierlistTrios } from '@/lib/tierlistTrios';
import { istEchtesFoto, mitFotoZuerst } from '@/lib/tierlistReihenfolge';

/*
 * Alles, was die Tierlist beim Oeffnen braucht, in einem Stueck (30.11.2026) - fuer /tierlist (gleich in der Seite mitgeliefert)
 * und fuer den Hub unter /v2 (GET /api/tierlist-start).
 *
 * Vorher holte die Seite dafuer vier Antworten nacheinander vom Server (Pool Solo, Pool Duo, Trios, Entfernt-Liste), jede mit
 * eigener Wartezeit; die Namensauskunft darin hatte nur 1,5 s Zeit - kam sie zu spaet, stand der Pool erst A-Z da und sprang
 * dann in die Reihenfolge "mit Foto zuerst". Am 30.11.2026 abends (EU-Cup) gemessen: der Pool stand nach 3,6 bis 21 s da, weil
 * jede dieser Anfragen in den Stau des Servers geriet.
 *
 * Hier wird der Stand einmal gerechnet, schon sortiert (lib/tierlistReihenfolge), einmal zu Text gemacht und dann nur noch
 * ausgeliefert - mit ETag, damit ein wiederholter Abruf nur "unveraendert" bekommt. Nach einer Minute wird im Hintergrund
 * erneuert, solange gilt der alte Stand. Aendert der Admin Trios oder die Entfernt-Liste, rechnet der naechste Abruf sofort
 * neu (tierlistStartVergessen).
 *
 * Inhalt (nur, was die Kacheln wirklich brauchen):
 *   solo, duo   [{ spieler: [{ name, land }], region }]       - Pool, mit Foto zuerst, A-Z
 *   trios       [{ schluessel, spieler, region, quelle, status? }]
 *   entfernt    ["schluessel", ...]                           - was der Admin ueberall ausgeblendet hat
 *   info        { name: { l, a, k, b } }                      - Land, Anzeigename, Konto, Foto (lib/tierlistNamen)
 */

export interface StartMitglied { name: string; land?: string | null }
export interface StartTrio { schluessel: string; spieler: StartMitglied[]; region?: string; quelle: string; status?: string }
export interface TierlistStart {
  /** Kennung des Stands (auch der ETag). */
  stand: string;
  zeit: number;
  solo: PoolEintrag[];
  duo: PoolEintrag[];
  trios: StartTrio[];
  entfernt: string[];
  info: Record<string, NamensInfo>;
}

interface Fertig { daten: TierlistStart; json: string; etag: string }

const FRISCH_MS = 60_000;
const SECHS_STUNDEN = 6 * 3_600_000;
const ENTFERNT = path.join(DATEN_ORT, 'tierlist-entfernt.json');

/*
 * Der Zustand liegt an globalThis, nicht im Modul: Next buendelt die Seite (app/tierlist/page), /api/tierlist-start und die Routen, die
 * vergessen lassen (Trios, Entfernt-Liste, Namen), getrennt - jede haette sonst ihren eigenen Stand, und ein "Vergessen" aus der
 * Trio-Route erreichte die Seite nie. Am 30.11.2026 lokal gesehen: die Seite rechnete ihren eigenen Stand, obwohl die Route ihn schon hatte.
 *
 * aenderung zaehlt die Aenderungen durch den Admin; ein Stand gilt nur, wenn er nach der letzten Aenderung begonnen wurde. Sonst wartet
 * der naechste Abruf auf den neuen Stand, statt den alten zu nehmen.
 */
interface Zustand { fertig: Fertig | null; gebaut: number; laufend: Promise<Fertig | null> | null; aenderung: number; fertigBei: number }
const z: Zustand = ((globalThis as { __comphubTierlistStart?: Zustand }).__comphubTierlistStart ??= {
  fertig: null, gebaut: 0, laufend: null, aenderung: 0, fertigBei: -1,
});

async function entferntLesen(): Promise<string[]> {
  try {
    const liste = JSON.parse(await fs.readFile(ENTFERNT, 'utf8')) as Array<{ schluessel?: string }>;
    return Array.isArray(liste) ? liste.map((e) => String(e?.schluessel ?? '')).filter(Boolean) : [];
  } catch {
    return [];
  }
}

async function bauen(): Promise<Fertig | null> {
  const [solo, duo, trioStand, entfernt] = await Promise.all([
    // Dieselben Schluessel und Fristen wie app/api/tierlist-pool - beide teilen sich den Stand.
    ueberdauernd(`tierlist-pool-v4-solo`, SECHS_STUNDEN, 7 * 864e5, () => soloPool()).catch(() => null),
    ueberdauernd(`tierlist-pool-v4-duo`, SECHS_STUNDEN, 7 * 864e5, () => duoPool()).catch(() => null),
    tierlistTrios().catch(() => null),
    entferntLesen(),
  ]);
  // Ohne Pool und ohne Trios ist nichts Brauchbares da - dann lieber den alten Stand behalten.
  if (!solo && !duo && !trioStand) return null;
  const trios: StartTrio[] = (trioStand?.trios ?? []).map((t) => ({
    schluessel: t.schluessel,
    spieler: t.spieler.map((s) => ({ name: s.name, ...(s.land ? { land: s.land } : {}) })),
    ...(t.region ? { region: t.region } : {}),
    quelle: t.quelle,
    ...(t.status ? { status: t.status } : {}),
  }));
  const pool = (l: PoolEintrag[] | null) => (l ?? []).map((e) => ({
    spieler: e.spieler.map((s) => ({ name: s.name, ...(s.land ? { land: s.land } : {}) })),
    region: e.region,
  }));
  const soloListe = pool(solo);
  const duoListe = pool(duo);
  const namen = [...soloListe, ...duoListe, ...trios].flatMap((e) => e.spieler.map((s) => s.name));
  // Die Verzeichnisse dahinter erneuert lib/tierlistNamen selbst (zehn Minuten; nach einer Aenderung am Profil fragt die Seite mit frisch).
  const info = await namensInfo(namen).catch(() => ({} as Record<string, NamensInfo>));
  // Nur echte Fotos - die Silhouette waere fuer die Reihenfolge "mit Foto" falsch.
  for (const i of Object.values(info)) if (i.b && !istEchtesFoto(i.b)) delete i.b;
  const nachInfo = (n: string) => info[n];
  const namenVon = (e: { spieler: StartMitglied[] }) => e.spieler.map((s) => s.name);
  const inhalt = {
    solo: mitFotoZuerst(soloListe, namenVon, nachInfo),
    duo: mitFotoZuerst(duoListe, namenVon, nachInfo),
    trios: mitFotoZuerst(trios, namenVon, nachInfo),
    entfernt,
    info,
  };
  const stand = createHash('sha1').update(JSON.stringify(inhalt)).digest('base64url').slice(0, 16);
  const daten: TierlistStart = { stand, zeit: Date.now(), ...inhalt };
  return { daten, json: JSON.stringify({ ok: true, ...daten }), etag: `"tl-${stand}"` };
}

function neuBauen(): Promise<Fertig | null> {
  if (!z.laufend) {
    const bei = z.aenderung;
    z.laufend = bauen()
      .then((f) => { if (f) { z.fertig = f; z.gebaut = Date.now(); z.fertigBei = bei; } return f ?? z.fertig; })
      .catch(() => z.fertig)
      .finally(() => { z.laufend = null; });
  }
  return z.laufend;
}

/**
 * Der Startstand. frisch: nach einer Aenderung durch den Admin neu rechnen und darauf warten.
 * Sonst: ein gueltiger Stand kommt sofort (aelter als eine Minute: im Hintergrund erneuert).
 */
export async function tierlistStart(frisch = false): Promise<Fertig | null> {
  const gueltig = () => Boolean(z.fertig) && z.fertigBei === z.aenderung;
  if (!frisch && gueltig()) {
    if (Date.now() - z.gebaut > FRISCH_MS) void neuBauen();
    return z.fertig;
  }
  // Ein laufender Bau kennt eine eben gemachte Aenderung womoeglich noch nicht - abwarten, dann (wenn noetig) neu.
  for (let versuch = 0; versuch < 3; versuch++) {
    if (z.laufend) await z.laufend.catch(() => null);
    if (!frisch && gueltig()) return z.fertig;
    const f = await neuBauen();
    if (frisch || gueltig()) return f;
  }
  return z.fertig;
}

/** Fuer die Seite: der Stand, wenn er hoechstens ms auf sich warten laesst - sonst null (die Seite holt ihn dann selbst). */
export async function tierlistStartSofort(ms: number): Promise<TierlistStart | null> {
  const f = await Promise.race([
    tierlistStart().catch(() => null),
    new Promise<null>((r) => { setTimeout(() => r(null), ms); }),
  ]);
  return f?.daten ?? null;
}

/** Nach einer Aenderung (Trios, Entfernt-Liste, Namen): der naechste Abruf rechnet neu. */
export function tierlistStartVergessen() {
  z.aenderung++;
}
