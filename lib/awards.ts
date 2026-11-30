import { aendereJson, liesJson } from '@/lib/ablage';
import { awardsOeffentlich } from '@/lib/awardsStart';
import { gleicheWaehler } from '@/lib/awardsZugang';
import { tagVon } from '@/lib/awardsZeit';
import type { TeamJetzt } from '@/lib/aktuellesTeam';
import { auszaehlen as zaehlenRoh, meineStimmen, siegerVon as siegerRoh } from '@/lib/awardsZaehlung.mjs';

export { meineStimmen };

export { ZONE, tagVon, berlinZuUtc, utcZuBerlin, naechsterTag } from '@/lib/awardsZeit';

/*
 * CompHub Awards 2026.
 *
 * Ein Konzept eines Partners, jetzt ein CompHub-Projekt (nur Fortnite Competitive). Seit 17.11.2026 (Betreiber) ohne Jury: in ALLEN Kategorien
 * stimmt die Community ab (ein Fan-Vote).
 *
 * Ablauf (Betreiber, 30.11.2026):
 *   - Abstimmung 1.12. bis 20.12.2026 (Tagesende Berlin). Abstimmen duerfen nur angemeldete CompHub-Konten; je Kategorie EINE Stimme je Tag
 *     (Berliner Kalendertag), die Stimmen sammeln sich ueber die Tage.
 *   - Ab 21.12. wird jeden Tag enthuellt (Kategorie-Feld "enthuellung", im Editor einstellbar). Vorher sieht niemand ausser dem Admin Zahlen oder Sieger.
 *   - Nominierte koennen Entwurf sein ("entwurf"): nur der Admin sieht sie, bis er sie bestaetigt. Abgestimmt wird nur ueber bestaetigte.
 *
 * Dateien im privaten Datenarchiv (comphub-daten, lib/ablage):
 *   awards-2026.json                    Kategorien, Nominierte, Phasen - schreibt nur der Admin (/admin/awards)
 *   awards-2026-stimmen/<tag>.json      die Stimmen eines Berliner Tages: je Kategorie Waehler-Kennung -> Nominierten-Id
 * Waehler-Kennungen (Konto-Ids, Epic-Ids) stehen nur dort - nie im oeffentlichen Repository, nie in einer oeffentlichen Antwort.
 *
 * Oeffentlich ab lib/awardsStart OEFFENTLICH_AB (Code, kein Schalter). Kein Alter: die Upcoming-Kategorie nennt nie Alter oder Geburtsdatum.
 */

export const AWARDS_DATEI = 'awards-2026.json';
export const STIMMEN_ORDNER = 'awards-2026-stimmen/';

/** Nur noch "community" (Betreiber, 17.11.2026: keine Jury). "panel"/"beide" bleiben als Typ fuer alte Staende. */
export type AbstimmungsArt = 'community' | 'panel' | 'beide';
/** spieler: ein Profi mit Epic-Konto; duo: zwei Spieler; person: Org/Creator/Coach/... von Hand; clip: ein Spielzug mit Video. */
export type NominiertenArt = 'spieler' | 'duo' | 'person' | 'clip';

/** Ein Video zu einem Nominierten (Release "medien" ueber /media/... oder eine https-Adresse). */
export interface Clip {
  url: string;
  titel: string;
  /** Woher das Video stammt, z. B. "Twitch" (Mitschnitt eines Streams). */
  quelle: string | null;
  poster: string | null;
}

/** Ein Spieler eines Duos. */
export interface Mitglied {
  name: string;
  epicId: string | null;
  bild: string | null;
  x: string | null;
  land: string | null;
  /** Nur zur Anzeige (app/awards/fotos): Team im Jahr der Awards und heutiges Team laut orgs.json - nie gespeichert. */
  team2026?: string | null;
  teamJetzt?: TeamJetzt | null;
}

export interface Socials { twitch: string | null; tiktok: string | null; youtube: string | null; instagram: string | null; kick: string | null }
export const SOCIAL_ARTEN = ['twitch', 'tiktok', 'youtube', 'instagram', 'kick'] as const;

