import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import Schale from '../../ds/Schale';
import { Laedt } from '../../ds/Bausteine';

/** Rahmen aller Competitive-Seiten: die Schale des Design-Systems (Kopf, eine Leiste mit allen Seiten, Inhalt). Kopf und Leiste stehen sofort,
 * der Inhalt einer Seite wird erst beim ersten Oeffnen geladen (App.tsx, lazy) - solange laeuft hier "Loading" statt eines leeren Schirms. */
export default function Rahmen() {
  return <Schale bereich="competitive"><Suspense fallback={<Laedt text="Loading" />}><Outlet /></Suspense></Schale>;
}
