# Lobby-Bots einrichten (wie Yunite)

Die Lobby-Bots bringen am Cup-Tag jedes Team in eine Fortnite-Party, in der der **Custom-Matchmaking-Schluessel** schon gesetzt ist.
Die Spieler sehen den Schluessel nie. Ablauf fuer den Spieler: Hand heben (Discord oder Cup-Seite), Freundschaftsanfrage vom Bot annehmen,
Party-Einladung annehmen, "Bereit" druecken.

Dafuer braucht CompHub **eigene Epic-Konten nur fuer die Bots**. Nie dein persoenliches Konto nehmen.

---

## Wichtig vorher: das Risiko

Epics Nutzungsbedingungen (Abschnitt 4 "Gameplay Integrity", Stand 10.09.2026) verbieten:
*"Use bot software or services to automate your use of Licensed Products"*.
Yunite und andere Lobby-Bots arbeiten trotzdem seit Jahren so. Epic kann ein Bot-Konto aber jederzeit sperren.

Darum:

- **Nur frische Konten nur fuer die Bots.** Kein Geld, keine Skins, nichts, was dir fehlen wuerde.
- **Nie dein eigenes Konto** und nie das Konto "comphub." (das braucht der Match-ID-Finder).
- Wird ein Bot gesperrt, uebernimmt ein anderer. Darum am besten **3 Bots**.

---

## Schritt 1: Epic-Konten anlegen (je Bot einmal)

Fuer jeden Bot brauchst du eine eigene E-Mail-Adresse (z. B. `comphub.lobby1@...`, `comphub.lobby2@...`).

1. Ein **privates Browserfenster** oeffnen (Chrome: `Strg + Umschalt + N`). So bleibt dein eigenes Epic-Konto aussen vor.
2. Auf <https://www.epicgames.com/id/register> ein neues Konto anlegen.
3. Als **Anzeigename** etwas Klares nehmen, z. B. `CompHub Lobby 1`, `CompHub Lobby 2`, `CompHub Lobby 3`.
   Die Spieler sehen diesen Namen bei der Freundschaftsanfrage und auf der Cup-Seite.
4. Die E-Mail bestaetigen (Link in der Mail anklicken).
5. **Zwei-Faktor-Anmeldung (2FA) einschalten** (Konto > Passwort & Sicherheit). Das schuetzt das Konto.
6. Das private Fenster **noch offen lassen** und gleich mit Schritt 2 weitermachen.

## Schritt 2: Den Geraete-Zugang holen (je Bot einmal)

Der Dienst meldet sich nicht mit dem Passwort an, sondern mit einem "Geraete-Zugang" (device auth). Den holst du so:

1. Auf deinem PC im Projektordner ein Terminal oeffnen und eingeben (bei Bot 2 eine `2` statt der `1` usw.):

   ```
   node scripts/epic-login.js --lobby 1
   ```

2. Das Programm zeigt eine Adresse. Diese Adresse **im privaten Fenster** oeffnen (dort, wo du mit dem Bot-Konto angemeldet bist).
3. Dort steht eine Zeile wie `{"warning":"...","authorizationCode":"a1b2c3...","sid":null}`. Die **ganze Zeile** kopieren.
4. Im Terminal einfuegen und `Enter` druecken.
5. Am Ende steht eine Zeile, die mit `LOBBY_BOT_1=` anfaengt. **Diese Zeile kopieren** - sie ist geheim (wie ein Passwort).
   Sie liegt auch in `data/lobby-bot-1.json`.
6. Das private Fenster schliessen. Fuer den naechsten Bot wieder ein neues privates Fenster oeffnen und Schritt 1 + 2 wiederholen.

## Schritt 3: Auf dem Server eintragen

1. Auf dem Server die Datei `/opt/comphub/web.env` oeffnen (z. B. `nano /opt/comphub/web.env`).
2. Ganz unten die Zeilen aus Schritt 2 einfuegen, je Bot eine:

   ```
   LOBBY_BOT_1={"accountId":"...","deviceId":"...","secret":"..."}
   LOBBY_BOT_2={"accountId":"...","deviceId":"...","secret":"..."}
   LOBBY_BOT_3={"accountId":"...","deviceId":"...","secret":"..."}
   ```

