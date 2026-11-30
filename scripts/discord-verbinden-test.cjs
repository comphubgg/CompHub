// Test fuer die Kategorie CONNECT ACCOUNT und "My stats" / /stats (lib/discordVerbinden, lib/discordProfil, app/api/discord/interaktion, die Rueckwege von
// Discord und Twitch) - ohne Netz: Discord, Twitch und Epic werden ersetzt, die Stats-Einbettung laeuft mit echten Antworten der Seite
// (scripts/fixtures/discord-profil: ein Profi, ein privates Konto, ein Casual-Konto - geholt am 30.11.2026).
//   node scripts/discord-verbinden-test.cjs
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'comphub-verbinden-'));
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const oeffentlichHex = publicKey.export({ format: 'der', type: 'spki' }).subarray(12).toString('hex');
Object.assign(process.env, {
  COMPHUB_DATEN: daten, COMPHUB_KEIN_HINTERGRUND: '1', AUTH_COOKIE_SECRET: 'test-geheimnis', NODE_ENV: 'test',
  TWITCH_CLIENT_ID: 'tw-client', TWITCH_CLIENT_SECRET: 'tw-secret', DISCORD_CLIENT_ID: 'dc-client', DISCORD_CLIENT_SECRET: 'dc-secret',
  DISCORD_PUBLIC_KEY: oeffentlichHex,
});
delete process.env.LINK_SECRET; delete process.env.DISCORD_BOT_TOKEN; delete process.env.DATEN_TOKEN; delete process.env.COMPHUB_ABLAGE;
const jiti = require('jiti')(__filename, { alias: { '@': path.join(__dirname, '..') }, interopDefault: true });
// Wie im Next-Server: AsyncLocalStorage global, sonst laesst sich der Arbeitsstand fuer after() nicht setzen.
globalThis.AsyncLocalStorage = require('async_hooks').AsyncLocalStorage;
const { workAsyncStorage } = require('next/dist/server/app-render/work-async-storage.external');

let fehler = 0;
const pruef = (name, ok, extra = '') => { console.log(`${ok ? 'OK  ' : 'FEHL'} ${name}${extra ? ` - ${extra}` : ''}`); if (!ok) fehler += 1; };

// Netz ersetzen: Twitch, Discord-OAuth, Discord-Webhook (Nachtrag), sonst 404.
const DISCORD = '123456789012345678';
const nachtraege = [];
let discordNutzer = { id: DISCORD, username: 'tester', global_name: 'Tester', email: 'tester@example.com', verified: true };
global.fetch = async (url, init) => {
  const u = String(url);
  if (u === 'https://id.twitch.tv/oauth2/token') return new Response(JSON.stringify({ access_token: 'tw-tok' }), { status: 200 });
  if (u === 'https://api.twitch.tv/helix/users') return new Response(JSON.stringify({ data: [{ id: '4711', login: 'comphub_tester', display_name: 'CompHub_Tester' }] }), { status: 200 });
  if (u === 'https://discord.com/api/oauth2/token') return new Response(JSON.stringify({ access_token: 'dc-tok' }), { status: 200 });
  if (u === 'https://discord.com/api/users/@me') return new Response(JSON.stringify(discordNutzer), { status: 200 });
  if (u.includes('/webhooks/') && init?.method === 'PATCH') { nachtraege.push(JSON.parse(String(init.body))); return new Response('{}', { status: 200 }); }
  if (global.__gilde && u.startsWith('https://discord.com/api/v10/')) return gildeAntwort(u.slice('https://discord.com/api/v10'.length), init?.method ?? 'GET', init?.body ? JSON.parse(String(init.body)) : null);
  return new Response('{}', { status: 404 });
};

/*
 * Ein kleiner Discord-Server im Speicher (nur fuer den Aufbau der Kategorie und die Emojis): Kanaele, Rollen, Nachrichten, Anwendungs-Emojis.
 * Jeder Aufruf landet in g.log - so laesst sich pruefen, was geloescht oder neu angelegt wurde.
 */
