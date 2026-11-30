import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { creatorNach } from '@/lib/creator';
import CreatorSeite from './CreatorSeite';

/*
 * Die Seite eines Creators (lib/creator): thecomphub.com/c/<slug> - und thecomphub.com/<slug>, wo es keine andere Seite gibt (next.config.ts,
 * fallback). Unbekannte Namen geben 404. Nicht gelistete Creator (und die Demo) stehen in keiner Suchmaschine.
 */

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const c = await creatorNach(slug).catch(() => null);
  // Unbekannt: hier schon 404 - fuer Suchmaschinen wartet Next auf die Kopfdaten, so kommt ein echter Status 404 (die Seite selbst streamt wegen
  // app/loading.tsx; dort kaeme notFound() erst nach dem Status 200 mit noindex).
  if (!c) notFound();
  const beschreibung = `${c.name} hosts Fortnite custom games on CompHub: upcoming sessions, sign-ups with verified Epic accounts, drop maps and leaderboards.`;
  return {
    title: c.demo ? `${c.name} (Demo)` : c.name,
    description: beschreibung,
    ...(c.unlisted || c.demo ? { robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } } } : {}),
    openGraph: { type: 'website', siteName: 'CompHub', title: `${c.name} | CompHub`, description: beschreibung, images: [{ url: c.avatar || '/logos/CompHub-Logo.png' }] },
  };
}

export default async function Seite({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = await creatorNach(slug).catch(() => null);
  if (!c) notFound();
  return <CreatorSeite slug={c.slug} />;
}
