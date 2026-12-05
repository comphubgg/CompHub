import { fotoFuerKonto, fotoStand } from '@/lib/aktuelleFotos';
import { liesJson } from '@/lib/ablage';
import { istAdminAnfrage } from '@/lib/adminPruefung';
import { liesAwards, oeffentlicheSicht, socialAdresse, type Awards, type Nominierter } from '@/lib/awards';
import { selbesTeam, teamImJahr, teamJetzt } from '@/lib/aktuellesTeam';
import { liesOrgs, type Org } from '@/lib/orgs';
import { abgelegteAntwort } from '@/lib/antwortSpeicher';

/*
 * Die Awards fuer die Seiten: fuer Spieler (und die Spieler eines Duos) mit Epic-Id das Foto, das unser Pool JETZT fuer dieses Konto fuehrt
 * (lib/aktuelleFotos), dazu X und Twitch aus den Spielerprofilen (spieler-profile.json), wenn der Editor keine eigenen hat.
 * Wer nicht Admin ist, bekommt die oeffentliche Sicht (ohne Entwuerfe, ohne Notizen, Sieger erst mit der Enthuellung - lib/awards oeffentlicheSicht).
 *
 * Preisgeld 2026 (5.12.2026): "Why nominated", Zahlenzeile und "Prize money 2026" wurden beim Nominieren als Text gespeichert
 * (Vico "$453,575 (#1 worldwide)") und blieben so, als die Preisgeld-Korrektur vom 30.11. die Summen senkte (Vico $452,375,
 * Rapid $146,601). Beim Anzeigen wird der gespeicherte Betrag jetzt durch den aktuellen aus der Jahresliste ersetzt
 * (dieselbe Antwort wie /api/szene-stats?ansicht=jahr&jahr=2026, Top 200), samt Rang "#N worldwide". Gespeichert wird nichts;
 * wer nicht in der Liste steht, behaelt den Text aus dem Editor.
 */

interface Profil { id?: string; x?: string; twitch?: string }

const DOLLAR = new Intl.NumberFormat('en-US');
const betragText = (n: number) => `$${DOLLAR.format(Math.round(n))}`;

type Geld = Map<string, { betrag: number; rang: number }>;
interface JahresAntwort { listen?: Array<{ feld?: string; plaetze?: Array<{ epicId?: string; verdienst?: number }> }> }

/** Epic-Id -> Preisgeld 2026 und Rang weltweit, aus der vorgerechneten Jahresliste. Leer, wenn sie nicht zu lesen ist. */
async function preisgeld2026(): Promise<Geld> {
  const aus: Geld = new Map();
  const j = await abgelegteAntwort<JahresAntwort>('szene|ansicht=jahr|jahr=2026').catch(() => null);
  const plaetze = j?.listen?.find((l) => l.feld === 'verdienst')?.plaetze ?? [];
  plaetze.forEach((p, i) => { if (p?.epicId && typeof p.verdienst === 'number' && p.verdienst > 0) aus.set(p.epicId, { betrag: p.verdienst, rang: i + 1 }); });
  return aus;
}

