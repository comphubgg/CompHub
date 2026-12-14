import { readFile } from 'node:fs/promises';
import path from 'node:path';

// Ausschliesslich Match-IDs aus den Spielverlaeufen. Keine Epic-Konto- oder Team-IDs.
export function verbindeIds(...listen) {
  const ids = new Map();
  for (const liste of listen) for (const id of liste) {
    if (typeof id === 'string' && /^[0-9a-f]{32}$/i.test(id) && !ids.has(id.toLowerCase())) ids.set(id.toLowerCase(), id);
  }
  return [...ids.values()];
}

export function sessionIdsAus(eintraege) {
  return verbindeIds(eintraege.flatMap(e => (e.matches ?? []).map(m => m?.sessionId)));
}

// Die archivierten Teams bilden u.U. nur die ersten 10.000 Plaetze ab.
// Ihre Sessions ergaenzen den Vorrat, sie belegen nie die Vollstaendigkeit.
export async function ausVorrat(ablage, { season, eventId, windowId }) {
  if (!/^S[0-9]+$/.test(season) || !/^[A-Za-z0-9_-]+$/.test(windowId) || !windowId.startsWith(season + '_') || !eventId) return [];
  try {
    const datei = path.join(ablage, '..', 'epic-spieltage', season, windowId + '.json');
    const t = JSON.parse(await readFile(datei, 'utf8'));
    if (t.windowId !== windowId || t.eventId !== eventId || !t.teams?.length || !Array.isArray(t.sessionIds)) return [];
    return verbindeIds(t.sessionIds);
  } catch { return []; }
}
