import type { CupGruppe, CupFensterDetail } from './epicCups';

// Luecke im gespeicherten Katalog nach dem 8.12. Zeitangaben in UTC.
// https://www.fortnite.com/competitive/schedule?lang=en-US&region=EU
// https://fortnitetracker.com/events/epicgames_S44_HotRanchCup_NAE
// https://www.fortnite.com/competitive/events/S44_ArenaFightNight_Dec?region=BR
// Nur abgeschlossene Termine. Kein Schreiben in die Ablage, kein Ersatz echter Epic-Fenster.
export function mitDezemberCups(cups: CupGruppe[], regionen: readonly string[], jetzt = Date.now()) {
  const vorhanden = new Set(cups.flatMap(c => Object.values(c.regionen).flat().map(w => w.windowId.toLowerCase())));
  const ergebnis = [...cups];
  const nachId = new Map(cups.map(c => [c.id, c]));
  function ergaenzen(id: string, titel: string, fenster: CupFensterDetail[], art: CupGruppe['art']) {
    const neu = fenster.filter(f => regionen.includes(f.region) && f.end! <= jetzt && !vorhanden.has(f.windowId.toLowerCase()));
    if (!neu.length) return;
    const alt = nachId.get(id);
    const c: CupGruppe = alt ? { ...alt, regionen: { ...alt.regionen } } : {
      id, titel, art, global: false, live: false, vorbei: true, naechsterStart: null, letzterStart: null, regionen: {},
    };
    for (const f of neu) {
      c.regionen[f.region] = [...(c.regionen[f.region] ?? []), f].sort((a,b) => a.begin - b.begin);
      c.letzterStart = Math.max(c.letzterStart ?? 0, f.begin);
    }
    if (alt) ergebnis[ergebnis.indexOf(alt)] = c;
    else ergebnis.push(c);
  }
  // Datum und volle Stunde des Duo-Starts. Mobile begann eine Stunde vorher.
  for (const [prefix, key, name, zeiten] of [
    ['HotRanchCup', 'hot_ranch', 'Post Malone Icon Cup', { EU: [10,18], NAE: [10,0], NAW: [10,2], BR: [10,21], ASIA: [10,9], OCE: [10,7], ME: [10,15] }],
    ['KungFuPandaCup', 'kung_fu_panda', 'Kung Fu Panda Cup', { EU: [11,18], NAE: [11,23], NAW: [12,2], BR: [11,21], ASIA: [11,9], OCE: [11,7], ME: [11,15] }],
  ] as const) {
    for (const variante of ['', '_ZB', '_Mobile']) {
      const mobil = variante === '_Mobile';
      const titel = mobil ? name.replace(/ Cup$/, ' Mobile Cup') + ' · Solo (Zero Build)'
        : name + (variante ? ' · Duos (Zero Build Reload)' : ' · Duos (Reload)');
      const fenster = Object.entries(zeiten).map(([r, [tag, stunde]]): CupFensterDetail => {
        const begin = Date.UTC(2026, 11, tag, stunde - Number(mobil));
        const windowId = `S44_${prefix}${variante}_${r}`;
        return { begin, end: begin + (mobil ? 75 : 150) * 60000, status: 'vorbei', name: windowId,
          eventId: 'epicgames_' + windowId, windowId, region: r === 'NAE' ? 'NAC' : r,
          runde: 1, istFinale: false, tokens: [], matchCap: mobil ? 8 : 12,
          ...(mobil ? { plattformen: ['Mobile'] } : {}) };
      });
      ergaenzen('s44_' + key + variante.toLowerCase(), titel, fenster, 'skin');
    }
  }
  ergaenzen('s44_arenas_fight_night', 'Arenas Fight Night', ['Contender', 'Final'].map((runde, i) => {
    const windowId = `S44_FightNight_${runde}1_BR`;
    return { begin: Date.UTC(2026, 11, 11, 20, i * 30), end: Date.UTC(2026, 11, 11, 20, i ? 60 : 29),
      status: 'vorbei', name: windowId, eventId: 'epicgames_S44_ArenaFightNight_Dec_BR', windowId, region: 'BR',
      runde: i + 1, istFinale: i === 1, tokens: [], matchCap: 1 };
  }), 'sonstige');
  return ergebnis;
}
