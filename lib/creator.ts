import crypto from 'crypto';
import { aendereJson, liesJson } from '@/lib/ablage';
import type { Konto } from '@/lib/konten';
import { flaechenPruefen, flaecheZu, rechteckig, type DropFlaeche, type DropKartenDaten } from '@/lib/dropFlaechen';
import { standardFlaechen } from '@/lib/dropStandard';
import { BR_RAHMEN, type Rahmen } from '@/lib/zonenKarte';
import { RELOAD_INSELN } from '@/app/replays/inselKarten';
import {
  MODI, STANDARD_PLATZ, STANDARD_ELIM, ZUGAENGE, platzAusBereichen, preisePruefen, vorlageVon, slugPruefen, wertungLesen, bestenliste, topKonten, anmeldungPruefen, teamName,
  teamsAusAnmeldungen, sessionPhase, manuellPruefen, epicIdNorm,
} from '@/lib/creatorWertung.mjs';

/*
 * Creator-Seiten, Phase 1 (Betreiber, 30.11.2026): "CompHub for creators who host customs". Ablage und Ablaeufe - die Logik ohne Ablage steht in
 * lib/creatorWertung.mjs.
 *
 * Ablage (lib/ablage, privates Daten-Repo comphub-daten):
 *   creators.json                 die Profile ({ creators: [...] }) - anlegen kann nur der Admin (/admin/creators)
 *   creator-sessions/<slug>.json  die Sessions eines Creators mit Anmeldungen und Ergebnissen
 * Wer einen Creator pflegen darf, steht am Konto (Konto.creator = slug, gesetzt vom Admin in /admin/accounts) - wie der Esports-Zugang (Konto.org).
 *
 * Oeffentlich geht nur hinaus, was die Seite zeigt: Profil, Sessions, Teams (Epic-Namen), Drop Map, Leaderboard, Endkarte. Konto-Ids und
 * Epic-Konto-Ids der Angemeldeten sieht nur der Creator (und der Admin).
 */

export type Modus = keyof typeof MODI;
export type Zugang = 'offen' | 'freigabe' | 'qualifiziert';

export interface CreatorProfil {
  slug: string;
  name: string;
  bio: string;
  avatar: string | null;
  banner: string | null;
  twitch: string | null;
  socials: Record<string, string>;
  /** Nicht gelistet: keine Suchmaschine (noindex), keine Liste unter /c - nur wer den Link hat. */
  unlisted: boolean;
  /** Demo-Profil fuer den Betreiber - die Seite sagt das ueberall dazu. */
  demo?: boolean;
  angelegt: number;
}

export interface Anmeldung {
  kontoId: string;
  epicId: string;
  epic: string;
  team: string;
  zeit: number;
  status: 'drin' | 'wartet' | 'abgelehnt';
  /** Die beanspruchte Form der Drop Map (lib/dropFlaechen); x/y nur bei alten Eintraegen (freier Punkt, vor dem 30.11.2026). */
  drop?: { form?: string; x?: number; y?: number; zeit: number; vonHost?: boolean };
}

export interface SpielTeam {
  platz: number | null;
  spieler: Array<{ epicId: string | null; name: string; elims: number; schaden?: number; genommen?: number; treffer?: number; krit?: number; sturmSek?: number; strecke?: number }>;
}
/** Die weiteren Replay-Werte eines Spielers fuer die Statistik-Kacheln - nur die vorhandenen. */
const extraWerte = (x: SpielTeam['spieler'][number]) => Object.fromEntries((['genommen', 'treffer', 'krit', 'sturmSek', 'strecke'] as const)
  .filter((f) => Number.isFinite(x[f])).map((f) => [f, x[f] as number]));
export interface Spiel {
  nr: number;
  quelle: 'replay' | 'manuell';
  zeit: number;
  teams: SpielTeam[];
  playlist?: string | null;
  laengeSek?: number | null;
  menschen?: number;
  landungen?: Array<{ epicId: string | null; name: string; x: number; y: number }>;
  tode?: Array<{ epicId: string | null; name: string; x: number; y: number; platz: number | null }>;
  zonen?: Array<{ x: number; y: number; r: number }>;
  /** Der Upload, aus dem das Spiel kam (Name im Eingang) - gegen doppeltes Uebernehmen. */
  upload?: string;
  /** Woher die Daten stammen, wenn nicht aus einem eigenen Upload (Demo: ein echtes Turnier-Match aus den CompHub-Replays). */
  herkunft?: string;
}

export interface Preis { id: string; art: string; von: number | null; bis: number | null; name: string; text: string; betrag: string; bild: string | null }

export interface CreatorSession {
  id: string;
  name: string;
  beginn: number;
  modus: Modus;
  spieleZahl: number;
  karte: string;
  /** Punkte je Platz (1..n), je Elim und - optional - hoechstens so viele Elims je Spiel (lib/creatorWertung). */
  wertung: { platz: number[]; elim: number; elimMax?: number | null };
  /** Eigene Preise des Creators (lib/creatorWertung preisePruefen) - nie CompHub-Leistungen. */
  preise?: Preis[];
  qualiText: string;
  zugang: Zugang;
  anmeldungOffen: boolean;
  plaetze: number;
  qualifiziert: string[];
  qualiQuelle?: { session: string; topN: number; zeit: number } | null;
  anmeldungen: Record<string, Anmeldung>;
  spiele: Spiel[];
  beendet?: boolean;
  /** Wann der Creator die Session beendet hat (ms) - die Lobby-Bots entfernen ihre Freunde 2 h danach (lib/creatorWertung.mjs sessionEnde). */
  beendetAm?: number;
  /** Ausstehende Replay-Uploads: Name im Eingang -> Spielnummer. */
  uploads?: Record<string, { nr: number; zeit: number; datei: string; groesse: number; hash?: string }>;
  /** Eigener Satz Formen der Drop Map - fehlt: der Standard der Insel (lib/dropStandard). Beim ersten Beanspruchen wird der Standard hier festgehalten. */
  formen?: DropFlaeche[];
  /** Drop Map gesperrt: Spieler koennen ihre Stelle nicht mehr waehlen. */
  dropGesperrt?: boolean;
  demo?: boolean;
  angelegt: number;
}

const PROFILE = 'creators.json';
const sessionDatei = (slug: string) => `creator-sessions/${slug}.json`;

/* ------------------------------------------------------------ Karten */

export interface KartenWahl { id: string; titel: string; art: 'br' | 'reload'; bild: string; rahmen: Rahmen | null }

/*
 * Die Karten zur Wahl: die Battle-Royale-Karte der laufenden Saison und alle Reload-Karten - aus den Kartenbildern des Werkzeugs
 * (app/api/karten-bild, kartenbilder/karten.json), ohne die Zweitfassungen ("eigenes Bild", "nah"). Fuer die Endkarte braucht es den
 * geeichten Weltausschnitt (lib/zonenKarte): die grosse Karte je Saison (BR_RAHMEN; das hochgeladene Bild battle-royale-s43 ist
 * Bildpunkt fuer Bildpunkt /bilder/karte-s43.png, gemessen 30.11.2026) und Nitemare Island (RELOAD_INSELN SourSpawn). Andere Reload-Inseln
 * sind nicht geeicht: dort gibt es die Drop Map, die Endkarte aber ohne Orte.
 */
