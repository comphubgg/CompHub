import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';

/*
 * Zuschauen bleibt auf CompHub (Betreiber, 30.11.2026: "Ich will auch in V2 nur auf MEINER Seite bleiben - nicht zu Twitch
 * weitergeleitet werden, um den Stream zu schauen"). Deshalb gibt es im Hub keinen "Open on Twitch"-Knopf mehr:
 *   schauenPfad(kanal)   die eigene Seite Live Streams (/streamer/streams?kanal=...) - Einzelansicht mit Player und Chat, wie auf main
 *   <StreamFenster>      ein Fenster ueber der Seite mit dem eingebetteten Player (Kanal, Clip, VOD, YouTube-Video, Kick) und beim
 *                        Live-Kanal dem eingebetteten Chat - fuer Stellen ohne Anmeldung (Landung, Spielerseite, Orgs) und fuer Clips
 *   einbettung(url)      macht aus einer Twitch-/YouTube-/Kick-Adresse die Adresse des eingebetteten Players (oder null)
 * Twitch verlangt in jeder Einbettung die Seite, auf der sie liegt (parent=) - erlaubt sind mehrere: die aktuelle, beide Domains und localhost.
 */

/** Wohin "Watch" im Hub fuehrt: Live Streams mit diesem Kanal in der Einzelansicht (Player + Chat). */
export const schauenPfad = (kanal: string) => `/streamer/streams?kanal=${encodeURIComponent(kanal.trim().toLowerCase())}`;

/** Die parent=-Werte fuer Twitch-Einbettungen. */
export function twitchEltern(): string {
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  return [...new Set([host, 'www.thecomphub.com', 'thecomphub.com', 'localhost'].filter(Boolean))].map((h) => `parent=${encodeURIComponent(h)}`).join('&');
}

/** Eingebetteter Twitch-Player eines Kanals. */
export const playerAdresse = (kanal: string, stumm = false) =>
  `https://player.twitch.tv/?channel=${encodeURIComponent(kanal.toLowerCase())}&${twitchEltern()}&autoplay=true&muted=${stumm}`;

/** Eingebetteter Twitch-Chat eines Kanals (dunkel). */
export const chatAdresse = (kanal: string) => `https://www.twitch.tv/embed/${encodeURIComponent(kanal.toLowerCase())}/chat?${twitchEltern()}&darkpopout`;

export interface Einbettung { src: string; kanal?: string; quelle: 'Twitch' | 'YouTube' | 'Kick' }

/** Twitch-Kanal, -Clip, -VOD, YouTube-Video oder Kick-Kanal -> Adresse des eingebetteten Players. Alles andere: null. */
export function einbettung(url: string): Einbettung | null {
  let u: URL;
  try { u = new URL(url.startsWith('http') ? url : `https://${url}`); } catch { return null; }
  const host = u.hostname.replace(/^(www|m)\./, '');
  const teile = u.pathname.split('/').filter(Boolean);
  if (host === 'clips.twitch.tv' && teile[0] && teile[0] !== 'embed') return { src: `https://clips.twitch.tv/embed?clip=${encodeURIComponent(teile[0])}&${twitchEltern()}&autoplay=true`, quelle: 'Twitch' };
  if (host === 'twitch.tv') {
    if (teile[1] === 'clip' && teile[2]) return { src: `https://clips.twitch.tv/embed?clip=${encodeURIComponent(teile[2])}&${twitchEltern()}&autoplay=true`, quelle: 'Twitch' };
    if (teile[0] === 'videos' && /^\d+$/.test(teile[1] ?? '')) return { src: `https://player.twitch.tv/?video=v${teile[1]}&${twitchEltern()}&autoplay=true`, quelle: 'Twitch' };
    if (teile.length === 1 && /^[A-Za-z0-9_]{2,25}$/.test(teile[0])) return { src: playerAdresse(teile[0]), kanal: teile[0].toLowerCase(), quelle: 'Twitch' };
    return null;
  }
  if (host === 'youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com') {
    const id = host === 'youtu.be' ? teile[0] : u.searchParams.get('v') || (['shorts', 'live', 'embed'].includes(teile[0]) ? teile[1] : '');
    return id && /^[\w-]{6,20}$/.test(id) ? { src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1`, quelle: 'YouTube' } : null;
  }
  if (host === 'kick.com' && teile.length === 1) return { src: `https://player.kick.com/${encodeURIComponent(teile[0])}`, quelle: 'Kick' };
  return null;
}

export type FensterZiel = { kanal: string; titel?: string } | { url: string; titel?: string };

/**
 * Das Fenster mit dem Player. Ein Twitch-Kanal kommt mit Chat (auf dem Handy darunter) und dem Weg in die eigene Seite Live Streams;
 * ein Clip, VOD oder Video nur mit dem Player. Esc oder ein Klick daneben schliesst es.
 */
export function StreamFenster({ ziel, zu, weiter = true }: { ziel: FensterZiel | null; zu: () => void; weiter?: boolean }) {
  useEffect(() => {
    if (!ziel) return;
    const taste = (e: KeyboardEvent) => { if (e.key === 'Escape') zu(); };
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  }, [ziel, zu]);
  if (!ziel || typeof document === 'undefined') return null;
  const e: Einbettung | null = 'kanal' in ziel ? { src: playerAdresse(ziel.kanal), kanal: ziel.kanal.toLowerCase(), quelle: 'Twitch' } : einbettung(ziel.url);
  if (!e) return null;
  const titel = ziel.titel || e.kanal || e.quelle;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={titel} data-stream-fenster className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-6" onClick={zu}>
      <div className="flex max-h-full w-full max-w-7xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#07080d] shadow-2xl" onClick={(x) => x.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-white/[0.06] px-4 py-2.5">
          <span className="min-w-0 flex-1 truncate text-sm font-bold text-white">{titel}</span>
          {weiter && e.kanal && <Link to={schauenPfad(e.kanal)} onClick={zu} className="knopf-leer !py-1 !text-xs">Open in Live Streams <span aria-hidden>→</span></Link>}
          <button type="button" onClick={zu} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-lg text-white/50 transition hover:bg-white/[0.06] hover:text-white">✕</button>
        </div>
        <div className={`min-h-0 ${e.kanal ? 'grid lg:grid-cols-[minmax(0,1fr)_340px]' : ''}`}>
          <iframe title={titel} src={e.src} allowFullScreen allow="autoplay; fullscreen; encrypted-media; picture-in-picture" className="aspect-video w-full bg-black" />
          {e.kanal && <iframe title={`Chat – ${e.kanal}`} src={chatAdresse(e.kanal)} className="h-72 w-full border-t border-white/[0.06] bg-black lg:h-full lg:border-l lg:border-t-0" />}
        </div>
      </div>
    </div>,
    document.body,
  );
}
