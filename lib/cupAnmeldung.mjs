/*
 * COMPHUB CUP #1 - reine Logik ohne Abhaengigkeiten (Seite /cup, app/api/comphub-cup, lib/comphubCup.ts).
 *
 * Betreiber, 28.11. und 30.11.2026: erster offizieller Community-Cup, die Webseite ist die Mitte.
 *   - Start, sobald @CompHub_gg 500 Follower auf X hat. $100, 5 Spiele.
 *   - Anmelden nur mit CompHub-Konto und bei Epic bestaetigtem Epic-Konto (vorhandenes "Mit Epic Games verbinden").
 *   - Direkt nach dem Anmelden die Modus-Abstimmung: Solos / Duos / Trios / Squads, eine Stimme, aenderbar, Zaehler live.
 *     Sie endet, wenn der Admin "500 reached" drueckt; die meisten Stimmen gewinnen, bei Gleichstand waehlt der Admin.
 *   - Plaetze: 100 Solos / 50 Duos / 33 Trios / 25 Squads. Mitspieler freiwillig (Epic-Namen); wer sich nennt, bildet eine
 *     Gruppe, daraus werden nach der Abstimmung Teams (Gruppen bleiben zusammen, offene Plaetze fuellen Einzelne).
 *   - Ausgewaehlt wird in Anmelde-Reihenfolge; der Admin kann Teams hinein- oder herausnehmen.
 *   - Preise: jede Victory Royale ihr Anteil an $20 + lebenslang VIP; Top 10: 3 Monate VIP; MVP: +6 Monate VIP.
 *
 * Hier: Formular pruefen, Stimmen zaehlen, Gruppen und Teams bilden, alle Texte (englisch) fuer Discord und
 * Benachrichtigungen. scripts/test/cupAnmeldung.test.mjs prueft das hier.
 */

export const CUP_NAME = 'COMPHUB CUP #1';
export const CUP_ZIEL = 500;
export const CUP_X = 'CompHub_gg';
export const PREISGELD = 100;
export const JE_SIEG = 20;
export const SPIELE = 5;
export const SEITE = 'https://www.thecomphub.com/cup';
export const KARTEN = 'https://www.thecomphub.com/tournament-maps';
/** Gold wie der Eintrag in der Leiste (amber-400). */
export const GOLD = 0xfbbf24;

/** Modus -> Teamgroesse, Plaetze (Teams), Name. */
export const MODI = {
  solo: { groesse: 1, teams: 100, name: 'Solos' },
  duo: { groesse: 2, teams: 50, name: 'Duos' },
  trio: { groesse: 3, teams: 33, name: 'Trios' },
  squad: { groesse: 4, teams: 25, name: 'Squads' },
};

/** Epic-Anzeigenamen: 3-16 Zeichen, Buchstaben, Ziffern, Leerzeichen, - _ . */
export function epicName(roh) {
  const s = String(roh ?? '').trim().replace(/\s+/g, ' ');
  if (s.length < 3 || s.length > 16) return null;
  if (!/^[\p{L}\p{N} ._\-]+$/u.test(s)) return null;
  return s;
}

const klein = (s) => String(s ?? '').trim().toLowerCase();
const ohneStriche = (s) => klein(s).replace(/-/g, '');

/** Die Mitspieler aus dem freien Feld ("a, b; c" oder je Zeile) - oder ein Fehler (englisch). */
export function mitspielerLesen(roh, eigenerName = '') {
  const epics = [];
  for (const r of String(roh ?? '').split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean)) {
    const e = epicName(r.replace(/^@/, ''));
    if (!e) return { fehler: `"${r.slice(0, 30)}" does not look like an Epic name (3-16 characters). Separate names with commas.` };
    if (klein(e) === klein(eigenerName)) return { fehler: 'Your teammates list includes your own Epic name.' };
    if (!epics.some((x) => klein(x) === klein(e))) epics.push(e);
  }
  if (epics.length > 3) return { fehler: 'A squad has 4 players - name at most 3 teammates.' };
  return { epics };
}

