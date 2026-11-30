// Die Kader der E-Sports-Organisationen taeglich mit Liquipedia abgleichen.
//
// Der Betreiber (29.9.2026): "fuege bei der eSports-Page auch eine
// automatische Analyse taeglich durch, ob diese Spieler wirklich auch noch
// im Team sind" - Spieler posten auf X ein "LFO" und sind dann weg, und bei
// manchen Orgs fehlten Spieler, die laengst dort sind.
//
// Quelle ist Liquipedia (CC BY-SA 3.0, kostenlos, ohne Schluessel). Liquipedia
// erlaubt eine Anfrage je zwei Sekunden und einen Seitenaufbau ("parse") je
// dreissig Sekunden. Die Teamseiten fuehren ihren Kader nicht mehr im
// Quelltext ({{ActiveSquadAuto}} wird aus den Spielerseiten gebaut) - er steht
// nur in der fertigen Seite, in den Tabellen "Active" und "Former".
//
// Der erste Probelauf am 29.9.2026 fragte je Org einzeln und im
// Zwei-Sekunden-Takt nach dem Seitenaufbau und brach nach 40 Minuten ohne
// Ergebnis ab. Jetzt:
//   1. Welche Orgs eine Teamseite haben, klaert eine Sammelabfrage - bis zu 50
//      Titel je Anfrage ("Name", "Team Name", "Name (team)", "Name Esports").
//   2. Nur diese Seiten werden aufgebaut, im Dreissig-Sekunden-Takt.
//
// Die Regeln (lib/liquipediaKader.mjs, seit 30.11.2026 - vorher blieben Chap,
// Peterbot, Pollo, Sky und Scroll wochenlang im Kader, siehe dort):
//   - Wer bei uns im Kader steht und laut Teamseite nicht mehr aktiv ist, kommt
//     zu den Ehemaligen - mit dem Abgangsdatum der Teamseite, sonst dem seiner
//     Spielerseite (team-verlauf.json, sonst frisch gelesen), sonst ohne Datum.
//     Auch wenn die Org gar keinen aktiven Fortnite-Kader mehr hat.
//   - Konnte eine Seite nicht geladen oder gelesen werden, bleibt der Kader
//     unveraendert, und #admin-log sagt es.
//   - Wer bei Liquipedia aktiv ist und bei uns fehlt, kommt dazu. Kennen wir ihn
//     schon (dieselbe Liquipedia-Seite bei einer anderen Org, heute oder als
//     Ehemaliger mit Konto), ist es derselbe Spieler: Epic-Konto, Foto und
//     Kanaele kommen mit, und bei der alten Org ist er raus. Nur ueber den Namen
//     wird nichts zugeordnet - das geht als "needs a look" nach #admin-log.
//   - Content Creator bleiben unberuehrt: Liquipedia fuehrt nur Spieler.
//
// Welche Liquipedia-Seite zu einer Org gehoert, steht im Feld "liquipedia"
// der Org; fehlt es, wird einmal ueber den Namen gesucht und nur ein
// genauer Treffer uebernommen (und gemerkt).
//
// Jede Aenderung geht nach #admin-log, damit der Admin sie sieht und
// zuruecknehmen kann.
//
//   node scripts/org-kader-pruefen.mjs            abgleichen und data/orgs.json schreiben
//   node scripts/org-kader-pruefen.mjs --probe    nur zeigen
//   ... --probe --ausgabe datei.json              das Ergebnis dorthin (zum Pruefen, data/orgs.json bleibt)

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { kaderAus, kaderAbgleichen, doppelteImKader, historieAus, falte, gleich, seitenSchluessel } from '../lib/liquipediaKader.mjs';

const ausfuehren = promisify(execFile);
const PROJEKT = path.resolve(import.meta.dirname, '..');
const DATEI = path.join(process.env.COMPHUB_DATEN || path.join(PROJEKT, 'data'), 'orgs.json');
const PROBE = process.argv.includes('--probe');
const AUSGABE = (() => { const i = process.argv.indexOf('--ausgabe'); return i > 0 ? process.argv[i + 1] : null; })();
/** KADER_NUR="GodLike Esports|Gentle Mates": nur diese Orgs lesen (Probelaeufe, Nachmessen). */
const NUR = (process.env.KADER_NUR || '').split('|').map((x) => x.trim()).filter(Boolean);
/** Hoechstens so viele Spielerseiten je Lauf nachlesen, wenn ein Abgangsdatum fehlt (je 31 s). */
const SPIELERSEITEN_HOECHSTENS = 15;
const UA = 'CompHub/1.0 (+https://www.thecomphub.com)';
const API = 'https://liquipedia.net/fortnite/api.php';
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
let zuletzt = 0;

