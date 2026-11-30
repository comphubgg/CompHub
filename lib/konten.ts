import crypto from 'crypto';
import fs from '@/lib/ablageFs';
import { aendereJson, liesJson } from '@/lib/ablage';
import path from 'path';
import { DATEN_ORT } from './datenOrt';
import { rechteBereinigen, wirksameRechte } from './rechte';

// Benutzerkonten.
//
// Bisher gab es zwei Wege herein: eine Discord-Anmeldung fuer den Admin und
// eine Liste von Zugangsschluesseln fuer VIPs. Beides beantwortet die Frage
// "wer bist du?" nicht - es beantwortet "darfst du rein?". Fuer ein eigenes
// Profil mit eigenen Socials und eigenen Werten braucht es ein Konto.
//
// Abgelegt wird lokal in data/konten.json. Supabase waere der naheliegende
// Ort, ist aber nicht eingerichtet - in .env.local stehen Platzhalter, und
// die uebrigen Routen fallen laengst auf Dateien zurueck. Eine Datei ist fuer
// diese Groessenordnung ohnehin ehrlicher als eine halb angeschlossene
// Datenbank.
//
// -------------------------------------------------------------- Passwoerter
//
// Gehasht mit scrypt aus Node selbst - kein Fremdcode, keine Abhaengigkeit.
// scrypt ist absichtlich langsam und speicherhungrig; ein gestohlener
// Datenbestand laesst sich damit nicht in vertretbarer Zeit durchprobieren.
// Je Konto ein eigener Zufallswert, damit zwei gleiche Passwoerter nicht
// gleich aussehen.
//
// Verglichen wird zeitkonstant. Ein Vergleich mit === verraet ueber die
// Laufzeit, wie viele Zeichen stimmen.

const DATEI = path.join(DATEN_ORT, 'konten.json');

const GEHEIMNIS = process.env.AUTH_COOKIE_SECRET
  || process.env.DISCORD_CLIENT_SECRET
  || process.env.TWITCH_CLIENT_SECRET
  || 'streamer-dashboard-secret';

/** Wie lange eine Anmeldung gilt. */
export const SITZUNG_TAGE = 30;

export interface Konto {
  id: string;
  /** Kleingeschrieben - "Max@x.de" und "max@x.de" sind dasselbe Postfach. */
  email: string;
  /** Der angezeigte Name. Frei waehlbar, muss nicht eindeutig sein. */
  name: string;
  /** scrypt-Hash und Zufallswert, durch einen Doppelpunkt getrennt. */
  passwort?: string;
  /** Verknuepfte Anmeldedienste, je Dienst die dortige Konto-Id. */
  dienste?: { twitch?: string; discord?: string; google?: string };
  /** Der Name beim Dienst, wenn er ueber "verknuepfen" an ein bestehendes Konto kam (lib/dienstVerknuepfen) - z. B. der Twitch-Login fuer die Streams am Cup-Tag. */
  dienstNamen?: { twitch?: string; discord?: string };
  /** Ist die Adresse bestaetigt? */
  bestaetigt: boolean;
  /** Der offene Bestaetigungsschluessel, solange sie es nicht ist. */
  bestaetigung?: string;
  /*
   * Ein offener Weg, das Passwort neu zu setzen.
   *
   * Mit Ablauf: ein Schluessel, der ewig gilt, ist ein zweites Passwort in
   * einem Postfach, auf das irgendwann jemand anders Zugriff hat. Eine Stunde
   * reicht, um eine Mail zu lesen.
   */
  zuruecksetzung?: { schluessel: string; bis: number };
  /**
   * Ein offener Wechsel der E-Mail-Adresse: die neue Adresse gilt erst, wenn der Schluessel aus der Mail an sie eingeloest ist (24 Stunden).
   * Der Betreiber (20.10.2026): E-Mail, Passwort und Epic-Konto sollen im Account aenderbar sein.
   */
  neueEmail?: { email: string; schluessel: string; bis: number };
  /** Der Epic-Name, wie Epic ihn bei der letzten Verbindung nannte - "neu laden" holt ihn frisch. */
  epicName?: string;
  /** Das eigene Epic-Konto - dann zeigt das Profil die eigenen Werte. */
  epicId?: string;
  /** Hat Epic selbst bestaetigt, dass das Konto diesem Spieler gehoert (Verknuepfung ueber "Mit Epic Games verbinden")? */
  epicVerifiziert?: boolean;
  /**
   * Die Epic-Freunde (Konto-Ids), die der Spieler fuer das Freunde-Leaderboard freigegeben hat - mit Epic-Zustimmung "friends_list" geholt
   * (app/api/auth/epic/freunde). Nur die Ids, kein Name; die Namen stehen ohnehin in jeder Bestenliste.
   */
  epicFreunde?: string[];
  /** Wann die Freundesliste zuletzt geholt wurde (ms). */
  epicFreundeStand?: number;
  /**
   * Was dieses Konto darf.
   *
   * Ohne Angabe ist es ein gewoehnlicher Nutzer.
   *
   *   pro     - ein Profispieler. Er verwaltet nichts, darf sich aber auf
   *             den Karten der Cups, die er spielt, selbst eintragen.
   *             Dafuer muss sein Epic-Konto hinterlegt sein - ueber die Id
   *             erkennt die Karte ihn in ihrer Teamliste wieder.
   *   manager - darf genau die Bereiche, die der Admin angehakt hat.
   *   admin   - alles.
   */
  rolle?: 'admin' | 'manager' | 'pro';
  /**
   * Die Organisation, die dieses Konto verwaltet (Kennung aus lib/orgs) - der Esports-Zugang (Betreiber, 14.10.2026).
   *
   * Bewusst keine weitere Rolle neben admin/manager/pro, sondern ein eigenes Feld: es gilt zusaetzlich zu allem anderen und aendert keine
   * der bestehenden Rechtepruefungen. Es erlaubt genau eines - den Kader dieser einen Org zu pflegen (/org). Setzen kann es nur der Admin.
   */
  org?: string;
  /**
   * Der Creator, den dieses Konto pflegt (Kennung aus lib/creator, Seite /c/<slug>) - Creator-Seiten, Betreiber 30.11.2026.
   *
   * Wie org ein eigenes Feld neben der Rolle: es erlaubt genau eines - Profil und Custom-Sessions dieses einen Creators zu pflegen
   * (/c/<slug>/manage). Setzen kann es nur der Admin (/admin/accounts).
   */
  creator?: string;
  /**
   * Welche Bereiche ein Manager pflegen darf.
   *
   * Nur fuer die Rolle "manager" von Bedeutung: ein Admin darf ohnehin
   * alles, und ohne Rolle darf niemand etwas. Die Schluessel stehen in
   * lib/rechte.ts.
   */
  rechte?: string[];
  /**
   * Ab wann das VIP bekannt ist.
   *
   * Damit die Nachricht "du hast VIP bekommen" genau einmal erscheint: sie
   * kommt, solange dieser Wert nicht zum aktuellen VIP passt, und wird beim
   * Bestaetigen nachgezogen. Ohne so einen Merker stuende sie bei jedem
   * Aufruf wieder da.
   */
  vipGesehen?: number;
  /**
   * Gesperrt - dann kommt dieses Konto nicht mehr herein.
   *
   * Der Text ist der Grund, den der Admin notiert hat; er steht nur in der
   * Verwaltung, nicht beim Gesperrten.
   */
  gesperrt?: { seit: number; grund: string };
  /**
   * Die zuletzt gesehenen Anschluesse, hoechstens fuenf.
   *
   * Sie dienen der Sperre nur als Zusatz - massgeblich ist immer das Konto.
   * Anschluesse wechseln taeglich, hinter einem sitzt oft ein ganzer
   * Haushalt, und mit dem Mobilfunk ist jeder in Sekunden wieder da.
   */
  ips?: string[];
  /**
   * Bis wann VIP - als Zeitstempel.
   *
   * Getrennt von der Rolle, weil beides nebeneinander gilt: jemand kann
   * Manager sein und zusaetzlich eine Woche VIP. Laeuft die Woche ab, faellt
   * nur das VIP weg, die Rolle bleibt.
   *
   * Fehlt das Feld, ist das Konto kein VIP. Steht dort 0, gilt VIP ohne
   * Ende.
   */
  vipBis?: number;
  /*
   * Wann VIP vergeben wurde - ein Zeitstempel je Vergabe.
   *
   * `vipBis` sagt, bis wann es gilt, nicht seit wann. Fuer die Auswertung im
   * Dashboard ("wie viele haben an diesem Tag VIP bekommen?") ist aber genau
   * der Zeitpunkt der Vergabe gefragt, und der stand nirgends. Rueckwirkend
   * laesst er sich nicht herstellen - deshalb faengt diese Liste bei den
   * bestehenden Konten leer an und fuellt sich ab der naechsten Vergabe.
   *
   * Eine Liste und kein einzelner Wert, weil VIP verlaengert und erneut
   * vergeben wird; ein einzelner Wert wuerde die frueheren Vergaben
   * ueberschreiben und die Auswertung still verfaelschen.
   */
  vipVergaben?: number[];
  /** Eigene Socials, vom Nutzer selbst gepflegt. */
  socials?: Record<string, string>;
  /** Pfad zum selbst hochgeladenen Bild. */
  bild?: string;
  /**
   * Zuletzt nachgeschlagene Spieler, neueste zuerst.
   *
   * Eine Namenssuche ist mehrdeutig - auf "shxrk" passen mehrere Konten, und
   * der gesuchte heisst im Spiel anders als auf dem Trikot. Wer einmal den
   * richtigen getroffen hat, soll ihn wiederfinden, ohne dieselbe unsichere
   * Suche noch einmal richtig treffen zu muessen.
   */
  spielerVerlauf?: Array<{ id: string; name: string }>;
  /**
   * Gespeicherte Banner-Vorlagen fuer die Overlays.
   *
   * Bewusst ohne Cup: eine Vorlage gehoert einem Duo und einem Aussehen. Den
   * Spieltag sucht sich das Banner beim Anzeigen selbst, sonst muesste nach
   * jedem Turnier jede Adresse in OBS neu gesetzt werden.
   */
  bannerVorlagen?: Array<{
    id: string; titel: string; region: string;
    ids: string[]; namen: string[];
    vorlage: string; klar: number; hoehe: number;
  }>;
  angelegt: string;
  zuletzt?: string;
}

