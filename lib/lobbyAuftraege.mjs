/*
 * Lobby-Auftraege - reine Logik ohne Abhaengigkeiten, fuer den Lobby-Dienst (scripts/lobby-dienst.mjs) und die Seite (lib/lobbyDienst.ts, /cup).
 *
 * Ein Auftrag = ein Team (1-4 Spieler) soll mit dem Custom-Matchmaking-Schluessel (Party-Meta Default:CustomMatchKey_s) queuen. Zwei Wege (modus):
 *
 *   'beitritt' (Standard seit 30.11.2026, "wie Yunite"): der Bot kommt in die Party, in der das Team schon ist. Er schickt dem Teamchef eine
 *     Beitrittsanfrage (oder tritt direkt bei, wenn die Party fuer Freunde offen ist; eine Einladung eines Teammitglieds nimmt er ebenso an),
 *     der Partyleiter macht ihn mit einem Klick zum Leiter ("Promote to Party Leader" - Epic laesst NUR den Leiter befoerdern), der Bot setzt
 *     den Schluessel, prueft ihn bei Epic, gibt den Leiter an den Teamchef zurueck, prueft den Schluessel noch einmal und geht.
 *     Kommt die Befoerderung nicht (LOBBY_LEITER_S) oder folgt der Fortnite-Lobby-Captain ihr nicht, faellt der Auftrag auf 'eigen' zurueck.
 *     Schritte: wartet -> freund -> beitritt (Anfrage raus) -> befoerdern (im Team, wartet auf Leiter) -> schluessel (Leiter, Schluessel setzen)
 *               -> leiter (Leiter zurueck) -> fertig
 *   'eigen' (Rueckfall, im Admin waehlbar): der Bot erstellt eine eigene private Party, setzt den Schluessel, laedt das Team ein, macht den
 *     Teamchef zum Leiter und geht. Schritte: wartet -> freund -> party -> eingeladen -> leiter -> fertig
 *   Jeder Schritt, auf den ein Spieler reagieren muss, hat eine Frist (fristen: { freund, beitritt, leiter } in s, Standard 30 wie bei Yunite;
 *   im Admin einstellbar) - laeuft sie ab: zeit ("timed out", grund), der Admin oder die gehobene Hand schickt neu. Den Rueckfall auf 'eigen'
 *   gibt es nur, wenn Epic technisch nicht mitspielt (Lobby-Captain folgt der Befoerderung nicht, falscher Build), nie bei einer abgelaufenen Frist.
 *   Beide: oder fehler (grund) / abgebrochen / abgelehnt (in der Party sass jemand, der nicht zum Team gehoert oder beim Veranstalter gesperrt ist -
 *   der Bot setzt dann KEINEN Schluessel und geht; fremde: [{ epicId, name, warum: 'gesperrt' | 'fremd' }]).
 * Je Spieler: freund ('ja' | 'anfrage' | 'nein'), party ('eingeladen' | 'drin' | 'nicht').
 *
 * Der Schluessel verlaesst den Dienst NIE (oeffentlich() laesst ihn weg): weder die Seite noch Discord zeigt ihn Spielern. ABER: Party-Meta liest
 * jedes Party-Mitglied (GET party-service /parties/<id>, und jede Meta-Aenderung geht per XMPP an alle) - wer mit einem eigenen Programm in der
 * Party sitzt, kann den Schluessel dort lesen, in beiden Wegen. Das ist bei Epic so und laesst sich ohne Epics Verschluesselung nicht aendern.
 * scripts/test/lobbyAuftraege.test.mjs prueft das hier.
 */

export const HEX32 = /^[0-9a-f]{32}$/;
export const ZUSTAENDE = ['wartet', 'freund', 'beitritt', 'befoerdern', 'schluessel', 'party', 'eingeladen', 'leiter', 'fertig', 'fehler', 'zeit', 'abgelehnt', 'abgebrochen'];
export const OFFEN = new Set(['wartet', 'freund', 'beitritt', 'befoerdern', 'schluessel', 'party', 'eingeladen', 'leiter']);
/** Die Wege eines Auftrags: in die Party des Teams ('beitritt', Standard) oder eine eigene Party des Bots ('eigen', Rueckfall). */
export const MODI = ['beitritt', 'eigen'];
export const modusPruefen = (m) => (MODI.includes(m) ? m : 'beitritt');
/** Fristen je Schritt in Sekunden (Standard 30, 10-600). */
export const FRIST_STANDARD = 30;
export function fristenPruefen(roh) {
  const f = {};
  for (const k of ['freund', 'beitritt', 'leiter']) {
    const n = Math.round(Number(roh?.[k]));
    if (Number.isFinite(n) && n > 0) f[k] = Math.min(600, Math.max(10, n));
  }
  return f;
}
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
 *   { id, schluessel, mitglieder: [{ epicId, name }], leiter (epicId), titel?, modus? ('beitritt' | 'eigen', Standard 'beitritt'),
 *     gesperrt?: [epicId] (Sperrliste des Veranstalters - wer davon in der Party sitzt, bekommt keinen Schluessel) }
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
      id, schluessel, mitglieder, leiter, titel: String(roh?.titel ?? '').slice(0, 80), modus: modusPruefen(roh?.modus),
      fristen: fristenPruefen(roh?.fristen),
      gesperrt: [...new Set((Array.isArray(roh?.gesperrt) ? roh.gesperrt : []).map(id32).filter((x) => HEX32.test(x)))].slice(0, 5000),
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

