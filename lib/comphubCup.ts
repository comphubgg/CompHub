import { aendereJson, liesJson } from '@/lib/ablage';
import { nachId, type Konto } from '@/lib/konten';
import { sendeMail, versandDa } from '@/lib/mail';
import {
  pruefeAnmeldung, auszaehlen, teamsBilden, gruppenBilden, ersteAuswahl, stellung, drinText, nichtDrinText, startText,
  MODI, CUP_NAME, CUP_ZIEL, CUP_X, SEITE,
} from '@/lib/cupAnmeldung.mjs';
import { handSetzen, teamVon, auftraegeBauen, vorfreundeMeldungen } from '@/lib/cupLobby.mjs';
import { spielerSicht, OFFEN, vorfreundText } from '@/lib/lobbyAuftraege.mjs';
import {
  lobbyStatus, lobbyAuftraege, lobbySchicken, lobbyAbbrechen, lobbyVorfreunde, lobbyVorfreundeMelden, type LobbyAuftrag, type LobbyVorfreund,
} from '@/lib/lobbyDienst';

/*
 * COMPHUB CUP #1 auf der Seite (/cup) - Ablage und Ablaeufe. Logik und Texte: lib/cupAnmeldung.mjs.
 *
 * Alles liegt in comphub-cup.json ueber lib/ablage (privates Daten-Repo comphub-daten): Anmeldungen mit Epic-Konto und Stimme,
 * Auswahl, wer benachrichtigt ist, die Discord-Aushaenge. Oeffentlich geht davon nur hinaus, was die Seite zeigt: Zaehler und
 * die eigene Anmeldung; die Liste sieht nur der Admin.
 */

export type Modus = keyof typeof MODI;
export const MODUS_LISTE = Object.keys(MODI) as Modus[];

export interface CupEintrag {
  id: string; name: string; epic: string; epicId: string; mitspieler?: string[]; stimme?: Modus; zeit: number; geaendert?: number;
}
export interface CupStand {
  /** offen: Anmeldung und Abstimmung laufen. geschlossen: "500 reached" - Modus fest, Auswahl steht. */
  phase: 'offen' | 'geschlossen';
  modus?: Modus;
  geschlossen?: number;
  /** Cup-Tag: Drop Map, Statistik, Leaderboard und Streams freigeschaltet (bis dahin gesperrt). */
  cupTag?: boolean;
  /** Link zur Drop Map des Cups (vom Admin eingetragen, sobald sie steht). */
  karte?: string;
  anmeldungen: Record<string, CupEintrag>;
  /** Die Schluessel der ausgewaehlten Teams (sortierte Konto-Ids mit "+"). */
  auswahl: string[];
  /** Wer welche Nachricht schon hat - je Konto: wie und mit welchem Stand. */
  benachrichtigt: Record<string, { art: 'dm' | 'chat' | 'mail'; stellung: 'drin' | 'warteliste'; zeit: number }>;
  /** Die Aushaenge in den Discord-Kanaelen (Name -> Kanal und Nachricht), damit ein zweiter Druck bearbeitet statt doppelt postet. */
  discord?: Record<string, { kanal: string; nachricht: string }>;
  /** Cup-Tag: gehobene Haende (Konto -> wann, woher) - lib/cupLobby.mjs. */
  haende?: Record<string, { zeit: number; quelle: 'seite' | 'discord' }>;
  /** Lobby-Bots: der Custom-Schluessel (NUR hier und beim Lobby-Dienst, nie in einer Antwort an Spieler) und je Team die Id des letzten Auftrags. */
  lobby?: { schluessel?: string; runde?: number; auftraege: Record<string, string> };
}

const DATEI = 'comphub-cup.json';
const LEER: CupStand = { phase: 'offen', anmeldungen: {}, auswahl: [], benachrichtigt: {} };

function vollstaendig(s: Partial<CupStand> | null): CupStand {
  return { ...LEER, ...(s ?? {}), anmeldungen: s?.anmeldungen ?? {}, auswahl: s?.auswahl ?? [], benachrichtigt: s?.benachrichtigt ?? {} };
}

export async function liesCup(): Promise<CupStand> {
  return vollstaendig(await liesJson<Partial<CupStand>>(DATEI, LEER));
}

