import type { Metadata } from 'next';
import { bereichsMeta } from '@/app/lib/bereichsmeta';
import { bereichOffenFuer } from '@/lib/sektionen-server';

/*
 * Die Kopfdaten von /cup. Steht der Bereich "cup" nicht auf Online (Betreiber, 4.12.2026: Cup vorerst offline), wirbt
 * die Vorschau eines geteilten Links (Discord, X) nicht mehr mit "register now", und Suchmaschinen nehmen die Seite
 * nicht auf. Der Admin bekommt die vollen Angaben.
 */
export async function generateMetadata(): Promise<Metadata> {
  if (!await bereichOffenFuer('cup')) {
    return { ...bereichsMeta('CompHub Cup', 'This section is not available right now.'), robots: { index: false, follow: false } };
  }
  return bereichsMeta(
    'CompHub Cup #1',
    'The first official CompHub community cup: $100 prize pool, 5 games, the community votes the mode. Starts when @CompHub_gg reaches 500 followers on X - register now.',
  );
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
