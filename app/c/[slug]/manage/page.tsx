import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { creatorNach } from '@/lib/creator';
import Verwalten from './Verwalten';

/* Das Creator-Admin (lib/creator): Profil, Sessions, Anmeldungen, Qualifizierte, Ergebnisse. Wer es nicht darf, sieht nur einen Hinweis. */

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Manage creator page', robots: { index: false, follow: false } };

export default async function Seite({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = await creatorNach(slug).catch(() => null);
  if (!c) notFound();
  return <Verwalten slug={c.slug} />;
}
