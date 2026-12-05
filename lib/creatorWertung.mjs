/*
 * Creator-Seiten (Betreiber, 30.11.2026: "CompHub for creators who host customs") - reine Logik ohne Abhaengigkeiten.
 *
 * Kleine Fortnite-Creator, die Custom Games hosten, bekommen eine eigene Seite (/c/<slug>, ohne Route auch /<slug>). Dort stehen ihr
 * Profil, kommende und vergangene Sessions, je Session eine Drop Map, ein Leaderboard und eine Endkarte. Hier steht, was sich ohne Ablage
 * und Netz pruefen laesst (scripts/test/creatorWertung.test.mjs):
 *
 *   - Wertung: Punkte je Platz (frei einstellbar, Vorgabe 10-8-7-6-5-4-3-2-1-1) und je Eliminierung (Vorgabe 1);
 *   - kompaktAusReplay: aus der Ausgabe des eigenen Replay-Lesers (tools/replay-voll, dieselbe Fassung wie fuer die Server-Replays)
 *     je Team Platz, Elims, Schaden, dazu Landungen, Todesorte und die letzten Zonen - aus einem hochgeladenen Client-Replay
 *     (Host/Zuschauer) wie aus einem Server-Replay. Bots zaehlen nicht;
 *   - bestenliste: alle Spiele einer Session zusammen. Teams ueber Spiele hinweg: wer in einem Spiel zusammen im Team war, bleibt ein Team
 *     (Union-Find ueber die Epic-Konten) - so zaehlt ein Trio auch dann als eines, wenn ein Spieler einmal fehlt;
 *   - Zugang: offen / nur mit Freigabe des Creators / nur Qualifizierte (Epic-Konten, z. B. "Top N aus Session X").
 *     Ein Einladungslink fuehrt nur zur Anmeldung; der Zugang haengt immer am bei Epic bestaetigten Epic-Konto.
 */

export const MODI = {
  solo: { groesse: 1, name: 'Solos' },
  duo: { groesse: 2, name: 'Duos' },
  trio: { groesse: 3, name: 'Trios' },
  squad: { groesse: 4, name: 'Squads' },
};

/*
 * Epics Standardwertung (Betreiber, 30.11.2026: "65 Punkte fuer einen Victory Royale mit der Standard-Platztabelle darunter, 1 Punkt je Elim").
 * Nicht geraten, sondern aus Epics Katalog, wie die Seite ihn je Cup liest (/api/cup-leaderboard "wertung", Schwellen aufsummiert): die FNCS
 * Divisional Cups S42 (z. B. S42_FNCSDivisionalCup_Division3_Event2_EU, 9 Fenster mit genau dieser Tabelle und 1 je Elim; dieselbe Tabelle mit 2 je
 * Elim fuehren 11 Marken-Cups S43, z. B. S43_OnePieceZoroCup_ZB_EU). Geprueft 30.11.2026 ueber 236 Fenster.
 */
export const EPIC_STANDARD = Object.freeze({
  platz: [65, 56, 52, 48, 44, 40, 38, 36, 34, 32, 30, 28, 26, 24, 22, 20, 18, 16, 14, 12, 10, 8, 6, 4, 2],
  elim: 1,
});
/** Vorgabe einer neuen Session (und des CompHub Cups): Epics Standard. */
export const STANDARD_PLATZ = [...EPIC_STANDARD.platz];
export const STANDARD_ELIM = EPIC_STANDARD.elim;

/** Die Vorlagen im Punkte-Editor. "eigen" ist alles, was davon abweicht. */
export const VORLAGEN = {
  epic: { name: 'Epic standard', platz: [...EPIC_STANDARD.platz], elim: 1, elimMax: null },
  platz: { name: 'Placement only', platz: [...EPIC_STANDARD.platz], elim: 0, elimMax: null },
  kills: { name: 'Kill race', platz: [], elim: 1, elimMax: null },
};

/** Welche Vorlage passt genau zu dieser Wertung - sonst "eigen". */
export function vorlageVon(w) {
  for (const [id, v] of Object.entries(VORLAGEN)) {
    if (v.elim === Number(w?.elim) && (w?.elimMax ?? null) === v.elimMax && JSON.stringify(v.platz) === JSON.stringify(w?.platz ?? [])) return id;
  }
  return 'eigen';
}

