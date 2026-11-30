/*
 * Attrappe eines fnbr-Clients fuer den lokalen Test des Lobby-Dienstes (LOBBY_ATTRAPPE=1, scripts/lobby-dienst.mjs) - spricht NIE mit Epic.
 * Freundschaftsanfragen werden nach LOBBY_ATTRAPPE_MS (2000) angenommen, Einladungen nach LOBBY_ATTRAPPE_EINLADUNG_MS (sonst ebenso);
 * Epic-Ids, die mit "dead" beginnen, nehmen nie an; die mit "bad0" beginnen, bekommen beim ersten Versuch "HTTP 429 throttled".
 * LOBBY_ATTRAPPE_LATENZ_MS (0): so lange dauert jeder Abruf "bei Epic" (createParty 3, invite/leave 2 Abrufe, alles andere 1) - zum Messen.
 *
 * Weg 'beitritt' (der Bot kommt in die Party des Teams): jeder Spieler (Gastgeber) "ist" in einer eigenen Party, in der er Leiter ist.
 *   Beitrittsanfrage -> nach LOBBY_ATTRAPPE_EINLADUNG_MS laedt der Gastgeber den Bot ein (party:invite) -> Bot nimmt an -> ist drin ->
 *   nach LOBBY_ATTRAPPE_BEFOERDERN_MS (sonst wie MS) befoerdert der Gastgeber den Bot. Nur der Leiter darf den Schluessel setzen und befoerdern
 *   (sonst PartyPermissionError, wie bei Epic). Epic-Ids, die beginnen mit
 *     "f2ee" - Party offen fuer Freunde (Presence nicht privat): der Bot tritt direkt bei, ohne Anfrage
 *     "a0a0" - befoerdert den Bot nie (Frist laeuft ab: 'zeit')
 *     "b0b0" - befoerdert ihn, aber der Fortnite-Lobby-Captain folgt nicht (Schluessel verboten wie in fnbr-Fork Issue #11) - Rueckfall
 *     "c1ea" - sein Client leert den Schluessel, sobald er wieder Leiter ist
 *     "b10c" - hat Freundschaftsanfragen abgeschaltet (InviteeFriendshipSettingsError); fuegt den Bot nach MS selbst hinzu (friend:request)
 *     "dead" - nimmt nie etwas an.
 *     "5e75" - gedachter Fall: Epic liesse ein einfaches Mitglied die Party-Meta schreiben (dann ohne Befoerderung)
 *     "d00d" - nimmt Freundschaften an, aber nie die Beitrittsanfrage
 *     "e1e1" - in seiner Party sitzt schon ein Fremder (FREMD, Name "Fremder") - der Bot lehnt ab
 *     "e2e2" - ein Fremder kommt erst kurz nach dem Bot dazu (spaet) - der Bot lehnt ab, bevor er den Schluessel setzt
 * scripts/test/lobbyDienst.test.mjs misst damit den Durchsatz.
 */
import { EventEmitter } from 'node:events';

const MS = Number(process.env.LOBBY_ATTRAPPE_MS || 2000);
const EINLADUNG_MS = Number(process.env.LOBBY_ATTRAPPE_EINLADUNG_MS || MS);
const BEFOERDERN_MS = Number(process.env.LOBBY_ATTRAPPE_BEFOERDERN_MS || MS);
const LATENZ = Number(process.env.LOBBY_ATTRAPPE_LATENZ_MS || 0);
const gedrosselt = new Set();
const epic = (n = 1) => (LATENZ ? new Promise((r) => setTimeout(r, LATENZ * n)) : Promise.resolve());
class Sammlung extends Map { find(f) { for (const v of this.values()) if (f(v)) return v; return undefined; } }
const fehler = (name, text, extra = {}) => { const e = new Error(text); Object.defineProperty(e, 'constructor', { value: { name } }); return Object.assign(e, extra); };

