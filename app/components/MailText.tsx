/*
 * Eine Mailadresse als sichtbarer Text - in drei Stuecken (React trennt sie im HTML mit <!-- -->).
 *
 * Cloudflare ("Email Address Obfuscation") ersetzt eine Adresse im HTML durch <span class="__cf_email__">[email protected]</span>
 * und tauscht sie erst mit einem eigenen Skript am Ende der Seite zurueck. Kam React mit dem Hydrieren davor an, fand es ein
 * <span>, wo es Text erwartete: React-Fehler #418 auf der Startseite (Alarm "Fehler bei einem Besucher", 5.12.2026). Getrennt
 * erkennt Cloudflare die Adresse nicht mehr und laesst den Text stehen; den mailto-Link schreibt es weiter um und wieder zurueck,
 * das ist nur ein Attribut und stoert das Hydrieren nicht.
 */
export default function MailText({ adresse }: { adresse: string }) {
  const at = adresse.indexOf('@');
  if (at < 0) return <>{adresse}</>;
  return <>{adresse.slice(0, at)}{'@'}{adresse.slice(at + 1)}</>;
}
