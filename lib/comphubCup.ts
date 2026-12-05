import { aendereJson, liesJson } from '@/lib/ablage';
import { flaechenPruefen, rechteckig, type DropFlaeche, type DropKartenDaten } from '@/lib/dropFlaechen';
import { standardFlaechen } from '@/lib/dropStandard';
import { kartenWahl } from '@/lib/creator';
import { nachId, type Konto } from '@/lib/konten';
import { sendeMail, versandDa } from '@/lib/mail';
import {
  pruefeAnmeldung, auszaehlen, alleStimmen, teamsBilden, gruppenBilden, ersteAuswahl, stellung, drinText, nichtDrinText, startText,
  MODI, CUP_NAME, CUP_ZIEL, CUP_X, SEITE,
} from '@/lib/cupAnmeldung.mjs';
import { handSetzen, teamVon, auftraegeBauen, vorfreundeMeldungen, freundHinweiseFaellig, lobbyNachrichtenFaellig, cupEnde } from '@/lib/cupLobby.mjs';
import { spielerSicht, OFFEN, vorfreundText, freundHinweisText, beitrittSchritte, fristenPruefen, MODI as LOBBY_MODI } from '@/lib/lobbyAuftraege.mjs';
import { auswahlNachricht, schluesselNachricht, problemNachricht, ergebnisNachricht, endeNachricht, freundNachricht, regelnPruefen } from '@/lib/lobbyNachrichten.mjs';
import { sperrlisteLesen, sperrlisteSetzen, sperrlisteEntfernen } from '@/lib/sperrlisten';
import { istGesperrt, gesperrteVon, sperrIds, SPERR_ABSAGE } from '@/lib/sperrliste.mjs';
import { epicNamenSuche } from '@/lib/konten';
import {
  lobbyStatus, lobbyAuftraege, lobbySchicken, lobbyAbbrechen, lobbyVorfreunde, lobbyVorfreundeMelden, lobbyVorfreundErneut, lobbyVorfreundeEntfernen, type LobbyAuftrag, type LobbyAuftragNeu, type LobbyVorfreund,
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
  /**
   * Die eigene Drop Map des Cups (app/components/drop/DropKarte, Betreiber 30.11.2026): Formen (fehlt: der Standard der Insel, lib/dropStandard;
   * beim ersten Setzen festgehalten), Schloss, je ausgewaehltem Team (Schluessel wie auswahl) die Form.
   */
  drop?: { formen?: DropFlaeche[]; gesperrt?: boolean; teams?: Record<string, { form: string; zeit: number; vonHost?: boolean }> };
  anmeldungen: Record<string, CupEintrag>;
  /** Modus-Stimmen je Konto-Id (seit 30.11.2026 darf jedes angemeldete CompHub-Konto waehlen, auch ohne Cup-Anmeldung). Oeffentlich nur gezaehlt. */
  stimmen?: Record<string, { modus: Modus; zeit: number }>;
  /** Die Schluessel der ausgewaehlten Teams (sortierte Konto-Ids mit "+"). */
  auswahl: string[];
  /** Wer welche Nachricht schon hat - je Konto: wie und mit welchem Stand. */
  benachrichtigt: Record<string, { art: 'dm' | 'chat' | 'mail'; stellung: 'drin' | 'warteliste'; zeit: number }>;
  /** Die Aushaenge in den Discord-Kanaelen (Name -> Kanal und Nachricht), damit ein zweiter Druck bearbeitet statt doppelt postet. */
  discord?: Record<string, { kanal: string; nachricht: string }>;
  /** Frueher #epic-verification: Spitzname = Epic-Name. Seit 30.11.2026 in lib/discordVerbinden (Kategorie CONNECT ACCOUNT) - hier nur noch fuer die Uebernahme gelesen. */
  verifizierung?: { spitzname?: boolean };
  /** Cup-Tag: gehobene Haende (Konto -> wann, woher) - lib/cupLobby.mjs. */
  haende?: Record<string, { zeit: number; quelle: 'seite' | 'discord' }>;
  /**
   * Lobby-Bots: der Custom-Schluessel (NUR hier und beim Lobby-Dienst, nie in einer Antwort an Spieler), je Team die Id des letzten Auftrags,
   * der Weg ('beitritt' Standard | 'eigen'), Fristen je Schritt (s), die Regeln des Veranstalters (in der "Key is set"-DM), ob die Befoerderung
   * noetig ist (Stand heute ja - erst abschalten, wenn --probe-zwei/--probe-spieler "ohne Befoerderung: MOEGLICH" zeigt), und wer welche
   * Nachricht schon hat (gesendet: je Auftrag und Endzustand; freundHinweise: je Konto und Grund; ergebnis/ende: je Konto).
   */
  lobby?: {
    schluessel?: string; runde?: number; auftraege: Record<string, string>;
    modus?: 'beitritt' | 'eigen'; fristen?: { freund?: number; beitritt?: number; leiter?: number }; regeln?: string; ohneBefoerdern?: boolean;
    gesendet?: Record<string, Record<string, number>>;
    freundHinweise?: Record<string, Record<string, { art: string; zeit: number }>>;
    ergebnis?: Record<string, { art: string; zeit: number }>;
    ende?: Record<string, { art: string; zeit: number }>;
  };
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
  const stimmen = auszaehlen(alleStimmen(s.anmeldungen, s.stimmen));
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
  // Wer noch fehlt (Dienst war beim Auswaehlen nicht erreichbar, Team spaeter hinzugenommen), wird hier nachgemeldet - ohne zu warten. Nach "Event
  // finished" nicht mehr: dann loesen die Bots die Freundschaften (lib/lobbyFreunde.mjs) und duerfen sie nicht neu anfragen.
  if (admin && vor && cupEnde(s) === null) {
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
    // Die Drop Map am Cup-Tag fuer alle, vorher nur fuer den Admin (zum Einrichten).
    drop: s.cupTag || admin ? await cupDrop(s, konto) : null,
    ziel: CUP_ZIEL,
    follower: await cupFollower(),
    stimmen: { zahl: stimmen.zahl, gesamt: stimmen.gesamt, sieger: stimmen.sieger, vorn: stimmen.vorn },
    angemeldet: liste.length,
    streams,
    /** Wie der Lobby-Bot ins Team kommt (fuer die Anleitung auf /cup): Weg und ob der Partyleiter ihn befoerdern muss. */
    lobbyWeg: { modus: s.lobby?.modus ?? 'beitritt', befoerdern: mitBefoerdern(s) },
    ich: konto ? {
      name: konto.name,
      epicVerifiziert: Boolean(konto.epicVerifiziert && konto.epicId),
      epicName: konto.epicName ?? null,
      discord: Boolean(konto.dienste?.discord),
      twitch: twitchVon(konto),
      /** Die eigene Modus-Stimme - auch ohne Cup-Anmeldung. */
      stimme: (s.stimmen?.[konto.id]?.modus ?? eigen?.stimme ?? null) as Modus | null,
      anmeldung: eigen ? {
        mitspieler: eigen.mitspieler ?? [],
        stimme: s.stimmen?.[konto.id]?.modus ?? eigen.stimme ?? null,
        zeit: eigen.zeit,
        platz: liste.findIndex((a) => a.id === eigen.id) + 1,
        gruppe: ((gruppe?.spieler ?? []) as CupEintrag[]).filter((x) => x.id !== eigen.id).map((x) => x.epic),
        fehlen: gruppe?.fehlen ?? [],
      } : null,
      stellung: stellung(s, konto.id),
      hand: Boolean(s.haende?.[konto.id]),
      lobby: meinAuftrag && konto.epicId ? spielerSicht(meinAuftrag, konto.epicId) : null,
      vorfreund: vor && meldungen.some((m) => m.epicId === eigeneEpic)
        ? { botName: meinVor?.botName ?? null, zustand: meinVor?.zustand ?? null, grund: meinVor?.grund ?? null, text: vorfreundText(meinVor) as string }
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
        auftraege: Object.fromEntries(Object.entries(s.lobby?.auftraege ?? {}).map(([team, id]) => [team, auftraege[id] ? { ...auftraege[id], schritteBeitritt: beitrittSchritte(auftraege[id]) } : null])),
        vorfreunde: vor ?? {},
        modus: s.lobby?.modus ?? 'beitritt',
        fristen: { freund: 30, beitritt: 30, leiter: 30, ...(s.lobby?.fristen ?? {}) },
        regeln: s.lobby?.regeln ?? '',
        ohneBefoerdern: Boolean(s.lobby?.ohneBefoerdern),
        freundHinweise: s.lobby?.freundHinweise ?? {},
        sperrliste: await sperrlisteLesen('comphub'),
        ergebnisGesendet: Object.keys(s.lobby?.ergebnis ?? {}).length,
        endeGesendet: Object.keys(s.lobby?.ende ?? {}).length,
      },
    } : null,
  };
}

