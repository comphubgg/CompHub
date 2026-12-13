import path from 'path';
import fs from 'fs';
import os from 'os';

/*
 * Wo die Daten liegen - und zwar dort, wo sich auch schreiben laesst.
 *
 * Bisher rechnete jede Stelle im Werkzeug mit `process.cwd()/data`. Im
 * Entwicklungsbetrieb stimmt das: der Projektordner gehoert dem Nutzer. In der
 * fertigen Anwendung liegt derselbe Pfad aber unter
 * `C:\Program Files\CompHub\resources\app\data`, und dort laesst Windows
 * niemanden schreiben. Die Folge war ein
 * "EPERM: operation not permitted, open ... cup-archiv.json" auf der
 * Eventseite - und dasselbe haette jede Karte, jede Prognose und jede
 * Kontoaenderung getroffen, sobald sie gespeichert werden sollte.
 *
 * Deshalb wird hier einmal geprueft, ob der mitgelieferte Ordner beschreibbar
 * ist. Ist er es, bleibt alles wie es war - im Entwicklungsbetrieb aendert
 * sich also nichts, und vorhandene Karten bleiben, wo sie sind. Ist er es
 * nicht, wandert der ganze Ordner einmalig in das Nutzerverzeichnis und wird
 * von dort gelesen und geschrieben.
 */

/** Der Ordner, wie er mit dem Programm ausgeliefert wird. */
const PAKET = path.join(process.cwd(), 'data');

/** Wohin ausgewichen wird, wenn das Programm in einem geschuetzten Ordner liegt. */
const AUSWEICHE = path.join(
  process.env.APPDATA || path.join(os.homedir(), '.config'),
  'CompHub', 'data',
);

/**
 * Wird beim Umziehen ausgelassen.
 *
 * Replays sind hunderte Megabyte gross, und Epic loescht sie ohnehin nach gut
 * einem Monat - sie noch einmal zu kopieren kostet nur Zeit und Platz. Wer sie
 * braucht, holt sie neu.
 */
const NICHT_MITNEHMEN = new Set(['replays']);

