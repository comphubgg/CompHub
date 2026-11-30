import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { creatorNach, sessionsVon } from '@/lib/creator';
import SessionSeite from './SessionSeite';

/*
 * Eine Custom-Session eines Creators (lib/creator): Anmeldung, Teams, Drop Map, Leaderboard und je Spiel die Endkarte.
 * Der Link ist zugleich die Einladung - er fuehrt nur zur Anmeldung, der Zugang haengt am bestaetigten Epic-Konto.
 */

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string; session: string }> }): Promise<Metadata> {
  const { slug, session } = await params;
  const c = await creatorNach(slug).catch(() => null);
  const s = c ? (await sessionsVon(c.slug).catch(() => [])).find((x) => x.id === session) : null;
  if (!c || !s) return { title: 'Session', robots: { index: false, follow: false } };
  return {
    title: `${s.name} · ${c.name}`,
    description: `${s.name} - a Fortnite custom game session hosted by ${c.name} on CompHub. Sign up with your verified Epic account, claim your drop spot, follow the leaderboard.`,
    ...(c.unlisted || c.demo ? { robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } } } : {}),
  };
}

export default async function Seite({ params }: { params: Promise<{ slug: string; session: string }> }) {
  const { slug, session } = await params;
  const c = await creatorNach(slug).catch(() => null);
  if (!c || !(await sessionsVon(c.slug).catch(() => [])).some((x) => x.id === session)) notFound();
  return <SessionSeite slug={c.slug} session={session} />;
}
