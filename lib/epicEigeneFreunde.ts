/*
 * Die eigene Epic-Freundesliste eines angemeldeten Nutzers - fuer den Reiter "My Epic friends" im Match-ID-Finder (Betreiber, 02.12.2026: "meine
 * Freundesliste meines privaten Accounts soll da auch sein, wenn ich mit Epic Games verbunden bin").
 *
 * Herkunft: NUR Epics offizielle Freigabe (Epic Account Services, Berechtigung "friends_list") mit dem Token, das der Nutzer beim Verbinden selbst
 * bei Epic bestaetigt (app/api/auth/epic/callback). Kein Spiel-/Geraete-Zugang irgendeines persoenlichen Kontos, kein Passwort.
 *
 * Datenschutz: die Liste ist persoenlich. Sie liegt nur im Speicher dieses Serverprozesses, je Epic-Konto, hoechstens FRIST_MS lang - danach (oder nach
 * einem Neustart) holt der Nutzer sie mit einem Klick erneut bei Epic. Ausgegeben wird sie nur an den Nutzer selbst (app/api/match-finder/epic-freunde).
 *
 * Bewiesen (30.10.2026 und Ablage konten.json, 02.12.2026): Epics Freigabe nennt nur Freunde, die CompHub ebenfalls mit Epic verbunden haben - beim
 * Betreiber kam einer von 116 an, bei vier weiteren verifizierten Konten keiner (Antwort 200, leere Liste).
 */

/** Wie lange eine geholte Liste gilt (Stellschraube). */
export const FRIST_MS = 12 * 3600_000;

/** Ein Abruf bei Epic - nur Pfad und HTTP-Status, nie Daten oder Schluessel (fuer die Admin-Zeile "Epic API check"). */
export interface EpicPruefung { pfad: string; status: number; anzahl: number | null }

export interface EigeneFreunde {
  /** null: Epic hat die Liste nicht herausgegeben (siehe pruefung). */
  ids: string[] | null;
  /** Anzeigenamen, soweit Epic sie mitliefert. */
  namen: Record<string, string>;
  stand: number;
  pruefung: EpicPruefung[];
}

const g = globalThis as unknown as { __epicEigeneFreunde?: Map<string, EigeneFreunde> };
const speicher = (g.__epicEigeneFreunde ??= new Map());

const norm = (id: string | null | undefined) => String(id ?? '').replace(/-/g, '').toLowerCase();

function aufraeumen() {
  const jetzt = Date.now();
  for (const [k, v] of speicher) if (jetzt - v.stand > FRIST_MS) speicher.delete(k);
}

export function merkeEigeneFreunde(epicId: string, werte: Omit<EigeneFreunde, 'stand'>) {
  const id = norm(epicId);
  if (!/^[0-9a-f]{32}$/.test(id)) return;
  aufraeumen();
  speicher.set(id, { ...werte, stand: Date.now() });
}

export function eigeneFreunde(epicId: string | null | undefined): EigeneFreunde | null {
  aufraeumen();
  return speicher.get(norm(epicId)) ?? null;
}

export function vergissEigeneFreunde(epicId: string | null | undefined) {
  speicher.delete(norm(epicId));
}

/*
 * Die Freunde mit dem Token des Nutzers bei Epic holen (Epic Account Services Web-API). Zuerst der Pfad, der seit dem Freunde-Leaderboard benutzt wird
 * (.../friends), bei einer Absage die Kurzform ohne "/friends" - jeder Versuch steht mit Status in der Pruefung. Gibt die Ids (ohne Striche) oder null.
 */
export async function holeEigeneFreunde(epicId: string, zugriff: string | undefined): Promise<string[] | null> {
  const pruefung: EpicPruefung[] = [];
  const namen: Record<string, string> = {};
  let ids: string[] | null = null;
  for (const [pfad, url] of [
    ['/epic/friends/v1/{id}/friends', `https://api.epicgames.dev/epic/friends/v1/${epicId}/friends`],
    ['/epic/friends/v1/{id}', `https://api.epicgames.dev/epic/friends/v1/${epicId}`],
  ] as const) {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${zugriff ?? ''}` }, signal: AbortSignal.timeout(10_000) }).catch(() => null);
    if (!r?.ok) { pruefung.push({ pfad, status: r?.status ?? 0, anzahl: null }); continue; }
    const roh = await r.json().catch(() => null) as unknown;
    const eintraege: unknown[] = Array.isArray(roh) ? roh : Array.isArray((roh as { friends?: unknown[] } | null)?.friends) ? (roh as { friends: unknown[] }).friends : [];
    const liste: string[] = [];
    for (const f of eintraege) {
      const o = (f && typeof f === 'object' ? f : {}) as { accountId?: string; id?: string; displayName?: string };
      const id = norm(typeof f === 'string' ? f : o.accountId ?? o.id ?? '');
      if (!/^[0-9a-f]{32}$/.test(id)) continue;
      liste.push(id);
      if (typeof o.displayName === 'string' && o.displayName) namen[id] = o.displayName.slice(0, 40);
    }
    ids = [...new Set(liste)];
    pruefung.push({ pfad, status: r.status, anzahl: ids.length });
    break;
  }
  merkeEigeneFreunde(epicId, { ids, namen, pruefung });
  return ids;
}
