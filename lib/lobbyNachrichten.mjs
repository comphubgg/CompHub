/*
 * Die Nachrichten des CompHub-Bots rund um die Lobby-Bots (Betreiber, 30.11.2026: "wie Yunite", aber in CompHubs eigenen Worten) - Discord-Embeds mit
 * farbigem Rand: info (blau), Erfolg (gruen), beendet (gold), Problem (rot). Reine Logik ohne Abhaengigkeiten; lib/comphubCup.ts verschickt sie
 * (Discord-DM -> sonst Chat unter "Chats" -> sonst E-Mail mit .text). scripts/test/lobbyNachrichten.test.mjs prueft sie.
 *
 * Jede Funktion -> { embeds: [embed], components: [...], text } (text = dasselbe ohne Discord-Formatierung, fuer die E-Mail).
 *
 * Ablauf wie bei Yunite (Screenshots des Betreibers, Okt. 2026): Auswahl-DM mit nummerierten Schritten und Frist je Schritt -> "Schluessel steht,
 * jetzt bereit machen" + Regeln des Veranstalters + Hinweis zu den Mitspielern -> nach dem ersten Spiel "Ergebnisse verfolgen" -> am Ende "beendet".
 * Unterschied zu Yunite, solange Epic einem einfachen Mitglied die Party-Meta nicht schreiben laesst (scripts/lobby-dienst.mjs --probe-zwei): der
 * Partyleiter muss den Bot einmal zum Leiter machen - dieser Schritt steht nur in der Auswahl-DM, wenn mitBefoerdern gilt.
 */

export const FARBE = { info: 0x3b82f6, ok: 0x22c55e, ende: 0xf59e0b, problem: 0xef4444 };
const SEITE = 'https://www.thecomphub.com';

const knopf = (label, url) => ({ type: 2, style: 5, label, url });
const reihe = (...k) => ({ type: 1, components: k });
/** Discord-Markdown weg (fuer die E-Mail). */
export const ohneFormat = (t) => String(t ?? '').replace(/\*\*|__|`/g, '').replace(/^> ?/gm, '');

function nachricht(farbe, titel, zeilen, { knoepfe = [], fuss = 'CompHub · thecomphub.com' } = {}) {
  const beschreibung = zeilen.filter((z) => z !== null && z !== undefined).join('\n').slice(0, 4000);
  return {
    embeds: [{ title: titel, description: beschreibung, color: farbe, footer: { text: fuss } }],
    components: knoepfe.length ? [reihe(...knoepfe)] : [],
    text: [ohneFormat(titel), '', ohneFormat(beschreibung), ...knoepfe.map((k) => `${k.label}: ${k.url}`)].join('\n'),
  };
}

/**
 * "Ihr seid dran" - an den Teamchef beim Dispatch.
 *   bot: Anzeigename des Bots (CompHubN), fristen { freund, beitritt, leiter } (s), schonFreund: ist der Teamchef schon befreundet,
 *   mitBefoerdern: der Leiter muss den Bot zum Leiter machen (Stand heute ja), event: Name (z. B. "CompHub Cup #1 - Game 2").
 * @param {{ bot: string, fristen?: { freund?: number, beitritt?: number, leiter?: number }, schonFreund?: boolean, mitBefoerdern?: boolean, event?: string, seite?: string }} o
 */
export function auswahlNachricht({ bot, fristen = {}, schonFreund = false, mitBefoerdern = true, event = 'the CompHub Cup', seite = `${SEITE}/cup` }) {
  const f = (k) => fristen[k] ?? 30;
  const b = `\`${bot}\``;
  const schritte = [];
  if (!schonFreund) schritte.push(`Accept the **friend request** from ${b} in Fortnite (Friends → Requests). Already friends? Skip this.`);
  schritte.push(`Be in your party (you as party leader) and accept the **in-game notification** from ${b} that it wants to **join your party**.`);
  if (mitBefoerdern) schritte.push(`When ${b} is in your party: select ${b} in the lobby → **Promote to Party Leader** (Epic only lets the party leader set the key - without this step there is **no key**). ${b} then sets the key, gives leader straight back to you and leaves - all within a few seconds.`);
  schritte.push(`As soon as ${b} has **left your party**, ready up right away.`);
  const zeiten = [!schonFreund && `${f('freund')} s for the friend request`, `${f('beitritt')} s for the join request`, mitBefoerdern && `${f('leiter')} s to promote`].filter(Boolean).join(', ');
  return nachricht(FARBE.info, "🎮 You're up!", [
    `Your team has been picked for **${event}**. Your CompHub lobby bot is ${b}.`,
    '',
    ...schritte.map((s, i) => `**${i + 1}.** ${s}`),
    '',
    `⏱️ Time per step: ${zeiten}. Miss one and the bot moves on - raise your hand again to retry.`,
    '',
    `**Good to know:** the friend request and the join request are two different things - you need to accept both in Fortnite. You never see or type the key.`,
  ], { knoepfe: [knopf('Live status', seite)] });
}

