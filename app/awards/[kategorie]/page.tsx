import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { auszaehlen, enthuellt, liesAlleStimmen, naechsterSchritt, phaseVon, siegerVon, stimmtAb } from '@/lib/awards';
import Countdown from '../Countdown';
import { PHASE_TEXT, tagUndZeit, zeitraum } from '../anzeige';
import { awardsFuerAnfrage } from '../fotos';
import Abstimmung from './Abstimmung';

/*
 * /awards/<kategorie> - die Nominierten einer Kategorie als Karten (Foto, Flagge, Team, Zahlenzeile; Play of the Year mit Video) und die
 * Abstimmung (je Kategorie eine Stimme je Tag). Zahlen und Sieger erst mit der Enthuellung dieser Kategorie. Jede Karte fuehrt zur Detailseite.
 */

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ kategorie: string }> }): Promise<Metadata> {
  const { kategorie } = await params;
  const { a } = await awardsFuerAnfrage();
  const k = a.kategorien.find((x) => x.id === kategorie);
  if (!k) return {};
  const offen = enthuellt(a, k);
  const bild = `/api/awards/bild?kategorie=${encodeURIComponent(k.id)}&art=${offen ? 'sieger' : 'nominiert'}`;
  const titel = `${k.name} · CompHub Awards 2026`;
  return {
    title: titel,
    description: k.beschreibung,
    openGraph: { title: titel, description: k.beschreibung, images: [{ url: bild, width: 1920, height: 1080 }] },
    twitter: { card: 'summary_large_image', title: titel, description: k.beschreibung, images: [bild] },
  };
}

export default async function AwardsKategorie({ params }: { params: Promise<{ kategorie: string }> }) {
  const { kategorie } = await params;
  const { a, admin, roh } = await awardsFuerAnfrage();
  const k = a.kategorien.find((x) => x.id === kategorie);
  if (!k) notFound();
  const phase = phaseVon(a);
  const naechst = naechsterSchritt(a);
  const offen = enthuellt(a, k);
  let zahlen: Record<string, number> | null = null;
  if (offen && stimmtAb(k)) {
    try { zahlen = auszaehlen(await liesAlleStimmen(roh)).gesamt[k.id] ?? {}; } catch { zahlen = null; }
  }
  const index = a.kategorien.findIndex((x) => x.id === k.id);
  const vor = a.kategorien[index - 1];
  const nach = a.kategorien[index + 1];

  return (
    <main className="mx-auto max-w-6xl px-4 pb-24 pt-10 sm:px-6 sm:pt-14">
      <Link href="/awards" className="text-sm font-semibold text-sky-400 hover:text-sky-300">← CompHub Awards 2026</Link>
      <header className="mt-6 flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="aw-kicker text-sm">Category · Community vote</p>
          <h1 className="aw-anton mt-3 text-5xl leading-[0.95] sm:text-7xl">{k.name.toUpperCase()}</h1>
          <p className="mt-4 max-w-2xl text-base text-slate-300 sm:text-lg">{k.beschreibung}</p>
          <p className="mt-4 text-sm text-slate-400">
            Vote {zeitraum(a.phasen.abstimmung.start, a.phasen.abstimmung.ende)} · one vote per day · winner revealed {tagUndZeit(k.enthuellung)}
            <span className="ml-2 inline-block whitespace-nowrap rounded-full border border-sky-400/40 px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.14em] text-sky-300">{offen ? 'Revealed' : PHASE_TEXT[phase]}</span>
          </p>
          {admin && k.notiz && <p className="mt-3 max-w-2xl rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">Admin note: {k.notiz}</p>}
        </div>
        {naechst ? <Countdown ziel={naechst.ziel} was={naechst.was} /> : null}
      </header>

      <Abstimmung
        kategorie={k.id}
        nominierte={k.nominierte}
        abstimmbar={stimmtAb(k)}
        offen={phase === 'abstimmung'}
        sieger={offen ? siegerVon(k, zahlen) : null}
        zahlen={zahlen}
      />

      {admin && (
        <p className="mt-8 text-xs text-slate-500">
          Admin: share graphics -{' '}
          <a className="text-sky-400 hover:text-sky-300" href={`/api/awards/bild?kategorie=${k.id}&art=nominiert&download=1`}>Nominees (vote now)</a>{' · '}
          <a className="text-sky-400 hover:text-sky-300" href={`/api/awards/bild?kategorie=${k.id}&art=sieger&download=1`}>Winner</a>
        </p>
      )}

      <nav className="mt-16 flex flex-wrap justify-between gap-3 text-sm font-semibold">
        {vor ? <Link href={`/awards/${vor.id}`} className="aw-box aw-box-link px-4 py-3 text-slate-200">← {vor.name}</Link> : <span />}
        {nach ? <Link href={`/awards/${nach.id}`} className="aw-box aw-box-link px-4 py-3 text-slate-200">{nach.name} →</Link> : <span />}
      </nav>
    </main>
  );
}
