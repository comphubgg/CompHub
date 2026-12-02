import { AnimatePresence, motion } from 'framer-motion';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { lazy, Suspense, type ComponentType, type LazyExoticComponent, type ReactNode } from 'react';
import Baustelle from './teile/Baustelle';
import Suche from './ds/Suche';
import Hintergrund from './teile/Hintergrund';
import Fehlerschutz from './teile/Fehlerschutz';
import { Laedt } from './ds/Bausteine';
import Start from './seiten/Start';

/*
 * Vorschlag (Audit 01.12.2026): Bereiche erst laden, wenn man sie oeffnet. Vorher stand hier jede Seite als feste Einbindung - das Haupt-Skript
 * war 2,7 MB gross und enthielt fuer jeden Besucher auch alle Admin-Werkzeuge, Streamer und Competitive. Jetzt holt der Browser jede Seite
 * als eigene Datei, sobald sie gebraucht wird. Jede Seite hat ihr eigenes Suspense, damit Kopf und Leiste stehen bleiben.
 */
type Teil = LazyExoticComponent<ComponentType<any>>; // eslint-disable-line @typescript-eslint/no-explicit-any
const teil = (laden: () => Promise<{ default: ComponentType<any> }>): Teil => lazy(laden); // eslint-disable-line @typescript-eslint/no-explicit-any
const benannt = <M,>(laden: () => Promise<M>, name: keyof M) => teil(() => laden().then((m) => ({ default: m[name] as unknown as ComponentType<any> }))); // eslint-disable-line @typescript-eslint/no-explicit-any
/** Fehlerschutz je Competitive-Seite: faellt eine Seite aus oder fehlt ihre Datei, bleiben Kopf und Leiste des Rahmens stehen. */
function SeitenSchutz({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return <Fehlerschutz schluessel={pathname}>{children}</Fehlerschutz>;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S = (C: Teil, props: Record<string, any> = {}) => <SeitenSchutz><Suspense fallback={<Laedt />}><C {...props} /></Suspense></SeitenSchutz>;
/*
 * Ganzer Bereich (Competitive-Rahmen, Community, Streamer, Admin, Konto): beim ersten Oeffnen steht die Ladeanzeige mittig auf voller Hoehe statt
 * als kleiner Streifen oben (aus den Vorschlaegen comp-tempo und admin-lazy uebernommen). Die Akzentfarbe kommt vom data-bereich der Huelle unten.
 */
const Bereich = (C: Teil, text = 'Loading') => <Suspense fallback={<div className="grid min-h-screen place-items-center"><Laedt text={text} /></div>}><C /></Suspense>;

const Competitive = teil(() => import('./seiten/Competitive'));
const Rahmen = teil(() => import('./seiten/comp/Rahmen'));
const Rankings = teil(() => import('./seiten/comp/Rankings'));
const Events = teil(() => import('./seiten/comp/Events'));
const EventDetail = teil(() => import('./seiten/comp/EventDetail'));
const Spieler = teil(() => import('./seiten/comp/Spieler'));
const Statistics = teil(() => import('./seiten/comp/Statistics'));
const DeepStats = teil(() => import('./seiten/comp/DeepStats'));
const Replays = teil(() => import('./seiten/comp/Replays'));
const MatchFinder = teil(() => import('./seiten/comp/MatchFinder'));
const Tierlist = teil(() => import('./seiten/comp/Tierlist'));
const Fncs = teil(() => import('./seiten/comp/Fncs'));
const Maps = teil(() => import('./seiten/comp/mehr/maps/Maps'));
const MapsKarte = teil(() => import('./seiten/comp/mehr/maps/MapsKarte'));
const TurnierKarte = teil(() => import('./seiten/comp/mehr/maps/TurnierKarte'));
const Globals = teil(() => import('./seiten/comp/mehr/Globals'));
const GlobalsSolos = teil(() => import('./seiten/comp/mehr/GlobalsSolos'));
const Predictions = teil(() => import('./seiten/comp/mehr/Predictions'));
const AwardsKategorie = benannt(() => import('./seiten/comp/mehr/Awards'), 'AwardsKategorie');
const AwardsUebersicht = benannt(() => import('./seiten/comp/mehr/Awards'), 'AwardsUebersicht');
const CupSeite = teil(() => import('./seiten/comp/mehr/Cup'));
const CreatorRahmen = benannt(() => import('./seiten/comp/mehr/Creator'), 'CreatorRahmen');
const CreatorSeite = benannt(() => import('./seiten/comp/mehr/Creator'), 'CreatorSeite');
const Scrims = teil(() => import('./seiten/comp/mehr/Scrims'));
const Pov = teil(() => import('./seiten/comp/mehr/pov/Pov'));
const PovAnsicht = benannt(() => import('./seiten/comp/mehr/pov/Pov'), 'PovAnsicht');
const PovEinladung = benannt(() => import('./seiten/comp/mehr/pov/Pov'), 'PovEinladung');
const OrgKonto = benannt(() => import('./seiten/comp/mehr/Orgs'), 'OrgKonto');
const OrgsListe = benannt(() => import('./seiten/comp/mehr/Orgs'), 'OrgsListe');
const TeamSeite = benannt(() => import('./seiten/comp/mehr/Orgs'), 'TeamSeite');
const HowItWorks = teil(() => import('./seiten/comp/mehr/HowItWorks'));
const MatchSeite = benannt(() => import('./seiten/comp/mehr/Posts'), 'MatchSeite');
const Posts = benannt(() => import('./seiten/comp/mehr/Posts'), 'Posts');
const PostsHeute = benannt(() => import('./seiten/comp/mehr/Posts'), 'PostsHeute');
const Community = teil(() => import('./seiten/community/Community'));
const Streamer = teil(() => import('./seiten/streamer/Streamer'));
const Admin = teil(() => import('./seiten/admin/Admin'));
const KontoSeite = teil(() => import('./seiten/konto/Konto'));
const Nachrichten = teil(() => import('./seiten/konto/Nachrichten'));
const Passwort = teil(() => import('./seiten/konto/Passwort'));

/*
 * CompHub Hub - lokale Vorschau (Betreiber, 26.11.2026: "CompHub 3.0 ... only localhost ... Startbildschirm wie Fortnite: mittig Competitive,
 * links Community, rechts VIP/Streamer"). Laeuft nur auf dem PC des Betreibers; Daten von thecomphub.com ueber den Proxy (vite.config.ts).
 */
export default function App() {
  const ort = useLocation();
  // Wechsel zwischen Start und den Bereichen mit Bewegung (Betreiber: "man soll sich ein bisschen bewegen muessen, nicht einfach switchen").
  const bereich = ort.pathname.split('/')[1] || 'start';
  return (
    <div className="relative min-h-full">
      <Hintergrund ruhig={bereich !== 'start'} />
      <Suche />
      <AnimatePresence mode="wait">
      <motion.div key={bereich} data-bereich={bereich} className="relative" initial={{ opacity: 0, scale: bereich === 'start' ? 1.04 : 0.97, filter: 'blur(8px)' }}
        // transitionEnd: nach dem Einblenden KEIN filter mehr - ein bleibendes filter: blur(0px) macht diese Huelle zur "Backdrop Root", dann
        // zeigen die klebenden Glas-Leisten (Kopf, Reiter) den Seiteninhalt durchscheinend statt verschwommen (Titel lief sichtbar hinter den Reitern)
        animate={{ opacity: 1, scale: 1, filter: 'blur(0px)', transitionEnd: { filter: 'none' } }} exit={{ opacity: 0, scale: bereich === 'start' ? 0.96 : 1.03, filter: 'blur(8px)' }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}>
        <Fehlerschutz schluessel={ort.pathname}>
        <Routes location={ort}>
          <Route path="/" element={<Start />} />
          <Route path="/competitive" element={Bereich(Rahmen)}>
            <Route index element={S(Competitive)} />
            <Route path="rankings" element={S(Rankings)} />
            <Route path="events" element={S(Events)} />
            <Route path="events/:id" element={S(EventDetail)} />
            <Route path="player/:id" element={S(Spieler)} />
            <Route path="statistics" element={S(Statistics)} />
            <Route path="deep-stats" element={S(DeepStats)} />
            <Route path="replays" element={S(Replays)} />
            <Route path="match-finder" element={S(MatchFinder)} />
            <Route path="streams" element={<Navigate to="/streamer/streams" replace />} />
            <Route path="tierlist" element={S(Tierlist)} />
            <Route path="fncs" element={S(Fncs)} />
            <Route path="maps" element={S(Maps)} />
            <Route path="maps/cup" element={S(MapsKarte)} />
            <Route path="maps/view" element={S(TurnierKarte)} />
            <Route path="globals/*" element={S(Globals)} />
            <Route path="globals-solos/*" element={S(GlobalsSolos)} />
            <Route path="predictions" element={S(Predictions)} />
            <Route path="cup" element={S(CupSeite)} />
            <Route path="c/:slug" element={S(CreatorSeite)} />
            <Route path="c/:slug/manage" element={S(CreatorRahmen, { verwalten: true })} />
            <Route path="c/:slug/:session" element={S(CreatorRahmen)} />
            <Route path="awards" element={S(AwardsUebersicht)} />
            <Route path="awards/:kategorie" element={S(AwardsKategorie)} />
            <Route path="scrims" element={S(Scrims)} />
            <Route path="pov" element={S(Pov)} />
            <Route path="pov/invite" element={S(PovEinladung)} />
            <Route path="pov/view" element={S(PovAnsicht)} />
            <Route path="orgs" element={S(OrgsListe)} />
            <Route path="team/:org" element={S(TeamSeite)} />
            <Route path="org" element={S(OrgKonto)} />
            <Route path="posts" element={S(PostsHeute)} />
            <Route path="posts/:datum" element={S(Posts)} />
            <Route path="match/:tag/:nr" element={S(MatchSeite)} />
            <Route path="how-it-works" element={S(HowItWorks)} />
            <Route path="tournament-maps" element={<Navigate to="/competitive/maps" replace />} />
            <Route path="*" element={<Baustelle />} />
          </Route>
          <Route path="/community/*" element={Bereich(Community)} />
          <Route path="/streamer/*" element={Bereich(Streamer)} />
          <Route path="/admin/*" element={Bereich(Admin, 'Loading the admin area')} />
          <Route path="/account/*" element={Bereich(KontoSeite)} />
          <Route path="/messages" element={Bereich(Nachrichten)} />
          <Route path="/password" element={Bereich(Passwort)} />
          <Route path="*" element={<Start />} />
        </Routes>
        </Fehlerschutz>
      </motion.div>
      </AnimatePresence>
    </div>
  );
}
