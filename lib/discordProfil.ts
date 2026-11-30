/*
 * "My stats" (Kategorie CONNECT ACCOUNT) und /stats ohne cup: (Betreiber, 30.11.2026) - das Fortnite-Profil eines Spielers als eine Einbettung.
 *
 *   Fortnite (Epic, lib/fnSpieler - wie /api/fn-spieler): Level und Saison, Ranked-Raenge der laufenden Saison, Siege, Siegquote, K/D, Kills, Matches,
 *     Spielzeit. Private Statistik (Epic antwortet 204): nur die Raenge (die bleiben oeffentlich) und ein Satz, wo man das im Spiel umstellt.
 *   Competitive (wenn CompHub den Spieler kennt - /api/szene-stats?spieler= wie die Profilseite, Power Rankings aus lib/powerRankings):
 *     Preisgeld gesamt und dieses Jahr (dieselbe Rechnung wie app/player/[id]), Events, beste Platzierung, Power Ranking.
 *   Knopf "Full profile on thecomphub.com" -> /player/<id> - nur fuer bekannte Competitive-Spieler (eine oeffentliche Seite fuer die Casual-Werte
 *     gibt es auf der Seite nicht; /community ist am 30.11.2026 ein weicher 404).
 *
 * Bremse: je Discord-Nutzer eine Anfrage in 10 Sekunden; Ergebnis je Konto 5 Minuten gemerkt. Dazu zaehlt jede Anfrage, die wirklich zu Epic geht,
 * gegen die Bremse von lib/fnSpieler (je Nutzer 30 in 10 Minuten, alle zusammen 400).
 *
 * profilEinbettung ist rein (keine Abrufe) - scripts/discord-profil-test.cjs prueft sie mit echten Antworten.
 */

import type { Profil as FnProfil } from '@/lib/fnSpieler';

const SEITE = 'https://www.thecomphub.com';
const FARBE = 0x0ea5e9;
const FUSS = { text: 'CompHub · thecomphub.com' };

type Einbettung = Record<string, unknown>;
export interface Antwort { embeds?: Einbettung[]; components?: unknown[]; content?: string }

/* ------------------------------------------------------------------ Daten */

interface SzeneZeile { event?: string; titel?: string; windowId: string; datum?: number | null; platz?: number | null; verdienst?: number | null }
interface SzeneLan { name?: string; fenster?: string; platz?: number; betrag?: number; datum?: number | null; season?: string }
export interface SzeneProfil {
  spieler?: { epicId: string; anzeige?: string; name?: string; land?: string | null; events?: number } | null;
  verlauf?: SzeneZeile[]; epicZeilen?: SzeneZeile[]; lan?: SzeneLan[];
  saisonNamen?: Record<string, string>;
}
export interface PrEintrag { rank: number; wertung: number }

export interface ProfilDaten {
  epicId: string;
  /** Der Epic-Name, wie Epic ihn heute nennt (oder wie gesucht). */
  epicName: string;
  fn: FnProfil | null;
  /** Warum die Fortnite-Werte fehlen (Epic antwortete nicht). */
  fnFehler?: string | null;
  szene: SzeneProfil | null;
  pr: PrEintrag | null;
}

const zahl = (n: number) => Math.round(n).toLocaleString('en-US');
const geld = (n: number) => `$${zahl(n)}`;
const flagge = (land?: string | null) => (land && /^[A-Za-z]{2}$/.test(land)
  ? [...land.toUpperCase()].map((c) => String.fromCodePoint(127397 + c.charCodeAt(0))).join('') : '');

/** Preisgeld gesamt und in einem Jahr - dieselbe Rechnung wie app/player/[id] (karrierePreisgeld): jeder Posten genau einmal. */
export function preisgeld(p: SzeneProfil, jahr: number): { gesamt: number; jahr: number } {
  const alle = [...(p.verlauf ?? []), ...(p.epicZeilen ?? [])];
  const imJahr = (ms?: number | null) => !!ms && new Date(ms).getUTCFullYear() === jahr;
  let gesamt = 0; let diesesJahr = 0;
  for (const z of alle) {
    if (typeof z.verdienst === 'number' && z.verdienst > 0) { gesamt += z.verdienst; if (imJahr(z.datum)) diesesJahr += z.verdienst; }
  }
  for (const l of p.lan ?? []) {
    if (!(typeof l.betrag === 'number' && l.betrag > 0)) continue;
    const kern = (l.fenster ?? '').split('_')[0];
    if (kern && alle.some((z) => (z.verdienst ?? 0) > 0 && z.windowId.split('_')[0] === kern)) continue;
    gesamt += l.betrag;
    // LAN-Eintraege haben oft kein Datum - dann das Jahr aus dem Namen ("FNCS Major 1 Summit 2026").
    if (l.datum ? imJahr(l.datum) : Number(/\b(20\d\d)\b/.exec(l.name ?? '')?.[1]) === jahr) diesesJahr += l.betrag;
  }
  return { gesamt, jahr: diesesJahr };
}

