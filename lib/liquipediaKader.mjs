/*
 * Die Kader einer Liquipedia-Teamseite lesen und mit orgs.json abgleichen - die Logik ohne Netz
 * (wie lib/liquipediaInfobox.mjs neben scripts/liquipedia-flaggen.mjs). Abgerufen wird in scripts/org-kader-pruefen.mjs.
 *
 * Warum neu (30.11.2026): Der Betreiber fand Chap noch zwei Monate nach seinem Abgang im Kader von GodLike, Peterbot und Pollo
 * bei Team Falcons und Sky und Scroll bei All Gamers - obwohl Liquipedia alle als ehemalig fuehrt. Der alte Leser suchte die
 * erste Ueberschrift "Active" der ganzen Seite. Hat eine Org keinen aktiven Fortnite-Kader mehr (GodLike, Team Falcons,
 * All Gamers), steht unter "Player Roster" nur noch "Former" - und das erste "Active" ist das der Organisation (Besitzer,
 * Manager). Gelesen wurden so die Mitarbeiter als aktiver Kader ("GodLike Esports: 3 aktiv" = zwei Besitzer und ein
 * Manager, die dabei sogar als neue Spieler eingetragen wurden) und gar keine Ehemaligen; ohne "Active" brach er ganz ab
 * ("Team Falcons: 0 aktiv, 0 ehemalig"). Entfernt wurde ohnehin nur, wer bei Liquipedia unter den Ehemaligen stand.
 *
 * Jetzt wird die Seite nach ihren Abschnitten gelesen: "Player Roster" mit Active / Inactive / Former, "Organization" fuer
 * die Mitarbeiter, je Tabelle ueber die Spaltenkoepfe (ID, Join Date, Leave Date, New Team).
 */