export async function kartenWahl(): Promise<KartenWahl[]> {
  const alle = await liesJson<Array<{ id: string; titel: string }>>('kartenbilder/karten.json', []).catch(() => []);
  const br = alle.filter((k) => /^battle-royale-s(\d+)$/.test(k.id))
    .sort((a, b) => Number(b.id.match(/\d+$/)?.[0]) - Number(a.id.match(/\d+$/)?.[0]))[0];
  const reload = alle.filter((k) => /^reload-/.test(k.id) && !/-(png|nah)$/.test(k.id)).sort((a, b) => a.titel.localeCompare(b.titel));
  const nitemare = RELOAD_INSELN.SourSpawn;
  const raus: KartenWahl[] = [];
  if (br) {
    const saison = Number(br.id.match(/\d+$/)?.[0]);
    raus.push({ id: br.id, titel: `Battle Royale (Season ${saison})`, art: 'br', bild: `/api/karten-bild?id=${br.id}&datei=1`, rahmen: BR_RAHMEN[saison] ?? null });
  }
  for (const k of reload) {
    raus.push({
      id: k.id, titel: k.titel.replace(/^Reload - /, 'Reload: '), art: 'reload', bild: `/api/karten-bild?id=${encodeURIComponent(k.id)}&datei=1`,
      rahmen: nitemare && nitemare.bild.includes(`id=${k.id}&`) ? { x0: nitemare.x0, y0: nitemare.y0, spanne: nitemare.spanne } : null,
    });
  }
  return raus;
}

async function karteVon(id: string): Promise<KartenWahl | null> {
  return (await kartenWahl()).find((k) => k.id === id) ?? null;
}

/* ------------------------------------------------------------ Profile */

export async function alleCreators(): Promise<CreatorProfil[]> {
  return (await liesJson<{ creators?: CreatorProfil[] }>(PROFILE, { creators: [] }).catch(() => ({ creators: [] }))).creators ?? [];
}

export async function creatorNach(slug: string): Promise<CreatorProfil | null> {
  const s = String(slug ?? '').toLowerCase();
  return (await alleCreators()).find((c) => c.slug === s) ?? null;
}

