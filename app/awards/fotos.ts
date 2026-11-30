import { fotoFuerKonto, fotoStand } from '@/lib/aktuelleFotos';
import { liesJson } from '@/lib/ablage';
import { istAdminAnfrage } from '@/lib/adminPruefung';
import { liesAwards, oeffentlicheSicht, socialAdresse, type Awards, type Nominierter } from '@/lib/awards';

/*
 * Die Awards fuer die Seiten: fuer Spieler (und die Spieler eines Duos) mit Epic-Id das Foto, das unser Pool JETZT fuer dieses Konto fuehrt
 * (lib/aktuelleFotos), dazu X und Twitch aus den Spielerprofilen (spieler-profile.json), wenn der Editor keine eigenen hat.
 * Wer nicht Admin ist, bekommt die oeffentliche Sicht (ohne Entwuerfe, ohne Notizen, Sieger erst mit der Enthuellung - lib/awards oeffentlicheSicht).
 */

interface Profil { id?: string; x?: string; twitch?: string }

export async function mitAktuellenFotos(a: Awards): Promise<Awards> {
  let stand: Awaited<ReturnType<typeof fotoStand>> | null = null;
  try { stand = await fotoStand(); } catch { /* dann die gespeicherten */ }
  let profile = new Map<string, Profil>();
  try {
    const roh = await liesJson<Record<string, Profil>>('spieler-profile.json', {});
    profile = new Map(Object.values(roh).filter((p) => p?.id).map((p) => [String(p.id).replace(/-/g, '').toLowerCase(), p]));
  } catch { /* ohne Profile */ }
  const foto = (epicId: string | null | undefined, bisher: string | null | undefined) => (stand && epicId ? fotoFuerKonto(stand, epicId, true) : null) ?? bisher ?? null;
  const fuellen = (n: Nominierter): Nominierter => {
    const p = n.epicId ? profile.get(n.epicId) : undefined;
    return {
      ...n,
      bild: n.art === 'spieler' ? foto(n.epicId, n.bild) : n.bild,
      x: n.x || (n.art === 'spieler' ? p?.x : null) || null,
      socials: { ...n.socials, twitch: n.socials.twitch || (n.art === 'spieler' && p?.twitch ? socialAdresse('twitch', p.twitch) : null) },
      mitglieder: n.mitglieder.map((m) => ({ ...m, bild: foto(m.epicId, m.bild), x: m.x || (m.epicId ? profile.get(m.epicId)?.x : null) || null })),
    };
  };
  return { ...a, kategorien: a.kategorien.map((k) => ({ ...k, nominierte: k.nominierte.map(fuellen) })) };
}

/** Was diese Anfrage sehen darf: der Admin alles (mit Entwuerfen), alle anderen die oeffentliche Sicht. */
export async function awardsFuerAnfrage(): Promise<{ a: Awards; admin: boolean; roh: Awards }> {
  const [roh, admin] = await Promise.all([liesAwards(), istAdminAnfrage()]);
  const sicht = admin ? roh : oeffentlicheSicht(roh);
  return { a: await mitAktuellenFotos(sicht), admin, roh };
}
