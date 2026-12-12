/*
 * Sofort-Analyse der Creator-Sessions: Epics Server-Replay zu einer Match-ID abfragen und laden - derselbe Weg wie fuer die Turniere
 * (lib/replayKern replayVorhanden: Metadaten mit dem App-Token, ohne Konto; lib/vollMatch: Download mit Netzwerk-Strom, ohne Checkpoints).
 * Bewiesen am 30.11.2026 auch fuer Custom-Key-Spiele (siehe lib/creatorSofortLogik.mjs).
 */
import { createRequire } from 'module';
import { replayVorhanden } from './replayKern.mjs';
import { downloaderAbsichern } from './epicSperre.mjs';

const require = createRequire(import.meta.url);
downloaderAbsichern(require); // Token des Pakets durch die gemeinsame Epic-Sperre (lib/epicSperre.mjs)

/** Wie lange ein Download hoechstens dauern darf (wie lib/vollMatch). */
const FRIST_MS = 180_000;

/**
 * Der Stand des Server-Replays: { da: false } (Epic hat keins - noch nicht oder nie) oder { da: true, live, start, laengeMs }.
 * Wirft bei anderen Fehlern (Netz, 429) - dann spaeter noch einmal.
 */
export async function serverReplayStand(matchId) {
  const { vorhanden, metadaten: m } = await replayVorhanden(matchId);
  if (!vorhanden) return { da: false };
  return { da: true, live: Boolean(m?.bIsLive), start: Date.parse(m?.Timestamp ?? '') || null, laengeMs: Number(m?.LengthInMS) || null };
}

/** Das ganze Replay laden (Ereignisse und Netzwerk-Strom, ohne Checkpoints) - ein Buffer, so wie ihn der Leser (tools/replay-voll) liest. */
export async function serverReplayLaden(matchId) {
  const { downloadReplay } = require('fortnite-serverreplay-downloader');
  let uhr;
  try {
    return await Promise.race([
      downloadReplay({ matchId, dataCount: 100000, checkpointCount: 0, eventCount: 100000 }),
      new Promise((_, nein) => { uhr = setTimeout(() => nein(new Error('Download: Zeit abgelaufen')), FRIST_MS); }),
    ]);
  } finally { clearTimeout(uhr); }
}
