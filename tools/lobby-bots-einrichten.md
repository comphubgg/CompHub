# Lobby-Bots einrichten (wie Yunite)

Die Lobby-Bots setzen am Cup-Tag (und bei Creator-Customs) jedem Team den **Custom-Matchmaking-Schluessel** in die Party - wie Yunite:
der Bot **kommt in die Party, in der das Team schon ist**, setzt den Schluessel und geht. Die Spieler tippen den Schluessel nie ein.
Gratis-Yunite schafft nur 15 Spieler - die Bots schaffen den ganzen Cup.

Du brauchst dafuer **10 eigene Epic-Konten nur fuer die Bots**: `CompHub1` bis `CompHub10`. Nie dein persoenliches Konto, nie "comphub.".

**Risiko:** Epics Regeln verbieten Bot-Software. Yunite und andere machen es trotzdem seit Jahren, aber Epic kann ein Bot-Konto sperren.
Darum nur frische Konten ohne Geld und Skins. Wird einer gesperrt, uebernehmen die anderen seine Spieler von selbst.

Zeitaufwand: etwa 30 Minuten fuer alles.

---

## Der schnelle Weg: alle 10 Bots mit EINEM Befehl (am PC)

Du tippst nur noch die **Passwoerter** ein - kein Kopieren, kein Einfuegen, kein Server-Befehl von Hand.

**Das brauchst du bereit:**

- Die 10 Bot-Konten `CompHub1` bis `CompHub10` (noch keine? Erst **Schritt 1** unten).
- Ihre **Passwoerter** - oder einen Passwort-Manager, der in privaten Fenstern ausfuellen darf (Edge-Passwoerter gehen dort;
  eine Erweiterung wie Bitwarden nur mit "In InPrivate zulassen").
- **Gmail offen** - Epic schickt beim Anmelden manchmal einen Code per E-Mail.
- Fuer den Schluss: das **Server-Passwort** fuer `root@169.58.181.149` (liegt der Schluessel `.ssh\comphub_server` auf dem PC,
  nimmt das Programm ihn von selbst).
- Freiwillig: eine Datei `bots-konten.txt` im Ordner `CompHub-Bots` (in deinem Benutzerordner) mit den Anmelde-Adressen, je Zeile
  Name, Tabulator, Adresse - zum Beispiel:

  ```
  # Name<TAB>Anmelde-Adresse
  CompHub1	deine.adresse+comphub1@gmail.com
  CompHub2	deine.adresse+comphub2@gmail.com
  ```

  Dann steht bei jedem Bot "Melde dich an mit: ..." und die Adresse liegt schon in der Zwischenablage (`Strg + V`). Diese Datei bleibt
  auf deinem PC - nie ins Repo, nie verschicken.

**So geht es:**

1. **PowerShell** oeffnen (Windows-Taste, `powershell` tippen, Enter).
2. Diese **eine** Zeile ganz kopieren, mit **Rechtsklick** einfuegen, **Enter**:

   ```
   mkdir "$HOME\CompHub-Bots" -Force | Out-Null; cd "$HOME\CompHub-Bots"; iwr https://raw.githubusercontent.com/comphubgg/CompHub/main/scripts/lobby-bots-verbinden.js -OutFile lobby-bots-verbinden.js -UseBasicParsing; node lobby-bots-verbinden.js
   ```

   (Liegt das Programm schon im Ordner, reicht: `cd $HOME\CompHub-Bots; node lobby-bots-verbinden.js`)
3. **Enter** zum Starten. Dann je Bot, von selbst nacheinander:
   - Ein **privates Edge-Fenster** mit Epics Anmeldung geht auf.
   - Dort E-Mail des genannten Bots (z. B. `CompHub3`) eingeben bzw. einfuegen, **Passwort** eintippen, ggf. den **Code aus Gmail**.
     Fragt Epic, ob du den Zugriff erlauben willst: **bestaetigen**.
   - Das Programm merkt von selbst, dass du fertig bist, prueft den Namen und zeigt `CompHub3 ✓`. Das Fenster schliessen - das
     naechste kommt gleich.
