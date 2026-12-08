/*
 * Schutzschicht vor Epic (8.12.2026, Betreiber: "so dass ich NIE diesen Fehler habe, egal wie, auch bei neuen Schnittstellen").
 *
 * Am 8.12. sperrte Epics Vorschaltrechner den Server (403-Seite auf jede Anmeldung): waehrend des EU Duos Reload Cash Cups fragte jeder Seitenaufruf
 * selbst bei Epic nach, und die Sperre lief immer weiter. Diese Schicht legt sich beim Start einmal um das globale fetch (instrumentation-node.ts) und
 * gilt damit fuer JEDE Anfrage an *.epicgames.com aus dem Seitenprozess - auch fuer Schnittstellen, die spaeter dazukommen, ohne dass sie davon wissen:
 *
 *   1. Gleiche GET-Anfragen, die gerade unterwegs sind, gehen nur einmal raus; alle Wartenden bekommen dieselbe Antwort.
 *   2. Kurzer Zwischenspeicher fuer erfolgreiche GETs (Bestenlisten 20 s, Namen und Avatare 6 h, sonst 15-60 s) - egal wie viele Besucher, Epic sieht
 *      je Adresse hoechstens eine Anfrage pro Frist.
 *   3. Je Epic-Rechner eine Obergrenze: wenige gleichzeitig und ein Mindestabstand zwischen zwei Anfragen. Der Rest wartet kurz in der Reihe.
 *   4. Sperrt Epic trotzdem (429, oder 403 ohne JSON = Vorschaltrechner), ruht dieser Rechner: 2 Minuten, bei jedem weiteren Mal doppelt so lange,
 *      hoechstens 30 Minuten. In der Ruhe geht nichts raus; GETs bekommen ihre letzte gute Antwort (bis 24 h alt, Kopfzeile x-epic-schutz: alt),
 *      sonst eine 503-Antwort im Epic-Format, die die Aufrufer wie jeden Epic-Fehler behandeln.
 *
 * Gemessen wird nichts geraten: die Zaehler stehen in epicSchutzStand() (fuer die Admin-Statuszeile).
 */

type Gespeichert = { status: number; statusText: string; kopf: Array<[string, string]>; inhalt: ArrayBuffer; zeit: number };
type Regel = { gleichzeitig: number; abstandMs: number };

const REGELN: Array<[RegExp, Regel]> = [
  // Anmeldung und Konten: der Rechner, der am 8.12. sperrte - am vorsichtigsten.
  [/^account-public-service/, { gleichzeitig: 2, abstandMs: 250 }],
  [/^events-public-service/, { gleichzeitig: 4, abstandMs: 100 }],
];
const STANDARD: Regel = { gleichzeitig: 4, abstandMs: 100 };

