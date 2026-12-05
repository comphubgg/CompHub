/*
 * COMPHUB CUP - "Hand heben" und Lobby-Auftraege (wie Yunite): reine Logik ohne Abhaengigkeiten.
 * Gebraucht von lib/comphubCup.ts (Seite /cup, Admin "Dispatch") und app/api/discord/interaktion (Knopf "Raise hand").
 *
 * Ablauf am Cup-Tag:
 *   1. Ein ausgewaehlter Spieler (Team in der Auswahl) hebt die Hand - auf /cup oder per Discord-Knopf in #cup-support.
 *   2. Der Admin traegt auf /cup den Custom-Matchmaking-Schluessel ein und drueckt "Dispatch" (nur gehobene Haende oder alle ausgewaehlten Teams).
 *   3. Je Team ein Auftrag an den Lobby-Dienst (scripts/lobby-dienst.mjs). Weg 'beitritt' (Standard): der Bot des Teams schickt dem Teamchef eine
 *      Beitrittsanfrage, kommt in die Party des Teams, wird vom Partyleiter befoerdert, setzt den Schluessel, gibt den Leiter zurueck, geht.
 *      Weg 'eigen' (im Admin waehlbar): eigene Party mit Schluessel, Einladung, Teamchef wird Leiter, Bot geht. Den Stand sehen Admin (je Team)
 *      und Spieler (sein Team) live; der Teamchef bekommt die Schritte per DM (lib/lobbyNachrichten.mjs).
 * Der Schluessel steht nur in comphub-cup.json (privat) und beim Lobby-Dienst - nie in einer Antwort an Spieler.
 * scripts/test/cupLobby.test.mjs prueft das hier.
 */
import { teamsBilden } from './cupAnmeldung.mjs';
import { schluesselPruefen, freundHinweisFaellig } from './lobbyAuftraege.mjs';

/** Das Team, in dem dieses Konto spielt (nur nach der Auswahl), und ob es ausgewaehlt ist. */
export function teamVon(stand, kontoId) {
  if (!stand?.modus || !stand.anmeldungen?.[kontoId]) return null;
  const t = teamsBilden(stand.anmeldungen, stand.modus).find((x) => x.spieler.some((s) => s.id === kontoId));
  return t ? { ...t, drin: (stand.auswahl ?? []).includes(t.schluessel) } : null;
}

/** Hand heben/senken pruefen -> { ok, fehler? } (englisch). Aendert stand.haende. */
export function handSetzen(stand, kontoId, { runter = false, quelle = 'seite', jetzt = Date.now() } = {}) {
  if (!stand.anmeldungen?.[kontoId]) return { ok: false, fehler: 'You are not registered for the cup.' };
  if (stand.phase !== 'geschlossen' || !stand.modus) return { ok: false, fehler: 'The selection is not done yet - raise your hand on cup day.' };
  const t = teamVon(stand, kontoId);
  if (!t?.drin) return { ok: false, fehler: 'Only selected players can raise their hand (you are on the waiting list).' };
  stand.haende = stand.haende ?? {};
  if (runter) { delete stand.haende[kontoId]; return { ok: true }; }
  if (!stand.haende[kontoId]) stand.haende[kontoId] = { zeit: jetzt, quelle };
  return { ok: true };
}

/** Hat jemand aus dem Team die Hand gehoben? -> fruehester Eintrag { id, zeit, quelle } oder null. */
export function teamHand(stand, team) {
  const h = team.spieler.map((s) => ({ id: s.id, ...(stand.haende?.[s.id] ?? {}) })).filter((x) => x.zeit);
  return h.sort((a, b) => a.zeit - b.zeit)[0] ?? null;
}

/** Kurz und fuer den Lobby-Dienst gueltig: "cup-<runde>-<team>" (Team-Schluessel sind Konto-Ids mit "+"). */
export function auftragId(runde, teamSchluessel) {
  let h = 0x811c9dc5;
  for (const ch of String(teamSchluessel)) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return `cup-r${runde}-${h.toString(36)}${String(teamSchluessel).length.toString(36)}`;
}

/**
 * Die Auftraege fuer "Dispatch".
 *   nur: 'haende' (Teams mit gehobener Hand) | 'alle' (alle ausgewaehlten Teams) | [Team-Schluessel]
 *   laufend: Team-Schluessel, deren letzter Auftrag noch offen ist (werden uebersprungen)
 * Leiter: wer die Hand gehoben hat, sonst der erste im Team (fruehste Anmeldung).
 * -> { ok, fehler?, auftraege: [{ team, auftrag }], ohneEpic: [epic], gesperrteTeams: ['#nr (Namen)'] }
 */
