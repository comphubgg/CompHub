/*
 * Woher stammt ein Fehler, den ein Browser meldet - aus unserem Code oder von etwas, das der Browser selbst in die Seite spritzt?
 *
 * Betreiber (5.12.2026): die Alarme "Fehler bei einem Besucher" kamen zu oft, und ein guter Teil gehoerte gar nicht zu CompHub:
 * eine Wallet in Brave fuer iOS (window.ethereum.selectedAddress), eine Safari-Erweiterung, die JSON-LD liest (r["@context"]),
 * das Skript des X-In-App-Browsers (CONFIG / updateGapFiller), der Instagram-Browser (iabjs://, "Java object is gone"),
 * Chrome fuer iOS (eigene Skripte unter der Adresse der Seite, mit Zeilen, die es in unserem HTML gar nicht gibt) und
 * Chrome-Erweiterungen. Gemeldet wird nur noch, was mindestens einen Rahmen in unserem Code hat.
 *
 * Gebraucht von beiden Seiten: app/components/Fehlerfaenger.tsx (sortiert schon im Browser aus) und app/api/fehlermeldung
 * (prueft noch einmal - aeltere Fassungen des Faengers laufen in offenen Tabs noch Stunden weiter).
 */

export type Herkunft = 'unser' | 'fremd';

export interface Einordnung {
  herkunft: Herkunft;
  /** Kurz, fuer den Alarm: warum so eingeordnet. */
  grund: string;
  /** Der erste Rahmen in unserem Code (Datei:Zeile:Spalte), falls es einen gibt. */
  rahmen: string | null;
}

/** Adressen, die nie unser Code sind: Erweiterungen, eingespritzte Skripte der In-App-Browser, verdeckte Safari-Skripte. */
const FREMDE_ADRESSE = /\b(?:chrome|moz|safari|safari-web|ms-browser|edge)-extension:|webkit-masked-url:|iabjs:|user-script:|\bresource:\/\/|\bfile:\/\/|\bcapacitor:|\bblob:/i;

/** Meldungen, die eindeutig aus fremden Skripten stammen (Wallets, In-App-Browser, Erweiterungen). */
const FREMDE_MELDUNG: Array<[RegExp, string]> = [
  [/\bethereum\b|selectedAddress|\bweb3\b|metamask|phantom|\bsolana\b|tronLink|okxwallet/i, 'crypto wallet in the browser'],
  [/\[["']@context["']\]/, 'browser extension reading JSON-LD'],
  [/updateGapFiller|Can't find variable: CONFIG\b/i, 'X (Twitter) in-app browser'],
  [/Java object is gone|Java bridge method|navigation_performance_logger/i, 'Instagram/Facebook in-app browser'],
  [/__gCrWeb|gCrWeb\b/i, 'Chrome for iOS'],
  [/instantSearchSDKJSBridge|zaloJSV2|webkit\.messageHandlers|WeixinJSBridge|\bAndroidInterface\b|vivoNewsDetailPage|ucapi/i, 'in-app browser bridge'],
];

/** Alle Adressen aus einem Stack (Chrome: "at x (url:1:2)", Safari/Firefox: "x@url:1:2"). */
export function rahmenAus(spur: string): string[] {
  const aus: string[] = [];
  for (const m of String(spur || '').matchAll(/(?:[a-z][a-z0-9+.-]*:\/\/|user-script:|webkit-masked-url:|blob:)[^\s()@]+/gi)) aus.push(m[0]);
  return aus;
}

/** Ein Rahmen ohne ":Zeile:Spalte" - und die Zeile selbst. */
function zerlege(rahmen: string): { adresse: string; zeile: number | null } {
  const m = rahmen.match(/^(.*?)(?::(\d+))?(?::(\d+))?$/);
  return { adresse: m?.[1] ?? rahmen, zeile: m?.[2] ? Number(m[2]) : null };
}

/**
 * Einordnen. `eigenerUrsprung` ist z. B. "https://www.thecomphub.com" (im Browser location.origin); fehlt er (auf dem Server),
 * zaehlt jeder http(s)-Rahmen unter /_next/ als unser. Ein Rahmen auf der Seitenadresse selbst zaehlt NICHT: unsere
 * eingebetteten Skripte sind nur die Datenhappen von Next, und Chrome fuer iOS meldet seine eigenen Skripte genau dort
 * (Zeilen 202, 203, 511 in einem Dokument von 14 Zeilen, Meldung "Na").
 */
export function ordneEin(
  { nachricht, quelle, spur }: { nachricht: string; quelle?: string; spur?: string },
  { eigenerUrsprung }: { eigenerUrsprung?: string } = {},
): Einordnung {
  const alles = `${nachricht}\n${quelle ?? ''}\n${spur ?? ''}`;
  const fremd = alles.match(FREMDE_ADRESSE);
  if (fremd) return { herkunft: 'fremd', grund: `script from ${fremd[0].replace(/[:/]+$/, '')}`, rahmen: null };
  for (const [muster, grund] of FREMDE_MELDUNG) if (muster.test(nachricht)) return { herkunft: 'fremd', grund, rahmen: null };

  const rahmen = [...(quelle ? [quelle] : []), ...rahmenAus(spur ?? '')];
  for (const r of rahmen) {
    const { adresse, zeile } = zerlege(r);
    let url: URL;
    try { url = new URL(adresse); } catch { continue; }
    if (!/^https?:$/.test(url.protocol)) continue;
    if (eigenerUrsprung && url.origin !== eigenerUrsprung) continue;
    if (url.pathname.startsWith('/_next/')) return { herkunft: 'unser', grund: 'frame in our code', rahmen: `${url.pathname}${zeile ? `:${zeile}` : ''}` };
  }
  return {
    herkunft: 'fremd',
    grund: rahmen.length ? 'no frame in our code (script injected by the browser or an app)' : 'no stack, no frame in our code',
    rahmen: null,
  };
}