export interface Wert { label: string; wert: string }

/** Ein Meilenstein von Hand (Awards-Editor): Tag "JJJJ-MM-TT" oder Monat "JJJJ-MM", Text. Geht vor den erzeugten (lib/saisonZeitleiste). */
export interface HandMeilenstein { datum: string | null; text: string }

export interface Nominierter {
  id: string;
  art: NominiertenArt;
  name: string;
  /** Entwurf: nur fuer den Admin sichtbar, bis er ihn bestaetigt. */
  entwurf: boolean;
  epicId?: string | null;
  team?: string | null;
  teamLogo?: string | null;
  /** ISO-Kuerzel (zwei Buchstaben). */
  land?: string | null;
  /** Bild-Adresse: fuer Spieler aus unserem Pool (wird beim Anzeigen frisch ueber die Epic-Id geholt), sonst von Hand oder hochgeladen. */
  bild?: string | null;
  /** Kurze Zahlenzeile fuer die Karte, z. B. "$394,750 prize money · #2 Global Championship". */
  statZeile?: string | null;
  /** X-Handle ohne @. */
  x?: string | null;
  /** Ein Beleg (Liquipedia, X-Beitrag ...). */
  link?: string | null;
  /** "Why nominated" - erzeugt aus echten Zahlen, im Editor aenderbar. */
  warum: string | null;
  /** Die wichtigsten Werte 2026 fuer die Detailseite. */
  stats: Wert[];
  clips: Clip[];
  mitglieder: Mitglied[];
  socials: Socials;
  /** Nur zur Anzeige (app/awards/fotos): heutiges Team laut orgs.json, wenn es vom gespeicherten abweicht - nie gespeichert. */
  teamJetzt?: TeamJetzt | null;
  /** Optionale Meilensteine von Hand - fehlt das Feld, gibt es keine. */
  meilensteine?: HandMeilenstein[];
}

export interface Kategorie {
  id: string;
  name: string;
  beschreibung: string;
  art: AbstimmungsArt;
  sonderpreis: boolean;
  nominierte: Nominierter[];
  /** Gewinner von Hand (Nominierten-Id). Leer: wer die meisten Stimmen hat. Sichtbar erst mit der Enthuellung. */
  sieger?: string | null;
  /** Wann diese Kategorie enthuellt wird (ISO). */
  enthuellung: string | null;
  /** Von uns vorgeschlagene Zusatz-Kategorie (der Betreiber entscheidet). */
  vorschlag: boolean;
  /** Notiz nur fuer den Admin (z. B. "keine Daten - Nominierte von Hand"). */
  notiz: string | null;
}

export interface Zeitraum { start: string | null; ende: string | null }

export interface Awards {
  version: 1;
  titel: string;
  phasen: { nominierung: Zeitraum; abstimmung: Zeitraum; ergebnis: { datum: string | null } };
  kategorien: Kategorie[];
  geaendert?: number;
}

export type Phase = 'vorher' | 'nominierung' | 'zwischen' | 'abstimmung' | 'auswertung' | 'ergebnis';

const kat = (id: string, name: string, beschreibung: string): Kategorie =>
  ({ id, name, beschreibung, art: 'community', sonderpreis: false, nominierte: [], sieger: null, enthuellung: null, vorschlag: false, notiz: null });

