import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { enthuellt, kategorieZuAdresse, liesZaehlung, phaseVon, siegerVon, twitchLogin, type Awards, type Clip, type Nominierter } from '@/lib/awards';
import { trackerVon } from '@/lib/twitchStatistik';
import { tagUndZeit } from '../../anzeige';
import { awardsFuerAnfrage } from '../../fotos';
import { Bildflaeche } from '../Abstimmung';
import DetailStimme from './DetailStimme';
import Flagge from '../../Flagge';
import TeamZeile from '../../TeamZeile';
import { saisonFuerNominierten } from '@/lib/saisonZeitleiste';
import SaisonAbschnitt, { hatInhalt } from './Saison';

/*
 * /awards/<kategorie>/<nominierter> - ein Nominierter im Detail: Foto, Name, X, alle Socials, "Why nominated" (erzeugt aus echten Zahlen, im Editor
 * aenderbar), die wichtigsten Werte 2026, Twitch-Zahlen NUR wenn es echte gibt (TwitchTracker ueber lib/twitchStatistik, sonst nur der Link), und
 * alle Clips - fuer Spieler auch die aus anderen Kategorien (z. B. Shxrks Play of the Year auf seiner Spielerseite).
 */

export const dynamic = 'force-dynamic';

const ZAHL = new Intl.NumberFormat('en-US');

/** Alle Clips, die zu diesem Nominierten gehoeren: seine eigenen und die jedes anderen Eintrags mit derselben Epic-Id (auch in Duos). */
function alleClips(a: Awards, n: Nominierter): Array<Clip & { von: string; kategorie: string }> {
  const ids = new Set([n.epicId, ...n.mitglieder.map((m) => m.epicId)].filter((x): x is string => !!x));
  const aus: Array<Clip & { von: string; kategorie: string }> = [];
  const gesehen = new Set<string>();
  for (const k of a.kategorien) {
    for (const x of k.nominierte) {
      const passt = x === n || (ids.size > 0 && [x.epicId, ...x.mitglieder.map((m) => m.epicId)].some((e) => e && ids.has(e)));
      if (!passt) continue;
      for (const c of x.clips) {
        if (gesehen.has(c.url)) continue;
        gesehen.add(c.url);
        aus.push({ ...c, von: x.name, kategorie: k.name });
      }
    }
  }
  return aus;
}

/** In welchen Kategorien steht dieser Spieler noch? */
function weitere(a: Awards, n: Nominierter, kategorie: string) {
  const ids = new Set([n.epicId, ...n.mitglieder.map((m) => m.epicId)].filter((x): x is string => !!x));
  if (!ids.size) return [];
  return a.kategorien.flatMap((k) => k.nominierte
    .filter((x) => !(k.id === kategorie && x.id === n.id) && [x.epicId, ...x.mitglieder.map((m) => m.epicId)].some((e) => e && ids.has(e)))
    .map((x) => ({ k, x })));
}

const SOCIAL_NAME: Record<string, string> = { twitch: 'Twitch', tiktok: 'TikTok', youtube: 'YouTube', instagram: 'Instagram', kick: 'Kick' };

export async function generateMetadata({ params }: { params: Promise<{ kategorie: string; nominierter: string }> }): Promise<Metadata> {
  const { kategorie, nominierter } = await params;
  const { a } = await awardsFuerAnfrage();
  const k = kategorieZuAdresse(a.kategorien, kategorie);
  const n = k?.nominierte.find((x) => x.id === nominierter);
  if (!k || !n) return {};
  const titel = `${n.name} · ${k.name} · CompHub Awards 2026`;
  const bild = `/api/awards/bild?kategorie=${encodeURIComponent(k.id)}&nominierter=${encodeURIComponent(n.id)}`;
  return { title: titel, description: n.warum ?? k.beschreibung, openGraph: { title: titel, description: n.warum ?? k.beschreibung, images: [{ url: bild, width: 1920, height: 1080 }] }, twitter: { card: 'summary_large_image', images: [bild] } };
}

