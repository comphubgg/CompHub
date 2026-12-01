import { liesJson, schreibJson } from '@/lib/ablage';

/*
 * Ein Spieltag, den jemand ansieht und der noch keine Replay-Auswertung hat, bekommt Vorrang (Betreiber, 28.10.2026: "bei Player Stats koennen nicht
 * Team Stats sein ... du kannst auch nicht einfach loeschen"). Die Seite legt eine kleine Anfrage ins Datenarchiv (replay-vorrang/<Fenster>.json); die
 * Replay-Rechner (.github/workflows/replays-nacharbeiten.yml) holen den Ordner vor jedem Durchgang und nehmen diese Spieltage vor allen anderen dran
 * (scripts/replays-holen.mjs). Je Spieltag hoechstens alle sechs Stunden eine neue Anfrage.
 */
const MERKEN_MS = 6 * 3600_000;
const gemerkt = new Map<string, number>();

/*
 * Seit dem 29.10.2026 stoesst die Anfrage auch gleich die Schnellspur an (.github/workflows/replays-schnell.yml): die Nacharbeits-Rechner hatten den Vorrang
 * nie gesehen, und beim Inoxtag Icon Cup EU stand vier Tage nach dem Cup noch "requested". Die Schnellspur liest die Anfragen selbst (replay-vorrang/), der
 * Anstoss sorgt nur dafuer, dass sie gleich laeuft - hoechstens alle dreissig Minuten je Spieltag, solange er ohne Auswertung angesehen wird.
 */
const ANSTOSS_MS = 30 * 60_000;
const angestossen = new Map<string, number>();

async function schnellspurAnstossen(windowId: string): Promise<void> {
  const token = (process.env.GITHUB_TOKEN || process.env.DATEN_TOKEN || '').trim();
  if (!token) return;
  try {
    const r = await fetch('https://api.github.com/repos/comphubgg/CompHub/actions/workflows/replays-schnell.yml/dispatches', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'comphub-replays', 'Content-Type': 'application/json' },
      body: JSON.stringify({ ref: 'main', inputs: { fenster: windowId } }),
      signal: AbortSignal.timeout(15_000),
    });
    if (r.status !== 204) angestossen.delete(windowId);
  } catch { angestossen.delete(windowId); }
}

export async function vorrangAnfordern(windowId: string, eventId: string | null): Promise<void> {
  const jetzt = Date.now();
  if ((angestossen.get(windowId) ?? 0) < jetzt - ANSTOSS_MS) {
    angestossen.set(windowId, jetzt);
    void schnellspurAnstossen(windowId);
  }
  if ((gemerkt.get(windowId) ?? 0) > jetzt - MERKEN_MS) return;
  gemerkt.set(windowId, jetzt);
  try {
    const da = await liesJson<{ zeit?: number } | null>(`replay-vorrang/${windowId}.json`, null);
    if (da?.zeit && da.zeit > jetzt - MERKEN_MS) return;
    await schreibJson(`replay-vorrang/${windowId}.json`, { windowId, eventId, zeit: jetzt });
  } catch {
    // Beim naechsten Aufruf noch einmal - ein Aussetzer des Archivs haelt die Seite nicht auf.
    gemerkt.delete(windowId);
  }
}

/**
 * Wie weit die Auswertung eines Spieltags ist - aus dem Zustand des Sammlers; null, wenn er noch nicht begonnen hat.
 *
 * Seit dem 1.12.2026 auch, ob noch etwas offen ist und wann der letzte Schritt war. Der Betreiber hatte "werden gerade ausgewertet: 3.069 / 3.069"
 * vor sich (Performance Evaluation All Cup EU, Runde 1) - alles gelesen, aber keine Tabelle. Die Seite unterscheidet jetzt: noch offen (wird
 * ausgewertet), nichts offen und gelesen (die Tabelle wird gebaut), nichts offen und kein Replay da (Epic hat keine geliefert).
 * Offen ist, was nicht gelesen, nicht "kein Replay" und nicht dreimal gescheitert ist - dieselbe Regel wie im Zusammenfuehren der Schnellspur
 * (scripts/replays-holen.mjs, "Noch offen").
 */
export interface AuswertungsStand {
  ausgewertet: number; gesamt: number;
  /** Noch nicht fertig behandelte Matches. */
  offen: number;
  /** Matches ohne Replay bei Epic (nie geliefert oder schon geloescht). */
  ohneReplay: number;
  /** Der letzte Schritt des Sammlers an diesem Spieltag (ISO), null wenn unbekannt. */
  zuletzt: string | null;
}

export async function auswertungsStand(saison: string, windowId: string): Promise<AuswertungsStand | null> {
  try {
    const z = await liesJson<{ matches?: Record<string, { stand?: string; zuletzt?: string; versuche?: number }> } | null>(`replays/${saison}/${windowId}/_zustand.json`, null);
    const alle = Object.values(z?.matches ?? {});
    if (!alle.length) return null;
    let ausgewertet = 0; let offen = 0; let ohneReplay = 0; let zuletzt = '';
    for (const m of alle) {
      if (m.stand === 'PARSED') ausgewertet += 1;
      else if (m.stand === 'NOT_AVAILABLE' || m.stand === 'ABGELAUFEN') ohneReplay += 1;
      else if (!(m.stand === 'FAILED' && (m.versuche ?? 0) >= 3)) offen += 1;
      if (typeof m.zuletzt === 'string' && m.zuletzt > zuletzt) zuletzt = m.zuletzt;
    }
    return { ausgewertet, gesamt: alle.length, offen, ohneReplay, zuletzt: zuletzt || null };
  } catch { return null; }
}

/*
 * Alles gelesen, aber die Tabelle fehlt (1.12.2026): die schlanke Fassung (replays-schlank/<S>/<Fenster>.json, lib/replaySchlank) baut normalerweise
 * das Zusammenfuehren der Schnellspur gleich mit. Fehlt sie laenger als TABELLE_GRENZE_MS nach dem letzten Schritt, stoesst die Seite den Ablauf an,
 * der fehlende schlanke Fassungen nachbaut (.github/workflows/replays-schlank.yml, von Hand gestartet laeuft er auch waehrend grosser Cups) - und
 * sagt es auf der Seite, statt weiter "wird ausgewertet" zu zeigen. Hoechstens alle dreissig Minuten je Spieltag.
 */
export const TABELLE_GRENZE_MS = 20 * 60_000;
const tabelleAngestossen = new Map<string, number>();

export function tabelleNachbauen(windowId: string): { angestossen: string } | null {
  const jetzt = Date.now();
  const da = tabelleAngestossen.get(windowId) ?? 0;
  if (da > jetzt - ANSTOSS_MS) return { angestossen: new Date(da).toISOString() };
  const token = (process.env.GITHUB_TOKEN || process.env.DATEN_TOKEN || '').trim();
  if (!token) return null;
  tabelleAngestossen.set(windowId, jetzt);
  void fetch('https://api.github.com/repos/comphubgg/CompHub/actions/workflows/replays-schlank.yml/dispatches', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'comphub-replays', 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref: 'main' }),
    signal: AbortSignal.timeout(15_000),
  }).then((r) => { if (r.status !== 204) tabelleAngestossen.delete(windowId); }, () => { tabelleAngestossen.delete(windowId); });
  return { angestossen: new Date(jetzt).toISOString() };
}
