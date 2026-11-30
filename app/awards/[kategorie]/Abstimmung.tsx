'use client';

import Link from 'next/link';
import { useState } from 'react';
import { flaggenPfad } from '@/components/TeamFlagge';
import type { Nominierter } from '@/lib/awards';
import { StimmHinweis, useStimme } from '../stimmen';
import TeamZeile from '../TeamZeile';

/*
 * Die Nominierten einer Kategorie als Karten - und die Community-Abstimmung (app/api/awards/stimme).
 *
 * Abstimmen nur mit angemeldetem CompHub-Konto; je Kategorie eine Stimme je Berliner Tag, die Stimmen sammeln sich (Betreiber, 30.11.2026). Ein
 * zweiter Klick bestaetigt. Wie andere gestimmt haben, sieht niemand vor der Enthuellung: die Schnittstelle nennt nur die eigene Stimme von heute,
 * Zahlen kommen erst mit dem Ergebnis (zahlen). Jede Karte fuehrt auf die Detailseite (/awards/<kategorie>/<nominierter>).
 */

interface Props {
  kategorie: string;
  nominierte: Nominierter[];
  abstimmbar: boolean;
  offen: boolean;
  sieger: string | null;
  zahlen: Record<string, number> | null;
}

/** Ein Foto oder - ohne Foto - eine schlichte Namenskarte (keine Buchstaben-Avatare). */
export function Foto({ bild, name, klein = false }: { bild: string | null | undefined; name: string; klein?: boolean }) {
  if (bild) {
    // FotoFokus (app/components) setzt object-position fuer Spielerfotos schon vor dem Hydrieren - deshalb suppressHydrationWarning.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={bild} alt={name} suppressHydrationWarning className="absolute inset-0 h-full w-full object-cover object-top" />;
  }
  return (
    <span aria-hidden className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(circle_at_30%_20%,rgba(56,189,248,.28),transparent_60%),linear-gradient(160deg,#0b1a33,#050b16)] px-3">
      <span className={`aw-anton break-words text-center leading-none text-sky-100/90 ${klein ? 'text-2xl' : 'text-4xl sm:text-5xl'}`}>{name.toUpperCase()}</span>
    </span>
  );
}

export function Bildflaeche({ n }: { n: Nominierter }) {
  if (n.art === 'duo' && n.mitglieder.length >= 2) {
    return (
      <span className="absolute inset-0 grid grid-cols-2">
        {n.mitglieder.slice(0, 2).map((m) => (
          <span key={m.name} className="relative overflow-hidden border-r border-[#060d1a] last:border-r-0"><Foto bild={m.bild} name={m.name} klein /></span>
        ))}
      </span>
    );
  }
  return <Foto bild={n.bild} name={n.name} />;
}

export default function Abstimmung({ kategorie, nominierte, abstimmbar, offen, sieger, zahlen }: Props) {
  const { stand, sendet, meldung, abstimmen } = useStimme(kategorie, abstimmbar && offen);
  const [wahl, setWahl] = useState<string | null>(null);

  const gesamt = zahlen ? Object.values(zahlen).reduce((a, b) => a + b, 0) : 0;
  const heute = !stand.laedt ? stand.heute : null;
  const darf = abstimmbar && offen && !stand.laedt && stand.darf && !heute;
  const clips = nominierte.length > 0 && nominierte.every((n) => n.art === 'clip');
  const nameVon = (id: string) => nominierte.find((n) => n.id === id)?.name ?? 'your pick';

  const klick = async (n: Nominierter) => {
    if (wahl !== n.id) { setWahl(n.id); return; }
    await abstimmen(n.id);
    setWahl(null);
  };

  return (
    <section className="mt-12">
      <StimmHinweis stand={stand} kategorie={kategorie} name={nameVon} offen={abstimmbar && offen} zurueck={`/awards/${kategorie}`} />
      {meldung && <p className="mb-6 rounded-xl border border-rose-400/40 bg-rose-400/10 px-4 py-3 text-sm font-semibold text-rose-200">{meldung}</p>}

      {nominierte.length === 0 ? (
        <div className="aw-box px-6 py-16 text-center">
          <p className="aw-anton text-3xl text-slate-200">NOMINEES TBA</p>
          <p className="mt-2 text-sm text-slate-400">The shortlist is still being put together.</p>
        </div>
      ) : (
        <div className={`grid gap-4 ${clips ? 'md:grid-cols-2' : 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4'}`}>
          {nominierte.map((n) => {
            const gewaehlt = heute === n.id;
            const gewinner = sieger === n.id;
            const anteil = zahlen && gesamt ? Math.round(((zahlen[n.id] ?? 0) / gesamt) * 1000) / 10 : null;
            const clip = n.art === 'clip' ? n.clips[0] : undefined;
            const detail = `/awards/${kategorie}/${n.id}`;
            return (
              <article key={n.id} className={`aw-box relative flex flex-col overflow-hidden ${n.entwurf ? 'aw-entwurf' : ''} ${gewinner ? 'border-amber-300/80 shadow-[0_0_40px_rgba(252,211,77,.25)]' : gewaehlt ? 'border-sky-400/80 shadow-[0_0_34px_rgba(14,165,233,.3)]' : ''}`}>
                {clip ? (
                  <div className="relative aspect-video w-full bg-black">
                    <video src={clip.url} poster={clip.poster ?? undefined} controls preload="none" playsInline className="absolute inset-0 h-full w-full" />
                  </div>
                ) : (
                  <Link href={detail} className="relative block aspect-[4/5] w-full overflow-hidden bg-slate-900">
                    <Bildflaeche n={n} />
                    <span aria-hidden className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-[#060d1a] via-[#060d1a]/70 to-transparent" />
                    <div className="absolute inset-x-0 bottom-0 p-3 sm:p-4">
                      <div className="flex items-center gap-2">
                        {n.land && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={flaggenPfad(n.land)} alt={n.land} className="h-[18px] w-[26px] shrink-0 rounded-[3px] object-cover" />
                        )}
                        <h3 className="aw-anton truncate text-2xl leading-none sm:text-3xl">{n.name.toUpperCase()}</h3>
                      </div>
                      {(n.team || n.teamLogo || n.teamJetzt?.name) && (
                        <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                          {n.team || n.teamJetzt
                            ? <TeamZeile team={n.team} logo={n.teamLogo} jetzt={n.teamJetzt} />
                            : n.teamLogo && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={n.teamLogo} alt="" className="h-4 w-4 rounded-sm object-contain" />
                            )}
                        </div>
                      )}
                    </div>
                  </Link>
                )}
                {(gewinner || gewaehlt || n.entwurf) && (
                  <span className={`pointer-events-none absolute left-3 top-3 rounded-full px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.16em] text-slate-950 ${gewinner ? 'bg-amber-300' : gewaehlt ? 'bg-sky-400' : 'bg-amber-400'}`}>
                    {gewinner ? '★ Winner' : gewaehlt ? 'Your vote today' : 'Draft - admin only'}
                  </span>
                )}
                <div className="flex flex-1 flex-col gap-2 p-3 sm:p-4">
                  {clip && <Link href={detail} className="aw-anton text-2xl leading-tight hover:text-sky-300">{n.name.toUpperCase()}</Link>}
                  {n.statZeile && <p className="text-xs font-semibold leading-snug text-sky-200/90">{n.statZeile}</p>}
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold">
                    {n.x && <a href={`https://x.com/${n.x}`} target="_blank" rel="noopener noreferrer" className="text-slate-400 hover:text-sky-300">@{n.x}</a>}
                    {n.mitglieder.filter((m) => m.x).map((m) => <a key={m.name} href={`https://x.com/${m.x}`} target="_blank" rel="noopener noreferrer" className="text-slate-400 hover:text-sky-300">@{m.x}</a>)}
                    <Link href={detail} className="text-sky-400 hover:text-sky-300">{clip ? 'Details & full fight →' : 'Why nominated →'}</Link>
                  </div>
                  {clip?.quelle && <p className="text-[11px] text-slate-500">Video: {clip.quelle}</p>}
                  {anteil !== null && (
                    <div className="mt-auto pt-2">
                      <div className="flex justify-between text-xs font-bold text-slate-300"><span>{zahlen?.[n.id] ?? 0} votes</span><span>{anteil}%</span></div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-800"><div className={`h-full rounded-full ${gewinner ? 'bg-amber-300' : 'bg-sky-400'}`} style={{ width: `${anteil}%` }} /></div>
                    </div>
                  )}
                  {darf && !n.entwurf && (
                    <button
                      type="button"
                      disabled={sendet}
                      onClick={() => void klick(n)}
                      className={`mt-auto rounded-xl px-3 py-2.5 text-sm font-bold transition disabled:opacity-60 ${wahl === n.id ? 'bg-sky-400 text-slate-950 hover:bg-sky-300' : 'border border-sky-400/50 text-sky-300 hover:bg-sky-400/10'}`}
                    >
                      {wahl === n.id ? (sendet ? 'Saving…' : `Confirm vote for ${n.name}`) : 'Vote'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
