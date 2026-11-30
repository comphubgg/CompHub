import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from '../port/next/link';
import T from '../port/app/components/T';
import SeitenKopf from '../port/app/components/SeitenKopf';
import { Laedt, NurAdmins } from '../teile';
import { Leer } from '../../../ds/Bausteine';
import { motion } from 'framer-motion';
import { useT } from '../port/app/components/SprachProvider';

/*
 * In einen anderen Zugang wechseln.
 *
 * Der Knopf dafuer stand bisher in der Zugangsliste unter "Konten", zwischen
 * Schluesseln, Rollen und Fristen - der Betreiber hat ihn dort schlicht nicht
 * gefunden. Er wollte eine eigene Seite: "kann ich einfach den User anklicken
 * und dann switche ich automatisch."
 *
 * Design-System 3.0 (28.11.2026): gleich grosse Kacheln je Art (VIPs, Manager, andere Rollen), Suche oben rechts, der Hinweis einmal als Zeile.
 * Also genau das und sonst nichts: eine Liste, ein Klick, drin. Was ein
 * Wechsel bedeutet, steht einmal oben statt in jeder Zeile.
 */

interface Zugang {
  name: string;
  aktiv: boolean;
  angelegt: string;
  rolle: string | null;
  verwaltet?: string | null;
}

export default function WechselnSeite() {
  const t = useT();
  const [liste, setListe] = useState<Zugang[] | null>(null);
  const [erlaubt, setErlaubt] = useState(true);
  const [suche, setSuche] = useState('');
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState<string | null>(null);

  const holen = useCallback(async () => {
    try {
      const r = await fetch('/api/admin/vip-zugaenge', { cache: 'no-store' });
      if (r.status === 403) { setErlaubt(false); setListe([]); return; }
      const j = await r.json();
      setListe(Array.isArray(j?.zugaenge) ? j.zugaenge : []);
    } catch {
      setListe([]);
    }
  }, []);

  useEffect(() => { void holen(); }, [holen]);

  const gezeigt = useMemo(() => {
    const q = suche.trim().toLowerCase();
    return (liste ?? [])
      .filter((z) => !q || z.name.toLowerCase().includes(q)
        || (z.verwaltet ?? '').toLowerCase().includes(q))
      /*
       * Aktive zuerst, danach alphabetisch.
       *
       * In einen stillgelegten Zugang zu wechseln hiesse, sich selbst
       * auszusperren - er steht deshalb unten und laesst sich nicht
       * anklicken.
       */
      .sort((a, b) => Number(b.aktiv) - Number(a.aktiv)
        || a.name.localeCompare(b.name));
  }, [liste, suche]);

  async function wechseln(name: string) {
    const sicher = window.confirm(
      `${t('In diesen Zugang wechseln')}: ${name}\n\n`
      + t('Zum Zurückkehren musst du dich neu anmelden.'));
    if (!sicher) return;
    setFehler('');
    setLaeuft(name);
    try {
      const r = await fetch('/api/admin/konto-wechsel', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setFehler(t(j?.fehler ?? 'Switching not possible')); return; }
      // Ganz neu laden: jede Seite haelt die Rechte aus dem ersten Abruf fest.
      window.location.href = '/';
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setLaeuft(null);
    }
  }

  if (!erlaubt) {
    return (
      <NurAdmins />
    );
  }

  // Gruppen nach Art des Zugangs - jede als eigene Spalte gleich grosser Kacheln
  const gruppen: Array<{ titel: string; teil: Zugang[] }> = [
    { titel: 'VIPs', teil: gezeigt.filter((z) => !z.verwaltet && !z.rolle) },
    { titel: 'Managers', teil: gezeigt.filter((z) => !!z.verwaltet || z.rolle === 'manager') },
    { titel: 'Other roles', teil: gezeigt.filter((z) => !z.verwaltet && !!z.rolle && z.rolle !== 'manager') },
  ].filter((g) => g.teil.length);

  return (
    <>
      <SeitenKopf marke={t('Testing')} titel={<T>Switch into an access</T>}
        text={<T>One click and you see what this access sees — its overlays, its rights. Getting back only works with a new sign-in; a cookie secretly carrying your admin rights would be a second key to the admin area.</T>}
        rechts={<input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder={t('Namen suchen')} spellCheck={false} className="eingabe w-64 !py-1.5" />} />

      <div className="fl-fest mb-5 flex items-start gap-3 !rounded-2xl px-5 py-3.5 text-sm text-white/65">
        <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-akz" />
        <p>Switching signs you in as that access and reloads the hub. To come back, sign in again with your admin account.</p>
      </div>

      {fehler && <p className="mb-4 rounded-2xl border border-red-500/40 bg-fl px-4 py-2.5 text-sm text-red-200">{fehler}</p>}
      {!liste && <Laedt />}
      {liste && !gezeigt.length && <Leer text="Nothing found." />}

      <div className="space-y-7">
        {gruppen.map((g) => (
          <section key={g.titel}>
            <p className="ueber mb-3">{g.titel} · {g.teil.length}</p>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
              {g.teil.map((z, i) => (
                <motion.li key={z.name} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 20) * 0.02 }}>
                  <button onClick={() => z.aktiv && void wechseln(z.name)} disabled={!z.aktiv || laeuft === z.name}
                    className={`fl-fest group flex h-full w-full flex-col !rounded-2xl px-5 py-4 text-left transition ${z.aktiv ? 'fl-klick' : 'cursor-not-allowed opacity-45'}`}>
                    <span className="truncate text-lg font-extrabold text-white">{z.name}</span>
                    <span className="mt-0.5 text-xs text-white/45">
                      {z.verwaltet ? <><T>Manager für</T> {z.verwaltet}</> : z.rolle ? z.rolle : <T>VIP</T>}
                      {!z.aktiv ? ` · ${t('stillgelegt')}` : ''}
                      {z.angelegt ? ` · since ${new Date(z.angelegt).toLocaleDateString('en-GB')}` : ''}
                    </span>
                    <span className="mt-4 inline-flex items-center gap-1.5 self-start rounded-lg bg-akz/15 px-2.5 py-1 text-xs font-bold text-akz transition group-hover:bg-akz group-hover:text-[#04050a]">
                      {laeuft === z.name ? <T>one moment …</T> : <>View as {z.name} →</>}
                    </span>
                  </button>
                </motion.li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
