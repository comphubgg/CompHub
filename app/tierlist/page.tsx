import { cookies } from 'next/headers';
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
 *
 * Dazu ein Hinweis, ob ueberhaupt ein Anmelde-Cookie mitkam (dieselben zwei, die lib/werFragt liest). Ohne eines ist der
 * Besucher sicher ein Gast, und die Seite zeigt gleich seinen Gast-Stand (1.12.2026). Geprueft wird hier nur, ob es das
 * Cookie gibt - ob es gilt, klaert der Browser wie bisher; ein ungueltiges faellt dort auf den Gast-Stand zurueck.
 */

export const dynamic = 'force-dynamic';

export default async function Seite() {
  const [start, laden] = await Promise.all([tierlistStartSofort(300), cookies()]);
  const ohneSitzung = !laden.get('streamer_dashboard_konto')?.value && !laden.get('streamer_dashboard_auth')?.value;
  return <TierlistSeite start={start} ohneSitzung={ohneSitzung} />;
}
