import { GET as profileAbruf } from '@/app/api/spieler-profile/route';
import { GET as laenderAbruf } from '@/app/api/spieler-laender/route';
import { GET as namenAbruf } from '@/app/api/spieler-namen/route';
import { bilder } from '@/lib/epicCups';
import { fotoStand } from '@/lib/aktuelleFotos';
import { kernname, namensSchluessel, ohneZierrat } from '@/lib/homoglyph';
import { findeSpielerbild, type Fotos } from '@/lib/spielerbildFinden';

/*
 * Was die Tierlist zu einem Namen wissen muss - nur fuer die Namen, die sie wirklich zeigt (30.11.2026).
 *
 * Vorher lud die Seite dafuer vier ganze Verzeichnisse in den Browser: das Land je Namen (/api/spieler-laender?namen=1, 10 MB,
 * 5 MB komprimiert), die Konten je Namen (/api/spieler-namen?nachName=1, 620 KB, zweimal), alle Profile
 * (/api/spieler-profile?anzeigenamen=1, 250 KB) und die Power-Ranking-Plaetze (146 KB). Gemessen bei 10 Mbit/s und
 * vierfach gedrosseltem Rechner: 10 s, bis das Land-Verzeichnis da war, danach sekundenlang blockiert, weil jede Kachel
 * fuer jede Flagge alle Profile durchsuchte. Ein wiederholter Besuch stand 7,5 s leer.
 *
 * Hier geschieht dieselbe Aufloesung auf dem Server, mit denselben Regeln wie vorher in der Seite (app/tierlist/page.tsx:
 * landVon, anzeigeVon, dazu das Konto fuer das Zusammenlegen von Dubletten), und heraus geht nur das Ergebnis je Namen:
 *
 *   l  Land (klein, wie die Kachel es braucht)
 *   a  gepflegter Anzeigename
 *   k  Konto-Id (fuer utils/dubletten)
 *   b  das Foto, das die Kachel zeigen wuerde (dieselbe Suche wie /api/spielerbild) - fuer die Reihenfolge "mit Foto zuerst"
 *
 * Die Verzeichnisse liegen zehn Minuten im Speicher; danach wird im Hintergrund erneuert und solange der alte Stand
 * ausgeliefert. Nach einer Aenderung durch den Admin fragt die Seite mit frisch=1.
 */

export interface NamensInfo { l?: string; a?: string; k?: string; b?: string }

interface Profil { land?: string; name?: string; namen?: string[]; anzeige?: string }
interface Tabellen {
  profile: Record<string, Profil>;
  /** Vereinfachter Name -> Land aus dem ersten Profil mit Land, das ihn fuehrt (wie die Schleife in landVon). */
  profilLand: Map<string, string>;
  /** Vereinfachter Name -> Anzeigename aus dem ersten Profil mit Anzeigename (wie die Schleife in anzeigeVon). */
  profilAnzeige: Map<string, string>;
  laenderNachName: Record<string, string>;
  kontoNachName: Record<string, string>;
  fotos: Fotos | null;
  stand: Awaited<ReturnType<typeof fotoStand>> | undefined;
}

const FRIST_MS = 10 * 60_000;
/*
 * Der Stand liegt an globalThis (30.11.2026): Next buendelt jede Route und die Seite /tierlist getrennt, und jede haette sonst ihre
 * eigenen Verzeichnisse gebaut (je Bau das 10-MB-Landverzeichnis) - siehe lib/tierlistStart.
 */
const st = ((globalThis as { __comphubTierlistNamen?: { tabellen: Tabellen | null; gebaut: number; laufend: Promise<Tabellen> | null } })
  .__comphubTierlistNamen ??= { tabellen: null, gebaut: 0, laufend: null });

