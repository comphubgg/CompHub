/*
 * #connect-account - die Verbinden-Zentrale im CompHub-Discord (Betreiber, 30.11.2026: "allgemein, nicht nur fuer den Cup").
 *
 * Ein Kanal (Id gemerkt, also umbenennbar) mit vier Aushaengen, je einer mit seinem Knopf darunter:
 *   1. "Connect CompHub account" (konto:verbinden)  -> persoenlicher Link /api/discord/verbinden/<Marke> -> Anmeldung auf der Seite (mit Discord, oder
 *      mit dem vorhandenen Konto) -> Discord-Id am CompHub-Konto (lib/konten dienste.discord), Rolle "CompHub Account", DM.
 *   2. "Verify with Epic Games" (verify:start)       -> wie bisher (lib/discordEpicKonto, app/api/auth/epic/callback) -> Rolle "Verified", DM.
 *   3. "Link your Twitch" (twitch:start)             -> /api/auth/twitch/authorize?discord=<Marke> -> Twitch am CompHub-Konto und an der Discord-Id,
 *      Rolle "Streamer" (abschaltbar), DM "Twitch linked as ...". Wofuer: Watch-Party am Cup-Tag, Creator-Seiten.
 *   4. "My account" (konto:ich) und "My stats" (konto:stats, lib/discordProfil) - nur fuer den, der drueckt.
 * Die Marke ist dieselbe wie bei Epic (unterschrieben, 10 Minuten, einmal - lib/discordEpicKonto).
 *
 * Die Rollen: wer ein CompHub-Konto mit Discord hat, bekommt "CompHub Account" - auch wer Discord frueher auf der Seite verknuepft hat: "Sync roles"
 * (Admin) geht alle Konten durch, und bei jeder Interaktion mit dem Bot wird nachgezogen (rollenBeiInteraktion). Rollen werden nur gegeben, nie
 * automatisch genommen (ausser beim Trennen von Twitch).
 *
 * Discord-Rechte: "Manage Roles" und die Bot-Rolle UEBER den drei Rollen; "Manage Channels" fuer Anlegen/Umbenennen des Kanals; fuer den Spitznamen
 * "Manage Nicknames". pruefen() sagt dem Admin genau, was fehlt.
 *
 * Gemerkt (Kanal, Nachrichten, Schalter) in der Ablage unter discord-verbinden/stand.json. Der fruehere Aushang #epic-verification (Cup-Ablage,
 * discord['epic-verification']) wird beim ersten Posten uebernommen: Kanal umbenannt, Nachricht bearbeitet statt doppelt gepostet.
 */

import { discordIntern, discordDa, CUP_TOKEN_FEHLT } from '@/lib/discord';
import { speicher } from '@/lib/ablage';
import {
  verlinkeMarke, verknuepfungVon, verknuepfungMoeglich, leseMarke, markeEinloesen,
  twitchVon, twitchSpeichern, twitchTrennen, discordVonTwitch,
} from '@/lib/discordEpicKonto';
import { nachDienst, nachEpicId, verknuepfe, aendern, istVip, kontenMitDiscord, type Konto } from '@/lib/konten';

const { ruf, status, alleKanaele, namensKern, gleich, idAus, anpinnen, direktnachricht, SERVER } = discordIntern;

const SEITE = 'https://www.thecomphub.com';
export const VERBINDEN_KANAL = 'connect-account';
const ALTER_KANAL = 'epic-verification';
export const KONTO_ROLLE = 'CompHub Account';
export const VERIFIZIERT_ROLLE = 'Verified';
export const STREAMER_ROLLE = 'Streamer';
const ROLLEN_FARBE: Record<string, number> = { [KONTO_ROLLE]: 0x0ea5e9, [VERIFIZIERT_ROLLE]: 0x22c55e, [STREAMER_ROLLE]: 0x9146ff };
const FUSS = { text: 'CompHub · thecomphub.com' };
const BLAU = 0x0ea5e9;
const TWITCH_LILA = 0x9146ff;

const RECHT_ADMIN = BigInt(0x8);
const RECHT_KANAELE = BigInt(0x10);
const RECHT_ROLLEN = BigInt(0x10000000);
const RECHT_SPITZNAME = BigInt(0x8000000);
const RECHT_SCHREIBEN = BigInt(0x800);

/* ------------------------------------------------------------------ Stand */

type Teil = 'konto' | 'epic' | 'twitch' | 'ich';
const TEILE: Teil[] = ['konto', 'epic', 'twitch', 'ich'];
export interface VerbindenStand {
  kanal?: string;
  nachrichten?: Partial<Record<Teil, string>>;
  /** Spitzname = Epic-Name nach der Verifizierung. */
  spitzname?: boolean;
  /** Rolle "Streamer" nach "Link your Twitch" - ohne Eintrag an. */
  streamerRolle?: boolean;
  /** Der letzte "Sync roles"-Lauf. */
  abgleich?: { zeit: string; text: string };
}
const DATEI = 'discord-verbinden/stand.json';