/** Der Grundstand, falls das Archiv nichts hat: die Kategorien des Betreibers, keine Nominierten, keine Daten. */
export const GRUNDSTAND: Awards = {
  version: 1,
  titel: 'CompHub Awards 2026',
  phasen: { nominierung: { start: null, ende: null }, abstimmung: { start: null, ende: null }, ergebnis: { datum: null } },
  kategorien: [
    kat('player-of-the-year', 'Player of the Year', 'The best competitive Fortnite player of 2026.'),
    kat('female-player-of-the-year', 'Female Player of the Year', 'The best female competitive Fortnite player of 2026.'),
    kat('upcoming-player-of-the-year', 'Upcoming Player of the Year', 'The rising talent everyone will be talking about next year.'),
    kat('breakthrough-player-of-the-year', 'Breakthrough Player of the Year', 'The player who made the biggest jump to the top in 2026.'),
    kat('duo-of-the-year', 'Duo of the Year', 'The best duo of the 2026 competitive season.'),
    kat('esports-organization-of-the-year', 'Esports Organization of the Year', 'The organization that did the most for competitive Fortnite in 2026.'),
    kat('content-creator-of-the-year', 'Content Creator of the Year', 'The creator who brought competitive Fortnite to the most people in 2026.'),
    kat('competitive-creator-of-the-year', 'Competitive Creator of the Year', 'The creator whose maps, tools or content helped competitive players most.'),
    kat('coach-of-the-year', 'Coach of the Year', 'The best coach of 2026.'),
    kat('manager-of-the-year', 'Manager of the Year', 'The best team or player manager of 2026.'),
    kat('agent-of-the-year', 'Agent of the Year', 'The agent who represented competitive players best in 2026.'),
    kat('play-of-the-year', 'Play of the Year', 'The single best play of the 2026 competitive season.'),
    kat('community-figure-of-the-year', 'Community Figure of the Year', 'The person who did the most for the competitive community in 2026.'),
  ],
};

/* ------------------------------------------------------------------ Pruefen */

const N_ARTEN: NominiertenArt[] = ['spieler', 'duo', 'person', 'clip'];

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, max) : '');
const oder = (v: unknown, max: number): string | null => text(v, max) || null;
const zeit = (v: unknown): string | null => {
  const s = text(v, 40);
  return s && Number.isFinite(Date.parse(s)) ? new Date(Date.parse(s)).toISOString() : null;
};
/** Nur eigene Pfade oder https-Adressen - kein javascript:, kein data:. */
export const adresse = (v: unknown): string | null => {
  const s = text(v, 600);
  if (!s) return null;
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  try { const u = new URL(s); return u.protocol === 'https:' ? u.toString() : null; } catch { return null; }
};
export const kennung = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

/*
 * Weitere Adressen einer Kategorie (Betreiber, 30.11.2026: aus "Play of the Year" soll "Moment of the Year" werden). Die Kennung einer Kategorie
 * bleibt fuer immer - an ihr haengen die Stimmen und alle geteilten Links. Umbenannt wird nur der Name in den Daten; /awards/<neuer-name> fuehrt
 * dann zur selben Kategorie, und /awards/<kennung> geht weiter.
 */
export const KATEGORIE_ALIASE: Record<string, string> = { 'moment-of-the-year': 'play-of-the-year' };

/** Die Kategorie zu einer Adresse: ihre Kennung, ein Alias (KATEGORIE_ALIASE) oder ihr Name als Adresse ("Moment of the Year" -> moment-of-the-year). */
export function kategorieZuAdresse<K extends { id: string; name: string }>(kategorien: K[], adresse: string | null | undefined): K | undefined {
  let a = String(adresse ?? '');
  try { a = decodeURIComponent(a); } catch { /* wie sie ist */ }
  a = a.toLowerCase();
  if (!a) return undefined;
  return kategorien.find((k) => k.id === a)
    ?? (KATEGORIE_ALIASE[a] ? kategorien.find((k) => k.id === KATEGORIE_ALIASE[a]) : undefined)
    ?? kategorien.find((k) => kennung(k.name) === a);
}
const epic = (v: unknown) => { const e = text(v, 40).replace(/-/g, '').toLowerCase(); return /^[0-9a-f]{32}$/.test(e) ? e : null; };
const xHandle = (v: unknown) => text(v, 60).replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//i, '').replace(/^@/, '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 30) || null;
const landVon = (v: unknown) => { const l = text(v, 2).toUpperCase(); return /^[A-Z]{2}$/.test(l) ? l : null; };

