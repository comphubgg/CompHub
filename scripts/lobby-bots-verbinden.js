// Alle Lobby-Bot-Konten (CompHub1 ... CompHub10) auf einmal verbinden - auf dem PC des Betreibers (Windows), einmalig.
//
//   node scripts/lobby-bots-verbinden.js                 Bots 1 bis 10
//   node scripts/lobby-bots-verbinden.js --von 3 --bis 5 nur Bots 3, 4, 5
//   node scripts/lobby-bots-verbinden.js --neu 4         Bot 4 neu verbinden (auch wenn er schon in der Datei steht)
//   node scripts/lobby-bots-verbinden.js --datei pfad    andere Datei als lobby-bots.env
//
// Je Bot: ein privates Fenster (Edge InPrivate) mit der Epic-Anmeldung oeffnet sich, dort mit CompHubN anmelden, die Zeile mit dem
// "authorizationCode" kopieren und hier einfuegen. Das Programm prueft, dass es wirklich CompHubN ist, holt den Geraete-Zugang (device auth,
// derselbe Weg wie scripts/epic-login.js --lobby N) und schreibt die Zeile LOBBY_BOT_N=... in EINE Datei: lobby-bots.env im Projektordner
// (steht in .gitignore, kommt nie ins Repo). Auf dem Bildschirm steht nie etwas Geheimes, nur "CompHub3 ✓".
// Nochmal starten ist harmlos: wer schon in der Datei steht, wird uebersprungen.
// Danach: Datei per scp auf den Server, dort deploy/lobby-bots-installieren.sh (Anleitung: tools/lobby-bots-einrichten.md).

const fs = require('fs');
const path = require('path');

const CLIENT_ID = '3f69e56c7649492c8cc29f1af08a8a12';
const CLIENT_SECRET = 'b51ee9cb12234f50a69efa67ef53812e';
const BASIC = 'basic ' + Buffer.from(CLIENT_ID + ':' + CLIENT_SECRET).toString('base64');
const ACCOUNT = 'https://account-public-service-prod.ol.epicgames.com';
const CODE_URL = 'https://www.epicgames.com/id/api/redirect?clientId=' + CLIENT_ID + '&responseType=code';
const LOGIN_URL = 'https://www.epicgames.com/id/login?redirectUrl=' + encodeURIComponent(CODE_URL);

const ARG = process.argv.slice(2);
const zahl = (n, d) => { const i = ARG.indexOf(n); const v = i >= 0 ? parseInt(ARG[i + 1], 10) : NaN; return Number.isFinite(v) ? Math.max(1, Math.min(20, v)) : d; };
const NEU = zahl('--neu', 0);
const VON = NEU && !ARG.includes('--von') ? NEU : zahl('--von', 1);
const BIS = NEU && !ARG.includes('--bis') ? NEU : Math.max(VON, zahl('--bis', 10));
const DATEI = path.resolve(ARG.includes('--datei') ? ARG[ARG.indexOf('--datei') + 1] : path.join(process.cwd(), 'lobby-bots.env'));
const erwartet = (nr) => `CompHub${nr}`;
/** Die Nummer aus dem Anzeigenamen: "CompHub3", "CompHub 3", "CompHub_03" -> 3; sonst 0. */
const nummerAus = (name) => { const m = String(name || '').match(/^comphub[\s._-]*0*(\d{1,2})$/i); return m ? Number(m[1]) : 0; };

async function req(url, opts) {
  const res = await fetch(url, opts);
  const text = await res.text();
  let body; try { body = JSON.parse(text); } catch { body = text; }
  if (!res.ok) throw new Error('HTTP ' + res.status + ': ' + ((body && (body.errorMessage || body.errorCode)) || String(text).slice(0, 200)));
  return body;
}
const findeCode = (s) => { const m = String(s || '').match(/[0-9a-f]{32}/i); return m ? m[0] : null; };

/* ------------------------------------------------------------ die Datei */