export async function liesStand(): Promise<VerbindenStand> {
  const roh = await speicher.lies(DATEI).catch(() => null);
  if (roh) { try { return JSON.parse(roh.toString('utf8')) as VerbindenStand; } catch { /* unten */ } }
  // Noch nichts gemerkt: den Aushang #epic-verification aus der Cup-Ablage uebernehmen (30.11.2026), damit nichts doppelt kommt.
  try {
    const { liesCup } = await import('@/lib/comphubCup');
    const c = await liesCup();
    const alt = c.discord?.['epic-verification'];
    return { ...(alt ? { kanal: alt.kanal, nachrichten: { konto: alt.nachricht } } : {}), spitzname: Boolean(c.verifizierung?.spitzname) };
  } catch { return {}; }
}
async function schreibStand(s: VerbindenStand): Promise<void> {
  await speicher.schreib(DATEI, Buffer.from(JSON.stringify(s, null, 2)));
}
export async function aendereStand(f: (s: VerbindenStand) => void): Promise<VerbindenStand> {
  const s = await liesStand();
  f(s);
  await schreibStand(s);
  return s;
}
const streamerAn = (s: VerbindenStand) => s.streamerRolle !== false;

/* ------------------------------------------------------------------ Links */

/** Der persoenliche Link fuer "Connect CompHub account" - die Marke im Pfad (die Anmeldeseite nimmt als Ruecksprung nur einen Pfad). */
export const kontoLink = (marke: string) => `${SEITE}/api/discord/verbinden/${marke.replace('.', '/')}`;
export const epicLink = (marke: string) => `${SEITE}/api/auth/epic/authorize?discord=${encodeURIComponent(marke)}`;
export const twitchLink = (marke: string) => `${SEITE}/api/auth/twitch/authorize?discord=${encodeURIComponent(marke)}`;

/* ------------------------------------------------------------------ Rollen */

type RohRolle = { id: string; name: string; position: number; permissions: string; managed?: boolean };
let rollenVorrat: { bis: number; liste: RohRolle[] } | null = null;
async function rollen(frisch = false): Promise<RohRolle[]> {
  if (!frisch && rollenVorrat && rollenVorrat.bis > Date.now()) return rollenVorrat.liste;
  const r = await ruf(`/guilds/${SERVER}/roles`, 'GET');
  if (!Array.isArray(r)) return rollenVorrat?.liste ?? [];
  rollenVorrat = { bis: Date.now() + 10 * 60_000, liste: r as RohRolle[] };
  return rollenVorrat.liste;
}
/** Die Rolle mit diesem Namen - auf Wunsch angelegt (ohne Rechte, nur Zugehoerigkeit). */
export async function rolle(name: string, anlegen: boolean): Promise<{ id: string; position: number } | null> {
  const da = (await rollen()).find((r) => r.name.toLowerCase() === name.toLowerCase());
  if (da) return { id: da.id, position: da.position };
  if (!anlegen) return null;
  // Erst frisch nachsehen - der Vorrat kann zehn Minuten alt sein.
  const frisch = (await rollen(true)).find((r) => r.name.toLowerCase() === name.toLowerCase());
  if (frisch) return { id: frisch.id, position: frisch.position };
  const neu = await ruf(`/guilds/${SERVER}/roles`, 'POST', { name, color: ROLLEN_FARBE[name] ?? 0, hoist: false, mentionable: false, permissions: '0' }) as { id?: string; position?: number } | null;
  rollenVorrat = null;
  return neu?.id ? { id: neu.id, position: neu.position ?? 1 } : null;
}
async function rolleGeben(discordId: string, name: string): Promise<boolean> {
  const r = await rolle(name, true);
  if (!r) return false;
  for (let i = 0; i < 2; i += 1) {
    await ruf(`/guilds/${SERVER}/members/${discordId}/roles/${r.id}`, 'PUT');
    const st = status();
    if (st === 204 || st === 200) return true;
    if (st !== 429) return false;
    await new Promise((w) => setTimeout(w, 2_000));
  }
  return false;
}
async function rolleNehmen(discordId: string, name: string): Promise<void> {
  const r = await rolle(name, false);
  if (r) await ruf(`/guilds/${SERVER}/members/${discordId}/roles/${r.id}`, 'DELETE');
}

/* ------------------------------------------------------------------ Was ist verknuepft */

export interface Verknuepft {
  konto: Konto | null;
  epic: { id: string; name: string; quelle: 'discord' | 'konto' } | null;
  twitch: { id: string; login: string; name: string } | null;
}

/** Das CompHub-Konto zu einer Discord-Id: Discord am Konto, sonst ueber das per Discord bestaetigte Epic-Konto. */
export async function kontoVon(discordId: string): Promise<Konto | null> {
  const k = await nachDienst('discord', discordId).catch(() => null);
  if (k) return k.gesperrt ? null : k;
  const v = await verknuepfungVon(discordId).catch(() => null);
  if (!v?.epicId) return null;
  const e = await nachEpicId(v.epicId).catch(() => null);
  return e && e.epicVerifiziert && !e.gesperrt ? e : null;
}

export async function verknuepftVon(discordId: string): Promise<Verknuepft> {
  const [konto, ep, tw] = await Promise.all([
    nachDienst('discord', discordId).catch(() => null),
    verknuepfungVon(discordId).catch(() => null),
    twitchVon(discordId).catch(() => null),
  ]);
  const k = konto && !konto.gesperrt ? konto : null;
  const epic = ep ? { id: ep.epicId, name: ep.displayName, quelle: 'discord' as const }
    : k?.epicVerifiziert && k.epicId ? { id: k.epicId.replace(/-/g, '').toLowerCase(), name: k.epicName ?? '', quelle: 'konto' as const } : null;
  const twitch = tw ? { id: tw.twitchId, login: tw.login, name: tw.name || tw.login }
    : k?.dienste?.twitch ? { id: k.dienste.twitch, login: k.dienstNamen?.twitch ?? '', name: k.dienstNamen?.twitch ?? '' } : null;
  return { konto: k, epic, twitch };
}

