'use client';

/*
 * Preise einer Event-Seite. Bei Creator-Sessions immer als "Prizes by <Creator>" - die Preise kommen vom Creator, nicht von CompHub
 * (lib/creatorWertung preisePruefen lehnt CompHub-Leistungen ab). Platz-Preise stehen nach Plaetzen, die besonderen (MVP, meiste Elims, je Sieg) darunter.
 */

export interface EventPreis { id: string; art: string; von: number | null; bis: number | null; name: string; text: string; betrag: string; bild: string | null }

const ARTEN: Record<string, string> = { platz: 'Placement', mvp: 'MVP', elims: 'Most elims', sieg: 'Per Victory Royale', sonst: 'Special prize' };
export const platzText = (p: { von: number | null; bis: number | null }) => {
  const o = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
  return p.von === p.bis ? o(p.von ?? 0) : `${o(p.von ?? 0)}–${o(p.bis ?? 0)}`;
};

export default function EventPreise({ preise, von }: { preise: EventPreis[]; von: string }) {
  const plaetze = preise.filter((p) => p.art === 'platz').sort((a, b) => (a.von ?? 0) - (b.von ?? 0));
  const sonder = preise.filter((p) => p.art !== 'platz');
  if (!preise.length) return <p className="px-4 py-10 text-center text-sm text-slate-500">No prizes announced for this session.</p>;
  const zeile = (p: EventPreis, links: string) => (
    <li key={p.id} className="flex items-center gap-3 border-t border-zinc-800/70 px-4 py-3 first:border-t-0">
      <span className="w-24 shrink-0 text-xs font-black uppercase tracking-wide text-amber-300">{links}</span>
      {p.bild
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={p.bild} alt="" className="h-12 w-12 shrink-0 rounded-lg border border-zinc-800 bg-zinc-950 object-cover" />
        : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg border border-zinc-800 bg-zinc-950 text-lg" aria-hidden>🎁</span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold text-slate-100">{p.name}</span>
        {p.text && <span className="block text-xs text-slate-400">{p.text}</span>}
      </span>
      {p.betrag && <span className="shrink-0 text-sm font-extrabold tabular-nums text-slate-100">{p.betrag}</span>}
    </li>
  );
  return (
    <div className="py-4 sm:px-4">
      <p className="mb-3 text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Prizes by {von}</p>
      <ul className="overflow-hidden rounded-xl border border-zinc-800">{plaetze.map((p) => zeile(p, platzText(p)))}{sonder.map((p) => zeile(p, ARTEN[p.art] ?? 'Special'))}</ul>
      <p className="mt-3 text-xs text-slate-500">Prizes are offered and paid out by {von}, not by CompHub. CompHub VIP and other CompHub perks are only awarded by CompHub.</p>
    </div>
  );
}
