/*
 * Attrappe eines fnbr-Clients fuer den lokalen Test des Lobby-Dienstes (LOBBY_ATTRAPPE=1, scripts/lobby-dienst.mjs) - spricht NIE mit Epic.
 * Freundschaftsanfragen werden nach LOBBY_ATTRAPPE_MS (2000) angenommen, Einladungen nach LOBBY_ATTRAPPE_EINLADUNG_MS (sonst ebenso);
 * Epic-Ids, die mit "dead" beginnen, nehmen nie an; die mit "bad0" beginnen, bekommen beim ersten Versuch "HTTP 429 throttled".
 * LOBBY_ATTRAPPE_LATENZ_MS (0): so lange dauert jeder Abruf "bei Epic" (createParty 3, invite/leave 2 Abrufe, alles andere 1) - zum Messen.
 * scripts/test/lobbyDienst.test.mjs misst damit den Durchsatz.
 */
import { EventEmitter } from 'node:events';

const MS = Number(process.env.LOBBY_ATTRAPPE_MS || 2000);
const EINLADUNG_MS = Number(process.env.LOBBY_ATTRAPPE_EINLADUNG_MS || MS);
const LATENZ = Number(process.env.LOBBY_ATTRAPPE_LATENZ_MS || 0);
const gedrosselt = new Set();
const epic = (n = 1) => (LATENZ ? new Promise((r) => setTimeout(r, LATENZ * n)) : Promise.resolve());
class Sammlung extends Map { find(f) { for (const v of this.values()) if (f(v)) return v; return undefined; } }
const fehler = (name, text, extra = {}) => { const e = new Error(text); Object.defineProperty(e, 'constructor', { value: { name } }); return Object.assign(e, extra); };

export function attrappe(zugang) {
  const c = new EventEmitter();
  c.user = { self: { id: zugang.accountId, displayName: `CompHubBot${String(zugang.accountId).slice(0, 2)}` } };
  c.friend = {
    list: new Sammlung(), pendingList: new Sammlung(),
    async add(id) {
      await epic();
      if (c.friend.list.has(id)) throw fehler('DuplicateFriendshipError', 'dup');
      if (id.startsWith('bad0') && !gedrosselt.has(`${zugang.accountId}:${id}`)) {
        gedrosselt.add(`${zugang.accountId}:${id}`);
        throw fehler('EpicgamesAPIError', 'Operation access is limited by throttling policy', { httpStatus: 429, code: 'errors.com.epicgames.common.throttled' });
      }
      c.friend.pendingList.set(id, { id, direction: 'OUTGOING' });
      if (!id.startsWith('dead')) setTimeout(() => { c.friend.pendingList.delete(id); c.friend.list.set(id, { id }); c.emit('friend:added', { id }); }, MS);
    },
  };
  c.xmpp = { isConnected: true }; c.stomp = { isConnected: true };
  c.party = undefined;
  c.login = async () => { await new Promise((r) => setTimeout(r, 300)); };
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
  c.getRawFortniteParty = async () => { await epic(); return { id: c.party?.id, meta: c.party?.meta ?? {} }; };
  return c;
}
