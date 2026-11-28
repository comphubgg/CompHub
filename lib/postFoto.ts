/*
 * Welches Foto ein Post bekommt (Betreiber, 28.11.2026).
 *
 * Auf der Seite steht seit diesem Tag das Studiofoto als Profilbild (freigestellt, offizielle Fotos der Orgs, z. B. teamhavok.fr). Fuer Posts
 * bleiben die alten Fotos - die von der LAN, vor Ort -, weil sie dort "cleaner und professioneller" wirken. Ausser der Betreiber waehlt im
 * Werkzeug "Fotografenbilder": dann das Studiofoto.
 *
 * In spielerbilder.json steht je Konto:
 *   datei       das Profilbild (was die Seite zeigt)
 *   postDatei   das Foto fuer Posts - nur gesetzt, wenn ein Studiofoto das alte Profilbild abgeloest hat (scripts/spielerbilder-studio.mjs)
 */

export interface FotoEintrag { datei?: string; postDatei?: string; echtesFoto?: boolean }

/** Die Datei fuer einen Post: das alte Foto, sonst das Profilbild; mit fotograf=true immer das Profilbild. */
export function postFotoDatei(e: FotoEintrag | undefined | null, fotograf = false): string | undefined {
  if (!e) return undefined;
  return fotograf ? e.datei : (e.postDatei || e.datei);
}

/** "fotos=fotograf" in der Adresse eines Post-Werkzeugs. */
export function fotografGewaehlt(p: URLSearchParams | null | undefined): boolean {
  return (p?.get('fotos') ?? '') === 'fotograf';
}

/*
 * Eine fertige Foto-Adresse (Top 5, Prognosen - dort steht schon das Profilbild der Seite) gegen das Post-Foto tauschen. Nur auf dem Server
 * (liest spielerbilder.json). Kennt die Liste zu der Datei kein postDatei oder ist "Fotografenbilder" gewaehlt, bleibt die Adresse.
 */
export async function postFotoAdresse(url: string | null | undefined, fotograf = false): Promise<string | null> {
  if (!url || fotograf) return url ?? null;
  const m = /^\/spielerbilder(-klein)?\/([^?]+)/.exec(url);
  if (!m) return url;
  let datei = m[2];
  try { datei = decodeURIComponent(datei); } catch { /* bleibt */ }
  const stamm = datei.replace(/\.(jpe?g|png|webp)$/i, '');
  const { liesJson } = await import('@/lib/ablage');
  const { spielerbildGross } = await import('@/lib/spielerbildKlein');
  const liste = await liesJson<Array<FotoEintrag & { epicId?: string }>>('spielerbilder.json', []).catch(() => []);
  const e = liste.find((x) => x.datei && (x.datei === datei || x.datei.replace(/\.(jpe?g|png|webp)$/i, '') === stamm));
  return e?.postDatei ? spielerbildGross(e.postDatei) : url;
}
