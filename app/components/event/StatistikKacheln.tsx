'use client';

/*
 * Die Player Stats einer Veranstaltung als Kachel-Raster - genau wie auf der Statistik eines Cups (Betreiber, 30.11.2026: "wie Bild 2, und mehr"):
 * derselbe Baustein (app/components/StatKacheln, Aufbau "vorbild" nach Osirion), dieselben Kennzahlen (OSIRION_KACHELN aus
 * app/components/SpielerStatsUebersicht - alles, was die Replays hergeben), je Kachel die besten 10 mit Flagge, fuenf Kacheln je Reihe, die ersten
 * zehn sichtbar und der Rest hinter "Mehr anzeigen (N)". Der Knopf oben rechts einer Kachel oeffnet die ganze Rangliste der Kennzahl - mit `quelle`
 * (die Abfrage /api/cup-spieler?window=...&event=...) seitenweise wie auf der Cup-Seite (StatVollansicht), sonst die Liste aus `spieler`.
 *
 * Fuer den Cup-Tag (app/cup/tag) und die Creator-Sessions gedacht. Props:
 *   spieler   je Spieler die Werte unter den Feldnamen der Kacheln (epicId, name, land, elims, damage, damageTaken, quote, hits, ...)
 *   listen    die Kennzahlen (Vorgabe: OSIRION_KACHELN); Kennzahlen ohne Werte fallen weg
 *   quelle    optional: die Abfrage fuer die Vollansicht einer Kennzahl
 *   erste     wie viele Kacheln vor "Mehr anzeigen" (Vorgabe 10)
 */

import { useMemo, useState } from 'react';
import T from '@/app/components/T';
import { useSprache } from '@/app/components/SprachProvider';
import StatKacheln, { type KachelListe, type KachelSpieler } from '@/app/components/StatKacheln';
import StatVollansicht from '@/app/components/StatVollansicht';
import { OSIRION_KACHELN } from '@/app/components/SpielerStatsUebersicht';

export default function StatistikKacheln({ spieler, listen = OSIRION_KACHELN, quelle, erste = 10, zuDetails }: {
  spieler: KachelSpieler[];
  listen?: KachelListe[];
  quelle?: string;
  erste?: number;
  zuDetails?: (s: { id: string; name: string }) => void;
}) {
  const { t } = useSprache();
  const [alle, setAlle] = useState(false);
  const [voll, setVoll] = useState<KachelListe | null>(null);
  const mitWerten = useMemo(() => listen.filter((k) => spieler.some((s) => Number(s[k.feld]) > 0)), [listen, spieler]);
  if (voll && quelle) return <StatVollansicht kachel={voll} alle={listen} quelle={quelle} zurueck={() => setVoll(null)} zuDetails={zuDetails} />;
  if (!mitWerten.length) return null;
  return (
    <div className="space-y-4">
      <StatKacheln spieler={spieler} listen={alle ? mitWerten : mitWerten.slice(0, erste)} anzahl={10} vorbild aufVoll={quelle ? setVoll : undefined} />
      {mitWerten.length > erste && (
        <div className="flex justify-center">
          <button type="button" onClick={() => setAlle((x) => !x)}
            className="rounded-xl border border-zinc-700 bg-zinc-900 px-5 py-2 text-sm font-semibold text-slate-200 transition hover:border-sky-500 hover:text-sky-400">
            {alle ? <T>Weniger anzeigen</T> : <>{t('Mehr anzeigen')} ({mitWerten.length - erste})</>}
          </button>
        </div>
      )}
    </div>
  );
}
