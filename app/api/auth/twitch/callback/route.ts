import { NextRequest, NextResponse } from 'next/server';
import { altesHostCookieWeg, sitzungsDomain } from '@/lib/cookieDomain';
import crypto from 'crypto';
import {
  anlegen, merkeAnmeldung, nachDienst, nachEmail, SITZUNG_TAGE, sitzungFuer,
  verknuepfe,
} from '@/lib/konten';
import { ergaenzeAusDienst } from '@/lib/kontoErgaenzen';
import { ueberHttps, vipAus } from '@/lib/vipCookie';
import { zugangTwitchBestaetigen } from '@/lib/vipZugaenge';
import { geraetAus, geraetText } from '@/lib/geraet';
import { schickeAlarm } from '@/lib/discord';
import { holeDienst } from '@/lib/dienstZugaenge';
import { rueckwegVon } from '@/lib/oeffentlicheAdresse';
import { verknuepfeMitSitzung, vergissVerknuepfen, willVerknuepfen } from '@/lib/dienstVerknuepfen';

// Der Rueckweg von Twitch.
//
// Bisher landete man hier im alten VIP-Zugang: die Anmeldung galt nur fuer
// eine kurze Liste freigeschalteter Namen und legte kein CompHub-Konto an.
// Wer sich also "mit Twitch registrieren" wollte, bekam am Ende gar kein
// Konto. Jetzt laeuft es wie bei Google.
//
// Drei Faelle, und die Reihenfolge entscheidet:
//
//   1. Dieses Twitch-Konto ist schon verknuepft -> anmelden.
//   2. Die Adresse gibt es bereits, aber ohne Twitch -> verknuepfen und
//      anmelden. Sonst haette derselbe Mensch zwei Konten, nur weil er
//      einmal ein Passwort und einmal Twitch benutzt hat.
//   3. Weder noch -> Konto anlegen.
//
// Ohne Adresse geht nichts: das Konto wird ueber die E-Mail gefuehrt, und
// eine erfundene Adresse waere schlimmer als eine klare Absage. Twitch gibt
// sie nur mit dem Recht "user:read:email" heraus, das der Hinweg anfordert.

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const COOKIE = 'streamer_dashboard_konto';

/*
 * Der Rueckweg fuer den Tausch des Codes.
 *
 * Er muss Zeichen fuer Zeichen derselbe sein wie der beim Hinweg genannte -
 * die Dienste pruefen das. Deshalb dieselbe Quelle wie dort: dienstWurzel,
 * also die feste oeffentliche Adresse. Aus wurzelVon(req) entstuende hier
 * "www.thecomphub.com", wenn jemand ueber www hereingekommen ist, und der
 * Tausch scheiterte mit "invalid request".
 */

function weiterleitung(req: NextRequest) {
  return rueckwegVon(req, '/api/auth/twitch/callback');
}

/*
 * Zurueck ins Werkzeug - mit einem relativen Ziel.
 *
 * NextResponse.redirect() verlangt eine vollstaendige Adresse und schreibt
 * sie danach auf die Adresse um, unter der der Server lauscht. Hinter dem
 * Tunnel ist das "0.0.0.0:3100": wer sich erfolgreich angemeldet hatte,
 * wurde also auf eine Adresse geschickt, die es nicht gibt - die Anmeldung
 * sah dadurch aus, als waere sie fehlgeschlagen.
 *
 * Ein relatives Ziel loest der Browser gegen die Adresse auf, die er offen
 * hat. Damit landet jeder wieder dort, wo er hergekommen ist.
 */
function zurueck(_req: NextRequest, ziel: string) {
  return new NextResponse(null, { status: 307, headers: { Location: ziel } });
}

