import { NextResponse } from 'next/server';
import { aendereAlarm, schickeAlarm } from '@/lib/discord';
import { ordneEin } from '@/lib/fehlerHerkunft';

/*
 * Nimmt Fehlermeldungen aus dem Browser entgegen und reicht sie an #admin-alarm.
 *
 * Gegenstueck zu app/components/Fehlerfaenger.tsx. Es wird nichts gespeichert,
 * nur weitergegeben - die Ablage (Supabase) bleibt dem vorbehalten, was
 * Nutzer und Betreiber schreiben.
 *
 * Nur unser Code (lib/fehlerHerkunft): was keinen Rahmen in /_next/ hat oder eindeutig von einer Erweiterung, einer Wallet
 * oder einem In-App-Browser stammt, wird still verworfen - auch von aelteren Faengern, die das selbst noch nicht pruefen.
 *
 * Zusammenfassen (Betreiber, 5.12.2026: zu viele Alarme): derselbe Fehler auf derselben Seite (Pfad ohne Abfrage) ergibt in
 * sechs Stunden EINE Nachricht. Jede weitere Meldung zaehlt dort mit ("Seen 7 times"), die Nachricht wird hoechstens einmal je
 * Minute neu gefasst. Insgesamt hoechstens zwanzig neue Nachrichten je Stunde. Der Server antwortet immer mit 204, damit ein
 * Besucher nie etwas von der Meldung merkt.
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const STUNDE = 60 * 60_000;
const GRUPPE_MS = 6 * STUNDE;
const NEUFASSEN_MS = 60_000;

interface Gruppe {
  erst: number;
  zuletzt: number;
  anzahl: number;
  browser: Set<string>;
  /** Wo die Nachricht steht - fehlt, solange sie unterwegs ist oder Discord sie ablehnte. */
  kanal?: string;
  nachricht?: string;
  gefasst: number;
  kopf: string;
  spur: string;
  neufassen?: ReturnType<typeof setTimeout>;
}

const TITEL = 'Fehler bei einem Besucher';
const gruppen = new Map<string, Gruppe>();
let fensterStart = Date.now();
let imFenster = 0;

const kuerze = (x: unknown, n: number) => (typeof x === 'string' ? x.slice(0, n) : '');
const zeit = (t: number) => new Date(t).toLocaleString('de-CH', { timeZone: 'Europe/Zurich', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Grobe Browser-Bezeichnung fuer "Seen in": Geraet und Browser. */
function browserKurz(ua: string): string {
  const geraet = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac'
    : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'other';
  const chrome = ua.match(/Chrome\/(\d+)/)?.[1];
  const name = /bot|crawler|spider/i.test(ua) ? (ua.match(/([A-Za-z]*bot)/i)?.[1] ?? 'bot')
    : /GSA\//.test(ua) ? 'Google app' : /CriOS/.test(ua) ? 'Chrome' : /FxiOS|Firefox/.test(ua) ? 'Firefox' : /EdgA?\//.test(ua) ? 'Edge'
      : /Instagram|FBAN|FBAV|Twitter|TikTok/.test(ua) ? 'in-app' : chrome ? `Chrome ${chrome}` : /Safari/.test(ua) ? 'Safari' : 'other';
  return `${geraet} ${name}`;
}

function text(g: Gruppe): string {
  const mehr = g.anzahl > 1
    ? `\n**Seen ${g.anzahl} times** (first ${zeit(g.erst)}, last ${zeit(g.zuletzt)}) · ${[...g.browser].slice(0, 6).join(', ')}`
    : '';
  return `${g.kopf}${mehr}${g.spur}`;
}

function neuFassen(g: Gruppe) {
  if (!g.kanal || !g.nachricht || g.neufassen) return;
  const warten = Math.max(0, g.gefasst + NEUFASSEN_MS - Date.now());
  g.neufassen = setTimeout(() => {
    g.neufassen = undefined;
    g.gefasst = Date.now();
    if (g.kanal && g.nachricht) void aendereAlarm({ kanal: g.kanal, nachricht: g.nachricht, titel: TITEL, text: text(g) }).catch(() => false);
  }, warten);
}

export async function POST(request: Request) {
  const leer = new NextResponse(null, { status: 204 });
  let k: Record<string, unknown>;
  try { k = await request.json(); } catch { return leer; }
  const nachricht = kuerze(k.nachricht, 300);
  if (!nachricht) return leer;
  const quelle = kuerze(k.quelle, 200);
  const spur = kuerze(k.spur, 1200);

  // Noch einmal einordnen: neue Faenger schicken nur Eigenes, aeltere alles.
  const einordnung = ordneEin({ nachricht, quelle, spur });
  if (einordnung.herkunft !== 'unser' || k.herkunft === 'fremd') return leer;

  const seite = kuerze(k.seite, 200);
  const pfad = seite.split('?')[0] || '/';
  const ua = kuerze(k.browser, 160);
  const jetzt = Date.now();
  for (const [s, g] of gruppen) if (jetzt - g.erst > GRUPPE_MS) gruppen.delete(s);

  const schluessel = `${nachricht}|${pfad}`;
  const da = gruppen.get(schluessel);
  if (da) {
    da.anzahl += 1;
    da.zuletzt = jetzt;
    da.browser.add(browserKurz(ua));
    neuFassen(da);
    return leer;
  }

  if (jetzt - fensterStart > STUNDE) { fensterStart = jetzt; imFenster = 0; }
  if (imFenster >= 20) return leer;
  imFenster += 1;

  const rahmen = kuerze(k.rahmen, 160) || einordnung.rahmen;
  const g: Gruppe = {
    erst: jetzt, zuletzt: jetzt, anzahl: 1, browser: new Set([browserKurz(ua)]), gefasst: jetzt,
    kopf: [
      `**${nachricht}**`,
      `Origin: our code${rahmen ? ` (\`${rahmen}\`)` : ''} - browser extensions and in-app browser scripts are filtered out`,
      quelle && `Source: \`${quelle}\``,
      `Page: \`${seite}\``,
      `Window: ${kuerze(k.fenster, 20)} · ${ua}`,
    ].filter(Boolean).join('\n'),
    spur: spur ? `\n\`\`\`\n${spur.slice(0, 900)}\n\`\`\`` : '',
  };
  gruppen.set(schluessel, g);
  const r = await schickeAlarm({ titel: TITEL, text: text(g) }).catch(() => null);
  if (r?.ok && r.kanal && r.nachricht) {
    g.kanal = r.kanal;
    g.nachricht = r.nachricht;
    // Kamen waehrend des Sendens schon weitere dazu: gleich nachziehen.
    if (g.anzahl > 1) neuFassen(g);
  }
  return leer;
}