4. Am Ende fragt es **einmal**: `Jetzt auf den Server ... hochladen ...? (j/n)` - `j` und Enter. Fragt der Server nach dem Passwort:
   eintippen (man sieht nichts), Enter (bis zu zweimal). Bei "Are you sure you want to continue connecting": `yes`.
   Das Programm laedt die Datei hoch, traegt die Bots auf dem Server ein (Schritt 4 unten, von selbst) und macht die **Probe**.
5. Ganz unten steht:

   ```
   Verbunden (PC):  10/10 ✓
   Server:          10/10 angemeldet ✓
   Probe Bot 1 + 2: ok ✓

   FERTIG: 10/10 ✓
   ```

   Steht irgendwo `✗`: **Screenshot schicken**.

Gut zu wissen:

- Falsches Konto erwischt? Das Programm sagt es. Ist es ein anderer CompHub-Bot, der noch fehlt, speichert es ihn trotzdem richtig.
  Sonst: alle privaten Fenster schliessen, Enter, nochmal.
- Fenster aus Versehen zu? Im PowerShell-Fenster **Enter** - es geht wieder auf. Einen Bot auslassen: `x` und Enter.
- Abbrechen mit `Strg + C` ist harmlos: fertige Bots stehen schon in `lobby-bots.env` (im Ordner `CompHub-Bots`). Nochmal starten -
  die fertigen werden uebersprungen, danach kommt wieder die Frage zum Hochladen.
- Einen Bot neu verbinden (z. B. Nr. 4): `node lobby-bots-verbinden.js --neu 4` - der alte Zugang wird bei Epic geloescht.
- Klappt der neue Weg gar nicht: `node lobby-bots-verbinden.js --manuell` ist der alte Weg (Zeile kopieren und einfuegen, Schritt 2 unten).
- `lobby-bots.env` ist **geheim wie ein Passwort** - nicht verschicken. Auf dem Server wird die hochgeladene Kopie nach dem Eintragen geloescht.

Die Schritte 2 bis 4 unten sind derselbe Weg **von Hand** - nur noetig, wenn der schnelle Weg nicht geht.

---

## Schritt 1: 10 Epic-Konten anlegen (am PC)

Alle 10 Konten koennen an **deine eine Gmail-Adresse** gehen - mit einem `+`. Heisst deine Adresse `max.muster@gmail.com`, nimmst du:

| Konto | E-Mail | Anzeigename |
| --- | --- | --- |
| 1 | `max.muster+comphub1@gmail.com` | `CompHub1` |
| 2 | `max.muster+comphub2@gmail.com` | `CompHub2` |
| ... | ... | ... |
| 10 | `max.muster+comphub10@gmail.com` | `CompHub10` |

Alle Mails landen in deinem normalen Gmail-Posteingang. Je Konto:

1. Ein **privates Fenster** oeffnen (Edge: `Strg + Umschalt + N`).
2. <https://www.epicgames.com/id/register> - Konto anlegen, Anzeigename genau `CompHub1` (beim naechsten `CompHub2` usw.).
3. Die Bestaetigungs-Mail in Gmail anklicken.
4. Das private Fenster **schliessen**. Dann das naechste Konto.

## Schritt 2 (von Hand): Alle Bots verbinden mit Kopieren und Einfuegen

1. **PowerShell** im Ordner `CompHub-Bots` oeffnen (wie oben: `cd $HOME\CompHub-Bots`).
2. Eintippen und **Enter**:

   ```
   node lobby-bots-verbinden.js --manuell
   ```

3. Das Programm geht die Bots der Reihe nach durch. Je Bot:
   - **Enter** druecken - ein privates Edge-Fenster mit der Epic-Anmeldung geht auf.
   - Dort mit dem genannten Bot anmelden (z. B. `CompHub3`).
   - Danach steht im Fenster eine Zeile wie `{"warning":"...","authorizationCode":"a1b2...",...}`. Die **ganze Zeile** kopieren
     (`Strg + A`, `Strg + C`), in PowerShell mit **Rechtsklick** einfuegen, **Enter**.
   - Es erscheint `CompHub3 ✓`. Das private Fenster **schliessen**. Weiter mit dem naechsten.
4. Am Ende steht: `Verbunden: 10/10 in lobby-bots.env`. Die Frage zum Hochladen mit `n` beantworten, wenn du Schritt 3 und 4 selbst machst.