/** Welche Rollen diese Person haben sollte. */
function sollRollen(v: Verknuepft, s: VerbindenStand): string[] {
  return [
    v.konto ? KONTO_ROLLE : null,
    v.epic ? VERIFIZIERT_ROLLE : null,
    v.twitch && streamerAn(s) ? STREAMER_ROLLE : null,
  ].filter((x): x is string => Boolean(x));
}

/*
 * Bei jeder Interaktion mit dem Bot (app/api/discord/interaktion, nach der Antwort): fehlende Rollen nachtragen - hoechstens einmal in 30 Minuten
 * je Person und Prozess. hat: die Rollen-Ids, die Discord in der Interaktion mitschickt.
 */
const zuletztGeprueft: Map<string, number> = ((globalThis as { __comphubRollenPruefung?: Map<string, number> }).__comphubRollenPruefung ??= new Map());
export async function rollenBeiInteraktion(discordId: string, hat: string[]): Promise<void> {
  if (!discordDa() || !/^\d{5,25}$/.test(discordId)) return;
  const jetzt = Date.now();
  if ((zuletztGeprueft.get(discordId) ?? 0) > jetzt - 30 * 60_000) return;
  zuletztGeprueft.set(discordId, jetzt);
  if (zuletztGeprueft.size > 20_000) zuletztGeprueft.clear();
  const [v, s, alle] = await Promise.all([verknuepftVon(discordId), liesStand(), rollen()]);
  for (const name of sollRollen(v, s)) {
    const r = alle.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (r && hat.includes(r.id)) continue;
    await rolleGeben(discordId, name);
  }
}

/* ------------------------------------------------------------------ Nach dem Verbinden */

/** CompHub-Konto verbunden (app/api/discord/verbinden, app/api/auth/discord/callback): Rolle(n) und DM "Connected to CompHub account <name>". */
export async function nachKontoVerbunden(discordId: string, konto: Konto): Promise<{ rolle: boolean; dm: boolean }> {
  if (!discordDa()) return { rolle: false, dm: false };
  const rolleOk = await rolleGeben(discordId, KONTO_ROLLE);
  const v = await verknuepftVon(discordId);
  const s = await liesStand();
  if (v.epic) await rolleGeben(discordId, VERIFIZIERT_ROLLE);
  if (v.twitch && streamerAn(s)) await rolleGeben(discordId, STREAMER_ROLLE);
  const fehlt = [!v.epic ? '**Verify with Epic Games**' : null, !v.twitch ? '**Link your Twitch**' : null].filter(Boolean);
  const dm = await direktnachricht(discordId, {
    embeds: [{
      title: '✅ Connected to CompHub',
      color: BLAU,
      description: [
        `Connected to CompHub account **${konto.name || 'your account'}**.${rolleOk ? ` You now have the **${KONTO_ROLLE}** role.` : ''}`,
        '',
        fehlt.length ? `Next step${fehlt.length > 1 ? 's' : ''} in #${VERBINDEN_KANAL}: ${fehlt.join(' and ')}.` : 'Everything is linked - Epic and Twitch included.',
        `See what is linked any time: **My account** in #${VERBINDEN_KANAL}.`,
      ].join('\n'),
      footer: FUSS,
    }],
    allowed_mentions: { parse: [] },
  });
  return { rolle: rolleOk, dm };
}

/** Nach der Epic-Anmeldung (app/api/auth/epic/callback, Weg "discord"): Rolle "Verified", DM "Verified as <Epic-Name>", auf Wunsch der Spitzname. */
export async function nachEpicVerifizierung(discordId: string, epicName: string): Promise<{ rolle: boolean; dm: boolean; spitzname: boolean | null }> {
  if (!discordDa() || !/^\d{5,25}$/.test(discordId)) return { rolle: false, dm: false, spitzname: null };
  const s = await liesStand();
  const rolleOk = await rolleGeben(discordId, VERIFIZIERT_ROLLE);
  let nick: boolean | null = null;
  if (s.spitzname && epicName) { await ruf(`/guilds/${SERVER}/members/${discordId}`, 'PATCH', { nick: epicName.slice(0, 32) }); nick = status() === 200 || status() === 204; }
  // Hat er schon ein CompHub-Konto (Discord oder dieses Epic-Konto), gleich die Kontorolle dazu.
  const konto = await kontoVon(discordId);
  if (konto) await rolleGeben(discordId, KONTO_ROLLE);
  const dm = await direktnachricht(discordId, {
    embeds: [{
      title: '✅ Verified',
      color: 0x22c55e,
      description: `You are verified as **${epicName || 'your Epic account'}**.${rolleOk ? ` You now have the **${VERIFIZIERT_ROLLE}** role.` : ''}\n\n`
        + `You can raise your hand and play CompHub cups and customs, and \`/stats\` shows your own stats. Changed accounts? Use **My account** in #${VERBINDEN_KANAL}.`,
      footer: FUSS,
    }],
    allowed_mentions: { parse: [] },
  });
  return { rolle: rolleOk, dm, spitzname: nick };
}

