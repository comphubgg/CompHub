#!/bin/bash
# Die Lobby-Bots auf dem Server eintragen - EIN Befehl (Anleitung: tools/lobby-bots-einrichten.md).
#
#   bash lobby-bots-installieren.sh [/root/lobby-bots.env]
#
# Vorher hat der Betreiber auf seinem PC scripts/lobby-bots-verbinden.js laufen lassen und lobby-bots.env per scp nach /root kopiert.
# Das Skript wird von einem FESTEN Commit geholt und per sha256 geprueft (wie deploy/WECHSEL-OHNE-AUSFALL.md), nie ungeprueft von main.
#
#   1. Nur gueltige Zeilen LOBBY_BOT_N={"accountId":"<32 hex>","deviceId":"...","secret":"..."} aus der Datei (N = 1..20, keine doppelt).
#   2. Sicherung von /opt/comphub/web.env (web.env.vor-lobby-bots-<Zeit>, chmod 600).
#   3. In web.env alle alten LOBBY_BOT_-Zeilen raus, die neuen hinein (chmod 600). Sonst bleibt jede Zeile, wie sie war.
#   4. Nur den Dienst "lobby" neu erstellen (die Seite und alle anderen Dienste laufen weiter).
#   5. Warten, bis sich jeder Bot angemeldet hat, dann die Probe zwischen Bot 1 und Bot 2 (--probe-zwei, beruehrt keinen Spieler).
#   6. Kurzer Bericht: OK oder FAIL. Die kopierte Datei wird nach dem Eintragen geloescht (die Zugaenge stehen jetzt in web.env).
# Gibt nie ein Geheimnis aus (nur Nummern, Anzeigenamen und gekuerzte Konto-Ids).
set -u
umask 077
QUELLE=${1:-/root/lobby-bots.env}
D=${COMPHUB_DIR:-/opt/comphub}
ENV=$D/web.env
fail() { echo; echo "FEHLER: $*"; echo "ERGEBNIS: FAIL"; exit 1; }

[ "$(id -u)" = 0 ] || fail "bitte als root ausfuehren"
[ -f "$QUELLE" ] || fail "$QUELLE fehlt - erst lobby-bots.env vom PC mit scp kopieren (tools/lobby-bots-einrichten.md)"
[ -f "$ENV" ] || fail "$ENV fehlt"
cd "$D" || fail "$D fehlt"
docker compose config --services 2>/dev/null | grep -qx lobby || fail "kein Dienst 'lobby' in $D/docker-compose.yml (Update noch nicht durch? 1-2 Minuten warten)"

# 1. Die Zeilen pruefen
NEU=$(mktemp)
trap 'rm -f "$NEU" "$ENV.neu"' EXIT
tr -d '\r' < "$QUELLE" | grep -E '^LOBBY_BOT_([1-9]|1[0-9]|20)=\{"accountId":"[0-9a-f]{32}","deviceId":"[^"]+","secret":"[^"]+"\}$' > "$NEU" || true
ZAHL=$(wc -l < "$NEU")
KAPUTT=$(tr -d '\r' < "$QUELLE" | grep -c '^LOBBY_BOT_' || true)
KAPUTT=$((KAPUTT - ZAHL))
[ "$ZAHL" -gt 0 ] || fail "keine gueltige LOBBY_BOT_-Zeile in $QUELLE"
DOPPELT=$(cut -d= -f1 "$NEU" | sort | uniq -d | tr '\n' ' ')
[ -z "$DOPPELT" ] || fail "doppelt in der Datei: $DOPPELT"
KONTEN_DOPPELT=$(grep -oE '"accountId":"[0-9a-f]{32}"' "$NEU" | sort | uniq -d | wc -l)
[ "$KONTEN_DOPPELT" = 0 ] || fail "dasselbe Epic-Konto steht mehrmals in der Datei - scripts/lobby-bots-verbinden.js --neu N fuer den falschen Bot"
NUMMERN=$(cut -d= -f1 "$NEU" | sed 's/LOBBY_BOT_//' | sort -n | tr '\n' ' ' | sed 's/ $//')
echo "Gefunden: $ZAHL Bots (Nr. $NUMMERN)"
[ "$KAPUTT" -gt 0 ] && echo "Warnung: $KAPUTT LOBBY_BOT_-Zeilen waren unvollstaendig und werden NICHT eingetragen"

# Nicht mitten in ein Update hinein (cron, jede Minute): warten, bis es fertig ist, und es solange anhalten.
for _ in $(seq 1 60); do
  [ -f update.lock ] && [ $(( $(date +%s) - $(stat -c %Y update.lock) )) -lt 1200 ] || break
  sleep 5