/**
 * @param {any} stand
 * modus: 'beitritt' | 'eigen', fristen: { freund, beitritt, leiter } (s), gesperrt: Epic-Ids der Sperrliste des Veranstalters.
 * Jedes Ergebnis traegt leiterKonto (CompHub-Konto des Teamchefs, fuer die DM).
 * @param {{ nur?: string | string[], schluessel?: string, runde?: number, laufend?: string[], modus?: string, fristen?: object, gesperrt?: string[] }} [opt]
 */
export function auftraegeBauen(stand, { nur = 'haende', schluessel, runde = 1, laufend = [], modus = 'beitritt', fristen = {}, gesperrt = [] } = {}) {
  const key = schluesselPruefen(schluessel);
  if (!key) return { ok: false, fehler: 'Custom key: 4-16 characters (letters, digits, - or _).', auftraege: [], ohneEpic: [] };
  if (stand.phase !== 'geschlossen' || !stand.modus) return { ok: false, fehler: 'Close the vote first.', auftraege: [], ohneEpic: [] };
  const auswahl = new Set(stand.auswahl ?? []);
  const offen = new Set(laufend);
  const ohneEpic = [];
  const raus = [];
  const sperre = new Set(gesperrt);
  const gesperrteTeams = [];
  for (const t of teamsBilden(stand.anmeldungen, stand.modus)) {
    if (!auswahl.has(t.schluessel) || offen.has(t.schluessel)) continue;
    // Gesperrt beim Veranstalter (lib/sperrliste.mjs): dieses Team bekommt keinen Bot und keinen Schluessel.
    const gs = t.spieler.filter((s) => sperre.has(String(s.epicId ?? '').replace(/-/g, '').toLowerCase()));
    if (gs.length) { gesperrteTeams.push(`#${t.nr} (${gs.map((s) => s.epic).join(', ')})`); continue; }
    const hand = teamHand(stand, t);
    if (nur === 'haende' && !hand) continue;
    if (Array.isArray(nur) && !nur.includes(t.schluessel)) continue;
    const mitglieder = [];
    for (const s of t.spieler) {
      const e = String(s.epicId ?? '').replace(/-/g, '').toLowerCase();
      if (/^[0-9a-f]{32}$/.test(e)) mitglieder.push({ epicId: e, name: s.epic }); else ohneEpic.push(s.epic);
    }
    if (!mitglieder.length) continue;
    const leiterKonto = hand?.id ?? t.spieler[0].id;
    const leiter = String(stand.anmeldungen[leiterKonto]?.epicId ?? mitglieder[0].epicId).replace(/-/g, '').toLowerCase();
    raus.push({
      team: t.schluessel, leiterKonto, nr: t.nr,
      auftrag: {
        id: auftragId(runde, t.schluessel), schluessel: key, mitglieder, leiter, titel: `Team #${t.nr}: ${t.spieler.map((s) => s.epic).join(', ')}`,
        modus, fristen, ...(gesperrt.length ? { gesperrt } : {}),
      },
    });
  }
  return { ok: true, auftraege: raus, ohneEpic, gesperrteTeams };
}

/**
 * Vorab-Freundschaften (Lobby-Dienst POST /vorfreunde): alle Spieler der ausgewaehlten Teams mit verifizierter Epic-Id. Ein Team = eine gruppe
 * (derselbe Bot fuer alle, er muss jeden in die Party einladen koennen). -> [{ epicId, name, gruppe, quelle }]
 */
export function vorfreundeMeldungen(stand) {
  if (stand?.phase !== 'geschlossen' || !stand.modus) return [];
  const auswahl = new Set(stand.auswahl ?? []);
  const raus = [];
  for (const t of teamsBilden(stand.anmeldungen, stand.modus)) {
    if (!auswahl.has(t.schluessel)) continue;
    const gruppe = auftragId(0, t.schluessel).replace('cup-r0-', 'cup-');
    for (const s of t.spieler) {
      const e = String(s.epicId ?? '').replace(/-/g, '').toLowerCase();
      if (/^[0-9a-f]{32}$/.test(e)) raus.push({ epicId: e, name: String(s.epic ?? '').slice(0, 40), gruppe, quelle: 'cup' });
    }
  }
  return raus;
}