/**
 * Eine Anmeldung pruefen.
 *   felder: { mitspieler (Epic-Namen, frei), bedingungen (true) }
 *   konto:  { id, name, epic, epicId, epicVerifiziert }
 *   alle:   { [kontoId]: Anmeldung }
 * -> { ok: true, neu, eintrag } oder { ok: false, fehler } (englisch).
 */
export function pruefeAnmeldung(felder, konto, alle = {}, jetzt = Date.now()) {
  if (!konto?.id) return { ok: false, fehler: 'Please sign in to your CompHub account first.' };
  if (!konto.epicVerifiziert || !konto.epicId || !konto.epic) {
    return { ok: false, fehler: 'Verify your Epic account first (Connect Epic Games) - the cup is played on that account.' };
  }
  const alt = alle[konto.id];
  if (!alt && felder?.bedingungen !== true) {
    return { ok: false, fehler: `Please confirm the steps first: follow @${CUP_X} on X, like + repost the cup post, tag 2 friends and join the CompHub Discord.` };
  }
  const m = mitspielerLesen(felder?.mitspieler, konto.epic);
  if (m.fehler) return { ok: false, fehler: m.fehler };
  // Ein Epic-Konto nur einmal (falls zwei CompHub-Konten dasselbe Epic-Konto tragen).
  const doppelt = Object.values(alle).find((a) => a.id !== konto.id && ohneStriche(a.epicId) === ohneStriche(konto.epicId));
  if (doppelt) return { ok: false, fehler: 'This Epic account is already registered by another CompHub account. Write in #cup-support on Discord.' };
  return {
    ok: true,
    neu: !alt,
    eintrag: {
      id: konto.id,
      name: String(konto.name ?? '').slice(0, 40),
      epic: konto.epic,
      epicId: konto.epicId,
      ...(m.epics.length ? { mitspieler: m.epics } : {}),
      ...(alt?.stimme ? { stimme: alt.stimme } : {}),
      zeit: alt?.zeit ?? jetzt,
      ...(alt ? { geaendert: jetzt } : {}),
    },
  };
}

/** Stimmen je Modus und der Sieger (null bei Gleichstand an der Spitze oder ohne Stimmen). */
export function auszaehlen(alle = {}) {
  const zahl = Object.fromEntries(Object.keys(MODI).map((m) => [m, 0]));
  for (const a of Object.values(alle)) if (a?.stimme in zahl) zahl[a.stimme] += 1;
  const max = Math.max(...Object.values(zahl));
  const vorn = max > 0 ? Object.keys(zahl).filter((m) => zahl[m] === max) : [];
  return { zahl, gesamt: Object.values(zahl).reduce((s, n) => s + n, 0), sieger: vorn.length === 1 ? vorn[0] : null, vorn };
}

/**
 * Alle Stimmen je Konto (Betreiber, 30.11.2026: "jedes CompHub-Konto darf den Modus waehlen", nicht nur Angemeldete).
 * Die eigene Stimmenliste (stimmen, je Konto-Id) geht vor; alte Stimmen auf der Anmeldung (vor dem 30.11.) gelten weiter.
 * Jedes Konto zaehlt genau einmal. Ergebnis in der Form, die auszaehlen erwartet.
 */
export function alleStimmen(anmeldungen = {}, stimmen = {}) {
  const aus = {};
  for (const [id, a] of Object.entries(anmeldungen)) if (a?.stimme) aus[id] = { stimme: a.stimme };
  for (const [id, v] of Object.entries(stimmen)) if (v?.modus) aus[id] = { stimme: v.modus };
  return aus;
}

const nachZeit = (a, b) => a.zeit - b.zeit || String(a.id).localeCompare(String(b.id));

/**
 * Gruppen: wer sich nennt (Epic-Name, eine Richtung genuegt), gehoert zusammen.
 * Genannte, die sich nicht angemeldet haben, stehen unter "fehlen" (zur Info - ausgewaehlt werden nur Angemeldete).
 */