/* ------------------------------------------------------------------ Twitch */

export type TwitchStand = 'ok' | 'aus' | 'marke' | 'verbraucht' | 'vergeben' | 'speichern';

/**
 * Rueckweg von Twitch mit einer Discord-Marke (app/api/auth/twitch/callback, twitch_oauth_art=discord). Twitch-Id und Name kommen von Twitch selbst.
 * Twitch kommt an die Discord-Id (immer) und an das CompHub-Konto (wenn es eines gibt - dabei entsteht auch Discord <-> Konto, falls es fehlte).
 */
export async function twitchAusDiscord(marke: string, t: { id: string; login: string; name: string }): Promise<{ stand: TwitchStand; name: string; konto: string | null }> {
  if (!verknuepfungMoeglich()) return { stand: 'aus', name: '', konto: null };
  const m = leseMarke(marke);
  if (!m || !/^\d{1,20}$/.test(t.id)) return { stand: 'marke', name: '', konto: null };
  const anderer = await discordVonTwitch(t.id);
  if (anderer && anderer !== m.discordId) return { stand: 'vergeben', name: t.name, konto: null };
  const konto = await kontoVon(m.discordId);
  if (konto) {
    const fremd = await nachDienst('twitch', t.id);
    if (fremd && fremd.id !== konto.id) return { stand: 'vergeben', name: t.name, konto: null };
  }
  const e = await markeEinloesen(marke);
  if ('grund' in e) return { stand: e.grund, name: '', konto: null };
  if (!(await twitchSpeichern({ discordId: m.discordId, twitchId: t.id, login: t.login, name: t.name }))) return { stand: 'speichern', name: '', konto: null };
  if (konto) {
    await verknuepfe(konto.id, 'twitch', t.id);
    await aendern(konto.id, { dienstNamen: { ...(konto.dienstNamen ?? {}), twitch: t.login.slice(0, 60) } });
    // Kam das Konto ueber Epic, haengt jetzt auch Discord daran - sofern dieses Discord-Konto keinem anderen gehoert und das Konto noch keines hat.
    if (!konto.dienste?.discord && !(await nachDienst('discord', m.discordId))) await verknuepfe(konto.id, 'discord', m.discordId);
  }
  const s = await liesStand();
  const rolleOk = streamerAn(s) ? await rolleGeben(m.discordId, STREAMER_ROLLE) : false;
  if (konto) await rolleGeben(m.discordId, KONTO_ROLLE);
  await direktnachricht(m.discordId, {
    embeds: [{
      title: '🟣 Twitch linked',
      color: TWITCH_LILA,
      description: [
        `Twitch linked as **${t.name || t.login}** (twitch.tv/${t.login}).${rolleOk ? ` You now have the **${STREAMER_ROLLE}** role.` : ''}`,
        '',
        konto
          ? `It is on your CompHub account **${konto.name}** - when you play a CompHub cup live, your stream shows up in the cup-day watch party, and on your creator page.`
          : `Connect your CompHub account in #${VERBINDEN_KANAL} so your stream shows up in the cup-day watch party and on creator pages.`,
        `Different channel? **My account** → link again. Unlink any time under **My account**.`,
      ].join('\n'),
      footer: FUSS,
    }],
    allowed_mentions: { parse: [] },
  }).catch(() => false);
  return { stand: 'ok', name: t.name || t.login, konto: konto?.name ?? null };
}

/** "Unlink Twitch" (My account): von der Discord-Id und vom CompHub-Konto (wenn es dasselbe Twitch-Konto ist), Rolle weg. */
export async function twitchLoesen(discordId: string): Promise<string | null> {
  const e = await twitchTrennen(discordId);
  const konto = await kontoVon(discordId);
  let name = e?.name || e?.login || null;
  const kontoTwitch = konto?.dienste?.twitch;
  if (konto && kontoTwitch && (!e || e.twitchId === kontoTwitch)) {
    const { twitch: _d, ...dienste } = konto.dienste ?? {};
    const { twitch: _n, ...namen } = konto.dienstNamen ?? {};
    void _d; void _n;
    name = name ?? konto.dienstNamen?.twitch ?? 'Twitch';
    await aendern(konto.id, { dienste, dienstNamen: namen });
  }
  if (name) await rolleNehmen(discordId, STREAMER_ROLLE);
  return name;
}

/* ------------------------------------------------------------------ Antworten im Kanal (nur fuer den, der drueckt) */

type Einbettung = Record<string, unknown>;
export interface KnopfAntwort { embeds?: Einbettung[]; components?: unknown[]; content?: string }
const linkKnopf = (label: string, url: string, emoji?: string) => ({ type: 2, style: 5, label, url, ...(emoji ? { emoji: { name: emoji } } : {}) });

