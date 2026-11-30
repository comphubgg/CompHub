/*
 * Die Seite spricht mit dem Lobby-Dienst (scripts/lobby-dienst.mjs, Compose-Dienst "lobby", nur im Compose-Netz: http://lobby:3220).
 * LOBBY_DIENST_URL nennt eine andere Adresse; ohne sie gilt http://lobby:3220 nur auf dem Server (dort ist XMPP_DIENST_URL gesetzt) - lokal und
 * anderswo gibt es keinen Lobby-Dienst, dann liefern alle Abrufe null und die Seite zeigt "Lobby bots: not running".
 * LOBBY_DIENST_GEHEIM (web.env, beide Seiten) geht als Bearer mit. Der Custom-Schluessel geht nur HIN, nie zurueck (der Dienst laesst ihn weg).
 */

export interface LobbyBot { nr: number; name: string | null; konto: string; zustand: string; frei: boolean; auftrag: string | null; freunde: number; fehler: string | null; seit: string | null }
export interface LobbyStatus { aktiv: boolean; grund?: string; bots: LobbyBot[]; warteschlange: number; laufend: number; auftraege: number }
export interface LobbyMitglied { epicId: string; name: string; freund: 'ja' | 'anfrage' | 'nein' | null; party: 'eingeladen' | 'drin' | 'nicht' | null; grund?: string }
export interface LobbyAuftrag {
  id: string; titel: string; zustand: string; grund: string | null; bot: number | null; botName?: string | null; versuche: number;
  erstellt: number; geaendert: number; leiter: string; neuerLeiter?: string; mitglieder: LobbyMitglied[]; schritte: Array<{ t: number; z: string; g?: string }>;
}
export interface LobbyAuftragNeu { id: string; schluessel: string; mitglieder: Array<{ epicId: string; name: string }>; leiter: string; titel: string }

function basis(): string {
  const u = (process.env.LOBBY_DIENST_URL || '').trim();
  if (u) return u.replace(/\/+$/, '');
  return process.env.XMPP_DIENST_URL ? 'http://lobby:3220' : '';
}

async function ruf<T>(weg: string, init: RequestInit = {}, ms = 4000): Promise<T | null> {
  const b = basis();
  if (!b) return null;
  const geheim = (process.env.LOBBY_DIENST_GEHEIM || '').trim();
  try {
    const r = await fetch(`${b}${weg}`, {
      ...init, cache: 'no-store', signal: AbortSignal.timeout(ms),
      headers: { 'Content-Type': 'application/json', ...(geheim ? { Authorization: `Bearer ${geheim}` } : {}), ...(init.headers ?? {}) },
    });
    const j = await r.json().catch(() => null);
    return (j ?? null) as T | null;
  } catch {
    return null;
  }
}

export const lobbyStatus = () => ruf<LobbyStatus>('/status');

export async function lobbyAuftraege(ids: string[]): Promise<Record<string, LobbyAuftrag>> {
  if (!ids.length) return {};
  const j = await ruf<{ auftraege: Record<string, LobbyAuftrag> }>(`/auftraege?ids=${encodeURIComponent(ids.join(','))}`);
  return j?.auftraege ?? {};
}

export async function lobbySchicken(auftraege: LobbyAuftragNeu[]): Promise<{ ok: boolean; angenommen: string[]; fehler: Record<string, string>; text?: string }> {
  const j = await ruf<{ ok: boolean; angenommen?: string[]; fehler?: Record<string, string> | string }>('/auftraege', { method: 'POST', body: JSON.stringify({ auftraege }) }, 10_000);
  if (!j) return { ok: false, angenommen: [], fehler: {}, text: 'The lobby service is not reachable (not running on this server yet?).' };
  if (typeof j.fehler === 'string') return { ok: false, angenommen: [], fehler: {}, text: j.fehler };
  return { ok: Boolean(j.ok), angenommen: j.angenommen ?? [], fehler: (j.fehler as Record<string, string>) ?? {} };
}

export async function lobbyAbbrechen(ids: string[]): Promise<boolean> {
  return Boolean((await ruf<{ ok: boolean }>('/abbrechen', { method: 'POST', body: JSON.stringify({ ids }) }))?.ok);
}
