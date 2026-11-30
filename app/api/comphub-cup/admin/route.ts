import { NextResponse } from 'next/server';
import { istAdminAnfrage } from '@/lib/adminPruefung';
import {
  cupSchliessen, cupWiederOeffnen, cupAuswahlSetzen, cupEntfernen, cupEinstellen, cupBenachrichtigen, cupKanaeleAushaengen,
  cupLobbyDispatch, cupLobbyAbbrechen, cupHandRunter, cupLobbyEinstellen, cupLobbyNachrichten, cupErgebnisNachricht, cupBotFreundeAufraeumen, cupSperre, cupEntsperren, cupEpicSuche, cupVerifizierungPosten, cupVerifizierungPruefen, cupVerifizierungEinstellen,
} from '@/lib/comphubCup';

/*
 * COMPHUB CUP #1 - die Admin-Knoepfe auf /cup (nur Admin, serverseitig geprueft).
 *
 *   { was: 'schliessen', modus? }        "500 reached": Abstimmung zu, Modus fest, Auswahl nach Anmelde-Reihenfolge, Meldung in #cup-announcements
 *   { was: 'oeffnen' }                   Abstimmung wieder auf (Auswahl verfaellt)
 *   { was: 'auswahl', schluessel, drin } ein Team hinein / heraus
 *   { was: 'entfernen', id }             eine Anmeldung loeschen
 *   { was: 'einstellen', cupTag?, karte? } Cup-Tag-Bereiche freischalten, Link der Drop Map
 *   { was: 'benachrichtigen' }           alle: drin oder Warteliste (Discord-DM, sonst E-Mail)
 *   { was: 'kanaele' }                   die Aushaenge in die Kanaele der Kategorie COMPHUB CUP
 *   { was: 'lobby', schluessel?, nur }   "Dispatch": Teams an die Lobby-Bots (nur: 'haende' | 'alle' | [Team-Schluessel]) - lib/cupLobby.mjs
 *   { was: 'lobby-abbrechen', team }     einen laufenden Lobby-Auftrag abbrechen
 *   { was: 'hand-runter', id }           die Hand eines Spielers senken
 *   { was: 'lobby-einstellen', modus?, fristen?, regeln?, ohneBefoerdern? }  Weg der Lobby-Bots, Fristen je Schritt, Regeln fuer die "Key is set"-DM
 *   { was: 'freund-erinnern' }           "Remind players who aren't friends yet" (einmal je Spieler)
 *   { was: 'sperre', epicId, name?, grund? } / { was: 'entsperren', epicId } / { was: 'epic-suche', q }   Sperrliste des CompHub Cups
 *   { was: 'verifizierung-posten' | 'verifizierung-pruefen' | 'verifizierung-spitzname', an }   #epic-verification in Discord
 *   { was: 'bot-freunde-aufraeumen' }    nach dem Cup: die Bots loesen die Freundschaften mit den Cup-Spielern
 *   { was: 'ergebnis' | 'ende' }         "Track your results" / "Event finished" an alle ausgewaehlten Spieler (je einmal)
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
// Benachrichtigen schickt bis zu ein paar hundert Nachrichten mit Pausen dazwischen.
export const maxDuration = 300;

export async function POST(request: Request) {
  if (!await istAdminAnfrage()) return NextResponse.json({ ok: false, text: 'not allowed' }, { status: 403 });
  const k = await request.json().catch(() => ({})) as Record<string, unknown>;
  try {
    const r = k.was === 'schliessen' ? await cupSchliessen(k.modus ? String(k.modus) : undefined)
      : k.was === 'oeffnen' ? await cupWiederOeffnen()
        : k.was === 'auswahl' ? await cupAuswahlSetzen(String(k.schluessel ?? ''), k.drin === true)
          : k.was === 'entfernen' ? await cupEntfernen(String(k.id ?? ''))
            : k.was === 'einstellen' ? await cupEinstellen({
              ...(typeof k.cupTag === 'boolean' ? { cupTag: k.cupTag } : {}),
              ...(typeof k.karte === 'string' ? { karte: k.karte } : {}),
            })
              : k.was === 'benachrichtigen' ? await cupBenachrichtigen()
                : k.was === 'kanaele' ? await cupKanaeleAushaengen()
                  : k.was === 'lobby' ? await cupLobbyDispatch({ schluessel: typeof k.schluessel === 'string' ? k.schluessel : undefined, nur: k.nur })
                    : k.was === 'lobby-abbrechen' ? await cupLobbyAbbrechen(String(k.team ?? ''))
                      : k.was === 'hand-runter' ? await cupHandRunter(String(k.id ?? ''))
                        : k.was === 'lobby-einstellen' ? await cupLobbyEinstellen({ modus: k.modus, fristen: k.fristen, regeln: k.regeln, ohneBefoerdern: k.ohneBefoerdern })
                          : k.was === 'freund-erinnern' ? await cupLobbyNachrichten({ erinnern: true })
                            : k.was === 'ergebnis' || k.was === 'ende' ? await cupErgebnisNachricht(k.was)
                              : k.was === 'bot-freunde-aufraeumen' ? await cupBotFreundeAufraeumen()
                                : k.was === 'sperre' ? await cupSperre({ epicId: k.epicId, name: k.name, grund: k.grund })
                                  : k.was === 'entsperren' ? await cupEntsperren(String(k.epicId ?? ''))
                                    : k.was === 'epic-suche' ? await cupEpicSuche(String(k.q ?? ''))
                                      : k.was === 'verifizierung-posten' ? await cupVerifizierungPosten()
                                        : k.was === 'verifizierung-pruefen' ? await cupVerifizierungPruefen()
                                          : k.was === 'verifizierung-spitzname' ? await cupVerifizierungEinstellen(k.an === true)
                        : { ok: false, text: 'Unknown action.' };
    return NextResponse.json(r, { status: r.ok ? 200 : 207 });
  } catch (e) {
    return NextResponse.json({ ok: false, text: (e as Error).message }, { status: 500 });
  }
}
