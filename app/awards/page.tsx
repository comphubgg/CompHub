import Link from 'next/link';
import { auszaehlen, enthuellt, liesAlleStimmen, naechsterSchritt, phaseVon, siegerVon, type Awards, type Kategorie, type Phase } from '@/lib/awards';
import Countdown from './Countdown';
import { PHASE_TEXT, nurTag, tagUndZeit, zeitraum } from './anzeige';
import { awardsFuerAnfrage } from './fotos';

/*
 * /awards - die Uebersicht der CompHub Awards 2026 (lib/awards): Phase, Countdown, Ablauf (Abstimmung 1.-20.12., je Tag eine Enthuellung ab 21.12.),
 * die Kategorien mit ihrem Enthuellungstag und - sobald enthuellt - dem Sieger. Der Admin sieht Entwuerfe mit, alle anderen nur Bestaetigtes.
 */

export const dynamic = 'force-dynamic';

function letzteEnthuellung(a: Awards): string | null {
  const z = a.kategorien.map((k) => k.enthuellung).filter((x): x is string => !!x).sort();
  return z[z.length - 1] ?? a.phasen.ergebnis.datum;
}

function Schritte({ a, phase }: { a: Awards; phase: Phase }) {
  const ersteEnth = a.kategorien.map((k) => k.enthuellung).filter((x): x is string => !!x).sort()[0] ?? null;
  const reihe: Array<{ titel: string; wann: string; text: string; aktiv: boolean; vorbei: boolean }> = [
    { titel: 'Community vote', wann: zeitraum(a.phasen.abstimmung.start, a.phasen.abstimmung.ende), text: 'Signed-in users vote once per category - every day.', aktiv: phase === 'abstimmung', vorbei: ['auswertung', 'ergebnis'].includes(phase) },
    { titel: 'Daily reveals', wann: ersteEnth ? `${nurTag(ersteEnth)} – ${nurTag(letzteEnthuellung(a))}` : 'TBA', text: 'One award revealed every evening.', aktiv: phase === 'auswertung', vorbei: phase === 'ergebnis' },
    { titel: 'Player of the Year', wann: tagUndZeit(letzteEnthuellung(a)), text: 'The final award closes the year.', aktiv: false, vorbei: phase === 'ergebnis' },
  ];
  return (
    <ol className="grid gap-3 sm:grid-cols-3">
      {reihe.map((s, i) => (
        <li key={s.titel} className={`aw-box px-5 py-4 ${s.aktiv ? 'border-sky-400/80 shadow-[0_0_30px_rgba(14,165,233,.25)]' : ''}`}>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-slate-400">
            <span className={`grid h-6 w-6 place-items-center rounded-full text-[11px] ${s.aktiv ? 'bg-sky-400 text-slate-950' : s.vorbei ? 'bg-sky-900 text-sky-300' : 'bg-slate-800 text-slate-300'}`}>{s.vorbei ? '✓' : i + 1}</span>
            {s.aktiv ? <span className="text-sky-300">Now</span> : s.vorbei ? 'Done' : 'Upcoming'}
          </div>
          <div className="aw-anton mt-2 text-2xl">{s.titel.toUpperCase()}</div>
          <div className="mt-1 text-sm font-semibold text-slate-300">{s.wann}</div>
          <div className="mt-1 text-xs text-slate-500">{s.text}</div>
        </li>
      ))}
    </ol>
  );
}

