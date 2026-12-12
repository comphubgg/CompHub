import type { CupGruppe, TurnierOptik } from './epicCups';

// Letzte bestaetigte Epic-Kacheln fuer einen Kaltstart ohne Inhaltsdienst (12.12.2026).
const poster = new Map([
  ['s44_cate_meowdy', 'https://cdn2.unrealengine.com/en-fnce-44-00-ccmeowdy-fncs-cup-discovertile-1920x1080-1920x1080-e01f6ea04e95.jpg'],
  ['s44_cate_meowdy_mobile', 'https://cdn2.unrealengine.com/en-fnce-44-00-ccmeowdy-fncs-cup-discovertile-1920x1080-1920x1080-406b218c9350.jpg'],
  ['s44_cate_meowdy_zb', 'https://cdn2.unrealengine.com/en-fnce-44-00-ccmeowdy-fncs-cup-discovertile-1920x1080-1920x1080-a5b827bc1478.jpg'],
]);

/** Nur die exakte Epic-Anzeige-ID verbindet Bild und Zeitplan. Kein Raten nach Titel oder Region. */
export function ergaenzeTurniere(cups: CupGruppe[], optik: Record<string, TurnierOptik>) {
  const nachId = new Map<string, TurnierOptik>();
  for (const o of Object.values(optik)) {
    if (o.displayId) nachId.set(o.displayId.toLowerCase(), o);
  }
  const bekannt = new Set(cups.map(c => c.id.toLowerCase()));
  const saison = Math.max(0, ...Array.from(bekannt, id => Number(/^s(\d+)_/.exec(id)?.[1] ?? 0)));
  const zusammen = cups.map(c => {
    const o = nachId.get(c.id.toLowerCase());
    if (!o) return !c.bild && poster.has(c.id) ? { ...c, bild: poster.get(c.id) } : c;
    let titel = c.titel.replace(/\bFNCSCup\b/gi, 'FNCS Cup');
    if (/\bmobile\b/i.test(o.titel) && !/\bmobile\b/i.test(titel)) {
      titel = [o.titel, ...titel.split(' · ').slice(1)].join(' · ');
    }
    return { ...c, titel, bild: c.bild || o.bild || poster.get(c.id), beschreibung: c.beschreibung || o.beschreibung };
  });
  // Eine Inhaltskarte ist kein Beleg fuer ein Zeitfenster oder einen Live-Status.
  const ohneTermin = Array.from(nachId)
    .filter(([id]) => saison > 0 && id.startsWith(`s${saison}_`) && !bekannt.has(id))
    .map(([id, o]) => ({ id, titel: [o.titel, o.untertitel].filter(Boolean).join(' · '), bild: o.bild }));
  return { zusammen, ohneTermin };
}
