/*
 * Ein gueltiges Epic-Token ueber Laeufe hinweg wiederverwenden (13.12.2026).
 *
 * Bis dahin meldete sich jeder GitHub-Lauf neu an: replays-schnell alle 15 Minuten, dazu Nacharbeit, Planer, voll - zusammen mehrere hundert
 * Anmeldungen am Tag von staendig wechselnden Rechner-Adressen. Jede davon bestaetigte Epic, dass hier ein Automat haemmert. Ein Geraete-Token haelt
 * zwei Stunden, ein App-Token vier: wird es zwischen den Laeufen aufgehoben, genuegen rund 12 bis 24 Anmeldungen am Tag.
 *
 * Aufgehoben wird es NUR verschluesselt (AES-256-GCM). Das Repo ist oeffentlich und der GitHub-Cache gehoert zwar nicht dazu, aber ein Bearer-Token
 * gehoert nirgends im Klartext hin. Der Schluessel steht allein im Secret EPIC_TOKEN_SCHLUESSEL (eine beliebige lange Zeichenkette, hier zu 32 Byte
 * gehasht); ohne ihn wird nichts gespeichert und alles laeuft wie bisher (Anmeldung je Lauf). Die Datei liegt ausserhalb von Git (EPIC_TOKEN_DATEI
 * oder <Datenordner>/epic-token.enc) und wird nie als Artefakt oder an den Release geladen.
 *
 * Aufbau der Datei: 12 Byte IV | 16 Byte GCM-Tag | Geheimtext. Schlaegt das Entschluesseln fehl (falscher Schluessel, halbe Datei), gilt sie als nicht
 * vorhanden - dann wird eben neu angemeldet.
 */
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'fs';
import path from 'path';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

const NAME = 'epic-token.enc';

let ort = process.env.EPIC_TOKEN_DATEI || '';
/** Wo die Datei liegt - einmal je Vorgang gesetzt (Datenordner des Aufrufers). */
export function tokenOrt(datenOrdner) {
  if (!process.env.EPIC_TOKEN_DATEI && datenOrdner) ort = path.join(datenOrdner, NAME);
  return ort;
}

function schluessel() {
  const s = process.env.EPIC_TOKEN_SCHLUESSEL;
  if (!s || s.length < 8) return null;
  return createHash('sha256').update(s, 'utf8').digest(); // 32 Byte fuer AES-256
}

/** Werden Tokens ueberhaupt aufgehoben? Nur mit Schluessel und Ort. */
export function tokenGesichert() {
  return Boolean(schluessel() && ort);
}

/** Den gespeicherten Stand lesen ({ app?, user? }) oder null. */
export function tokenLaden() {
  const key = schluessel();
  if (!key || !ort) return null;
  try {
    const roh = readFileSync(ort);
    if (roh.length < 29) return null;
    const iv = roh.subarray(0, 12);
    const tag = roh.subarray(12, 28);
    const text = roh.subarray(28);
    const d = createDecipheriv('aes-256-gcm', key, iv);
    d.setAuthTag(tag);
    const klar = Buffer.concat([d.update(text), d.final()]).toString('utf8');
    const j = JSON.parse(klar);
    return j && typeof j === 'object' ? j : null;
  } catch {
    return null; // falscher Schluessel oder kaputte Datei - dann neu anmelden
  }
}

/** Den Stand schreiben (erst daneben, dann umbenennen - nie eine halbe Datei). */
export function tokenSpeichern(daten) {
  const key = schluessel();
  if (!key || !ort) return;
  try {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', key, iv);
    const text = Buffer.concat([c.update(JSON.stringify(daten), 'utf8'), c.final()]);
    const tag = c.getAuthTag();
    mkdirSync(path.dirname(ort), { recursive: true });
    const tmp = `${ort}.${process.pid}.tmp`;
    writeFileSync(tmp, Buffer.concat([iv, tag, text]));
    renameSync(tmp, ort);
  } catch { /* kein beschreibbarer Ort - dann bleibt es beim Speicher des Vorgangs */ }
}