3. Speichern (`Strg + O`, `Enter`, `Strg + X`).
4. Den Dienst neu starten:

   ```
   cd /opt/comphub && docker compose up -d --force-recreate lobby
   ```

(Optional, spaeter: `LOBBY_DIENST_GEHEIM=irgendein-langes-zufallswort` in `web.env` sorgt dafuer, dass nur die Seite mit dem Dienst sprechen
darf. Er wirkt erst, wenn auch die Seite neu gestartet ist - bis dahin zeigt /cup "Lobby service not reachable". Der Dienst ist ohnehin nur im
internen Netz des Servers erreichbar.)

## Schritt 4: Pruefen, ob alles laeuft

1. Protokoll ansehen:

   ```
   cd /opt/comphub && docker compose logs --tail 30 lobby
   ```

   Dort soll je Bot stehen: `[bot 1] bereit: CompHub Lobby 1 (...), 0 Freunde`.
   Steht dort `Anmeldung gescheitert`, stimmt die Zeile in `web.env` nicht - Schritt 2 fuer diesen Bot wiederholen.

2. **Der Test zwischen zwei Bots** (beruehrt keinen Spieler): Bot 1 schickt Bot 2 eine Freundschaftsanfrage, erstellt eine Party mit
   Test-Schluessel, laedt Bot 2 ein, macht ihn zum Leiter und geht. Danach prueft Bot 2, ob der Schluessel noch in der Party steht.

   ```
   cd /opt/comphub && docker compose exec lobby node scripts/lobby-dienst.mjs --probe-zwei
   ```

   Am Ende muss stehen: `PROBE ERGEBNIS: alles ok`.

3. Auf <https://www.thecomphub.com/cup> (als Admin) steht unten unter **4 · Lobby bots** jetzt jeder Bot mit "ready".

## Am Cup-Tag

1. Auf /cup als Admin: **Unlock cup-day sections**. Dann sehen die ausgewaehlten Spieler den Knopf **✋ Raise hand**.
2. In Discord: **Post cup channel texts** druecken - in `#cup-support` erscheint der Knopf **✋ Raise hand**.
3. Den **Custom-Matchmaking-Schluessel** unter "4 · Lobby bots" eintragen.
4. **Dispatch raised hands** (nur wer die Hand gehoben hat) oder **Dispatch all selected** (alle ausgewaehlten Teams).
5. Je Team siehst du live: Freundschaftsanfrage raus, Party mit Schluessel, Einladung raus, Leiter gewechselt, fertig - oder den Fehler.
6. Neues Spiel mit neuem Schluessel: neuen Schluessel eintragen und wieder **Dispatch** druecken.

## Wenn etwas nicht klappt

| Was du siehst | Was es heisst | Was du tust |
| --- | --- | --- |
| "Lobby service not reachable" | Der Dienst laeuft nicht | `docker compose ps lobby`, dann `docker compose up -d lobby` |
| "Not active: kein Bot-Konto eingerichtet" | Keine `LOBBY_BOT_...` in `web.env` | Schritt 3 |
| Bot steht auf "gesperrt" | Epic hat das Konto gesperrt oder der Zugang ist ungueltig | Neues Konto anlegen (Schritt 1-3) mit der naechsten Nummer |
| "Friend request sent" bleibt stehen | Der Spieler hat die Anfrage nicht angenommen | Spieler soll in Fortnite unter Freunde > Anfragen annehmen, dann "send again" |
| "nimmt keine Freundschaftsanfragen an" | Der Spieler hat Anfragen in Epic abgeschaltet | Spieler soll selbst den Bot (Anzeigename) als Freund hinzufuegen, dann "send again" |

Grenzen: Epic erlaubt hoechstens **1000 Freunde** je Konto - ab 990 nimmt ein Bot keine neuen Teams mehr, dann uebernimmt ein anderer.
Jeder Bot betreut immer **nur ein Team gleichzeitig** (ein Konto kann nur in einer Party sein). Mit 3 Bots dauert ein Team etwa
eine halbe Minute, wenn alle sofort annehmen.