const SOCIAL_BASIS: Record<keyof Socials, string> = {
  twitch: 'https://www.twitch.tv/', tiktok: 'https://www.tiktok.com/@', youtube: 'https://www.youtube.com/@', instagram: 'https://www.instagram.com/', kick: 'https://kick.com/',
};
/** Ein Social als volle Adresse: aus einem Handle wird die Profil-Adresse, eine https-Adresse bleibt. */
export function socialAdresse(art: keyof Socials, v: unknown): string | null {
  const s = text(v, 300);
  if (!s) return null;
  if (/^https:\/\//i.test(s)) return adresse(s);
  const h = s.replace(/^@/, '').replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 60);
  return h ? `${SOCIAL_BASIS[art]}${h}` : null;
}
/** Der Twitch-Login aus einer Twitch-Adresse (fuer die Twitch-Statistik). */
export function twitchLogin(s: Socials | null | undefined): string | null {
  const m = /twitch\.tv\/([A-Za-z0-9_]{2,30})/i.exec(s?.twitch ?? '');
  return m ? m[1].toLowerCase() : null;
}

export const LEERE_SOCIALS: Socials = { twitch: null, tiktok: null, youtube: null, instagram: null, kick: null };

function socialsAus(v: unknown): Socials {
  const r = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return { twitch: socialAdresse('twitch', r.twitch), tiktok: socialAdresse('tiktok', r.tiktok), youtube: socialAdresse('youtube', r.youtube), instagram: socialAdresse('instagram', r.instagram), kick: socialAdresse('kick', r.kick) };
}

function clipAus(v: unknown): Clip | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  const url = adresse(r.url);
  if (!url) return null;
  return { url, titel: text(r.titel, 120) || 'Clip', quelle: oder(r.quelle, 40), poster: adresse(r.poster) };
}

function mitgliedAus(v: unknown): Mitglied | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  const name = text(r.name, 60);
  if (!name) return null;
  return { name, epicId: epic(r.epicId), bild: adresse(r.bild), x: xHandle(r.x), land: landVon(r.land) };
}

/** Tag oder Monat: "2026-05-31" oder "2026-05" - alles andere faellt weg. */
const tagOderMonat = (v: unknown): string | null => {
  const s = text(v, 10);
  return /^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/.test(s) ? s : null;
};

function meilensteineAus(v: unknown): HandMeilenstein[] {
  return (Array.isArray(v) ? v.slice(0, 12) : [])
    .map((m) => (m && typeof m === 'object' ? { datum: tagOderMonat((m as HandMeilenstein).datum), text: text((m as HandMeilenstein).text, 160) } : null))
    .filter((m): m is HandMeilenstein => !!m && !!m.text);
}

function nominierterAus(r: Record<string, unknown>, vergeben: Set<string>): Nominierter | null {
  const name = text(r.name, 80);
  if (!name) return null;
  const art = N_ARTEN.includes(r.art as NominiertenArt) ? r.art as NominiertenArt : 'person';
  let id = kennung(text(r.id, 60) || name) || 'n';
  while (vergeben.has(id)) id = `${id}-2`;
  vergeben.add(id);
  return {
    id, art, name,
    entwurf: r.entwurf === true,
    epicId: epic(r.epicId),
    team: oder(r.team, 60), teamLogo: adresse(r.teamLogo),
    land: landVon(r.land),
    bild: adresse(r.bild), statZeile: oder(r.statZeile, 140),
    x: xHandle(r.x),
    link: adresse(r.link),
    warum: oder(r.warum, 1200),
    stats: (Array.isArray(r.stats) ? r.stats.slice(0, 12) : [])
      .map((w) => (w && typeof w === 'object' ? { label: text((w as Wert).label, 60), wert: text((w as Wert).wert, 120) } : null))
      .filter((w): w is Wert => !!w && !!w.label && !!w.wert),
    clips: (Array.isArray(r.clips) ? r.clips.slice(0, 12) : []).map(clipAus).filter((c): c is Clip => !!c),
    mitglieder: (Array.isArray(r.mitglieder) ? r.mitglieder.slice(0, 4) : []).map(mitgliedAus).filter((m): m is Mitglied => !!m),
    socials: socialsAus(r.socials),
    ...(() => { const m = meilensteineAus(r.meilensteine); return m.length ? { meilensteine: m } : {}; })(),
  };
}

