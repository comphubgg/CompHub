import crypto from 'crypto';
import { NextRequest, NextResponse, after } from 'next/server';
import {
  wechsleSchluessel, setzeSchluessel, zugangNach,
} from '@/lib/vipZugaenge';
import { darfEinstellen, dashboardNachricht, sendeTest, setzeKanal } from '@/lib/discordGilden';
import { liesPros } from '@/lib/pov';
import { einladungFuer, einladungZurueckziehenNach } from '@/lib/povVip';
import {
  beitragEinbettung, gemerkterKanal, schickeSchluessel,
  ticketOeffnen, ticketSchliessen,
  zugangFormular, zugangAnfrage, zugangEntscheiden, darfEntscheiden, vipEntwurf,
  anfrageAusNachricht, zugangChat, zugangNachricht, zugangLoeschen, zugangStufe,
  chatErstellen, nachrichtAnMitglied, dmsSpiegeln, alsCompHub, vorlagenText, zeitraumVon, VORLAGEN,
  type KnopfNachricht, proPanel, proPanelInhalt, discordIntern,
} from '@/lib/discord';
import { verknuepfungVon } from '@/lib/discordEpicKonto';
import {
  STATS_KANAL, STATS_NAMEN, statsAntwort, cupAntwort, hilfeAntwort, cupVorschlaege, spielerVorschlaege, trennenAntwort,
  verknuepfenAnleitung, UEBERALL_BEFEHLE, type Antwort,
} from '@/lib/discordStats';

/*
 * Knopfdruecke aus Discord.
 *
 * Discord liefert jeden Klick auf einen Knopf als HTTP-Anfrage an eine
 * Adresse, die in der Anwendung hinterlegt ist ("Interactions Endpoint URL").
 * Diese Route ist diese Adresse. Sie beantwortet drei Dinge:
 *
 *   - den Anklopfversuch (Typ 1), mit dem Discord prueft, ob hier etwas
 *     antwortet,
 *   - den Knopf "Auf Deutsch lesen" unter den Aushaengen,
 *   - den Knopf "Generate a new key" unter einer Schluesselnachricht.
 *
 * ------------------------------------------------------------ Echtheit
 *
 * Die Adresse ist oeffentlich, jeder kann sie aufrufen. Massgeblich ist
 * deshalb allein die Unterschrift: Discord unterschreibt jede Anfrage mit
 * seinem Ed25519-Schluessel, und ohne gueltige Unterschrift wird hier nichts
 * getan. Ohne den oeffentlichen Schluessel in DISCORD_PUBLIC_KEY kann nichts
 * geprueft werden - dann lehnt diese Route jede Anfrage ab, und die Knoepfe
 * erscheinen gar nicht erst (siehe knoepfeMoeglich in lib/discord.ts).
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Wie alt eine Anfrage sein darf, bevor sie als Wiedereinspielung gilt. */
const HOECHSTENS_ALT_MS = 5 * 60 * 1000;

/**
 * Den rohen Schluessel in eine Form bringen, die Node versteht.
 *
 * Discord nennt den oeffentlichen Schluessel als zweiunddreissig Bytes in
 * Hex. Node will ihn als SPKI; der Vorsatz davor ist fuer Ed25519 immer
 * derselbe und sagt nichts weiter als "was folgt, ist ein Ed25519-Schluessel".
 */
function alsSchluessel(hex: string) {
  const roh = Buffer.from(hex, 'hex');
  if (roh.length !== 32) throw new Error('Der öffentliche Schlüssel ist keine 32 Bytes.');
  const vorsatz = Buffer.from('302a300506032b6570032100', 'hex');
  return crypto.createPublicKey({
    key: Buffer.concat([vorsatz, roh]), format: 'der', type: 'spki',
  });
}

function unterschriftStimmt(roh: string, signatur: string, zeit: string): boolean {
  const oeffentlich = process.env.DISCORD_PUBLIC_KEY;
  if (!oeffentlich || !signatur || !zeit) return false;
  try {
    return crypto.verify(
      null, Buffer.from(zeit + roh, 'utf8'),
      alsSchluessel(oeffentlich), Buffer.from(signatur, 'hex'));
  } catch {
    return false;
  }
}

/**
 * Ist der Endpunkt bereit?
 *
 * Ein Aufruf ohne Unterschrift wird - richtigerweise - immer abgewiesen, auch
 * wenn alles eingerichtet ist. Damit laesst sich von aussen nicht
 * unterscheiden, ob der oeffentliche Schluessel fehlt oder ob bloss niemand
 * unterschrieben hat. Genau diese Frage beantwortet dieser Weg, und sonst
 * keine: er sagt ja oder nein und nennt den Schluessel nicht.
 *
 * Im Browser aufrufbar: https://www.thecomphub.com/api/discord/interaktion
 */
export async function GET() {
  return NextResponse.json({
    bereit: Boolean(process.env.DISCORD_PUBLIC_KEY),
    hinweis: process.env.DISCORD_PUBLIC_KEY
      ? 'Der öffentliche Schlüssel liegt vor. Discord kann die Adresse jetzt prüfen.'
      : 'DISCORD_PUBLIC_KEY fehlt in dieser Umgebung — Discord wird die Adresse abweisen.',
  });
}

/**
 * Eine verzoegerte Antwort (Typ 5) nachtragen. Lehnt Discord sie ab (z. B. ein Bild, das es nicht laden will), ohne Bilder, notfalls ein Satz -
 * sonst bliebe "is thinking..." stehen.
 */
async function nachtragen(appId: string | undefined, token: string | undefined, inhalt: Antwort): Promise<void> {
  if (!appId || !token) return;
  const schick = (x: Antwort) => fetch(`https://discord.com/api/v10/webhooks/${appId}/${token}/messages/@original`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: '', embeds: [], components: [], ...x, allowed_mentions: { parse: [] } }),
  }).catch(() => null);
  const r = await schick(inhalt);
  if (r && !r.ok) {
    console.error(`[discord] Nachtrag abgelehnt (HTTP ${r.status}) ${(await r.text().catch(() => '')).slice(0, 300)}`);
    const r2 = await schick({ ...inhalt, embeds: (inhalt.embeds ?? []).map((e) => ({ ...e, thumbnail: undefined })) });
    if (r2 && !r2.ok) await schick({ content: 'The answer could not be shown here - please open thecomphub.com.', components: inhalt.components });
  }
}

/** Eine Antwort, die nur der sieht, der gedrueckt hat. */
const nurFuerIhn = (text: string) => NextResponse.json({
  type: 4, data: { content: text, flags: 64 },
});

