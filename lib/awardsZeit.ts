/*
 * Berliner Zeit fuer die CompHub Awards (lib/awards) - ohne Abhaengigkeiten, damit auch der Editor im Browser sie nutzen kann.
 * Ein Abstimmtag ist ein Berliner Kalendertag (Betreiber, 30.11.2026: eine Stimme je Kategorie und Tag).
 */

export const ZONE = 'Europe/Berlin';

/** Der Berliner Kalendertag eines Zeitpunkts, "2026-12-01". */
export const tagVon = (t = Date.now()) => new Date(t).toLocaleDateString('sv-SE', { timeZone: ZONE });

/** Versatz Berlin gegen UTC in Minuten zu einem Zeitpunkt (60 im Winter, 120 im Sommer). */
function versatz(t: number): number {
  const teile = new Intl.DateTimeFormat('en-US', { timeZone: ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(t));
  const w = (typ: string) => Number(teile.find((p) => p.type === typ)?.value);
  const alsUtc = Date.UTC(w('year'), w('month') - 1, w('day'), w('hour'), w('minute'));
  return Math.round((alsUtc - Math.floor(t / 60_000) * 60_000) / 60_000);
}

/** Eine Berliner Ortszeit ("2026-12-01T00:00") als UTC-Zeitpunkt (ms). */
export function berlinZuUtc(lokal: string): number {
  const [d, z = '00:00'] = lokal.split('T');
  const [j, m, t] = d.split('-').map(Number);
  const [h, mi] = z.split(':').map(Number);
  const roh = Date.UTC(j, m - 1, t, h, mi);
  const schaetzung = roh - versatz(roh) * 60_000;
  return roh - versatz(schaetzung) * 60_000;
}

/** Ein UTC-Zeitpunkt als Berliner Ortszeit fuer ein datetime-local-Feld ("2026-12-01T00:00"). */
export function utcZuBerlin(iso: string | null): string {
  if (!iso || !Number.isFinite(Date.parse(iso))) return '';
  const t = Date.parse(iso);
  return new Date(t + versatz(t) * 60_000).toISOString().slice(0, 16);
}

/** Beginn des naechsten Berliner Tages (ISO) - ab dann darf man wieder abstimmen. */
export function naechsterTag(t = Date.now()): string {
  const [j, m, d] = tagVon(t).split('-').map(Number);
  const morgen = new Date(Date.UTC(j, m - 1, d + 1)).toISOString().slice(0, 10);
  return new Date(berlinZuUtc(`${morgen}T00:00`)).toISOString();
}

