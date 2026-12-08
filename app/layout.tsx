import type { Metadata } from "next";
import { Geist, Geist_Mono, Figtree, Bricolage_Grotesque, Anton } from "next/font/google";
import { Suspense } from "react";
import { cookies, headers } from "next/headers";
import DesignWaechter from "./components/DesignWaechter";
import { designFuerPfad, hellMoeglich, MODUS_COOKIE, GROESSE_COOKIE, BEWEGUNG_COOKIE, KOPFZEILE_COOKIE, lieseGroesse, lieseBewegung, lieseKopfzeile } from "./lib/design";
import MainHeader from './components/MainHeader';
import WerbeBanner from './components/WerbeBanner';
import SprachProvider from './components/SprachProvider';
import { SPRACH_COOKIE } from './lib/sprache';
import type { Sprache } from './lib/sprache';
import Sprachschalter from './components/Sprachschalter';
import FotoFokus from './components/FotoFokus';
import FotoCredit from './components/FotoCredit';
import DashAnsicht from './components/DashAnsicht';
import NeuerStand from './components/NeuerStand';
import PreviewTour from './components/PreviewTour';
import VipFenster from './components/VipFenster';
import RouteTransitionLoader from './components/RouteTransitionLoader';
import SeitenwechselWache from './components/SeitenwechselWache';
import Besuchszaehler from './components/Besuchszaehler';
import Fehlerfaenger from './components/Fehlerfaenger';
import SektionSperre from './components/SektionSperre';
import SperrSeite from './components/SperrSeite';
import { sperreFuerAufruf, sektionsLage } from '@/lib/sektionen-server';
import "./globals.css";
// Das neue Design (14.10.2026): erst die helle Palette, dann Schrift und Aufbau - nach den Tailwind-Regeln, damit sie gelten.
import "./design-hell.css";
import "./design.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Die Schriften des neuen Designs (14.10.2026): Figtree fuer Fliesstext und Bedienung, Bricolage Grotesque fuer Ueberschriften und Zahlen.
const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"], display: "swap" });
const anzeige = Bricolage_Grotesque({ variable: "--font-anzeige", subsets: ["latin"], display: "swap" });
// Anton (14.11.2026): die schwere Display-Schrift fuer das neue Spielerprofil - grosser Name und Zahlen im Aufmacher.
const anton = Anton({ variable: "--font-anton", subsets: ["latin"], weight: "400", display: "swap" });

/**
 * Was Google und die sozialen Netze zu sehen bekommen.
 *
 * Die Beschreibung stand hier auf Englisch und beschrieb ein Streamer-
 * Dashboard - das war das Werkzeug einmal. Wer heute nach "CompHub" oder
 * "Fortnite Competitive Stats" sucht, findet damit nichts Passendes.
 *
 * Wichtig sind drei Dinge:
 *
 *   title.template  - jede Unterseite bekommt "… | CompHub" angehaengt,
 *                     statt dass ueberall derselbe Titel steht. Google
 *                     wertet gleiche Titel als duenne Seiten.
 *   description     - der Text unter dem Treffer. Er entscheidet, ob
 *                     jemand klickt, und sollte sagen, was es gibt.
 *   metadataBase    - ohne ihn bleiben Vorschaubilder relativ und damit
 *                     auf X und Discord leer.
 *
 * Die Adresse kommt aus der Umgebung. Solange dort localhost steht, schadet
 * das nichts - dann liest es ohnehin keine Suchmaschine.
 */
const WURZEL = (process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000')
  .trim().replace(/\/+$/, '');

export const metadata: Metadata = {
  metadataBase: new URL(WURZEL),
  /*
   * Englisch, wie die Seite selbst.
   *
   * Diese Angaben stehen im Quelltext und sind das, was Google indexiert -
   * anders als die Oberflaeche lassen sie sich nicht je Besucher umschalten.
   * Da die Voreinstellung englisch ist und die Szene englisch schreibt,
   * gehoert auch der Treffer in der Suche englisch.
   */
  title: {
    default: 'CompHub — Fortnite Competitive Stats, Tournaments and Rankings',
    template: '%s | CompHub',
  },
  description: 'Stats, tournaments and rankings for competitive Fortnite: '
    + 'damage, materials, builds and placements across ten seasons and seven '
    + 'regions — plus streams and your own tier lists.',
  keywords: ['Fortnite', 'Competitive', 'FNCS', 'Stats', 'Tournaments',
    'Leaderboard', 'CompHub', 'Fortnite Comp', 'Fortnite Competitive Stats'],
  applicationName: 'CompHub',
  /*
   * Das Logo fest und unter gleichbleibenden Adressen (Betreiber, 10.11.2026: in der Google-Suche stand nur eine graue Weltkugel). Google nimmt fuer die
   * Treffer ein quadratisches Bild in einem Vielfachen von 48 px unter einer festen Adresse - die automatisch erzeugten /icon.png?<hash> wechseln mit jedem Bau.
   */
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon-48.png', type: 'image/png', sizes: '48x48' },
      { url: '/favicon-96.png', type: 'image/png', sizes: '96x96' },
      { url: '/favicon-192.png', type: 'image/png', sizes: '192x192' },
    ],
    shortcut: '/favicon.ico',
    apple: '/apple-icon.png',
  },
  openGraph: {
    type: 'website',
    siteName: 'CompHub',
    title: 'CompHub — Fortnite Competitive',
    description: 'Stats, tournaments and rankings for competitive Fortnite.',
    url: WURZEL,
    // Das Vorschaubild jedes geteilten Links: die Seite als Ganzes (app/api/link-bild?seite=start, Betreiber 8.11.2026: "ein Bild, das meine Seite repraesentiert").
    images: [{ url: '/api/link-bild?seite=start', width: 1200, height: 630 }],
  },
  twitter: {
    card: 'summary_large_image',
    site: '@CompHub_gg',
    title: 'CompHub — Fortnite Competitive',
    description: 'Stats, tournaments and rankings for competitive Fortnite.',
    images: ['/api/link-bild?seite=start'],
  },
  // './' wird je Aufruf zur Adresse genau dieser Seite aufgeloest (Startseite: WURZEL).
  alternates: { canonical: './' },
  robots: { index: true, follow: true },
};

