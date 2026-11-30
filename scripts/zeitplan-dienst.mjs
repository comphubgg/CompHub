/*
 * Zeitkritische GitHub-Ablaeufe zur festen Uhrzeit anstossen - Dienst "zeitplan" in deploy/server-compose.yml.
 *
 * Warum (30.11.2026): Der Kader-Abgleich (.github/workflows/org-kader.yml) stand auf "cron 06:30 UTC", lief aber an den letzten
 * fuenf Tagen erst zwischen 15:43 und 17:27 UTC - GitHubs Zeitplan ist nur "nach Moeglichkeit" und bei vielen Ablaeufen
 * stundenlang zu spaet. Der Betreiber: "jetzt taeglich um 00:00". Ein Anstoss ueber die API (workflow_dispatch) startet dagegen
 * binnen Sekunden; so stoesst die Seite schon die Schnellspur und "Alles aktualisieren" an (lib/replayVorrang.ts,
 * app/api/admin/alles-aktualisieren). Dieser Dienst tut dasselbe nach der Uhr.
 *
 * Die Uhrzeit gilt in Europe/Berlin, Sommer- und Winterzeit eingeschlossen - gerechnet ueber Intl, unabhaengig von der
 * Zeitzone des Containers. Je Tag wird ein Ablauf hoechstens einmal angestossen: vorher fragt der Dienst GitHub, ob seit
 * Mitternacht (Berliner Zeit) schon ein Lauf gestartet ist (laufend oder erfolgreich, kein Probelauf). Deshalb schadet weder ein
 * Neustart (jeder Push auf main erneuert das Image) noch der Ersatz-Zeitplan von GitHub im Ablauf selbst - der fragt genauso.
 * Verpasst (Server war aus), holt der Dienst den Lauf nach, sobald er wieder laeuft.
 *
 * Schluessel: GITHUB_TOKEN, sonst DATEN_TOKEN aus web.env (Recht "workflow", wie fuer die Anstoesse der Seite).
 *
 *   ZEITPLAN_PROBE_UM=2026-11-30T17:05   einmaliger Probelauf des Kader-Abgleichs zu dieser Berliner Uhrzeit (zum Nachmessen;
 *                                        hoechstens zehn Minuten danach, und nur, wenn seither keiner lief)
 */

const REPO = 'comphubgg/CompHub';
const ZONE = 'Europe/Berlin';
const TAKT_MS = 30_000;

/** Was wann laeuft (Berliner Zeit). */
const AUFTRAEGE = [
  // Der Kader-Abgleich mit Liquipedia; Team-Verlauf startet er am Ende selbst (org-kader.yml).
  { workflow: 'org-kader.yml', uhrzeit: '00:00', inputs: { probe: 'nein', anlass: 'zeitplan' } },
];

const log = (...a) => console.log(new Date().toISOString(), ...a);
const token = () => [process.env.GITHUB_TOKEN, process.env.DATEN_TOKEN].map((t) => (t || '').trim()).filter(Boolean);

/** Datum und Uhrzeit in Berlin: { tag: 'JJJJ-MM-TT', minuten: Minuten seit Mitternacht }. */
export function berlin(ms = Date.now()) {
  const t = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
  return { tag: `${t.year}-${t.month}-${t.day}`, minuten: Number(t.hour) * 60 + Number(t.minute) };
}

/** Der Zeitpunkt (ms, UTC) einer Berliner Uhrzeit an einem Berliner Tag - auch an den Tagen der Zeitumstellung. */
export function berlinZeitpunkt(tag, minuten = 0) {
  const alsUtc = (t, min) => { const [j, m, d] = t.split('-').map(Number); return Date.UTC(j, m - 1, d, 0, min); };
  // Wie weit Berlin zu diesem Zeitpunkt vor UTC liegt (eine oder zwei Stunden).
  const abstand = (ms) => { const b = berlin(ms); return alsUtc(b.tag, b.minuten) - ms; };
  const ziel = alsUtc(tag, minuten);
  return ziel - abstand(ziel - abstand(ziel));
}

const minutenAus = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