let naechsteId = 5000;
function gildeAntwort(weg, art, koerper) {
  const g = global.__gilde;
  g.log.push(`${art} ${weg}`);
  const json = (x, status = 200) => new Response(x === null ? null : JSON.stringify(x), { status });
  const S = g.server;
  let m;
  if (weg === '/users/@me' && art === 'GET') return json({ id: 'bot1' });
  if (weg === '/applications/@me') return json({ id: 'app1' });
  if (weg === '/applications/app1/emojis' && art === 'GET') return json({ items: g.emojis });
  if (weg === '/applications/app1/emojis' && art === 'POST') { const e = { id: String(naechsteId++), name: koerper.name, bild: koerper.image.slice(0, 40) }; g.emojis.push(e); return json(e, 201); }
  if (weg === `/guilds/${S}/members/bot1`) return json({ roles: ['r-bot'] });
  if (weg === `/guilds/${S}/roles` && art === 'GET') return json(g.rollen);
  if (weg === `/guilds/${S}/roles` && art === 'POST') { const r = { id: String(naechsteId++), name: koerper.name, position: 1, permissions: '0' }; g.rollen.push(r); return json(r); }
  if (weg === `/guilds/${S}/channels` && art === 'GET') return json(g.kanaele);
  if (weg === `/guilds/${S}/channels` && art === 'POST') { const k = { id: String(naechsteId++), position: 99, ...koerper }; g.kanaele.push(k); return json(k, 201); }
  if (weg === `/guilds/${S}/channels` && art === 'PATCH') { for (const x of koerper) Object.assign(g.kanaele.find((k) => k.id === x.id) ?? {}, x); return json(null, 204); }
  if ((m = /^\/channels\/(\d+)$/.exec(weg))) {
    const k = g.kanaele.find((x) => x.id === m[1]);
    if (!k) return json({ message: 'Unknown Channel' }, 404);
    if (art === 'DELETE') { g.kanaele = g.kanaele.filter((x) => x !== k); return json(k); }
    if (art === 'PATCH') { Object.assign(k, koerper); return json(k); }
  }
  if ((m = /^\/channels\/(\d+)\/messages$/.exec(weg)) && art === 'POST') { const n = { id: String(naechsteId++), kanal: m[1], ...koerper }; g.nachrichten.push(n); return json(n); }
  if ((m = /^\/channels\/(\d+)\/messages\/(\d+)$/.exec(weg)) && art === 'PATCH') {
    const n = g.nachrichten.find((x) => x.id === m[2] && x.kanal === m[1]);
    if (!n) return json({ message: 'Unknown Message' }, 404);
    Object.assign(n, koerper); return json(n);
  }
  if (/\/pins\//.test(weg)) return json(null, 204);
  if (/\/messages\?limit=/.test(weg)) return json([]);
  return json({ message: 'nicht nachgebaut' }, 404);
}

/** Eine Route so aufrufen, wie Next es tut: mit einem Arbeitsstand, in dem after() Aufgaben sammelt. */
async function imAufruf(f) {
  const aufgaben = [];
  const r = await workAsyncStorage.run({ afterContext: { after: (t) => aufgaben.push(t) } }, f);
  return { r, aufgaben };
}

(async () => {
  const P = jiti('../lib/discordProfil.ts');
  const K = jiti('../lib/discordEpicKonto.ts');
  const konten = jiti('../lib/konten.ts');
  const { NextRequest } = jiti('next/server');

  /* ---------------------------------------------------------------- Stats-Einbettung mit echten Antworten */
  const lade = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/discord-profil', `${n}.json`), 'utf8'));
  const jetzt = Date.UTC(2026, 10, 30, 12);
  const grenzen = (a, name) => {
    const e = a.embeds[0];
    const laenge = (e.title ?? '').length + (e.description ?? '').length + (e.footer?.text ?? '').length
      + (e.fields ?? []).reduce((s, f) => s + f.name.length + f.value.length, 0);
    pruef(`${name}: Discord-Grenzen (Titel <= 256, Felder <= 25, Wert <= 1024, gesamt <= 6000)`,
      (e.title ?? '').length <= 256 && (e.fields ?? []).length <= 25 && (e.fields ?? []).every((f) => f.value.length <= 1024 && f.value.length > 0) && laenge <= 6000, `${laenge} Zeichen`);
  };
  const feld = (a, n) => a.embeds[0].fields.find((f) => f.name === n)?.value;

  {
    const f = lade('peterbot');
    const a = P.profilEinbettung({ epicId: f.fn.konto.id, epicName: f.fn.konto.name, fn: f.fn, szene: f.szene, pr: f.pr }, jetzt);
    const e = a.embeds[0];
    console.log('\n--- Profi (Peterbot) ---\n' + JSON.stringify(a, null, 1).slice(0, 2500));
    pruef('Profi: Titel mit Flagge und Anzeigename', e.title === '🇺🇸 Peterbot', e.title);
    pruef('Profi: Epic-Name genannt (heisst bei Epic anders)', e.description.includes('Epic: **jason bournе**'));
    pruef('Profi: Level und Saisonname', e.description.includes('Level **206** · Treasure Hunters (season 43)'), e.description.split('\n')[1]);
    pruef('Profi: Ranked BR Unreal mit Platz', /\*\*Battle Royale\*\* · Unreal #1,313/.test(feld(a, 'Ranked · this season')), feld(a, 'Ranked · this season'));
    pruef('Profi: "(combined)" nicht im Titel', !/combined/i.test(feld(a, 'Ranked · this season')));
    const g = f.fn.stats.gesamt;
    pruef('Profi: Siege', feld(a, 'Wins') === g.wins.toLocaleString('en-US'), feld(a, 'Wins'));
    pruef('Profi: Siegquote', feld(a, 'Win rate') === `${g.winrate.toFixed(1)}%`, feld(a, 'Win rate'));
    pruef('Profi: K/D', feld(a, 'K/D') === g.kd.toFixed(2), feld(a, 'K/D'));
    pruef('Profi: Matches', feld(a, 'Matches') === '45,627', feld(a, 'Matches'));
    pruef('Profi: Spielzeit in Stunden', feld(a, 'Playtime') === `${Math.round(g.minutesplayed / 60).toLocaleString('en-US')} h`, feld(a, 'Playtime'));
    // Preisgeld unabhaengig nachgerechnet (Rechnung von app/player/[id] karrierePreisgeld).
    const alle = [...f.szene.verlauf, ...f.szene.epicZeilen];
    let soll = alle.reduce((s, z) => s + (z.verdienst > 0 ? z.verdienst : 0), 0);
    for (const l of f.szene.lan) {
      const kern = (l.fenster ?? '').split('_')[0];
      if (l.betrag > 0 && !(kern && alle.some((z) => z.verdienst > 0 && z.windowId.split('_')[0] === kern))) soll += l.betrag;
    }
    let jahr = alle.filter((z) => z.verdienst > 0 && z.datum && new Date(z.datum).getUTCFullYear() === 2026).reduce((s, z) => s + z.verdienst, 0);
    // LAN 2026 (Datum oder Jahr im Namen), sofern nicht schon ueber den Verlauf gezaehlt.
    for (const l of f.szene.lan) {
      const kern = (l.fenster ?? '').split('_')[0];
      if (kern && alle.some((z) => z.verdienst > 0 && z.windowId.split('_')[0] === kern)) continue;
      if (l.betrag > 0 && (l.datum ? new Date(l.datum).getUTCFullYear() === 2026 : /2026/.test(l.name))) jahr += l.betrag;
    }
    const c = feld(a, 'Competitive');
    pruef('Profi: Preisgeld gesamt wie die Profilseite', c.includes(`**$${soll.toLocaleString('en-US')}**`), `${soll} | ${c.split('\n')[0]}`);
    pruef('Profi: Preisgeld 2026', jahr > 0 && c.includes(`**$${jahr.toLocaleString('en-US')}** in 2026`), String(jahr));
    pruef('Profi: Events und beste Platzierung', /🏆 \*\*118\*\* events · best \*\*#1\*\* /.test(c), c.split('\n')[1]);
    pruef('Profi: Power Ranking', c.includes('Power Ranking **#9** (38,065 pts)'));
    pruef('Profi: Knopf zum Profil (/player/<id>)', a.components[0].components[0].url === 'https://www.thecomphub.com/player/45ce4565b6db452c9419119b12e7eac3' && a.components[0].components[0].label === 'Full profile on thecomphub.com');
    grenzen(a, 'Profi');
  }
  {
    const f = lade('privat');
    const a = P.profilEinbettung({ epicId: f.fn.konto.id, epicName: f.fn.konto.name, fn: f.fn, szene: f.szene, pr: f.pr }, jetzt);
    console.log('\n--- Privat ---\n' + JSON.stringify(a, null, 1));
    pruef('Privat: Hinweis "Stats are private"', a.embeds[0].description.includes('Stats are private'));
    pruef('Privat: keine Lifetime-Felder', !feld(a, 'Wins') && !feld(a, 'Lifetime'));
    pruef('Privat: Ranked-Feld da (ohne Spiele)', feld(a, 'Ranked · this season') === 'No ranked games this season.');
    pruef('Privat: kein Profil-Knopf (kein Competitive-Spieler)', a.components.length === 0 && !a.embeds[0].url);
    grenzen(a, 'Privat');
  }
  {
    const f = lade('casual');
    const a = P.profilEinbettung({ epicId: f.fn.konto.id, epicName: f.fn.konto.name, fn: f.fn, szene: f.szene, pr: f.pr }, jetzt);
    console.log('\n--- Casual ---\n' + JSON.stringify(a, null, 1));
    pruef('Casual: Level mit Saisonnummer', a.embeds[0].description.includes('Level **16** · season 39'));
    pruef('Casual: Lifetime-Felder', Boolean(feld(a, 'Wins') && feld(a, 'K/D') && feld(a, 'Playtime')));
    pruef('Casual: kein Competitive-Feld, kein Knopf', !feld(a, 'Competitive') && a.components.length === 0);
    grenzen(a, 'Casual');
  }
  {
    const a = P.profilEinbettung({ epicId: 'a'.repeat(32), epicName: 'Niemand', fn: null, fnFehler: 'Epic weg', szene: null, pr: null }, jetzt);
    pruef('Epic antwortet nicht: ein Satz statt leerer Werte', a.embeds[0].description.includes('not available right now'));
  }
  {
    const t0 = 1_000_000;
    pruef('Bremse: erste Anfrage frei', P.wartenNoch('u1', t0) === 0);
    pruef('Bremse: nach 3 s noch 7 s', P.wartenNoch('u1', t0 + 3_000) === 7);
    pruef('Bremse: nach 10 s wieder frei', P.wartenNoch('u1', t0 + 10_001) === 0);
    pruef('Bremse: je Nutzer', P.wartenNoch('u2', t0 + 3_000) === 0);
  }

  /* ---------------------------------------------------------------- Interaktionen: Unterschrift, PING, Knoepfe, /stats */
  const route = jiti('../app/api/discord/interaktion/route.ts');
  const schick = async (koerper, { unterschrift = true, zeit = Math.floor(Date.now() / 1000) } = {}) => {
    const roh = JSON.stringify(koerper);
    const sig = unterschrift ? crypto.sign(null, Buffer.from(String(zeit) + roh), privateKey).toString('hex') : '00'.repeat(64);
    return imAufruf(() => route.POST(new NextRequest('https://www.thecomphub.com/api/discord/interaktion', {
      method: 'POST', body: roh, headers: { 'x-signature-ed25519': sig, 'x-signature-timestamp': String(zeit), 'content-type': 'application/json' },
    })));
  };
  {
    const { r } = await schick({ type: 1 });
    pruef('PING mit gueltiger Unterschrift: { type: 1 }', r.status === 200 && (await r.json()).type === 1);
    const f = await schick({ type: 1 }, { unterschrift: false });
    pruef('PING mit falscher Unterschrift: 401', f.r.status === 401);
    const alt = await schick({ type: 1 }, { zeit: Math.floor(Date.now() / 1000) - 3600 });
    pruef('PING zu alt: 401', alt.r.status === 401);
  }
  const SERVER = jiti('../lib/discord.ts').discordIntern.SERVER;
  const mitglied = { user: { id: DISCORD, username: 'tester' }, roles: [] };
  const knopf = (custom_id) => schick({ type: 3, application_id: 'app', token: 'tok', guild_id: SERVER, member: mitglied, data: { custom_id } });
  {
    const { r, aufgaben } = await knopf('verify:start');
    const j = await r.json();
    pruef('verify:start: nur fuer ihn, Link zu Epic', j.type === 4 && j.data.flags === 64 && /api\/auth\/epic\/authorize\?discord=/.test(j.data.components[0].components[0].url));
    pruef('Interaktion im Server: Rollen-Abgleich nach der Antwort eingeplant', aufgaben.length === 1);
    const k = await (await knopf('konto:verbinden')).r.json();
    const url = k.data.components[0].components[0].url;
    pruef('konto:verbinden: persoenlicher Link /api/discord/verbinden/<Inhalt>/<Sig>', k.data.flags === 64 && /^https:\/\/www\.thecomphub\.com\/api\/discord\/verbinden\/[\w-]+\/[\w-]+$/.test(url), url);
    const t = await (await knopf('twitch:start')).r.json();
    pruef('twitch:start: Link zu Twitch', /api\/auth\/twitch\/authorize\?discord=/.test(t.data.components[0].components[0].url));
    const m = await (await knopf('konto:ich')).r.json();
    const felder = m.data.embeds[0].fields.map((x) => `${x.name}: ${x.value}`).join(' | ');
    pruef('konto:ich: CompHub, Epic, Twitch - nichts verknuepft', /CompHub account: ❌/.test(felder) && /Epic Games: ❌/.test(felder) && /Twitch: ❌/.test(felder), felder);
    const v = await (await knopf('verify:ich')).r.json();
    pruef('verify:ich (alter Aushang): zeigt "Your account"', v.data.embeds[0].title === '👤 Your account');
  }
  {
    const s1 = await knopf('konto:stats');
    const j1 = await s1.r.json();
    pruef('My stats: sofort bestaetigt (Typ 5, nur fuer ihn)', j1.type === 5 && j1.data.flags === 64);
    for (const a of s1.aufgaben) await a();
    const n = nachtraege.pop();
    pruef('My stats ohne Epic: Hinweis auf Verify with Epic Games', /Verify with Epic Games/.test(n?.content ?? ''), n?.content);
    const s2 = await knopf('konto:stats');
    const j2 = await s2.r.json();
    pruef('My stats zweimal in 10 s: gebremst', j2.type === 4 && /every 10 seconds/.test(j2.data.content));
  }
  {
    const befehl = (opts) => schick({ type: 2, application_id: 'app', token: 'tok2', guild_id: SERVER, channel: { name: 'general' }, member: { user: { id: '223456789012345678' }, roles: [] }, data: { name: 'stats', options: opts } });
    const a = await (await befehl([{ name: 'only_me', value: true }])).r.json();
    pruef('/stats only_me: Typ 5 mit flags 64 (ueberall, nicht nur #check-stats)', a.type === 5 && a.data.flags === 64, JSON.stringify(a));
    await new Promise((w) => setTimeout(w, 10));
    const b = await schick({ type: 2, application_id: 'app', token: 'tok3', guild_id: SERVER, channel: { name: 'general' }, member: { user: { id: '323456789012345678' }, roles: [] }, data: { name: 'stats', options: [{ name: 'player', value: 'x' }] } });
    const bj = await b.r.json();
    pruef('/stats ohne only_me: Typ 5 fuer alle sichtbar', bj.type === 5 && !bj.data.flags, JSON.stringify(bj));
    for (const t of b.aufgaben) await t();
    const n = nachtraege.pop();
    pruef('/stats player:x (ein Zeichen): Satz statt Fehler', /at least two letters/.test(n?.content ?? ''), n?.content);
  }

  /* ---------------------------------------------------------------- Twitch: Hin- und Rueckweg mit Discord-Marke */
  const twA = jiti('../app/api/auth/twitch/authorize/route.ts');
  const twC = jiti('../app/api/auth/twitch/callback/route.ts');
  const kekse = (o) => Object.entries(o).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ');
  {
    const marke = K.verlinkeMarke(DISCORD);
    const a = await twA.GET(new NextRequest(`https://www.thecomphub.com/api/auth/twitch/authorize?discord=${encodeURIComponent(marke)}`));
    pruef('Twitch authorize mit Marke: twitch_oauth_art=discord', a.cookies.get('twitch_oauth_art')?.value === 'discord' && a.cookies.get('twitch_discord')?.value === marke);
    const a2 = await twA.GET(new NextRequest('https://www.thecomphub.com/api/auth/twitch/authorize?discord=kaputt.xx', { headers: { cookie: 'twitch_oauth_art=discord' } }));
    pruef('Twitch authorize mit falscher Marke: alter Merker weggeraeumt', a2.cookies.get('twitch_oauth_art')?.value === '');
    const state = a.cookies.get('twitch_oauth_state').value;
    const rueck = (m) => twC.GET(new NextRequest(`https://www.thecomphub.com/api/auth/twitch/callback?code=c&state=${state}`, { headers: { cookie: kekse({ twitch_oauth_state: state, twitch_oauth_art: 'discord', twitch_discord: m }) } }));
    const c1 = await rueck(marke);
    const h1 = await c1.text();
    pruef('Twitch Rueckweg: Erfolgsseite "Twitch linked as CompHub_Tester"', c1.status === 200 && /Twitch linked as <b>CompHub_Tester<\/b>/.test(h1), `HTTP ${c1.status}`);
    pruef('Twitch Rueckweg: keine Anmeldung (kein Sitzungs-Cookie)', !c1.cookies.get('streamer_dashboard_konto')?.value);
    const tw = await K.twitchVon(DISCORD);
    pruef('Twitch an der Discord-Id gespeichert', tw?.twitchId === '4711' && tw?.login === 'comphub_tester');
    const c2 = await rueck(marke);
    pruef('Twitch: dieselbe Marke zweimal abgelehnt', c2.status === 400 && /already used/.test(await c2.text()));
    const c3 = await rueck(K.verlinkeMarke('999999999999999999'));
    pruef('Twitch: dasselbe Twitch-Konto fuer ein anderes Discord-Konto abgelehnt', c3.status === 400 && /already linked/.test(await c3.text()));
  }

  /* ---------------------------------------------------------------- CompHub-Konto verbinden */
  const verb = jiti('../app/api/discord/verbinden/[inhalt]/[sig]/route.ts');
  const dcA = jiti('../app/api/auth/discord/authorize/route.ts');
  const dcC = jiti('../app/api/auth/discord/callback/route.ts');
  const oeffne = (marke, cookie = '') => {
    const [inhalt, sig] = marke.split('.');
    return verb.GET(new NextRequest(`https://www.thecomphub.com/api/discord/verbinden/${inhalt}/${sig}`, { headers: cookie ? { cookie } : {} }), { params: Promise.resolve({ inhalt, sig }) });
  };
  {
    const m = K.verlinkeMarke(DISCORD);
    const r = await oeffne(m);
    const h = await r.text();
    pruef('Verbinden ohne Anmeldung: Auswahl mit "Continue with Discord" und Anmelden mit Ruecksprung', r.status === 200
      && h.includes(`/api/auth/discord/authorize?verbinden=${encodeURIComponent(m)}`) && h.includes(`/sign-in?weiter=${encodeURIComponent(`/api/discord/verbinden/${m.replace('.', '/')}`)}`));
    const weiter = `/api/discord/verbinden/${m.replace('.', '/')}`;
    pruef('Ruecksprung passt zur Pruefung der Anmeldeseite', /^\/[a-z0-9/_-]*$/i.test(weiter) && !weiter.startsWith('//'));
    const kaputt = await oeffne(`${m.split('.')[0]}.AAAA`);
    pruef('Verbinden mit falscher Unterschrift: "Link expired"', kaputt.status === 400 && /Link expired/.test(await kaputt.text()));

    // Angemeldet: ein Konto anlegen und mit Sitzung oeffnen.
    const neu = await konten.anlegen({ email: 'vorhanden@example.com', name: 'Vorhanden', passwort: 'Sehr-geheim-123' });
    const konto = neu.konto;
    const r2 = await oeffne(m, `streamer_dashboard_konto=${encodeURIComponent(konten.sitzungFuer(konto.id))}`);
    const h2 = await r2.text();
    pruef('Verbinden angemeldet: "Connected to <name>"', r2.status === 200 && /Connected to <b>Vorhanden<\/b>/.test(h2), `HTTP ${r2.status}`);
    pruef('Discord-Id am CompHub-Konto', (await konten.nachDienst('discord', DISCORD))?.id === konto.id);
    const r3 = await oeffne(m, `streamer_dashboard_konto=${encodeURIComponent(konten.sitzungFuer(konto.id))}`);
    pruef('Verbinden: Link nur einmal', r3.status === 400);
    const ich = await (await knopf('konto:ich')).r.json();
    const felder = ich.data.embeds[0].fields.map((x) => `${x.name}: ${x.value}`).join(' | ');
    pruef('My account danach: CompHub-Konto und Twitch verknuepft', /CompHub account: ✅ \*\*Vorhanden\*\*/.test(felder) && /Twitch: ✅ \*\*CompHub_Tester\*\*/.test(felder), felder);
    pruef('My account: Knopf "Unlink Twitch"', ich.data.components[1].components.some((x) => x.custom_id === 'twitch:weg'));
  }
  {
    // Nicht angemeldet, "Continue with Discord": falsches Discord-Konto, dann richtiges ohne CompHub-Konto (wird angelegt, angemeldet).
    const NEU = '423456789012345678';
    const m = K.verlinkeMarke(NEU);
    const a = await dcA.GET(new NextRequest(`https://www.thecomphub.com/api/auth/discord/authorize?verbinden=${encodeURIComponent(m)}`));
    pruef('Discord authorize mit Marke: discord_oauth_art=verbinden-discord', a.cookies.get('discord_oauth_art')?.value === 'verbinden-discord' && a.cookies.get('discord_verbinden')?.value === m);
    const state = a.cookies.get('discord_oauth_state').value;
    const rueck = () => dcC.GET(new NextRequest(`https://www.thecomphub.com/api/auth/discord/callback?code=c&state=${state}`, { headers: { cookie: kekse({ discord_oauth_state: state, discord_oauth_art: 'verbinden-discord', discord_verbinden: m }) } }));
    discordNutzer = { id: '999', username: 'jemand', email: 'x@example.com', verified: true };
    const f = await rueck();
    pruef('Discord Rueckweg mit anderem Discord-Konto: abgelehnt', f.status === 400 && /Different Discord account/.test(await f.text()));
    discordNutzer = { id: NEU, username: 'neuling', global_name: 'Neuling', email: 'neuling@example.com', verified: true };
    const ok = await rueck();
    const h = await ok.text();
    pruef('Discord Rueckweg: Konto angelegt und verbunden', ok.status === 200 && /Connected to <b>Neuling<\/b>/.test(h), `HTTP ${ok.status}`);
    pruef('Discord Rueckweg: angemeldet (Sitzungs-Cookie)', !!ok.cookies.get('streamer_dashboard_konto')?.value);
    pruef('Discord Rueckweg: Merker weggeraeumt', ok.cookies.get('discord_oauth_art')?.value === '' && ok.cookies.get('discord_verbinden')?.value === '');
    pruef('Neues Konto traegt die Discord-Id', (await konten.nachDienst('discord', NEU))?.name === 'Neuling');
  }
  {
    const r = await knopf('twitch:weg');
    const j = await r.r.json();
    pruef('Unlink Twitch: von Discord und vom Konto', /unlinked/.test(j.data.content) && !(await K.twitchVon(DISCORD)) && !(await konten.nachDienst('twitch', '4711')), j.data.content);
  }

  /* ---------------------------------------------------------------- Kategorie CONNECT ACCOUNT aufbauen (zweimal), Logos als Emojis */
  {
    const V = jiti('../lib/discordVerbinden.ts');
    const S = jiti('../lib/discord.ts').discordIntern.SERVER;
    process.env.DISCORD_BOT_TOKEN = 'test-token';
    global.__gilde = {
      server: S, log: [], emojis: [], nachrichten: [],
      rollen: [{ id: S, name: '@everyone', position: 0, permissions: '0' }, { id: 'r-bot', name: 'CompHub', position: 10, permissions: String(0x10000000 | 0x10 | 0x8000000) }],
      kanaele: [
        { id: '100', name: 'WELCOME', type: 4, position: 0 }, { id: '101', name: '👋-welcome', type: 0, parent_id: '100' },
        { id: '200', name: 'COMMUNITY', type: 4, position: 1 }, { id: '201', name: '📈-check-stats', type: 0, parent_id: '200' },
        { id: '300', name: 'connect-account', type: 0, parent_id: '100' }, { id: '400', name: 'general', type: 0, parent_id: '200' },
        { id: '401', name: 'my-account', type: 0, parent_id: '200' },
      ],
    };
    const g = global.__gilde;
    // So stand es nach dem ersten Stand (ein Kanal #connect-account, gemerkt).
    await V.aendereStand((x) => { x.kanal = '300'; x.nachrichten = { konto: '301' }; });

    const e = await V.emojisHochladen();
    console.log('\n--- Upload brand emojis ---\n' + e.text);
    pruef('Emojis: Twitch-Glitch und CompHub-Logo hochgeladen, Epic ohne offizielle Datei -> Unicode', g.emojis.map((x) => x.name).sort().join(',') === 'comphub,twitch' && /epic: no official logo file/.test(e.text));
    pruef('Emojis: Twitch-Datei unveraendert (PNG, wie im Markenpaket)', g.emojis.find((x) => x.name === 'twitch').bild.startsWith('data:image/png;base64,iVBOR'));

    const r1 = await V.kategorieAufbauen();
    console.log('\n--- Rebuild connect category (1) ---\n' + r1.text);
    const kat = g.kanaele.find((k) => k.type === 4 && k.name === V.KATEGORIE_NAME);
    pruef('Kategorie angelegt, gleich unter der Welcome-Kategorie', !!kat && [...g.kanaele].filter((k) => k.type === 4).sort((a, b) => a.position - b.position).map((k) => k.id).join(',') === `100,${kat.id},200`);
    const everyone = kat.permission_overwrites.find((o) => o.id === S);
    pruef('Kategorie: @everyone sieht und liest, schreibt nicht', (BigInt(everyone.allow) & 0x10400n) === 0x10400n && (BigInt(everyone.deny) & 0x800n) === 0x800n);
    pruef('Kategorie: der Bot darf schreiben', kat.permission_overwrites.some((o) => o.id === 'bot1' && (BigInt(o.allow) & 0x800n) === 0x800n));
    const inKat = g.kanaele.filter((k) => k.parent_id === kat.id).sort((a, b) => a.position - b.position);
    pruef('Fuenf Kanaele in Reihenfolge, #check-stats wiederverwendet (nicht doppelt)', inKat.map((k) => k.name).join(',') === 'comphub-account,epic-games,twitch,my-account,📈-check-stats', inKat.map((k) => k.name).join(','));
    pruef('#check-stats: Name und Rechte unveraendert, nur verschoben', g.kanaele.find((k) => k.id === '201').name === '📈-check-stats' && !g.kanaele.find((k) => k.id === '201').permission_overwrites);
    pruef('Alter Einzelkanal (gemerkte Id) geloescht', !g.kanaele.some((k) => k.id === '300') && g.log.includes('DELETE /channels/300'));
    pruef('Nichts anderes geloescht (#general, fremdes #my-account ausserhalb bleiben)', g.log.filter((z) => z.startsWith('DELETE')).length === 1 && g.kanaele.some((k) => k.id === '400') && g.kanaele.some((k) => k.id === '401'));
    pruef('Je Kanal ein Aushang', g.nachrichten.length === 5 && new Set(g.nachrichten.map((n) => n.kanal)).size === 5);
    const post = (name) => g.nachrichten.find((n) => n.kanal === g.kanaele.find((k) => k.parent_id === kat.id && k.name === name).id);
    const knopfVon = (name) => post(name).components[0].components[0];
    pruef('Knopf Twitch mit Glitch-Emoji', knopfVon('twitch').emoji.id === g.emojis.find((x) => x.name === 'twitch').id && knopfVon('twitch').custom_id === 'twitch:start');
    pruef('Knopf CompHub mit Logo-Emoji', knopfVon('comphub-account').emoji.id === g.emojis.find((x) => x.name === 'comphub').id);
    pruef('Knopf Epic mit Unicode-Ersatz', knopfVon('epic-games').emoji.name === '✅' && !knopfVon('epic-games').emoji.id);
    const st = await V.liesStand();
    pruef('#my-account verweist per <#id> auf die anderen Kanaele', post('my-account').embeds[0].description.includes(`<#${st.kanaele.konto}>`) && post('my-account').embeds[0].description.includes(`<#${st.kanaele.epic}>`));
    pruef('#check-stats: "My stats" und /stats erklaert', knopfVon('📈-check-stats').custom_id === 'konto:stats' && /\/stats player:/.test(post('📈-check-stats').embeds[0].description));
    pruef('Stand: alter Kanal vergessen, neue Ids gemerkt', !st.kanal && Object.keys(st.kanaele).length === 5 && Object.keys(st.posts).length === 5);
    pruef('verweis("epic") ist eine Kanal-Erwaehnung', (await V.verweis('epic')) === `<#${st.kanaele.epic}>`);

    // Zweiter Lauf: alles bearbeitet, nichts neu, nichts geloescht. Dazu umbenannt in Discord - die gemerkte Id zaehlt.
    g.kanaele.find((k) => k.id === st.kanaele.twitch).name = '🟣-twitch-streamers';
    const vorher = { kanaele: g.kanaele.length, nachrichten: g.nachrichten.length };
    g.log = [];
    const r2 = await V.kategorieAufbauen();
    console.log('\n--- Rebuild connect category (2) ---\n' + r2.text.split('\n').slice(0, 3).join('\n'));
    pruef('Zweiter Lauf: keine neuen Kanaele, keine neuen Nachrichten, nichts geloescht', g.kanaele.length === vorher.kanaele && g.nachrichten.length === vorher.nachrichten && !g.log.some((z) => z.startsWith('DELETE') || /POST \/(guilds\/\d+\/channels|channels\/\d+\/messages)$/.test(z)), g.log.filter((z) => !z.startsWith('GET')).join(' | '));
    pruef('Zweiter Lauf: umbenannter Kanal bleibt (gemerkte Id)', g.kanaele.find((k) => k.id === st.kanaele.twitch).name === '🟣-twitch-streamers' && r2.text.includes('5 posts updated, 0 posted.'));
    const e2 = await V.emojisHochladen();
    pruef('Emojis zweimal: nichts doppelt hochgeladen', g.emojis.length === 2 && /already uploaded/.test(e2.text));

    // Hand heben ohne Verifizierung: der Text verweist auf die Kanaele.
    const hand = await schick({ type: 3, application_id: 'app', token: 'tok-hand', guild_id: S, member: { user: { id: '523456789012345678' }, roles: [] }, data: { custom_id: 'cup:hand' } });
    for (const t of hand.aufgaben) await t().catch(() => null);
    const n = nachtraege.pop();
    pruef('Hand heben ohne Konto: Verweis auf <#comphub-account> und <#epic-games>', (n?.content ?? '').includes(`<#${st.kanaele.konto}>`) && (n?.content ?? '').includes(`<#${st.kanaele.epic}>`), n?.content);
    delete global.__gilde; delete process.env.DISCORD_BOT_TOKEN;
  }

  fs.rmSync(daten, { recursive: true, force: true });
  console.log(fehler ? `\n${fehler} FEHLER` : '\nAlle Pruefungen bestanden.');
  process.exit(fehler ? 1 : 0);
})().catch((e) => { console.error('Abbruch', e); process.exit(1); });