/** Was der Editor schickt, in eine saubere Form bringen - alles Unbekannte faellt weg. */
export function saeubern(roh: unknown): Awards {
  const r = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>;
  const ph = (r.phasen && typeof r.phasen === 'object' ? r.phasen : {}) as Record<string, Record<string, unknown> | undefined>;
  const ids = new Set<string>();
  const kategorien: Kategorie[] = [];
  for (const k of Array.isArray(r.kategorien) ? r.kategorien.slice(0, 40) : []) {
    if (!k || typeof k !== 'object') continue;
    const o = k as Record<string, unknown>;
    const name = text(o.name, 80);
    if (!name) continue;
    let id = kennung(text(o.id, 60) || name) || 'kategorie';
    while (ids.has(id)) id = `${id}-2`;
    ids.add(id);
    const vergeben = new Set<string>();
    const nominierte = (Array.isArray(o.nominierte) ? o.nominierte.slice(0, 40) : [])
      .map((n) => (n && typeof n === 'object' ? nominierterAus(n as Record<string, unknown>, vergeben) : null))
      .filter((n): n is Nominierter => !!n);
    const sieger = text(o.sieger, 60);
    kategorien.push({
      id, name, beschreibung: text(o.beschreibung, 400),
      art: 'community',
      sonderpreis: o.sonderpreis === true,
      nominierte,
      sieger: nominierte.some((n) => n.id === sieger) ? sieger : null,
      enthuellung: zeit(o.enthuellung),
      vorschlag: o.vorschlag === true,
      notiz: oder(o.notiz, 600),
    });
  }
  return {
    version: 1,
    titel: text(r.titel, 80) || GRUNDSTAND.titel,
    phasen: {
      nominierung: { start: zeit(ph.nominierung?.start), ende: zeit(ph.nominierung?.ende) },
      abstimmung: { start: zeit(ph.abstimmung?.start), ende: zeit(ph.abstimmung?.ende) },
      ergebnis: { datum: zeit(ph.ergebnis?.datum) },
    },
    kategorien,
  };
}

/* ------------------------------------------------------------- Lesen/Schreiben */

export async function liesAwards(): Promise<Awards> {
  const roh = await liesJson<unknown>(AWARDS_DATEI, null);
  if (!roh) return structuredClone(GRUNDSTAND);
  return { ...saeubern(roh), geaendert: (roh as { geaendert?: number }).geaendert };
}

export async function schreibAwards(neu: unknown): Promise<Awards> {
  const sauber = { ...saeubern(neu), geaendert: Date.now() };
  await aendereJson<unknown>(AWARDS_DATEI, null, () => sauber);
  return sauber;
}

/* ------------------------------------------------------------------- Phasen */

const ms = (s: string | null | undefined) => (s ? Date.parse(s) : NaN);

/** Wo die Awards gerade stehen. Ohne Daten: "vorher". */
export function phaseVon(a: Awards, jetzt = Date.now()): Phase {
  const { nominierung: n, abstimmung: v, ergebnis: e } = a.phasen;
  if (ms(e.datum) <= jetzt) return 'ergebnis';
  if (ms(v.ende) <= jetzt) return 'auswertung';
  if (ms(v.start) <= jetzt) return 'abstimmung';
  if (ms(n.ende) <= jetzt) return 'zwischen';
  if (ms(n.start) <= jetzt) return 'nominierung';
  return 'vorher';
}

/** Ist diese Kategorie enthuellt? Erst nach dem Ende der Abstimmung und ab ihrem Enthuellungs-Zeitpunkt (ohne eigenen: mit dem Ergebnis-Datum). */
export function enthuellt(a: Awards, k: Kategorie, jetzt = Date.now()): boolean {
  if (!(ms(a.phasen.abstimmung.ende) <= jetzt)) return false;
  if (k.enthuellung) return ms(k.enthuellung) <= jetzt;
  return ms(a.phasen.ergebnis.datum) <= jetzt;
}