async function github(pfad, init = {}) {
  let letzte = null;
  for (const t of token()) {
    try {
      const r = await fetch(`https://api.github.com/repos/${REPO}${pfad}`, { ...init, signal: AbortSignal.timeout(20_000),
        headers: { Authorization: `Bearer ${t}`, Accept: 'application/vnd.github+json', 'User-Agent': 'comphub-zeitplan',
          'X-GitHub-Api-Version': '2022-11-28', ...(init.body ? { 'Content-Type': 'application/json' } : {}) } });
      if (r.status === 401 || r.status === 403 || r.status === 404) { letzte = r; continue; } // der naechste Schluessel
      return r;
    } catch (e) { letzte = { status: 0, text: async () => e.message }; }
  }
  return letzte ?? { status: 0, text: async () => 'kein Schluessel (GITHUB_TOKEN / DATEN_TOKEN)' };
}

/** Ist seit diesem Zeitpunkt ein passender Lauf gestartet (laufend oder erfolgreich)? null = GitHub nicht erreichbar. */
async function schonGelaufen(workflow, seitMs, titel) {
  const seit = new Date(seitMs).toISOString().replace(/\.\d+Z$/, 'Z');
  const r = await github(`/actions/workflows/${workflow}/runs?per_page=50&created=${encodeURIComponent(`>=${seit}`)}`);
  if (r.status !== 200) { log(`${workflow}: Laeufe nicht lesbar (${r.status})`); return null; }
  const j = await r.json();
  return (j.workflow_runs ?? []).some((l) => titel(l.display_title ?? '') && (l.conclusion == null || l.conclusion === 'success'));
}

async function anstossen(workflow, inputs) {
  const r = await github(`/actions/workflows/${workflow}/dispatches`, { method: 'POST', body: JSON.stringify({ ref: 'main', inputs }) });
  if (r.status === 204) { log(`${workflow}: angestossen (${JSON.stringify(inputs)})`); return true; }
  log(`${workflow}: Anstoss abgelehnt (${r.status}) ${String(await r.text()).slice(0, 200)}`);
  return false;
}

const erledigt = new Map(); // workflow -> Berliner Tag
let naechsterVersuch = 0;
let probeErledigt = false;

async function runde() {
  if (Date.now() < naechsterVersuch) return;
  const jetzt = berlin();
  for (const a of AUFTRAEGE) {
    if (erledigt.get(a.workflow) === jetzt.tag || jetzt.minuten < minutenAus(a.uhrzeit)) continue;
    const ab = berlinZeitpunkt(jetzt.tag, minutenAus(a.uhrzeit));
    const da = await schonGelaufen(a.workflow, ab, (t) => !/probe/i.test(t));
    if (da === null) { naechsterVersuch = Date.now() + 5 * 60_000; return; }
    if (da) { erledigt.set(a.workflow, jetzt.tag); log(`${a.workflow}: heute (${jetzt.tag}) schon gelaufen`); continue; }
    if (await anstossen(a.workflow, a.inputs)) erledigt.set(a.workflow, jetzt.tag);
    else naechsterVersuch = Date.now() + 5 * 60_000;
  }
  // Der einmalige Probelauf zum Nachmessen.
  const probe = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec((process.env.ZEITPLAN_PROBE_UM || '').trim());
  if (probe && !probeErledigt) {
    const ab = berlinZeitpunkt(probe[1], minutenAus(probe[2]));
    if (Date.now() >= ab && Date.now() < ab + 10 * 60_000) {
      const da = await schonGelaufen('org-kader.yml', ab, (t) => /zeitplan-probe/.test(t));
      // Nur eine Org: der Probelauf misst den Anstoss, nicht den Abgleich (eine Teamseite statt rund 75).
      if (da === false && await anstossen('org-kader.yml', { probe: 'ja', anlass: 'zeitplan-probe', nur: 'GodLike Esports' })) {
        log(`Probelauf: geplant ${new Date(ab).toISOString()}, angestossen ${new Date().toISOString()} (${Math.round((Date.now() - ab) / 1000)} s spaeter)`);
      }
      if (da !== null) probeErledigt = true;
    }
  }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  log(`Zeitplan: ${AUFTRAEGE.map((a) => `${a.workflow} taeglich ${a.uhrzeit} (${ZONE})`).join(', ')}; Schluessel: ${token().length}`
    + `; Berlin jetzt ${berlin().tag} ${String(Math.floor(berlin().minuten / 60)).padStart(2, '0')}:${String(berlin().minuten % 60).padStart(2, '0')}`);
  const schleife = async () => {
    try { await runde(); } catch (e) { log('Fehler:', e.message); }
    setTimeout(schleife, TAKT_MS);
  };
  void schleife();
}
