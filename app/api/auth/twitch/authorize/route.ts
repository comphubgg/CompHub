import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { t } from "@/app/lib/i18n";
import { holeDienst } from '@/lib/dienstZugaenge';
import { rueckwegVon } from '@/lib/oeffentlicheAdresse';
import { sitzungsDomain } from '@/lib/cookieDomain';
import { merkeVerknuepfen } from '@/lib/dienstVerknuepfen';
import { leseMarke } from '@/lib/discordEpicKonto';

/*
 * Bei jeder Anfrage neu ausfuehren.
 *
 * Ohne das wertet Next die Route beim Bauen einmal aus und liefert danach
 * immer dieselbe Antwort. Beim Abmelden wurde so die Adresse des Bauvorgangs
 * eingebacken - jeder landete auf "https://0.0.0.0:3100/login", einer Adresse,
 * die es nicht gibt. Wo die Antwort von der Anfrage abhaengt, muss sie auch
 * bei jeder Anfrage entstehen.
 */
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';


// Client-Id kommt zur Laufzeit aus der Ablage (oder der Umgebung).
const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "";

function getRedirectUri(req: NextRequest) {
  return rueckwegVon(req, '/api/auth/twitch/callback');
}

export async function GET(req: NextRequest) {
  const { id: TWITCH_CLIENT_ID } = await holeDienst('twitch');
  if (!TWITCH_CLIENT_ID) {
    return new NextResponse(t('twitch_oauth_ist_nicht_konfiguriert', 'Twitch OAuth ist nicht konfiguriert.'), { status: 424 });
  }

  const state = crypto.randomUUID();
  const redirectUri = getRedirectUri(req);
  const params = new URLSearchParams({
    client_id: TWITCH_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "user:read:email",
    state,
    force_verify: "true",
  });

  const twitchUrl = `https://id.twitch.tv/oauth2/authorize?${params.toString()}`;
  const response = NextResponse.redirect(twitchUrl);
  // Bestaetigung eines VIP-Schluessels mit Twitch (app/components/VipFenster) statt einer Anmeldung - der Rueckweg erkennt es am Cookie.
  if (req.nextUrl.searchParams.get('zweck') === 'vip') {
    response.cookies.set('twitch_oauth_art', 'vip-pruefung', {
      ...sitzungsDomain(req), httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 300,
    });
  }
  // Fuer die ganze Domain: der Rueckweg kommt ueber thecomphub.com ohne www (lib/oeffentlicheAdresse).
  // Twitch an das angemeldete Konto haengen (?zweck=verknuepfen&zurueck=/cup) - lib/dienstVerknuepfen.
  merkeVerknuepfen(req, response, 'twitch');
  /*
   * "Link your Twitch" aus Kategorie CONNECT ACCOUNT (lib/discordVerbinden): ?discord=<unterschriebene Marke>. Nur eine gueltige Marke stellt den Rueckweg auf
   * "discord" um (Twitch an die Discord-Id und das CompHub-Konto, kein Anmelden); sonst wird ein liegengebliebener Merker weggeraeumt.
   */
  const marke = req.nextUrl.searchParams.get('discord') ?? '';
  const dom = sitzungsDomain(req);
  if (marke && leseMarke(marke)) {
    const art = { ...dom, httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 600 };
    response.cookies.set('twitch_oauth_art', 'discord', art);
    response.cookies.set('twitch_discord', marke, art);
  } else if (req.cookies.get('twitch_oauth_art')?.value === 'discord') {
    response.cookies.set('twitch_oauth_art', '', { ...dom, path: '/', maxAge: 0 });
    response.cookies.set('twitch_discord', '', { ...dom, path: '/', maxAge: 0 });
  }
  response.cookies.set("twitch_oauth_state", state, {
    ...sitzungsDomain(req),
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 300,
  });

  return response;
}