/** Die beste Platzierung: kleinster Platz; bei Gleichstand der mit dem hoechsten Preisgeld, dann der juengste. */
export function bestePlatzierung(p: SzeneProfil): { platz: number; titel: string; datum: number | null } | null {
  const kandidaten = [
    ...[...(p.verlauf ?? []), ...(p.epicZeilen ?? [])].map((z) => ({ platz: z.platz ?? 0, titel: z.event ?? z.titel ?? z.windowId, geld: z.verdienst ?? 0, datum: z.datum ?? null })),
    ...(p.lan ?? []).map((l) => ({ platz: l.platz ?? 0, titel: l.name ?? 'LAN', geld: l.betrag ?? 0, datum: l.datum ?? null })),
  ].filter((k) => k.platz > 0);
  kandidaten.sort((a, b) => a.platz - b.platz || b.geld - a.geld || (b.datum ?? 0) - (a.datum ?? 0));
  const x = kandidaten[0];
  return x ? { platz: x.platz, titel: x.titel, datum: x.datum } : null;
}

const RANG_REIHE = ['br', 'brGesamt', 'zb', 'reload', 'reloadGesamt', 'reloadZb', 'og', 'ogZb'];

function rangZeilen(rang: FnProfil['rang']): string[] {
  const schluessel = Object.keys(rang).sort((a, b) => {
    const ia = RANG_REIHE.indexOf(a); const ib = RANG_REIHE.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
  });
  const gesehen = new Set<string>();
  const raus: string[] = [];
  for (const k of schluessel) {
    const r = rang[k];
    const titel = r.titel.replace(/\s*\(combined\)\s*$/i, '');
    if (gesehen.has(titel)) continue;
    gesehen.add(titel);
    const unreal = /unreal/i.test(r.name);
    const teile = [`**${titel}** · ${r.name}`];
    if (unreal && r.platz) teile[0] += ` #${zahl(r.platz)}`;
    else if (!unreal && r.fortschritt > 0) teile[0] += ` (${Math.round(r.fortschritt * 100)}%)`;
    if (r.hoechste > r.stufe && r.hoechsteName !== r.name) teile.push(`peak ${r.hoechsteName}`);
    raus.push(teile.join(' · '));
  }
  return raus;
}