const urlOk = (s: unknown) => typeof s === 'string' && /^https:\/\/[^\s"'<>]{4,500}$/.test(s.trim());
const SOCIALS = ['x', 'youtube', 'tiktok', 'twitch', 'instagram', 'discord', 'website'] as const;

function profilFelder(e: Record<string, unknown>): { felder?: Partial<CreatorProfil>; fehler?: string } {
  const f: Partial<CreatorProfil> = {};
  if (e.name !== undefined) {
    const n = String(e.name ?? '').trim().replace(/\s+/g, ' ');
    if (n.length < 2 || n.length > 40) return { fehler: 'The name needs 2-40 characters.' };
    f.name = n;
  }
  if (e.bio !== undefined) f.bio = String(e.bio ?? '').trim().slice(0, 600);
  for (const feld of ['avatar', 'banner'] as const) {
    if (e[feld] === undefined) continue;
    const v = String(e[feld] ?? '').trim();
    if (v && !urlOk(v)) return { fehler: `The ${feld} must be an https:// image link.` };
    f[feld] = v || null;
  }
  if (e.twitch !== undefined) {
    const t = String(e.twitch ?? '').trim().toLowerCase().replace(/^https?:\/\/(www\.)?twitch\.tv\//, '').replace(/^@/, '').replace(/\/.*$/, '');
    if (t && !/^[a-z0-9_]{3,25}$/.test(t)) return { fehler: 'The Twitch channel looks wrong (3-25 characters: a-z, 0-9, _).' };
    f.twitch = t || null;
  }
  if (e.socials && typeof e.socials === 'object') {
    const s: Record<string, string> = {};
    for (const k of SOCIALS) {
      const v = String((e.socials as Record<string, unknown>)[k] ?? '').trim();
      if (!v) continue;
      if (!urlOk(v)) return { fehler: `The ${k} link must start with https://.` };
      s[k] = v;
    }
    f.socials = s;
  }
  if (e.unlisted !== undefined) f.unlisted = Boolean(e.unlisted);
  return { felder: f };
}

/** Admin: einen Creator anlegen. */
export async function creatorAnlegen(e: Record<string, unknown>): Promise<{ ok: boolean; fehler?: string; creator?: CreatorProfil }> {
  const sl = slugPruefen(e.slug);
  if (sl.fehler) return { ok: false, fehler: sl.fehler };
  const p = profilFelder({ name: e.name ?? e.slug, ...e });
  if (p.fehler) return { ok: false, fehler: p.fehler };
  let ergebnis: { ok: boolean; fehler?: string; creator?: CreatorProfil } = { ok: false };
  await aendereJson<{ creators: CreatorProfil[] }>(PROFILE, { creators: [] }, (d) => {
    d.creators ??= [];
    if (d.creators.some((c) => c.slug === sl.slug)) { ergebnis = { ok: false, fehler: 'A creator with this page name already exists.' }; return; }
    const c: CreatorProfil = {
      slug: sl.slug!, name: p.felder!.name ?? sl.slug!, bio: p.felder!.bio ?? '', avatar: p.felder!.avatar ?? null, banner: p.felder!.banner ?? null,
      twitch: p.felder!.twitch ?? null, socials: p.felder!.socials ?? {}, unlisted: e.unlisted === undefined ? true : Boolean(e.unlisted),
      ...(e.demo ? { demo: true } : {}), angelegt: Date.now(),
    };
    d.creators.push(c);
    ergebnis = { ok: true, creator: c };
  });
  return ergebnis;
}

export async function creatorAendern(slug: string, e: Record<string, unknown>): Promise<{ ok: boolean; fehler?: string }> {
  const p = profilFelder(e);
  if (p.fehler) return { ok: false, fehler: p.fehler };
  let ok = false;
  await aendereJson<{ creators: CreatorProfil[] }>(PROFILE, { creators: [] }, (d) => {
    const c = (d.creators ?? []).find((x) => x.slug === slug);
    if (!c) return;
    Object.assign(c, p.felder);
    ok = true;
  });
  return ok ? { ok: true } : { ok: false, fehler: 'Unknown creator.' };
}

export async function creatorLoeschen(slug: string): Promise<boolean> {
  let weg = false;
  await aendereJson<{ creators: CreatorProfil[] }>(PROFILE, { creators: [] }, (d) => {
    const vorher = (d.creators ?? []).length;
    d.creators = (d.creators ?? []).filter((c) => c.slug !== slug);
    weg = d.creators.length < vorher;
  });
  return weg;
}

/** Darf dieses Konto den Creator pflegen? Der Admin immer, sonst nur das Konto mit Konto.creator = slug. */
export function darfCreator(k: Konto | null, slug: string, admin: boolean): boolean {
  if (admin) return true;
  return Boolean(k && !k.gesperrt && k.creator && k.creator === slug);
}

/* ------------------------------------------------------------ Sessions */

export async function sessionsVon(slug: string): Promise<CreatorSession[]> {
  return (await liesJson<{ sessions?: CreatorSession[] }>(sessionDatei(slug), { sessions: [] }).catch(() => ({ sessions: [] }))).sessions ?? [];
}

async function aendereSessions<T>(slug: string, f: (liste: CreatorSession[]) => T): Promise<T> {
  let ergebnis: T | undefined;
  await aendereJson<{ sessions: CreatorSession[] }>(sessionDatei(slug), { sessions: [] }, (d) => {
    d.sessions ??= [];
    ergebnis = f(d.sessions);
  }, 1);
  return ergebnis as T;
}

const neueId = () => {
  for (;;) {
    const id = crypto.randomBytes(5).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 7);
    if (id.length === 7 && id !== 'manage') return id;
  }
};

async function sessionFelder(e: Record<string, unknown>, alt?: CreatorSession): Promise<{ felder?: Partial<CreatorSession>; fehler?: string }> {
  const f: Partial<CreatorSession> = {};
  if (e.name !== undefined || !alt) {
    const n = String(e.name ?? '').trim().replace(/\s+/g, ' ');
    if (n.length < 2 || n.length > 60) return { fehler: 'The session name needs 2-60 characters.' };
    f.name = n;
  }
  if (e.beginn !== undefined || !alt) {
    const b = Number(e.beginn);
    if (!Number.isFinite(b) || b < Date.UTC(2025, 0, 1) || b > Date.now() + 400 * 86_400_000) return { fehler: 'Pick a valid date and time.' };
    f.beginn = Math.round(b);
  }
  if (e.modus !== undefined || !alt) {
    if (!(String(e.modus) in MODI)) return { fehler: 'Pick Solos, Duos, Trios or Squads.' };
    f.modus = String(e.modus) as Modus;
  }
  if (e.spieleZahl !== undefined || !alt) {
    const n = Number(e.spieleZahl);
    if (!Number.isInteger(n) || n < 1 || n > 20) return { fehler: 'The number of games must be between 1 and 20.' };
    f.spieleZahl = n;
  }
  if (e.karte !== undefined || !alt) {
    const k = await karteVon(String(e.karte ?? ''));
    if (!k) return { fehler: 'Pick a map.' };
    f.karte = k.id;
  }
  if (e.bereiche !== undefined) {
    // Der Punkte-Editor schickt Bereiche ("2-5: 50") - daraus die Platzpunkte (lib/creatorWertung platzAusBereichen).
    const b = platzAusBereichen(e.bereiche);
    if (b.fehler) return { fehler: b.fehler };
    e.platz = b.platz;
  }
  if (e.platz !== undefined || e.elim !== undefined || e.elimMax !== undefined || !alt) {
    const w = wertungLesen((e.platz ?? alt?.wertung.platz ?? STANDARD_PLATZ) as number[] | string, e.elim ?? alt?.wertung.elim ?? STANDARD_ELIM,
      e.elimMax !== undefined ? (e.elimMax as number | null) : (alt?.wertung.elimMax ?? null));
    if (w.fehler) return { fehler: w.fehler };
    f.wertung = w.wertung!;
  }
  if (e.preise !== undefined) {
    const p = preisePruefen(e.preise);
    if (p.fehler) return { fehler: p.fehler };
    f.preise = p.preise!;
  }
  if (e.qualiText !== undefined) f.qualiText = String(e.qualiText ?? '').trim().slice(0, 400);
  if (e.zugang !== undefined || !alt) {
    const z = String(e.zugang ?? 'offen');
    if (!ZUGAENGE.includes(z)) return { fehler: 'Unknown access mode.' };
    f.zugang = z as Zugang;
  }
  if (e.plaetze !== undefined || !alt) {
    const n = Number(e.plaetze ?? 100);
    if (!Number.isInteger(n) || n < 2 || n > 100) return { fehler: 'Player slots must be between 2 and 100.' };
    f.plaetze = n;
  }
  return { felder: f };
}

export async function sessionAnlegen(slug: string, e: Record<string, unknown>): Promise<{ ok: boolean; fehler?: string; id?: string }> {
  const s = await sessionFelder(e);
  if (s.fehler) return { ok: false, fehler: s.fehler };
  const id = neueId();
  await aendereSessions(slug, (liste) => {
    liste.push({
      id, name: s.felder!.name!, beginn: s.felder!.beginn!, modus: s.felder!.modus!, spieleZahl: s.felder!.spieleZahl!, karte: s.felder!.karte!,
      wertung: s.felder!.wertung!, qualiText: s.felder!.qualiText ?? '', zugang: s.felder!.zugang!, anmeldungOffen: false, plaetze: s.felder!.plaetze!,
      qualifiziert: [], anmeldungen: {}, spiele: [], ...(e.demo ? { demo: true } : {}), angelegt: Date.now(),
    });
  });
  return { ok: true, id };
}

export async function sessionAendern(slug: string, id: string, e: Record<string, unknown>): Promise<{ ok: boolean; fehler?: string }> {
  const alt = (await sessionsVon(slug)).find((x) => x.id === id);
  if (!alt) return { ok: false, fehler: 'Unknown session.' };
  const s = await sessionFelder(e, alt);
  if (s.fehler) return { ok: false, fehler: s.fehler };
  return aendereSessions(slug, (liste) => {
    const x = liste.find((y) => y.id === id);
    if (!x) return { ok: false, fehler: 'Unknown session.' };
    Object.assign(x, s.felder);
    if (e.anmeldungOffen !== undefined) x.anmeldungOffen = Boolean(e.anmeldungOffen);
    if (e.beendet !== undefined) {
      if (Boolean(e.beendet) && !x.beendet) x.beendetAm = Date.now();
      if (!e.beendet) delete x.beendetAm;
      x.beendet = Boolean(e.beendet);
    }
    return { ok: true };
  });
}

/** Admin: einen Preis entfernen - mit seinem Bild (Text und Bild sind oeffentliche Inhalte des Creators). */
export async function preisEntfernen(slug: string, sessionId: string, preisId: string): Promise<boolean> {
  let bild: string | null = null;
  const ok = await aendereSessions(slug, (liste) => {
    const s = liste.find((x) => x.id === sessionId);
    const p = s?.preise?.find((x) => x.id === preisId);
    if (!s || !p) return false;
    bild = p.bild;
    s.preise = s.preise!.filter((x) => x.id !== preisId);
    return true;
  });
  const datei = (bild as string | null)?.match(/datei=(creator-preise\/[a-z0-9-]+\.webp)$/)?.[1];
  if (ok && datei) {
    const { speicher } = await import('@/lib/ablage');
    await speicher.loesche(datei).catch(() => {});
  }
  return ok;
}

export async function sessionLoeschen(slug: string, id: string): Promise<boolean> {
  return aendereSessions(slug, (liste) => {
    const i = liste.findIndex((x) => x.id === id);
    if (i < 0) return false;
    liste.splice(i, 1);
    return true;
  });
}

/** Qualifizierte setzen: Epic-Konto-Ids von Hand und/oder "Top N aus Session X" (dieselbe Wertung wie deren Leaderboard). */
export async function qualiSetzen(slug: string, id: string, e: { ids?: unknown; vonSession?: unknown; topN?: unknown; ersetzen?: unknown }): Promise<{ ok: boolean; fehler?: string; zahl?: number }> {
  const liste = await sessionsVon(slug);
  let neu: string[] = [];
  let quelle: CreatorSession['qualiQuelle'] = undefined;
  if (e.vonSession) {
    const von = liste.find((x) => x.id === String(e.vonSession));
    if (!von || von.id === id) return { ok: false, fehler: 'Pick another session of yours.' };
    const n = Number(e.topN);
    if (!Number.isInteger(n) || n < 1 || n > 100) return { ok: false, fehler: 'Top N must be between 1 and 100.' };
    if (!von.spiele.length) return { ok: false, fehler: 'That session has no results yet.' };
    neu = topKonten(bestenliste(von.spiele, von.wertung), n);
    if (!neu.length) return { ok: false, fehler: 'The top teams of that session have no Epic accounts (manual results with names only).' };
    quelle = { session: von.id, topN: n, zeit: Date.now() };
  }
  if (e.ids !== undefined) {
    const roh = String(e.ids ?? '').split(/[\s,;]+/).map(epicIdNorm).filter(Boolean);
    const falsch = roh.find((x) => !/^[0-9a-f]{32}$/.test(x));
    if (falsch) return { ok: false, fehler: `"${falsch.slice(0, 40)}" is not an Epic account id (32 characters 0-9 a-f).` };
    neu = [...neu, ...roh];
  }
  return aendereSessions(slug, (l) => {
    const x = l.find((y) => y.id === id);
    if (!x) return { ok: false, fehler: 'Unknown session.' };
    x.qualifiziert = [...new Set([...(e.ersetzen ? [] : x.qualifiziert ?? []), ...neu])].slice(0, 400);
    if (quelle) x.qualiQuelle = quelle;
    if (e.ersetzen && !quelle) x.qualiQuelle = null;
    return { ok: true, zahl: x.qualifiziert.length };
  });
}

/* ------------------------------------------------------------ Spieler */

/**
 * Vorab-Freundschaft (Lobby-Bots, lib/lobbyDienst): wer in einer Session "drin" ist, bekommt seinen Bot, und der schickt ihm schon jetzt eine
 * Freundschaftsanfrage. Ein Team (gleicher Teamname in der Session) = ein Bot. Demo-Sessions nicht. Ist der Dienst nicht da, geschieht nichts.
 */
async function vorfreundMelden(slug: string, s: CreatorSession | undefined, a: Anmeldung | undefined): Promise<void> {
  if (!s || !a || s.demo || a.status !== 'drin' || !/^[0-9a-f]{32}$/.test(a.epicId)) return;
  const teil = (MODI[s.modus]?.groesse ?? 1) > 1 && a.team ? a.team.trim().toLowerCase() : a.kontoId;
  const gruppe = `cr-${crypto.createHash('sha1').update(`${slug}:${s.id}:${teil}`).digest('hex').slice(0, 16)}`;
  const { lobbyVorfreundeMelden } = await import('@/lib/lobbyDienst');
  await lobbyVorfreundeMelden([{ epicId: a.epicId, name: a.epic, gruppe, quelle: `creator:${slug}` }]).catch(() => false);
}

export async function anmelden(slug: string, id: string, k: Konto, felder: { team?: unknown }): Promise<{ ok: boolean; fehler?: string; status?: string }> {
  const tn = teamName(felder.team);
  if (tn.fehler) return { ok: false, fehler: tn.fehler };
  // Sperrliste DIESES Creators (lib/sperrliste.mjs) - neutrale Absage. Gilt nur hier, nicht bei anderen Creators oder beim CompHub Cup.
  const { sperrlisteLesen } = await import('@/lib/sperrlisten');
  const { istGesperrt, SPERR_ABSAGE } = await import('@/lib/sperrliste.mjs');
  if (istGesperrt(await sperrlisteLesen(`creator-${slug}`), k.epicId)) return { ok: false, fehler: SPERR_ABSAGE };
  let fuerBot: { s: CreatorSession; a: Anmeldung } | null = null;
  const r = await aendereSessions(slug, (liste) => {
    const s = liste.find((x) => x.id === id);
    if (!s) return { ok: false, fehler: 'Unknown session.' };
    const alt = s.anmeldungen[k.id];
    if (alt) {
      // Schon angemeldet: nur den Teamnamen aendern.
      alt.team = tn.name ?? '';
      fuerBot = { s, a: alt };
      return { ok: true, status: alt.status };
    }
    const r = anmeldungPruefen(s, k);
    if (!r.ok) return { ok: false, fehler: r.fehler };
    s.anmeldungen[k.id] = {
      kontoId: k.id, epicId: epicIdNorm(k.epicId), epic: k.epicName ?? 'Epic player', team: tn.name ?? '', zeit: Date.now(), status: r.status as Anmeldung['status'],
    };
    fuerBot = { s, a: s.anmeldungen[k.id] };
    return { ok: true, status: r.status };
  });
  const fb = fuerBot as { s: CreatorSession; a: Anmeldung } | null;
  if (r.ok && fb) await vorfreundMelden(slug, fb.s, fb.a);
  return r;
}

export async function abmelden(slug: string, id: string, k: Konto): Promise<{ ok: boolean }> {
  return aendereSessions(slug, (liste) => {
    const s = liste.find((x) => x.id === id);
    if (s) delete s.anmeldungen[k.id];
    return { ok: true };
  });
}

/** Der Creator entscheidet ueber eine Anmeldung (Freigabe-Modus, Warteliste): drin, wartet, abgelehnt - oder entfernen. */
export async function entscheiden(slug: string, id: string, kontoId: string, status: string): Promise<{ ok: boolean; fehler?: string }> {
  let fuerBot: { s: CreatorSession; a: Anmeldung } | null = null;
  const { sperrlisteLesen } = await import('@/lib/sperrlisten');
  const sperre = status === 'drin' ? await sperrlisteLesen(`creator-${slug}`) : {};
  const r = await aendereSessions(slug, (liste) => {
    const s = liste.find((x) => x.id === id);
    const a = s?.anmeldungen[kontoId];
    if (!s || !a) return { ok: false, fehler: 'Unknown sign-up.' };
    if (status === 'entfernen') { delete s.anmeldungen[kontoId]; return { ok: true }; }
    if (!['drin', 'wartet', 'abgelehnt'].includes(status)) return { ok: false, fehler: 'Unknown status.' };
    if (status === 'drin' && sperre[epicIdNorm(a.epicId)]) return { ok: false, fehler: 'This player is on your ban list - unban first.' };
    a.status = status as Anmeldung['status'];
    fuerBot = { s, a };
    return { ok: true };
  });
  const fb = fuerBot as { s: CreatorSession; a: Anmeldung } | null;
  if (r.ok && fb) await vorfreundMelden(slug, fb.s, fb.a);
  return r;
}

/** Die Formen der Session: der eigene Satz, sonst der Standard der Insel. */
async function sessionFormen(s: CreatorSession): Promise<DropFlaeche[]> {
  // Gespeicherte Saetze mit alten Polygonen werden beim Lesen Rechtecke (ohne die Ablage umzuschreiben).
  return rechteckig(s.formen ?? await standardFlaechen(s.karte));
}

/** Die Form eines Drops: die gespeicherte, bei alten Eintraegen (freier Punkt) die Form unter dem Punkt. */
function formVonDrop(d: Anmeldung['drop'] | undefined, formen: DropFlaeche[]): string | null {
  if (!d) return null;
  if (d.form) return formen.some((f) => f.id === d.form) ? d.form : null;
  if (Number.isFinite(d.x) && Number.isFinite(d.y)) return flaecheZu({ x: d.x!, y: d.y! }, formen)?.id ?? null;
  return null;
}

/**
 * Ein Spieler beansprucht eine Form der Drop Map fuer sein Team (form: Id; null gibt die Stelle frei). Nur bestaetigte Spieler (angemeldet mit
 * bestaetigtem Epic-Konto, Status "drin"), nur solange die Karte offen ist. Alte Aufrufe mit { x, y } bekommen die Form unter dem Punkt.
 */
export async function dropSetzen(slug: string, id: string, k: Konto, wahl: { form?: unknown; x?: unknown; y?: unknown } | null): Promise<{ ok: boolean; fehler?: string }> {
  const vorher = (await sessionsVon(slug)).find((x) => x.id === id);
  const standard = vorher && !vorher.formen ? await standardFlaechen(vorher.karte) : null;
  return aendereSessions(slug, (liste) => {
    const s = liste.find((x) => x.id === id);
    const a = s?.anmeldungen[k.id];
    if (!s || !a || a.status !== 'drin') return { ok: false, fehler: 'Only confirmed players with a verified Epic account can claim a drop spot.' };
    if (sessionPhase(s) === 'vorbei') return { ok: false, fehler: 'This session is over.' };
    if (s.dropGesperrt) return { ok: false, fehler: 'The host locked the drop map.' };
    // Ein Team hat einen Drop: wer im selben Team steht, wird mitgesetzt.
    const team = teamsAusAnmeldungen(s.anmeldungen, s.modus).find((t) => t.mitglieder.some((m: Anmeldung) => m.kontoId === k.id));
    const mitglieder = (team?.mitglieder ?? [a]) as Anmeldung[];
    // Nur wer das Team angemeldet hat, setzt die Stelle (Betreiber, 30.11.2026) - serverseitig, nicht nur in der Oberflaeche.
    if (mitglieder.length > 1 && mitglieder[0].kontoId !== k.id) return { ok: false, fehler: `Only ${mitglieder[0].epic} (who registered your team) can set your team's drop spot.` };
    if (!wahl) { for (const m of mitglieder) delete s.anmeldungen[m.kontoId].drop; return { ok: true }; }
    // Der Satz, auf den sich die Ids beziehen, wird beim ersten Beanspruchen festgehalten - aendert sich spaeter der Standard, bleibt die Session stehen.
    if (!s.formen && standard) s.formen = standard;
    const formen = s.formen ?? [];
    const form = typeof wahl.form === 'string' ? formen.find((f) => f.id === wahl.form)
      : Number.isFinite(Number(wahl.x)) && Number.isFinite(Number(wahl.y)) ? flaecheZu({ x: Number(wahl.x), y: Number(wahl.y) }, formen, 0) : null;
    if (!form) return { ok: false, fehler: 'Pick one of the drop spots on the map.' };
    const zeit = Date.now();
    for (const m of mitglieder) s.anmeldungen[m.kontoId].drop = { form: form.id, zeit };
    return { ok: true };
  });
}

/**
 * Der Creator an der Drop Map: Formen speichern, zum Standard zurueck, sperren, ein Team auf eine Form setzen (oder herunternehmen), alle herunter.
 *   { art: 'formen', formen } | { art: 'standard' } | { art: 'sperren', gesperrt } | { art: 'team', team, form } | { art: 'leeren' }
 */
export async function dropVerwalten(slug: string, id: string, e: Record<string, unknown>): Promise<{ ok: boolean; fehler?: string }> {
  const art = String(e.art ?? '');
  const vorher = (await sessionsVon(slug)).find((x) => x.id === id);
  if (!vorher) return { ok: false, fehler: 'Unknown session.' };
  const geprueft = art === 'formen' ? flaechenPruefen(e.formen) : null;
  if (geprueft?.fehler) return { ok: false, fehler: geprueft.fehler };
  const standard = !vorher.formen && art === 'team' ? await standardFlaechen(vorher.karte) : null;
  return aendereSessions(slug, (liste) => {
    const s = liste.find((x) => x.id === id);
    if (!s) return { ok: false, fehler: 'Unknown session.' };
    if (art === 'formen') { s.formen = geprueft!.formen; return { ok: true }; }
    if (art === 'standard') { delete s.formen; return { ok: true }; }
    if (art === 'sperren') { s.dropGesperrt = e.gesperrt === true; return { ok: true }; }
    if (art === 'leeren') { for (const a of Object.values(s.anmeldungen)) delete a.drop; return { ok: true }; }
    if (art === 'team') {
      const team = teamsAusAnmeldungen(s.anmeldungen, s.modus).find((t) => t.schluessel === String(e.team ?? ''));
      if (!team) return { ok: false, fehler: 'Unknown team.' };
      if (!s.formen && standard) s.formen = standard;
      const formId = e.form === null || e.form === undefined || e.form === '' ? null : String(e.form);
      if (formId && !(s.formen ?? []).some((f) => f.id === formId)) return { ok: false, fehler: 'Unknown drop spot.' };
      const zeit = Date.now();
      for (const m of team.mitglieder as Anmeldung[]) {
        if (formId) s.anmeldungen[m.kontoId].drop = { form: formId, zeit, vonHost: true };
        else delete s.anmeldungen[m.kontoId].drop;
      }
      return { ok: true };
    }
    return { ok: false, fehler: 'Unknown drop map action.' };
  });
}

/* ------------------------------------------------------------ Ergebnisse */

/** Ein Spiel eintragen oder ersetzen (aus dem Replay oder von Hand). */
export async function spielSetzen(slug: string, id: string, spiel: Omit<Spiel, 'zeit'>): Promise<{ ok: boolean; fehler?: string }> {
  return aendereSessions(slug, (liste) => {
    const s = liste.find((x) => x.id === id);
    if (!s) return { ok: false, fehler: 'Unknown session.' };
    if (!Number.isInteger(spiel.nr) || spiel.nr < 1 || spiel.nr > Math.max(20, s.spieleZahl)) return { ok: false, fehler: 'Unknown game number.' };
    s.spiele = [...s.spiele.filter((x) => x.nr !== spiel.nr), { ...spiel, zeit: Date.now() }].sort((a, b) => a.nr - b.nr);
    return { ok: true };
  });
}

export async function spielManuell(slug: string, id: string, nr: number, teams: unknown): Promise<{ ok: boolean; fehler?: string }> {
  const m = manuellPruefen(teams);
  if (m.fehler) return { ok: false, fehler: m.fehler };
  return spielSetzen(slug, id, { nr, quelle: 'manuell', teams: m.teams! });
}

export async function spielLoeschen(slug: string, id: string, nr: number): Promise<{ ok: boolean }> {
  return aendereSessions(slug, (liste) => {
    const s = liste.find((x) => x.id === id);
    if (s) s.spiele = s.spiele.filter((x) => x.nr !== nr);
    return { ok: true };
  });
}

export async function uploadMerken(slug: string, id: string, name: string, eintrag: { nr: number; datei: string; groesse: number; hash?: string } | null) {
  await aendereSessions(slug, (liste) => {
    const s = liste.find((x) => x.id === id);
    if (!s) return;
    s.uploads ??= {};
    if (eintrag) s.uploads[name] = { ...eintrag, zeit: Date.now() };
    else delete s.uploads[name];
  });
}

/* ------------------------------------------------------------ Was die Seiten bekommen */

const inProzent = (r: Rahmen, x: number, y: number) => ({ x: Math.round(((x - r.x0) / r.spanne) * 10000) / 100, y: Math.round(((y - r.y0) / r.spanne) * 10000) / 100 });
const imBild = (p: { x: number; y: number }) => p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 100;

/** Die Drop Map der Session (app/components/drop/DropKarte): Formen (eigene oder Standard), je Team seine Form, Schloss. */
async function dropMap(s: CreatorSession, karte: KartenWahl | null, kontoId?: string | null): Promise<DropKartenDaten> {
  const formen = await sessionFormen(s);
  const teams = teamsAusAnmeldungen(s.anmeldungen, s.modus);
  return {
    bild: karte?.bild ?? null,
    formen,
    gesperrt: Boolean(s.dropGesperrt),
    standard: !s.formen,
    // Das eigene Team: nur bestaetigt angemeldet ("drin" heisst: Epic-Konto bestaetigt und vom Creator zugelassen).
    eigenes: kontoId ? (teams.find((t) => (t.mitglieder as Anmeldung[]).some((m) => m.kontoId === kontoId && m.status === 'drin'))?.schluessel ?? null) : null,
    // Teams: nur wer das Team angemeldet hat (die erste Anmeldung mit diesem Teamnamen - teamsAusAnmeldungen sortiert nach Zeit) setzt die Stelle.
    eigenesDarf: kontoId ? teams.some((t) => (t.mitglieder as Anmeldung[])[0]?.kontoId === kontoId) : false,
    teams: teams.map((t) => {
      const m = t.mitglieder as Anmeldung[];
      const d = m.map((x) => x.drop).filter(Boolean).sort((a, b) => b!.zeit - a!.zeit)[0];
      const form = formVonDrop(d, formen);
      return {
        schluessel: t.schluessel, name: t.name, spieler: m.map((x) => x.epic), ...(MODI[s.modus].groesse > 1 ? { kapitaen: m[0]?.epic ?? null } : {}),
        form, quelle: form ? (d?.vonHost ? 'host' as const : 'claim' as const) : null,
      };
    }),
  };
}

/** Die Endkarte eines Spiels: Landungen, Todesorte des Siegerteams, die letzten Zonen - nur auf einer geeichten Karte. */
function endKarte(sp: Spiel, karte: KartenWahl | null) {
  if (!karte?.rahmen) return null;
  if (!(sp.landungen?.length || sp.zonen?.length || sp.tode?.length)) return null;
  const r = karte.rahmen;
  const sieger = new Set((sp.teams.find((t) => t.platz === 1)?.spieler ?? []).map((x) => x.epicId).filter(Boolean));
  return {
    landungen: (sp.landungen ?? []).map((l) => ({ name: l.name, ...inProzent(r, l.x, l.y), sieger: Boolean(l.epicId && sieger.has(l.epicId)) })).filter(imBild),
    sieger: (sp.tode ?? []).filter((t) => t.epicId && sieger.has(t.epicId)).map((t) => ({ name: t.name, ...inProzent(r, t.x, t.y) })).filter(imBild),
    zonen: (sp.zonen ?? []).map((z) => ({ ...inProzent(r, z.x, z.y), r: Math.round((z.r / r.spanne) * 10000) / 100 })),
  };
}

export function sessionKurz(s: CreatorSession) {
  const drin = Object.values(s.anmeldungen).filter((a) => a.status === 'drin').length;
  return {
    id: s.id, name: s.name, beginn: s.beginn, modus: s.modus, modusName: MODI[s.modus].name, spieleZahl: s.spieleZahl, gespielt: s.spiele.length,
    karte: s.karte, zugang: s.zugang, anmeldungOffen: s.anmeldungOffen, phase: sessionPhase(s), angemeldet: drin, plaetze: s.plaetze, demo: Boolean(s.demo),
    sieger: s.spiele.length ? (bestenliste(s.spiele, s.wertung)[0]?.spieler ?? []).map((x) => x.name) : [],
  };
}

/** Profil und Sessions fuer /c/<slug>. */
export async function creatorAuskunft(slug: string) {
  const c = await creatorNach(slug);
  if (!c) return null;
  const sessions = (await sessionsVon(c.slug)).map(sessionKurz).sort((a, b) => a.beginn - b.beginn);
  return { creator: c, sessions };
}

/** Eine Session fuer /c/<slug>/<id>: alles Oeffentliche, die eigene Anmeldung und - fuer den Creator - die Liste mit Konten. */
/*
 * Fuer die Reiter der Session-Seite (Leaderboard nach Spiel N, Player/Team Stats, "nur mein Team") rechnet der Browser selbst (lib/creatorWertung
 * bestenliste). Dafuer braucht jeder Spieler einen festen Schluessel - nicht die Epic-Konto-Id (die sieht nur der Creator), sondern ein Kuerzel daraus.
 */
const spielerKuerzel = (slug: string, epicId: string | null | undefined) =>
  epicId ? crypto.createHash('sha256').update(`${slug}:${epicId}`).digest('hex').slice(0, 12) : null;

/** Laender je Epic-Konto (Spielerprofile, sonst Epics Flagge) - zehn Minuten gemerkt. */
async function laenderKarte(): Promise<Map<string, string>> {
  const { gecacht } = await import('@/lib/epicCups');
  return gecacht('creator-laender', 600_000, async () => {
    const { profilKarte } = await import('@/lib/ergebnisPosts');
    const k = await profilKarte();
    const raus = new Map<string, string>();
    for (const [id, p] of k.profile) if ((p as { land?: string }).land) raus.set(id, String((p as { land?: string }).land).toLowerCase());
    for (const [id, e] of k.ersatz) if (e.land && !raus.has(id)) raus.set(id, e.land.toLowerCase());
    return raus;
  }).catch(() => new Map<string, string>());
}

export async function sessionAuskunft(slug: string, id: string, k: Konto | null, verwalter: boolean) {
  const c = await creatorNach(slug);
  if (!c) return null;
  const alle = await sessionsVon(c.slug);
  const s = alle.find((x) => x.id === id);
  if (!s) return null;
  const karte = await karteVon(s.karte);
  const teams = teamsAusAnmeldungen(s.anmeldungen, s.modus);
  const eigen = k ? s.anmeldungen[k.id] : undefined;
  const liste = bestenliste(s.spiele, s.wertung);
  const laender = await laenderKarte();
  const landVon = (epicId: string | null | undefined) => (epicId && /^[a-z]{2}$/.test(laender.get(epicId) ?? '') ? laender.get(epicId)! : null);
  const kz = (epicId: string | null | undefined) => spielerKuerzel(c.slug, epicId);
  // Streams: Twitch der bestaetigten Spieler, die Twitch an ihr Konto gehaengt haben (wie die Watch-Party auf /cup).
  const streams: Array<{ epic: string; twitch: string }> = [];
  for (const a of Object.values(s.anmeldungen).filter((x) => x.status === 'drin')) {
    const { nachId } = await import('@/lib/konten');
    const kk = await nachId(a.kontoId);
    const tw = kk?.dienste?.twitch ? kk.dienstNamen?.twitch : null;
    if (tw && /^[a-z0-9_]{3,25}$/i.test(tw)) streams.push({ epic: a.epic, twitch: tw.toLowerCase() });
  }
  // Der eigene Lobby-Bot (Vorab-Freundschaft), wenn man drin ist und der Dienst ihn kennt.
  let vorfreund: { botName: string | null; zustand: string | null; text: string } | null = null;
  if (eigen?.status === 'drin' && !s.demo && sessionPhase(s) !== 'vorbei' && /^[0-9a-f]{32}$/.test(eigen.epicId)) {
    const { lobbyVorfreunde } = await import('@/lib/lobbyDienst');
    const { vorfreundText } = await import('@/lib/lobbyAuftraege.mjs');
    const v = (await lobbyVorfreunde([eigen.epicId]))?.[eigen.epicId] ?? null;
    if (v) vorfreund = { botName: v.botName, zustand: v.zustand, text: vorfreundText(v, 'the session') as string };
  }
  const raus = {
    creator: { slug: c.slug, name: c.name, avatar: c.avatar, twitch: c.twitch, demo: Boolean(c.demo), unlisted: c.unlisted },
    session: {
      ...sessionKurz(s), wertung: { ...s.wertung, elimMax: s.wertung.elimMax ?? null }, vorlage: vorlageVon(s.wertung), preise: s.preise ?? [], qualiText: s.qualiText,
      karteTitel: karte?.titel ?? s.karte, karteArt: karte?.art ?? null, kalibriert: Boolean(karte?.rahmen),
      qualiQuelle: s.qualiQuelle ? { ...s.qualiQuelle, name: alle.find((x) => x.id === s.qualiQuelle!.session)?.name ?? null } : null,
      qualifiziertZahl: s.qualifiziert.length,
    },
    teams: teams.map((t) => ({ name: t.name, spieler: (t.mitglieder as Anmeldung[]).map((m) => m.epic), k: (t.mitglieder as Anmeldung[]).map((m) => kz(m.epicId)), land: (t.mitglieder as Anmeldung[]).map((m) => landVon(m.epicId)) })),
    streams,
    warteZahl: Object.values(s.anmeldungen).filter((a) => a.status === 'wartet').length,
    drop: await dropMap(s, karte, k?.id ?? null),
    bestenliste: liste.map((z) => ({ ...z, spieler: z.spieler.map((x) => ({ name: x.name, elims: x.elims, schaden: x.schaden || null })), schluessel: undefined })),
    spiele: s.spiele.map((sp) => ({
      nr: sp.nr, quelle: sp.quelle, zeit: sp.zeit, herkunft: sp.herkunft ?? null, menschen: sp.menschen ?? sp.teams.reduce((a, t) => a + t.spieler.length, 0),
      laengeSek: sp.laengeSek ?? null,
      teams: sp.teams.slice(0, 100).map((t) => ({ platz: t.platz, spieler: t.spieler.map((x) => ({ name: x.name, elims: x.elims, schaden: x.schaden ?? null, k: kz(x.epicId), land: landVon(x.epicId), ...extraWerte(x) })) })),
      endkarte: endKarte(sp, karte),
    })),
    karteBild: karte?.bild ?? null,
    ich: k ? {
      name: k.name,
      epicVerifiziert: Boolean(k.epicVerifiziert && k.epicId),
      epicName: k.epicName ?? null,
      qualifiziert: s.zugang !== 'qualifiziert' || s.qualifiziert.includes(epicIdNorm(k.epicId)),
      anmeldung: eigen ? { status: eigen.status, team: eigen.team, drop: eigen.drop ?? null, zeit: eigen.zeit } : null,
      /** Der eigene Spieler-Schluessel (fuer "nur mein Team"). */
      k: k.epicId ? kz(epicIdNorm(k.epicId)) : null,
      vorfreund,
    } : null,
    verwalter: verwalter ? {
      anmeldungen: Object.values(s.anmeldungen).sort((a, b) => a.zeit - b.zeit).map((a) => ({ kontoId: a.kontoId, epicId: a.epicId, epic: a.epic, team: a.team, status: a.status, zeit: a.zeit, drop: Boolean(a.drop) })),
      qualifiziert: s.qualifiziert,
      uploads: Object.entries(s.uploads ?? {}).map(([name, u]) => ({ name, ...u })),
      andereSessions: alle.filter((x) => x.id !== s.id && x.spiele.length).map((x) => ({ id: x.id, name: x.name })),
      zugang: s.zugang, plaetze: s.plaetze, karte: s.karte, beendet: Boolean(s.beendet),
    } : null,
  };
  return demoUeberlagern(raus, { c, s, k, karte, liste, kz });
}

/* ------------------------------------------------------------ Sperrliste des Creators (lib/sperrliste.mjs, lib/sperrlisten.ts) */

export async function creatorSperrliste(slug: string) {
  const { sperrlisteLesen } = await import('@/lib/sperrlisten');
  return sperrlisteLesen(`creator-${slug}`);
}
export async function creatorSperre(slug: string, e: { epicId?: unknown; name?: unknown; grund?: unknown }, von: string): Promise<{ ok: boolean; fehler?: string; text?: string }> {
  const { sperrlisteSetzen } = await import('@/lib/sperrlisten');
  const r = await sperrlisteSetzen(`creator-${slug}`, e, von);
  return r.ok ? r : { ok: false, fehler: r.text, text: r.text };
}
export async function creatorEntsperren(slug: string, epicId: string): Promise<{ ok: boolean; text?: string }> {
  const { sperrlisteEntfernen } = await import('@/lib/sperrlisten');
  return sperrlisteEntfernen(`creator-${slug}`, epicId);
}


/* ------------------------------------------------------------ Demo-Spieler (Betreiber, 30.11.2026: "Try it as a player") */

/*
 * Auf den Demo-Sessions des Demo-Creators (Creator UND Session als Demo markiert - nie echte Sessions, nie der CompHub Cup) kann jedes angemeldete
 * CompHub-Konto ausprobieren, wie die Seite fuer einen Spieler aussieht: als angemeldet, ausgewaehlt ("You're in") und Epic-bestaetigt.
 *   - beendete Demo-Session mit echten Ergebnissen: das Konto "spielt als" einer der echten Spieler der Lobby (Sieger, Mittelfeld, hinten) - eigene
 *     Zeile, My Stats, die eigenen Matches, die eigene Landung auf der Drop Map;
 *   - kommende Demo-Session: der Ablauf vor dem Spiel - "You're in", Team, die eigene Stelle auf der Drop Map setzen, verschieben, freigeben.
 * Der Zustand liegt NUR in creator-sessions/<slug>-demo-spieler.json (je Konto, je Session) und wird nur in die Antwort fuer genau dieses Konto
 * gemischt - Leaderboard, Karte und Anmeldungen aller anderen bleiben unveraendert. Nichts davon zaehlt: keine Anmeldung, keine Statistik, keine
 * Discord-Nachricht, kein Lobby-Bot (der Demo-Zustand ist keine Anmeldung, und diese Wege lesen nur echte Anmeldungen).
 */
export interface DemoSpieler { seit: number; als?: string | null; drop?: { form: string; zeit: number } | null }
type DemoAblage = Record<string, Record<string, DemoSpieler>>;
const demoDatei = (slug: string) => `creator-sessions/${slug}-demo-spieler.json`;

async function demoSession(slug: string, id: string) {
  const c = await creatorNach(slug);
  const s = c?.demo ? (await sessionsVon(slug)).find((x) => x.id === id && x.demo) : null;
  return c && s ? { c, s } : null;
}

/** Die Spieler zur Wahl in einer beendeten Demo-Session: Sieger, Mittelfeld, hinten (nur Spieler mit Epic-Konto). */
function demoAuswahl(liste: ReturnType<typeof bestenliste>, kz: (e: string | null | undefined) => string | null) {
  const mit = liste.filter((z) => z.spieler.some((x) => x.epicId));
  if (!mit.length) return [];
  const stellen = [...new Set([0, Math.floor((mit.length - 1) / 2), mit.length - 1])];
  return stellen.map((i) => ({ k: kz(mit[i].spieler.find((x) => x.epicId)!.epicId)!, name: mit[i].spieler.map((x) => x.name).join(' · '), rang: (mit[i] as { rang?: number }).rang ?? i + 1 }));
}

export async function demoStart(slug: string, id: string, k: Konto, als?: unknown): Promise<{ ok: boolean; fehler?: string }> {
  const d = await demoSession(slug, id);
  if (!d) return { ok: false, fehler: 'Demo player mode only works on demo sessions.' };
  let epic: string | null = null;
  if (d.s.spiele.length) {
    // "als" ist der Schluessel eines echten Spielers (spielerKuerzel) - nie die Epic-Id im Browser.
    const kz = (e: string | null | undefined) => spielerKuerzel(d.c.slug, e);
    const wahl = demoAuswahl(bestenliste(d.s.spiele, d.s.wertung), kz);
    const gesucht = typeof als === 'string' && als ? als : wahl[Math.min(1, wahl.length - 1)]?.k;
    for (const sp of d.s.spiele) for (const t of sp.teams) for (const x of t.spieler) if (x.epicId && kz(x.epicId) === gesucht) epic = x.epicId;
    if (!epic) return { ok: false, fehler: 'Pick one of the players in the list.' };
  }
  await aendereJson<DemoAblage>(demoDatei(slug), {}, (alle) => {
    alle[k.id] = { ...(alle[k.id] ?? {}), [id]: { seit: Date.now(), als: epic, drop: null } };
  }, 1);
  return { ok: true };
}

export async function demoEnde(slug: string, id: string, k: Konto): Promise<{ ok: boolean }> {
  await aendereJson<DemoAblage>(demoDatei(slug), {}, (alle) => {
    if (alle[k.id]) { delete alle[k.id][id]; if (!Object.keys(alle[k.id]).length) delete alle[k.id]; }
  }, 1);
  return { ok: true };
}

/** Im Demo-Spielermodus die eigene Stelle setzen (form) oder freigeben (null) - nur im eigenen Demo-Zustand. */
export async function demoDrop(slug: string, id: string, k: Konto, wahl: { form?: unknown } | null): Promise<{ ok: boolean; fehler?: string }> {
  const d = await demoSession(slug, id);
  if (!d) return { ok: false, fehler: 'Demo player mode only works on demo sessions.' };
  if (sessionPhase(d.s) === 'vorbei') return { ok: false, fehler: 'This session is over - the drop map is read-only.' };
  if (d.s.dropGesperrt) return { ok: false, fehler: 'The host locked the drop map.' };
  const formen = await sessionFormen(d.s);
  const form = wahl && typeof wahl.form === 'string' ? formen.find((f) => f.id === wahl.form) : null;
  if (wahl && !form) return { ok: false, fehler: 'Pick one of the drop spots on the map.' };
  let ok = false;
  await aendereJson<DemoAblage>(demoDatei(slug), {}, (alle) => {
    const z = alle[k.id]?.[id];
    if (!z) return;
    z.drop = form ? { form: form.id, zeit: Date.now() } : null;
    ok = true;
  }, 1);
  return ok ? { ok: true } : { ok: false, fehler: 'Start the demo player mode first.' };
}

/** Ist dieses Konto in dieser Session im Demo-Spielermodus? */
export async function imDemoModus(slug: string, id: string, k: Konto | null): Promise<boolean> {
  if (!k) return false;
  const alle = await liesJson<DemoAblage>(demoDatei(slug), {}).catch(() => ({} as DemoAblage));
  return Boolean(alle[k.id]?.[id]) && Boolean(await demoSession(slug, id));
}

type Auskunft = {
  teams: Array<{ name: string | null; spieler: string[]; k: Array<string | null>; land: Array<string | null> }>;
  drop: DropKartenDaten;
  ich: Record<string, unknown> | null;
  [feld: string]: unknown;
};

/** Den Demo-Zustand des Kontos in seine eigene Antwort mischen (sonst unveraendert) - und sagen, ob die Session den Modus anbietet. */
async function demoUeberlagern<T extends Auskunft>(raus: T, z: {
  c: CreatorProfil; s: CreatorSession; k: Konto | null; karte: KartenWahl | null; liste: ReturnType<typeof bestenliste>; kz: (e: string | null | undefined) => string | null;
}): Promise<T & { demo: { moeglich: boolean; aktiv: boolean; als: { name: string; rang: number | null } | null; auswahl: Array<{ k: string; name: string; rang: number }>; landung: boolean } }> {
  const moeglich = Boolean(z.c.demo && z.s.demo);
  const auswahl = moeglich && z.s.spiele.length ? demoAuswahl(z.liste, z.kz) : [];
  const leer = { ...raus, demo: { moeglich, aktiv: false, als: null, auswahl, landung: false } };
  if (!moeglich || !z.k) return leer;
  const zustand = (await liesJson<DemoAblage>(demoDatei(z.c.slug), {}).catch(() => ({} as DemoAblage)))[z.k.id]?.[z.s.id];
  if (!zustand) return leer;
  const name = z.k.epicName || z.k.name || 'You';
  const beendet = z.s.spiele.length > 0;
  let als: { name: string; rang: number | null } | null = null;
  let k: string | null;
  let teamName = '';
  let landung = false;
  const drop: DropKartenDaten = { ...raus.drop, teams: [...raus.drop.teams] };
  const teams = [...raus.teams];
  if (beendet && zustand.als) {
    // Als echter Spieler: seine Zeile, seine Spiele - und auf der Drop Map seine haeufigste Landung (die Form darunter).
    k = z.kz(zustand.als);
    const zeile = z.liste.find((x) => x.spieler.some((y) => y.epicId === zustand.als));
    als = { name: zeile?.spieler.map((y) => y.name).join(' · ') ?? name, rang: (zeile as { rang?: number } | undefined)?.rang ?? null };
    if (z.karte?.rahmen) {
      const r = z.karte.rahmen;
      const zaehler = new Map<string, number>();
      for (const sp of z.s.spiele) for (const l of sp.landungen ?? []) {
        if (l.epicId !== zustand.als) continue;
        const f = flaecheZu(inProzent(r, l.x, l.y), drop.formen);
        if (f) zaehler.set(f.id, (zaehler.get(f.id) ?? 0) + 1);
      }
      const form = [...zaehler.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      if (form) {
        landung = true;
        drop.teams.push({ schluessel: 'demo:ich', name: null, spieler: [als.name], form, quelle: 'landung' });
      }
    }
  } else {
    // Vor dem Spiel: ein eigenes Demo-Team (bei Duos/Trios/Squads mit Platzhaltern), die eigene Stelle aus dem Demo-Zustand.
    k = `demo-${crypto.createHash('sha256').update(z.k.id).digest('hex').slice(0, 10)}`;
    const groesse = MODI[z.s.modus].groesse;
    teamName = groesse > 1 ? 'Demo team' : '';
    const spieler = [name, ...Array.from({ length: groesse - 1 }, (_, i) => `Demo teammate ${i + 1}`)];
    teams.push({ name: teamName || null, spieler, k: [k, ...spieler.slice(1).map(() => null)], land: spieler.map(() => null) });
    const form = zustand.drop && drop.formen.some((f) => f.id === zustand.drop!.form) ? zustand.drop.form : null;
    // Bei Teams setzt nur, wer das Team angemeldet hat (kapitaen) - in der Demo ist das das eigene Konto.
    drop.teams.push({ schluessel: 'demo:ich', name: teamName || null, spieler, ...(groesse > 1 ? { kapitaen: name } : {}), form, quelle: form ? 'claim' : null });
    drop.eigenes = 'demo:ich';
    drop.eigenesDarf = true;
  }
  const ich = {
    ...(raus.ich ?? {}),
    epicVerifiziert: true, epicName: als?.name ?? name, qualifiziert: true, k,
    anmeldung: { status: 'drin' as const, team: teamName, drop: null, zeit: zustand.seit },
    vorfreund: null,
  };
  return { ...raus, teams, drop, ich, demo: { moeglich, aktiv: true, als, auswahl, landung } };
}