/**
 * Wer sitzt in der Party, ohne dazuzugehoeren? partyIds: alle Epic-Ids der Party (Leiter wie Mitglieder), ohne den Bot.
 * -> [{ epicId, warum: 'gesperrt' (Sperrliste des Veranstalters) | 'fremd' (nicht im angemeldeten Team) }]
 */
export function fremdeInParty(a, partyIds, botId) {
  const team = new Set(a.mitglieder.map((m) => m.epicId));
  const sperre = new Set(a.gesperrt ?? []);
  const raus = [];
  for (const roh of partyIds) {
    const id = id32(roh);
    if (!id || id === id32(botId)) continue;
    if (sperre.has(id)) raus.push({ epicId: id, warum: 'gesperrt' });
    else if (!team.has(id)) raus.push({ epicId: id, warum: 'fremd' });
  }
  return raus;
}

/** "banned/unregistered player in party: Name" (englisch). */
export function fremdeText(fremde) {
  const l = fremde ?? [];
  const namen = l.map((f) => f.name || `${f.epicId.slice(0, 8)}…`).join(', ');
  const art = l.every((f) => f.warum === 'gesperrt') ? 'banned player' : l.every((f) => f.warum === 'fremd') ? 'unregistered player' : 'banned/unregistered player';
  return `${art}${l.length > 1 ? 's' : ''} in party: ${namen || 'unknown'}`;
}

/** Was nach aussen geht (Seite, Admin): alles ausser dem Schluessel und der Sperrliste. */
export function oeffentlich(a) {
  if (!a) return null;
  const { schluessel, gesperrt, ...rest } = a;
  return { ...rest, mitSperrliste: Boolean(gesperrt?.length), mitSchluessel: Boolean(schluessel), mitglieder: a.mitglieder.map((m) => ({ ...m })) };
}

/** Kurztext (englisch) fuer Admin und Spieler. */
export function zustandText(a) {
  if (!a) return 'No lobby request yet.';
  const n = a.mitglieder.length;
  const freunde = a.mitglieder.filter((m) => m.freund === 'ja').length;
  const drin = a.mitglieder.filter((m) => m.party === 'drin').length;
  const bot = a.botName || 'the CompHub bot';
  const chef = a.mitglieder.find((m) => m.epicId === (a.gastgeber ?? a.leiter))?.name || 'your party leader';
  switch (a.zustand) {
    case 'wartet': return 'Waiting for a free CompHub bot...';
    case 'freund': return `Friend request sent by ${bot} - accept it in Fortnite (${freunde}/${n} accepted).`;
    case 'beitritt': return a.beitrittWeg === 'direkt'
      ? `${bot} is joining your party...`
      : `${bot} asked to join your party - ${chef}: accept the join request in Fortnite (or invite ${bot} from your friends list).`;
    case 'befoerdern': return `${bot} is in your party - party leader: select ${bot} and choose "Promote to Party Leader" (it gives leader back right after).`;
    case 'schluessel': return `${bot} is party leader and sets the key...`;
    case 'party': return 'The bot is creating your party and setting the key...';
    case 'eingeladen': return `Party invite sent - accept it in Fortnite (${drin}/${n} in the party).`;
    case 'leiter': return a.modus === 'beitritt' && !a.rueckfall ? `Key set - ${bot} gives party leader back and leaves...` : 'Handing party leader to your team...';
    case 'fertig':
      if (a.modus === 'beitritt' && !a.rueckfall) return 'Done - the key is set in your party. Ready up!';
      return drin < n ? `Done - ${drin}/${n} joined. Your leader can invite the rest; then ready up.` : 'Done - you are in the party with the key. Ready up!';
    case 'abgebrochen': return 'Cancelled by an admin.';
    case 'zeit': return `Timed out - ${a.grund ?? 'no reaction in time'}. Raise your hand again to retry.`;
    case 'abgelehnt': return `Rejected - ${fremdeText(a.fremde)}. Remove them from your party, then raise your hand again.`;
    default: return `Failed: ${a.grund ?? 'unknown error'}`;
  }
}