function beschreibbar(ordner: string): boolean {
  try {
    fs.mkdirSync(ordner, { recursive: true });
    const probe = path.join(ordner, `.schreibprobe-${process.pid}`);
    fs.writeFileSync(probe, 'x');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

/** Einmaliges Umziehen. Vorhandenes im Zielordner wird nie ueberschrieben. */
function ziehUm(von: string, nach: string) {
  let eintraege: fs.Dirent[];
  try {
    eintraege = fs.readdirSync(von, { withFileTypes: true });
  } catch {
    return;
  }
  fs.mkdirSync(nach, { recursive: true });
  for (const e of eintraege) {
    if (NICHT_MITNEHMEN.has(e.name)) continue;
    const a = path.join(von, e.name);
    const b = path.join(nach, e.name);
    try {
      if (e.isDirectory()) { ziehUm(a, b); continue; }
      // Was der Nutzer dort schon hat, ist neuer als die Mitlieferung.
      if (fs.existsSync(b)) continue;
      fs.copyFileSync(a, b);
    } catch { /* eine einzelne Datei darf den Start nicht aufhalten */ }
  }
}

function bestimmeOrt(): string {
  /*
   * Liegen die Daten gar nicht auf der Platte, gibt es nichts zu suchen.
   *
   * Mit COMPHUB_ABLAGE=supabase liest und schreibt das Werkzeug ueber die
   * Ablage; dieser Pfad dient dann nur noch als Bezugspunkt, um aus einem
   * Pfad einen Namen zu machen. Die Schreibprobe unten waere trotzdem
   * gelaufen - bei Vercel bei jedem Kaltstart, auf einem Dateisystem, das
   * ohnehin schreibgeschuetzt ist. Das kostet Zeit und schreibt Fehler ins
   * Protokoll, ohne dass jemand etwas davon hat.
   */
  if ((process.env.COMPHUB_ABLAGE || '').toLowerCase() === 'supabase') {
    return process.env.COMPHUB_DATEN || PAKET;
  }

  /*
   * Ein ausdruecklich gesetzter Ort geht vor - damit laesst sich der
   * Datenordner auf eine andere Platte legen, ohne das Programm anzufassen.
   * Sonst der mitgelieferte, solange sich dort schreiben laesst; erst wenn
   * nicht, wird ins Nutzerverzeichnis ausgewichen.
   */
  const ziel = process.env.COMPHUB_DATEN
    || (beschreibbar(PAKET) ? PAKET : AUSWEICHE);
  if (ziel === PAKET) return ziel;

  /*
   * Beim ersten Start den mitgelieferten Stand hinueberholen.
   *
   * Ohne das staende die Anwendung vor einem leeren Ordner: kein Turnierarchiv,
   * keine Spielernamen, keine Karten. Die Marke sorgt dafuer, dass das genau
   * einmal geschieht - danach gehoert der Ordner dem Nutzer, und was er dort
   * geaendert hat, wird nie ueberschrieben.
   */
  const marke = path.join(ziel, '.umgezogen');
  try {
    fs.mkdirSync(ziel, { recursive: true });
    if (!fs.existsSync(marke)) {
      ziehUm(PAKET, ziel);
      fs.writeFileSync(marke, new Date().toISOString());
    }
  } catch { /* dann bleibt der Ordner leer und fuellt sich beim Betrieb */ }
  return ziel;
}

/**
 * Der Datenordner dieser Installation.
 *
 * Einmal bestimmt und danach unveraendert - eine Pruefung je Anfrage waere
 * ein Dateizugriff fuer eine Antwort, die sich nicht mehr aendert.
 */
export const DATEN_ORT: string = bestimmeOrt();

/*
 * Der Ordner, der ein neues Image ueberdauert (13.12.2026).
 *
 * Auf dem Server laeuft die Seite in zwei Farben (deploy/server-compose-web.yml). Ihr /app/data liegt IM Container und ist nach jedem Aufspielen leer -
 * eingehaengt ist dort nur data/.zuletzt (Host: /opt/comphub/web-zuletzt, beide Farben gemeinsam). Was ein Aufspielen ueberstehen muss (der Vorrat der
 * ganzen Bestenlisten, die Epic-Sperre), gehoert deshalb dorthin. Erkannt wird der Ordner daran, dass er auf einem anderen Geraet liegt als der
 * Datenordner (eingehaengt) oder dass der gemeinsame Sperrordner "epic" darin steht (deploy/server-compose.yml haengt ./web-zuletzt/epic bei den
 * anderen Diensten ein). Sonst (Rechner daheim, GitHub, "hintergrund" mit ./daten als Ganzes) null: dann bleibt alles im Datenordner wie bisher.
 * Dieselbe Erkennung steht in lib/epicSperre.mjs (reines JavaScript, auch in den Images von xmpp und lobby).
 */
export function dauerOrdner(daten: string = DATEN_ORT): string | null {
  if (process.env.GITHUB_ACTIONS) return null;
  try {
    const z = path.join(daten, '.zuletzt');
    const s = fs.statSync(z);
    if (!s.isDirectory()) return null;
    return s.dev !== fs.statSync(daten).dev || fs.existsSync(path.join(z, 'epic')) ? z : null;
  } catch { return null; }
}

/** Der Vorrat der ganzen Bestenlisten (lib/bestenlisteVorrat) - auf dem Server im dauerhaften Ordner, damit er ein Aufspielen uebersteht. */
export const GANZ_VORRAT_DAUERHAFT = dauerOrdner() !== null;
export const GANZ_VORRAT_ORDNER: string = path.join(dauerOrdner() ?? DATEN_ORT, 'vorrat', 'bestenliste-ganz');
