'use client';

/* Die Flaeche unter der Reiterleiste: dieselbe Karte wie die Bereiche von /globals-solos (zinc-900, Rand zinc-800), oben an die Leiste anschliessend. */

import type { ReactNode } from 'react';

export default function EventRahmen({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`-mx-4 border-zinc-800 bg-zinc-900 px-4 pb-4 sm:mx-0 sm:rounded-b-2xl sm:border sm:border-t-0 sm:px-0 ${className}`}>{children}</section>;
}
