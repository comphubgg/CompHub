import { aendereJson, liesJson } from '@/lib/ablage';
import { sperrEintrag, hostKennung } from '@/lib/sperrliste.mjs';

/*
 * Ablage der Sperrlisten (lib/sperrliste.mjs): je Veranstalter eine Datei sperrlisten/<host>.json im privaten Daten-Archiv (lib/ablage) -
 * host 'comphub' (CompHub Cup) oder 'creator-<slug>'. Nie oeffentlich; nur Admin bzw. der Creator selbst sieht und aendert seine Liste.
 */

export interface SperrEintrag { epicId: string; name: string; grund: string; zeit: number; von: string }
export type Sperrliste = Record<string, SperrEintrag>;

const datei = (host: string) => `sperrlisten/${host}.json`;

export async function sperrlisteLesen(host: string): Promise<Sperrliste> {
  const h = hostKennung(host);
  if (!h) return {};
  return (await liesJson<Sperrliste>(datei(h), {})) ?? {};
}

export async function sperrlisteSetzen(host: string, roh: { epicId?: unknown; name?: unknown; grund?: unknown }, von: string): Promise<{ ok: boolean; text: string }> {
  const h = hostKennung(host);
  if (!h) return { ok: false, text: 'Unknown organizer.' };
  const r = sperrEintrag(roh, von) as { eintrag?: SperrEintrag; fehler?: string };
  if (!r.eintrag) return { ok: false, text: r.fehler ?? 'Invalid entry.' };
  const e = r.eintrag;
  await aendereJson<Sperrliste>(datei(h), {}, (l) => ({ ...(l ?? {}), [e.epicId]: e }), 1);
  return { ok: true, text: `Banned ${e.name || e.epicId} for this organizer.` };
}

export async function sperrlisteEntfernen(host: string, epicId: string): Promise<{ ok: boolean; text: string }> {
  const h = hostKennung(host);
  if (!h) return { ok: false, text: 'Unknown organizer.' };
  const id = String(epicId).replace(/-/g, '').toLowerCase();
  await aendereJson<Sperrliste>(datei(h), {}, (l) => { const n = { ...(l ?? {}) }; delete n[id]; return n; }, 1);
  return { ok: true, text: 'Unbanned.' };
}