function Karte({ k, offen, siegerId, admin }: { k: Kategorie; offen: boolean; siegerId: string | null; admin: boolean }) {
  const sieger = offen && siegerId ? k.nominierte.find((n) => n.id === siegerId) : undefined;
  const gesichter = k.nominierte.flatMap((n) => (n.mitglieder.length ? n.mitglieder.map((m) => ({ id: `${n.id}-${m.name}`, bild: m.bild })) : [{ id: n.id, bild: n.bild ?? null }]))
    .filter((n) => n.bild).slice(0, 6);
  const entwuerfe = k.nominierte.filter((n) => n.entwurf).length;
  return (
    <Link href={`/awards/${k.id}`} className={`aw-box aw-box-link group flex flex-col p-5 ${sieger ? 'aw-gold-box' : ''}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="rounded-full border border-sky-400/50 bg-sky-400/10 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.14em] text-sky-300">
          {sieger ? 'Revealed' : k.enthuellung ? `Reveal ${nurTag(k.enthuellung)}` : 'Community vote'}
        </span>
        <span className="text-xs font-semibold text-slate-500">
          {k.nominierte.length ? `${k.nominierte.length} nominee${k.nominierte.length === 1 ? '' : 's'}` : 'Nominees TBA'}
          {admin && entwuerfe > 0 && <span className="ml-1 text-amber-300">({entwuerfe} draft)</span>}
        </span>
      </div>
      <h3 className="aw-anton mt-4 text-3xl leading-none">{k.name.toUpperCase()}</h3>
      <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-400">{k.beschreibung}</p>
      {admin && k.vorschlag && <p className="mt-2 text-xs font-semibold text-amber-300">Proposed extra category</p>}
      {sieger ? (
        <p className="mt-4 text-sm font-bold"><span className="aw-gold">★ Winner:</span> {sieger.name}</p>
      ) : gesichter.length > 0 ? (
        <div className="mt-4 flex -space-x-3">
          {gesichter.map((n) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={n.id} src={n.bild as string} alt="" className="h-10 w-10 rounded-full border-2 border-slate-900 bg-slate-800 object-cover object-top" />
          ))}
        </div>
      ) : null}
      <span className="mt-4 text-sm font-semibold text-sky-400 group-hover:text-sky-300">{sieger ? 'See the result →' : 'View nominees & vote →'}</span>
    </Link>
  );
}

export default async function AwardsUebersicht() {
  const { a, admin, roh } = await awardsFuerAnfrage();
  const phase = phaseVon(a);
  const naechst = naechsterSchritt(a);
  const irgendwasEnthuellt = a.kategorien.some((k) => enthuellt(a, k));
  let gesamt: Record<string, Record<string, number>> = {};
  if (irgendwasEnthuellt) {
    try { gesamt = auszaehlen(await liesAlleStimmen(roh)).gesamt; } catch { gesamt = {}; }
  }
  return (
    <main className="mx-auto max-w-6xl px-4 pb-24 pt-12 sm:px-6 sm:pt-16">
      <header className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="aw-kicker text-sm sm:text-base">Competitive Fortnite · Season 2026</p>
          <h1 className="aw-anton mt-3 text-6xl leading-[0.95] sm:text-8xl">COMPHUB<br />AWARDS <span className="text-sky-400">2026</span></h1>
          <p className="mt-5 max-w-xl text-base text-slate-300 sm:text-lg">
            The year in competitive Fortnite, honoured. Every award is a <b className="text-sky-400">fan vote</b>: sign in and vote once per category - <b className="text-slate-100">every day</b> until {nurTag(a.phasen.abstimmung.ende ? new Date(Date.parse(a.phasen.abstimmung.ende) - 1).toISOString() : null)}.
          </p>
          <span className="mt-6 inline-flex items-center gap-2 rounded-full border border-sky-400/40 bg-sky-400/10 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.18em] text-sky-300">
            <span className="h-2 w-2 animate-pulse rounded-full bg-sky-400" />{PHASE_TEXT[phase]}
          </span>
        </div>
        {naechst ? <Countdown ziel={naechst.ziel} was={naechst.was} /> : null}
      </header>

      <section className="mt-12"><Schritte a={a} phase={phase} /></section>

      <section className="mt-16">
        <h2 className="aw-kicker text-sm">Categories</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {a.kategorien.map((k) => {
            const offen = enthuellt(a, k);
            return <Karte key={k.id} k={k} offen={offen} siegerId={offen ? siegerVon(k, gesamt[k.id]) : null} admin={admin} />;
          })}
        </div>
      </section>

      <section className="mt-16 grid gap-4 sm:grid-cols-3">
        {[
          ['Who can vote', 'Every registered CompHub account with a confirmed email address (or Discord, Twitch, Google or Epic linked).'],
          ['How often', 'One vote per category per day. Your votes add up - come back tomorrow and vote again.'],
          ['Results', 'Vote counts stay hidden. Each award is revealed on its own day, from 21 December.'],
        ].map(([t, x]) => (
          <div key={t} className="aw-box px-5 py-4">
            <p className="aw-kicker text-xs">{t}</p>
            <p className="mt-2 text-sm text-slate-300">{x}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