/** Aendern gegen den frischen Stand (lib/ablage aendereJson) - zwei Anmeldungen zugleich ueberschreiben sich nicht. */
export async function aendereCup(f: (s: CupStand) => void): Promise<CupStand> {
  return vollstaendig(await aendereJson<Partial<CupStand>>(DATEI, LEER, (roh) => {
    const s = vollstaendig(roh);
    f(s);
    return s;
  }, 1));
}

/* ------------------------------------------------------------ Follower von @CompHub_gg */

let follower: { zahl: number | null; zeit: number } = { zahl: null, zeit: 0 };

/**
 * Follower von @CompHub_gg - ueber FixTweet wie lib/xHandles.mjs und app/api/orgs/logo (frei, ohne Schluessel), zehn Minuten gemerkt.
 * null, wenn es nicht antwortet: dann zeigt die Seite schlicht keine Zahl. Keine bezahlte X-Schnittstelle.
 */
export async function cupFollower(): Promise<number | null> {
  if (Date.now() - follower.zeit < 10 * 60_000) return follower.zahl;
  let zahl: number | null = null;
  try {
    const r = await fetch(`https://api.fxtwitter.com/${CUP_X}`, { headers: { 'User-Agent': 'CompHub/1.0' }, cache: 'no-store', signal: AbortSignal.timeout(4000) });
    if (r.ok) {
      const n = Number(((await r.json()) as { user?: { followers?: number } })?.user?.followers);
      if (Number.isFinite(n) && n > 0) zahl = n;
    }
  } catch { /* ohne Zahl */ }
  // Ein Fehlschlag wird nur eine Minute gemerkt, ein Treffer zehn.
  follower = { zahl: zahl ?? follower.zahl, zeit: zahl === null ? Date.now() - 9 * 60_000 : Date.now() };
  return follower.zahl;
}

/* ------------------------------------------------------------ Was die Seite bekommt */

const twitchVon = (k: Konto | null) => k?.dienste?.twitch ? (k.dienstNamen?.twitch ?? null) : null;

