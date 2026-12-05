/*
 * Die Seite spricht mit dem Lobby-Dienst (scripts/lobby-dienst.mjs, Compose-Dienst "lobby", nur im Compose-Netz: http://lobby:3220).
 * LOBBY_DIENST_URL nennt eine andere Adresse; ohne sie gilt http://lobby:3220 nur auf dem Server (dort ist XMPP_DIENST_URL gesetzt) - lokal und
 * anderswo gibt es keinen Lobby-Dienst, dann liefern alle Abrufe null und die Seite zeigt "Lobby bots: not running".
 * LOBBY_DIENST_GEHEIM (web.env, beide Seiten) geht als Bearer mit. Der Custom-Schluessel geht nur HIN, nie zurueck (der Dienst laesst ihn weg).
 */

export interface LobbyBot { nr: number; name: string | null; konto: string; zustand: string; frei: boolean; auftrag: string | null; freunde: number; fehler: string | null; seit: string | null; zugeteilt?: number; verfolgt?: number }
export interface LobbyStatus {
  aktiv: boolean; grund?: string; bots: LobbyBot[]; warteschlange: number; laufend: number; auftraege: number;
  vorfreunde?: { gesamt: number; wartet: number; anfrage: number; ja: number; nein: number; voll: number };
}
/** Vorab-Freundschaft eines Spielers mit "seinem" Bot (lib/lobbyAuftraege.mjs vorfreundOeffentlich). */
export interface LobbyVorfreund { epicId: string; bot: number | null; botName: string | null; zustand: 'wartet' | 'anfrage' | 'ja' | 'nein' | 'voll'; grund: string | null; geaendert: number }
export interface LobbyVorfreundMeldung { epicId: string; name: string; gruppe: string; quelle: string }
export interface LobbyMitglied { epicId: string; name: string; freund: 'ja' | 'anfrage' | 'nein' | null; party: 'eingeladen' | 'drin' | 'nicht' | null; grund?: string }
export interface LobbyAuftrag {
  id: string; titel: string; zustand: string; grund: string | null; bot: number | null; botName?: string | null; versuche: number;
  erstellt: number; geaendert: number; leiter: string; neuerLeiter?: string; mitglieder: LobbyMitglied[]; schritte: Array<{ t: number; z: string; g?: string }>;
  /** Weg 'beitritt' (Bot in die Party des Teams) | 'eigen' (eigene Party des Bots); rueckfall: wann/warum auf 'eigen' gewechselt. */
  modus?: 'beitritt' | 'eigen'; rueckfall?: { t: number; grund: string }; gastgeber?: string; beitrittWeg?: 'direkt' | 'anfrage' | null;
  mitgliedSchreibt?: boolean; schluesselNachRueckgabe?: boolean | null;
  /** Abgelehnt: wer in der Party sass, ohne zum Team zu gehoeren (oder gesperrt ist). */
  fremde?: Array<{ epicId: string; name: string | null; warum: 'gesperrt' | 'fremd' }>;
  /** Fuer die Admin-Tafel (lib/lobbyAuftraege.mjs beitrittSchritte). */
  schritteBeitritt?: Array<{ schritt: string; text: string; stand: 'ok' | 'jetzt' | 'offen' | 'fehler' }>;
}
export interface LobbyAuftragNeu {
  id: string; schluessel: string; mitglieder: Array<{ epicId: string; name: string }>; leiter: string; titel: string;
  modus?: 'beitritt' | 'eigen'; fristen?: { freund?: number; beitritt?: number; leiter?: number }; gesperrt?: string[];
}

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

/** Spieler fuer die Vorab-Freundschaft melden (ausgewaehlt / angenommen). Bekannte behalten ihren Bot. false, wenn der Dienst nicht erreichbar ist. */
export async function lobbyVorfreundeMelden(spieler: LobbyVorfreundMeldung[]): Promise<boolean> {
  if (!spieler.length) return true;
  return Boolean((await ruf<{ ok: boolean }>('/vorfreunde', { method: 'POST', body: JSON.stringify({ spieler }) }, 8000))?.ok);
}