/**
 * Die Schritte des Beitritts-Wegs fuer die Admin-Tafel: [{ schritt, text, stand: 'ok' | 'jetzt' | 'offen' | 'fehler' }].
 * join requested -> in party -> leader -> key set -> done.
 */
export function beitrittSchritte(a) {
  if (!a || a.modus !== 'beitritt') return [];
  const reihe = ['beitritt', 'befoerdern', 'schluessel', 'leiter', 'fertig'];
  const texte = { beitritt: a.beitrittWeg === 'direkt' ? 'joining' : 'join requested', befoerdern: 'in party', schluessel: 'leader', leiter: 'key set', fertig: 'done' };
  const jetzt = a.rueckfall ? -1 : reihe.indexOf(a.zustand);
  // Nach einem Fehler (oder dem Rueckfall auf 'eigen', a.rueckfall = { t, grund }): bis wohin kam der Beitritt? Der letzte erreichte Schritt ist der,
  // an dem es hing.
  const vorher = (a.schritte ?? []).filter((s) => !a.rueckfall || s.t <= a.rueckfall.t);
  const letzte = Math.max(-1, ...vorher.map((s) => reihe.indexOf(s.z)));
  return reihe.map((z, i) => {
    let stand;
    if (jetzt >= 0) stand = i < jetzt || z === 'fertig' && i === jetzt ? 'ok' : i === jetzt ? 'jetzt' : 'offen';
    else stand = i < letzte ? 'ok' : i === letzte ? 'fehler' : 'offen';
    return { schritt: z, text: texte[z], stand };
  });
}