export async function POST(request: NextRequest) {
  /*
   * Der Text der Anfrage, unveraendert.
   *
   * Unterschrieben ist genau diese Zeichenfolge. Erst durch JSON.parse und
   * dann wieder zurueck ergibt sich eine andere - und die Pruefung schlaege
   * immer fehl.
   */
  const roh = await request.text();
  const signatur = request.headers.get('x-signature-ed25519') ?? '';
  const zeit = request.headers.get('x-signature-timestamp') ?? '';

  if (!unterschriftStimmt(roh, signatur, zeit)) {
    return new NextResponse('invalid request signature', { status: 401 });
  }
  const sekunden = Number(zeit);
  if (!Number.isFinite(sekunden)
    || Math.abs(Date.now() - sekunden * 1000) > HOECHSTENS_ALT_MS) {
    return new NextResponse('stale request', { status: 401 });
  }

  let d: {
    type?: number;
    application_id?: string;
    token?: string;
    channel_id?: string;
    /** Der Kanal, in dem der Befehl kam (Discord schickt ihn mit - Name fuer die Pruefung auf #check-stats). */
    channel?: { id?: string; name?: string; parent_id?: string };
    guild_id?: string;
    /*
     * Wer gedrueckt hat.
     *
     * In einem Server steht die Person unter "member", in einer
     * Direktnachricht unter "user" - unsere Knoepfe stehen nur in Kanaelen,
     * aber beides zu lesen kostet nichts.
     */
    member?: { user?: { id?: string; username?: string; global_name?: string }; roles?: string[]; permissions?: string };
    /** Die Nachricht, an der der Knopf haengt (auch beim Eingabefenster dazu). */
    message?: KnopfNachricht;
    user?: { id?: string; username?: string; global_name?: string };
    data?: {
      custom_id?: string;
      /** Slash-Befehl: Name und Optionen. */
      name?: string;
      options?: Array<{ name: string; value?: string; focused?: boolean }>;
      /*
       * Was in einem Eingabefenster stand.
       *
       * Discord schachtelt es doppelt: eine Zeile je Reihe, darin die
       * einzelnen Felder. Wir haben genau ein Feld, also genuegt das erste.
       */
      components?: Array<{
        components?: Array<{ custom_id?: string; value?: string }>;
        /*
         * Seit dem Label (Typ 18, im VIP-Formular seit 28.11.2026) steht das Feld einzeln unter "component" - ein
         * Textfeld mit value, eine Checkbox-Gruppe oder Auswahl mit values, eine einzelne Checkbox mit value true/false.
         */
        component?: { custom_id?: string; value?: string | boolean | null; values?: string[] };
      }>;
      /** Was in einer Auswahlliste angeklickt wurde. */
      values?: string[];
    };
  };
  try {
    d = JSON.parse(roh);
  } catch {
    return new NextResponse('bad body', { status: 400 });
  }

  // Typ 1: Discord klopft nur an.
  if (d.type === 1) return NextResponse.json({ type: 1 });

  /*
   * Rollen nachziehen (lib/discordVerbinden): wer auf CompHub schon ein Konto mit Discord (oder Epic/Twitch) hat, bekommt bei der naechsten
   * Interaktion mit dem Bot "CompHub Account" usw. - nach der Antwort, hoechstens alle 30 Minuten je Person.
   */
  if (d.member?.user?.id && d.guild_id === discordIntern.SERVER) {
    const wer = d.member.user.id; const hat = d.member.roles ?? [];
    after(async () => { try { await (await import('@/lib/discordVerbinden')).rollenBeiInteraktion(wer, hat); } catch { /* beim naechsten Mal */ } });
  }

  /* ------------------------------------- /stats, /cup, /help (oeffentlich, #check-stats) */
  /*
   * Vorschlaege beim Tippen (Typ 4): muessen innerhalb von drei Sekunden da sein - lib/discordStats gibt sich
   * dafuer selbst eine Frist und antwortet notfalls mit einer leeren Liste.
   */
  if (d.type === 4 && STATS_NAMEN.has(String(d.data?.name ?? ''))) {
    const feld = (d.data?.options ?? []).find((o) => o.focused);
    const q = String(feld?.value ?? '');
    let choices: Array<{ name: string; value: string }> = [];
    try {
      let spieler = d.data?.name === 'stats' ? String((d.data?.options ?? []).find((o) => o.name === 'player')?.value ?? '') : '';
      // Ohne player: die Cups des verknuepften Epic-Kontos (/link-account) - mit kurzer Frist, die Vorschlaege haben drei Sekunden.
      const wer = String((d.member?.user ?? d.user)?.id ?? '');
      if (d.data?.name === 'stats' && !spieler.trim() && wer && feld?.name === 'cup') {
        const ich = await Promise.race([verknuepfungVon(wer).catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 400))]);
        if (ich) spieler = ich.epicId;
      }
      choices = feld?.name === 'player' ? await spielerVorschlaege(q) : await cupVorschlaege(q, spieler);
    } catch { /* leere Liste */ }
    return NextResponse.json({ type: 8, data: { choices } });
  }
  if (d.type === 2 && STATS_NAMEN.has(String(d.data?.name ?? ''))) {
    /*
     * Nur in #check-stats (der Kanal ist nur fuer Befehle da); Admins ueberall. Gesucht wird ueber den Kern
     * des Namens - "📈-check-stats" und "check-stats" sind derselbe Kanal.
     */
    const kanalName = String(d.channel?.name ?? '').toLowerCase().replace(/^[^a-z0-9]+/, '');
    let admin = false;
    try { admin = (BigInt(d.member?.permissions ?? '0') & 8n) === 8n; } catch { /* kein Admin */ }
    if (!admin && kanalName !== STATS_KANAL && !UEBERALL_BEFEHLE.includes(String(d.data?.name))) return nurFuerIhn(`Use this in #📈-${STATS_KANAL}.`);
    // /help: derselbe Leitfaden, der in #check-stats angeheftet ist - nur fuer den Fragenden (flags 64).
    if (d.data?.name === 'help') return NextResponse.json({ type: 4, data: { ...hilfeAntwort(), flags: 64, allowed_mentions: { parse: [] } } });

    const opt = Object.fromEntries((d.data?.options ?? []).map((o) => [o.name, String(o.value ?? '')]));
    const befehl = d.data?.name;
    const nutzer = String((d.member?.user ?? d.user)?.id ?? '');
    // /link-account: sofort der Knopf zur Epic-Anmeldung (nur fuer den Fragenden).
    if (befehl === 'link-account') {
      return NextResponse.json({ type: 4, data: { ...(await verknuepfenAnleitung(nutzer)), flags: 64, allowed_mentions: { parse: [] } } });
    }
    /*
     * /stats ohne cup: das Fortnite-Profil (lib/discordProfil, Betreiber 30.11.2026) - ueberall, fuer alle sichtbar, mit only_me nur fuer ihn.
     * Erst bestaetigen (Typ 5, Discord gibt drei Sekunden), dann nachtragen. Je Nutzer eine Anfrage in 10 Sekunden.
     */
    if (befehl === 'stats' && !opt.cup) {
      const { wartenNoch, profilAntwort } = await import('@/lib/discordProfil');
      const warten = wartenNoch(nutzer);
      if (warten) return nurFuerIhn(`⏳ One stats lookup every 10 seconds - try again in ${warten}s.`);
      after(async () => {
        await nachtragen(d.application_id, d.token, await profilAntwort(nutzer, opt.player ?? '').catch((e) => {
          console.error('[discord] /stats Profil gescheitert:', (e as Error).message);
          return { content: 'Something went wrong while loading the stats - please try again in a minute.' };
        }));
      });
      return NextResponse.json({ type: 5, data: opt.only_me === 'true' ? { flags: 64 } : {} });
    }
    // Mit cup: ein Cup ausfuehrlich - erst bestaetigen ("CompHub is thinking ...", nur fuer den Fragenden), dann die Antwort nachtragen - sie bleibt ephemer.
    after(async () => {
      let antwort: Antwort;
      try {
        antwort = befehl === 'stats' ? await statsAntwort(opt.player ?? '', opt.cup || undefined, nutzer || null)
          : befehl === 'unlink-account' ? await trennenAntwort(nutzer)
            : await cupAntwort(opt.name ?? '', opt.region || undefined);
      } catch (e) {
        console.error('[discord] /' + befehl + ' gescheitert:', (e as Error).message);
        antwort = { content: 'Something went wrong while loading the stats - please try again in a minute.' };
      }
      if (!d.application_id || !d.token) return;
      const nachtragen = (inhalt: Antwort) => fetch(`https://discord.com/api/v10/webhooks/${d.application_id}/${d.token}/messages/@original`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: '', embeds: [], components: [], ...inhalt, allowed_mentions: { parse: [] } }),
      }).catch(() => null);
      const r = await nachtragen(antwort);
      // Lehnt Discord die Antwort ab (z. B. ein Bild, das es nicht laden will), bleibt sonst "is thinking..." stehen: dann ohne Bilder, notfalls nur ein Satz.
      if (r && !r.ok) {
        console.error(`[discord] /${befehl}: Antwort abgelehnt (HTTP ${r.status}) ${(await r.text().catch(() => '')).slice(0, 300)}`);
        const ohneBild = { ...antwort, embeds: (antwort.embeds ?? []).map((e) => ({ ...e, thumbnail: undefined })) };
        const r2 = await nachtragen(ohneBild);
        if (r2 && !r2.ok) await nachtragen({ content: 'The answer could not be shown here - please open thecomphub.com/statistics.', components: antwort.components });
      }
    });
    // Nur fuer den Fragenden (Betreiber, 15.11.2026): niemand sonst in #check-stats sieht fremde Ergebnisse - auch keine Fehler.
    return NextResponse.json({ type: 5, data: { flags: 64 } });
  }

  /* ------------------------------------------------ /comphub (Typ 2) */
  /*
   * Der Admin schreibt, CompHub postet. Die Antwort an den Admin sieht nur
   * er ("Sent"); im Kanal steht allein die Nachricht von CompHub.
   */
  if (d.type === 2 && d.data?.name === 'comphub') {
    const wer = d.member?.user ?? d.user;
    if (!(await darfEntscheiden(wer, d.member?.roles ?? []))) return nurFuerIhn('Only the admin can post as CompHub.');
    if (!d.channel_id) return nurFuerIhn('I could not tell which channel this is.');
    const opt = Object.fromEntries((d.data.options ?? []).map((o) => [o.name, String(o.value ?? '')]));
    let text = (opt.message ?? '').trim();
    if (opt.template) {
      const v = vorlagenText(opt.template, opt.period);
      if (!v.ok) return nurFuerIhn(v.text);
      text = text ? `${text}\n\n${v.text}` : v.text;
    }
    if (!text) return nurFuerIhn('Write a message or pick a template.');
    const kanal = d.channel_id;
    after(async () => {
      const ok = await alsCompHub(kanal, text);
      if (d.application_id && d.token) {
        await fetch(`https://discord.com/api/v10/webhooks/${d.application_id}/${d.token}/messages/@original`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: ok ? 'Sent as CompHub.' : 'That did not go through - does the bot see this channel?' }),
        });
      }
    });
    return NextResponse.json({ type: 5, data: { flags: 64 } });
  }

  /* ------------------------------------------------ /povkanal (Typ 2) */
  /*
   * Ein Server-Admin legt fest, wohin die Live-Meldungen der Profis kommen - fuer alle oder (mit "pro") fuer einen
   * einzelnen Profi. Dasselbe geht per Auswahl im Kanal #comphub-dashboard.
   */
  if (d.type === 2 && d.data?.name === 'povkanal') {
    if (!d.guild_id) return nurFuerIhn('Use this command in a server.');
    if (!darfEinstellen(d.member?.permissions)) return nurFuerIhn('Only server admins (Manage Server) can set this.');
    const opt = Object.fromEntries((d.data.options ?? []).map((o) => [o.name, String(o.value ?? '')]));
    const kanal = opt.channel ?? '';
    if (!kanal) return nurFuerIhn('Pick a channel.');
    let proId: string | undefined;
    let proName = '';
    if (opt.pro) {
      const q = opt.pro.trim().toLowerCase();
      const hier = Object.values(await liesPros()).filter((p) => (p.gilden ?? []).includes(d.guild_id as string));
      const treffer = hier.find((p) => p.name.toLowerCase() === q) ?? hier.find((p) => p.name.toLowerCase().includes(q));
      if (!treffer) {
        return nurFuerIhn(hier.length
          ? `No pro called "${opt.pro}" announces here. Pros turned on for this server: ${hier.map((p) => p.name).join(', ')}.`
          : 'No pro has turned this server on yet. Pros do that in their CompHub dashboard (Settings → Discord servers).');
      }
      proId = treffer.ident; proName = treffer.name;
    }
    const g = await setzeKanal(d.guild_id, kanal, proId);
    if (!g) return nurFuerIhn('CompHub is not set up on this server yet — please try again in a minute.');
    return nurFuerIhn(proName
      ? `Done — ${proName}'s live announcements now go to <#${kanal}>.`
      : `Done — live announcements now go to <#${kanal}>.`);
  }

  // Typ 3 ist ein Knopf, Typ 5 ein abgeschicktes Eingabefenster.
  if (d.type !== 3 && d.type !== 5) return NextResponse.json({ type: 1 });

  const id = String(d.data?.custom_id ?? '');
  const nutzer = d.member?.user ?? d.user;

  /** Alle Felder eines abgeschickten Eingabefensters, nach custom_id. */
  const felderAus = (): Record<string, string> => {
    const raus: Record<string, string> = {};
    for (const zeile of d.data?.components ?? []) {
      for (const f of zeile.components ?? []) if (f.custom_id) raus[f.custom_id] = String(f.value ?? '');
      const f = zeile.component;
      if (f?.custom_id) {
        // Checkbox-Gruppe "folgt" (eine Option "ja"): angehakt -> "true".
        if (Array.isArray(f.values)) raus[f.custom_id] = f.custom_id === 'folgt' ? String(f.values.includes('ja')) : f.values.join(',');
        else raus[f.custom_id] = String(f.value ?? '');
      }
    }
    return raus;
  };
  /** Die verzoegerte Antwort nachtragen - Discord gibt nur drei Sekunden. */
  const melde = async (text: string) => {
    if (!d.application_id || !d.token) return;
    await fetch(
      `https://discord.com/api/v10/webhooks/${d.application_id}/${d.token}/messages/@original`,
      { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: text }) });
  };
  /*
   * Eine Arbeit nach der Antwort - und immer mit Rueckmeldung.
   *
   * Scheiterte etwas (etwa weil die Ablage nicht antwortet), blieb in Discord
   * vorher ewig "denkt nach ..." stehen. Jetzt steht dort, was los ist.
   */
  const danach = (arbeit: () => Promise<string>) => after(async () => {
    try {
      await melde(await arbeit());
    } catch (e) {
      console.error('[discord] Knopf gescheitert:', (e as Error).message);
      await melde('Storage is not answering right now - nothing was changed. Please try again in a minute.');
    }
  });
  /** Die Anfrage, wie sie in der Nachricht mit dem Knopf steht. */
  const ausNachricht = anfrageAusNachricht(d.message);

  /* ---------------------------------------------------- Server-Einstellungen (#comphub-dashboard) */
  if (id.startsWith('gilde:')) {
    if (!d.guild_id) return nurFuerIhn('This only works in a server.');
    if (!darfEinstellen(d.member?.permissions)) return nurFuerIhn('Only server admins (Manage Server) can change this.');
    if (id === 'gilde:kanal') {
      const kanal = d.data?.values?.[0] ?? '';
      const g = kanal ? await setzeKanal(d.guild_id, kanal) : null;
      if (!g) return nurFuerIhn('CompHub is not set up on this server yet — please try again in a minute.');
      return NextResponse.json({ type: 7, data: dashboardNachricht(g) });
    }
    if (id === 'gilde:aus') {
      const g = await setzeKanal(d.guild_id, '');
      if (!g) return nurFuerIhn('CompHub is not set up on this server yet — please try again in a minute.');
      return NextResponse.json({ type: 7, data: dashboardNachricht(g) });
    }
    if (id === 'gilde:test') {
      const erg = await sendeTest(d.guild_id);
      return nurFuerIhn(erg === 'ok' ? 'Test message sent.'
        : erg === 'kein-kanal' ? 'Pick the announcement channel first.'
          : 'That did not go through — can CompHub write in that channel?');
    }
    return nurFuerIhn('Unknown action.');
  }

  /* ---------------------------------------------------- Pro-Konten (#pro-accounts, nur Admin) */
  // Anlegen (Einladungslink im Namen eines VIPs), zurueckziehen, Liste erneuern - lib/discord proPanel, lib/povVip.
  if (id.startsWith('proadmin:')) {
    if (!(await darfEntscheiden(nutzer, d.member?.roles ?? []))) return nurFuerIhn('Only the admin can do this.');
    if (id === 'proadmin:liste') return NextResponse.json({ type: 7, data: await proPanelInhalt() });
    if (id === 'proadmin:neu') {
      return NextResponse.json({
        type: 9,
        data: {
          custom_id: 'proadmin:neu:form', title: 'Create pro account',
          components: [
            { type: 1, components: [{ type: 4, custom_id: 'name', style: 1, required: true, max_length: 40, label: 'Pro name', placeholder: 'e.g. Pollo' }] },
            { type: 1, components: [{ type: 4, custom_id: 'chef', style: 1, required: false, max_length: 40, label: 'Boss (VIP name, empty = you)', placeholder: 'e.g. gripey' }] },
          ],
        },
      });
    }
    if (id === 'proadmin:weg') {
      return NextResponse.json({
        type: 9,
        data: {
          custom_id: 'proadmin:weg:form', title: 'Revoke pro',
          components: [{ type: 1, components: [{ type: 4, custom_id: 'wer', style: 1, required: true, max_length: 40, label: 'Pro name or login' }] }],
        },
      });
    }
    if (id === 'proadmin:neu:form') {
      const f = felderAus();
      danach(async () => {
        const r = await einladungFuer(f.chef ?? '', f.name ?? '');
        await proPanel().catch(() => null);
        return r.ok
          ? `Pro account for **${(f.name ?? '').trim()}** is ready (boss: ${r.chef}). Send this link to the pro - it creates the account and signs them in:\n${r.link}`
          : r.fehler;
      });
      return NextResponse.json({ type: 5, data: { flags: 64 } });
    }
    if (id === 'proadmin:weg:form') {
      const f = felderAus();
      danach(async () => {
        const r = await einladungZurueckziehenNach(f.wer ?? '');
        await proPanel().catch(() => null);
        return r.text;
      });
      return NextResponse.json({ type: 5, data: { flags: 64 } });
    }
    return nurFuerIhn('Unknown action.');
  }

  /* ---------------------------------------------------- Get Access */
  // Der Knopf im Aushang: das Eingabefenster oeffnen.
  if (id === 'zugang:anfragen:vip' || id === 'zugang:anfragen:manager') {
    if (!nutzer?.id) return nurFuerIhn('I could not tell who pressed that.');
    return NextResponse.json(zugangFormular(id.endsWith('manager') ? 'manager' : 'vip'));
  }
  /*
   * "Edit my answer" unter dem Hinweis nach dem Absenden: das VIP-Formular noch einmal, mit dem, was schon drinstand.
   * Ein Fenster muss sofort kommen (drei Sekunden, keine Verzoegerung moeglich) - antwortet die Ablage nicht schnell
   * genug, kommt es leer; das Absenden bessert die offene Anfrage trotzdem nach (zugangAnfrage sucht sie ueber die Person).
   */
  if (id.startsWith('zugang:bearbeiten:')) {
    if (!nutzer?.id) return nurFuerIhn('I could not tell who pressed that.');
    const anfrageId = id.slice('zugang:bearbeiten:'.length);
    const entwurf = await Promise.race([
      vipEntwurf(nutzer.id, anfrageId).catch(() => null),
      new Promise<null>((r) => setTimeout(() => r(null), 1800)),
    ]);
    return NextResponse.json(zugangFormular('vip', entwurf, anfrageId));
  }
  // Das ausgefuellte Fenster: ablegen und dem Admin zeigen - immer, auch wenn es duenn ist (dann mit Hinweis zurueck).
  if (id.startsWith('zugang:formular:')) {
    if (!nutzer?.id) return nurFuerIhn('I could not tell who sent that.');
    const art = id.startsWith('zugang:formular:manager') ? 'manager' : 'vip';
    const felder = felderAus();
    const wer = nutzer.global_name || nutzer.username || nutzer.id;
    after(async () => {
      let erg: Awaited<ReturnType<typeof zugangAnfrage>>;
      try {
        erg = await zugangAnfrage({ nutzerId: nutzer.id as string, nutzerName: wer, art, felder });
      } catch (e) {
        console.error('[discord] Anfrage gescheitert:', (e as Error).message);
        erg = { ok: false };
      }
      const hinweise = erg.hinweise ?? [];
      if (erg.ok && hinweise.length && erg.id && d.application_id && d.token) {
        await fetch(`https://discord.com/api/v10/webhooks/${d.application_id}/${d.token}/messages/@original`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            content: [
              `Your request ${erg.bearbeitet ? 'was updated' : 'was sent to Juanito'}, but as it is now it will **very likely be declined**:`,
              ...hinweise.map((h) => `• ${h.nutzer}`),
              '',
              'Press **Edit my answer** to fix it - your request is updated, not sent twice. '
              + 'Requests are checked by hand. Fake or empty answers are declined.',
            ].join('\n').slice(0, 1900),
            allowed_mentions: { parse: [] },
            components: [{ type: 1, components: [{ type: 2, style: 1, label: 'Edit my answer', custom_id: `zugang:bearbeiten:${erg.id}` }] }],
          }),
        });
        return;
      }
      await melde(erg.ok
        ? (erg.bearbeitet
          ? 'Thanks - your request is updated. Juanito checks every request by hand; you get a direct message as soon as he has decided.'
          : 'Thanks - your request is in. Juanito checks every request by hand; you get a direct message as soon as he has decided.')
        : erg.grund === 'schon-offen' ? 'You already have an open request. Please wait for the answer.'
          : erg.grund === 'name' ? 'Please give a name with at least three letters or digits.'
            : 'That did not work. Please write to Juanito directly.');
    });
    return NextResponse.json({ type: 5, data: { flags: 64 } });
  }
  // Accept - nur der Admin. Erst fragt ein Fenster, wie lange der Zugang
  // gilt ("Infinity oder ein spezielles Datum", der Betreiber am 25.9.2026).
  if (id.startsWith('zugang:ok:') || id.startsWith('zugang:okm:')) {
    if (!(await darfEntscheiden(nutzer, d.member?.roles ?? []))) return nurFuerIhn('Only the admin can decide this.');
    // "zugang:ok:<id>:vip" oder ":streamer" - aeltere Knoepfe ohne Zusatz
    // nahmen als VIP Streamer an, wie bisher.
    const mitFenster = id.startsWith('zugang:okm:');
    const [anfrageId, wahl] = id.slice(mitFenster ? 'zugang:okm:'.length : 'zugang:ok:'.length).split(':');
    const stufe = wahl === 'vip' ? 'vip' : 'streamer';
    if (d.type === 3) {
      return NextResponse.json({
        type: 9,
        data: {
          custom_id: `zugang:okm:${anfrageId}:${stufe}`,
          title: 'Accept - how long?',
          components: [{
            type: 1,
            // Vorgabe 30 Tage (Betreiber, 15.11.2026: Schluessel nur noch auf Zeit, "e.g. valid for one month") - leeren heisst weiterhin unbegrenzt.
            components: [{
              type: 4, custom_id: 'bis', style: 1, required: false, max_length: 30,
              label: 'Valid for (empty = unlimited)',
              value: '30 days',
              placeholder: '7 days · 30 days · 90 days · 25.12.2026',
            }],
          }],
        },
      });
    }
    const eingabe = (felderAus().bis ?? '').trim();
    const z = eingabe ? zeitraumVon(eingabe) : null;
    if (eingabe && !z) return nurFuerIhn(`"${eingabe}" is not a date in the future or a duration - nothing was changed.`);
    const von = nutzer?.global_name || nutzer?.username || 'admin';
    danach(async () => (await zugangEntscheiden(anfrageId, true, von, '', ausNachricht, stufe, z?.bis ?? null)).text);
    return NextResponse.json({ type: 5, data: { flags: 64 } });
  }
  // Decline - erst der Grund (Fenster), dann die Entscheidung.
  if (id.startsWith('zugang:nein:')) {
    if (!(await darfEntscheiden(nutzer, d.member?.roles ?? []))) return nurFuerIhn('Only the admin can decide this.');
    const anfrageId = id.slice('zugang:nein:'.length);
    if (d.type === 3) {
      return NextResponse.json({
        type: 9,
        data: {
          custom_id: `zugang:nein:${anfrageId}`,
          title: 'Decline - why?',
          components: [{
            type: 1,
            components: [{ type: 4, custom_id: 'grund', label: 'Reason (the person gets it as a DM)', style: 2, min_length: 3, max_length: 600, required: true }],
          }],
        },
      });
    }
    const grund = felderAus().grund?.trim() || 'No reason given.';
    const von = nutzer?.global_name || nutzer?.username || 'admin';
    danach(async () => (await zugangEntscheiden(anfrageId, false, von, grund, ausNachricht)).text);
    return NextResponse.json({ type: 5, data: { flags: 64 } });
  }

  /*
   * Chat, Nachricht als CompHub, Zugang loeschen - nur der Admin.
   *
   * Der Betreiber (24.9.2026) wollte unter jeder Anfrage mit der Person
   * reden koennen - in einem Ticket-Chat oder als CompHub -, und einen
   * vergebenen Zugang mit Begruendung wieder wegnehmen.
   */
  if (id.startsWith('zugang:stufe:')) {
    if (!(await darfEntscheiden(nutzer, d.member?.roles ?? []))) return nurFuerIhn('Only the admin can do this.');
    const [anfrageId, wahl] = id.slice('zugang:stufe:'.length).split(':');
    danach(async () => (await zugangStufe(anfrageId, wahl === 'vip' ? 'vip' : 'streamer', ausNachricht)).text);
    return NextResponse.json({ type: 5, data: { flags: 64 } });
  }
  if (id.startsWith('zugang:chat:')) {
    if (!(await darfEntscheiden(nutzer, d.member?.roles ?? []))) return nurFuerIhn('Only the admin can do this.');
    const anfrageId = id.slice('zugang:chat:'.length);
    danach(async () => (await zugangChat(anfrageId, ausNachricht)).text);
    return NextResponse.json({ type: 5, data: { flags: 64 } });
  }
  if (id.startsWith('zugang:dm:')) {
    if (!(await darfEntscheiden(nutzer, d.member?.roles ?? []))) return nurFuerIhn('Only the admin can do this.');
    const anfrageId = id.slice('zugang:dm:'.length);
    if (d.type === 3) {
      return NextResponse.json({
        type: 9,
        data: {
          custom_id: `zugang:dm:${anfrageId}`,
          title: 'Message as CompHub',
          components: [{
            type: 1,
            components: [{ type: 4, custom_id: 'text', label: 'Your message (sent by the CompHub bot)', style: 2, min_length: 2, max_length: 1800, required: true }],
          }],
        },
      });
    }
    const text = felderAus().text?.trim() ?? '';
    if (!text) return nurFuerIhn('The message was empty.');
    danach(async () => (await zugangNachricht(anfrageId, text, ausNachricht)).text);
    return NextResponse.json({ type: 5, data: { flags: 64 } });
  }
  if (id.startsWith('zugang:weg:')) {
    if (!(await darfEntscheiden(nutzer, d.member?.roles ?? []))) return nurFuerIhn('Only the admin can do this.');
    const anfrageId = id.slice('zugang:weg:'.length);
    if (d.type === 3) {
      return NextResponse.json({
        type: 9,
        data: {
          custom_id: `zugang:weg:${anfrageId}`,
          title: 'Delete this access - why?',
          components: [{
            type: 1,
            components: [{ type: 4, custom_id: 'grund', label: 'Reason (the person gets it as a DM)', style: 2, min_length: 3, max_length: 600, required: true }],
          }],
        },
      });
    }
    const grund = felderAus().grund?.trim() || 'No reason given.';
    const von = nutzer?.global_name || nutzer?.username || 'admin';
    danach(async () => (await zugangLoeschen(anfrageId, grund, von, ausNachricht)).text);
    return NextResponse.json({ type: 5, data: { flags: 64 } });
  }

  /* ------------------------------------------------------- Kategorie CONNECT ACCOUNT (lib/discordVerbinden): CompHub-Konto, Epic, Twitch, My account, My stats */
  if (['konto:verbinden', 'verify:start', 'verify:ich', 'twitch:start', 'twitch:weg', 'konto:ich', 'konto:stats'].includes(id)) {
    if (!nutzer?.id) return nurFuerIhn('I could not tell who pressed that.');
    const wer = nutzer.id;
    const nurIhm = (inhalt: { embeds?: unknown[]; components?: unknown[]; content?: string }) => NextResponse.json({ type: 4, data: { ...inhalt, flags: 64, allowed_mentions: { parse: [] } } });
    const V = await import('@/lib/discordVerbinden');
    if (id === 'konto:verbinden') return nurIhm(await V.kontoStartAntwort(wer));
    if (id === 'twitch:start') return nurIhm(await V.twitchStartAntwort(wer));
    if (id === 'konto:ich' || id === 'verify:ich') return nurIhm(await V.meinKontoAntwort(wer));
    if (id === 'twitch:weg') {
      const weg = await V.twitchLoesen(wer).catch(() => null);
      const wo = await V.verweis('twitch');
      return nurFuerIhn(weg ? `Twitch **${weg}** unlinked - from Discord and your CompHub account. Link it again any time in ${wo}.` : 'You have no Twitch linked.');
    }
    if (id === 'konto:stats') {
      const { wartenNoch, profilAntwort } = await import('@/lib/discordProfil');
      const warten = wartenNoch(wer);
      if (warten) return nurFuerIhn(`⏳ One stats lookup every 10 seconds - try again in ${warten}s.`);
      after(async () => { await nachtragen(d.application_id, d.token, await profilAntwort(wer, '').catch(() => ({ content: 'Something went wrong while loading your stats - please try again in a minute.' }))); });
      return NextResponse.json({ type: 5, data: { flags: 64 } });
    }
    // verify:start - "Verify with Epic Games"
    const { verlinkeMarke, verknuepfungVon: epicVon, verknuepfungMoeglich } = await import('@/lib/discordEpicKonto');
    const da = await epicVon(wer).catch(() => null);
    const marke = verlinkeMarke(wer);
    if (!verknuepfungMoeglich() || !marke) return nurFuerIhn('Verification is not switched on yet - please try again later.');
    return nurIhm({
      embeds: [{
        title: '🔐 Verify with Epic Games', color: 0x3b82f6, footer: { text: 'CompHub · thecomphub.com' },
        description: [
          da ? `You are already verified as **${da.displayName || 'your Epic account'}** - verifying again replaces it.\n` : '',
          `Press the button, sign in on the official Epic Games page and allow CompHub. Back here you get the **${V.VERIFIZIERT_ROLLE}** role and a DM.`,
          '',
          '🔒 CompHub never sees your password - only your Epic id and display name. The link is personal, works once and for 10 minutes.',
        ].filter((z, i) => i > 0 || z).join('\n'),
      }],
      components: [{ type: 1, components: [{ type: 2, style: 5, label: da ? 'Verify a different account' : 'Verify with Epic Games', url: `${V.epicLink(marke)}${da ? '&anderes=1' : ''}`, emoji: await V.knopfSymbol('epic') }] }],
    });
  }

  /* ------------------------------------------------------- COMPHUB CUP: "✋ Raise hand" (#cup-support, lib/cupLobby.mjs) */
  if (id === 'cup:hand') {
    if (!nutzer?.id) return nurFuerIhn('I could not tell who pressed that.');
    const discordId = nutzer.id;
    danach(async () => {
      const [{ nachDienst, nachEpicId }, { cupHand }, { handAntwort }, { lobbyStatus }] = await Promise.all([
        import('@/lib/konten'), import('@/lib/comphubCup'), import('@/lib/cupLobby.mjs'), import('@/lib/lobbyDienst'),
      ]);
      // Das CompHub-Konto: Discord am Konto verknuepft, sonst ueber das per /link-account bei Epic bestaetigte Epic-Konto.
      let konto = await nachDienst('discord', discordId);
      if (!konto) { const v = await verknuepfungVon(discordId); if (v?.epicId) konto = await nachEpicId(v.epicId); }
      // Ohne CompHub-Konto mit bestaetigtem Epic-Konto: die rote "Verify first"-Nachricht (lib/lobbyNachrichten.mjs) per DM, Knopf mit seinem
      // persoenlichen Link (wie #epic-games); die Antwort hier sagt dasselbe - mit Verweis auf die Kanaele (<#id>).
      if (!konto || !konto.epicVerifiziert || !konto.epicId) {
        const [{ nichtVerifiziertNachricht }, { cupEmbedNachricht }, { verlinkeMarke }] = await Promise.all([import('@/lib/lobbyNachrichten.mjs'), import('@/lib/discord'), import('@/lib/discordEpicKonto')]);
        const marke = verlinkeMarke(discordId);
        await cupEmbedNachricht(discordId, nichtVerifiziertNachricht(marke ? { link: `https://www.thecomphub.com/api/auth/epic/authorize?discord=${encodeURIComponent(marke)}` } : {})).catch(() => null);
        const { verweis } = await import('@/lib/discordVerbinden');
        const [epicKanal, kontoKanal] = await Promise.all([verweis('epic'), verweis('konto')]);
        return konto
          ? `✋ Your Epic account is not verified yet - press **Verify with Epic Games** in ${epicKanal} (or verify on https://www.thecomphub.com/cup), then press again.`
          : `✋ You are not verified - press **Connect CompHub account** in ${kontoKanal} and **Verify with Epic Games** in ${epicKanal}, register on https://www.thecomphub.com/cup, then press again.`;
      }
      const r = await cupHand(konto.id, { quelle: 'discord' });
      return handAntwort(r, Boolean((await lobbyStatus())?.aktiv));
    });
    return NextResponse.json({ type: 5, data: { flags: 64 } });
  }

  /* ------------------------------------------------------- Tickets */
  if (id === 'ticket:auf' || id.startsWith('ticket:art')) {
    if (!nutzer?.id) return nurFuerIhn('I could not tell who pressed that.');
    const wer = nutzer.global_name || nutzer.username || nutzer.id;
    const art = String(d.data?.values?.[0] ?? 'sonst');
    // Aus welchem Panel der Druck kam - die beiden fuehren zu verschiedenen
    // Kanaelen und verschiedenen Listen.
    const fuerManager = id.endsWith(':manager');

    /*
     * Erst antworten, dann den Kanal bauen.
     *
     * Einen Kanal anzulegen und die Begruessung hineinzuschreiben dauert
     * laenger als die drei Sekunden, die Discord zugesteht.
     */
    after(async () => {
      const melde = async (text: string) => {
        if (!d.application_id || !d.token) return;
        await fetch(
          `https://discord.com/api/v10/webhooks/${d.application_id}/${d.token}/messages/@original`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content: text }),
          });
      };
      const erg = await ticketOeffnen(
        nutzer.id as string, wer, art, fuerManager);
      await melde(erg.ok && erg.kanal
        ? (erg.schonDa
          ? `You already have a ticket open: <#${erg.kanal}>`
          : `Your ticket is open: <#${erg.kanal}>`)
        : 'That did not work. Please write to Juanito directly.');
    });

    return NextResponse.json({ type: 5, data: { flags: 64 } });
  }

  /* ------------------------------------------------- Admin-Werkzeug */
  if (id.startsWith('werkzeug:') || id === 'chat:zu') {
    if (!(await darfEntscheiden(nutzer, d.member?.roles ?? []))) return nurFuerIhn('Only the admin can use this.');
    const werte = d.data?.values ?? [];

    // Create chat: erst die Leute waehlen (bis zu zehn) ...
    if (id === 'werkzeug:chat') {
      return NextResponse.json({
        type: 4,
        data: {
          flags: 64,
          content: 'Who should be in the chat? You and CompHub are always in it.',
          components: [{ type: 1, components: [{
            type: 5, custom_id: 'werkzeug:chat:wahl', placeholder: 'Pick members', min_values: 1, max_values: 10,
          }] }],
        },
      });
    }
    // ... dann entsteht er.
    if (id === 'werkzeug:chat:wahl') {
      danach(async () => (await chatErstellen(werte)).text);
      return NextResponse.json({ type: 5, data: { flags: 64 } });
    }

    // Message as CompHub: wer (Mitglied, in seinem Chat) - oder seit 13.12.2026 auch ein Kanal (dann wie "Post in a channel") ...
    const kanalWahl = { type: 1, components: [{
      type: 8, custom_id: 'werkzeug:kanal:wo', placeholder: 'Pick a channel (posted there as CompHub)', min_values: 1, max_values: 1,
      channel_types: [0, 5],
    }] };
    if (id === 'werkzeug:nachricht') {
      return NextResponse.json({
        type: 4,
        data: {
          flags: 64,
          content: 'Who should get the message? A member gets it in their chat - or pick a channel and it is posted there. Always as CompHub.',
          components: [{ type: 1, components: [{
            type: 5, custom_id: 'werkzeug:nachricht:wer', placeholder: 'Pick a member', min_values: 1, max_values: 1,
          }] }, kanalWahl],
        },
      });
    }
    // Post in a channel (13.12.2026, Betreiber: "egal in welchen Channel, als CompHub reinschreiben"): erst der Kanal ...
    if (id === 'werkzeug:kanal') {
      return NextResponse.json({
        type: 4,
        data: { flags: 64, content: 'Which channel? The message is posted there as CompHub.', components: [kanalWahl] },
      });
    }
    // ... eigener Text oder Vorlage ...
    if (id === 'werkzeug:kanal:wo') {
      const kanal = werte[0];
      if (!kanal || !/^\d{5,25}$/.test(kanal)) return nurFuerIhn('No channel picked.');
      return NextResponse.json({
        type: 7,
        data: {
          content: `Post in <#${kanal}> as CompHub - write your own or start from a template:`,
          allowed_mentions: { parse: [] },
          components: [{ type: 1, components: [
            { type: 2, style: 1, label: 'Write a message', custom_id: `werkzeug:kanal:frei:${kanal}` },
            ...Object.entries(VORLAGEN).slice(0, 4).map(([k, v]) => ({
              type: 2, style: 2, label: v.name, custom_id: `werkzeug:kanal:vorlage:${k}:${kanal}`,
            })),
          ] }],
        },
      });
    }
    // ... das Fenster: Text (bei einer Vorlage vorausgefuellt), Zeitraum der Vorlage, auf Wunsch ein Ping ...
    if ((id.startsWith('werkzeug:kanal:frei:') || id.startsWith('werkzeug:kanal:vorlage:')) && d.type === 3) {
      const teile = id.split(':');
      const vorlage = teile[2] === 'vorlage' ? teile[3] : '';
      const kanal = teile[teile.length - 1];
      const v = vorlage ? VORLAGEN[vorlage] : null;
      return NextResponse.json({
        type: 9,
        data: {
          custom_id: `werkzeug:kanal:senden:${vorlage || '-'}:${kanal}`,
          title: v ? v.name : 'Post as CompHub',
          components: [
            { type: 1, components: [{
              type: 4, custom_id: 'text', style: 2, label: 'Message (posted as CompHub)',
              min_length: 2, max_length: 1800, required: true, ...(v ? { value: v.text } : {}),
            }] },
            ...(v?.zeitraum ? [{ type: 1, components: [{
              type: 4, custom_id: 'zeitraum', style: 1, required: true, max_length: 30,
              label: 'Period (shown in bold below)', placeholder: '25.10.2026  or  1 month',
            }] }] : []),
            { type: 1, components: [{
              type: 4, custom_id: 'ping', style: 1, required: false, max_length: 10,
              label: 'Ping (optional)', placeholder: 'everyone  or  here  - leave empty for no ping',
            }] },
          ],
        },
      });
    }
    // ... und abschicken.
    if (id.startsWith('werkzeug:kanal:senden:')) {
      const teile = id.split(':');
      const vorlage = teile[3] === '-' ? '' : teile[3];
      const kanal = teile[4];
      const f = felderAus();
      let text = (f.text ?? '').trim();
      if (vorlage && VORLAGEN[vorlage]?.zeitraum) {
        const z = zeitraumVon(f.zeitraum ?? '');
        if (!z) return nurFuerIhn(`"${f.zeitraum ?? ''}" is not a date in the future or a duration - nothing was sent.`);
        text = `${text}\n\n${z.zeile}`;
      }
      if (!text) return nurFuerIhn('The message is empty.');
      const p = (f.ping ?? '').trim().toLowerCase().replace(/^@/, '');
      if (p && p !== 'everyone' && p !== 'here') return nurFuerIhn(`Ping must be "everyone", "here" or empty - nothing was sent.`);
      const ping = p === 'everyone' || p === 'here' ? p : null;
      danach(async () => ((await alsCompHub(kanal, text, [], ping))
        ? `Posted in <#${kanal}> as CompHub${ping ? ` (with @${ping})` : ''}.`
        : `That did not go through - can CompHub see and write in <#${kanal}>?`));
      return NextResponse.json({ type: 5, data: { flags: 64 } });
    }
    // ... eigener Text oder Vorlage ...
    if (id === 'werkzeug:nachricht:wer') {
      const wer = werte[0];
      if (!wer) return nurFuerIhn('Nobody picked.');
      return NextResponse.json({
        type: 7,
        data: {
          content: `Message to <@${wer}> - write your own or start from a template:`,
          allowed_mentions: { parse: [] },
          components: [{ type: 1, components: [
            { type: 2, style: 1, label: 'Write a message', custom_id: `werkzeug:nachricht:frei:${wer}` },
            ...Object.entries(VORLAGEN).map(([k, v]) => ({
              type: 2, style: 2, label: v.name, custom_id: `werkzeug:nachricht:vorlage:${k}:${wer}`,
            })),
          ] }],
        },
      });
    }
    // ... das Fenster (bei einer Vorlage mit ihrem Text vorausgefuellt) ...
    if ((id.startsWith('werkzeug:nachricht:frei:') || id.startsWith('werkzeug:nachricht:vorlage:')) && d.type === 3) {
      const teile = id.split(':');
      const vorlage = teile[2] === 'vorlage' ? teile[3] : '';
      const wer = teile[teile.length - 1];
      const v = vorlage ? VORLAGEN[vorlage] : null;
      return NextResponse.json({
        type: 9,
        data: {
          custom_id: `werkzeug:nachricht:senden:${vorlage || '-'}:${wer}`,
          title: v ? v.name : 'Message as CompHub',
          components: [
            { type: 1, components: [{
              type: 4, custom_id: 'text', style: 2, label: 'Message (posted as CompHub)',
              min_length: 2, max_length: 1800, required: true, ...(v ? { value: v.text } : {}),
            }] },
            ...(v?.zeitraum ? [{ type: 1, components: [{
              type: 4, custom_id: 'zeitraum', style: 1, required: true, max_length: 30,
              label: 'Period (shown in bold below)', placeholder: '25.10.2026  or  1 month',
            }] }] : []),
          ],
        },
      });
    }
    // ... und abschicken.
    if (id.startsWith('werkzeug:nachricht:senden:')) {
      const teile = id.split(':');
      const vorlage = teile[3] === '-' ? '' : teile[3];
      const wer = teile[4];
      const f = felderAus();
      let text = (f.text ?? '').trim();
      if (vorlage && VORLAGEN[vorlage]?.zeitraum) {
        const z = zeitraumVon(f.zeitraum ?? '');
        if (!z) return nurFuerIhn(`"${f.zeitraum ?? ''}" is not a date in the future or a duration - nothing was sent.`);
        text = `${text}\n\n${z.zeile}`;
      }
      if (!text) return nurFuerIhn('The message is empty.');
      danach(async () => (await nachrichtAnMitglied(wer, text)).text);
      return NextResponse.json({ type: 5, data: { flags: 64 } });
    }

    // Create pro account: erst den Namen ...
    if (id === 'werkzeug:pro' && d.type === 3) {
      return NextResponse.json({
        type: 9,
        data: {
          custom_id: 'werkzeug:pro:anlegen', title: 'Create pro account',
          components: [{ type: 1, components: [{
            type: 4, custom_id: 'name', style: 1, label: 'Name of the pro', placeholder: 'e.g. Peterbot', min_length: 2, max_length: 40, required: true,
          }] }],
        },
      });
    }
    // ... dann den Link (lib/povVip). Chef ist der CompHub-Admin: sein POV erscheint bei ihm, wie bei einem VIP, der einlaedt.
    if (id === 'werkzeug:pro:anlegen' && d.type === 5) {
      const name = (felderAus().name ?? '').trim();
      if (name.length < 2) return nurFuerIhn('Please type the name of the pro.');
      try {
        const { neueEinladung } = await import('@/lib/povVip');
        const e = await neueEinladung({ idents: ['z:admin-juanito'], name: 'CompHub', rolle: 'admin', vip: true, bild: null, rechte: [] }, name);
        return nurFuerIhn([
          `Pro account for **${e.name}** is ready. Send this link to the pro:`,
          `https://www.thecomphub.com/pov/einladung?code=${e.code}`,
          'Opening it creates their Pro account and signs them in (no sign-up, always the same account). Login name and password are in their dashboard, and they can join this Discord from there with one click.',
        ].join('\n'));
      } catch (err) {
        return nurFuerIhn(err instanceof Error && err.message.startsWith('Höchstens') ? 'At most 20 open invitations at once - withdraw an old one on the POV page first.' : 'That did not work - please try again.');
      }
    }

    // DM inbox: neue Direktnachrichten nach #admin-dms.
    if (id === 'werkzeug:dms') {
      danach(async () => (await dmsSpiegeln()).text);
      return NextResponse.json({ type: 5, data: { flags: 64 } });
    }

    // Einen Chat schliessen - nur der Admin; der Verlauf geht ins Archiv.
    if (id === 'chat:zu') {
      if (!d.channel_id) return nurFuerIhn('I could not tell which chat that is.');
      const kanal = d.channel_id;
      after(async () => { await ticketSchliessen(kanal); });
      return NextResponse.json({ type: 5, data: { flags: 64 } });
    }
    return nurFuerIhn('Unknown button.');
  }

  if (id === 'ticket:zu') {
    if (!d.channel_id) return nurFuerIhn('I could not tell which ticket that is.');
    const kanal = d.channel_id;
    after(async () => {
      await ticketSchliessen(kanal);
    });
    /*
     * Eine sichtbare Antwort waere hier verkehrt: der Kanal, in dem sie
     * stuende, ist gleich weg. Also nur die Eingangsbestaetigung.
     */
    return NextResponse.json({ type: 5, data: { flags: 64 } });
  }

  /* ------------------------------------------------- Deutsch lesen */
  if (id.startsWith('sprache:')) {
    const [, sprache, schluessel] = id.split(':');
    const einbettung = beitragEinbettung(
      schluessel, sprache === 'de' ? 'de' : 'en');
    if (!einbettung) return nurFuerIhn('Diesen Text gibt es nicht mehr.');
    return NextResponse.json({
      type: 4, data: { embeds: [einbettung], flags: 64 },
    });
  }

  /* ------------------------------------------- Eigener Schluessel */
  if (id.startsWith('eigenerschluessel:')) {
    const name = id.slice('eigenerschluessel:'.length);

    const eigener = await gemerkterKanal(name, 'vip');
    if (!eigener || eigener !== d.channel_id) {
      return nurFuerIhn('This button does not belong to this channel.');
    }
    const zugang = await zugangNach(name);
    if (!zugang) return nurFuerIhn('This access no longer exists.');
    if (!zugang.darfSchluessel) {
      return nurFuerIhn(
        'You are not allowed to choose your own key — ask in support.');
    }

    /*
     * Erst der Knopf, dann das Fenster, dann die Eingabe.
     *
     * Auf den Knopf (Typ 3) antworten wir mit einem Eingabefenster; was
     * darin steht, kommt als eigene Anfrage (Typ 5) zurueck. Der Schluessel
     * geht dabei nie durch den Kanal - nur der Druckende sieht das Fenster.
     */
    if (d.type === 3) {
      return NextResponse.json({
        type: 9,
        data: {
          custom_id: `eigenerschluessel:${name}`,
          title: 'Your own access key',
          components: [{
            type: 1,
            components: [{
              type: 4,
              custom_id: 'wert',
              label: 'New key',
              style: 1,
              min_length: 6,
              max_length: 40,
              required: true,
              placeholder: 'letters, digits, dot, dash, underscore',
            }],
          }],
        },
      });
    }

    const wert = String(
      d.data?.components?.[0]?.components?.[0]?.value ?? '').trim();

    after(async () => {
      const melde = async (text: string) => {
        if (!d.application_id || !d.token) return;
        await fetch(
          `https://discord.com/api/v10/webhooks/${d.application_id}/${d.token}/messages/@original`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content: text }),
          });
      };

      const erg = await setzeSchluessel(name, wert);
      if (!erg.ok || !erg.schluessel) {
        await melde(
          erg.grund === 'vergeben'
            ? 'Somebody else already uses that key. Please pick another one.'
            : erg.grund === 'nicht erlaubt'
              ? 'You are not allowed to choose your own key — ask in support.'
              : erg.grund === 'stillgelegt'
                ? 'This access is suspended.'
                /*
                 * Bei einem untauglichen Schluessel steht der Grund schon
                 * fertig da - er kommt aus derselben Pruefung, die auch das
                 * Werkzeug benutzt, und nennt genau das, was nicht stimmt.
                 */
                : erg.grund ?? 'That did not work. Please ask in support.');
        return;
      }

      const hin = await schickeSchluessel(name, erg.schluessel, 'vip', true, true);
      await melde(hin.ok
        ? 'Done — the message above now shows your own key.'
        : 'The key was set, but the message could not be replaced. Ask in support.');
    });

    return NextResponse.json({ type: 5, data: { flags: 64 } });
  }

  /* --------------------------------------------- Neuen Schluessel */
  if (id.startsWith('schluessel:')) {
    const name = id.slice('schluessel:'.length);

    /*
     * Gedrueckt werden darf nur im eigenen Kanal.
     *
     * Der Kanal eines Zugangs ist privat - wer ihn sieht, ist der Zugang
     * selbst oder ein Admin. Diese Pruefung haelt den Fall ab, dass jemand
     * die Kennung eines Knopfes abschreibt und ihn aus einem anderen Kanal
     * auslöst.
     */
    const eigener = await gemerkterKanal(name, 'vip');
    if (!eigener || eigener !== d.channel_id) {
      return nurFuerIhn('This button does not belong to this channel.');
    }

    const zugang = await zugangNach(name);
    if (!zugang) return nurFuerIhn('This access no longer exists.');

    /*
     * Erst antworten, dann arbeiten.
     *
     * Discord gibt drei Sekunden, und der Wechsel braucht laenger: Datei
     * lesen, schreiben, die alte Nachricht loeschen, die neue schicken. Also
     * geht sofort ein "einen Moment" hinaus, und der Rest laeuft danach - die
     * Antwort wird anschliessend ueber den Nachrichtenhaken ergaenzt.
     */
    after(async () => {
      const melde = async (text: string) => {
        if (!d.application_id || !d.token) return;
        await fetch(
          `https://discord.com/api/v10/webhooks/${d.application_id}/${d.token}/messages/@original`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content: text }),
          });
      };

      const erg = await wechsleSchluessel(name, { ausDiscord: true });
      if (!erg.ok || !erg.schluessel) {
        await melde(
          erg.grund === 'nicht erlaubt'
            ? 'You are not allowed to change this key yourself — ask in support.'
            : erg.grund === 'manager'
              ? 'A manager key can only be changed by the operator: several '
                + 'people share it, and a new key would lock the others out.'
              : erg.grund === 'stillgelegt'
                ? 'This access is suspended.'
                : 'That did not work. Please ask in support.');
        return;
      }

      const hin = await schickeSchluessel(
        name, erg.schluessel, 'vip', true, Boolean(zugang.darfSchluessel));
      await melde(hin.ok
        ? 'Done — your new key is in the message above. The old one no longer works.'
        : 'The key was changed, but the message could not be replaced. Ask in support.');
    });

    return NextResponse.json({ type: 5, data: { flags: 64 } });
  }

  return nurFuerIhn('Unknown button.');
}
