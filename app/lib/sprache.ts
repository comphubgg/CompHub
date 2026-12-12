/**
 * Unter welchem Namen die gewaehlte Sprache im Cookie steht.
 *
 * Bewusst hier und nicht im SprachProvider: der traegt 'use client', und ein
 * Server-Bestandteil bekommt von dort nur die Komponente - eine Konstante
 * kommt als undefined an. Genau daran hing das Layout: es fragte
 * cookies().get(undefined), bekam nie eine Antwort und blieb fuer immer auf
 * Englisch, waehrend der Browser umschaltete. React meldete das als
 * Hydration-Abweichung.
 */
export const SPRACH_COOKIE = 'multihub_sprache';

// Deutsch und Englisch fuer die ganze Oberflaeche.
//
// Uebersetzt wird ueber den Quelltext selbst, nicht ueber erfundene
// Schluessel: im Code steht weiterhin `t('Spieler suchen …')` und nicht
// `t('spieler.suche.platzhalter')`. Das hat drei Vorteile, die bei
// vierhundert Textstellen zaehlen:
//
//   * Der Quelltext bleibt lesbar - man sieht beim Lesen, was auf dem
//     Bildschirm steht, ohne in einer Tabelle nachzuschlagen.
//   * Es gibt keine Schluessel, die man vergibt, verwechselt oder doppelt
//     belegt.
//   * Was hier fehlt, bleibt einfach stehen, wie es im Code steht. Eine
//     Luecke ist dann sichtbar und in einer Zeile behoben - statt dass
//     irgendwo ein roher Schluessel wie "spieler.suche" auftaucht.
//
// Namen von Spielern, Turnieren und Regionen werden nirgends uebersetzt.
// Sie gehen nicht durch diese Tabelle, sondern stehen als Daten in der
// Oberflaeche.

export type Sprache = 'de' | 'en';

export const SPRACHEN: Array<{ kennung: Sprache; kurz: string; name: string }> = [
  { kennung: 'de', kurz: 'DE', name: 'Deutsch' },
  { kennung: 'en', kurz: 'EN', name: 'English' },
];

/**
 * Deutsche Texte aus dem Quelltext, auf Englisch.
 *
 * Sortiert nach Bereichen, damit sich beim Nachtragen etwas finden laesst.
 */
const AUF_ENGLISCH: Record<string, string> = {
  // ------------------------------------------------------------ Lieblingsspieler
  'Deine Spieler': 'Your players',
  'Zu „Deine Spieler“ hinzufügen': 'Add to “Your players”',
  'Aus „Deine Spieler“ entfernen': 'Remove from “Your players”',
  // ------------------------------------------------------------ Allgemein
  'Spieler, aus den Replays': 'players, from the replays',
  'Aus den Match-Replays': 'From the match replays',
  'Schaden, Treffer und Kopftreffer: {m} von {v} Spielen voll gelesen, der Rest folgt. Bis dahin stehen Werte nur bei Spielern, deren Spiele alle gelesen sind.': 'Damage, hits and headshots: {m} of {v} matches fully read, the rest follows. Until then, values only show for players whose matches are all read.',
  'Dein Anmelde-Link': 'Your sign-in link',
  'Passwort vergessen? Dieser Link meldet dich immer an - speichere ihn als Lesezeichen.': 'Forgot your password? This link always signs you in - save it as a bookmark.',
  'Jetzt freigeben': 'Share now',
  'Yunite-Code': 'Yunite code',
  'Yunites Kurz-Code des Games - nicht die volle Match-ID. Die gibt Yunite nicht heraus.': 'The short Yunite code of the game - not the full match ID. Yunite does not publish that.',
  'Pfeile: die Busroute. Gelb: wo man abspringen kann.': 'Arrows: the bus route. Yellow: where you can jump.',
  'Scrim beendet': 'Scrim ended',
  'Zurück zur Bestenliste': 'Back to the leaderboard',
  'Die Replay-Ansicht ist für dein Konto noch nicht freigeschaltet.': 'The replay view is not unlocked for your account yet.',
  'CompHub schaltet sie je VIP frei - schreib uns kurz auf Discord.': 'CompHub unlocks it per VIP - just message us on Discord.',
  'Jedes Game eines Cups in 2D und 3D: die Zonen, wie sie gezogen sind, der Kill-Feed und alle Teams.': 'Every game of a cup in 2D and 3D: the zones as they pulled, the kill feed and all teams.',
  'Vorherige Seite': 'Previous page',
  'Nächste Seite': 'Next page',
  'Seite {a} von {b}': 'Page {a} of {b}',
  'Details in den Spieler-Stats': 'Check details in Player Stats',
  'Kennwert': 'Value',
  'Spieler mit einem Wert': 'players with a value',
  'Speichern': 'Save',
  'Gespeichert': 'Saved',
  'gespeichert': 'saved',
  'speichert …': 'saving …',
  'nicht gespeichert': 'not saved',
  'ging nicht': 'did not work',
  'Abstand zwischen Bild und Text': 'Gap between photo and text',
  'Mehrere Duos in einem Overlay': 'Several duos in one overlay',
  'Kontakt': 'Contact',
  'Support': 'Support',
  'Etwas geht nicht': 'Something is broken',
  'Report': 'Report',
  'Jemand oder etwas melden': 'Report someone or something',
  'Hilfe': 'Help',
  'Ich komme nicht weiter': 'I am stuck',
  'Idee': 'Idea',
  'Ein Vorschlag': 'A suggestion',
  'Anderes': 'Something else',
  'Betreff selbst schreiben': 'Write your own subject',
  'Worum geht es?': 'What is it about?',
  'In ein paar Worten': 'In a few words',
  'Beschreibung': 'Description',
  'Was ist passiert, und was hättest du erwartet?':
    'What happened, and what did you expect?',
  '(Strg+V fügt einen Screenshot ein)': '(Ctrl+V pastes a screenshot)',
  'Datei wählen': 'Choose file',
  'Kein Bild — ein Screenshot hilft oft mehr als drei Sätze.':
    'No image — a screenshot often says more than three sentences.',
  'Ein Bild ist zu groß — höchstens 5 MB.': 'One image is too large — 5 MB at most.',
  'Bitte beschreibe kurz, worum es geht.': 'Please describe briefly what this is about.',
  'Bitte schreib dazu, worum es geht.': 'Please add what this is about.',
  'Das ging nicht.': 'That did not work.',
  'Keine Verbindung zum Server.': 'No connection to the server.',
  'wird gesendet …': 'sending …',
  'Senden': 'Send',
  'Geht direkt an den Betreiber.': 'Goes straight to the operator.',
  'Angekommen': 'Received',
  ['Danke — die Meldung liegt jetzt beim Betreiber. Auf Antwort wartest du an der Adresse deines Kontos.']:
    'Thanks — your message is with the operator now. A reply will reach the '
    + 'address on your account.',
  'Noch etwas schreiben': 'Write something else',
  'Zum Schreiben brauchst du ein Konto — damit wir dir antworten können.':
    'You need an account to write — so we can reply to you.',
  'Etwas geht nicht, fehlt oder ließe sich besser machen? Schreib es hier auf.':
    'Something broken, missing, or worth improving? Write it down here.',
  ['Etwas geht nicht, fehlt oder ließe sich besser machen? Schreib es dem Betreiber — mit Screenshot, wenn du magst.']:
    'Something broken, missing, or worth improving? Tell the operator — '
    + 'with a screenshot if you like.',
  'Schreiben': 'Write',
  'Notiz für dich': 'Note to self',
  'wieder öffnen': 'reopen',
  'erledigt': 'done',
  'offen': 'open',
  'Nichts Offenes.': 'Nothing open.',
  'Noch keine Meldungen.': 'No messages yet.',
  'Dieser Bereich ist dem Betreiber vorbehalten.': 'This area is for the operator only.',
  'support': 'support',
  'report': 'report',
  'hilfe': 'help',
  'idee': 'idea',
  'anderes': 'other',
  'bestätigen': 'confirm',
  ['Es wird keine Bestätigungsmail verschickt — als Admin bestätigst du die Adresse selbst.']:
    'No confirmation mail is sent — as admin you confirm the address yourself.',
  'Fremde Karte einfügen (Strg+V)': 'Paste another map (Ctrl+V)',
  'Tage alt': 'days old',
  'Neue Turnierkarte': 'New tournament map',
  'Vorlage weg': 'Remove',
  'Vorlage liegt darunter — zeichne deine Formen darüber.':
    'The reference sits underneath — draw your shapes on top of it.',
  'Turnierkarte': 'Tournament map',
  'Kartenbild': 'Map image',
  'Schrift': 'Text',
  'Zweiter Hintergrund': 'Second background',
  'Von Platz': 'From rank',
  'Dieses Duo dazunehmen': 'Add this duo',
  'von oben': 'from above',
  'Sekunden je Duo': 'Seconds per duo',
  ['Noch keins dazugenommen — das Banner zeigt nur das Duo von oben. Nimm weitere dazu, dann wechselt es der Reihe nach durch.']:
    'None added yet — the banner only shows the duo from above. Add more '
    + 'and it cycles through them.',
  ['läuft gerade. Die Einzelwerte kommen erst, wenn der Cup zu Ende ist — Platz und Punkte stehen so lange unter Events.']:
    'is running right now. The detailed stats only arrive once the cup has '
    + 'ended — placement and points are under Events until then.',
  ['ist zu Ende, die Einzelwerte fehlen aber noch. Die Quelle veröffentlicht sie ein bis zwei Tage später; danach steht der Cup hier von selbst.']:
    'has ended, but the detailed stats are still missing. The source '
    + 'publishes them one to two days later; after that the cup shows up here '
    + 'on its own.',
  'Das Bild ließ sich nicht auslesen.': 'The image could not be read.',
  'Abbrechen': 'Cancel',
  'Schließen': 'Close',
  'Löschen': 'Delete',
  'löschen': 'delete',
  'entfernen': 'remove',
  'leeren': 'clear',
  'Zurücksetzen': 'Reset',
  'Wird geladen …': 'Loading …',
  'Lädt …': 'Loading …',
  'Laden …': 'Loading …',
  'Alle': 'All',
  'alle': 'all',
  'Alle anzeigen →': 'View all →',
  'Keine': 'None',
  'Suchen': 'Search',
  'Spieler suchen …': 'Search player …',
  'Turnier suchen …': 'Search tournament …',
  'Name': 'Name',
  'Anzeigename': 'Display name',
  'Region': 'Region',
  'Regionen': 'Regions',
  'Saison': 'Season',
  'Saisons': 'Seasons',
  'Spieler': 'Players',
  'Spieltag': 'match day',
  'Spieltage': 'match days',
  'Matches': 'matches',
  'Turnier': 'Tournament',
  'Turniere': 'Tournaments',
  'Alle FNCS-Endspiele mit Datum, Ort, Preisgeld und den Siegern.': 'Every FNCS final with date, location, prize pool and the winners.',
  'Pflege': 'Edit',
  'Los': 'Go',
  'Mehr': 'More',
  'Weniger': 'Less',
  'Zurück': 'Back',
  'Weiter': 'Next',
  // Die E-Sports-Organisationen (app/statistics/Organisationen.tsx)
  'Bezahlte Turniere': 'Paid events',
  'Kader': 'Roster',
  'Für diese Organisation sind noch keine Spieler eingetragen.': 'No players listed for this organization yet.',
  'Organisation suchen …': 'Search organization …',
  'Kader folgt': 'Roster to come',
  'Duo 1': 'Duo 1',
  'Duo 2': 'Duo 2',
  'Mitspieler suchen …': 'Search teammate …',
  'Diese Season': 'This season',
  'Jahr': 'Year',
  'Ein Cup': 'One cup',
  'Cup wählen …': 'Choose a cup …',
  'Not qualified': 'Not qualified',
  'Finals erreicht': 'Finals reached',
  'Bestes Finale': 'Best final',
  'Ø Platz im Finale': 'Avg. final place',
  'Elims gesamt': 'Total elims',
  'Meiste Solo Clutch Points': 'Solo clutch points',
  'Längste Zeit im Sturm': 'Time in storm',
  'Längste Überlebenszeit': 'Time alive',
  'Längste Strecke': 'Distance traveled',
  'Turnierpunkte, die der Spieler allein geholt hat, nachdem sein Mate umgehauen war - aus den Server-Replays gerechnet': 'Tournament points the player won alone after their teammate was knocked - calculated from the server replays',
  'Solo Clutch': 'Solo Clutch',
  'Solo Clutch: Turnierpunkte, die ein Spieler allein holte, nachdem sein Mate umgehauen war - aus Epics Server-Replays gerechnet, nicht von Epic geliefert.': "Solo clutch: tournament points a player won alone after their teammate was knocked - calculated from Epic's server replays, not supplied by Epic.",
  'Das Video wird bereitgestellt - spätestens in einer Stunde spielt es hier.': 'The video is being prepared - it plays here within an hour.',
  'oder als Datei hochladen': 'or upload a file',
  'MP4, WebM oder MOV · bis 50 MB': 'MP4, WebM or MOV · up to 50 MB',
  'Video wird hochgeladen …': 'Uploading video …',
  'Weitere Cups mit diesem Archiv': 'More cups with this archive',
  'Cup hinzufügen': 'Add cup',
  'Damage je Spiel': 'Damage per game',
  'Elims je Spiel': 'Elims per game',
  'Match abgesagt': 'Match cancelled',
  'Punkte zählen nicht': "points don't count",
  'Absage zurücknehmen': 'Undo cancellation',
  'Match absagen': 'Cancel match',
  'Dieses Match absagen? Seine Punkte, Elims und das Spiel fallen für alle Teams aus dem Leaderboard. Das Match bleibt als „abgesagt“ sichtbar. Das Leaderboard zeigt es nach spätestens einer halben Minute.': 'Cancel this match? Its points, elims and the game are removed from the leaderboard for every team. The match stays visible as cancelled. The leaderboard shows it within half a minute.',
  'Die Absage zurücknehmen? Das Match zählt dann wieder.': 'Undo the cancellation? The match counts again.',
  'Foto ersetzen': 'Replace photo',
  'Foto hochladen': 'Upload photo',
  'Erst ein Konto zuweisen': 'Link an account first',
  'Foto nicht gespeichert:': 'Photo not saved:',
  'Änderungen noch nicht gespeichert.': 'changes not saved yet.',
  'Der Server nimmt sie gerade nicht an:': 'The server is not accepting them right now:',
  'Sie bleiben in diesem Browser und werden alle 20 Sekunden erneut geschickt, auch nach einem Neuladen.': 'They stay in this browser and are sent again every 20 seconds, even after a reload.',
  'Die Seite ist bei Vercel gesperrt (402).': 'The site is paused at Vercel (402).',
  'freiwillig': 'optional',
  'Land (zwei Buchstaben, z. B. DE)': 'Country (two letters, e.g. DE)',
  // ... und ihr Admin-Werkzeug (app/admin/orgs)
  'E-Sports-Teams': 'Esports teams',
  'Organisationen, Spieler und Logos': 'Organizations, players and logos',
  'Erscheint in der Statistik unter Organizations. Spieler hängen an ihrem Epic-Konto; ohne Konto stehen sie ohne Profil und ohne Preisgeld da.': 'Shown in Statistics under Organizations. Players are tied to their Epic account; without an account they appear without a profile and without prize money.',
  'Neue Organisation': 'New organization',
  'Organisation wählen oder neu anlegen.': 'Choose an organization or create a new one.',
  'kein Logo': 'no logo',
  'Logo hochladen': 'Upload logo',
  'Logo entfernen': 'Remove logo',
  'Name der Organisation': 'Organization name',
  'Webseite (freiwillig)': 'Website (optional)',
  'X-Konto (freiwillig)': 'X account (optional)',
  'Weitere Einnahmen': 'Other winnings',
  'Was die Organisation selbst bekommt, etwa den EWC Club Bonus. Zählt im Jahr seines Datums.': 'What the organization itself receives, such as the EWC club bonus. Counts in the year of its date.',
  'Einnahme notieren': 'Add winnings',
  'Wirklich löschen? Spieler und Einnahmen dieser Organisation sind danach weg.': 'Delete for real? The players and winnings of this organization will be gone.',
  'Ja, löschen': 'Yes, delete',
  'Organisation löschen': 'Delete organization',
  'Wird gespeichert …': 'Saving …',
  'Konto zuweisen …': 'Link account …',
  'Spieler hinzufügen: Namen tippen …': 'Add player: type a name …',
  'Titel, z. B. EWC Club Championship': 'Title, e.g. EWC Club Championship',
  'Betrag in $': 'Amount in $',
  'Organisationen': 'Organizations',
  'Alle Organisationen': 'All organizations',
  'Für die Organisation gewonnen': 'Won for the organization',
  'Teil von': 'Part of',
  'seit': 'since',
  'Kein Konto verknüpft': 'No account linked',
  'Wird innerhalb der nächsten Stunde gerechnet': 'Calculated within the next hour',
  'bezahltes Turnier': 'paid event',
  'bezahlte Turniere': 'paid events',
  'Profil öffnen': 'Open profile',
  'Weitere Einnahmen der Organisation': 'Other winnings of the organization',
  'Noch keine Organisationen': 'No organizations yet',
  'Die Organisationen ließen sich gerade nicht laden.': 'The organizations could not be loaded right now.',
  'Preisgeld für die Organisation, gezählt ab dem Beitritt jedes Spielers': "Prize money won for the organization, counted from each player's join date",
  'Preisgeld aus Epics Ergebnissen und Auszahlungstabellen und von den LAN-Events, je Spieler ab dem Tag seines Beitritts.': "Prize money from Epic's results and payout tables plus LAN events, per player from the day they joined.",
  'weiter bis Platz': 'advance down to place',
  'Weiter, Platz 1 bis': 'Advance, rank 1 to',
  'Sieger markiert': 'winner highlighted',
  'Siegerteam': 'Winner',
  'ja': 'yes',
  'nein': 'no',
  'und': 'and',
  'oder': 'or',
  'von': 'of',
  'bis': 'to',
  'ab': 'from',
  'je': 'per',
  'gegen': 'versus',

  // ------------------------------------------------------------ Statistik
  // Turnierverlauf jedes Kontos und die Suche ueber alle Turnierspieler (16.11.2026)
  'Turnierverlauf': 'Tournament history',
  'Alle Turnierspieler': 'All tournament players',
  'früher': 'formerly',
  'ohne Verlauf': 'no history',
  'Suche bei Epic …': 'Searching Epic …',
  'Kein Spieler mit diesem Namen gefunden.': 'No player with this name found.',
  'Nicht dabei? Eingabetaste sucht den genauen Epic-Namen.': 'Not listed? Press Enter to look up the exact Epic name.',
  'zuletzt gesehen': 'last seen',
  'Zuletzt gesehen': 'Last seen',
  'Konto-Id kopieren': 'Copy account ID',
  'nicht in den Top': 'not in top',
  'Preisgeld gesamt': 'Total earnings',
  'Verdientes Preisgeld': 'Earnings',
  'Erste Plätze': '1st places',
  'Frühere Namen': 'Former names',
  'Kein Turnierverlauf gefunden.': 'No tournament history found.',
  'Dieses Konto steht in keiner Bestenliste, die wir führen (je Runde die ersten 10.000 Teams, ältere Saisons die ersten 500).': 'This account is not on any leaderboard we keep (the top 10,000 teams of every round, the top 500 in older seasons).',
  'Diese Saison': 'This season',
  'Alle Zeiten': 'All time',
  'Alle Modi': 'All modes',
  'Battle Royale': 'Battle Royale',
  'Top 10': 'Top 10',
  'Keine Turniere für diese Auswahl.': 'No tournaments for this selection.',
  'Modus': 'Mode',
  'Preis / Cut': 'Prize / cut',
  'hinter der Liste': 'beyond the list',
  'Weiter qualifiziert': 'Qualified',
  'Pkt': 'pts',
  'Mehr zeigen': 'Show more',
  'Der Turnierverlauf ließ sich gerade nicht laden.': 'The tournament history could not be loaded right now.',
  'Quelle: Epics Bestenlisten - je Runde die ersten 10.000 Teams, ältere Saisons die ersten 500. Plätze dahinter führt Epic nur für das eigene Konto; sie fehlen hier. Preisgeld nach Epics Auszahlungstabelle je Person.': "Source: Epic's leaderboards - the top 10,000 teams of every round, the top 500 in older seasons. Epic only reveals placements beyond that to the account itself, so they are missing here. Prize money per player from Epic's payout table.",
  'Statistiken': 'Statistics',
  'Übersicht': 'Overview',
  'Vergleich': 'Compare',
  'Bilder': 'Photos',
  'Leistung': 'Performance',
  'Alle Werte': 'All values',
  'Werte': 'Values',
  'Eliminierungen': 'Eliminations',
  'Elims': 'Elims',
  'Elims je Match': 'Elims per match',
  'Schaden': 'Damage',
  'Schaden je Match': 'Damage per match',
  'Schaden erlitten': 'Damage taken',
  'Schadensquote': 'Damage ratio',
  'Deine Rechte lassen sich gerade nicht prüfen – die Ablage antwortet nicht. Darum fehlen vielleicht Kacheln.': 'Your permissions can’t be checked right now – storage isn’t responding. Some tiles may be missing.',
  'Schaden ausgeteilt geteilt durch Schaden eingesteckt': 'Damage dealt divided by damage taken',
  'Quote': 'Ratio',
  'Treffer': 'Hits',
  'Trefferquote': 'Accuracy',
  'Schüsse': 'Shots fired',
  'Kopftreffer': 'Headshots',
  'Assists': 'Assists',
  'Wiederbelebungen': 'Reboots & revives',
  'Material': 'Mats farmed',
  'Bauteile': 'Builds placed',
  'Heilung': 'Healing',
  'Sturmschaden': 'Storm damage',
  'Fallschaden': 'Fall damage',
  'Strecke': 'Distance',
  'Zeit am Leben': 'Time alive',
  'Genauigkeit': 'Accuracy',
  'Stärkefelder': 'Performance',
  'Stärkenprofil': 'Strength profile',
  'Feuerkraft': 'Firepower',
  'Aufbau': 'Utility',
  'Überleben': 'Survival',
  'Auszeichnungen': 'Achievements',
  'FNCS-Titel': 'FNCS titles',
  'FNCS-Sieger': 'FNCS winner',
  'FNCS-Siege': 'FNCS wins',
  'FNCS Grand Finals': 'FNCS Grand Finals',
  'Grand Finals': 'Grand Finals',
  'Top 10 im Finale': 'Top 10 in finals',
  'Bester Spieltag': 'Best match day',
  'Höchster Schaden': 'Most damage',
  'Längster Spieltag': 'Longest match day',
  'Tagesbester': 'Day winner',
  'Beste Spieltage': 'Best match days',
  'nach Eliminierungen': 'by eliminations',
  'Die letzten drei Turniere': 'Last 3 tournaments',
  'Alle Turniere': 'All tournaments',
  'Zusammenfassung': 'Summary',
  'Eliminierungen je Spieltag': 'Eliminations per match day',
  'Durchschnitt': 'Average',
  'Schnitt': 'Average',
  'Bester': 'Best',
  'Schwächster': 'Worst',
  'Kopf an Kopf': 'Head to head',
  'FNCS · Spieler': 'FNCS · Players',
  'Werte vorn': 'Stats won',
  'weniger ist besser': 'lower is better',
  'Selbst vergleichen →': 'Compare yourself →',
  'Spielerprofile': 'Player profiles',
  'Power Ranking': 'Power ranking',
  'Alle Ranglisten →': 'Full rankings →',
  'PR-Wertung': 'PR score',
  'Plätze': 'Places',
  'Art': 'Type',
  'Zeigen': 'Show',
  'Zeitraum': 'Period',
  'In diesem Zeitraum ist dieser Spieler nicht angetreten.':
    'This player did not compete in this period.',
  'Länder': 'Countries',
  'Mehr laden': 'Load more',
  'Alle zeigen': 'Show all',
  'Name suchen — oder DE, FR, GB': 'Search name — or DE, FR, GB',
  ['Klein geschrieben sucht im Namen, groß geschrieben nach Ländern: '
    + 'DE,FR,GB']:
    'Lower case searches the name, upper case filters by country: DE,FR,GB',
  'Alle Saisons': 'All time',
  'keine Matches': 'no matches',

  'Match läuft': 'Match live',
  'Runden ausgewertet': 'rounds processed',
  'Match beendet': 'Match ended',
  'Sieger': 'Winners',
  // Der Hinweis unten rechts, wenn eine neue Fassung bereitsteht.
  'Diese Seite wurde aktualisiert. Bitte neu laden.':
    'This page got updated. Please reload.',
  'Neu laden': 'Reload',
  // Die Cupwahl der Team-Karte.
  'Heute läuft kein passender Cup.': 'No matching cup is running today.',
  'nur heute zeigen': 'show today only',
  'frühere Spieltage zeigen': 'show earlier match days',
  'Heute und morgen läuft kein passender Cup.':
    'No matching cup is running today or tomorrow.',
  'Cup — gestern, heute und morgen': 'Cup — yesterday, today and tomorrow',
  'auch die übrigen Cups dieser Tage': 'other cups on these days too',
  // Das Blättern im Standings-Overlay.
  'Durch die Plätze blättern': 'Page through the ranks',
  'Blättern bis Platz': 'Page up to rank',
  'Sekunden je Seite': 'Seconds per page',
  'Seiten': 'Pages',
  // Der Abschnitt "Meine Overlays".
  'Meine Overlays': 'My overlays',
  'Umbenennen': 'Rename',
  'Kopiert': 'Copied',
  'Noch nichts angelegt.': 'Nothing saved yet.',
  'Nicht gespeichert.': 'Not saved.',
  '— keiner —': '— none —',
  'Cup': 'Cup',
  'Alles, was du angelegt hast — über alle Arten hinweg. Hier lässt sich umbenennen, der Cup wechseln und löschen. Wie es aussieht, stellst du auf der Seite der jeweiligen Art ein.':
    'Everything you have set up, across all kinds. Rename, switch the cup or '
    + 'delete here. How it looks is set on the page of the kind itself.',
  // Die Rangliste, waehrend sie geholt wird.
  'Die Rangliste wird gerade geholt — zehntausend Plätze in hundert Schritten. Das dauert einige Minuten; lade die Seite danach neu.':
    'The ranking is being fetched — ten thousand places in a hundred steps. '
    + 'That takes a few minutes; reload the page afterwards.',
  'Kein Spieler gefunden für': 'No player found for',
  // Die Anordnung der Qual-Linie.
  'Anordnung': 'Layout',
  'Zwei Zeilen': 'Two rows',
  'Eine dünne Zeile': 'One thin row',
  // Der Melde-Knopf unten rechts.
  'Melden': 'Report',
  'Fehler melden': 'Report a problem',
  'Einen Fehler auf dieser Seite melden': 'Report a problem on this page',
  'Was stimmt hier nicht?': 'What is wrong here?',
  'Danke — die Meldung ist raus.': 'Thanks — your report is on its way.',
  'Geht an den Betreiber, mit deinem Konto.':
    'Goes to the operator, with your account.',
  'Wird gesendet …': 'Sending …',
  'Gestern, heute und morgen läuft kein passender Cup. Die Auswahl füllt sich von selbst, sobald einer ansteht — das Overlay in OBS musst du dafür nicht anfassen.':
    'No matching cup yesterday, today or tomorrow. The list fills itself as '
    + 'soon as one comes up — you do not have to touch the overlay in OBS.',
  // Die Overlay-Seiten.
  // Diese fuenf standen schon weiter unten; beim Aufraeumen der
  // Doppelten sind sie mit herausgefallen und stehen deshalb hier.
  'Überschrift': 'Headline',
  'Akzent': 'Accent',
  'Aktualisierung': 'Refresh',
  'Aussehen': 'Look',
  'Übernehmen': 'Apply',
  'Team card': 'Team card',
  'Standings': 'Standings',
  'Qual line': 'Qual line',
  'Cup — nur was gerade läuft': 'Cup — only what is running now',
  ['Gerade läuft kein Cup. Die Auswahl füllt sich von selbst, sobald einer '
    + 'beginnt — das Overlay in OBS musst du dafür nicht anfassen.']:
    'No cup is running. The list fills itself as soon as one starts — you do '
    + 'not have to touch the overlay in OBS for that.',
  'auch die übrigen laufenden Cups': 'also the other running cups',
  ['Die Adresse in OBS bleibt immer dieselbe. Was du hier umstellst, ist im '
    + 'Stream nach wenigen Sekunden zu sehen — ohne die Browserquelle '
    + 'anzufassen.']:
    'The address in OBS never changes. What you set here shows up in the '
    + 'stream within seconds — without touching the browser source.',
  'Was gezeigt wird': 'What is shown',
  'Ein- und ausblenden': 'Show and hide',
  ['Steht die Pause auf null, bleibt das Overlay dauerhaft stehen.']:
    'With the pause at zero the overlay stays up permanently.',
  'Pause': 'Pause',
  'Dann sichtbar für': 'Then visible for',
  'Alle {p} verborgen, dann {s} zu sehen.': 'Hidden for {p}, then shown for {s}.',
  'Rechts in der Kopfzeile': 'Right in the header',
  'Bis Platz': 'To rank',
  'Grundfarbe': 'Background',
  'Deckkraft': 'Opacity',
  'Schriftgröße': 'Font size',
  'Kopfzeile automatisch ausblenden': 'Auto-hide header',
  'Breite': 'Width',
  'Golden hervorheben': 'Gold highlight',
  'nur Platz 1': 'rank 1 only',
  'Top 3': 'Top 3',
  'Fotos vor dem Namen': 'Photos before the name',
  ['Die Karte ist so breit wie eingestellt, wächst aber mit, wenn die Zahlen '
    + 'mehr Platz brauchen — bei Platz 1100 rutscht nichts zusammen. Ziehst du '
    + 'sie in OBS schmaler, verliert zuerst der Teamname Zeichen, nie die '
    + 'Zahlen.']:
    'The card is as wide as you set it, but grows when the numbers need more '
    + 'room — nothing gets squeezed at rank 1100. Drag it narrower in OBS and '
    + 'the team name loses characters first, never the numbers.',
  'Name im Dashboard': 'Name in the dashboard',
  'Anlegen': 'Create',
  ['Nicht übernommen — im Stream steht noch der vorige Stand.']:
    'Not applied — the stream still shows the previous state.',
  ['Erst anlegen — dann steht hier die Vorschau, genau so wie sie im Stream '
    + 'aussieht.']:
    'Create it first — the preview then shows exactly what the stream shows.',
  'Meine Standings': 'My standings',
  'Meine Qual lines': 'My qual lines',
  ['Noch keins angelegt. Links einstellen und speichern.']:
    'None yet. Set it up on the left and save.',
  'Adresse kopieren': 'Copy address',
  ['Die vordersten Plätze des laufenden Spieltags — als Einblendung für '
    + 'deinen Stream.']:
    'The leading ranks of the running match day — as an overlay for your '
    + 'stream.',
  ['Wie viele Punkte es zum Weiterkommen braucht — geschätzt aus früheren '
    + 'Ausgaben desselben Cups, daneben der Stand von jetzt.']:
    'How many points it takes to advance — estimated from earlier editions of '
    + 'the same cup, with the current standing next to it.',
  'Wie viele kommen weiter': 'How many advance',
  ['Steht als Rangschwelle in Epics Auszahlungstabelle — bei einem '
    + 'Divisional-Finale etwa Top 50.']:
    'It is the rank threshold in Epic\u2019s payout table — Top 50 for a '
    + 'divisional final, for instance.',
  'Wort davor': 'Word in front',
  'Schwarz': 'Black',
  'Anthrazit': 'Charcoal',
  'Grau': 'Grey',
  'Nachtblau': 'Night blue',
  'Gold': 'Gold',
  'Blau': 'Blue',
  'Grün': 'Green',
  'Rot': 'Red',
  'Weiß': 'White',
  'Ranked': 'Ranked',
  'Stufe': 'Tier',
  ['Mehrere Twitch-Streams nebeneinander, in eigenen Ordnern.']:
    'Several Twitch streams side by side, in folders of your own.',
  'Diese Ansicht gehört zum VIP-Zugang.': 'This view is part of VIP access.',
  'Anzahl Matches': 'Matches',

  // Nachgetragen nach der Durchsicht: Texte, die durch die Uebersetzung
  // liefen, aber in dieser Tabelle fehlten - sie standen deshalb auf
  // Englisch als deutsches Wort da.
  'Siege in den Grand Finals': 'wins in Grand Finals',
  'erreichte Endrunden': 'Grand Finals reached',
  'von {n} Endrunden': 'of {n} Grand Finals',
  'Eliminierungen an einem Tag': 'eliminations in one day',
  'an einem Spieltag': 'in one match day',
  'Matches an einem Tag': 'matches in one day',
  'und {n} weiteren': 'and {n} more',
  'aus Turnierkarte': 'from tournament map',
  ['Der Spieler verschwindet aus Listen, Suche und Bildern. Seine Werte im '
    + 'Archiv bleiben erhalten.']:
    'The player disappears from lists, search and images. The values in the '
    + 'archive are kept.',
  ['Ein Name genügt — keine E-Mail, keine Bestätigung. Der Schlüssel wird '
    + 'erzeugt und erscheint genau einmal. Angemeldet wird sich damit unter '
    + '„VIP“ auf der Anmeldeseite.']:
    'A name is enough — no email, no confirmation. The key is generated and '
    + 'shown exactly once. It is used to sign in under “VIP” on the sign-in '
    + 'page.',
  ['Epic gibt Eliminierungen nur je Team heraus, und zu diesem Spieltag liegt '
    + 'kein ausgewertetes Replay vor.']:
    'Epic hands out eliminations per team only, and there is no processed '
    + 'replay for this match day.',
  'Finale ohne Karte': 'Final without a map',
  ['Hier stehen keine privaten Daten — keine Adressen, keine Social-Konten. '
    + 'Wer etwas beantragt, nennt dir seine Konto-Id; die sieht er bei sich '
    + 'selbst unter „Account“.']:
    'No private data is kept here — no addresses, no social accounts. Whoever '
    + 'applies tells you their account ID; they can see it themselves under '
    + '“Account”.',
  'Karte öffnen': 'Open map',
  'Nicht erlaubt.': 'Not allowed.',
  'von selbst gesichert': 'saved automatically',
  'zur Anmeldung': 'to the sign-in page',

  // Der Matches-Bereich einer Eventseite.
  'Beendet': 'Finished',
  'Live-Match': 'Live match',
  'Dauer': 'Duration',
  'Endet in': 'Ends in',
  'Matches dieses Spielers ausgewertet. Punkte, Elims und Platz sind aktuell von Epic; Treffer, Heilung und die übrigen Replay-Werte steigen noch.': 'of this player’s matches analysed. Points, elims and placement are live from Epic; hits, healing and the other replay stats are still going up.',
  'Gerade': 'Right now',
  'Karten und Spieler frisch von Noble und Epic holen': 'Fetch maps and players fresh from Noble and Epic',
  'Spieler oder Land suchen …': 'Search player or country …',
  'Alle Heats': 'All heats',
  'Zweite Chance': 'Second chance',
  'Last Chance Qualifier': 'Last Chance Qualifier',
  'qualifizieren sich für den Last Chance Qualifier': 'qualify for the Last Chance Qualifier',
  'Sofort qualifiziert': 'Instant qualify',
  'Ein Spiel gewinnen': 'Win a match',
  'Season 42 · Battle Royale — Heats, Karten, Finalisten und Preisgeld im Archiv.': 'Season 42 · Battle Royale — heats, maps, finalists and prize money in the archive.',
  '{n} Spieler gefunden': '{n} players found',
  'Heat-Einteilung': 'Heat draw',
  'Einteilung von Epic bestätigt.': 'Draw confirmed by Epic.',
  'Eingeteilt nach Epics Regel aus der Platzierung der letzten Runde — Epic bestätigt sie später.': "Drawn by Epic's rule from the last round's placements — Epic confirms it later.",
  'Qual-Grenze jetzt': 'Qual right now',
  'Voraussichtliche Siegerpunkte': 'Predicted winning score',
  'aus {n} früheren {art}-Finals': 'based on {n} past {art} finals',
  'Platz 1 jetzt': '1st now',
  'Median je Spiel, mal': 'Median per game, times',
  'Qual-Grenze am Ende': 'Qual needed',
  'Vorab': 'Pre-cup',
  'Fest für diesen Cup': 'Fixed for this cup',
  'Einmal zur Halbzeit angepasst': 'Updated once at half-time',
  'Wird zur Halbzeit einmal angepasst': 'Update at half-time',
  'Grenze jetzt': 'Line now',
  'nach': 'after',
  'Spielen': 'games',
  'hochgerechnet': 'projected',
  'zählt': 'weight',
  'nie unter der Grenze von jetzt': 'never below the current line',
  'alle Spiele gespielt': 'all games played',
  'Hochgerechnet über den Verlauf ähnlicher Spieltage, gewichtet mit der Vorab-Prognose': 'Projected from how the line grew in similar past cups, weighted against the pre-cup prediction',
  'Gekostet': 'Needed',
  'Teams noch im Spiel': 'Teams remaining',
  'Gerade läuft keine Lobby.': 'No lobby is running right now.',
  'Spielzeit': 'Time played',
  ['Plätze — Epic gibt aus der Bestenliste nur die ersten zehntausend heraus. '
    + 'Die Match-ID oben ist vollständig.']:
    'places — Epic hands out only the first ten thousand of a leaderboard. '
    + 'The match ID above is complete.',
  ['Die Werte gelten je Team, so wie Epic sie meldet. Die Punkte einer Runde '
    + 'nennt Epic nicht — sie sind aus Platz, Eliminierungen und Epics eigener '
    + 'Punktetabelle dieses Spieltags gerechnet.']:
    'Values are per team, the way Epic reports them. Epic does not publish the '
    + 'points of a single round — these are calculated from placement, '
    + 'eliminations and the scoring table Epic publishes for this match day.',
  'ohne Datum': 'without a date',
  'Läuft gerade': 'Running now',
  'filtern — z. B. fncs, solo, reload': 'filter — e.g. fncs, solo, reload',
  'ausgewertet': 'parsed',
  'erschlossen': 'reconstructed',
  'noch offen': 'still open',
  'Replay bei Epic abgelaufen': 'Replay expired at Epic',
  'ohne Replay': 'without replay',
  'Epic hat zu diesem Spieltag keine Match-Kennungen herausgegeben.':
    'Epic released no match IDs for this match day.',
  'Die Verwaltungsdatei fehlt — dieser Stand ist aus den abgelegten Auswertungen erschlossen. Der nächste volle Lauf schreibt sie neu.':
    'The state file is missing — this is reconstructed from the stored '
    + 'results. The next full run writes it again.',
  'alle Saisons': 'all time',
  'Bestenlisten über alle Saisons': 'Season stats leaders — all time',
  'Alle Zahlen aus allen Saisons': 'All numbers from every season',
  'über alle Saisons': 'across all seasons',
  'über {n} Spieltage': 'over {n} match days',
  'Nur': 'Only',
  'hinterlegt': 'linked',
  'ändern': 'change',
  'Schlüssel zeigen': 'show key',
  'nur Epic': 'Epic only',

  // Die Werteleiste im Spielerprofil. Diese Zeilen werden zusammengesetzt
  // und gehen deshalb an <T> vorbei - sie brauchen eigene Schluessel.
  'besser als {n} %': 'better than {n} %',
  'von {n} in {region}': 'of {n} in {region}',
  'von {n} Spielern': 'of {n} players',
  'je Match': 'per match',
  '{n} Titel': '{n} titles',
  'ausgeteilt zu erlitten': 'dealt to taken',

  // Die Partnerleiste auf der Startseite und ihre Verwaltung.
  'Im Einsatz': 'In use',
  'Streamer und Creator, die CompHub nutzen':
    'Streamers and creators using CompHub',
  'zurück': 'back',
  'weiter': 'next',
  'VIPs': 'VIPs',
  'Wer auf der Startseite gezeigt wird': 'Who is shown on the home page',
  'auf der Startseite': 'on the home page',
  'Auf der Startseite': 'On the home page',
  ['Wer hier steht, erscheint unten auf der Startseite — mit Bild, Namen und '
    + 'den Konten, die du hinterlegst: Twitch, X oder TikTok, einzeln oder '
    + 'zusammen. Das ist eine eigene Auswahl: ein VIP bleibt VIP, auch wenn er '
    + 'hier nicht steht, und wer hier heraus fällt, verliert nichts.']:
    'Whoever is listed here appears at the bottom of the home page — with a '
    + 'photo, a name and whichever handles you add: Twitch, X or TikTok, one '
    + 'or all. This is a separate selection: a VIP stays a VIP even when not '
    + 'listed here, and dropping off loses nothing.',
  ['Noch niemand ausgewählt — der Bereich erscheint dann gar nicht erst auf '
    + 'der Startseite.']:
    'Nobody picked yet — the section then does not appear on the home page at '
    + 'all.',
  'Bild wählen oder austauschen': 'Pick or replace the photo',
  'Angezeigter Name': 'Displayed name',
  'Twitch-Konto — leer lassen für keins': 'Twitch handle — leave empty for none',
  'Twitch-Konto': 'Twitch handle',
  'nach vorn': 'move up',
  'nach hinten': 'move down',
  'sichtbar': 'visible',
  'ausgeblendet': 'hidden',
  'Kanal öffnen': 'Open the channel',
  'Von der Startseite nehmen? Der VIP-Zugang bleibt davon unberührt.':
    'Remove from the home page? The VIP access itself is not affected.',
  'von der Startseite genommen': 'removed from the home page',
  'auf die Startseite gestellt': 'added to the home page',
  'Bild gesetzt': 'photo set',
  'lädt hoch …': 'uploading …',
  'verschoben': 'moved',
  'Alle VIP-Zugänge': 'All VIP accesses',
  ['Ein Klick stellt jemanden auf die Startseite. Bild und Twitch-Konto '
    + 'trägst du danach oben ein.']:
    'One click puts someone on the home page. Photo and Twitch handle are '
    + 'filled in above afterwards.',
  'Namen suchen …': 'Search names …',
  'Niemand mehr übrig — alle VIP-Zugänge stehen schon oben.':
    'Nobody left — every VIP access is already listed above.',
  'Jemand ohne Zugang': 'Someone without an account',
  ['Ein Kooperationspartner braucht kein Konto im Werkzeug, um auf der '
    + 'Startseite zu stehen.']:
    'A partner does not need an account in the tool to appear on the home page.',
  'hinzufügen': 'add',
  'Du willst auch einen VIP-Zugang?': 'Want a VIP access of your own?',
  'X / Twitter': 'X / Twitter',
  'TikTok': 'TikTok',
  'X-Konto': 'X handle',
  'Leer lassen, wenn es nicht auf die Karte soll':
    'Leave empty to keep it off the card',
  'TikTok-Konto': 'TikTok handle',
  'gespeichert — ohne @-Konto': 'saved — without an @ handle',
  'Speichern — die Eingabetaste tut dasselbe': 'Save — the Enter key does the same',
  ['Aus dem eigenen Replay dieses Spieltags gezählt — Epic gibt '
    + 'Eliminierungen nur je Team heraus. Schaden, Material und Bauteile '
    + 'stehen im Replay nicht.']:
    'Counted from our own replay of this match day — Epic only publishes '
    + 'eliminations per team. Damage, mats and builds are not in the replay.',
  'Die Eliminierungen kommen aus dem eigenen Replay.':
    'The eliminations come from our own replay.',
  'Aus Epics Bestenliste — im Solo sind die Eliminierungen des Teams die des Spielers.':
    'From Epic\'s leaderboard — in solos the team\'s eliminations are the player\'s.',
  'Spielverlauf': 'Match history',
  'Stand nach Runde {n}': 'standings after game {n}',
  'läuft gerade': 'live now',
  'wie gezählt': 'as counted',
  'sind': 'are',
  'ist': 'is',
  'Werte werden geladen …': 'Loading values …',
  'Nichts gefunden.': 'Nothing found.',
  'Keine Daten.': 'No data.',
  'Kein Spieler gefunden für „{q}“.': 'No player found for “{q}”.',
  'mit Bild · {n}': 'with photo · {n}',
  'ohne Bild · {n}': 'without photo · {n}',
  'alle · {n}': 'all · {n}',
  'Saison {n}': 'Season {n}',
  'Qualifizieren sich': 'Qualifying',
  'Top': 'Top',
  'qualifizieren sich für das Finale': 'qualify for the finals',
  'qualifizieren sich': 'qualify',
  'ab {n} Matches': 'from {n} matches',
  // Die Beitragsvorlage ohne Cup.
  'Own list': 'Own list',
  'Freier Titel, Spieler von Hand': 'Free title, players by hand',
  'z. B. „Who is the most UNDERRATED player right now?“ oder „EU“':
    'e.g. “Who is the most UNDERRATED player right now?” or “EU”',
  'Nummeriert (1., 2., 3.) — sonst Punkte':
    'Numbered (1., 2., 3.) — bullets otherwise',
  'Ausgewählt': 'Selected',
  'alle entfernen': 'clear all',
  'kein Foto': 'no photo',
  'Ohne Foto — kommt nicht ins Bild': 'No photo — will not appear in the image',
  'nach oben': 'move up',
  'nach unten': 'move down',
  'Rechts jemanden anklicken.': 'Pick someone on the right.',
  'oder nach einem Namen suchen …': 'or search for a name …',
  'alle erfassten Spieltage': 'all recorded match days',
  'nur große Finale': 'big finals only',
  'alle Spieltage': 'all match days',
  'Zeigt Performance Cups, Division-1-Finale, FNCS Grand Finals und EWC':
    'Shows Performance Cups, Division 1 finals, FNCS Grand Finals and EWC',
  'Zeigt jeden Spieltag, auch Cash Cups und Division 2 bis 5':
    'Shows every match day, including cash cups and divisions 2 to 5',
  'entfernt': 'removed',
  'Dieses Konto endgültig entfernen? Das lässt sich nicht rückgängig machen.':
    'Remove this account for good? This cannot be undone.',

  // Die schaltbaren Bereiche.
  'Sections': 'Sections',
  'Bereiche': 'sections',
  'Bereiche auf Standby oder Offline stellen':
    'Set sections to standby or offline',
  'Online': 'Online',
  'Austragungsort': 'Venue',
  'steht noch nicht in der Bestenliste dieses Cups — solange der Cup läuft, kann es dauern, bis du auftauchst; nach dem Cup kommen die Werte aus den Replays.': "isn't in this cup's leaderboard yet — while the cup is live it can take a while before you show up; after the cup the numbers come from the replays.",
  'Standby': 'Standby',
  'Offline': 'Offline',
  'für alle sichtbar und nutzbar': 'visible and usable for everyone',
  'sichtbar, aber gesperrt — mit Hinweis': 'visible but locked — with a notice',
  'für alle außer dir ausgeblendet': 'hidden from everyone but you',
  'Was auf der Sperrseite steht': 'What the locked page says',
  'oder ein eigener Text': 'or your own wording',
  'Überschrift — leer lassen für die Auswahl oben':
    'Headline — leave empty to use the choice above',
  'Text darunter — leer lassen für die Auswahl oben':
    'Text below — leave empty to use the choice above',
  'Sperrseite ansehen': 'Preview the locked page',
  ['Als Admin siehst du dort den Bereich selbst — die Sperrseite zeigt sich '
    + 'nur den anderen.']:
    'As an admin you see the section itself — the locked page only shows for '
    + 'everyone else.',
  ['Du selbst kommst in jeden Bereich, egal was hier steht — auch in einen, '
    + 'der auf Offline steht. Genau dafür ist es gedacht: in Ruhe '
    + 'weiterbauen, während ihn sonst niemand sieht.']:
    'You reach every section no matter what it says here — including one set '
    + 'to offline. That is the point: keep building in peace while nobody '
    + 'else sees it.',
  'Diese Seite ist dem Admin vorbehalten.': 'This page is for admins only.',
  'zum Verwaltungsbereich': 'to the admin area',
  'Standby — nur für dich sichtbar nutzbar':
    'Standby — only you can still use it',
  'Offline — nur du siehst das hier': 'Offline — only you see this',

  // Die Sperrseite selbst.
  'in Bearbeitung': 'being reworked',
  'nicht verfügbar': 'unavailable',
  'Weiter geht es hier': 'Carry on here',
  '{bereich} ist gerade nicht verfügbar.': '{bereich} is not available right now.',
  ['Dieser Bereich ist momentan nicht Teil der Seite. Er kommt wieder — in '
    + 'der Zwischenzeit findest du alles Übrige oben in der Leiste.']:
    'This section is currently not part of the site. It will be back — in '
    + 'the meantime everything else is up in the bar.',
  'Wird überarbeitet': 'Being reworked',
  '{bereich} wird gerade überarbeitet.': '{bereich} is being reworked.',
  ['Diese Section befindet sich momentan in Bearbeitung. Der Administrator '
    + 'arbeitet gerade an Updates und Verbesserungen. Schau bald wieder '
    + 'vorbei!']:
    'This section is currently being worked on. The administrator is busy '
    + 'with updates and improvements. Check back soon!',
  'Kommt bald': 'Coming soon',
  '{bereich} kommt bald.': '{bereich} is coming soon.',
  ['An dieser Section wird gerade gebaut. Sie geht in Kürze online — es '
    + 'lohnt sich, später noch einmal vorbeizuschauen.']:
    'This section is being built right now. It goes live shortly — worth '
    + 'looking in again later.',
  'Kurze Wartung': 'Brief maintenance',
  '{bereich} ist kurz in Wartung.': '{bereich} is briefly down for maintenance.',
  ['Hier werden gerade Daten erneuert. Das dauert meist nur ein paar '
    + 'Minuten, danach steht wieder alles zur Verfügung.']:
    'Data is being refreshed here. That usually takes a few minutes, after '
    + 'which everything is back.',
  'Quelle antwortet nicht': 'Source not responding',
  '{bereich} ist gerade nicht erreichbar.': '{bereich} cannot be reached right now.',
  ['Eine Datenquelle antwortet im Moment nicht. Lieber nichts zeigen als '
    + 'falsche Zahlen — sobald sie wieder da ist, geht es hier weiter.']:
    'A data source is not answering at the moment. Better nothing than wrong '
    + 'numbers — as soon as it is back, this continues.',
  ['Platz und Punkte von Epic — Schaden, Material und Bauteile kommen '
    + 'nach.']:
    'Placement and points from Epic — damage, mats and builds follow later.',
  ['Diesen Zugang endgültig entfernen? Er kann sich dann nicht mehr anmelden.']:
    'Remove this access for good? They will no longer be able to sign in.',
  ['Ein Name genügt — keine E-Mail, keine Bestätigung. Der Schlüssel wird erzeugt und erscheint genau einmal. Angemeldet wird sich damit unter „VIP“ auf der Anmeldeseite.']:
    'A name is enough — no email, no confirmation. The key is generated and '
    + 'shown exactly once. It is used under “VIP” on the sign-in page.',

  // VIP-Zugaenge
  'VIP-Zugang anlegen': 'Create a VIP access',
  ['Ein Name genügt — keine E-Mail, keine Bestätigung. Der Schlüssel wird erzeugt und erscheint genau einmal. Angemeldet wird sich damit unter „VIP" auf der Anmeldeseite.']:
    'A name is enough — no email, no confirmation. The key is generated and '
    + 'shown exactly once. It is used under "VIP" on the sign-in page.',
  'anlegen': 'create',
  'Schlüssel für': 'Key for',
  'er erscheint nur dieses eine Mal.': 'it appears this one time only.',
  'notiert, ausblenden': 'noted, hide it',
  'stilllegen': 'disable',
  'wieder freigeben': 'enable again',
  'neuer Schlüssel': 'new key',
  'Drei bis vierundzwanzig Zeichen, ohne Leerzeichen.': 'Three to twenty-four characters, no spaces.',
  'Diesen Namen gibt es schon.': 'That name already exists.',

  // Profirolle
  'Pro': 'Pro',
  'trägt sich selbst auf den Karten ein': 'places themselves on the maps',
  'darf die angehakten Bereiche': 'may use the ticked areas',
  'Sein Epic-Konto': 'Their Epic account',
  'Spielername …': 'Player name …',
  'Ohne Epic-Konto kann er sich nirgends eintragen.': 'Without an Epic account they cannot place themselves anywhere.',
  'Das dürfen nur Profispieler.': 'Only pro players may do that.',
  'Zu diesem Konto ist kein Epic-Konto hinterlegt.': 'No Epic account is linked to this account.',
  'Du stehst nicht im Feld dieses Cups.': 'You are not in the field of this cup.',
  'Diese Karte ist gesperrt.': 'This map is locked.',
  'Diesen Spot gibt es nicht.': 'That spot does not exist.',

  // Manager-Bereiche
  'Welche Bereiche': 'Which areas',
  'Turnierkarten bauen und Landepunkte setzen': 'Build tournament maps and set landing spots',
  'Turnier-Replays nachsehen und auswerten': 'Review and process tournament replays',
  'Flaggen, Namen und @-Konten pflegen': 'Maintain flags, names and @ accounts',

  // VIP-Geschenk
  'Du hast VIP bekommen': 'You have been given VIP',
  ['Overlays, eigene Ordner, Turnierfilter und der Vergleich sind jetzt frei.']:
    'Overlays, your own folders, tournament filters and the comparison are '
    + 'now unlocked.',
  'Alles klar': 'Got it',

  // Sperren
  'gesperrt': 'blocked',
  'freigeben': 'unblock',
  'sperren': 'block',
  'freigegeben': 'unblocked',
  'Grund für die Sperre (nur du siehst ihn):': 'Reason for the block (only you see it):',
  'Dieses Konto ist gesperrt.': 'This account is blocked.',
  'Von diesem Anschluss lässt sich kein Konto anlegen.': 'No account can be created from this connection.',
  /*
   * Die Antworten der Kontoverwaltung.
   *
   * Sie entstehen auf dem Server und kamen deshalb bisher immer auf Deutsch
   * an - auch bei jemandem, der die Seite auf Englisch liest. Wer gesperrt
   * war, bekam einen deutschen Satz vorgesetzt und wusste nicht, was los ist.
   * Uebersetzt wird jetzt beim Anzeigen, und dafuer muessen die Saetze hier
   * stehen.
   */
  'Bitte zuerst anmelden.': 'Please sign in first.',
  /* Das Gespraech mit dem Betreiber - siehe app/components/ChatFenster.tsx. */
  'Nachrichten': 'Messages',
  'Noch keine Nachrichten.': 'No messages yet.',
  'ausblenden': 'hide',
  'Symbol ausblenden': 'Hide icon',
  'Symbol einblenden': 'Show icon',
  'Nachrichten öffnen': 'Open messages',
  /* Gruppen im Chat - siehe app/components/ChatFenster.tsx. */
  /* Fusszeile und Kontaktformular. */
  'Feedback': 'Feedback',
  ['Wie es sich anfühlt']: 'How it feels to use',
  ['Formular im Werkzeug →']: 'Form inside the tool →',
  /* Spielerfotos: Hinweis und Fotografen-Angaben (app/components/FotoHinweis.tsx, FotoCredit.tsx, /fotos-pruefen). */
  ['Spielerfotos © bei den jeweiligen Fotografen.']: 'Player photos © their respective photographers.',
  ['Soll ein Foto genannt oder entfernt werden?']: 'Want a photo credited or removed?',
  ['Schreib uns.']: 'Contact us.',
  /* "Photos from" - die Liste aller Foto-Quellen (app/components/FotoQuellen.tsx). */
  'Fotos von': 'Photos from',
  'Fotografen': 'Photographers',
  ['Die Spielerfotos auf CompHub stammen von diesen Quellen. Danke!']: 'Player photos on CompHub come from these sources. Thank you!',
  ['Die Liste konnte nicht geladen werden.']: 'The list could not be loaded.',
  ['Nicht mit Epic Games verbunden. Alle Marken gehören ihren Inhabern.']:
    'Not affiliated with Epic Games. All trademarks belong to their owners.',
  ['Statistiken, Turniere und Streams der kompetitiven Fortnite-Szene — an einem Ort, aus einem Archiv.']:
    'Stats, tournaments and streams from competitive Fortnite — in one '
    + 'place, from one archive.',
  /* Anmeldung und abgeschlossene Gespraeche. */
  ['E-Mail-Adresse oder Name']: 'Email address or name',
  'Passwort anzeigen': 'Show password',
  'Passwort verbergen': 'Hide password',
  'Anfrage senden': 'Send request',
  ['Warum soll es wieder geöffnet werden?']: 'Why should it be reopened?',
  ['Dieses Gespräch ist abgeschlossen. Du kannst es nachlesen und eine Anfrage stellen, es wieder zu öffnen.']:
    'This conversation is closed. You can read it and ask for it to be reopened.',
  ['Dieses Gespräch ist abgeschlossen.']: 'This conversation is closed.',
  ['Dieses Gespräch ist offen — schreib einfach.']: 'This conversation is open — just write.',
  ['Diesen Namen kennt niemand hier. Versuch es mit deiner E-Mail-Adresse.']:
    'Nobody here goes by that name. Try your email address instead.',
  'Chatarchiv': 'Chat archive',
  ['Alle Gespräche, auch die abgeschlossenen']: 'Every conversation, closed ones included',
  /* Bestaetigung und Passwort zuruecksetzen. */
  'Passwort vergessen?': 'Forgot your password?',
  'Passwort vergessen': 'Forgot your password',
  'Neues Passwort setzen': 'Set a new password',
  'Link schicken': 'Send link',
  ['Wähl ein neues Passwort. Danach bist du gleich angemeldet.']:
    'Choose a new password. You will be signed in right afterwards.',
  ['Gib deine E-Mail-Adresse oder deinen Namen an — wir schicken dir einen Link. Er gilt eine Stunde.']:
    'Enter your email address or your name — we will send you a link. It is '
    + 'valid for one hour.',
  ['Wenn es zu dieser Angabe ein Konto gibt, ist die Mail unterwegs.']:
    'If there is an account for this, the mail is on its way.',
  ['Dieser Link gilt nicht mehr. Fordere einen neuen an.']:
    'This link is no longer valid. Request a new one.',
  ['Dieser Link ist abgelaufen. Fordere einen neuen an.']:
    'This link has expired. Request a new one.',
  ['Wir haben dir eine Mail geschickt — ein Klick darin, und du hast den Haken.']:
    'We sent you a mail — one click in it and you have the check mark.',
  ['Die Bestätigungsmail ging gerade nicht raus. Du kannst sie später unter „Mein Konto“ erneut anfordern.']:
    'The confirmation mail did not go out just now. You can request it '
    + 'again under “My account”.',
  ['Die Mail ist unterwegs.']: 'The mail is on its way.',
  ['Der Versand klemmt gerade. Versuch es in ein paar Minuten noch einmal.']:
    'Sending is stuck right now. Try again in a few minutes.',
  ['Adresse bestätigt']: 'Address confirmed',
  ['Adresse nicht bestätigt']: 'Address not confirmed',
  ['Bestätigungsmail schicken']: 'Send confirmation mail',
  ['Deine Adresse ist schon bestätigt.']: 'Your address is already confirmed.',
  ['E-Mail für Rückfragen']: 'Email for follow-up questions',
  '(freiwillig)': '(optional)',
  ['damit dich eine Antwort auch per Mail erreicht']: 'so a reply can reach you by mail too',
  ['Auf diesem Rechner ist kein Mailversand eingerichtet — es fehlt die Datei .env.local.']:
    'No mail sending is set up on this machine — the file .env.local is missing.',
  ['Zu dieser Adresse gibt es schon ein Konto. Bitte anmelden.']:
    'There is already an account for this address. Please sign in.',
  ['Dieses Konto wurde über einen Anmeldedienst angelegt — melde dich darüber an, oder setz dir über „Passwort vergessen“ eines.']:
    'This account was created through a sign-in service — sign in that way, '
    + 'or set yourself a password via “Forgot your password”.',
  'Neue Gruppe': 'New group',
  'verlassen': 'leave',
  'Verlassen': 'Leave',
  'Gruppe anlegen': 'Create group',
  'wird angelegt …': 'creating…',
  ['eine Person — es wird ein Einzelgespräch']: 'one person — this will be a one-to-one chat',
  ['ab zwei Personen wird es eine Gruppe']: 'from two people up it becomes a group',
  ['Dieses Gespräch wirklich verlassen?']: 'Really leave this conversation?',
  ['Du siehst es danach nicht mehr. Der Betreiber kann dich wieder hinzufügen.']:
    'You will not see it afterwards. The operator can add you again.',
  ['Grund (Spam, erledigt, …) — bleibt im Gespräch stehen']:
    'Reason (spam, done, …) — stays in the conversation',
  ['Antwort schreiben — /hilfe zeigt die Befehle']:
    'Write a reply — /hilfe lists the commands',
  ['Bild anhängen (Strg+V geht auch)']: 'Attach an image (Ctrl+V works too)',
  ['Alle Gespräche mit dem Betreiber — auch die älteren.']:
    'Every conversation with the operator — older ones included.',
  ['Das Chatsymbol am linken Bildschirmrand. Ausgeblendet bleiben deine Nachrichten erhalten — du siehst nur den Knopf nicht mehr.']:
    'The chat icon on the left edge of the screen. Hidden, your messages '
    + 'stay — you just no longer see the button.',
  ['Symbol am Rand ausblenden — zurück unter „Mein Konto“']:
    'Hide the icon on the edge — bring it back under “My account”',
  'Antwort schreiben …': 'Write a reply…',
  'sendet …': 'sending…',
  'Bitte schreib etwas.': 'Please write something.',
  'Passwort stimmt nicht.': 'That password is not correct.',
  'Zu dieser Adresse gibt es kein Konto. Bitte erst registrieren.':
    'There is no account for this address. Please sign up first.',
  'Dieses Konto wurde über einen Anmeldedienst angelegt. Bitte darüber anmelden.':
    'This account was created through a sign-in service. Please sign in that way.',
  'Diese E-Mail-Adresse sieht nicht gültig aus.':
    'That email address does not look valid.',
  'Das Epic-Konto wird vom Betreiber zugewiesen.':
    'The Epic account is assigned by the operator.',
  'Die eingegebene Adresse stimmt nicht mit dem Konto überein.':
    'The address you entered does not match the account.',
  'Das Bild ist zu groß — bitte ein kleineres wählen.':
    'That image is too large — please choose a smaller one.',
  'Das war kein Bild.': 'That was not an image.',
  'Das hat nicht geklappt.': 'That did not work.',
  'nicht angemeldet': 'not signed in',
  'nicht gefunden': 'not found',
  'unbekannte Anfrage': 'unknown request',
  ['Hier stehen keine privaten Daten — keine Adressen, keine Social-Konten. Wer etwas beantragt, nennt dir seine Konto-Id; die sieht er bei sich selbst unter „Account“.']:
    'No private data here — no addresses, no social accounts. Anyone '
    + 'requesting something tells you their account id; they see it under '
    + '“Account” themselves.',
  'Rollen und VIP vergeben': 'Grant roles and VIP',

  // Kontoverwaltung
  'Konten': 'Accounts',
  'angelegt': 'registered',
  'zur Verwaltung': 'to the admin area',
  ['Hier stehen keine privaten Daten — keine Adressen, keine Social-Konten. Wer etwas beantragt, nennt dir seine Konto-Id; die sieht er bei sich selbst unter „Account".']:
    'No private data here — no addresses, no social accounts. Anyone '
    + 'requesting something tells you their account id; they see it under '
    + '"Account" themselves.',
  'Nach Name oder Konto-Id suchen …': 'Search by name or account id …',
  'Kein Konto passt zur Suche.': 'No account matches that search.',
  'Noch hat sich niemand registriert.': 'Nobody has registered yet.',
  'Rolle': 'Role',
  'Nutzer': 'User',
  'Manager': 'Manager',
  'Admin': 'Admin',
  'darf nichts verwalten': 'cannot manage anything',
  'darf Karten anlegen und bearbeiten': 'may create and edit maps',
  'darf alles': 'may do everything',
  'kein VIP': 'no VIP',
  '7 Tage': '7 days',
  '30 Tage': '30 days',
  '90 Tage': '90 days',
  'ohne Ende': 'no end date',
  'läuft bis': 'runs until',
  // Laufzeit der Zugangsschluessel (15.11.2026)
  'Gültig für': 'Valid for',
  'Läuft ab am': 'Expires on',
  'danach gilt der Schlüssel nicht mehr, Discord-Kanal und Zugang werden gelöscht.': 'after that the key stops working, and its Discord channel and access are deleted.',
  'Kein Ablauf — der Schlüssel gilt, bis du ihn entfernst.': 'No expiry — the key works until you remove it.',
  'kein Ablauf': 'no expiry',
  'läuft ab in 1 Tag': 'expires in 1 day',
  'läuft ab in {n} Tagen': 'expires in {n} days',
  'Ablauf setzen': 'Set expiry',
  'Ablauf setzen …': 'Set expiry …',
  '7 Tage ab jetzt': '7 days from now',
  '30 Tage ab jetzt': '30 days from now',
  '90 Tage ab jetzt': '90 days from now',
  'Ablauf in {n} Tagen setzen? Danach gilt der Schlüssel nicht mehr, Kanal und Zugang werden gelöscht.': 'Set expiry in {n} days? After that the key stops working, and its channel and access are deleted.',
  'Ablauf entfernen? Der Schlüssel gilt dann unbegrenzt.': 'Remove the expiry? The key then works without limit.',
  'Dein VIP-Zugang läuft ab in {n} Tagen': 'VIP access expires in {n} days',
  'Dein VIP-Zugang läuft ab in 1 Tag': 'VIP access expires in 1 day',
  'Dein VIP-Zugang läuft heute ab': 'VIP access expires today',
  'Danach gilt der Schlüssel nicht mehr. Verlängern: im Discord bei Juanito melden.': 'After that the key stops working. To extend it, write to Juanito on Discord.',
  'Dein VIP-Zugang hat keinen Ablauf.': 'Your VIP access has no expiry.',
  'Meine Konto-Id': 'My account id',
  ['Die nennst du, wenn du VIP oder andere Rechte anfragst. Sie verrät nichts über dich — sie benennt nur dein Konto.']:
    'Give this when you request VIP or other rights. It reveals nothing '
    + 'about you — it just names your account.',
  'Werte werden geholt …': 'Fetching the values …',

  // Ladeanzeige und Einzelwerte
  ['Die Zahlen kommen gleich — der Rest der Seite steht schon.']:
    'The numbers are on their way — the rest of the page is already here.',
  ['Epic gibt nur Teamwerte heraus. Die Zahlen je Spieler stehen im Archiv — dieser Spieltag liegt dort nicht.']:
    'Epic only hands out team values. The per-player numbers live in the '
    + 'archive — this session is not in it.',
  'Wert': 'Stat',
  'Eliminations': 'Eliminations',
  'Damage': 'Damage',
  'Damage Taken': 'Damage taken',
  'Headshots': 'Headshots',
  'Accuracy': 'Accuracy',
  'Mats Farmed': 'Mats farmed',
  'Builds Placed': 'Builds placed',
  'Time Alive': 'Time alive',

  // Suche bei Epic
  'Direkt bei Epic suchen': 'Search Epic directly',
  ['Das Archiv kennt nur die Profiszene. Wer dort fehlt, steht trotzdem im Leaderboard seines Cups — such ihn hier. Ein Cup zur Zeit, weil Epic die Bestenlisten je Turnier führt.']:
    'The archive only knows the pro scene. Anyone missing there is still in '
    + 'the leaderboard of their cup — search for them here. One cup at a '
    + 'time, because Epic keeps leaderboards per tournament.',
  'Nicht im Archiv — such ihn unten direkt bei Epic.': 'Not in the archive — search Epic directly below.',
  '— Cup wählen —': '— pick a cup —',
  'Im Cup suchen': 'Search this cup',
  'sucht …': 'searching …',
  ['Epic lässt keinen Direktabruf zu — die Bestenliste wird Seite für Seite durchsucht. Das dauert einen Moment.']:
    'Epic allows no direct lookup — the leaderboard is searched page by '
    + 'page. This takes a moment.',
  'Dieser Spieler war in diesem Cup nicht dabei.': 'This player did not take part in this cup.',
  ['Nicht gefunden — der Cup ist zu groß, um ihn ganz zu durchsuchen.']:
    'Not found — this cup is too large to search all the way through.',
  'Epic hat nicht geantwortet.': 'Epic did not answer.',
  'Runden': 'Rounds',

  // VIP-Abschnitt der Startseite
  'VIP-Zugang': 'VIP access',
  'Wie man VIP wird': 'How to become a VIP',
  ['Der VIP-Zugang schaltet die Overlays frei, eigene Ordner auf der Streamseite, die Filter im Turnierkalender und den Vergleich in den Statistiken. Er wird vergeben, nicht gekauft.']:
    'VIP access unlocks the overlays, your own folders on the streams page, '
    + 'the filters in the tournament calendar and the comparison in the '
    + 'statistics. It is granted, not bought.',
  'Reichweite': 'Reach',
  ['Du solltest auf Twitch, X oder YouTube ein Publikum haben — wie groß, entscheide ich im Einzelfall.']:
    'You should have an audience on Twitch, X or YouTube — how big is '
    + 'something I decide case by case.',
  'Sichtbarkeit': 'Visibility',
  ['Zeig CompHub bei deinen Zuschauern. Ein Overlay im Stream oder ein Beitrag reicht schon.']:
    'Show CompHub to your viewers. An overlay in your stream or one post is '
    + 'enough.',
  'Anfrage': 'Request',
  ['Schreib mir persönlich auf X. Ich antworte selbst, es gibt kein Formular und keine Warteliste.']:
    'Write to me personally on X. I answer myself — there is no form and no '
    + 'waiting list.',
  'Zugang anfragen': 'Request access',

  // Konto als VIP
  'Verwaltung': 'Admin',
  ['Dein Name kommt aus dem VIP-Zugang und wird dort vergeben — hier lässt er sich nicht ändern. Das Profilbild schon.']:
    'Your name comes from VIP access and is assigned there — it cannot be '
    + 'changed here. The profile picture can.',
  ['Du bist über den VIP-Schlüssel angemeldet, hast aber kein CompHub-Konto. Werte ansehen geht, Speichern noch nicht — dafür legst du dir eines an, mit derselben Adresse.']:
    'You are signed in with the VIP key but have no CompHub account. '
    + 'Viewing works, saving does not yet — create one with the same address '
    + 'for that.',
  ['Diese Seite ist dem Adminkonto vorbehalten.']:
    'This page is reserved for the admin account.',

  // Zugangsstufen
  'Nur für VIPs': 'VIPs only',
  ['Die Overlays sind Teil des VIP-Zugangs. Er wird vergeben, nicht freigeschaltet — mit einem gewöhnlichen Konto sind sie nicht zugänglich.']:
    'The overlays are part of VIP access. It is granted, not unlocked — an '
    + 'ordinary account cannot reach them.',
  'Zur Anmeldung': 'To the sign-in page',
  ['Eigene Ordner anlegen gehört zum VIP-Zugang. Spieler hinzufügen kannst du mit deinem Konto trotzdem.']:
    'Creating your own folders is part of VIP access. You can still add '
    + 'players with your account.',
  'Ordner anlegen geht nur angemeldet.': 'Creating folders requires signing in.',
  ['Bei mehreren gewählten Ordnern lässt sich nichts hinzufügen.']:
    'Nothing can be added while several folders are selected.',
  ['Angemeldet kannst du hier Spieler hinzufügen und entfernen.']:
    'Signed in, you can add and remove players here.',
  'Spielername — etwa Vico': 'Player name — Vico, say',
  'Bitte einen Spieler aus der Liste wählen.': 'Please pick a player from the list.',
  'Kein Spieler dieses Namens im Archiv.': 'No player by that name in the archive.',

  // Die eigene Kontoseite
  'My stats': 'My stats',
  'Socials': 'Socials',
  'Account': 'Account',
  'Privacy': 'Privacy',
  'Epic-Konto': 'Epic account',
  ['Trag eine Epic-Konto-Id ein — deine eigene oder eine fremde — und du siehst die Werte aus dem Turnierarchiv. Darunter lässt sich ein einzelner Cup auswählen. Deine eigene Id findest du, indem du dich auf der Statistikseite suchst.']:
    'Enter an Epic account id — your own or anyone else\'s — and you get the values from the tournament archive. Below that you can pick a single cup. You find your own id by searching for yourself on the statistics page.',
  'Werte holen': 'Load values',
  'alle Cups': 'all cups',
  'Zu diesem Konto liegt im Archiv nichts vor.': 'There is nothing in the archive for this account.',
  'Die Werte ließen sich nicht laden.': 'The values could not be loaded.',
  ['Über die Spieltage dieses Cups gerechnet. Material und Bauteile liefert die Quelle nur als Gesamtsumme.']:
    'Summed over this cup\'s sessions. The source only reports materials and builds as an overall total.',
  ['Nur an deinem eigenen Konto — im Werkzeug selbst werden keine fremden Social-Konten ausgestellt.']:
    'Only on your own account — the tool itself never displays anyone else\'s social accounts.',
  'Profilbild': 'Profile picture',
  ['Wird auf 256 Pixel verkleinert und quadratisch zugeschnitten.']:
    'Scaled down to 256 pixels and cropped square.',
  'Bild wählen': 'Choose an image',
  'Passwort ändern': 'Change password',
  'Passwort setzen': 'Set a password',
  'Zum Ändern muss das bisherige Passwort stimmen.': 'Changing it requires your current password.',
  ['Dieses Konto wurde über einen Anmeldedienst angelegt und hat noch kein Passwort. Du bist über den Dienst ausgewiesen, deshalb kannst du hier eines setzen — danach geht beides.']:
    'This account was created through a sign-in service and has no password '
    + 'yet. You are identified through that service, so you can set one here '
    + '— afterwards both ways work.',
  'bisheriges Passwort': 'current password',
  'neues Passwort — mindestens acht Zeichen': 'new password — at least eight characters',
  'Passwort speichern': 'Save password',
  'Passwort geändert': 'Password changed',
  'Verknüpfte Dienste': 'Linked services',
  'keine — nur E-Mail und Passwort': 'none — email and password only',
  'Konto löschen': 'Delete account',
  ['Das ist endgültig — es gibt keinen Papierkorb. Tipp zur Bestätigung deine E-Mail-Adresse ab.']:
    'This is final — there is no bin. Type your email address to confirm.',
  'endgültig löschen': 'delete for good',
  'nicht gelöscht': 'not deleted',

  // Bedienung der Kacheln
  ['Keine Kachel ausgewählt. Mit dem Plus in der Streamerliste welche hinzufügen.']:
    'No tiles picked. Add some with the plus in the streamer list.',
  'Wieder alle laufenden zeigen': 'Show everyone who is live again',
  'Dieser Stream hat den Ton': 'This stream has the sound',
  'Ton auf diesen Stream legen': 'Put the sound on this stream',
  'Diesen Stream neu laden': 'Reload this stream',
  'Diese Kachel entfernen': 'Remove this tile',

  // VIP-Zugang
  'Benutzername': 'Username',
  'verbergen': 'hide',
  'zeigen': 'show',
  'Schlüssel vergessen? Melde dich bei': 'Lost your key? Get in touch with',
  'Anmeldung fehlgeschlagen. Bitte die Angaben prüfen.': 'Sign-in failed. Please check your details.',
  ['Anmeldung fehlgeschlagen. Bitte die Verbindung prüfen.']:
    'Sign-in failed. Please check your connection.',
  'In die Kachelansicht nehmen': 'Add to the multi view',
  'Aus der Kachelansicht nehmen': 'Remove from the multi view',

  // Vergleichsliste der Spieltage
  'Schnitt Elims': 'Avg. elims',
  'Meiste Elims': 'Most elims',
  'Wenigste Elims': 'Fewest elims',

  // Konto und VIP-Zugang
  'VIP': 'VIP',
  ['Der VIP-Zugang ist etwas anderes als ein CompHub-Konto: er wird vergeben, nicht angelegt. Wer keinen Schlüssel hat, registriert sich links.']:
    'VIP access is not the same as a CompHub account: it is granted, not '
    + 'created. Without a key, register on the left.',

  // Kachelansicht der Streams
  'Multi view': 'Multi view',
  'Single view': 'Single view',
  'Alle laufenden Streams nebeneinander zeigen': 'Show every running stream side by side',
  'Sound': 'Sound',
  'muted': 'muted',
  ['{n} weitere senden gerade — in der Liste ausblenden, um sie hier zu tauschen.']:
    '{n} more are live — hide some in the list to swap them in here.',
  'Ohne Namen': 'No name',
  'Land wählen': 'Pick a country',

  // Werkzeugleiste der Karten
  'Ortsnamen': 'Place names',
  'Vollbild': 'Full screen',
  'Vollbild verlassen': 'Leave full screen',
  'Spielernamen anzeigen': 'Show player names',
  'Karte sperren': 'Lock the map',
  'Karte entsperren': 'Unlock the map',
  'Alle Spieler entfernen (Formen bleiben)': 'Remove all players (the shapes stay)',
  'Freie Form zeichnen': 'Draw a free shape',
  'Rechteck zeichnen': 'Draw a rectangle',
  'Als Bild speichern': 'Save as an image',
  'Teams': 'Teams',
  ['{a} Teams geladen, {b} Spieler mit Bild.']:
    '{a} teams loaded, {b} players with a photo.',

  // Zeitangaben, Wertungen und Turnierfilter
  'gerade eben': 'just now',
  'vor {n} Minuten': '{n} minutes ago',
  'vor {n} Stunde': '{n} hour ago',
  'vor {n} Stunden': '{n} hours ago',
  'vor {n} Tag': '{n} day ago',
  'vor {n} Tagen': '{n} days ago',
  'in {n} Min.': 'in {n} min',
  'in {n} Std.': 'in {n} h',
  'in {n} Tagen': 'in {n} days',
  'heute': 'today',
  'gestern': 'yesterday',
  'läuft': 'live',
  'morgen': 'tomorrow',
  'beendet': 'finished',
  '{n} weitere unter „Alle“': '{n} more under “All”',
  'Alle {n} anzeigen': 'Show all {n}',
  'Stand': 'as of',
  'Ranglisten': 'Rankings',
  'Streams': 'Streams',
  'Schlechteste Schadensquote': 'Worst damage ratio',
  'Meiste Assists': 'Most assists',
  'Meistes Material': 'Most materials',
  'Beste Trefferquote': 'Best accuracy',
  'Meiste Wiederbelebungen': 'Most revives',
  'Meiste Matches': 'Most matches',
  'Sonstige': 'Other',

  // Meldungen aus mehrteiligen Texten
  ['Neue Karte — Bild wählen, Formen setzen, dann speichern']:
    'New map — pick an image, set the shapes, then save',
  ['Karte aus dieser Prognose genommen — noch nicht gespeichert']:
    'Map removed from this prediction — not saved yet',
  ['Gelöscht — was auf dem Schirm steht, ist noch da, aber nicht gesichert']:
    'Deleted — what is on screen is still there, but not stored',
  ['Geladen — auf „Feld laden“ klicken, um die Teams zu holen']:
    'Loaded — click “Load field” to fetch the teams',
  ['Nicht gespeichert — beim nächsten Tippen versuche ich es erneut.']:
    'Not saved — I will try again on your next keystroke.',

  /* ------------------------------------------------ Globals 2026
   *
   * Die eigene Seite zur FNCS Global Championship: /globals mit Overlays,
   * Teams, Karte und Prognose. Alles, was dort neu dazukam, steht hier -
   * sonst stuende Deutsch in der englischen Ansicht.
   */
  'Die Globals-Seite wird einzeln vergeben — mit einem gewöhnlichen Konto ist sie nicht zugänglich.':
    'The Globals page is granted individually — a regular account cannot open it.',
  'Alles zur Global Championship an einem Ort — die Einblendungen für deinen Stream, das Feld, die Karte und der Tipp auf den Ausgang. Die Overlays kennen nur dieses Turnier; einen Cup auszuwählen gibt es hier nicht.':
    'Everything about the Global Championship in one place — the overlays for your stream, the field, the map and your call on the outcome. The overlays know only this tournament; there is no cup to pick here.',
  'Die Spieltage': 'The match days',
  'Welche Spieltage es wirklich gibt, holt jede Seite aus Epics Turnierkatalog. Kommt dort ein dritter Tag dazu, steht er überall von selbst mit drin.':
    'Which match days actually exist comes from Epic’s tournament catalogue. If a third day appears there, it shows up here by itself.',
  'Leaderboard, Spieler-Banner und freies Overlay - im Aussehen der Globals':
    'Leaderboard, player banner and free overlay — in the look of the Globals',
  'Wer im Feld steht, und aus welchem Land': 'Who is in the field, and from which country',
  'Die Karte des Turniers - wer wo landet': 'The tournament map — who lands where',
  'Der Tipp auf den Ausgang': 'Your call on the outcome',

  'Drei Einblendungen, alle im Aussehen der Global Championship. Einen Cup gibt es hier nicht auszuwählen — nur die beiden Spieltage des Turniers.':
    'Three overlays, all in the look of the Global Championship. There is no cup to pick here — only the two match days of the tournament.',
  'Spieler-Banner': 'Player banner',
  'Freies Overlay': 'Free overlay',
  'Die vordersten Plätze — ein Spieltag oder der Gesamtstand über beide':
    'The leading places — one match day or the combined standings',
  'Zwei Spieler mit Foto und ihren Werten — Foto selbst wählbar':
    'Two players with photo and their numbers — photo of your choosing',
  '1v1s, 2v2s und alles andere — Stand von Hand, Titel frei':
    '1v1s, 2v2s and anything else — score by hand, title your own',
  'Einstellen': 'Set up',
  'Ein Banner für deinen Stream — Spieltag wählen, Duo wählen, fertig. Das Aussehen ist das der Global Championship.':
    'A banner for your stream — pick the match day, pick the duo, done. The look is the Global Championship’s.',

  'Spieler suchen': 'Search player',
  'Epic führt zu diesem Spieltag noch keine Teilnehmerliste. Sobald sie steht, stehen die Teams hier — erfunden wird hier nichts.':
    'Epic does not list the entrants for this match day yet. As soon as it does, the teams show up here — nothing is invented.',
  'Flagge und Foto von {n} der {m} Konten — Epic legt für das LAN eigene Konten an, zugeordnet wird über den Namen. Wer nicht eindeutig zuzuordnen ist, bleibt ohne Flagge.':
    'Flag and photo for {n} of {m} accounts — Epic creates separate accounts for the LAN, so the match runs over the name. Anyone who cannot be matched beyond doubt stays without a flag.',

  'Noch keine Karte für die Globals': 'No map for the Globals yet',
  'Die Karte entsteht im Karten-Werkzeug: Formen setzen, Teams darauf ziehen. Hier wird nichts von selbst verteilt — wer wo landet, entscheidest du.':
    'The map is built in the map tool: place the shapes, drag the teams onto them. Nothing is placed for you here — who lands where is your call.',
  'Karte anlegen': 'Create a map',
  'Im Karten-Werkzeug öffnen': 'Open in the map tool',
  'Nur zum Ansehen — verschoben wird im Karten-Werkzeug.':
    'For viewing only — moving happens in the map tool.',

  'Noch keine Prognose für die Globals': 'No prediction for the Globals yet',
  'Die Reihenfolge legst du im Prognose-Werkzeug fest. Hier steht danach, was du getippt hast — ausgedacht wird hier nichts.':
    'You set the order in the prediction tool. What you called then shows up here — nothing is made up.',
  'Prognose anlegen': 'Create a prediction',
  'Ausführliche Prognose': 'Full prediction',

  'kein': 'none',
  'eigenes Foto': 'own photo',
  'Foto automatisch': 'photo automatic',
  'Automatisch': 'Automatic',
  'Kein Foto': 'No photo',
  'Anderes Foto — Namen eintippen': 'Another photo — type a name',
  'Namen eintippen — gezeigt wird, wer ein Foto hat.':
    'Type a name — anyone with a photo shows up.',
  'Niemand mit Foto gefunden.': 'Nobody with a photo found.',

  'Noch leer. Leg ein Overlay auf das Bild — ziehen verschiebt es, die Ecke zieht die Größe.':
    'Empty so far. Put an overlay on the picture — drag to move it, the corner resizes it.',
  'Overlay hinzufügen': 'Add overlay',

  // Scrims - das Beispiel, solange kein Server verbunden ist
  'Bis dahin steht hier ein Beispiel — so sieht die Seite aus, sobald ein Server verbunden ist. Keine dieser Zahlen ist echt.':
    'Until then this is an example — that is how the page looks once a server is connected. None of these numbers are real.',
  'Beispiel': 'Example',
  'angeschlossen': 'connected',
  'Der Einladungslink kommt vom Server selbst — sobald er verbunden ist, steht er hier.':
    'The invite link comes from the server itself — once it is connected, it shows up here.',

  // Die Uebersicht der Overlays - fruehr "Studio"
  'Overview': 'Overview',

  // Scrims-Seite nach dem Vorbild von Fortnite Tracker
  'Läuft': 'Ongoing',
  'Stand der Session': 'Standings',
  'Keine Sessions.': 'No sessions.',
  'Server': 'Servers',
  'Beitreten': 'Join',
  'Alle Events': 'All events',
  'Event-Info': 'Event info',
  'Regionsgebunden': 'Region locked',
  'Nicht regionsgebunden': 'Not region locked',
  'Eine Region': 'One region',
  'Mehrere Regionen': 'Multi-region',
  'Wer diesen Cup in einer Region spielt, ist für den ganzen Cup an diese Region gebunden und kann ihn in keiner anderen Region spielen.': 'Once you play this cup in one region, you are locked to that region for the whole cup and cannot play it in any other region.',
  'Diesen Cup kannst du in mehreren Regionen spielen – etwa als EU-Spieler auch das Asia-Fenster, ohne für EU gesperrt zu werden.': 'You can play this cup in several regions, e.g. an EU player can also play the Asia window without being blocked from EU.',
  'Preise': 'Rewards',
  'Spieler je Land': 'Players by country',
  'Die Herkunft der Spieler gibt Yunite nicht heraus.': 'Yunite does not share where the players come from.',
  'Punkte der Teams': 'Team points',
  'Insgesamt': 'Event totals',
  'Steht hier, sobald ein Server verbunden ist.': 'Shows up here as soon as a server is connected.',
  'Das gibt Yunite zu dieser Session nicht heraus.': 'Yunite does not share this for the session.',
  'Powered by Yunite': 'Powered by Yunite',
  'Spieler finden': 'Find player',
  'am Leben': 'alive',
  'Yunite zählt je Team - jeder Spieler steht mit den Werten seines Teams.': 'Yunite counts per team — every player is shown with their team’s numbers.',
  'Team-Details': 'Team details',
  'Ø am Leben': 'Avg. alive',
  'Die Besten': 'Top performers',
  'Meiste Punkte': 'Most points',
  'Meiste Siege': 'Most wins',
  'Bester Schnittplatz': 'Best average place',
  'Am längsten am Leben': 'Longest alive',
  'Leaderboards, Sessions und Statistiken der Scrims der Community-Server.': 'Leaderboards, sessions and statistics of the community servers’ scrims.',
  'Community Events': 'Community Events',
  'Raster': 'Grid',
  'Gerade gibt es keine Community Events.': 'There are no community events right now.',
  'In dieser Region gibt es gerade keine Scrims.': 'There are no scrims in this region right now.',
  'Sessions': 'Sessions',

  // Globals-Teams: Duo-Ansicht
  'Zusammen gespielt — diese Saison': 'Played together — this season',
  'Die Cups ließen sich gerade nicht laden.': 'The cups could not be loaded right now.',
  'Zu diesem Duo kennt das Werkzeug keines der Konten — Cups gibt es deshalb keine.':
    'The tool knows neither account of this duo — so there are no cups to show.',
  'In dieser Saison haben die beiden keinen erfassten Cup zusammen gespielt.':
    'The two have not played a recorded cup together this season.',
  'Auf ein Duo klicken — beide groß, dazu ihre gemeinsamen Cups dieser Saison.':
    'Click a duo — both big, with their cups together this season.',
  'Flagge und Name von {n} der {m} Konten, Fotos von {f} — Epic legt für das LAN eigene Konten an, zugeordnet wird über den Namen. Wer nicht eindeutig zuzuordnen ist, bleibt ohne Flagge; ein Foto kommt nur vom zugeordneten Konto selbst.':
    'Flag and name for {n} of {m} accounts, photos for {f} — Epic creates separate accounts for the LAN, so they are matched by name. Anyone who cannot be matched beyond doubt stays without a flag; a photo only ever comes from the matched account itself.',

  // Freies Overlay: mehrere Fotos je Seite
  'Foto hinzufügen — Spieler suchen': 'Add a photo — search a player',
  'Foto entfernen': 'Remove photo',

  // Globals: beide Tage als Knopf, Karte und Prognose
  'Beide Tage': 'Both days',
  'zusammen': 'combined',
  'Sobald die Karte steht, ist sie hier zu sehen.': 'As soon as the map is ready, it shows up here.',
  'Sobald die Prognose steht, ist sie hier zu sehen.': 'As soon as the prediction is ready, it shows up here.',
  'Die Global Championship steht gerade nicht im Turnierkatalog.':
    'The Global Championship is not in the tournament catalogue right now.',

  // Karten-Werkzeug: Rueckgaengig, Papierkorb mit Rueckfrage
  'Nichts mehr rückgängig zu machen': 'Nothing left to undo',
  'Rückgängig gemacht': 'Undone',
  'Diese Form löschen (Strg+Z holt sie zurück)': 'Delete this shape (Ctrl+Z brings it back)',
  'Form gelöscht — Strg+Z holt sie zurück': 'Shape deleted — Ctrl+Z brings it back',
  'Auf der Karte steht noch niemand': 'Nobody is on the map yet',
  'Wirklich alle {n} Teams von der ganzen Karte nehmen? Die Formen bleiben.':
    'Really remove all {n} teams from the whole map? The shapes stay.',
  'Form geöffnet — ziehen verschiebt sie, die Punkte ändern sie. Der Papierkorb an der Karte löscht sie, Strg+Z holt sie zurück.':
    'Shape open — drag to move it, the points reshape it. The bin on the map deletes it, Ctrl+Z brings it back.',

  'Kein Spieler gefunden': 'No players found',

  // Statusmeldungen - erscheinen erst nach einer Aktion
  'Alle Spieler entfernt, Formen bleiben': 'All players removed, the shapes stay',
  'Beim Ablegen kam kein Team an': 'No team arrived on drop',
  'Bild gespeichert': 'Image saved',
  'Bild wird hochgeladen…': 'Uploading the image…',
  'Umschalten fehlgeschlagen': 'Could not switch',
  'Archiv nicht lesbar': 'Archive cannot be read',
  'fehlgeschlagen': 'failed',
  'Bild konnte nicht gelesen werden.': 'The image could not be read.',
  ['Bitte den Text unten markieren und mit Strg+C kopieren.']:
    'Please select the text below and copy it with Ctrl+C.',
  'Erst einen Spieler wählen.': 'Pick a player first.',
  'Farben aus dem Trikot übernommen.': 'Colours taken from the jersey.',
  'Im Bild waren keine kräftigen Farben zu finden.': 'No strong colours were found in the image.',
  ['Kopiert. In OBS: Quelle hinzufügen → Browser → URL einfügen.']:
    'Copied. In OBS: add a source → Browser → paste the URL.',
  ['Der Browser gibt die Zwischenablage nicht frei — bitte das Bild speichern.']:
    'The browser will not release the clipboard — please save the image instead.',
  'Vorschlag nicht abrufbar.': 'The suggestion could not be fetched.',
  'Dort ist keine Form — zieh das Team auf einen Spot': 'There is no shape there — drag the team onto a spot',
  'Erst Spieltage anhaken': 'Tick some sessions first',
  'Erst einen Cup wählen': 'Pick a cup first',
  'Form entfernt — noch nicht gespeichert': 'Shape removed — not saved yet',
  'Gelöscht': 'Deleted',
  'Löschen fehlgeschlagen': 'Could not delete',
  'Neue Form — noch nicht gespeichert': 'New shape — not saved yet',
  'Nichts zu speichern': 'Nothing to save',
  'Speichern fehlgeschlagen': 'Could not save',
  'Umbenennen fehlgeschlagen': 'Could not rename',
  'Nicht angemeldet': 'Not signed in',
  'Zu diesem Cup liegen keine Daten mehr vor.': 'There is no data left for this cup.',

  // Ueberschriften und Kartentitel
  'Reihenfolge': 'Order',
  'Spots': 'spots',
  'verteilt': 'placed',
  'Turnier-Replays': 'Tournament replays',

  // Was der Durchgang im Browser noch deutsch vorfand
  ['Nur laufende und vergangene Cups, denn zu einem kommenden gibt es noch kein Teilnehmerfeld.']:
    'Only running and past cups — an upcoming one has no field yet.',
  'Weiter bis Platz': 'Advancing down to place',
  'lädt…': 'loading…',
  'Feld laden': 'Load field',
  'Formen': 'Shapes',
  'Karte': 'Map',
  'Feld': 'Field',
  'gesetzt': 'placed',
  'Herauszoomen': 'Zoom out',
  'Bild': 'Image',
  'Titel': 'Title',
  'Ansicht zurücksetzen — wieder mittig, ohne Zoom': 'Reset the view — centred again, no zoom',
  ['Wer wo landet. Ortsnamen und Breitbild lassen sich rechts umschalten.']:
    'Who lands where. Place names and the wide view can be toggled on the right.',
  'Noch keine Teams geladen.': 'No teams loaded yet.',
  'Noch keine Teams eingetragen.': 'No teams placed yet.',
  'Hineinzoomen': 'Zoom in',
  'Punkte': 'Points',
  'Spiele': 'Games',
  'Siege': 'Wins',
  'Schaden erhalten': 'Damage taken',
  'Überlebenszeit': 'Time alive',
  'Ø Punkte': 'Avg. points',
  'Ø Elims': 'Avg. elims',
  'Ø Überlebenszeit': 'Avg. time alive',
  'Bester Platz': 'Best place',
  'lädt …': 'loading …',
  'nicht ladbar': 'cannot be loaded',
  'Wie weit suchen — bis Platz': 'How far to search — down to place',
  'Kein Schlüssel hinterlegt': 'No key stored',
  'Beitrag erstellen': 'Create a post',
  ['Cup wählen, Vorlage wählen — Text und Grafik entstehen aus den Turnierdaten von Epic.']:
    'Pick a cup, pick a template — text and graphic are built from Epic\'s tournament data.',
  'Daten laden': 'Load data',
  ['FNCS, Cash Cups und Finals — Endstand und Qualifikation']:
    'FNCS, Cash Cups and finals — final standings and qualification',

  // Hinweiszeilen in Prognosen, Karten und Beitraegen
  'Dieser Cup hat noch keinen gelaufenen Spieltag.': 'This cup has not had a session yet.',
  ['Zu diesem Kartenbild sind noch keine Formen gezeichnet.']:
    'No shapes have been drawn on this map image yet.',
  'Spieltage anhaken und auf „Feld laden“ klicken.': 'Tick the sessions and click “Load field”.',
  'Übrige Plätze': 'Remaining places',
  'Noch kein Feld geladen.': 'No field loaded yet.',
  'Gruppe oder Karte': 'Group or map',
  'frei': 'free text',
  ['Cup wählen, Spieltage anhaken, Feld laden — dann die Reihenfolge setzen.']:
    'Pick a cup, tick the sessions, load the field — then set the order.',
  'Gespeichert und öffentlich sichtbar': 'Saved and publicly visible',
  'Eventseite öffnen': 'Open the event page',
  'Gespeichert — aber noch nicht öffentlich': 'Saved — but not public yet',
  'Plätze im Beitrag': 'Places in the post',
  'Kurzbefehl — Enter drückt ab': 'Shortcut — Enter fires it',
  'Plätze wie': 'Places such as',
  'und jeder Name': 'and any name',

  // Hinweistexte der Werkzeugleisten
  'Alles, was das Kurzbefehl-Feld versteht': 'Everything the shortcut field understands',
  'Beitrag schreiben oder links einen Baustein wählen…': 'Write a post, or pick a building block on the left…',
  ['Die Formen zusätzlich für jede künftige Karte übernehmen']:
    'Also keep these shapes for every future map',
  'Die eingetragenen Teams ein- und ausblenden': 'Show or hide the teams that have been placed',
  ['Diese Karte aus der Prognose nehmen — das Kartenbild bleibt erhalten']:
    'Remove this map from the prediction — the map image is kept',
  'Diese Prognose endgültig entfernen': 'Delete this prediction for good',
  'Dieses Turnier meldet den Wert nicht': 'This tournament does not report that value',
  ['Eine weitere Karte für denselben Spieltag — gleiche Reihenfolge']:
    'Another map for the same session — same order',
  'Eine weitere Prognose zu diesem Cup anlegen': 'Add another prediction for this cup',
  'Flaggen dieses Teams von Hand setzen': 'Set this team\'s flags by hand',
  'Formen verschieben und ihre Ecken versetzen': 'Move shapes and drag their corners',
  ['Formen, Karte und Zuordnung in dieser Prognose festhalten']:
    'Save shapes, map and assignment in this prediction',
  ['Freie Form: Ecken klicken, am ersten Punkt schließen']:
    'Free shape: click the corners, close at the first point',
  'Ganze Karte': 'Whole map',
  'Mehr anzeigen': 'Show more',
  'Ausserhalb der Top 10.000': 'Outside the top 10,000',
  'Nur dieses Team': 'Team members only',
  'ist zurück im Spiel': 'is back in the game',
  'Gefarmte Mats': 'Materials Farmed',
  'Gebaute Teile': 'Builds Placed',
  'Edits': 'Builds Edited',
  'Zeit beim Editieren': 'Time spent Editing',
  'Im selben Spiel (diese Runde)': 'Same match (this round)',
  'Laufende Matches zeigt Epic nur Freunden - dieser Spieler ist noch nicht mit dem CompHub-Epic-Konto befreundet. Fertige Spiele stehen unten, sobald sie vorbei sind.': 'Epic only shows running matches to friends - this player is not friends with the CompHub Epic account yet. Finished games appear below once they are over.',
  'Epic lässt für dein Konto gerade keine weitere Anmeldung zu. Versuche es in einer halben Stunde noch einmal.': 'Epic is not allowing another sign-in for your account right now. Please try again in half an hour.',
  'Epic lässt gerade keine weitere Anmeldung zu. In ein paar Minuten geht es wieder.': 'Epic is not accepting another sign-in right now. It will work again in a few minutes.',
  'Zeigt die laufende Summe über die Matches statt des Werts je Match': 'Shows the running total across matches instead of each match on its own',
  'aus früheren Seasons': 'from earlier seasons',
  'Epics Rangliste war beim letzten Abruf nur teilweise erreichbar.': "Epic's ranking page was only partly reachable during the last update.",
  'Hier stehen die Plätze': 'This list shows ranks',
  'Plätze fehlen': 'ranks are missing',
  'Der nächste vollständige Abruf ersetzt die Liste von selbst.': 'The next complete update replaces the list automatically.',
  'Inaktiv': 'Inactive',
  'Keine Antwort': 'No response',
  'Dieser Server ist gerade inaktiv.': 'This server is currently inactive.',
  'nobleprac.com antwortet gerade nicht.': 'nobleprac.com is not responding right now.',
  'Kein Spieler dieser Session hat ein Land hinterlegt.': 'No player in this session has set a country.',
  'Noble und Poyo sind echt, von nobleprac.com und scrims.poyocup.com, seit dem 21.9. gesammelt und stündlich ergänzt. Die Kacheln mit „Beispiel“ zeigen, wie ein Server aussieht, sobald er verbunden ist. Deren Zahlen sind nicht echt.': 'Noble and Poyo are real, from nobleprac.com and scrims.poyocup.com, collected since 21 September and updated every hour. Tiles marked "Example" show how a server looks once it is connected. Their numbers are not real.',
  'Daten von': 'Data from',
  'Lobbys': 'Lobbies',
  'Format': 'Format',
  'Plattformen': 'Platforms',
  'Nur Mobile (Touch-Steuerung)': 'Mobile only (touch controls)',
  'Regeln zeigen': 'Show rules',
  'Regeln ausblenden': 'Hide rules',
  'Diese Session hat noch nicht begonnen. Das Leaderboard steht hier, sobald die erste Runde gespielt ist.': 'This session has not started yet. The leaderboard appears here once the first round is played.',
  'Die Session läuft, es gibt aber noch keine Einträge. Sie erscheinen nach der ersten gewerteten Runde.': 'The session is running but has no entries yet. They appear after the first scored round.',
  'Nicht verbunden': 'Not connected',
  'Server beitreten': 'Join server',
  'Keine Sessions seit': 'No sessions since',
  'Punkte der Spieler': 'Player points',
  'Spieler-Details': 'Player details',
  'Privat': 'Private',
  'Dieser Server zeigt seine Sessions nicht öffentlich.': 'This server does not show its sessions publicly.',
  'Die Herkunft der Spieler nennt die Quelle nicht.': "The source does not list the players' countries.",
  'Das nennt die Quelle zu dieser Session nicht.': 'The source does not list this for the session.',
  'Die Quelle gibt dieses Leaderboard gerade nicht heraus, auch dort lässt es sich nicht öffnen. Jüngere Sessions stehen meist vollständig da.': 'The source is not providing this leaderboard right now, it cannot be opened there either. More recent sessions are usually complete.',
  'Zu dieser Session hat die Quelle keine Einträge. Gespielt wurde offenbar nicht.': 'The source has no entries for this session. It apparently was not played.',
  'betreut': 'manages',
  'nicht mit Discord verknüpft': 'not linked to Discord',
  'abgelaufen am': 'expired on',
  'wird gelöscht': 'will be deleted',
  'gültig bis': 'valid until',
  'danach gelöscht': 'deleted afterwards',
  'Erst mit Discord verknüpfen': 'Link to Discord first',
  'Chat öffnen': 'Open chat',
  'Frist setzen': 'Set end date',
  'Discord verknüpfen': 'Link Discord',
  'Gültig bis': 'Valid until',
  'Frist setzen und per DM mitteilen': 'Set end date and tell them by DM',
  'Ohne Ende': 'No end date',
  ['Der Bot schickt der Person das Datum. Ist es erreicht, wird der Zugang gelöscht, samt Rollen und Kanal.']: 'The bot sends the person the date. When it is reached, the access is deleted, with its roles and channel.',
  'Discord-Name suchen': 'Search Discord name',
  'Niemand auf dem Server gefunden.': 'Nobody found on the server.',
  'Grund (geht als DM vom CompHub-Bot an die Person)': 'Reason (sent to the person as a DM from the CompHub bot)',
  ['Zugang wirklich löschen? Anmeldung, Rollen und Kanal sind danach weg.']: 'Really delete this access? Sign-in, roles and channel will be gone.',
  'Zugang löschen und Grund senden': 'Delete access and send the reason',
  'Nicht ladbar.': 'Could not be loaded.',
  'Abgelaufen und gelöscht': 'Expired and deleted',
  'VIP-Zugänge': 'VIP access',
  ['Jeder Zugang mit Frist, Chat und Löschen. Was die Person erreicht, schickt der CompHub-Bot.']: 'Every access with end date, chat and delete. Whatever reaches the person is sent by the CompHub bot.',
  'Zugang oder Discord-Name suchen': 'Search access or Discord name',
  'Frist, Chat und Löschen je VIP': 'End date, chat and delete for every VIP',
  'Die Karte wird im Karten-Werkzeug verteilt.': 'Teams are placed on this map in the map tool.',
  ['Diese Seite zeigt einen älteren Stand der Karte. Damit er nichts überschreibt, wird nicht gespeichert. Bitte neu laden und dann weiterarbeiten.']:
    'This page shows an older version of the map. To keep it from overwriting anything, nothing is saved. Please reload, then carry on.',
  ['Die Ablage antwortet gerade nicht. Du siehst die letzte Sicherung, und die kann älter sein. Deine Karte ist nicht verloren. Gespeichert wird erst wieder, wenn die Ablage antwortet.']:
    "Storage isn't answering right now. This is the last backup and may be older – your map is not lost. Saving resumes as soon as storage answers again.",
  ['Die Ablage antwortet gerade nicht. Du siehst die letzte Sicherung, und die kann älter sein. Die Karte ist nicht verloren und steht gleich wieder aktuell da.']:
    "Storage isn't answering right now. This is the last backup and may be older – the map is not lost and will be up to date again shortly.",
  'Ohne Region': 'No region',
  'Noch keiner Form zugeordnet': 'Not placed on the map yet',
  ['Mausrad zoomt, ziehen verschiebt, Doppelklick fährt eine Form an. Nur zum Ansehen — verteilt wird im Karten-Werkzeug.']:
    'Scroll to zoom, drag to pan, double-click a spot to fly to it. View only — teams are placed in the map tool.',
  'Gruppe oder Karte (frei)': 'Group or map (free text)',
  'Klick entfernt das Team von dieser Form': 'Click removes the team from this shape',
  'Name der Karte': 'Map name',
  'Namen der Karte ändern': 'Rename the map',
  'Nur die besten N übernehmen': 'Take only the top N',
  'Ortsnamen auf der Karte ein- und ausblenden': 'Show or hide the place names on the map',
  'Rechteck aufziehen': 'Drag a rectangle',
  ['Region — nur nötig, wenn das Land nicht eindeutig ist (etwa NAC/NAW)']:
    'Region — only needed when the country is ambiguous (NAC/NAW, say)',
  'Solo-Cup — jeder Eintrag ist ein Spieler': 'Solo cup — every entry is one player',
  'Spieler, Land oder Region suchen…': 'Search by player, country or region…',
  'Titel und Gruppe ändern': 'Change title and group',
  'Werte je Team, direkt von Epic': 'Per-team values, straight from Epic',
  ['Wie der Spieler wirklich heisst - gilt dann ueberall']:
    'The player\'s real name — used everywhere from then on',
  'Zurück in die Liste': 'Back to the list',
  'Doppelklick zum Umbenennen': 'Double-click to rename',
  ['Wie viele Teams geladen werden. Für eine Finalkarte zählt nur, wer weitergekommen ist.']:
    'How many teams are loaded. For a finals map only those who advanced count.',

  // Overlay-Einstellungen
  'Zweitfarbe': 'Secondary colour',
  'Hintergrund': 'Background',
  'Verlauf nach': 'Gradient to',
  'Nebentext': 'Muted text',
  'Form': 'Shape',
  'Rundung': 'Corner radius',
  'Schräge': 'Slant',
  'Innenabstand': 'Padding',
  'Größe': 'Size',
  'Animationen': 'Animations',
  'Org-Logos zeigen': 'Show org logos',
  'Abgerundet': 'Rounded',
  'Schräg rechts — die Zacke': 'Slanted right — the notch',
  'Schräg links': 'Slanted left',
  'Parallelogramm': 'Parallelogram',
  'Pfeil nach rechts': 'Arrow to the right',
  'Etikett — Spitze links': 'Tag — point on the left',
  'Ecke gekappt': 'Corner cut',
  'Zwei Ecken gekappt': 'Two corners cut',
  'Fortschrittsbalken zeigen': 'Show progress bar',
  'Nicht mit Epic Games verbunden.': 'Not affiliated with Epic Games.',

  // Nachtrag: was auf Englisch deutsch blieb
  'Ausblenden': 'Hide',
  'Fehler': 'Error',
  'Ja, ausblenden': 'Yes, hide',
  'Spieler zuordnen': 'Assign players',
  'Wirklich aus allen Listen nehmen?': 'Really remove from every list?',
  'Zeitpunkt': 'Time',
  'Turnierstatistik': 'Tournament stats',
  'schließen': 'close',

  // Konto und Anmeldung
  'Anmelden': 'Sign in',
  'Registrieren': 'Register',
  'Konto anlegen': 'Create account',
  'E-Mail-Adresse': 'Email address',
  'Passwort': 'Password',
  'Passwort — mindestens acht Zeichen': 'Password — at least eight characters',
  'einen Moment …': 'one moment …',
  'Registrieren mit': 'Register with',
  'Anmelden mit': 'Sign in with',
  'nicht eingerichtet': 'not configured',
  'In .env.local fehlen die Zugangsdaten': 'Credentials are missing in .env.local',
  'zur Startseite': 'to the home page',
  ['Ohne Konto ist alles zu sehen. Angemeldet bleiben deine Streamwände, Ordner und Tierlists erhalten.']:
    'Everything is visible without an account. Signed in, your stream '
    + 'walls, folders and tier lists are kept.',
  'Mein Konto': 'My account',
  'abmelden': 'sign out',
  'Konto': 'Account',
  'nicht bestätigt': 'not confirmed',
  'Meine Socials': 'My socials',
  'Mein Epic-Konto': 'My Epic account',
  '32 Zeichen aus 0-9 und a-f': '32 characters from 0-9 and a-f',
  ['Trägst du deine Epic-Konto-Id ein, stehen hier deine eigenen Werte aus dem Turnierarchiv — dieselben wie in jedem Spielerprofil. Über die Statistikseite findest du sie, indem du dich dort suchst.']:
    'Enter your Epic account ID and your own figures from the tournament '
    + 'archive appear here — the same ones as in any player profile. Find it '
    + 'by searching for yourself on the statistics page.',
  'Statistiken, Turniere und Streams an einem Ort.': 'Stats, tournaments and streams in one place.',
  ['Zehn Saisons, sieben Regionen — vom Chapter-5-Archiv bis zum Spieltag von gestern.']:
    'Ten seasons, seven regions — from the Chapter 5 archive to yesterday’s '
    + 'matches.',
  'Mit Umschalt anklicken, um mehrere zu verbinden': 'Shift-click to combine several',
  'verbunden': 'combined',

  // Startseite
  'Jedes Turnier. Jeder Spieltag. Jeder Spieler.': 'Every tournament. Every match day. Every player.',
  ['Von Chapter 5 bis heute — Statistiken, Ranglisten und Streams an einem Ort.']:
    'From Chapter 5 to today — stats, rankings and streams in one place.',
  'Statistiken ansehen': 'View stats',
  'Streams öffnen': 'Open streams',
  'Spieltage im Archiv': 'Match days archived',
  'Saisons erfasst': 'Seasons covered',
  'Matches ausgewertet': 'Matches processed',
  ['Live aus dem eigenen Archiv — keine geschätzten Zahlen.']:
    'Live from our own archive — no estimated figures.',
  'Was hier drin steckt': 'What is in here',
  'Sechs Bereiche, eine Datengrundlage.': 'Six areas, one set of data.',
  'öffnen': 'open',
  ['Jeder Spieler, jeder Spieltag, jede Kennzahl — Schaden, Material, Bauteile, Trefferquote. Mit Verlauf über alle Chapter.']:
    'Every player, every match day, every metric — damage, materials, '
    + 'builds, accuracy. With a history across all chapters.',
  ['Der komplette Kalender aller Regionen: was läuft, was kommt, was vorbei ist — mit Endstand und Qualifikation.']:
    'The full calendar for every region: what is live, what is next, what '
    + 'is over — with standings and qualification.',
  ['Epics weltweite Power Rankings, täglich erneuert, mit dem Unterschied zur Vorwoche.']:
    'Epic’s global Power Rankings, refreshed daily, with the change from '
    + 'last week.',
  ['Eigene Tierlists bauen und teilen — Spieler ziehen, Stufen benennen, als Bild speichern.']:
    'Build and share your own tier lists — drag players, name the tiers, '
    + 'save as an image.',
  ['Mehrere Twitch-Streams nebeneinander, in eigenen Ordnern, mit Live-Anzeige und gemeinsamem Chat.']:
    'Several Twitch streams side by side, in your own folders, with live '
    + 'status and a shared chat.',
  ['Einblendungen für den eigenen Stream — aus denselben Turnierdaten gespeist, ohne Abtippen.']:
    'Overlays for your own stream — fed from the same tournament data, with '
    + 'no retyping.',
  'Woher die Zahlen kommen': 'Where the numbers come from',
  ['Turnierkalender, Bestenlisten, Platzierungen und Mitspieler — direkt aus der offiziellen Schnittstelle.']:
    'Tournament calendar, leaderboards, placements and teammates — straight '
    + 'from the official API.',
  ['Die Einzelwerte je Spieler: Schaden, Material, Bauteile, Treffer. Ohne sie gäbe es diese Tiefe nicht.']:
    'The per-player values: damage, materials, builds, hits. Without them '
    + 'this depth would not exist.',
  ['Eliminierungen, Knocks und Waffe je Match — selbst ausgewertet, aus Epics eigenen Server-Replays.']:
    'Eliminations, knocks and weapon per match — processed by us, from '
    + 'Epic’s own server replays.',
  ['Fehlt eine Zahl bei der Quelle, bleibt sie hier leer — statt geschätzt zu werden.']:
    'If a figure is missing at the source it stays empty here — rather than '
    + 'being estimated.',
  'Mit Konto mehr': 'More with an account',
  ['Ohne Anmeldung ist alles zu sehen. Angemeldet bleiben deine Streamwände, Ordner und Tierlists erhalten — auf jedem Gerät.']:
    'Everything is visible without signing in. Signed in, your stream '
    + 'walls, folders and tier lists are kept — on every device.',
  'Loslegen': 'Get started',
  'Mit Twitch anmelden': 'Sign in with Twitch',

  // Player Center, zweite Runde
  'mit Foto': 'with photo',
  'ohne Foto': 'no photo',
  'selbst eingetragen': 'set by me',

  // Bildvorrat
  'Bildvorrat': 'Image library',
  'Logos und Grafiken ablegen': 'Store logos and graphics',
  'png, jpg, webp, gif, svg — bis 20 MB je Datei':
    'png, jpg, webp, gif, svg — up to 20 MB per file',
  'Dateien hierher ziehen oder klicken': 'Drop files here or click',
  'wird hochgeladen …': 'uploading …',
  'Ziel': 'Target',
  'Erst einen Ordner wählen oder benennen.': 'Pick or name a folder first.',
  'Dieser Ordner ist leer.': 'This folder is empty.',
  'Links einen Ordner wählen.': 'Pick a folder on the left.',
  ['Noch kein Ordner. Unten einen Namen eintragen und Dateien hineinziehen.']:
    'No folder yet. Type a name below and drop files in.',
  'neuer Ordner, z. B. EWC 2026': 'new folder, e.g. EWC 2026',
  'neuer Ordner, z. B. Peterbot': 'new folder, e.g. Peterbot',
  'abgelegt': 'stored',
  'endgültig löschen?': 'delete for good?',

  // Overlay-Banner
  'oder die Besten dieses Spieltags zeigen': 'or show the top of this match day',
  'Namen eintippen und suchen.': 'Type a name and search.',
  ['Spieler suchen — auch Platz 12 000']:
    'Search a player — rank 12,000 too',
  'gespielt': 'played',
  ['Nicht dabei — dieser Spieler steht in diesem Spieltag nicht in der Liste.']:
    'Not there — this player does not appear in this match day.',
  'Meine Vorlagen': 'My presets',
  ['Gespeichert werden Duo und Aussehen — nicht der Cup. Die Adresse zeigt immer auf den aktuellen Spieltag deiner Region.']:
    'What gets saved is the duo and the look — not the cup. The address '
    + 'always points at the current match day of your region.',
  'Name der Vorlage': 'Preset name',
  'Adresse': 'Address',
  'laden': 'load',
  'Vorlage löschen': 'Delete preset',
  'Noch nichts gespeichert.': 'Nothing saved yet.',
  ['Ein Banner für deinen Stream — Cup wählen, Duo wählen, fertig.']:
    'A banner for your stream — pick a cup, pick a duo, done.',
  'Cup und Spieltag': 'Cup and match day',
  'Cup suchen — auch vergangene': 'Search a cup — past ones too',
  'Epic-Anmeldung': 'Epic sign-in',
  'Kein Spieltag gefunden.': 'No match day found.',
  'weniger zeigen': 'show fewer',
  'weitere zeigen': 'more',
  'Duo': 'Duo',
  ['Spieler dieses Spieltags laden']:
    'Load the players of this match day',
  'Niemand gefunden.': 'Nobody found.',
  'Wie deckend die Mitte ist': 'How solid the middle is',
  'Höhe': 'Height',
  ['Adresse kopiert — in OBS als Browser-Quelle einfügen.']:
    'Address copied — add it in OBS as a browser source.',
  ['Bitte den Text markieren und mit Strg+C kopieren.']:
    'Please select the text and copy it with Ctrl+C.',
  'Bestenliste als zweites Overlay': 'Leaderboard as a second overlay',
  ['Die ganze Tabelle des Spieltags — als eigene Browser-Quelle, die du in OBS ein- und ausblendest.']:
    'The full table of the match day — as its own browser source that you '
    + 'show and hide in OBS.',
  'Nacht': 'Night',
  'Kohle': 'Charcoal',
  'Eis': 'Ice',
  'Glut': 'Ember',
  'Rein': 'Clean',

  // Mein Turnierweg
  'Spieler nachschlagen': 'Look up a player',
  'zuletzt': 'recent',
  ['Tipp einen Spielernamen und wähle ihn aus der Liste — danach stehen seine Werte aus dem Turnierarchiv da. Wen du einmal gewählt hast, findest du unter dem Feld wieder.']:
    'Type a player name and pick it from the list — then their values from '
    + 'the tournament archive show up. Whoever you picked once, you find '
    + 'again below the field.',
  'Platzierung': 'Placement',
  'Mein Turnierweg': 'My tournament run',
  ['Dein eigenes Abschneiden, Runde für Runde — aus Epics Bestenliste.']:
    "How you did, round by round — straight from Epic's leaderboard.",
  ['Sobald der Betreiber dir dein Epic-Konto zugewiesen hat, steht hier dein eigener Turnierweg.']:
    'Once the operator has assigned your Epic account, your own tournament '
    + 'run shows up here.',
  '— Turnier wählen —': '— pick a tournament —',
  ['Wähle ein Turnier — danach steht hier jede Runde, in der du angetreten bist.']:
    'Pick a tournament — then every round you played shows up here.',
  'nicht dabei': 'did not play',
  'Ergebnis': 'Result',
  'Kampf': 'Combat',
  'Material und Wege': 'Materials',
  'Beste Platzierung': 'Best place',
  'Punkte je Spiel': 'Points / match',
  'Platz im Schnitt': 'Avg. placement',
  'Eliminierungen je Spiel': 'Elims / match',
  'Schaden ausgeteilt': 'Damage dealt',
  'Zeit am Leben je Spiel': 'Alive / match',
  'Geheilt': 'Health healed',
  'Schild aufgebaut': 'Shield gained',
  'Material gefarmt': 'Materials farmed',
  'Material verbaut': 'Materials used',
  'Truhen geöffnet': 'Chests opened',
  'Spiel für Spiel': 'Match by match',
  'Spiel': 'Match',
  ['Zu diesem Cup führt Epic nur Platz, Punkte und Spiele — Schaden, Material und Heilung bleiben dort leer.']:
    'For this cup Epic only reports rank, points and matches — damage, '
    + 'materials and healing stay empty there.',
  ['Epic bucht je Duo, nicht je Person — diese Zahlen gelten für euch beide zusammen.']:
    'Epic records per duo, not per person — these numbers cover both of you '
    + 'together.',
  ['In diesem Turnier steht dein Konto in keiner Runde.']:
    'Your account does not appear in any round of this tournament.',

  // Turnierkarte: das eigene Duo
  'zum Event': 'to the event',
  'zu': 'to',
  'Breitbild': 'Wide view',
  'Breitbild verlassen': 'Leave wide view',
  'Dein Team': 'Your Team',
  'Von der Karte nehmen': 'Take off the map',
  'Kein Team gefunden für': 'No team found for',
  'Auf der Karte zeigen': 'Show on the map',
  'Nicht gespeichert': 'Not saved',
  'Dein Platz ist gespeichert': 'Your spot is saved',
  'Du stehst nicht mehr auf der Karte': 'You are no longer on the map',
  'Die Karte ist gesperrt — zum Verteilen erst das Schloss öffnen.':
    'The map is locked — open the lock before placing anyone.',
  'Nur Ansicht — zum Verteilen oben auf „Diese Karte bearbeiten“ klicken.':
    'View only — click “Edit this map” above to place teams.',
  'Suche leeren': 'Clear search',
  'automatisch': 'automatic',

  // Anmeldedienste
  'Anmeldedienste': 'Sign-in services',
  'Twitch, Discord und Google einrichten': 'Set up Twitch, Discord and Google',
  'Client-Id und Secret einfügen — ohne Datei und ohne Neustart.':
    'Paste client ID and secret — no file, no restart.',
  'eingetragen': 'entered here',
  'aus .env.local': 'from .env.local',
  'Eintrag löschen': 'remove entry',
  'Holen bei': 'Get it at',
  'dort als Rückruf eintragen:': 'register this callback there:',
  'Nichts zu zeigen.': 'Nothing to show.',

  // Player Center
  'Player Center': 'Player Center',
  'Flaggen und @-Konten pflegen': 'Maintain flags and @ handles',
  ['Flagge und @-Konto hängen an der Konto-ID, nicht am Namen — ein '
    + 'Namenswechsel ändert nichts.']:
    'Flag and @ handle are tied to the account ID, not the name — a name '
    + 'change makes no difference.',
  'Name, alter Name oder Konto-ID': 'Name, old name or account ID',
  'Flagge': 'Flag',
  '@-Konto': '@ handle',
  'ohne @': 'without @',
  'bearbeiten': 'edit',
  'abbrechen': 'cancel',
  'weitere anzeigen': 'show more',
  'von Hand gepflegt': 'maintained by hand',
  'Dieser Bereich ist dem Adminkonto vorbehalten.':
    'This area is reserved for the admin account.',

  // Zuordnungsliste im Beitrags-Panel
  'Spieler suchen — auch alte Namen und @-Konten':
    'Search players — old names and @ handles too',
  'zurücksetzen': 'reset',
  'ohne Profil': 'no profile',
  'ohne Flagge': 'no flag',
  'ohne @-Konto': 'no @ handle',
  'gepflegt': 'maintained',
  'Niemand passt dazu.': 'Nobody matches.',

  // Fotomosaik im Beitrags-Panel
  'Spielerbild': 'Player image',
  'Bild kopieren': 'Copy image',
  'kopiert': 'copied',
  'speichern': 'save',
  'Bild wird gebaut …': 'Building image …',
  'Zu diesen Spielern liegen keine Fotos vor.':
    'No photos available for these players.',

  // Replay-Verwaltung
  'Replay-Verwaltung': 'Replay management',
  'Replays': 'Replays',
  'Turnier-Replays nachsehen': 'Inspect tournament replays',
  'Zurück zum Dashboard': 'Back to the dashboard',
  'Einzelnes Match prüfen': 'Check a single match',
  'Match-ID (32 Zeichen)': 'Match ID (32 characters)',
  'Replay auswerten': 'Process replay',
  'Wird geprüft …': 'Checking …',
  'Eingesammelte Turniere': 'Collected tournaments',
  'Spieler gefunden': 'Players found',
  'Knocks': 'Knocks',
  'Ausgeschaltet': 'Eliminated',
  'Match-ID': 'Match ID',
  'Zustand': 'Status',
  'Ereignisse': 'Events',
  'Auswerter': 'Parser',
  ['Epic hält ein Replay 31 Tage vor. Was in dieser Zeit nicht geholt wird, '
    + 'ist danach für immer fort — deshalb sammelt das Werkzeug planmäßig von '
    + 'selbst und nicht auf Knopfdruck.']:
    'Epic keeps a replay for 31 days. Whatever is not fetched within that '
    + 'window is gone for good — which is why the tool collects on a schedule '
    + 'by itself rather than on a button press.',
  ['Noch nichts eingesammelt. Der planmäßige Lauf holt die Turniere der '
    + 'letzten 31 Tage.']:
    'Nothing collected yet. The scheduled run fetches the tournaments of the '
    + 'last 31 days.',
  ['Epic hält Replays 31 Tage vor. Zu diesem Match gibt es keines (mehr) — '
    + 'das ist kein Fehler.']:
    'Epic keeps replays for 31 days. There is no replay for this match — that '
    + 'is not an error.',
  'nur Platzierung': 'placement only',
  ['Zu diesem Spieltag hat die Statistikquelle noch nichts veröffentlicht. '
    + 'Platz, Matches und Mitspieler stammen aus Epics Bestenliste — '
    + 'Einzelwerte gibt Epic nicht heraus.']:
    'The stats source has not published this match day yet. Placement, matches '
    + 'and teammates come from Epic’s leaderboard — Epic does not provide '
    + 'per-player values.',
  ['In der Heimatregion ist dieser Spieler hier nicht angetreten — seine '
    + 'Spieltage in anderen Regionen stehen unter „Turniere“.']:
    'This player did not compete in their home region here — their match days '
    + 'in other regions are listed under "Tournaments".',
  'Regionaler Rang': 'Regional ranking',
  'Globaler Rang': 'Global ranking',
  'Vergleich über alle erfassten Spieltage':
    'Compared across all recorded match days',
  'Letzte 5': 'Last 5',
  'Letzte 10': 'Last 10',
  'Letzte 20': 'Last 20',
  'Division': 'Division',
  'Performance': 'Performance',
  'FNCS Finals': 'FNCS Grands',
  'FNCS Major': 'FNCS Majors',
  'Reload': 'Reload',
  'Kacheln': 'Tiles',
  'Liste': 'List',
  'Noch niemand gewählt': 'Nobody selected yet',
  'Zwei Spieler wählen, um sie zu vergleichen.':
    'Pick two players to compare them.',
  'Keine Spieltage dieser Art.': 'No match days of this type.',
  'Meiste Eliminierungen': 'Most eliminations',
  'Meister Schaden': 'Most damage dealt',
  'Meiste Treffer': 'Most hits to players',
  'Meiste Kopftreffer': 'Most headshots',
  'Meiste Bauteile': 'Most builds placed',
  'Beste Schadensquote': 'Best damage ratio',
  'Letzte Turniere': 'Latest tournaments',
  'Bestenlisten der Saison': 'Season stats leaders',
  'Bestenlisten dieses Spieltags': 'Leaders of this match day',
  'mit Bild': 'with photo',
  'ohne Bild': 'without photo',
  'Epics weltweite Liste': "Epic's global list",
  'Deutsch': 'German',
  'Englisch': 'English',
  'Sprache': 'Language',

  // --------------------------------------------------- Startseite, Kopf
  'Ordnerliste anzeigen': 'Show folder list',
  'Twitter-Handle bearbeiten': 'Edit Twitter handle',
  'kein Handle': 'no handle',

  // -------------------------------------------------------------- Events
  'Epic ist noch nicht verbunden': 'Epic is not connected yet',
  'global': 'global',
  'Aktuell & kommend': 'Current & upcoming',
  'Standard': 'Standard',
  'Vergangen': 'Past',
  'Was gerade läuft und als Nächstes ansteht':
    'What is running now and what comes next',
  'Reload, Cash Cups, Finals, Opens und Division Cups — auch vergangene':
    'Reload, Cash Cups, Finals, Opens and Division Cups — past ones too',
  'Was schon gelaufen ist, aus dem eigenen Archiv':
    'What has already been played, from our own archive',
  'Jedes Turnier — auch Ranked, Mobile und Skin-Cups':
    'Every tournament — including Ranked, Mobile and skin cups',

  // ---------------------------------------------------------- Ranglisten
  'Globale Bestenliste': 'Global leaderboard',
  'Platz': 'Rank',
  'Veränderung': 'Change',
  'Zeilen': 'Rows',
  'Zu Seite': 'Go to page',
  'Die weltweite Rangliste von Epic — zehntausend Plätze, täglich erneuert.':
    "Epic's global ranking — ten thousand places, refreshed daily.",

  // ----------------------------------- Satzstuecke rund um eine Zahl
  // Diese Stuecke stehen im Quelltext neben einem Ausdruck, etwa
  // `Bestenlisten der Saison {saisonTitel}`. Uebersetzt wird jedes Stueck
  // fuer sich; die Wortstellung geht in beiden Sprachen auf.
  '· alle Regionen': '· all regions',
  'Alle Zahlen aus der Saison': 'All numbers from season',
  '. Oben umschalten vergleicht dieselben beiden in einer anderen Saison.':
    '. Switching above compares the same two in another season.',
  'Rang je Match unter': 'Rank per match among',
  'Spielern mit mindestens zehn Matches, über alle erfassten Spieltage':
    'players with at least ten matches, across all recorded match days',
  'besser als': 'better than',
  'Kein Wert erfasst': 'No value recorded',
  'Prozent des Feldes': 'percent of the field',
  'höchstens': 'at most',
  'mindestens': 'at least',
  'Spieltage, ältester links': 'match days, oldest on the left',
  'Zu wenige Spieltage mit diesem Wert für einen Verlauf.': 'Not enough match days with this stat to draw a trend.',
  'in der Saison': 'in season',
  'nicht angetreten.': 'did not compete.',
  'Zu diesem Spieltag liegen': 'For this match day there are',
  'keine Einzelwerte vor.': 'no individual values.',
  'Meister Schaden erlitten': 'Most damage taken',
  'nach Eliminierungen über alle erfassten Spieltage, ab 20 Matches':
    'by eliminations across all recorded match days, from 20 matches',
  ['Spieltage, an denen niemand mehr Eliminierungen hatte — gezählt '
    + 'über alle']:
    'Match days on which nobody had more eliminations — counted across all',
  ['Treffer im eigenen Archiv. Bei Gleichstand zählt es für alle, '
    + 'die oben stehen.']:
    'entries in our own archive. On a tie it counts for everyone at the top.',
  'gezeigt — weiter unten wird es ohnehin unwichtig.':
    'shown — further down it stops mattering anyway.',
  'Trat an als': 'Competed as',
  'weiteren': 'more',
  'weitere': 'more',

  // -------------------------------------------------------------- Events
  'Alle Cups mit Leaderboard — direkt von Epic.':
    'Every cup with a leaderboard — straight from Epic.',
  'Im Archiv liegen': 'The archive holds',
  'Turniere an': 'tournaments on',
  'Tagen.': 'days.',
  'Spieltage.': 'match days.',
  'Keine Cups in dieser Auswahl.': 'No cups in this selection.',
  'mit Finale': 'with finals',
  'Alle Regionen': 'All regions',
  'Unter „Alle“ stehen auch Ranked-, Mobile- und Skin-Cups.':
    'Under “All” you also find Ranked, Mobile and skin cups.',
  'Einmalig ausführen:': 'Run once:',
  'weitere unter „Alle“': 'more under “All”',
  // Preisgeld-Abschnitt auf der Eventseite.
  'Für diesen Spieltag wieder eine Karte anbieten':
    'Offer a map for this match day again',
  // Beitrag uebernehmen (Admin-Werkzeug).
  'Beitrag übernehmen': 'Import a post',
  'Übernehmen & eigene Bilder': 'Import & own images',
  'Text holen': 'Fetch text',
  'holt …': 'fetching …',
  'Eigenes Bild': 'Own image',
  'Übernommen von': 'Imported from',
  'der Text steht jetzt im Feld unten': 'the text is now in the field below',
  'In neuem Tab öffnen': 'Open in a new tab',
  'Entfernen': 'Remove',
  'je Person': 'per player',
  'eigene Angabe': 'own figures',
  'Wertung': 'Scoring',
  'Sieg': 'Victory Royale',
  'je Elimination': 'Per elimination',
  'Punktesystem': 'Scoring system',
  'gelernt aus fertigen Spieltagen derselben Art': 'learned from finished sessions of the same kind',
  'je gespieltem Match': 'per match played',
  'Sofort weiter ab': 'Qualifies instantly at',
  'Aus Epics Daten, als der Spieltag lief': "From Epic's data while this session was live",
  'Aus Epics Daten derselben Runde in': "From Epic's data for the same round in",
  'Treffer im ganzen Bestand': 'matches across everything',
  'Keine Bestenliste — dieses Turnier wird auf einer LAN gespielt.':
    'No leaderboard — this tournament is played on LAN.',
  'Spielerbilder': 'Player images',
  'als PNG speichern': 'save as PNG',
  'baut …': 'building …',
  'Wähle unten Spieler aus — daraus entsteht hier dasselbe Bild mit deinen Leuten.': 'Pick players below - the same image is built here with your people.',
  'Unterschätzte vorschlagen': 'Suggest underrated',
  'Meiste Elims je Match': 'Most elims per match',
  'nichts gefunden': 'nothing found',
  'etwa': 'about',
  'Preisgeld': 'Prize Pool',
  'je Region': 'per region',
  'beste': 'top',
  'Gegenstände': 'Items',
  '← Alle Events': '← All events',
  'Zurück zur Übersicht': 'Back to the overview',
  'Keine Matchdaten.': 'No match data.',
  'Werte je': 'Values per',
  'Ø Platz': 'Avg. place',
  ', direkt von Epic — nur was dieses Turnier mitschickt':
    ', straight from Epic — only what this tournament sends along',
  'Angeboten wird nur, was als Datei vorliegt —':
    'Only what exists as a file is offered —',
  'Doppelklick setzt die Flaggen': 'Double-click sets the flags',
  ['Flaggen. Leer heißt: Herkunft nicht bekannt, dann steht dort der '
    + 'Globus.']:
    'flags. Empty means the origin is unknown, then the globe is shown.',
  ['Gemeinsames Leaderboard über alle Regionen — dieses Turnier '
    + 'wird nicht regional getrennt gewertet.']:
    'One shared leaderboard across all regions — this tournament is not '
    + 'scored per region.',
  'Kürzel suchen — de, ro, us …':
    'Search codes — de, ro, us …',
  'Öffentlich ausblenden — die Karte bleibt erhalten':
    'Hide publicly — the map is kept',

  // -------------------------------------------------------------- Karten
  'Fortnite-Karte': 'Fortnite map',
  'Fortnite-Karte vom': 'Fortnite map of',
  'Karte gesperrt': 'Map locked',
  'Karten zu diesem Spieltag:': 'Maps for this match day:',
  'Eigene Karten:': 'Own maps:',
  'Name der neuen Karte': 'Name of the new map',
  'Namen und Flaggen bearbeiten': 'Edit names and flags',
  'Name + Name': 'Name + name',
  'Trio bearbeiten': 'Edit trio',
  'Duo bearbeiten': 'Edit duo',
  'Spieler bearbeiten': 'Edit player',
  'Name + Name + Name': 'Name + name + name',
  'Name & Name & Name': 'Name & name & name',
  'Nur die besten': 'Only the best',
  'Aus der Form entfernen': 'Remove from the shape',
  'Form löschen': 'Delete shape',
  'Eigene Farbe für diese Form': 'Own colour for this shape',
  'Farbe': 'Colour',
  'ohne eigene Farbe: schwarz bei einem, rot bei zwei Teams':
    'without an own colour: black for one team, red for two',
  'Doppelklick auf eine Form, um sie zu bearbeiten':
    'Double-click a shape to edit it',
  'Punkte setzen — zum Schließen den ersten Punkt anklicken':
    'Place points — click the first point to close the shape',
  'Team aus der Liste auf die Form ziehen.':
    'Drag a team from the list onto the shape.',
  'Ausgeblendete Karten bleiben hier stehen — nichts geht verloren.':
    'Hidden maps stay here — nothing is lost.',
  'kein Cup passt zur Suche': 'no cup matches the search',
  'suchen — Name, Datum, Art': 'search — name, date, type',
  '× · zurücksetzen': '× · reset',
  '— auswählen —': '— select —',
  '← Zurück': '← Back',

  // ------------------------------------------------------------ Overlays
  'Overlays für OBS': 'Overlays for OBS',
  'Ein Spieler oder Duo': 'One player or duo',
  'Alle Werte eines Teams': 'Every value of one team',
  'Die vordersten Plätze': 'The leading places',
  'Zeigt reihum jeden': 'Shows everyone in turn',
  'Angezeigte Werte': 'Shown values',
  'Liste und Bilder': 'List and photos',
  'Farben, Form, Größe': 'Colours, shape, size',
  'URL für OBS': 'URL for OBS',
  'Spieler aus dem Cup': 'Players from the cup',
  'Optik': 'Appearance',
  '1 · Was soll ins Bild?': '1 · What goes on screen?',
  '2 · Welcher Cup?': '2 · Which cup?',
  '3 · Feineinstellung': '3 · Fine tuning',
  'Vorschau': 'Preview',
  'Banner': 'Banner',
  'Detail-Panel': 'Detail panel',
  'Leaderboard': 'Leaderboard',
  // Leaderboard-Optionen (Spalten an/aus, Seitenleiste, letztes Match).
  'Optionen': 'Options',
  'Spalten': 'Columns',
  'Seitenleiste ausblenden': 'Hide sidebar',
  'Letztes Match': 'Latest match',
  'Rotation': 'Rotation',
  'Formen bleiben je Kartenbild gespeichert, Spieler startest du jedes Mal neu.':
    'Shapes are kept per map image; players start over every time.',
  'erst benennen, dann Datei wählen': 'name it first, then pick the file',
  'Oben einen Cup und Spieltag wählen.':
    'Pick a cup and match day above.',
  ['Live-Daten direkt von Epic. Einstellen, Vorschau prüfen, URL in OBS '
    + 'einfügen.']:
    'Live data straight from Epic. Configure, check the preview, paste the '
    + 'URL into OBS.',
  'Farben vom Spielerbild übernehmen': 'Take colours from the player photo',
  'Name eintippen oder unten aus dem Cup wählen':
    'Type a name or pick one from the cup below',
  ['Nur Spieltage von heute und früher — zu einem Cup, der erst '
    + 'nächste Woche läuft, gibt es noch keine Zahlen.']:
    'Only match days from today and earlier — a cup that runs next week '
    + 'has no numbers yet.',
  ['Ohne Auswahl kommen automatisch alle Spieler dran, für die ein Bild '
    + 'hinterlegt ist.']:
    'With no selection every player who has a photo takes a turn.',
  'Spieler — jeder einzeln': 'Players — each on their own',
  'Team — Partner kommt nicht nochmal einzeln':
    'Team — the partner does not appear again separately',
  'alle Teams': 'all teams',
  'nur mit Bild': 'only with photo',
  'nur ohne Bild': 'only without photo',
  'nur wenn beide ein Bild haben': 'only when both have a photo',
  'nur überblenden': 'cross-fade only',
  'nach oben schieben': 'slide up',
  'zur Seite schieben': 'slide sideways',
  'Mögliche Werte:': 'Possible values:',
  'Einmalig im Projektordner ausführen:': 'Run once in the project folder:',
  ', Org-Logos nach': ', org logos into',
  ['. Der Dateiname muss im Spielernamen vorkommen. Freigestellte PNGs wirken '
    + 'am besten.']:
    '. The file name has to appear in the player name. Cut-out PNGs work best.',
  '— aus —': '— off —',

  // --------------------------------------------------------------- Admin
  // (Was nur unter /admin vorkommt, steht in spracheAdmin.ts.)
  'Beiträge': 'Posts',
  'Dashboard': 'Dashboard',
  'Verstanden': 'Got it',
  'Profil': 'Profile',
  'Schnellzugriff': 'Quick access',
  'Aus der Liste nehmen': 'Remove from the list',
  'Team von Hand': 'Team by hand',
  'Sky & Scroll': 'Sky & Scroll',
  'Dieses Team steht schon in der Liste.': 'That team is already in the list.',
  'aufgenommen': 'added',
  'gerade da': 'here right now',
  'nicht mehr da': 'not here any more',
  'Karte bauen': 'Create a map',
  'Live': 'Live',
  'Wer gerade da ist und wann sich wer angemeldet hat':
    'Who is here right now and when each person signed in',
  'Wer gerade da ist und wer sich wann angemeldet hat.':
    'Who is here right now, and when each person signed in.',
  'Gerade da': 'Here right now',
  'Zuletzt hier': 'Last seen',
  'zuletzt hier': 'last seen',
  'angemeldet': 'signed in',
  'vor': '',
  'Min.': 'min ago',
  'Std.': 'h ago',
  'Tagen': 'days ago',
  'Noch keine Ergebnisse': 'No results yet',
  'Schärfe':
    'Sharpness',
  'Normal':
    'Normal',
  'Doppelt (schärfer)':
    'Double (sharper)',
  'Eigener Text':
    'Custom text',
  'Eine Zeile Text, frei geschrieben, mit Balken oder ohne':
    'One line of text, written freely, with a bar or without',
  'Schriftart':
    'Font',
  'So groß wie im Stream (1920 × 1080). Escape zum Verlassen.':
    'As large as on stream (1920 × 1080). Escape to leave.',
  'Schriftfarbe':
    'Font colour',
  'Cup, Region oder Datum suchen …':
    'search a cup, region or date …',
  'Nichts gefunden für':
    'Nothing found for',
  'gerade':
    'right now',
  'Stand:':
    'As of',
  'Spieltage gezählt':
    'match days counted',
  'je Spieler, aus Replays, Opens und Finals':
    'per player, from replays, opens and finals',
  'Noch nicht in der Liste. Aus dem Verzeichnis vormerken — die Werte kommen, sobald er spielt.':
    'Not in the leaderboard yet. Pre-select from the directory — the values arrive as soon as they play.',
  'vormerken':
    'pre-select',
  'jetzt':
    'now',
  'Sitzungen':
    'sessions',
  'Anderes Event wählen':
    'Pick another event',
  'Custom overlay':
    'Custom overlay',
  'Overlays (Globals 2026)':
    'Overlays (Globals 2026)',
  'VIP-Bereiche':
    'VIP areas',
  'Alle Teams sind gesetzt.':
    'All teams are placed.',
  'Bereits gesetzt':
    'Already placed',
  'Kein Spieler im Feld passt zur Suche.':
    'No player in the field matches your search.',
  'Mitglieder':
    'members',
  'Jeder Platz mit seinem Preisgeld':
    'Every place with its prize money',
  'Prize Pool':
    'Prize Pool',
  'bezahlte Plätze':
    'paid places',
  'je Spielerseite':
    'per player side',
  'pro Team':
    'per team',
  'pro Spieler':
    'per player',
  'Spieler nach Land':
    'Players by country',
  'Teams ohne bekannte Region':
    'teams without a known region',
  'Bestenlisten und Statistiken zu allen Fortnite-Turnieren - direkt von Epic.':
    'Leaderboards and statistics for all Fortnite tournaments - straight from Epic.',
  'Filter':
    'Filters',
  'Ranked Cups ausblenden':
    'Hide Ranked Cups',
  'Suche':
    'Search',
  'Name des Turniers':
    'Event name',
  'Typ':
    'Type',
  'Status':
    'Status',
  'Plattform':
    'Platform',
  'Live & demnächst':
    'Live & upcoming',
  'Demnächst':
    'Upcoming',
  'PC':
    'PC',
  'Konsole':
    'Console',
  'Mobile':
    'Mobile',
  'Katalog':
    'Catalog',
  'Kalender':
    'Calendar',
  'Turniere heute':
    'events today',
  'Turnier heute':
    'event today',
  'Früher': 'Earlier',
  'Später': 'Later',
  'Diese Woche': 'This week',
  'In dieser Woche nichts.': 'Nothing this week.',
  'Heute steht nichts an.': 'Nothing scheduled today.',
  'In diesem Zeitraum steht nichts an.': 'Nothing scheduled in this period.',
  'Nichts Passendes, weder davor noch danach.': 'No matching events before or after it either.',
  'Zuletzt': 'Most recent',
  'Als Nächstes': 'Next up',
  'Zur Woche': 'Go to week of',
  'Auch vergangene zeigen': 'Show past events too',
  'Außerdem heute:': 'Also today:',
  'in anderen Regionen': 'in other regions',
  'Ranked, ausgeblendet': 'ranked, hidden',
  'durch den Status ausgeblendet': 'filtered by status',
  'noch nicht vorbei': 'still to come',
  'schon vorbei': 'already finished',
  'Andere':
    'Other',
  'Cash Cup':
    'Cash Cup',
  'FNCS':
    'FNCS',
  'Performance Cup':
    'Performance Cup',
  'Ranked Cup':
    'Ranked Cup',
  'Skin Cup':
    'Skin Cup',
  'Victory Cup':
    'Victory Cup',
  'Spieler ohne gepflegtes Land':
    'players without a country on file',
  'Automatisch gespeichert':
    'Saved automatically',
  'Speichert sich von selbst':
    'Saves automatically',
  'Deine Prognose ist gerade nicht erreichbar - die Ablage antwortet nicht. Nichts ist verloren; bitte gleich noch einmal laden.':
    'Your prediction is not reachable right now - storage is not responding. Nothing is lost; please reload in a moment.',
  'Quelle: Epics Auszahlungstabelle der Global Championship. Die Beträge gelten je Spieler; ein Duo erhält das Doppelte.':
    "Source: Epic's payout table for the Global Championship. Amounts are per player; a duo receives double.",
  'Epic nennt das Preisgeld gerade nicht - bitte gleich noch einmal laden.':
    'Epic is not returning the prize money right now - please reload in a moment.',
  'Leaderboard, Spieler-Banner und freies Overlay im Aussehen der Global Championship':
    'Leaderboard, player banner and free overlay in the look of the Global Championship',
  'Thema':
    'Theme',
  'Ecken':
    'Corners',
  'FNCS Globals':
    'FNCS Globals',
  'Gesamtstand über alle Tage':
    'Overall standings across all days',
  'Tage werden zusammengezählt':
    'days are added up',
  'Nur der gewählte Spieltag':
    'only the selected day',
  'CompHub-Zeichen in der Kopfzeile':
    'CompHub mark in the header',
  'Something Big Is Coming':
    'Something Big Is Coming',
  'Zu den Turnieren':
    'Back to the tournaments',
  'Im Discord erfahren, wann es losgeht':
    'Hear about the launch on Discord',
  'Scrims':
    'Scrims',
  'Yunite ist noch nicht eingerichtet — es fehlt der Schlüssel der App.':
    'Yunite is not set up yet — the app key is missing.',
  'Noch hat kein Discord-Server die App freigeschaltet. Sobald einer es tut, stehen seine Scrims hier.':
    'No Discord server has authorized the app yet. As soon as one does, its scrims appear here.',
  'Der freigeschaltete Server hat kein Yunite-Premium — ohne das gibt Yunite seine Scrims nicht heraus.':
    'The authorized server has no Yunite Premium — without it Yunite does not hand out its scrims.',
  'Dieser Server hat noch keine Scrims veranstaltet.':
    'This server has not run any scrims yet.',
  'Yunite antwortet gerade nicht.':
    'Yunite is not responding right now.',
  'Noch keine Runde gespielt.':
    'No round played yet.',
  'nicht gewertet':
    'not counted',
  'wird gewertet':
    'being counted',
  'Teams an':
    'Teams on',
  'Teams aus':
    'Teams off',
  'Ein kommendes großes Finale wählen — das Feld kommt aus Epics Qualifikation.':
    'Pick an upcoming big final — the field comes from Epic\'s qualification.',
  'Teams von rechts auf die Plätze ziehen — oder klicken für den nächsten freien.':
    'Drag teams from the right onto the placements — or click for the next free one.',
  'Gerade steht kein großes Finale an.':
    'No big final is coming up right now.',
  'Feld laut Epic':
    'Field per Epic',
  'Vorrunde am':
    'qualifier on',
  'Gespeicherte Prognosen':
    'Saved predictions',
  'Marken bei Epic bestätigt':
    'tokens confirmed by Epic',
  'Feld neu laden':
    'Reload field',
  'Das Feld noch einmal von Epic holen':
    'Fetch the field from Epic again',
  'lädt das Feld …':
    'loading the field …',
  'Noch kein Feld — siehe Hinweis oben.':
    'No field yet — see the note above.',
  'Teams im Feld':
    'teams in the field',
  'Geladen':
    'Loaded',
  'Team':
    'team',
  '{fenster} ({region}) ist noch nicht gespielt — dort qualifizieren sich am {datum} noch {n} weitere.':
    '{fenster} ({region}) has not been played yet — {n} more qualify there on {datum}.',
  'Die Bestenliste von {fenster} ({region}) ist gerade nicht erreichbar.':
    'The leaderboard of {fenster} ({region}) is not reachable right now.',
  '{n} Teams aus der Bestenliste tragen die Marke nicht mehr (abgesagt oder ersetzt) und fehlen deshalb.':
    '{n} teams from the leaderboard no longer hold the token (dropped out or replaced) and are left out.',
  'Epic hat die Marke noch an niemanden vergeben — das Feld kommt aus der Bestenliste.':
    'Epic has not handed the token to anyone yet — the field is taken from the leaderboard.',
  'Die Prüfung der Marken bei Epic ist fehlgeschlagen — das Feld kommt aus der Bestenliste.':
    'Checking the tokens at Epic failed — the field is taken from the leaderboard.',
  'Epic nennt noch nicht, welche Runde die Marke {token} vergibt. Sobald das feststeht, steht das Feld hier von selbst.':
    'Epic does not yet say which round hands out the token {token}. As soon as it does, the field appears here by itself.',
  'Epic führt zu dieser Runde keine Qualifikation.':
    'Epic lists no qualification for this round.',
  'Archiv zu diesem Cup anlegen':
    'Create an archive for this cup',
  'Wieder öffentlich zeigen':
    'Show publicly again',
  'Noch keine Ergebnisse — der Spieltag hat noch nicht begonnen.':
    'No results yet, this match day has not started.',
  'Die Bestenliste ist gerade nicht erreichbar. Es wird gleich noch einmal versucht.':
    'The leaderboard is not reachable right now. It will be retried in a moment.',
  'Letzter verfügbarer Stand': 'Last available results',
  'Epic liefert uns gerade keine Daten. Die Bestenliste erscheint automatisch, sobald Epic wieder antwortet – du musst nichts neu laden.':
    'Epic is not sending us any data right now. The leaderboard will appear automatically as soon as Epic responds again, no need to reload.',
  'Epic liefert gerade keine Bestenliste – ob der Spieler dabei war, lässt sich im Moment nicht prüfen. Die Daten kommen automatisch nach.':
    "Epic is not sending a leaderboard right now, so we can't check whether this player took part. The data will follow automatically.",
  '— Epic liefert gerade keine Bestenliste, deshalb lässt sich im Moment nicht prüfen, ob er dabei war. Die Werte kommen automatisch nach, sobald Epic wieder antwortet.':
    "— Epic is not sending a leaderboard right now, so we can't check whether this player took part. The stats will follow automatically once Epic responds again.",
  'Epic liefert uns gerade keine Daten. Die Werte kommen automatisch, sobald Epic wieder antwortet.':
    'Epic is not sending us any data right now. The stats will follow automatically once Epic responds again.',
  'Meiste Team-Eliminierungen':
    'Most team eliminations',
  'Zugang im Discord anfragen':
    'Request access on Discord',
  'Drück im Discord unter Get Access auf den Knopf und füll das kurze Formular aus, oder schreib mir auf X. Ich antworte selbst, angenommen oder abgelehnt, immer mit Grund.':
    'Press the button under Get Access on Discord and fill in the short form, or write to me on X. I answer myself, accepted or declined, always with a reason.',
  'Jahre':
    'Years',
  'Reload-Insel':
    'Reload island',
  'Welches Kartenbild zu dieser Insel gehört':
    'Which map image belongs to this island',
  'Bild zuordnen …':
    'Assign image …',
  'Join our Discord':
    'Join our Discord',
  'Updates zu jedem neuen Feature, Support-Tickets, VIP- und Manager-Zugang per Knopfdruck, und die Community rund um Fortnite Competitive.':
    'Updates on every new feature, support tickets, VIP and manager access at the press of a button, and the community around Fortnite competitive.',
  'Discord öffnen':
    'Open Discord',
  'Cup auf der Seite':
    'Cup on the site',
  'Cup suchen …':
    'Search cup …',
  'Noch keine Bilder oder Videos zu diesem Cup.':
    'No pictures or videos of this cup yet.',
  'Spieler auf den Bildern (optional)':
    'Players in the pictures (optional)',
  'Im Admin-Archiv bearbeiten':
    'Edit in the admin archive',
  'Zur Cup-Seite':
    'To the cup page',
  'YouTube, Twitch, X und TikTok spielen direkt hier ab.':
    'YouTube, Twitch, X and TikTok play right here.',
  'Von':
    'From',
  'Allgemeines Archiv':
    'General archive',
  'Spielerarchiv':
    'Player archive',
  'Noch keine Bilder oder Videos zu diesem Spieler.':
    'No pictures or videos of this player yet.',
  'Bilder hinzufügen':
    'Add pictures',
  'Wohin':
    'Where',
  'Neues Event anlegen …':
    'Create a new event …',
  'Weitere Spieler auf den Bildern':
    'Other players in the pictures',
  'Foto':
    'photo',
  'Video':
    'video',
  'Noch einmal':
    'Try again',
  'Archiv':
    'Archive',
  'Fotos':
    'photos',
  'Videos':
    'videos',
  'Einträge':
    'entries',
  'Das Archiv ist gerade nicht erreichbar. Es wird gleich noch einmal versucht.':
    'The archive is not reachable right now. Trying again in a moment.',
  'Das Archiv ist gerade nicht erreichbar.':
    'The archive is not reachable right now.',
  'Video öffnen':
    'Open video',
  'Neues Event':
    'New event',
  'Name, z. B. FNCS Global Championship 2025':
    'Name, e.g. FNCS Global Championship 2025',
  'Ort, z. B. Lyon':
    'Place, e.g. Lyon',
  'Ort':
    'Place',
  'Name und Datum sind nötig.':
    'Name and date are required.',
  'nicht angelegt':
    'not created',
  'nicht hochgeladen':
    'not uploaded',
  'nicht entfernt':
    'not removed',
  'Event entfernen':
    'Remove event',
  'Fotos hierher ziehen oder auswählen':
    'Drop photos here or choose them',
  'JPG, PNG, WebP · bis 20 MB je Bild · mehrere auf einmal':
    'JPG, PNG, WebP · up to 20 MB per image · several at once',
  'Video anhängen':
    'Attach video',
  'Titel (optional)':
    'Title (optional)',
  'Hinzufügen':
    'Add',
  'Erkannt':
    'Detected',
  'Spieler hinzufügen …':
    'Add player …',
  'Diesen Eintrag wirklich entfernen?':
    'Really remove this entry?',
  'Eine Adresse mit https:// ist nötig.':
    'An address starting with https:// is required.',
  'Wird hochgeladen':
    'Uploading',
  'Fotos und Videos zu Events und Spielern':
    'Photos and videos of events and players',
  'Liste wird geladen …':
    'Loading list …',
  'Cup mit Preisgeld':
    'cup with prize money',
  'Cups mit Preisgeld':
    'cups with prize money',
  'seit Chapter 1':
    'since Chapter 1',
  'Alle Spieltage seit Chapter 1.':
    'All match days since Chapter 1.',
  'Gezählt nach Saisons: ein Jahr sind die Saisons, die in ihm beginnen; ein Kapitel, das Ende November oder im Dezember anfängt, zählt zum Folgejahr.':
    'Counted by seasons: a year is the seasons that start in it; a chapter that begins in late November or December counts for the following year.',
  'unbekannt':
    'unknown',
  'Bestenliste':
    'Leaderboard',
  'Nationalitäten':
    'Nationalities',
  'Es ist noch keine Prognose veröffentlicht.':
    'No prediction has been published yet.',
  'Zu diesem Cup liefert Epic noch keine Bestenliste.':
    'Epic does not provide a leaderboard for this cup yet.',
  'Zu diesem Cup ist noch kein Spieltag hinterlegt.':
    'No match day is set for this cup yet.',
  'Kein Team im Feld.':
    'No team in the field.',
  'Duo hinzufügen':
    'Add a duo',
  'Nur du siehst diesen Knopf.':
    'Only you can see this button.',
  'von Hand':
    'added manually',
  'Zu dieser Prognose ist noch keine Karte hinterlegt.':
    'No map is attached to this prediction yet.',
  'Die Reihenfolge ist noch nicht gesetzt.':
    'The order has not been set yet.',
  'Spieler ohne hinterlegtes Land':
    'players without a country on file',
  'Zu diesem Spieltag veröffentlicht Epic keine Auszahlungstabelle.':
    'Epic does not publish a payout table for this match day.',
  'Dieser Cup zahlt nach Punkten, nicht nach Platz.':
    'This cup pays by points, not by placement.',
  'Beträge je Spieler.':
    'Amounts per player.',
  'Leiste einklappen':
    'Collapse sidebar',
  'Leiste ausklappen':
    'Expand sidebar',
  'Die Zahlen sind gerade nicht erreichbar. Es wird gleich noch einmal versucht.':
    'The numbers are not reachable right now. Trying again in a moment.',
  'aller Zeiten':
    'of all time',
  'Nur Finals':
    'Finals only',
  'Nur FNCS, Cash und Performance':
    'FNCS, Cash and Performance only',
  'Endstand des Finales über alle Tage':
    'Final standing across all days',
  'Abgeleitet aus Platz beziehungsweise Punkten und der Auszahlungstabelle des Turniers, je Person':
    'Derived from placement or points and the tournament\'s payout table, per player',
  'Epics Auszahlungstabelle je Spieltag und Region, angewendet auf Epics Bestenliste nach Platz; LAN-Events je Person aus veröffentlichten Tabellen.':
    'Epic\'s payout table per match day and region, applied to Epic\'s own leaderboard by placement; LAN events per player from published tables.',
  'Online-Cups: Epics Auszahlungstabelle je Spieltag und Region, angewendet auf Epics Bestenliste nach Platz; bei mehrtägigen Finals zählt der Endstand über alle Tage. LAN-Events: je Person aus veröffentlichten Tabellen. Was hier fehlt, ist nicht hinterlegt, nicht null.':
    'Online cups: Epic\'s payout table per match day and region, applied to Epic\'s own leaderboard by placement; for multi-day finals the final standing across all days counts. LAN events: per player from published tables. Whatever is missing here has no table, it is not zero.',
  'Preisgeld nur, wo eine Auszahlungstabelle vorliegt':
    'Prize money only where a payout table exists',
  'Einrichten':
    'Set up',
  'Gespeicherte':
    'Saved ones',
  'Die Overlays sind Teil des VIP-Zugangs.':
    'Overlays are part of VIP access.',
  'Ranglisten, Teamkarten, Cup-Timer und mehr — live in deinem Stream.':
    'Leaderboards, team cards, cup timers and more — live on your stream.',
  'Zugang gewünscht?':
    'Wanna get access?',
  'Tritt unserem Discord bei oder schreib uns auf X.':
    'Join our Discord or DM us on X.',
  'Auf X schreiben':
    'DM us on X',
  'Schon VIP? Anmelden':
    'Already VIP? Sign in',
  'Einstellungen':
    'Settings',
  'Werbung':
    'Ad',
  'Gameplay':
    'Gameplay',
  'Platzhalter':
    'Placeholders',
  'Elemente':
    'elements',
  'OBS-Adresse':
    'OBS address',
  'Name der Szene':
    'Scene name',
  'Studio':
    'Studio',
  'neu ausgewertet':
    'newly parsed',
  'Fenster':
    'windows',
  'laufende Cups':
    'live cups',
  'her':
    'ago',
  'Ganzes Jahr':
    'Whole year',
  'Zu diesem Spieler ist kein Preisgeld hinterlegt. Preisgeld gibt es nur, wo eine Tabelle gepflegt ist (EU) oder ein LAN-Ergebnis vorliegt.':
    'No prize money is recorded for this player. Earnings exist only where a prize table is maintained (EU) or a LAN result is recorded.',
  'in':
    'in',
  'Alle Zeit':
    'All time',
  'Opens':
    'Opens',
  'Finals':
    'Finals',
  'Spieltagen':
    'match days',
  'in diesem Jahr':
    'this year',
  'Meistes Preisgeld':
    'Most earnings',
  'Verdienst':
    'Earnings',
  'Klicken zum Umschalten':
    'Click to switch',
  'Nur für dich sichtbar':
    'Visible to you only',
  'Nur für VIPs sichtbar':
    'Visible to VIPs only',
  'Für alle sichtbar':
    'Visible to everyone',
  'Das ging zu schnell. Bitte noch einmal.':
    'That was too fast. Please try again.',
  'Von diesem Anschluss wurden gerade schon mehrere Konten angelegt. Bitte später noch einmal.':
    'Several accounts were just created from this connection. Please try again later.',
  'Schaden und Treffer kommen aus den vollen Replays jedes Matches, Material aus den Finals.':
    'Damage and hits come from the full replay of every match, materials from the finals.',
  'Wird gesucht …':
    'Searching …',
  'Follower':
    'followers',
  'offline':
    'offline',
  'Keiner':
    'None',
  'Farbe des Balkens':
    'Bar colour',
  'Orange':
    'Orange',
  'Offspawn':
    'Offspawn',
  'Zwei Teams und ein Stand, von Hand gepflegt':
    'Two teams and a score, kept by hand',
  'Der Stand':
    'The score',
  'Teamname':
    'team name',
  'Zeile darunter':
    'Line below',
  'zum Beispiel „Game 1 / 4“':
    'for example "Game 1 / 4"',
  'Überschrift zeigen':
    'Show headline',
  'Farbe links':
    'Colour left',
  'Farbe rechts':
    'Colour right',
  'Violett':
    'Purple',
  'Beitrag zu diesem Spieltag':
    'Post for this match day',
  'Vergangene Cups':
    'Past cups',
  'vorbei':
    'over',
  'Konto wechseln':
    'Switch account',
  'Sehen, was ein VIP oder Manager sieht':
    'See what a VIP or manager sees',
  'Namen suchen':
    'search names',
  'stillgelegt':
    'suspended',
  'Wer mitspielen darf':
    'Who may take part',
  'Direkt aus Epics Turnierdaten für genau diesen Spieltag — nichts davon ist geschätzt.':
    'Straight from Epic tournament data for exactly this match day; none of it is guessed.',
  'Zu diesem Spieltag nennt Epic keine Bedingungen.':
    'Epic names no requirements for this match day.',
  'Untereinander':
    'Stacked',
  'Eine Zeile':
    'One line',
  'Bearbeiten':
    'Edit',
  'Neu':
    'New',
  'Wie deckend der Grund ist':
    'How solid the background is',
  'Die Adresse in OBS bleibt immer dieselbe. Was du hier umstellst, ist im Stream nach wenigen Sekunden zu sehen — ohne die Browserquelle anzufassen.':
    'The address in OBS never changes. What you set here shows up in the stream within seconds, without touching the browser source.',
  'Die vordersten Plätze des laufenden Spieltags — als Einblendung für deinen Stream.':
    'The top places of the running match day, as an overlay for your stream.',
  'Erst anlegen — dann steht hier die Vorschau, genau so wie sie im Stream aussieht.':
    'Create it first, then the preview appears here exactly as it looks on stream.',
  'Steht als Rangschwelle in Epics Auszahlungstabelle — bei einem Divisional-Finale etwa Top 50.':
    'It is the rank threshold in Epics payout table, for a divisional final about top 50.',
  'Speichern und in OBS einbauen':
    'Save and add it in OBS',
  'Name, zum Beispiel „Peterbot & Pxxo“':
    'Name, for example "Peterbot & Pxxo"',
  'Gespeichert als':
    'Saved as',
  'Die Adresse für OBS':
    'The address for OBS',
  'In OBS unten bei „Quellen“ auf + drücken.':
    'In OBS, press + under "Sources".',
  '„Browser“ wählen und einen Namen vergeben.':
    'Choose "Browser" and give it a name.',
  'mehr anzeigen':
    'show more',
  'weniger':
    'show less',
  'Fertig':
    'Done',
  'Cup timer':
    'Cup timer',
  'Countdown bis zum Start des Spieltags':
    'Countdown to the start of the match day',
  'Worauf gewartet wird':
    'What it waits for',
  'Erst sichtbar ab':
    'Only visible from',
  'Cup-Name darunter':
    'Cup name below',
  'Start':
    'Start',
  'läuft schon oder ist vorbei':
    'already running or over',
  'Ja':
    'Yes',
  'Nein':
    'No',
  'Deine Overlays':
    'Your overlays',
  'Neues Overlay':
    'New overlay',
  'Für welchen Cup?':
    'Which cup?',
  'Welche Art?':
    'Which kind?',
  'sonstiger Cup':
    'other cup',
  'zurück zu deinen Overlays':
    'back to your overlays',
  'Zwei Spieler nebeneinander, mit Foto und Werten':
    'Two players side by side, with photo and numbers',
  'Die vordersten Plätze des laufenden Spieltags':
    'The top places of the running day',
  'Wie viele Punkte es zum Weiterkommen braucht':
    'How many points it takes to get through',
  'Namen':
    'Names',
  'Schlüssel neu geschrieben':
    'Key rewritten',
  'Schlüssel blieb aus':
    'Key did not go out',
  'Kein Kanal':
    'No channel',
  'Support geöffnet für':
    'Support opened for',
  'Rolle angelegt':
    'Role created',
  'Rollen für die Leitfäden gefunden':
    'Roles for the guides found',
  'VIP-Manager':
    'VIP manager',
  'Dieser Zugang betreut die Overlays von':
    'This access looks after the overlays of',
  'Dein Name':
    'Your name',
  'Server einrichten':
    'Set up server',
  'Kategorie umbenannt':
    'Category renamed',
  'Kategorie angelegt':
    'Category created',
  'Die Support-Kategorie ließ sich nicht anlegen.':
    'The Support category could not be created.',
  'Kanal liegt jetzt unter "Support"':
    'Channel now sits under "Support"',
  'Kanal ließ sich nicht verschieben':
    'Channel could not be moved',
  'Kategorie für die Aushänge bereit.':
    'Category for the notices is ready.',
  'Kanal ließ sich nicht anlegen':
    'Channel could not be created',
  'Alte Nachrichten entfernt':
    'Old messages removed',
  'Der Text wurde abgelehnt':
    'The text was rejected',
  'Aushang steht':
    'Notice is up',
  'Kein Bot-Token hinterlegt.':
    'No bot token stored.',
  'Die Kanalliste kam nicht.':
    'The channel list did not arrive.',
  'In die Betreiberkennung lässt sich nicht wechseln.':
    'You cannot switch into the owner account.',
  'Für diesen Namen gibt es keinen Zugang.':
    'There is no access with that name.',
  'Dieser Zugang ist stillgelegt.':
    'This access is suspended.',
  'Schaden an Bauten':
    'Damage To Structures',
  'Rang': 'Rank',
  'geladen': 'loaded',
  'Kennzahl': 'Stat',
  'Konto auswählen': 'Select an account',
  'Schaden an Spielern': 'Damage To Players',
  'Zeit im Sturm': 'Time in Storm',
  'aus dem Replay': 'from the replay',
  'von dieser Lobby im Leaderboard': 'of this lobby in the leaderboard',
  'Weitere Matches werden geladen …': 'Loading more matches …',
  'Wird durchsucht …': 'Searching …',
  'Preispool': 'Prize Pool',
  'Sieger oder Spieler suchen …': 'Search winner or player …',
  'lädt weitere …': 'loading more …',
  'Kein Treffer für': 'No match for',
  'die Liste wird noch tiefer geladen …': 'the list is still loading further down …',
  'Der Name braucht drei bis vierundzwanzig Zeichen.':
    'The name needs three to twenty-four characters.',
  'Im Namen darf kein Leerzeichen stehen.': 'The name cannot contain a space.',
  'Ändern': 'Change',
  'Neuen Schlüssel setzen': 'Set new key',
  'freiwillig — eigener Schlüssel': 'optional — your own key',
  'Neuer Schlüssel — er liegt auch in deinem Discord-Kanal.':
    'New key — it is in your Discord channel too.',
  'Neuer Schlüssel gesetzt.': 'New key set.',
  '— freiwillig': '— optional',
  'Ordner': 'Folders',
  'Menü': 'Menu',
  'erstellt': 'created',

  // ----------------------------------------- Warum ein Anmeldedienst abbrach
  'Der Anmeldedienst hat abgebrochen. Meist fehlt dort der Rückweg zu dieser Adresse.':
    'The sign-in service aborted. Usually the callback URL for this address is '
    + 'missing over there.',
  'Der Anmeldevorgang war abgelaufen. Bitte noch einmal versuchen.':
    'The sign-in attempt had expired. Please try again.',
  'Der Anmeldedienst hat den Code nicht angenommen. Client-ID, Secret oder der eingetragene Rückweg passen nicht.':
    'The sign-in service rejected the code. Client ID, secret or the registered '
    + 'callback URL do not match.',
  'Der Anmeldedienst gab kein Profil heraus.':
    'The sign-in service returned no profile.',
  'Dieses Konto hat dort keine bestätigte Adresse — damit lässt sich hier keines anlegen.':
    'That account has no confirmed address there, so no account can be '
    + 'created here.',
  'Der Anmeldedienst hat keine Adresse mitgeschickt.':
    'The sign-in service sent no address along.',
  'Das Konto ließ sich nicht anlegen.': 'The account could not be created.',
  'Da ist etwas schiefgegangen.': 'Something went wrong.',
  'Die Anmeldung hat nicht geklappt.': 'Signing in did not work.',
  'Du bleibst auf diesem Gerät angemeldet, bis du das tust.':
    'You stay signed in on this device until you do.',

  // ------------------------------------------------- Nutzungszahlen unten
  'Nutzung': 'Usage',
  'Tage': 'days',
  'Konten insgesamt': 'Accounts in total',
  'VIP-Konten': 'VIP accounts',
  'VIP-Zugangsschlüssel': 'VIP access keys',
  'Die Zahlen ließen sich nicht laden.': 'The figures could not be loaded.',
  'Besucher': 'Visitors',
  'Browser, die an dem Tag da waren': 'Browsers that were here that day',
  'Seitenaufrufe': 'Page views',
  'Jede geöffnete Seite einzeln': 'Every opened page counted on its own',
  'Neue Konten': 'New accounts',
  'An dem Tag registriert': 'Registered that day',
  'VIP vergeben': 'VIP granted',
  'Konten und Zugangsschlüssel zusammen': 'Accounts and access keys together',
  'im Zeitraum': 'in this period',
  'Höchstwert': 'Peak',
  'wurde damals noch nicht gezählt': 'was not being counted back then',
  'Dafür liegt noch nichts vor — die Zählung beginnt jetzt.':
    'Nothing on record for this yet — counting starts now.',
  'Schraffiert: davor wurde das nicht festgehalten. Erfasst seit':
    'Hatched: not recorded before that. Tracked since',
  'Davon zum ersten Mal hier': 'First time here among them',
  'Bei Konten wird die Vergabe erst ab jetzt festgehalten; ältere Balken zeigen nur die Zugangsschlüssel.':
    'For accounts, the grant is only recorded from now on; older bars show '
    + 'access keys only.',
  'Gezählt werden Browser, nicht Menschen: wer Handy und Rechner benutzt, zählt zweimal, wer seine Daten löscht, gilt danach als neu. Deine eigenen Aufrufe als Admin zählen nicht mit.':
    'Browsers are counted, not people: anyone using a phone and a computer '
    + 'counts twice, and anyone who clears their data counts as new afterwards. '
    + 'Your own visits as an admin are not counted.',
  'Admin-Werkzeuge': 'Admin tools',
  'Twitch-Kanal': 'Twitch channel',
  'Anzeigen': 'Show',
  'Verbergen': 'Hide',
  'Kopieren': 'Copy',
  'Zugangsschlüssel kopiert.': 'Access key copied.',
  'Kopieren fehlgeschlagen.': 'Copying failed.',
  'Multiview': 'Multiview',
  'Streams nebeneinander': 'Streams side by side',
  'Weltweite Bestenliste': 'Global leaderboard',
  'Turnierkarten bauen': 'Build tournament maps',
  'Statistik-Posts erstellen': 'Create stats posts',
  'Vorhersagen zeichnen': 'Draw predictions',
  'Abmelden': 'Sign out',
  'Tierlist': 'Tierlist',
  'Prognosen': 'Predictions',
  'Vorhersagen für Cups': 'Predictions for cups',
  'Turnierkarten zeichnen': 'Draw tournament maps',
  'Beiträge für X': 'Posts for X',
  'Karten': 'Maps',
  'Cups und Leaderboards': 'Cups and leaderboards',
  'Einblendungen für den Stream': 'Overlays for the stream',
  'Spieler einsortieren': 'Sort players',
  'Zugangsschlüssel': 'Access key',
  'sichtbar nur für dich': 'visible only to you',
  ['Diese Seite nicht im Stream zeigen — der Zugangsschlüssel steht '
    + 'hier.']:
    'Do not show this page on stream — the access key is on it.',
  ['Änderungen werden von selbst gespeichert und gelten bei jeder '
    + 'Anmeldung.']:
    'Changes are saved on their own and apply at every sign-in.',
  'Chat ist aus.': 'Chat is off.',
  'Chat wird geladen …': 'Loading chat …',
  'Trag oben deinen Twitch-Kanal ein, dann steht der Chat hier.':
    'Enter your Twitch channel above and the chat appears here.',
  '— für den Chat unten': '— for the chat below',
  '— vom Konto': '— from the account',

  // ------------------------------------------------------------ Kleinkram
  'Du wirst jetzt zurück zum Tool geleitet.':
    'You are being sent back to the tool now.',
  'Name und Flagge ändern': 'Change name and flag',
  'Login erfolgreich': 'Sign-in successful',
  'Erneut versuchen': 'Try again',

  // ------------------------------------------- Statistik, laengere Saetze
  'Datum': 'Date',
  'Gesamt': 'Total',
  'TOP': 'TOP',
  'Treffer %': 'Accuracy %',
  'Mitspieler': 'Teammates',
  'Die stärksten der Saison': 'The season’s strongest',
  'über alle erfassten Spieltage': 'across all recorded match days',
  'aus den Daten gezählt, nicht vergeben': 'counted from the data, not awarded',
  'jede Achse am jeweils höheren Wert gemessen':
    'each axis scaled to the higher of the two values',
  'Netzdiagramm der beiden Spieler': 'Radar chart of both players',
  'Platzierungen laut Quelle': 'Placements according to the source',
  '← Zurück zu den Turnieren': '← Back to tournaments',
  'Zu diesem Spieler liegen keine Vergleichswerte vor.':
    'No comparison values are available for this player.',
  'Die Werte konnten gerade nicht geladen werden. Bitte gleich noch einmal öffnen.':
    'The values could not be loaded just now. Please open it again in a moment.',
  'Nicht gespeichert. Bitte noch einmal umschalten.': 'Not saved. Please switch it again.',
  'Alle Jahre': 'All years',
  'Preisgeld für die Organisation über alle Jahre: heutige Spieler ab Beitritt, ehemalige für ihre Zeit bei der Organisation': 'Prize money won for the organization across all years: current players from their join date, former players for their time with the organization',
  'Roster-Verlauf': 'Roster history',
  'Beitritt': 'Joined',
  'Austritt': 'Left',
  'aktuell': 'current',
  'Kein Konto zugeordnet': 'No account linked',
  'Ehemalige laut Liquipedia. Preisgeld nur, wo ein Epic-Konto sicher zugeordnet ist.': 'Former players according to Liquipedia. Prize money only where an Epic account is reliably linked.',
  'Teamverlauf': 'Team history',
  'Aktuell': 'Current',
  'Quelle: die Kader der Organisationen und Liquipedia. Gezeigt werden nur Organisationen, die CompHub führt.': 'Source: the rosters of the organizations and Liquipedia. Only organizations listed on CompHub are shown.',
  'Zu diesem Spieltag liegen keine Einzelwerte vor.':
    'No individual values are available for this match day.',
  'Oben eine andere Saison wählen oder jemand anderen suchen.':
    'Pick another season above, or search for someone else.',
  'Hier sind alle Spieler der Saison wählbar, nicht nur die mit Foto.':
    'Every player of the season can be picked here, not only those with a photo.',
  // Ein Schluessel in eckigen Klammern, weil er ueber mehrere Zeilen geht -
  // als gewoehnlicher Schluessel liesse er sich nicht umbrechen.
  ['Saison und Platz stammen aus der offenen Spielerliste. Die Werte daneben '
    + 'kommen aus dem eigenen Archiv und gibt es nur ab CH7 S1 — ältere Titel '
    + 'bleiben deshalb leer. Ein Rating und die Mitspieler stehen in keiner '
    + 'der beiden Quellen.']:
    'Season and placement come from the open player list. The values beside '
    + 'them come from our own archive, which starts at CH7 S1 — older titles '
    + 'therefore stay empty. A rating and the teammates are in neither source.',

  // Die Cup-Seite. Der Nutzer hatte auf Englisch gestellt und las dort
  // trotzdem Punkte, Siege, Beginn, Ende und "Tag 1" - diese Woerter
  // standen fest im Text und fehlten hier.
  'Tag': 'Day',
  'Runde': 'Round',
  'Finale': 'Finals',
  'Beginn': 'Start',
  'Ende': 'End',
  'unbegrenzt': 'unlimited',
  'Karten zu diesem Spieltag': 'Maps for this match day',
  'Alle anzeigen': 'Show all',
  // ------------------------------------------------------------ Multiview (11.10.2026)
  'Gezählt werden die Spieler im Archiv: ab 10 Matches oder mit Foto.': "Counted are the players in the archive: 10 or more matches, or with a photo.",
  'Letztes Turnier': "Latest tournament",
  'Sein Team': "His team",
  'Der jüngste Spieltag im Archiv: der Endstand, der Beste des Tages und die Werte jedes Spielers.': "The most recent match day in the archive: the final standings, the best player of the day and every player's numbers.",
  'Turnier ansehen': "View tournament",
  'Die meisten Eliminierungen dieses Spieltags.': "The most eliminations of this match day.",
  'Platz in jedem FNCS-Finale': "Placement in every FNCS final",
  'seit Chapter 5 Season 3 · – = nicht qualifiziert': "since Chapter 5 Season 3 · – = did not qualify",
  'Spieler je Region': "Players per region",
  'Eigene Tierlist bauen, die Rankings ansehen und die Globals Solos verfolgen.': 'Build your own tier list, check the rankings and follow the Globals Solos.',
  'Globals Solos': 'Globals Solos',
  'Für diesen Spieltag sind noch keine Landepunkte eingetragen.': 'No landing spots have been entered for this match day yet.',
  'Die Seite erneuert sich alle zwei Minuten.': 'The page refreshes every two minutes.',
  'Alle, die im Finale stehen — gruppiert danach, wie sie sich qualifiziert haben.': 'Everyone in the final — grouped by how they qualified.',
  'Für dieses Kapitel liegen noch keine Karten vor.': 'There are no maps for this chapter yet.',
  'Team ziehen oder antippen, dann die Stufe antippen — ein gesetztes Team antippen nimmt es wieder heraus.': 'Drag a team or tap it, then tap the tier — tapping a placed team removes it.',
  'Zu diesem Spieltag gibt es noch keine Teams.': 'There are no teams for this match day yet.',
  'Für diesen Spieltag liegt noch keine Bestenliste vor.': 'There is no leaderboard for this match day yet.',
  'Standard der Spielversion': 'Default for the game version',
  'Alle zusammen': 'All combined',
  'Alle Endspiele der FNCS, die das Archiv kennt - mit Platzierungen und den meisten Eliminierungen.': 'Every FNCS final the archive knows - with placements and the most eliminations.',
  'Die Endspiele ließen sich gerade nicht laden. Bitte gleich noch einmal versuchen.': 'The finals could not be loaded right now. Please try again in a moment.',
  'Noch keine Endspiele.': 'No finals yet.',
  'Platzierungen werden nachgetragen.': 'Placements will be added.',
  'Angemeldet': 'Registered',
  'Letztes Spiel': 'Last game',
  'Leaderboard bei Noble': 'Leaderboard on Noble',
  'Prognose für': 'Prediction for',
  'Eliminierungen je Match': 'Elims per match',
  'Belohnung bis': 'Rewards up to',
  'Schnitt ähnlicher Cups': 'Average of similar cups',
  'Schaden, Treffer und Kopftreffer: aus den vollen Replays aller {m} Spiele der besten {n} Teams - für diese Spieler vollständig. Ein volles Replay sind rund 140 MB, alle Lobbys eines offenen Cups wären Hunderte Gigabyte.': 'Damage, hits and headshots: from the full replays of all {m} games of the top {n} teams - complete for these players. One full replay is about 140 MB; every lobby of an open cup would be hundreds of gigabytes.',
  'Pros per Link anmelden, ihr POV ansehen, Live-Meldungen auf dem eigenen Discord': 'Sign up pros by link, watch their POV, live alerts on your own Discord',
  'Favoriten speichern und die laufende Match-ID zum Zuschauen sehen': 'Save favourites and see the running match ID to spectate',
  'Spitze mit und ohne Raid, Follower, Chatter je Tag, Woche, Monat, Jahr': 'Peak with and without raids, followers, chatters per day, week, month, year',
  'Befehle und Regeln für den eigenen Chat': 'Commands and rules for your own chat',
  'Für dein Konto nicht freigeschaltet.': 'Not enabled for your account.',
  'Der Match-ID-Finder ist für dein Konto noch nicht freigeschaltet.': 'The Match ID Finder is not enabled for your account yet.',
  'Die Twitch-Statistik ist für dein Konto noch nicht freigeschaltet.': 'Twitch statistics are not enabled for your account yet.',
  'Der Twitch-Bot ist für dein Konto noch nicht freigeschaltet.': 'The Twitch bot is not enabled for your account yet.',
  'Pro-POVs sind für dein Konto noch nicht freigeschaltet.': 'Pro POVs are not enabled for your account yet.',
  'CompHub schaltet es je VIP frei - schreib uns kurz auf Discord.': 'CompHub enables it per VIP - just message us on Discord.',
  'Ein Befehl beginnt mit !, $ oder ? - zum Beispiel !website oder $discord. Mit / geht es nicht, das gehört Twitch.': 'A command starts with !, $ or ? - for example !website or $discord. / does not work, it belongs to Twitch.',
  'Befehl': 'Command',
  'So viele Sekunden muss zwischen zwei Antworten auf denselben Befehl liegen.': 'How many seconds must pass between two replies to the same command.',
  'Pause (Sek.)': 'Cooldown (sec)',
  'Wörter': 'Words',
  'Was der Bot tut': 'What the bot does',
  'Dauer (Sek.)': 'Duration (sec)',
  'Grund': 'Reason',
  'Die Dauer gilt nur für den Timeout.': 'The duration only applies to timeouts.',
  'Cup läuft gerade': 'cup live right now',
  'Erstelle rechts einen Einladungslink und schick ihn deinem Pro. Sobald er ihn öffnet, hat er sein eigenes Pro-Konto und ist angemeldet - ohne Registrieren. Anmeldename und Passwort stehen in seinem Dashboard, und du darfst sein POV ab dann sehen.': 'Create an invite link on the right and send it to your pro. As soon as they open it, they have their own Pro account and are signed in - no sign-up. Their login name and password are in their dashboard, and from then on you can watch their POV.',
  'Wer den Link öffnet, ist sofort in seinem eigenen Pro-Konto - ohne Registrieren und jedes Mal im selben. Ungeöffnet verfällt er nach 14 Tagen; ziehst du ihn zurück, öffnet er nichts mehr.': 'Whoever opens the link is straight in their own Pro account - no sign-up, and always the same account. Unopened, it expires after 14 days; if you withdraw it, it opens nothing any more.',
  'Du bist jetzt im CompHub-Discord - dein Kanal mit den Zugangsdaten steht unter Pro Access Keys.': 'You are now on the CompHub Discord - your channel with your login data is under Pro Access Keys.',
  'Der Discord-Beitritt hat nicht geklappt. Versuch es noch einmal.': 'Joining Discord did not work. Please try again.',
  'CompHub-News in Discord eingeblendet.': 'CompHub news shown on Discord.',
  'CompHub-News in Discord ausgeblendet.': 'CompHub news hidden on Discord.',
  'News anzeigen': 'Show news',
  'News ausblenden': 'Hide news',
  'Discord beitreten': 'Join Discord',
  'Erst Discord beitreten.': 'Join Discord first.',
  'Den CompHub-Bot gibt es für VIPs, deren Kanal CompHub freigeschaltet hat.': 'The CompHub bot is available for VIPs whose channel CompHub has enabled.',
  'Befehle wie !webseite mit deiner eigenen Antwort und Regeln gegen Beleidigungen - rund um die Uhr, auch wenn dein PC aus ist.': 'Commands like !website with your own reply and rules against insults - around the clock, even when your PC is off.',
  'Bot-Konto (Admin)': 'Bot account (admin)',
  'Verbunden als': 'Connected as',
  'Noch nicht verbunden. Melde dich bei Twitch mit dem Bot-Konto an (nicht mit deinem eigenen Kanal).': 'Not connected yet. Sign in to Twitch with the bot account (not with your own channel).',
  'Neu verbinden': 'Reconnect',
  'Bot-Konto verbinden': 'Connect bot account',
  'Für dein Konto ist noch kein Twitch-Kanal freigeschaltet. Der Admin trägt ihn unter Twitch-Statistik ein.': 'No Twitch channel is enabled for your account yet. The admin adds it under Twitch statistics.',
  'Der Bot ist in deinem Kanal noch kein Moderator. Schreib in deinen Chat:': 'The bot is not a moderator in your channel yet. Type in your chat:',
  'Der Bot ist an und hört in deinem Chat mit.': 'The bot is on and listening in your chat.',
  'Der Bot ist aus.': 'The bot is off.',
  'Befehle': 'Commands',
  'Schreibt jemand den Befehl in den Chat, antwortet der Bot mit deinem Text. Platzhalter:': 'When someone types the command in chat, the bot replies with your text. Placeholders:',
  '(wer gefragt hat)': '(who asked)',
  '(was nach dem Befehl steht)': '(what follows the command)',
  'nur Mods': 'mods only',
  'Befehl hinzufügen': 'Add command',
  'Regeln': 'Rules',
  'Steht eines der Wörter in einer Nachricht, greift der Bot ein. Moderatoren und dich selbst lässt er in Ruhe.': 'If a message contains one of the words, the bot steps in. It leaves moderators and you alone.',
  'Regel hinzufügen': 'Add rule',
  'Bot-Konto verbunden.': 'Bot account connected.',
  'Das Bot-Konto ließ sich nicht verbinden.': 'The bot account could not be connected.',
  'Bot ausgeschaltet.': 'Bot turned off.',
  'Bot eingeschaltet.': 'Bot turned on.',
  'Antwort des Bots': 'Bot reply',
  'Pause in Sekunden': 'Cooldown in seconds',
  'Wörter, mit Komma getrennt': 'Words, separated by commas',
  'Nachricht löschen': 'Delete message',
  'Timeout': 'Timeout',
  'Bann': 'Ban',
  'Dauer in Sekunden': 'Duration in seconds',
  'Grund (sieht der Nutzer)': 'Reason (shown to the user)',
  'Diesen Kanal darfst du nicht einstellen.': 'You are not allowed to configure this channel.',
  'Das Bot-Konto ist noch nicht verbunden.': 'The bot account is not connected yet.',
  'Twitch antwortet gerade nicht.': 'Twitch is not responding right now.',
  'Twitch-Bot': 'Twitch bot',
  'Befehle und Regeln für deinen Chat - wie Fossabot, rund um die Uhr': 'Commands and rules for your chat - like Fossabot, around the clock',
  'Der Bot ist in diesem Kanal noch kein Moderator - im Chat /mod eingeben.': 'The bot is not a moderator in this channel yet - type /mod in chat.',
  'Admin-Tools': 'Admin tools',
  'Admin-Statistik': 'Admin statistics',
  'Einklappen': 'Collapse',
  'Ein Klick': 'One click',
  'Alles, was du hier öffnen kannst - ohne Umweg.': 'Everything you can open here - no detours.',
  'Für diesen Zeitraum gibt es nur Twitchs gespeicherte Streams (Dauer und Titel) - Zuschauer, Chatter und Raids zählt CompHub ab dem Eintragen.': 'For this period there are only Twitch saved streams (duration and title) - CompHub counts viewers, chatters and raids from the moment the channel is added.',
  'Letzte 30 Tage': 'Last 30 days',
  'Quelle': 'Source',
  'KW': 'Week',
  'Zuschauer jetzt': 'Viewers now',
  'Spitze bisher': 'Peak so far',
  'Ø bisher': 'Avg so far',
  'Gestreamt': 'Streamed',
  'Watch-Hours': 'Watch hours',
  'Diese Einladung wurde zurückgezogen.': 'This invite has been withdrawn.',
  'Du bist gerade als': 'You are currently signed in as',
  'angemeldet. Mit dem Link wirst du davon abgemeldet und in dein Pro-Konto angemeldet.': '- the link signs you out of it and into your Pro account.',
  'Wird angemeldet …': 'Signing in …',
  'Zum Pro-Konto wechseln': 'Switch to the Pro account',
  'Chef': 'Boss',
  'Anmeldename': 'Login name',
  'Das Konto zu dieser Einladung gibt es nicht mehr.': 'The account for this invite no longer exists.',
  'Noch zu wenige Werte für einen Verlauf.': 'Not enough data for a chart yet.',
  'Die Twitch-Statistik gibt es für VIPs, denen CompHub sie freigeschaltet hat.': 'Twitch statistics are available for VIPs that CompHub has enabled them for.',
  'Twitch-Statistik': 'Twitch statistics',
  'gezählt seit': 'tracked since',
  'Noch kein Kanal eingetragen - unten einen Twitch-Kanal und den VIP wählen, der ihn sehen darf.': 'No channel added yet - pick a Twitch channel below and the VIP who may see it.',
  'Für dein Konto ist noch kein Twitch-Kanal freigeschaltet. Melde dich bei CompHub auf Discord.': 'No Twitch channel is enabled for your account yet. Contact CompHub on Discord.',
  'Der Kanal ist eingetragen - die ersten Werte kommen beim nächsten Stream (gezählt wird ab jetzt, Twitch gibt keine Vergangenheit heraus).': 'The channel is added - the first numbers arrive with the next stream (tracking starts now, Twitch does not provide past data).',
  'Laufender Stream': 'Current stream',
  'Letzter Stream': 'Last stream',
  'Letzte Streams': 'Recent streams',
  'Spitze': 'Peak',
  'ohne Raid': 'without raid',
  'Chatter': 'Chatters',
  'Raids': 'Raids',
  'Kanäle freigeben (Admin)': 'Enable channels (admin)',
  'Freigeben': 'Enable',
  'Zuschauerverlauf': 'Viewer chart',
  'mit Raids': 'incl. raids',
  'Spitze ohne Raid': 'Peak without raid',
  'Ø Zuschauer': 'Avg viewers',
  'Neue Follower': 'New followers',
  'max.': 'max.',
  'je Stream': 'per stream',
  'Twitch-Name': 'Twitch name',
  'VIP wählen': 'Choose VIP',
  'Heute': 'Today',
  'Woche': 'Week',
  'Monat': 'Month',
  'Deine Streams: Spitze mit und ohne Raid, neue Follower, Chatter': 'Your streams: peak with and without raids, new followers, chatters',
  'Nur für den Admin.': 'Admin only.',
  'Das ist kein Twitch-Name.': 'That is not a Twitch name.',
  'Diesen VIP gibt es nicht.': 'This VIP does not exist.',
  'Diesen Twitch-Kanal gibt es nicht.': 'This Twitch channel does not exist.',
  'Der Match-ID-Finder zeigt VIPs, in welchem Match ihre Lieblingsspieler gerade sind - zum Zuschauen im Spiel.': 'The Match ID Finder shows VIPs which match their favourite players are in right now - to spectate in game.',
  'Speichere Spieler als Favoriten. Läuft ein Cup, siehst du hier, in welchem Match sie gerade sind - Match-ID kopieren und im Spiel zuschauen.': 'Save players as favourites. While a cup is running, you see here which match they are in - copy the match ID and spectate in game.',
  'Cups laufen gerade': 'cups live right now',
  'Gerade läuft kein Cup - die Match-IDs erscheinen, sobald einer läuft.': 'No cup is running right now - match IDs show up as soon as one starts.',
  'Noch keine Favoriten. Such rechts einen Spieler und füge ihn hinzu.': 'No favourites yet. Search for a player on the right and add them.',
  'Gerade in keinem Match.': 'Not in a match right now.',
  'Niemand gefunden. Bei Spielern aus offenen Cups den genauen Epic-Namen eingeben.': 'Nobody found. For players from open cups, enter the exact Epic name.',
  'Höchstens 12 Favoriten. Die Match-ID eines laufenden Spiels kommt aus Epics Bestenliste und Sitzungsdaten; gespielte Matches stehen darunter mit ihrer ID.': 'Up to 12 favourites. The match ID of a running game comes from Epic leaderboard and session data; played matches are listed below with their ID.',
  'Im Match': 'In a match',
  'Name des Spielers': 'Player name',
  'Favorit': 'Favourite',
  'Match-ID-Finder': 'Match ID Finder',
  'In welchem Match deine Favoriten gerade sind - zum Zuschauen im Spiel': 'Which match your favourites are in right now - to spectate in game',
  'Epic antwortet gerade nicht.': 'Epic is not responding right now.',
  'Epic antwortet gerade nicht': 'Epic is not responding right now',
  'Hier siehst du, wie Pro-POVs funktionieren, meldest deine Pros an und lädst den CompHub-Bot auf deinen Discord ein.': 'See how Pro POVs work, sign up your pros and invite the CompHub bot to your Discord.',
  'POVs ansehen': 'Watch POVs',
  'So funktionieren Pro-POVs': 'How Pro POVs work',
  '1. Pro anmelden.': '1. Sign up a pro.',
  'Erstelle rechts einen Einladungslink und schick ihn deinem Pro. Er meldet sich damit bei CompHub an und bekommt ein Pro-Konto - du darfst sein POV ab dann sehen.': 'Create an invite link on the right and send it to your pro. They sign in to CompHub with it and get a Pro account - from then on you can watch their POV.',
  '2. Der Pro geht live.': '2. The pro goes live.',
  'In seinem Dashboard (oder im Windows-Programm) teilt er sein Spielfenster. Das Bild geht nicht über Twitch und ist nicht öffentlich: nur die VIPs, die er freigibt, sehen es. Kein Stream-Sniping, keine Fremden.': 'In their dashboard (or the Windows app) they share their game window. It does not go through Twitch and is not public: only the VIPs they approve can see it. No stream sniping, no strangers.',
  '3. Du schaust zu.': '3. You watch.',
  'Auf der Streams-Seite steht sein POV im Ordner „Pro-POVs“ - einzeln oder in der Multiview neben anderen Streams. Das Namensschild stellst du dort in den Einstellungen ein.': 'On the Streams page their POV is in the Pro POVs folder - on its own or in the multiview next to other streams. You set up the name tag there in the settings.',
  '4. Meldung auf deinem Discord.': '4. Alert on your Discord.',
  'Lade unten den CompHub-Bot auf deinen Server ein und wähle einen Kanal: geht einer deiner Pros live, schreibt der Bot es dort hinein.': 'Invite the CompHub bot to your server below and pick a channel: when one of your pros goes live, the bot posts it there.',
  'Deine Pros': 'Your pros',
  'Pros, die dich ihr POV sehen lassen - über deine Einladung oder weil sie dich freigegeben haben.': 'Pros who let you watch their POV - through your invite or because they approved you.',
  'Noch kein Pro lässt dich zusehen. Lade rechts deinen ersten Pro ein.': 'No pro lets you watch yet. Invite your first pro on the right.',
  'über deine Einladung': 'via your invite',
  'für alle sichtbar': 'visible to everyone',
  'CompHub-Bot auf deinem Discord': 'CompHub bot on your Discord',
  'Der Bot meldet in einem Kanal deiner Wahl, wenn einer deiner Pros live geht. Das Bild selbst siehst du auf CompHub - Discord gibt Bots keine Bildschirmübertragung.': 'The bot posts in a channel of your choice when one of your pros goes live. You watch the video itself on CompHub - Discord does not give bots access to screen shares.',
  'Bot einladen': 'Invite bot',
  'Damit CompHub weiß, welche Server dir gehören, verbinde dein Discord-Konto unter': 'So CompHub knows which servers are yours, connect your Discord account under',
  'Auf keinem Server, den du verwaltest, ist der Bot. Lade ihn mit dem Knopf oben ein und lade diese Seite danach neu.': 'The bot is not on any server you manage. Invite it with the button above and reload this page afterwards.',
  'Dem Bot fehlt das Recht „Kanäle verwalten“.': 'The bot is missing the Manage Channels permission.',
  'Kanal für Live-Meldungen': 'Channel for live alerts',
  'Meine Pros hier melden': 'Announce my pros here',
  'Testmeldung': 'Test message',
  'Pro anmelden': 'Sign up a pro',
  'Der Link gilt 14 Tage und einmal. Wer ihn annimmt, bekommt ein Pro-Konto, und du siehst sein POV.': 'The link works once and for 14 days. Whoever accepts it gets a Pro account, and you can watch their POV.',
  'Link erstellen': 'Create link',
  'angenommen von': 'accepted by',
  'abgelaufen': 'expired',
  'Zurückziehen': 'Withdraw',
  'Testmeldung gesendet - schau in deinen Kanal.': 'Test message sent - check your channel.',
  'Link erstellt - kopier ihn und schick ihn deinem Pro.': 'Link created - copy it and send it to your pro.',
  'Name des Pros (nur für dich)': 'Name of the pro (just for you)',
  'Pro-Einladung': 'Pro invite',
  'Diese Einladung gibt es nicht.': 'This invite does not exist.',
  'Frag den VIP, der dir den Link geschickt hat, nach einem neuen.': 'Ask the VIP who sent you the link for a new one.',
  'Diese Einladung wurde schon angenommen.': 'This invite has already been accepted.',
  'Diese Einladung ist abgelaufen.': 'This invite has expired.',
  'Du bist jetzt Pro.': 'You are a Pro now.',
  'Gleich geht es weiter zu deinem POV-Dashboard.': 'Taking you to your POV dashboard.',
  'lädt dich als Pro ein': 'invites you as a Pro',
  'Mit einem Pro-Konto teilst du dein Spiel live mit den VIPs, die du freigibst - nicht öffentlich und nicht über Twitch. Der einladende VIP darf von Anfang an zusehen; alles Weitere stellst du selbst ein.': 'With a Pro account you share your game live with the VIPs you approve - not public and not through Twitch. The VIP who invited you can watch from the start; you set up everything else yourself.',
  'Wird angenommen …': 'Accepting …',
  'Einladung annehmen': 'Accept invite',
  'Anmelden und annehmen': 'Sign in and accept',
  'Pros anmelden, ihr POV ansehen, Live-Meldungen auf deinem Discord': 'Sign up pros, watch their POV, live alerts on your Discord',
  'Nur für VIPs.': 'VIPs only.',
  'Diese Einladung lässt sich nicht zurückziehen.': 'This invite cannot be withdrawn.',
  'Verbinde erst dein Discord-Konto (Account → Discord).': 'Connect your Discord account first (Account → Discord).',
  'Diesen Server verwaltest du auf Discord nicht.': 'You do not manage this server on Discord.',
  'Diesen Kanal gibt es auf dem Server nicht.': 'This channel does not exist on the server.',
  'Der Server ist noch nicht eingerichtet - lade die Seite in einer Minute neu.': 'The server is not set up yet - reload the page in a minute.',
  'Erst anmelden.': 'Sign in first.',
  'Das ist deine eigene Einladung.': 'This is your own invite.',
  'Höchstens 20 offene Einladungen - zieh erst eine alte zurück.': 'At most 20 open invites - withdraw an old one first.',
  'Spielerwerte des Matches': 'Player stats of the match',
  'Eingesteckt': 'Taken',
  'Im Sturm': 'In storm',
  'Wiederbelebt': 'Revived',
  'Prognose für den nächsten Tag': 'Prediction for the next day',
  'Nach Tag 1 eines mehrtägigen Finales: wer das Turnier gewinnt, hochgerechnet aus den echten Zahlen des Tages (Punkte je Spiel ohne das beste Spiel, Siege, Top-10-Platzierungen), mit Begründung je Spieler. Für Europa entsteht sie nach dem Tag-1-Video von selbst.': 'After day 1 of a multi-day final: who wins the tournament, projected from the real numbers of the day (points per game without the best game, wins, top-10 finishes), with reasoning per player. For Europe it is created automatically after the day 1 video.',
  'Earnings-Zeitstrahl': 'Earnings timeline',
  'Chancen': 'Chances',
  'Inventar': 'Inventory',
  'Dein Dashboard': 'Your dashboard',
  'Melde dich an, um dein Dashboard zu sehen - mit deinem Konto oder deinem VIP-Schlüssel.': 'Sign in to see your dashboard - with your account or your VIP key.',
  'Dieser Bereich ist nur für den Admin.': 'This area is for the admin only.',
  'Hier entstehen Posts und Karten, bevor sie auf der Seite erscheinen.': 'This is where posts and maps are made before they appear on the site.',
  'Die Spieler-Ansicht ist noch in Arbeit: Bewegungen laufen von einem bekannten Ort zum nächsten, der Schild ist geschätzt, Munition fehlt noch und einige neue Waffen haben noch kein Bild.': 'The player view is still in progress: movement runs from one known position to the next, shield is estimated, ammo is still missing and some new weapons have no image yet.',
  'Sturm zieht': 'Storm moving',
  'Sturm in': 'Storm in',
  'Letzte Zone': 'Final zone',
  'Spieler antippen - auf der Karte oder hier.': 'Tap a player - on the map or here.',
  'Schild geschätzt aus getrunkenen Schilden und Schild-Treffern - das Replay führt ihn nicht.': 'Shield estimated from shields drunk and shield hits - the replay does not record it.',
  'Noch nichts aufgehoben.': 'Nothing picked up yet.',
  'Spieler auf der Karte antippen: Lebenspunkte, Inventar und Treffer.': 'Tap a player on the map: health, inventory and hits.',
  'Gespielter Tag (optional)': 'Played day (optional)',
  'Wer gewinnt das Finale? Die fünf besten Hochrechnungen nach dem ersten Tag - Punkte je Spiel ohne das beste Spiel, mit dem Schnitt des Felds gemischt. Leer: das Finale, das gerade auf seinen nächsten Tag wartet.': 'Who wins the final? The five best projections after the first day - points per game without the best game, blended with the field average. Empty: the final currently waiting for its next day.',
  'Name wie im Profil, z. B. Peterbot': 'Name as in the profile, e.g. Peterbot',
  'Preisgeld je Jahr seit 2019 aus Epics Auszahlungstabellen und den LAN-Preislisten - dieselben Zahlen wie in der Statistik.': 'Prize money per year since 2019 from Epic payout tables and the LAN prize lists - the same figures as in the statistics.',
  'nicht mitgezählt': 'not counted',
  'Spielern sind noch keinem Konto zugeordnet.': 'players are not yet matched to an account.',
  'am Boden': 'downed',
  'Werte je Spieler kommen aus den Server-Replays. Epic löscht sie nach 31 Tagen - für diesen Cup wurden sie nicht mehr gelesen.': 'Values per player come from the server replays. Epic deletes them after 31 days - for this cup they were not read in time.',
  'Die Replays dieses Spieltags werden gerade ausgewertet:': 'The replays of this match day are being analysed:',
  'Die Auswertung der Replays dieses Spieltags ist angefordert.': 'The analysis of the replays of this match day has been requested.',
  'Spiele mit Replay sind ausgewertet - die Spielertabelle wird gebaut …': 'games with a replay are analysed - building the player table …',
  'Letzter Schritt der Auswertung:': 'Last analysis step:',
  'Das dauert länger als üblich. Der Bau der Tabelle wurde neu angestoßen': 'This is taking longer than usual. The table build has been started again',
  '; die Seite aktualisiert sich selbst.': '; the page updates by itself.',
  'Das dauert meist nur wenige Minuten; die Seite aktualisiert sich selbst.': 'This usually takes only a few minutes; the page updates by itself.',
  'Für die': 'For the',
  'Spiele dieses Spieltags hat Epic keine Server-Replays geliefert - Werte je Spieler gibt es hier deshalb nicht. Die Werte je Team stehen unter Team Stats.': 'games of this match day Epic did not provide any server replays - so there are no values per player here. Team values are under Team Stats.',
  'Werte je Spieler stehen nur in den Replays - Epic zählt nur je Team (siehe Team Stats). Dieser Spieltag wird mit Vorrang gelesen; die Seite aktualisiert sich selbst.': 'Values per player only exist in the replays - Epic counts per team only (see Team Stats). This match day is read with priority; the page updates by itself.',
  'Team je Spiel': 'Team per match',
  'Werte je Spieler stehen nur in den Replays - für diesen Cup liegen sie noch nicht vor. Epic zählt Punkte, Eliminierungen und Zeit je Team (rechts).': 'Values per player only exist in the replays - they are not available for this cup yet. Epic counts points, eliminations and time per team (right).',
  'Noch keine Runde gespielt - dein Stand erscheint nach der ersten Runde.': 'No round played yet - your standing appears after the first round.',
  'Zuletzt neu geladen:': 'Last reloaded:',
  'Bestenliste, Matches und Statistik auf den neuesten Stand bringen': 'Bring leaderboard, matches and stats up to date',
  'Fragen, Ideen oder etwas funktioniert nicht? Schreib mir auf Discord oder per E-Mail - ich antworte so schnell ich kann.': 'Questions, ideas or something not working? Write to me on Discord or by email - I will reply as fast as I can.',
  'Der schnellste Weg - auch für Zugänge und VIP.': 'The fastest way - also for access and VIP.',
  'Für alles, was länger wird.': 'For anything that takes longer.',
  'Du kannst mir gern auf Deutsch oder Englisch schreiben.': 'Feel free to write to me in German or English.',
  'Per Discord oder E-Mail erreichst du den Betreiber': 'Reach the operator on Discord or by email',
  'In dieser Auswertung hat niemand allein Punkte geholt.': 'Nobody won points alone in this analysis.',
  'An diesem Spieltag laufen tausende Lobbys; Epic nennt je Lobby nur die Teams der Bestenliste. Hier erscheinen nur Lobbys mit mindestens 60 bekannten Spielern oder eigenem Replay.': 'Thousands of lobbies run on this match day, and Epic only names the teams of the leaderboard for each lobby. Only lobbies with at least 60 known players or their own replay appear here.',
  'An diesem Spieltag laufen tausende Lobbys; Epic nennt je Lobby nur die Teams der Bestenliste. Hier erscheinen nur Lobbys, deren Spieler fast alle bekannt sind, oder mit eigenem Replay.': 'Thousands of lobbies run on this match day, and Epic only names the teams of the leaderboard for each lobby. Only lobbies whose players are almost all known, or that have their own replay, appear here.',
  'Lobbys mit weniger als 80 bekannten Spielern sind ausgeblendet.': 'lobbies with fewer than 80 known players are hidden.',
  'Lobbys sind ausgeblendet, weil Epic zu wenige ihrer Spieler nennt.': 'lobbies are hidden because Epic names too few of their players.',
  'Plätze — zu ihnen hat Epic keinen Eintrag geliefert, obwohl das ganze Feld geladen ist. Die Match-ID oben ist vollständig.': 'places — Epic delivered no record for them, even though the whole field is loaded. The match ID above is complete.',
  'Spieltag mit Karte': 'Match day with a map',
  'Jeder Landepunkt mit Spielern aus einem Land trägt dessen Flagge; stehen mehrere Länder darauf, bleibt er dunkel (rot, wo mehrere Teams landen).': 'Every landing spot with players from one country carries its flag; if several countries land there it stays dark (red where several teams land).',
  'Karte wird geladen …': 'Loading the map …',
  'Spieltag wählen — dann erscheint die Karte hier.': 'Pick a match day - the map appears here.',
  'unter „Keys and tokens“ — die App braucht das Recht „Read and write“, das Zugriffstoken muss danach neu erzeugt werden.': 'under "Keys and tokens" - the app needs "Read and write" permission, and the access token must be regenerated afterwards.',
  'Automatisch auf X posten': 'Post to X automatically',
  'an': 'on',
  'aus': 'off',
  'Es fehlen noch Schlüssel (X · App und X · Konto).': 'Keys are still missing (X · App and X · Account).',
  'Nach jedem beendeten Spieltag geht der fertige Ergebnis-Post (Text mit @-Konten und das Bild der Besten) von selbst auf X, wenn der Schalter an ist. Europa bekommt auch die Opens, die anderen Regionen nur die Finals. Der Beitrag steht außerdem wie bisher in #admin-posts.': 'After every finished match day the ready-made result post (text with @ handles and the picture of the best players) goes to X by itself while the switch is on. Europe also gets the opens, the other regions only the finals. The post also appears in #admin-posts as before.',
  'Ausschalten': 'Turn off',
  'Einschalten': 'Turn on',
  'Plakate': 'Posters',
  'Ein Bild für den Beitrag: ein Spieler oder Team mit allen Zahlen, die Standings, das Finale oder die Top 5. Die Zahlen sind die der Cup-Seiten und der Statistik.': 'One image for the post: a player or team with all the numbers, the standings, the final or the top 5. The numbers are the ones from the cup pages and the statistics.',
  'Spieltage — mehrere werden zusammengerechnet': 'Days - several are added together',
  'Noch kein Spieltag gespielt.': 'No day has been played yet.',
  'Preisgeld (optional)': 'Prize money (optional)',
  'Spieler oder Team': 'Player or team',
  'Plakat wird gezeichnet …': 'Drawing the poster …',
  'Das Plakat erscheint hier.': 'The poster appears here.',
  'Cup, Region und mindestens einen Spieltag wählen — dann erscheint das Plakat hier.': 'Pick a cup, a region and at least one day - the poster appears here.',
  'zeichnet …': 'drawing …',
  'Herunterladen': 'Download',
  'Text zum Beitrag': 'Text for the post',
  'Die X-Konten stehen im Text, wo sie gepflegt sind — vor dem Posten kurz prüfen.': 'The X accounts are in the text where they are maintained - check them before posting.',
  'Text kopiert': 'Text copied',
  'Welt': 'World',
  'Top 5': 'Top 5',
  'Für alle freigeben': 'Share with everyone',
  'Jeder, der auf CompHub angemeldet ist, darf dein POV ansehen — nicht nur die angehakten VIPs. Nicht Angemeldete sehen es nie.': 'Everyone signed in on CompHub can watch your POV - not just the VIPs you ticked. People who are not signed in never see it.',
  'Diese Tierlist wirklich löschen?': 'Really delete this tier list?',
  'Das lässt sich nicht rückgängig machen.': 'This cannot be undone.',
  'Ansicht': 'View',
  'Für diese Region führt Epic gerade keine Auszahlungstabelle - sobald das Finale feststeht, steht das Preisgeld hier.': 'Epic is not listing a payout table for this region right now - once the final is set, the prize money will appear here.',
  'Quelle: Epics Auszahlungstabelle des Finales. Bei Solos zählt jeder Platz für einen Spieler.': 'Source: Epic payout table of the final. In solos, each place is one player.',
  'Eigene Seite öffnen': 'Open own page',
  'Foto gespeichert - es liegt dauerhaft im GitHub-Archiv.': 'Photo saved - it is stored permanently in the GitHub archive.',
  'noch kein Konto': 'no account yet',
  'unten ein Konto anlegen': 'create one below',
  'Zugang nur mit Schlüssel': 'Access with a key only',
  'Bild und Name speichern': 'Save picture and name',
  'Du bist mit dem VIP-Schlüssel drin, nicht mit einem Konto. Bild und Name speicherst du oben schon jetzt; mit einem Konto kommen E-Mail, Passwort und die Epic-Verknüpfung dazu. Dein Schlüssel und deine Rechte bleiben.': 'You are in with the VIP key, not with an account. You can already save your picture and name above; an account adds email, password and the Epic link. Your key and your rights stay.',
  'Der Server hat gerade nicht geantwortet (vielleicht startet er neu) - bitte in einer Minute noch einmal.': 'The server did not answer just now (it may be restarting) - please try again in a minute.',
  'Die Liste der Finals lässt sich gerade nicht laden.': 'The list of finals cannot be loaded right now.',
  'Zu diesem Finale gibt es noch kein Feld.': 'There is no field for this final yet.',
  'Das Feld lässt sich gerade nicht laden.': 'The field cannot be loaded right now.',
  'Anklicken oder in die Reihenfolge ziehen': 'Click or drag into your ranking',
  'MVP entfernen': 'Remove MVP',
  'Als MVP wählen': 'Pick as MVP',
  'war': 'was',
  'Aus der Reihenfolge nehmen': 'Remove from the ranking',
  'Spieler hierher ziehen oder anklicken': 'Drag a player here or click one',
  'Zum Kopieren:': 'To copy:',
  'Call the Final': 'Call the Final',
  'Tippe das Finale: ziehe die Spieler in deine Reihenfolge, wähle deinen MVP und sieh dir daneben die Landepunkte auf der Karte an.': 'Call the final: drag the players into your ranking, pick your MVP and check the landing spots on the map next to it.',
  'Gerade steht kein Finale an, das sich tippen lässt. Sobald Epic das nächste Feld veröffentlicht, erscheint es hier.': 'No final is open for predictions right now. As soon as Epic publishes the next field, it will show up here.',
  'getippt': 'predicted',
  'Im Konto gespeichert': 'Saved to your account',
  'Gespeichert …': 'Saving …',
  'Im Browser gespeichert - mit einem Konto auch auf anderen Geräten': 'Saved in this browser - with an account also on other devices',
  'Dein Tipp': 'Your prediction',
  'Sortierung': 'Sort order',
  'Nach Platz': 'By place',
  'Nach Land': 'By country',
  'Zu diesem Finale gibt es noch keine Landepunkte - du kannst trotzdem schon tippen.': 'There are no landing spots for this final yet - you can predict anyway.',
  'Das Feld dieses Finales steht noch nicht fest - es füllt sich, sobald die Qualifikation durch ist.': 'The field of this final is not set yet - it fills up as soon as qualification is over.',
  'Teilen': 'Share',
  'Alles leeren?': 'Clear everything?',
  'Rückgängig machen': 'Undo',
  'Wähle links mit dem Stern, wer dein MVP ist.': 'Use the star on the left to pick your MVP.',
  'genau richtig': 'exactly right',
  'höchstens drei Plätze daneben': 'within three places',
  'Plätze Abstand': 'places off',
  'Selbst tippen': 'Predict yourself',
  'Prognose des Betreibers': 'Operator prediction',
  'Alle Stufen, Spieler und Karte': 'All stages, players and map',
  'Fotos an - zum Ausschalten klicken': 'Photos on - click to turn off',
  'Fotos aus - zum Einschalten klicken': 'Photos off - click to turn on',
  'Mit Solo-Werten vergleichen': 'Compare with solo values',
  'Zählung': 'Counting',
  'Zusammen gespielt': 'Played together',
  'Solo-Werte': 'Solo values',
  'Jeder Spieler mit allen seinen Spieltagen - Werte je Spieler, auch wenn er mit anderen gespielt hat.': 'Every player with all of their match days - values per player, even when they played with others.',
  'Nur Spieltage, an denen alle zusammen gespielt haben.': 'Only match days on which everyone played together.',
  'Keiner dieser Spieler ist im gewählten Zeitraum angetreten.': 'None of these players took part in the selected period.',
  'Runde 1': 'Round 1',
  'Runde 2': 'Round 2',
  'Runde 3': 'Round 3',
  'Fast Track': 'Fast Track',
  'LCQ': 'LCQ',
  'Last Chance Lobby': 'Last Chance Lobby',
  'Spieler je Tag': 'players per day',
  'noch keine Punkte': 'no points yet',
  'live': 'live',
  'sofort durch': 'instant qualify',
  'je Heat': 'per heat',
  'Von Epic gesetzt - ohne Marke': 'Seeded by Epic - no token',
  'aus dem Fast Track': 'from the Fast Track',
  'aus den Heats': 'from the Heats',
  'aus der Last Chance Lobby': 'from the Last Chance Lobby',
  'Du bist hier': 'You are here',
  'Mit einem verknüpften Epic-Konto siehst du, wo du auf dem Weg stehst.': 'Sign in with a linked Epic account to see where you are on the path.',
  'Die Suche hat nicht geklappt.': 'The search did not work.',
  'Dein Konto steht in keiner Bestenliste dieser Region.': 'Your account is not on any leaderboard in this region.',
  'Dein Konto steht in keiner Liste ab Runde 3 (Top 1.000).': 'Your account is not on any list from Round 3 on (Top 1,000).',
  'Runde 1 und 2 und die Last Chance auch durchsuchen': 'Search Rounds 1 and 2 and the Last Chance too',
  'Der Plan wird geladen …': 'Loading the plan …',
  'Der Plan lässt sich gerade nicht laden.': 'The plan cannot be loaded right now.',
  'Vorbei oder kommt': 'Finished or upcoming',
  'Marke von Epic': 'Epic token',
  'Von Epic gesetzt (ohne Marke)': 'Seeded by Epic (no token)',
  'Ins Finale': 'Into the finals',
  'Jeder Pfeil ist eine Epic-Marke: die Belohnung einer Runde ist die Zugangsbedingung der nächsten. Die Zahlen stammen aus Epics Bestenlisten und Auszahlungstabellen.': 'Every arrow is an Epic token: the reward of one round is the entry requirement of the next. The numbers come from the Epic leaderboards and payout tables.',
  'Zahlen aus Epics Bestenlisten und Auszahlungstabellen. Gibt Epic nur die ersten 10.000 Plätze einer Liste heraus, ist die Spielerzahl daraus abgeleitet (ca.). Runde 1 zählt beide Tage zusammen; die Schwelle nach zwei Tagen lässt sich aus den Tageslisten nicht sicher bestimmen, deshalb steht dort die Spielerzahl je Tag. Gesetzt: Epic füllt die Heats auf 200 Plätze - Qualifier 2, Runde 3 stellt die Plätze, die der Fast Track übrig lässt.': 'Numbers from the Epic leaderboards and payout tables. Epic only releases the first 10,000 places of a list, so larger player counts are derived from it (approx.). Round 1 adds up both days; the cut after two days cannot be determined reliably from the daily lists, so the player count per day is shown instead. Seeded: Epic fills the Heats to 200 places - Qualifier 2, Round 3 supplies the places the Fast Track leaves over.',
  'Was soll das Video zeigen?': 'What should the video show?',
  'Der letzte Cup': 'The latest cup',
  'Top 5 Spieler': 'Top 5 players',
  'Ein Spieler im Rückblick': 'One player in review',
  'Die fünf Ersten des Cups, der zuletzt zu Ende ging - wie jeden Morgen von selbst.': 'The top five of the cup that finished last - as every morning on its own.',
  'Europa (EU)': 'Europe (EU)',
  'Brasilien': 'Brazil',
  'Asien': 'Asia',
  'Mittlerer Osten': 'Middle East',
  'Ozeanien': 'Oceania',
  'Wonach?': 'Ranked by',
  'Team-Eliminierungen': 'Team eliminations',
  'Die besten fünf der Statistik-Seite für diese Auswahl - jeder mit einer Zeile, wieso er dort steht (Zahlen und wo er sonst weit oben liegt).': 'The best five of the statistics page for this selection - each with one line on why they are there (numbers and where else they rank high).',
  'Die fünf besten Platzierungen des Spielers in diesem Jahr, mit Cup und Datum, dazu seine Bilanz und das neueste Ergebnis.': 'The five best placements of the player this year with cup and date, plus the record and the latest result.',
  'Video bauen': 'Build video',
  'Bitte einen Spielernamen eintragen.': 'Please enter a player name.',
  'Das Jahr gibt es in den Statistiken nicht.': 'That year is not in the statistics.',
  'Diese Region gibt es nicht.': 'That region does not exist.',
  'Diese Liste gibt es nicht.': 'That list does not exist.',
  'Diese Art Video gibt es nicht.': 'That kind of video does not exist.',
  'Im Stream-Titel suchen … (Enter = eigener Filter)': 'Search the stream title ... (Enter = own filter)',
  'Umschalt (Shift) gedrückt: mehrere Filter zugleich': 'Hold Shift to pick several filters at once',
  'alle löschen': 'clear all',
  'Gilt in den angehakten Ordnern': 'Applies to the ticked folders',
  'Gilt in allen Ordnern': 'Applies to all folders',
  'Alle, die gerade senden und diesen Titel haben, zur Wand hinzufügen - die Wand bleibt, wie sie ist': 'Add everyone who is live with this title to the wall - the wall stays as it is',
  'POVs deines Teams': 'Your team POVs',
  'Hier stellst du ein, welche VIPs das POV deiner Spieler sehen dürfen - auch wenn sie selbst nicht streamen. Gesendet wird vom Spieler: im Browser unter „POV“, mit dem Windows-Programm CompHub POV oder automatisch, sobald er in einem Discord-Sprachkanal streamt. Das Bild sehen nur die, die du freigibst.': 'Here you set which VIPs may watch your players POV - even if they do not stream themselves. The player sends it: in the browser under POV, with the Windows program CompHub POV, or automatically as soon as they stream in a Discord voice channel. Only the people you approve can see the picture.',
  'Maximal': 'Maximum',
  'Namensbanner': 'Name banner',
  'Wer es sehen darf': 'Who may watch',
  'Noch kein Spieler deines Kaders hat ein Pro-Konto mit verknüpftem Epic-Konto. Sobald der Admin eines freischaltet, erscheint sein POV hier.': 'No player in your roster has a pro account with a linked Epic account yet. As soon as the admin enables one, their POV shows up here.',
  'Ohne Pro-Konto (können noch nicht senden):': 'Without a pro account (cannot send yet):',
  'Dieses POV gehört nicht zu deiner Organisation.': 'This POV does not belong to your organization.',
  'FNCS · Antwerpen · 26.–27.09.2026': 'FNCS · Antwerp · 26-27 Sep 2026',
  'Die FNCS Global Championship an einem Ort: Overlays für deinen Stream, das Feld, die Karte, der Tipp auf den Ausgang und das Preisgeld.': 'The FNCS Global Championship in one place: overlays for your stream, the field, the map, the prediction and the prize pool.',
  'der ersten 200 der Power Rankings spielten in diesem Cup mit': 'of the first 200 of the Power Rankings played in this cup',
  'davon kamen nicht weiter': 'of them did not advance',
  'Spieltage gelesen': 'game days read',
  'Weiter kommen die ersten (leer: laut Epic)': 'The first ones advance (empty: per Epic)',
  'Tweet zur Ankündigung': 'Announcement tweet',
  'Titel wählen, Spieler markieren, kopieren': 'Pick a title, tag players, copy',
  'Wen markieren?': 'Who to tag?',
  'Streamer': 'Streamer',
  'Zu den Spielern im Feld ist noch kein X-Konto gepflegt - im Spielerprofil lässt es sich eintragen.': 'No X account is on file for the players in the field yet - it can be added in the player profile.',
  'Vorgeschlagen werden die Besten des Feldes mit gepflegtem X-Konto; Streamer sind markiert, sie teilen so etwas gern.': 'Suggested are the best players of the field with an X account on file; streamers are marked - they like to share this.',
  'Fertiger Tweet': 'Finished tweet',
  'Tweet kopieren': 'Copy tweet',
  'Das Bild kommt über den Screenshot-Knopf.': 'The image comes from the screenshot button.',
  'Kommende Finals': 'Upcoming finals',
  'Vergangene Finals': 'Past finals',
  'Der Turnierkatalog antwortet gerade nicht - das heißt nicht, dass kein Finale ansteht. Bitte gleich noch einmal versuchen.': 'The tournament catalog is not answering right now - that does not mean no final is coming up. Please try again in a moment.',
  'Noch einmal laden': 'Load again',
  'Es liegt noch kein vergangenes großes Finale vor.': 'There is no past big final yet.',
  'Mit Bildern': 'With pictures',
  'Ohne Bilder': 'No pictures',
  'Spieler mit Fotos oder nur mit Namen anzeigen': 'Show players with photos or with names only',
  'GitHub hat sein Stundenlimit erreicht - das Video lässt sich gerade nicht starten.': 'GitHub has reached its hourly limit - the video cannot be started right now.',
  'Wieder frei ab': 'Available again at',
  'GitHub antwortet gerade nicht.': 'GitHub is not answering right now.',
  'Auf dem Server fehlt GITHUB_TOKEN.': 'The server is missing its GITHUB_TOKEN.',
  'Dafür brauchst du Admin-Rechte.': 'You need admin rights for this.',
  'Die Anmeldung lässt sich gerade nicht prüfen - die Ablage antwortet nicht. Gleich noch einmal versuchen.': 'Sign-in cannot be checked right now - the storage is not answering. Try again in a moment.',
  'Das Video wird gerade gebaut': 'The video is being built right now',
  'Das Video steht in der Warteschlange': 'The video is waiting in the queue',
  'min': 'min',
  'Gebaut wird auf dem Server - du kannst die Seite schließen, neu laden oder wechseln. Das Video steht hier, sobald es fertig ist.': 'It is built on the server - you can close, reload or leave this page. The video shows up here as soon as it is done.',
  'Protokoll ansehen': 'View log',
  'Der letzte Lauf ist fehlgeschlagen.': 'The last run failed.',
  'Das neue Video ist fertig.': 'The new video is ready.',
  'Der Lauf ist fehlgeschlagen - das Protokoll zeigt, woran es lag.': 'The run failed - the log shows why.',
  'Es läuft schon eine Erstellung - hier siehst du ihren Stand.': 'A build is already running - you can follow it here.',
  'Gestartet - in etwa zehn Minuten ist das Video hier. Du kannst die Seite schließen.': 'Started - the video will be here in about ten minutes. You can close the page.',
  'keine Verbindung': 'no connection',
  'live mit diesem Titel': 'live with this title',
  'Auf die Wand': 'To the wall',
  'Die Wand durch alle ersetzen, die diesen Cup im Titel haben': 'Replace the wall with everyone who has this cup in the title',
  'mit Konto': 'with account',
  'ohne Konto': 'without account',
  'Organisationen anlegen und pflegen': 'Create and manage organisations',
  'kein Konto zugeordnet': 'no account assigned',
  'Organisationen ohne Konto': 'Organisations without account',
  'Noch keine Organisation hat ein Konto. Öffne das Konto der Person und wähle im Feld „Esports-Team“ die Organisation.': 'No organisation has an account yet. Open the account of the person and pick the organisation in the field Esports team.',
  'Das tägliche Video zum Herunterladen': 'The daily video to download',
  'Promotion': 'Promotion',
  'TikTok-Videos': 'TikTok videos',
  'Jeden Morgen entsteht von selbst ein kurzes Hochformat-Video mit den fünf Ersten des letzten Cups - englische Stimme, Musik, Untertitel. Hier lädst du es herunter und kopierst den Text; hochgeladen wird von Hand.': 'Every morning a short vertical video with the top five of the latest cup is made automatically - English voice, music, subtitles. Download it here and copy the text; you upload it by hand.',
  'Jetzt ein neues bauen': 'Build a new one now',
  'Die Liste ließ sich nicht laden.': 'The list could not be loaded.',
  'startet …': 'starting ...',
  'Gestartet - in etwa zehn Minuten ist das Video hier.': 'Started - the video will be here in about ten minutes.',
  'Noch kein Video da. Der erste Lauf kommt morgen früh - oder du startest ihn oben.': 'No video yet. The first run comes tomorrow morning - or start it above.',
  'Video herunterladen': 'Download video',
  'Cup-Seite': 'Cup page',
  'Gesperrt': 'Blocked',
  'Konten filtern': 'Filter accounts',
  'Normale Nutzer': 'Normal users',
  'Von mir erzeugt': 'Created by me',
  'Selbst registriert, ohne VIP, Rolle oder Organisation.': 'Registered themselves, without VIP, role or organisation.',
  'Mit laufendem VIP (Streamer und Creator).': 'With an active VIP (streamers and creators).',
  'Profis - sie teilen ihr POV und tragen sich auf den Karten ein.': 'Pros - they share their POV and put themselves on the maps.',
  'Dürfen die Bereiche, die du angehakt hast.': 'May use the areas you ticked.',
  'Dürfen alles.': 'May do everything.',
  'Konten, die eine Organisation verwalten (Kader, Farbe).': 'Accounts that manage an organisation (roster, colour).',
  'Zugänge mit Schlüssel, die du selbst angelegt hast (ohne Registrierung).': 'Access keys you created yourself (no registration).',
  'Gesperrte Konten und stillgelegte Zugänge.': 'Blocked accounts and deactivated accesses.',
  'Jedes Konto und jeder Zugang.': 'Every account and every access.',
  'In dieser Gruppe ist niemand (oder niemand passt zur Suche).': 'Nobody is in this group (or nobody matches the search).',
  'Saison-Rückblick': 'Season recap',
  'Rückblick als Bild': 'Recap as image',
  'Das Bild ließ sich nicht zeichnen.': 'The image could not be drawn.',
  'Das Bild ließ sich nicht speichern.': 'The image could not be saved.',
  'Alle Regionen: Qualifizierte, Heats, Last Chance, Finale und die Karte jedes Spieltags': 'All regions: qualified players, heats, Last Chance, finals and the map of every match day',
  'Die neue Adresse gilt erst, wenn du in der Mail, die dorthin geht, auf den Knopf klickst.': 'The new address only counts once you click the button in the email sent to it.',
  'Wartet auf die Bestätigung:': 'Waiting for confirmation:',
  'neue E-Mail-Adresse': 'new email address',
  'Passwort zur Bestätigung': 'password to confirm',
  'Adresse ändern': 'Change address',
  'Anderes Epic-Konto verbinden': 'Connect another Epic account',
  'Mit Epic bestätigen': 'Confirm with Epic',
  'Diese Adresse sieht nicht richtig aus.': 'This address does not look right.',
  'Das Passwort stimmt nicht.': 'The password is wrong.',
  'Zu dieser Adresse gibt es schon ein Konto.': 'There is already an account for this address.',
  'Das ist schon deine Adresse.': 'That is already your address.',
  'Die Mail ist an die neue Adresse unterwegs. Die Adresse wechselt, sobald du dort auf den Knopf klickst.': 'The email is on its way to the new address. It switches as soon as you click the button there.',
  'kein @-Konto': 'no @ handle',
  'kein Land': 'no country',
  'Land suchen …': 'Search country …',
  'Speichern und weiter': 'Save and next',
  'Früher aufgetreten als': 'Previously played as',
  'Spieler wählen': 'Choose a player',
  'Links einen Spieler anklicken. Tipp: den Filter „ohne Flagge“ setzen und mit „Speichern und weiter“ der Reihe nach durchgehen.': 'Click a player on the left. Tip: set the filter “no flag” and work through them one by one with “Save and next”.',
  'Passwort ist gesetzt': 'set',
  'E-Mail': 'Email',
  'bestätigt': 'confirmed',
  'nicht verbunden': 'not connected',
  'von Epic bestätigt': 'confirmed by Epic',
  'vom Betreiber zugewiesen': 'assigned by the operator',
  'noch keines': 'none yet',
  'Abmelden beendet nur diese Sitzung.': 'Signing out only ends this session.',
  'Bekannte Spieler, die nicht weitergekommen sind': 'Notable players who did not advance',
  'Weiter kommen die ersten': 'Advancing: the first',
  'Suche läuft …': 'Searching …',
  'der ersten 150 der Power Rankings spielten mit': 'of the Power Rankings top 150 played',
  'davon hinter der Linie': 'of them behind the line',
  'Namen im Text': 'Names in the text',
  'Mit X-Konto': 'With X handle',
  'Nur der Name': 'Name only',
  'für': 'for',
  'Schnitt der letzten Ausgaben': 'Average of the last editions',
  'Match-Seite öffnen': 'Open match page',
  '— kein Land —': '— no country —',
  'Karte fertigstellen': 'Finish the map',
  'nur Division, Performance, Finals und FNCS': 'only Division, Performance, Finals and FNCS',
  'Im Stream-Titel suchen …': 'Search the stream title …',
  'gerade vorbei': 'just ended',
  'Folge CompHub auf X': 'Follow CompHub on X',
  'Cup-Ergebnisse, Power Rankings und Neuigkeiten von CompHub.': 'Cup results, power rankings and news from CompHub.',
  'Auf X folgen': 'Follow on X',
  'Cup — die nächsten Spieltage': 'Cup — the next match days',
  'Cup — was gerade läuft': 'Cup — what is running right now',
  'In den nächsten Tagen steht kein passender Cup an.': 'No matching cup is coming up in the next few days.',
  'Gerade läuft kein passender Cup. Die Liste füllt sich von selbst, sobald einer startet — das Overlay in OBS musst du dafür nicht anfassen.': 'No matching cup is running right now. The list fills itself as soon as one starts — you do not have to touch the overlay in OBS for that.',
  'nur FNCS, Cash Cups und Performance Cups': 'only FNCS, Cash Cups and Performance Cups',
  'auch Spieltage der letzten sieben Tage': 'also match days of the last seven days',
  'gleich': 'soon',
  'nur was läuft': 'only what is running',
  'auch die letzte Woche zeigen': 'show the last week too',
  'Gerade läuft kein passender Cup. Schalte den Filter „Nur FNCS, Cash und Performance“ aus, um auch Ranked, Reload, Mobile und Arenas zu sehen, oder zeig die letzte Woche.': 'No matching cup is running right now. Switch off the filter "Only FNCS, Cash and Performance" to also see Ranked, Reload, Mobile and Arenas, or show the last week.',
  'In diesem Cup spielen Teams. Das Banner zeigt die Werte des Teams und trägt dafür die Zeile „Team stats“.': 'Teams play in this cup. The banner shows the stats of the team and carries the line "Team stats" for it.',
  'Solo': 'Solo',
  'Akzentfarbe': 'Accent color',
  'Team-Karte': 'Team card',
  'Foto, Name und Zahlen in einer Karte — wie beim Duo.': 'Photo, name and numbers in one card — like the duo.',
  'Leiste': 'Bar',
  'Ein Spieler, schräg geschnitten, mit TOP, PTS und GAMES in der Akzentfarbe.': 'One player, cut at an angle, with TOP, PTS and GAMES in the accent color.',
  'wie die Vorlage': 'like the template',
  'Dieser Spieltag bleibt fest': 'This match day stays fixed',
  'Die Adresse bleibt gültig, auch wenn der Cup vorbei ist — sie zeigt dann die letzten Zahlen.': 'The address stays valid even when the cup is over — it then shows the last numbers.',
  'Folgt dem laufenden Cup der Region': 'Follows the running cup of the region',
  'Für ein Overlay, das du jede Woche weiter benutzt: es springt von selbst auf den nächsten Spieltag.': 'For an overlay you keep using every week: it jumps to the next match day by itself.',
  'Gespeichert werden Spieltag, Spieler und Aussehen. Die Adresse bleibt gültig und zeigt nach dem Cup seine letzten Zahlen.': 'The match day, players and look are saved. The address stays valid and shows the last numbers after the cup.',
  'OBS · Browser-Quelle': 'OBS · browser source',
  'Such dir die Art aus. Die Adresse in OBS bleibt immer dieselbe — was du einstellst, ist im Stream nach wenigen Sekunden zu sehen.': 'Pick the kind. The address in OBS always stays the same — what you set shows up in the stream within seconds.',
  'Beispielwerte': 'Example values',
  'Spieler, Duo oder Trio mit Foto und den Werten ihres Teams — als Karte oder als schräge Leiste.': 'Player, duo or trio with photo and the stats of their team — as a card or as an angled bar.',
  'Die vordersten Plätze eines laufenden Cups — live, mit Seitenwechsel.': 'The top places of a running cup — live, with page switching.',
  'Ein Countdown bis zum Start des Spieltags — mit dem Namen des Cups.': 'A countdown to the start of the match day — with the name of the cup.',
  'Wie viele Punkte es zum Weiterkommen braucht — geschätzt aus früheren Ausgaben, daneben der Stand von jetzt.': 'How many points it takes to advance — estimated from earlier editions, next to the standing right now.',
  'Offspawns, 1v1, 2v2 und alles andere — Stand von Hand, Titel frei.': 'Offspawns, 1v1, 2v2 and everything else — score by hand, free title.',
  'Solo, Duo oder Trio': 'Solo, duo or trio',
  'Karte oder Leiste': 'Card or bar',
  'Farben und Deckkraft': 'Colors and opacity',
  'Seitenwechsel': 'Page switching',
  'Aussehen je Turnierreihe': 'Look per tournament series',
  'Fotos und Marke': 'Photos and brand',
  'Eine Zeile oder zwei': 'One line or two',
  'Text davor': 'Text in front',
  'Farbe und Schrift': 'Color and font',
  'Platz der Linie': 'Place of the line',
  'Namen und Stand': 'Names and score',
  'Art wählen, Cup wählen, Aussehen einstellen und speichern.': 'Pick the kind, pick the cup, set the look and save.',
  'Du bekommst eine Adresse. Sie bleibt immer dieselbe, auch wenn du später etwas änderst.': 'You get an address. It always stays the same, even if you change something later.',
  'In OBS einfügen': 'Paste into OBS',
  'Quelle „Browser“ hinzufügen und die Adresse eintragen. Mehr musst du nie anfassen.': 'Add a "Browser" source and enter the address. That is all you ever have to touch.',
  'Ein Countdown bis zum Start des Spieltags. Danach zählt er auf Wunsch die Zeit seit dem Start weiter — oder verschwindet.': 'A countdown to the start of the match day. After that it can keep counting the time since the start — or disappear.',
  'Nach dem Start': 'After the start',
  'Zeit seit dem Start': 'Time since the start',
  'Verschwinden': 'Disappear',
  'Überschrift nach dem Start': 'Heading after the start',
  'Automatisch aus dem Cup': 'Automatic from the cup',
  'Von Hand': 'By hand',
  'Der Platz, bis zu dem es weitergeht — bei einem Divisional-Finale etwa Top 50.': 'The place up to which it advances — at a Divisional final about Top 50.',
  'Gezählt wird, wer in der nächsten Runde desselben Cups antritt. Ist das nicht bekannt, stell es von Hand ein.': 'It counts who plays in the next round of the same cup. If that is not known, set it by hand.',
  'Zuschlag auf die Schätzung': 'Surcharge on the estimate',
  'Teams und Stand': 'Teams and score',
  'Gib den Teams einen Namen, such ihre Fotos und zähl den Stand mit + und −. Ist das Overlay einmal gespeichert, steht jeder Klick sofort im Stream.': 'Name the teams, search their photos and count the score with + and -. Once the overlay is saved, every click shows up in the stream right away.',
  'Such dir einen fertigen Look aus — ein Klick, und die Vorschau oben zeigt ihn. Die Farben der Teams kannst du im nächsten Schritt einzeln ändern.': 'Pick a ready-made look - one click and the preview above shows it. You can change the team colours one by one in the next step.',
  'Optional: Farben, Größe, Breite und Schärfe. Wer mit der Vorlage zufrieden ist, geht gleich weiter.': 'Optional: colours, size, width and sharpness. If the template is fine, just move on.',
  'Gib dem Overlay einen Namen, speichere es und kopiere die Adresse für OBS. Danach schaltet jeder Klick auf + und − den Stand direkt im Stream.': 'Give the overlay a name, save it and copy the address for OBS. After that every click on + and - changes the score in the stream directly.',
  'Schwarz mit weißen Namen — das gewohnte Bild.': 'Black with white names - the familiar look.',
  'Blau gegen Rot': 'Blue vs red',
  'Jedes Team in seiner Farbe — gut für 1v1 und 2v2.': 'Each team in its own colour - good for 1v1 and 2v2.',
  'Beide Namen in Gold auf Schwarz.': 'Both names in gold on black.',
  'Große Schrift, runde Ecken — für Offspawns, die man aus der Ferne lesen soll.': 'Large type, round corners - for offspawns you should be able to read from a distance.',
  'Sauber': 'Clean',
  'Anthrazit, fast deckend, schlichte Ecken.': 'Charcoal, almost solid, plain corners.',
  'Gewählt': 'Selected',
  'Neues Overlay beginnen': 'Start a new overlay',
  'Deine Adresse für OBS': 'Your address for OBS',
  'In OBS bei „Quellen“ auf + klicken und „Browser“ wählen.': 'In OBS click + under Sources and choose Browser.',
  'Die Adresse oben bei „URL“ einfügen.': 'Paste the address above into URL.',
  'Breite 1920 und Höhe 1080 eintragen, den Hintergrund lässt du, wie er ist.': 'Enter width 1920 and height 1080, leave the background as it is.',
  'Fertig. Was du hier später änderst, ist im Stream nach wenigen Sekunden zu sehen — die Adresse bleibt dieselbe.': 'Done. Whatever you change here later shows up in the stream within seconds - the address stays the same.',
  'Speichere das Overlay, dann bekommst du hier die Adresse für OBS.': 'Save the overlay and the address for OBS appears here.',
  'Was zeigen': 'What to show',
  'Vorlage': 'Template',
  'Feinschliff': 'Fine tuning',
  'Wähle den Cup und die Plätze, die im Overlay stehen sollen.': 'Pick the cup and the places that should appear in the overlay.',
  'Such dir einen fertigen Look aus — ein Klick, und die Vorschau oben zeigt ihn. Feinheiten stellst du im nächsten Schritt ein, wenn du willst.': 'Pick a ready-made look - one click and the preview above shows it. Fine details come in the next step, if you want them.',
  'Optional: Überschrift, Farben, Größe, Blättern und Ein- und Ausblenden. Wer mit der Vorlage zufrieden ist, geht gleich weiter.': 'Optional: heading, colours, size, paging and showing and hiding. If the template is fine, just move on.',
  'Gib dem Overlay einen Namen, speichere es und kopiere die Adresse für OBS.': 'Give the overlay a name, save it and copy the address for OBS.',
  'Welche Plätze': 'Which places',
  'oder von': 'or from',
  'Klassisch': 'Classic',
  'Schwarz mit Gold — das gewohnte Bild.': 'Black with gold - the familiar look.',
  'Dunkles Blau mit hellblauem Akzent, etwas runder.': 'Dark blue with a light blue accent, slightly rounder.',
  'Schmal und klein — für die Ecke des Bildes.': 'Narrow and small - for the corner of the picture.',
  'Groß mit Fotos': 'Large with photos',
  'Breit, große Schrift und das Foto vor dem Namen.': 'Wide, large type and the photo before the name.',
  'Rot auf Anthrazit': 'Red on charcoal',
  'Kräftiger roter Akzent auf dunklem Grau.': 'Strong red accent on dark grey.',
  'Das Aussehen dieser Cup-Reihe.': 'The look of this cup series.',
  'So funktioniert dein POV': 'How your POV works',
  'Programm holen.': 'Get the app.',
  'Lade das Windows-Programm oder kopiere den Befehl oben. Es läuft im Hintergrund weiter und aktualisiert sich selbst, nie während einer Übertragung.': 'Download the Windows app or copy the command above. It keeps running in the background and updates itself, never during a broadcast.',
  'Freigeben.': 'Share it.',
  'Rechts hakst du die VIPs an, die dein POV sehen dürfen. Nur sie sehen es, nicht öffentlich und nicht auf Twitch.': 'On the right you tick the VIPs who may see your POV. Only they see it - not public and not on Twitch.',
  'Live gehen.': 'Go live.',
  '„Bild teilen und live gehen“, den Bildschirm wählen und „Systemaudio teilen“ anhaken. Gehst du auf Discord live, startet das Programm das Teilen von selbst. Das Programm muss dafür laufen: Discord gibt ihm das Bild nicht heraus, es teilt denselben Bildschirm gleichzeitig.': 'Click Share screen and go live, pick the screen and tick Share system audio. When you go live on Discord, the app starts sharing by itself. The app has to be running for that: Discord does not hand over the picture, the app shares the same screen at the same time.',
  'Mikrofon, wenn du willst.': 'Microphone, if you want.',
  'Häkchen setzen, dann wird deine Stimme zum Spielton gemischt. Stumm schalten geht mit dem Knopf hier und im Programm mit Strg + Alt + M, auch mitten im Spiel.': 'Tick the box and your voice is mixed into the game sound. Mute it with the button here, or in the app with Ctrl + Alt + M, even in the middle of a game.',
  'Wer es sieht.': 'Who sees it.',
  'Freigegebene VIPs finden dein POV auf der Streams-Seite im Ordner „Pro-POVs“.': 'Approved VIPs find your POV on the Streams page in the Pro POVs folder.',
  'Mein Mikrofon mitsenden': 'Send my microphone',
  '(mitten in der Übertragung stumm schaltbar)': '(can be muted during the broadcast)',
  'Mikrofon ist stumm — einschalten': 'Microphone is muted - turn on',
  'Mikrofon ist an — stumm schalten': 'Microphone is on - mute',
  'Ohne Mikrofon': 'Without microphone',
  'Im Programm auch mit Strg + Alt + M, selbst im Spiel.': 'In the app also with Ctrl + Alt + M, even in a game.',
  'Das Mikrofon ließ sich nicht öffnen — es wird ohne Mikrofon gesendet. Erlaube den Zugriff in der Adresszeile bzw. in den Windows-Datenschutz-Einstellungen.': 'The microphone could not be opened - sending without it. Allow access in the address bar or in the Windows privacy settings.',
  'vorgemerkt': 'queued',
  'noch nicht begonnen': 'not started yet',
  'Der Sammler arbeitet das älteste Fenster zuerst; dieses ist vorgemerkt und kommt als Nächstes dran.': 'The collector works on the oldest window first; this one is queued and comes up next.',
  'Zonen-Übersicht dieses Cups für VIPs freigeben': 'Release the zones overview of this cup to VIPs',
  'Für VIPs sichtbar': 'Visible to VIPs',
  'Die Zonen aller Games dieses Cups als Bild - für VIPs freigegeben.': 'The zones of all games in this cup as an image - released to VIPs.',
  'Hell oder dunkel schaltest du mit dem Zahnrad unten rechts — es gilt für die ganze Seite.': 'Switch between light and dark with the gear at the bottom right — it applies to the whole site.',
  'Der Weg': 'The road',
  'Last Chance': 'Last Chance',
  'Kommt': 'Upcoming',
  'Vorbei': 'Finished',
  'Der Weg ins Grand Final': 'The road to the Grand Finals',
  'Drei Wege führen ins Finale. Jede Stufe zeigt, wo sie steht und wie viele weiterkommen — die Zahlen stammen aus Epics Auszahlungstabellen.': 'Three paths lead to the finals. Every stage shows where it stands and how many advance — the numbers come from the Epic payout tables.',
  'Über die Qualifier': 'Via the qualifiers',
  'Qualifier': 'Qualifier',
  'Direkt: Fast Tracks': 'Direct: Fast Tracks',
  'Schon im Grand Final': 'Already in the Grand Finals',
  'Über den Heat ins Grand Final': 'Through the heat into the Grand Finals',
  'Direkt ins Grand Final': 'Straight into the Grand Finals',
  'Über die Last Chance ins Grand Final': 'Through Last Chance into the Grand Finals',
  'Anderer Weg — keiner Stufe zugeordnet': 'Other route — not matched to a stage',
  'Qualifiziert fürs Grand Final': 'Qualified for the Grand Finals',
  'Gruppiert nach dem Weg: Fast Tracks, Heats, Last Chance.': 'Grouped by route: Fast Tracks, Heats, Last Chance.',
  'Qualifiziert für die Heats': 'Qualified for the Heats',
  'Wer sich über die Qualifier in einen Heat gespielt hat. Das Ergebnis der Heats steht im Reiter Heats.': 'Everyone who played their way into a heat through the qualifiers. The heat results are in the Heats tab.',
  'FNCS · Chapter 7 Season 4': 'FNCS · Chapter 7 Season 4',
  'Jede Stufe auf dem Weg ins Grand Final — für jede Region: Qualifier, Fast Tracks, Heats, Last Chance, Finale und die Landepunkte.': 'Every stage on the road to the Grand Finals — for every region: qualifiers, Fast Tracks, heats, Last Chance, finals and the landing spots.',
  'qualifiziert': 'qualified',
  'Noch keine Last Chance eingeteilt.': 'No Last Chance lobby assigned yet.',
  'Das Finale steht noch nicht fest.': 'The finals field is not set yet.',
  'Für diese Region gibt es keine Quelle für Landepunkte.': 'There is no source for landing spots in this region.',
  'Landepunkte von': 'Landing spots by',
  'qualifizieren sich für die Grand Finals': 'qualify for the Grand Finals',
  'qualifizieren sich für die Heats': 'qualify for the Heats',
  'qualifizieren sich für das Last Chance Finale': 'qualify for the Last Chance Finals',
  'Für diese Region kommen die Spieler aus Epics Bestenlisten: ein Heat zeigt seine Spieler, sobald er läuft. Landepunkte führt nur Noble (Europa).': 'For this region the players come from Epic leaderboards: a heat shows its players as soon as it is running. Only Noble (Europe) keeps landing spots.',
  'Match-Verlauf': 'Match history',
  'Spieler suchen … (Strg + F)': 'Search player … (Ctrl + F)',
  'Nicht gefunden': 'Not found',
  'Mit Epic Games verifizieren': 'Verify with Epic Games',
  'Spielerprofil': 'Player profile',
  'Fotos und Videos zu Events und Spielern. Gezeigt wird alles im Reiter Spielerarchiv des Profils; jede Eingabe speichert sich selbst.': 'Photos and videos for events and players. Everything shows in the Player archive tab of the profile; every entry saves itself.',
  'Logos, Siegergrafiken und Streamausschnitte, nach Turnier oder Spieler abgelegt. Beim Bauen eines Beitrags findest du sie hier wieder.': 'Logos, winner graphics and stream clips, filed by tournament or player. You will find them again when you build a post.',
  'Welche Spieltage ausgewertet sind, was noch fehlt und welche Replays gerade gelesen werden.': 'Which match days are analysed, what is still missing and which replays are being read right now.',
  'Streamer umbenennen': 'Rename streamer',
  'Antwort verschickt.': 'Reply sent.',
  'Antwort senden': 'Send reply',
  'Antwort an den Absender (geht per E-Mail, auf Englisch)': 'Reply to the sender (goes out by email, in English)',
  'Noble kennt diesen Spieltag nicht.': 'Noble does not know this match day.',
  'Noble kennt diesen Spieltag, hat aber noch keine Formen.': 'Noble knows this match day but has no shapes yet.',
  'Teams ins Feld ergänzt': 'teams added to the field',
  'Formen und Spieler dieses Finales von Noble holen - ersetzt die Formen dieser Karte': 'Get shapes and players of this final from Noble - replaces the shapes of this map',
  'Erst ein Feld laden.': 'Load a field first.',
  'wird gezeichnet …': 'drawing …',
  'Das kann dieser Browser nicht.': 'This browser cannot do that.',
  'Formen übernommen aus': 'Shapes taken from',
  'die Verteilung setzt du selbst': 'you set the distribution yourself',
  'Gespeichert — Karte, Formen und Zuordnung gehören jetzt dazu': 'Saved — map, shapes and assignment are now part of it',
  'Formen einer vorhandenen Turnierkarte übernehmen': 'Take over the shapes of an existing tournament map',
  'Karte und Rangliste als ein Bild speichern': 'Save map and ranking as one image',
  'Klick für den nächsten freien': 'Click for the next free one',
  'Name für die Anzeige — leer heißt: so, wie Epic ihn liefert': 'Display name — empty means: as Epic delivers it',
  'Leaderboard nicht ladbar': 'Leaderboard cannot be loaded',
  'Noble nicht erreichbar': 'Noble not reachable',
  'Ohne Konto-ID lässt sich der Name nicht dauerhaft merken': 'Without an account ID the name cannot be remembered permanently',
  'Diese Karte endgültig löschen?': 'Delete this map for good?',
  'Formen und Verteilung sind dann weg — das lässt sich nicht rückgängig machen.': 'Shapes and distribution are gone then — this cannot be undone.',
  'Karte gelöscht': 'Map deleted',
  'Karte ist wieder öffentlich': 'Map is public again',
  'Karte ist ausgeblendet': 'Map is hidden',
  'Endgültig löschen — Formen und Verteilung sind dann weg': 'Delete for good — shapes and distribution are gone then',
  'Sichtbar nur für dich — die Overlays und die Globals.': 'Visible only to you — the overlays and the Globals.',
  'Für VIPs freigeschaltet — die Overlays und die Globals.': 'Unlocked for VIPs — the overlays and the Globals.',
  'Diese Seite nicht im Stream zeigen — der Zugangsschlüssel steht hier.': 'Do not show this page on stream — the access key is on it.',
  'Änderungen werden von selbst gespeichert und gelten bei jeder Anmeldung.': 'Changes are saved automatically and apply every time you sign in.',
  'Das gibt es nirgends sonst.': 'This exists nowhere else.',
  'Flagge und @-Konto hängen an der Konto-ID, nicht am Namen — ein Namenswechsel ändert nichts.': 'Flag and @ handle belong to the account ID, not the name — a name change changes nothing.',
  'Wer hier steht, erscheint unten auf der Startseite — mit Bild, Namen und den Konten, die du hinterlegst: Twitch, X oder TikTok, einzeln oder zusammen. Das ist eine eigene Auswahl: ein VIP bleibt VIP, auch wenn er hier nicht steht, und wer hier heraus fällt, verliert nichts.': 'Whoever is listed here appears at the bottom of the home page — with photo, name and the accounts you add: Twitch, X or TikTok, alone or together. This is a separate selection: a VIP stays a VIP even when not listed here, and nobody who drops out loses anything.',
  'Noch niemand ausgewählt — der Bereich erscheint dann gar nicht erst auf der Startseite.': 'Nobody selected yet — the section then does not appear on the home page at all.',
  'Ein Klick stellt jemanden auf die Startseite. Bild und Twitch-Konto trägst du danach oben ein.': 'One click puts someone on the home page. You add photo and Twitch account above afterwards.',
  'Ein Kooperationspartner braucht kein Konto im Werkzeug, um auf der Startseite zu stehen.': 'A partner does not need an account in the tool to be on the home page.',
  'Du selbst kommst in jeden Bereich, egal was hier steht — auch in einen, der auf Offline steht. Genau dafür ist es gedacht: in Ruhe weiterbauen, während ihn sonst niemand sieht.': 'You can enter every section yourself, whatever is set here — even one that is offline. That is exactly what it is for: keep building in peace while nobody else sees it.',
  'Als Admin siehst du dort den Bereich selbst — die Sperrseite zeigt sich nur den anderen.': 'As admin you see the section itself there — the lock page is only shown to the others.',
  'Alte Maps': 'Old maps',
  'Karten von Hand pflegen: Formen, Teams, Leaderboard': 'Maintain maps by hand: shapes, teams, leaderboard',
  'Meldungen aus dem Formular lesen': 'Read messages from the form',
  'Alle Endspiele und die Eliminierungen der Grand Finals': 'All finals and the eliminations of the Grand Finals',
  'Spieler pflegen': 'Maintain players',
  'Startseite': 'Home page',
  'Zugänge': 'Access',
  'Testen': 'Testing',
  'Anmeldung': 'Sign-in',
  'Betrieb': 'Operations',
  'Nutzer und Zugang': 'Users and access',
  'Aufklappen': 'Expand',
  'Zuklappen': 'Collapse',
  'Weitere Optionen': 'More options',
  'Gespeicherte Karten': 'Saved maps',
  'Bild kopiert': 'Image copied',
  'Bild kopiert ✓': 'Image copied ✓',
  'Was hier zu sehen ist': 'What is shown here',
  'alle Regionen': 'all regions',
  'Drei Posts für heute: Text und Bild kopieren, in X einfügen. Alles aus echten Zahlen, ohne Hashtags, nichts kommt doppelt.': 'Three posts for today: copy the text and the image, paste into X. All real numbers, no hashtags, nothing twice.',
  'Spieler nach Land — je Spieltag': 'Players by country — per match day',
  'Für deinen Stream': 'For your stream',
  'z. B. 1–5': 'e.g. 1–5',
  'Veröffentlichte Turnierkarte — Bearbeiten ist an.': 'Published tournament map — editing is on.',
  'Veröffentlichte Turnierkarte — nur Ansicht. Zum Ändern unten auf „Diese Karte bearbeiten“ klicken.': 'Published tournament map — view only. Click Edit this map below to change it.',
  'Dieses Konto verwaltet keine Organisation.': 'This account does not manage an organization.',
  'Zum Konto': 'Go to account',
  '{n} Spieler im Kader': '{n} players on the roster',
  'Farbe der Organisation': 'Organization color',
  'Eigene Farbe': 'Custom color',
  'Die Ablage antwortet gerade nicht.': 'The storage is not responding right now.',
  'Spieler hinzufügen': 'Add a player',
  'Tippe den Namen - das Konto wird für dich gesucht.': 'Type the name - the account is looked up for you.',
  'Spielername': 'Player name',
  'Ohne Konto hinzufügen: {name}': 'Add without account: {name}',
  'Pro Roster': 'Pro roster',
  'Academy Roster': 'Academy roster',
  'Content Creator': 'Content creator',
  'Dabei seit': 'Member since',
  'Profil ansehen': 'View profile',
  'Wirklich entfernen': 'Really remove',
  'Diese Organisation gibt es nicht.': 'This organization does not exist.',
  'Foto oder Name fehlt.': 'Photo or name is missing.',
  'Das Foto ist größer als 15 MB.': 'The photo is larger than 15 MB.',
  'Name fehlt.': 'Name is missing.',
  'Dieser Spieler steht schon im Kader.': 'This player is already on the roster.',
  'Der Kader hat sich inzwischen geändert - bitte neu laden.': 'The roster has changed in the meantime - please reload.',
  'Unbekannte Aktion.': 'Unknown action.',
  'Das ist kein Bild, oder die Ablage antwortet nicht.': 'That is not an image, or the storage is not responding.',
  'Name nicht brauchbar.': 'The name cannot be used.',
  'Das Foto hat nicht geklappt.': 'The photo did not work.',
  'Fehler oder Problem melden': 'Report a bug or problem',
  'Meiste Eliminierungen in {region}': 'Most eliminations in {region}',
  'Tagesposts': 'Daily posts',
  'Drei Posts für heute: Text kopieren, Bild herunterladen. Alles aus echten Zahlen, ohne Hashtags, nichts kommt doppelt.': 'Three posts for today: copy the text, download the image. All real numbers, no hashtags, nothing repeats.',
  'Für diesen Tag gibt es noch keine Posts.': 'There are no posts for this day yet.',
  'Heute lässt die Datenlage keinen Post zu - es wird nichts erfunden.': 'The data today does not allow a post - nothing gets invented.',
  'Bild herunterladen': 'Download image',
  'Kopiert ✓': 'Copied ✓',
  'Text kopieren': 'Copy text',
  'Anderen Post': 'Another post',
  'Sag uns, was fehlt.': 'Tell us what is missing.',
  'Die Nachricht geht direkt an den Betreiber.': 'Your message goes straight to the operator.',
  'Ein Screenshot hilft oft mehr als drei Sätze.': 'A screenshot often helps more than three sentences.',
  'Für schnelle Fragen: der Discord.': 'For quick questions: the Discord.',
  'ausgeteilt': 'dealt',
  'erlitten': 'taken',
  'Damage Ratio': 'Damage ratio',
  'Komm rein.': 'Come on in.',
  'Dein Konto für den Fortnite-Wettkampf: Statistiken, Turniere und Streams an einem Ort.': 'Your account for competitive Fortnite: stats, tournaments and streams in one place.',
  'Deine Streamwände, Ordner und Tierlists bleiben erhalten — auf jedem Gerät.': 'Your stream walls, folders and tier lists are kept, on every device.',
  'Updates, Support und Zugang direkt im Discord.': 'Updates, support and access right in Discord.',
  'Kostenlos — ohne Konto bleibt alles zu sehen.': 'Free, and without an account everything stays visible.',
  'Die Zahlen: Turnierkalender, Bestenlisten, Platzierungen und Mitspieler aus Epics offizieller Schnittstelle; Eliminierungen, Knocks und Waffe je Match selbst ausgewertet aus Epics Server-Replays. Fehlt eine Zahl bei der Quelle, bleibt sie leer — statt geschätzt zu werden.': 'The numbers: tournament calendar, leaderboards, placements and teammates come from the official Epic interface; eliminations, knocks and weapon per match are evaluated by us from the Epic server replays. If a number is missing at the source, it stays empty instead of being estimated.',
  'Werte aus dem ganzen Archiv.': 'Values from the entire archive.',
  'Spielerprofile.': 'player profiles.',
  'Genaue Zahl anzeigen': 'Show exact number',
  'Team wird geladen': 'Loading team',
  'Dieses Team gibt es auf CompHub nicht.': 'This team does not exist on CompHub.',
  'Das Team lässt sich gerade nicht laden.': 'The team cannot be loaded right now.',
  'Webseite': 'Website',
  'Landepunkte erscheinen, sobald die erste Runde gespielt ist.': 'Landing spots appear once the first round has been played.',
  'Aktuelle Reihe': 'Current series',
  'Archiv: FNCS Solos Season 42': 'Archive: FNCS Solos Season 42',
  'Profil wird geladen …': 'Loading profile …',
  'Ausgewertet': 'Analyzed',
  'Im selben Spiel': 'Same match',
  'gleiche Lobby': 'same lobby',
  'dieses Team': 'this team',
  'in der letzten Stunde ausgewertet': 'analyzed in the last hour',
  'Schnellspur: Quelle nicht erreichbar': 'Fast lane: source unreachable',
  'letzter Versuch': 'last attempt',
  'zuletzt ok vor': 'last OK',
  'Schnellspur': 'Fast lane',
  'kein neuer Plan': 'no new plan',
  'über 36 h gehalten': 'kept past 36 h',
  'an die Nacharbeit abgegeben': 'handed to the backlog workers',
  'Quelle wieder da, weg war sie seit': 'source back, was down since',
  'im Schnitt je Stunde': 'per hour on average',
  'Gemittelt über die letzten 24 Stunden.': 'Averaged over the last 24 hours.',
  'bis alles Offene fertig ist': 'until everything open is done',
  'Bei dem Tempo der letzten Stunde, ohne neue Cups.': 'At the pace of the last hour, without new cups.',
  'Quellen: Turnierdaten von Epic Games (Turnierkalender, Bestenlisten, Platzierungen, Mitspieler), unsere eigene Replay-Auswertung (Eliminierungen, Schaden, Builds und alles Weitere je Match aus Epics Server-Replays) und unsere eigene Spielerdatenbank (Namen, Länder, Profile).': 'Sources: tournament data from Epic Games (tournament calendar, leaderboards, placements, teammates), our own replay analysis (eliminations, damage, builds and everything else per match from Epic’s server replays) and our own player database (names, countries, profiles).',
  'Saisonbilder: Fortnite / Epic Games.': 'Season art: Fortnite / Epic Games.',
  'Live folgen': 'Follow live',
  'Nur während des Cups': 'Only during the cup',
  'Niemanden gefunden.': 'Nobody found.',
  'Wechseln': 'Change',
  'Health Healed, Shots, Accuracy, Mats, Builds und Edit Accuracy sind aus dem Replay geschätzt und können leicht abweichen.': 'Health healed, shots, accuracy, mats, builds and edit accuracy are estimated from the replay and may differ slightly.',
  'Statistik dieses Teams': 'Stats of this team',
  'steht nicht in der Bestenliste dieses Cups.': 'not on the leaderboard of this cup.',
  'Verlauf': 'History',
  'Für diese Games liegen die Zonen noch nicht vor. Sie erscheinen von selbst, sobald die Replays voll gelesen sind.': 'The zones of these games are not available yet. They appear on their own once the replays are fully read.',
  'Distance ist geschätzt: Epic nennt sie bei Team-Cups nicht, sie ist aus den Positionen im Replay hochgerechnet.': 'Distance is estimated: Epic does not report it for team cups, so it is calculated from the positions in the replay.',
  'Empfänger': 'Recipient',
  'Note': 'Rating',
  'Spieler in der Liste': 'Players on the list',
  'Stärkste Form': 'Strongest form',
  'Noch nicht fertig': 'Not final yet',
  'Live – vorläufig: Damage und die übrigen Replay-Werte kommen direkt vom Server, gleich nach jedem Match. Die bestätigte Auswertung folgt von selbst.': 'Live – provisional: damage and the other replay values come straight from our server right after each match. The confirmed analysis follows automatically.',
  'Matches ausgewertet. Damage, Heilung und die übrigen Replay-Werte sind Zwischenstände und steigen noch.': 'matches analyzed. Damage, healing and the other replay stats are interim values and will still go up.',
  'je Spiel': 'per match',
  'Der Cup läuft noch. Die Zahlen wachsen mit jedem ausgewerteten Match.': 'The cup is still running. The numbers grow with every analysed match.',
  'Eliminations, Knocks und Deaths stehen schon. Damage, Clutch Points und die übrigen Werte werden gerade aus den Replays gelesen und erscheinen von selbst.': 'Eliminations, knocks and deaths are in. Damage, Clutch Points and the other stats are still being read from the replays and will appear on their own.',
  '{m} von {v} Matches ausgewertet.': '{m} of {v} matches analysed.',
  '{m} von {v} Matches voll gelesen.': '{m} of {v} matches fully read.',
  'Extra Stats': 'Extra Stats',
  'Holz gebaut': 'Wood built',
  'Stein gebaut': 'Stone built',
  'Metall gebaut': 'Metal built',
  'Wände gebaut': 'Walls built',
  'Böden gebaut': 'Floors built',
  'Treppen gebaut': 'Stairs built',
  'Dächer gebaut': 'Cones and roofs built',
  'Rating': 'Rating',
  'Weltklasse': 'World class',
  'Elite': 'Elite',
  'Sehr stark': 'Very strong',
  'Stark': 'Strong',
  'Solide': 'Solid',
  'Form der letzten {n} Cups': 'Form over the last {n} cups',
  'Links älter, rechts neuer. Die Note zählt jede Platzierung nach der Größe des Feldes, das schlechteste Fünftel fällt weg.': 'Older on the left, newer on the right. The rating weighs each placement by field size; the worst fifth is dropped.',
  'Wer gerade konstant stärker wird: die letzten zehn Cups gegen die zehn davor.': 'Who is getting consistently stronger: the last ten cups against the ten before.',
  'Vergleichen': 'Compare',
  'Andere wählen': 'Choose another',
  'Epic zeigt je Tag nur die Top 10.000 – weiter hinten fehlen vielen Spielern die Punkte eines Tages.': 'Epic only shows the top 10,000 per day – further down, many players are missing one day of points.',
  'Geschätzte Punkte': 'Estimated points',
  'Automatisch (CompHub)': 'Automatic (CompHub)',
  'Deine eigene Schätzung in Punkten. Der Platz, bis zu dem es weitergeht, kommt weiter aus dem Cup.': 'Your own estimate in points. The place that advances still comes from the cup.',
  'CompHub schätzt aus früheren Ausgaben desselben Cups, sonst aus Cups mit gleichem Modus und gleicher Spielzahl.': 'CompHub estimates from earlier editions of the same cup, otherwise from cups with the same mode and match count.',
  'Wert des Vortags': 'Previous day',
  '/Tag': '/day',
  'beide Tage zusammen': 'both days combined',
  'Willkommen-Fenster': 'Welcome screen',
  'kurz nach jedem Anmelden': 'briefly after every sign-in',
  'beim ersten Anmelden auf einem neuen Gerät': 'on the first sign-in from a new device',
  'Willkommen': 'Welcome',
  'Du bist drin.': 'You’re in.',
  'Alles wieder frei.': 'All unlocked again.',
  'Dein Zugangsschlüssel ist kurz pausiert.': 'Your access key is paused for a moment.',
  'Dein VIP-Zugang ist aktiv: Streams, Overlays, POVs, Tierlists - alles gehört dir. Wenn dir etwas fehlt oder nervt, sag es uns, wir bauen es.': 'Your VIP access is live: streams, overlays, POVs, tier lists — all yours. If anything is missing or annoying, tell us and we’ll build it.',
  'Danke fürs Bestätigen. Dein Zugang ist sofort wieder aktiv, nichts hat sich verändert.': 'Thanks for verifying. Your access is active again right away — nothing has changed.',
  'Damit dein VIP-Zugang sicher bleibt, bestätige einmal kurz, dass du es wirklich bist. Melde dich mit deinem Twitch-Konto an, danach ist sofort alles wieder frei.': 'To keep your VIP access safe, please confirm once that it’s really you. Verify with your Twitch account and everything is unlocked again — instantly.',
  'Willkommen an Bord': 'Welcome aboard',
  'Willkommen zurück': 'Welcome back',
  'Hey': 'Hey',
  'schön, dass du da bist.': 'great to have you here.',
  'ein kurzer Check.': 'one quick check.',
  'Dein VIP-Zugang ist freigeschaltet.': 'Your VIP access is unlocked.',
  'Dein VIP-Zugang wartet direkt hinter diesem Schritt.': 'Your VIP access is waiting right behind this step.',
  'Los geht’s': 'Let’s go',
  'Dauert etwa 5 Sekunden · für dich ändert sich nichts': 'Takes about 5 seconds · nothing changes for you',
  'Kein Zugriff auf dieses Twitch-Konto?': 'No access to that Twitch account?',
  'Auf Discord fragen': 'Ask on Discord',
  'neuer Schlüssel in Minuten': 'new key in minutes',
  'DM auf X': 'DM on X',
  'Danke, dass du CompHub nutzt': 'Thanks for using CompHub',
  '- das bedeutet uns viel.': '— it means a lot.',
  'Bestätigt - dein Zugang ist wieder aktiv.': 'Verified - your access is active again.',
  'Danke! Alles ist wieder freigeschaltet.': 'Thanks! Everything is unlocked again.',
  'Sicherheitsprüfung': 'Security check',
  'Das war nicht das richtige Twitch-Konto.': 'That was not the right Twitch account.',
  'Dein Zugangsschlüssel wurde vorübergehend pausiert.': 'Your access key has been paused for security reasons.',
  'Bestätige kurz mit dem Twitch-Konto, zu dem dieser Zugang gehört - danach ist er sofort wieder aktiv.': 'Please verify with the Twitch account this access belongs to - it will be active again right away.',
  'Mit Twitch bestätigen': 'Verify with Twitch',
  'Kein Zugriff auf dieses Twitch-Konto? Frag auf unserem Discord oder auf X nach einem neuen Schlüssel.': 'No access to this Twitch account? Ask for a new key on our Discord or on X.',
  'Handy': 'Phone',
  'Tablet': 'Tablet',
  'Computer': 'Computer',
  'Anderer Browser': 'Other browser',
  'Geräte': 'Devices',
  'Kurz erklärt': 'Quick tour',
  'Auf dieser Seite steckt viel drin. In ein paar Schritten siehst du, was wo zu finden ist.': 'There is a lot on this page. A few quick steps show you what is where.',
  'Spielersuche': 'Player search',
  'Hier tippst du den Namen eines Spielers ein. Ein Klick auf den Treffer öffnet sein Profil.': 'Type a player’s name here. Clicking a result opens their profile.',
  'Überspringen': 'Skip',
  'Das Wichtigste auf einen Blick: Rekorde, Bestwerte und die Spieler, die gerade vorne sind.': 'The key facts at a glance: records, best values and the players on top right now.',
  'Alle ausgewerteten Cups mit Ergebnissen und Statistiken.': 'All analyzed cups with results and stats.',
  'Die Spieler einer Region im Vergleich.': 'The players of one region compared.',
  'Alle Spieler mit ihren Werten. Ein Klick öffnet das Profil.': 'All players with their stats. One click opens the profile.',
  'Das laufende Jahr: Preisgeld, Siege und Bestwerte.': 'The current year: prize money, wins and best values.',
  'Die E-Sports-Teams mit ihren Spielern und Preisgeldern.': 'The esports organizations with their players and earnings.',
  'Zwei Spieler direkt gegeneinander vergleichen.': 'Compare two players head to head.',
  'ohne Replay bei Epic': 'without a replay from Epic',
  'Letzte Ergebnisse': 'Latest results',
  'Noch keine Ergebnisse mit Preisgeld.': 'No prize results yet.',
  'Noch keinem Epic-Konto zugeordnet - deshalb noch keine Werte.': 'Not linked to an Epic account yet - no stats so far.',
  'Volles Profil': 'Full profile',
  'PR-Punkte': 'PR points',
  'Alle Werte aus offiziellen Turnier-Replays - ein Strich heißt: noch keine gewerteten Spiele.': 'All figures from official tournament replays - a dash means no ranked matches yet.',
  'Werte, Titel, FNCS-Ergebnisse, Mitspieler und Landepunkte zu jedem Spieler im Archiv.': 'Stats, titles, FNCS results, teammates and landing spots for every player in the archive.',
  'Alle Spieler ansehen': 'Browse all players',
  'Jahresbilanz': 'Year in review',
  'Das haben wir nicht verstanden': 'We did not understand that',
  'Die Anfrage war unvollständig oder fehlerhaft. Lade die Seite neu oder starte noch einmal von der Startseite.': 'The request was incomplete or invalid. Reload the page or start again from the home page.',
  'Bitte melde dich an': 'Please sign in',
  'Diese Seite ist nur für angemeldete Konten. Melde dich an und versuche es noch einmal.': 'This page is for signed-in accounts only. Sign in and try again.',
  'Hier kommst du nicht rein': 'You cannot get in here',
  'Dieser Bereich ist für andere Konten gedacht — zum Beispiel nur für VIPs, Teams oder den Admin. Glaubst du, das ist ein Fehler, schreib uns im Discord.': 'This area is meant for other accounts, for example VIPs, teams or the admin only. If you think this is a mistake, tell us on Discord.',
  'Diese Seite gibt es nicht': 'This page does not exist',
  'Der Link ist vielleicht veraltet oder hat einen Tippfehler. Es liegt nicht an dir.': 'The link may be outdated or have a typo. It is not your fault.',
  'So geht das nicht': 'That is not how this works',
  'Diese Adresse nimmt diese Art von Anfrage nicht an. Öffne die Seite einfach über die Navigation.': 'This address does not accept that kind of request. Just open the page through the navigation.',
  'Das hat zu lange gedauert': 'That took too long',
  'Die Verbindung war zu langsam, und die Anfrage ist abgelaufen. Versuche es noch einmal.': 'The connection was too slow and the request timed out. Please try again.',
  'Diese Seite ist weg': 'This page is gone',
  'Es gab sie einmal, aber wir haben sie entfernt.': 'It used to exist, but we removed it.',
  'Das ist zu groß': 'That is too large',
  'Die Datei oder Eingabe ist größer, als wir annehmen können. Versuche es mit einer kleineren.': 'The file or input is larger than we can accept. Try a smaller one.',
  'Etwas zu schnell': 'A bit too fast',
  'Du hast in kurzer Zeit sehr viele Anfragen geschickt. Warte einen Moment und versuche es dann noch einmal.': 'You sent a lot of requests in a short time. Wait a moment and try again.',
  'Bei uns ist etwas schiefgelaufen': 'Something went wrong on our side',
  'Das ist unser Fehler, nicht deiner. Wir bekommen die Meldung automatisch und kümmern uns darum. Versuche es gleich noch einmal.': 'That is our fault, not yours. We get the report automatically and are on it. Please try again in a moment.',
  'Die Verbindung ist abgebrochen': 'The connection dropped',
  'Ein Dienst hinter der Seite hat gerade nicht geantwortet. Meist ist das nach wenigen Minuten wieder vorbei.': 'A service behind the site did not answer. This usually passes within a few minutes.',
  'Wir sind gleich wieder da': 'We will be right back',
  'Die Seite wird gerade gewartet oder ist überlastet. Versuche es in ein paar Minuten noch einmal.': 'The site is being maintained or is overloaded. Please try again in a few minutes.',
  'Die Antwort kam nicht rechtzeitig': 'The answer did not arrive in time',
  'Ein Dienst hat zu lange gebraucht. Versuche es noch einmal.': 'A service took too long. Please try again.',
  'Entschuldige — das hätte nicht passieren sollen.': 'Sorry — that should not have happened.',
  'Noch einmal versuchen': 'Try again',
  'Zur Startseite': 'Back to home',
  'Dem Discord beitreten': 'Join our Discord',
  'Wenn dich ein Link auf CompHub hierher geführt hat, sag uns im Discord Bescheid, dann reparieren wir ihn.': 'If a link on CompHub brought you here, tell us on Discord and we will fix it.',
  'Fehlercode': 'Error code',
  'Spieler im Rampenlicht': 'Player in the spotlight',
  'Aus dem Archiv': 'From the archive',
  'Zum Mitmachen': 'Join in',
  'Alle Updates': 'All updates',
  'Neue Karte suchen': 'Search for new map',
  'Sucht …': 'Searching …',
  'Die Suche ging nicht durch.': 'The search failed.',
  'Neu gefunden': 'Newly found',
  'Update': 'Update',
  'Nichts Neues': 'Nothing new',
  'neueste Version': 'latest version',
  'neu': 'new',
  'Für alle Spieltage dieser Saison übernehmen': 'Apply to all match days of this season',
  'Rangliste': 'Standings',
  'Alle Plätze': 'All places',
  'Aus welchen Ländern die Top 100 kommen': 'Where the top 100 come from',
  'seit der letzten Fortschreibung': 'since the last update',
  'Absteiger': 'Fallers',
  'Aufsteiger': 'Climbers',
  'Spitzenreiter': 'Top three',
  'Landepunkte': 'Landing spots',
  'Highlights': 'Highlights',
  'Orgs': 'Orgs',
  'Duell': 'Head to head',
  'Überblick': 'Overview',
  'Zahlen': 'Numbers',
  'Ergebnisse': 'Results',
  'Meilensteine': 'Milestones',
  'Galerie': 'Gallery',
  'Zahlen & Rekorde': 'Numbers & records',
  'Helligkeit': 'Brightness',
  'Hell': 'Light',
  'Dunkel': 'Dark',
  'An': 'On',
  'Aus': 'Off',
  'Diese Seite ist immer dunkel': 'This page is always dark',
  'Ecke ziehen': 'Drag corner',
  'Eine Form anklicken, dann rechts die Teams darauf legen. Die gewählte Form lässt sich ziehen (verschieben); die Punkte an den Ecken ziehen sie größer oder kleiner. Doppelklick fährt die Form an, Entf löscht sie.': 'Click a shape, then put the teams on it on the right. Drag the selected shape to move it; the points at the corners make it bigger or smaller. Double-click zooms to the shape, Delete removes it.',
  'Diese Karte führt Noble Practice.': 'Noble Practice provides this map.',
  'Landepunkte stehen dort schon - sobald du hier Formen speicherst, gelten nur deine.': 'landing spots are already there - as soon as you save shapes here, only yours count.',
  'Dort stehen keine Landepunkte - zeichne sie hier ein.': 'There are no landing spots there - draw them in here.',
  'Hier pflegst du die Karten von Hand: Landepunkte, Teams und Leaderboard je Karte - ohne etwas zu laden. Auch Karten von Noble Practice stehen hier (Markierung Noble): wo dort keine Landepunkte stehen, zeichnest du sie selbst ein.': 'Here you maintain the maps by hand: landing spots, teams and leaderboard per map - without loading anything. Maps provided by Noble Practice are listed here too (marked Noble): where they have no landing spots, you draw them in yourself.',
  'Wir werten gerade die Replays deiner Spiele in diesem Cup aus - Schaden, Treffer und Kopftreffer kommen dazu. Das dauert meist 10 bis 30 Minuten; diese Seite aktualisiert sich selbst.': 'We are analysing the replays of your games in this cup right now - damage, hits and headshots will be added. This usually takes 10 to 30 minutes; this page updates by itself.',
  'Spiele ließen sich auswerten - bei Epic liegen nicht mehr alle Replays. Schaden und Treffer zählen nur diese Spiele.': 'games could be analysed - Epic no longer holds all the replays. Damage and hits only count these games.',
  'Schaden, Treffer und Kopftreffer sind aus den Replays deiner Lobbys gezählt; Eliminierungen, Zeit und Punkte kommen von Epic.': 'Damage, hits and headshots are counted from the replays of your lobbies; eliminations, time and points come from Epic.',
  'Erst mit Epic verifizieren.': 'Verify with Epic first.',
  'Du stehst in diesem Cup nicht in der Bestenliste.': 'You are not on the leaderboard of this cup.',
  'Epic nennt zu deinen Spielen keine Lobbys.': 'Epic lists no lobbies for your games.',
  'Die Replays dieses Cups sind bei Epic schon gelöscht.': 'The replays of this cup have already been deleted by Epic.',
  'Die Bestellung ließ sich gerade nicht senden.': 'The request could not be sent right now.',
  'Verbindung mit Epic trennen': 'Disconnect from Epic',
  'Das Trennen hat nicht geklappt.': 'Disconnecting did not work.',
  'Form gewählt': 'Form selected',
  'Liegt auf einer Form': 'Sits on a shape',
  'Spieler entfernen': 'Remove player',
  'Weiteren Spieler hinzufügen': 'Add another player',
  'Nächster Spieler …': 'Next player …',
  'Team anlegen': 'Add team',
  'Teamgröße unbekannt: bis zu vier Spieler je Team - mit + kommt der nächste, Enter legt das Team an.': 'Team size unknown: up to four players per team - + adds the next one, Enter adds the team.',
  'Solo-Cup: ein Spieler je Team, mit der Auswahl ist es angelegt.': 'Solo cup: one player per team, picking the player adds the team.',
  'Duo-Cup: zwei Spieler je Team - mit + kommt der zweite, Enter legt das Team an.': 'Duo cup: two players per team - + adds the second one, Enter adds the team.',
  'Trio-Cup: drei Spieler je Team - mit + kommt der nächste, Enter legt das Team an.': 'Trio cup: three players per team - + adds the next one, Enter adds the team.',
  'Squad-Cup: vier Spieler je Team - mit + kommt der nächste, Enter legt das Team an.': 'Squad cup: four players per team - + adds the next one, Enter adds the team.',
  'Punkt für Punkt klicken; auf den ersten Punkt, Doppelklick oder Enter schließt die Form, Rücktaste nimmt den letzten Punkt zurück.': 'Click point by point; the first point, a double-click or Enter closes the shape, Backspace removes the last point.',
  'Eine Form anklicken, dann rechts die Teams darauf legen. Doppelklick fährt die Form an, Entf löscht sie.': 'Click a shape, then put the teams on it on the right. Double-click zooms to the shape, Delete removes it.',
  'Mausrad zoomt; verschieben mit rechter Maustaste oder Leertaste und Ziehen.': 'The mouse wheel zooms; move the map with the right mouse button or Space and drag.',
  'Noch keine Teams - oben Spieler suchen oder im Reiter „Teams“ viele auf einmal anlegen.': 'No teams yet - search players above or add many at once in the Teams tab.',
  'Jedes Game zum Abspielen - alle Cups oder nur deine eigenen': 'Every game to play back - all cups or just your own',
  'Schaden je Waffe, Treffer, Third Partys und Lande- und Todesorte je Spieltag': 'Damage per weapon, hits, third parties and landing and death spots per match day',
  'Meine Replays': 'My replays',
  'Deine Cups und jede Runde, in der du gespielt hast - zum Abspielen, mit deinem Team markiert.': 'Your cups and every round you played - to play back, with your team highlighted.',
  'Melde dich mit Epic Games an, um hier deine eigenen Cups zu sehen.': 'Sign in with Epic Games to see your own cups here.',
  'Die Replays werden gerade nach deinem Konto durchsucht': 'The replays are being searched for your account',
  'In den ausgewerteten Replays steht dein Konto noch nicht. Ausgewertet werden die Finals und die Cups, deren Runden klein genug sind - große offene Runden nicht.': 'Your account is not in the evaluated replays yet. Finals and cups with small enough rounds are evaluated - large open rounds are not.',
  'Deine Cups und jede Runde, die du gespielt hast - zum Abspielen': 'Your cups and every round you played - to play back',
  'Eliminiert': 'Eliminated',
  'Umgehauen': 'Knocked',
  'durch': 'by',
  'Legende': 'Legend',
  'Eliminierung: hier ist ein Spieler ausgeschieden. Die Farbe zeigt sein Team; das Zeichen bleibt stehen.': 'Elimination: a player was eliminated here. The colour shows their team; the mark stays.',
  'Knock: ein Spieler liegt am Boden. Der Kreis verschwindet nach 12 Sekunden - dann ist er aufgestanden oder ausgeschieden.': 'Knock: a player is downed. The circle disappears after 12 seconds - then they got up or were eliminated.',
  'Weißer Ring: die Zone jetzt. Gestrichelt: die nächste Zone.': 'White ring: the zone right now. Dashed: the next zone.',
  'Violette Fläche: der Sturm, außerhalb der Zone.': 'Purple area: the storm, outside the zone.',
  '3D: Die Pfosten stehen für Eliminierungen, die Wand ist die Zone.': '3D: the posts stand for eliminations, the wall is the zone.',
  'Mausrad vergrößert die Karte, Ziehen verschiebt sie, Doppelklick setzt zurück. Fahre über ein Zeichen für Details.': 'Mouse wheel zooms the map, dragging moves it, double click resets. Hover a mark for details.',
  'Dein Epic-Konto ist verifiziert.': 'Your Epic account is verified.',
  'Die Verifizierung mit Epic hat nicht geklappt. Bitte versuche es noch einmal.': 'The verification with Epic did not work. Please try again.',
  'Eliminierungen, Tode, Schaden und Treffer sind aus den ausgewerteten Replays dieses Spieltags gezählt.': 'Eliminations, deaths, damage and hits are counted from the evaluated replays of this match day.',
  'Epic zählt Punkte, Eliminierungen und Zeit je Team.': 'Epic counts points, eliminations and time per team.',
  'Epic-Games-Konto verifizieren': 'Verify your Epic Games account',
  'Melde dich mit Epic Games an, um hier deine eigenen Stats zu sehen.': 'Sign in with Epic Games to see your own stats here.',
  'Melde dich erst bei CompHub an, danach verifizierst du dich mit Epic Games.': 'Sign in to CompHub first, then verify with Epic Games.',
  'Wähle ein Konto oder suche einen Spieler, um seine Werte in diesem Cup zu sehen.': 'Select an account or search for a player to see their stats in this cup.',
  'war in diesem Cup nicht dabei.': 'was not in this cup.',
  'Der Verlauf der Punkte braucht mindestens zwei gespielte Matches.': 'The points history needs at least two played matches.',
  'Zu diesem Wert liefert keine Quelle Zahlen für diesen Cup.': 'No source publishes this value for this cup.',
  'Für diesen Cup liefert Epic Platz, Punkte, Eliminierungen und Überlebenszeit je Match; die übrigen Werte gibt es hier nur, wenn eine Quelle sie für diesen Spieltag führt.': 'For this cup Epic provides placement, points, eliminations and time alive per match; the other values only appear here when a source tracks them for this match day.',
  'Epic zählt Eliminierungen und Zeit je Team.': 'Epic counts eliminations and time per team.',
  'Freunde-Leaderboard': 'Friends leaderboard',
  'Gib deine Epic-Freunde frei, dann zeigt jedes Cup-Leaderboard auf Wunsch nur dich und deine Freunde. Epic fragt dich dabei selbst; wir speichern nur die Konto-Nummern, nicht mehr.': 'Share your Epic friends and every cup leaderboard can show just you and your friends. Epic asks you itself; we only store the account numbers, nothing more.',
  'Freundesliste aktualisieren': 'Update friends list',
  'Freunde freigeben': 'Share friends',
  'Freunde freigegeben': 'friends shared',
  'Deine Epic-Freunde sind freigegeben. Im Leaderboard jedes Cups kannst du jetzt auf Freunde umschalten.': 'Your Epic friends are shared. In every cup leaderboard you can now switch to Friends.',
  'Epic hat die Freundesliste nicht herausgegeben. Dafür muss die Berechtigung „Friends“ für CompHub bei Epic freigeschaltet sein - der Betreiber kümmert sich darum.': 'Epic did not hand out the friends list. The "Friends" permission has to be enabled for CompHub at Epic - the operator is taking care of it.',
  'Du hast dich bei Epic mit einem anderen Konto angemeldet als dem verbundenen. Bitte melde dich mit dem verbundenen Konto an.': 'You signed in at Epic with a different account than the linked one. Please sign in with the linked account.',
  'Verbinde zuerst dein Epic-Konto, danach kannst du deine Freunde freigeben.': 'Link your Epic account first, then you can share your friends.',
  'Freunde': 'Friends',
  'Du hast noch keine Epic-Freunde freigegeben.': 'You have not shared any Epic friends yet.',
  'Im Dashboard freigeben': 'Share in the dashboard',
  'Statistik dieses Spielers': 'Statistics of this player',
  'Teamkamerad': 'Teammate',
  'Zeit': 'Time',
  'Spieler am Leben': 'Players alive',
  'Teams am Leben': 'Teams alive',
  'Zone': 'Zone',
  'schrumpft': 'shrinking',
  'Phase': 'Phase',
  'noch nicht gestartet': 'not started yet',
  'Abspielen': 'Play',
  'Von vorn': 'Restart',
  'Nächste Eliminierung': 'Next elimination',
  'Nächste Zone': 'Next zone',
  'Knocks zeigen': 'Show knocks',
  'Auswahl aufheben': 'Clear selection',
  'Spieler am Leben im Verlauf': 'Players alive over time',
  'Die violetten Streifen sind die Zeiten, in denen die Zone schrumpft. Ein Klick springt dorthin.': 'The purple bands mark when the zone is shrinking. Click to jump there.',
  'Kill-Feed': 'Kill feed',
  'hilft hoch': 'revives',
  'Zone / Sturz': 'Zone / fall',
  'eliminiert': 'eliminated',
  'knockt': 'knocks',
  'Bis hierhin ist noch nichts passiert. Drück auf Abspielen.': 'Nothing has happened up to here. Press play.',
  'Ausgeschieden': 'Out at',
  'Zonen': 'Zones',
  'Radius': 'Radius',
  'Danach': 'Next',
  'Schrumpft': 'Shrinks',
  'Markiert': 'Highlighted',
  'Jedes Game eines ausgewerteten Cups mit Zone, Eliminierungen, Knocks und der Zahl der Lebenden - zum Abspielen, in 2D und 3D. Die Adressen bleiben dauerhaft gleich.': 'Every game of an evaluated cup with zone, eliminations, knocks and players alive - to play back, in 2D and 3D. The addresses never change.',
  'Die Replays ließen sich gerade nicht laden. Bitte gleich noch einmal versuchen.': 'The replays could not be loaded right now. Please try again in a moment.',
  'Keine Replays in dieser Auswahl.': 'No replays in this selection.',
  'Games': 'Games',
  'Immer der neueste Tag': 'Always the latest day',
  'Alle Replays': 'All replays',
  'Diese Adresse bleibt dauerhaft gleich.': 'This address never changes.',
  'Dieses Game gibt es nicht.': 'This game does not exist.',
  'Die Auswertung ist gerade nicht lesbar.': 'The evaluation cannot be read right now.',
  'Zu diesem Spieltag gibt es keine ausgewerteten Replays.': 'There are no evaluated replays for this day.',
  'Die Replays ließen sich gerade nicht laden.': 'The replays could not be loaded right now.',
  'Dieses Match ist nicht ausgewertet.': 'This match has not been evaluated.',
  'Nur FNCS: diese Zahlen kommen aus den Grand Finals, seit Chapter 5 Season 3.': 'FNCS only: these numbers come from the Grand Finals, since Chapter 5 Season 3.',
  'Nur FNCS: diese Zahlen kommen aus Epics Bestenlisten der Grand Finals und Global Championships, seit {n}.': 'FNCS only: these numbers come from Epic\'s leaderboards of the Grand Finals and Global Championships, since {n}.',
  'Europa, beide Endspieltage jedes Grand Finals zusammen. Epic zählt Eliminierungen je Team: in Duos und Trios steht bei jedem Spieler die Zahl seines Teams. Ab': 'Europe, both final days of every Grand Finals combined. Epic counts eliminations per team: in duos and trios every player shows his team\'s number. From',
  'Team-Elims': 'Team elims',
  'Die Titel zählen die europäischen Grand Finals, die Globals, das Invitational und den Summit seit Chapter 1.': 'Titles count the European Grand Finals, the Globals, the Invitational and the Summit since Chapter 1.',
  'Spieler {n}': 'Player {n}',
  'Seit {n}': 'Since {n}',
  'FNCS · Teamrekorde': 'FNCS · Team records',
  'Grand-Finals-Rekorde': 'Grand Finals Records',
  'Die stärksten Teamergebnisse aus einem einzigen Finale – beide Tage zusammengezählt.': 'The strongest team results from one single final – both days added up.',
  'Platz {n}': 'Place {n}',
  'EU-Finale': 'EU final',
  'Weltfinale': 'World final',
  '{n} Finals gezählt': '{n} finals counted',
  'Nur diese Finals sind eingerechnet, alle anderen nicht. Bei Gleichstand entscheiden die beiden anderen Werte. Quelle: Epics offizielle Turnier-Bestenlisten.': 'Only these finals are included, no others. Ties are ordered by the other two stats. Source: Epic\'s official tournament leaderboards.',
  '{n} Endspiele fehlen gerade – Epic antwortet nicht. Die Summen sind deshalb zu klein.': '{n} Grand Finals are missing right now – Epic is not responding. The totals are therefore too low.',
  'Seiten tauschen': 'Swap sides',
  'Auswahl': 'Selection',
  'Alle Cups': 'All cups',
  'Wähle auf beiden Seiten einen Spieler.': 'Pick a player on both sides.',
  'Wähle auf beiden Seiten alle Spieler des Teams.': 'Pick every player of the team on both sides.',
  'Mindestens einer der beiden ist im gewählten Zeitraum nicht angetreten.': 'At least one of them did not play in the chosen period.',
  'Dieses Team hat im gewählten Zeitraum nicht zusammen gespielt.': 'This team did not play together in the chosen period.',
  'Treffer auf Spieler': 'Hits to players',
  'Schaden pro Minute': 'Damage dealt per minute',
  'Erlittener Schaden pro Minute': 'Damage taken per minute',
  'Gesammeltes Material': 'Materials farmed',
  'Reboots & Revives': 'Reboots & revives',
  'Gespielte Matches': 'Matches played',
  'Jede Achse ist auf den Höheren der beiden skaliert; Werte je Match.': 'Each axis is scaled to the higher of the two; values per match.',
  'Eliminierungen pro Match': 'Eliminations per match',
  'Schaden pro Match': 'Damage per match',
  'Keine gemeinsamen Spieltage im gewählten Zeitraum.': 'No shared match days in the chosen period.',
  'Ein Punkt je gemeinsamem Spieltag - Maus darüber für den Cup.': 'One point per shared match day - hover for the cup.',
  'Cups': 'Cups',
  'Platzierungen': 'Placements',
  'Spielwerte gibt es ab Chapter 5 Season 3. Oben eine andere Saison wählen oder jemand anderen suchen.': 'Match stats exist from Chapter 5 Season 3 onward. Pick another season above or search for someone else.',
  'Karte und Leaderboard': 'Map and leaderboard',
  'Neuestes Endspiel': 'Latest final',
  'Streamer-Clips': 'Streamer clips',
  'Jeden Vormittag schneidet CompHub die drei besten Twitch-Clips der letzten 24 Stunden jedes verbundenen Streamers hochkant (Facecam oben, Spiel unten, Titel). Sie erscheinen hier unten bei den Videos.': 'Every morning CompHub cuts the three best Twitch clips of the last 24 hours of every connected streamer into vertical videos (facecam on top, gameplay below, title). They show up below with the other videos.',
  'Link für den Streamer erzeugen': 'Create link for the streamer',
  'Schick diesen Link dem Streamer. Er meldet sich bei Twitch an und stimmt zu - danach ist er verbunden (14 Tage gültig).': 'Send this link to the streamer. They sign in with Twitch and approve - then they are connected (valid for 14 days).',
  'Wo sitzt die Facecam?': 'Where is the facecam?',
  'Oben links': 'Top left',
  'Oben rechts': 'Top right',
  'Unten links': 'Bottom left',
  'Unten rechts': 'Bottom right',
  'Keine Facecam': 'No facecam',
  'Verbindung zu diesem Streamer lösen?': 'Disconnect this streamer?',
  'Noch kein Streamer verbunden.': 'No streamer connected yet.',
  'Offene Links:': 'Open links:',
  'Stufe umbenennen': 'Rename tier',
  'Antippen und umbenennen': 'Tap to rename',
  'Die Buchstaben lassen sich umbenennen.': 'Tap a letter to rename it.',
  'Eigene Tierlist bauen und die FNCS verfolgen.': 'Build your own tier list and follow the FNCS.',
  'Der Endstand ließ sich gerade nicht laden.': 'The final standings could not be loaded right now.',
  'Endstand nach beiden Tagen': 'Final standings after both days',
  'Statistik': 'Statistics',
  // Neues Spielerprofil (22.11.2026): Reiter "Statistik", Diagramme, Perzentile in Klartext.
  'weltweit': 'worldwide',
  'Karriere': 'Career',
  'Analyse': 'Analytics',
  'Diagramme': 'Charts',
  'aufsummiert': 'cumulative',
  'Vergleich mit dem Feld': 'Compared to the field',
  'dieser Cup': 'this cup',
  'gesamt bis hier': 'total so far',
  'Preisgeld über die Zeit': 'Earnings over time',
  'Top-10-Quote': 'Top-10 rate',
  'Siegquote': 'win rate',
  'Karriere-Preisgeld': 'Career earnings',
  'Zu wenige Preisgeld-Daten.': 'Too little prize-money data.',
  'Keine Platzierungen erfasst.': 'No placements recorded.',
  'Zu wenige Spieltage mit Werten.': 'Too few match days with values.',
  'Zu wenige Perzentile.': 'Too few percentiles.',
  'Keine Perzentile.': 'No percentiles.',
  'Die Linie steigt mit jedem Preisgeld — Punkt für Punkt ein Cup. Fahre über einen Punkt für Cup, Datum und Betrag.':
    'The line rises with every prize — one cup per point. Hover a point for the cup, date and amount.',
  'Jede Achse vergleicht den Spieler mit dem ganzen Feld. 100 heißt: besser als fast alle anderen Spieler, 50 heißt: Mittelfeld.':
    'Each axis compares the player against the whole field. 100 means better than almost everyone, 50 means mid-field.',
  '„Top 10 %“ heißt: nur jeder zehnte Spieler ist in diesem Wert besser.':
    'Top 10% means only one in ten players is better in this stat.',
  'Bestes einzelnes Spiel (Eliminierungen)': 'Best single game (eliminations)',
  'Punkte pro Spiel': 'Points per game',
  'Zu diesem Spieltag gibt es noch keine Zahlen.': 'There are no numbers for this match day yet.',
  'wenige': 'few',
  'viele': 'many',
  '(je Major in Vierteln)': '(per Major, in quarters)',
  'Eliminierungen in den Grand Finals': 'Eliminations in the Grand Finals',
  'Beide Endspieltage jedes Majors zusammen, Europa. Gezählt wird, was das Archiv führt - ab': 'Both final days of every Major combined, Europe. What counts is what the archive holds - from',
  'Die Aufstellung ließ sich gerade nicht laden. Bitte gleich noch einmal versuchen.': 'The table could not be loaded right now. Please try again in a moment.',
  'Der Endstand, der Beste des Tages und die Werte jedes Spielers.': "The final standings, the best player of the day and every player's numbers.",
  'Meiste Eliminierungen in {region} bei {turnier}, {datum}.': 'Most eliminations in {region} at {turnier}, {datum}.',
  'Weltweit': 'Worldwide',
  'Regionen und Weltweit': 'Regional & global stats',
  'Sieben Regionen.': 'Seven regions.',
  'Alle Spieler aus dem Archiv, nach Heimatregion gezählt: die Besten jeder Region, die Bestenlisten der Saison und eine Liste für alle zusammen.': 'Every player in the archive, counted by home region: the best of each region, the season leaderboards and one list for everyone combined.',
  'Regionen ansehen': 'View regions',
  'Für alle': 'For everyone',
  'Offen für jeden': 'Open to everyone',
  'Steht auch ohne Konto in der Leiste.': 'Also in the menu without an account.',
  'Nur für VIP': 'VIP only',
  'Sichtbar nur für dich — die Overlays für deinen Stream.': 'Visible only to you — the overlays for your stream.',
  'Nur im Dashboard': 'Dashboard only',
  'Nur hier': 'Only here',
  'Das gibt es nirgends sonst — dein Archiv, die Gespräche, dein Profil.': 'Nowhere else — your archive, your conversations, your profile.',
  'Mehrere Streams nebeneinander, in eigenen Ordnern': 'Several streams side by side, in your own folders',
  'Epics weltweite Bestenliste': "Epic's worldwide leaderboard",
  'Spieler, Spieltage, Kennzahlen': 'Players, match days, key figures',
  'Spieler und Trios einsortieren': 'Sort players and trios',
  'Wo die Teams gelandet sind — jeder Cup': 'Where the teams landed — every cup',
  'Qualifizierte, Heats und Karten der FNCS Solos': 'Qualified players, heats and maps of the FNCS Solos',
  'Tipp auf den Ausgang': 'Pick the outcome',
  'Einblendungen für deinen Stream — aus denselben Turnierdaten': 'Overlays for your stream — from the same tournament data',
  'Globals 2026': 'Globals 2026',
  'Overlays, Teams, Karte und Prognose zur Global Championship': 'Overlays, teams, map and predictions for the Global Championship',
  'POV': 'POV',
  'Dein Bild live an die freigegebenen Zuschauer senden': 'Send your picture live to the viewers you approved',
  'Deine gespeicherten Overlays, Tierlists und Prognosen': 'Your saved overlays, tier lists and predictions',
  'Bild, Twitch-Kanal und Adresse': 'Picture, Twitch channel and address',
  'Wo die Teams gelandet sind — jeder Cup, jede Saison. Karten gibt es für alle Cups, die Noble Practice führt (Europa, seit Juli 2025).': 'Where the teams landed — every cup, every season. Maps exist for every cup Noble Practice tracks (Europe, since July 2025).',
  'Keine Map gefunden.': 'No map found.',
  'Ohne Saison': 'No season',
  'Weitere Karten': 'More maps',
  'Die Maps ließen sich gerade nicht laden. Bitte gleich noch einmal versuchen.': 'The maps could not be loaded right now. Please try again in a moment.',
  'Die Karten kommen von Noble Practice und gibt es für die Cups, die dort geführt werden — Europa, seit Juli 2025. Für ältere Cups liegt keine Quelle vor; sie stehen hier nicht.': 'The maps come from Noble Practice and exist for the cups it tracks — Europe, since July 2025. There is no source for older cups, so they are not listed here.',
  'Alle Maps': 'All maps',
  'Unbekannt': 'Unknown',
  'Zu diesem Spieltag hat Noble noch keine Landepunkte.': 'Noble has no landing spots for this match day yet.',
  'Diese Karte ist nicht angegeben.': 'This map is not specified.',
  'Die Karte ließ sich nicht laden.': 'The map could not be loaded.',
  'Dieses Fenster gibt es nicht.': 'This window does not exist.',
  'Gerade nicht erreichbar.': 'Not reachable right now.',
  'Global': 'Global',
  'Meiste Eliminierungen · Bester je Region': 'Most eliminations · best player per region',
  'Division Cup': 'Division Cup',
  'Wo die Teams gelandet sind — jeder Cup, jede Saison.': 'Where the teams landed — every cup, every season.',
  'Alle Maps ansehen': 'Browse all maps',
  'Trios': 'Trios',
  'Vorschau nach Eliminierungen — bau deine eigene.': 'Preview by eliminations — build your own.',
  'Aus den Spielwerten jedes Cups — nach jedem Event erneuert.': 'Built from the in-game stats of every cup — updated after every event.',
  'Eigene Tierlist bauen, die Heats der Solos und die aktuellen Trios.': 'Build your own tier list, check the solo heats and the current trios.',
  'Alles auf einen Blick': 'Everything at a glance',
  'Wer im Finale steht, und wie er sich qualifiziert hat': 'Who is in the final, and how they qualified',
  'Die Spieler jedes Heats': 'The players of every heat',
  'Die Karte jedes Spieltags - wer wo landet': 'The map of every match day - who lands where',
  'Die Solos der Global Championship an einem Ort — wer im Finale steht, die Heats und die Karte jedes Spieltags.': 'The Global Championship solos in one place — who is in the final, the heats and the map of every match day.',
  'Qualifiziert': 'Qualified',
  'Map': 'Map',
  'Chat einblenden': 'Show chat',
  'Chat ausblenden': 'Hide chat',
  'Streamer in': 'Streamers in',
  'Ordnerliste verbergen': 'Hide folder list',
  'Du bist auf Discord live. Teile dasselbe Bild auch hier, damit deine Freigegebenen es auf CompHub sehen statt in Discord.': 'You are live on Discord. Share the same picture here too, so the people you approved watch it on CompHub instead of in Discord.',
  'Jetzt auch hier senden': 'Send here too',
  'Automatisch auf CompHub senden, sobald ich auf Discord live gehe (Hauptbildschirm mit Ton)': 'Send to CompHub automatically as soon as I go live on Discord (main screen with sound)',
  'Neuen Ordner anlegen …': 'Create a new folder …',
  'Favoriten': 'Favorites',
  'Favorit entfernen': 'Remove favorite',
  'Als Favorit merken': 'Mark as favorite',
  'Ordner umbenennen': 'Rename folder',
  'Ordner löschen': 'Delete folder',
  'Streamer suchen …': 'Search streamers …',
  'Streamer oder Stream-Titel suchen …': 'Search streamers or stream titles …',
  'Statistik noch nicht vollständig.': 'Statistics not complete yet.',
  'Drop-Karte': 'Drop map',
  'Echte Landungen': 'Actual landings',
  'Stellen: Noble Practice': 'Spots: Noble Practice',
  'Prognose aus den letzten Matches': 'Predicted from recent matches',
  'Nach Spiel 1 ersetzt durch die echten Landungen': 'replaced with actual landings after game 1',
  'nur Admins': 'admins only',
  'Keine Landung bekannt': 'No landing known',
  'Gelandet': 'Landed',
  'Matches an dieser Stelle': 'matches at this spot',
  'umkämpft': 'contested',
  'Die Landepunkte erscheinen hier, sobald die Karte zu diesem Turnier steht.': 'The landing spots will appear here as soon as the map for this tournament is ready.',
  'Die Replays dieses Spieltags werden gerade noch ausgewertet - einzelne Werte können noch fehlen. Spätestens 24 Stunden nach Cup-Ende ist alles da.': 'The replays of this match day are still being analysed - some values may still be missing. Everything is in place no later than 24 hours after the cup ends.',
  'Chat an': 'Chat on',
  'Chat aus': 'Chat off',
  'Wähle links einen Streamer oder ein Pro-POV.': 'Pick a streamer or a pro POV on the left.',
  'Der Profi streamt gerade in einem Discord-Sprachkanal': 'The pro is streaming in a Discord voice channel right now',
  'Der Profi sitzt in einem Discord-Sprachkanal': 'The pro is in a Discord voice channel',
  'Installieren per Befehl': 'Install with a command',
  'Befehl kopiert — in cmd einfügen': 'Command copied — paste it into cmd',
  'Kopiert einen Befehl für die Eingabeaufforderung (cmd): installiert oder aktualisiert das Programm ohne Anmeldung. Das Programm aktualisiert sich danach von selbst.': 'Copies a command for the Command Prompt (cmd): installs or updates the program without signing in. The program then updates itself.',
  'Noble ({name}): {formen} Formen, {teams} Teams. Die {alt} Formen und Zuordnungen dieser Karte werden ersetzt — mit Strg+Z kommst du zurück.': 'Noble ({name}): {formen} shapes, {teams} teams. The {alt} shapes and assignments of this map will be replaced — Ctrl+Z brings them back.',
  'Weitermachen': 'Continue',
  'Datenschutz': 'Privacy',
  'Nutzungsbedingungen': 'Terms of Use',
  'Datenschutz-Einstellungen': 'Privacy settings',
  'So zählen wir': 'How we count',
  'So funktioniert es': 'How it works',
  'Mehr erfahren': 'Learn more',
  'Woher jede Zahl kommt': 'Where every number comes from',
  'Wie wir jeden Wert holen, auswerten und zählen.': 'How we get, analyse and count every stat.',
  'Epic liefert diesen Wert für diesen Cup nicht mit.': 'Epic does not provide this value for this cup.',
  'Diese Werte stammen direkt aus Epics Bestenliste und gelten je Team (Duo oder Trio), nicht je Spieler. Werte je einzelnem Spieler stehen nur in den Replays — zu diesem Cup liegen sie nicht vor.': 'These values come straight from Epic\'s leaderboard and apply per team (duo or trio), not per player. Values per individual player only exist in the replays — they are not available for this cup.',
  'Wird aus den Replays nachgetragen, sobald sie ausgewertet sind': 'Will be added from the replays as soon as they have been processed',
  'Dieser Wert kommt aus den Server-Replays. Epic löscht sie nach 31 Tagen — für diesen Cup wurden sie nicht aufgezeichnet.': 'This value comes from the server replays. Epic deletes them after 31 days — they were not recorded for this cup.',
  'Discord-Server': 'Discord servers',
  'CompHub kann auf Discord-Servern ankündigen, wenn du live gehst. Lade CompHub auf einen Server ein — es legt dort den Kanal „comphub-dashboard" an, in dem ein Server-Admin festlegt, wohin die Meldungen kommen. Hier wählst du, auf welchen Servern dein POV angekündigt wird. Das Bild selbst sehen nur deine Freigegebenen auf CompHub.': 'CompHub can announce on Discord servers when you go live. Invite CompHub to a server — it creates the channel "comphub-dashboard" there, where a server admin chooses where the messages go. Here you choose on which servers your POV is announced. Only the people you approved can see the picture itself, on CompHub.',
  'CompHub zu einem Server einladen': 'Invite CompHub to a server',
  'Neu prüfen': 'Check again',
  'CompHub fehlt die Berechtigung „Kanäle verwalten"': 'CompHub is missing the "Manage Channels" permission',
  'Meldungs-Kanal gewählt': 'Announcement channel chosen',
  'Noch kein Meldungs-Kanal — ein Server-Admin wählt ihn in #comphub-dashboard': 'No announcement channel yet — a server admin picks it in #comphub-dashboard',
  'Ankündigen an': 'Announce on',
  'Ankündigen aus': 'Announce off',
  'CompHub ist noch auf keinem Server.': 'CompHub is not on any server yet.',
  'POV-Statistik': 'POV stats',
  'Mit Statistik': 'With stats',
  'Mit Statistik (bei Profis mit verbundenem Konto)': 'With stats (for pros with a connected account)',
  'Position der Statistik': 'Stats position',
  'Größe der Statistik': 'Stats size',
  'Mitte': 'Middle',
  'Wartet auf das erste Match': 'Waiting for the first match',
  'Spielt gerade in keinem Cup': 'Not playing in a cup right now',
  'Nicht angemeldet.': 'Not signed in.',
  'Nicht gelöst.': 'Not disconnected.',
  'Epic Games': 'Epic Games',
  'Mit Epic Games verbinden': 'Connect with Epic Games',
  'Verbunden mit Epic Games': 'Connected with Epic Games',
  'Von Epic bestätigt': 'Verified by Epic',
  'Vom Betreiber zugewiesen': 'Assigned by the operator',
  'Verbindung lösen': 'Disconnect',
  'Meine Stats öffnen': 'Open my stats',
  'Verbinde dein Epic-Konto, dann findest du deine Werte in der Statistik mit einem Klick und dein Team ist in jeder Turniertabelle hervorgehoben. Epic bestätigt dabei selbst, dass das Konto dir gehört — du gibst kein Passwort an uns.': 'Connect your Epic account and you will find your numbers in the statistics with one click, and your team is highlighted in every tournament table. Epic itself confirms that the account is yours — you never give us a password.',
  'Die Epic-Verbindung wird gerade eingerichtet. Bis dahin kann dir der Betreiber dein Epic-Konto zuweisen.': 'The Epic connection is being set up. Until then the operator can assign your Epic account to you.',
  'Epic Games ist verbunden.': 'Epic Games is connected.',
  'Die Verbindung mit Epic wurde abgebrochen.': 'The connection with Epic was cancelled.',
  'Dieses Epic-Konto ist schon mit einem anderen CompHub-Konto verbunden.': 'This Epic account is already connected to another CompHub account.',
  'Dir wurde bereits ein anderes Epic-Konto zugewiesen. Das gilt, bis der Betreiber es ändert.': 'You were already assigned a different Epic account. That one stays until the operator changes it.',
  'Die Verbindung mit Epic hat nicht geklappt. Bitte versuche es noch einmal.': 'Connecting with Epic did not work. Please try again.',
  'Diese Verknüpfung hat der Betreiber gesetzt und kann nur von ihm geändert werden.': 'The operator set this link and only the operator can change it.',
  'Meine Stats': 'My stats',
  'Mein Team': 'My team',
  'Zu meinem Team': 'Jump to my team',
  'Programm für Windows laden': 'Download Windows app',
  'Das Dashboard als Windows-Programm: läuft im Hintergrund weiter, die Anmeldung bleibt gespeichert.': 'The dashboard as a Windows app: keeps running in the background, your sign-in is remembered.',
  'Nächstes Update': 'Next update',
  'Cup beendet — Endstand, keine weiteren Updates geplant': 'Cup finished — final standings, no further updates planned',
  'Dein Discord-Konto ist nicht zugewiesen — so sieht CompHub nicht, wenn du in einem Sprachkanal streamst.': 'Your Discord account is not assigned — so CompHub cannot see when you stream in a voice channel.',
  'Jetzt zuweisen': 'Assign now',
  'Auf Discord live': 'Live on Discord',
  'Im Discord-Sprachkanal': 'In a Discord voice channel',
  'In Discord ansehen': 'Watch in Discord',
  'Discord LIVE': 'Discord LIVE',
  'Discord-Konto': 'Discord account',
  'Wähle dein Konto im CompHub-Discord. Gehst du dort in einen Sprachkanal und teilst deinen Bildschirm („Live gehen"), sehen freigegebene VIPs auf der Streams-Seite „Live auf Discord" mit einem Knopf, der den Kanal öffnet.': 'Choose your account in the CompHub Discord. When you join a voice channel there and share your screen ("Go Live"), approved VIPs see "Live on Discord" on the Streams page with a button that opens the channel.',
  'verknüpftes Konto': 'linked account',
  'Im Sprachkanal und streamt': 'In a voice channel and streaming',
  'Im Sprachkanal': 'In a voice channel',
  'Gerade in keinem Sprachkanal': 'Not in a voice channel right now',
  'Noch kein Discord-Konto zugewiesen.': 'No Discord account assigned yet.',
  'Discord-Namen suchen …': 'Search Discord names …',
  'Kein Mitglied gefunden — du musst im CompHub-Discord sein.': 'No member found — you need to be in the CompHub Discord.',
  'Ton wird geteilt': 'Sound is being shared',
  'Kein Ton — beim Teilen den ganzen Bildschirm wählen und „Systemaudio teilen" anhaken.': 'No sound — when sharing, choose the entire screen and tick "Share system audio".',
  'Dein Browser kann den schnellen Weg nicht — mit Chrome oder Edge ist die Verzögerung deutlich kleiner.': 'Your browser cannot use the fast path — with Chrome or Edge the delay is much smaller.',
  'Namensbanner zeigen': 'Show name banner',
  'Klein': 'Small',
  'Groß': 'Large',
  'Ton an': 'Sound on',
  'Stumm': 'Mute',
  'Lautstärke': 'Volume',
  'POV-Banner': 'POV banner',
  'Namensbanner auf Pro-POVs': 'Name banner on pro POVs',
  'Testbild senden': 'Send test picture',
  'Sendet Farbbalken und eine Uhr statt deines Spiels — zum Ausprobieren. Du siehst es danach auf der Streams-Seite.': 'Sends colour bars and a clock instead of your game — for trying things out. You will see it on the Streams page afterwards.',
  'Standard: dein Spielerfoto': 'Default: your player photo',
  'Es erscheint im Namensbanner deines POVs — bei Zuschauern, die „Mit Profilbild" eingestellt haben. Ohne eigene Wahl ist es dein Spielerfoto.': 'It appears in the name banner of your POV — for viewers who turned on "With profile picture". Without a choice of your own it is your player photo.',
  'Alle VIPs von CompHub. Hake einzeln an, wer dein POV auf der Streams-Seite sehen darf.': 'All CompHub VIPs. Tick one by one who may watch your POV on the Streams page.',
  'Noble hat für diesen Spieltag keine Karte.': 'Noble has no map for this match day.',
  'Bei Noble gibt es diese Spieltage — klick einen an, um dessen Formen und Spieler zu übernehmen. Deine Karte bleibt unverändert, bis du bestätigst.': 'Noble has these match days — click one to take over its shapes and players. Your map stays unchanged until you confirm.',
  'Die Liste der Spieltage von Noble ließ sich nicht laden. Versuch es gleich noch einmal.': 'The list of match days from Noble could not be loaded. Try again in a moment.',
  'Noble kennt diesen Spieltag, hat aber noch keine Formen eingetragen — die Karte bleibt, wie sie ist.': 'Noble knows this match day but has no shapes yet — the map stays as it is.',
  'Noble ({name}): {formen} Formen, {teams} Teams. Die {alt} Formen und Zuordnungen dieser Karte werden ersetzt — mit Strg+Z kommst du zurück. Weitermachen?': 'Noble ({name}): {formen} shapes, {teams} teams. The {alt} shapes and assignments of this map will be replaced — Ctrl+Z brings them back. Continue?',
  'Eigene Karten': 'Own maps',
  'umbenennen und hochladen': 'rename and upload',
  'Wer wo landet. Das Breitbild lässt sich rechts umschalten.': 'Who lands where. The wide view can be toggled on the right.',
  'Optional: Trage einen Discord-Webhook deines Servers ein (Kanal → Integrationen → Webhooks). Sobald du live gehst, meldet CompHub es dort — das Bild selbst sehen nur deine Freigegebenen auf CompHub.': 'Optional: enter a Discord webhook of your server (channel → Integrations → Webhooks). As soon as you go live, CompHub announces it there — only the people you approve see the picture itself, on CompHub.',
  'Link für OBS kopieren': 'Copy link for OBS',
  'Link kopiert — in OBS als Browserquelle einfügen. Nicht weitergeben.': 'Link copied — paste it into OBS as a browser source. Do not share it.',
  'Der Link ließ sich nicht erzeugen.': 'The link could not be created.',
  'Teile dein Spielfenster direkt hier. Nur die VIPs, die du rechts freigibst, sehen es — nicht auf Twitch, nicht öffentlich.': 'Share your game window right here. Only the VIPs you approve on the right can see it — not on Twitch, not public.',
  'Teilen beenden': 'Stop sharing',
  'Bild teilen und live gehen': 'Share screen and go live',
  'Du bist live': 'You are live',
  'Nicht live': 'Not live',
  'Verbindung zu langsam': 'Connection too slow',
  'Lass diesen Tab offen. Beim Wechseln zu anderen Seiten dieser Webseite läuft das Teilen weiter; Tab schließen oder Neuladen beendet es.': 'Keep this tab open. Sharing continues when you switch to other pages of this site; closing the tab or reloading ends it.',
  'Im Auswahlfenster „Fenster" oder „Bildschirm" wählen — für den Ton „Systemaudio teilen" anhaken. Die Qualität darunter gilt, bis du das Teilen beendest.': 'In the picker choose “Window” or “Screen” — tick “Share system audio” for sound. The quality below applies until you stop sharing.',
  'Das Bild lässt sich nicht teilen.': 'The screen could not be shared.',
  'Gilt für das, was du hier teilst. Weniger Bitrate heißt weniger Datenverkehr und eine leichtere Verbindung; zum Ändern kurz beenden und neu teilen.': 'Applies to what you share here. Less bitrate means less traffic and a lighter connection; to change it, stop and share again.',
  'Optional: Trage einen Discord-Webhook deines Servers ein (Kanal → Integrationen → Webhooks). Sobald du live gehst, meldet CompHub es dort. Das Video läuft über Twitch — Discord erlaubt Bots keine Bildschirmübertragung zu empfangen.': 'Optional: enter a Discord webhook of your server (channel → Integrations → Webhooks). As soon as you go live, CompHub announces it there. The video runs over Twitch — Discord does not let bots receive screen shares.',
  'Das ist kein gültiger Discord-Webhook.': 'That is not a valid Discord webhook.',
  'gleich live': 'live soon',
  'Nur für Profis': 'Pros only',
  'Dieses Dashboard gibt es nur für Profis mit freigeschaltetem Konto.': 'This dashboard is only for pros with an enabled account.',
  'Dein POV': 'Your POV',
  'Das POV läuft über deinen Twitch-Kanal. Starte dort deinen Stream und melde dich hier live — die VIPs, die du freigibst, sehen es dann auf der Streams-Seite.': 'Your POV runs on your Twitch channel. Start your stream there and go live here — the VIPs you approve will then see it on the Streams page.',
  'Du bist hier live gemeldet, aber auf Twitch läuft dein Stream noch nicht.': 'You are marked live here, but your stream is not running on Twitch yet.',
  'Qualität': 'Quality',
  'Weniger Bitrate heißt weniger Verzögerung. Stelle diese Werte in OBS ein (Ausgabe → Streaming) und aktiviere bei Twitch den Low-Latency-Modus.': 'Less bitrate means less delay. Set these values in OBS (Output → Streaming) and enable low-latency mode on Twitch.',
  'HUD-Banner': 'HUD banner',
  'Ein kleines Banner mit deinem Namen auf deinem POV, damit man sofort sieht, wessen POV es ist.': 'A small banner with your name on your POV, so everyone sees right away whose POV it is.',
  'Position': 'Position',
  'Mit Profilbild': 'With profile picture',
  'Text (leer = dein Name)': 'Text (empty = your name)',
  'Wer dein POV sehen darf': 'Who may watch your POV',
  'Alle VIPs von CompHub. Hake an, wer dein POV auf der Streams-Seite sehen darf.': 'All CompHub VIPs. Tick who may watch your POV on the Streams page.',
  'Alle auswählen': 'Select all',
  'Keinen': 'None',
  'Keine VIPs gefunden': 'No VIPs found',
  'Es erscheint im HUD-Banner deines POVs, wenn „Mit Profilbild" an ist.': 'It appears in the HUD banner of your POV when “With profile picture” is on.',
  'Deinen Namen und dein Passwort änderst du unter': 'You change your name and password under',
  'Nicht ladbar': 'Could not be loaded',
  'Live beenden': 'End live',
  'Live gehen': 'Go live',
  'Du bist live gemeldet': 'You are marked live',
  'Nicht live gemeldet': 'Not marked live',
  'VIP suchen …': 'Search VIPs …',
  'Max': 'Max',
  'Mittel': 'Medium',
  'Niedrig': 'Low',
  'Oben': 'Top',
  'Unten': 'Bottom',
  'Links': 'Left',
  'Rechts': 'Right',
  'Pro-POVs': 'Pro POVs',
  '1080p60 · 8000 kbit/s · bestes Bild, etwas mehr Verzögerung': '1080p60 · 8000 kbit/s · best picture, slightly more delay',
  '720p60 · 4500 kbit/s · guter Mittelweg': '720p60 · 4500 kbit/s · good middle ground',
  '720p30 · 2500 kbit/s · möglichst wenig Verzögerung': '720p30 · 2500 kbit/s · as little delay as possible',
  'Für diesen Spieltag hat Noble noch keine Landepunkte eingetragen.': 'Noble has not entered any drop spots for this match day yet.',
  'Ortsnamen zeigen': 'Show place names',
  'Die Globals-Seiten werden einzeln vergeben — mit einem gewöhnlichen Konto sind sie nicht zugänglich.': 'The Globals pages are granted individually — an ordinary account cannot open them.',
  'Quelle: Noble Practice. Die Seite erneuert sich alle zwei Minuten.': 'Source: Noble Practice. The page refreshes every two minutes.',
  'Qualifiziert für das Finale': 'Qualified for the finals',
  'Alle, die Noble im Finale führt — gruppiert danach, wie sie sich qualifiziert haben.': 'Everyone Noble lists in the finals — grouped by how they qualified.',
  'Noch hat sich niemand qualifiziert.': 'Nobody has qualified yet.',
  'Heats': 'Heats',
  'Noch keine Heats eingeteilt.': 'No heats assigned yet.',
  'Noch keine Spieler eingetragen.': 'No players entered yet.',
  'Die Landepunkte und wer wo steht, kommen unverändert von Noble Practice.': 'The drop spots and who stands where come unchanged from Noble Practice.',
  'direkt qualifiziert': 'directly qualified',
  'über den Heat': 'via the heat',
  'Die Formen und Zuordnungen dieser Karte werden durch die von Noble ersetzt. Mit Strg+Z kommst du zurück. Weitermachen?': 'The shapes and assignments of this map will be replaced by the ones from Noble. Ctrl+Z brings them back. Continue?',
  'Formen von Noble übernommen': 'shapes taken over from Noble',
  'Teams eingetragen': 'teams placed',
  'nicht in deiner Liste, von Noble ergänzt': 'not in your list, added from Noble',
  'Formen und Spieler dieses Spieltags von Noble übernehmen. Auch zum Aktualisieren kurz vor dem Cup.': 'Take over the shapes and players of this match day from Noble. Also use it to refresh shortly before the cup.',
  'Von Noble aktualisieren': 'Refresh from Noble',
  'Spieltag bei Noble': 'Match day at Noble',
  'Alle Streams sind ausgeblendet oder offline. Die Seitenleiste zeigt sie, auch die Offline-Streams.': 'All streams are hidden or offline. The sidebar shows them, including the offline streams.',
  'alle wählen': 'select all',
  'Ordner gewählt': 'folders selected',
  'Nur Live laden': 'Load live only',
  'Alle hinzufügen': 'Add everyone',
  'Der Ordner ist leer': 'The folder is empty',
  'Speichern in': 'Save to',
  'Streams von der Wand nehmen? Sie bleiben in ihren Ordnern, und du kannst es rückgängig machen.': 'streams — remove them from the wall? They stay in their folders, and you can undo it.',
  'Alle Offline-Streams zeigen': 'Show all offline streams',
  'Die Wand durch alle ersetzen, die in diesen Ordnern gerade senden': 'Replace the wall with everyone who is live in these folders',
  'Alle aus diesen Ordnern zur Wand hinzufügen, auch Offline': 'Add everyone from these folders to the wall, including offline',
  'Die Wand durch alle ersetzen, die in diesem Ordner gerade senden': 'Replace the wall with everyone who is live in this folder',
  'Alle aus dem Ordner zur Wand hinzufügen, auch Offline': 'Add everyone from the folder to the wall, including offline',
  'Steht auf der Wand': 'On the wall',
  'Auf die Wand holen': 'Put on the wall',
  'Aus dem Ordner entfernen': 'Remove from folder',
  'Streamer zum Ordner hinzufügen …': 'Add a streamer to the folder …',
  'Streamer zum Ordner hinzufügen': 'Add a streamer to the folder',
  'Nur diese Sitzung': 'This session only',
  'Offline nicht mehr zeigen': 'Stop showing when offline',
  'Auch offline zeigen': 'Show even when offline',
  'Offline-Streams zeigen': 'Show offline streams',
  'Alle Streams sind ausgeblendet. Die Seitenleiste blendet sie wieder ein.': 'All streams are hidden. Use the sidebar to show them again.',
  'Mehrere Twitch-Streams gleichzeitig, mit automatisch passender Anordnung. Öffne die Seitenleiste, um Streams hinzuzufügen.': 'Watch several Twitch streams at once with an automatic layout. Open the sidebar to add streams.',
  'zum Umschalten der Seitenleiste': 'to toggle the sidebar',
  'Rückgängig': 'Undo',
  'Overlay gelöscht': 'Overlay deleted',
  'Zuletzt gelöscht': 'Recently deleted',
  'Wiederherstellen': 'Restore',
  'Nicht gelöscht': 'Not deleted',
  'Nicht wiederhergestellt': 'Not restored',
  'Keine Verbindung': 'No connection',
  'Nicht gespeichert – Server antwortet nicht': 'Not saved – server is not responding',
  'Wie alle': 'Same as all',
  'Kanal ändern': 'Edit channel',
  'Seitenleiste öffnen (Strg + B)': 'Open sidebar (Ctrl + B)',
  'Seitenleiste öffnen': 'Open sidebar',
  'Lösen': 'Unpin',
  'Anheften': 'Pin',
  'Angeheftet': 'Pinned',
  'Zum Verschieben ziehen': 'Drag to move',
  'Qualität dieses Streams': 'Quality of this stream',
  'zum Umschalten': 'to toggle',
  'Stream hinzufügen': 'Add stream',
  'Streams von der Wand nehmen? Du kannst es danach rückgängig machen.': 'streams — remove them from the wall? You can undo it afterwards.',
  'Noch keine Streams hinzugefügt': 'No streams added yet',
  'Kein Stream passt zur Suche': 'No stream matches the search',
  'Noch keine Ordner': 'No folders yet',
  'Laden': 'Load',
  'Wand als Ordner speichern': 'Save wall as folder',
  'Stream-Qualität': 'Stream quality',
  'Stream-Steuerung': 'Stream controls',
  'Einzelansicht': 'Single view',
  'Seitenleiste schließen': 'Close sidebar',
  'Kanalname …': 'Channel name …',
  'Alle ausblenden': 'Hide all',
  'Alle einblenden': 'Show all',
  'Alle entfernen': 'Remove all',
  'Liste einklappen': 'Collapse list',
  'Liste ausklappen': 'Expand list',
  'Streams durchsuchen …': 'Search streams …',
  'Zum Sortieren ziehen': 'Drag to reorder',
  'Einblenden': 'Show',
  'In Ordner legen': 'Add to folder',
  'Ordner auf die Wand laden und die Wand ersetzen': 'Load the folder onto the wall, replacing it',
  'Alle aus dem Ordner zur Wand hinzufügen': 'Add everyone from the folder to the wall',
  'Name des Ordners …': 'Folder name …',
  'Auf Auto zurücksetzen': 'Reset to Auto',
  'Alle pausierten abspielen': 'Play all paused streams',
  'Alle pausieren': 'Pause all streams',
  'Alle stummschalten': 'Mute all streams',
  'Alle neu laden': 'Reload all streams',
  'Passe die Ansicht an dich an': 'Customize your viewing experience',
  'Abfrage alle': 'Poll every',
  'Tastenkürzel': 'Keyboard shortcuts',
  'Auf ein Kürzel klicken, um es zu ändern. Esc bricht ab.': 'Click a shortcut to change it. Esc cancels.',
  'Die Seitenleiste öffnet und schließt Strg + B.': 'Ctrl + B opens and closes the sidebar.',
  'Auf Standard zurücksetzen': 'Reset to defaults',
  'Der Stream bleibt an seinem Platz.': 'The stream keeps its place.',
  'Player': 'Player',
  'Von überall ziehen': 'Drag from anywhere',
  'Qualität je Stream': 'Per-stream quality',
  'Abgerundete Ecken': 'Rounded corners',
  'Tooltips': 'Tooltips',
  'Tabs synchron halten': 'Cross-tab stream sync',
  'Stream-Modus: Kopfzeile ausblenden': 'Stream mode: hide the top navigation',
  'Andere im Vollbild stummschalten': 'Mute others on fullscreen',
  'Quelle im Vollbild': 'Source quality on fullscreen',
  'Qualität beim Verlassen zurücksetzen': 'Revert quality on exit',
  'Beim Verlassen stummschalten': 'Mute on exit',
  'Live-Status': 'Live status',
  'Live-Status abfragen': 'Live status polling',
  'Darstellung': 'Appearance',
  'Dunkler Modus': 'Dark mode',
  'Taste drücken …': 'Press a key …',
  'Alle stumm': 'Mute all',
  'Alle Streams stummschalten': 'Mute all streams',
  '360p-Qualität': '360p quality',
  'Alle Streams auf 360p stellen': 'Set all streams to 360p',
  'Auto-Qualität': 'Auto quality',
  'Alle Streams auf Auto stellen': 'Set all streams to auto',
  'Ziehen von überall': 'Drag anywhere',
  'Ziehen von überall ein- oder ausschalten': 'Toggle drag-from-anywhere mode',
  'Alle Streams neu laden': 'Reload all streams',
  'Offline-Seiten': 'Offline pages',
  'Was gerade nicht online ist': 'What is not online right now',
  'Alle Seiten sind online.': 'All pages are online.',
  'Der Zustand der Seiten ließ sich gerade nicht abrufen.': 'The state of the pages could not be loaded right now.',
  'Für alle außer dir verschwunden.': 'Gone for everyone except you.',
  'Sichtbar, aber gesperrt: Besucher lesen einen Hinweis.': 'Visible but locked: visitors read a notice.',
  'Ansehen': 'View',
  'Wieder online geht eine Seite nur, wenn du es sagst. Der Schalter liegt unter Bereiche ein- und ausschalten.': 'A page only goes back online when you say so. The switch is under switching sections on and off.',
  'Globals (VIP)': 'Globals (VIP)',
  'Alles aktualisieren': 'Refresh everything',
  'Wird gestartet …': 'Starting …',
  'Alles neu holen? Das startet den Datenlauf (Statistiken, Power Rankings, Startseite), den Org-Kader und den Team-Verlauf. Es dauert gut eine Stunde.': 'Refresh everything? This starts the data run (statistics, power rankings, home page), the org roster check and the team history. It takes a little over an hour.',
  'Läufen gestartet': 'runs started',
  'Admin-Center': 'Admin center',
  'Läuft alles? Was wartet auf dich?': 'Is everything running? What is waiting for you?',
  'Usage': 'Usage',
  'Besucher, Konten, Zugänge': 'Visitors, accounts, access',
  'Ladezeiten der Seiten': 'Page load times',
  'letzte 24 Stunden': 'last 24 hours',
  'Der Verlauf beginnt mit der nächsten Seitenprüfung.': 'The history starts with the next page check.',
  'sonst etwa': 'usually about',
  'Spieler je Team': 'Players per team',
  'Trio': 'Trio',
  'Dreigeteilt': 'Three-way split',
  'Mitte groß': 'Large centre',
  'Reihe': 'Row',
  'Kompakt': 'Compact',
  'Drei Fotos nebeneinander, Gesicht mittig, die Zahlen groß darunter.': 'Three photos side by side, face centred, the numbers large underneath.',
  'Das mittlere Foto größer, die beiden äußeren schmaler.': 'The middle photo larger, the two outer ones narrower.',
  'Drei Fotos links, Namen und Zahlen rechts daneben.': 'Three photos on the left, names and numbers on the right.',
  'Kleine Fotos und eine knappe Zeile — für wenig Platz.': 'Small photos and a short line — for tight spaces.',
  'Die Vorschau zeigt Beispieldaten, bis drei Spieler gewählt sind.': 'The preview shows example data until three players are chosen.',
  'Seitenprüfung': 'Site check',
  'Antworten alle Seiten?': 'Do all pages respond?',
  'Sicherung': 'Backup',
  'Tägliche Kopie der gepflegten Dateien': 'Daily copy of the maintained files',
  'Live-Replays': 'Live replays',
  'Laufende Cups einsammeln': 'Collect running cups',
  'Offene Aufträge': 'Open tasks',
  'Nur Organisationen mit Lücken': 'Only organizations with gaps',
  'Es fehlt noch etwas': 'Something is still missing',
  'in der Frist noch offen': 'still open within the deadline',
  'nicht mehr zu holen': 'no longer retrievable',
  'Spieltage erfasst': 'match days recorded',
  'Die planmäßigen Läufe holen sie von selbst — Epic hält ein Replay 31 Tage vor.': 'The scheduled runs fetch them on their own — Epic keeps a replay for 31 days.',
  'Älter als 31 Tage: Epic hat diese Replays gelöscht. Das lässt sich nicht nachholen.': 'Older than 31 days: Epic deleted these replays. They cannot be recovered.',
  'Jeder Spieltag mit seinen Runden, auch die offenen Qualifikationen.': 'Every match day with its rounds, including the open qualifiers.',
  'Aus den Server-Replays kommen Eliminierungen, Knocks, Waffe und Zeitpunkt — und wer wen ausgeschaltet hat. Dazu liest ein eigener Leser Schaden und Treffer und rechnet die Solo Clutch Points. Das gilt für jeden Spieltag bis 250 Matches; offene Runden mit mehreren hundert Lobbys werden nicht gelesen (rund 140 MB je Replay).': 'The server replays provide eliminations, knocks, weapon and time — and who eliminated whom. A custom reader adds damage and hits and calculates the solo clutch points. This applies to every match day up to 250 matches; open rounds with several hundred lobbies are not read (around 140 MB per replay).',
  'Admin-Zentrale': 'Admin center',
  'Läuft alles?': 'Is everything running?',
  'Was wartet auf dich?': 'What is waiting for you?',
  'Aktualisieren': 'Refresh',
  'Der Zustand der Läufe ließ sich gerade nicht abrufen.': 'The state of the runs could not be fetched right now.',
  'Meldungen im Posteingang': 'Messages in the inbox',
  'Replays in der Frist noch offen': 'Replays still open within the deadline',
  'Läufe mit Problem': 'Runs with a problem',
  'aller Replays ausgewertet': 'of all replays analysed',
  'Alles ruhig — nichts wartet auf dich.': 'All quiet — nothing is waiting for you.',
  'vor {n} Min': '{n} min ago',
  'vor {n} Std': '{n} h ago',
  'wartet': 'waiting',
  'OK': 'OK',
  'Fehlgeschlagen': 'Failed',
  'Datenlauf': 'Data run',
  'Statistiken, Profile, Startseite': 'Statistics, profiles, start page',
  'Rückstand abarbeiten': 'Work off the backlog',
  'Punkte je Spieltag': 'Points per match day',
  'Org-Kader': 'Org rosters',
  'Abgleich mit Liquipedia': 'Sync with Liquipedia',
  'Team-Verlauf': 'Team history',
  'Spielerhistorie': 'Player history',
  'noch kein Lauf': 'no run yet',
  'der letzte Lauf ist gescheitert': 'the last run failed',
  'länger nichts gelaufen als üblich': 'nothing ran for longer than usual',
  'Inhalte': 'Content',
  'Spieler & Teams': 'Players & teams',
  'Daten & Replays': 'Data & replays',
  'Nutzer & Zugang': 'Users & access',
  'Posteingang': 'Inbox',
  'Mein Archiv': 'My archive',
  'Alles, was du gespeichert hast, an einer Stelle — zum Öffnen, Bearbeiten und Wiederverwenden.': 'Everything you saved in one place — to open, edit and reuse.',
  'Tierlists': 'Tier lists',
  'Prognose': 'Prediction',
  'Zur Tierlist': 'Go to tier list',
  'Noch kein Overlay gespeichert. In einem der Baukästen unter Overlays auf „Anlegen“ drücken — danach steht es hier.': 'No overlay saved yet. Press “Create” in one of the builders under Overlays — it will show up here.',
  'Noch keine Tierlist gespeichert. Sobald du in der Tierlist Spieler einstufst, speichert sie sich auf deinem Konto und steht hier.': 'No tier list saved yet. As soon as you rank players in the tier list it saves to your account and shows up here.',
  'eingestuft': 'ranked',
  'Öffnen': 'Open',
  'Adresse für OBS kopieren': 'Copy address for OBS',
  'Dieses Overlay wirklich löschen? Die Adresse in OBS zeigt danach nichts mehr.': 'Delete this overlay? The address in OBS will show nothing afterwards.',
  'Meine Globals-Prognose': 'My Globals prediction',
  'Deine eigene Prognose zur Global Championship': 'Your own prediction for the Global Championship',
  'Deine gespeicherten Overlays: Dashboard → Mein Archiv': 'Your saved overlays: Dashboard → My archive',
  'Die Liste ließ sich gerade nicht laden. Bitte gleich noch einmal versuchen.': 'The list could not be loaded right now. Please try again in a moment.',
  'Team Banner': 'Team Banner',
  'Custom': 'Custom',
  'Auswählen': 'Select',
  'Zwei Spieler nebeneinander, mit Foto und ihren Werten — Foto selbst wählbar': 'Two players side by side, with photo and their stats — photo of your choice',
  'Die vordersten Plätze eines Cups — live, mit Seitenwechsel': 'The top places of a cup — live, with page turning',
  'Offspawns, 1v1, 2v2 und alles andere — Stand von Hand, Titel frei': 'Off-spawns, 1v1s, 2v2s and anything else — score by hand, free title',
  'Such dir die Art aus, die du brauchst. Die Adresse in OBS bleibt immer dieselbe — was du einstellst, ist im Stream nach wenigen Sekunden zu sehen.': 'Pick the kind you need. The address in OBS always stays the same — what you set up shows in the stream after a few seconds.',
  'Die Vorschauen zeigen Beispielwerte.': 'The previews show example values.',
  'Tournament Maps': 'Tournament Maps',
  'Wo die Teams vor jedem Cup gelandet sind': 'Where the teams landed before every cup',
  'Wo die Teams vor jedem Cup gelandet sind. Karte öffnen, Namen und Breitbild lassen sich dort umschalten.': 'Where the teams landed before every cup. Open a map to switch names and wide view there.',
  'Die Karten ließen sich gerade nicht laden. Bitte gleich noch einmal versuchen.': 'The maps could not be loaded right now. Please try again in a moment.',
  'Keine Karte gefunden.': 'No map found.',
  'Teams gesetzt': 'teams placed',
  'Maps': 'Maps',
  'Spot': 'Spot',
  'Karte öffnen →': 'Open map →',
  'Die Karten vor den Cups, auf denen das Team dieses Spielers einen Spot hat.': 'The maps before the cups on which this player\'s team has a spot.',
  'Solo Clutch Points': 'Solo Clutch Points',
  'Details': 'Details',
  'Clutch-Spiele': 'Clutch games',
  'Solo-Zeit': 'Solo time',
  'aus {n} Spieltagen mit Replay-Auswertung': 'from {n} match days with replay data',
  'Punkte, die ein Spieler allein im Team holt: Platzierungen und Eliminierungen, nachdem sein Mitspieler ausgeschieden ist. Gezählt aus den Replays.': 'Points a player earns on their own: placements and eliminations after their teammate is out. Counted from the replays.',

  // Admin Tools im Dashboard.
  'Deine Rolle': 'Your role',
  'Werkzeuge': 'Tools',
  'nicht freigegeben': 'not granted',
  'zur Übersicht der Verwaltung': 'to the admin overview',
  'Kontoverwaltung': 'Account management',
  'Rollen vergeben, VIP befristen, Konten sperren':
    'Assign roles, time-limit VIP, block accounts',
  'Namen umbenennen, Flaggen und Stufen pflegen':
    'Rename players, maintain flags and tiers',
  'Einblendungen für den Stream bauen': 'Build stream overlays',

  // Die gemeinsame Kontoliste.
  'Schlüssel': 'Key',

  // Spieler aus einem eingefuegten Kartenbild lesen.
  'Spieler aus dem Bild lesen': 'Read players from the image',
  'Texterkennung wird geladen …': 'Loading text recognition …',
  'Bild wird gelesen': 'Reading image',
  ['Namen werden im Archiv gesucht …']:
    'Looking the names up in the archive …',
  ['In dem Bild war kein Text zu lesen.']:
    'No text could be read in that image.',
  ['Kein gelesener Name passte zu einem Konto im Archiv.']:
    'None of the names read matched an account in the archive.',
  ['Die Texterkennung ließ sich nicht laden — dafür braucht der '
    + 'Browser einmalig eine Internetverbindung.']:
    'Text recognition could not be loaded — the browser needs an '
    + 'internet connection once for that.',
  'Spieler im Bild gefunden': 'players found in the image',
  'gelesen als': 'read as',
  ['zusammenstehende Namen zu einem Team verbinden']:
    'join names standing together into one team',
  ['auf die Form setzen, in der sie stehen']:
    'place them on the shape they stand in',
  'verwerfen': 'discard',
  ['Aus dem Bild kommen nur Namen — keine Formen, kein Hintergrund. Wo '
    + 'die Erkennung etwas anderes gelesen hat, steht es in '
    + 'Anführungszeichen daneben; was zu keinem Konto im Archiv passt, '
    + 'erscheint gar nicht erst. Ein Klick nimmt einen Namen aus der '
    + 'Auswahl.']:
    'Only names come out of the image — no shapes, no background. Where '
    + 'the recognition read something else, it stands next to it in '
    + 'quotes; anything that matches no account in the archive never '
    + 'appears at all. One click takes a name out of the selection.',
  ['Diese Spieler stehen schon in der Liste.']:
    'Those players are already in the list.',
  'Teams aus dem Bild übernommen': 'teams taken from the image',
  'davon auf eine Form gesetzt': 'of them placed on a shape',
  'zurücknehmen': 'take back',
  'Zurückgenommen.': 'Taken back.',
  'passt': 'fine',
  'wo keine Form ist, eine anlegen': 'where there is no shape, create one',
  'neue Formen angelegt': 'new shapes created',

  // Die einzelnen Runden eines Spieltags.
  'Runden anzeigen': 'show rounds',
  'zuklappen': 'collapse',
  ['Zu diesem Spieltag liefert Epic keine einzelnen Runden.']:
    'Epic reports no individual rounds for this match day.',
  'Match-ID kopieren': 'Copy Match ID',
  'Match': 'Match',
  'Name filtern': 'Filter by name',
  'Alle Freunde (Admin)': 'All friends (admin)',
  'Wie lange die Sitzung gesehen wurde': 'How long the session was seen',
  'LIVE · seit {x}': 'LIVE · for {x}',
  'Beendet · vor {x}': 'Ended · {x} ago',
  'Im Spiel seit': 'In game since',
  'Alle Epic-Freunde': 'All Epic friends',
  ['Alle Freunde der beiden CompHub-Epic-Konten - live, Match-ID und Verlauf']:
    'All friends of both CompHub Epic accounts - live, match ID and history',
  'Lebenszeit': 'Time alive',
  'Tagesplatz': 'Day rank',
  'Lobby': 'Lobby',
  'alle anzeigen': 'show all',
  'je Spieltag': 'per match day',
  'Schadensverhältnis': 'Damage ratio',
  'Endstand des Spieltags': 'Final standings of the match day',
  ['Bei einem großen Cup dauert das ein bis zwei Minuten.']:
    'On a large cup this takes a minute or two.',
  'Von dieser Lobby fehlen': 'This lobby is missing',
  'Plätze — Epic gibt aus der Bestenliste nur die ersten zehntausend heraus. Die Match-ID oben ist vollständig.': 'places — Epic only releases the first ten thousand of the leaderboard. The match ID above is complete.',
  ['Plätze — Epic gibt aus der Bestenliste nur die ersten zehntausend '
    + 'heraus, und in dieser Runde standen Spieler dahinter. Eine halbe '
    + 'Aufstellung zeigt das Werkzeug nicht; die Match-ID oben ist '
    + 'vollständig.']:
    'places — Epic only hands out the first ten thousand of the '
    + 'leaderboard, and this round had players beyond that. The tool does '
    + 'not show half a roster; the Match ID above is complete.',
  'Spieler (Einzahl)': 'Player',
  'In welchen Ordner?': 'Into which folder?',
  'Neuer Ordner …': 'New folder …',
  'Zu einem Multiview-Ordner hinzufügen': 'Add to a multiview folder',
  'Konnte nicht gespeichert werden.': 'Could not be saved.',
  ['Das Plus legt einen Stream in einen Ordner der Multiview — '
    + 'dieselben Ordner wie auf der Startseite. Beim nächsten Aufruf der '
    + 'Multiview liegen sie dort nebeneinander.']:
    'The plus puts a stream into a multiview folder — the same folders '
    + 'as on the start page. Next time you open the multiview they sit '
    + 'there side by side.',
  'Der Replay-Sammler lief zuletzt': 'The replay collector last ran',
  ['Zu diesem Spieltag sind noch keine Replays ausgewertet. Erst '
    + 'daraus lässt sich zählen, wer von einem Duo welche Elim geholt hat '
    + '— Epic liefert die Werte nur je Team.']:
    'No replays have been analysed for this match day yet. Only they '
    + 'can tell which of a duo got which elim — Epic reports the values '
    + 'per team only.',
  ['Die Replays werden planmäßig eingesammelt und stehen meist am Tag '
    + 'danach bereit.']:
    'Replays are collected on a schedule and are usually ready the next '
    + 'day.',
  'hinterlegte Kanäle': 'channels on file',
  'Kanal suchen': 'find channel',
  'Zuschauer': 'viewers',
  ['Gerade sendet niemand von ihnen.']:
    'None of them is streaming right now.',
  ['Zu keinem Spieler dieses Spieltags ist ein Twitch-Kanal '
    + 'hinterlegt. Klapp im Leaderboard ein Team auf und klick doppelt auf '
    + 'die Flaggen — dort schlägt Twitch passende Kanäle vor. Geraten wird '
    + 'keiner: „Sky“ gibt es auf Twitch hundertmal.']:
    'No Twitch channel is on file for any player of this match day. Expand '
    + 'a team in the leaderboard and double-click the flags — Twitch '
    + 'suggests matching channels there. None is guessed: there are a '
    + 'hundred “Sky” channels on Twitch.',
  ['Gezeigt werden nur Spieler, zu denen ein Twitch-Kanal hinterlegt '
    + 'ist. Weitere trägst du nach, indem du im Leaderboard ein Team '
    + 'aufklappst und doppelt auf die Flaggen klickst.']:
    'Only players with a Twitch channel on file are shown. Add more by '
    + 'expanding a team in the leaderboard and double-clicking the flags.',
  'Flaggen und Twitch': 'Flags and Twitch',
  'Doppelklick: Flaggen und Twitch': 'Double-click: flags and Twitch',
  ['Ein übernommener Text wird nicht Zeichen für Zeichen eingesetzt: '
    + 'Emojis werden gegen gleichbedeutende getauscht und die '
    + 'Zeichensetzung beruhigt. Wörter, Namen und Zahlen bleiben stehen.']:
    'An imported text is not inserted character for character: emojis '
    + 'are swapped for equivalent ones and the punctuation is calmed '
    + 'down. Words, names and numbers stay as they are.',
  'Spieler-Stats': 'Player Stats',
  'Konstanz': 'Consistency',
  'Konstantester': 'Most consistent',
  'Anzahl': 'Count',
  'Je Cup ein Punkt: wie weit vorn der Spieler war. Die Note ist unsere Konstanz-Note aus den letzten zwanzig Cups – jede Platzierung zählt nach der Größe des Feldes, das schlechteste Fünftel fällt weg.':
    'One dot per cup: how far up the player finished. The rating is our consistency rating from the last twenty cups – each placement counts by field size, the worst fifth is dropped.',
  'nicht gespielt': 'did not play',
  'beide Endspieltage zusammen': 'both final days combined',
  'Je Spiel: Platz im Match · Punkte. Linie: Stand in der Wertung nach dem jeweiligen Spiel des Teams.': 'Per game: place in the match · points. Line: standing after that game of the team.',
  'Team-Stats': 'Team Stats',
  ['Dieser Spieltag hat noch nicht stattgefunden.']:
    'This match day has not taken place yet.',
  ['Zu diesem Spieltag liegen noch keine Teamwerte vor.']:
    'No team stats for this match day yet.',
  'Tode': 'Deaths',
  'Ø je Runde': 'per round',
  'mit': 'with',
  ['Zu diesem Spieltag sind noch keine Replays ausgewertet. Erst '
    + 'daraus lässt sich zählen, wer von einem Duo welche Elim geholt hat '
    + '— Epic liefert die Werte nur je Team. Die Replays werden planmäßig '
    + 'eingesammelt und stehen meist am Tag danach bereit.']:
    'No replays have been analysed for this match day yet. Only they '
    + 'can tell which of a duo got which elim — Epic reports the values '
    + 'per team only. Replays are collected on a schedule and are usually '
    + 'ready the next day.',
  ['Aus den Replays dieses Spieltags gezählt, je Spieler. Ein Knock '
    + 'ist das Umhauen, eine Elim das endgültige Ausschalten — beides '
    + 'zusammen zu zählen ergäbe fast doppelt so viele Elims, wie das '
    + 'Turnier kennt.']:
    'Counted from this match day’s replays, per player. A knock is '
    + 'going down, an elim is being taken out for good — counting both '
    + 'together would give almost twice the elims the tournament knows.',
  ['An diesem Spieltag laufen viele Lobbys gleichzeitig. Jede Kachel '
    + 'ist deshalb eine eigene Lobby und keine gemeinsame Runde — '
    + 'geordnet nach dem Zeitpunkt, an dem sie zu Ende war.']:
    'Many lobbies run at the same time on this match day. Each tile is '
    + 'one lobby of its own, not a shared round — ordered by the moment '
    + 'it ended.',
  ['Die Werte gelten je Team, so wie Epic sie meldet. Punkte einer '
    + 'einzelnen Runde gibt Epic nicht heraus — sie stehen nur als '
    + 'Tagessumme in der Bestenliste.']:
    'Values are per team, the way Epic reports them. Epic does not '
    + 'publish the points of a single round — they only exist as the day '
    + 'total in the leaderboard.',

  // Beitragsseite des Admins, nach dem Umbau in drei Schritte.
  'Alle Werte eines Spielers': 'Every value of one player',
  'keine': 'none',
  'Kein Spieler gefunden.': 'No player found.',
  'Beide Tage zusammen': 'Both days combined',
  'Beide Heats zusammen': 'Both heats combined',
  'Alle Teile zusammen': 'All parts combined',
  'Für diese Reload-Insel gibt es noch kein geeichtes Kartenbild - die Zonen stehen ohne Karte, aber richtig zueinander.': 'There is no calibrated map image for this Reload island yet - the zones are shown without a map, but correctly placed relative to each other.',
  'Das Profil ließ sich gerade nicht laden.': 'The profile could not be loaded right now.',
  'Nochmal versuchen': 'Try again',
  'Schaden, Treffer und Kopftreffer aus den Server-Replays gezählt. Bei Solo-Cups stehen für die besten 10.000 Spieler Epics eigener Schaden und Kopftreffer.': 'Damage, hits and headshots counted from the server replays. In solo cups the top 10,000 players show Epic’s own damage and headshots.',
  'Kumulativ': 'Cumulative',
  'Zonen & Games': 'Zones & Games',
  'Zonen-Bild bauen, Kills und Zonen je Game': 'Build the zone image, kills and zones per game',
  'Karriere-Bestwerte': 'Career Best',
  'Alle ansehen': 'View all',
  'Stats': 'Stats',
  'Turnierergebnisse': 'Tournament Results',
  'Erfolge': 'Achievements',
  'Über alle Zeiten': 'All time',
  'Tafel': 'Board',
  'DNQ ausblenden': 'Hide DNQ',
  'Schlechtester': 'Worst',
  'LAN-Schnitt': 'LAN avg',
  'Weitere': 'Others',
  'Letzte 12': 'Last 12',
  'Große Events': 'Big Events',
  'Verlauf der Damage Ratio': 'Damage Ratio Progression',
  'Zu wenige Turniere mit Werten für einen Verlauf.': 'Too few tournaments with values for a progression.',
  'Zu diesem Spieler liegen keine FNCS-Ergebnisse vor.': 'No FNCS results for this player.',
  'Noch kein FNCS-Finale.': 'No FNCS final yet.',
  'Keine Top-3-Platzierung außerhalb der FNCS.': 'No top 3 finish outside the FNCS.',
  'Zonen-Bild': 'Zone image',
  'Bild speichern': 'Save image',
  'Die Zonen der Games werden geladen …': 'Loading the zones of the games …',
  'Zurückgelegte Strecke': 'Distance Traveled',
  'Treffer an Spielern': 'Hits To Players',
  'Gefarmtes Material': 'Mats Farmed',
  'Gesetzte Bauteile': 'Builds Placed',
  'Weniger anzeigen': 'Show less',
  'Alle Spieler': 'All Players',
  'Leben geheilt': 'Health Healed',
  'Schild geheilt': 'Shield Healed',
  'Erlittener Schaden': 'Damage Taken',
  // Nur Treffer anderer Spieler - ohne Sturm, Fall und eigenen Schaden (app/api/cup-spieler, Feld erlitten); dieselbe Zahl, durch die die Damage Ratio teilt (15.11.2026).
  'Schaden von Spielern': 'Damage From Players',
  'Reboots und Revives': 'Reboots & Revives',
  '1. Platz': '1st place',
  '2. bis 5. Platz': '2nd place - 5th place',
  '6. bis 10. Platz': '6th place - 10th place',
  '11. bis 25. Platz': '11th place - 25th place',
  '26. bis 100. Platz': '26th place - 100th place',
  'Schnitt je Match': 'Average per Match',
  'Schnitt je Spieler': 'Average per Player',
  'Schnitt je Spieler und Match': 'Average per Player per Match',
  'Zuletzt aktualisiert': 'Last update',
  'Liegt für diesen Cup nicht vor': 'Not available for this cup',
  'Epic gibt je Spieltag nur die ersten 10.000 Plätze heraus, gesucht wird in diesen.': 'Epic only releases the first 10,000 places per match day – the search covers these.',

  // ------------------------------------------------- Admin-Werkzeuge (Nachtrag)
  "Kartenbild wählen":
    "Choose map image",
  "Saison wählen":
    "Choose season",
  "Zone mit Radius":
    "Zone with radius",
  // Turnierkarten und Spieltag (Nachtrag)
  "aus deinem eigenen Replay": "from your own replay",
  "Diese Karte bearbeiten": "Edit this map",
  "Alle alten Maps": "All old maps",
  "Speichert …": "Saving …",
  // Startseite: Leiste "Live und demnächst"
  "Live und demnächst": "Live and coming up",
  "Beginnt in {n} Minute": "Starts in {n} minute",
  "Beginnt in {n} Minuten": "Starts in {n} minutes",
  "Beginnt in {n} Stunde": "Starts in {n} hour",
  "Beginnt in {n} Stunden": "Starts in {n} hours",
  "Beginnt in {n} Tagen": "Starts in {n} days",
  "Alte Maps verwalten": "Manage old maps",
  // Spielersuche auf der Startseite
  "Spieler suchen — Namen eintippen": "Search a player — type a name",
  "Suche läuft": "Searching",
  "Suche gerade nicht erreichbar": "Search is unavailable right now",
  // Beitragsseite: Stat-Posts (lib/ftPosts.ts, Bild aus lib/ftBild.ts)
  'Stat-Posts': 'Stat posts',
  'Best Stats, Elims, Damage, bestes Spiel, Treffer, Builds, Mats, Zeit am Leben, Strecke und Sturm – aus der Replay-Auswertung und Epics Bestenliste, je Post mit Bild.': 'Best Stats, elims, damage, best game, hits, builds, mats, time alive, distance and storm – from the replay analysis and Epic’s leaderboard, each post with an image.',
  'Mindestspiele für Ratio, Zeit am Leben und Strecke': 'Minimum games for ratio, time alive and distance',
  'Kein Bild – keiner dieser Spieler hat ein Foto.': 'No image – none of these players has a photo.',
  'Sofort (Epic)': 'Instant (Epic)',
  'Sofort aus Epic': 'Instant from Epic',
  'Aus Replays': 'From replays',
  'Nur der Results-Post (Plätze 1–10 nach Punkten), frisch aus Epics Bestenliste – ohne Replays, direkt nach dem letzten Game.': 'Only the results post (places 1–10 by points), fresh from Epic’s leaderboard – no replays needed, right after the last game.',
  'Nur der Results-Post aus Epics Bestenliste': 'Only the results post from Epic’s leaderboard',
  'die Stat-Posts kommen, sobald die Replays ausgewertet sind.': 'the stat posts follow once the replays are analysed.',
  'Bild wird gezeichnet…': 'Drawing image…',
  'Erstellen': 'Create',
  'Kopfzeile': 'Header line',
  'Teams aus der Bestenliste': 'teams from the leaderboard',
  'Teilweise ausgewertet – die Werte sind noch nicht endgültig.': 'Partially analysed – the values are not final yet.',
  'Zeichen, wie X sie zählt (Emoji und Flaggen doppelt, Links 23)': 'Characters as X counts them (emoji and flags count double, links 23)',
  'Länger als 280 Zeichen – X schneidet ab bzw. lässt den Post ohne Premium nicht zu.': 'Longer than 280 characters – X cuts it off or refuses the post without Premium.',
  'ältere Spieltage anzeigen': 'show older match days',
  // Beitragsseite: Plätze im Text, Bild unter Player Card / Team Spotlight (lib/statKarteBild.ts)
  'Plätze anzeigen': 'Show ranks',
  'Die Plätze im Feld am Ende jeder Zeile, z. B. „(#1)“ – im Text und im Bild.': 'The rank in the field at the end of each line, e.g. “(#1)” – in the text and in the image.',
  'Erst einen Spieler oder ein Team wählen – dann entsteht hier das Bild.': 'Pick a player or a team first – the image appears here.',
  // FNCS Solos: Bestenliste als Tabelle (app/globals-solos/Bestenliste.tsx)
  'Top {n} qualifizieren sich für die {ziel}': 'Top {n} qualify for the {ziel}',
  'Top {n} qualifizieren sich für den {ziel}': 'Top {n} qualify for the {ziel}',
  'Noch nicht gestartet': 'Not started yet',
  '{n} Sieg': '{n} Win',
  '{n} Siege': '{n} Wins',
  'Details ansehen': 'Check details',
  'Die Matches erscheinen hier, sobald gespielt wird.': 'Matches appear here once play starts.',
  'Noch keine Matches.': 'No matches yet.',
  'nächste Runde': 'next round',
  // Prospects (15.11.2026; neu am 16.11.2026: allein aus unseren eigenen Daten, scripts/prospects.mjs)
  'Durchbruch': 'Breakthrough',
  'Prospects': 'Prospects',
  'Die nächste Generation': 'The next generation',
  'So entsteht die Liste': 'How the list is built',
  'Noch nicht etabliert.': 'Not established yet.',
  'Kandidaten': 'candidates',
  'Trend': 'Trend',
  'Trend ↑': 'trend ↑',
  'Trend ↓': 'trend ↓',
  'Gerechnet nur aus unseren eigenen Bestenlisten: jede Platzierung der noch jungen Karriere zählt, neuere mehr als ältere und FNCS-Runden mehr als offene Cups, dazu die besten Ergebnisse des letzten Jahres und – wo wir die Replays gelesen haben – Schaden und Schadensquote.': 'Calculated from our own leaderboards only: every placement of the still young career counts, recent ones more than older ones and FNCS rounds more than open cups, plus the best results of the last year and – where we have read the replays – damage and damage ratio.',
  'heißt: in den letzten sechs Wochen klar stärker als im Jahr davor.': 'means: clearly stronger over the last six weeks than in the year before.',
  'Form klar gestiegen': 'Form clearly up',
  'Niveau': 'Level',
  'Wettkampf-Ergebnisse in zwei Jahren': 'competitive results in two years',
  'Form: Jahr → letzte 6 Wochen': 'Form: year → last 6 weeks',
  'In unseren Bestenlisten seit': 'In our leaderboards since',
  'Erstes Grand Final': 'First Grand Final',
  'Noch kein Grand Final': 'No Grand Final yet',
  'Preisgeld gewonnen': 'Prize money won',
  'Jede Platzierung.': 'Every placement.',
  'Nur Wettkampf: FNCS, Cash, Victory, Elite und Series Cups, Performance Evaluations – kein Zero Build, Reload, Ranked, Mobile oder Skin-Cup. Platz 1 ist 1,0; in einem offenen Feld zählt der Platz auf einer Log-Skala gegen 30.000, in einer gesiebten Runde gegen ihr Feld, mit einem Sockel dafür, sie überhaupt erreicht zu haben (Finale 0,60, Heats & Co. 0,45, sonst 0,30).': 'Competitive only: FNCS, Cash, Victory, Elite and Series Cups, Performance Evaluations – no Zero Build, Reload, Ranked, Mobile or skin cups. 1st place is 1.0; in an open field the place counts on a log scale against 30,000, in a filtered round against its field, with a floor for reaching it at all (finals 0.60, heats and similar 0.45, otherwise 0.30).',
  'Die ganze junge Karriere.': 'The whole young career.',
  'Alle Ergebnisse der letzten {jahre} Jahre, nicht nur die letzten 20 Cups. Ein Ergebnis zählt halb so viel, wenn es {halb} Tage alt ist; Finals dreifach, Heats doppelt, Duos 0,8, Trios und Squads 0,7. Das schlechteste Fünftel fällt weg.': 'All results of the last {jahre} years, not just the last 20 cups. A result counts half as much once it is {halb} days old; finals count triple, heats double, duos 0.8, trios and squads 0.7. The worst fifth is dropped.',
  '{n} Niveau (der gewichtete Schnitt) + {s} Spitze (die fünf besten Ergebnisse des letzten Jahres) + {r} Replay (Schaden je Spiel und Schadensquote im Vergleich zum selben Feld, ab {min} gelesenen Cups; sonst teilen sich die beiden anderen den Anteil).': '{n} level (the weighted average) + {s} peak (the five best results of the last year) + {r} replay (damage per game and damage ratio compared with the same field, from {min} cups read; otherwise the other two share this part).',
  'Stern.': 'Star.',
  'Der Schnitt der letzten {tage} Tage liegt mindestens {plus} Punkte über dem des Jahres davor, mit je mindestens {min} Ergebnissen.': 'The average of the last {tage} days is at least {plus} points above that of the year before, with at least {min} results each.',
  'Junge Karriere.': 'Young career.',
  'Das erste Grand Final ist höchstens {j} Jahre her (oder steht noch aus), und vor den letzten zwölf Monaten gab es Spitzen-Ergebnisse (Note ab {note}, etwa Top 13 eines offenen Cups) in höchstens {s} Saisons. Ein Alter steht in keiner Bestenliste – wer früher nur mitlief, zählt als jung.': 'The first Grand Final is at most {j} years ago (or still to come), and before the last twelve months there were top results (score from {note}, about top 13 of an open cup) in at most {s} seasons. No leaderboard shows anyone\'s age – whoever only took part before counts as young.',
  'Unter {geld} $ Preisgeld, Grand Finals in weniger als {gf} Saisons und nie auf dem Podium eines Grand Finals.': 'Less than ${geld} in prize money, Grand Finals in fewer than {gf} seasons and never on a Grand Final podium.',
  'Aktiv.': 'Active.',
  'Mindestens {min} Wettkampf-Ergebnisse im letzten halben Jahr.': 'At least {min} competitive results in the last six months.',
  'Spieler erfüllen die Bedingungen': 'players meet the conditions',
  'Die Liste wird gerade neu gerechnet.': 'The list is being recalculated.',
  'Junge Spieler auf dem Weg nach oben – nur aus unseren Bestenlisten, Finals und Replays gerechnet.': 'Young players on their way up – calculated only from our leaderboards, finals and replays.',
  'Noch keine Prospects in dieser Region.': 'No prospects in this region yet.',
  // Quellen nur noch eigene (17.11.2026).
  'Gezählt sind die Finals in allen Regionen samt LAN (Epics Bestenlisten und eigene Replays). Darunter, getrennt: was in den Opens dazukam.':
    'Counted: finals in all regions plus LAN (Epic leaderboards and our own replays). Below, separately: what was added in the opens.',
  'Schaden, Treffer, Sturm und Strecke stammen aus unserer eigenen Replay-Auswertung und gelten je Spieltag zusammen, nicht je Match.':
    'Damage, hits, storm and distance come from our own replay analysis and are totals per match day, not per match.',
  'Elims je Spieler aus unseren Replays; fehlen sie, steht ein Strich.':
    'Elims per player from our replays; where they are missing, a dash.',
  ['Zu diesem Spieltag liegt noch keine vollständige Replay-Auswertung vor. '
    + 'Epics Bestenliste führt Schaden, Material und Bauteile nicht.']:
    'There is no complete replay analysis for this match day yet. '
    + 'Epic’s leaderboard does not carry damage, materials or builds.',
  // Event-Kopf (12.12.2026)
  "Teilnahmebedingungen zeigen": "Show requirements",
  "Teilnahmebedingungen": "Tournament requirements",
  "Diese Beschreibung stammt von Epic Games und kann veraltet sein.": "This description is provided by Epic Games and could be outdated.",
  "Gut platzieren, um weiterzukommen": "Place well to qualify",
  "Offen für alle – die Punkte unten prüft das Spiel": "Open to everyone – the game checks the points below",
  "Verifiziere dein Epic-Konto, um deine Qualifikation zu prüfen": "Verify your Epic account to check your qualification",
  "Qualifiziert – du kannst spielen": "Qualified – you can play",
  "Nicht qualifiziert": "Not qualified",
  "Die Qualifikation läuft noch": "Qualification is still running",
  "Lässt sich gerade nicht prüfen – Epic liefert keine Bestenliste": "Can't be checked right now – Epic isn't sending the leaderboard",
  "Dein Epic-Konto": "Your Epic account",
  "Anderes Konto verifizieren": "Verify another account",
  "dein Platz": "your place",
  "Steuerung": "Input",
  "Weitere Bedingungen (Kontostufe, Zwei-Faktor, Regeln) liefert Epic gerade nicht. Sie erscheinen hier, sobald Epic wieder antwortet.": "Epic isn't sending the other requirements (account level, two-factor, rules) right now. They will appear here as soon as Epic responds again.",
  "Blaue Punkte prüft das Spiel selbst beim Beitreten. Geprüft wird hier nur, was sich aus der Bestenliste belegen lässt.": "The game checks the blue points itself when you join. Here we only check what the leaderboard proves.",
};

/**
 * Englische Texte aus dem Quelltext, auf Deutsch.
 *
 * Ein paar Stellen sind im Code englisch gehalten - sie brauchen den Weg in
 * die andere Richtung, damit im deutschen Modus wirklich alles deutsch ist.
 */
const AUF_DEUTSCH: Record<string, string> = {
  // ------------------------------------------------------------ Deep Stats (/deep-stats)
  'Newer replays name the weapon behind every hit; for older ones each hit is credited to the weapon the shooter was holding when it landed (if he had already switched to building or healing, the weapon held just before, up to 3 seconds). Damage as in Player Stats: effective damage, nothing on knocked players.': 'Neuere Replays nennen zu jedem Treffer die Waffe; bei älteren zählt jeder Treffer für die Waffe, die der Schütze hielt, als er traf (hatte er schon zum Bauen oder Heilen gewechselt, die Waffe davor, bis 3 Sekunden). Schaden wie in den Player Stats: wirksamer Schaden, nichts auf Umgehauene.',
  'Here: {a}% of hits with the weapon named in the replay, {b}% via the weapon in hand.': 'Hier: {a} % der Treffer mit der Waffe aus dem Replay, {b} % über die Waffe in der Hand.',
  'The replays of this match day were read before landing spots were recorded, so there is no landing map.': 'Die Replays dieses Spieltags wurden gelesen, bevor Landeorte erfasst wurden - darum gibt es keine Landekarte.',
  '{n} games were read with an older reader that missed damage from explosions and bolts - damage there is about 2% lower than in Player Stats.': '{n} Spiele las ein älterer Leser, der Schaden aus Explosionen und Bolzen nicht kannte - der Schaden liegt dort rund 2 % unter den Player Stats.',
  'Shotguns': 'Schrotflinten',
  'Assault Rifles': 'Sturmgewehre',
  'SMGs': 'Maschinenpistolen',
  'Pistols': 'Pistolen',
  'Snipers': 'Scharfschützengewehre',
  'Pickaxe': 'Spitzhacke',
  'Other weapons': 'Andere Waffen',
  'Top weapons by total damage': 'Die stärksten Waffen nach Gesamtschaden',
  'of all damage': 'des gesamten Schadens',
  'players': 'Spieler',
  'Show fewer': 'Weniger zeigen',
  'Show all weapons': 'Alle Waffen zeigen',
  'Damage by weapon class': 'Schaden nach Waffenart',
  'Most damage with': 'Meister Schaden mit',
  'games': 'Spiele',
  'Per player: damage split by weapon': 'Je Spieler: Schaden nach Waffe',
  'No player found.': 'Kein Spieler gefunden.',
  'Show more': 'Mehr zeigen',
  'Showing the top {n} of {m} players by damage - search to find anyone else.': 'Gezeigt werden die besten {n} von {m} Spielern nach Schaden - wer fehlt, lässt sich suchen.',
  'Hits on players': 'Treffer auf Spieler',
  'Headshots': 'Kopftreffer',
  'Headshot rate': 'Kopftrefferquote',
  'Damage per hit': 'Schaden je Treffer',
  'HS %': 'KT %',
  'Accuracy': 'Trefferquote',
  'Hits and headshots count every hit on an enemy player in the replay, including hits on knocked players. Rates only for players with at least 50 hits.': 'Treffer und Kopftreffer zählen jeden Treffer auf einen gegnerischen Spieler im Replay, auch auf umgehauene. Quoten nur bei Spielern mit mindestens 50 Treffern.',
  'Accuracy is hits divided by shots fired, from the ammo the replay records - only for players whose every game records it (at least 150 shots).': 'Die Trefferquote ist Treffer durch abgegebene Schüsse, aus der Munition, die das Replay festhält - nur bei Spielern, bei denen jedes Spiel sie führt (mindestens 150 Schüsse).',
  'Shots fired are not recorded for this match day, so there is no accuracy.': 'Abgegebene Schüsse hält dieser Spieltag nicht fest - darum gibt es keine Trefferquote.',
  'Third-partied others': 'In fremde Kämpfe eingegriffen',
  'Got third-partied': 'Selbst dazwischen geraten',
  'third parties in': 'Third Partys in',
  'made': 'gemacht',
  'suffered': 'erlitten',
  'fights': 'Kämpfe',
  'No calibrated map for this match day.': 'Für diesen Spieltag gibt es keine geeichte Karte.',
  'Landings': 'Landungen',
  'Deaths': 'Tode',
  'Games': 'Spiele',
  'few': 'wenige',
  'many': 'viele',
  'Where each player first touched the ground after the bus, glide and parachute - every player of every game of the match day.': 'Wo jeder Spieler nach Bus, Gleiten und Schirm zuerst den Boden berührte - jeder Spieler jedes Spiels des Spieltags.',
  'Where players were eliminated (knocked players who were revived do not count; in Reload every elimination counts, also before a respawn).': 'Wo Spieler eliminiert wurden (wer umgehauen und wiederbelebt wurde, zählt nicht; im Reload zählt jede Eliminierung, auch vor einem Wiedereinstieg).',
  'From the server replays': 'Aus den Server-Replays',
  'What only a fully read replay can tell: damage per weapon, hits and headshots, third parties, and where the lobby landed and died - for every analysed match day.': 'Was nur ein voll gelesenes Replay verrät: Schaden je Waffe, Treffer und Kopftreffer, Third Partys und wo die Lobby gelandet und gestorben ist - für jeden ausgewerteten Spieltag.',
  'Cup': 'Cup',
  'Choose a cup …': 'Cup wählen …',
  'Deep Stats could not be loaded right now. Please try again in a moment.': 'Die Deep Stats ließen sich gerade nicht laden. Bitte gleich noch einmal versuchen.',
  'No match day has been analysed yet.': 'Noch kein Spieltag ausgewertet.',
  'All {n} games read from the replays.': 'Alle {n} Spiele aus den Replays gelesen.',
  '{n} of {m} games read so far - the numbers below are partial and grow as the rest is read.': '{n} von {m} Spielen bisher gelesen - die Zahlen unten sind vorläufig und wachsen, während der Rest gelesen wird.',
  '{n} games have no readable replay.': '{n} Spiele haben kein lesbares Replay.',
  '{n} replays were stored incomplete.': '{n} Replays sind unvollständig abgelegt.',
  'reading …': 'wird gelesen …',
  'No game of this match day has been read yet.': 'Von diesem Spieltag ist noch kein Spiel gelesen.',
  'Damage per weapon': 'Schaden je Waffe',
  'Every hit is credited to the weapon the shooter was holding when it landed. If he had already switched to building or healing, it counts for the weapon held just before (up to 3 seconds). Damage as in Player Stats: effective damage, nothing on knocked players.': 'Jeder Treffer zählt für die Waffe, die der Schütze hielt, als er traf. Hatte er schon zum Bauen oder Heilen gewechselt, zählt die Waffe davor (bis 3 Sekunden). Schaden wie in den Player Stats: wirksamer Schaden, nichts auf Umgehauene.',
  'damage in total': 'Schaden insgesamt',
  'Hits & accuracy': 'Treffer & Trefferquote',
  'Third parties': 'Third Partys',
  'How it is counted: a fight is two teams trading damage (hits both ways, no pause over 15 seconds); a third party is another team that starts hitting either of them during the fight or within 10 seconds after its last hit, without having hit them in the 15 seconds before.': 'So wird gezählt: Ein Kampf sind zwei Teams, die sich gegenseitig Schaden machen (Treffer in beide Richtungen, keine Pause über 15 Sekunden); ein Third Party ist ein anderes Team, das eines der beiden während des Kampfs oder bis 10 Sekunden nach dessen letztem Treffer zu treffen beginnt, ohne sie in den 15 Sekunden davor getroffen zu haben.',
  'Landing & death heatmaps': 'Lande- & Todes-Heatmaps',
  // Overlays redesign (11/2026)
  "For your stream · OBS browser source": "Für deinen Stream · OBS-Browserquelle",
  "Stream overlays": "Stream-Overlays",
  "Live cup numbers and scoreboards that sit on top of your gameplay. Pick one, set it up, copy the URL into OBS — done. The URL never changes: whatever you adjust later shows up on stream within seconds.": "Live-Zahlen aus dem Cup und Scoreboards über deinem Gameplay. Aussuchen, einstellen, URL in OBS kopieren — fertig. Die URL bleibt immer gleich: Was du später änderst, ist nach wenigen Sekunden im Stream.",
  "How to add an overlay in OBS": "So fügst du ein Overlay in OBS ein",
  "Sample values": "Beispielwerte",
  "What it shows": "Was es zeigt",
  "When to use it": "Wann es passt",
  "Data": "Daten",
  "OBS size": "Größe in OBS",
  "Try it right now": "Gleich ausprobieren",
  "My overlays": "Meine Overlays",
  "Crisp at 1080p": "Scharf in 1080p",
  "Add every overlay as a 1920 × 1080 source and never stretch it — make it bigger with its own size setting instead. Blurry text almost always means the source was scaled in the scene.": "Füge jedes Overlay in seiner eigenen Größe ein und zieh es nie größer — größer machst du es mit seiner eigenen Größen-Einstellung. Unscharfe Schrift heißt fast immer, dass die Quelle in der Szene skaliert wurde.",
  "Transparent by default": "Von Haus aus durchsichtig",
  "Everything outside the overlay is see-through. Leave the custom CSS field in OBS empty.": "Alles außerhalb des Overlays ist durchsichtig. Lass das Feld „Benutzerdefiniertes CSS“ in OBS leer.",
  "Saved overlays": "Gespeicherte Overlays",
  "All overlays you created are in your dashboard.": "Alle deine Overlays findest du im Dashboard.",
  "Dashboard → My archive": "Dashboard → Mein Archiv",
  "Copy OBS URL": "OBS-URL kopieren",
  "Add a Browser source": "Browserquelle hinzufügen",
  "In OBS, click + under Sources and pick “Browser”. Give it a name.": "In OBS unter „Quellen“ auf + klicken und „Browser“ wählen. Einen Namen geben.",
  "Paste the URL and size": "URL und Größe eintragen",
  "Paste the copied URL. Set width and height to": "Die kopierte URL einfügen. Breite × Höhe:",
  "Leave it, don’t stretch it": "Nicht ziehen, nur verschieben",
  "Keep the background transparent and don’t scale the source in the scene — move it instead. Changes you make here appear within seconds.": "Hintergrund durchsichtig lassen und die Quelle in der Szene nicht skalieren — nur verschieben. Was du hier änderst, ist nach wenigen Sekunden zu sehen.",
  "Font": "Schrift",
  "“Free” keeps the overlay in the top-left corner of its source, so you move it in OBS. With a position, add the source at 1920 × 1080 and it places itself.": "„Frei“ lässt das Overlay oben links in seiner Quelle, du verschiebst es in OBS. Mit einer Position trägst du die Quelle mit 1920 × 1080 ein, und es platziert sich selbst.",
  "Look default": "Wie der Look",
  "off": "aus",
  "Accent": "Akzent",
  "Slide in": "Hereingleiten",
  "Fade": "Einblenden",
  "Subtle": "Dezent",
  "Off": "Aus",
  "Vertical position": "Position senkrecht",
  "Free": "Frei",
  "Top": "Oben",
  "Middle": "Mitte",
  "Bottom": "Unten",
  "Horizontal position": "Position waagerecht",
  "Left": "Links",
  "Centre": "Mitte",
  "Right": "Rechts",
  "Distance from the edge": "Abstand zum Rand",
  "CompHub animation": "CompHub-Animation",
  "Player photos": "Spielerfotos",
  "Own image / video": "Eigenes Bild / Video",
  "Frame and background": "Rahmen und Hintergrund",
  "Animated border": "Animierter Rahmen",
  "CompHub logo": "CompHub-Logo",
  "One round takes": "Eine Runde dauert",
  "Border width": "Rahmenbreite",
  "Background": "Hintergrund",
  "Image or video URL (.mp4 / .webm plays muted in a loop)": "Bild- oder Video-URL (.mp4 / .webm läuft stumm in Schleife)",
  "Background opacity": "Deckkraft des Hintergrunds",
  "thecomphub.com watermark": "Wasserzeichen thecomphub.com",
  "Bottom right": "Unten rechts",
  "Bottom left": "Unten links",
  "Next to the logo": "Neben dem Logo",
  "Semi-transparent black, white text, hardly any colour. The house style.": "Halbdurchsichtiges Schwarz, weiße Schrift, kaum Farbe. Der Hausstil.",
  "Frosted and lighter — the game shines through.": "Milchglas und heller — das Spiel scheint durch.",
  "Sharp corners, condensed capitals, a bold accent edge.": "Spitze Ecken, schmale Großbuchstaben, eine kräftige Akzentkante.",
  "Black and white only.": "Nur Schwarz und Weiß.",
  "The previous design, unchanged.": "Das bisherige Design, unverändert.",
  "Clean is the house style: transparent black, white text. Classic keeps the previous design.": "Clean ist der Hausstil: durchsichtiges Schwarz, weiße Schrift. Classic behält das bisherige Design.",
  "A thin blue/white light circles the box; behind the text a faint background. Box opacity is set separately.": "Ein dünnes blau-weißes Licht läuft um den Kasten; hinter der Schrift ein zarter Hintergrund. Die Deckkraft des Kastens stellst du extra ein.",
  "Add player": "Spieler hinzufügen",
  "Reset to 0 : 0": "Auf 0 : 0 zurücksetzen",
  "Swap sides": "Seiten tauschen",
  "Presets": "Vorlagen",
  "Each side shows its players’ photos from our player directory, blurred. Without any photo it falls back to the CompHub animation.": "Jede Seite zeigt die Fotos ihrer Spieler aus unserem Verzeichnis, weichgezeichnet. Ohne Foto gibt es stattdessen die CompHub-Animation.",
  "live preview": "Live-Vorschau",
  "Transparent in OBS": "In OBS durchsichtig",
  "Unsaved changes — OBS still shows the last saved version.": "Nicht gespeichert — OBS zeigt noch den zuletzt gespeicherten Stand.",
  "OBS URL": "OBS-URL",
  "Score control link": "Link zur Score-Steuerung",
  "Your mods can run the scoreboard for you: send them this link (no account needed — big + and − buttons, works on a phone). Anyone with the link can change the score and nothing else. Managers on your VIP access can also open it without the link.": "Deine Mods können das Scoreboard für dich bedienen: Schick ihnen diesen Link (ohne Konto — große + und − Knöpfe, auch am Handy). Wer den Link hat, kann den Stand ändern und sonst nichts. Manager deines VIP-Zugangs kommen auch ohne Link hinein.",
  "Open control": "Steuerung öffnen",
  "Save to get a fixed OBS URL whose score you can change live. Or use the link below — it carries all settings, but its score only changes if you copy a new link.": "Speichern, dann bekommst du eine feste OBS-URL, deren Stand du live änderst. Oder nimm den Link unten — er trägt alle Einstellungen, aber sein Stand ändert sich nur mit einem neu kopierten Link.",
  "How to add it in OBS": "So kommt es in OBS",
  "Placed in the centre or at the bottom: use a full 1920 × 1080 source, the board positions itself.": "Mittig oder unten platziert: nimm eine volle 1920 × 1080-Quelle, das Board setzt sich selbst an seinen Platz.",
  "This is the overlay’s own size. Move the source in OBS to where you want it — don’t stretch it.": "Das ist die eigene Größe des Overlays. Verschieb die Quelle in OBS an die gewünschte Stelle — nicht ziehen.",
  "Your scoreboards": "Deine Scoreboards",
  "Flag (country code, e.g. de)": "Flagge (Ländercode, z. B. de)",
  "Player name": "Spielername",
  "Saved — live in OBS within seconds": "Gespeichert — in wenigen Sekunden in OBS",
  "Preview": "Vorschau",
  "Save changes": "Änderungen speichern",
  "Save and get OBS URL": "Speichern und OBS-URL holen",
  "Team name": "Teamname",
  "Short tag": "Kürzel",
  "Team flag": "Teamflagge",
  "Logo URL (optional)": "Logo-URL (optional)",
  "Score": "Stand",
  "Title": "Titel",
  "Show title": "Titel zeigen",
  "Footer text (optional)": "Fußzeile (optional)",
  "Score only": "Nur Stand",
  "First to X (round dots)": "First to X (Rundenpunkte)",
  "Round": "Runde",
  "Show series score in the footer": "Serienstand in der Fußzeile zeigen",
  "Series left": "Serie links",
  "Series right": "Serie rechts",
  "Teams and players": "Teams und Spieler",
  "Show team names (small, above the players)": "Teamnamen zeigen (klein, über den Spielern)",
  "Style": "Stil",
  "Stacked compact": "Gestapelt kompakt",
  "One line": "Eine Zeile",
  "Sidebar": "Seitenleiste",
  "Player names": "Spielernamen",
  "Stacked": "Untereinander",
  "Inline": "Nebeneinander",
  "Score animation": "Animation beim Stand",
  "None": "Keine",
  "Colours and font": "Farben und Schrift",
  "Team colours on the board": "Teamfarben auf dem Board",
  "Left accent": "Akzent links",
  "Right accent": "Akzent rechts",
  "Position and size": "Position und Größe",
  "Vertical": "Senkrecht",
  "Horizontal": "Waagerecht",
  "Size": "Größe",
  "Corner radius": "Eckenrundung",
  "1–4 players per side. Type to search our player directory — it fills in the name and flag.": "1–4 Spieler je Seite. Tippen sucht in unserem Spielerverzeichnis — Name und Flagge werden übernommen.",
  "A thin blue/white light circles the box; behind the text a faint background. The box opacity is under Colours.": "Ein dünnes blau-weißes Licht läuft um den Kasten; hinter der Schrift ein zarter Hintergrund. Die Deckkraft des Kastens steht unter „Farben“.",
  "The board places itself on the 1920 × 1080 source — no need to move it in OBS.": "Auf einer 1920 × 1080-Quelle setzt sich das Board selbst an seinen Platz — in OBS musst du nichts verschieben.",
  "Copy link": "Link kopieren",
  "Copy static URL": "Feste URL kopieren",
  "This link is missing the scoreboard id.": "In diesem Link fehlt die Kennung des Scoreboards.",
  "Score control": "Score-Steuerung",
  "Every tap is on stream within about 2 seconds. Keep this page open as long as you like.": "Jeder Tipp ist in etwa 2 Sekunden im Stream. Lass die Seite offen, so lange du willst.",
  "Add a line": "Zeile hinzufügen",
  "Your texts": "Deine Texte",
  "Each line shows for": "Jede Zeile steht",
  "Small label (optional)": "Kleines Label (optional)",
  "Small dot before the text": "Kleiner Punkt vor dem Text",
  "Line": "Zeile",
  "Pill": "Pille",
  "Lower third": "Bauchbinde",
  "Ticker": "Laufband",
  "Width": "Breite",
  "One pass takes": "Ein Durchlauf dauert",
  "Box behind the text": "Kasten hinter dem Text",
  "Box opacity": "Deckkraft des Kastens",
  "Text size": "Schriftgröße",
  "One line — or several that take turns (or scroll in the ticker).": "Eine Zeile — oder mehrere im Wechsel (oder als Laufband).",
  "Your team, live stats": "Dein Team, live",
  "You (solo), your duo or trio with photos and the live numbers of the cup day: place, points, games, eliminations. Can rotate through several teams.": "Du (solo), dein Duo oder Trio mit Fotos und den Live-Zahlen des Spieltags: Platz, Punkte, Games, Eliminierungen. Kann mehrere Teams durchwechseln.",
  "Keep it on screen while you play a cup, so viewers always see where you stand.": "Lass es im Bild, während du einen Cup spielst — die Zuschauer sehen immer, wo du stehst.",
  "Epic leaderboard of the chosen cup day, refreshed every 30 s": "Epics Rangliste des gewählten Spieltags, alle 30 s frisch",
  "Top places, live": "Die vorderen Plätze, live",
  "The top places of a running cup day with points, optional photos and pages that flip through more places.": "Die vorderen Plätze eines laufenden Spieltags mit Punkten, auf Wunsch Fotos und Seiten, die durch weitere Plätze blättern.",
  "For casters and watch parties, or between games to show the race at the top.": "Für Caster und Watch-Partys oder zwischen den Games, um das Rennen an der Spitze zu zeigen.",
  "Epic leaderboard of the chosen cup day, refreshed every 15 s or slower": "Epics Rangliste des gewählten Spieltags, alle 15 s oder seltener frisch",
  "Countdown to the cup": "Countdown zum Cup",
  "A countdown to the start of a cup day with the cup name. It hides itself the moment the cup starts.": "Ein Countdown bis zum Start eines Spieltags mit dem Cup-Namen. Er verschwindet, sobald der Cup startet.",
  "On your starting-soon screen before a cup.": "Auf deinem „Gleich geht’s los“-Bild vor einem Cup.",
  "Cup schedule (start time of the chosen cup day)": "Cup-Kalender (Startzeit des gewählten Spieltags)",
  "Tokens / showmatches": "Tokens / Showmatches",
  "A broadcast scoreboard: both teams with their players stacked, a big score in the middle, the event title and a LIVE tag. Colours, fonts, flags, logos and position are yours.": "Ein Scoreboard wie im Broadcast: beide Teams mit ihren Spielern untereinander, der große Stand in der Mitte, dazu der Titel des Events. Farben, Schriften, Flaggen, Logos und Position bestimmst du.",
  "For custom matches, token events and showmatches. Update the score live from a control page — on your PC or your phone.": "Für Customs, Token-Events und Showmatches. Den Stand änderst du live über eine Steuerseite — am PC oder am Handy.",
  "You — the score comes from the control page": "Du — der Stand kommt von der Steuerseite",
  "1v1 · 2v2 score with photos": "1v1 · 2v2 mit Fotos",
  "Two sides with photos and a score you count by hand — a compact box for offspawn fights, 1v1s and 2v2s.": "Zwei Seiten mit Fotos und ein Stand, den du von Hand zählst — ein kompakter Kasten für Offspawn-Fights, 1v1s und 2v2s.",
  "When you fight another team for a drop spot or play a quick 1v1 series.": "Wenn du mit einem anderen Team um einen Landeplatz kämpfst oder eine schnelle 1v1-Serie spielst.",
  "You — score and names are typed in by hand": "Du — Stand und Namen trägst du von Hand ein",
  "One free line": "Eine freie Zeile",
  "One line of your own text, with or without a bar.": "Eine Zeile eigener Text, mit oder ohne Balken.",
  "For notes like “GAME 4/6” or “BO3”.": "Für Hinweise wie „GAME 4/6“ oder „BO3“.",
  "You": "Du",
  "Points needed to qualify": "Punkte zum Weiterkommen",
  "How many points it takes to qualify: an estimate from earlier editions of the same cup, next to the live points at the qualifying place right now.": "Wie viele Punkte es zum Weiterkommen braucht: geschätzt aus früheren Ausgaben desselben Cups, daneben die Punkte, die gerade auf dem Qualifikationsplatz stehen.",
  "During qualifiers and cash cups, so viewers know what you are aiming for.": "In Qualifiern und Cash Cups — damit die Zuschauer wissen, worauf du hinspielst.",
  "Earlier editions of the cup + live leaderboard": "Frühere Ausgaben des Cups + Live-Rangliste",
  "Photos outside": "Fotos außen",
  "Wide": "Breit",
  "Slim line": "Schmale Zeile",
  "Footer (optional)": "Fußzeile (optional)",
  "Transparent black, white text, the rotating frame — the house style.": "Durchsichtiges Schwarz, weiße Schrift, der umlaufende Rahmen — der Hausstil.",
  "Layout, frame, background and look. “CompHub” is the house style; the coloured templates use the classic look.": "Layout, Rahmen, Hintergrund und Look. „CompHub“ ist der Hausstil; die farbigen Vorlagen nutzen den klassischen Look.",
  "Compact": "Kompakt",
  "Columns": "Spalten",
  "Eliminations column": "Spalte Eliminierungen",
  "Games column": "Spalte Games",
  "Layout, extra columns, frame and background. “CompHub” is the house style; the coloured templates use the classic look.": "Layout, Zusatzspalten, Rahmen und Hintergrund. „CompHub“ ist der Hausstil; die farbigen Vorlagen nutzen den klassischen Look.",
  "Blocks": "Blöcke",
  "Progress bar": "Fortschrittsbalken",
  "Show the start time": "Startzeit zeigen",
  "Two lines": "Zwei Zeilen",
  "Meter": "Balken",
  "Big number": "Große Zahl",
  "Show the live qualifying score": "Live-Qualifikationspunkte zeigen",
  "Show “TOP N”": "„TOP N“ zeigen",
  "Open configurator": "Konfigurator öffnen",
  "Create overlay": "Overlay anlegen",
  "Clean line": "Schlichte Zeile",
  "Text only": "Nur Text",
  "Classic bar": "Klassischer Balken",
  // Replay-Werkzeuge (15.11.2026)
  "Every game of an analysed cup on the map: players from the bus on, zones, knocks and eliminations - to play back and analyse. The addresses never change.": "Jedes Game eines ausgewerteten Cups auf der Karte: Spieler ab dem Bus, Zonen, Knocks und Eliminierungen - zum Abspielen und Auswerten. Die Adressen bleiben dauerhaft gleich.",
  "Every game of a cup on the map: the zones as they were drawn, the kill feed and every player.": "Jedes Game eines Cups auf der Karte: die Zonen, wie sie gezogen sind, der Kill-Feed und alle Spieler.",
  "All replays": "Alle Replays",
  "Clear": "Löschen",
  "Every game, every player, every zone.": "Jedes Game, jeder Spieler, jede Zone.",
  "Everyone else": "Alle anderen",
  "Fullscreen": "Vollbild",
  "Guide": "Anleitung",
  "Height above sea level": "Höhe über dem Meer",
  "Height above sea level of every player over the game. Gold: the winner. Blue: whoever stood highest during each zone, with how long he held it.": "Höhe über dem Meer jedes Spielers im Verlauf. Gold: der Sieger. Blau: wer in jeder Zone am höchsten stand, und wie lange.",
  "Hide player bar and kill feed": "Spielerleiste und Kill-Feed ausblenden",
  "On the bus": "Im Bus",
  "Open replay": "Replay öffnen",
  "Region": "Region",
  "Replay analyzer": "Replay-Analyse",
  "Replay guide": "Replay-Anleitung",
  "Sort": "Sortierung",
  "Stop": "Beenden",
  "The zone": "Die Zone",
  "Tour": "Rundgang",
  "Tour of the replay view": "Rundgang durch die Replay-Ansicht",
  "Tournaments": "Cups",
  "Undo": "Rückgängig",
  "Watch any analysed cup game on the map, follow a player from the bus to the end, and see who held the high ground in every zone.": "Jedes ausgewertete Cup-Game auf der Karte ansehen, einem Spieler vom Bus bis zum Ende folgen und sehen, wer in jeder Zone oben stand.",
  "How the zone works and a tour of the replay view.": "Wie die Zone funktioniert, und ein Rundgang durch die Replay-Ansicht.",
  "Watch game 1": "Game 1 ansehen",
  "closing": "schließt",
  "highest": "am höchsten",
  "hits to players": "Treffer auf Spieler",
  "jumps at": "springt bei",
  "Player view: between two recorded positions a player moves in a straight line; shield and health come straight from the replay. Ammo and material counts are not in the replay data yet, and some new weapons have no image yet.": "Spieler-Ansicht: zwischen zwei aufgezeichneten Orten läuft ein Spieler geradlinig; Schild und Leben kommen direkt aus dem Replay. Munition und Materialien stehen noch nicht in den Replay-Daten, und einige neue Waffen haben noch kein Bild.",
  "Player view: between two recorded positions a player moves in a straight line; this replay has no shield values, so the shield is estimated. Ammo and material counts are not in the replay data yet, and some new weapons have no image yet.": "Spieler-Ansicht: zwischen zwei aufgezeichneten Orten läuft ein Spieler geradlinig; dieses Replay hat keine Schildwerte, der Schild ist geschätzt. Munition und Materialien stehen noch nicht in den Replay-Daten, und einige neue Waffen haben noch kein Bild.",
  "Load a replay": "Ein Replay laden",
  "The map": "Die Karte",
  "The bus": "Der Bus",
  "Playback": "Abspielen",
  "Settings": "Einstellungen",
  "Drawing": "Zeichnen",
  "Players and kill feed panel": "Spieler und Kill-Feed",
  "One player": "Ein Spieler",
  "Analysis": "Auswertung",
  "Pen": "Stift",
  "Arrow": "Pfeil",
  "Circle": "Kreis",
  "chest": "Truhe",
  "ammo box": "Munitionskiste",
  "Board": "Tafel",
  "List": "Liste",
  "Points": "Punkte",
  "Place": "Platz",
  "Map": "Karte",
  "Names": "Namen",
  "Health bars": "Lebensbalken",
  "Player direction": "Blickrichtung",
  "Trails": "Laufspuren",
  "Trail events": "Ereignisse auf der Spur",
  "Bullet traces": "Schusslinien",
  "Damage indicators": "Schadenszahlen",
  "Elim markers": "Elim-Zeichen",
  "Kill feed": "Kill-Feed",
  "POI names": "Ortsnamen",
  "Gray map": "Graue Karte",
  "Bus route": "Busroute",
  "Selected player": "Gewählter Spieler",
  "Inventory bar": "Inventar",
  "Follow selected": "Gewähltem folgen",
  "Focus selected": "Gewählten hervorheben",
  "Tools": "Werkzeuge",
  "Draw": "Zeichnen",
  "Icon legend": "Legende",
  "Reset view": "Ansicht zurücksetzen",
  "Clear drawing": "Zeichnung löschen",
  "Done": "Fertig",
  "Players": "Spieler",
  "Killfeed": "Kill-Feed",
  "Hits": "Treffer",
  "Copy match ID": "Match-ID kopieren",
  "Copied": "Kopiert",
  "Search player …": "Spieler suchen …",
  "Player": "Spieler",
  "Storm": "Sturm",
  "All players": "Alle Spieler",
  "Placement": "Platz",
  "Dmg dealt": "Schaden gemacht",
  "Dmg taken": "Schaden genommen",
  "Timeline": "Verlauf",
  "Weapon breakdown": "Waffen",
  "All": "Alle",
  "Damage": "Schaden",
  "Loot": "Loot",
  "Heals": "Heilung",
  "Zone": "Zone",
  "Landed": "Gelandet",
  "Picked up": "Aufgehoben",
  "container": "Behälter",
  "floor": "Boden",
  "Damage dealt to": "Schaden an",
  "Damage taken from": "Schaden von",
  "Eliminated": "Eliminiert",
  "Knocked": "Umgehauen",
  "Eliminated by": "Eliminiert von",
  "Knocked by": "Umgehauen von",
  "storm / fall": "Sturm / Sturz",
  "Shield healed": "Schild geheilt",
  "Health healed": "Leben geheilt",
  "Entered the storm": "In den Sturm",
  "Left the storm": "Aus dem Sturm",
  "No events.": "Keine Ereignisse.",
  "Unknown": "Unbekannt",
  "hits": "Treffer",
  "headshots": "Kopftreffer",
  "finishing hits": "tödliche Treffer",
  "No hits in this game.": "Keine Treffer in diesem Game.",
  "Nothing has happened yet. Press play.": "Bis hierhin ist noch nichts passiert. Drück auf Abspielen.",
  "Load replay": "Replay laden",
  "Search cup …": "Cup suchen …",
  "All regions": "Alle Regionen",
  "Newest first": "Neueste zuerst",
  "Name A–Z": "Name A–Z",
  "Pick a cup day on the left.": "Links einen Cup-Tag wählen.",
  "Loading …": "Lädt …",
  "No replays in this selection.": "Keine Replays in dieser Auswahl.",
  "The replays could not be loaded right now.": "Die Replays ließen sich gerade nicht laden.",
  "Height timeline": "Höhenverlauf",
  "Landing": "Landung",
  "Winner": "Sieger",
  "Highest player in the zone": "Höchster Spieler der Zone",
  "score": "Wert",
  "zones": "Zonen",
  "Height above sea level of every player over the game (grey). Gold: the winner. Blue segments: who stood highest during each zone; the label says for how long.": "Höhe über dem Meer jedes Spielers im Verlauf (grau). Gold: der Sieger. Blau: wer in jeder Zone am höchsten stand; daneben wie lange.",
  "Player and view direction": "Spieler und Blickrichtung",
  "Elimination": "Eliminierung",
  "Knock (12 s)": "Knock (12 s)",
  "Bullet trace (hit)": "Schusslinie (Treffer)",
  "Headshot": "Kopftreffer",
  "Trail event: loot picked up": "Spur: Loot aufgehoben",
  "Zone now / dashed: next zone": "Zone jetzt / gestrichelt: nächste",
  "Bus route (yellow: jump window)": "Busroute (gelb: Absprung)",
  'Close': 'Schließen',
  ['Guest mode active: editing is disabled. Log in to manage your own folders.']:
    'Gastmodus: Bearbeiten ist gesperrt. Melde dich an, um eigene Ordner zu '
    + 'verwalten.',
  'Sign in': 'Anmelden',
  ['Note: Login is restricted to selected users. You can use the dashboard '
    + 'only if I have enabled your access.']:
    'Hinweis: Die Anmeldung ist auf ausgewählte Nutzer beschränkt. Das '
    + 'Dashboard lässt sich nur benutzen, wenn ich den Zugang freigeschaltet habe.',

  // Nachtrag: was auf Deutsch englisch blieb
  'Discord:': 'Discord:',
  'Kills': 'Kills',
  'Reset': 'Zurücksetzen',
  'Twitter:': 'Twitter:',
  ['Note: Login is restricted to selected users. You can use the dashboard only if you have been granted access.']:
    'Hinweis: Die Anmeldung ist auf ausgewählte Nutzer beschränkt. Das '
    + 'Dashboard lässt sich nur mit freigeschaltetem Zugang benutzen.',
  '• Add custom streamers (manually selectable)': '• Eigene Streamer hinzufügen (frei wählbar)',
  '• Fully integrated pro players (NA & EU)': '• Profispieler vollständig eingebunden (NA und EU)',
  '• Live stream status and Twitch data': '• Live-Status und Twitch-Daten',
  '• Match statistics in real-time': '• Matchstatistiken in Echtzeit',
  '• Overview of all tournaments and leaderboards': '• Übersicht aller Turniere und Bestenlisten',
  '• Player overview and leaderboards': '• Spielerübersicht und Bestenlisten',
  'Loading…': 'Lädt …',
  'Loading...': 'Lädt …',
  'Save': 'Speichern',
  'Cancel': 'Abbrechen',
  'Search': 'Suchen',
  'Home': 'Start',
  'Events': 'Turniere',
  'Rankings': 'Ranglisten',
  'Overlays': 'Overlays',
  'Finish tour': 'Rundgang beenden',
  'Skip': 'Überspringen',
  'Next': 'Weiter',
  'Back': 'Zurück',
  'Try again': 'Erneut versuchen',
  'What this does': 'Was das Werkzeug macht',
  'No access?': 'Kein Zugang?',
  'Contact': 'Kontakt',
  'VIP Login': 'VIP-Anmeldung',
  'Logout': 'Abmelden',

  // ---------------------------------------------------------- Startseite
  'Streamer Dashboard': 'Streamer-Übersicht',
  'My folders': 'Meine Ordner',
  'Folder name': 'Ordnername',
  'Edit folder name': 'Ordnernamen ändern',
  '+ New folder name...': '+ Neuer Ordnername …',
  'Folder / streamer search...': 'Ordner oder Streamer suchen …',
  'Add streamer': 'Streamer hinzufügen',
  'Create': 'Anlegen',
  'Remove': 'Entfernen',
  'Previous': 'Zurück',
  'Toggle chat': 'Chat ein- und ausblenden',
  'No chat loaded': 'Kein Chat geladen',
  'No stream selected': 'Kein Stream gewählt',
  'Looking for streamers...': 'Suche nach Streamern …',
  'LIVE': 'LIVE',
  'Live!': 'Live!',
  'Dashboard tour': 'Rundgang',
  'Preview tour active': 'Rundgang läuft',
  'Preview mode enabled': 'Vorschau eingeschaltet',
  'Preview tour ended': 'Rundgang beendet',
  'Streamer add/remove disabled':
    'Streamer hinzufügen und entfernen ist gesperrt',
  'Folder creation is disabled in guest mode. Log in to manage folders.':
    'Im Gastmodus lassen sich keine Ordner anlegen. Zum Verwalten bitte anmelden.',
  ['Guest mode active: editing and multiview are disabled. '
    + 'Log in to unlock VIP features.']:
    'Gastmodus: Bearbeiten und Multiview sind gesperrt. '
    + 'Zum Freischalten bitte anmelden.',
  ['This preview is read-only. All dashboard controls are disabled '
    + 'while the tour is open.']:
    'Diese Vorschau ist nur zum Ansehen. Während des Rundgangs sind alle '
    + 'Bedienelemente gesperrt.',
  ['This tour guides you through the dashboard only. User interaction is '
    + 'limited until the tour is finished.']:
    'Der Rundgang führt nur durch die Übersicht. Bis er beendet ist, lässt '
    + 'sich nichts bedienen.',

  // ---------------------------------------------------------- Ranglisten
  'Power Rankings': 'Power Rankings',
  'Go to VIP benefits': 'Zu den VIP-Vorteilen',
  ['Power rankings preview is only available during the guided dashboard '
    + 'tour. Please log in to continue.']:
    'Die Vorschau der Power Rankings gibt es nur während des Rundgangs. '
    + 'Zum Weitermachen bitte anmelden.',
  ['This ranking preview is read-only. You can browse scores and use '
    + 'filters, but no account changes are made.']:
    'Diese Vorschau ist nur zum Ansehen: Werte und Filter lassen sich '
    + 'benutzen, am Konto ändert sich nichts.',

  // --------------------------------------------------------- Kleinkram
  'Fortnite Events': 'Fortnite-Turniere',
  'We are switching pages. Please wait a moment.':
    'Die Seite wird gewechselt. Einen Augenblick bitte.',
  'Leaderboard cache': 'Zwischenspeicher der Bestenliste',
  'Updating…': 'Wird erneuert …',
  'Will load once…': 'Wird einmal geladen …',
  'idle': 'ruht',

  // Epics Rangstufen - sie stehen englisch in den Daten.
  'Silver': 'Silber', 'Platinum': 'Platin', 'Diamond': 'Diamant',
  'Silver I': 'Silber I', 'Silver II': 'Silber II', 'Silver III': 'Silber III',
  'Platinum I': 'Platin I', 'Platinum II': 'Platin II', 'Platinum III': 'Platin III',
  'Diamond I': 'Diamant I', 'Diamond II': 'Diamant II', 'Diamond III': 'Diamant III',

  // --------------------------------------------------------- Tierlist (/tierlist)
  'No players found': 'Kein Spieler gefunden',
  'All players assigned': 'Alle Spieler sind eingestuft',
  'Drag players from the pool into the tiers to build your tier list':
    'Zieh Spieler aus dem Pool in die Stufen, um deine Tierlist zu bauen',
  'Your tier list is empty – add players below': 'Deine Tierlist ist noch leer – lege unten Spieler an',
  'Sign in to save your tier list': 'Melde dich an, um deine Tierlist zu speichern',
  'Until then it stays in this browser.': 'Bis dahin bleibt sie in diesem Browser.',
  'Saved': 'Gespeichert',
  'Title, for example “Solos 22 2026”': 'Titel, zum Beispiel „Solos 22. 2026“',
  'You will find it in the dashboard under My archive.': 'Du findest sie im Dashboard unter Mein Archiv.',
  'Saving did not work. Please try again in a moment.': 'Speichern hat nicht geklappt. Bitte gleich noch einmal versuchen.',
  'The tier list you made as a guest is now saved to your account.':
    'Die Tierlist, die du als Gast gebaut hast, liegt jetzt in deinem Konto.',
  'Your account already has a tier list, so it was kept. The one you made as a guest is still in this browser.':
    'Dein Konto hat schon eine Tierlist, sie bleibt. Die als Gast gebaute liegt weiter in diesem Browser.',
  'Your guest tier list could not be saved to your account. It will be tried again next time you open the tier list.':
    'Die Gast-Tierlist ließ sich nicht in deinem Konto sichern. Beim nächsten Öffnen der Tierlist wird es noch einmal versucht.',
  'The duo could not be saved and was removed again.': 'Das Duo ließ sich nicht speichern und wurde wieder entfernt.',
  'The trio could not be saved and was removed again.': 'Das Trio ließ sich nicht speichern und wurde wieder entfernt.',
};

/**
 * Einen Text in die gewaehlte Sprache bringen.
 *
 * Was nicht in der Tabelle steht, kommt unveraendert zurueck - eine fehlende
 * Uebersetzung faellt dann als deutsches Wort im englischen Modus auf und
 * laesst sich hier in einer Zeile nachtragen.
 */
export function uebersetze(text: string, sprache: Sprache): string {
  if (!text) return text;
  return (sprache === 'en' ? AUF_ENGLISCH[text] : AUF_DEUTSCH[text]) ?? text;
}

/**
 * Weitere englische Texte eintragen (die Admin-Tabelle, siehe spracheAdmin.ts).
 *
 * Wird beim Laden des Admin-Rahmens aufgerufen, vor dem ersten Zeichnen.
 * Vorhandene Eintraege werden nicht ueberschrieben.
 */
export function ergaenzeEnglisch(mehr: Record<string, string>): void {
  for (const k of Object.keys(mehr)) {
    if (!(k in AUF_ENGLISCH)) AUF_ENGLISCH[k] = mehr[k];
  }
}

/** Wie viele Texte die Tabelle kennt - fuer eine schnelle Kontrolle. */
export const UMFANG = {
  englisch: Object.keys(AUF_ENGLISCH).length,
  deutsch: Object.keys(AUF_DEUTSCH).length,
};
