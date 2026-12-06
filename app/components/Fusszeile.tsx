'use client';

import Link from 'next/link';
import T from '@/app/components/T';
import MailText from '@/app/components/MailText';
import { useDiscordEinladung } from '@/app/components/DiscordKnopf';
import FotoHinweis from '@/app/components/FotoHinweis';

/*
 * Die Fusszeile - unter der Startseite und unter dem Dashboard.
 *
 * Sie stand urspruenglich mitten in app/page.tsx. Der Betreiber wollte sie
 * auch unter dem Dashboard haben: "das, was Home ganz unten ist, soll auch
 * unter Dashboard ganz unten sein." Sie ein zweites Mal hinzuschreiben haette
 * bedeutet, sie ab sofort zweimal zu pflegen - und eine Mailadresse, die nur
 * an einer der beiden Stellen berichtigt wird, ist schlimmer als gar keine.
 *
 * Vorher stand unter der Startseite ein einzelner X-Verweis und ein Halbsatz.
 * Fuer eine Seite, die Moderatoren und Profispielern gezeigt wird, ist das zu
 * wenig: wer wissen will, wem das Werkzeug gehoert und wie man den Betreiber
 * erreicht, soll nicht suchen muessen.
 *
 * Drei Spalten, weil es drei Fragen sind: was ist das hier, was gibt es
 * darin, und wie erreicht man jemanden. Der Hinweis auf Epic steht unten und
 * nicht klein am Rand - er ist keine Fussnote, sondern eine Klarstellung.
 */