/** Gespeicherte Preisgeld-Texte eines Nominierten auf den heutigen Stand bringen (siehe oben). */
export function aktuellesPreisgeld(n: Nominierter, geld: Geld): Nominierter {
  const i = n.stats.findIndex((w) => /^prize money/i.test(w.label));
  if (i < 0 || !geld.size) return n;
  const tausch: Array<[string, string]> = [];
  let rang: number | null = null;
  if (n.art === 'spieler' && n.epicId) {
    const jetzt = geld.get(n.epicId);
    const alt = n.stats[i].wert.match(/\$[\d,]+/)?.[0];
    if (jetzt && alt) { tausch.push([alt, betragText(jetzt.betrag)]); rang = jetzt.rang; }
  } else if (n.art === 'duo') {
    // "Pollo $231,300 · Peterbot $203,350" - je Spieler sein Betrag.
    for (const teil of n.stats[i].wert.split('·')) {
      const m = teil.match(/^\s*(.+?)\s+(\$[\d,]+)/);
      if (!m) continue;
      const name = m[1].toLowerCase();
      const wer = n.mitglieder.find((x) => x.epicId && (x.name.toLowerCase().includes(name) || name.includes(x.name.toLowerCase())));
      const jetzt = wer?.epicId ? geld.get(wer.epicId) : undefined;
      if (jetzt) tausch.push([m[2], betragText(jetzt.betrag)]);
    }
  }
  const echt = tausch.filter(([alt, jetzt]) => alt !== jetzt);
  if (!echt.length && rang === null) return n;
  const neu = (x: string) => {
    let y = x;
    for (const [alt, jetzt] of echt) y = y.split(alt).join(jetzt);
    if (rang !== null) y = y.replace(/#\d+ worldwide/g, `#${rang} worldwide`);
    return y;
  };
  return {
    ...n,
    statZeile: n.statZeile ? neu(n.statZeile) : n.statZeile,
    warum: n.warum ? neu(n.warum) : n.warum,
    stats: n.stats.map((w) => ({ ...w, wert: neu(w.wert) })),
  };
}

export async function mitAktuellenFotos(a: Awards): Promise<Awards> {
  const geldLaden = preisgeld2026().catch((): Geld => new Map());
  let stand: Awaited<ReturnType<typeof fotoStand>> | null = null;
  try { stand = await fotoStand(); } catch { /* dann die gespeicherten */ }
  let profile = new Map<string, Profil>();
  try {
    const roh = await liesJson<Record<string, Profil>>('spieler-profile.json', {});
    profile = new Map(Object.values(roh).filter((p) => p?.id).map((p) => [String(p.id).replace(/-/g, '').toLowerCase(), p]));
  } catch { /* ohne Profile */ }
  // Das heutige Team je Spieler (lib/aktuellesTeam) - ohne orgs.json bleibt alles wie gespeichert.
  const orgs: Org[] = await liesOrgs().catch(() => []);
  // Das gespeicherte Team je Epic-Id aus den Spieler-Eintraegen - fuer die Spieler eines Duos (der Duo-Eintrag hat keins).
  const teamVonId = new Map<string, string>();
  for (const k of a.kategorien) for (const x of k.nominierte) if (x.art === 'spieler' && x.epicId && x.team && !teamVonId.has(x.epicId)) teamVonId.set(x.epicId, x.team);
  const spielerKategorie = (k: string) => /player/.test(k);
  const jetzt = (epicId: string | null | undefined, name: string, team: string | null | undefined) => {
    if (!orgs.length) return null;
    const t = teamJetzt(orgs, epicId, name, team);
    return t && !selbesTeam(orgs, team, t) ? t : null;
  };
  const foto = (epicId: string | null | undefined, bisher: string | null | undefined) => (stand && epicId ? fotoFuerKonto(stand, epicId, true) : null) ?? bisher ?? null;
  const geld = await geldLaden;
  const fuellen = (roh: Nominierter, kategorie: string): Nominierter => {
    const n = aktuellesPreisgeld(roh, geld);
    const p = n.epicId ? profile.get(n.epicId) : undefined;
    const spieler = n.art === 'spieler' || (n.art === 'person' && spielerKategorie(kategorie));
    return {
      ...n,
      teamJetzt: spieler ? jetzt(n.epicId, n.name, n.team) : null,
      bild: n.art === 'spieler' ? foto(n.epicId, n.bild) : n.bild,
      x: n.x || (n.art === 'spieler' ? p?.x : null) || null,
      socials: { ...n.socials, twitch: n.socials.twitch || (n.art === 'spieler' && p?.twitch ? socialAdresse('twitch', p.twitch) : null) },
      mitglieder: n.mitglieder.map((m) => {
        const team2026 = m.epicId && orgs.length ? (teamVonId.get(m.epicId) ?? teamImJahr(orgs, m.epicId, 2026)) : null;
        return { ...m, bild: foto(m.epicId, m.bild), x: m.x || (m.epicId ? profile.get(m.epicId)?.x : null) || null, team2026, teamJetzt: n.art === 'duo' ? jetzt(m.epicId, m.name, team2026) : null };
      }),
    };
  };
  return { ...a, kategorien: a.kategorien.map((k) => ({ ...k, nominierte: k.nominierte.map((n) => fuellen(n, k.id)) })) };
}

/** Was diese Anfrage sehen darf: der Admin alles (mit Entwuerfen), alle anderen die oeffentliche Sicht. */
export async function awardsFuerAnfrage(): Promise<{ a: Awards; admin: boolean; roh: Awards }> {
  const [roh, admin] = await Promise.all([liesAwards(), istAdminAnfrage()]);
  const sicht = admin ? roh : oeffentlicheSicht(roh);
  return { a: await mitAktuellenFotos(sicht), admin, roh };
}