export function gruppenBilden(alle) {
  const liste = Object.values(alle).sort(nachZeit);
  const nachEpic = new Map(liste.map((a) => [klein(a.epic), a.id]));
  const eltern = new Map(liste.map((a) => [a.id, a.id]));
  const wurzel = (x) => { while (eltern.get(x) !== x) x = eltern.get(x); return x; };
  const fehlen = new Map();
  for (const a of liste) {
    for (const e of a.mitspieler ?? []) {
      const ziel = nachEpic.get(klein(e));
      if (ziel && ziel !== a.id) {
        const [x, y] = [wurzel(a.id), wurzel(ziel)];
        if (x !== y) {
          // Die aeltere Anmeldung bleibt Wurzel.
          const [aelter, juenger] = nachZeit(alle[x], alle[y]) <= 0 ? [x, y] : [y, x];
          eltern.set(juenger, aelter);
        }
      } else if (!ziel) {
        fehlen.set(a.id, [...(fehlen.get(a.id) ?? []), e]);
      }
    }
  }
  const gruppen = new Map();
  for (const a of liste) {
    const w = wurzel(a.id);
    if (!gruppen.has(w)) gruppen.set(w, []);
    gruppen.get(w).push(a);
  }
  return [...gruppen.values()].map((spieler) => ({
    spieler,
    zeit: spieler[0].zeit,
    fehlen: [...new Set(spieler.flatMap((s) => fehlen.get(s.id) ?? []))],
  }));
}

/**
 * Teams fuer einen Modus: Gruppen bleiben zusammen (zu grosse werden in Anmelde-Reihenfolge geteilt), kleinere Gruppen
 * und Einzelne fuellen offene Teams der Reihe nach auf (das erste Team mit genug Platz). Reihenfolge = Anmelde-Reihenfolge.
 */
export function teamsBilden(alle, modus) {
  const groesse = MODI[modus]?.groesse ?? 1;
  const stuecke = [];
  for (const g of gruppenBilden(alle)) {
    for (let i = 0; i < g.spieler.length; i += groesse) stuecke.push(g.spieler.slice(i, i + groesse));
  }
  const teams = [];
  for (const st of stuecke) {
    const platz = st.length < groesse ? teams.find((t) => t.length + st.length <= groesse) : null;
    if (platz) platz.push(...st); else teams.push([...st]);
  }
  return teams.map((spieler, i) => ({
    nr: i + 1,
    schluessel: spieler.map((s) => s.id).sort().join('+'),
    spieler,
    voll: spieler.length === groesse,
  }));
}

/** Die ersten Teams bis zu den Plaetzen - die Auswahl, mit der "500 reached" anfaengt. */
export function ersteAuswahl(teams, modus) {
  return teams.slice(0, MODI[modus]?.teams ?? 0).map((t) => t.schluessel);
}

/** Wo steht diese Person? 'drin' | 'warteliste' | null (noch keine Auswahl oder nicht angemeldet). */
export function stellung(stand, kontoId) {
  if (!stand?.modus || !stand.anmeldungen?.[kontoId]) return null;
  const team = teamsBilden(stand.anmeldungen, stand.modus).find((t) => t.spieler.some((s) => s.id === kontoId));
  return team && (stand.auswahl ?? []).includes(team.schluessel) ? 'drin' : 'warteliste';
}

/* ------------------------------------------------------------------ Discord: die Texte der Kanaele (englisch) */

/** Die Kanaele der Kategorie COMPHUB CUP, in der Reihenfolge, in der gepostet wird. */
export const CUP_KANAELE = [
  'cup-information', 'how-to-join', 'mode-voting', 'cup-registration', 'drop-map', 'prizes-vip', 'fair-play',
  'cup-announcements', 'cup-support',
];

/** So heissen die Lobby-Bots in Fortnite (tools/lobby-bots-einrichten.md). */
export const BOT_NAMEN = 'CompHub1, CompHub2, ...';