/*
 * Fehlt die Datei, gibt es keine Konten. Antwortet die Ablage nicht, ist
 * das etwas anderes - dann fliegt der Fehler weiter. Vorher hiess beides
 * "leer": die Verwaltung zeigte "0 registriert", und jedes Schreiben
 * danach haette die Liste mit einem einzigen Konto ueberschrieben.
 */
/** Wie viele Konten zuletzt gelesen wurden - fuer die Sicherung in aendereKonten. */
let bekannteAnzahl = 0;

async function lies(): Promise<Konto[]> {
  try {
    const l = JSON.parse(await fs.readFile(DATEI, 'utf8')) as Konto[];
    if (Array.isArray(l)) bekannteAnzahl = Math.max(bekannteAnzahl, l.length);
    return l;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw e;
  }
}

/*
 * Jede Aenderung an der Kontenliste laeuft hierueber - nie mehr "ganze Liste lesen, aendern, ganze Liste schreiben" (Betreiber, 30.11.2026: ein
 * Waehler stand in der Awards-Liste als "(no account)").
 *
 * Bewiesen am Verlauf von konten.json: am 30.11.2026 verschwanden sechs frisch angelegte Konten Minuten nach dem Anlegen, jedes ersetzt durch ein
 * neues Konto mit derselben Adresse und demselben Google-/Discord-Zugang - samt Passwort, Bild, Socials und Stimmen des alten. Ursache: ein Server
 * mit einem veralteten Stand der Datei (das CDN liefert bis zu fuenf Minuten alt, ein frisch gestarteter Server liest dort) kannte das neue Konto
 * nicht, hielt den Nutzer fuer abgemeldet und legte bei der naechsten Anmeldung ein zweites an. Geschrieben wurde die alte Liste plus das neue
 * Konto; GitHub lehnte das wegen des veralteten Stands ab (409), und der einfache Schreibweg holte nur den neuen Stand-Zeiger und schrieb dieselbe
 * alte Liste darueber - das erste Konto war weg. Dasselbe konnte zwei gleichzeitige Aenderungen im selben Server treffen.
 *
 * aendereJson setzt die Aenderung dagegen auf den frischen Stand des Zweigs und wiederholt sie bei einem Konflikt auf dem neuen Stand - ein
 * veralteter Stand kann so nichts mehr ueberschreiben. `aendern` darf mehrmals laufen und muss deshalb jedes Mal von vorn rechnen.
 */
async function aendereKonten<T>(aendern: (liste: Konto[]) => { liste: Konto[] | null; ergebnis: T }): Promise<T> {
  let ergebnis!: T;
  await aendereJson<Konto[] | null>('konten.json', null, (roh) => {
    // Fehlt die Datei beim Schreiben, obwohl Konten bekannt sind, ist das ein Lesefehler - nie mit einer fast leeren Liste ueberschreiben.
    if (roh === null && bekannteAnzahl > 0) throw new Error('konten.json fehlt beim Schreiben - nichts geaendert');
    const r = aendern(Array.isArray(roh) ? roh : []);
    ergebnis = r.ergebnis;
    return r.liste === null ? (roh ?? []) : r.liste;
  }, 1);
  gelesen = null;
  return ergebnis;
}

/*
 * Fuers blosse Nachsehen: dieselbe Liste fuer ein paar Sekunden.
 *
 * Jede Seite fragt "wer bin ich?" (/api/konto, die Adminpruefung vieler
 * Schnittstellen), und jedes Mal wurde die ganze Kontenliste gelesen und
 * zerlegt. Am 27.9.2026 hat Vercel die Seite wegen aufgebrauchter
 * Rechenzeit gesperrt; das hier war ein Teil davon. Wer etwas aendert, liest
 * weiter frisch (lies), und jedes Schreiben verwirft diesen Stand.
 */
