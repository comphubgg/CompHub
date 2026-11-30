/*
 * Lobby-Auftraege - reine Logik ohne Abhaengigkeiten, fuer den Lobby-Dienst (scripts/lobby-dienst.mjs) und die Seite (lib/lobbyDienst.ts, /cup).
 *
 * Ein Auftrag = ein Team (1-4 Spieler) soll mit dem Custom-Matchmaking-Schluessel in eine Party: ein Bot-Konto ist (oder wird) mit allen befreundet,
 * erstellt eine private Party, setzt den Schluessel (Party-Meta Default:CustomMatchKey_s), laedt alle ein, macht den Teamchef zum Partyleiter und
 * verlaesst die Party. Danach machen die Spieler "Bereit".
 *
 * Schritte (zustand):  wartet -> freund (Anfrage raus, Annahme offen) -> party (Party + Schluessel) -> eingeladen -> leiter -> fertig
 *                      oder fehler (grund) / abgebrochen.
 * Je Spieler: freund ('ja' | 'anfrage' | 'nein'), party ('eingeladen' | 'drin' | 'nicht').
 *
 * Der Schluessel verlaesst den Dienst NIE (oeffentlich() laesst ihn weg): weder die Seite noch Discord zeigt ihn Spielern.
 * scripts/test/lobbyAuftraege.test.mjs prueft das hier.
 */

export const HEX32 = /^[0-9a-f]{32}$/;
export const ZUSTAENDE = ['wartet', 'freund', 'party', 'eingeladen', 'leiter', 'fertig', 'fehler', 'abgebrochen'];
export const OFFEN = new Set(['wartet', 'freund', 'party', 'eingeladen', 'leiter']);
/** Epic: hoechstens 1000 Freunde je Konto (epicgames.com/help, "friends list has been capped") - der Bot schickt ab 990 keine Anfragen mehr. */
export const FREUNDE_GRENZE = 990;

const id32 = (x) => String(x ?? '').replace(/-/g, '').trim().toLowerCase();

/** Epic: Custom-Schluessel 4-16 Zeichen, gross/klein zaehlt. Hier zusaetzlich nur Buchstaben, Ziffern, - und _ (keine Steuerzeichen in der Meta). */
export function schluesselPruefen(roh) {
  const s = String(roh ?? '').trim();
  if (s.length < 4 || s.length > 16) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(s)) return null;
  return s;
}

/**
 * Einen Auftrag aus der Anfrage der Seite pruefen.
 *   { id, schluessel, mitglieder: [{ epicId, name }], leiter (epicId), titel? }
 * -> { ok: true, auftrag } | { ok: false, fehler }
 */
export function auftragPruefen(roh, jetzt = Date.now()) {
  const id = String(roh?.id ?? '').trim();
  if (!/^[A-Za-z0-9:_+.-]{1,120}$/.test(id)) return { ok: false, fehler: 'id fehlt oder ungueltig' };
  const schluessel = schluesselPruefen(roh?.schluessel);
  if (!schluessel) return { ok: false, fehler: 'Schluessel: 4-16 Zeichen, Buchstaben/Ziffern/-/_' };
  const mitglieder = [];
  for (const m of Array.isArray(roh?.mitglieder) ? roh.mitglieder : []) {
    const epicId = id32(m?.epicId);
    if (!HEX32.test(epicId)) return { ok: false, fehler: `Epic-Id ungueltig: ${String(m?.epicId ?? '').slice(0, 40)}` };
    if (mitglieder.some((x) => x.epicId === epicId)) continue;
    mitglieder.push({ epicId, name: String(m?.name ?? '').slice(0, 40), freund: null, party: null });
  }
  if (!mitglieder.length) return { ok: false, fehler: 'keine Mitglieder' };
  if (mitglieder.length > 4) return { ok: false, fehler: 'hoechstens 4 Mitglieder (Squad)' };
  const leiterRoh = id32(roh?.leiter);
  const leiter = mitglieder.some((m) => m.epicId === leiterRoh) ? leiterRoh : mitglieder[0].epicId;
  return {
    ok: true,
    auftrag: {
      id, schluessel, mitglieder, leiter, titel: String(roh?.titel ?? '').slice(0, 80),
      zustand: 'wartet', grund: null, bot: null, versuche: 0, erstellt: jetzt, geaendert: jetzt, schritte: [{ t: jetzt, z: 'wartet' }],
    },
  };
}

/** Den Zustand eines Auftrags setzen (mit Schritt-Protokoll, hoechstens 30 Eintraege). */
export function setzeZustand(a, zustand, grund = null, jetzt = Date.now()) {
  a.zustand = zustand;
  a.grund = grund;
  a.geaendert = jetzt;
  a.schritte = [...(a.schritte ?? []), { t: jetzt, z: zustand, ...(grund ? { g: String(grund).slice(0, 200) } : {}) }].slice(-30);
  return a;
}

