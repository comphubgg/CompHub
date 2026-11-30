import SaisonZeitleiste from '@/app/components/SaisonZeitleiste';
import type { Saison } from '@/lib/saisonZeitleisteTypen';

/*
 * Der Abschnitt "2026 season" auf der Nominierten-Seite: Zeitleiste der Top-3-Platzierungen (Spieler, Duos, Orgs), Kader des Jahres (Orgs) und
 * Meilensteine. Gerechnet in lib/saisonZeitleiste.ts; ohne Inhalt erscheint der Abschnitt gar nicht.
 */

const MONATE = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monat = (tag: string) => MONATE[Number(tag.slice(5, 7)) - 1] ?? '';
const datumText = (d: string | null) => (!d ? '' : d.length >= 10 ? `${Number(d.slice(8, 10))} ${monat(d)}` : `${monat(d)} ${d.slice(0, 4)}`);

export function hatInhalt(s: Saison | null): s is Saison {
  return !!s && (s.top3.length > 0 || s.meilensteine.length > 0 || (s.kader?.aktuell.length ?? 0) > 0);
}

export default function SaisonAbschnitt({ s, org }: { s: Saison; org: boolean }) {
  const k = s.kader;
  const mitLeiste = s.zeitleiste && s.top3.length > 0;
  return (
    <section className="mt-14" aria-labelledby="saison-titel">
      <h2 id="saison-titel" className="aw-kicker text-sm">{s.jahr} season</h2>
      <div className={`mt-5 grid gap-4 ${s.meilensteine.length && (mitLeiste || k) ? 'lg:grid-cols-[minmax(0,1fr)_340px]' : ''}`}>
        {(mitLeiste || k || s.zeitleiste) && (
          <div className="aw-box min-w-0 px-4 py-4 sm:px-5">
            {s.zeitleiste && (
              <>
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">{org ? 'Top-3 finishes of the roster' : 'Top-3 finishes'}</p>
                {mitLeiste
                  ? <div className="mt-3"><SaisonZeitleiste top3={s.top3} jahr={s.jahr} stand={s.stand} /></div>
                  : <p className="mt-2 text-sm text-slate-400">No top-3 finish in the events we track yet this year.</p>}
              </>
            )}
            {k && (
              <div className={s.zeitleiste ? 'mt-5 border-t border-sky-400/10 pt-4' : ''}>
                <p className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
                  Roster {s.jahr}
                  {k.neuInFortnite && <span className="rounded-full bg-sky-400/15 px-2 py-0.5 text-[10px] tracking-[0.12em] text-sky-200">New in Fortnite · {monat(k.neuInFortnite)} {s.jahr}</span>}
                </p>
                <ul className="mt-2.5 flex flex-wrap gap-1.5">
                  {k.aktuell.map((p) => (
                    <li key={p.name} className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${p.neu ? 'border-sky-300/50 bg-sky-400/10 text-slate-100' : 'border-slate-600/60 text-slate-300'}`}>
                      {p.name}
                      {p.neu && p.seit && <span className="rounded-full bg-sky-300 px-1.5 py-px text-[9px] font-black uppercase tracking-[0.08em] text-slate-950">New · {monat(p.seit)}</span>}
                    </li>
                  ))}
                </ul>
                {k.abgaenge.length > 0 && (
                  <p className="mt-2.5 text-xs text-slate-400">
                    <span className="font-semibold text-slate-300">Left in {s.jahr}:</span>{' '}
                    {k.abgaenge.map((a) => (a.bis ? `${a.name} (${monat(a.bis)})` : `${a.name} (date unknown)`)).join(', ')}
                  </p>
                )}
              </div>
            )}
            <p className="mt-3 text-[11px] text-slate-500">
              Source: CompHub archive{org ? ' - results count from the day a player joined; roster dates from our org data' : ''}. Only events with a known date are shown.
            </p>
          </div>
        )}
        {s.meilensteine.length > 0 && (
          <div className="aw-box px-4 py-4 sm:px-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">Milestones</p>
            <ol className="relative mt-3 space-y-3 border-l border-sky-400/25 pl-4">
              {s.meilensteine.map((m, i) => (
                <li key={`${m.datum}-${i}`} className="relative">
                  <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-slate-950 bg-sky-300" aria-hidden />
                  {m.datum && <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-sky-300/90">{datumText(m.datum)}</p>}
                  <p className="text-sm leading-snug text-slate-200">{m.text}</p>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </section>
  );
}
