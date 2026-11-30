import { NextRequest, NextResponse } from 'next/server';
import { altesHostCookieWeg, sitzungsDomain } from '@/lib/cookieDomain';
import crypto from 'crypto';
import {
  anlegen, merkeAnmeldung, nachDienst, nachEmail, SITZUNG_TAGE, sitzungFuer,
  verknuepfe,
} from '@/lib/konten';
import { ergaenzeAusDienst } from '@/lib/kontoErgaenzen';
import { ueberHttps } from '@/lib/vipCookie';
import { holeDienst } from '@/lib/dienstZugaenge';
import { rueckwegVon } from '@/lib/oeffentlicheAdresse';
import { verknuepfeMitSitzung, vergissVerknuepfen, willVerknuepfen } from '@/lib/dienstVerknuepfen';

// Der Rueckweg von Discord.
//
// Wie bei Twitch fuehrte dieser Weg bisher in den alten VIP-Zugang und legte
// kein CompHub-Konto an. Jetzt laeuft er wie Google und Twitch.
//
// Drei Faelle, und die Reihenfolge entscheidet:
//
//   1. Dieses Discord-Konto ist schon verknuepft -> anmelden.
//   2. Die Adresse gibt es bereits, aber ohne Discord -> verknuepfen und
//      anmelden.
//   3. Weder noch -> Konto anlegen.
//
// Discord gibt die Adresse mit dem Recht "email" heraus und sagt dazu, ob
// sie bestaetigt ist. Eine unbestaetigte wird abgelehnt: sonst koennte
// jemand ein Discord-Konto mit fremder Adresse anlegen und darueber an ein
// CompHub-Konto kommen, das dieser Adresse gehoert.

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
  // Derselbe Rueckweg wie beim Anmelden (ohne www, siehe lib/oeffentlicheAdresse EINGETRAGEN) - sonst lehnt Discord den Tausch ab.
  return rueckwegVon(req, '/api/auth/discord/callback');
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
  const { id: CLIENT_ID, secret: CLIENT_SECRET } = await holeDienst('discord');
  const code = req.nextUrl.searchParams.get('code');
  const state = req.nextUrl.searchParams.get('state');
  const gemerkt = req.cookies.get('discord_oauth_state')?.value;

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
    return zurueck(req, `/sign-in?fehler=abgebrochen&dienst=discord${anhang}`);
  }

  if (!state || !gemerkt || state.length !== gemerkt.length
      || !crypto.timingSafeEqual(Buffer.from(state), Buffer.from(gemerkt))) {
    return zurueck(req, '/sign-in?fehler=state');
  }

  try {
    const tokenAntwort = await fetch('https://discord.com/api/oauth2/token', {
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

    /*
     * Ein Pro tritt dem CompHub-Discord bei (app/api/pov/discord-beitritt, Cookie discord_oauth_art=pro): kein Anmelden - der Bot holt ihn auf den Server,
     * gibt die Rollen und legt seinen Kanal mit den Anmeldedaten an (lib/discord proBeitreten).
     */
    if (req.cookies.get('discord_oauth_art')?.value === 'pro') {
      const ich = await (await import('@/lib/pov')).wer();
      const daten = await (await import('@/lib/povVip')).zugangVon(ich);
      const nutzer = await (await fetch('https://discord.com/api/users/@me', { headers: { Authorization: `Bearer ${token.access_token}` } })).json().catch(() => null) as { id?: string } | null;
      if (!daten || !nutzer?.id || ich.rolle !== 'pro') return zurueck(req, '/pov?discord=fehler');
      const { proBeitreten } = await import('@/lib/discord');
      const r = await proBeitreten({ discordId: nutzer.id, zugangToken: token.access_token, name: ich.name, login: daten.login, passwort: daten.passwort, chef: daten.chef, link: daten.link });
      if (r.ok) {
        // Das Discord-Konto am Pro-Eintrag merken: so sieht CompHub, wann er in einem Sprachkanal streamt (lib/povDiscord), und der News-Schalter weiss, wen er meint.
        const { liesPros, schreibePros } = await import('@/lib/pov');
        const pros = await liesPros();
        const eintrag = pros[ich.idents[0] ?? ''];
        if (eintrag) { eintrag.discordId = nutzer.id; eintrag.aktualisiert = Date.now(); await schreibePros(pros); }
      }
      const fertig = zurueck(req, r.ok ? '/pov?discord=ok' : '/pov?discord=fehler');
      fertig.cookies.set('discord_oauth_art', '', { path: '/', maxAge: 0 });
      return fertig;
    }

    const nutzerAntwort = await fetch('https://discord.com/api/users/@me', {
      headers: { Authorization: `Bearer ${token.access_token}` },
    });
    if (!nutzerAntwort.ok) return zurueck(req, '/sign-in?fehler=profil');
    const nutzer = await nutzerAntwort.json() as {
      id?: string; username?: string; global_name?: string;
      email?: string; verified?: boolean; avatar?: string | null;
    };
    if (!nutzer.id) return zurueck(req, '/sign-in?fehler=profil');

    /*
     * "Connect CompHub account" aus Kategorie CONNECT ACCOUNT (app/api/discord/verbinden): dieselbe Anmeldung wie sonst (Konto mit diesem Discord, sonst
     * dieselbe Adresse, sonst neu) - aber nur, wenn das angemeldete Discord-Konto das aus der Marke ist. Danach Rolle "CompHub Account" und DM
     * (lib/discordVerbinden nachKontoVerbunden), angemeldet ist er auf der Seite auch.
     */
    if (req.cookies.get('discord_oauth_art')?.value === 'verbinden-discord') {
      const { leseMarke, markeEinloesen, ergebnisSeite } = await import('@/lib/discordEpicKonto');
      const marke = req.cookies.get('discord_verbinden')?.value ?? '';
      const m = leseMarke(marke);
      const aufraeumen = (r: NextResponse) => {
        for (const n of ['discord_oauth_art', 'discord_verbinden', 'discord_oauth_state']) r.cookies.set(n, '', { ...sitzungsDomain(req), path: '/', maxAge: 0 });
        return r;
      };
      if (!m) return aufraeumen(ergebnisSeite(false, 'Link expired', 'This link is only valid for 10 minutes and works once. Press <b>Connect CompHub account</b> in #comphub-account on the CompHub Discord again.'));
      if (m.discordId !== nutzer.id) {
        return aufraeumen(ergebnisSeite(false, 'Different Discord account',
          'You signed in with a different Discord account than the one that pressed the button. Sign in with the same Discord account, or log out of Discord in this browser first.'));
      }
      let konto = await nachDienst('discord', nutzer.id);
      if (!konto) {
        if (!nutzer.email || nutzer.verified === false) {
          return aufraeumen(ergebnisSeite(false, 'No verified email on Discord',
            'Discord did not share a verified email address, so no CompHub account can be created. Verify your email on Discord - or sign in on thecomphub.com with your existing account and press the button again.'));
        }
        const vorhanden = await nachEmail(nutzer.email);
        if (vorhanden) konto = await verknuepfe(vorhanden.id, 'discord', nutzer.id);
      }
      if (!konto) {
        const ergebnis = await anlegen({
          email: nutzer.email!,
          name: nutzer.global_name || nutzer.username || nutzer.email!.split('@')[0],
          dienst: { art: 'discord', id: nutzer.id },
        });
        if ('fehler' in ergebnis) return aufraeumen(ergebnisSeite(false, 'Something went wrong', 'Your CompHub account could not be created just now. Please try again in a minute.'));
        konto = ergebnis.konto;
      }
      if (konto.gesperrt) return aufraeumen(ergebnisSeite(false, 'Account locked', 'This CompHub account is locked.'));
      const e = await markeEinloesen(marke);
      if ('grund' in e) return aufraeumen(ergebnisSeite(false, 'Link already used', 'Press <b>Connect CompHub account</b> in #comphub-account on the CompHub Discord again for a new link.'));
      await merkeAnmeldung(konto.id);
      await ergaenzeAusDienst(konto.id, {
        netz: 'discord',
        name: nutzer.username || nutzer.global_name,
        bildUrl: nutzer.avatar ? `https://cdn.discordapp.com/avatars/${nutzer.id}/${nutzer.avatar}.png?size=256` : undefined,
      });
      try { await (await import('@/lib/discordVerbinden')).nachKontoVerbunden(nutzer.id, konto); } catch { /* die Verbindung steht trotzdem */ }
      const fertig = aufraeumen(ergebnisSeite(true, 'Connected to CompHub',
        `Connected to <b>${konto.name.replace(/[<>&"]/g, '')}</b>. You can close this tab - back in Discord you have the CompHub Account role and a DM.`,
        '<a class="k z" href="/account">Open my CompHub account</a>'));
      altesHostCookieWeg(fertig, req, COOKIE);
      fertig.cookies.set(COOKIE, sitzungFuer(konto.id), {
        ...sitzungsDomain(req), httpOnly: true, sameSite: 'lax', path: '/', secure: ueberHttps(req), maxAge: SITZUNG_TAGE * 24 * 3600,
      });
      return fertig;
    }

    // An das angemeldete Konto haengen statt anmelden (COMPHUB CUP: DM bei der Auswahl) - lib/dienstVerknuepfen.
    if (willVerknuepfen(req, 'discord')) {
      const fertig = zurueck(req, await verknuepfeMitSitzung(req, 'discord', nutzer.id, nutzer.username || nutzer.global_name || ''));
      vergissVerknuepfen(req, fertig, 'discord');
      fertig.cookies.set('discord_oauth_state', '', { path: '/', maxAge: 0 });
      return fertig;
    }
    if (!nutzer.email) return zurueck(req, '/sign-in?fehler=keine-email');
    if (nutzer.verified === false) {
      return zurueck(req, '/sign-in?fehler=email-unbestaetigt');
    }

    // 1. Schon verknuepft?
    let konto = await nachDienst('discord', nutzer.id);

    // 2. Adresse bekannt, aber ohne Discord?
    if (!konto) {
      const vorhanden = await nachEmail(nutzer.email);
      if (vorhanden) konto = await verknuepfe(vorhanden.id, 'discord', nutzer.id);
    }

    // 3. Neu.
    if (!konto) {
      const ergebnis = await anlegen({
        email: nutzer.email,
        name: nutzer.global_name || nutzer.username || nutzer.email.split('@')[0],
        dienst: { art: 'discord', id: nutzer.id },
      });
      if ('fehler' in ergebnis) return zurueck(req, '/sign-in?fehler=konto');
      konto = ergebnis.konto;
    }

    await merkeAnmeldung(konto.id);
    // Dasselbe wie bei Twitch: Name und Bild uebernehmen, wo nichts steht.
    await ergaenzeAusDienst(konto.id, {
      netz: 'discord',
      name: nutzer.username || nutzer.global_name,
      bildUrl: nutzer.avatar
        ? `https://cdn.discordapp.com/avatars/${nutzer.id}/${nutzer.avatar}.png?size=256`
        : undefined,
    });
    const antwort = zurueck(req, '/account?willkommen=1');
    altesHostCookieWeg(antwort, req, COOKIE);
    antwort.cookies.set(COOKIE, sitzungFuer(konto.id), {
      ...sitzungsDomain(req),
      httpOnly: true, sameSite: 'lax', path: '/',
      secure: ueberHttps(req),
      maxAge: SITZUNG_TAGE * 24 * 3600,
    });
    antwort.cookies.set('discord_oauth_state', '', { path: '/', maxAge: 0 });
    return antwort;
  } catch {
    return zurueck(req, '/sign-in?fehler=unerwartet');
  }
}
