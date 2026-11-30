/*
 * Sperrlisten je Veranstalter (Betreiber, 30.11.2026: "wie Yunites Ban-Check"): der CompHub Cup (Admin) und jede Creator-Seite (der Creator unter
 * /c/<slug>/manage) haben JE EINE EIGENE Liste - eine Sperre bei Creator A gilt nicht bei Creator B und nicht beim CompHub Cup. Eintraege nach
 * bestaetigter Epic-Id (Suche unter bekannten Konten oder Id einfuegen), mit Grund und Datum; entsperren loescht den Eintrag.
 * Durchgesetzt: Anmeldung (neutrale Absage), Auswahl/Annahme, Hand heben, Dispatch - und in der Party: der Lobby-Bot liest ALLE Epic-Ids der
 * Party und setzt keinen Schluessel, wenn einer gesperrt (oder nicht im angemeldeten Team) ist (lib/lobbyAuftraege.mjs fremdeInParty).
 * Reine Logik; Ablage lib/sperrlisten.ts (privat, lib/ablage). scripts/test/sperrliste.test.mjs prueft das hier.
 */

const id32 = (x) => String(x ?? '').replace(/-/g, '').trim().toLowerCase();
/** Die neutrale Absage (nie "du bist gesperrt" - kein Streit in der Anmeldung). */
export const SPERR_ABSAGE = 'Registration is not possible for this account. Questions? Contact the organizer.';

/** Ein Eintrag aus der Eingabe: { epicId, name?, grund? } -> Eintrag oder { fehler }. */
export function sperrEintrag(roh, von = '', jetzt = Date.now()) {
  const epicId = id32(roh?.epicId);
  if (!/^[0-9a-f]{32}$/.test(epicId)) return { fehler: 'Epic account id: 32 characters (0-9, a-f).' };
  return {
    eintrag: {
      epicId, name: String(roh?.name ?? '').trim().slice(0, 40), grund: String(roh?.grund ?? '').trim().slice(0, 300), zeit: jetzt, von: String(von).slice(0, 60),
    },
  };
}

/** Ist diese Epic-Id auf der Liste? liste: { epicId: Eintrag }. */
export function istGesperrt(liste, epicId) {
  const e = id32(epicId);
  return Boolean(e && liste?.[e]);
}

/** Wer von diesen (Epic-Ids) gesperrt ist. */
export function gesperrteVon(liste, ids) {
  return (ids ?? []).map(id32).filter((e) => e && liste?.[e]);
}

/** Alle Ids (fuer den Lobby-Auftrag: der Bot prueft die Party dagegen). */
export const sperrIds = (liste) => Object.keys(liste ?? {});

/** Die Host-Kennung fuer die Ablage: 'comphub' (Cup) oder 'creator-<slug>'. */
export function hostKennung(host) {
  const h = String(host ?? '');
  if (h === 'comphub') return h;
  const m = /^creator-([a-z0-9-]{3,32})$/.exec(h);
  return m ? h : null;
}