export default async function NominierterSeite({ params }: { params: Promise<{ kategorie: string; nominierter: string }> }) {
  const { kategorie, nominierter } = await params;
  const { a, admin, roh } = await awardsFuerAnfrage();
  const k = kategorieZuAdresse(a.kategorien, kategorie);
  const n = k?.nominierte.find((x) => x.id === nominierter);
  if (!k || !n) notFound();
  const phase = phaseVon(a);
  const offen = enthuellt(a, k);
  let stimmen: number | null = null;
  let istSieger = false;
  if (offen) {
    try {
      const z = (await liesZaehlung(roh)).gesamt[k.id] ?? {};
      stimmen = z[n.id] ?? 0;
      istSieger = siegerVon(k, z) === n.id;
    } catch { /* ohne Zahlen */ }
  }
  const login = twitchLogin(n.socials);
  const [twitch, saison] = await Promise.all([
    login ? trackerVon(login).catch(() => null) : null,
    saisonFuerNominierten({ ...n, kategorie: k.id, teamsDerSpieler: Object.fromEntries(a.kategorien.flatMap((kk) => kk.nominierte).filter((x) => x.art === 'spieler' && x.epicId && x.team).map((x) => [x.epicId as string, x.team as string])) }).catch(() => null),
  ]);
  const clips = alleClips(a, n);
  const auchIn = weitere(a, n, k.id);
  const socials = Object.entries(n.socials).filter(([, v]) => !!v) as Array<[string, string]>;
  const xHandles = [n.x, ...n.mitglieder.map((m) => m.x)].filter((x): x is string => !!x);

  return (
    <main className="mx-auto max-w-6xl px-4 pb-24 pt-10 sm:px-6 sm:pt-14">
      <Link href={`/awards/${k.id}`} className="text-sm font-semibold text-sky-400 hover:text-sky-300">← {k.name}</Link>
      {n.entwurf && <p className="mt-4 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs font-semibold text-amber-200">Draft nominee - only you (admin) can see this page until you confirm it in /admin/awards.</p>}

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,380px)_1fr]">
        <div>
          {n.art === 'clip' && n.clips[0] ? (
            <div className="aw-box overflow-hidden">
              <video src={n.clips[0].url} poster={n.clips[0].poster ?? undefined} controls preload="metadata" playsInline className="aspect-video w-full bg-black" />
            </div>
          ) : (
            <div className={`aw-box relative aspect-[4/5] w-full overflow-hidden ${istSieger ? 'aw-gold-box' : ''}`}>
              <Bildflaeche n={n} />
              {istSieger && <span className="absolute left-3 top-3 rounded-full bg-amber-300 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.16em] text-slate-950">★ Winner</span>}
            </div>
          )}
          {n.mitglieder.length > 0 && (
            <ul className="mt-3 grid grid-cols-2 gap-2 text-sm">
              {n.mitglieder.map((m) => (
                <li key={m.name} className="aw-box px-3 py-2">
                  <span className="flex items-center gap-2 font-semibold">
                    {m.land && <Flagge land={m.land} className="h-3.5 w-5 rounded-[2px] object-cover" />}
                    {m.name}
                  </span>
                  {(m.team2026 || m.teamJetzt?.name) && <span className="mt-0.5 flex text-xs font-semibold text-slate-300"><TeamZeile team={m.team2026} logo={null} jetzt={m.teamJetzt} umbrechen /></span>}
                  {m.x && <a href={`https://x.com/${m.x}`} target="_blank" rel="noopener noreferrer" className="text-xs text-slate-400 hover:text-sky-300">@{m.x}</a>}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <p className="aw-kicker text-sm">Nominee · {k.name}</p>
          <h1 className="aw-anton mt-3 flex items-center gap-3 text-5xl leading-[0.95] sm:text-7xl">
            {n.land && <Flagge land={n.land} className="h-7 w-10 shrink-0 rounded-[4px] object-cover sm:h-9 sm:w-[52px]" />}
            <span>{n.name.toUpperCase()}</span>
          </h1>
          {(n.team || n.teamJetzt?.name || xHandles.length > 0) && (
            <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-semibold text-slate-300">
              <TeamZeile team={n.team} logo={n.teamLogo} jetzt={n.teamJetzt} gross />
              {xHandles.map((x) => <a key={x} href={`https://x.com/${x}`} target="_blank" rel="noopener noreferrer" className="text-sky-300 hover:text-sky-200">@{x} on X</a>)}
            </p>
          )}
          {socials.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {socials.map(([art, url]) => (
                <a key={art} href={url} target="_blank" rel="noopener noreferrer" className="rounded-full border border-sky-400/40 px-3 py-1 text-xs font-bold text-sky-200 transition hover:bg-sky-400/10">{SOCIAL_NAME[art] ?? art} ↗</a>
              ))}
              {n.link && <a href={n.link} target="_blank" rel="noopener noreferrer" className="rounded-full border border-slate-600 px-3 py-1 text-xs font-bold text-slate-300 transition hover:bg-slate-700/40">More ↗</a>}
            </div>
          )}

          {offen && stimmen !== null && (
            <p className="mt-6 text-lg font-bold">{istSieger ? <span className="aw-gold">★ Winner · </span> : null}<span className="text-slate-200">{ZAHL.format(stimmen)} community votes</span></p>
          )}

          {n.warum && (
            <section className="mt-8">
              <h2 className="aw-kicker text-xs">Why nominated</h2>
              <p className="mt-3 max-w-2xl whitespace-pre-line text-base leading-relaxed text-slate-200">{n.warum}</p>
            </section>
          )}

          {n.stats.length > 0 && (
            <section className="mt-8">
              <h2 className="aw-kicker text-xs">2026 in numbers</h2>
              <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                {n.stats.map((s) => (
                  <div key={s.label} className="aw-box px-4 py-3">
                    <dt className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">{s.label}</dt>
                    <dd className="mt-1 text-lg font-bold text-slate-100">{s.wert}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2 text-[11px] text-slate-500">Source: CompHub archive (prize money, placements and Power Rankings as tracked on thecomphub.com).</p>
            </section>
          )}

          {twitch && (twitch.followerGesamt > 0 || twitch.avgViewers > 0) && (
            <section className="mt-8">
              <h2 className="aw-kicker text-xs">Twitch · last 30 days</h2>
              <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {([['Followers', twitch.followerGesamt], ['New followers', twitch.follower], ['Avg viewers', twitch.avgViewers], ['Peak viewers', twitch.maxViewers]] as Array<[string, number]>)
                  .filter(([, v]) => v > 0).map(([t, v]) => (
                    <div key={t} className="aw-box px-4 py-3">
                      <dt className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">{t}</dt>
                      <dd className="mt-1 text-lg font-bold text-slate-100">{ZAHL.format(v)}</dd>
                    </div>
                  ))}
              </dl>
              <p className="mt-2 text-[11px] text-slate-500">Source: TwitchTracker, channel {login}.</p>
            </section>
          )}

          <DetailStimme kategorie={k.id} nominierter={n.id} name={n.name} offen={phase === 'abstimmung'} entwurf={n.entwurf} />
          {!offen && phase !== 'abstimmung' && k.enthuellung && <p className="mt-6 text-sm text-slate-400">Winner revealed {tagUndZeit(k.enthuellung)}.</p>}
        </div>
      </div>

      {hatInhalt(saison) && <SaisonAbschnitt s={saison} org={!!saison.kader} />}

      {clips.length > 0 && (
        <section className="mt-14">
          <h2 className="aw-kicker text-sm">Clips</h2>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {clips.map((c) => (
              <figure key={c.url} className="aw-box overflow-hidden">
                <video src={c.url} poster={c.poster ?? undefined} controls preload="none" playsInline className="aspect-video w-full bg-black" />
                <figcaption className="px-4 py-3">
                  <p className="font-semibold text-slate-100">{c.titel}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{c.kategorie !== k.name ? `${c.kategorie} nominee · ` : ''}{c.quelle ? `Video: ${c.quelle}` : ''}</p>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      {auchIn.length > 0 && (
        <section className="mt-14">
          <h2 className="aw-kicker text-sm">Also nominated in</h2>
          <div className="mt-4 flex flex-wrap gap-3">
            {auchIn.map(({ k: kk, x }) => (
              <Link key={`${kk.id}-${x.id}`} href={`/awards/${kk.id}/${x.id}`} className="aw-box aw-box-link px-4 py-3 text-sm font-semibold text-slate-200">{kk.name}{x.name !== n.name ? ` · ${x.name}` : ''} →</Link>
            ))}
          </div>
        </section>
      )}
      {admin && <p className="mt-10 text-xs text-slate-500">Admin: edit this nominee in <Link href="/admin/awards" className="text-sky-400">/admin/awards</Link>.</p>}
    </main>
  );
}