/**
 * Der Termin der ausgewaehlten Spieler fuer die Lobby-Bots (lib/lobbyFreunde.mjs): Der Cup hat keine feste Uhrzeit - solange die Auswahl steht, laeuft
 * er ("Ende offen", die Bots behalten ihre Freunde). Ende = das erste "Event finished" des Admins; 2 h danach loesen die Bots die Freundschaften.
 * -> ms oder null.
 */
export function cupEnde(stand) {
  const zeiten = Object.values(stand?.lobby?.ende ?? {}).map((x) => x?.zeit).filter((z) => Number.isFinite(z));
  return zeiten.length ? Math.min(...zeiten) : null;
}

/** Text der ephemeren Antwort auf den Discord-Knopf (englisch). */
export function handAntwort(ergebnis, lobbyAktiv) {
  if (!ergebnis.ok) return `✋ ${ergebnis.fehler}`;
  return lobbyAktiv
    ? '✋ Hand raised! Get into your party with your team (you as party leader). When the admin dispatches, your CompHub lobby bot (its name is on the cup page) asks to join your party in Fortnite - accept that notification; you get the exact steps by DM. Live status: https://www.thecomphub.com/cup'
    : '✋ Hand raised! The CompHub team sees it on the admin board and helps you into the lobby. Status: https://www.thecomphub.com/cup';
}

/**
 * Welche Freundschafts-Nachrichten jetzt faellig sind (lib/lobbyAuftraege.mjs freundHinweisFaellig) - fuer alle ausgewaehlten Spieler mit Bot.
 *   vor: { epicId: vorfreundOeffentlich } vom Lobby-Dienst; gesendet: stand.lobby.freundHinweise ({ kontoId: { grund: { art, zeit } } }).
 *   erinnern: true = der Admin-Knopf "Remind players who aren't friends yet" (Grund 'erinnerung' an alle noch nicht Befreundeten, einmal).
 * -> [{ kontoId, epicId, grund, bot, zustand }]
 */
export function freundHinweiseFaellig(stand, vor, { erinnern = false } = {}) {
  if (stand?.phase !== 'geschlossen' || !stand.modus) return [];
  const auswahl = new Set(stand.auswahl ?? []);
  const gesendet = stand.lobby?.freundHinweise ?? {};
  const raus = [];
  for (const t of teamsBilden(stand.anmeldungen, stand.modus)) {
    if (!auswahl.has(t.schluessel)) continue;
    for (const s of t.spieler) {
      const e = String(s.epicId ?? '').replace(/-/g, '').toLowerCase();
      const v = vor?.[e];
      if (!v || !v.botName || v.bot === null) continue;
      if (erinnern) {
        if (v.zustand !== 'ja' && !gesendet[s.id]?.erinnerung) raus.push({ kontoId: s.id, epicId: e, grund: 'erinnerung', bot: v.botName, zustand: v.zustand });
        continue;
      }
      const grund = freundHinweisFaellig(v, gesendet[s.id]);
      if (grund) raus.push({ kontoId: s.id, epicId: e, grund, bot: v.botName, zustand: v.zustand });
    }
  }
  return raus;
}

/**
 * Welche Lobby-Nachrichten an Teamchefs faellig sind - je Auftrag und Endzustand einmal (stand.lobby.gesendet: { "<auftragId>@<erstellt>": { zustand: zeit } };
 * ein neuer Dispatch desselben Teams in derselben Runde hat dieselbe Id, aber ein neues "erstellt").
 *   auftraege: { team: LobbyAuftrag | null } (oeffentlich, ohne Schluessel)
 * -> [{ team, auftrag, zustand, leiterKonto }]  zustand: 'fertig' | 'abgelehnt' | 'zeit' | 'fehler'
 */
export function lobbyNachrichtenFaellig(stand, auftraege) {
  const raus = [];
  const gesendet = stand.lobby?.gesendet ?? {};
  for (const [team, a] of Object.entries(auftraege ?? {})) {
    if (!a || !['fertig', 'abgelehnt', 'zeit', 'fehler'].includes(a.zustand)) continue;
    if (gesendet[`${a.id}@${a.erstellt}`]?.[a.zustand]) continue;
    const leiterEpic = a.gastgeber ?? a.neuerLeiter ?? a.leiter;
    const konto = Object.values(stand.anmeldungen ?? {}).find((x) => String(x.epicId ?? '').replace(/-/g, '').toLowerCase() === leiterEpic);
    if (!konto) continue;
    raus.push({ team, auftrag: a, zustand: a.zustand, leiterKonto: konto.id, merke: `${a.id}@${a.erstellt}` });
  }
  return raus;
}