/* ------------------------------------------------------------ Spieler: anmelden, abstimmen, zurueckziehen */

function kontoFuerCup(k: Konto) {
  return { id: k.id, name: k.name, epic: k.epicName ?? '', epicId: k.epicId ?? '', epicVerifiziert: Boolean(k.epicVerifiziert) };
}

export async function cupAnmelden(k: Konto, felder: { mitspieler?: unknown; bedingungen?: unknown }): Promise<{ ok: boolean; fehler?: string; neu?: boolean }> {
  // Sperrliste des CompHub Cups: neutrale Absage.
  if (istGesperrt(await sperrlisteLesen('comphub'), k.epicId)) return { ok: false, fehler: SPERR_ABSAGE };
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
    // Jedes CompHub-Konto hat eine Stimme (Betreiber, 30.11.2026) - Anmeldung und Epic-Bestaetigung braucht nur, wer spielen will.
    s.stimmen = s.stimmen ?? {};
    s.stimmen[k.id] = { modus: modus as Modus, zeit: Date.now() };
    // Angemeldete: auch auf der Anmeldung (die Admin-Liste zeigt sie dort).
    const a = s.anmeldungen[k.id];
    if (a) a.stimme = modus as Modus;
    ergebnis = { ok: true };
  });
  return ergebnis;
}