Gut zu wissen:

- Alles landet in **einer** Datei `lobby-bots.env` im Ordner `CompHub-Bots`. Sie ist **geheim wie ein Passwort** - nicht verschicken, nicht teilen.
  Sie kommt nie ins Repo (steht in `.gitignore`).
- Das Programm prueft den Namen. Warst du mit dem falschen Konto angemeldet, sagt es das - alle privaten Fenster schliessen, nochmal.
- Abgebrochen oder einer fehlt? Einfach **nochmal starten** - fertige Bots werden uebersprungen.
- Einen Bot neu verbinden (z. B. Nr. 4): `node lobby-bots-verbinden.js --neu 4 --manuell`
- Nur einige: `node lobby-bots-verbinden.js --von 3 --bis 5 --manuell`

## Schritt 3 (von Hand): Die Datei auf den Server kopieren (am PC)

In derselben PowerShell (im Ordner `CompHub-Bots`) eintippen und **Enter**, dann das Server-Passwort eingeben (beim Tippen ist nichts zu sehen):

```
scp .\lobby-bots.env root@169.58.181.149:/root/lobby-bots.env
```

## Schritt 4 (von Hand): Auf dem Server eintragen (ein Befehl)

1. Einloggen (Passwort wie eben):

   ```
   ssh root@169.58.181.149
   ```

2. Diese **eine** lange Zeile ganz kopieren, mit **Rechtsklick** einfuegen, **Enter**:

   ```
   curl -fsSL -o /root/lobby-bots-installieren.sh https://raw.githubusercontent.com/comphubgg/CompHub/84918dfa44e72dead309a6c4d50418a4e2d80ce1/deploy/lobby-bots-installieren.sh && echo "1e4d6fedd45d72300d99877ca6d9210f06789362c5445a4a69e2a83101026d2f  /root/lobby-bots-installieren.sh" | sha256sum -c && bash /root/lobby-bots-installieren.sh
   ```

   Das Skript (festgelegter Stand, per Pruefsumme geprueft) sichert zuerst `web.env`, ersetzt darin die alten `LOBBY_BOT_`-Zeilen durch die
   neuen, loescht die kopierte Datei, startet **nur** den Lobby-Dienst neu (die Seite laeuft weiter), wartet auf die Anmeldung aller Bots und
   macht die **Probe**: Bot 1 und Bot 2 werden Freunde, Bot 1 spielt das Team (eigene Party), Bot 2 kommt per Beitrittsanfrage hinein, probiert
   den Schluessel ohne Befoerderung, wird befoerdert, setzt ihn, gibt den Leiter zurueck und geht. Kein Spieler merkt davon etwas. 1-2 Minuten.

3. Zuerst muss `/root/lobby-bots-installieren.sh: OK` erscheinen, ganz unten dann:

   ```
   Eingetragen: 10   Angemeldet: 10/10   Probe Bot 1 + 2: ok
   ERGEBNIS: OK
   ```

   Steht dort `FAILED` oder `ERGEBNIS: FAIL`: **Screenshot schicken**. Darueber steht, welcher Bot nicht ging, und die Zeile zum Zurueckgehen.
4. `exit` tippen, **Enter**.

Spaeter einen Bot ersetzen: der schnelle Weg mit `--neu N` und `j` beim Hochladen (oder von Hand: Schritt 2 mit `--neu N`, dann Schritt 3
und 4 - immer die ganze Datei, das Skript ersetzt alle Bots).

## Schritt 5: Nachsehen

Auf <https://www.thecomphub.com/cup> (als Admin) unter **4 · Lobby bots**: jeder Bot mit "ready".

---

## Was ab jetzt von selbst passiert: Vorab-Freundschaften

- Sobald die Auswahl steht ("500 reached") oder du ein Team hinzunimmst, bekommt **jedes ausgewaehlte Team einen festen Bot** (reihum auf alle
  10 verteilt, ein Team = ein Bot). Bei Creator-Sessions genauso, sobald eine Anmeldung angenommen ist.