const link = (label, url) => ({ type: 2, style: 5, label, url });
const reihe = (...knoepfe) => ({ type: 1, components: knoepfe });

/**
 * Die Aushaenge je Kanal - { [kanal]: { embeds, components } }.
 * kanal: Name -> Discord-Id (fuer <#id>; fehlt einer, steht #name da).
 * Discord: hoechstens 10 Einbettungen und 6000 Zeichen je Nachricht, 4096 je Beschreibung - der Test prueft das.
 * handKnopf: der Knopf "✋ Raise hand" (custom_id cup:hand, app/api/discord/interaktion) unter #cup-support - nur wenn Discord-Knoepfe
 * moeglich sind (DISCORD_PUBLIC_KEY, lib/discord knoepfeMoeglich).
 */
export function kanalTexte({ kanal = {}, einladung = '', handKnopf = false } = {}) {
  const ch = (n) => (kanal[n] ? `<#${kanal[n]}>` : `#${n}`);
  const x = `[@${CUP_X}](https://x.com/${CUP_X})`;
  const seite = '[thecomphub.com/cup](https://www.thecomphub.com/cup)';
  const e = (title, zeilen) => ({ title, description: zeilen.join('\n'), color: GOLD });
  const zurSeite = reihe(link('Open thecomphub.com/cup', SEITE), link(`Follow @${CUP_X}`, `https://x.com/${CUP_X}`));
  const teilen = e('🚀 Make it happen faster', [
    `Share the X post and this Discord - the faster ${x} hits **${CUP_ZIEL} followers**, the faster the cup starts.`,
    ...(einladung ? [`Discord invite: ${einladung}`] : []),
  ]);

  return {
    'cup-information': {
      embeds: [
        e(`🏆 ${CUP_NAME}`, [
          'The first official CompHub community cup - **free to enter, open to everyone.**',
          '',
          `**$${PREISGELD} prize pool** · **${SPIELE} games** · custom lobby · **the community votes the mode**`,
          '',
          `🔓 **It starts when ${x} reaches ${CUP_ZIEL} followers on X.**`,
          '',
          `Everything happens on ${seite}: register, vote the mode, see if you are in - and on cup day the drop map, stats, leaderboard and the streams of the players.`,
        ]),
        e('📋 Quick facts', [
          `**Prize pool:** $${PREISGELD} - $${JE_SIEG} for every Victory Royale (${SPIELE} games)`,
          '**Mode:** Solos, Duos, Trios or Squads - you vote',
          '**Slots:** 100 players · 50 duos · 33 trios · 25 squads',
          `**Start:** when ${x} hits ${CUP_ZIEL} followers`,
          `**Register:** ${seite} (CompHub account + verified Epic account)`,
        ]),
        e(`🎯 What happens at ${CUP_ZIEL} followers`, [
          '**1. The vote closes** - the mode with the most votes wins (on a tie, CompHub decides).',
          '**2. Teams are formed** - friend groups stay together as far as the mode allows; open places are filled in sign-up order.',
          '**3. Spots go by sign-up order** - the earlier you register, the better your chance.',
          '**4. Everyone is notified** - you\'re in, or you\'re on the waiting list (next in line if a spot opens). By Discord DM if you linked Discord on CompHub, otherwise by email - and your status is always on the cup page.',
          `**5. Accept the friend request from your CompHub bot** - if you're in, a CompHub bot (${BOT_NAMEN}) sends you a friend request in Fortnite. **Accept it before cup day** - your bot's name is on ${seite}.`,
          `**6. Date, time and the drop map** are posted in ${ch('cup-announcements')}.`,
        ]),
        e('📅 Cup day', [
          `**1. Check-in -** before the start you check in (time in ${ch('cup-announcements')}).`,
          '**2. Lobby -** be in your party with your team (you as party leader). Your CompHub bot (the friend request you accepted) **asks to join your party** - accept that notification in Fortnite, then select the bot → **Promote to Party Leader**. It sets the custom key, gives leader straight back and leaves - then ready up. You never see the key; you get the steps by DM.',
          `**3. ${SPIELE} games -** played back to back, everyone in the same lobby. Land on your spot from the drop map.`,
          `**4. Not in the lobby? Raise your hand -** press **✋ Raise hand** in ${ch('cup-support')} or on ${seite}: your CompHub lobby bot asks to join your party - accept, promote it to party leader, and ready up once it has left.`,
          `**5. Results -** leaderboard, stats and MVP go up on ${seite}; the streams of registered players with a verified Twitch are on the cup-day watch party there.`,
        ]),
        e('🧭 Channels', [
          `${ch('how-to-join')} - step by step: how to get in`,
          `${ch('mode-voting')} - vote Solos, Duos, Trios or Squads`,
          `${ch('cup-registration')} - register on the website`,
          `${ch('drop-map')} - how the drop map works`,
          `${ch('prizes-vip')} - prizes and VIP`,
          `${ch('fair-play')} - the rules`,
          `${ch('cup-announcements')} - everything official`,
          `${ch('cup-support')} - questions and help`,
        ]),
        teilen,
      ],
      components: [zurSeite],
    },
    'how-to-join': {
      embeds: [
        e('📝 How to join - step by step', [
          `**Step 1 -** Follow ${x} on X`,
          '**Step 2 -** Like + repost the cup post on X',
          '**Step 3 -** Tag 2 friends under the post',
          '**Step 4 -** Join this Discord ✅ (you are here)',
          '**Step 5 -** Create a free CompHub account on [thecomphub.com](https://www.thecomphub.com/sign-in)',
          '**Step 6 -** Verify your Epic account: on the cup page press **Connect Epic Games** (the official Epic login - CompHub never sees your password)',
          `**Step 7 -** Register on ${seite}`,
          '**Step 8 -** Vote the mode on the cup page - every CompHub account has one vote. You can change it until the vote closes.',
          `**Step 9 -** Selected? Accept the friend request from your CompHub bot (${BOT_NAMEN}) in Fortnite **before cup day** - your bot's name is on ${seite}. Requests turned off? Add the bot yourself (Friends → Add friend → its name) - it accepts automatically.`,
        ]),
        e('➕ Optional, but worth it', [
          '• **Link Discord** on the cup page - if you are selected, the CompHub bot sends you a DM.',
          '• **Link Twitch** on the cup page - on cup day your stream shows up on the watch party.',
          '• **Name your teammates** (their Epic names) - they register too, and you stay together as far as the mode allows.',
          '',
          `Questions? ${ch('cup-support')}`,
        ]),
        teilen,
      ],
      components: [reihe(link('Register on thecomphub.com/cup', SEITE), link('Create account', 'https://www.thecomphub.com/sign-in'), link(`Follow @${CUP_X}`, `https://x.com/${CUP_X}`))],
    },
    'mode-voting': {
      embeds: [
        e('🗳️ Vote the mode', [
          `The vote happens on ${seite} - the website is the official count.`,
          '',
          '**Solos** - 100 players',
          '**Duos** - 50 teams',
          '**Trios** - 33 teams',
          '**Squads** - 25 teams',
          '',
          '• One vote per CompHub account - signed in is enough, no registration needed',
          '• Change it any time until the vote closes - the live count is on the cup page',
          `• The vote closes when ${x} reaches ${CUP_ZIEL} followers. Most votes wins; on a tie, CompHub decides.`,
        ]),
      ],
      components: [reihe(link('Vote on thecomphub.com/cup', `${SEITE}#vote`))],
    },
    'cup-registration': {
      embeds: [
        e('✅ Register for the cup', [
          `Registration is on ${seite}. You need:`,
          '**1.** a free CompHub account',
          '**2.** your Epic account verified with **Connect Epic Games**',
          '',
          '• One registration per Epic account - you play on the Epic account you verified',
          '• Name up to 3 teammates (Epic names) - they register too; friend groups stay together as far as the mode allows',
          '• Spots go by sign-up order - register early',
          '• Vote the mode on the cup page too - one vote per CompHub account',
          '• Edit your teammates or withdraw on the cup page until the selection',
          '',
          `Done the steps in ${ch('how-to-join')}? Then press the button.`,
        ]),
      ],
      components: [reihe(link('Register now', SEITE), link('Create account', 'https://www.thecomphub.com/sign-in'))],
    },
    'drop-map': {
      embeds: [
        e('🗺️ How the drop map works', [
          `Every selected team gets a landing spot on the **CompHub drop map** - the same tool CompHub uses for its tournament maps ([Maps](${KARTEN})).`,
          '',
          `**1. The map goes up -** after the selection, CompHub publishes the cup's drop map with every selected team. The link is posted here and on ${seite}.`,
          '**2. Pick your spot -** open the map and choose where you want to land.',
          `**3. Claim it -** tell the CompHub team your spot in ${ch('cup-support')} or in reply to your selection DM. The team puts your team on that spot; the map updates live for everyone.`,
          '**4. Check the colours -** an empty spot is light, a spot with **one team is dark**, a spot with **two or more teams turns red = contested**. Keep it and fight for it, or move to a free spot.',
          '**5. Final map -** before game 1 the map is locked. Land where you are marked.',
        ]),
      ],
      components: [reihe(link('Open the cup page', SEITE), link('CompHub maps', KARTEN))],
    },
    'prizes-vip': {
      embeds: [
        e('💰 Prizes', [
          `**$${PREISGELD} prize pool** over ${SPIELE} games:`,
          `• **Every Victory Royale:** its share of **$${JE_SIEG}** (split within the team - in Duos $10 each) **+ lifetime CompHub VIP** for every player of the winning team`,
          '• **Top 10** of the cup leaderboard: **3 months CompHub VIP**',
          '• **MVP** (most damage / best stats over the cup): **+6 months CompHub VIP**',
          '',
          'Winners are contacted by the CompHub team after the cup.',
        ]),
        e('⭐ CompHub VIP', [
          'VIP unlocks the VIP tools on [thecomphub.com](https://www.thecomphub.com) - it is added to the CompHub account you registered with.',
        ]),
      ],
      components: [reihe(link('Open the cup page', SEITE))],
    },
    'fair-play': {
      embeds: [
        e('⚖️ Fair play', [
          '• Play on **your own Epic account** - the one you verified on CompHub',
          '• Play with the team you are given',
          '• **No teaming** with other teams, **no stream sniping**, no cheats, scripts or exploits',
          '• Respect the drop map: land on your marked spot',
          '• Be respectful to other players, in game and in this Discord',
          `• The server rules apply - ${ch('rules')}`,
          '',
          '**Breaking the rules means disqualification** - prizes and VIP are forfeited. The CompHub team decides on disputes.',
          `See something? Report it in ${ch('cup-support')} (a clip or screenshot helps).`,
        ]),
      ],
      components: [],
    },
    'cup-announcements': {
      embeds: [
        e('📣 Cup announcements', [
          `Everything official about ${CUP_NAME} lands here:`,
          `• when ${x} hits ${CUP_ZIEL} followers and the vote closes`,
          '• the mode and the selection',
          '• date, time, check-in and lobby info',
          '• the drop map and the results',
          '',
          'Turn on notifications for this channel so you don\'t miss the start.',
        ]),
        teilen,
      ],
      components: [zurSeite],
    },
    'cup-support': {
      embeds: [
        e('🎫 Cup support', [
          'Questions about registering, Epic verification, your team, the drop map or cup day? Ask here - the CompHub team answers.',
          '',
          '**Common problems**',
          '• **"Verify your Epic account first"** - on the cup page press **Connect Epic Games** and log in with the Epic account you play on.',
          '• **Wrong Epic account linked?** - write here, we fix it.',
          '• **Teammate not showing?** - they have to register too, with the Epic name you typed.',
          '• **No DM from CompHub?** - link Discord on the cup page and keep DMs from server members open. Your status is always on the cup page.',
          '',
          '**Cup day: not in the lobby?** Press **✋ Raise hand** below (or on the cup page). A CompHub lobby bot sends you a friend request and a party invite in Fortnite - accept both, then ready up. You never need the key.',
        ]),
      ],
      components: [handKnopf
        ? reihe({ type: 2, style: 1, label: '✋ Raise hand', custom_id: 'cup:hand' }, link('Open the cup page', SEITE))
        : reihe(link('Open the cup page', SEITE))],
    },
  };
}

