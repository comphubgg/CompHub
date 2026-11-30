import { cookies } from 'next/headers';
import { liesJson, schreibJson } from '@/lib/ablage';
import { istAdminAnfrage } from '@/lib/adminPruefung';
import { istVip, kontoAus, nachId } from '@/lib/konten';
import { V2_RECHT } from '@/lib/rechte';
import { vipAus } from '@/lib/vipCookie';
import { rechteVon, zugangNach } from '@/lib/vipZugaenge';

/*
 * Wer V2 sehen darf (Betreiber 30.11.2026: "Main bleibt, wie es ist - wer das Recht hat, kann auf V2 wechseln").
 *
 * V2 ist der Hub (Zweig hub-vorschau), gebaut ins Web-Image nach /app/v2-dist und ausgeliefert von app/v2/[[...pfad]]/route.ts -
 * nur an angemeldete Konten mit dem Haken "V2 access" (lib/rechte V2_RECHT) und immer an den Admin. Dazu ein Schalter fuer alle
 * (Admin -> Accounts): nur Admin / Konten mit Haken (Vorgabe) / alle VIPs / jeder Angemeldete. Entschieden wird nur auf dem Server.
 */

export type V2Offen = 'admin' | 'recht' | 'vip' | 'alle';
export const V2_STUFEN: V2Offen[] = ['admin', 'recht', 'vip', 'alle'];
export interface V2Einstellung { offen: V2Offen; geaendert?: number }

const DATEI = 'v2/einstellung.json';
const VORGABE: V2Einstellung = { offen: 'recht' };

// Kurz im Speicher: jede Datei des Hubs (Skripte, Stile) fragt die Einstellung - nicht jedes Mal die Ablage.
let gemerkt: { t: number; wert: V2Einstellung } | null = null;

export async function v2Einstellung(): Promise<V2Einstellung> {
  if (gemerkt && Date.now() - gemerkt.t < 30_000) return gemerkt.wert;
  let wert = VORGABE;
  try {
    const roh = await liesJson<Partial<V2Einstellung>>(DATEI, VORGABE);
    wert = { ...VORGABE, ...roh, offen: V2_STUFEN.includes(roh.offen as V2Offen) ? roh.offen as V2Offen : VORGABE.offen };
  } catch { /* Ablage nicht erreichbar - die Vorgabe gilt */ }
  gemerkt = { t: Date.now(), wert };
  return wert;
}

export async function v2EinstellungSetzen(offen: V2Offen): Promise<V2Einstellung> {
  const wert: V2Einstellung = { offen, geaendert: Date.now() };
  await schreibJson(DATEI, wert);
  gemerkt = { t: Date.now(), wert };
  return wert;
}

/** 'ja' - darf; 'nein' - angemeldet, aber ohne Zugang; 'abgemeldet' - keine gueltige Anmeldung. */
export type V2Urteil = 'ja' | 'nein' | 'abgemeldet';

export async function v2Urteil(): Promise<V2Urteil> {
  try {
    if (await istAdminAnfrage()) return 'ja';
    const laden = await cookies();
    let angemeldet = false;
    let recht = false;
    let vip = false;

    const id = kontoAus(laden.get('streamer_dashboard_konto')?.value);
    if (id) {
      const k = await nachId(id);
      if (k && !k.gesperrt) {
        angemeldet = true;
        if ((k.rechte ?? []).includes(V2_RECHT)) recht = true;
        if (istVip(k) || k.rolle === 'manager' || k.rolle === 'pro') vip = true;
      }
    }
    const name = vipAus(laden.get('streamer_dashboard_auth')?.value);
    if (name) {
      const r = rechteVon(await zugangNach(name));
      if (r.gueltig) {
        angemeldet = true;
        if (r.rechte.includes(V2_RECHT)) recht = true;
        if (r.vip) vip = true;
      }
    }
    if (!angemeldet) return 'abgemeldet';

    const { offen } = await v2Einstellung();
    const darf = offen === 'alle' ? true
      : offen === 'vip' ? (recht || vip)
        : offen === 'recht' ? recht
          : false;
    return darf ? 'ja' : 'nein';
  } catch {
    // Ohne Pruefung kein Zugang.
    return 'nein';
  }
}