/** Die Auskunft fuer /cup: oeffentliche Zaehler, die eigene Anmeldung und - nur fuer den Admin - die ganze Liste. */
export async function cupAuskunft(konto: Konto | null, admin: boolean) {
  const s = await liesCup();
  const stimmen = auszaehlen(s.anmeldungen);
  const liste = Object.values(s.anmeldungen).sort((a, b) => a.zeit - b.zeit);
  const eigen = konto ? s.anmeldungen[konto.id] : undefined;
  const gruppe = eigen ? gruppenBilden(s.anmeldungen).find((g) => g.spieler.some((x: CupEintrag) => x.id === eigen.id)) : undefined;
  // Lobby-Auftraege (Lobby-Dienst): fuer den Admin alle, fuer den Spieler den seines Teams.
  const meinTeam = konto && s.modus ? teamVon(s, konto.id) : null;
  const auftragsIds = admin ? Object.values(s.lobby?.auftraege ?? {}) : (meinTeam && s.lobby?.auftraege?.[meinTeam.schluessel] ? [s.lobby.auftraege[meinTeam.schluessel]] : []);
  // Vorab-Freundschaften (jeder ausgewaehlte Spieler hat "seinen" Bot): der Admin sieht alle, der Spieler seine.
  const meldungen = vorfreundeMeldungen(s) as Array<{ epicId: string; name: string; gruppe: string; quelle: string }>;
  const eigeneEpic = String(konto?.epicId ?? '').replace(/-/g, '').toLowerCase();
  const vorIds = admin ? meldungen.map((m) => m.epicId) : meldungen.some((m) => m.epicId === eigeneEpic) ? [eigeneEpic] : [];
  const [auftraege, dienst, vor] = await Promise.all([
    auftragsIds.length ? lobbyAuftraege(auftragsIds) : Promise.resolve({} as Record<string, LobbyAuftrag>),
    admin ? lobbyStatus() : Promise.resolve(null),
    vorIds.length ? lobbyVorfreunde(vorIds) : Promise.resolve({} as Record<string, LobbyVorfreund>),
  ]);
  // Wer noch fehlt (Dienst war beim Auswaehlen nicht erreichbar, Team spaeter hinzugenommen), wird hier nachgemeldet - ohne zu warten.
  if (admin && vor) {
    const fehlt = meldungen.filter((m) => !vor[m.epicId]);
    if (fehlt.length) void lobbyVorfreundeMelden(fehlt);
  }
  const meinVor = vor && eigeneEpic ? (vor[eigeneEpic] ?? null) : null;
  const meinAuftrag = meinTeam ? auftraege[s.lobby?.auftraege?.[meinTeam.schluessel] ?? ''] : undefined;
  const streams = s.cupTag
    ? (await Promise.all(liste.map(async (a) => ({ epic: a.epic, twitch: twitchVon(await nachId(a.id)) }))))
      .filter((x): x is { epic: string; twitch: string } => Boolean(x.twitch))
    : [];

  return {
    phase: s.phase,
    modus: s.modus ?? null,
    cupTag: Boolean(s.cupTag),
    karte: s.cupTag ? (s.karte ?? null) : null,
    ziel: CUP_ZIEL,
    follower: await cupFollower(),
    stimmen: { zahl: stimmen.zahl, gesamt: stimmen.gesamt },
    angemeldet: liste.length,
    streams,
    ich: konto ? {
      name: konto.name,
      epicVerifiziert: Boolean(konto.epicVerifiziert && konto.epicId),
      epicName: konto.epicName ?? null,
      discord: Boolean(konto.dienste?.discord),
      twitch: twitchVon(konto),
      anmeldung: eigen ? {
        mitspieler: eigen.mitspieler ?? [],
        stimme: eigen.stimme ?? null,
        zeit: eigen.zeit,
        platz: liste.findIndex((a) => a.id === eigen.id) + 1,
        gruppe: ((gruppe?.spieler ?? []) as CupEintrag[]).filter((x) => x.id !== eigen.id).map((x) => x.epic),
        fehlen: gruppe?.fehlen ?? [],
      } : null,
      stellung: stellung(s, konto.id),
      hand: Boolean(s.haende?.[konto.id]),
      lobby: meinAuftrag && konto.epicId ? spielerSicht(meinAuftrag, konto.epicId) : null,
      vorfreund: vor && meldungen.some((m) => m.epicId === eigeneEpic)
        ? { botName: meinVor?.botName ?? null, zustand: meinVor?.zustand ?? null, text: vorfreundText(meinVor) as string }
        : null,
    } : null,
    admin: admin ? {
      anmeldungen: await Promise.all(liste.map(async (a) => {
        const k = await nachId(a.id);
        return {
          ...a, discord: Boolean(k?.dienste?.discord), twitch: twitchVon(k), mail: Boolean(k?.email),
          benachrichtigt: s.benachrichtigt[a.id] ?? null,
        };
      })),
      auswahl: s.auswahl,
      karte: s.karte ?? '',
      discord: Object.keys(s.discord ?? {}),
      mailDa: versandDa(),
      lobby: {
        dienst,
        schluesselGesetzt: Boolean(s.lobby?.schluessel),
        haende: s.haende ?? {},
        auftraege: Object.fromEntries(Object.entries(s.lobby?.auftraege ?? {}).map(([team, id]) => [team, auftraege[id] ?? null])),
        vorfreunde: vor ?? {},
      },
    } : null,
  };
}

/* ------------------------------------------------------------ Spieler: anmelden, abstimmen, zurueckziehen */

function kontoFuerCup(k: Konto) {
  return { id: k.id, name: k.name, epic: k.epicName ?? '', epicId: k.epicId ?? '', epicVerifiziert: Boolean(k.epicVerifiziert) };
}

export async function cupAnmelden(k: Konto, felder: { mitspieler?: unknown; bedingungen?: unknown }): Promise<{ ok: boolean; fehler?: string; neu?: boolean }> {
  let ergebnis: { ok: boolean; fehler?: string; neu?: boolean } = { ok: false };
  await aendereCup((s) => {
    const alt = s.anmeldungen[k.id];
    // Nach der Auswahl darf man sich noch anmelden (Warteliste), aber keine Teams mehr umbauen.
    if (alt && s.phase === 'geschlossen') { ergebnis = { ok: false, fehler: 'The selection is done - teammates can no longer be changed here. Write in #cup-support on Discord.' }; return; }
    const r = pruefeAnmeldung({ mitspieler: felder.mitspieler, bedingungen: felder.bedingungen === true }, kontoFuerCup(k), s.anmeldungen);
    if (!r.ok) { ergebnis = { ok: false, fehler: r.fehler }; return; }
    s.anmeldungen[k.id] = r.eintrag as CupEintrag;
    ergebnis = { ok: true, neu: r.neu };
  });
  return ergebnis;
}

