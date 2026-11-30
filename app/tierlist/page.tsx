import TierlistSeite from './TierlistSeite';
import { tierlistStartSofort } from '@/lib/tierlistStart';

/*
 * /tierlist (auch /tierlist/solos, /duos, /trios - next.config.ts leitet dorthin).
 *
 * Die Seite selbst laeuft im Browser (TierlistSeite). Hier gibt der Server ihr den Startstand gleich mit (30.11.2026,
 * lib/tierlistStart): Pool, Trios, Entfernt-Liste und Namensauskunft liegen meist fertig im Speicher - dann steht der Pool,
 * sobald die Seite im Browser laeuft, ohne eine einzige weitere Anfrage. Vorher kamen dafuer vier Anfragen hinterher, jede
 * mit eigener Wartezeit beim Server. Ist der Stand nicht sofort da (erster Aufruf nach einem Neustart), wird hoechstens
 * 300 ms gewartet; danach geht die Seite ohne ihn hinaus und holt ihn selbst (/api/tierlist-start).
 */

export const dynamic = 'force-dynamic';

export default async function Seite() {
  const start = await tierlistStartSofort(300);
  return <TierlistSeite start={start} />;
}