export const entities = (s) => String(s ?? '').replace(/&#95;/g, '_').replace(/&#160;/g, ' ').replace(/&nbsp;/g, ' ')
  .replace(/&#8212;/g, '-').replace(/&mdash;/g, '-').replace(/&#91;/g, '[').replace(/&#93;/g, ']').replace(/&#58;/g, ':')
  .replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
const ohneTags = (s) => entities(String(s).replace(/<sup[\s\S]*?<\/sup>/g, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

export const TAG = /^\d{4}-\d{2}-\d{2}$/;
const datumAus = (t) => /\d{4}-(\d{2}|\?\?)-(\d{2}|\?\?)/.exec(t ?? '')?.[0] ?? '';
/** Nur ein volles Datum zaehlt ("2025-??-??" ist unbekannt). */
export const vollesDatum = (t) => (TAG.test(t ?? '') ? t : null);

/** Der Liquipedia-Seitentitel als Schluessel (Gross/klein und _ egal). */
export const seitenSchluessel = (t) => String(t ?? '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

/*
 * Derselbe Name, auch mit Ziffern statt Buchstaben ("vic0" = "Vico") und kyrillischen Zwillingsbuchstaben.
 * Unveraendert aus scripts/org-kader-pruefen.mjs uebernommen (dort seit dem 30.9.2026).
 */
const ZWILLINGE = { 'а': 'a', 'в': 'b', 'е': 'e', 'к': 'k', 'м': 'm', 'н': 'h', 'о': 'o', 'р': 'p', 'с': 'c',
  'т': 't', 'у': 'y', 'х': 'x', 'і': 'i', 'ј': 'j', 'ѕ': 's', 'ԁ': 'd', 'α': 'a', 'ε': 'e', 'ι': 'i', 'κ': 'k',
  'ο': 'o', 'ρ': 'p', 'τ': 't', 'υ': 'u', 'ν': 'v', 'ı': 'i', 'ł': 'l', 'ø': 'o' };
const ZIFFERN = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't' };
export const falte = (t) => [...String(t ?? '').normalize('NFKC').toLowerCase()].map((z) => ZWILLINGE[z] ?? z).join('')
  .replace(/[^a-z0-9]/g, '').replace(/[013457]/g, (z) => ZIFFERN[z]);
export const gleich = (a, b) => {
  const x = falte(a); const y = falte(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [kurz, lang] = x.length <= y.length ? [x, y] : [y, x];
  return kurz.length >= 3 && (lang.startsWith(kurz) || lang.endsWith(kurz));
};

/** Die Liquipedia-Seite aus einem Link - nur Fortnite-Seiten, die es gibt (rote Links und andere Wikis: null). */
function seiteAusLink(attribute) {
  if (/class="new"|redlink=1/.test(attribute)) return null;
  const href = /href="\/fortnite\/([^"#?]+)"/.exec(attribute)?.[1];
  if (!href || /^index\.php$/i.test(href)) return null;
  try { return decodeURIComponent(href).replace(/_/g, ' '); } catch { return null; }
}

/**
 * Die Zeilen aller Kader-Tabellen in einem Stueck HTML, ueber die Spaltenkoepfe zugeordnet.
 * Je Zeile: { id, seite, beitritt, austritt, neuesTeam, rolle }.
 */
export function zeilenAus(html) {
  const roh = entities(html);
  const out = [];
  for (const t of roh.matchAll(/<table[^>]*class="table2__table"[^>]*>([\s\S]*?)<\/table>/g)) {
    const tabelle = t[1];
    const kopf = /<tr class="table2__row--head[^"]*"[^>]*>([\s\S]*?)<\/tr>/.exec(tabelle)?.[1] ?? '';
    const spalten = [...kopf.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => ohneTags(m[1]).toLowerCase());
    const sp = (name) => spalten.indexOf(name);
    for (const z of tabelle.matchAll(/<tr class="table2__row--body"[^>]*>([\s\S]*?)<\/tr>/g)) {
      const zeile = z[1];
      const treffer = /class="inline-player"[\s\S]*?<a ([^>]*)>([^<]+)<\/a>/.exec(zeile);
      const id = treffer?.[2]?.trim();
      if (!id) continue;
      const zellen = [...zeile.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => ohneTags(m[1]));
      const zelle = (name) => (sp(name) >= 0 ? zellen[sp(name)] ?? '' : '');
      // Ohne Kopf (aeltere Seiten): die Daten in der Reihenfolge, in der sie stehen.
      const daten = zellen.map(datumAus).filter(Boolean);
      const beitritt = sp('join date') >= 0 ? datumAus(zelle('join date')) : (daten[0] ?? '');
      const austritt = sp('leave date') >= 0 ? datumAus(zelle('leave date')) : (sp('join date') >= 0 ? '' : (daten[1] ?? ''));
      const leer = spalten.indexOf('');
      out.push({ id, seite: seiteAusLink(treffer[1]), beitritt, austritt,
        neuesTeam: zelle('new team') || null, rolle: leer >= 0 ? (zellen[leer] || null) : null });
    }
  }
  return out;
}

/**
 * Die Abschnitte der fertigen Teamseite: Ueberschriften zweiter und dritter Ebene mit ihrem HTML.
 * Die Kennungen tragen bei Wiederholung einen Zaehler ("Former_2"), der wird abgeschnitten.
 */
function abschnitte(html) {
  const marken = [...html.matchAll(/<h([23])[^>]*\sid="([^"]+)"/g)].map((m) => ({ ebene: Number(m[1]), id: m[2], ab: m.index }));
  return marken.map((m, i) => ({ ...m, name: m.id.replace(/_\d+$/, '').toLowerCase(), html: html.slice(m.ab, marken[i + 1]?.ab ?? html.length) }));
}

/**
 * Kader und Mitarbeiter aus der fertigen Teamseite.
 *
 * Rueckgabe { ok, grund, ohneAktive, aktiv[], weiterDabei[], ehemalig[], stab[] }:
 *   ok          die Seite hat einen lesbaren Abschnitt "Player Roster"
 *   ohneAktive  dort steht kein "Active" mehr, nur "Former" - die Org hat keinen aktiven Fortnite-Kader
 *   aktiv       Zeilen unter "Active"
 *   weiterDabei Zeilen unter anderen Abschnitten ausser "Former" (z. B. "Inactive") - noch unter Vertrag, also nicht entfernen
 *   ehemalig    Zeilen unter "Former" (je Zeitraum eine Zeile: wer zweimal da war, steht zweimal)
 *   stab        Zeilen unter "Organization" (Besitzer, Manager, Streamer) - keine Spieler; aktiv = nicht unter "Former"
 */
export function kaderAus(rohHtml) {
  const html = entities(rohHtml);
  const teile = abschnitte(html);
  const leer = { aktiv: [], weiterDabei: [], ehemalig: [], stab: [], ohneAktive: false };
  const k = teile.findIndex((t) => t.ebene === 2 && /^(player_roster|roster|players)$/.test(t.name));
  if (k < 0) return { ...leer, ok: false, grund: 'no "Player Roster" section on the page' };
  const unter = (i) => {
    const raus = [];
    for (let j = i + 1; j < teile.length && teile[j].ebene > 2; j++) raus.push(teile[j]);
    return raus;
  };
  const kader = unter(k);
  const aktiv = []; const weiterDabei = []; const ehemalig = [];
  let aktivAbschnitt = false;
  if (!kader.length) aktiv.push(...zeilenAus(teile[k].html));
  for (const t of kader) {
    const zeilen = zeilenAus(t.html);
    if (t.name === 'active') { aktivAbschnitt = true; aktiv.push(...zeilen); }
    else if (t.name.startsWith('former')) ehemalig.push(...zeilen);
    else weiterDabei.push(...zeilen);
  }
  // Die Mitarbeiter, mit "aktiv", solange sie nicht unter "Former" stehen.
  const stab = [];
  const o = teile.findIndex((t) => t.ebene === 2 && t.name === 'organization');
  if (o >= 0) {
    stab.push(...zeilenAus(teile[o].html).map((z) => ({ ...z, aktiv: true })));
    for (const t of unter(o)) stab.push(...zeilenAus(t.html).map((z) => ({ ...z, aktiv: !t.name.startsWith('former') })));
  }
  if (aktivAbschnitt && !aktiv.length) {
    return { ...leer, ok: false, grund: '"Active" section found but no player rows could be read (page layout changed?)' };
  }
  const ohneAktive = !aktivAbschnitt && !kader.length ? false : !aktivAbschnitt;
  if (!aktiv.length && !weiterDabei.length && !ehemalig.length) {
    return { ...leer, ok: false, grund: 'no player rows in "Player Roster" (page layout changed?)' };
  }
  return { ok: true, grund: null, ohneAktive, aktiv, weiterDabei, ehemalig, stab };
}

/** "2021-08-28 - 2022-02-23" -> { seit, bis }; "2026-09-27" -> nur seit. */
function zeitraum(text) {
  const teile = text.split(/\s+-\s+|\s+—\s+|\s+–\s+/).map((t) => t.trim()).filter(Boolean);
  const datum = (t) => /^\d{4}(-(\d{2}|\?\?)(-(\d{2}|\?\?))?)?$/.test(t ?? '') ? t : null;
  return { seit: datum(teile[0]), bis: datum(teile[1]) };
}

/** Die Zeilen der Tabelle "History" im Infokasten einer Spielerseite (vorher in scripts/team-verlauf-holen.mjs). */
export function historieAus(html) {
  const roh = entities(html);
  const i = roh.indexOf('>History<');
  if (i < 0) return [];
  const t = roh.indexOf('<table', i);
  // Nur der Kasten gleich nach der Ueberschrift - nicht irgendeine spaetere Tabelle.
  if (t < 0 || t - i > 600) return [];
  const e = roh.indexOf('</table>', t);
  const tabelle = roh.slice(t, e < 0 ? undefined : e);
  const raus = [];
  const nurText = (s) => entities(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  for (const z of tabelle.matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
    const zellen = [...z[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
    if (zellen.length < 2) continue;
    const { seit, bis } = zeitraum(nurText(zellen[0]));
    if (!seit) continue;
    const zelle = zellen[1];
    const team = nurText(zelle.replace(/<span[^>]*>\s*\([^<]*\)\s*<\/span>/g, '')).replace(/\s*\([^)]*\)\s*$/, '').trim();
    const hinweis = /\(([^)]+)\)/.exec(nurText(zelle))?.[1] ?? null;
    const seite = /href="\/fortnite\/([^"#?]+)"/.exec(zelle)?.[1];
    if (!team) continue;
    let titel = null;
    try { titel = seite ? decodeURIComponent(seite).replace(/_/g, ' ') : null; } catch { titel = null; }
    raus.push({ team, seite: titel, seit, bis, hinweis });
  }
  return raus;
}

/**
 * Der Abgang eines Spielers bei einer Org laut seiner eigenen Liquipedia-Seite: die letzte abgeschlossene Zeile zu dieser
 * Teamseite (oder diesem Teamnamen), die nicht vor seinem Beitritt bei uns endet. null, wenn dort nichts steht.
 */
export function abgangAusHistorie(eintraege, { teamSeite, teamName, seit }) {
  const passt = (e) => (e.seite && teamSeite && seitenSchluessel(e.seite) === seitenSchluessel(teamSeite))
    || (teamName && falte(e.team) === falte(teamName)) || (teamSeite && falte(e.team) === falte(teamSeite));
  const kandidaten = (eintraege ?? []).filter((e) => passt(e) && e.bis && (!seit || String(e.bis) >= seit))
    .sort((a, b) => String(b.bis).localeCompare(String(a.bis)));
  const e = kandidaten[0];
  return e ? { bis: vollesDatum(e.bis), roh: e.bis, seit: e.seit } : null;
}

const NEU_FELDER = { rolle: 'pro', x: null, twitch: null, tiktok: null, youtube: null };
/** Felder, die von Hand gepflegt werden und bei einem Wechsel zur neuen Org mitkommen. */
const MITNEHMEN = ['epicId', 'x', 'twitch', 'tiktok', 'youtube', 'bild', 'beleg', 'liquipedia'];

/**
 * Den Abgleich auf orgs (veraendert sie) anwenden.
 *
 *   orgs     orgs.json -> orgs[]
 *   seiten   Map org.name -> { seite, kader: kaderAus(...) } | { seite, fehler: '...' }
 *   derselbe (sp, lpName) -> bool   Namensvergleich mit allen bekannten Namen des Kontos (wie bisher)
 *   historie (spielerSeite) -> eintraege[] | null   aus team-verlauf.json oder frisch gelesenen Spielerseiten
 *
 * Rueckgabe { aenderungen[], pruefen[], uebersprungen[], ohneDatum[] } - je ein Satz fuer #admin-log (Englisch, **fett**).
 * ohneDatum: Spielerseiten, deren Abgangsdatum weder die Teamseite noch die Historie kennt (zum Nachlesen).
 */
export function kaderAbgleichen(orgs, seiten, { derselbe, historie = () => null }) {
  const aenderungen = []; const pruefen = []; const uebersprungen = []; const ohneDatum = [];
  const gleicheSeite = (a, b) => !!a && !!b && seitenSchluessel(a) === seitenSchluessel(b);
  /** Ist die Liquipedia-Zeile z der Spieler sp? Zuerst ueber die Seite, sonst ueber den Namen (wie bisher). */
  const istEr = (sp, z) => (sp.liquipedia && z.seite ? gleicheSeite(sp.liquipedia, z.seite) || derselbe(sp, z.id) : derselbe(sp, z.id));
  const quelleTeam = (seite) => `Liquipedia: ${seite}`;
  // Wer bei welcher Org laut deren Seite aktiv ist (fuer Wechsel und Doppelte).
  const aktivBei = (org, sp) => {
    const s = seiten.get(org.name);
    if (!s?.kader?.ok) return null;
    return [...s.kader.aktiv, ...s.kader.weiterDabei].some((z) => istEr(sp, z));
  };
  const abgaenge = []; // { org, sp, bis } - fuer die Mitnahme der Felder beim Wechsel
  /*
   * Derselbe Zeitraum bei einer Org: gleicher Beginn, gleiches Ende, oder Beginn hoechstens 31 Tage auseinander - unsere
   * Eintraege und Liquipedia weichen um Tage ab (Peterbot bei Team Falcons: bei uns seit 2024-12-07, dort 2024-12-06).
   */
  const tage = (d) => Date.parse(`${d}T00:00:00Z`) / 864e5;
  const gleicherZeitraum = (e, seit, bis) => !e.seit || !seit || e.seit === seit || (!!e.bis && !!bis && e.bis === bis)
    || (TAG.test(e.seit) && TAG.test(seit) && Math.abs(tage(e.seit) - tage(seit)) <= 31);

  const verbraucht = new Set(); // Liquipedia-Zeilen, die schon als Abgang eingetragen sind
  const frischEingetragen = new Set(); // Ehemalige, die dieser Lauf eben angelegt hat (Daten nicht aus anderen Zeilen ergaenzen)
  const zuEhemaligen = (org, sp, bis, seitZeile) => {
    org.ehemalige ??= [];
    const vorhanden = org.ehemalige.find((e) => gleicherZeitraum(e, sp.seit ?? vollesDatum(seitZeile), bis)
      && ((sp.epicId && e.epicId === sp.epicId) || (sp.liquipedia && gleicheSeite(e.liquipedia, sp.liquipedia))
        || (!e.liquipedia && falte(e.name) === falte(sp.name))));
    if (vorhanden) {
      if (!vorhanden.bis && bis) vorhanden.bis = bis;
      if (!vorhanden.epicId && sp.epicId) vorhanden.epicId = sp.epicId;
      if (!vorhanden.liquipedia && sp.liquipedia) vorhanden.liquipedia = sp.liquipedia;
      return;
    }
    const neu = { name: sp.name, liquipedia: sp.liquipedia ?? null, seit: sp.seit ?? vollesDatum(seitZeile) ?? null,
      bis: bis ?? null, ...(sp.epicId ? { epicId: sp.epicId } : {}) };
    org.ehemalige.unshift(neu);
    frischEingetragen.add(neu);
  };

  // 1. Abgaenge: wer bei uns im Kader steht und laut Teamseite nicht mehr aktiv ist.
  for (const org of orgs) {
    const s = seiten.get(org.name);
    if (!s) continue;
    if (!s.kader?.ok) {
      uebersprungen.push(`${org.name}: ${s.fehler ?? s.kader?.grund ?? 'page could not be read'} - roster left unchanged`);
      continue;
    }
    const { aktiv, weiterDabei, ehemalig, stab, ohneAktive } = s.kader;
    const bleiben = [];
    for (const sp of org.spieler ?? []) {
      if (sp.rolle === 'creator') { bleiben.push(sp); continue; }
      const da = [...aktiv, ...weiterDabei].find((z) => istEr(sp, z));
      if (da) {
        // Die Spielerseite merken - daran haengen die Zuordnung ueber X und der Teamverlauf im Profil.
        if (!sp.liquipedia && da.seite) sp.liquipedia = da.seite;
        bleiben.push(sp);
        continue;
      }
      const zeilen = ehemalig.filter((z) => istEr(sp, z));
      const imStab = stab.filter((z) => (sp.liquipedia && z.seite ? gleicheSeite(sp.liquipedia, z.seite) : falte(z.id) === falte(sp.name)));
      /*
       * Mitarbeiter (Besitzer, Manager, Streamer der Org) hatte der alte Leser als Spieler eingetragen. Wer heute im Stab steht
       * oder nie als Spieler gefuehrt wurde, ist kein Spieler: ohne Konto und ohne von Hand gepflegte Felder weg, sonst pruefen.
       */
      if (imStab.length && (imStab.some((z) => z.aktiv) || !zeilen.length)) {
        const rolle = imStab[0].rolle ? ` (${imStab[0].rolle})` : '';
        if (!sp.epicId && !sp.bild && !sp.x && !sp.beleg) {
          aenderungen.push(`${org.name}: **${sp.name}** removed from the player roster - Liquipedia lists them as staff${rolle}, not as a player (${quelleTeam(s.seite)})`);
          continue;
        }
        pruefen.push(`${org.name}: **${sp.name}** is listed as staff${rolle} on Liquipedia, not as a player - kept, please check`);
        bleiben.push(sp);
        continue;
      }
      // Academy-Spieler stehen bei Liquipedia oft auf einer eigenen Teamseite: nur verschieben, wenn diese Seite sie als ehemalig fuehrt.
      if (sp.rolle === 'academy' && !zeilen.length) { bleiben.push(sp); continue; }
      // Sicher genug zum Verschieben: die Teamseite fuehrt ihn unter "Former", oder wir kennen seine Spielerseite.
      if (!zeilen.length && !sp.liquipedia) {
        pruefen.push(`${org.name}: **${sp.name}** is not on the Liquipedia roster (${s.seite}) and has no linked Liquipedia page - kept, please check`);
        bleiben.push(sp);
        continue;
      }
      // Der Zeitraum, der zu seinem Eintrag bei uns passt: der juengste, der nicht vor seinem "seit" endet.
      const passend = zeilen.filter((z) => !sp.seit || !vollesDatum(z.austritt) || z.austritt >= sp.seit)
        .sort((a, b) => String(b.austritt || '9999').localeCompare(String(a.austritt || '9999')));
      const zeile = passend[0] ?? null;
      const ausSeite = vollesDatum(zeile?.austritt);
      const ausHistorie = sp.liquipedia
        ? abgangAusHistorie(historie(sp.liquipedia), { teamSeite: s.seite, teamName: org.name, seit: sp.seit })
        : null;
      let bis = ausSeite; let quelle = `${quelleTeam(s.seite)}, former players`;
      if (!bis && ausHistorie?.bis) { bis = ausHistorie.bis; quelle = `Liquipedia: ${sp.liquipedia} (player history)`; }
      if (!bis) {
        quelle = zeile ? `${quelleTeam(s.seite)}, former players (leave date ${zeile.austritt || 'missing'})`
          : `${quelleTeam(s.seite)}: ${ohneAktive ? 'no active Fortnite roster' : 'not in the active roster'}`;
        if (sp.liquipedia && !ausHistorie) ohneDatum.push(sp.liquipedia);
      }
      if (ausSeite && ausHistorie?.bis && ausSeite !== ausHistorie.bis) {
        pruefen.push(`${org.name}: **${sp.name}** - leave dates differ: team page ${ausSeite}, player page ${ausHistorie.bis} (used ${ausSeite})`);
      }
      if (zeilen.length && !zeile) {
        pruefen.push(`${org.name}: **${sp.name}** - Liquipedia only lists an earlier stint (left ${zeilen.map((z) => z.austritt || '?').join(', ')}), our entry says since ${sp.seit} - moved without leave date, please check`);
      }
      zuEhemaligen(org, sp, bis, zeile?.beitritt);
      if (zeile) verbraucht.add(zeile);
      abgaenge.push({ org, sp, bis, neuesTeam: zeile?.neuesTeam ?? null });
      aenderungen.push({ art: 'abgang', org: org.name, sp, bis, quelle, neuesTeam: zeile?.neuesTeam ?? null });
    }
    org.spieler = bleiben;

    // Die Ehemaligen, wie Liquipedia sie fuehrt - dazulegen statt ersetzen: Konten und Daten, die schon da sind
    // (auch von Hand eingetragene), bleiben.
    org.ehemalige ??= [];
    for (const z of ehemalig) {
      if (verbraucht.has(z)) continue;
      if ([...aktiv, ...weiterDabei].some((a) => (a.seite && z.seite ? gleicheSeite(a.seite, z.seite) : a.id.toLowerCase() === z.id.toLowerCase()))) continue;
      const seit = vollesDatum(z.beitritt); const bis = vollesDatum(z.austritt);
      const e = org.ehemalige.find((x) => (z.seite && x.liquipedia ? gleicheSeite(x.liquipedia, z.seite) : falte(x.name) === falte(z.id))
        && gleicherZeitraum(x, seit, bis));
      if (e) {
        if (frischEingetragen.has(e)) continue;
        if (!e.liquipedia && z.seite) e.liquipedia = z.seite;
        if (!e.seit && seit) e.seit = seit;
        if (!e.bis && bis) e.bis = bis;
        continue;
      }
      org.ehemalige.push({ name: z.id, liquipedia: z.seite ?? null, seit, bis });
    }
    org.ehemalige.sort((x, y) => String(y.bis ?? '9999').localeCompare(String(x.bis ?? '9999')));
    if (org.ehemalige.length > 300) org.ehemalige = org.ehemalige.slice(0, 300);
  }

  // Wo jemand heute im Kader steht - nach Seite und Konto (nach den Abgaengen).
  const aktuell = () => {
    const raus = [];
    for (const o of orgs) for (const sp of o.spieler ?? []) if (sp.rolle !== 'creator') raus.push({ org: o, sp });
    return raus;
  };

  // 2. Zugaenge: wer laut Teamseite aktiv ist und bei uns fehlt - als derselbe Spieler, wenn wir ihn schon kennen.
  for (const org of orgs) {
    const s = seiten.get(org.name);
    if (!s?.kader?.ok) continue;
    const ausgeschlossen = org.ausgeschlossen ?? [];
    for (const a of s.kader.aktiv) {
      if (ausgeschlossen.some((n) => gleich(n, a.id))) continue;
      const schonDa = (org.spieler ?? []).find((sp) => sp.rolle !== 'creator' && istEr(sp, a));
      if (schonDa) {
        /*
         * Steht er schon da, aber ohne Konto (der alte Abgleich legte Wechsler als neue, namenlose Eintraege an - Sky und Scroll bei
         * Gentle Mates, 25.11.2026): ueber dieselbe Liquipedia-Seite mit dem bekannten Spieler verbinden.
         */
        const seite = schonDa.liquipedia ?? a.seite;
        if (!schonDa.epicId && seite) {
          const quelleSp = abgaenge.filter((x) => x.sp.epicId && gleicheSeite(x.sp.liquipedia, seite)).pop()?.sp
            ?? orgs.flatMap((o) => o.ehemalige ?? []).find((e) => e.epicId && gleicheSeite(e.liquipedia, seite));
          const imKader = quelleSp && aktuell().find((x) => x.sp !== schonDa && x.sp.epicId === quelleSp.epicId);
          if (quelleSp && imKader) {
            pruefen.push(`${org.name}: **${schonDa.name}** has the same Liquipedia page as **${imKader.sp.name}** at ${imKader.org.name} - not linked, please check`);
          } else if (quelleSp) {
            for (const f of MITNEHMEN) if ((schonDa[f] == null || schonDa[f] === '') && quelleSp[f] != null && quelleSp[f] !== '') schonDa[f] = quelleSp[f];
            aenderungen.push(`${org.name}: **${schonDa.name}** linked to their Epic account (same Liquipedia page "${seite}" as before)`);
          }
        }
        continue;
      }
      if ((org.spieler ?? []).some((sp) => sp.rolle === 'creator' && istEr(sp, a))) continue;
      const seit = vollesDatum(a.beitritt);
      // a) dieselbe Liquipedia-Seite: heute bei einer anderen Org im Kader
      const woanders = a.seite ? aktuell().filter((x) => x.org !== org && gleicheSeite(x.sp.liquipedia, a.seite)) : [];
      // b) dieselbe Seite bei einem eben Abgegangenen (mit seinen Feldern) oder unter den Ehemaligen mit Konto
      const abgang = a.seite ? abgaenge.filter((x) => gleicheSeite(x.sp.liquipedia, a.seite)).pop() : null;
      const ehemaligMitKonto = a.seite ? orgs.flatMap((o) => o.ehemalige ?? []).find((e) => e.epicId && gleicheSeite(e.liquipedia, a.seite)) : null;
      let vorlage = null; let von = null;
      if (woanders.length) {
        const w = woanders[0];
        if (aktivBei(w.org, w.sp) === true) {
          pruefen.push(`**${a.id}** is active at ${org.name} (since ${a.beitritt || '?'}) but ${w.org.name}'s Liquipedia page still lists them too - not changed, please check`);
          continue;
        }
        if (w.sp.seit && seit && seit < w.sp.seit) {
          pruefen.push(`**${a.id}**: ${org.name} lists them since ${seit}, our ${w.org.name} entry since ${w.sp.seit} - not changed, please check`);
          continue;
        }
        // Wechsel: bei der alten Org zu den Ehemaligen, Abgang = Beitritt bei der neuen.
        w.org.spieler = w.org.spieler.filter((x) => x !== w.sp);
        zuEhemaligen(w.org, w.sp, seit, null);
        aenderungen.push({ art: 'abgang', org: w.org.name, sp: w.sp, bis: seit, quelle: `${quelleTeam(s.seite)}: joined ${org.name}`, neuesTeam: org.name });
        abgaenge.push({ org: w.org, sp: w.sp, bis: seit });
        vorlage = w.sp; von = w.org.name;
      } else if (abgang) {
        vorlage = abgang.sp; von = abgang.org.name;
      } else if (ehemaligMitKonto) {
        vorlage = { epicId: ehemaligMitKonto.epicId, liquipedia: ehemaligMitKonto.liquipedia };
      }
      if (!vorlage) {
        // c) nur der Name: ein Spieler mit Konto, der heute woanders im Kader steht - unsicher, nicht raten.
        const namensgleich = aktuell().filter((x) => x.org !== org && x.sp.epicId && falte(x.sp.name) === falte(a.id));
        if (namensgleich.length) {
          pruefen.push(`**${a.id}** is active at ${org.name} on Liquipedia; same name as **${namensgleich[0].sp.name}** at ${namensgleich[0].org.name} (no matching Liquipedia page) - not added, please check`);
          continue;
        }
      }
      const neu = { epicId: null, name: a.id, seit, ...NEU_FELDER, ...(a.seite ? { liquipedia: a.seite } : {}) };
      if (vorlage) {
        for (const f of MITNEHMEN) if (vorlage[f] != null && vorlage[f] !== '') neu[f] = vorlage[f];
        if (vorlage.rolle) neu.rolle = vorlage.rolle;
        if (vorlage.name) neu.name = vorlage.name;
      }
      org.spieler ??= [];
      org.spieler.push(neu);
      aenderungen.push({ art: 'zugang', org: org.name, sp: neu, seit, von, quelle: `${quelleTeam(s.seite)}, active roster` });
    }
  }

  // 3. Niemand darf bei zwei Orgs im Kader stehen (gleiches Konto oder gleiche Liquipedia-Seite).
  for (const d of doppelteImKader(orgs)) pruefen.push(`**${d.name}** is in the current roster of ${d.orgs.join(' and ')} (same ${d.ueber}) - please check`);

  // Die Saetze fuer #admin-log.
  const saetze = aenderungen.map((a) => {
    if (typeof a === 'string') return a;
    if (a.art === 'abgang') {
      // "Crazy Raccoon (Coach)": bei derselben Org geblieben, nur nicht mehr als Spieler - dann so, wie Liquipedia es schreibt.
      const kurz = a.neuesTeam ? a.neuesTeam.replace(/\s*\(.*\)$/, '') : null;
      const ziel = !a.neuesTeam ? 'no org' : (falte(kurz) === falte(a.org) ? a.neuesTeam : kurz);
      return `**${a.sp.name}**: ${a.org} → ${ziel}, left ${a.bis ?? 'date unknown'} (${a.quelle})`;
    }
    return `**${a.sp.name}**: ${a.von ?? 'new'} → ${a.org}, joined ${a.seit ?? 'date unknown'} (${a.quelle})${a.sp.epicId ? '' : ' - Epic account still to be assigned'}`;
  });
  return { aenderungen: saetze, pruefen, uebersprungen, ohneDatum: [...new Set(ohneDatum)] };
}

/** Wer bei mehr als einer Org im aktuellen Kader steht - ueber Epic-Konto oder Liquipedia-Seite (Content Creator ausgenommen). */
export function doppelteImKader(orgs) {
  const nach = new Map();
  for (const o of orgs) for (const sp of o.spieler ?? []) {
    if (sp.rolle === 'creator') continue;
    const schluessel = [];
    if (sp.epicId) schluessel.push(['Epic account', `e:${sp.epicId}`]);
    if (sp.liquipedia) schluessel.push(['Liquipedia page', `l:${seitenSchluessel(sp.liquipedia)}`]);
    for (const [ueber, k] of schluessel) {
      if (!nach.has(k)) nach.set(k, { ueber, name: sp.name, orgs: [] });
      if (!nach.get(k).orgs.includes(o.name)) nach.get(k).orgs.push(o.name);
    }
  }
  // Dieselben Orgs ueber Konto und Seite nur einmal nennen.
  const gesehen = new Set();
  return [...nach.values()].filter((x) => x.orgs.length > 1).filter((x) => {
    const k = `${falte(x.name)}|${[...x.orgs].sort().join('|')}`;
    if (gesehen.has(k)) return false;
    gesehen.add(k);
    return true;
  });
}