/** Fuer den Spieler: sein Eintrag im Auftrag (freund/party) und der Text. */
export function spielerSicht(a, epicId) {
  if (!a) return null;
  const m = a.mitglieder.find((x) => x.epicId === id32(epicId)) ?? null;
  return {
    zustand: a.zustand, text: zustandText(a), bot: a.botName ?? null, freund: m?.freund ?? null, party: m?.party ?? null,
    leiter: (a.neuerLeiter ?? a.gastgeber ?? a.leiter) === id32(epicId), modus: a.rueckfall ? 'eigen' : (a.modus ?? 'beitritt'), geaendert: a.geaendert,
  };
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

/** So heisst "add the bot" in Fortnite (Spielerhinweise, DM, /cup). */
export const freundSchritte = (bot) => `Friends → Add friend → type ${bot}`;

/**
 * Der Satz fuer den Spieler (englisch). wann: 'cup day' | 'the session'.
 * v: vorfreundOeffentlich(...) oder null.
 */
export function vorfreundText(v, wann = 'cup day') {
  const bot = v?.botName || 'your CompHub bot';
  // Creator-Sessions haben (noch) keinen Dispatch: dort setzt der Bot keinen Schluessel, er liest nur den Status fuer die Sofort-Analyse
  // (lib/creatorSofort). Beides entfernt sich danach von selbst (lib/lobbyFreunde.mjs).
  const session = wann === 'the session';
  const weg = `It removes itself from your friend list 2 hours after ${session ? 'the session' : 'the cup'}.`;
  if (!v || v.zustand === 'voll' || v.bot === null) return `A CompHub bot will send you a friend request in Fortnite - accept it before ${wann}.`;
  switch (v.zustand) {
    case 'wartet': return `Your CompHub bot is ${bot}. It sends you a friend request soon - accept it in Fortnite before ${wann}.`;
    case 'anfrage': return `Accept the friend request from ${bot} in Fortnite before ${wann} (Friends > Requests).`;
    case 'ja': return session
      ? `✓ You are friends with ${bot} - it follows your games during the session so results come in automatically (it does not join your party). ${weg}`
      : `✓ You are friends with ${bot} - on ${wann} it joins your party; your party leader makes it party leader for a moment so it can set the key. ${weg}`;
    default: return v.grund === 'does not accept friend requests'
      ? `Your Epic settings block friend requests. Add ${bot} as a friend in Fortnite yourself (${freundSchritte(bot)}) - it accepts automatically. Or turn friend requests on and press "Send again".`
      : `The friend request from ${bot} did not go through - add ${bot} as a friend in Fortnite yourself (${freundSchritte(bot)}), it accepts automatically. Or press "Send again".`;
  }
}

/* ------------------------------------------------------------------ Nachrichten an Spieler zur Freundschaft mit ihrem Bot */
/*
 * Betreiber, 30.11.2026: jeder ausgewaehlte Spieler bekommt eine Nachricht (Discord-DM, sonst sein Chat unter "Chats", sonst E-Mail - dieselbe
 * Kette wie die Cup-Benachrichtigung), sobald klar ist, wie es mit der Freundschaft steht - hoechstens eine je Spieler und Grund:
 *   'gesendet'       Anfrage ist raus: "CompHubN sent you a friend request - accept it before cup day (Friends → Requests)".
 *   'blockiert'      Epic: errors.com.epicgames.friends.cannot_friend_due_to_target_settings (fnbr InviteeFriendshipSettingsError, grund
 *                    'does not accept friend requests'): "add CompHubN yourself (Friends → Add friend → type CompHubN)" oder Anfragen
 *                    einschalten und "Send again". Der Bot nimmt Anfragen zugeteilter Spieler von selbst an.
 *   'fehlgeschlagen' andere endgueltige Fehler (Backoff erschoepft): wie 'blockiert', nur ohne "Einstellungen".
 *   'erinnerung'     vom Admin ausgeloest ("Remind players who aren't friends yet") - einmal, an alle noch nicht Befreundeten.
 */

/** Warum dieser Spieler jetzt eine Nachricht braucht (ohne 'erinnerung'): 'gesendet' | 'blockiert' | 'fehlgeschlagen' | null. v: vorfreundOeffentlich(...). */
export function freundHinweisGrund(v) {
  if (!v || v.bot === null || !v.botName) return null;
  if (v.zustand === 'anfrage') return 'gesendet';
  if (v.zustand === 'nein') {
    if (v.grund === 'does not accept friend requests') return 'blockiert';
    // Gibt es das Konto nicht oder ist seine Liste voll, hilft auch selbst hinzufuegen nicht (der Admin sieht es auf der Tafel).
    if (v.grund === 'Epic account not found' || v.grund === 'player has too many friends') return null;
    return 'fehlgeschlagen';
  }
  return null;
}

/**
 * Die Nachricht (englisch, Discord-Markdown) - mit dem genauen Namen des zugeteilten Bots. grund wie oben; bei 'erinnerung' zaehlt v.zustand.
 * @param {string} bot @param {string} grund @param {{ zustand?: string | null, seite?: string, wann?: string }} [o]
 */
export function freundHinweisText(bot, grund, { zustand = null, seite = 'https://www.thecomphub.com/cup', wann = 'cup day' } = {}) {
  const b = `**${bot}**`;
  const selbst = `**Add ${bot} as a friend in Fortnite** (${freundSchritte(b)}) - it accepts automatically.`;
  const wozu = `On ${wann} ${b} joins your party and sets the custom key for you - for that it has to be your friend. It removes itself from your friend list 2 hours after the cup.`;
  const kopf = '🤝 **CompHub Cup: your lobby bot**';
  if (grund === 'gesendet' || (grund === 'erinnerung' && zustand === 'anfrage')) {
    return [kopf, '', `${grund === 'erinnerung' ? 'Reminder: ' : ''}${b} sent you a friend request in Fortnite - **accept it before ${wann}** (Friends → Requests).`, wozu,
      '', `Can't find the request? ${selbst}`].join('\n');
  }
  const warum = grund === 'blockiert'
    ? `${b} could not send you a friend request - **your Epic settings block friend requests**.`
    : grund === 'erinnerung' ? `Reminder: you are not friends with your lobby bot ${b} yet.` : `The friend request from ${b} did not go through.`;
  return [kopf, '', warum, wozu, '', selbst,
    grund === 'blockiert' ? `Or turn friend requests on in your Epic account settings and press **Send again** on ${seite}.` : `Or press **Send again** on ${seite}.`,
  ].join('\n');
}

/** Nachricht noch faellig? gesendet: { [grund]: { art, zeit } } dieses Spielers. Je Grund hoechstens einmal. -> grund oder null. */
export function freundHinweisFaellig(v, gesendet) {
  const grund = freundHinweisGrund(v);
  if (!grund || gesendet?.[grund]) return null;
  return grund;
}

/** "Send again" (Spieler auf /cup): die Anfrage neu anstossen. Hoechstens alle 2 Minuten. -> { ok, fehler? } (englisch) */
export function vorfreundErneut(e, jetzt = Date.now()) {
  if (!e) return { ok: false, fehler: 'No CompHub bot is assigned to you yet.' };
  if (e.zustand === 'ja') return { ok: false, fehler: 'You are already friends with your bot.' };
  if (e.bot === null) return { ok: false, fehler: 'All CompHub bots are busy - try again later.' };
  if (jetzt - (e.erneut ?? 0) < 120_000) return { ok: false, fehler: 'Just sent - wait two minutes before trying again.' };
  e.erneut = jetzt;
  e.zustand = 'wartet'; e.grund = null; e.versuche = 0; e.naechster = 0; e.geaendert = jetzt;
  return { ok: true };
}