/** Ein Freund wie in fnbr: mit der Party aus seiner Presence (privat, ausser "f2ee..."). */
export const FREMD = 'eeee'.repeat(8);
const freundVon = (id) => ({ id, party: { id: `${id}-1-default`, isPrivate: !id.startsWith('f2ee'), buildId: '1:3:12345' } });

export function attrappe(zugang) {
  const c = new EventEmitter();
  c.user = { self: { id: zugang.accountId, displayName: `CompHubBot${String(zugang.accountId).slice(0, 2)}` } };
  c.friend = {
    list: new Sammlung(), pendingList: new Sammlung(), abgelehnt: [],
    async remove(id) { await epic(); c.friend.list.delete(id); c.emit('friend:removed', { id }); },
    async add(id) {
      await epic();
      if (c.friend.list.has(id)) throw fehler('DuplicateFriendshipError', 'dup');
      if (id.startsWith('b10c')) {
        // Wie Epic: errors.com.epicgames.friends.cannot_friend_due_to_target_settings. Der Spieler liest die Nachricht und fuegt den Bot selbst hinzu.
        setTimeout(() => {
          const anfrage = {
            id, direction: 'INCOMING',
            async accept() { c.friend.pendingList.delete(id); c.friend.list.set(id, { id }); c.emit('friend:added', { id }); },
            async decline() { c.friend.pendingList.delete(id); },
          };
          c.friend.pendingList.set(id, anfrage);
          c.emit('friend:request', anfrage);
        }, MS);
        throw fehler('InviteeFriendshipSettingsError', 'The user does not accept friend requests');
      }
      if (id.startsWith('bad0') && !gedrosselt.has(`${zugang.accountId}:${id}`)) {
        gedrosselt.add(`${zugang.accountId}:${id}`);
        throw fehler('EpicgamesAPIError', 'Operation access is limited by throttling policy', { httpStatus: 429, code: 'errors.com.epicgames.common.throttled' });
      }
      c.friend.pendingList.set(id, { id, direction: 'OUTGOING' });
      if (!id.startsWith('dead')) setTimeout(() => { c.friend.pendingList.delete(id); c.friend.list.set(id, freundVon(id)); c.emit('friend:added', { id }); }, MS);
    },
  };
  c.xmpp = { isConnected: true }; c.stomp = { isConnected: true };
  c.config = { partyBuildId: undefined };
  c.beitrittsAnfragen = [];
  /** Die Party eines Spielers (Gastgeber): er ist Leiter. */
  const teamParty = (wirt) => {
    const members = new Sammlung([[wirt, { id: wirt }]]);
    const p = {
      id: `${wirt}-1-default`, eosId: wirt, meta: {}, members, leaderId: wirt, nachrichten: [],
      get leader() { return members.get(p.leaderId); },
      get me() { const m = members.get(c.user.self.id); return m && Object.assign(m, { isLeader: p.leaderId === c.user.self.id }); },
      async setCustomMatchmakingKey(k) {
        await epic();
        if (p.leaderId !== c.user.self.id || wirt.startsWith('b0b0')) throw fehler('PartyPermissionError', 'Client is not party leader');
        p.meta['Default:CustomMatchKey_s'] = k;
      },
      async promote(id) {
        await epic();
        if (p.leaderId !== c.user.self.id) throw fehler('PartyPermissionError', 'Client is not party leader');
        setTimeout(() => { p.leaderId = id; if (id.startsWith('c1ea')) p.meta['Default:CustomMatchKey_s'] = ''; }, 300);
      },
      async sendMessage(t) { p.nachrichten.push(t); },
      // Wie Epic (party-service PATCH /parties/<id>): Party-Meta schreibt nur der Leiter - sonst party_change_forbidden.
      async sendPatch(upd) {
        await epic();
        if (p.leaderId !== c.user.self.id && !wirt.startsWith('5e75')) throw fehler('PartyPermissionError', 'errors.com.epicgames.social.party.party_change_forbidden');
        Object.assign(p.meta, upd);
      },
      async leave() { await epic(2); members.delete(c.user.self.id); if (p.leaderId === c.user.self.id) p.leaderId = wirt; c.party = undefined; },
    };
    return p;
  };
  const eintreten = (wirt) => {
    const p = teamParty(wirt);
    const ich = { id: c.user.self.id, emotes: [] };
    ich.setEmote = async (e) => { ich.emotes.push(e); c.emotes = ich.emotes; };
    p.members.set(c.user.self.id, ich);
    if (wirt.startsWith('e1e1')) p.members.set(FREMD, { id: FREMD, displayName: 'Fremder' });
    if (wirt.startsWith('e2e2')) setTimeout(() => { p.members.set(FREMD, { id: FREMD, displayName: 'Fremder' }); c.emit('party:member:joined', { id: FREMD }); }, 300);
    c.party = p;
    if (!wirt.startsWith('a0a0')) setTimeout(() => { if (c.party === p) p.leaderId = c.user.self.id; }, BEFOERDERN_MS);
  };
  c.joinParty = async (id) => { await epic(3); eintreten(String(id).slice(0, 32)); };
  c.sendRequestToJoin = async (wirt) => {
    await epic();
    if (!c.friend.list.has(wirt)) throw fehler('FriendNotFoundError', 'not friends');
    c.beitrittsAnfragen.push(wirt);
    if (wirt.startsWith('dead') || wirt.startsWith('d00d')) return;
    setTimeout(() => {
      c.emit('party:invite', { sender: { id: wirt }, async accept() { await epic(3); eintreten(wirt); } });
    }, EINLADUNG_MS);
  };
  c.party = undefined;
  c.login = async () => {
    await new Promise((r) => setTimeout(r, 300));
    // LOBBY_ATTRAPPE_FREMDER: ein nicht zugeteilter Spieler schickt jedem Bot gleich nach der Anmeldung eine Anfrage.
    if (process.env.LOBBY_ATTRAPPE_FREMDER) setTimeout(() => fremdeAnfrage(c, process.env.LOBBY_ATTRAPPE_FREMDER), 200);
  };
  c.logout = async () => {};
  c.createParty = async () => {
    await epic(3);
    const members = new Sammlung([[c.user.self.id, { id: c.user.self.id, isLeader: true }]]);
    const p = {
      id: `${Math.random().toString(16).slice(2).padEnd(32, '0').slice(0, 32)}-1-default`, meta: {}, members, leaderId: c.user.self.id,
      get leader() { return members.get(p.leaderId); },
      get me() { return members.get(c.user.self.id); },
      async setCustomMatchmakingKey(k) { await epic(); p.meta['Default:CustomMatchKey_s'] = k; },
      async invite(id) {
        await epic(2);
        if (members.has(id)) throw fehler('PartyAlreadyJoinedError', 'drin');
        if (!id.startsWith('dead')) setTimeout(() => { if (c.party === p) { members.set(id, { id }); c.emit('party:member:joined', { id }); } }, EINLADUNG_MS);
      },
      async promote(id) { await epic(); setTimeout(() => { p.leaderId = id; }, 300); },
      async leave() { await epic(2); members.delete(c.user.self.id); c.party = undefined; },
    };
    c.party = p;
  };
  c.getRawFortniteParty = async () => {
    await epic();
    const p = c.party;
    return {
      id: p?.id, meta: { ...(p?.meta ?? {}) },
      members: [...(p?.members?.values() ?? [])].map((m) => ({ account_id: m.id, role: p.leaderId === m.id ? 'CAPTAIN' : 'MEMBER', meta: { 'urn:epic:member:dn_s': m.displayName ?? '' } })),
    };
  };
  return c;
}

/** Test: ein Fremder (nicht zugeteilt) schickt dem Bot eine Freundschaftsanfrage - der Bot muss sie ablehnen. */
export function fremdeAnfrage(c, id) {
  const anfrage = { id, direction: 'INCOMING', async accept() { c.friend.list.set(id, { id }); c.emit('friend:added', { id }); }, async decline() { c.friend.abgelehnt.push(id); } };
  c.emit('friend:request', anfrage);
}
