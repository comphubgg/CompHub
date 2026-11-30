import type { NextRequest, NextResponse } from 'next/server';
import { aendern, kontoAus, nachDienst, nachId, verknuepfe } from '@/lib/konten';
import { sitzungsDomain } from '@/lib/cookieDomain';

/*
 * Twitch oder Discord an das Konto haengen, mit dem man gerade angemeldet ist (COMPHUB CUP, 30.11.2026).
 *
 * Bisher konnte man sich mit Twitch/Discord nur anmelden oder registrieren: verknuepft wurde allein ueber dieselbe
 * E-Mail-Adresse. Wer sein CompHub-Konto mit einer anderen Adresse hat, bekam so ein zweites Konto. Fuer den Cup
 * (Streams am Cup-Tag, DM bei der Auswahl) braucht es den Dienst am vorhandenen Konto.
 *
 * Hinweg: /api/auth/<dienst>/authorize?zweck=verknuepfen&zurueck=/cup setzt <dienst>_oauth_art=verknuepfen und dienst_rueck.
 * Rueckweg: die Callback-Route ruft verknuepfeMitSitzung, bevor sie anmeldet oder ein Konto anlegt.
 */

export const VERKNUEPFEN = 'verknuepfen';
const RUECK = 'dienst_rueck';

const sichererPfad = (p: string | null | undefined) => (p && /^\/[a-z0-9/_-]*$/i.test(p) && !p.startsWith('//') ? p : '');

/** Am Hinweg: merken, dass verknuepft wird und wohin es zurueckgeht. */
export function merkeVerknuepfen(req: NextRequest, antwort: NextResponse, dienst: 'twitch' | 'discord'): void {
  if (req.nextUrl.searchParams.get('zweck') !== VERKNUEPFEN) {
    // Ein liegengebliebener Merker (abgebrochenes Verknuepfen) darf eine gewoehnliche Anmeldung nicht zum Verknuepfen machen.
    if (willVerknuepfen(req, dienst)) vergissVerknuepfen(req, antwort, dienst);
    return;
  }
  const art = { ...sitzungsDomain(req), httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 600 };
  antwort.cookies.set(`${dienst}_oauth_art`, VERKNUEPFEN, art);
  antwort.cookies.set(RUECK, sichererPfad(req.nextUrl.searchParams.get('zurueck')) || '/account', art);
}

export function willVerknuepfen(req: NextRequest, dienst: 'twitch' | 'discord'): boolean {
  return req.cookies.get(`${dienst}_oauth_art`)?.value === VERKNUEPFEN;
}

/**
 * Am Rueckweg: den Dienst an das angemeldete Konto haengen. Gibt das Ziel zurueck (…?twitch=verknuepft | anderes-konto | abgemeldet).
 * Gehoert das Dienstkonto schon einem anderen CompHub-Konto, wird nichts umgehaengt - das klaert der Admin.
 */
export async function verknuepfeMitSitzung(
  req: NextRequest, dienst: 'twitch' | 'discord', fremdeId: string, name: string,
): Promise<string> {
  const rueck = sichererPfad(req.cookies.get(RUECK)?.value) || '/account';
  const mit = (wert: string) => `${rueck}${rueck.includes('?') ? '&' : '?'}${dienst}=${wert}`;
  const kontoId = kontoAus(req.cookies.get('streamer_dashboard_konto')?.value);
  const konto = kontoId ? await nachId(kontoId) : null;
  if (!konto || konto.gesperrt) return mit('abgemeldet');
  const anderes = await nachDienst(dienst, fremdeId);
  if (anderes && anderes.id !== konto.id) return mit('anderes-konto');
  await verknuepfe(konto.id, dienst, fremdeId);
  const sauber = name.trim().replace(/^@/, '').slice(0, 60);
  if (sauber) await aendern(konto.id, { dienstNamen: { ...(konto.dienstNamen ?? {}), [dienst]: sauber } });
  return mit('verknuepft');
}

/** Die Merker vom Hinweg wieder weg. */
export function vergissVerknuepfen(req: NextRequest, antwort: NextResponse, dienst: 'twitch' | 'discord'): void {
  for (const n of [`${dienst}_oauth_art`, RUECK]) antwort.cookies.set(n, '', { ...sitzungsDomain(req), path: '/', maxAge: 0 });
}
