// Welche Bereiche es gibt und wer sie darf.
//
// Ein Admin darf alles. Ein Manager darf genau das, was ihm der Admin
// angehakt hat - deshalb steht hier eine Liste und keine feste Abstufung:
// jemand kann Karten und Beiträge pflegen, aber nichts mit Replays zu tun
// haben.
//
// Die Kontoverwaltung fehlt in dieser Liste mit Absicht. Wer Rechte
// vergeben darf, kann sich selbst zum Admin machen; das bleibt beim
// Betreiber.

export const BEREICHE = [
  { schluessel: 'karten', pfad: '/maps', titel: 'Karten',
    was: 'Turnierkarten bauen und Landepunkte setzen' },
  { schluessel: 'tweets', pfad: '/admin/tweets', titel: 'Beiträge',
    was: 'Statistik-Posts erstellen' },
  { schluessel: 'prognosen', pfad: '/admin/predictions', titel: 'Prognosen',
    was: 'Vorhersagen zeichnen' },
  { schluessel: 'replays', pfad: '/admin/replays', titel: 'Replays',
    was: 'Turnier-Replays nachsehen und auswerten' },
  { schluessel: 'spieler', pfad: '/admin/players', titel: 'Player Center',
    was: 'Flaggen, Namen und @-Konten pflegen' },
  { schluessel: 'assets', pfad: '/admin/assets', titel: 'Bildvorrat',
    was: 'Logos und Grafiken ablegen' },
  { schluessel: 'kontakt', pfad: '/admin/contact', titel: 'Kontakt',
    was: 'Meldungen aus dem Kontaktformular lesen' },
] as const;

export type Bereich = typeof BEREICHE[number]['schluessel'];

/*
 * Zusaetzliche Bereiche, die ein VIP bekommen kann - nicht nur ein Manager.
 *
 * Anlass: die FNCS Global Championship 2026. Der Betreiber wollte einem
 * Streamer die dafuer gebauten Overlays geben, ohne ihn zum Manager zu
 * machen: "dann kann ich sozusagen einstellen, welche Streamer von was
 * Zugriff haben ... er sieht das fuer sich selber nur im Dashboard." Der
 * Schluessel steht wie ein Recht in der Liste des Zugangs; wer ihn hat,
 * sieht im Dashboard den VIP-Block.
 */
export const VIP_BEREICHE = [
  {
    schluessel: 'globals',
    titel: 'Overlays (Globals 2026)',
    was: 'Leaderboard, Spieler-Banner und freies Overlay im Aussehen der Global Championship',
  },
  /*
   * Die VIP-Werkzeuge (29.10.2026) - standardmaessig aus. Der Betreiber: "standard ist nur OVERLAY an, wenn ich manuell als Admin sage mach an, dann haben
   * die Access auf den Rest". Overlays und Globals hat jeder VIP ohne Haken.
   */
  { schluessel: 'propov', titel: 'Pro-POVs', was: 'Pros per Link anmelden, ihr POV ansehen, Live-Meldungen auf dem eigenen Discord' },
  { schluessel: 'matchfinder', titel: 'Match-ID-Finder', was: 'Favoriten speichern und die laufende Match-ID zum Zuschauen sehen' },
  { schluessel: 'twitchstatistik', titel: 'Twitch-Statistik', was: 'Spitze mit und ohne Raid, Follower, Chatter je Tag, Woche, Monat, Jahr' },
  { schluessel: 'twitchbot', titel: 'Twitch-Bot', was: 'Befehle und Regeln für den eigenen Chat' },
  // Ein Game aus den Matches eines Cups in 2D/3D mit Zonen und Kill-Feed (app/match) - auch wenn die Replay-Section gesperrt ist.
  { schluessel: 'replays', titel: 'Replays', was: 'Jedes Game eines Cups in 2D und 3D: Zonen, Kill-Feed, Teams - direkt aus den Matches des Cups' },
] as const;

export type VipBereich = typeof VIP_BEREICHE[number]['schluessel'];

/** Hat dieser Zugang einen der zusaetzlichen VIP-Bereiche? */
export function darfVip(
  rolle: 'admin' | 'manager' | 'pro' | null | undefined,
  rechte: string[] | undefined,
  bereich: VipBereich,
): boolean {
  if (rolle === 'admin') return true;
  return (rechte ?? []).includes(bereich);
}