/** Der naechste Zeitpunkt, auf den der Countdown zaehlt - mit Beschriftung. */
export function naechsterSchritt(a: Awards, jetzt = Date.now()): { ziel: string; was: string } | null {
  const reihe: Array<[string | null, string]> = [
    [a.phasen.nominierung.start, 'Nominations open'],
    [a.phasen.nominierung.ende, 'Nominations close'],
    [a.phasen.abstimmung.start, 'Voting opens'],
    [a.phasen.abstimmung.ende, 'Voting closes'],
  ];
  for (const [z, was] of reihe) if (z && ms(z) > jetzt) return { ziel: z, was };
  const naechste = a.kategorien
    .filter((k) => k.enthuellung && ms(k.enthuellung) > jetzt)
    .sort((x, y) => ms(x.enthuellung) - ms(y.enthuellung))[0];
  if (naechste?.enthuellung) return { ziel: naechste.enthuellung, was: `Next reveal: ${naechste.name}` };
  if (a.phasen.ergebnis.datum && ms(a.phasen.ergebnis.datum) > jetzt) return { ziel: a.phasen.ergebnis.datum, was: 'Winners revealed' };
  return null;
}

export const stimmtAb = (k: Kategorie) => k.art === 'community' || k.art === 'beide';

/**
 * Was die Oeffentlichkeit sehen darf: ohne Entwuerfe, ohne Admin-Notiz, Sieger erst mit der Enthuellung - und ohne Kategorien, die (noch) keinen
 * bestaetigten Nominierten haben (Betreiber, 30.11.2026: Coach und Agent bleiben verborgen, bis er Namen eintraegt).
 */
export function oeffentlicheSicht(a: Awards, jetzt = Date.now()): Awards {
  return {
    ...a,
    kategorien: a.kategorien.filter((k) => k.nominierte.some((n) => !n.entwurf)).map((k) => ({
      ...k,
      notiz: null,
      sieger: enthuellt(a, k, jetzt) ? k.sieger ?? null : null,
      nominierte: k.nominierte.filter((n) => !n.entwurf),
    })),
  };
}

/** Sind die Awards fuer jeden sichtbar? (lib/awardsStart) */
export const istOeffentlich = () => awardsOeffentlich();

/* ------------------------------------------------------------- Berliner Tage */

/** Alle Berliner Tage der Abstimmung bis heute (hoechstens bis zu ihrem Ende). */
export function abstimmungsTage(a: Awards, jetzt = Date.now()): string[] {
  const s = ms(a.phasen.abstimmung.start);
  if (!Number.isFinite(s) || s > jetzt) return [];
  const ende = ms(a.phasen.abstimmung.ende);
  const bis = Number.isFinite(ende) ? Math.min(jetzt, ende - 1) : jetzt;
  const tage: string[] = [];
  for (let t = s; t <= bis + 12 * 3600_000 && tage.length < 90; t += 12 * 3600_000) {
    const tag = tagVon(Math.min(t, bis));
    if (!tage.includes(tag)) tage.push(tag);
  }
  return tage;
}

/* ------------------------------------------------------------------- Stimmen */

/** Die Stimmen eines Tages: kategorie -> Waehler-Kennung -> nominierten-Id; dazu "_zeit": kategorie -> Waehler -> Zeitpunkt (ms, seit 30.11.2026). */
export type Tagesstimmen = Record<string, Record<string, string>> & { _zeit?: Record<string, Record<string, number>> };

const tagDatei = (tag: string) => `${STIMMEN_ORDNER}${tag}.json`;
export const liesTag = (tag: string) => liesJson<Tagesstimmen>(tagDatei(tag), {});

/** Alle Tage der Abstimmung, je Tag die Stimmen. */
export async function liesAlleStimmen(a: Awards, jetzt = Date.now()): Promise<Record<string, Tagesstimmen>> {
  const tage = abstimmungsTage(a, jetzt);
  const werte = await Promise.all(tage.map((t) => liesTag(t)));
  return Object.fromEntries(tage.map((t, i) => [t, werte[i]]));
}

