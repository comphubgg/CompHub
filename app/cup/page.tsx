import CupSeite from './CupSeite';

/*
 * /cup - die Seite selbst steht in CupSeite (Browser-Baustein). Hier nur der Rahmen: dynamisch, damit der Reiter aus ?tab= schon auf dem Server
 * gezeichnet wird (useSearchParams in CupReiter) - kein Springen beim Laden eines Links auf einen Reiter.
 */

export const dynamic = 'force-dynamic';

export default function Seite() {
  return <CupSeite />;
}