/** Dieselbe Vereinfachung wie vorher in der Seite (klein, nur Buchstaben und Ziffern). */
const einfach = (n: unknown) => String(n ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

const AUSKUNFT = 'https://www.thecomphub.com';
async function json<T>(antwort: Promise<Response>, leer: T): Promise<T> {
  try { const r = await antwort; return r.ok ? await r.json() as T : leer; } catch { return leer; }
}

async function bauen(): Promise<Tabellen> {
  const [p, l, n, fotos, stand] = await Promise.all([
    json<{ profile?: Record<string, Profil> }>(profileAbruf(new Request(`${AUSKUNFT}/api/spieler-profile?anzeigenamen=1`)), {}),
    json<{ nachName?: Record<string, string> }>(laenderAbruf(new Request(`${AUSKUNFT}/api/spieler-laender?namen=1`)), {}),
    json<{ nachName?: Record<string, string> }>(namenAbruf(new Request(`${AUSKUNFT}/api/spieler-namen?nachName=1`)), {}),
    bilder().catch(() => null),
    fotoStand().catch(() => undefined),
  ]);
  const profile = p.profile ?? {};
  const profilLand = new Map<string, string>();
  const profilAnzeige = new Map<string, string>();
  for (const pr of Object.values(profile)) {
    const kandidaten = [...(pr?.namen ?? []), pr?.name ?? '', pr?.anzeige ?? ''].map(einfach).filter(Boolean);
    for (const k of kandidaten) {
      if (pr.land && !profilLand.has(k)) profilLand.set(k, pr.land.toLowerCase());
      if (pr.anzeige && !profilAnzeige.has(k)) profilAnzeige.set(k, pr.anzeige);
    }
  }
  return {
    profile, profilLand, profilAnzeige,
    laenderNachName: l.nachName ?? {}, kontoNachName: n.nachName ?? {},
    fotos, stand,
  };
}

async function holeTabellen(frisch = false): Promise<Tabellen> {
  const alt = Date.now() - st.gebaut > FRIST_MS;
  if (st.tabellen && !frisch && !alt) return st.tabellen;
  if (!st.laufend) {
    st.laufend = bauen().then((t) => { st.tabellen = t; st.gebaut = Date.now(); return t; }).finally(() => { st.laufend = null; });
  }
  // Veraltet, aber vorhanden: sofort den alten Stand, erneuert wird im Hintergrund.
  if (st.tabellen && !frisch) return st.tabellen;
  return st.laufend;
}

function eins(t: Tabellen, name: string): NamensInfo {
  const raus: NamensInfo = {};
  const k = einfach(name);
  if (!k) return raus;
  const land = t.profilLand.get(k) ?? t.laenderNachName[k]?.toLowerCase();
  if (land) raus.l = land;
  const konto = t.kontoNachName[namensSchluessel(name)];
  if (konto) raus.k = konto;
  const anzeige = t.profilAnzeige.get(k) ?? (konto ? t.profile[konto]?.anzeige : undefined);
  if (anzeige) raus.a = anzeige;
  if (t.fotos) {
    // Wie die Kachel: erst der angezeigte Name (gepflegt, sonst ohne Orgtag und Zierrat), dann der rohe.
    const gezeigt = anzeige || ohneZierrat(kernname(name)).trim() || name;
    const bild = findeSpielerbild(t.fotos, gezeigt, t.stand) ?? (gezeigt !== name ? findeSpielerbild(t.fotos, name, t.stand) : null);
    if (bild) raus.b = bild;
  }
  return raus;
}

/** Die Auskunft fuer diese Namen (hoechstens 4000). */
export async function namensInfo(namen: Iterable<string>, frisch = false): Promise<Record<string, NamensInfo>> {
  const t = await holeTabellen(frisch);
  const raus: Record<string, NamensInfo> = {};
  let n = 0;
  for (const roh of namen) {
    const name = String(roh ?? '').trim();
    if (!name || raus[name] || ++n > 4000) continue;
    raus[name] = eins(t, name);
  }
  return raus;
}

/** Dasselbe mit Zeitlimit - fuer Antworten, die auch ohne die Auskunft brauchbar sind (Pool, Trios). */
export async function namensInfoHoechstens(namen: Iterable<string>, ms: number): Promise<Record<string, NamensInfo> | undefined> {
  return Promise.race([
    namensInfo(namen).catch(() => undefined),
    new Promise<undefined>((r) => { setTimeout(() => r(undefined), ms); }),
  ]);
}