/* ------------------------------------------------------------------ Benachrichtigungen (englisch) */

/** "You're in" - an jeden Spieler eines ausgewaehlten Teams. */
export function drinText(team, fuerId, modus) {
  const ich = team.spieler.find((s) => s.id === fuerId);
  const andere = team.spieler.filter((s) => s.id !== fuerId);
  const m = MODI[modus];
  return [
    `🏆 **You're in! You've been selected for ${CUP_NAME}.**`,
    '',
    `Mode: **${m?.name ?? ''}** · ${modus === 'solo' ? 'Player' : 'Team'} #${team.nr}${ich ? ` · your Epic account: **${ich.epic}**` : ''}`,
    ...(andere.length ? [`Your team: ${andere.map((s) => s.epic).join(', ')}`] : []),
    '',
    '**What to do now**',
    '1. Watch #cup-announcements on the CompHub Discord for date, time, check-in and the lobby key.',
    '2. Drop map: when the cup map is up, pick your spot and tell the CompHub team (#cup-support). Red = contested.',
    `3. Accept the friend request from your CompHub lobby bot (${BOT_NAMEN}) in Fortnite before cup day - its name is on the cup page (it also tells you by DM). On cup day: be in your party with your team, accept the bot's request to join your party, promote it to party leader when it asks (select it → Promote to Party Leader) - it sets the key, gives leader back and leaves. Then ready up.`,
    `4. ${SPIELE} games. Every Victory Royale: its share of $${JE_SIEG} + lifetime CompHub VIP. Top 10: 3 months VIP. MVP: +6 months VIP.`,
    '',
    'Fair play: your own verified Epic account, no teaming, no stream sniping, no cheats.',
    'Can\'t play? Please withdraw on the cup page so the next player gets your spot.',
    '',
    `Your status: ${SEITE}`,
  ].join('\n').slice(0, 1900);
}

