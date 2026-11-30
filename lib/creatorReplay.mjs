/*
 * Creator-Seiten: hochgeladene Replays (Host-/Zuschauer-Replay eines Custom Games) lesen - ohne den Webserver zu belasten.
 *
 * Bewiesen am 30.11.2026: der eigene Leser (tools/replay-voll, dieselbe Fassung wie fuer die Server-Replays der Turniere) liest
 * Client-Replays - drei Proben (Chapter 2 Season 6 Squads, Season 12 Solo, Chapter 5 Season 5 Zero Build Squads): Platz, Team und Elims
 * fuer jeden Menschen, Epic-Konto-Ids, Todesorte, Zonen; Landungen und Schaden nur in Reichweite des Aufnehmenden.
 *
 * Wo gelesen wird: der Webserver ("web", Image comphub-web:latest) hat kein .NET. Er legt die Datei in den Eingang, den er mit dem Dienst
 * "live" teilt (deploy/server-compose-web.yml: ../live/eingang -> /app/live-eingang), unter creator.replays/<name>.replay. Der Dienst "live"
 * (Image comphub-web:voll mit .NET und Leser, scripts/live-spur.mjs) nimmt die Datei alle 5 Sekunden (creatorReplaysNehmen), liest sie und
 * schreibt das Ergebnis nach <LIVE_ORT>/creator-replays/<name>.json - das sieht der Webserver unter /app/live (nur lesen). Der Ordnername mit
 * Punkt faellt durch FENSTER_OK in live-spur.mjs, die Sofortspur fasst ihn nicht an.
 *
 * Lokal (Entwicklung, ohne Eingang): ist .NET mit dem gebauten Leser da, liest der Webserver selbst (leseLokal).
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { kompaktAusReplay } from './creatorWertung.mjs';

export const ORDNER = 'creator.replays';
export const ERGEBNIS = 'creator-replays';
export const NAME_MUSTER = /^[a-z0-9-]{3,32}__[a-z0-9]{7}__g\d{1,2}__[a-z0-9]{6}$/;
/** Grenze je Datei: ein ganzes Match als Client-Replay ist 10-30 MB gross. */
export const MAX_BYTES = 80 * 1024 * 1024;
/** Unreal-Replay: die ersten vier Bytes (Magic 0x1CA2E27F, little endian). */
export const MAGIC = [0x7f, 0xe2, 0xa2, 0x1c];

export const istReplay = (kopf) => MAGIC.every((b, i) => kopf[i] === b);

/** Der Eingang des Webservers (geteilt mit dem Dienst "live") - null, wenn es ihn hier nicht gibt. */
export function webEingang() {
  const ort = process.env.CREATOR_EINGANG || process.env.SOFORT_EINGANG || '/app/live-eingang';
  try { return fs.statSync(ort).isDirectory() ? path.join(ort, ORDNER) : null; } catch { return null; }
}

/** Wo der Webserver die Ergebnisse findet (der Live-Ordner, nur lesen). */
export function webErgebnis() {
  return path.join(process.env.COMPHUB_LIVE_ORT || '/app/live', ERGEBNIS);
}

/** Laeuft der Leser-Dienst ("live")? Sein Lebenszeichen ist hoechstens drei Minuten alt und er hat den Leser. */
export function webDienstStand() {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(webErgebnis(), DIENST_DATEI), 'utf8'));
    return { zeit: Number(j.zeit) || 0, leser: Boolean(j.leser), frisch: Date.now() - (Number(j.zeit) || 0) < 180_000 };
  } catch { return null; }
}

/** Der gebaute Leser (wie lib/vollMatch SCHADEN_LESER) - null, wenn er fehlt. */
export function leserPfad(wurzel = process.cwd()) {
  const p = process.env.SCHADEN_LESER || path.join(wurzel, 'tools', 'replay-voll', 'bin', 'Release', 'net10.0', 'ReplayVollReplayReader.dll');
  return fs.existsSync(p) ? p : null;
}