- Der Bot schickt jedem Spieler eine **Freundschaftsanfrage** - langsam verteilt (je Bot etwa alle 30 Sekunden eine, 100 Spieler in rund
  5 Minuten), damit Epic nicht bremst. Bremst Epic doch, macht der Bot eine Pause und versucht es spaeter wieder.
- Der Spieler sieht auf /cup: **"Accept the friend request from CompHub3 in Fortnite before cup day"**. Dasselbe steht in `#how-to-join` und
  `#cup-information` (nach **Post cup channel texts**) und in der "You're in"-Nachricht.
- Du siehst je Spieler unter **4 · Lobby bots**: `✓ friend`, `… request pending`, `request queued` oder `✗ no friend` (dann soll der
  Spieler den Bot selbst als Freund hinzufuegen - der Bot nimmt an).
- Am Cup-Tag nimmt **Dispatch** zuerst den schon befreundeten Bot: keine Anfrage mehr, nur Beitritt + Schluessel - die Dauer haengt vor allem
  daran, wie schnell der Spieler annimmt und befoerdert (Test mit 1 s Reaktion: ~8 s je Team, 25 Squads auf 10 Bots ~25 s).

## Wer was bekommt (Nachrichten)

Alles kommt als Discord-DM vom CompHub-Bot (farbiger Rand), sonst in seinen Chat unter "Chats", sonst per E-Mail - je Nachricht hoechstens einmal:

- **Bot-Freundschaft:** sobald die Anfrage raus ist ("CompHub3 sent you a friend request - accept it before cup day"). Hat der Spieler
  Anfragen abgeschaltet: "add CompHub3 yourself (Friends → Add friend → type CompHub3)" oder Anfragen einschalten und auf /cup **Send again**.
  Kurz vor dem Cup: Knopf **Remind players who aren't friends yet**.
- **Dispatch:** der Teamchef bekommt die Schritte mit dem Namen seines Bots und der Zeit je Schritt (Standard 30 s).
- **Schluessel gesetzt:** gruen, "ready up now", darunter deine **Regeln** (unter "Lobby bot settings" eintragen) und welche Mitspieler noch
  keine Freunde des Bots sind.
- **Problem:** rot - Frist abgelaufen ("Timed out"), fremder/gesperrter Spieler in der Party ("Rejected") oder Fehler. Hand neu heben.
- **Nach dem ersten Spiel / am Ende:** Knoepfe **Send "track your results"** und **Send "event finished"** (Leaderboard-Knopf).
- **Nicht verifiziert:** wer in Discord die Hand hebt ohne bestaetigtes Epic-Konto, bekommt die rote Nachricht mit "Verify Epic".

## Am Cup-Tag

1. Auf /cup als Admin: **Unlock cup-day sections**. In Discord: **Post cup channel texts**.
2. Den **Custom-Matchmaking-Schluessel** unter "4 · Lobby bots" eintragen: **4-16 Zeichen** (wie Fortnites Dialog "0 / 16", der erst ab
   4 Zeichen "Accept" erlaubt), Buchstaben, Ziffern, `-` und `_`. Kuerzere/laengere nimmt weder die Seite noch der Lobby-Dienst an.
3. **Dispatch all selected** (alle Teams) oder **Dispatch raised hands** (nur wer die Hand gehoben hat).
4. Was der Spieler (Teamchef) tun muss - steht auch in seiner DM und auf /cup:
   1. mit seinem Team in einer Party sitzen, **er als Partyleiter**;
   2. die Benachrichtigung "**CompHub3 moechte deiner Party beitreten**" in Fortnite **annehmen** (das ist NICHT die Freundschaftsanfrage);
   3. den Bot in der Lobby anwaehlen → **Promote to Party Leader** (Stand heute noetig, siehe unten). Im Party-Chat schreibt der Bot
      eine kurze Bitte ohne "promote" und ohne seinen Namen - die machte Fortnites Chatfilter zu Herzen. Text: `LOBBY_CHAT_BITTE` in web.env,
      sonst "Please make me party leader";
   4. sobald der Bot die Party **verlassen** hat: bereit machen.
5. Je Team siehst du live: `join requested → in party → leader → key set → done` - oder "Timed out", "Rejected" (wer in der Party sass),
   "Failed". Folgt Epic einer Befoerderung nicht, faellt der Bot von selbst auf seine **eigene Party** zurueck (Team nimmt dann seine Einladung an).