async function api(params) {
  const url = `${API}?${new URLSearchParams({ ...params, format: 'json' })}`;
  // Seitenaufbau: hoechstens einer je dreissig Sekunden (Liquipedias Regel).
  const takt = params.action === 'parse' ? 31_000 : 2500;
  for (let versuch = 0; versuch < 3; versuch++) {
    const pause = takt - (Date.now() - zuletzt);
    if (pause > 0) await warte(pause);
    zuletzt = Date.now();
    try {
      const { stdout } = await ausfuehren('curl', ['-s', '--compressed', '-A', UA, '--max-time', '60', url],
        { maxBuffer: 32 * 1024 * 1024 });
      return JSON.parse(stdout);
    } catch { await warte(10_000 * (versuch + 1)); }
  }
  return null;
}

/**
 * Welche Orgs eine Teamseite haben - in Sammelabfragen zu 50 Titeln.
 * Gibt je Org den Seitentitel zurueck (Map org.name -> Titel).
 */
async function teamSeiten(orgs) {
  const kandidaten = new Map(); // angefragter Titel -> Org-Namen
  for (const org of orgs) {
    const namen = org.liquipedia ? [org.liquipedia]
      // Auch "FOKUS CLAN" (Betreiber, 30.9.2026: bei FOKUS fehlten Spieler -
      // die Liquipedia-Seite heisst mit "Clan") und weitere uebliche Formen.
      : [org.name, `Team ${org.name}`, `${org.name} (team)`, `${org.name} Esports`,
        `${org.name} Clan`, `${org.name} CLAN`, `${org.name} Gaming`, `${org.name} eSports`, `${org.name} Esport`];
    for (const n of namen) {
      const t = String(n).trim();
      if (!t) continue;
      if (!kandidaten.has(t)) kandidaten.set(t, []);
      kandidaten.get(t).push(org.name);
    }
  }
  const titel = [...kandidaten.keys()];
  const ziel = new Map(); // angefragter Titel -> endgueltige Teamseite
  for (let i = 0; i < titel.length; i += 50) {
    const stueck = titel.slice(i, i + 50);
    const j = await api({ action: 'query', titles: stueck.join('|'), redirects: '1',
      prop: 'revisions', rvprop: 'content', rvslots: 'main' });
    const q = j?.query;
    if (!q) continue;
    const weiter = new Map();
    for (const n of q.normalized ?? []) weiter.set(n.from, n.to);
    for (const r of q.redirects ?? []) weiter.set(r.from, r.to);
    const istTeam = new Set();
    for (const seite of Object.values(q.pages ?? {})) {
      const text = seite?.revisions?.[0]?.slots?.main?.['*'] ?? '';
      if (/\{\{\s*Infobox team/i.test(text)) istTeam.add(seite.title);
    }
    for (const t of stueck) {
      let e = t;
      for (let k = 0; k < 3 && weiter.has(e); k++) e = weiter.get(e);
      if (istTeam.has(e)) ziel.set(t, e);
    }
    console.log(`  Titel ${i + 1}-${i + stueck.length}: ${[...stueck].filter((t) => ziel.has(t)).length} Teamseiten`);
  }
  const jeOrg = new Map();
  for (const [t, orgNamen] of kandidaten) {
    if (!ziel.has(t)) continue;
    for (const o of orgNamen) if (!jeOrg.has(o)) jeOrg.set(o, ziel.get(t));
  }
  return jeOrg;
}

async function main() {
  const roh = JSON.parse(fs.readFileSync(DATEI, 'utf8'));
  const orgs = Array.isArray(roh) ? roh : roh.orgs ?? [];
  /*
   * Derselbe Spieler, auch wenn eine Seite Zusaetze fuehrt ("27 twi" / "Twi")
   * oder Ziffern statt Buchstaben schreibt: Liquipedia fuehrt Vico als
   * "vic0" (mit Null). Der erste Abgleich am 30.9.2026 hielt das fuer einen
   * neuen Spieler und trug ihn bei BIG ein zweites Mal ein - der Betreiber:
   * "VIC0 ... das ist der gleiche Spieler wie ... Vico".
   *
   * Deshalb gefaltet (0->o, 1->i, 3->e, 4->a, 5->s, 7->t, kyrillische und
   * griechische Zwillingsbuchstaben), und dazu alle Namen, unter denen das
   * Konto eines Spielers je angetreten ist ("BIG vic0").
   */
  const namenVz = (() => {
    try { return JSON.parse(fs.readFileSync(path.join(path.dirname(DATEI), 'spieler-namen.json'), 'utf8')); }
    catch { return {}; }
  })();
  const profilVz = (() => {
    try { return JSON.parse(fs.readFileSync(path.join(path.dirname(DATEI), 'spieler-profile.json'), 'utf8')); }
    catch { return {}; }
  })();
  /** Alle gefalteten Namen, unter denen dieser Spieler bekannt ist. */
  const bekannteNamen = (sp) => {
    const roh = [sp.name];
    if (sp.epicId) {
      const e = namenVz[sp.epicId];
      roh.push(...(e?.namen ?? []), e?.haupt ?? '');
      const pr = profilVz[sp.epicId];
      roh.push(pr?.anzeige ?? '', pr?.name ?? '', ...(pr?.namen ?? []));
    }
    const raus = new Set();
    for (const n of roh) {
      if (!n) continue;
      raus.add(falte(n));
      // Ohne Orgtag und Startnummer: jedes Wort fuer sich ("BIG vic0 1!").
      for (const w of String(n).split(/\s+/)) { const f = falte(w); if (f.length >= 3) raus.add(f); }
    }
    raus.delete('');
    return raus;
  };
  /** Ist dieser Liquipedia-Eintrag der Spieler sp? */
  const derselbe = (sp, lpId) => gleich(sp.name, lpId) || bekannteNamen(sp).has(falte(lpId));
  const aenderungen = [];
  let geprueft = 0;
  console.log(`${orgs.length} Orgs - Teamseiten suchen`);
  const seiten = await teamSeiten(NUR.length ? orgs.filter((o) => NUR.includes(o.name)) : orgs);
  console.log(`${seiten.size} Orgs mit Teamseite, Aufbau je 31 s (etwa ${Math.ceil(seiten.size * 31 / 60)} min)`);
  const gelesen = new Map(); // org.name -> { seite, kader } | { seite, fehler }
  for (const org of orgs) {
    const seite = seiten.get(org.name);
    if (!seite) continue;
    if (!org.liquipedia) org.liquipedia = seite;
    const j = await api({ action: 'parse', page: seite, prop: 'text', disablelimitreport: '1', disableeditsection: '1' });
    const text = j?.parse?.text?.['*'];
    if (!text) {
      console.log(`  ${org.name} (${seite}): keine Antwort`);
      gelesen.set(org.name, { seite, fehler: 'Liquipedia page could not be loaded' });
      continue;
    }
    const kader = kaderAus(text);
    gelesen.set(org.name, { seite, kader });
    if (!kader.ok) { console.log(`  ${org.name} (${seite}): nicht lesbar - ${kader.grund}`); continue; }
    geprueft += 1;
    console.log(`  ${org.name} (${seite}): ${kader.aktiv.length} aktiv${kader.weiterDabei.length ? `, ${kader.weiterDabei.length} inaktiv` : ''}, `
      + `${kader.ehemalig.length} ehemalig, ${kader.stab.length} Mitarbeiter${kader.ohneAktive ? ' - kein aktiver Fortnite-Kader' : ''}`);
  }

  /*
   * Die Abgangsdaten aus den Spielerseiten: zuerst aus team-verlauf.json (Release "daten-teams", scripts/team-verlauf-holen.mjs),
   * fehlt es dort, die Spielerseite selbst - hoechstens SPIELERSEITEN_HOECHSTENS je Lauf, im selben Takt wie oben.
   */
  const verlauf = (() => {
    try { return JSON.parse(fs.readFileSync(path.join(path.dirname(DATEI), 'team-verlauf.json'), 'utf8')).seiten ?? {}; }
    catch { return {}; }
  })();
  const frischeHistorie = new Map();
  const historie = (seite) => frischeHistorie.get(seitenSchluessel(seite)) ?? verlauf[String(seite).toLowerCase()]?.eintraege ?? null;
  console.log(`Teamverlauf: ${Object.keys(verlauf).length} Spielerseiten bekannt`);
  const vorab = kaderAbgleichen(structuredClone(orgs), gelesen, { derselbe, historie });
  for (const t of vorab.ohneDatum.slice(0, SPIELERSEITEN_HOECHSTENS)) {
    const j = await api({ action: 'parse', page: t, prop: 'text', disablelimitreport: '1', disableeditsection: '1', redirects: '1' });
    const h = j?.parse?.text?.['*'];
    frischeHistorie.set(seitenSchluessel(t), h ? historieAus(h) : []);
    console.log(`  Spielerseite ${t}: ${h ? `${frischeHistorie.get(seitenSchluessel(t)).length} Eintraege` : 'keine Antwort'}`);
  }
  const ergebnis = kaderAbgleichen(orgs, gelesen, { derselbe, historie });
  aenderungen.push(...ergebnis.aenderungen);
  const pruefen = [...ergebnis.pruefen];
  const uebersprungen = ergebnis.uebersprungen;

  /*
   * Doppelte in derselben Org entfernen.
   *
   * Was der Abgleich vom 30.9.2026 unter einer anderen Schreibweise schon
   * eingetragen hat ("vic0" neben "Vico"), faellt hier wieder heraus: ein
   * Eintrag ohne Epic-Konto, der derselbe Spieler ist wie ein anderer Eintrag
   * derselben Org mit Konto.
   */
  for (const org of orgs) {
    const liste = org.spieler ?? [];
    const mitKonto = liste.filter((sp) => sp.epicId);
    const raus = new Set();
    for (const sp of liste) {
      if (sp.epicId || sp.rolle === 'creator') continue;
      const original = mitKonto.find((o) => o !== sp && derselbe(o, sp.name));
      if (!original) continue;
      raus.add(sp);
      aenderungen.push(`${org.name}: duplicate entry **${sp.name}** removed (same player as ${original.name})`);
    }
    if (raus.size) org.spieler = liste.filter((sp) => !raus.has(sp));
  }

  /*
   * Das Epic-Konto ueber das X-Konto - nie ueber den Namen.
   *
   * Liquipedia fuehrt kein Epic-Konto, aber auf jeder Spielerseite das
   * X-Konto. Die gepflegten Profile tragen ihr X-Konto an der Konto-Id. Passt
   * das X-Konto einer Spielerseite genau auf ein Profil, ist das dasselbe
   * Konto; gibt es keinen oder mehr als einen Treffer, bleibt der Spieler
   * zum Zuordnen stehen.
   */
  const handle = (x) => String(x ?? '').trim().toLowerCase()
    .replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//, '').replace(/^@/, '').replace(/[/?#].*$/, '');
  const kontoNachX = new Map();
  for (const [schl, pr] of Object.entries(profilVz)) {
    const id = /^[0-9a-f]{32}$/.test(schl) ? schl : (/^[0-9a-f]{32}$/.test(pr?.id ?? '') ? pr.id : null);
    const h = handle(pr?.x);
    if (!id || !h) continue;
    if (!kontoNachX.has(h)) kontoNachX.set(h, new Set());
    kontoNachX.get(h).add(id);
  }
  const offen = [];
  for (const org of orgs) for (const sp of org.spieler ?? []) {
    if (!sp.epicId && sp.liquipedia) offen.push({ org, sp });
  }
  /*
   * Die Ehemaligen: zuerst ueber dieselbe Liquipedia-Seite wie ein heutiger
   * Spieler mit Konto (dieselbe Seite = dieselbe Person), sonst ueber das
   * X-Konto wie oben. Damit zaehlt ihr Preisgeld fuer die Zeit bei der Org.
   */
  const kontoNachSeite = new Map();
  for (const org of orgs) for (const sp of org.spieler ?? []) {
    if (sp.epicId && sp.liquipedia) kontoNachSeite.set(sp.liquipedia.toLowerCase(), sp.epicId);
  }
  const offeneEhemalige = [];
  for (const org of orgs) for (const e of org.ehemalige ?? []) {
    if (e.epicId || !e.liquipedia) continue;
    const k = kontoNachSeite.get(e.liquipedia.toLowerCase());
    if (k) e.epicId = k; else offeneEhemalige.push(e);
  }
  const xVonSeite = new Map();
  const seitenListe = [...new Set([...offen.map((o) => o.sp.liquipedia), ...offeneEhemalige.map((e) => e.liquipedia)])];
  for (let i = 0; i < seitenListe.length && kontoNachX.size; i += 50) {
    const j = await api({ action: 'query', titles: seitenListe.slice(i, i + 50).join('|'), redirects: '1',
      prop: 'revisions', rvprop: 'content', rvslots: 'main' });
    const q = j?.query;
    const weiter = new Map();
    for (const n of q?.normalized ?? []) weiter.set(n.to, n.from);
    for (const r of q?.redirects ?? []) weiter.set(r.to, weiter.get(r.from) ?? r.from);
    for (const seite of Object.values(q?.pages ?? {})) {
      const text = seite?.revisions?.[0]?.slots?.main?.['*'] ?? '';
      const x = /\|\s*twitter\s*=\s*([^|\n}]+)/i.exec(text)?.[1];
      if (x) {
        xVonSeite.set(seite.title, handle(x));
        if (weiter.has(seite.title)) xVonSeite.set(weiter.get(seite.title), handle(x));
      }
    }
  }
  let verknuepft = 0;
  for (const { org, sp } of offen) {
    const h = xVonSeite.get(sp.liquipedia);
    const ids = h ? kontoNachX.get(h) : null;
    if (!ids || ids.size !== 1) continue;
    const konto = [...ids][0];
    const schonDa = orgs.find((o) => o !== org && (o.spieler ?? []).some((x) => x.epicId === konto && x.rolle !== 'creator'));
    if (schonDa) {
      pruefen.push(`${org.name}: **${sp.name}** matches the Epic account of a player at ${schonDa.name} via X @${h} - not linked, please check`);
      continue;
    }
    sp.epicId = konto;
    if (!sp.x) sp.x = h;
    verknuepft += 1;
    aenderungen.push(`${org.name}: **${sp.name}** linked to their Epic account via X @${h}`);
  }
  let ehemaligeMitKonto = 0;
  for (const e of offeneEhemalige) {
    const h = xVonSeite.get(e.liquipedia);
    const ids = h ? kontoNachX.get(h) : null;
    if (ids && ids.size === 1) e.epicId = [...ids][0];
  }
  for (const org of orgs) for (const e of org.ehemalige ?? []) if (e.epicId) ehemaligeMitKonto += 1;
  console.log(`${offen.length} ohne Epic-Konto, ${xVonSeite.size} X-Konten gelesen, ${verknuepft} ueber X zugeordnet; Ehemalige mit Konto: ${ehemaligeMitKonto}`);

  // Zum Schluss noch einmal: niemand bei zwei Orgs im Kader (auch nach der Zuordnung ueber X).
  const schonGemeldet = new Set(pruefen);
  for (const d of doppelteImKader(orgs)) {
    const satz = `**${d.name}** is in the current roster of ${d.orgs.join(' and ')} (same ${d.ueber}) - please check`;
    if (!schonGemeldet.has(satz)) pruefen.push(satz);
  }

  console.log(`${geprueft} Orgs mit Liquipedia-Kader geprueft, ${aenderungen.length} Aenderungen`);
  for (const a of aenderungen) console.log(`  ${a.replace(/\*\*/g, '')}`);
  console.log(`Needs a look: ${pruefen.length}`);
  for (const a of pruefen) console.log(`  ${a.replace(/\*\*/g, '')}`);
  console.log(`Nicht gelesen: ${uebersprungen.length}`);
  for (const a of uebersprungen) console.log(`  ${a}`);
  if (AUSGABE) fs.writeFileSync(AUSGABE, JSON.stringify(roh, null, 1));
  if (PROBE) return;
  fs.writeFileSync(DATEI, JSON.stringify(roh, null, 1));
  fs.writeFileSync(path.join(path.dirname(DATEI), '.kader-aenderungen.json'), JSON.stringify(aenderungen));
  fs.writeFileSync(path.join(path.dirname(DATEI), '.kader-pruefen.json'), JSON.stringify({ pruefen, uebersprungen }));
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