/** Ein Replay lesen: dotnet <Leser> <datei> -> kompaktes Spiel (lib/creatorWertung kompaktAusReplay). */
export function liesReplay(datei, leser, frist = 170_000) {
  return new Promise((fertig) => {
    execFile('dotnet', [leser, datei], { maxBuffer: 400 * 1024 * 1024, timeout: frist, killSignal: 'SIGKILL', env: { ...process.env, REPLAY_SEKUNDEN: '160' } }, (fehler, ausgabe, stderr) => {
      if (fehler) { fertig({ ok: false, fehler: `The replay could not be read (${String(stderr || fehler.message).trim().slice(0, 160)}).` }); return; }
      try {
        const k = kompaktAusReplay(JSON.parse(ausgabe));
        if (!k.teams.length) { fertig({ ok: false, fehler: 'The replay has no players - is it the replay of a whole match?' }); return; }
        fertig({ ok: true, spiel: k });
      } catch (e) { fertig({ ok: false, fehler: `The reader's answer was unreadable (${e.message}).` }); }
    });
  });
}

const schreibe = (datei, wert) => {
  fs.mkdirSync(path.dirname(datei), { recursive: true });
  fs.writeFileSync(`${datei}.tmp`, JSON.stringify(wert));
  fs.renameSync(`${datei}.tmp`, datei);
};

/**
 * Der Dienst "live": alle hochgeladenen Replays im Eingang lesen, eines nach dem anderen. Gibt die Zahl der gelesenen zurueck.
 * eingang: <LIVE_ORT>/eingang, ziel: <LIVE_ORT>. Laeuft schon ein Durchgang, kommt der naechste erst danach (laeuft).
 */
let laeuft = false;
let zuletztGemeldet = 0;
/** Lebenszeichen des Dienstes fuer die Seite (webDienstStand): hoechstens jede Minute geschrieben. */
export const DIENST_DATEI = '_dienst.json';
export async function creatorReplaysNehmen({ eingang, ziel, leser, log = () => {} }) {
  if (Date.now() - zuletztGemeldet > 60_000) {
    zuletztGemeldet = Date.now();
    try { schreibe(path.join(ziel, ERGEBNIS, DIENST_DATEI), { zeit: Date.now(), leser: Boolean(leser) }); } catch { /* ohne Lebenszeichen */ }
  }
  if (laeuft || !leser) return 0;
  const ordner = path.join(eingang, ORDNER);
  let namen = [];
  try { namen = fs.readdirSync(ordner).filter((n) => n.endsWith('.replay') && NAME_MUSTER.test(n.slice(0, -7))); } catch { return 0; }
  if (!namen.length) return 0;
  laeuft = true;
  let zahl = 0;
  try {
    for (const n of namen) {
      const name = n.slice(0, -7);
      const datei = path.join(ordner, n);
      // Noch im Schreiben (der Webserver benennt erst am Ende um) - .replay steht erst, wenn die Datei vollstaendig ist.
      const start = Date.now();
      const r = await liesReplay(datei, leser);
      schreibe(path.join(ziel, ERGEBNIS, `${name}.json`), { ...r, name, gelesen: Date.now(), dauerMs: Date.now() - start });
      fs.rmSync(datei, { force: true });
      log(`Creator-Replay ${name}: ${r.ok ? `${r.spiel.menschen} Spieler, ${r.spiel.teams.length} Teams` : r.fehler} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
      zahl += 1;
    }
  } finally { laeuft = false; }
  // Alte Ergebnisse (eine Woche) weg - der Webserver hat sie laengst in die Session uebernommen.
  try {
    const ergebnisse = path.join(ziel, ERGEBNIS);
    for (const n of fs.readdirSync(ergebnisse)) {
      const p = path.join(ergebnisse, n);
      if (Date.now() - fs.statSync(p).mtimeMs > 7 * 86_400_000) fs.rmSync(p, { force: true });
    }
  } catch { /* ohne Aufraeumen */ }
  return zahl;
}