6. Neues Spiel, neuer Schluessel: eintragen und wieder **Dispatch**.

Der Bot schaut vor dem Schluessel nach, **wer in der Party sitzt** (Leiter wie Mitglieder): sitzt dort jemand, der nicht zum angemeldeten Team
gehoert (oder auf der Sperrliste steht), setzt er **keinen** Schluessel, macht ein Facepalm-Emote und geht. Beim Schluessel tanzt er kurz
(Emotes per `LOBBY_EMOTE_OK` / `LOBBY_EMOTE_NEIN` in web.env aenderbar, leer = aus).

Unter **Lobby bot settings** (aufklappen): Weg (Party des Teams = Standard, oder eigene Party des Bots), Zeit je Schritt, ob befoerdert werden
muss, Regeln fuer die "Key is set"-Nachricht.

## Was Epic erlaubt - und was noch bewiesen werden muss

| Frage | Stand |
| --- | --- |
| Bot kommt per Beitrittsanfrage in eine **private** Party | Ja, Schnittstelle vorhanden (`joinRequests`), der Spieler nimmt die Benachrichtigung an. Bei Party "Freunde/Oeffentlich" tritt der Bot direkt bei. |
| Bot setzt den Schluessel als **einfaches Mitglied** (ohne Befoerderung, wie es Yunites DM verspricht) | Laut fnbr-Code: nein - nur der Leiter darf die Party-Meta schreiben (Epic antwortet `party_change_forbidden`). Der Bot versucht es trotzdem zuerst; die Probe zeigt jeden Versuch. |
| Ein Mitglied macht sich selbst zum Leiter | Nein - nur der Leiter befoerdert. |
| **Spieler koennen den Schluessel lesen?** | **Ja, technisch:** er steht in der Party-Meta, die Epic jedem Party-Mitglied schickt. Im normalen Fortnite steht er nicht offen da; wer aber ein Programm (z. B. fnbr) mit seinem Konto laufen laesst, liest ihn. Das gilt fuer jeden Weg, auch den alten. Yunite loest das mit einem "verschluesselten" Schluessel - das geht nur mit Epic zusammen. |
| Bleibt der Schluessel, wenn der Leiter zurueckgeht / der Bot geht? | Zwischen zwei Bots: zeigt `--probe-zwei`. Mit einem **echten** Fortnite-Client: zeigt erst `--probe-spieler`. Im Betrieb prueft der Bot es nach jeder Rueckgabe und meldet "key was cleared". |

### Die Proben (sobald CompHub1 und CompHub2 verbunden sind)

Auf dem Server:

```
cd /opt/comphub && docker compose exec -T lobby node scripts/lobby-dienst.mjs --probe-zwei 2>&1 | grep PROBE
```

Ganz unten steht eine Tabelle: jeder Versuch ohne Befoerderung mit Epics Antwort, ob ein Mitglied den Schluessel lesen kann, ob er nach
Rueckgabe/Verlassen bleibt, ob Emotes ohne Besitz gehen. Steht dort `ERGEBNIS ohne Befoerderung | MOEGLICH`: unter "Lobby bot settings" das
Haekchen "Party leader must promote the bot" entfernen - dann faellt der Schritt in DM und /cup weg.

Mit dir als Spieler (dein eigenes Konto nur als Gegenueber, nie als Bot). In Fortnite in der Lobby sein, dann auf dem Server:

```
cd /opt/comphub && docker compose exec -T lobby node scripts/lobby-dienst.mjs --probe-spieler <deine Epic-Id> 2>&1 | grep PROBE
```

Das Programm sagt an, wann du was klickst: Freundschaftsanfrage von CompHub1 annehmen (schickt der Bot selbst, falls ihr noch keine Freunde
seid), "CompHub1 moechte deiner Party beitreten" annehmen, CompHub1 zum Partyleiter befoerdern. Am Ende: Screenshot der Tabelle schicken.
Waehrend einer Probe meldet der Lobby-Dienst die benutzten Bots ab (zwei Anmeldungen desselben Kontos stoeren sich) und danach von selbst
wieder an - spaetestens nach 15 Minuten. Anderer Bot: `--bot 3` anhaengen. Die Beitrittsanfrage kommt sofort, sobald du die
Freundschaftsanfrage angenommen hast (frueher wartete die Probe bis zu 15 s auf deine Presence). Die Freundschaft aus der Probe loest der Bot
**2 Stunden nach der Probe** von selbst wieder (seit 05.12.2026; vorher blieb sie stehen).