done
touch update.lock
trap 'rm -f "$NEU" "$ENV.neu" "$D/update.lock"' EXIT

# 2. Sicherung
SICHERUNG="$ENV.vor-lobby-bots-$(date +%Y%m%d-%H%M%S)"
cp -p "$ENV" "$SICHERUNG" || fail "Sicherung ging nicht"
chmod 600 "$SICHERUNG"
echo "Sicherung: $SICHERUNG"

# 3. Eintragen
ALT=$(grep -c '^LOBBY_BOT_' "$ENV" || true)
{ grep -v '^LOBBY_BOT_' "$ENV"; cat "$NEU"; } > "$ENV.neu" || fail "web.env.neu nicht geschrieben"
chown --reference="$ENV" "$ENV.neu" 2>/dev/null || true
chmod 600 "$ENV.neu"
mv "$ENV.neu" "$ENV" || fail "web.env nicht ersetzt"
echo "web.env: $ALT alte LOBBY_BOT_-Zeilen ersetzt durch $ZAHL neue (chmod 600)"
rm -f "$QUELLE" && echo "$QUELLE geloescht (die Zugaenge stehen jetzt nur noch in web.env und der Sicherung)"

# 4. Nur den Lobby-Dienst neu
docker compose pull -q lobby >/dev/null 2>&1 || true
docker compose up -d --force-recreate --no-deps lobby >/dev/null 2>&1 || fail "docker compose up lobby ging nicht (zurueck: cp $SICHERUNG $ENV)"
echo "Lobby-Dienst neu gestartet - warte auf die Anmeldung der Bots ..."

# 5. Anmeldung abwarten (je Bot ~3 s nacheinander, dazu Epic)
ENDE=$(( $(date +%s) + 60 + ZAHL * 6 ))
while [ "$(date +%s)" -lt "$ENDE" ]; do
  FERTIG=$(docker compose logs --no-log-prefix lobby 2>/dev/null | grep -oE '\[bot [0-9]+\] (bereit:|Anmeldung gescheitert)' | grep -oE 'bot [0-9]+' | sort -u | wc -l)
  [ "$FERTIG" -ge "$ZAHL" ] && break
  sleep 3
done
LOG=$(docker compose logs --no-log-prefix lobby 2>/dev/null)
BEREIT=$(echo "$LOG" | grep -oE '\[bot [0-9]+\] bereit:' | sort -u | wc -l)
echo
echo "$LOG" | grep -E '\[bot [0-9]+\] (bereit:|Anmeldung gescheitert)' | sed -E 's/^[^ ]+ //' | sort -t' ' -k2,2n -u | sed 's/^/  /'

PROBE=uebersprungen
if [ "$BEREIT" -ge 2 ] && [ "$ZAHL" -ge 2 ]; then
  echo
  echo "Probe zwischen Bot 1 und Bot 2 (Freundschaft, Party, Schluessel, Einladung, Leiter, verlassen) ..."
  if timeout 300 docker compose exec -T lobby node scripts/lobby-dienst.mjs --probe-zwei > /tmp/lobby-probe.log 2>&1; then PROBE=ok; else PROBE=FEHLER; fi
  grep -E 'PROBE' /tmp/lobby-probe.log | sed -E 's/^[^ ]+ //' | sed 's/^/  /'
  rm -f /tmp/lobby-probe.log
fi

# 6. Bericht
echo
echo "=== Lobby-Bots ==="
echo "Eingetragen: $ZAHL   Angemeldet: $BEREIT/$ZAHL   Probe Bot 1 + 2: $PROBE"
if [ "$BEREIT" -eq "$ZAHL" ] && [ "$PROBE" = ok ]; then
  echo "ERGEBNIS: OK"
  exit 0
fi
[ "$BEREIT" -lt "$ZAHL" ] && echo "Nicht angemeldet: $((ZAHL - BEREIT)) Bot(s) - die Zeilen oben mit 'Anmeldung gescheitert' zeigen welche. Auf dem PC: node scripts/lobby-bots-verbinden.js --neu N, dann neu kopieren und dieses Skript erneut."
[ "$PROBE" = FEHLER ] && echo "Die Probe ist gescheitert - Screenshot schicken."
[ "$PROBE" = uebersprungen ] && echo "Probe uebersprungen (braucht Bot 1 und Bot 2 angemeldet)."
echo "Zurueck zum alten Stand: cp $SICHERUNG $ENV && cd $D && docker compose up -d --force-recreate --no-deps lobby"
echo "ERGEBNIS: FAIL"
exit 1