export async function cupAbstimmen(k: Konto, modus: string): Promise<{ ok: boolean; fehler?: string }> {
  if (!MODUS_LISTE.includes(modus as Modus)) return { ok: false, fehler: 'Pick Solos, Duos, Trios or Squads.' };
  let ergebnis: { ok: boolean; fehler?: string } = { ok: false };
  await aendereCup((s) => {
    if (s.phase !== 'offen') { ergebnis = { ok: false, fehler: 'The vote is closed.' }; return; }
    const a = s.anmeldungen[k.id];
    if (!a) { ergebnis = { ok: false, fehler: 'Register first - then you can vote.' }; return; }
    a.stimme = modus as Modus;
    ergebnis = { ok: true };
  });
  return ergebnis;
}

/** Hand heben / senken (Cup-Tag, nur ausgewaehlte Spieler) - von /cup und vom Discord-Knopf "Raise hand". */
export async function cupHand(kontoId: string, { runter = false, quelle = 'seite' as 'seite' | 'discord' } = {}): Promise<{ ok: boolean; fehler?: string }> {
  let ergebnis: { ok: boolean; fehler?: string } = { ok: false };
  await aendereCup((s) => { ergebnis = handSetzen(s, kontoId, { runter, quelle }); });
  return ergebnis;
}

export async function cupZurueckziehen(k: Konto): Promise<{ ok: boolean }> {
  await aendereCup((s) => { delete s.anmeldungen[k.id]; });
  return { ok: true };
}

/* ------------------------------------------------------------ Admin */

/** "500 reached": Abstimmung zu, Modus fest (der mit den meisten Stimmen oder der gewaehlte), Auswahl nach Anmelde-Reihenfolge. */
export async function cupSchliessen(gewaehlt?: string): Promise<{ ok: boolean; text: string; modus?: Modus }> {
  let ergebnis: { ok: boolean; text: string; modus?: Modus } = { ok: false, text: '' };
  await aendereCup((s) => {
    if (s.phase === 'geschlossen') { ergebnis = { ok: false, text: 'The vote is already closed.' }; return; }
    const z = auszaehlen(s.anmeldungen);
    const modus = (MODUS_LISTE.includes(gewaehlt as Modus) ? gewaehlt : z.sieger) as Modus | null;
    if (!modus) { ergebnis = { ok: false, text: z.vorn.length ? `Tie between ${z.vorn.map((m) => MODI[m as Modus].name).join(' and ')} - pick the mode.` : 'No votes yet - pick the mode.' }; return; }
    s.phase = 'geschlossen';
    s.modus = modus;
    s.geschlossen = Date.now();
    s.auswahl = ersteAuswahl(teamsBilden(s.anmeldungen, modus), modus);
    s.benachrichtigt = {};
    ergebnis = { ok: true, text: `Vote closed: ${MODI[modus].name}. ${s.auswahl.length} ${modus === 'solo' ? 'players' : 'teams'} selected by sign-up order.`, modus };
  });
  if (ergebnis.ok && ergebnis.modus) {
    await vorfreundeMeldenCup();
    // Die Meldung in #cup-announcements - geht das nicht (Token), bleibt die Auswahl trotzdem stehen.
    const { cupAnkuendigen } = await import('@/lib/discord');
    const s = await liesCup();
    const d = await cupAnkuendigen(startText(ergebnis.modus, auszaehlen(s.anmeldungen).zahl)).catch((e) => ({ ok: false, text: (e as Error).message }));
    ergebnis.text += ` Discord: ${d.text}`;
  }
  return ergebnis;
}

/** Abstimmung wieder auf (falls zu frueh gedrueckt) - Auswahl und Benachrichtigungen verfallen. */
export async function cupWiederOeffnen(): Promise<{ ok: boolean; text: string }> {
  await aendereCup((s) => { s.phase = 'offen'; delete s.modus; delete s.geschlossen; s.auswahl = []; s.benachrichtigt = {}; });
  return { ok: true, text: 'Vote is open again. Selection cleared.' };
}

/** Ein Team hinein- oder herausnehmen (der Admin passt die Auswahl an). */
export async function cupAuswahlSetzen(schluessel: string, drin: boolean): Promise<{ ok: boolean; text: string }> {
  let text = '';
  await aendereCup((s) => {
    if (!s.modus) { text = 'Close the vote first.'; return; }
    const da = teamsBilden(s.anmeldungen, s.modus).some((t) => t.schluessel === schluessel);
    if (!da) { text = 'That team no longer exists (someone changed or withdrew) - reload.'; return; }
    s.auswahl = s.auswahl.filter((x) => x !== schluessel);
    if (drin) s.auswahl.push(schluessel);
    text = drin ? 'Team added.' : 'Team removed.';
  });
  if (drin && text === 'Team added.') await vorfreundeMeldenCup();
  return { ok: !/first|no longer/.test(text), text };
}