**Mitschreiben, was dein Fortnite-Client setzt** (`--probe-lauschen`, seit 02.12.2026): Mit `--probe-spieler` wurde der Bot zwar EOS-Partyleiter,
durfte den Schluessel aber nicht setzen - der aktuelle Client haelt Key und Modus vermutlich woanders als in der alten Party-Meta. Diese Probe
raet nicht, sie schaut zu:

```
cd /opt/comphub && docker compose exec -T lobby node scripts/lobby-dienst.mjs --probe-lauschen <deine Epic-Id> 2>&1 | grep --line-buffered PROBE
```

Der Bot kommt wie oben in deine Party (als Mitglied), schickt 4 Varianten der Bitte in den Party-Chat (welche sind lesbar?) und sagt dann
Schritt fuer Schritt an: Custom Key `1573` setzen, Reload: Tournament Settings mit zwei Karten, TEAM FILL umstellen, Battle Royale:
Tournament Settings Solo, normales Battle Royale, Key leeren. Nach jedem Schritt stehen nur die Felder da, die dein Client geaendert hat
(Fortnite-Lobby im party-service und EOS-Party, roh). Zum Schluss: Bot zum Partyleiter machen - er schreibt `1573` genau in diese Felder, auf
mehreren Wegen, und fragt nach jedem angenommenen Weg im Party-Chat "Steht jetzt 1573 in deinem Custom Key?" (mit `ja` / `nein` antworten).
Dann gibt er dir den Leiter zurueck und geht. Hoechstens ~8 Minuten ab dem Beitritt. Alle Schnappschuesse (ohne Token) liegen danach in
`/opt/comphub/lobby/probe-lauschen-<zeit>.json`. Anderer Testschluessel: `--schluessel ABCD` (4-16 Zeichen).

## Konto verbinden in Discord (Kategorie CONNECT ACCOUNT)