/** Der Stand der Vorab-Freundschaften fuer diese Epic-Ids (fehlende: noch nicht gemeldet). null: Dienst nicht erreichbar. */
export async function lobbyVorfreunde(ids: string[]): Promise<Record<string, LobbyVorfreund> | null> {
  if (!ids.length) return {};
  const j = await ruf<{ spieler: Record<string, LobbyVorfreund> }>('/vorfreunde/abfrage', { method: 'POST', body: JSON.stringify({ ids }) });
  return j?.spieler ?? null;
}

/** "Send again": die Freundschaftsanfrage des zugeteilten Bots neu anstossen. null: Dienst nicht erreichbar. */
export async function lobbyVorfreundErneut(epicId: string): Promise<{ ok: boolean; fehler?: string } | null> {
  return ruf<{ ok: boolean; fehler?: string }>('/vorfreunde/erneut', { method: 'POST', body: JSON.stringify({ epicId }) });
}

/** "Clean up bot friends": die Freundschaften einer Quelle ('cup', 'creator:<slug>') loesen. null: Dienst nicht erreichbar. */
export async function lobbyVorfreundeEntfernen(quelle: string): Promise<{ ok: boolean; zahl?: number; sekunden?: number } | null> {
  return ruf<{ ok: boolean; zahl?: number; sekunden?: number }>('/vorfreunde/entfernen', { method: 'POST', body: JSON.stringify({ quelle }) });
}

/* Freundschaften der Bots wieder loesen (lib/lobbyFreunde.mjs): Liste je Bot mit geplanter Entfernung, Admin-Knoepfe, Termine der Seite. */
export interface LobbyBotFreund {
  epicId: string; name: string | null; grund: 'vorfreund' | 'auftrag' | 'probe' | 'altbestand'; quelle: string | null; seit: number;
  /** Geplante Entfernung (ms) - null: bleibt vorerst (Event laeuft noch). */
  ab: number | null; faellig: boolean; warum: string; fehler: string | null;
}
export interface LobbyBotFreunde {
  termineStand: number | null; termineFrisch: boolean;
  bots: Array<{ nr: number; name: string | null; zustand: string; freunde: number; liste: LobbyBotFreund[] }>;
}
/** Ein Termin eines Spielers (ms; null = unbekannt - beim Cup: laeuft, Ende offen). */
export interface LobbyTermin { epicId: string; id: string; quelle: string; beginn: number | null; ende: number | null }

export const lobbyBotFreunde = () => ruf<LobbyBotFreunde>('/botfreunde', {}, 5000);

/** Admin: "Remove now" ('jetzt') / "Keep" ('behalten' - nie automatisch entfernen). null: Dienst nicht erreichbar. */
export async function lobbyBotFreundAktion(bot: number, epicId: string, was: 'jetzt' | 'behalten'): Promise<{ ok: boolean; fehler?: string } | null> {
  return ruf<{ ok: boolean; fehler?: string }>('/botfreunde/aktion', { method: 'POST', body: JSON.stringify({ bot, epicId, was }) });
}

/** Die Termine aller Spieler an den Dienst (ersetzt die alten). false: Dienst nicht erreichbar. */
export async function lobbyTermineSchicken(termine: LobbyTermin[]): Promise<boolean> {
  return Boolean((await ruf<{ ok: boolean }>('/botfreunde/termine', { method: 'POST', body: JSON.stringify({ termine }) }, 10_000))?.ok);
}

/** Der Status (Presence) der Freunde der Lobby-Bots: epicId -> laufende Match-ID (lib/creatorSofort). null: Dienst nicht erreichbar. */
export async function lobbyPraesenz(ids: string[]): Promise<Record<string, { sessionId: string | null; seit: string | null; playlist: string | null }> | null> {
  if (!ids.length) return {};
  const j = await ruf<{ spieler: Record<string, { sessionId: string | null; seit: string | null; playlist: string | null }> }>('/praesenz', { method: 'POST', body: JSON.stringify({ ids }) }, 3000);
  return j?.spieler ?? null;
}
