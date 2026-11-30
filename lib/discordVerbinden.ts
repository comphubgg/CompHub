/*
 * Die Kategorie "🔗 CONNECT ACCOUNT" im CompHub-Discord (Betreiber, 30.11.2026: "allgemein, nicht nur fuer den Cup"; dann "eine Kategorie mit einem
 * Kanal je Thema"). Je Kanal ein Aushang mit Knopf, @everyone liest nur (sehen, Verlauf lesen, nicht schreiben), der Bot schreibt:
 *   #comphub-account  "Connect CompHub account" (konto:verbinden) -> persoenlicher Link /api/discord/verbinden/<Marke> -> Anmeldung auf der Seite (mit
 *                     Discord, oder mit dem vorhandenen Konto) -> Discord-Id am CompHub-Konto (lib/konten dienste.discord), Rolle "CompHub Account", DM.
 *   #epic-games       "Verify with Epic Games" (verify:start) -> lib/discordEpicKonto, app/api/auth/epic/callback -> Rolle "Verified", DM.
 *   #twitch           "Link your Twitch" (twitch:start) -> /api/auth/twitch/authorize?discord=<Marke> -> Twitch an CompHub-Konto und Discord-Id,
 *                     Rolle "Streamer" (abschaltbar), DM. Wofuer: Watch-Party am Cup-Tag, Creator-Seiten.
 *   #my-account       "My account" (konto:ich) - was verknuepft ist, mit Knoepfen zum Neu-Verknuepfen.
 *   #stats            "My stats" (konto:stats, lib/discordProfil) und wie /stats geht - gibt es #check-stats schon, wird DAS hineingeschoben (Name und
 *                     Rechte bleiben), statt einen zweiten Stats-Kanal anzulegen.
 * Kategorie-, Kanal- und Nachrichten-Ids sind gemerkt: Umbenennen in Discord bricht nichts, ein zweiter Lauf bearbeitet statt doppelt zu posten.
 * Der fruehere Einzelkanal (#connect-account bzw. #epic-verification, Id gemerkt) wird beim Aufbau geloescht - nur genau diese gemerkte Id.
 *
 * Knopf-Symbole: die offiziellen Logos als Anwendungs-Emojis (emojisHochladen); fehlt eins, das Unicode-Zeichen.
 * Rollen: "CompHub Account" bekommt jeder mit CompHub-Konto und Discord - "Sync roles" (Admin) fuer alle, sonst bei der naechsten Interaktion
 * (rollenBeiInteraktion). Rollen werden nur gegeben, nie automatisch genommen (ausser beim Trennen von Twitch).
 * Discord-Rechte: "Manage Roles" mit der Bot-Rolle UEBER den drei Rollen, "Manage Channels"; fuer den Spitznamen "Manage Nicknames".
 * Gemerkt in der Ablage unter discord-verbinden/stand.json.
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
export const KATEGORIE_NAME = '🔗 CONNECT ACCOUNT';
const STATS_ALT = 'check-stats';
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
const RECHT_SEHEN = BigInt(0x400);
const RECHT_VERLAUF = BigInt(0x10000);
const RECHT_EINBETTEN = BigInt(0x4000);
const RECHT_NACHRICHTEN_VERWALTEN = BigInt(0x2000);
const RECHT_REAKTION = BigInt(0x40);
const RECHT_THREADS = BigInt(0x800000000) | BigInt(0x1000000000) | BigInt(0x4000000000);

/* ------------------------------------------------------------------ Stand */