/** Die Platzpunkte als Bereiche ("2-5: 50"), gleiche Werte nebeneinander zusammengefasst - fuer Editor und Anzeige. */
export function bereicheAus(platz) {
  const raus = [];
  (platz ?? []).forEach((p, i) => {
    const letzte = raus[raus.length - 1];
    if (letzte && letzte.punkte === p && letzte.bis === i) letzte.bis = i + 1;
    else raus.push({ von: i + 1, bis: i + 1, punkte: p });
  });
  return raus;
}

/** Bereiche -> Platzpunkte. Luecken zaehlen 0; Ueberschneidungen und Unsinn geben einen Fehler (englisch). */
/** @returns {{ fehler?: string, platz?: number[] }} */
export function platzAusBereichen(bereiche) {
  if (!Array.isArray(bereiche)) return { fehler: 'Placement points are missing.' };
  const platz = [];
  const belegt = new Set();
  for (const b of bereiche) {
    const von = Number(b?.von); const bis = Number(b?.bis ?? b?.von); const p = Number(b?.punkte);
    if (!Number.isInteger(von) || !Number.isInteger(bis) || von < 1 || bis < von || bis > 100) return { fehler: 'Each row needs places from 1 to 100 (e.g. 2 to 5).' };
    if (!Number.isFinite(p) || p < 0 || p > 1000) return { fehler: `Points for place ${von}${bis > von ? `-${bis}` : ''} must be between 0 and 1000.` };
    for (let i = von; i <= bis; i += 1) {
      if (belegt.has(i)) return { fehler: `Place ${i} is in two rows.` };
      belegt.add(i); platz[i - 1] = Math.round(p * 100) / 100;
    }
  }
  for (let i = 0; i < platz.length; i += 1) if (platz[i] === undefined) platz[i] = 0;
  while (platz.length && platz[platz.length - 1] === 0) platz.pop();
  return { platz };
}

export const ZUGAENGE = ['offen', 'freigabe', 'qualifiziert'];

/** Creator-Kennung in der Adresse: 3-32 Zeichen, a-z, 0-9 und Bindestrich, nicht am Rand. */
export const SLUG_MUSTER = /^[a-z0-9](?:[a-z0-9-]{1,30})[a-z0-9]$/;

/*
 * Pfade, die schon eine Seite, eine Datei oder eine Weiterleitung sind - ein Creator darf so nicht heissen (thecomphub.com/<slug>).
 * Gegenprobe: scripts/test/creatorWertung.test.mjs vergleicht mit den Ordnern unter app/ und public/.
 */
export const RESERVIERT = new Set([
  'account', 'admin', 'api', 'auth', 'awards', 'bilder', 'c', 'components', 'contact', 'cup', 'deep-stats', 'events', 'fehler', 'fncs',
  'globals', 'globals-solos', 'how-it-works', 'how-we-count', 'lib', 'live-replays', 'login', 'maps', 'match', 'match-finder', 'media',
  'messages', 'org', 'overlays', 'password', 'player', 'posts', 'pov', 'pov-ansicht', 'power-rankings', 'predictions', 'privacy', 'replays',
  'scrims', 'sign-in', 'statistics', 'streamer', 'streams', 'team', 'terms', 'tierlist', 'tournament-maps', 'twitch-bot',
  'twitch-statistik', 'unauthorized', 'vip', 'discord', 'anmelden', 'konto', 'karten', 'statistiken', 'prognosen', 'nachrichten',
  'passwort', 'kontakt', 'creator', 'creators', 'manage', 'robots', 'sitemap', 'favicon', 'icon', 'apple-icon', 'forbidden', 'not-found',
  'error', 'loading', 'global-error', 'design', 'hero', 'logos', 'logo', 'cups', 'tournaments', 'flags', 'fonts', 'webfonts', 'icons',
  'saisonbilder', 'waffen', 'spielerbilder', 'spielerbilder-klein', 'spielerbilder-mini', 'orgs', 'help', 'about', 'home', 'search', 'new',
  'assets', 'data', 'login-screenshots', 'login-slides', 'overlay', 'replay', 'social', 'vip-bilder', 'vips', 'vorschau', 'demo', 'marken',
]);

export function slugPruefen(roh) {
  const s = String(roh ?? '').trim().toLowerCase();
  if (!SLUG_MUSTER.test(s)) return { fehler: 'The page name needs 3-32 characters: a-z, 0-9 and "-" (not at the start or end).' };
  if (RESERVIERT.has(s)) return { fehler: `"${s}" is already a CompHub page - pick another name.` };
  return { slug: s };
}

