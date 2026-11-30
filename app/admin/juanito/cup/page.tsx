import type { Metadata } from 'next';
import NurAdminSeite from '@/app/components/NurAdminSeite';
import { istAdminAnfrage } from '@/lib/adminPruefung';
import { cupVorschauDaten } from '@/lib/cupVorschau';
import Vorschau from './Vorschau';

/*
 * /admin/juanito/cup - die Cup-Tag-Vorschau des CompHub Cups (lib/cupVorschau). Ohne Anmeldung leitet die Middleware zur Anmeldung (alles unter /admin);
 * hier zusaetzlich auf dem Server geprueft: nur der Admin (auch kein Manager) bekommt die Seite, die Daten erreichen sonst den Browser nicht.
 */

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Cup day preview', robots: { index: false, follow: false } };

export default async function CupVorschauSeite() {
  if (!(await istAdminAnfrage())) return <NurAdminSeite />;
  const daten = await cupVorschauDaten();
  if (!daten) {
    return (
      <main className="min-h-screen bg-zinc-950 px-4 pt-28 text-center text-slate-300">
        <p>The example lobby (demo creator session &quot;pscupeu&quot; of demo-creator) is missing - the preview has no data.</p>
      </main>
    );
  }
  return <Vorschau start={daten} />;
}
