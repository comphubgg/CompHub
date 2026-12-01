// node --test scripts/test/freundAnnahme.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { anzunehmen, freigabenAus, annahmeDurchgang } from '../../lib/freundAnnahme.mjs';

const A = 'bf9a368f3ff64e16a045b46fca537627';
const B = 'e229c47ae9d74c519e2c005b0ab0fc2d';
const ICH = '8224fc7512ad42818f381e262e4a6a2b';

test('freigabenAus: Objekt oder Liste, Bindestriche und Grossbuchstaben, Unsinn faellt weg', () => {
  assert.deepEqual([...freigabenAus({ ids: [A.toUpperCase(), 'quatsch', null] })], [A]);
  const mitStrich = `${B.slice(0, 8)}-${B.slice(8, 12)}-${B.slice(12, 16)}-${B.slice(16, 20)}-${B.slice(20)}`;
  assert.deepEqual([...freigabenAus([mitStrich])], [B]);
  assert.equal(freigabenAus(undefined).size, 0);
});

test('anzunehmen: nur freigegebene, nie das eigene Konto, keine Doppelten', () => {
  const frei = new Set([A, ICH]);
  const eingehend = [{ accountId: A }, { accountId: A }, { accountId: B }, { accountId: ICH }, { accountId: 'x' }, {}];
  assert.deepEqual(anzunehmen(eingehend, frei, ICH), [A]);
  assert.deepEqual(anzunehmen(null, frei, ICH), []);
});

test('annahmeDurchgang: holt incoming, nimmt nur Freigegebene an, laesst den Rest liegen', async () => {
  const aufrufe = [];
  const holen = async (url, opt = {}) => {
    aufrufe.push(`${opt.method ?? 'GET'} ${url}`);
    if (url.endsWith('/incoming')) return { ok: true, status: 200, json: async () => [{ accountId: A }, { accountId: B }] };
    return { ok: true, status: 204, json: async () => ({}) };
  };
  const r = await annahmeDurchgang({ konto: ICH, token: 'bearer t', freigaben: new Set([A]), holen, basis: 'https://f' });
  assert.deepEqual(r, { angenommen: [A], liegen: 1, fehler: null });
  assert.deepEqual(aufrufe, [`GET https://f/${ICH}/incoming`, `POST https://f/${ICH}/friends/${A}`]);
});

test('annahmeDurchgang: Fehler von Epic wird gemeldet, nichts angenommen', async () => {
  const holen = async () => ({ ok: false, status: 403, json: async () => ({}) });
  const r = await annahmeDurchgang({ konto: ICH, token: 't', freigaben: new Set([A]), holen, basis: 'https://f' });
  assert.equal(r.angenommen.length, 0);
  assert.match(r.fehler, /incoming HTTP 403/);
});

test('anfrageErgebnis: Epics Fehlercodes werden zu lesbaren Staenden', async () => {
  const { anfrageErgebnis } = await import('../../lib/freundAnnahme.mjs');
  assert.equal(anfrageErgebnis(204), 'sent');
  assert.equal(anfrageErgebnis(429), 'rate-limited');
  assert.equal(anfrageErgebnis(409, 'errors.com.epicgames.friends.friend_request_already_sent'), 'already pending');
  assert.equal(anfrageErgebnis(409, 'errors.com.epicgames.friends.duplicate_friendship'), 'already friend');
  assert.equal(anfrageErgebnis(403, 'errors.com.epicgames.friends.cannot_friend_due_to_target_settings'), 'requests not allowed');
  assert.equal(anfrageErgebnis(400, 'errors.com.epicgames.friends.inviter_friendships_limit_exceeded'), 'friend list full');
  assert.equal(anfrageErgebnis(404, 'errors.com.epicgames.account.account_not_found'), 'account not found');
  assert.equal(anfrageErgebnis(500, ''), 'error');
});

test('zielStand: Freund, offen, abgelehnt/zurueckgezogen, wartend', async () => {
  const { zielStand } = await import('../../lib/freundAnnahme.mjs');
  const freunde = new Set([A]); const offen = new Set([B]);
  assert.equal(zielStand(A, { freunde, offen, anfrage: { status: 204 } }), 'accepted');
  assert.equal(zielStand(A, { freunde, offen, anfrage: null }), 'friend');
  assert.equal(zielStand(B, { freunde, offen, anfrage: { status: 204 } }), 'pending');
  assert.equal(zielStand(ICH, { freunde, offen, anfrage: { status: 204 } }), 'declined/withdrawn');
  assert.equal(zielStand(ICH, { freunde, offen: null, anfrage: { status: 204 } }), 'pending');
  assert.equal(zielStand(ICH, { freunde, offen, anfrage: { status: 403, code: 'cannot_friend_due_to_target_settings' } }), 'requests not allowed');
  assert.equal(zielStand(ICH, { freunde, offen, anfrage: null }), 'queued');
});
