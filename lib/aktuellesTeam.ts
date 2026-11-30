import { orgKennung, type Org } from '@/lib/orgs';

/*
 * Das heutige Team eines Spielers aus orgs.json (Betreiber, 30.11.2026: "Peterbot ist F/A, Pollo wieder bei Gentle Mates - fuer jeden Spieler").
 * Auf den Awards-Seiten steht das Team, fuer das ein Nominierter 2026 gespielt hat; ist er inzwischen woanders (oder ohne Org), zeigt die Seite
 * "<Team 2026> -> <heute>".
 *
 * Zuordnung ueber die Epic-Id: ein Eintrag unter "spieler" einer Org ist das heutige Team (bei mehreren der juengste Beitritt). Kein solcher
 * Eintrag: Rueckfall auf den genauen Namen bei Eintraegen OHNE Epic-Id - zuerst in der gespeicherten Org, dann in allen. Ohne Treffer ist er
 * Free Agent - aber nur, wenn es einen Beleg gibt (eine Epic-Id oder der Name unter den Ehemaligen der gespeicherten Org); sonst bleibt alles,
 * wie es ist ("unbekannt").
 */

export interface TeamJetzt {
  /** Name der heutigen Org; null = Free Agent. */
  name: string | null;
  logo: string | null;
  /** Wie zugeordnet: ueber die Epic-Id, nur ueber den Namen, oder Free Agent ohne Eintrag. */
  ueber: 'id' | 'name' | 'frei';
}

const gleich = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Die Org zu einem gespeicherten Teamnamen (Kennung oder Name). */
export function orgZuName(orgs: Org[], team: string | null | undefined): Org | null {
  if (!team) return null;
  const k = orgKennung(team);
  return orgs.find((o) => o.id === k || orgKennung(o.name) === k) ?? null;
}

/** Ist das heutige Team dasselbe wie das gespeicherte? */
export function selbesTeam(orgs: Org[], gespeichert: string | null | undefined, jetzt: TeamJetzt | null): boolean {
  if (!jetzt) return true;
  if (!gespeichert) return jetzt.name === null;
  if (!jetzt.name) return false;
  const o = orgZuName(orgs, gespeichert);
  return o ? gleich(o.name, jetzt.name) : orgKennung(gespeichert) === orgKennung(jetzt.name);
}

export function teamJetzt(orgs: Org[], epicId: string | null | undefined, name: string, gespeichert: string | null | undefined): TeamJetzt | null {
  const id = epicId?.toLowerCase() ?? null;
  if (id) {
    const treffer = orgs.flatMap((o) => o.spieler.filter((s) => s.epicId === id && s.rolle !== 'creator').map((s) => ({ o, seit: s.seit ?? '' })))
      .sort((a, b) => b.seit.localeCompare(a.seit));
    if (treffer[0]) return { name: treffer[0].o.name, logo: treffer[0].o.logo, ueber: 'id' };
  }
  const heim = orgZuName(orgs, gespeichert);
  const ohneId = (o: Org) => o.spieler.some((s) => !s.epicId && s.rolle !== 'creator' && gleich(s.name, name));
  if (heim && ohneId(heim)) return { name: heim.name, logo: heim.logo, ueber: 'name' };
  const namentlich = orgs.filter(ohneId);
  if (namentlich.length === 1) return { name: namentlich[0].name, logo: namentlich[0].logo, ueber: 'name' };
  const ehemals = heim?.ehemalige?.some((e) => (id && e.epicId === id) || gleich(e.name, name));
  if (id || ehemals) return { name: null, logo: null, ueber: 'frei' };
  return null;
}

/**
 * Die Org, in der ein Spieler den groessten Teil des Jahres war (fuer Duos - der Duo-Eintrag speichert kein Team). Zeitraeume aus "seit"/"bis";
 * ein Ehemaliger ohne "bis" hat ein unbekanntes Ende und zaehlt nur, wenn sonst nichts da ist.
 */
export function teamImJahr(orgs: Org[], epicId: string, jahr: number, jetzt = Date.now()): string | null {
  const von = Date.UTC(jahr, 0, 1);
  const bis = Math.min(jetzt, Date.UTC(jahr + 1, 0, 1));
  const tag = (s: string | null | undefined, ende = false) => (s ? Date.parse(`${s}T${ende ? '23:59:59' : '00:00:00'}Z`) : NaN);
  let best: { name: string; dauer: number } | null = null;
  let unklar: string | null = null;
  for (const o of orgs) {
    const zeiten: Array<[number, number]> = [];
    for (const s of o.spieler) if (s.epicId === epicId && s.rolle !== 'creator') zeiten.push([Number.isFinite(tag(s.seit)) ? tag(s.seit) : von, bis]);
    for (const e of o.ehemalige ?? []) {
      if (e.epicId !== epicId) continue;
      if (!e.bis) { unklar ??= o.name; continue; }
      zeiten.push([Number.isFinite(tag(e.seit)) ? tag(e.seit) : von, tag(e.bis, true)]);
    }
    const dauer = zeiten.reduce((s, [a, b]) => s + Math.max(0, Math.min(b, bis) - Math.max(a, von)), 0);
    if (dauer > 0 && (!best || dauer > best.dauer)) best = { name: o.name, dauer };
  }
  return best?.name ?? unklar;
}
