import type { AbstimmungsArt, Phase } from '@/lib/awards';

/* Beschriftungen der Awards-Seiten (englisch, wie die oeffentliche Seite). Zeiten in Berliner Zeit (CET), wie der Betreiber sie plant. */

export const ART_TEXT: Record<AbstimmungsArt, string> = {
  community: 'Community vote',
  panel: 'Community vote',
  beide: 'Community vote',
};

export const PHASE_TEXT: Record<Phase, string> = {
  vorher: 'Coming soon',
  nominierung: 'Nominations',
  zwischen: 'Nominations closed',
  abstimmung: 'Voting open',
  auswertung: 'Winners being revealed',
  ergebnis: 'Winners',
};

const DATUM = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Berlin' });
const TAG = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/Berlin' });
const ZEIT = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });
export const datum = (s: string | null | undefined) => (s && Number.isFinite(Date.parse(s)) ? DATUM.format(new Date(s)) : 'TBA');
/** Das Ende eines Zeitraums ist exklusiv (00:00 des Folgetags) - angezeigt wird der letzte Tag. */
export const zeitraum = (a: string | null, b: string | null) => (a || b ? `${datum(a)} – ${b ? datum(new Date(Date.parse(b) - 1).toISOString()) : 'TBA'}` : 'TBA');
export const tagUndZeit = (s: string | null | undefined) => (s && Number.isFinite(Date.parse(s)) ? `${TAG.format(new Date(s))}, ${ZEIT.format(new Date(s))} CET` : 'TBA');
export const nurTag = (s: string | null | undefined) => (s && Number.isFinite(Date.parse(s)) ? TAG.format(new Date(s)) : 'TBA');
