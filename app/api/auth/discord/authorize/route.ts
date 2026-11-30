import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { holeDienst } from '@/lib/dienstZugaenge';
import { rueckwegVon } from '@/lib/oeffentlicheAdresse';
import { sitzungsDomain } from '@/lib/cookieDomain';
import { merkeVerknuepfen } from '@/lib/dienstVerknuepfen';
import { leseMarke } from '@/lib/discordEpicKonto';

// Der Hinweg zu Discord.
//
// Zwei Dinge waren hier kaputt:
//
//   * Es wurde kein state-Cookie gesetzt. Damit konnte der Rueckweg gar
//     nicht pruefen, ob die Antwort zu dieser Anfrage gehoert - jeder
//     untergeschobene Rueckweg waere durchgegangen.
//   * Die Berechtigung lief durch die Uebersetzungstabelle. Steht dort
//     eines Tages ein Eintrag zu diesem Schluessel, verlangt CompHub bei
//     Discord eine Berechtigung, die es nicht gibt, und die Anmeldung
//     bricht ab. Berechtigungen sind Namen einer fremden Schnittstelle und
//     gehoeren nie uebersetzt.

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Client-Id kommt zur Laufzeit aus der Ablage (oder der Umgebung).
const PFAD = '/api/auth/discord/callback';

function weiterleitung(req: NextRequest) {
  return rueckwegVon(req, PFAD);
}

export async function GET(req: NextRequest) {
  const { id: CLIENT_ID } = await holeDienst('discord');
  if (!CLIENT_ID) {
    return new NextResponse('Discord OAuth ist nicht eingerichtet.', { status: 424 });
  }

  const state = crypto.randomUUID();
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: weiterleitung(req),
    response_type: 'code',
    // "identify" fuer Name und Id, "email" fuer die Adresse, ueber die das
    // Konto gefuehrt wird. Beide als feste Zeichenkette.
    scope: 'identify email',
    state,
    prompt: 'consent',
  });

  const antwort = NextResponse.redirect(
    `https://discord.com/api/oauth2/authorize?${params.toString()}`);
  // Fuer www und die Domain ohne www - der Rueckweg kommt ohne www an.
  // Discord an das angemeldete Konto haengen (?zweck=verknuepfen&zurueck=/cup) - lib/dienstVerknuepfen.
  merkeVerknuepfen(req, antwort, 'discord');
  /*
   * "Connect CompHub account" aus Kategorie CONNECT ACCOUNT (app/api/discord/verbinden, lib/discordVerbinden): ?verbinden=<unterschriebene Marke>. Nur eine
   * gueltige Marke stellt den Rueckweg auf "verbinden" um; sonst wird ein liegengebliebener Merker weggeraeumt.
   */
  const marke = req.nextUrl.searchParams.get('verbinden') ?? '';
  const art = { ...sitzungsDomain(req), httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 600 };
  if (marke && leseMarke(marke)) {
    antwort.cookies.set('discord_oauth_art', 'verbinden-discord', art);
    antwort.cookies.set('discord_verbinden', marke, art);
  } else if (req.cookies.get('discord_oauth_art')?.value === 'verbinden-discord') {
    antwort.cookies.set('discord_oauth_art', '', { ...sitzungsDomain(req), path: '/', maxAge: 0 });
    antwort.cookies.set('discord_verbinden', '', { ...sitzungsDomain(req), path: '/', maxAge: 0 });
  }
  antwort.cookies.set('discord_oauth_state', state, {
    ...sitzungsDomain(req),
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 300,
  });
  return antwort;
}