/** "10, 8, 7 ..." -> [10, 8, 7, ...]; hoechstens 100 Plaetze, je 0-1000 Punkte. */
/** @returns {{ fehler?: string, werte?: number[] }} */
export function platzPunkteLesen(roh) {
  const teile = String(roh ?? '').split(/[\s,;]+/).filter(Boolean);
  if (!teile.length) return { fehler: 'Enter the points for at least 1st place, e.g. "10, 8, 7, 6, 5".' };
  const werte = [];
  for (const t of teile.slice(0, 100)) {
    const n = Number(t);
    if (!Number.isFinite(n) || n < 0 || n > 1000) return { fehler: `"${t.slice(0, 10)}" is not a valid number of points (0-1000).` };
    werte.push(Math.round(n * 100) / 100);
  }
  return { werte };
}

/**
 * @param {number[] | string} platz
 * @param {unknown} elim
 * @param {unknown} [elimMax]
 * @returns {{ fehler?: string, wertung?: { platz: number[], elim: number, elimMax: number | null } }}
 */
export function wertungLesen(platz, elim, elimMax = null) {
  const p = Array.isArray(platz) ? { werte: platz.map(Number).filter((n) => Number.isFinite(n) && n >= 0 && n <= 1000).slice(0, 100) } : platzPunkteLesen(platz);
  if (p.fehler) return p;
  const e = Number(elim);
  if (!Number.isFinite(e) || e < 0 || e > 100) return { fehler: 'Points per elimination must be between 0 and 100.' };
  let cap = null;
  if (elimMax !== null && elimMax !== undefined && elimMax !== '') {
    cap = Number(elimMax);
    if (!Number.isInteger(cap) || cap < 1 || cap > 99) return { fehler: 'The elim cap must be a whole number from 1 to 99 (or empty for no cap).' };
  }
  if (!p.werte.some((x) => x > 0) && e === 0) return { fehler: 'This scoring gives nobody any points - set placement points or points per elim.' };
  return { wertung: { platz: p.werte, elim: Math.round(e * 100) / 100, elimMax: cap } };
}

/** Elim-Punkte eines Teams in einem Spiel: je Elim, hoechstens elimMax Elims zaehlen (wenn gesetzt). */
export const elimPunkte = (wertung, elims) => {
  const cap = Number(wertung?.elimMax) > 0 ? Number(wertung.elimMax) : Infinity;
  return Math.min(elims, cap) * (Number(wertung?.elim) || 0);
};

export const platzPunkte = (wertung, platz) => (platz && platz >= 1 ? Number(wertung?.platz?.[platz - 1] ?? 0) : 0);

