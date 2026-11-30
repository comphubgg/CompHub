import { NextResponse } from 'next/server';
import { anschlussAus } from '@/lib/fehlversuche';
import { gebremst, liesAwards, liesTag, meineStimmen, naechsterTag, phaseVon, stimmeEintragen, stimmtAb, tagVon } from '@/lib/awards';
import { awardsSichtbar, waehler } from '@/lib/awardsZugang';

/*
 * Die Community-Abstimmung der Awards (lib/awards).
 *
 *   GET  -> { darf, grund, heute: { kategorie: nominierter }, tag, naechsterTag }   nur die EIGENEN Stimmen von heute - fremde Stimmen und Zahlen nie
 *   POST { kategorie, nominierter } -> { ok, naechsterTag } | { ok: false, error, heute? }
 *
 * Abstimmen darf nur ein angemeldetes, bestaetigtes CompHub-Konto (lib/awardsZugang waehler), nur waehrend der Abstimmung, nur fuer bestaetigte
 * Nominierte; je Kategorie eine Stimme je Berliner Tag (Betreiber, 30.11.2026), die Stimmen sammeln sich. Gebremst je Anschluss und Konto.
 * Vor dem Start (lib/awardsStart) gibt es diese Adresse nur fuer den Admin.
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NEIN = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' };
const nein = (error: string, status = 400, mehr: Record<string, unknown> = {}) => NextResponse.json({ ok: false, error, ...mehr }, { status, headers: NEIN });

/**
 * Nur die EIGENEN Stimmen von heute (lib/awardsZaehlung meineStimmen) - nie fremde Kennungen. Dazu die eines geloeschten frueheren Kontos derselben
 * Person (lib/awardsZugang frueher): die gelten heute als schon abgegeben.
 */
async function meineVonHeute(id: string, tag: string, frueher: string[] = []): Promise<Record<string, string>> {
  const t = await liesTag(tag);
  return Object.assign({}, ...frueher.map((f) => meineStimmen(t, f)), meineStimmen(t, id)) as Record<string, string>;
}

export async function GET() {
  if (!await awardsSichtbar()) return nein('Not found', 404);
  const w = await waehler();
  const tag = tagVon();
  const grundlage = { tag, naechsterTag: naechsterTag() };
  if (!w.ok) return NextResponse.json({ ok: true, darf: false, grund: w.grund, heute: {}, ...grundlage }, { headers: NEIN });
  try {
    return NextResponse.json({ ok: true, darf: true, grund: null, heute: await meineVonHeute(w.id, tag, w.frueher), ...grundlage }, { headers: NEIN });
  } catch {
    return nein('Votes are unavailable right now.', 424);
  }
}

export async function POST(request: Request) {
  if (!await awardsSichtbar()) return nein('Not found', 404);
  const w = await waehler();
  if (!w.ok) return nein(w.grund === 'abgemeldet' ? 'Sign in to vote.' : w.grund === 'unbestaetigt' ? 'Confirm your email address first.' : 'This account cannot vote.', 401);
  if (gebremst(anschlussAus(request), w.id)) return nein('Too many requests - please try again in a few minutes.');
  const roh = await request.text();
  if (roh.length > 2_000) return nein('Invalid request.');
  let k: { kategorie?: unknown; nominierter?: unknown };
  try { k = JSON.parse(roh); } catch { return nein('Invalid request.'); }
  try {
    const awards = await liesAwards();
    const kat = awards.kategorien.find((x) => x.id === k.kategorie);
    if (!kat || !stimmtAb(kat)) return nein('This category has no community vote.');
    if (!kat.nominierte.some((n) => n.id === k.nominierter && !n.entwurf)) return nein('Unknown nominee.');
    if (phaseVon(awards) !== 'abstimmung') return nein('Voting is not open.');
    const tag = tagVon();
    const r = await stimmeEintragen(tag, kat.id, w.id, k.nominierter as string, w.frueher);
    if (r === 'schon') {
      const heute = (await meineVonHeute(w.id, tag, w.frueher).catch(() => ({} as Record<string, string>)))[kat.id] ?? null;
      return nein('You already voted in this category today - you can vote again tomorrow.', 409, { heute, naechsterTag: naechsterTag() });
    }
    return NextResponse.json({ ok: true, naechsterTag: naechsterTag() }, { headers: NEIN });
  } catch {
    return nein('Your vote could not be saved - please try again.', 424);
  }
}
