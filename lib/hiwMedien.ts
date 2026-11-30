/*
 * Die Videos der Seite /how-it-works: welche Dateien es gibt und wo sie liegen (Release "medien", ausgeliefert ueber app/media/[datei]/route.ts).
 * Liegt eine Datei (noch) nicht am Release, zeigt die Seite an ihrer Stelle nichts (verfuegbareMedien).
 */

const REPO = process.env.COMPHUB_GITHUB_REPO || 'comphubgg/CompHub';

export const MEDIEN: Record<string, string> = {
  'hiw-stats-agent.mp4': 'video/mp4',
  'hiw-stats-agent.jpg': 'image/jpeg',
  'hiw-match-replays.mp4': 'video/mp4',
  'hiw-match-replays.jpg': 'image/jpeg',
  'hiw-prediction.mp4': 'video/mp4',
  'hiw-prediction.jpg': 'image/jpeg',
  // CompHub Awards 2026 (Betreiber, 30.11.2026): Play-of-the-Year-Clips von Shxrk - Mitschnitte von Twitch, abgelegt vom Ablauf awards-clips.yml.
  'awards-shxrk-clips-malibuca.mp4': 'video/mp4',
  'awards-shxrk-clips-malibuca.jpg': 'image/jpeg',
  'awards-shxrk-1v2-pollo-peterbot.mp4': 'video/mp4',
  'awards-shxrk-1v2-pollo-peterbot.jpg': 'image/jpeg',
  'awards-shxrk-t3eny-vs-vico-malibuca-globals.mp4': 'video/mp4',
  'awards-shxrk-t3eny-vs-vico-malibuca-globals.jpg': 'image/jpeg',
};

/*
 * Medien der CompHub Awards (Betreiber, 30.11.2026): Clips und Bilder, die der Editor oder der Ablauf awards-medien.yml am Release ablegt - ohne
 * jede Datei einzeln in die Liste zu schreiben. Nur dieses Namensmuster, nichts anderes am Release.
 */
const AWARDS_MEDIEN = /^awards-[a-z0-9][a-z0-9-]{1,90}\.(mp4|jpg|webp|png)$/;
const AWARDS_TYP: Record<string, string> = { mp4: 'video/mp4', jpg: 'image/jpeg', webp: 'image/webp', png: 'image/png' };

/** Der Inhaltstyp einer ausgelieferten Datei - oder undefined, wenn es sie nicht gibt. */
export function medienTyp(datei: string): string | undefined {
  if (MEDIEN[datei]) return MEDIEN[datei];
  const m = AWARDS_MEDIEN.exec(datei);
  return m ? AWARDS_TYP[m[1]] : undefined;
}

export function medienQuelle(datei: string) {
  return `https://github.com/${REPO}/releases/download/medien/${encodeURIComponent(datei)}`;
}

/** Welche Videos samt Vorschaubild am Release liegen - je zehn Minuten neu gefragt. Ohne Antwort: keines (die Seite zeigt dann keine Videos). */
export async function verfuegbareMedien(namen: string[]): Promise<string[]> {
  const da = await Promise.all(namen.map(async (n) => {
    const ok = async (datei: string) => {
      try {
        const r = await fetch(medienQuelle(datei), { method: 'HEAD', redirect: 'follow', next: { revalidate: 600 }, signal: AbortSignal.timeout(8_000) });
        return r.ok;
      } catch { return false; }
    };
    return (await ok(`${n}.mp4`)) && (await ok(`${n}.jpg`)) ? n : null;
  }));
  return da.filter((n): n is string => n !== null);
}
