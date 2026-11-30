'use client';

import { flaggenPfad } from '@/components/TeamFlagge';

/* Eine Flagge fuer die Server-Seiten der Awards - flaggenPfad liegt in einer Client-Datei und laesst sich auf dem Server nicht aufrufen. */
export default function Flagge({ land, className }: { land: string; className: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={flaggenPfad(land)} alt={land} className={className} />;
}