/** Die Einbettung - rein, ohne Abrufe. jetzt: fuer "dieses Jahr". */
export function profilEinbettung(d: ProfilDaten, jetzt = Date.now()): Antwort {
  const sz = d.szene?.spieler ? d.szene : null;
  const anzeige = (sz?.spieler?.anzeige || d.epicName || d.epicId.slice(0, 8)).trim();
  const jahr = new Date(jetzt).getUTCFullYear();
  const geldStand = sz ? preisgeld(sz, jahr) : { gesamt: 0, jahr: 0 };
  const events = sz?.spieler?.events ?? 0;
  const competitive = Boolean(sz && (events > 0 || geldStand.gesamt > 0)) || Boolean(d.pr);

  const zeilen: string[] = [];
  if (anzeige.toLowerCase() !== d.epicName.toLowerCase() && d.epicName) zeilen.push(`Epic: **${d.epicName}**`);
  const fn = d.fn;
  if (fn) {
    const saisonName = fn.saison ? d.szene?.saisonNamen?.[`S${fn.saison}`] : null;
    if (fn.level !== null) zeilen.push(`Level **${zahl(fn.level)}** · ${saisonName ? `${saisonName} (season ${fn.saison})` : fn.saison ? `season ${fn.saison}` : 'this season'}`);
    if (fn.privat) {
      zeilen.push('🔒 **Stats are private** - this player hides their career stats in Fortnite (Settings → Account and Privacy → "Show on Career Leaderboard"). Ranked is still public.');
    }
  } else {
    zeilen.push('Fortnite stats are not available right now - please try again in a few minutes.');
  }

  const felder: Array<{ name: string; value: string; inline?: boolean }> = [];
  if (fn) {
    const raenge = rangZeilen(fn.rang);
    felder.push({ name: 'Ranked · this season', value: raenge.length ? raenge.join('\n').slice(0, 1024) : 'No ranked games this season.' });
    const g = fn.stats?.gesamt;
    if (g && g.matches > 0) {
      const stunden = g.minutesplayed / 60;
      felder.push(
        { name: 'Wins', value: zahl(g.wins), inline: true },
        { name: 'Win rate', value: `${g.winrate.toFixed(1)}%`, inline: true },
        { name: 'K/D', value: g.kd.toFixed(2), inline: true },
        { name: 'Kills', value: zahl(g.kills), inline: true },
        { name: 'Matches', value: zahl(g.matches), inline: true },
        { name: 'Playtime', value: stunden >= 1 ? `${zahl(stunden)} h` : `${zahl(g.minutesplayed)} min`, inline: true },
      );
    } else if (fn.stats && !fn.privat) {
      felder.push({ name: 'Lifetime', value: 'No matches on record.' });
    }
  }
  if (competitive) {
    const c: string[] = [];
    if (geldStand.gesamt > 0) c.push(`💰 Earnings **${geld(geldStand.gesamt)}**${geldStand.jahr > 0 ? ` · **${geld(geldStand.jahr)}** in ${jahr}` : ` · none in ${jahr} yet`}`);
    const best = sz ? bestePlatzierung(sz) : null;
    if (events > 0 || best) {
      c.push(`🏆 ${events > 0 ? `**${zahl(events)}** events` : 'Events'}${best ? ` · best **#${zahl(best.platz)}** ${best.titel}${best.datum ? ` (${new Date(best.datum).getUTCFullYear()})` : ''}` : ''}`);
    }
    if (d.pr) c.push(`📈 Power Ranking **#${zahl(d.pr.rank)}** (${zahl(d.pr.wertung)} pts)`);
    if (c.length) felder.push({ name: 'Competitive', value: c.join('\n').slice(0, 1024) });
  }

  const link = `${SEITE}/player/${d.epicId}`;
  return {
    embeds: [{
      title: `${flagge(sz?.spieler?.land)} ${anzeige}`.trim().slice(0, 256),
      ...(competitive ? { url: link } : {}),
      color: FARBE,
      ...(zeilen.length ? { description: zeilen.join('\n').slice(0, 4000) } : {}),
      fields: felder.slice(0, 25),
      footer: FUSS,
      ...(fn?.stand ? { timestamp: fn.stand } : {}),
    }],
    components: competitive ? [{ type: 1, components: [{ type: 2, style: 5, label: 'Full profile on thecomphub.com', url: link }] }] : [],
  };
}

/* ------------------------------------------------------------------ Abrufe, Vorrat, Bremse */

const VORRAT_MS = 5 * 60_000;
type Vorrat = Map<string, { bis: number; wert: Promise<ProfilDaten | null> }>;
const vorrat: Vorrat = ((globalThis as { __comphubProfilVorrat?: Vorrat }).__comphubProfilVorrat ??= new Map());
const zuletzt: Map<string, number> = ((globalThis as { __comphubProfilBremse?: Map<string, number> }).__comphubProfilBremse ??= new Map());

/** Wie viele Sekunden dieser Nutzer noch warten muss (0: darf). Zaehlt die Anfrage, wenn sie darf. */
export function wartenNoch(discordId: string, jetzt = Date.now()): number {
  const vor = zuletzt.get(discordId) ?? 0;
  if (jetzt - vor < 10_000) return Math.ceil((10_000 - (jetzt - vor)) / 1000);
  zuletzt.set(discordId, jetzt);
  if (zuletzt.size > 20_000) for (const [k, t] of zuletzt) if (jetzt - t > 60_000) zuletzt.delete(k);
  return 0;
}

async function szeneProfil(epicId: string): Promise<SzeneProfil | null> {
  try {
    const { GET } = await import('@/app/api/szene-stats/route');
    const r = await GET(new Request(`${SEITE}/api/szene-stats?spieler=${epicId}`));
    if (!r.ok) return null;
    return await r.json() as SzeneProfil;
  } catch { return null; }
}

async function powerRang(epicId: string): Promise<PrEintrag | null> {
  try {
    const { lies, LISTE } = await import('@/lib/powerRankings');
    const s = await lies(LISTE);
    const x = s?.spieler.find((p) => p.id?.toLowerCase() === epicId);
    return x ? { rank: x.rank, wertung: x.wertung } : null;
  } catch { return null; }
}

/** Alles zu einem Konto - 5 Minuten gemerkt. null: gebremst (Epic-Kontingent dieses Nutzers aufgebraucht). */
function profilDaten(epicId: string, nameVorschlag: string, wer: string): Promise<ProfilDaten | null> {
  const id = epicId.toLowerCase();
  const da = vorrat.get(id);
  if (da && da.bis > Date.now()) return da.wert;
  const wert = (async (): Promise<ProfilDaten | null> => {
    const fnMod = await import('@/lib/fnSpieler');
    if (!fnMod.imSpeicher({ id }) && !fnMod.bremseFrei(`discord:${wer}`)) return null;
    let fn: FnProfil | null = null; let fnFehler: string | null = null; let epicName = nameVorschlag;
    const fnTeil = (async () => {
      try {
        const konto = await fnMod.kontoNachId(id);
        if (!konto) { fnFehler = 'kein Konto'; return; }
        epicName = konto.name;
        fn = await fnMod.spielerProfil(konto);
      } catch (e) { fnFehler = (e as Error).message; }
    })();
    const [szene, pr] = await Promise.all([szeneProfil(id), powerRang(id), fnTeil]);
    return { epicId: id, epicName, fn, fnFehler, szene, pr };
  })();
  vorrat.set(id, { bis: Date.now() + VORRAT_MS, wert });
  wert.then((w) => { if (!w || !w.fn) vorrat.delete(id); }).catch(() => vorrat.delete(id));
  while (vorrat.size > 300) vorrat.delete(vorrat.keys().next().value as string);
  return wert;
}

/**
 * Die Antwort fuer "My stats" / /stats. eingabe leer: das eigene Konto (Epic per Discord bestaetigt, sonst das bestaetigte Epic des CompHub-Kontos).
 * Ohne Bremse - die prueft der Aufrufer vorher (wartenNoch), damit die Antwort sofort kommt.
 */
export async function profilAntwort(discordId: string, eingabe: string): Promise<Antwort> {
  let q = eingabe.trim().replace(/\s+/g, ' ');
  let name = '';
  let epicId: string | null = null;
  if (!q) {
    const { verknuepftVon } = await import('@/lib/discordVerbinden');
    const v = await verknuepftVon(discordId).catch(() => null);
    if (!v?.epic) {
      const wo = await (await import('@/lib/discordVerbinden')).verweis('epic').catch(() => '#epic-games');
      return { content: `📊 Verify your Epic account first - press **Verify with Epic Games** in ${wo}. Or look anyone up: \`/stats player:<Epic name>\`.` };
    }
    epicId = v.epic.id; name = v.epic.name;
  } else {
    if (q.length < 2) return { content: 'Type at least two letters of the Epic name.' };
    if (q.length > 64) q = q.slice(0, 64);
    const { kontoFinden } = await import('@/lib/discordStats');
    const k = await kontoFinden(q).catch(() => 'fehler' as const);
    if (k === 'fehler') return { content: 'The player search is not answering right now - please try again in a minute.' };
    if (!k) {
      return {
        embeds: [{
          title: 'No player found', color: FARBE, footer: FUSS,
          description: `There is no Epic account named **${q.replace(/[*_`~|]/g, '')}**. Check the spelling (spaces and numbers count) or pick a suggestion while typing.`,
        }],
      };
    }
    epicId = k.epicId; name = k.name;
  }
  const d = await profilDaten(epicId, name, discordId);
  if (!d) return { content: 'Too many lookups from you in the last minutes - please try again in a few minutes.' };
  if (!d.fn && !d.szene?.spieler && !d.pr) {
    return { content: d.fnFehler === 'kein Konto' ? 'This Epic account does not exist (any more).' : 'Stats are loading slower than usual - please try again in a minute.' };
  }
  return profilEinbettung(d);
}