/*
 * Der Rahmen wird bei jeder Anfrage neu gezeichnet.
 *
 * Ohne diese Zeile hat Next sein Ergebnis wiederverwendet - und weil die
 * allererste Zeichnung ohne Sprach-Cookie geschah, blieb der Server auf
 * Englisch stehen, waehrend der Browser auf Deutsch umschaltete. React
 * meldete das als Hydration-Abweichung, und Deutsch ueberlebte kein
 * Neuladen. Der Rahmen liest ohnehin Cookies, den Pfad und den Zustand der
 * Bereiche; er kann gar nicht sinnvoll vorgezeichnet werden.
 */
export const dynamic = 'force-dynamic';

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Die Sprache aus dem Cookie lesen, bevor irgendetwas gezeichnet wird.
  // Dadurch liefert der Server dieselbe Sprache, die der Browser gleich
  // darauf erwartet - ohne das waere die erste Zeichnung immer deutsch und
  // muesste im Browser verworfen werden.
  /*
   * Englisch ist die Voreinstellung.
   *
   * Die Wettkampfszene schreibt englisch - die Beitraege, die Turniernamen,
   * die Kennzahlen. Wer die Seite zum ersten Mal oeffnet, kommt mit hoher
   * Wahrscheinlichkeit von dort und nicht aus dem deutschsprachigen Raum.
   *
   * Deutsch bleibt vollstaendig da: ein Klick auf DE, und das Cookie merkt
   * sich das. Nur der erste Eindruck ist englisch.
   *
   * Entschieden wird das hier auf dem Server, nicht im Browser - sonst
   * stuende einen Wimpernschlag lang die falsche Sprache da, und React
   * bemaengelte den Unterschied zwischen beiden Fassungen.
   */
  const gemerkt = (await cookies()).get(SPRACH_COOKIE)?.value;
  const sprache: Sprache = gemerkt === 'de' ? 'de' : 'en';

  /*
   * Ist dieser Bereich gerade zu?
   *
   * Hier, vor dem Zeichnen, und nicht erst im Browser: sonst stuende der
   * Inhalt eines abgeschalteten Bereichs trotzdem im Quelltext, und wer
   * die Adresse kennt, koennte ihn lesen. Der Admin bekommt hier nie
   * etwas - er soll ueberall hinkommen.
   */
  const sperre = await sperreFuerAufruf();
  const lage = await sektionsLage();

  // Das Design dieses Aufrufs: die Streams-Seite bleibt in der alten Optik, alles andere ist neu; hell oder dunkel nach der Wahl des Besuchers.
  const pfad = (await headers()).get('x-comphub-pfad') ?? '/';
  const design = designFuerPfad(pfad);
  const modus = !hellMoeglich(pfad) ? 'dunkel' : ((await cookies()).get(MODUS_COOKIE)?.value === 'hell' ? 'hell' : 'dunkel');
  // Schriftgroesse und Animationen aus dem Zahnrad unten rechts - normal und "an" tragen keine Angabe.
  const groesse = lieseGroesse((await cookies()).get(GROESSE_COOKIE)?.value);
  const bewegung = lieseBewegung((await cookies()).get(BEWEGUNG_COOKIE)?.value);

  const kopfzeile = lieseKopfzeile((await cookies()).get(KOPFZEILE_COOKIE)?.value);

  return (
    <html
      lang={sprache}
      data-design={design}
      data-modus={modus}
      data-groesse={groesse === 'normal' ? undefined : groesse}
      data-bewegung={bewegung === 'aus' ? 'aus' : undefined}
      data-kopfzeile={kopfzeile === 'auto' ? 'auto' : undefined}
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${figtree.variable} ${anzeige.variable} ${anton.variable} h-full antialiased`}
    >
      <head>
        <link rel="stylesheet" href="/fonts/fonts.css" />
        <link href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&family=Roboto+Mono:wght@300;400;700&display=swap" rel="stylesheet" />
        {/* Google AdSense (Betreiber, 6.12.2026): Bestaetigung der Seite und spaeter wenige feste Werbeplaetze - keine automatischen Anzeigen ueberall.
            Die Zustimmung in der EU fragt Googles eigenes Banner ab (AdSense "Datenschutz und Mitteilungen"). Dazu public/ads.txt. */}
        <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-4448122294277507" crossOrigin="anonymous" />
        {/* Fuer Google (14.11.2026, SEO): wer CompHub ist, und welches Logo zu den Treffern gehoert.
            Ein Objekt mit "@graph" statt einer Liste (5.12.2026): Safari-Erweiterungen lesen r["@context"].toLowerCase() und
            stuerzten an der Liste ab - das landete als Besucherfehler im Alarm-Kanal. Fuer Google ist beides gleich. */}
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'Organization', name: 'CompHub', url: WURZEL,
              logo: `${WURZEL}/favicon-192.png`, sameAs: ['https://x.com/CompHub_gg'],
            },
            { '@type': 'WebSite', name: 'CompHub', alternateName: 'The CompHub', url: WURZEL },
          ],
        }) }} />
      </head>
      <body className="min-h-full flex flex-col">
        {/* Die Sprache umschliesst alles - Kopfzeile, Seite und den
            Umschalter selbst -, damit ein Klick unten rechts die ganze
            Oberflaeche umstellt und nicht nur einen Teil. */}
        <SprachProvider anfang={sprache}>
          {/*
            * Die Kopfzeile steht ausserhalb der Wartegrenze.
            *
            * Vorher lag alles in einer einzigen <Suspense>-Grenze: Kopfzeile,
            * Sperre und Inhalt. Wartete irgendein Kind irgendwo auf Daten,
            * verschwand die ganze Seite hinter dem Ladeschleier - samt
            * Navigation, also ohne Ausweg. Auf der Overlay-Seite blieb sie
            * dabei dauerhaft stehen. Jetzt kostet ein haengender Abruf nur
            * den Inhaltsbereich, und man kann jederzeit woandershin.
            */}
          <DesignWaechter />
          <MainHeader sektionenAnfang={lage} />
          <PreviewTour />
          <VipFenster />
          <SeitenwechselWache />
          {/* Das eine Werbefeld oben (app/components/WerbeBanner.tsx) - leer bleibt es unsichtbar. */}
          <WerbeBanner />
          <Suspense fallback={<RouteTransitionLoader />}>
            {/*
              * Die Sperre liegt zwischen Kopfzeile und Inhalt - die Leiste
              * bleibt also stehen, und wer vor einer zugesperrten Tuer
              * steht, kommt mit einem Klick woandershin.
              *
              * Zwei Stufen: hat der Server schon entschieden, dass hier
              * nichts hingehoert, wird der Inhalt gar nicht erst
              * ausgeliefert. Sonst haelt die Fassung im Browser Ausschau,
              * damit ein Umschalten binnen Sekunden greift, ohne dass
              * jemand neu laden muss.
              */}
            {sperre
              ? <SperrSeite angaben={sperre} />
              : <SektionSperre>{children}</SektionSperre>}
          </Suspense>
          <Sprachschalter />
          <FotoFokus />
          {/* Der kleine Credit am Foto - nur kleine Quellen, grosse stehen in "Photos from" (lib/fotoQuellen.ts). */}
          <FotoCredit />
          <DashAnsicht />
          {/* Der Hinweis, dass eine neue Fassung bereitsteht. Er steht im
              Rahmen, damit er auf jeder Seite erscheint - ein Tab, der einen
              Turniertag lang offen liegt, soll das erfahren. */}
          <NeuerStand />
          {/* Der Melde-Knopf. Nur fuer angemeldete Konten; er schickt die
              Meldung samt Seite an den Betreiber. */}
          {/* Kein Melde-Formular mehr (Betreiber, 27.10.2026): Kontakt nur ueber Discord oder E-Mail, siehe /contact. */}
          {/*
            * Zaehlt, dass diese Seite geoeffnet wurde - sichtbar ist davon
            * nichts. Steht hier im Rahmen, damit auch die Wechsel ohne
            * Neuladen erfasst werden; ausgewertet wird das unten im
            * Dashboard.
            */}
          {/* useSearchParams braucht eine eigene Grenze, sonst haengt der ganze Rahmen am Browser. */}
          <Suspense fallback={null}><Besuchszaehler /></Suspense>
          {/* Meldet Abstuerze im Browser eines Besuchers an #admin-alarm. */}
          <Fehlerfaenger />
        </SprachProvider>
      </body>
    </html>
  );
}