/** -> Map nr -> { name, accountId, deviceId, zeile } */
function lesen() {
  const bots = new Map();
  let text = '';
  try { text = fs.readFileSync(DATEI, 'utf8'); } catch { return bots; }
  let name = null;
  for (const z of text.split(/\r?\n/)) {
    const k = z.match(/^#\s*Bot\s+(\d+):\s*(\S+)/);
    if (k) { name = { nr: Number(k[1]), name: k[2] }; continue; }
    const m = z.match(/^LOBBY_BOT_(\d+)=(\{.*\})\s*$/);
    if (!m) continue;
    const nr = Number(m[1]);
    try {
      const j = JSON.parse(m[2]);
      if (!/^[0-9a-f]{32}$/.test(j.accountId) || !j.deviceId || !j.secret) continue;
      bots.set(nr, { name: name && name.nr === nr ? name.name : erwartet(nr), accountId: j.accountId, deviceId: j.deviceId, zeile: z.trim() });
    } catch { /* kaputte Zeile: wird neu geholt */ }
  }
  return bots;
}

function schreiben(bots) {
  const zeilen = [
    '# Lobby-Bots fuer den Server (GEHEIM wie Passwoerter - nie teilen, nie ins Repo).',
    '# Erzeugt von scripts/lobby-bots-verbinden.js. Auf den Server: siehe tools/lobby-bots-einrichten.md.',
  ];
  for (const nr of [...bots.keys()].sort((a, b) => a - b)) zeilen.push(`# Bot ${nr}: ${bots.get(nr).name}`, bots.get(nr).zeile);
  fs.writeFileSync(DATEI + '.neu', zeilen.join('\n') + '\n', { mode: 0o600 });
  fs.renameSync(DATEI + '.neu', DATEI);
}

/** Konten, die nie ein Lobby-Bot sein duerfen: das des Betreibers und "comphub." (Match-ID-Finder). */
function verboten() {
  const ids = new Set();
  for (const f of ['epic-auth.json', 'epic-auth-bot.json']) {
    try { const j = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', f), 'utf8')); if (j.accountId) ids.add(String(j.accountId).toLowerCase()); } catch { /* fehlt */ }
  }
  return ids;
}

/* ------------------------------------------------------------ Epic */

function fensterOeffnen() {
  if (process.platform !== 'win32') { console.log('  Im privaten Fenster diese Adresse oeffnen:\n  ' + LOGIN_URL + '\n'); return; }
  const browser = ARG.includes('--chrome') ? 'chrome --incognito' : 'msedge --inprivate';
  // URL in Anfuehrungszeichen - sonst schneidet cmd.exe sie am & ab.
  require('child_process').exec(`start "" ${browser} "${LOGIN_URL}"`, (e) => {
    if (e) console.log('\n  Das Fenster ging nicht auf. Selbst ein privates Fenster oeffnen (Strg + Umschalt + N) und diese Adresse:\n  ' + LOGIN_URL + '\n');
  });
}

async function sitzungBeenden(token) {
  try { await fetch(ACCOUNT + '/account/api/oauth/sessions/kill/' + token, { method: 'DELETE', headers: { Authorization: 'bearer ' + token } }); } catch { /* egal */ }
}

/* ------------------------------------------------------------ Ablauf */

(async function () {
  const bots = lesen();
  const tabu = verboten();
  const rl = require('readline/promises').createInterface({ input: process.stdin, output: process.stdout });
  console.log(`\n=== Lobby-Bots verbinden: ${erwartet(VON)} bis ${erwartet(BIS)} ===`);
  console.log(`Datei: ${DATEI}\n`);

  let neu = 0;
  for (let nr = VON; nr <= BIS; nr++) {
    if (bots.has(nr) && nr !== NEU) { console.log(`${bots.get(nr).name} ✓ (schon verbunden)`); continue; }
    let fertig = false;
    for (let versuch = 1; versuch <= 3 && !fertig; versuch++) {
      console.log(`\n--- ${erwartet(nr)} ---`);
      console.log('  1. ALLE privaten Fenster schliessen (sonst ist noch der vorige Bot angemeldet).');
      console.log(`  2. Gleich oeffnet sich ein privates Fenster: dort mit ${erwartet(nr)} anmelden.`);
      console.log('  3. Danach steht dort eine Zeile wie {"warning":"...","authorizationCode":"a1b2...",...}.');
      console.log('     Die ganze Zeile kopieren, hier mit Rechtsklick einfuegen, Enter.');
      console.log('     (Steht dort stattdessen eine Epic-Seite: im selben Fenster diese Adresse oeffnen: ' + CODE_URL + ')');
      console.log('     Nur Enter = diesen Bot ueberspringen.\n');
      await rl.question(`  Enter druecken, um das Fenster fuer ${erwartet(nr)} zu oeffnen ... `);
      fensterOeffnen();
      const eingabe = await rl.question('  Zeile hier einfuegen und Enter: ');
      const code = findeCode(eingabe);
      if (!code) { if (!String(eingabe).trim()) { console.log(`${erwartet(nr)} uebersprungen`); break; } console.log('  Darin war kein Code (32 Zeichen aus 0-9 und a-f). Nochmal.'); continue; }
      let tok;
      try {
        tok = await req(ACCOUNT + '/account/api/oauth/token', {
          method: 'POST', headers: { Authorization: BASIC, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ grant_type: 'authorization_code', code }),
        });
      } catch (e) { console.log(`  Epic nimmt den Code nicht an (${e.message}) - er gilt nur ein paar Minuten und nur einmal. Nochmal.`); continue; }
      const konto = String(tok.account_id || '').toLowerCase();
      // Welcher Bot ist das? Erwartet CompHubN; ist es ein anderer CompHubM aus diesem Lauf, der noch fehlt, wird er als M gespeichert.
      let ziel = nr;
      if (nummerAus(tok.displayName) !== nr) {
        const anderer = nummerAus(tok.displayName);
        if (anderer >= VON && anderer <= BIS && (!bots.has(anderer) || anderer === NEU)) { ziel = anderer; console.log(`  Das ist ${tok.displayName}, nicht ${erwartet(nr)} - wird als Bot ${anderer} gespeichert.`); }
        else { console.log(`  Angemeldet als "${tok.displayName}", erwartet ${erwartet(nr)}. Alle privaten Fenster schliessen und nochmal.`); await sitzungBeenden(tok.access_token); continue; }
      }
      if (tabu.has(konto)) { console.log('  Das ist dein eigenes Konto oder "comphub." - nie als Lobby-Bot. Nochmal mit dem Bot-Konto.'); await sitzungBeenden(tok.access_token); continue; }
      const doppelt = [...bots.entries()].find(([n, b]) => n !== ziel && b.accountId === konto);
      if (doppelt) { console.log(`  Dieses Konto ist schon Bot ${doppelt[0]}. Alle privaten Fenster schliessen und nochmal.`); await sitzungBeenden(tok.access_token); continue; }
      try {
        const dev = await req(ACCOUNT + '/account/api/public/account/' + konto + '/deviceAuth', {
          method: 'POST', headers: { Authorization: 'bearer ' + tok.access_token, 'Content-Type': 'application/json' }, body: '{}',
        });
        // Ein alter Zugang desselben Kontos (--neu) wird bei Epic geloescht.
        const alt = bots.get(ziel);
        if (alt && alt.accountId === konto && alt.deviceId && alt.deviceId !== dev.deviceId) {
          try { await fetch(ACCOUNT + '/account/api/public/account/' + konto + '/deviceAuth/' + alt.deviceId, { method: 'DELETE', headers: { Authorization: 'bearer ' + tok.access_token } }); } catch { /* egal */ }
        }
        bots.set(ziel, {
          name: tok.displayName, accountId: konto, deviceId: dev.deviceId,
          zeile: `LOBBY_BOT_${ziel}=` + JSON.stringify({ accountId: dev.accountId, deviceId: dev.deviceId, secret: dev.secret }),
        });
        schreiben(bots);
        neu += 1;
        console.log(`\n${tok.displayName} ✓`);
        // War es ein anderer Bot, fehlt der erwartete noch - gleich nochmal fuer ihn.
        if (ziel === nr) fertig = true;
      } catch (e) {
        console.log(`  Geraete-Zugang ging nicht (${String(e.message).slice(0, 120)}). Nochmal.`);
      } finally { await sitzungBeenden(tok.access_token); }
    }
  }
  rl.close();

  const da = [...bots.keys()].filter((n) => n >= VON && n <= BIS).sort((a, b) => a - b);
  console.log(`\n=== Fertig: ${da.length} von ${BIS - VON + 1} Bots in ${path.basename(DATEI)} (${neu} neu) ===`);
  const fehlen = [];
  for (let n = VON; n <= BIS; n++) if (!bots.has(n)) fehlen.push(erwartet(n));
  if (fehlen.length) console.log(`Fehlen noch: ${fehlen.join(', ')} - einfach nochmal starten, die fertigen werden uebersprungen.`);
  console.log('Naechster Schritt (tools/lobby-bots-einrichten.md): die Datei auf den Server kopieren:');
  console.log(`  scp "${DATEI}" root@169.58.181.149:/root/lobby-bots.env\n`);
})().catch((e) => { console.error('\nFehler: ' + String(e.message).slice(0, 300) + '\n'); process.exit(1); });