/** Hand heben / senken (Cup-Tag, nur ausgewaehlte Spieler) - von /cup und vom Discord-Knopf "Raise hand". */
export async function cupHand(kontoId: string, { runter = false, quelle = 'seite' as 'seite' | 'discord' } = {}): Promise<{ ok: boolean; fehler?: string }> {
  if (!runter) {
    const k = await nachId(kontoId);
    if (k && istGesperrt(await sperrlisteLesen('comphub'), k.epicId)) return { ok: false, fehler: SPERR_ABSAGE };
  }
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
  const sperre = await sperrlisteLesen('comphub');
  await aendereCup((s) => {
    if (s.phase === 'geschlossen') { ergebnis = { ok: false, text: 'The vote is already closed.' }; return; }
    const z = auszaehlen(alleStimmen(s.anmeldungen, s.stimmen));
    const modus = (MODUS_LISTE.includes(gewaehlt as Modus) ? gewaehlt : z.sieger) as Modus | null;
    if (!modus) { ergebnis = { ok: false, text: z.vorn.length ? `Tie between ${z.vorn.map((m) => MODI[m as Modus].name).join(' and ')} - pick the mode.` : 'No votes yet - pick the mode.' }; return; }
    s.phase = 'geschlossen';
    s.modus = modus;
    s.geschlossen = Date.now();
    // Teams mit einem gesperrten Spieler kommen nicht in die Auswahl.
    s.auswahl = ersteAuswahl(teamsBilden(s.anmeldungen, modus).filter((t) => !gesperrteVon(sperre, t.spieler.map((x: CupEintrag) => x.epicId)).length), modus);
    s.benachrichtigt = {};
    ergebnis = { ok: true, text: `Vote closed: ${MODI[modus].name}. ${s.auswahl.length} ${modus === 'solo' ? 'players' : 'teams'} selected by sign-up order.`, modus };
  });
  if (ergebnis.ok && ergebnis.modus) {
    await vorfreundeMeldenCup();
    // Die Meldung in #cup-announcements - geht das nicht (Token), bleibt die Auswahl trotzdem stehen.
    const { cupAnkuendigen } = await import('@/lib/discord');
    const s = await liesCup();
    const d = await cupAnkuendigen(startText(ergebnis.modus, auszaehlen(alleStimmen(s.anmeldungen, s.stimmen)).zahl)).catch((e) => ({ ok: false, text: (e as Error).message }));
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
  const sperre = drin ? await sperrlisteLesen('comphub') : {};
  await aendereCup((s) => {
    if (!s.modus) { text = 'Close the vote first.'; return; }
    const team = teamsBilden(s.anmeldungen, s.modus).find((t) => t.schluessel === schluessel);
    if (!team) { text = 'That team no longer exists (someone changed or withdrew) - reload.'; return; }
    if (drin && gesperrteVon(sperre, team.spieler.map((x: CupEintrag) => x.epicId)).length) { text = 'This team has a banned player - not selectable (unban first).'; return; }
    s.auswahl = s.auswahl.filter((x) => x !== schluessel);
    if (drin) s.auswahl.push(schluessel);
    text = drin ? 'Team added.' : 'Team removed.';
  });
  if (drin && text === 'Team added.') await vorfreundeMeldenCup();
  return { ok: !/first|no longer|banned/.test(text), text };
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
  const gesperrt = sperrIds(await sperrlisteLesen('comphub')) as string[];
  const b = auftraegeBauen(s, { nur, schluessel, runde: s.lobby?.runde ?? 1, laufend, modus: s.lobby?.modus ?? 'beitritt', fristen: s.lobby?.fristen ?? {}, gesperrt });
  if (!b.ok) return { ok: false, text: b.fehler ?? 'Not possible.' };
  if (!b.auftraege.length) return { ok: false, text: nur === 'haende' ? 'No raised hands (outside teams already being handled).' : 'No selected team to send (all already running?).' };
  const r = await lobbySchicken(b.auftraege.map((x) => x.auftrag) as LobbyAuftragNeu[]);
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
  // Die Schritte per DM an den Teamchef (nicht abwarten - die Tafel soll sofort antworten).
  const angenommen = new Set(r.angenommen);
  void lobbyAuswahlNachrichten(b.auftraege.filter((x) => angenommen.has(x.auftrag.id)) as Array<{ leiterKonto: string; auftrag: { leiter: string; modus: string; fristen: Record<string, number> } }>, s).catch(() => {});
  const fehler = Object.entries(r.fehler);
  return {
    ok: r.angenommen.length > 0,
    text: [
      `Sent ${r.angenommen.length} team${r.angenommen.length === 1 ? '' : 's'} to the lobby bots.`,
      fehler.length ? `Not sent: ${fehler.map(([id, f]) => `${id} (${f})`).join(', ')}.` : '',
      b.ohneEpic.length ? `Without verified Epic id (skipped): ${b.ohneEpic.join(', ')}.` : '',
      b.gesperrteTeams?.length ? `Banned player in team (skipped): ${b.gesperrteTeams.join(', ')}.` : '',
    ].filter(Boolean).join(' '),
  };
}

/* ------------------------------------------------------------ Nachrichten der Lobby-Bots (lib/lobbyNachrichten.mjs) */

type Inhalt = { embeds: unknown[]; components?: unknown[]; text: string };
/** Eine Nachricht an einen Spieler: Discord-DM -> sein Chat unter "Chats" -> E-Mail. -> 'dm' | 'chat' | 'mail' | 'seite' (nicht erreicht) | 'token'. */
async function lobbySenden(kontoId: string, inhalt: Inhalt, betreff: string): Promise<'dm' | 'chat' | 'mail' | 'seite' | 'token'> {
  const k = await nachId(kontoId);
  if (k?.dienste?.discord) {
    const { cupEmbedNachricht } = await import('@/lib/discord');
    const r = await cupEmbedNachricht(k.dienste.discord, inhalt).catch(() => null);
    if (r === 'dm' || r === 'chat') return r;
    if (r === 'token') return 'token';
  }
  if (k?.email && versandDa()) {
    const ok = await sendeMail({ an: k.email, betreff, text: inhalt.text, knopf: { titel: 'Open the cup page', ziel: SEITE } }).catch(() => false);
    if (ok) return 'mail';
  }
  return 'seite';
}

const mitBefoerdern = (s: CupStand) => (s.lobby?.modus ?? 'beitritt') === 'beitritt' && !s.lobby?.ohneBefoerdern;

/** Beim Dispatch: je Team die Schritte an den Teamchef (blau). Im Weg 'eigen' gibt es keine Beitrittsanfrage - dann die kurze Fassung. */
async function lobbyAuswahlNachrichten(liste: Array<{ leiterKonto: string; auftrag: { leiter: string; modus: string; fristen: Record<string, number> } }>, s: CupStand) {
  const vor = (await lobbyVorfreunde(liste.map((x) => x.auftrag.leiter))) ?? {};
  for (const x of liste) {
    const v = vor[x.auftrag.leiter];
    const bot = v?.botName ?? 'your CompHub bot';
    const inhalt = x.auftrag.modus === 'eigen'
      ? problemlosEigen(bot)
      : auswahlNachricht({ bot, fristen: { freund: 30, beitritt: 30, leiter: 30, ...(s.lobby?.fristen ?? {}) }, schonFreund: v?.zustand === 'ja', mitBefoerdern: mitBefoerdern(s), event: CUP_NAME, seite: SEITE });
    await lobbySenden(x.leiterKonto, inhalt as Inhalt, `${CUP_NAME}: you're up`);
    await new Promise((w) => setTimeout(w, 400));
  }
}
function problemlosEigen(bot: string): Inhalt {
  const n = auswahlNachricht({ bot, schonFreund: true, mitBefoerdern: false, event: CUP_NAME, seite: SEITE }) as Inhalt;
  const e = n.embeds[0] as { description: string };
  e.description = `Your team has been picked for **${CUP_NAME}**. Your CompHub lobby bot is \`${bot}\`.\n\n**1.** Accept the **party invite** from \`${bot}\` in Fortnite (the key is already set in its party).\n**2.** As soon as \`${bot}\` has **left the party**, ready up right away.`;
  return n;
}

/**
 * Laeuft im Dienst "web" alle 20 s (instrumentation-node.ts): Nachrichten zu fertigen Auftraegen (gruen: Schluessel steht + Regeln; rot: abgelehnt,
 * Frist abgelaufen, Fehler) - je Auftrag und Zustand einmal; alle 5 Minuten zusaetzlich die Freundschafts-Nachrichten (gesendet/blockiert/
 * fehlgeschlagen - je Spieler und Grund einmal). Ohne laufenden Cup tut es nichts.
 */
let letzteFreundRunde = 0;
export async function cupLobbyNachrichten({ erinnern = false } = {}): Promise<{ ok: boolean; text: string }> {
  const s = await liesCup();
  if (s.phase !== 'geschlossen' || !s.modus) return { ok: false, text: 'Close the vote first.' };
  const zahl = { lobby: 0, freund: 0, nicht: 0 };
  let token = false;
  // 1. Fertige Auftraege
  const ids = Object.entries(s.lobby?.auftraege ?? {});
  if (ids.length) {
    const stand = await lobbyAuftraege(ids.map(([, id]) => id));
    const jeTeam = Object.fromEntries(ids.map(([team, id]) => [team, stand[id] ?? null]));
    for (const f of lobbyNachrichtenFaellig(s, jeTeam) as Array<{ team: string; auftrag: LobbyAuftrag; zustand: string; leiterKonto: string; merke: string }>) {
      const bot = f.auftrag.botName ?? 'your CompHub bot';
      let inhalt: Inhalt;
      if (f.zustand === 'fertig') {
        const andere = f.auftrag.mitglieder.filter((m) => m.epicId !== (f.auftrag.gastgeber ?? f.auftrag.leiter));
        const vor = (await lobbyVorfreunde(andere.map((m) => m.epicId))) ?? {};
        inhalt = schluesselNachricht({ bot, regeln: s.lobby?.regeln ?? '', mitspielerOffen: andere.filter((m) => vor[m.epicId]?.zustand !== 'ja').map((m) => m.name || 'a teammate'), seite: SEITE }) as Inhalt;
      } else if (f.zustand === 'abgelehnt') inhalt = problemNachricht({ grund: 'abgelehnt', bot, fremde: (f.auftrag.fremde ?? []).map((x) => ({ name: x.name, warum: x.warum })), seite: SEITE }) as Inhalt;
      else inhalt = problemNachricht({ grund: f.zustand, bot, text: f.auftrag.grund ?? '', seite: SEITE }) as Inhalt;
      const art = await lobbySenden(f.leiterKonto, inhalt, `${CUP_NAME}: lobby`);
      if (art === 'token') { token = true; break; }
      await aendereCup((x) => {
        x.lobby = { ...(x.lobby ?? { auftraege: {} }) };
        x.lobby.gesendet = { ...(x.lobby.gesendet ?? {}), [f.merke]: { ...(x.lobby.gesendet?.[f.merke] ?? {}), [f.zustand]: Date.now() } };
      });
      zahl.lobby += 1;
    }
  }
  // 2. Freundschaft mit dem eigenen Bot (alle 5 Minuten, oder sofort mit erinnern)
  if (!token && (erinnern || Date.now() - letzteFreundRunde > 5 * 60_000)) {
    letzteFreundRunde = Date.now();
    const meldungen = vorfreundeMeldungen(s) as Array<{ epicId: string }>;
    const vor = meldungen.length ? await lobbyVorfreunde(meldungen.map((m) => m.epicId)) : {};
    if (vor) {
      // Gesammelt schreiben (je 10 Nachrichten ein Commit ins Daten-Archiv statt einer je Nachricht).
      let offen: Array<{ kontoId: string; grund: string; art: string }> = [];
      const merken = async () => {
        if (!offen.length) return;
        const l = offen; offen = [];
        await aendereCup((x) => {
          x.lobby = { ...(x.lobby ?? { auftraege: {} }) };
          const h = { ...(x.lobby.freundHinweise ?? {}) };
          for (const e of l) h[e.kontoId] = { ...(h[e.kontoId] ?? {}), [e.grund]: { art: e.art, zeit: Date.now() } };
          x.lobby.freundHinweise = h;
        });
      };
      for (const f of freundHinweiseFaellig(s, vor, { erinnern }) as Array<{ kontoId: string; grund: string; bot: string; zustand: string }>) {
        const inhalt = freundNachricht(freundHinweisText(f.bot, f.grund, { zustand: f.zustand, seite: SEITE }), f.grund, { seite: SEITE }) as Inhalt;
        const art = await lobbySenden(f.kontoId, inhalt, `${CUP_NAME}: your lobby bot ${f.bot}`);
        if (art === 'token') { token = true; break; }
        if (art === 'seite') { zahl.nicht += 1; continue; }
        offen.push({ kontoId: f.kontoId, grund: f.grund, art });
        if (offen.length >= 10) await merken();
        zahl.freund += 1;
        await new Promise((w) => setTimeout(w, 400));
      }
      await merken();
    }
  }
  return {
    ok: !token,
    text: [`Lobby messages: ${zahl.lobby}, bot friendship messages: ${zahl.freund}.`, zahl.nicht ? `${zahl.nicht} not reachable (no Discord/email).` : '',
      token ? 'Discord rejected the bot token (401).' : ''].filter(Boolean).join(' '),
  };
}

/** Admin: "Send 'track your results'" (nach dem ersten eingelesenen Spiel) / "Send 'event finished'" - an alle ausgewaehlten Spieler, je einmal. */
export async function cupErgebnisNachricht(art: 'ergebnis' | 'ende'): Promise<{ ok: boolean; text: string }> {
  const s = await liesCup();
  if (s.phase !== 'geschlossen' || !s.modus) return { ok: false, text: 'Close the vote first.' };
  const link = `${SEITE}#leaderboard`;
  const inhalt = (art === 'ergebnis' ? ergebnisNachricht({ event: CUP_NAME, link }) : endeNachricht({ event: CUP_NAME, link })) as Inhalt;
  const schon = s.lobby?.[art] ?? {};
  const auswahl = new Set(s.auswahl);
  let n = 0; let token = false;
  for (const t of teamsBilden(s.anmeldungen, s.modus)) {
    if (!auswahl.has(t.schluessel)) continue;
    for (const sp of t.spieler) {
      if (schon[sp.id]) continue;
      const r = await lobbySenden(sp.id, inhalt, art === 'ergebnis' ? `${CUP_NAME}: follow your results` : `${CUP_NAME}: finished`);
      if (r === 'token') { token = true; break; }
      if (r === 'seite') continue;
      await aendereCup((x) => { x.lobby = { ...(x.lobby ?? { auftraege: {} }) }; x.lobby[art] = { ...(x.lobby[art] ?? {}), [sp.id]: { art: r, zeit: Date.now() } }; });
      n += 1;
      await new Promise((w) => setTimeout(w, 400));
    }
    if (token) break;
  }
  return { ok: !token, text: token ? 'Discord rejected the bot token (401).' : `Sent to ${n} player${n === 1 ? '' : 's'}.` };
}

/** Admin: Weg, Fristen, Regeln, Befoerderung (Lobby-Bots). */
export async function cupLobbyEinstellen(e: { modus?: unknown; fristen?: unknown; regeln?: unknown; ohneBefoerdern?: unknown }): Promise<{ ok: boolean; text: string }> {
  await aendereCup((s) => {
    s.lobby = { ...(s.lobby ?? { auftraege: {} }) };
    if (typeof e.modus === 'string' && (LOBBY_MODI as string[]).includes(e.modus)) s.lobby.modus = e.modus as 'beitritt' | 'eigen';
    if (e.fristen && typeof e.fristen === 'object') s.lobby.fristen = fristenPruefen(e.fristen);
    if (typeof e.regeln === 'string') s.lobby.regeln = regelnPruefen(e.regeln);
    if (typeof e.ohneBefoerdern === 'boolean') s.lobby.ohneBefoerdern = e.ohneBefoerdern;
  });
  return { ok: true, text: 'Lobby settings saved.' };
}

/** Admin: Sperrliste des CompHub Cups (lib/sperrliste.mjs) - sperren, entsperren, Spieler suchen. */
export async function cupSperre(e: { epicId?: unknown; name?: unknown; grund?: unknown }): Promise<{ ok: boolean; text: string }> {
  return sperrlisteSetzen('comphub', e, 'admin');
}
export async function cupEntsperren(epicId: string): Promise<{ ok: boolean; text: string }> {
  return sperrlisteEntfernen('comphub', epicId);
}
export async function cupEpicSuche(q: string): Promise<{ ok: boolean; text: string; treffer: Array<{ epicId: string; epicName: string }> }> {
  const treffer = await epicNamenSuche(q);
  return { ok: true, text: `${treffer.length} found`, treffer };
}

/** Admin nach dem Cup: "Clean up bot friends" - die Bots loesen die Freundschaften mit den Cup-Spielern (Platz unter Epics 1000er-Grenze). */
export async function cupBotFreundeAufraeumen(): Promise<{ ok: boolean; text: string }> {
  const r = await lobbyVorfreundeEntfernen('cup');
  if (!r) return { ok: false, text: 'The lobby service is not reachable.' };
  return { ok: r.ok, text: `The bots remove ${r.zahl ?? 0} cup friendships in the background, spread out (about ${Math.max(1, Math.ceil((r.sekunden ?? 0) / 60))} min).` };
}

/** Spieler auf /cup: "Send again" - der Bot schickt die Freundschaftsanfrage neu (nach dem Einschalten der Anfragen in Epic). */
export async function cupFreundErneut(k: Konto): Promise<{ ok: boolean; fehler?: string }> {
  const e = String(k.epicId ?? '').replace(/-/g, '').toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(e)) return { ok: false, fehler: 'Verify your Epic account first.' };
  const r = await lobbyVorfreundErneut(e);
  return r ?? { ok: false, fehler: 'The lobby bots are not reachable right now.' };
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

/* ------------------------------------------------------------ Drop Map des Cups */

/** Das Kartenbild des Cups: die Battle-Royale-Karte der laufenden Saison (wie die Creator-Sessions, lib/creator kartenWahl). */
async function cupKarte() {
  return (await kartenWahl()).find((k) => k.art === 'br') ?? null;
}

/** Die ausgewaehlten Teams (wie auf der Admin-Tafel: teamsBilden, Schluessel aus auswahl). */
function cupDropTeams(s: CupStand) {
  if (!s.modus) return [];
  const drin = new Set(s.auswahl);
  return teamsBilden(s.anmeldungen, s.modus).filter((t: { schluessel: string }) => drin.has(t.schluessel)) as Array<{ schluessel: string; spieler: CupEintrag[] }>;
}

/**
 * Der Kapitaen eines Teams: wer die Mitspieler in seiner Anmeldung genannt hat (die frueheste solche Anmeldung); ohne das - zusammengewuerfelte
 * Teams - die erste Anmeldung des Teams.
 */
function cupKapitaen(t: { spieler: CupEintrag[] }): CupEintrag | null {
  const nachZeit = [...t.spieler].sort((a, b) => a.zeit - b.zeit);
  return nachZeit.find((x) => (x.mitspieler ?? []).length > 0) ?? nachZeit[0] ?? null;
}

/** Die Drop Map fuer /cup: Formen, die ausgewaehlten Teams mit ihrer Form, Schloss, und das eigene Team (nur mit bestaetigtem Epic-Konto). */
export async function cupDrop(s: CupStand, konto: Konto | null): Promise<DropKartenDaten> {
  const karte = await cupKarte();
  const formen = rechteckig(s.drop?.formen ?? (karte ? await standardFlaechen(karte.id) : []));
  const da = new Set(formen.map((f) => f.id));
  const teams = cupDropTeams(s);
  const verifiziert = Boolean(konto?.epicVerifiziert && konto.epicId);
  return {
    bild: karte?.bild ?? null,
    formen,
    gesperrt: Boolean(s.drop?.gesperrt),
    standard: !s.drop?.formen,
    eigenes: konto && verifiziert ? (teams.find((t) => t.spieler.some((x) => x.id === konto.id))?.schluessel ?? null) : null,
    eigenesDarf: Boolean(konto && verifiziert && teams.some((t) => t.spieler.some((x) => x.id === konto.id) && (t.spieler.length < 2 || cupKapitaen(t)?.id === konto.id))),
    teams: teams.map((t) => {
      const d = s.drop?.teams?.[t.schluessel];
      const form = d && da.has(d.form) ? d.form : null;
      return {
        schluessel: t.schluessel, spieler: t.spieler.map((x) => x.epic), ...(t.spieler.length > 1 ? { kapitaen: cupKapitaen(t)?.epic ?? null } : {}),
        form, quelle: form ? (d?.vonHost ? 'host' as const : 'claim' as const) : null,
      };
    }),
  };
}

/** Ein Spieler waehlt die Form seines Teams (null: frei geben). Nur am Cup-Tag, nur ausgewaehlt und mit bestaetigtem Epic-Konto, nur offen. */
export async function cupDropSetzen(konto: Konto, form: string | null): Promise<{ ok: boolean; fehler?: string }> {
  if (!konto.epicVerifiziert || !konto.epicId) return { ok: false, fehler: 'Verify your Epic account to claim your spot.' };
  const karte = await cupKarte();
  const standard = karte ? await standardFlaechen(karte.id) : [];
  let r: { ok: boolean; fehler?: string } = { ok: false };
  await aendereCup((s) => {
    if (!s.cupTag) { r = { ok: false, fehler: 'The drop map opens on cup day.' }; return; }
    if (s.drop?.gesperrt) { r = { ok: false, fehler: 'The admin locked the drop map.' }; return; }
    const team = cupDropTeams(s).find((t) => t.spieler.some((x) => x.id === konto.id));
    if (!team) { r = { ok: false, fehler: 'Only selected teams can claim a drop spot.' }; return; }
    const kapitaen = team.spieler.length > 1 ? cupKapitaen(team) : null;
    if (kapitaen && kapitaen.id !== konto.id) { r = { ok: false, fehler: `Only ${kapitaen.epic} (who registered your team) can set your team's drop spot.` }; return; }
    s.drop ??= {};
    s.drop.teams ??= {};
    if (!form) { delete s.drop.teams[team.schluessel]; r = { ok: true }; return; }
    s.drop.formen ??= standard;
    if (!s.drop.formen.some((f) => f.id === form)) { r = { ok: false, fehler: 'Pick one of the drop spots on the map.' }; return; }
    s.drop.teams[team.schluessel] = { form, zeit: Date.now() };
    r = { ok: true };
  });
  return r;
}

/** Der Admin an der Drop Map: { art: 'formen', formen } | 'standard' | { art: 'sperren', gesperrt } | { art: 'team', team, form } | 'leeren'. */
export async function cupDropVerwalten(e: Record<string, unknown>): Promise<{ ok: boolean; text: string }> {
  const art = String(e.art ?? '');
  const geprueft = art === 'formen' ? flaechenPruefen(e.formen) : null;
  if (geprueft?.fehler) return { ok: false, text: geprueft.fehler };
  const karte = await cupKarte();
  const standard = art === 'team' && karte ? await standardFlaechen(karte.id) : [];
  let r = { ok: false, text: 'Unknown drop map action.' };
  await aendereCup((s) => {
    s.drop ??= {};
    if (art === 'formen') { s.drop.formen = geprueft!.formen; r = { ok: true, text: 'Shapes saved.' }; }
    else if (art === 'standard') { delete s.drop.formen; r = { ok: true, text: 'Shapes back to the standard set.' }; }
    else if (art === 'sperren') { s.drop.gesperrt = e.gesperrt === true; r = { ok: true, text: s.drop.gesperrt ? 'Drop map locked.' : 'Drop map unlocked.' }; }
    else if (art === 'leeren') { s.drop.teams = {}; r = { ok: true, text: 'Every team taken off the map.' }; }
    else if (art === 'team') {
      const team = cupDropTeams(s).find((t) => t.schluessel === String(e.team ?? ''));
      if (!team) { r = { ok: false, text: 'Unknown team.' }; return; }
      s.drop.teams ??= {};
      const form = e.form === null || e.form === undefined || e.form === '' ? null : String(e.form);
      if (!form) { delete s.drop.teams[team.schluessel]; r = { ok: true, text: 'Team taken off the map.' }; return; }
      s.drop.formen ??= standard;
      if (!s.drop.formen.some((f) => f.id === form)) { r = { ok: false, text: 'Unknown drop spot.' }; return; }
      s.drop.teams[team.schluessel] = { form, zeit: Date.now(), vonHost: true };
      r = { ok: true, text: 'Team placed.' };
    }
  });
  return r;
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