/**
 * Welcher Bot nimmt den Auftrag? Nur bereite, freie Bots. Vorrang: wer schon mit den meisten Mitgliedern befreundet ist (spart Anfragen und
 * Wartezeit), dann wer die wenigsten Freunde hat (Platz unter der 1000er-Grenze), dann die kleinste Nummer.
 *   bots: [{ nr, zustand: 'bereit'|..., frei: boolean, freunde: Set<epicId> | string[], freundeZahl }]
 * -> nr oder null
 */
export function botWaehlen(bots, auftrag) {
  const ids = auftrag.mitglieder.map((m) => m.epicId);
  const kandidaten = bots
    .filter((b) => b.zustand === 'bereit' && b.frei)
    .map((b) => {
      const f = b.freunde instanceof Set ? b.freunde : new Set(b.freunde ?? []);
      const schon = ids.filter((x) => f.has(x)).length;
      const fehlen = ids.length - schon;
      const zahl = b.freundeZahl ?? f.size;
      return { nr: b.nr, schon, voll: zahl + fehlen > FREUNDE_GRENZE && fehlen > 0, zahl };
    })
    .filter((k) => !k.voll)
    .sort((a, b) => b.schon - a.schon || a.zahl - b.zahl || a.nr - b.nr);
  return kandidaten[0]?.nr ?? null;
}

/** Epic-Fehler, die das Bot-Konto selbst betreffen (gesperrt, Zugang ungueltig) - dann geht der Auftrag an einen anderen Bot. */
export function botKaputt(text) {
  return /account_not_active|account\.disabled|banned|corrective_action|invalid_account_credentials|device_auth|oauth\.invalid_grant|account_locked/i.test(String(text ?? ''));
}

/** Voruebergehende Fehler (Netz, 5xx, Drosselung, veraltete Revision) - derselbe Auftrag wird bis zu zweimal neu versucht. */
export function voruebergehend(text) {
  return /HTTP 5\d\d|ECONN|ETIMEDOUT|timeout|aborted|socket|network|throttled|HTTP 429|stale_revision|fetch failed/i.test(String(text ?? ''));
}

/** Was nach aussen geht (Seite, Admin): alles ausser dem Schluessel. */
export function oeffentlich(a) {
  if (!a) return null;
  const { schluessel, ...rest } = a;
  return { ...rest, mitSchluessel: Boolean(schluessel), mitglieder: a.mitglieder.map((m) => ({ ...m })) };
}

/** Kurztext (englisch) fuer Admin und Spieler. */
export function zustandText(a) {
  if (!a) return 'No lobby request yet.';
  const n = a.mitglieder.length;
  const freunde = a.mitglieder.filter((m) => m.freund === 'ja').length;
  const drin = a.mitglieder.filter((m) => m.party === 'drin').length;
  switch (a.zustand) {
    case 'wartet': return 'Waiting for a free CompHub bot...';
    case 'freund': return `Friend request sent by the CompHub bot - accept it in Fortnite (${freunde}/${n} accepted).`;
    case 'party': return 'The bot is creating your party and setting the key...';
    case 'eingeladen': return `Party invite sent - accept it in Fortnite (${drin}/${n} in the party).`;
    case 'leiter': return 'Handing party leader to your team...';
    case 'fertig': return drin < n ? `Done - ${drin}/${n} joined. Your leader can invite the rest; then ready up.` : 'Done - you are in the party with the key. Ready up!';
    case 'abgebrochen': return 'Cancelled by an admin.';
    default: return `Failed: ${a.grund ?? 'unknown error'}`;
  }
}

/** Fuer den Spieler: sein Eintrag im Auftrag (freund/party) und der Text. */
export function spielerSicht(a, epicId) {
  if (!a) return null;
  const m = a.mitglieder.find((x) => x.epicId === id32(epicId)) ?? null;
  return { zustand: a.zustand, text: zustandText(a), bot: a.botName ?? null, freund: m?.freund ?? null, party: m?.party ?? null, leiter: (a.neuerLeiter ?? a.leiter) === id32(epicId), geaendert: a.geaendert };
}

/** Alte Auftraege weg: fertige/fehlgeschlagene nach 2 Tagen, hoechstens 500. */
export function aufraeumen(auftraege, jetzt = Date.now()) {
  const liste = Object.values(auftraege).sort((a, b) => b.geaendert - a.geaendert);
  const raus = {};
  for (const a of liste.slice(0, 500)) if (OFFEN.has(a.zustand) || jetzt - a.geaendert < 2 * 86_400_000) raus[a.id] = a;
  return raus;
}