/** "Waiting list" - an alle Angemeldeten ohne Platz. */
export function nichtDrinText(modus) {
  const m = MODI[modus];
  return [
    `💙 **${CUP_NAME}: you're on the waiting list.**`,
    '',
    `Thank you for registering and helping us reach ${CUP_ZIEL} followers! The cup is ${m ? `${m.name} with ${m.teams} ${modus === 'solo' ? 'players' : 'teams'}` : 'full'}, and spots went by sign-up order - yours was not among them this time.`,
    '',
    '**If a spot opens up, you are next in line** - we let you know. And you are first in line for the next CompHub Cup.',
    '',
    `Your status: ${SEITE}`,
  ].join('\n');
}

/** Die Meldung in #cup-announcements bei "500 reached". */
export function startText(modus, zahl) {
  const m = MODI[modus];
  return [
    `🎉 **${CUP_NAME} is ON!** @${CUP_X} just hit ${CUP_ZIEL} followers on X - thank you all for sharing.`,
    '',
    `The vote is closed: **${m.name}** it is${zahl ? ` (${Object.entries(zahl).map(([k, n]) => `${MODI[k].name} ${n}`).join(' · ')})` : ''} - ${m.teams} ${modus === 'solo' ? 'players' : 'teams'}.`,
    `Everyone who registered gets notified: you're in, or on the waiting list. Check your status any time on ${SEITE}`,
    'Date, time, check-in and the drop map follow here.',
  ].join('\n');
}