export type Teil = 'konto' | 'epic' | 'twitch' | 'ich' | 'stats';
const TEILE: Teil[] = ['konto', 'epic', 'twitch', 'ich', 'stats'];
/** Die Kanalnamen (nur beim Anlegen und als Rueckfall im Text - gefunden wird ueber die gemerkte Id). */
export const KANAL_NAMEN: Record<Teil, string> = { konto: 'comphub-account', epic: 'epic-games', twitch: 'twitch', ich: 'my-account', stats: 'stats' };
type Marke = 'twitch' | 'epic' | 'comphub';
export interface VerbindenStand {
  /** Frueher: der eine Kanal (#connect-account / #epic-verification) - wird beim Aufbau der Kategorie geloescht. */
  kanal?: string;
  /** Frueher: die Nachrichten im einen Kanal. */
  nachrichten?: Partial<Record<string, string>>;
  kategorie?: string;
  kanaele?: Partial<Record<Teil, string>>;
  posts?: Partial<Record<Teil, string>>;
  /** Anwendungs-Emojis mit den offiziellen Logos (emojisHochladen). */
  emojis?: Partial<Record<Marke, { id: string; name: string }>>;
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

/** Der Verweis auf den Kanal eines Themas: <#id> (klickbar, ueberlebt Umbenennen) oder - noch nicht aufgebaut - #name. */
export const verweisAus = (s: VerbindenStand, teil: Teil) => (s.kanaele?.[teil] ? `<#${s.kanaele[teil]}>` : `#${KANAL_NAMEN[teil]}`);
export async function verweis(teil: Teil): Promise<string> { return verweisAus(await liesStand().catch(() => ({})), teil); }
/** Das Knopf-Symbol: das hochgeladene Logo, sonst das Unicode-Zeichen. */
const symbol = (s: VerbindenStand, marke: Marke, ersatz: string) => (s.emojis?.[marke] ? { id: s.emojis[marke]!.id, name: s.emojis[marke]!.name } : { name: ersatz });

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
  const fehltWo = [!v.epic ? `**Verify with Epic Games** in ${verweisAus(s, 'epic')}` : null, !v.twitch ? `**Link your Twitch** in ${verweisAus(s, 'twitch')}` : null].filter(Boolean);
  if (v.epic) await rolleGeben(discordId, VERIFIZIERT_ROLLE);
  if (v.twitch && streamerAn(s)) await rolleGeben(discordId, STREAMER_ROLLE);
  const dm = await direktnachricht(discordId, {
    embeds: [{
      title: '✅ Connected to CompHub',
      color: BLAU,
      description: [
        `Connected to CompHub account **${konto.name || 'your account'}**.${rolleOk ? ` You now have the **${KONTO_ROLLE}** role.` : ''}`,
        '',
        fehltWo.length ? `Next: ${fehltWo.join(' and ')}.` : 'Everything is linked - Epic and Twitch included.',
        `See what is linked any time: **My account** in ${verweisAus(s, 'ich')}.`,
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
        + `You can raise your hand and play CompHub cups and customs, and \`/stats\` shows your own stats. Changed accounts? Use **My account** in ${verweisAus(s, 'ich')}.`,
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
          : `Connect your CompHub account in ${verweisAus(s, 'konto')} so your stream shows up in the cup-day watch party and on creator pages.`,
        `Different channel or unlink: **My account** in ${verweisAus(s, 'ich')}.`,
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
const linkKnopf = (label: string, url: string, emoji?: string | { id?: string; name: string }) => ({ type: 2, style: 5, label, url, ...(emoji ? { emoji: typeof emoji === 'string' ? { name: emoji } : emoji } : {}) });
/** Das Knopf-Symbol einer Marke (Logo-Emoji oder Unicode) - auch fuer app/api/discord/interaktion. */
export async function knopfSymbol(marke: Marke): Promise<{ id?: string; name: string }> {
  return symbol(await liesStand().catch(() => ({})), marke, marke === 'twitch' ? '🟣' : marke === 'epic' ? '✅' : '🔗');
}

/** "Connect CompHub account" */
export async function kontoStartAntwort(discordId: string): Promise<KnopfAntwort> {
  const marke = verlinkeMarke(discordId);
  if (!marke) return { content: 'Connecting is not switched on yet - please try again later.' };
  const [konto, s] = await Promise.all([nachDienst('discord', discordId).catch(() => null), liesStand()]);
  const logo = symbol(s, 'comphub', '🔗');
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
      components: [{ type: 1, components: [linkKnopf('Connect a different account', kontoLink(marke), logo), linkKnopf('Open my account', `${SEITE}/account`)] }],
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
    components: [{ type: 1, components: [linkKnopf('Connect CompHub account', kontoLink(marke), logo)] }],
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
        v.konto ? `Twitch goes onto your CompHub account **${v.konto.name}** too.` : `Tip: connect your CompHub account in ${verweisAus(s, 'konto')} first, so your stream shows up on thecomphub.com.`,
        '',
        '🔒 CompHub only reads your channel name - never your password or stream key. The link is personal, works once and for 10 minutes.',
      ].filter((z, i) => i > 0 || z).join('\n'),
      footer: FUSS,
    }],
    components: [{ type: 1, components: [linkKnopf(v.twitch ? 'Link a different channel' : 'Link your Twitch', twitchLink(marke), symbol(s, 'twitch', '🟣'))] }],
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
    { name: 'CompHub account', value: k ? `✅ **${k.name}**${vip}` : `❌ Not connected - press **Connect CompHub account** (${verweisAus(s, 'konto')}).` },
    {
      name: 'Epic Games',
      value: v.epic ? `✅ **${v.epic.name || 'verified'}**${v.epic.quelle === 'konto' ? ' (from your CompHub account)' : ''}` : `❌ Not verified - press **Verify with Epic Games** (${verweisAus(s, 'epic')}).`,
    },
    {
      name: 'Twitch',
      value: v.twitch ? `✅ **${v.twitch.name || v.twitch.login}**${v.twitch.login ? ` · [twitch.tv/${v.twitch.login}](https://twitch.tv/${v.twitch.login})` : ''}` : `❌ Not linked - press **Link your Twitch** (${verweisAus(s, 'twitch')}, optional, for streamers).`,
    },
  ];
  const reihe1 = [
    m1 ? linkKnopf(k ? 'Change CompHub account' : 'Connect CompHub account', kontoLink(m1), symbol(s, 'comphub', '🔗')) : null,
    m2 ? linkKnopf(v.epic ? 'Verify a different Epic account' : 'Verify with Epic Games', `${epicLink(m2)}${v.epic ? '&anderes=1' : ''}`, symbol(s, 'epic', '✅')) : null,
    m3 ? linkKnopf(v.twitch ? 'Link a different Twitch' : 'Link your Twitch', twitchLink(m3), symbol(s, 'twitch', '🟣')) : null,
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

/* ------------------------------------------------------------------ Die Kategorie */

function aushang(teil: Teil, s: VerbindenStand): Record<string, unknown> {
  const t: Record<Teil, { embed: Einbettung; knoepfe: unknown[] }> = {
    konto: {
      embed: {
        title: 'Connect your CompHub account',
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
      knoepfe: [{ type: 2, style: 1, label: 'Connect CompHub account', custom_id: 'konto:verbinden', emoji: symbol(s, 'comphub', '🔗') }],
    },
    epic: {
      embed: {
        title: 'Verify your Epic Games account',
        color: 0x3b82f6,
        description: [
          `Needed for CompHub cups and customs - and so \`/stats\` knows which account is yours.`,
          '',
          '**1.** Press **Verify with Epic Games** - you get a personal link (only you see it).',
          '**2.** Sign in on the official Epic Games page and allow CompHub.',
          `**3.** Done: you get the **${VERIFIZIERT_ROLLE}** role and a DM from CompHub.`,
          '',
          '🔒 CompHub never sees your password - only your Epic account id and display name (public info). One Epic account per Discord account.',
        ].join('\n'),
        footer: FUSS,
      },
      knoepfe: [{ type: 2, style: 3, label: 'Verify with Epic Games', custom_id: 'verify:start', emoji: symbol(s, 'epic', '✅') }],
    },
    twitch: {
      embed: {
        title: 'Link your Twitch',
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
      knoepfe: [{ type: 2, style: 1, label: 'Link your Twitch', custom_id: 'twitch:start', emoji: symbol(s, 'twitch', '🟣') }],
    },
    ich: {
      embed: {
        title: 'My account',
        color: BLAU,
        description: [
          'See what is linked to your Discord - CompHub account, Epic Games, Twitch and VIP status - with buttons to re-link or unlink.',
          '',
          `Not connected yet? Start in ${verweisAus(s, 'konto')}, then ${verweisAus(s, 'epic')} and ${verweisAus(s, 'twitch')}.`,
          'Only you see the answer.',
        ].join('\n'),
        footer: FUSS,
      },
      knoepfe: [{ type: 2, style: 2, label: 'My account', custom_id: 'konto:ich', emoji: { name: '👤' } }],
    },
    stats: {
      embed: {
        title: 'My stats',
        color: BLAU,
        description: [
          '**My stats** shows your Fortnite stats - level, ranked, wins, win rate, K/D, matches, playtime - plus earnings, events and Power Ranking if you play competitive. Only you see it.',
          '',
          '**/stats** works in every channel:',
          '• `/stats` - your own stats (verify your Epic account first)',
          '• `/stats player:<Epic name>` - anyone; pick a suggestion while typing',
          '• `/stats player:<name> cup:<cup>` - one tournament in detail',
          '• add `only_me:True` so only you see the answer',
          '',
          `Your stats need a verified Epic account: ${verweisAus(s, 'epic')}.`,
        ].join('\n'),
        footer: FUSS,
      },
      knoepfe: [{ type: 2, style: 1, label: 'My stats', custom_id: 'konto:stats', emoji: { name: '📊' } }],
    },
  };
  return { embeds: [t[teil].embed], components: [{ type: 1, components: t[teil].knoepfe }], allowed_mentions: { parse: [] } };
}

const THEMEN: Record<Teil, string> = {
  konto: 'Connect your Discord to your CompHub account.',
  epic: 'Verify your Epic Games account - needed for cups and customs.',
  twitch: 'Link your Twitch - cup-day watch party and creator pages.',
  ich: 'See what is linked to your account.',
  stats: 'Your Fortnite stats - and how /stats works.',
};

/**
 * Admin "Rebuild connect category": Kategorie (unter der von #welcome) und je Thema ein Kanal, je ein Aushang. Idempotent: gemerkte Ids werden
 * wiederverwendet und Nachrichten bearbeitet. Den frueheren Einzelkanal (gemerkte Id s.kanal) loescht er - und nur den.
 */
export async function kategorieAufbauen(): Promise<{ ok: boolean; text: string }> {
  if (!discordDa()) return { ok: false, text: 'No Discord bot token on the server.' };
  const s = await liesStand();
  const alle = await alleKanaele();
  if (!alle.length) return { ok: false, text: status() === 401 ? CUP_TOKEN_FEHLT : `Discord did not answer (${status() || 'no connection'}) - try again in a minute.` };
  const ich = await ruf('/users/@me', 'GET') as { id?: string } | null;
  const zeilen: string[] = [];
  let ok = true;
  const lesen = { id: SERVER, type: 0, allow: String(RECHT_SEHEN | RECHT_VERLAUF), deny: String(RECHT_SCHREIBEN | RECHT_REAKTION | RECHT_THREADS) };
  const bot = ich?.id ? [{ id: ich.id, type: 1, allow: String(RECHT_SEHEN | RECHT_VERLAUF | RECHT_SCHREIBEN | RECHT_EINBETTEN | RECHT_NACHRICHTEN_VERWALTEN), deny: '0' }] : [];
  const rechte = [lesen, ...bot];

  // 1. Die Kategorie: gemerkt, sonst gleichnamig, sonst neu.
  let gefunden: string | null = alle.find((k) => k.id === s.kategorie && k.type === 4)?.id
    ?? alle.find((k) => k.type === 4 && namensKern(k.name).replace(/[^a-z0-9]+/g, ' ').trim() === 'connect account')?.id ?? null;
  if (!gefunden) {
    gefunden = idAus(await ruf(`/guilds/${SERVER}/channels`, 'POST', { name: KATEGORIE_NAME, type: 4, permission_overwrites: rechte }));
    if (!gefunden) return { ok: false, text: `Could not create the category (${status()}) - does the bot have "Manage Channels"?` };
    zeilen.push(`Category "${KATEGORIE_NAME}" created.`);
  } else zeilen.push('Category found.');
  const kategorie: string = gefunden;

  // Gleich unter die Kategorie von #welcome (nur die Reihenfolge der Kategorien).
  const welcome = alle.find((k) => k.type === 0 && gleich(k.name, 'welcome'));
  const kats = alle.filter((k) => k.type === 4 && k.id !== kategorie).sort((x, y) => ((x as { position?: number }).position ?? 0) - ((y as { position?: number }).position ?? 0));
  const nach = welcome?.parent_id ? kats.findIndex((k) => k.id === welcome.parent_id) : -1;
  const reihe = [...kats.slice(0, nach + 1), { id: kategorie }, ...kats.slice(nach + 1)];
  const jetztReihe = alle.filter((k) => k.type === 4).sort((x, y) => ((x as { position?: number }).position ?? 0) - ((y as { position?: number }).position ?? 0)).map((k) => k.id);
  if (nach >= 0 && JSON.stringify(jetztReihe) !== JSON.stringify(reihe.map((k) => k.id))) {
    await ruf(`/guilds/${SERVER}/channels`, 'PATCH', reihe.map((k, i) => ({ id: k.id, position: i })));
    zeilen.push(status() === 204 || status() === 200 ? 'Category moved below the welcome category.' : `• Could not move the category (${status()}) - drag it in Discord.`);
  }

  // 2. Die Kanaele.
  const kanaele: Partial<Record<Teil, string>> = {};
  for (const teil of TEILE) {
    const gemerkt = alle.find((k) => k.id === s.kanaele?.[teil] && k.type === 0);
    const imOrdner = alle.find((k) => k.type === 0 && k.parent_id === kategorie && gleich(k.name, KANAL_NAMEN[teil]));
    const alterStats = teil === 'stats' ? alle.find((k) => k.type === 0 && gleich(k.name, STATS_ALT)) : undefined;
    const da = gemerkt ?? imOrdner ?? alterStats;
    if (da) {
      kanaele[teil] = da.id;
      // Nur in die Kategorie schieben - Name und Rechte eines vorhandenen Kanals (z. B. #check-stats) bleiben.
      if (da.parent_id !== kategorie) {
        await ruf(`/channels/${da.id}`, 'PATCH', { parent_id: kategorie });
        zeilen.push(status() === 200 ? `#${da.name} moved into the category.` : `• Could not move #${da.name} (${status()}).`);
      }
      continue;
    }
    const id = idAus(await ruf(`/guilds/${SERVER}/channels`, 'POST', { name: KANAL_NAMEN[teil], type: 0, parent_id: kategorie, topic: THEMEN[teil], permission_overwrites: rechte }));
    if (!id) { ok = false; zeilen.push(`✗ Could not create #${KANAL_NAMEN[teil]} (${status()}).`); continue; }
    kanaele[teil] = id;
    zeilen.push(`#${KANAL_NAMEN[teil]} created.`);
  }
  // Reihenfolge in der Kategorie.
  const ids = TEILE.map((t) => kanaele[t]).filter((x): x is string => Boolean(x));
  if (ids.length > 1) await ruf(`/guilds/${SERVER}/channels`, 'PATCH', ids.map((id, i) => ({ id, position: i, parent_id: kategorie })));

  // 3. Die Aushaenge - mit dem Stand, der die neuen Kanal-Ids kennt (die Texte verweisen aufeinander).
  const neuS: VerbindenStand = { ...s, kategorie, kanaele };
  const posts: Partial<Record<Teil, string>> = { ...(s.posts ?? {}) };
  let bearbeitet = 0; let neu = 0;
  for (const teil of TEILE) {
    const kanal = kanaele[teil];
    if (!kanal) continue;
    // Eine gemerkte Nachricht gilt nur im selben Kanal.
    const alt = s.kanaele?.[teil] === kanal ? posts[teil] : undefined;
    if (alt && idAus(await ruf(`/channels/${kanal}/messages/${alt}`, 'PATCH', aushang(teil, neuS)))) { bearbeitet += 1; continue; }
    const id = idAus(await ruf(`/channels/${kanal}/messages`, 'POST', aushang(teil, neuS)));
    if (!id) { ok = false; zeilen.push(`✗ Discord refused the post in #${KANAL_NAMEN[teil]} (${status()}).`); delete posts[teil]; continue; }
    posts[teil] = id; neu += 1;
    await anpinnen(kanal, id);
  }
  zeilen.push(`${bearbeitet} posts updated, ${neu} posted.`);

  // 4. Der fruehere Einzelkanal: nur die gemerkte Id, nie einer der neuen Kanaele.
  const neueIds = new Set([kategorie, ...ids]);
  let altWeg = false;
  if (s.kanal && !neueIds.has(s.kanal)) {
    const alterKanal = alle.find((k) => k.id === s.kanal);
    if (!alterKanal) altWeg = true;
    else {
      await ruf(`/channels/${s.kanal}`, 'DELETE');
      altWeg = status() === 200 || status() === 204 || status() === 404;
      zeilen.push(altWeg ? `Old channel #${alterKanal.name} deleted.` : `• Could not delete the old #${alterKanal.name} (${status()}) - delete it by hand.`);
    }
  }

  for (const r of [KONTO_ROLLE, VERIFIZIERT_ROLLE, ...(streamerAn(s) ? [STREAMER_ROLLE] : [])]) await rolle(r, true);
  await aendereStand((x) => {
    x.kategorie = kategorie; x.kanaele = kanaele; x.posts = posts;
    if (altWeg) { delete x.kanal; delete x.nachrichten; }
  });
  const p = await verbindenPruefen();
  return { ok: ok && p.ok, text: [...zeilen, '', ...p.zeilen].join('\n') };
}

/* ------------------------------------------------------------------ Logos als Anwendungs-Emojis */

/*
 * Die offiziellen Dateien, unveraendert (nur wenn groesser als Discords 256 KB auf 128 x 128 verkleinert):
 *   twitch:  das Glitch-Logo (Twitch Purple) aus Twitchs Markenpaket brand.twitch.com/uploads/Twitch-Brand.zip, Datei unveraendert unter
 *            public/marken/twitch-glitch-purple.png (sha256 0a7bc78f...; das Paket d892d03a..., geholt am 30.11.2026 ueber GitHub Actions)
 *   comphub: public/logos/CompHub-Logo.png
 *   epic:    Epics eigene Seiten (Presse/Marke) sperren automatische Abrufe (403, auch von GitHub aus, 30.11.2026) - ohne offizielle Datei bleibt
 *            das Unicode-Zeichen. Liegt einmal eine offizielle Datei unter public/marken/epic-games.png, wird sie genommen.
 */
const LOGO_DATEIEN: Record<Marke, string> = {
  twitch: 'public/marken/twitch-glitch-purple.png',
  epic: 'public/marken/epic-games.png',
  comphub: 'public/logos/CompHub-Logo.png',
};
const EMOJI_NAMEN: Record<Marke, string> = { twitch: 'twitch', epic: 'epicgames', comphub: 'comphub' };

export async function emojisHochladen(): Promise<{ ok: boolean; text: string }> {
  if (!discordDa()) return { ok: false, text: 'No Discord bot token on the server.' };
  const app = await ruf('/applications/@me', 'GET') as { id?: string } | null;
  if (!app?.id) return { ok: false, text: status() === 401 ? CUP_TOKEN_FEHLT : `Discord did not answer (${status()}).` };
  const vorhanden = await ruf(`/applications/${app.id}/emojis`, 'GET') as { items?: Array<{ id: string; name: string }> } | null;
  const liste = vorhanden?.items ?? [];
  const [fs, path] = await Promise.all([import('fs/promises'), import('path')]);
  const zeilen: string[] = [];
  const emojis: Partial<Record<Marke, { id: string; name: string }>> = {};
  for (const marke of ['comphub', 'epic', 'twitch'] as Marke[]) {
    const name = EMOJI_NAMEN[marke];
    const da = liste.find((e) => e.name === name);
    if (da) { emojis[marke] = { id: da.id, name }; zeilen.push(`✓ :${name}: already uploaded`); continue; }
    const roh = await fs.readFile(path.join(process.cwd(), LOGO_DATEIEN[marke])).catch(() => null);
    if (!roh) { zeilen.push(`• ${marke}: no official logo file on the server - the button keeps its emoji.`); continue; }
    // Die Datei selbst, wenn sie unter Discords Grenze (256 KB) liegt - sonst auf 128 x 128 verkleinert (das Logo bleibt, wie es ist).
    let png: Buffer = roh;
    if (roh.length > 250_000) {
      try {
        const { default: sharp } = await import('sharp');
        png = await sharp(roh).resize(128, 128, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
      } catch (e) { zeilen.push(`✗ ${marke}: could not shrink the logo (${(e as Error).message}).`); continue; }
    }
    const neu = await ruf(`/applications/${app.id}/emojis`, 'POST', { name, image: `data:image/png;base64,${png.toString('base64')}` }) as { id?: string } | null;
    if (neu?.id) { emojis[marke] = { id: neu.id, name }; zeilen.push(`✓ :${name}: uploaded`); } else zeilen.push(`✗ ${marke}: Discord refused the upload (${status()}) - the button keeps its emoji.`);
  }
  await aendereStand((x) => { x.emojis = emojis; });
  return { ok: !zeilen.some((z) => z.startsWith('✗')), text: [...zeilen, '', 'Press "Rebuild connect category" so the buttons use them.'].join('\n') };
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
  if (!hat(RECHT_KANAELE)) { ok = false; zeilen.push('✗ The bot lacks "Manage Channels" - needed to build the connect category.'); } else zeilen.push('✓ Manage Channels');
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
export async function verbindenAuskunft(): Promise<{ gepostet: boolean; kategorie: string | null; altKanal: boolean; emojis: string[]; spitzname: boolean; streamerRolle: boolean; abgleich: VerbindenStand['abgleich'] | null }> {
  const s = await liesStand();
  return {
    gepostet: Boolean(s.posts?.konto), kategorie: s.kategorie ?? null, altKanal: Boolean(s.kanal), emojis: Object.keys(s.emojis ?? {}),
    spitzname: Boolean(s.spitzname), streamerRolle: streamerAn(s), abgleich: s.abgleich ?? null,
  };
}