/** Alle ausgewaehlten Spieler beim Lobby-Dienst fuer die Vorab-Freundschaft melden (bekannte behalten ihren Bot). Scheitert es, meldet die Admin-Tafel nach. */
async function vorfreundeMeldenCup(): Promise<void> {
  const m = vorfreundeMeldungen(await liesCup()) as Array<{ epicId: string; name: string; gruppe: string; quelle: string }>;
  await lobbyVorfreundeMelden(m).catch(() => false);
}

/**
 * "Dispatch": je Team ein Auftrag an den Lobby-Dienst (lib/cupLobby.mjs auftraegeBauen). nur: 'haende' | 'alle' | [Team-Schluessel].
 * Ein neuer Schluessel wird gemerkt (fuer das naechste Spiel neu eintragen); ohne Schluessel gilt der gemerkte. Teams mit laufendem Auftrag
 * werden uebersprungen; die Haende der verschickten Teams gehen herunter (ihr Stand steht dann beim Auftrag).
 */
export async function cupLobbyDispatch(e: { schluessel?: string; nur?: unknown }): Promise<{ ok: boolean; text: string }> {
  const s = await liesCup();
  const schluessel = String(e.schluessel ?? '').trim() || s.lobby?.schluessel || '';
  const nur = e.nur === 'alle' ? 'alle' : Array.isArray(e.nur) ? e.nur.map(String) : 'haende';
  const ids = Object.entries(s.lobby?.auftraege ?? {});
  const stand = await lobbyAuftraege(ids.map(([, id]) => id));
  const laufend = ids.filter(([, id]) => stand[id] && OFFEN.has(stand[id].zustand)).map(([team]) => team);
  const b = auftraegeBauen(s, { nur, schluessel, runde: s.lobby?.runde ?? 1, laufend });
  if (!b.ok) return { ok: false, text: b.fehler ?? 'Not possible.' };
  if (!b.auftraege.length) return { ok: false, text: nur === 'haende' ? 'No raised hands (outside teams already being handled).' : 'No selected team to send (all already running?).' };
  const r = await lobbySchicken(b.auftraege.map((x) => x.auftrag));
  if (r.text) return { ok: false, text: r.text };
  const teamVonId = new Map(b.auftraege.map((x) => [x.auftrag.id, x.team]));
  await aendereCup((x) => {
    x.lobby = { ...(x.lobby ?? { auftraege: {} }), schluessel, auftraege: { ...(x.lobby?.auftraege ?? {}) } };
    for (const id of r.angenommen) {
      const team = teamVonId.get(id);
      if (!team) continue;
      x.lobby.auftraege[team] = id;
      for (const kid of team.split('+')) if (x.haende) delete x.haende[kid];
    }
  });
  const fehler = Object.entries(r.fehler);
  return {
    ok: r.angenommen.length > 0,
    text: [
      `Sent ${r.angenommen.length} team${r.angenommen.length === 1 ? '' : 's'} to the lobby bots.`,
      fehler.length ? `Not sent: ${fehler.map(([id, f]) => `${id} (${f})`).join(', ')}.` : '',
      b.ohneEpic.length ? `Without verified Epic id (skipped): ${b.ohneEpic.join(', ')}.` : '',
    ].filter(Boolean).join(' '),
  };
}

/** Einen laufenden Auftrag abbrechen (Team-Schluessel) - der Bot verlaesst die Party. */
export async function cupLobbyAbbrechen(team: string): Promise<{ ok: boolean; text: string }> {
  const s = await liesCup();
  const id = s.lobby?.auftraege?.[team];
  if (!id) return { ok: false, text: 'No lobby request for this team.' };
  return (await lobbyAbbrechen([id])) ? { ok: true, text: 'Cancelled.' } : { ok: false, text: 'The lobby service is not reachable.' };
}

/** Hand eines Spielers senken (Admin). */
export async function cupHandRunter(id: string): Promise<{ ok: boolean; text: string }> {
  await aendereCup((s) => { if (s.haende) delete s.haende[id]; });
  return { ok: true, text: 'Hand lowered.' };
}