/*
 * Schreiben gebuendelt: jede Stimme wartet, bis sie wirklich im Archiv steht ("gespeichert" heisst gespeichert), aber alle Stimmen, die waehrend eines
 * laufenden Commits eintreffen, gehen zusammen in den naechsten. Bei Andrang wird es so ein Commit je ein bis zwei Sekunden statt einer je Stimme.
 */
interface Offen { tag: string; kategorie: string; waehler: string; frueher: string[]; nominierter: string; fertig: (r: 'ok' | 'schon') => void; fehler: (e: unknown) => void }
let warteschlange: Offen[] = [];
let laeuft = false;

async function abarbeiten() {
  if (laeuft) return;
  laeuft = true;
  try {
    while (warteschlange.length) {
      const alle = warteschlange;
      warteschlange = [];
      const jeTag = new Map<string, Offen[]>();
      for (const o of alle) jeTag.set(o.tag, [...(jeTag.get(o.tag) ?? []), o]);
      for (const [tag, stapel] of jeTag) {
        const antwort = new Map<Offen, 'ok' | 'schon'>();
        try {
          await aendereJson<Tagesstimmen>(tagDatei(tag), {}, (s) => {
            antwort.clear();
            for (const o of stapel) {
              const k = (s[o.kategorie] ??= {});
              // Schon abgestimmt - mit dieser Kennung oder als geloeschtes frueheres Konto derselben Person (lib/awardsZugang frueher).
              if (k[o.waehler] || o.frueher.some((f) => k[f])) { antwort.set(o, 'schon'); continue; }
              k[o.waehler] = o.nominierter;
              // Der Zeitpunkt der Stimme - nur fuer die Pruefung im Admin (Wellen, letzte Stimme).
              ((s._zeit ??= {})[o.kategorie] ??= {})[o.waehler] = Date.now();
              antwort.set(o, 'ok');
            }
            return [...antwort.values()].includes('ok') ? s : undefined;
          }, 0);
          for (const o of stapel) o.fertig(antwort.get(o) ?? 'schon');
        } catch (e) {
          for (const o of stapel) o.fehler(e);
        }
      }
    }
  } finally { laeuft = false; }
}

/**
 * Eine Stimme eintragen. "schon": diese Kennung - oder eine ihrer frueheren (geloeschte Konten derselben Person) - hat an diesem Berliner Tag in
 * dieser Kategorie bereits abgestimmt.
 */
export function stimmeEintragen(tag: string, kategorie: string, waehler: string, nominierter: string, frueher: string[] = []): Promise<'ok' | 'schon'> {
  return new Promise((fertig, fehler) => {
    warteschlange.push({ tag, kategorie, waehler, frueher, nominierter, fertig, fehler });
    void abarbeiten();
  });
}

export interface Zaehlung {
  /** kategorie -> nominierter -> Stimmen (alle Tage) */
  gesamt: Record<string, Record<string, number>>;
  /** kategorie -> tag -> nominierter -> Stimmen */
  verlauf: Record<string, Record<string, Record<string, number>>>;
  /** tag -> { stimmen, waehler } */
  tage: Record<string, { stimmen: number; waehler: number }>;
  /** kategorie -> verschiedene Waehler */
  waehlerJeKategorie: Record<string, number>;
  stimmen: number;
  waehler: number;
  /** Stimmen ausgeschlossener Waehler (nicht gewertet). */
  ausgeschlosseneStimmen: number;
  /** Zweite Stimmen derselben Person am selben Tag in derselben Kategorie (vor und nach dem Neuanlegen des Kontos) - nicht gewertet. */
  doppelteStimmen: number;
}

/** Stimmen zaehlen (lib/awardsZaehlung) - nur Zahlen; ausgeschlossene Waehler zaehlen nicht. */
export function auszaehlen(alle: Record<string, Tagesstimmen>, ausgeschlossen?: Set<string>, gleich?: Map<string, string>): Zaehlung {
  return zaehlenRoh(alle, ausgeschlossen, gleich) as Zaehlung;
}

