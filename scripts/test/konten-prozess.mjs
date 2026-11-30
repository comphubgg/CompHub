// Hilfsprozess fuer scripts/test/kontenAblage.test.mjs: ein "Server" mit eigenem Zwischenspeicher, der lib/konten.ts frisch laedt und die Schritte
// der Anmelde- und Stimm-Routen nachbildet. Gibt das Ergebnis als JSON aus. Nur gegen den nachgebauten Dienst des Tests, nie gegen echte Daten.
import path from 'node:path';
import { createJiti } from 'jiti';

const WURZEL = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const jiti = createJiti(import.meta.url, { alias: { '@': WURZEL } });
const k = await jiti.import(`${WURZEL}/lib/konten.ts`);
const aw = await jiti.import(`${WURZEL}/lib/awards.ts`);
const out = {};
for (const s of JSON.parse(process.argv[2])) {
  if (s.art === 'google') {
    // wie app/api/auth/google/callback
    let konto = await k.nachDienst('google', s.gid);
    if (!konto) { const v = await k.nachEmail(s.email); if (v) konto = await k.verknuepfe(v.id, 'google', s.gid); }
    if (!konto) { const e = await k.anlegen({ email: s.email, name: s.name, dienst: { art: 'google', id: s.gid } }); konto = 'fehler' in e ? null : e.konto; }
    if (konto) await k.merkeAnmeldung(konto.id);
    out[s.als] = konto?.id ?? null;
  } else if (s.art === 'passwort') {
    out.passwort = await k.setzePasswort(out[s.wer], 'geheim12345');
  } else if (s.art === 'gleichzeitig') {
    await Promise.all([k.aendern(out[s.wer], { socials: { x: 'abc' } }), k.anlegen({ email: 'zwei@test.invalid', name: 'Zwei', dienst: { art: 'google', id: 'g2' } })]);
  } else if (s.art === 'loeschen') {
    out.geloescht = await k.loesche(out[s.wer]);
  } else if (s.art === 'stimme') {
    // wie app/api/awards/stimme mit lib/awardsZugang waehler
    const konto = await k.nachId(out[s.wer]);
    const frueher = k.vorgaengerAus(konto, await k.liesGraeber());
    out[`${s.wer}:${s.kat}`] = await aw.stimmeEintragen(s.tag, s.kat, k.kennungVonKonto(konto), s.nom, frueher);
    out[`frueher:${s.wer}`] = frueher;
  }
}
console.log(JSON.stringify(out));
process.exit(0);