/** Regeln des Veranstalters - "markdown-light": **fett**, *kursiv*, > Zitat, - Aufzaehlung, Links. Hoechstens 1500 Zeichen. */
export function regelnPruefen(roh) {
  return String(roh ?? '').replace(/\r/g, '').replace(/@(everyone|here)/g, '@​$1').replace(/<@[!&]?\d+>/g, '').slice(0, 1500).trim();
}

/**
 * "Schluessel steht - jetzt bereit machen" + Regeln + Mitspieler-Hinweis. mitspielerOffen: Namen der Mitspieler, die noch nicht befreundet sind.
 * @param {{ bot: string, regeln?: string, mitspielerOffen?: string[], seite?: string }} o
 */
export function schluesselNachricht({ bot, regeln = '', mitspielerOffen = [], seite = `${SEITE}/cup` }) {
  const r = regelnPruefen(regeln);
  return nachricht(FARBE.ok, '✅ Key is set - ready up now!', [
    `${`\`${bot}\``} has set the custom key in your party and left. **Ready up now** - the lobby fills up fast.`,
    ...(r ? ['', '**Rules**', r] : []),
    ...(mitspielerOffen.length ? ['',
      `**Your teammates:** ${mitspielerOffen.join(', ')} ${mitspielerOffen.length === 1 ? 'is' : 'are'} not friends with \`${bot}\` yet. Ask them to accept its friend request - or, if they block requests, to add \`${bot}\` themselves (Friends → Add friend). That way CompHub can follow your team in game.`] : []),
  ], { knoepfe: [knopf('Cup page', seite)] });
}

/**
 * Rot: der Bot hat KEINEN Schluessel gesetzt. grund: 'abgelehnt' (fremde: [{ name, warum }]) | 'zeit' (text) | 'fehler' (text).
 * @param {{ grund: string, bot: string, fremde?: Array<{ name: string | null, warum: string }>, text?: string, seite?: string }} o
 */
export function problemNachricht({ grund, bot, fremde = [], text = '', seite = `${SEITE}/cup` }) {
  if (grund === 'abgelehnt') {
    const namen = fremde.map((x) => `**${x.name || 'unknown player'}**${x.warum === 'gesperrt' ? ' (not allowed in this event)' : ' (not on your registered team)'}`).join(', ');
    return nachricht(FARBE.problem, '⛔ No key - someone in your party is not on your team', [
      `\`${bot}\` found ${namen} in your party and did **not** set the key.`,
      '',
      `Remove ${fremde.length > 1 ? 'them' : 'that player'} from your party, then **raise your hand again** on the cup page or in #cup-support.`,
    ], { knoepfe: [knopf('Raise hand', seite)] });
  }
  // Die haeufigste Ursache ohne Schluessel: niemand hat den Bot zum Partyleiter gemacht - dann genau sagen, was fehlt.
  const befoerdern = /promot|party leader/i.test(text);
  return nachricht(FARBE.problem, grund === 'zeit' ? '⏱️ Timed out' : '⚠️ Lobby bot could not finish', [
    `${grund === 'zeit' ? 'A step took too long' : 'Something went wrong'}: ${text || 'no details'}.`,
    ...(befoerdern ? ['', `**No key was set.** The bot can only set the key while it is party leader: select \`${bot}\` in your lobby → **Promote to Party Leader**. It gives leader straight back and leaves.`] : []),
    '',
    `Raise your hand again and follow the steps - \`${bot}\` will try again.`,
  ], { knoepfe: [knopf('Raise hand', seite)] });
}

/** Nach dem ersten eingelesenen Spiel. */
export function ergebnisNachricht({ event, link }) {
  return nachricht(FARBE.ok, '📊 Follow your results', [
    `Your first game in **${event}** is in. The leaderboard updates after every game - check where you stand.`,
  ], { knoepfe: [knopf('Open leaderboard', link)] });
}

/** Am Ende des Events. */
export function endeNachricht({ event, link }) {
  return nachricht(FARBE.ende, '🏁 Event finished', [
    `**${event}** is over - thanks for playing! The final leaderboard is up.`,
  ], { knoepfe: [knopf('Final leaderboard', link)] });
}

/** Wer ohne bestaetigtes Epic-Konto mitmachen will (Hand heben, Anmelden). */
export function nichtVerifiziertNachricht({ link = `${SEITE}/cup` } = {}) {
  return nachricht(FARBE.problem, '🔒 Verify your Epic account first', [
    "You can't take part yet: your Epic Games account is not verified on CompHub.",
    'Verify it once (official Epic login - CompHub never sees your password), then try again.',
  ], { knoepfe: [knopf('Verify Epic on thecomphub.com', link)] });
}

/** Freundschaft mit dem Bot (lib/lobbyAuftraege.mjs freundHinweisText) als Embed: 'gesendet' blau, sonst rot. */
export function freundNachricht(text, grund, { seite = `${SEITE}/cup` } = {}) {
  const zeilen = String(text).split('\n');
  const titel = zeilen[0].replace(/\*\*/g, '').replace(/^🤝\s*/, '🤝 ');
  return nachricht(grund === 'gesendet' || grund === 'erinnerung' ? FARBE.info : FARBE.problem, titel, zeilen.slice(2), { knoepfe: [knopf('Cup page', seite)] });
}
