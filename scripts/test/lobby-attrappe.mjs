/*
 * Attrappe eines fnbr-Clients fuer den lokalen Test des Lobby-Dienstes (LOBBY_ATTRAPPE=1, scripts/lobby-dienst.mjs) - spricht NIE mit Epic.
 * Freundschaftsanfragen werden nach LOBBY_ATTRAPPE_MS (2000) angenommen, Einladungen ebenso; Epic-Ids, die mit "dead" beginnen, nehmen nie an.
 */
import { EventEmitter } from 'node:events';

const MS = Number(process.env.LOBBY_ATTRAPPE_MS || 2000);
class Sammlung extends Map { find(f) { for (const v of this.values()) if (f(v)) return v; return undefined; } }

export function attrappe(zugang) {
  const c = new EventEmitter();
  c.user = { self: { id: zugang.accountId, displayName: `CompHubBot${String(zugang.accountId).slice(0, 2)}` } };
  c.friend = {
    list: new Sammlung(), pendingList: new Sammlung(),
    async add(id) {
      if (c.friend.list.has(id)) throw Object.assign(new Error('dup'), { constructor: { name: 'DuplicateFriendshipError' } });
      c.friend.pendingList.set(id, { id, direction: 'OUTGOING' });
      if (!id.startsWith('dead')) setTimeout(() => { c.friend.pendingList.delete(id); c.friend.list.set(id, { id }); c.emit('friend:added', { id }); }, MS);
    },
  };
  c.xmpp = { isConnected: true }; c.stomp = { isConnected: true };
  c.party = undefined;
  c.login = async () => { await new Promise((r) => setTimeout(r, 300)); };
  c.logout = async () => {};
  c.createParty = async () => {
    const members = new Sammlung([[c.user.self.id, { id: c.user.self.id, isLeader: true }]]);
    const p = {
      id: `${Math.random().toString(16).slice(2).padEnd(32, '0').slice(0, 32)}-1-default`, meta: {}, members, leaderId: c.user.self.id,
      get leader() { return members.get(p.leaderId); },
      get me() { return members.get(c.user.self.id); },
      async setCustomMatchmakingKey(k) { p.meta['Default:CustomMatchKey_s'] = k; },
      async invite(id) {
        if (members.has(id)) throw Object.assign(new Error('drin'), { constructor: { name: 'PartyAlreadyJoinedError' } });
        if (!id.startsWith('dead')) setTimeout(() => { if (c.party === p) { members.set(id, { id }); c.emit('party:member:joined', { id }); } }, MS);
      },
      async promote(id) { setTimeout(() => { p.leaderId = id; }, 300); },
      async leave() { members.delete(c.user.self.id); c.party = undefined; },
    };
    c.party = p;
  };
  c.getRawFortniteParty = async () => ({ id: c.party?.id, meta: c.party?.meta ?? {} });
  return c;
}
