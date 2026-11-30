import type { TeamJetzt } from '@/lib/aktuellesTeam';

/*
 * Das Team eines Nominierten: "<Team 2026> -> <heute>", wenn er inzwischen woanders oder ohne Org ist (lib/aktuellesTeam, app/awards/fotos);
 * ohne gespeichertes Team nur das heutige. Ohne Wechsel genau wie vorher. Fuer Karten (klein, eine Zeile) und den Kopf der Detailseite.
 */

function Logo({ src, gross }: { src: string; gross: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" className={gross ? 'h-5 w-5 shrink-0 object-contain' : 'h-4 w-4 shrink-0 rounded-sm object-contain'} />;
}

export function FreiPille() {
  return <span title="Free agent" aria-label="Free agent" className="shrink-0 rounded-full border border-slate-500/60 bg-slate-700/40 px-1.5 py-px text-[10px] font-bold tracking-[0.06em] text-slate-300">F/A</span>;
}

export default function TeamZeile({ team, logo, jetzt, gross = false, umbrechen = false }: { team: string | null | undefined; logo: string | null | undefined; jetzt: TeamJetzt | null | undefined; gross?: boolean; umbrechen?: boolean }) {
  if (!team && !jetzt?.name) return null;
  const alt = team ? <>{logo && <Logo src={logo} gross={gross} />}<span className="truncate">{team}</span></> : null;
  if (!jetzt) return <span className="flex min-w-0 items-center gap-1.5">{alt}</span>;
  // Auf schmalen Karten (zwei Spalten am Handy) steht vom alten Team nur das Logo - der volle Name im Titel und ab sm.
  const nurLogo = !gross && !umbrechen && !!logo && !!team;
  const altKurz = team ? <>{logo && <Logo src={logo} gross={gross} />}<span className={`${umbrechen ? 'whitespace-nowrap' : 'truncate'} ${nurLogo ? 'hidden sm:inline' : ''}`}>{team}</span>{nurLogo && <span className="sr-only sm:hidden">{team}</span>}</> : null;
  const neuName = jetzt.name
    ? <>{jetzt.logo && <Logo src={jetzt.logo} gross={gross} />}<span className={umbrechen ? 'whitespace-nowrap' : 'truncate'}>{jetzt.name}</span></>
    : <FreiPille />;
  const neu = umbrechen ? <span className="flex items-center gap-1.5">{neuName}</span> : neuName;
  return (
    <span className={`flex min-w-0 items-center gap-1.5 ${umbrechen ? 'flex-wrap gap-y-0.5' : ''}`} title={team ? `2026: ${team} · now: ${jetzt.name ?? 'free agent'}` : undefined}>
      {altKurz}
      {altKurz && <span aria-label="now" className="shrink-0 text-slate-500">→</span>}
      {neu}
    </span>
  );
}