/** "Win 10 · 2nd 8 · ... · 1 per elim" - fuer die Seite. */
export function wertungText(w) {
  const ord = (n) => (n === 1 ? 'Win' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`);
  const platz = (w?.platz ?? []).map((p, i) => `${ord(i + 1)} ${p}`).filter((_, i, a) => i < 12 || i === a.length - 1);
  const cap = Number(w?.elimMax) > 0 ? ` (max ${w.elimMax} elims per game)` : '';
  if (!(w?.platz ?? []).some((x) => x > 0)) return `${w?.elim ?? 0} per elim${cap} · no placement points`;
  return `${platz.join(' · ')}${(w?.platz?.length ?? 0) > 13 ? ' …' : ''} · ${w?.elim ?? 0} per elim${cap}`;
}

const klein = (s) => String(s ?? '').trim().toLowerCase();
const epicIdOk = (s) => /^[0-9a-f]{32}$/.test(String(s ?? ''));
export const epicIdNorm = (s) => String(s ?? '').replace(/-/g, '').trim().toLowerCase();

/* ------------------------------------------------------------ Replay -> Ergebnis eines Spiels */

/**
 * Aus der Ausgabe des Replay-Lesers (tools/replay-voll) ein Spiel: je Team Platz und Spieler (Epic-Konto, Name, Elims, Schaden), dazu
 * Landungen, Todesorte und Zonen in Weltkoordinaten. Bots und Spieler ohne Team bleiben draussen.
 *
 * Schaden: im Client-Replay nur, was der Aufnehmende "sieht" (eigene Treffer, Spieler in seiner Naehe) - darum steht er als Zusatz dabei,
 * nicht in der Wertung. Landungen ebenso nur in Reichweite des Aufnehmenden; Platz, Elims und Todesorte stehen fuer alle im Replay.
 */
export function kompaktAusReplay(roh) {
  const spieler = (Array.isArray(roh?.spieler) ? roh.spieler : []).filter((s) => !s.bot && s.team !== undefined && s.team !== null);
  const schadenVon = new Map();
  for (const s of Array.isArray(roh?.schaden) ? roh.schaden : []) if (s && s.id !== undefined) schadenVon.set(String(s.id), Number(s.gemacht) || 0);
  /*
   * Weitere Werte je Spieler fuer die Statistik-Kacheln - nur, was der Leser je Spieler ausweist: erlittener Schaden, Treffer und kritische Treffer
   * (Schadensliste), Zeit im Sturm (zusatz.sturmSek), Strecke zu Fuss in Metern (streckeBoden, "wie Epic" laut tools/replay-voll Fassung 16).
   */
  const mehr = new Map();
  const dazu = (id, feld, wert) => { if (!Number.isFinite(wert)) return; const m = mehr.get(String(id)) ?? mehr.set(String(id), {}).get(String(id)); m[feld] = Math.round(wert); };
  for (const s of Array.isArray(roh?.schaden) ? roh.schaden : []) {
    if (!s || s.id === undefined) continue;
    dazu(s.id, 'genommen', Number(s.genommen)); dazu(s.id, 'treffer', Number(s.treffer)); dazu(s.id, 'krit', Number(s.krit));
  }
  for (const z of Array.isArray(roh?.zusatz) ? roh.zusatz : []) if (z && z.id !== undefined) dazu(z.id, 'sturmSek', Number(z.sturmSek));
  for (const [id, m] of Object.entries(roh?.streckeBoden && typeof roh.streckeBoden === 'object' ? roh.streckeBoden : {})) dazu(id, 'strecke', Number(m));
  const nachTeam = new Map();
  for (const s of spieler) {
    const t = nachTeam.get(s.team) ?? nachTeam.set(s.team, []).get(s.team);
    t.push(s);
  }
  const teams = [...nachTeam.values()].map((liste) => {
    const plaetze = liste.map((s) => Number(s.platz)).filter((p) => Number.isFinite(p) && p > 0);
    return {
      platz: plaetze.length ? Math.min(...plaetze) : null,
      spieler: liste.map((s) => ({
        epicId: epicIdOk(epicIdNorm(s.epic)) ? epicIdNorm(s.epic) : null,
        name: String(s.name ?? '').slice(0, 40) || 'Unknown',
        elims: Math.max(0, Number(s.kills) || 0),
        roh: s,
        ...(schadenVon.has(String(s.id)) ? { schaden: Math.round(schadenVon.get(String(s.id))) } : {}),
        ...(mehr.get(String(s.id)) ?? {}),
      })),
    };
  }).sort((a, b) => (a.platz ?? 999) - (b.platz ?? 999));
  /*
   * Elims wie Epic: Kills aus dem Kill-Feed, nur an Menschen (keine Bots), nicht an sich selbst, und nicht nach dem eigenen Tod (ein Treffer, der
   * erst nach dem eigenen Ausscheiden toetet, zaehlt bei Epic nicht). Geprueft am 30.11.2026 gegen Epics Bestenliste (PlayStation Cup Final EU,
   * 6 Games, 79 Spieler): 471 von 471 Spieler-Games gleich - mit dem Zaehler "kills" des Lesers waren es 465 (6 zu viel).
   * Nur wenn der Feed fast jeden Tod einem Taeter zuordnet (>= 95 %): in den Client-Replay-Proben (aeltere Saisons, Teammodi) fehlt der Taeter oft
   * (Chapter 5: bei 83 % der Tode) - dort gilt der Zaehler "kills" des Lesers.
   */
  const alleTode = (Array.isArray(roh?.feed) ? roh.feed : []).filter((f) => f?.art === 'tot');
  const feed = alleTode.length && alleTode.filter((f) => f.taeter !== undefined && f.taeter !== null).length / alleTode.length >= 0.95 ? alleTode : [];
  const bots = new Set((Array.isArray(roh?.spieler) ? roh.spieler : []).filter((x) => x.bot).map((x) => x.id));
  const elimsVon = (sp) => {
    if (!feed.length) return Math.max(0, Number(sp.kills) || 0);
    const tod = Number(sp.tod) > 0 ? Number(sp.tod) : Infinity;
    return feed.filter((f) => f.taeter === sp.id && f.opfer !== sp.id && !bots.has(f.opfer) && Number(f.t) <= tod + 0.01).length;
  };
  for (const t of teams) for (const x of t.spieler) x.elims = elimsVon(x.roh);
  for (const t of teams) for (const x of t.spieler) delete x.roh;
  const idZuEpic = new Map(spieler.map((s) => [String(s.id), epicIdOk(epicIdNorm(s.epic)) ? epicIdNorm(s.epic) : null]));
  const nameVon = new Map(spieler.map((s) => [String(s.id), String(s.name ?? '')]));
  const landungen = Object.entries(roh?.landung ?? {})
    .filter(([id, w]) => idZuEpic.has(id) && Array.isArray(w) && w.length >= 3 && Number.isFinite(w[1]) && Number.isFinite(w[2]))
    .map(([id, w]) => ({ epicId: idZuEpic.get(id), name: nameVon.get(id) ?? '', x: Math.round(w[1]), y: Math.round(w[2]) }));
  const tode = spieler.filter((s) => Number.isFinite(s.todX) && Number.isFinite(s.todY) && (s.todX || s.todY))
    .map((s) => ({ epicId: idZuEpic.get(String(s.id)), name: String(s.name ?? ''), x: Math.round(s.todX), y: Math.round(s.todY), platz: Number(s.platz) || null }));
  // Zonen: x/y eines Eintrags ist die Mitte der NAECHSTEN Zone mit Radius naechsterRadius (lib/zonenKarte) - die letzten fuenf genuegen fuer die Endkarte.
  const zonen = (Array.isArray(roh?.zonen) ? roh.zonen : [])
    .filter((z) => Number.isFinite(z?.x) && Number.isFinite(z?.y) && Number(z?.naechsterRadius) > 0)
    .map((z) => ({ x: Math.round(z.x), y: Math.round(z.y), r: Math.round(z.naechsterRadius) }))
    .slice(-5);
  return {
    quelle: 'replay',
    playlist: typeof roh?.playlist === 'string' ? roh.playlist.slice(0, 120) : null,
    laengeSek: Number.isFinite(roh?.ende) ? Math.round(roh.ende) : null,
    menschen: spieler.length,
    bots: (Array.isArray(roh?.spieler) ? roh.spieler : []).filter((s) => s.bot).length,
    teams,
    landungen,
    tode,
    zonen,
  };
}

/** Ein von Hand eingetragenes Spiel pruefen: je Team Platz, Elims und die Spieler (Epic-Konto aus der Anmeldung oder Name). */
/** @returns {{ fehler?: string, teams?: Array<{ platz: number, spieler: Array<{ epicId: string | null, name: string, elims: number }> }> }} */
export function manuellPruefen(teams) {
  if (!Array.isArray(teams) || !teams.length) return { fehler: 'Enter at least one team.' };
  if (teams.length > 100) return { fehler: 'At most 100 teams per game.' };
  const raus = [];
  const plaetze = new Set();
  for (const t of teams) {
    const platz = Number(t?.platz);
    if (!Number.isInteger(platz) || platz < 1 || platz > 100) return { fehler: 'Every team needs a placement from 1 to 100.' };
    if (plaetze.has(platz)) return { fehler: `Placement ${platz} is entered twice.` };
    plaetze.add(platz);
    const spieler = (Array.isArray(t?.spieler) ? t.spieler : []).map((s) => ({
      epicId: epicIdOk(epicIdNorm(s?.epicId)) ? epicIdNorm(s.epicId) : null,
      name: String(s?.name ?? '').trim().slice(0, 40),
      elims: Math.max(0, Math.min(99, Math.round(Number(s?.elims) || 0))),
    })).filter((s) => s.name || s.epicId);
    if (!spieler.length) return { fehler: `The team on placement ${platz} has no players.` };
    // Elims nur fuer das ganze Team eingetragen: beim ersten Spieler.
    const teamElims = Number(t?.elims);
    if (Number.isFinite(teamElims) && teamElims > 0 && spieler.every((s) => !s.elims)) spieler[0].elims = Math.min(99, Math.round(teamElims));
    raus.push({ platz, spieler });
  }
  return { teams: raus.sort((a, b) => a.platz - b.platz) };
}

/* ------------------------------------------------------------ Bestenliste einer Session */

const spielerSchluessel = (s) => (s.epicId ? s.epicId : `n:${klein(s.name)}`);

/*
 * Von Hand eingetragene Spieler stehen oft nur mit Namen da. Kommt derselbe Name in einem anderen Spiel mit Epic-Konto vor (Replay, Anmeldung),
 * gilt das Konto - aber nur, wenn der Name eindeutig zu einem Konto gehoert.
 */
function nameZuKonto(spiele) {
  const je = new Map();
  for (const sp of spiele) for (const t of sp.teams ?? []) for (const s of t.spieler ?? []) {
    if (!s.epicId || !s.name) continue;
    const n = klein(s.name);
    const ids = je.get(n) ?? je.set(n, new Set()).get(n);
    ids.add(s.epicId);
  }
  return (s) => {
    if (s.epicId) return s;
    const ids = je.get(klein(s.name));
    return ids && ids.size === 1 ? { ...s, epicId: [...ids][0] } : s;
  };
}

/**
 * Alle Spiele einer Session zu einer Bestenliste. spiele: [{ nr, teams: [{ platz, spieler: [{ epicId, name, elims, schaden? }] }] }].
 * Teams ueber Spiele: Union-Find ueber die Spieler, die je Spiel in einem Team standen.
 */
export function bestenliste(spiele, wertung) {
  const eltern = new Map();
  const finde = (a) => { let x = a; while (eltern.get(x) !== x) x = eltern.get(x); eltern.set(a, x); return x; };
  const vereine = (a, b) => { const ra = finde(a); const rb = finde(b); if (ra !== rb) eltern.set(rb, ra); };
  const ergaenze = nameZuKonto(spiele ?? []);
  const geordnet = [...(spiele ?? [])].sort((a, b) => a.nr - b.nr)
    .map((sp) => ({ ...sp, teams: (sp.teams ?? []).map((t) => ({ ...t, spieler: (t.spieler ?? []).map(ergaenze) })) }));
  for (const sp of geordnet) for (const t of sp.teams ?? []) {
    const keys = (t.spieler ?? []).map(spielerSchluessel);
    for (const k of keys) if (!eltern.has(k)) eltern.set(k, k);
    for (const k of keys.slice(1)) vereine(keys[0], k);
  }
  const zeilen = new Map();
  for (const sp of geordnet) for (const t of sp.teams ?? []) {
    if (!(t.spieler ?? []).length) continue;
    const wurzel = finde(spielerSchluessel(t.spieler[0]));
    const z = zeilen.get(wurzel) ?? zeilen.set(wurzel, {
      schluessel: wurzel, spieler: new Map(), punkte: 0, platzPunkte: 0, elimPunkte: 0, elims: 0, siege: 0, schaden: 0, mitSchaden: false, spiele: [],
    }).get(wurzel);
    const elims = t.spieler.reduce((a, s) => a + (Number(s.elims) || 0), 0);
    const pp = platzPunkte(wertung, t.platz);
    const ep = elimPunkte(wertung, elims);
    z.platzPunkte += pp; z.elimPunkte += ep; z.punkte += pp + ep; z.elims += elims;
    if (t.platz === 1) z.siege += 1;
    for (const s of t.spieler) {
      const k = spielerSchluessel(s);
      const alt = z.spieler.get(k) ?? { epicId: s.epicId ?? null, name: s.name, elims: 0, schaden: 0 };
      alt.name = s.name || alt.name; alt.elims += Number(s.elims) || 0;
      if (Number.isFinite(s.schaden)) { alt.schaden += s.schaden; z.schaden += s.schaden; z.mitSchaden = true; }
      z.spieler.set(k, alt);
    }
    z.spiele.push({ nr: sp.nr, platz: t.platz ?? null, elims, punkte: Math.round((pp + ep) * 100) / 100 });
  }
  const runde = (n) => Math.round(n * 100) / 100;
  const liste = [...zeilen.values()].map((z) => {
    const plaetze = z.spiele.map((s) => s.platz).filter((p) => p);
    return {
      schluessel: z.schluessel,
      spieler: [...z.spieler.values()],
      punkte: runde(z.punkte), platzPunkte: runde(z.platzPunkte), elimPunkte: runde(z.elimPunkte),
      elims: z.elims, siege: z.siege, schaden: z.mitSchaden ? Math.round(z.schaden) : null,
      schnittPlatz: plaetze.length ? runde(plaetze.reduce((a, b) => a + b, 0) / plaetze.length) : null,
      spiele: z.spiele,
    };
  });
  // Gleichstand wie Epic (lib/abgesagt): Punkte, Siege, Elims je Spiel, Platz je Spiel.
  const jeSpiel = (z) => (z.spiele.length ? z.elims / z.spiele.length : 0);
  liste.sort((a, b) => b.punkte - a.punkte || b.siege - a.siege || jeSpiel(b) - jeSpiel(a) || (a.schnittPlatz ?? 999) - (b.schnittPlatz ?? 999)
    || a.spieler[0].name.localeCompare(b.spieler[0].name));
  let rang = 0;
  liste.forEach((z, i) => {
    const vor = liste[i - 1];
    if (!vor || vor.punkte !== z.punkte || vor.siege !== z.siege || jeSpiel(vor) !== jeSpiel(z) || vor.schnittPlatz !== z.schnittPlatz) rang = i + 1;
    z.rang = rang;
  });
  return liste;
}

/** Die Epic-Konten der besten n Teams einer Bestenliste (fuer "Top N aus Session X qualifizieren sich"). */
export function topKonten(liste, n) {
  const zahl = Math.max(0, Math.min(100, Math.floor(Number(n) || 0)));
  const ids = [];
  for (const z of (liste ?? []).filter((x) => x.rang <= zahl)) for (const s of z.spieler) if (s.epicId && !ids.includes(s.epicId)) ids.push(s.epicId);
  return ids;
}

/* ------------------------------------------------------------ Anmeldung */

/** Ein Teamname ("Team Apex") - frei, 2-24 Zeichen; leer = kein Team angegeben. */
export function teamName(roh) {
  const s = String(roh ?? '').trim().replace(/\s+/g, ' ');
  if (!s) return { name: '' };
  if (s.length < 2 || s.length > 24) return { fehler: 'The team name needs 2-24 characters.' };
  if (!/^[\p{L}\p{N} ._\-'!#&]+$/u.test(s)) return { fehler: 'The team name has characters that are not allowed.' };
  return { name: s };
}

/**
 * Darf dieses Konto sich anmelden - und mit welchem Stand?
 *   konto: { id, epicId, epicName, epicVerifiziert }
 *   Ergebnis: { ok, status: 'drin' | 'wartet', fehler }
 */
export function anmeldungPruefen(session, konto, jetzt = Date.now()) {
  if (!konto) return { ok: false, fehler: 'Please sign in to your CompHub account first.' };
  if (!konto.epicVerifiziert || !epicIdOk(epicIdNorm(konto.epicId))) return { ok: false, fehler: 'Verify your Epic account first - the session is played on it.' };
  if (!session.anmeldungOffen) return { ok: false, fehler: 'Sign-ups for this session are closed.' };
  if (session.beendet || (session.beginn && jetzt > session.beginn + 12 * 3600_000)) return { ok: false, fehler: 'This session is over.' };
  const epicId = epicIdNorm(konto.epicId);
  const andere = Object.values(session.anmeldungen ?? {}).find((a) => a.epicId === epicId && a.kontoId !== konto.id);
  if (andere) return { ok: false, fehler: 'This Epic account is already signed up with another CompHub account.' };
  if (session.zugang === 'qualifiziert') {
    if (!(session.qualifiziert ?? []).includes(epicId)) return { ok: false, fehler: 'This session is for qualified players only - your Epic account is not on the list.' };
  }
  const drin = Object.values(session.anmeldungen ?? {}).filter((a) => a.status === 'drin' && a.kontoId !== konto.id).length;
  const voll = drin >= (session.plaetze || 100);
  const status = session.zugang === 'freigabe' ? 'wartet' : voll ? 'wartet' : 'drin';
  return { ok: true, status, voll };
}

/** Die Teams aus den Anmeldungen (gleicher Teamname = ein Team; ohne Namen jeder fuer sich). Nur bestaetigte ("drin"). */
export function teamsAusAnmeldungen(anmeldungen, modus) {
  const groesse = MODI[modus]?.groesse ?? 1;
  const liste = Object.values(anmeldungen ?? {}).filter((a) => a.status === 'drin').sort((a, b) => a.zeit - b.zeit);
  const teams = [];
  const nachName = new Map();
  for (const a of liste) {
    const schluessel = groesse > 1 && a.team ? klein(a.team) : null;
    let t = schluessel ? nachName.get(schluessel) : null;
    if (!t || t.mitglieder.length >= groesse) {
      t = { schluessel: schluessel ? `t:${schluessel}:${teams.length}` : `k:${a.kontoId}`, name: groesse > 1 ? (a.team || null) : null, mitglieder: [] };
      teams.push(t);
      if (schluessel) nachName.set(schluessel, t);
    }
    t.mitglieder.push(a);
  }
  return teams;
}

/** Stand einer Session nach Zeit: kommend, live (ab Beginn, bis alle Spiele eingetragen oder 6 Stunden um), vorbei. */
/**
 * Wann eine Session endet (ms) - fuer die Lobby-Bots, die ihre Freunde 2 h danach wieder entfernen (lib/lobbyFreunde.mjs). Beendet: der Zeitpunkt
 * des Beendens (beendetAm), sonst das letzte eingetragene Spiel; alle Spiele gespielt: das letzte Spiel; sonst geplant 6 h nach Beginn (dann gilt
 * sie als vorbei, sessionPhase). Ohne Beginn und nicht beendet: null (unbekannt).
 */
export function sessionEnde(s) {
  const zeiten = (s.spiele ?? []).map((x) => x.zeit).filter((z) => Number.isFinite(z));
  const letztes = zeiten.length ? Math.max(...zeiten) : null;
  if (s.beendet) return s.beendetAm ?? (Math.max(s.beginn || 0, letztes ?? 0) || null);
  if (s.spieleZahl && zeiten.length >= s.spieleZahl && letztes) return Math.max(s.beginn || 0, letztes);
  return s.beginn ? s.beginn + 6 * 3600_000 : null;
}

export function sessionPhase(s, jetzt = Date.now()) {
  if (s.beendet) return 'vorbei';
  const gespielt = (s.spiele ?? []).length;
  if (s.spieleZahl && gespielt >= s.spieleZahl) return 'vorbei';
  if (!s.beginn || jetzt < s.beginn) return 'kommt';
  if (jetzt > s.beginn + 6 * 3600_000) return 'vorbei';
  return 'live';
}

/* ------------------------------------------------------------ Preise des Creators */

/*
 * Preise einer Creator-Session (Betreiber, 30.11.2026): der Creator vergibt NUR eigene Preise - freier Name, optional Beschreibung, Betrag und ein
 * selbst hochgeladenes Bild. CompHub-Leistungen (VIP, Rollen, Vorteile auf der Seite) kann nur CompHub vergeben, und kein Creator-Preis darf so
 * aussehen: jeder Preistext, der CompHub nennt, wird abgelehnt. Angezeigt als "Prizes by <Creator>". Nur der CompHub Cup (comphub-cup.json) hat VIP.
 */
export const PREIS_ARTEN = {
  platz: 'Placement',
  mvp: 'MVP',
  elims: 'Most elims',
  sieg: 'Per Victory Royale',
  sonst: 'Special',
};
const COMPHUB = /comp\s*[-_.]?\s*hub/i;
export const COMPHUB_FEHLER = 'CompHub VIP can only be awarded by CompHub - creator prizes must be your own (e.g. "Twitch VIP", "$20 PayPal").';
const BILD_ADRESSE = /^\/api\/creator\/bild\?datei=creator-preise\/[a-z0-9-]+\.webp$/;

/** @returns {{ fehler?: string, preise?: Array<{ id: string, art: string, von: number | null, bis: number | null, name: string, text: string, betrag: string, bild: string | null }> }} */
export function preisePruefen(roh) {
  if (!Array.isArray(roh)) return { fehler: 'Prizes are missing.' };
  if (roh.length > 30) return { fehler: 'At most 30 prizes per session.' };
  const raus = [];
  for (const p of roh) {
    const art = String(p?.art ?? 'platz');
    if (!(art in PREIS_ARTEN)) return { fehler: 'Unknown prize type.' };
    const name = String(p?.name ?? '').trim().replace(/\s+/g, ' ');
    const text = String(p?.text ?? '').trim().replace(/\s+/g, ' ').slice(0, 140);
    const betrag = String(p?.betrag ?? '').trim().slice(0, 20);
    if (name.length < 2 || name.length > 60) return { fehler: 'Every prize needs a name with 2-60 characters.' };
    if ([name, text, betrag].some((x) => COMPHUB.test(x))) return { fehler: COMPHUB_FEHLER };
    let von = null; let bis = null;
    if (art === 'platz') {
      von = Number(p?.von); bis = Number(p?.bis ?? p?.von);
      if (!Number.isInteger(von) || !Number.isInteger(bis) || von < 1 || bis < von || bis > 100) return { fehler: `"${name}": places must be from 1 to 100 (e.g. 2 to 5).` };
    }
    const bild = typeof p?.bild === 'string' && BILD_ADRESSE.test(p.bild) ? p.bild : null;
    const id = /^[a-z0-9]{6,12}$/.test(String(p?.id ?? '')) ? String(p.id) : Math.random().toString(36).slice(2, 10);
    raus.push({ id, art, von, bis, name, text, betrag, bild });
  }
  return { preise: raus };
}

/** Welche Preise ein Rang bekommt (nur Platz-Preise; MVP & Co. vergibt der Host). */
export const preiseFuerRang = (preise, rang) => (preise ?? []).filter((p) => p.art === 'platz' && rang && rang >= p.von && rang <= p.bis);
