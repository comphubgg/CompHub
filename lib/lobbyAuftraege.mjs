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
 * Welcher Bot nimmt den Auftrag? Nur bereite Bots. Vorrang: wer schon mit den meisten Mitgliedern befreundet ist (spart Anfragen und Wartezeit),
 * dann wer ihnen vorab zugeteilt ist (Vorab-Freundschaft, Anfrage laeuft schon), dann wer die wenigsten Freunde hat (Platz unter der 1000er-Grenze),
 * dann die kleinste Nummer.
 * Ist "der eigene" Bot des Teams (befreundet oder zugeteilt) gerade mit einem anderen Team beschaeftigt, wartet der Auftrag bis zu warteMs auf ihn
 * (ein Team dauert mit Freundschaft ~10 s) statt einen fremden Bot zu nehmen, der erst eine neue Freundschaftsanfrage schicken muesste.
 *   bots: [{ nr, zustand: 'bereit'|..., frei: boolean, freunde: Set<epicId> | string[], freundeZahl, zugeteilt?: Set<epicId> | string[] }]
 * -> nr oder null (kein passender Bot frei - spaeter wieder fragen)
 */
export function botWaehlen(bots, auftrag, { jetzt = Date.now(), warteMs = 60_000 } = {}) {
  const ids = auftrag.mitglieder.map((m) => m.epicId);
  const alsSet = (x) => (x instanceof Set ? x : new Set(x ?? []));
  const kandidaten = bots
    .filter((b) => b.zustand === 'bereit')
    .map((b) => {
      const f = alsSet(b.freunde);
      const z = alsSet(b.zugeteilt);
      const schon = ids.filter((x) => f.has(x)).length;
      const vor = ids.filter((x) => !f.has(x) && z.has(x)).length;
      const fehlen = ids.length - schon;
      const zahl = b.freundeZahl ?? f.size;
      return { nr: b.nr, frei: Boolean(b.frei), schon, vor, voll: zahl + fehlen > FREUNDE_GRENZE && fehlen > 0, zahl };
    })
    .filter((k) => !k.voll)
    .sort((a, b) => b.schon - a.schon || b.vor - a.vor || a.zahl - b.zahl || a.nr - b.nr);
  const frei = kandidaten.find((k) => k.frei) ?? null;
  const bester = kandidaten[0] ?? null;
  const wert = (k) => (k ? k.schon * 2 + k.vor : 0);
  if (bester && !bester.frei && wert(bester) > wert(frei) && jetzt - (auftrag.erstellt ?? jetzt) < warteMs) return null;
  return frei?.nr ?? null;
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

/* ------------------------------------------------------------------ Vorab-Freundschaften */
/*
 * Sobald ein Spieler fuer den Cup ausgewaehlt ist (oder seine Anmeldung zu einer Creator-Session angenommen), bekommt er EINEN festen Bot und von
 * dem eine Freundschaftsanfrage - lange vor dem Spieltag. Ein Team (gruppe) bekommt denselben Bot: der Bot muss mit jedem befreundet sein, den er in
 * die Party einlaedt. Die Teams verteilen sich reihum auf die Bots (wer die wenigsten hat, bekommt das naechste). Am Spieltag nimmt der Dispatch
 * zuerst diesen Bot (botWaehlen): keine Anfrage mehr, nur Party + Schluessel + Einladung.
 *
 * Eintrag je Epic-Id:
 *   { epicId, name, gruppe, quelle, bot (nr | null), botKonto (accountId des Bots bei der Zuteilung), botName,
 *     zustand: 'wartet' (Anfrage noch nicht raus) | 'anfrage' (raus, Annahme offen) | 'ja' (befreundet) | 'nein' (geht nicht, grund) | 'voll' (alle Bots voll),
 *     grund, versuche, naechster (frueheste Zeit fuer den naechsten Versuch), erstellt, geaendert }
 */
export const VORFREUND_ZUSTAENDE = ['wartet', 'anfrage', 'ja', 'nein', 'voll'];
/** Wartezeit nach einem voruebergehenden Fehler (Drosselung, Netz): 1 min, 5 min, 20 min, 1 h, 3 h - danach 'nein'. */
export const VORFREUND_BACKOFF = [60_000, 300_000, 1_200_000, 3_600_000, 10_800_000];

/** Einen gemeldeten Spieler pruefen: { epicId, name?, gruppe?, quelle? } -> Eintrag oder null. */
export function vorfreundPruefen(roh, jetzt = Date.now()) {
  const epicId = id32(roh?.epicId);
  if (!HEX32.test(epicId)) return null;
  const gruppe = String(roh?.gruppe ?? '').trim().slice(0, 120) || epicId;
  if (!/^[A-Za-z0-9:_+.-]+$/.test(gruppe)) return null;
  return {
    epicId, name: String(roh?.name ?? '').slice(0, 40), gruppe, quelle: String(roh?.quelle ?? '').slice(0, 60),
    bot: null, botKonto: null, botName: null, zustand: 'wartet', grund: null, versuche: 0, naechster: 0, erstellt: jetzt, geaendert: jetzt,
  };
}

/** Neue Meldungen in die Liste (vorhandene behalten Bot und Stand; Name/Gruppe/Quelle werden aufgefrischt). -> { neu, schon } */
export function vorfreundeAufnehmen(liste, meldungen, jetzt = Date.now()) {
  let neu = 0; let schon = 0;
  for (const roh of meldungen ?? []) {
    const e = vorfreundPruefen(roh, jetzt);
    if (!e) continue;
    const alt = liste[e.epicId];
    if (alt) {
      schon += 1;
      if (e.name) alt.name = e.name;
      if (alt.gruppe !== e.gruppe) { alt.gruppe = e.gruppe; }
      alt.quelle = e.quelle || alt.quelle;
      continue;
    }
    liste[e.epicId] = e;
    neu += 1;
  }
  return { neu, schon };
}

/**
 * Bots zuteilen (reihum, je Gruppe ein Bot) - fuer alle Eintraege ohne Bot, mit einem gesperrten/entfernten Bot oder einem Bot, dessen Konto
 * inzwischen ein anderes ist (LOBBY_BOT_N ersetzt). Gesperrte Bots bekommen niemanden. Platz: Freunde + offene Zuteilungen bleiben <= FREUNDE_GRENZE.
 *   bots: [{ nr, konto, zustand, freundeZahl }]
 * Aendert die Liste, -> Zahl der (neu) zugeteilten Eintraege.
 */
export function vorfreundeZuteilen(liste, bots, jetzt = Date.now()) {
  const nutzbar = new Map(bots.filter((b) => b.zustand !== 'gesperrt').map((b) => [b.nr, b]));
  const gueltig = (e) => e.bot !== null && nutzbar.has(e.bot) && (!e.botKonto || !nutzbar.get(e.bot).konto || nutzbar.get(e.bot).konto === e.botKonto);
  const eintraege = Object.values(liste).sort((a, b) => a.erstellt - b.erstellt || (a.epicId < b.epicId ? -1 : 1));
  const last = new Map([...nutzbar.keys()].map((nr) => [nr, { teams: new Set(), offen: 0 }]));
  const gruppeBot = new Map();
  for (const e of eintraege) {
    if (!gueltig(e)) continue;
    if (!gruppeBot.has(e.gruppe)) gruppeBot.set(e.gruppe, e.bot);
    const l = last.get(e.bot);
    l.teams.add(e.gruppe);
    if (e.zustand !== 'ja') l.offen += 1;
  }
  const platz = (nr, n = 1) => (nutzbar.get(nr).freundeZahl ?? 0) + last.get(nr).offen + n <= FREUNDE_GRENZE;
  let zahl = 0;
  for (const e of eintraege) {
    if (gueltig(e)) continue;
    if (!nutzbar.size) { if (e.bot !== null) { e.bot = null; e.botKonto = null; } continue; }
    // Schon ein Mitspieler zugeteilt? Dann derselbe Bot (wenn er Platz hat).
    const mit = gruppeBot.get(e.gruppe);
    let nr = mit !== undefined && nutzbar.has(mit) && platz(mit) ? mit : null;
    if (nr === null) {
      const frei = [...last.entries()].filter(([n]) => platz(n)).sort(([na, a], [nb, b]) => a.teams.size - b.teams.size || a.offen - b.offen || na - nb);
      nr = frei[0]?.[0] ?? null;
    }
    if (nr === null) {
      if (e.zustand !== 'voll') { e.zustand = 'voll'; e.grund = 'all CompHub bots are full'; e.geaendert = jetzt; }
      e.bot = null; e.botKonto = null;
      continue;
    }
    const b = nutzbar.get(nr);
    e.bot = nr; e.botKonto = b.konto ?? null; e.botName = b.name ?? e.botName ?? null;
    e.zustand = 'wartet'; e.grund = null; e.versuche = 0; e.naechster = 0; e.geaendert = jetzt;
    last.get(nr).teams.add(e.gruppe); last.get(nr).offen += 1;
    if (!gruppeBot.has(e.gruppe)) gruppeBot.set(e.gruppe, nr);
    zahl += 1;
  }
  return zahl;
}

/** Der naechste Eintrag, dem dieser Bot jetzt eine Anfrage schicken soll (aelteste zuerst), oder null. */
export function vorfreundNaechster(liste, nr, jetzt = Date.now()) {
  let best = null;
  for (const e of Object.values(liste)) {
    if (e.bot !== nr || e.zustand !== 'wartet' || (e.naechster ?? 0) > jetzt) continue;
    if (!best || e.erstellt < best.erstellt) best = e;
  }
  return best;
}

/**
 * Was ein Fehler beim Senden der Anfrage bedeutet. name = Klassenname des fnbr-Fehlers, text = fehlerText.
 * -> { zustand, grund, naechster?, botVoll?, botPause? }  (botPause: der Bot wird gedrosselt - eine Weile keine Anfragen von ihm)
 */
export function vorfreundFehler(e, name, text, jetzt = Date.now()) {
  if (name === 'DuplicateFriendshipError') return { zustand: 'ja', grund: null };
  if (name === 'FriendshipRequestAlreadySentError') return { zustand: 'anfrage', grund: null };
  if (name === 'InviteeFriendshipSettingsError') return { zustand: 'nein', grund: 'does not accept friend requests' };
  if (name === 'InviteeFriendshipsLimitExceededError') return { zustand: 'nein', grund: 'player has too many friends' };
  if (name === 'FriendNotFoundError') return { zustand: 'nein', grund: 'Epic account not found' };
  if (name === 'InviterFriendshipsLimitExceededError') return { zustand: 'wartet', grund: 'bot friend list full', botVoll: true };
  const versuche = (e.versuche ?? 0) + 1;
  const gedrosselt = /HTTP 429|throttled|rate.?limit/i.test(String(text ?? ''));
  if (name === 'InviteeFriendshipRequestLimitExceededError' || gedrosselt || voruebergehend(text)) {
    if (versuche > VORFREUND_BACKOFF.length) return { zustand: 'nein', grund: String(text ?? name).slice(0, 160), versuche };
    return {
      zustand: 'wartet', grund: name === 'InviteeFriendshipRequestLimitExceededError' ? 'player has too many pending friend requests' : `retry: ${String(text ?? '').slice(0, 120)}`,
      versuche, naechster: jetzt + VORFREUND_BACKOFF[versuche - 1], ...(gedrosselt ? { botPause: true } : {}),
    };
  }
  return { zustand: 'nein', grund: String(text ?? name ?? 'unknown error').slice(0, 160), versuche };
}

/** Den Stand eines Eintrags setzen. */
export function vorfreundSetzen(e, zustand, grund = null, jetzt = Date.now()) {
  if (e.zustand === zustand && e.grund === grund) return false;
  e.zustand = zustand; e.grund = grund; e.geaendert = jetzt;
  return true;
}

/** Was nach aussen geht (Seite): ohne Konto-Id des Bots und ohne interne Felder. */
export function vorfreundOeffentlich(e) {
  if (!e) return null;
  return { epicId: e.epicId, bot: e.bot, botName: e.botName ?? null, zustand: e.zustand, grund: e.grund ?? null, geaendert: e.geaendert };
}

/** Zaehler fuer Status und Admin. */
export function vorfreundeZaehlen(liste) {
  const z = { gesamt: 0, wartet: 0, anfrage: 0, ja: 0, nein: 0, voll: 0 };
  for (const e of Object.values(liste)) { z.gesamt += 1; z[e.zustand] = (z[e.zustand] ?? 0) + 1; }
  return z;
}

/**
 * Der Satz fuer den Spieler (englisch). wann: 'cup day' | 'the session'.
 * v: vorfreundOeffentlich(...) oder null.
 */
export function vorfreundText(v, wann = 'cup day') {
  const bot = v?.botName || 'your CompHub bot';
  if (!v || v.zustand === 'voll' || v.bot === null) return `A CompHub bot will send you a friend request in Fortnite - accept it before ${wann}.`;
  switch (v.zustand) {
    case 'wartet': return `Your CompHub bot is ${bot}. It sends you a friend request soon - accept it in Fortnite before ${wann}.`;
    case 'anfrage': return `Accept the friend request from ${bot} in Fortnite before ${wann} (Friends > Requests).`;
    case 'ja': return `✓ You are friends with ${bot} - it can bring you into the lobby with the key already set.`;
    default: return v.grund === 'does not accept friend requests'
      ? `Your Epic settings block friend requests - add ${bot} as a friend in Fortnite yourself (it accepts automatically).`
      : `The friend request from ${bot} did not go through - add ${bot} as a friend in Fortnite yourself (it accepts automatically).`;
  }
}