export default function Fusszeile() {
  const discordLink = useDiscordEinladung();
  return (
    <footer className="border-t border-zinc-900 bg-zinc-950/60 px-4 py-14">
      <div className="mx-auto grid max-w-5xl gap-10 sm:grid-cols-3">

        {/* ------------------------------------------------ Wer das ist */}
        <div>
          <div className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logos/CompHub-Logo-frei.png" alt=""
              className="h-7 w-auto opacity-90" />
            <span className="text-sm font-black tracking-tight">
              <span className="text-sky-500">COMP</span>
              <span className="text-slate-100">HUB</span>
            </span>
          </div>
          <p className="mt-3 max-w-xs text-xs leading-relaxed text-slate-500">
            <T>Statistiken, Turniere und Streams der kompetitiven
            Fortnite-Szene — an einem Ort, aus einem Archiv.</T>
          </p>
          {/* Wie die Zahlen entstehen und was jede Seite zeigt (Betreiber, 15.11.2026: gut sichtbar unten auf jeder Seite). */}
          <Link href="/how-it-works"
            className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-sky-500 transition hover:text-sky-400">
            <T>So funktioniert es</T> →
          </Link>
        </div>

        {/* --------------------------------------------------- Bereiche */}
        <div>
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em]
                         text-slate-600">
            <T>Bereiche</T>
          </h3>
          <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-1">
            {([
              // Wie die Kopfzeile, ohne Overlays (Betreiber, 7.11.2026).
              ['/statistics', 'Statistiken'],
              ['/events', 'Events'],
              ['/power-rankings', 'Rankings'],
              ['/fncs', 'FNCS'],
              ['/tournament-maps', 'Maps'],
              ['/tierlist', 'Tierlist'],
              ['/streams', 'Streams'],
              ['/replays', 'Replays'],
              ['/deep-stats', 'Deep Stats'],
            ] as Array<[string, string]>).map(([pfad, titel]) => (
              <li key={pfad}>
                <Link href={pfad}
                  className="text-slate-500 transition hover:text-sky-400">
                  <T>{titel}</T>
                </Link>
              </li>
            ))}
          </ul>
        </div>

        {/* -------------------------------------------- Kontakt, Socials */}
        <div>
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em]
                         text-slate-600">
            <T>Kontakt</T>
          </h3>

          <div className="mt-3 flex gap-2">
            <a href="https://x.com/CompHub_gg" target="_blank" rel="noreferrer"
              aria-label="X"
              className="grid h-9 w-9 place-items-center rounded-lg border
                         border-zinc-800 text-slate-400 transition
                         hover:border-sky-500 hover:text-sky-400">
              {/* Die Zeichen als Pfad statt als Schrift - eine Ikonenschrift
                  fuer zwei Zeichen waere ein halbes Megabyte fuer nichts. */}
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M18.9 2H22l-7 8 8.2 12H16l-5-7.3L5.3 22H2l7.5-8.6L1.7 2h7.2
                         l4.5 6.6L18.9 2zm-1.1 18h1.7L7.3 3.8H5.5L17.8 20z" />
              </svg>
            </a>
            <a href="https://www.tiktok.com/@comphub.gg" target="_blank" rel="noreferrer"
              aria-label="TikTok"
              className="grid h-9 w-9 place-items-center rounded-lg border
                         border-zinc-800 text-slate-400 transition
                         hover:border-sky-500 hover:text-sky-400">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M16.6 5.8a4.9 4.9 0 0 1-1.2-3.2h-3.3v13a2.8 2.8 0 1 1-2-2.7V9.5a6.1
                         6.1 0 1 0 5.3 6V9.1a8.2 8.2 0 0 0 4.7 1.5V7.3a4.8 4.8 0 0 1-3.5-1.5z" />
              </svg>
            </a>
            {/* Der Server - nur, wenn es eine Einladung gibt (DiscordKnopf). */}
            {discordLink && (
              <a href={discordLink} target="_blank" rel="noreferrer"
                aria-label="Discord"
                className="grid h-9 w-9 place-items-center rounded-lg border
                           border-zinc-800 text-slate-400 transition
                           hover:border-sky-500 hover:text-sky-400">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                  <path d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.6 1.2a18.3 18.3 0 0 0-5.6 0L8.6 3a19.7 19.7 0 0 0-4.9 1.5C.6 9.1-.2 13.6.2 18.1a19.9 19.9 0 0 0 6 3l1.3-2a12.8 12.8 0 0 1-2-1l.5-.4a14.2 14.2 0 0 0 12 0l.5.4a12.9 12.9 0 0 1-2 1l1.3 2a19.8 19.8 0 0 0 6-3c.5-5.2-.9-9.7-3.5-13.7ZM8.5 15.3c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.2 1.1 2.1 2.4c0 1.3-.9 2.4-2.1 2.4Zm7 0c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.2 1.1 2.1 2.4c0 1.3-.9 2.4-2.1 2.4Z" />
                </svg>
              </a>
            )}
          </div>

          <ul className="mt-4 space-y-1.5 text-xs">
            <li>
              <a href="mailto:contact@thecomphub.com"
                className="text-slate-500 transition hover:text-sky-400">
                <MailText adresse="contact@thecomphub.com" />
              </a>
            </li>
            {/* Eine Adresse und die schlichte Kontaktseite (Idee 32, 30.10.2026) - kein "Formular": Kontakt laeuft ueber Discord oder Mail. */}
            <li className="pt-1">
              <Link href="/contact"
                className="text-sky-500 transition hover:text-sky-400">
                <T>Kontakt</T> →
              </Link>
            </li>
          </ul>
        </div>
      </div>

      {/* ------------------------------------------------- Die Fusszeile */}
      <div className="mx-auto mt-12 flex max-w-5xl flex-col items-center gap-2
                      border-t border-zinc-900 pt-6 text-center sm:flex-row
                      sm:justify-between sm:text-left">
        <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-slate-700 sm:justify-start">
          <span>© {new Date().getFullYear()} CompHub</span>
          <Link href="/privacy" className="transition hover:text-sky-400"><T>Datenschutz</T></Link>
          <Link href="/terms" className="transition hover:text-sky-400"><T>Nutzungsbedingungen</T></Link>
          {/* Die Einwilligung zur Werbung aendern (Google AdSense, Betreiber 6.12.2026): oeffnet Googles Banner wieder - das Banner verweist auf diesen Link. */}
          <button type="button" className="transition hover:text-sky-400"
            onClick={() => {
              const w = window as unknown as { googlefc?: { callbackQueue?: Array<() => void>; showRevocationMessage?: () => void } };
              w.googlefc = w.googlefc || {};
              w.googlefc.callbackQueue = w.googlefc.callbackQueue || [];
              w.googlefc.callbackQueue.push(() => w.googlefc?.showRevocationMessage?.());
            }}>
            <T>Datenschutz-Einstellungen</T>
          </button>
          <Link href="/how-it-works" className="transition hover:text-sky-400"><T>So funktioniert es</T></Link>
        </p>
        <p className="text-[11px] text-slate-700">
          <T>Nicht mit Epic Games verbunden. Alle Marken gehören ihren
          Inhabern.</T>
        </p>
      </div>
      {/* Woher die Zahlen kommen (stand bis 14.10.2026 als eigener Abschnitt auf der Startseite). Genannt werden nur unsere eigenen Quellen:
          Epics Turnierdaten, die eigene Replay-Auswertung und die eigene Spielerdatenbank. */}
      <div className="mx-auto mt-4 max-w-5xl text-center text-[11px] leading-relaxed text-slate-600 sm:text-left">
        <p>
          <T>Quellen: Turnierdaten von Epic Games (Turnierkalender, Bestenlisten, Platzierungen, Mitspieler), unsere eigene Replay-Auswertung (Eliminierungen, Schaden, Builds und alles Weitere je Match aus Epics Server-Replays) und unsere eigene Spielerdatenbank (Namen, Länder, Profile).</T>
        </p>
        {/* Die Saisonbilder (public/saisonbilder, z. B. Treasure Hunters S43) sind Epics Key Art. */}
        <p className="mt-2"><T>Saisonbilder: Fortnite / Epic Games.</T></p>
        {/* Die Spielerfotos stammen von Event-Fotografen (Betreiber, 16.11.2026). */}
        <FotoHinweis className="mt-2" />
      </div>
    </footer>
  );
}
