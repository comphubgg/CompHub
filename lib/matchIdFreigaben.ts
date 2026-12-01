import { liesJson, aendereJson } from '@/lib/ablage';
import { lies as liesPr, LISTE as PR_LISTE } from '@/lib/powerRankings';

/*
 * Die Freigabeliste fuer das Bot-Konto "comphub." (Betreiber, 17.11.2026, EU LCQ Final: "bau das direkt mal ein").
 *
 * In kleinen Finals ist oft kein Freund unserer Konten in der Lobby - die Match-ID kommt dann erst aus Epics Bestenliste, nach dem ersten Tod
 * (heute 2,4 bis 13,5 min nach dem Bus). Ein Freund in der Lobby nennt sie schon auf der Startinsel. Deshalb: Streamer/Pros, die das wollen, schicken
 * dem Bot-Konto SELBST eine Freundschaftsanfrage; steht ihr Konto hier, nimmt der XMPP-Dienst sie an (lib/freundAnnahme.mjs). Der Bot schickt nie
 * eine Anfrage (#21).
 *
 * Abgelegt als matchid-freigaben.json ({ eintraege: [{ id, name, seit, von }], prioritaet?: [...] }). Bei jedem Aendern - und bei jedem Verbinden der
 * Seite mit dem Dienst (lib/epicFreundeStatus) - geht die Liste an den XMPP-Dienst (POST /freigaben).
 *
 * Vorrang-Ziele (Betreiber, 01.12.2026: "schick den Top 26, die sich heute fuers Finale qualifiziert haben, eine Freundschaftsanfrage"): "prioritaet"
 * - Konten, denen der Bot VOR den Power-Rankings-Zielen und schneller eine Anfrage schickt (Takt im Dienst, scripts/xmpp-dienst.mjs anfrageSchicken).
 * Der Admin fuellt sie im Match-ID-Finder: Qualifizierte eines Cup-Fensters (Rang <= Grenze, je Team alle Spieler) oder eingefuegte Epic-Ids.
 * Ihre eigenen Anfragen an den Bot werden ebenfalls angenommen.
 */

export interface Freigabe { id: string; name: string; seit: string; von: string }
interface Datei { eintraege: Freigabe[]; prioritaet?: Freigabe[] }

const DATEI = 'matchid-freigaben.json';
const HEX32 = /^[0-9a-f]{32}$/;
const DIENST = (process.env.XMPP_DIENST_URL || '').replace(/\/+$/, '');

export const epicIdNorm = (id: string) => String(id ?? '').replace(/-/g, '').trim().toLowerCase();

const sauber = (l?: Freigabe[]) => (l ?? []).filter((e) => HEX32.test(e?.id ?? ''));
async function datei(): Promise<Datei> {
  return liesJson<Datei>(DATEI, { eintraege: [] }).catch(() => ({ eintraege: [] } as Datei));
}

export async function freigaben(): Promise<Freigabe[]> {
  return sauber((await datei()).eintraege);
}

/** Die Vorrang-Ziele in ihrer Reihenfolge (zuerst angefragt). */
export async function vorrang(): Promise<Freigabe[]> {
  return sauber((await datei()).prioritaet);
}

/** Die Liste an den XMPP-Dienst geben. Ohne Dienst (lokal) oder wenn er nicht antwortet: false - beim naechsten Verbinden wird erneut gesendet. */
export async function freigabenSenden(stand?: Datei): Promise<boolean> {
  if (!DIENST) return false;
  try {
    const d = stand ?? await datei();
    const ids = sauber(d.eintraege).map((e) => e.id);
    const prioritaet = sauber(d.prioritaet).map((e) => e.id);
    // Ziele fuer die Anfragen des Bots (Betreiber, 26.11.2026: "mach Punkt 2"): die Top 150 der Power Rankings - der Dienst schickt ihnen langsam
    // eine Freundschaftsanfrage und nimmt ihre eigenen Anfragen an.
    const pr = await liesPr(PR_LISTE).catch(() => null);
    const ziele = (pr?.spieler ?? []).slice().sort((x, y) => x.rank - y.rank).slice(0, 150).map((x) => epicIdNorm(x.id)).filter((x) => HEX32.test(x));
    const r = await fetch(`${DIENST}/freigaben`, {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(5_000),
      headers: { 'Content-Type': 'application/json', ...(process.env.XMPP_DIENST_GEHEIM ? { Authorization: `Bearer ${process.env.XMPP_DIENST_GEHEIM}` } : {}) },
      body: JSON.stringify({ ids, ziele, prioritaet }),
    });
    return r.ok;
  } catch { return false; }
}

/** Ein Konto aufnehmen (oder seinen Namen erneuern). */
export async function freigabeDazu(id: string, name: string, von: string): Promise<{ liste: Freigabe[]; gesendet: boolean }> {
  const k = epicIdNorm(id);
  if (!HEX32.test(k)) throw new Error('Keine gueltige Epic-Konto-Id');
  const d = await aendereJson<Datei>(DATEI, { eintraege: [] }, (w) => {
    w.eintraege = (w.eintraege ?? []).filter((e) => e.id !== k);
    w.eintraege.push({ id: k, name: name.slice(0, 60) || k.slice(0, 8), seit: new Date().toISOString(), von: von.slice(0, 60) });
  });
  return { liste: d.eintraege, gesendet: await freigabenSenden(d) };
}

export async function freigabeWeg(id: string): Promise<{ liste: Freigabe[]; gesendet: boolean }> {
  const k = epicIdNorm(id);
  const d = await aendereJson<Datei>(DATEI, { eintraege: [] }, (w) => { w.eintraege = (w.eintraege ?? []).filter((e) => e.id !== k); });
  return { liste: d.eintraege, gesendet: await freigabenSenden(d) };
}

/** Vorrang-Ziele anhaengen (schon vorhandene behalten ihren Platz, nur der Name wird erneuert). Hoechstens 300. */
export async function vorrangDazu(neu: { id: string; name: string }[], von: string): Promise<{ liste: Freigabe[]; dazu: number; gesendet: boolean }> {
  let dazu = 0;
  const d = await aendereJson<Datei>(DATEI, { eintraege: [] }, (w) => {
    const l = sauber(w.prioritaet);
    for (const n of neu) {
      const id = epicIdNorm(n.id);
      if (!HEX32.test(id)) continue;
      const da = l.find((e) => e.id === id);
      if (da) { if (n.name) da.name = n.name.slice(0, 60); continue; }
      if (l.length >= 300) break;
      l.push({ id, name: (n.name || '').slice(0, 60) || id.slice(0, 8), seit: new Date().toISOString(), von: von.slice(0, 60) });
      dazu += 1;
    }
    w.prioritaet = l;
  });
  return { liste: sauber(d.prioritaet), dazu, gesendet: await freigabenSenden(d) };
}

/** Ein Vorrang-Ziel entfernen - oder alle (id "alle"). Schon gesendete Anfragen bleiben bei Epic offen. */
export async function vorrangWeg(id: string): Promise<{ liste: Freigabe[]; gesendet: boolean }> {
  const k = id === 'alle' ? 'alle' : epicIdNorm(id);
  const d = await aendereJson<Datei>(DATEI, { eintraege: [] }, (w) => { w.prioritaet = k === 'alle' ? [] : sauber(w.prioritaet).filter((e) => e.id !== k); });
  return { liste: sauber(d.prioritaet), gesendet: await freigabenSenden(d) };
}