/** "Connect CompHub account" */
export async function kontoStartAntwort(discordId: string): Promise<KnopfAntwort> {
  const marke = verlinkeMarke(discordId);
  if (!marke) return { content: 'Connecting is not switched on yet - please try again later.' };
  const konto = await nachDienst('discord', discordId).catch(() => null);
  if (konto && !konto.gesperrt) {
    // Schon verbunden (z. B. frueher auf der Seite): die Rolle gleich hinterher.
    void rolleGeben(discordId, KONTO_ROLLE).catch(() => false);
    return {
      embeds: [{
        title: '🔗 Already connected',
        color: BLAU,
        description: `Your Discord is connected to the CompHub account **${konto.name}** - you have the **${KONTO_ROLLE}** role.\n\nWant a different CompHub account? Sign in with it using the button below - it replaces the connection.`,
        footer: FUSS,
      }],
      components: [{ type: 1, components: [linkKnopf('Connect a different account', kontoLink(marke)), linkKnopf('Open my account', `${SEITE}/account`)] }],
    };
  }
  return {
    embeds: [{
      title: '🔗 Connect your CompHub account',
      color: BLAU,
      description: [
        'Press the button and sign in on thecomphub.com:',
        '• **Have an account?** Sign in with it (Discord, or email and password) - your Discord is added to it.',
        '• **No account yet?** Continue with Discord - it creates your CompHub account in one step.',
        '',
        `Back here you get the **${KONTO_ROLLE}** role and a DM. The link is personal, works once and for 10 minutes.`,
      ].join('\n'),
      footer: FUSS,
    }],
    components: [{ type: 1, components: [linkKnopf('Connect CompHub account', kontoLink(marke), '🔗')] }],
  };
}

/** "Link your Twitch" */
export async function twitchStartAntwort(discordId: string): Promise<KnopfAntwort> {
  const marke = verlinkeMarke(discordId);
  if (!marke) return { content: 'Linking is not switched on yet - please try again later.' };
  const [v, s] = await Promise.all([verknuepftVon(discordId), liesStand()]);
  return {
    embeds: [{
      title: '🟣 Link your Twitch',
      color: TWITCH_LILA,
      description: [
        v.twitch ? `You are linked as **${v.twitch.name || v.twitch.login}** - linking again replaces it.\n` : '',
        `Press the button, sign in on twitch.tv and allow CompHub.${streamerAn(s) ? ` Back here you get the **${STREAMER_ROLLE}** role and a DM.` : ' Back here you get a DM.'}`,
        v.konto ? `Twitch goes onto your CompHub account **${v.konto.name}** too.` : `Tip: connect your CompHub account first, so your stream shows up on thecomphub.com.`,
        '',
        '🔒 CompHub only reads your channel name - never your password or stream key. The link is personal, works once and for 10 minutes.',
      ].filter((z, i) => i > 0 || z).join('\n'),
      footer: FUSS,
    }],
    components: [{ type: 1, components: [linkKnopf(v.twitch ? 'Link a different channel' : 'Link your Twitch', twitchLink(marke))] }],
  };
}