export async function cupEntfernen(id: string): Promise<{ ok: boolean; text: string }> {
  await aendereCup((s) => { delete s.anmeldungen[id]; });
  return { ok: true, text: 'Registration removed.' };
}

export async function cupEinstellen(e: { cupTag?: boolean; karte?: string }): Promise<{ ok: boolean; text: string }> {
  const karte = e.karte === undefined ? undefined : String(e.karte).trim();
  if (karte && !/^https:\/\/(www\.)?thecomphub\.com\//.test(karte)) return { ok: false, text: 'The drop map link must be a thecomphub.com link.' };
  await aendereCup((s) => {
    if (e.cupTag !== undefined) s.cupTag = e.cupTag;
    if (karte !== undefined) { if (karte) s.karte = karte; else delete s.karte; }
  });
  return { ok: true, text: 'Saved.' };
}

/**
 * Alle Angemeldeten benachrichtigen: drin oder Warteliste. Discord-DM, wenn Discord am Konto haengt (sonst sein Chat unter "Chats"),
 * sonst E-Mail; die Stellung steht ohnehin auf /cup. Niemand bekommt dieselbe Nachricht zweimal - aendert sich seine Stellung
 * (Admin nimmt ein Team hinzu), bekommt er die neue.
 */
export async function cupBenachrichtigen(): Promise<{ ok: boolean; text: string }> {
  const s = await liesCup();
  if (s.phase !== 'geschlossen' || !s.modus) return { ok: false, text: 'Close the vote first ("500 reached").' };
  const modus = s.modus;
  const teams = teamsBilden(s.anmeldungen, modus);
  const zahl = { dm: 0, chat: 0, mail: 0, seite: 0, schon: 0 };
  let token = false;
  const { cupNachricht } = await import('@/lib/discord');
  for (const t of teams) {
    const drin = s.auswahl.includes(t.schluessel);
    for (const sp of t.spieler) {
      const stell = drin ? 'drin' : 'warteliste';
      if (s.benachrichtigt[sp.id]?.stellung === stell) { zahl.schon += 1; continue; }
      const text = drin ? drinText(t, sp.id, modus) : nichtDrinText(modus);
      const k = await nachId(sp.id);
      let art: 'dm' | 'chat' | 'mail' | 'seite' = 'seite';
      if (k?.dienste?.discord && !token) {
        const r = await cupNachricht(k.dienste.discord, text);
        if (r === 'token') token = true;
        else if (r) art = r;
        await new Promise((w) => setTimeout(w, 400));
      }
      if (art === 'seite' && k?.email && versandDa()) {
        const ok = await sendeMail({
          an: k.email,
          betreff: drin ? `You're in - ${CUP_NAME}` : `${CUP_NAME}: waiting list`,
          text: text.replace(/\*\*/g, ''),
          knopf: { titel: 'Open the cup page', ziel: SEITE },
        }).catch(() => false);
        if (ok) art = 'mail';
      }
      zahl[art] += 1;
      // Nur auf der Seite: nicht abhaken - der naechste Druck (etwa mit neuem Bot-Token) versucht es wieder.
      if (art !== 'seite') await aendereCup((x) => { x.benachrichtigt[sp.id] = { art, stellung: stell, zeit: Date.now() }; });
    }
  }
  return {
    ok: !token,
    text: [
      `Notified: ${zahl.dm} by Discord DM, ${zahl.chat} in their Discord chat (DMs closed), ${zahl.mail} by email, ${zahl.seite} only on the cup page.`,
      zahl.schon ? `${zahl.schon} already had their message.` : '',
      token ? 'Discord rejected the bot token (401) - the others got email where possible. Set the new token and press again: everyone not reached yet gets their DM then.' : '',
    ].filter(Boolean).join(' '),
  };
}

/** Die Aushaenge in die Kanaele der Kategorie COMPHUB CUP (lib/discord cupKanaelePosten). */
export async function cupKanaeleAushaengen(): Promise<{ ok: boolean; text: string }> {
  const { cupKanaelePosten } = await import('@/lib/discord');
  const s = await liesCup();
  const r = await cupKanaelePosten(s.discord ?? {});
  if (JSON.stringify(r.gemerkt) !== JSON.stringify(s.discord ?? {})) await aendereCup((x) => { x.discord = r.gemerkt; });
  return { ok: r.ok, text: r.zeilen.join('\n') };
}