export async function GET(req: NextRequest) {
  // Zugangsdaten zur Laufzeit: eingetragen schlaegt Umgebung.
  const { id: CLIENT_ID, secret: CLIENT_SECRET } = await holeDienst('twitch');
  const code = req.nextUrl.searchParams.get('code');
  const state = req.nextUrl.searchParams.get('state');
  const gemerkt = req.cookies.get('twitch_oauth_state')?.value;

  /*
   * Warum kein Code kam.
   *
   * Ohne Code hiess es hier frueher schlicht "abgebrochen" - und das sah aus,
   * als haette der Nutzer selbst abgebrochen. Meistens hat aber der Dienst
   * abgelehnt und den Grund mitgeschickt: ein Rueckweg, der dort nicht
   * eingetragen ist, eine gesperrte Anwendung, eine fehlende Freigabe. Diesen
   * Grund zu verschlucken macht die Fehlersuche unnoetig schwer, deshalb
   * wandert er sichtbar in die Adresse.
   */
  if (!code) {
    const grund = req.nextUrl.searchParams.get('error')
      || req.nextUrl.searchParams.get('error_description') || '';
    const anhang = grund ? `&grund=${encodeURIComponent(grund.slice(0, 200))}` : '';
    return zurueck(req, `/sign-in?fehler=abgebrochen&dienst=twitch${anhang}`);
  }

  /*
   * Der state-Vergleich. Zeitkonstant, damit die Laufzeit nicht verraet, wie
   * weit ein Rateversuch gekommen ist - und beide Werte muessen da sein,
   * sonst wuerde ein fehlendes Cookie den Vergleich ueberspringen.
   */
  if (!state || !gemerkt || state.length !== gemerkt.length
      || !crypto.timingSafeEqual(Buffer.from(state), Buffer.from(gemerkt))) {
    return zurueck(req, '/sign-in?fehler=state');
  }

  try {
    const tokenAntwort = await fetch('https://id.twitch.tv/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        code,
        grant_type: 'authorization_code',
        redirect_uri: weiterleitung(req),
      }),
    });
    if (!tokenAntwort.ok) return zurueck(req, '/sign-in?fehler=token');
    const token = await tokenAntwort.json() as { access_token?: string };
    if (!token.access_token) return zurueck(req, '/sign-in?fehler=token');

    // Twitch verlangt beides: den Schluessel der Anwendung und das Token.
    const nutzerAntwort = await fetch('https://api.twitch.tv/helix/users', {
      headers: {
        Authorization: `Bearer ${token.access_token}`,
        'Client-Id': CLIENT_ID,
      },
    });
    if (!nutzerAntwort.ok) return zurueck(req, '/sign-in?fehler=profil');
    const daten = await nutzerAntwort.json() as {
      data?: Array<{ id?: string; login?: string; display_name?: string; email?: string;
        profile_image_url?: string }>;
    };
    const nutzer = daten.data?.[0];

    /*
     * Das Bot-Konto (app/api/twitch-bot/verbinden): kein Anmelden, sondern die Tokens des Bots ablegen (lib/twitchBot) - nur, wenn der Hinweg vom Admin kam.
     */
    if (req.cookies.get('twitch_oauth_art')?.value === 'bot') {
      const voll = token as { access_token: string; refresh_token?: string; expires_in?: number; scope?: string[] };
      const ziel = req.cookies.get('twitch_bot_zurueck')?.value === 'match-id-chat' ? '/admin/match-id-chat' : '/twitch-bot';
      if (!nutzer?.id || !voll.refresh_token) return zurueck(req, `${ziel}?fehler=bot-token`);
      const { speichereZugang } = await import('@/lib/twitchBot');
      await speichereZugang({
        id: nutzer.id, login: nutzer.login ?? '', access: voll.access_token, refresh: voll.refresh_token,
        bis: Date.now() + (voll.expires_in ?? 3600) * 1000, scopes: voll.scope ?? [], clientId: CLIENT_ID,
      });
      const fertig = zurueck(req, `${ziel}?bot=verbunden`);
      fertig.cookies.set('twitch_oauth_art', '', { path: '/', maxAge: 0 });
      fertig.cookies.set('twitch_bot_zurueck', '', { ...sitzungsDomain(req), path: '/', maxAge: 0 });
      return fertig;
    }
    /*
     * Ein Streamer fuer die TikTok-Clips (app/api/tiktok-clips/verbinden): kein Anmelden, sondern den Kanal mit seinem Token ablegen (lib/tiktokClips) -
     * nur mit gueltigem Link des Admins.
     */
    if (req.cookies.get('twitch_oauth_art')?.value === 'clips') {
      const voll = token as { access_token: string; refresh_token?: string; expires_in?: number };
      const code = req.cookies.get('tiktok_clips_code')?.value ?? '';
      const { einladungGueltig, streamerSpeichern } = await import('@/lib/tiktokClips');
      if (!nutzer?.id || !voll.refresh_token || !(await einladungGueltig(code))) return zurueck(req, '/?tiktok-clips=fehler');
      await streamerSpeichern(code, {
        login: nutzer.login ?? '', id: nutzer.id, name: nutzer.display_name || nutzer.login || '',
        access: voll.access_token, refresh: voll.refresh_token, bis: Date.now() + (voll.expires_in ?? 3600) * 1000,
      });
      const fertig = zurueck(req, '/?tiktok-clips=verbunden');
      fertig.cookies.set('twitch_oauth_art', '', { path: '/', maxAge: 0 });
      fertig.cookies.set('tiktok_clips_code', '', { path: '/', maxAge: 0 });
      return fertig;
    }
    if (!nutzer?.id) return zurueck(req, '/sign-in?fehler=profil');

    /*
     * "Link your Twitch" aus Kategorie CONNECT ACCOUNT (lib/discordVerbinden twitchAusDiscord): kein Anmelden - Twitch an die Discord-Id aus der Marke und an
     * ihr CompHub-Konto, Rolle "Streamer", DM. Danach eine einfache Ergebnisseite.
     */
    if (req.cookies.get('twitch_oauth_art')?.value === 'discord') {
      const [{ twitchAusDiscord }, { ergebnisSeite }] = await Promise.all([import('@/lib/discordVerbinden'), import('@/lib/discordEpicKonto')]);
      const r = await twitchAusDiscord(req.cookies.get('twitch_discord')?.value ?? '', {
        id: nutzer.id, login: nutzer.login ?? '', name: nutzer.display_name || nutzer.login || '',
      });
      const name = r.name.replace(/[<>&"]/g, '');
      const seite = r.stand === 'ok'
        ? ergebnisSeite(true, 'Twitch linked', `Twitch linked as <b>${name}</b>${r.konto ? ` on your CompHub account <b>${r.konto.replace(/[<>&"]/g, '')}</b>` : ''}. You can close this tab - back in Discord you have a DM from CompHub.`)
        : r.stand === 'vergeben'
          ? ergebnisSeite(false, 'Twitch already linked', `The Twitch channel <b>${name}</b> is already linked to another Discord or CompHub account. Unlink it there first (<b>My account</b> in #my-account on the CompHub Discord).`)
          : r.stand === 'verbraucht'
            ? ergebnisSeite(false, 'Link already used', 'Press <b>Link your Twitch</b> in #twitch on the CompHub Discord again for a new link.')
            : r.stand === 'aus'
              ? ergebnisSeite(false, 'Linking is not available', 'Linking accounts is not switched on yet. Please try again later.')
              : r.stand === 'speichern'
                ? ergebnisSeite(false, 'Something went wrong', 'Your link could not be saved just now. Please try again in a minute.')
                : ergebnisSeite(false, 'Link expired', 'This link is only valid for 10 minutes. Press <b>Link your Twitch</b> in #twitch on the CompHub Discord again.');
      for (const n of ['twitch_oauth_art', 'twitch_discord', 'twitch_oauth_state']) seite.cookies.set(n, '', { ...sitzungsDomain(req), path: '/', maxAge: 0 });
      return seite;
    }

    // An das angemeldete Konto haengen statt anmelden (COMPHUB CUP: Streams am Cup-Tag) - lib/dienstVerknuepfen.
    if (willVerknuepfen(req, 'twitch')) {
      const fertig = zurueck(req, await verknuepfeMitSitzung(req, 'twitch', nutzer.id, nutzer.login || nutzer.display_name || ''));
      vergissVerknuepfen(req, fertig, 'twitch');
      fertig.cookies.set('twitch_oauth_state', '', { path: '/', maxAge: 0 });
      return fertig;
    }

    /*
     * Ein VIP-Schluessel wird mit Twitch bestaetigt (app/components/VipFenster): kein Konto anlegen, nur pruefen, ob das Twitch-Konto das ist,
     * das der Zugang verlangt (lib/vipZugaenge, twitchPflicht). Ein anderes Twitch-Konto wird abgewiesen.
     */
    if (req.cookies.get('twitch_oauth_art')?.value === 'vip-pruefung') {
      const vip = vipAus(req.cookies.get('streamer_dashboard_auth')?.value);
      const ergebnis = vip ? await zugangTwitchBestaetigen(vip, nutzer.login ?? '', nutzer.id) : 'nicht-noetig';
      /*
       * Der Betreiber bekommt es sofort auf Discord (#admin-alarm) - mit dem Twitch-Konto, das es versucht hat, und dem Geraet (Betreiber,
       * 2.11.2026: "dann schreibt er mir automatisch ... mit welchem Account"). Gerade der Fehlversuch verraet, wer den Schluessel benutzt.
       */
      if (vip && ergebnis !== 'nicht-noetig') {
        const wer = `${nutzer.display_name || nutzer.login || '?'} (twitch.tv/${nutzer.login ?? '?'}, Twitch-Id ${nutzer.id})`;
        const womit = geraetText(geraetAus(req.headers)) || 'unbekannt';
        void schickeAlarm(ergebnis === 'ok'
          ? { titel: `Schlüssel ${vip}: mit Twitch bestätigt`, text: `Der Schlüssel **${vip}** wurde mit dem richtigen Twitch-Konto bestätigt und ist wieder aktiv.\n\nTwitch: ${wer}\nGerät: ${womit}` }
          : { titel: `Schlüssel ${vip}: falsches Twitch-Konto`, text: `Jemand mit dem Schlüssel **${vip}** hat sich mit einem anderen Twitch-Konto bestätigen wollen. Der Schlüssel bleibt pausiert.\n\nTwitch: ${wer}\nGerät: ${womit}` })
          .catch(() => undefined);
      }
      const fertig = zurueck(req, ergebnis === 'ok' ? '/?twitch=bestaetigt' : ergebnis === 'falsches-konto' ? '/?twitch=falsches-konto' : '/');
      fertig.cookies.set('twitch_oauth_art', '', { path: '/', maxAge: 0 });
      fertig.cookies.set('twitch_oauth_state', '', { path: '/', maxAge: 0 });
      return fertig;
    }

    // Wer die Freigabe fuer die Adresse verweigert, kann kein Konto bekommen.
    // Das wird gesagt, statt eine Adresse zu erfinden.
    if (!nutzer.email) return zurueck(req, '/sign-in?fehler=keine-email');

    // 1. Schon verknuepft?
    let konto = await nachDienst('twitch', nutzer.id);

    // 2. Adresse bekannt, aber ohne Twitch?
    if (!konto) {
      const vorhanden = await nachEmail(nutzer.email);
      if (vorhanden) konto = await verknuepfe(vorhanden.id, 'twitch', nutzer.id);
    }

    // 3. Neu.
    if (!konto) {
      const ergebnis = await anlegen({
        email: nutzer.email,
        name: nutzer.display_name || nutzer.login || nutzer.email.split('@')[0],
        dienst: { art: 'twitch', id: nutzer.id },
      });
      if ('fehler' in ergebnis) return zurueck(req, '/sign-in?fehler=konto');
      konto = ergebnis.konto;
    }

    await merkeAnmeldung(konto.id);
    // Was Twitch ohnehin mitliefert, gleich ins Profil - aber nur, wo dort
    // noch nichts steht. Siehe lib/kontoErgaenzen.ts.
    await ergaenzeAusDienst(konto.id, {
      netz: 'twitch',
      name: nutzer.login || nutzer.display_name,
      bildUrl: nutzer.profile_image_url,
    });
    const antwort = zurueck(req, '/account?willkommen=1');
    altesHostCookieWeg(antwort, req, COOKIE);
    antwort.cookies.set(COOKIE, sitzungFuer(konto.id), {
      ...sitzungsDomain(req),
      httpOnly: true, sameSite: 'lax', path: '/',
      secure: ueberHttps(req),
      maxAge: SITZUNG_TAGE * 24 * 3600,
    });
    antwort.cookies.set('twitch_oauth_state', '', { path: '/', maxAge: 0 });
    return antwort;
  } catch {
    return zurueck(req, '/sign-in?fehler=unerwartet');
  }
}