let gelesen: { zeit: number; liste: Promise<Konto[]> } | null = null;
function liesZumNachsehen(): Promise<Konto[]> {
  if (gelesen && Date.now() - gelesen.zeit < 5_000) return gelesen.liste;
  const liste = lies();
  gelesen = { zeit: Date.now(), liste };
  liste.catch(() => { if (gelesen?.liste === liste) gelesen = null; });
  return liste;
}

/* ------------------------------------------------------------ Passwoerter */

function hashe(passwort: string, salz: string): string {
  return crypto.scryptSync(passwort.normalize('NFKC'), salz, 64).toString('hex');
}

export function neuesPasswort(passwort: string): string {
  const salz = crypto.randomBytes(16).toString('hex');
  return `${salz}:${hashe(passwort, salz)}`;
}

export function passwortStimmt(passwort: string, gespeichert?: string): boolean {
  if (!gespeichert) return false;
  const [salz, erwartet] = gespeichert.split(':');
  if (!salz || !erwartet) return false;
  const gerechnet = hashe(passwort, salz);
  // Zeitkonstant - sonst verraet die Laufzeit, wie weit man richtig lag.
  const a = Buffer.from(gerechnet, 'hex');
  const b = Buffer.from(erwartet, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Taugt dieses Passwort?
 *
 * Bewusst nur eine Laenge, keine Vorschriften ueber Sonderzeichen. Die
 * treiben Leute zu "Passwort1!" - laenger ist wirksamer als bunter.
 */
export function passwortTaugt(passwort: string): string | null {
  if (passwort.length < 8) return 'Das Passwort braucht mindestens acht Zeichen.';
  if (passwort.length > 200) return 'Das Passwort ist zu lang.';
  return null;
}

export function emailTaugt(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email.trim());
}

/* --------------------------------------------------------------- Sitzungen */

function unterschrift(wert: string) {
  return crypto.createHmac('sha256', GEHEIMNIS).update(wert).digest('hex');
}

/** Der Cookie-Wert zu einem Konto: Id, Zeitpunkt, Unterschrift. */
export function sitzungFuer(kontoId: string): string {
  const zeit = String(Date.now());
  return `${kontoId}:${zeit}:${unterschrift(`${kontoId}:${zeit}`)}`;
}

/** Welches Konto steckt in diesem Cookie - oder null. */
export function kontoAus(cookieWert: string | undefined): string | null {
  if (!cookieWert) return null;
  const teile = cookieWert.split(':');
  if (teile.length !== 3) return null;
  const [id, zeit, signatur] = teile;

  const erwartet = unterschrift(`${id}:${zeit}`);
  const a = Buffer.from(signatur);
  const b = Buffer.from(erwartet);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  const erstellt = Number(zeit);
  if (!Number.isFinite(erstellt)) return null;
  if (Date.now() - erstellt > SITZUNG_TAGE * 24 * 3600 * 1000) return null;
  return id;
}

/* ----------------------------------------------------------------- Zugriff */

export async function nachId(id: string): Promise<Konto | null> {
  return (await liesZumNachsehen()).find((k) => k.id === id) ?? null;
}

/**
 * Ein Konto ueber den Anzeigenamen.
 *
 * Namen muessen nicht eindeutig sein - deshalb wird nur zurueckgegeben, was
 * eindeutig ist. Zwei Leute mit demselben Namen anzumelden hiesse raten, und
 * beim Anmelden wird nicht geraten.
 */
export async function nachName(name: string): Promise<Konto | null> {
  const k = name.trim().toLowerCase();
  if (!k) return null;
  const treffer = (await liesZumNachsehen()).filter(
    (x) => String(x.name ?? '').trim().toLowerCase() === k);
  return treffer.length === 1 ? treffer[0] : null;
}

export async function nachEmail(email: string): Promise<Konto | null> {
  const gesucht = email.trim().toLowerCase();
  return (await liesZumNachsehen()).find((k) => k.email === gesucht) ?? null;
}

export async function nachDienst(
  dienst: 'twitch' | 'discord' | 'google', fremdeId: string,
): Promise<Konto | null> {
  return (await liesZumNachsehen()).find((k) => k.dienste?.[dienst] === fremdeId) ?? null;
}

/** Alle Konten mit verknuepftem Discord (lib/discordVerbinden "Sync roles") - nur, was fuer die Rollen zaehlt. */
export async function kontenMitDiscord(): Promise<Array<{ id: string; name: string; discordId: string; epicVerifiziert: boolean; twitch: boolean }>> {
  return (await liesZumNachsehen())
    .filter((k) => k.dienste?.discord && !k.gesperrt)
    .map((k) => ({ id: k.id, name: k.name, discordId: k.dienste!.discord!, epicVerifiziert: Boolean(k.epicVerifiziert && k.epicId), twitch: Boolean(k.dienste?.twitch) }));
}

/** Das Konto, an dem diese Epic-Konto-Id haengt - oder keines. */
/** Bekannte, bestaetigte Epic-Konten nach Name (Sperrlisten: "Spieler suchen") - hoechstens n, ohne weitere Kontodaten. */
export async function epicNamenSuche(q: string, n = 10): Promise<Array<{ epicId: string; epicName: string }>> {
  const t = q.trim().toLowerCase();
  if (t.length < 2) return [];
  return (await liesZumNachsehen())
    .filter((k) => k.epicVerifiziert && k.epicId && k.epicName && k.epicName.toLowerCase().includes(t))
    .sort((a, b) => Number(b.epicName!.toLowerCase() === t) - Number(a.epicName!.toLowerCase() === t) || a.epicName!.length - b.epicName!.length)
    .slice(0, n)
    .map((k) => ({ epicId: k.epicId!.replace(/-/g, '').toLowerCase(), epicName: k.epicName! }));
}

export async function nachEpicId(epicId: string): Promise<Konto | null> {
  const id = epicId.replace(/-/g, '').toLowerCase();
  if (!id) return null;
  // Tragen mehrere Konten dieselbe Id (z. B. ein Pro-Testkonto des Betreibers), zaehlt das bestaetigte, dann das Admin-Konto.
  const treffer = (await liesZumNachsehen()).filter((k) => (k.epicId ?? '').replace(/-/g, '').toLowerCase() === id);
  treffer.sort((a, b) => Number(!!b.epicVerifiziert) - Number(!!a.epicVerifiziert) || Number(b.rolle === 'admin') - Number(a.rolle === 'admin'));
  return treffer[0] ?? null;
}

/**
 * Ein Konto anlegen.
 *
 * Gibt es die Adresse schon, entsteht kein zweites - der Aufrufer bekommt
 * einen Fehler und kann zur Anmeldung schicken. Zwei Konten zu einer Adresse
 * waeren spaeter nicht mehr auseinanderzuhalten.
 */
export async function anlegen(neu: {
  email: string; name: string; passwort?: string;
  dienst?: { art: 'twitch' | 'discord' | 'google'; id: string };
  bestaetigt?: boolean;
}): Promise<{ konto: Konto } | { fehler: string }> {
  const email = neu.email.trim().toLowerCase();
  if (!emailTaugt(email)) return { fehler: 'Diese E-Mail-Adresse sieht nicht gültig aus.' };

  /*
   * Kommt die Anlage ueber einen Anmeldedienst und gibt es im FRISCHEN Stand schon ein Konto mit diesem Zugang oder dieser Adresse, ist es
   * dasselbe Konto - der Aufrufer hatte nur einen veralteten Stand gesehen (siehe aendereKonten). Dann wird nichts Neues angelegt, sondern das
   * vorhandene zurueckgegeben (und der Dienst daran verknuepft), genau wie es die Anmelderoute mit einem frischen Stand getan haette.
   */
  return aendereKonten<{ konto: Konto } | { fehler: string }>((liste) => {
    if (neu.dienst) {
      const art = neu.dienst.art;
      const da = liste.find((k) => k.dienste?.[art] === neu.dienst!.id) ?? liste.find((k) => k.email === email);
      if (da) {
        if (da.dienste?.[art] === neu.dienst.id) return { liste: null, ergebnis: { konto: da } };
        da.dienste = { ...(da.dienste ?? {}), [art]: neu.dienst.id };
        return { liste, ergebnis: { konto: da } };
      }
    }
    const vorhanden = liste.find((k) => k.email === email);
    if (vorhanden) {
      /*
       * Ein gesperrtes Konto bekommt einen eigenen Satz.
       *
       * Sonst stand hier "es gibt schon ein Konto, bitte anmelden" - und das
       * Anmelden scheiterte anschliessend an der Sperre. Wer gesperrt ist,
       * lief also im Kreis, ohne zu erfahren, warum. Und der Betreiber sah
       * dieselbe Meldung und hielt sie fuer die Folge eines geloeschten
       * Kontos, obwohl Loeschen die Adresse sehr wohl freigibt: geprueft,
       * anlegen - loeschen - erneut anlegen geht ohne Umweg.
       *
       * Dass die Adresse belegt ist, verraet die alte Meldung ohnehin; hier
       * kommt also nichts hinzu, was nicht schon dastuende.
       */
      if (vorhanden.gesperrt) {
        return { liste: null, ergebnis: { fehler: 'Dieses Konto ist gesperrt. Eine neue Anmeldung mit '
          + 'derselben Adresse ist nicht möglich — wende dich an den Betreiber.' } };
      }
      return { liste: null, ergebnis: { fehler: 'Zu dieser Adresse gibt es schon ein Konto. Bitte anmelden.' } };
    }

    const konto: Konto = {
      id: crypto.randomUUID(),
      email,
      name: neu.name.trim().slice(0, 40) || email.split('@')[0],
      ...(neu.passwort ? { passwort: neuesPasswort(neu.passwort) } : {}),
      ...(neu.dienst ? { dienste: { [neu.dienst.art]: neu.dienst.id } } : {}),
      // Ueber einen Anmeldedienst ist die Adresse bereits geprueft - Twitch
      // und Google lassen niemanden mit einer fremden Adresse herein.
      bestaetigt: Boolean(neu.bestaetigt ?? neu.dienst),
      ...(neu.dienst || neu.bestaetigt
        ? {} : { bestaetigung: crypto.randomBytes(24).toString('hex') }),
      angelegt: new Date().toISOString(),
    };

    liste.push(konto);
    return { liste, ergebnis: { konto } };
  });
}

/** Ein bestehendes Konto aendern - nur die genannten Felder. */
export async function aendern(id: string, aenderung: Partial<Konto>): Promise<Konto | null> {
  /*
   * Id, Adresse und Passwort-Hash lassen sich hier nicht ueberschreiben -
   * dafuer gibt es eigene Wege mit eigener Pruefung. Ausgesiebt wird ueber
   * eine Liste statt ueber ein Zerlegen mit ungenutzten Namen: so steht
   * lesbar da, was geschuetzt ist.
   */
  const gesperrt = new Set(['id', 'email', 'passwort']);
  const erlaubt = Object.fromEntries(
    Object.entries(aenderung).filter(([k]) => !gesperrt.has(k)));
  return aendereKonten((liste) => {
    const i = liste.findIndex((k) => k.id === id);
    if (i < 0) return { liste: null, ergebnis: null };
    liste[i] = { ...liste[i], ...erlaubt };
    return { liste, ergebnis: liste[i] };
  });
}

/** Einen Anmeldedienst mit einem bestehenden Konto verknuepfen. */
export async function verknuepfe(
  id: string, art: 'twitch' | 'discord' | 'google', fremdeId: string,
): Promise<Konto | null> {
  return mitKonto(id, (k) => { k.dienste = { ...(k.dienste ?? {}), [art]: fremdeId }; return true; });
}

/** Ein Konto im frischen Stand aendern: `tun` aendert es an Ort und Stelle; false heisst "nichts zu schreiben". Null, wenn es das Konto nicht gibt. */
function mitKonto(id: string, tun: (k: Konto) => boolean): Promise<Konto | null> {
  return aendereKonten((liste) => {
    const k = liste.find((x) => x.id === id);
    if (!k) return { liste: null, ergebnis: null };
    return { liste: tun(k) ? liste : null, ergebnis: k };
  });
}

/**
 * Ein neues Passwort setzen.
 *
 * Zwei Faelle, und sie sind verschieden streng:
 *
 *   * Das Konto hat schon ein Passwort -> das alte muss stimmen. Sonst
 *     koennte jeder, der einen Rechner offen vorfindet, das Konto
 *     uebernehmen.
 *   * Das Konto hat keines (angelegt ueber Google, Twitch oder Discord) ->
 *     das erste Passwort darf ohne altes gesetzt werden. Wer hier ankommt,
 *     hat sich gerade beim Anbieter ausgewiesen; genau das ist die
 *     Bestaetigung ueber die Adresse.
 *
 * Ein Weg per E-Mail existiert bewusst nicht: dafuer waere ein Mailversand
 * noetig, und der ist nicht eingerichtet. Lieber kein Weg als einer, der
 * ins Leere laeuft.
 */
export async function setzePasswort(
  id: string, neuesKlartext: string, altesKlartext?: string,
): Promise<{ ok: true } | { fehler: string }> {
  const meldung = passwortTaugt(neuesKlartext);
  if (meldung) return { fehler: meldung };
  // Der Hash einmal vorab: scrypt ist absichtlich langsam und soll nicht bei jedem Wiederholen neu laufen.
  const neu = neuesPasswort(neuesKlartext);
  return aendereKonten<{ ok: true } | { fehler: string }>((liste) => {
    const k = liste.find((x) => x.id === id);
    if (!k) return { liste: null, ergebnis: { fehler: 'Konto nicht gefunden.' } };
    if (k.passwort) {
      if (!altesKlartext) return { liste: null, ergebnis: { fehler: 'Bitte das bisherige Passwort eingeben.' } };
      if (!passwortStimmt(altesKlartext, k.passwort)) return { liste: null, ergebnis: { fehler: 'Das bisherige Passwort stimmt nicht.' } };
    }
    k.passwort = neu;
    return { liste, ergebnis: { ok: true as const } };
  });
}

/**
 * Das Konto endgueltig entfernen.
 *
 * Ohne Papierkorb: was hier verschwindet, ist weg. Die Oberflaeche laesst
 * deshalb die eigene Adresse abtippen, bevor sie das ueberhaupt aufruft.
 *
 * Zurueck bleibt nur ein kleiner Grabstein (siehe Grab) - ohne Adresse, ohne Namen, ohne Passwort.
 */
export async function loesche(id: string, wer: 'selbst' | 'admin' = 'selbst'): Promise<boolean> {
  const weg = await aendereKonten<Konto | null>((liste) => {
    const k = liste.find((x) => x.id === id);
    return k ? { liste: liste.filter((x) => x.id !== id), ergebnis: k } : { liste: null, ergebnis: null };
  });
  if (!weg) return false;
  // Der Grabstein darf das Loeschen nie aufhalten: fehlt er, ist nur die Awards-Zuordnung schwaecher, das Konto ist trotzdem weg.
  await legeGrab({ id: weg.id, seit: Date.now(), art: wer, merkmale: merkmaleVon(weg), ...(kennungVonKonto(weg).startsWith('e:') ? { kennung: kennungVonKonto(weg) } : {}) })
    .catch((e) => console.warn('[konten] Grabstein nicht geschrieben:', (e as Error).message));
  return true;
}

/* ------------------------------------------------------------- Grabsteine
 *
 * Was von einem geloeschten Konto bleibt (Betreiber, 30.11.2026: in der Waehlerliste der Awards stand "(no account)", und wer sein Konto loescht
 * und sich neu anmeldet, durfte am selben Tag in derselben Kategorie ein zweites Mal abstimmen).
 *
 * Je Konto: die Id, wann und wie es verschwand, und "Merkmale" - verschluesselte Fingerabdruecke (HMAC mit dem Server-Geheimnis) der
 * bestaetigten Adresse und der verknuepften Zugaenge (Google, Discord, Twitch, Epic). Daraus laesst sich weder die Adresse noch ein Zugang
 * zurueckrechnen; es laesst sich nur pruefen, ob ein NEUES Konto dieselbe Adresse oder denselben Zugang hat. Kein Name, keine Adresse, kein Passwort.
 * "kennung" nur, wenn das Konto als Epic-Konto abgestimmt hat (e:<epic>) - dieselbe Kennung steht ohnehin in den Stimmen.
 * Nach 180 Tagen faellt ein Grabstein weg. Liegt nur im privaten Archiv.
 */
const GRAEBER = 'konten-geloescht.json';
const GRAB_TAGE = 180;

export interface Grab {
  id: string;
  /** Wann das Konto verschwand (ms). */
  seit: number;
  /** selbst / admin: ueber "Konto loeschen"; verlauf: im Verlauf von konten.json gefunden (vor den Grabsteinen verschwunden). */
  art: 'selbst' | 'admin' | 'verlauf';
  merkmale: string[];
  /** Die Waehler-Kennung, wenn sie nicht k:<id> war. */
  kennung?: string;
  /** Nur bei "verlauf": im selben Stand der Datei kam ein neues Konto mit demselben Merkmal dazu (ersetzt, nicht geloescht). */
  ersetzt?: boolean;
}

function merkmal(art: string, wert: string): string {
  return crypto.createHmac('sha256', GEHEIMNIS).update(`konto-merkmal|${art}|${wert.trim().toLowerCase()}`).digest('hex').slice(0, 32);
}

/** Die Merkmale eines Kontos: bestaetigte Adresse, verknuepfte Zugaenge, bestaetigtes Epic-Konto. */
export function merkmaleVon(k: Pick<Konto, 'email' | 'bestaetigt' | 'dienste' | 'epicId' | 'epicVerifiziert'>): string[] {
  const m: string[] = [];
  if (k.bestaetigt && k.email) m.push(merkmal('email', k.email));
  for (const [art, wert] of Object.entries(k.dienste ?? {})) if (wert) m.push(merkmal(art, String(wert)));
  if (k.epicVerifiziert && k.epicId) m.push(merkmal('epic', k.epicId.replace(/-/g, '')));
  return m;
}

/** Die Waehler-Kennung eines Kontos (lib/awardsZugang): e:<epic>, wenn bei Epic bestaetigt, sonst k:<id>. */
export function kennungVonKonto(k: Pick<Konto, 'id' | 'epicId' | 'epicVerifiziert'>): string {
  const epic = k.epicVerifiziert && k.epicId ? k.epicId.replace(/-/g, '').toLowerCase() : '';
  return /^[0-9a-f]{32}$/.test(epic) ? `e:${epic}` : `k:${k.id}`;
}

export async function liesGraeber(): Promise<Grab[]> {
  const l = await liesJson<Grab[]>(GRAEBER, []).catch(() => [] as Grab[]);
  return Array.isArray(l) ? l.filter((g) => g && typeof g.id === 'string' && Array.isArray(g.merkmale)) : [];
}

async function legeGrab(...neu: Grab[]): Promise<void> {
  if (!neu.length) return;
  await aendereJson<Grab[]>(GRAEBER, [], (alt) => {
    const grenze = Date.now() - GRAB_TAGE * 86_400_000;
    const ids = new Set(neu.map((g) => g.id));
    return [...(Array.isArray(alt) ? alt : []).filter((g) => g.seit >= grenze && !ids.has(g.id)), ...neu];
  }, 0);
}

/**
 * Die frueheren Waehler-Kennungen eines Kontos: Grabsteine mit einem gemeinsamen Merkmal (dieselbe bestaetigte Adresse oder derselbe Zugang).
 * Fuer die Awards: wer sein Konto loescht und neu anlegt, ist am selben Tag derselbe Waehler.
 */
export function vorgaengerAus(k: Konto, graeber: Grab[]): string[] {
  const m = new Set(merkmaleVon(k));
  if (!m.size) return [];
  const aus = new Set<string>();
  for (const g of graeber) {
    if (g.id === k.id || !g.merkmale.some((x) => m.has(x))) continue;
    aus.add(`k:${g.id}`);
    if (g.kennung) aus.add(g.kennung);
  }
  aus.delete(kennungVonKonto(k));
  return [...aus];
}

/** Fuer die Waehlerliste und die Zaehlung der Awards: je Grabstein das heutige Konto mit einem gemeinsamen Merkmal (oder keines). */
export async function graeberMitNachfolger(): Promise<Array<Grab & { nachfolger: Konto | null }>> {
  const [graeber, liste] = await Promise.all([liesGraeber(), liesZumNachsehen()]);
  const jeMerkmal = new Map<string, Konto>();
  for (const k of liste) for (const x of merkmaleVon(k)) if (!jeMerkmal.has(x) || k.rolle === 'admin') jeMerkmal.set(x, k);
  return graeber.map((g) => ({ ...g, nachfolger: g.merkmale.map((x) => jeMerkmal.get(x)).find((k) => k && k.id !== g.id) ?? null }));
}

/**
 * Konten, die vor den Grabsteinen verschwanden (etwa die am 30.11.2026 durch den veralteten Stand ersetzten - siehe aendereKonten): im Verlauf
 * von konten.json im Archiv nachsehen, wann sie zuletzt dastanden, und daraus einen Grabstein machen. Nur im GitHub-Archiv; je Konto einmal
 * (danach steht der Grabstein da). `seit` je Id: ein Zeitpunkt, zu dem das Konto sicher noch bestand (seine letzte Stimme).
 */
export async function graeberAusVerlauf(gesucht: Map<string, number>): Promise<number> {
  if (!gesucht.size) return 0;
  const g = await import('@/lib/ablageGitDaten');
  if (!g.gitDatenAktiv()) return 0;
  const bekannt = new Set((await liesGraeber()).map((x) => x.id));
  const offen = [...gesucht].filter(([id]) => !bekannt.has(id)).slice(0, 10);
  if (!offen.length) return 0;
  const frueh = Math.min(...offen.map(([, t]) => t));
  // Aelteste zuerst; einer vor dem fruehesten Zeitpunkt, damit es fuer jede Id einen Stand gibt, in dem sie sicher noch steht.
  const staende = await g.dateiVerlauf('konten.json', frueh - 6 * 3600_000);
  const cache = new Map<string, Konto[] | null>();
  const stand = async (i: number) => {
    const sha = staende[i].sha;
    if (!cache.has(sha)) {
      const roh = await g.liesBeiCommit('konten.json', sha);
      let l: Konto[] | null = null;
      try { l = roh ? JSON.parse(roh.toString('utf8')) as Konto[] : null; } catch { l = null; }
      cache.set(sha, l);
    }
    return cache.get(sha) ?? null;
  };
  const neu: Grab[] = [];
  for (const [id, t] of offen) {
    // Der letzte Stand bis t (das Konto stand da), dann binaer der erste spaetere ohne die Id - verschwundene Ids kommen nie zurueck.
    let lo = -1;
    for (let i = 0; i < staende.length && staende[i].zeit <= t; i += 1) lo = i;
    if (lo < 0) continue;
    const vorher = (await stand(lo))?.find((k) => k.id === id);
    if (!vorher) continue;
    let a = lo; let b = staende.length; // a: Id da; b: Id weg (oder Ende)
    while (b - a > 1) {
      const mitte = (a + b) >> 1;
      const l = await stand(mitte);
      if (l && l.some((k) => k.id === id)) a = mitte; else b = mitte;
    }
    if (b >= staende.length) continue; // laut Verlauf noch da - dann ist es kein verschwundenes Konto
    const zuletzt = (await stand(a))?.find((k) => k.id === id) ?? vorher;
    const danach = (await stand(b)) ?? [];
    const m = merkmaleVon(zuletzt);
    const davor = new Set((await stand(a) ?? []).map((k) => k.id));
    const ersetzt = danach.some((k) => !davor.has(k.id) && merkmaleVon(k).some((x) => m.includes(x)));
    const kennung = kennungVonKonto(zuletzt);
    neu.push({ id, seit: staende[b].zeit, art: 'verlauf', merkmale: m, ...(kennung.startsWith('e:') ? { kennung } : {}), ...(ersetzt ? { ersetzt: true } : {}) });
  }
  await legeGrab(...neu);
  return neu.length;
}

/**
 * Alle Konten fuer die Verwaltung.
 *
 * Bewusst ohne E-Mail und ohne alles, was zum Anmelden taugt: der Admin
 * soll Rechte vergeben koennen, nicht in fremden Postfaechern lesen. Was
 * bleibt, ist genau das, was zum Wiedererkennen noetig ist - Name, Id und
 * was das Konto darf.
 */
/**
 * Die Angaben, die die Waehlerliste der Awards braucht (app/api/awards/waehler, nur Admin): wie das Konto bestaetigt ist, Epic- und Discord-Name,
 * Anlagedatum - und die Anschluesse, die dort nur zum Gruppieren dienen und nie ausgegeben werden.
 */
export async function kontenFuerAwards() {
  return (await liesZumNachsehen()).map((k) => ({
    id: k.id,
    name: k.name,
    angelegt: k.angelegt ?? null,
    bestaetigt: !!k.bestaetigt,
    dienste: Object.keys(k.dienste ?? {}).filter((d) => (k.dienste as Record<string, string | undefined>)[d]),
    discordName: k.dienstNamen?.discord ?? null,
    twitchName: k.dienstNamen?.twitch ?? null,
    epicId: k.epicId ? k.epicId.replace(/-/g, '').toLowerCase() : null,
    epicName: k.epicName ?? null,
    epicVerifiziert: !!k.epicVerifiziert,
    rolle: k.rolle ?? null,
    gesperrt: !!k.gesperrt,
    anschluesse: (k.ips ?? []).slice(0, 5),
  }));
}

export async function alleKonten() {
  return (await lies()).map((k) => ({
    id: k.id,
    name: k.name,
    rolle: k.rolle ?? null,
    org: k.org ?? null,
    creator: k.creator ?? null,
    rechte: k.rechte ?? [],
    // Fuer die Profirolle: ohne sie kann sich niemand auf einer Karte
    // eintragen, deshalb steht sie in der Verwaltung.
    epicId: k.epicId ?? null,
    spielerVerlauf: k.spielerVerlauf ?? [],
    bannerVorlagen: k.bannerVorlagen ?? [],
    vip: istVip(k),
    vipBis: k.vipBis ?? null,
    // Wann VIP vergeben wurde - fuer die Nutzungszahlen im Dashboard. Die
    // Kontoverwaltung selbst braucht die Liste nicht und zeigt sie nicht an.
    vipVergaben: k.vipVergaben ?? [],
    gesperrt: k.gesperrt ?? null,
    ips: (k.ips ?? []).slice(0, 3),
    dienste: Object.keys(k.dienste ?? {}),
    bestaetigt: k.bestaetigt,
    angelegt: k.angelegt,
    zuletzt: k.zuletzt ?? null,
  }));
}

/**
 * Rolle und VIP setzen.
 *
 * Beides zusammen, weil der Admin es in einem Zug entscheidet. Ein
 * ungueltiges Datum wird abgelehnt, statt still zu einem Konto ohne VIP zu
 * fuehren.
 */
export async function setzeRechte(
  id: string,
  rolle: 'admin' | 'manager' | 'pro' | null,
  vipTage: number | null,
  bereiche?: string[],
): Promise<Konto | null> {
  return aendereKonten((liste) => {
    const i = liste.findIndex((k) => k.id === id);
    if (i < 0) return { liste: null, ergebnis: null };

    if (rolle) liste[i].rolle = rolle;
    else delete liste[i].rolle;

    /*
     * Die Bereiche gelten nur fuer Manager. Faellt die Rolle weg oder wird
     * jemand Admin, verschwinden sie - ein Admin darf ohnehin alles, und eine
     * Liste, die niemand mehr liest, ist nur eine Falle fuer spaeter.
     *
     * Die VIP-Bereiche dagegen gelten fuer jeden ausser dem Admin - auch fuer
     * einen VIP ohne Rolle, fuer den sie gemacht sind (lib/rechte).
     */
    const neu = rechteBereinigen(rolle,
      Array.isArray(bereiche) ? bereiche : (liste[i].rechte ?? []));
    if (neu.length) liste[i].rechte = neu;
    else delete liste[i].rechte;

    /*
     * Den Zeitpunkt festhalten, aber nur bei einer echten Vergabe.
     *
     * Wer VIP wegnimmt, vergibt keines; und wer den Bereich eines Managers
     * anhakt, ohne am VIP zu ruehren, ebenso wenig. Sonst stuende im Diagramm
     * jede Speicherung als neue Vergabe.
     */
    const warVip = istVip(liste[i]);

    if (vipTage === null) delete liste[i].vipBis;
    else if (vipTage === 0) liste[i].vipBis = 0;                 // ohne Ende
    else liste[i].vipBis = Date.now() + vipTage * 86_400_000;

    if (!warVip && istVip(liste[i])) {
      // Gekappt, damit ein einzelnes Konto die Datei nicht vollschreibt.
      liste[i].vipVergaben = [...(liste[i].vipVergaben ?? []), Date.now()].slice(-50);
    }

    return { liste, ergebnis: liste[i] };
  });
}

/** Die VIP-Nachricht als gesehen abhaken. */
export async function vipBestaetigen(id: string): Promise<void> {
  await mitKonto(id, (k) => { k.vipGesehen = k.vipBis ?? 0; return true; });
}

/** Sperren oder freigeben. */
export async function setzeSperre(
  id: string, gesperrt: boolean, grund = '',
): Promise<Konto | null> {
  const seit = Date.now();
  return mitKonto(id, (k) => {
    if (gesperrt) k.gesperrt = { seit, grund: grund.slice(0, 200) };
    else delete k.gesperrt;
    return true;
  });
}

/**
 * Eine Adresse von Hand als bestaetigt setzen.
 *
 * Eigentlich bestaetigt sich eine Adresse selbst, indem der Nutzer auf einen
 * Link in einer Mail klickt. Nur gibt es keinen Versanddienst - das Werkzeug
 * verschickt nichts, und niemand bekommt so eine Mail. Das Konto laesst sich
 * trotzdem benutzen, aber es stand auf Dauer "nicht bestaetigt" daneben, und
 * der Betreiber hatte keine Moeglichkeit, das aufzuloesen.
 *
 * Deshalb darf der Admin es setzen. Er sieht die Adresse, er kennt seine
 * Leute - das ist eine ehrlichere Bestaetigung als ein Klick auf einen Link,
 * den ohnehin jeder anklickt, der die Mail bekommt.
 */
export async function setzeBestaetigt(
  id: string, bestaetigt: boolean,
): Promise<Konto | null> {
  return mitKonto(id, (k) => { k.bestaetigt = bestaetigt; return true; });
}

/**
 * Ist dieser Anschluss gesperrt?
 *
 * Wahr, sobald er zu einem gesperrten Konto gehoert - siehe die Anmerkung
 * am Feld: das ist ein Zusatz, keine verlaessliche Mauer.
 */
export async function ipGesperrt(ip: string): Promise<boolean> {
  if (!ip) return false;
  return (await liesZumNachsehen()).some((k) => k.gesperrt && (k.ips ?? []).includes(ip));
}

/**
 * Wie viele Konten dieser Anschluss in der letzten Stunde angelegt hat.
 *
 * Gegen das Anlegen am laufenden Band: in der Kontenliste standen
 * reihenweise Namen wie "bFfUCCaXNzmgOPGthhKKiLuZ", alle unbestaetigt,
 * alle paar Stunden eines - das legt kein Mensch an. Drei je Anschluss und
 * Stunde reichen jedem, der es ehrlich meint.
 */
export async function kontenVonAnschlussLetzteStunde(ip: string): Promise<number> {
  if (!ip) return 0;
  const seit = Date.now() - 60 * 60_000;
  return (await lies()).filter((k) => (k.ips ?? []).includes(ip)
    && k.angelegt && Date.parse(k.angelegt) >= seit).length;
}

/**
 * Unbestaetigte Konten, die aelter als sieben Tage sind, entfernen.
 *
 * Wer seine Adresse in einer Woche nicht bestaetigt, war es meistens nie -
 * die Kontenliste soll nicht mit Zufallsnamen vollaufen. Konten mit
 * verknuepftem Anmeldedienst, mit VIP oder mit einer Rolle bleiben in
 * jedem Fall stehen; die sind bestaetigt oder vom Betreiber gewollt.
 *
 * @returns Wie viele entfernt wurden.
 */
export async function raeumeUnbestaetigte(tage = 7): Promise<number> {
  const grenze = Date.now() - tage * 24 * 60 * 60_000;
  const bleibtFrage = (k: Konto) => k.bestaetigt
    || Boolean(k.dienste && Object.keys(k.dienste).length)
    || k.vipBis !== undefined
    || Boolean(k.rolle)
    // Wer sich seit dem Anlegen noch einmal angemeldet hat, ist ein Mensch,
    // der die Mail bloss nicht angeklickt hat - der bleibt.
    || Boolean(k.zuletzt)
    || !k.angelegt || Date.parse(k.angelegt) >= grenze;
  // Erst am zwischengespeicherten Stand nachsehen - meistens ist nichts zu tun, und dann geht keine Anfrage hinaus.
  if ((await liesZumNachsehen()).every(bleibtFrage)) return 0;
  return aendereKonten((liste) => {
    const bleibt = liste.filter(bleibtFrage);
    const weg = liste.length - bleibt.length;
    return { liste: weg > 0 ? bleibt : null, ergebnis: weg };
  });
}

/** Den Anschluss mitschreiben - hoechstens fuenf, das Neueste zuerst. */
export async function merkeIp(id: string, ip: string) {
  if (!ip) return;
  await mitKonto(id, (k) => {
    if ((k.ips ?? [])[0] === ip) return false;
    k.ips = [ip, ...(k.ips ?? []).filter((x) => x !== ip)].slice(0, 5);
    return true;
  });
}

export async function merkeAnmeldung(id: string) {
  await aendern(id, { zuletzt: new Date().toISOString() });
}

/** Was von einem Konto nach aussen darf - niemals der Hash. */
/** Ist dieses Konto gerade VIP? */
export function istVip(k: Konto): boolean {
  if (k.vipBis === undefined) return false;
  // Null heisst "ohne Ende" - sonst zaehlt das Datum.
  return k.vipBis === 0 || k.vipBis > Date.now();
}

export function oeffentlich(k: Konto) {
  return {
    id: k.id, email: k.email, name: k.name,
    rolle: k.rolle ?? null,
    org: k.org ?? null,
    creator: k.creator ?? null,
    rechte: wirksameRechte(k.rolle, k.rechte, istVip(k)),
    vip: istVip(k),
    vipBis: k.vipBis ?? null,
    /*
     * Ist das VIP neu fuer diesen Nutzer? Wahr, solange er es noch nicht
     * bestaetigt hat - die Oberflaeche zeigt daraufhin einmal die Nachricht.
     */
    vipNeu: istVip(k) && k.vipGesehen !== (k.vipBis ?? 0),
    gesperrt: Boolean(k.gesperrt),
    bestaetigt: k.bestaetigt,
    dienste: Object.keys(k.dienste ?? {}),
    // Nur ob eines gesetzt ist, nie der Wert. Die Oberflaeche muss wissen,
    // ob sie nach dem bisherigen Passwort fragen soll.
    hatPasswort: Boolean(k.passwort),
    epicId: k.epicId ?? null,
    epicVerifiziert: Boolean(k.epicVerifiziert),
    epicName: k.epicName ?? null,
    neueEmail: k.neueEmail && k.neueEmail.bis > Date.now() ? k.neueEmail.email : null,
    spielerVerlauf: k.spielerVerlauf ?? [],
    bannerVorlagen: k.bannerVorlagen ?? [],
    socials: k.socials ?? {},
    bild: k.bild ?? null,
    angelegt: k.angelegt,
  };
}


/* ------------------------------------------------ Bestaetigen und Zuruecksetzen */

/**
 * Eine Adresse ueber den Schluessel aus der Mail bestaetigen.
 *
 * Der Schluessel verfaellt dabei: er hat genau eine Aufgabe, und ein
 * gebrauchter Schluessel, der weiter gilt, ist einer zu viel.
 */
export async function bestaetigeMitSchluessel(schluessel: string): Promise<Konto | null> {
  const k = schluessel.trim();
  if (!k) return null;
  return aendereKonten<Konto | null>((liste) => {
    // Ein Wechsel der Adresse: der Schluessel ging an die NEUE Adresse - mit ihm gilt sie.
    const wechsel = liste.find((x) => x.neueEmail?.schluessel === k && x.neueEmail.bis > Date.now());
    if (wechsel?.neueEmail) {
      const neu = wechsel.neueEmail.email.trim().toLowerCase();
      if (liste.some((x) => x.id !== wechsel.id && x.email === neu)) return { liste: null, ergebnis: null };
      wechsel.email = neu;
      wechsel.bestaetigt = true;
      delete wechsel.neueEmail;
      return { liste, ergebnis: wechsel };
    }
    const konto = liste.find((x) => x.bestaetigung === k);
    if (!konto) return { liste: null, ergebnis: null };
    konto.bestaetigt = true;
    delete konto.bestaetigung;
    return { liste, ergebnis: konto };
  });
}

/**
 * Den Wechsel der E-Mail-Adresse eroeffnen. Die Adresse aendert sich noch nicht: sie gilt erst, wenn der Schluessel aus der Mail, die an die NEUE Adresse geht,
 * eingeloest ist - sonst liesse sich ein Konto auf ein fremdes Postfach umstellen.
 */
export async function eroeffneEmailWechsel(id: string, email: string): Promise<{ schluessel: string } | { fehler: string }> {
  const neu = email.trim().toLowerCase();
  if (!emailTaugt(neu)) return { fehler: 'Diese Adresse sieht nicht richtig aus.' };
  const schluessel = crypto.randomBytes(24).toString('hex');
  return aendereKonten<{ schluessel: string } | { fehler: string }>((liste) => {
    const konto = liste.find((x) => x.id === id);
    if (!konto) return { liste: null, ergebnis: { fehler: 'Konto nicht gefunden.' } };
    if (konto.email === neu) return { liste: null, ergebnis: { fehler: 'Das ist schon deine Adresse.' } };
    if (liste.some((x) => x.id !== id && x.email === neu)) return { liste: null, ergebnis: { fehler: 'Zu dieser Adresse gibt es schon ein Konto.' } };
    konto.neueEmail = { email: neu, schluessel, bis: Date.now() + 24 * 3600_000 };
    return { liste, ergebnis: { schluessel } };
  });
}

/** Einen frischen Bestaetigungsschluessel - etwa, wenn die Mail nicht ankam. */
export async function neuerBestaetigungsschluessel(id: string): Promise<string | null> {
  const schluessel = crypto.randomBytes(24).toString('hex');
  return aendereKonten<string | null>((liste) => {
    const konto = liste.find((x) => x.id === id);
    if (!konto || konto.bestaetigt) return { liste: null, ergebnis: null };
    konto.bestaetigung = schluessel;
    return { liste, ergebnis: schluessel };
  });
}

/** Wie lange ein Weg zum Zuruecksetzen gilt. */
const RUECKSETZ_DAUER_MS = 60 * 60 * 1000;

/** Einen Weg zum Zuruecksetzen eroeffnen. */
export async function eroeffneRuecksetzung(id: string): Promise<string | null> {
  const schluessel = crypto.randomBytes(24).toString('hex');
  const bis = Date.now() + RUECKSETZ_DAUER_MS;
  const k = await mitKonto(id, (x) => { x.zuruecksetzung = { schluessel, bis }; return true; });
  return k ? schluessel : null;
}

/**
 * Das Passwort ueber einen Schluessel neu setzen.
 *
 * Wer den Schluessel aus der Mail hat, hat Zugriff auf das Postfach - damit
 * ist die Adresse nebenbei bestaetigt. Ein zweiter Weg dafuer waere
 * ueberfluessig.
 */
export async function setzePasswortMitSchluessel(
  schluessel: string, passwort: string,
): Promise<{ konto: Konto } | { fehler: string }> {
  const grund = passwortTaugt(passwort);
  if (grund) return { fehler: grund };

  const k = schluessel.trim();
  const neu = neuesPasswort(passwort);
  return aendereKonten<{ konto: Konto } | { fehler: string }>((liste) => {
    const konto = liste.find((x) => x.zuruecksetzung?.schluessel === k);
    if (!k || !konto || !konto.zuruecksetzung) {
      return { liste: null, ergebnis: { fehler: 'Dieser Link gilt nicht mehr. Fordere einen neuen an.' } };
    }
    if (konto.zuruecksetzung.bis < Date.now()) {
      delete konto.zuruecksetzung;
      return { liste, ergebnis: { fehler: 'Dieser Link ist abgelaufen. Fordere einen neuen an.' } };
    }
    konto.passwort = neu;
    konto.bestaetigt = true;
    delete konto.bestaetigung;
    delete konto.zuruecksetzung;
    return { liste, ergebnis: { konto } };
  });
}
