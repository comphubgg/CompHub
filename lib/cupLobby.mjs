/*
 * COMPHUB CUP - "Hand heben" und Lobby-Auftraege (wie Yunite): reine Logik ohne Abhaengigkeiten.
 * Gebraucht von lib/comphubCup.ts (Seite /cup, Admin "Dispatch") und app/api/discord/interaktion (Knopf "Raise hand").
 *
 * Ablauf am Cup-Tag:
 *   1. Ein ausgewaehlter Spieler (Team in der Auswahl) hebt die Hand - auf /cup oder per Discord-Knopf in #cup-support.
 *   2. Der Admin traegt auf /cup den Custom-Matchmaking-Schluessel ein und drueckt "Dispatch" (nur gehobene Haende oder alle ausgewaehlten Teams).
 *   3. Je Team ein Auftrag an den Lobby-Dienst (scripts/lobby-dienst.mjs): Bot-Konto -> Freundschaft -> Party mit Schluessel -> Einladung ->
 *      Teamchef wird Partyleiter -> Bot geht. Den Stand sehen Admin (je Team) und Spieler (sein Team) live.
 * Der Schluessel steht nur in comphub-cup.json (privat) und beim Lobby-Dienst - nie in einer Antwort an Spieler.
 * scripts/test/cupLobby.test.mjs prueft das hier.
 */
import { teamsBilden } from './cupAnmeldung.mjs';
import { schluesselPruefen } from './lobbyAuftraege.mjs';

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
 * -> { ok, fehler?, auftraege: [{ team, auftrag }], ohneEpic: [epic] }
 */
/**
 * @param {any} stand
 * @param {{ nur?: string | string[], schluessel?: string, runde?: number, laufend?: string[] }} [opt]
 */
export function auftraegeBauen(stand, { nur = 'haende', schluessel, runde = 1, laufend = [] } = {}) {
  const key = schluesselPruefen(schluessel);
  if (!key) return { ok: false, fehler: 'Custom key: 4-16 characters (letters, digits, - or _).', auftraege: [], ohneEpic: [] };
  if (stand.phase !== 'geschlossen' || !stand.modus) return { ok: false, fehler: 'Close the vote first.', auftraege: [], ohneEpic: [] };
  const auswahl = new Set(stand.auswahl ?? []);
  const offen = new Set(laufend);
  const ohneEpic = [];
  const raus = [];
  for (const t of teamsBilden(stand.anmeldungen, stand.modus)) {
    if (!auswahl.has(t.schluessel) || offen.has(t.schluessel)) continue;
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
      team: t.schluessel,
      auftrag: { id: auftragId(runde, t.schluessel), schluessel: key, mitglieder, leiter, titel: `Team #${t.nr}: ${t.spieler.map((s) => s.epic).join(', ')}` },
    });
  }
  return { ok: true, auftraege: raus, ohneEpic };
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

/** Text der ephemeren Antwort auf den Discord-Knopf (englisch). */
export function handAntwort(ergebnis, lobbyAktiv) {
  if (!ergebnis.ok) return `✋ ${ergebnis.fehler}`;
  return lobbyAktiv
    ? '✋ Hand raised! When the admin dispatches, a CompHub lobby bot sends you a friend request and a party invite in Fortnite (its Epic name is shown on the cup page) - accept both, then ready up. Live status: https://www.thecomphub.com/cup'
    : '✋ Hand raised! The CompHub team sees it on the admin board and helps you into the lobby. Status: https://www.thecomphub.com/cup';
}