/** "My account" - was verknuepft ist, mit Knoepfen zum (Neu-)Verknuepfen. */
export async function meinKontoAntwort(discordId: string): Promise<KnopfAntwort> {
  const [v, s] = await Promise.all([verknuepftVon(discordId), liesStand()]);
  const [m1, m2, m3] = [verlinkeMarke(discordId), verlinkeMarke(discordId), verlinkeMarke(discordId)];
  const k = v.konto;
  const vip = k && istVip(k)
    ? ` · ⭐ VIP ${k.vipBis === 0 ? '(no end date)' : `until <t:${Math.floor((k.vipBis ?? 0) / 1000)}:D>`}`
    : '';
  const felder = [
    { name: 'CompHub account', value: k ? `✅ **${k.name}**${vip}` : '❌ Not connected - press **Connect CompHub account**.' },
    {
      name: 'Epic Games',
      value: v.epic ? `✅ **${v.epic.name || 'verified'}**${v.epic.quelle === 'konto' ? ' (from your CompHub account)' : ''}` : '❌ Not verified - press **Verify with Epic Games**.',
    },
    {
      name: 'Twitch',
      value: v.twitch ? `✅ **${v.twitch.name || v.twitch.login}**${v.twitch.login ? ` · [twitch.tv/${v.twitch.login}](https://twitch.tv/${v.twitch.login})` : ''}` : '❌ Not linked - press **Link your Twitch** (optional, for streamers).',
    },
  ];
  const reihe1 = [
    m1 ? linkKnopf(k ? 'Change CompHub account' : 'Connect CompHub account', kontoLink(m1), '🔗') : null,
    m2 ? linkKnopf(v.epic ? 'Verify a different Epic account' : 'Verify with Epic Games', `${epicLink(m2)}${v.epic ? '&anderes=1' : ''}`) : null,
    m3 ? linkKnopf(v.twitch ? 'Link a different Twitch' : 'Link your Twitch', twitchLink(m3)) : null,
  ].filter(Boolean);
  const reihe2 = [
    { type: 2, style: 1, label: 'My stats', custom_id: 'konto:stats', emoji: { name: '📊' } },
    v.twitch ? { type: 2, style: 4, label: 'Unlink Twitch', custom_id: 'twitch:weg' } : null,
    k ? linkKnopf('Open thecomphub.com/account', `${SEITE}/account`) : null,
  ].filter(Boolean);
  // Fehlende Rollen gleich nachtragen (frueher auf der Seite verknuepft).
  void (async () => { for (const r of sollRollen(v, s)) await rolleGeben(discordId, r); })().catch(() => null);
  return {
    embeds: [{
      title: '👤 Your account',
      color: BLAU,
      fields: felder,
      description: 'Linking again replaces the old link. Epic: one Epic account per Discord account (`/unlink-account` removes it).',
      footer: FUSS,
    }],
    components: [{ type: 1, components: reihe1 }, { type: 1, components: reihe2 }].filter((r) => r.components.length),
  };
}

/* ------------------------------------------------------------------ Der Kanal */

function aushang(teil: Teil, s: VerbindenStand): Record<string, unknown> {
  const t: Record<Teil, { embed: Einbettung; knoepfe: unknown[] }> = {
    konto: {
      embed: {
        title: '🔗 Connect your CompHub account',
        color: BLAU,
        description: [
          'One account for thecomphub.com and this server - stats, cups, VIP and creator pages in one place.',
          '',
          '**1.** Press **Connect CompHub account** - you get a personal link (only you see it).',
          '**2.** Sign in on thecomphub.com - with your existing account, or continue with Discord to create one.',
          `**3.** Done: you get the **${KONTO_ROLLE}** role and a DM from CompHub.`,
          '',
          'Linked Discord on thecomphub.com before? Press the button once - you get your role right away.',
        ].join('\n'),
        footer: FUSS,
      },
      knoepfe: [{ type: 2, style: 1, label: 'Connect CompHub account', custom_id: 'konto:verbinden', emoji: { name: '🔗' } }],
    },
    epic: {
      embed: {
        title: '🔐 Verify your Epic Games account',
        color: 0x3b82f6,
        description: [
          'Needed for CompHub cups and customs - and so `/stats` knows which account is yours.',
          '',
          '**1.** Press **Verify with Epic Games** - you get a personal link (only you see it).',
          '**2.** Sign in on the official Epic Games page and allow CompHub.',
          `**3.** Done: you get the **${VERIFIZIERT_ROLLE}** role and a DM from CompHub.`,
          '',
          '🔒 CompHub never sees your password - only your Epic account id and display name (public info). One Epic account per Discord account.',
        ].join('\n'),
        footer: FUSS,
      },
      knoepfe: [{ type: 2, style: 3, label: 'Verify with Epic Games', custom_id: 'verify:start', emoji: { name: '✅' } }],
    },
    twitch: {
      embed: {
        title: '🟣 Link your Twitch',
        color: TWITCH_LILA,
        description: [
          'Streaming Fortnite? Link your Twitch channel to your CompHub account:',
          '• **Cup-day watch party** - when you play a CompHub cup live, viewers find your stream on thecomphub.com.',
          '• **Creator pages** - your channel shows up on your CompHub creator page.',
          streamerAn(s) ? `• You get the **${STREAMER_ROLLE}** role.` : null,
          '',
          'Optional - CompHub only reads your channel name, never your password or stream key.',
        ].filter((z) => z !== null).join('\n'),
        footer: FUSS,
      },
      knoepfe: [{ type: 2, style: 1, label: 'Link your Twitch', custom_id: 'twitch:start', emoji: { name: '🟣' } }],
    },
    ich: {
      embed: {
        title: '👤 Your account & stats',
        color: BLAU,
        description: [
          '**My account** - what is linked (CompHub account, Epic, Twitch, VIP), with buttons to re-link or unlink.',
          '**My stats** - your Fortnite stats: level, ranked, wins, K/D, matches, playtime - plus earnings and Power Ranking if you play competitive.',
          '',
          'Only you see the answers. Anywhere on the server: `/stats` for yourself, `/stats player:<name>` for anyone.',
        ].join('\n'),
        footer: FUSS,
      },
      knoepfe: [
        { type: 2, style: 2, label: 'My account', custom_id: 'konto:ich', emoji: { name: '👤' } },
        { type: 2, style: 1, label: 'My stats', custom_id: 'konto:stats', emoji: { name: '📊' } },
      ],
    },
  };
  return { embeds: [t[teil].embed], components: [{ type: 1, components: t[teil].knoepfe }], allowed_mentions: { parse: [] } };
}

/** Den Kanal finden (gemerkte Id, #connect-account, sonst #epic-verification umbenennen) oder anlegen - in der Kategorie von #welcome. */
async function kanalBereit(s: VerbindenStand): Promise<{ ok: true; kanal: string; zeile: string } | { ok: false; text: string }> {
  const kanaele = await alleKanaele();
  if (!kanaele.length) return { ok: false, text: status() === 401 ? CUP_TOKEN_FEHLT : `Discord did not answer (${status() || 'no connection'}) - try again in a minute.` };
  const welcome = kanaele.find((k) => k.type === 0 && gleich(k.name, 'welcome'));
  const kategorie = welcome?.parent_id ?? null;
  const gemerkt = s.kanal ? kanaele.find((k) => k.id === s.kanal && k.type === 0) : undefined;
  if (gemerkt && !namensKern(gemerkt.name).endsWith(ALTER_KANAL)) return { ok: true, kanal: gemerkt.id, zeile: `#${gemerkt.name}: found.` };
  const neu = kanaele.find((k) => k.type === 0 && (gleich(k.name, VERBINDEN_KANAL) || namensKern(k.name).endsWith(VERBINDEN_KANAL)));
  if (neu) return { ok: true, kanal: neu.id, zeile: `#${neu.name}: found.` };
  const alt = gemerkt ?? kanaele.find((k) => k.type === 0 && (gleich(k.name, ALTER_KANAL) || namensKern(k.name).endsWith(ALTER_KANAL)));
  const thema = 'Connect your CompHub account, verify Epic Games, link Twitch - and check your stats.';
  if (alt) {
    // Umbenennen statt neu: die angehefteten Nachrichten und wer dem Kanal folgt bleiben.
    const ok = idAus(await ruf(`/channels/${alt.id}`, 'PATCH', { name: VERBINDEN_KANAL, topic: thema, ...(kategorie ? { parent_id: kategorie } : {}) }));
    return ok ? { ok: true, kanal: alt.id, zeile: `#${alt.name} renamed to #${VERBINDEN_KANAL}${kategorie ? ' and moved next to #welcome' : ''}.` }
      : { ok: false, text: `Could not rename #${alt.name} (${status()}) - does the bot have "Manage Channels"?` };
  }
  const id = idAus(await ruf(`/guilds/${SERVER}/channels`, 'POST', {
    name: VERBINDEN_KANAL, type: 0, topic: thema, ...(kategorie ? { parent_id: kategorie } : {}),
    // Nur die Aushaenge: @everyone liest, schreibt aber nicht.
    permission_overwrites: [{ id: SERVER, type: 0, allow: '0', deny: String(RECHT_SCHREIBEN) }],
  }));
  return id ? { ok: true, kanal: id, zeile: `#${VERBINDEN_KANAL}: created.` } : { ok: false, text: `Could not create #${VERBINDEN_KANAL} (${status()}) - does the bot have "Manage Channels"?` };
}

/**
 * Admin "Post / update #connect-account": die vier Aushaenge in dieser Reihenfolge. Vorhandene werden bearbeitet; fehlt einer (geloescht), werden er
 * und alle danach neu gepostet - so bleibt die Reihenfolge. Rollen werden angelegt, wenn sie fehlen.
 */
export async function verbindenPosten(): Promise<{ ok: boolean; text: string }> {
  if (!discordDa()) return { ok: false, text: 'No Discord bot token on the server.' };
  const s = await liesStand();
  const k = await kanalBereit(s);
  if (!k.ok) return { ok: false, text: k.text };
  const zeilen = [k.zeile];
  const nachrichten: Partial<Record<Teil, string>> = { ...(s.nachrichten ?? {}) };
  let neuAb = -1;
  for (let i = 0; i < TEILE.length; i += 1) {
    const teil = TEILE[i];
    const id = nachrichten[teil];
    if (neuAb < 0 && id && idAus(await ruf(`/channels/${k.kanal}/messages/${id}`, 'PATCH', aushang(teil, s)))) continue;
    if (neuAb < 0) {
      neuAb = i;
      // Alles danach weg, damit die Reihenfolge stimmt.
      for (const spaeter of TEILE.slice(i + 1)) {
        const alt = nachrichten[spaeter];
        if (alt) await ruf(`/channels/${k.kanal}/messages/${alt}`, 'DELETE');
        delete nachrichten[spaeter];
      }
    }
    const neu = idAus(await ruf(`/channels/${k.kanal}/messages`, 'POST', aushang(teil, s)));
    if (!neu) { zeilen.push(`✗ Discord refused the "${teil}" post (${status()}).`); break; }
    nachrichten[teil] = neu;
    if (i === 0) await anpinnen(k.kanal, neu);
  }
  zeilen.push(neuAb < 0 ? 'All four posts updated.' : neuAb === 0 ? 'Posted all four posts.' : `Updated ${neuAb}, posted ${TEILE.length - neuAb} new.`);
  for (const r of [KONTO_ROLLE, VERIFIZIERT_ROLLE, ...(streamerAn(s) ? [STREAMER_ROLLE] : [])]) await rolle(r, true);
  await aendereStand((x) => { x.kanal = k.kanal; x.nachrichten = nachrichten; });
  const p = await verbindenPruefen();
  return { ok: zeilen.every((z) => !z.startsWith('✗')) && p.ok, text: [...zeilen, '', ...p.zeilen].join('\n') };
}

/** Was der Bot darf - mit genau dem, was in Discord fehlt. */
export async function verbindenPruefen(): Promise<{ ok: boolean; zeilen: string[] }> {
  if (!discordDa()) return { ok: false, zeilen: ['No Discord bot token on the server.'] };
  const ich = await ruf('/users/@me', 'GET') as { id?: string } | null;
  if (!ich?.id) return { ok: false, zeilen: [status() === 401 ? CUP_TOKEN_FEHLT : `Discord did not answer (${status()}).`] };
  const [mitglied, alle, s] = await Promise.all([ruf(`/guilds/${SERVER}/members/${ich.id}`, 'GET'), rollen(true), liesStand()]);
  const meine = new Set(((mitglied as { roles?: string[] } | null)?.roles ?? []));
  const botRollen = alle.filter((r) => meine.has(r.id) || r.id === SERVER);
  let rechte = BigInt(0);
  for (const r of botRollen) rechte |= BigInt(r.permissions || '0');
  const admin = (rechte & RECHT_ADMIN) !== BigInt(0);
  const hat = (b: bigint) => admin || (rechte & b) !== BigInt(0);
  const hoechste = Math.max(0, ...botRollen.filter((r) => r.id !== SERVER).map((r) => r.position));
  const zeilen: string[] = [];
  let ok = true;
  if (!hat(RECHT_ROLLEN)) { ok = false; zeilen.push('✗ The bot lacks "Manage Roles" - Server Settings → Roles → (bot role) → enable Manage Roles.'); } else zeilen.push('✓ Manage Roles');
  if (!hat(RECHT_KANAELE)) zeilen.push('• No "Manage Channels" - only needed to create or rename #connect-account.'); else zeilen.push('✓ Manage Channels');
  if (!hat(RECHT_SPITZNAME)) zeilen.push(`• No "Manage Nicknames" - only needed if nicknames should become the Epic name${s.spitzname ? ' (switched on!)' : ''}.`); else zeilen.push('✓ Manage Nicknames');
  for (const name of [KONTO_ROLLE, VERIFIZIERT_ROLLE, STREAMER_ROLLE]) {
    if (name === STREAMER_ROLLE && !streamerAn(s)) { zeilen.push(`• "${STREAMER_ROLLE}" role is switched off.`); continue; }
    const r = alle.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!r) zeilen.push(`• Role "${name}" does not exist yet - it is created when you post the channel (or with the first link).`);
    else if (r.position >= hoechste) { ok = false; zeilen.push(`✗ The bot's role is BELOW "${name}" - Server Settings → Roles: drag the bot's role above "${name}".`); } else zeilen.push(`✓ Bot role is above "${name}"`);
  }
  return { ok, zeilen };
}

