import { AnimatePresence, motion } from 'framer-motion';
import { Suspense, lazy, type ComponentType } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Baustelle from './teile/Baustelle';
import Suche from './ds/Suche';
import Hintergrund from './teile/Hintergrund';
import Start from './seiten/Start';
import Rahmen from './seiten/comp/Rahmen';
import { Laedt } from './ds/Bausteine';

/*
 * Tempo (Vorschlag aus dem Audit, 30.11.2026): jede Seite wird erst geladen, wenn man sie oeffnet. Vorher lag ALLES - auch der ganze
 * Admin-Bereich, Streamer und Konto - in EINER Datei von 2,7 MB (790 KB gepackt), die jeder Besucher vor dem ersten Bild laden musste.
 * Start, Kopf und Leiste stehen sofort; der Inhalt einer Seite kommt beim ersten Oeffnen nach (solange "Loading").
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const benannt = <T,>(laden: () => Promise<T>, name: keyof T) => lazy(() => laden().then((m) => ({ default: m[name] as unknown as ComponentType<any> })));
const Competitive = lazy(() => import('./seiten/Competitive'));
const Rankings = lazy(() => import('./seiten/comp/Rankings'));
const Events = lazy(() => import('./seiten/comp/Events'));
const EventDetail = lazy(() => import('./seiten/comp/EventDetail'));
const Spieler = lazy(() => import('./seiten/comp/Spieler'));
const Statistics = lazy(() => import('./seiten/comp/Statistics'));
const DeepStats = lazy(() => import('./seiten/comp/DeepStats'));
const Replays = lazy(() => import('./seiten/comp/Replays'));
const MatchFinder = lazy(() => import('./seiten/comp/MatchFinder'));
const Tierlist = lazy(() => import('./seiten/comp/Tierlist'));
const Fncs = lazy(() => import('./seiten/comp/Fncs'));
const Maps = lazy(() => import('./seiten/comp/mehr/maps/Maps'));
const MapsKarte = lazy(() => import('./seiten/comp/mehr/maps/MapsKarte'));
const TurnierKarte = lazy(() => import('./seiten/comp/mehr/maps/TurnierKarte'));
const Globals = lazy(() => import('./seiten/comp/mehr/Globals'));
const GlobalsSolos = lazy(() => import('./seiten/comp/mehr/GlobalsSolos'));
const Predictions = lazy(() => import('./seiten/comp/mehr/Predictions'));
const AwardsUebersicht = benannt(() => import('./seiten/comp/mehr/Awards'), 'AwardsUebersicht');
const AwardsKategorie = benannt(() => import('./seiten/comp/mehr/Awards'), 'AwardsKategorie');
const CupSeite = lazy(() => import('./seiten/comp/mehr/Cup'));
const CreatorSeite = benannt(() => import('./seiten/comp/mehr/Creator'), 'CreatorSeite');
const CreatorRahmen = benannt(() => import('./seiten/comp/mehr/Creator'), 'CreatorRahmen');
const Scrims = lazy(() => import('./seiten/comp/mehr/Scrims'));
const Pov = lazy(() => import('./seiten/comp/mehr/pov/Pov'));
const PovAnsicht = benannt(() => import('./seiten/comp/mehr/pov/Pov'), 'PovAnsicht');
const PovEinladung = benannt(() => import('./seiten/comp/mehr/pov/Pov'), 'PovEinladung');
const OrgsListe = benannt(() => import('./seiten/comp/mehr/Orgs'), 'OrgsListe');
const TeamSeite = benannt(() => import('./seiten/comp/mehr/Orgs'), 'TeamSeite');
const OrgKonto = benannt(() => import('./seiten/comp/mehr/Orgs'), 'OrgKonto');
const HowItWorks = lazy(() => import('./seiten/comp/mehr/HowItWorks'));
const PostsHeute = benannt(() => import('./seiten/comp/mehr/Posts'), 'PostsHeute');
const Posts = benannt(() => import('./seiten/comp/mehr/Posts'), 'Posts');
const MatchSeite = benannt(() => import('./seiten/comp/mehr/Posts'), 'MatchSeite');
const Community = lazy(() => import('./seiten/community/Community'));
const Streamer = lazy(() => import('./seiten/streamer/Streamer'));
const Admin = lazy(() => import('./seiten/admin/Admin'));
const KontoSeite = lazy(() => import('./seiten/konto/Konto'));
const Nachrichten = lazy(() => import('./seiten/konto/Nachrichten'));
const Passwort = lazy(() => import('./seiten/konto/Passwort'));
/** Solange ein ganzer Bereich (Community, Streamer, Admin, Konto) zum ersten Mal geladen wird. */
const Warten = () => <div className="grid min-h-screen place-items-center"><Laedt text="Loading" /></div>;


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
        <Suspense fallback={<Warten />}>
        <Routes location={ort}>
          <Route path="/" element={<Start />} />
          <Route path="/competitive" element={<Rahmen />}>
            <Route index element={<Competitive />} />
            <Route path="rankings" element={<Rankings />} />
            <Route path="events" element={<Events />} />
            <Route path="events/:id" element={<EventDetail />} />
            <Route path="player/:id" element={<Spieler />} />
            <Route path="statistics" element={<Statistics />} />
            <Route path="deep-stats" element={<DeepStats />} />
            <Route path="replays" element={<Replays />} />
            <Route path="match-finder" element={<MatchFinder />} />
            <Route path="streams" element={<Navigate to="/streamer/streams" replace />} />
            <Route path="tierlist" element={<Tierlist />} />
            <Route path="fncs" element={<Fncs />} />
            <Route path="maps" element={<Maps />} />
            <Route path="maps/cup" element={<MapsKarte />} />
            <Route path="maps/view" element={<TurnierKarte />} />
            <Route path="globals/*" element={<Globals />} />
            <Route path="globals-solos/*" element={<GlobalsSolos />} />
            <Route path="predictions" element={<Predictions />} />
            <Route path="cup" element={<CupSeite />} />
            <Route path="c/:slug" element={<CreatorSeite />} />
            <Route path="c/:slug/manage" element={<CreatorRahmen verwalten />} />
            <Route path="c/:slug/:session" element={<CreatorRahmen />} />
            <Route path="awards" element={<AwardsUebersicht />} />
            <Route path="awards/:kategorie" element={<AwardsKategorie />} />
            <Route path="scrims" element={<Scrims />} />
            <Route path="pov" element={<Pov />} />
            <Route path="pov/invite" element={<PovEinladung />} />
            <Route path="pov/view" element={<PovAnsicht />} />
            <Route path="orgs" element={<OrgsListe />} />
            <Route path="team/:org" element={<TeamSeite />} />
            <Route path="org" element={<OrgKonto />} />
            <Route path="posts" element={<PostsHeute />} />
            <Route path="posts/:datum" element={<Posts />} />
            <Route path="match/:tag/:nr" element={<MatchSeite />} />
            <Route path="how-it-works" element={<HowItWorks />} />
            <Route path="tournament-maps" element={<Navigate to="/competitive/maps" replace />} />
            <Route path="*" element={<Baustelle />} />
          </Route>
          <Route path="/community/*" element={<Community />} />
          <Route path="/streamer/*" element={<Streamer />} />
          <Route path="/admin/*" element={<Admin />} />
          <Route path="/account/*" element={<KontoSeite />} />
          <Route path="/messages" element={<Nachrichten />} />
          <Route path="/password" element={<Passwort />} />
          <Route path="*" element={<Start />} />
        </Routes>
        </Suspense>
      </motion.div>
      </AnimatePresence>
    </div>
  );
}
