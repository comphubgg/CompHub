import { istAdminAnfrage } from '@/lib/adminPruefung';
import { headers } from 'next/headers';
import { SEKTIONEN, sektionVonPfad } from '@/lib/sektionen';
import { liesStaende } from '@/lib/sektionen-ablage';
import type { SperrAngaben } from '@/app/components/SperrSeite';

/*
 * Die Sperre auf dem Server.
 *
 * Sie entscheidet, bevor irgendetwas ausgeliefert wird. Das ist der
 * Unterschied zwischen "verborgen" und "nicht da": eine Sperre, die erst im
 * Browser greift, laesst den Inhalt trotzdem im Quelltext der Seite stehen -
 * wer die Adresse kennt und hineinsieht, liest ihn. Der Betreiber wollte,
 * dass "direkte Aufrufe der URL ebenfalls entsprechend abgefangen" werden.
 *
 * Den Pfad liefert die Middleware im Kopf "x-comphub-pfad"; Next reicht ihn
 * einem Rahmen sonst nicht hinein.
 */


/*
 * Ein Versprechen mit Frist: kommt die Antwort nicht rechtzeitig, gilt der
 * Ersatzwert. Das Layout liest hier Konto und VIP-Zugang aus der Ablage -
 * haengt die, darf die Seite trotzdem kommen. Wer dann als Nicht-Admin
 * gilt, sieht fuer diesen Aufruf eben die oeffentliche Ansicht.
 */
async function mitFrist<T>(arbeit: Promise<T>, ms: number, ersatz: T): Promise<T> {
  let zeiger: ReturnType<typeof setTimeout> | null = null;
  const uhr = new Promise<T>((res) => { zeiger = setTimeout(() => res(ersatz), ms); });
  try { return await Promise.race([arbeit.catch(() => ersatz), uhr]); }
  finally { if (zeiger) clearTimeout(zeiger); }
}

async function istAdmin(): Promise<boolean> {
  return mitFrist(istAdminAnfrage(), 2_500, false);
}

/** Der Stand aller Bereiche, samt der Frage, ob der Aufrufer Admin ist. */
export async function sektionsLage(): Promise<{
  admin: boolean; staende: Awaited<ReturnType<typeof liesStaende>>;
}> {
  /*
   * Der Stand, wie ihn schon die erste Zeichnung braucht.
   *
   * Die Kopfzeile blendet abgeschaltete Bereiche aus. Holte sie sich den
   * Stand erst im Browser, stuende ein "offline" geschalteter Bereich fuer
   * einen Wimpernschlag doch in der Leiste - und bei jemandem, dessen
   * Browser gerade kein Javascript ausfuehrt, sogar dauerhaft.
   */
  const [staende, admin] = await Promise.all([liesStaende(), istAdmin()]);
  return { admin, staende };
}

/**
 * Ist dieser Aufruf gesperrt - und wenn ja, was steht dann da?
 *
 * Gibt nichts zurueck, wenn alles offen ist oder der Aufruf gar keinen
 * Hauptbereich betrifft (etwa die Verwaltung oder das eigene Konto).
 */
export async function sperreFuerAufruf(): Promise<SperrAngaben | null> {
  const pfad = (await headers()).get('x-comphub-pfad') ?? '';
  const sektion = sektionVonPfad(pfad);
  if (!sektion) return null;

  const staende = await liesStaende();
  const eintrag = staende[sektion.schluessel];
  if (!eintrag || eintrag.zustand === 'online') return null;

  // Der Admin kommt ueberall hin - das ist der Zweck der Sache.
  if (await istAdmin()) return null;

  return {
    zustand: eintrag.zustand,
    name: sektion.titel,
    hinweis: eintrag.hinweis,
    eigenerTitel: eintrag.eigenerTitel,
    eigenerText: eintrag.eigenerText,
    andere: SEKTIONEN
      .filter((s) => s.schluessel !== sektion.schluessel
                  && (staende[s.schluessel]?.zustand ?? 'online') === 'online')
      .map((s) => ({ schluessel: s.schluessel, pfad: s.pfad, titel: s.titel })),
  };
}

/**
 * Darf dieser Aufrufer an die Schnittstelle eines Bereichs?
 *
 * Die Sperre oben greift nur fuer Seiten - eine Schnittstelle unter /api liegt in keinem Bereich (die Middleware
 * reicht dort keinen Pfad durch). Fuer den CompHub Cup (4.12.2026) reicht das nicht: /api/comphub-cup verriet sonst
 * weiter Stand, Zaehler und Abstimmung und nahm Anmeldungen an, waehrend die Seite offline ist. Offen heisst: der
 * Bereich steht auf "online", oder der Aufrufer ist Admin. Antwortet die Ablage nicht, gilt der Anfangszustand
 * (lib/sektionen-ablage liesStaende).
 */
export async function bereichOffenFuer(schluessel: string): Promise<boolean> {
  const staende = await liesStaende();
  if ((staende[schluessel]?.zustand ?? 'online') === 'online') return true;
  return istAdminAnfrage().catch(() => false);
}
