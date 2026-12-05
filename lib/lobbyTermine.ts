import { liesCup } from '@/lib/comphubCup';
import { alleCreators, sessionsVon } from '@/lib/creator';
import { cupEnde, vorfreundeMeldungen } from '@/lib/cupLobby.mjs';
import { sessionEnde } from '@/lib/creatorWertung.mjs';
import { lobbyTermineSchicken, type LobbyTermin } from '@/lib/lobbyDienst';

/*
 * Die Termine der Spieler fuer die Lobby-Bots (Betreiber, 05.12.2026: die Bots sollen ihre Freunde 2 h nach dem Spiel bzw. nach 24 h wieder
 * entfernen - lib/lobbyFreunde.mjs). Nur die Seite kennt Cup und Creator-Sessions; der Dienst "web" schickt alle 10 Minuten die ganze Liste
 * (instrumentation-node.ts). Ohne frische Liste entfernt der Dienst keine Vorab-Freundschaft.
 *   Cup: jeder ausgewaehlte Spieler, Ende offen bis "Event finished" (lib/cupLobby.mjs cupEnde).
 *   Creator-Sessions (ohne Demo): jeder Angenommene ("drin") mit Beginn und Ende (lib/creatorWertung.mjs sessionEnde).
 */
export async function lobbyTermineSammeln(): Promise<LobbyTermin[]> {
  const raus: LobbyTermin[] = [];
  const s = await liesCup();
  const ende = cupEnde(s) as number | null;
  for (const m of vorfreundeMeldungen(s) as Array<{ epicId: string }>) raus.push({ epicId: m.epicId, id: 'cup', quelle: 'CompHub Cup', beginn: null, ende });
  for (const c of await alleCreators()) {
    if (c.demo) continue;
    for (const x of await sessionsVon(c.slug)) {
      if (x.demo) continue;
      const e = sessionEnde(x) as number | null;
      for (const a of Object.values(x.anmeldungen ?? {})) {
        if (a.status !== 'drin' || !/^[0-9a-f]{32}$/.test(a.epicId)) continue;
        raus.push({ epicId: a.epicId, id: `creator:${c.slug}:${x.id}`, quelle: `${c.name}: ${x.name}`.slice(0, 80), beginn: x.beginn || null, ende: e });
      }
    }
  }
  return raus;
}

/** Sammeln und an den Lobby-Dienst schicken. -> Zahl der Termine, oder null (Dienst nicht erreichbar). */
export async function lobbyTermineTakt(): Promise<number | null> {
  const t = await lobbyTermineSammeln();
  return (await lobbyTermineSchicken(t)) ? t.length : null;
}