/** Wie lange eine erfolgreiche GET-Antwort ohne neue Anfrage gilt. */
function frischMs(u: URL): number {
  const p = u.pathname;
  if (/\/account\/api\/public\/account/.test(p) || /avatar-service/.test(u.hostname)) return 6 * 3600_000;
  if (/\/leaderboards\//.test(p)) return 20_000;
  if (/\/events\/.*\/download\//.test(p) || /\/data\//.test(p)) return 60_000;
  if (/fortnitecontent-website/.test(u.hostname)) return 5 * 60_000;
  return 15_000;
}

const ALT_HOECHSTENS = 24 * 3600_000;
const SPEICHER_BYTES = 150 * 1024 * 1024;
const EINZEL_BYTES = 15 * 1024 * 1024;
const RUHE_START = 2 * 60_000;
const RUHE_MAX = 30 * 60_000;

type Zustand = {
  an: boolean;
  speicher: Map<string, Gespeichert>;
  bytes: number;
  unterwegs: Map<string, Promise<Gespeichert>>;
  laeuft: Map<string, number>;
  letzte: Map<string, number>;
  reihe: Map<string, Array<() => void>>;
  ruheBis: Map<string, number>;
  ruheStufe: Map<string, number>;
  zahl: { raus: number; ausSpeicher: number; zusammengelegt: number; alt: number; gesperrt: number; sperren: number };
};
const S: Zustand = ((globalThis as { __comphubEpicSchutz?: Zustand }).__comphubEpicSchutz ??= {
  an: false, speicher: new Map(), bytes: 0, unterwegs: new Map(), laeuft: new Map(), letzte: new Map(), reihe: new Map(),
  ruheBis: new Map(), ruheStufe: new Map(), zahl: { raus: 0, ausSpeicher: 0, zusammengelegt: 0, alt: 0, gesperrt: 0, sperren: 0 },
});

function regelFuer(host: string): Regel {
  for (const [m, r] of REGELN) if (m.test(host)) return r;
  return STANDARD;
}

/** Einen Platz in der Reihe dieses Rechners holen - und den Mindestabstand einhalten. */
async function platz(host: string): Promise<() => void> {
  const r = regelFuer(host);
  if ((S.laeuft.get(host) ?? 0) >= r.gleichzeitig) {
    await new Promise<void>((weiter) => { const q = S.reihe.get(host) ?? []; q.push(weiter); S.reihe.set(host, q); });
  }
  S.laeuft.set(host, (S.laeuft.get(host) ?? 0) + 1);
  const warte = (S.letzte.get(host) ?? 0) + r.abstandMs - Date.now();
  S.letzte.set(host, Math.max(Date.now(), (S.letzte.get(host) ?? 0) + r.abstandMs));
  if (warte > 0) await new Promise((x) => setTimeout(x, warte));
  let frei = false;
  return () => {
    if (frei) return; frei = true;
    S.laeuft.set(host, Math.max(0, (S.laeuft.get(host) ?? 1) - 1));
    const naechster = S.reihe.get(host)?.shift();
    if (naechster) naechster();
  };
}

function merke(schluessel: string, g: Gespeichert) {
  if (g.inhalt.byteLength > EINZEL_BYTES) return;
  const alt = S.speicher.get(schluessel);
  if (alt) { S.bytes -= alt.inhalt.byteLength; S.speicher.delete(schluessel); }
  S.speicher.set(schluessel, g);
  S.bytes += g.inhalt.byteLength;
  // Die aeltesten zuerst hinaus (Map haelt die Reihenfolge des Einfuegens).
  for (const [k, v] of S.speicher) {
    if (S.bytes <= SPEICHER_BYTES) break;
    S.speicher.delete(k); S.bytes -= v.inhalt.byteLength;
  }
}

function antwortAus(g: Gespeichert, alt = false): Response {
  const kopf = new Headers(g.kopf);
  if (alt) kopf.set('x-epic-schutz', 'alt');
  const ohneInhalt = [101, 204, 205, 304].includes(g.status);
  return new Response(ohneInhalt ? null : g.inhalt.slice(0), { status: g.status, statusText: g.statusText, headers: kopf });
}

function ruheAntwort(host: string): Response {
  const bis = new Date(S.ruheBis.get(host) ?? Date.now()).toISOString();
  return new Response(JSON.stringify({
    errorCode: 'comphub.epic_ruhe',
    errorMessage: `Epic hat unseren Server kurz gesperrt - Anfragen an ${host} ruhen bis ${bis}.`,
  }), { status: 503, headers: { 'content-type': 'application/json' } });
}

/** Sperre erkannt: dieser Rechner ruht, jedes weitere Mal doppelt so lange. */
function sperren(host: string, status: number) {
  const stufe = (S.ruheStufe.get(host) ?? 0) + 1;
  S.ruheStufe.set(host, stufe);
  const dauer = Math.min(RUHE_MAX, RUHE_START * 2 ** (stufe - 1));
  S.ruheBis.set(host, Date.now() + dauer);
  S.zahl.sperren++;
  console.warn(`[Epic-Schutz] ${host} antwortete ${status} - ${Math.round(dauer / 60_000)} min Ruhe (Stufe ${stufe})`);
}

function istSperre(status: number, kopf: Headers): boolean {
  if (status === 429) return true;
  // Ein 403 von Epics Diensten selbst kommt als JSON (fehlende Rechte o. ae.) - eine HTML-Seite kommt vom Vorschaltrechner.
  return status === 403 && !/json/i.test(kopf.get('content-type') ?? '');
}

export function einschalten(): void {
  if (S.an) return;
  S.an = true;
  const roh = globalThis.fetch.bind(globalThis);

  const geschuetzt = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const adresse = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    let u: URL;
    try { u = new URL(adresse); } catch { return roh(input, init); }
    if (!/(^|\.)epicgames\.com$/i.test(u.hostname) || !/^https?:$/.test(u.protocol)) return roh(input, init);
    const host = u.hostname.toLowerCase();
    const methode = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const schluessel = methode === 'GET' ? u.href : null;
    const jetzt = Date.now();

    const da = schluessel ? S.speicher.get(schluessel) : undefined;
    if (da && jetzt - da.zeit < frischMs(u)) { S.zahl.ausSpeicher++; return antwortAus(da); }

    if ((S.ruheBis.get(host) ?? 0) > jetzt) {
      S.zahl.gesperrt++;
      if (da && jetzt - da.zeit < ALT_HOECHSTENS) { S.zahl.alt++; return antwortAus(da, true); }
      return ruheAntwort(host);
    }

    if (schluessel) {
      const laufend = S.unterwegs.get(schluessel);
      if (laufend) {
        S.zahl.zusammengelegt++;
        try { return antwortAus(await laufend); } catch (e) {
          if (da && jetzt - da.zeit < ALT_HOECHSTENS) { S.zahl.alt++; return antwortAus(da, true); }
          throw e;
        }
      }
    }

    const holen = (async (): Promise<Gespeichert> => {
      const frei = await platz(host);
      try {
        // In der Reihe gewartet - inzwischen gesperrt? Dann gar nicht erst fragen.
        if ((S.ruheBis.get(host) ?? 0) > Date.now()) {
          const r = ruheAntwort(host);
          return { status: r.status, statusText: '', kopf: [...r.headers], inhalt: await r.arrayBuffer(), zeit: Date.now() };
        }
        S.zahl.raus++;
        const res = await roh(input, init);
        const inhalt = await res.arrayBuffer();
        const kopf = [...res.headers].filter(([k]) => !/^(content-encoding|content-length|transfer-encoding)$/i.test(k));
        const g: Gespeichert = { status: res.status, statusText: res.statusText, kopf, inhalt, zeit: Date.now() };
        if (istSperre(res.status, res.headers)) sperren(host, res.status);
        else if (res.ok) S.ruheStufe.set(host, 0);
        if (schluessel && res.status === 200) merke(schluessel, g);
        return g;
      } finally { frei(); }
    })();
    if (schluessel) {
      S.unterwegs.set(schluessel, holen);
      void holen.catch(() => {}).finally(() => { if (S.unterwegs.get(schluessel) === holen) S.unterwegs.delete(schluessel); });
    }

    try {
      const g = await holen;
      // Gesperrt oder Epic gestoert (5xx) - lieber die letzte gute Antwort als ein Fehler.
      if ((istSperre(g.status, new Headers(g.kopf)) || g.status >= 500) && da && Date.now() - da.zeit < ALT_HOECHSTENS) {
        S.zahl.alt++; return antwortAus(da, true);
      }
      return antwortAus(g);
    } catch (e) {
      if (da && Date.now() - da.zeit < ALT_HOECHSTENS) { S.zahl.alt++; return antwortAus(da, true); }
      throw e;
    }
  };

  globalThis.fetch = geschuetzt as typeof fetch;
  console.log('[Epic-Schutz] an: Zusammenlegen, Zwischenspeicher, Obergrenzen, Ruhe bei Sperre');
}

/** Der Stand fuer die Statuszeile: Zaehler seit dem Start und welche Epic-Rechner gerade ruhen. */
export function epicSchutzStand() {
  const jetzt = Date.now();
  return {
    an: S.an,
    ...S.zahl,
    speicherMB: Math.round(S.bytes / 1048576),
    eintraege: S.speicher.size,
    ruhen: Object.fromEntries([...S.ruheBis].filter(([, bis]) => bis > jetzt).map(([h, bis]) => [h, new Date(bis).toISOString()])),
  };
}