/** Der Sieger einer Kategorie: von Hand gesetzt, sonst wer die meisten gewerteten Stimmen hat (bei Gleichstand der weiter oben Stehende). */
export function siegerVon(k: Kategorie, zahlen: Record<string, number> | null | undefined): string | null {
  return siegerRoh(k, zahlen);
}

/* ------------------------------------------------------- Ausgeschlossene Stimmen */

/*
 * Stimmen eines Waehlers nicht werten (Betreiber, 30.11.2026: im Admin "disqualify", umkehrbar, mit Grund). Die Stimmen bleiben in den
 * Tagesdateien stehen; sie zaehlen nur nirgends - nicht in den Zahlen, nicht beim Sieger, nicht in den Teilbildern. Jede Aenderung bleibt im
 * Verlauf (Pruefnotiz). Nur im privaten Archiv.
 */
export const AUSSCHLUSS_DATEI = 'awards-2026-ausschluss.json';
export interface AusschlussEintrag { aktiv: boolean; grund: string; seit: number; verlauf: Array<{ zeit: number; aktion: 'aus' | 'ein'; grund: string }> }
export type Ausschluss = Record<string, AusschlussEintrag>;

export const liesAusschluss = () => liesJson<Ausschluss>(AUSSCHLUSS_DATEI, {});
export async function ausgeschlossene(): Promise<Set<string>> {
  const a = await liesAusschluss().catch(() => ({} as Ausschluss));
  return new Set(Object.entries(a).filter(([, x]) => x?.aktiv).map(([w]) => w));
}
export async function setzeAusschluss(waehler: string, aktiv: boolean, grund: string): Promise<AusschlussEintrag> {
  let neu: AusschlussEintrag | null = null;
  await aendereJson<Ausschluss>(AUSSCHLUSS_DATEI, {}, (a) => {
    const jetzt = Date.now();
    const alt = a[waehler];
    const eintrag: AusschlussEintrag = { aktiv, grund: aktiv ? grund : (alt?.grund ?? ''), seit: aktiv ? jetzt : (alt?.seit ?? jetzt), verlauf: [...(alt?.verlauf ?? []), { zeit: jetzt, aktion: aktiv ? 'aus' as const : 'ein' as const, grund }].slice(-50) };
    neu = eintrag;
    a[waehler] = eintrag;
    return a;
  });
  return neu as unknown as AusschlussEintrag;
}

/** Die gewertete Zaehlung - alle Tage, ohne ausgeschlossene Waehler. Fuer Seiten, Teilbilder und den Admin. */
export async function liesZaehlung(a: Awards, jetzt = Date.now()): Promise<Zaehlung> {
  const [alle, raus, gleich] = await Promise.all([liesAlleStimmen(a, jetzt), ausgeschlossene(), gleicheWaehler().catch(() => new Map<string, string>())]);
  return auszaehlen(alle, raus, gleich);
}

/* ------------------------------------------------------- Bremse fuer Stimmen */

/*
 * Im Speicher des Servers gezaehlt (wie lib/fehlversuche): je Anschluss und je Konto hoechstens so viele Stimm-Anfragen je Viertelstunde.
 * Antwort dann 400, nie 429 (der Lastverteiler wertet 429 als Ausfall).
 */
const FENSTER_MS = 15 * 60_000;
const GRENZEN = { anschluss: 80, konto: 40 };
const zaehler = new Map<string, { n: number; bis: number }>();

export function gebremst(anschluss: string, waehler: string): boolean {
  const jetzt = Date.now();
  if (zaehler.size > 20_000) for (const [k, v] of zaehler) if (v.bis < jetzt) zaehler.delete(k);
  let zu = false;
  for (const [schluessel, grenze] of [[`a|${anschluss}`, GRENZEN.anschluss], [`k|${waehler}`, GRENZEN.konto]] as const) {
    const e = zaehler.get(schluessel);
    const n = e && e.bis > jetzt ? e.n + 1 : 1;
    zaehler.set(schluessel, { n, bis: e && e.bis > jetzt ? e.bis : jetzt + FENSTER_MS });
    if (n > grenze) zu = true;
  }
  return zu;
}