/**
 * Admin "Sync roles": jedes Konto mit verknuepftem Discord bekommt "CompHub Account" (dazu "Verified" bei bestaetigtem Epic, "Streamer" bei Twitch).
 * Die Mitgliederliste einmal holen (braucht den Server Members Intent, wie die Willkommens-DMs), dann nur die fehlenden Rollen geben.
 */
export async function rollenAbgleichen(): Promise<{ ok: boolean; text: string }> {
  if (!discordDa()) return { ok: false, text: 'No Discord bot token on the server.' };
  const s = await liesStand();
  const konten = await kontenMitDiscord();
  const ids: Record<string, string | null> = {};
  for (const n of [KONTO_ROLLE, VERIFIZIERT_ROLLE, STREAMER_ROLLE]) ids[n] = (await rolle(n, n !== STREAMER_ROLLE || streamerAn(s)))?.id ?? null;
  // Mitglieder: Id -> Rollen. Ohne Liste (403, Intent aus) wird je Konto blind gegeben - Discord sagt 404 fuer Nicht-Mitglieder.
  const mitglieder = new Map<string, string[]>();
  let liste = true;
  let nach = '0';
  for (let seite = 0; seite < 50; seite += 1) {
    const r = await ruf(`/guilds/${SERVER}/members?limit=1000&after=${nach}`, 'GET');
    if (!Array.isArray(r)) { liste = seite > 0; break; }
    for (const m of r as Array<{ user?: { id?: string }; roles?: string[] }>) if (m.user?.id) mitglieder.set(m.user.id, m.roles ?? []);
    if (r.length < 1000) break;
    nach = (r[r.length - 1] as { user?: { id?: string } }).user?.id ?? nach;
  }
  let gegeben = 0; let schonDa = 0; let nichtAufServer = 0; let fehler = 0;
  const start = Date.now();
  let abgebrochen = false;
  for (const k of konten) {
    if (Date.now() - start > 240_000) { abgebrochen = true; break; }
    const soll = [KONTO_ROLLE, k.epicVerifiziert ? VERIFIZIERT_ROLLE : null, k.twitch && streamerAn(s) ? STREAMER_ROLLE : null].filter((x): x is string => Boolean(x));
    if (liste && !mitglieder.has(k.discordId)) { nichtAufServer += 1; continue; }
    const hat = mitglieder.get(k.discordId) ?? [];
    let alles = true;
    for (const n of soll) {
      const id = ids[n];
      if (!id) { fehler += 1; continue; }
      if (hat.includes(id)) continue;
      alles = false;
      const ok = await rolleGeben(k.discordId, n);
      if (ok) gegeben += 1;
      else if (status() === 404) { nichtAufServer += 1; break; }
      else fehler += 1;
      await new Promise((w) => setTimeout(w, 250));
    }
    if (alles) schonDa += 1;
  }
  const text = [
    `${konten.length} CompHub accounts have Discord linked.`,
    `${gegeben} roles given · ${schonDa} already had everything · ${nichtAufServer} not on the server${fehler ? ` · ${fehler} failed (check bot permissions)` : ''}.`,
    liste ? '' : 'Member list not readable (Server Members Intent off?) - roles were given one by one.',
    abgebrochen ? 'Stopped after 4 minutes - press again to continue.' : '',
  ].filter(Boolean).join('\n');
  await aendereStand((x) => { x.abgleich = { zeit: new Date().toISOString(), text }; });
  return { ok: fehler === 0, text };
}

/** Fuer die Admin-Tafel. */
export async function verbindenAuskunft(): Promise<{ gepostet: boolean; kanal: string | null; spitzname: boolean; streamerRolle: boolean; abgleich: VerbindenStand['abgleich'] | null }> {
  const s = await liesStand();
  return { gepostet: Boolean(s.nachrichten?.konto), kanal: s.kanal ?? null, spitzname: Boolean(s.spitzname), streamerRolle: streamerAn(s), abgleich: s.abgleich ?? null };
}
