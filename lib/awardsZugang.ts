import { cookies } from 'next/headers';
import { istAdminAnfrage } from '@/lib/adminPruefung';
import { graeberMitNachfolger, kennungVonKonto, kontoAus, liesGraeber, nachId, vorgaengerAus } from '@/lib/konten';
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
 *
 * "frueher" (Betreiber, 30.11.2026): die Kennungen geloeschter Konten derselben Person (lib/konten Grabsteine - dieselbe bestaetigte Adresse oder
 * derselbe Zugang). Wer sein Konto loescht und sich neu anmeldet, hat an diesem Tag in diesen Kategorien schon abgestimmt.
 */
export type Waehler = { ok: true; id: string; frueher: string[] } | { ok: false; grund: 'abgemeldet' | 'unbestaetigt' | 'gesperrt' };

export async function waehler(): Promise<Waehler> {
  const laden = await cookies();
  const kid = kontoAus(laden.get('streamer_dashboard_konto')?.value);
  const konto = kid ? await nachId(kid) : null;
  if (!konto) return { ok: false, grund: 'abgemeldet' };
  if (konto.gesperrt) return { ok: false, grund: 'gesperrt' };
  const id = kennungVonKonto(konto);
  const dienst = Object.values(konto.dienste ?? {}).some(Boolean);
  if (!id.startsWith('e:') && !konto.bestaetigt && !dienst) return { ok: false, grund: 'unbestaetigt' };
  const frueher = vorgaengerAus(konto, await liesGraeber());
  return { ok: true, id, frueher };
}

/**
 * Fuers Zaehlen: Kennung eines geloeschten Kontos -> Kennung des heutigen Kontos derselben Person. Hat dieselbe Person am selben Tag in derselben
 * Kategorie vor und nach dem Neuanlegen abgestimmt, zaehlt nur die erste Stimme (lib/awardsZaehlung auszaehlen).
 */
export async function gleicheWaehler(): Promise<Map<string, string>> {
  const m = new Map<string, string>();
  for (const g of await graeberMitNachfolger().catch(() => [])) {
    if (!g.nachfolger) continue;
    const jetzt = kennungVonKonto(g.nachfolger);
    for (const alt of [`k:${g.id}`, ...(g.kennung ? [g.kennung] : [])]) if (alt !== jetzt) m.set(alt, jetzt);
  }
  return m;
}
