import { cookies } from 'next/headers';
import { istAdminAnfrage } from '@/lib/adminPruefung';
import { kontoAus, nachId } from '@/lib/konten';
import { awardsOeffentlich } from '@/lib/awardsStart';

/** Darf diese Anfrage die Awards-Seiten sehen? Ab dem Start (lib/awardsStart) jeder, vorher nur der Admin. */
export async function awardsSichtbar(): Promise<boolean> {
  return awardsOeffentlich() || istAdminAnfrage();
}

/*
 * Wer abstimmt (Betreiber, 30.11.2026: "nur angemeldete, registrierte Nutzer zaehlen"): ein angemeldetes CompHub-Konto, nicht gesperrt, mit
 * bestaetigter E-Mail-Adresse oder einem verknuepften Dienst (Discord, Twitch, Google) oder einem bei Epic bestaetigten Konto - ein frisch
 * erfundenes, nie bestaetigtes Konto zaehlt nicht.
 *
 * Gezaehlt wird je Epic-Konto, wenn das Konto bei Epic bestaetigt ist (zwei CompHub-Konten mit derselben Epic-Id sind zusammen ein Waehler),
 * sonst je CompHub-Konto. Die Kennung bleibt im privaten Archiv (lib/awards), sie geht nie an den Browser.
 */
export type Waehler = { ok: true; id: string } | { ok: false; grund: 'abgemeldet' | 'unbestaetigt' | 'gesperrt' };

export async function waehler(): Promise<Waehler> {
  const laden = await cookies();
  const kid = kontoAus(laden.get('streamer_dashboard_konto')?.value);
  const konto = kid ? await nachId(kid) : null;
  if (!konto) return { ok: false, grund: 'abgemeldet' };
  if (konto.gesperrt) return { ok: false, grund: 'gesperrt' };
  const epic = konto.epicVerifiziert && konto.epicId ? konto.epicId.replace(/-/g, '').toLowerCase() : '';
  if (/^[0-9a-f]{32}$/.test(epic)) return { ok: true, id: `e:${epic}` };
  const dienst = Object.values(konto.dienste ?? {}).some(Boolean);
  if (!konto.bestaetigt && !dienst) return { ok: false, grund: 'unbestaetigt' };
  return { ok: true, id: `k:${konto.id}` };
}