export const ALLE_BEREICHE: Bereich[] = BEREICHE.map((b) => b.schluessel);

/*
 * Private VIP areas (11/2026): ticked like the others, but only their key is
 * here - this module ends up in the JavaScript every visitor downloads, and a
 * private partner demo must not be named there. The title for the tick lives
 * in the admin accounts page only. "finest": the Finest Creative demo
 * (lib/finestZugang) - operator and admins have it without a tick.
 */
export const PRIVATE_VIP_SCHLUESSEL = ['finest'] as const;

const VIP_SCHLUESSEL: string[] = [...VIP_BEREICHE.map((b) => b.schluessel), ...PRIVATE_VIP_SCHLUESSEL];

/*
 * V2 (die neue Fassung unter /v2, lib/v2Zugang): ein Haken fuer jedes Konto, nicht nur fuer VIPs - darum nicht in VIP_SCHLUESSEL
 * (wirksameRechte wuerde ihn sonst einem Konto ohne VIP wieder nehmen). Der Admin hat V2 immer.
 */
export const V2_RECHT = 'v2';

/**
 * Was von den angehakten Bereichen gespeichert wird.
 *
 * Die Verwaltungsbereiche gelten nur fuer einen Manager, die VIP-Bereiche
 * fuer jeden ausser dem Admin - der hat ohnehin alles. Frueher wurde hier
 * alles verworfen, was kein Verwaltungsbereich war, und bei einem VIP ohne
 * Rolle gleich die ganze Liste: der Haken bei "Overlays (Globals 2026)"
 * sprang nach dem Speichern wieder heraus. Der Betreiber: "es macht einfach
 * keinen Haken, wenn ich drauf druecke, und gibt Access. Es geht irgendwie
 * nicht."
 */
export function rechteBereinigen(
  rolle: 'admin' | 'manager' | 'pro' | null | undefined,
  bereiche: unknown[],
): string[] {
  if (rolle === 'admin') return [];
  // "overlays" traegt ein geteilter Manager-Zugang fuer die Overlays eines
  // Streamers (lib/discord) - er bleibt, wie er angelegt wurde.
  const erlaubt = rolle === 'manager'
    ? [...(ALLE_BEREICHE as string[]), ...VIP_SCHLUESSEL, V2_RECHT, 'overlays']
    : [...VIP_SCHLUESSEL, V2_RECHT];
  return [...new Set(bereiche.map((x) => String(x)).filter((x) => erlaubt.includes(x)))]
    .slice(0, 20);
}

/**
 * Die Rechte, die gerade zaehlen.
 *
 * Ein VIP-Bereich haengt am VIP: laeuft die Frist ab und hat das Konto
 * keine Rolle, bleibt der Haken zwar gespeichert, oeffnet aber nichts mehr.
 */
export function wirksameRechte(
  rolle: 'admin' | 'manager' | 'pro' | null | undefined,
  rechte: string[] | undefined,
  vip: boolean,
): string[] {
  const liste = rechte ?? [];
  if (rolle || vip) return liste;
  return liste.filter((x) => !VIP_SCHLUESSEL.includes(x));
}

/**
 * Darf dieses Konto in diesen Bereich?
 *
 * Der Admin darf alles, ohne dass ihm jemand etwas anhaken muss. Ein
 * Manager darf, was in seiner Liste steht. Alle anderen duerfen nichts.
 */
export function darf(
  rolle: 'admin' | 'manager' | 'pro' | null | undefined,
  rechte: string[] | undefined,
  bereich: Bereich,
): boolean {
  if (rolle === 'admin') return true;
  if (rolle === 'manager') return (rechte ?? []).includes(bereich);
  // Ein Profi verwaltet nichts - er traegt sich nur selbst ein.
  return false;
}

/** Zu welchem Bereich gehoert dieser Pfad? */
export function bereichVonPfad(pfad: string): Bereich | null {
  const treffer = BEREICHE.find((b) => pfad === b.pfad || pfad.startsWith(`${b.pfad}/`));
  return treffer ? treffer.schluessel : null;
}