Seit 30.11.2026 allgemein, nicht nur fuer den Cup (lib/discordVerbinden). Auf **/admin/accounts** unter **Discord · Connect account** (von /cup
verlinkt): erst **Upload brand emojis** (Twitch-Glitch und CompHub-Logo als Knopf-Symbole; Epic bleibt ✅, weil Epics Markenseiten keinen
automatischen Abruf erlauben), dann **Rebuild connect category**. Der Bot legt die Kategorie "🔗 CONNECT ACCOUNT" unter der Welcome-Kategorie an,
darin #comphub-account, #epic-games, #twitch, #my-account und - statt eines neuen #stats - das vorhandene #check-stats (nur verschoben). @everyone
liest nur, der Bot schreibt. Ein zweiter Druck bearbeitet die Aushaenge; Kanaele duerfen umbenannt werden (Ids sind gemerkt). Den frueheren
Einzelkanal (#connect-account) loescht er - nur genau den gemerkten. **Sync roles** gibt jedem Konto mit Discord die Rolle "CompHub Account"
(dazu Verified/Streamer); **Register commands** meldet /stats (mit `only_me`) usw. neu an.

Was du in Discord einstellen musst (Server-Einstellungen → Rollen):

1. Die Rolle des CompHub-Bots braucht **Rollen verwalten** (Manage Roles); fuer den Spitznamen auch **Spitznamen verwalten** (Manage Nicknames);
   fuer das Anlegen/Umbenennen des Kanals **Kanaele verwalten** (Manage Channels).
2. Die Rolle des Bots muss in der Liste **ueber** "CompHub Account", "Verified" und "Streamer" stehen (hinziehen) - sonst darf er sie nicht vergeben.
3. **Check bot permissions** sagt dir genau, was noch fehlt. Fuer **Sync roles** hilft der "Server Members Intent" (wie bei den Willkommens-DMs).

Wer ohne Verifizierung in Discord die Hand hebt, bekommt die rote Nachricht mit seinem persoenlichen Verify-Link.

## Sperrliste und Freundesliste

- **Ban list · CompHub Cup** (unten auf /cup): Spieler suchen (Epic-Name) oder Epic-Id einfuegen, Grund optional, **Ban** / **unban**. Gilt
  nur fuer den CompHub Cup - jeder Creator hat unter /c/<slug>/manage seine eigene Liste. Gesperrte koennen sich nicht anmelden (neutrale
  Absage), werden nicht ausgewaehlt, und der Bot setzt keinen Schluessel, solange einer in der Party sitzt.
- Die Bots nehmen nur Freundschaftsanfragen ihrer zugeteilten Spieler an, alle anderen lehnen sie ab. Nach dem Cup: **Clean up bot friends**
  (loest die Freundschaften mit den Cup-Spielern verteilt im Hintergrund, wie das automatische Entfernen unten).

### Freunde automatisch wieder entfernen (seit 05.12.2026)

Jeder Bot merkt sich jede Freundschaft, die er fuer ein Event geschlossen hat (Cup-Auswahl, Creator-Session, Dispatch, Probe mit Spieler) -
in `/opt/comphub/lobby/lobby-botfreunde.json` - und loest sie von selbst wieder (lib/lobbyFreunde.mjs):

| Fall | Wann der Bot den Spieler entfernt |
| --- | --- |
| Event mit Ende (Creator-Session, Probe) | 2 Stunden nach dem Ende |
| Cup | 2 Stunden nach **Send "event finished"** (solange die Auswahl steht und kein "event finished" gedrueckt ist: bleibt) |
| kein Event bekannt | 24 Stunden nach der Freundschaft |
| der Spieler hat mit diesem Bot noch ein Event (auch erst in ein paar Tagen) | nie vorher |

Die Termine schickt die Seite alle 10 Minuten an den Dienst; ohne frische Termine entfernt der Bot keine Vorab-Freundschaft. Verteilt: ein Bot
hoechstens eine Freundschaft je Minute, alle zusammen hoechstens alle 15 s, nur freie Bots; drosselt Epic, pausiert der Bot.
Andere Freunde der Bot-Konten fasst er nie an. Beim ersten Start uebernimmt jeder Bot einmalig seine schon vorhandenen Freunde (ausser den
anderen Bots) und schreibt einen **TROCKENLAUF** ins Protokoll (wer wann entfernt wuerde) - fruehestens eine Stunde danach entfernt er sie.

Auf /cup (Admin, auch wenn der Cup offline ist) unter **Lobby bot friends · auto-remove**: je Bot die verfolgten Freunde mit geplanter
Entfernung, **Remove now** und **Keep** (nie automatisch entfernen). Protokoll: `docker compose logs lobby | grep -E "TROCKENLAUF|entfernt|gemerkt"`.

## Wenn etwas nicht klappt

| Was du siehst | Was es heisst | Was du tust |
| --- | --- | --- |
| "Lobby service not reachable" | Der Dienst laeuft nicht | Auf dem Server: `cd /opt/comphub && docker compose up -d lobby` |
| "Not active: kein Bot-Konto eingerichtet" | Keine Bots in `web.env` | Schritt 3 und 4 |
| Bot steht auf "banned / invalid" | Epic hat ihn gesperrt oder der Zugang gilt nicht mehr | Seine Spieler gehen von selbst an andere Bots. Neu: `node lobby-bots-verbinden.js --neu N`, dann `j` |
| Viele "request pending" | Spieler haben die Anfrage noch nicht angenommen | In Discord erinnern: Fortnite > Freunde > Anfragen |
| "✗ no friend" | Spieler nimmt keine Anfragen an | Er soll den Bot (Name steht dabei) selbst als Freund hinzufuegen |

Grenzen: hoechstens **1000 Freunde** je Bot - ab 990 bekommt ein Bot niemanden mehr, die anderen uebernehmen. Ein Bot betreut immer nur
**ein Team gleichzeitig**; 25 Squads auf 10 Bots sind in etwa einer halben Minute in ihren Partys, wenn alle schnell annehmen.
