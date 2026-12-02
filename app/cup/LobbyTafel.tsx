'use client';

import { useEffect, useMemo, useState } from 'react';
import { teamsBilden, MODI } from '@/lib/cupAnmeldung.mjs';
import { zustandText } from '@/lib/lobbyAuftraege.mjs';
import type { Auskunft } from './CupSeite';

/*
 * Cup-Tag: die Lobby-Bots auf der Admin-Tafel (/cup). Gehobene Haende, Custom-Schluessel, "Dispatch", und je Team der Stand des Auftrags beim
 * Lobby-Dienst - Weg 'beitritt' (Standard): join requested / in party (waiting for leader) / leader / key set / done; Weg 'eigen' (Rueckfall):
 * Party / Einladung / Leiter / fertig; dazu timed out / rejected / Fehler - alle 3 s neu, solange etwas laeuft.
 * Einstellungen der Lobby-Bots: Weg, Fristen je Schritt, ob die Spieler den Bot befoerdern muessen, Regeln fuer die "Key is set"-DM.
 * Der Schluessel wird nur hingeschickt und nie angezeigt (die Seite bekommt ihn nicht zurueck).
 * Vorab-Freundschaften: je Spieler sein Bot und ob die Anfrage raus / angenommen ist (der Bot schickt sie gleich nach der Auswahl).
 */

type Modus = keyof typeof MODI;
type Lobby = NonNullable<Auskunft['admin']>['lobby'];
type Auftrag = NonNullable<Lobby['auftraege'][string]>;

const knopf = 'rounded-full border border-zinc-700 bg-zinc-950 px-4 py-2 text-xs font-bold text-slate-200 transition hover:border-amber-400 hover:text-amber-300 disabled:opacity-40';
const OFFEN = new Set(['wartet', 'freund', 'beitritt', 'befoerdern', 'schluessel', 'party', 'eingeladen', 'leiter']);

const ZUSTAND: Record<string, { text: string; farbe: string }> = {
  wartet: { text: 'Waiting for a bot', farbe: 'border-zinc-600 text-slate-300' },
  freund: { text: 'Friend request sent', farbe: 'border-sky-500/60 text-sky-300' },
  beitritt: { text: 'Join requested', farbe: 'border-sky-500/60 text-sky-300' },
  befoerdern: { text: 'In party - waiting for leader', farbe: 'border-sky-500/60 text-sky-300' },
  schluessel: { text: 'Leader - setting key', farbe: 'border-sky-500/60 text-sky-300' },
  party: { text: 'Creating party + key', farbe: 'border-sky-500/60 text-sky-300' },
  eingeladen: { text: 'Party invite sent', farbe: 'border-sky-500/60 text-sky-300' },
  leiter: { text: 'Promoting leader', farbe: 'border-sky-500/60 text-sky-300' },
  fertig: { text: 'Done - in party with key', farbe: 'border-emerald-500/60 text-emerald-300' },
  fehler: { text: 'Failed', farbe: 'border-rose-500/60 text-rose-300' },
  zeit: { text: 'Timed out', farbe: 'border-amber-400/60 text-amber-200' },
  abgelehnt: { text: 'Rejected', farbe: 'border-rose-500/60 text-rose-300' },
  abgebrochen: { text: 'Cancelled', farbe: 'border-zinc-600 text-slate-400' },
};
const BOT: Record<string, { text: string; farbe: string }> = {
  bereit: { text: 'ready', farbe: 'text-emerald-300' }, anmelden: { text: 'logging in', farbe: 'text-sky-300' }, aus: { text: 'off', farbe: 'text-slate-400' },
  fehler: { text: 'login error', farbe: 'text-amber-300' }, gesperrt: { text: 'banned / invalid', farbe: 'text-rose-300' },
};

const VOR: Record<string, { text: string; farbe: string }> = {
  ja: { text: '✓ friend', farbe: 'text-emerald-300' }, anfrage: { text: '… request pending', farbe: 'text-sky-300' },
  wartet: { text: 'request queued', farbe: 'text-slate-400' }, nein: { text: '✗ no friend', farbe: 'text-rose-300' }, voll: { text: '✗ bots full', farbe: 'text-rose-300' },
};
const epicNorm = (x: string | undefined) => String(x ?? '').replace(/-/g, '').toLowerCase();

const SCHRITT_FARBE: Record<string, string> = { ok: 'text-emerald-300', jetzt: 'text-sky-300 font-semibold', offen: 'text-slate-600', fehler: 'text-rose-300' };
/** join requested → in party → leader → key set → done (Weg 'beitritt'). */
function Schritte({ a }: { a: Auftrag }) {
  if (!a.schritteBeitritt?.length) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1 text-[11px]">
      {a.schritteBeitritt.map((x, i) => (
        <span key={x.schritt} className={SCHRITT_FARBE[x.stand]}>{i ? '→ ' : ''}{x.stand === 'ok' ? '✓ ' : x.stand === 'fehler' ? '✗ ' : ''}{x.text}</span>
      ))}
      {a.rueckfall && <span className="text-amber-200" title={a.rueckfall.grund}>· fallback: bot&apos;s own party</span>}
    </span>
  );
}

function Mitglied({ m, leiter }: { m: Auftrag['mitglieder'][number]; leiter: boolean }) {
  const freund = m.freund === 'ja' ? '✓ friend' : m.freund === 'anfrage' ? '… request' : m.freund === 'nein' ? '✗ no friend' : '';
  const party = m.party === 'drin' ? '✓ in party' : m.party === 'eingeladen' ? '… invited' : m.party === 'nicht' ? '✗ not joined' : '';
  return (
    <span className="inline-flex items-center gap-1.5" title={m.grund ?? ''}>
      <b className="text-slate-100">{m.name || m.epicId.slice(0, 8)}</b>{leiter && <span title="party leader" className="text-amber-300">👑</span>}
      <span className="text-[11px] text-slate-500">{[freund, party].filter(Boolean).join(' · ')}</span>
    </span>
  );
}

export default function LobbyTafel({ stand, neu, tu, laeuft }: {
  stand: Auskunft; neu: () => Promise<void>; tu: (was: string, extra?: Record<string, unknown>, frage?: string) => Promise<void>; laeuft: string;
}) {
  const a = stand.admin!;
  const l = a.lobby;
  const [schluessel, setSchluessel] = useState('');
  // Wie Fortnites Dialog (4-16 Zeichen) und lib/lobbyAuftraege.mjs schluesselPruefen: ein falscher Schluessel geht gar nicht erst raus.
  const keyFalsch = schluessel !== '' && !/^[A-Za-z0-9_-]{4,16}$/.test(schluessel.trim());
  const [modus, setModus] = useState(l.modus);
  const [fristen, setFristen] = useState(l.fristen);
  const [regeln, setRegeln] = useState(l.regeln);
  const [befoerdern, setBefoerdern] = useState(!l.ohneBefoerdern);
  const geaendert = modus !== l.modus || regeln !== l.regeln || befoerdern === l.ohneBefoerdern || JSON.stringify(fristen) !== JSON.stringify(l.fristen);
  const alle = useMemo(() => Object.fromEntries(a.anmeldungen.map((x) => [x.id, x])), [a.anmeldungen]);
  const teams = stand.modus ? teamsBilden(alle, stand.modus as Modus).filter((t) => a.auswahl.includes(t.schluessel)) : [];
  const handVon = (t: (typeof teams)[number]) => t.spieler.map((s) => ({ s, h: l.haende[s.id] })).filter((x) => x.h).sort((x, y) => x.h.zeit - y.h.zeit)[0] ?? null;
  const mitHand = teams.filter((t) => handVon(t) && !OFFEN.has(l.auftraege[t.schluessel]?.zustand ?? ''));
  const laufend = teams.filter((t) => OFFEN.has(l.auftraege[t.schluessel]?.zustand ?? '')).length;
  const dienst = l.dienst;
  const vor = l.vorfreunde ?? {};
  const vorZahl = teams.flatMap((t) => t.spieler).reduce((z, s) => { const v = vor[epicNorm(s.epicId)]; z[v?.zustand ?? 'fehlt'] = (z[v?.zustand ?? 'fehlt'] ?? 0) + 1; z.alle += 1; return z; }, { alle: 0 } as Record<string, number>);

  // Live: alle 3 s, solange Auftraege laufen oder Haende oben sind.
  useEffect(() => {
    if (!laufend && !mitHand.length) return;
    const u = setInterval(() => { if (document.visibilityState === 'visible') void neu(); }, 3000);
    return () => clearInterval(u);
  }, [laufend, mitHand.length, neu]);

  const reihen = [...teams].sort((x, y) => {
    const rang = (t: typeof x) => (handVon(t) && !l.auftraege[t.schluessel] ? 0 : OFFEN.has(l.auftraege[t.schluessel]?.zustand ?? '') ? 1 : l.auftraege[t.schluessel] ? 2 : 3);
    return rang(x) - rang(y) || x.nr - y.nr;
  });

  return (
    <div className="mt-6 rounded-xl border border-amber-400/30 bg-zinc-950/60 p-4">
      <div className="flex flex-wrap items-baseline gap-3">
        <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-amber-300">4 · Lobby bots (cup day)</h3>
        <span className="text-[11px] text-slate-500">{l.modus === 'eigen'
          ? "raise hand → dispatch → bot: friend request, its own party with key, invite, promote leader, leave"
          : `raise hand → dispatch → bot asks to join the team's party${l.ohneBefoerdern ? '' : ', leader promotes it'}, sets key, hands leader back, leaves`}</span>
      </div>

      <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
        {!dienst && <span className="rounded-full border border-rose-500/50 px-3 py-1 text-rose-300">Lobby service not reachable</span>}
        {dienst && !dienst.aktiv && <span className="rounded-full border border-amber-400/50 px-3 py-1 text-amber-200">Not active: {dienst.grund}</span>}
        {dienst?.bots.map((b) => (
          <span key={b.nr} className="rounded-full border border-zinc-700 px-3 py-1 text-slate-300" title={b.fehler ?? ''}>
            Bot {b.nr} {b.name ? <b className="text-slate-100">{b.name}</b> : null} · <span className={BOT[b.zustand]?.farbe ?? 'text-slate-300'}>{b.zustand === 'bereit' ? (b.frei ? 'ready' : 'busy') : BOT[b.zustand]?.text ?? b.zustand}</span> · {b.freunde} friends
          </span>
        ))}
        {dienst?.aktiv && <span className="rounded-full border border-zinc-800 px-3 py-1 text-slate-500">queue {dienst.warteschlange} · running {dienst.laufend}</span>}
      </div>
      {teams.length > 0 && (
        <p className="mt-2 text-[11px] text-slate-400" title="Each selected team gets one bot; it sends the friend requests right after the selection, spread out. On cup day dispatch uses that bot - no friend request needed.">
          Pre-friending: <b className="text-emerald-300">{vorZahl.ja ?? 0}/{vorZahl.alle} friends</b>
          {vorZahl.anfrage ? <> · <span className="text-sky-300">{vorZahl.anfrage} request pending</span></> : null}
          {vorZahl.wartet ? <> · {vorZahl.wartet} queued</> : null}
          {(vorZahl.nein ?? 0) + (vorZahl.voll ?? 0) ? <> · <span className="text-rose-300">{(vorZahl.nein ?? 0) + (vorZahl.voll ?? 0)} failed (they add the bot themselves)</span></> : null}
          {vorZahl.fehlt ? <> · {vorZahl.fehlt} not with the lobby service yet</> : null}
        </p>
      )}

      {teams.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className={knopf} disabled={!!laeuft} onClick={() => void tu('freund-erinnern', {}, "Send a reminder to every selected player who is not friends with their bot yet? (once per player)")}>Remind players who aren&apos;t friends yet</button>
          <button type="button" className={knopf} disabled={!!laeuft} title={`sent to ${l.ergebnisGesendet} so far`} onClick={() => void tu('ergebnis', {}, 'Send "Follow your results" (leaderboard button) to all selected players? Once per player.')}>Send &quot;track your results&quot;</button>
          <button type="button" className={knopf} disabled={!!laeuft} title={`sent to ${l.endeGesendet} so far`} onClick={() => void tu('ende', {}, 'Send "Event finished" (final leaderboard) to all selected players? Once per player.')}>Send &quot;event finished&quot;</button>
          <button type="button" className={`${knopf} hover:border-rose-400 hover:text-rose-300`} disabled={!!laeuft} onClick={() => void tu('bot-freunde-aufraeumen', {}, 'After the cup: the bots remove their friendships with all cup players (frees space under Epic\'s 1000-friend limit). Players need a new friend request for the next cup. Continue?')}>Clean up bot friends</button>
        </div>
      )}

      <details className="mt-4 rounded-lg border border-zinc-800 px-3 py-2 text-xs text-slate-300">
        <summary className="cursor-pointer font-semibold text-slate-200">Lobby bot settings · {l.modus === 'eigen' ? "bot's own party" : "join the team's party"} · {l.fristen.beitritt}s per step</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1">How the bot brings the key
            <select value={modus} onChange={(e) => setModus(e.target.value as typeof modus)} className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5">
              <option value="beitritt">Join the team&apos;s party (like Yunite) - default</option>
              <option value="eigen">Bot&apos;s own party - team accepts its invite (fallback)</option>
            </select>
          </label>
          <label className="flex items-start gap-2 pt-5">
            <input type="checkbox" checked={befoerdern} onChange={(e) => setBefoerdern(e.target.checked)} className="mt-0.5 accent-amber-400" disabled={modus === 'eigen'} />
            <span>Party leader must promote the bot (&quot;Promote to Party Leader&quot;). Epic lets only the leader set the key - untick only after the probe shows &quot;without promotion: POSSIBLE&quot;.</span>
          </label>
          <div className="flex flex-wrap gap-3 sm:col-span-2">
            {(['freund', 'beitritt', 'leiter'] as const).map((k) => (
              <label key={k} className="flex items-center gap-1.5">{k === 'freund' ? 'Friend request' : k === 'beitritt' ? 'Join request' : 'Promote'} (s)
                <input type="number" min={10} max={600} value={fristen[k]} onChange={(e) => setFristen({ ...fristen, [k]: Number(e.target.value) })} className="w-16 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1" />
              </label>
            ))}
          </div>
          <label className="flex flex-col gap-1 sm:col-span-2">Rules in the &quot;Key is set - ready up&quot; message (Discord markdown: **bold**, - lists, &gt; quotes, links)
            <textarea value={regeln} onChange={(e) => setRegeln(e.target.value)} rows={4} maxLength={1500} className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 font-mono" placeholder={'**Zone rules**\n- No fighting before zone 3\nReport griefers in #cup-support with video.'} />
          </label>
        </div>
        <button type="button" className={`${knopf} mt-3`} disabled={!!laeuft || !geaendert} onClick={() => void tu('lobby-einstellen', { modus, fristen, regeln, ohneBefoerdern: !befoerdern })}>Save lobby settings</button>
      </details>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input type="password" autoComplete="off" value={schluessel} onChange={(e) => setSchluessel(e.target.value)} maxLength={16}
          placeholder={l.schluesselGesetzt ? 'Key saved ✓ - type a new one to change' : 'Custom matchmaking key (4-16)'}
          className="min-w-0 flex-1 rounded-full border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-slate-200 sm:max-w-xs" />
        <button type="button" className={`${knopf} border-amber-400/60 text-amber-300`} disabled={!!laeuft || keyFalsch || (!schluessel && !l.schluesselGesetzt) || !mitHand.length}
          onClick={() => void tu('lobby', { schluessel, nur: 'haende' }).then(() => setSchluessel(''))}>
          {laeuft === 'lobby' ? 'Sending…' : `Dispatch raised hands (${mitHand.length})`}
        </button>
        <button type="button" className={knopf} disabled={!!laeuft || keyFalsch || (!schluessel && !l.schluesselGesetzt) || !teams.length}
          onClick={() => void tu('lobby', { schluessel, nur: 'alle' }, `Send all ${teams.length} selected teams to the lobby bots? Teams already running are skipped.`).then(() => setSchluessel(''))}>
          Dispatch all selected ({teams.length})
        </button>
      </div>
      {keyFalsch && <p className="mt-1 text-[11px] text-rose-400">Custom key: 4-16 characters (letters, digits, - or _) - same limit as Fortnite.</p>}
      <p className="mt-1 text-[11px] text-slate-500">The key is only sent to the lobby bots - players never see it. New game, new key: type it and dispatch again.</p>

      {!teams.length && <p className="mt-3 text-sm text-slate-500">Close the vote first - then the selected teams show up here.</p>}
      <ol className="mt-3 divide-y divide-zinc-800 text-sm">
        {reihen.map((t) => {
          const auftrag = l.auftraege[t.schluessel];
          const hand = handVon(t);
          const z = auftrag ? (auftrag.zustand === 'fertig' && auftrag.grund ? { text: 'Done (partly)', farbe: 'border-amber-400/60 text-amber-200' } : ZUSTAND[auftrag.zustand] ?? ZUSTAND.fehler) : null;
          return (
            <li key={t.schluessel} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <span className="w-8 tabular-nums text-slate-500">#{t.nr}</span>
              <span className="w-28 shrink-0 text-[11px]">
                {hand ? <span className="text-amber-300" title={new Date(hand.h.zeit).toLocaleTimeString()}>✋ {hand.h.quelle === 'discord' ? 'Discord' : 'site'} {new Date(hand.h.zeit).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span> : <span className="text-slate-600">no hand</span>}
              </span>
              <span className="flex flex-1 flex-wrap gap-x-3 gap-y-1">
                {auftrag
                  ? auftrag.mitglieder.map((m) => <Mitglied key={m.epicId} m={m} leiter={(auftrag.neuerLeiter ?? auftrag.leiter) === m.epicId} />)
                  : t.spieler.map((s) => {
                    const v = vor[epicNorm(s.epicId)];
                    const h = l.freundHinweise[s.id] ?? {};
                    const blockiert = v?.zustand === 'nein' && v.grund === 'does not accept friend requests';
                    const text = blockiert
                      ? `✗ requests blocked${h.blockiert ? ` – asked player to add ${v.botName ?? 'the bot'} (${h.blockiert.art})` : ''}`
                      : `${VOR[v?.zustand ?? '']?.text ?? v?.zustand ?? ''}${v?.botName ? ` · ${v.botName}` : ''}${v?.zustand === 'anfrage' && h.gesendet ? ` · told (${h.gesendet.art})` : ''}`;
                    return (
                      <span key={s.id} className="inline-flex items-center gap-1.5" title={v?.grund ?? ''}>
                        <b className="text-slate-100">{s.epic}</b>
                        {v && <span className={`text-[11px] ${VOR[v.zustand]?.farbe ?? 'text-slate-500'}`}>{text}</span>}
                      </span>
                    );
                  })}
              </span>
              {z && (
                <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${z.farbe}`} title={zustandText(auftrag)}>
                  {auftrag?.zustand === 'leiter' && auftrag.modus === 'beitritt' && !auftrag.rueckfall ? 'Key set - handing leader back' : z.text}{auftrag?.grund ? `: ${auftrag.grund}` : ''}{auftrag?.botName ? ` · ${auftrag.botName}` : ''}
                </span>
              )}
              {auftrag && <Schritte a={auftrag} />}
              {auftrag && OFFEN.has(auftrag.zustand) && (
                <button type="button" className="text-[11px] text-slate-500 hover:text-rose-400" disabled={!!laeuft} onClick={() => void tu('lobby-abbrechen', { team: t.schluessel }, 'Cancel this lobby request?')}>cancel</button>
              )}
              {auftrag && !OFFEN.has(auftrag.zustand) && (
                <button type="button" className="text-[11px] text-slate-500 hover:text-amber-300" disabled={!!laeuft || keyFalsch || (!schluessel && !l.schluesselGesetzt)} onClick={() => void tu('lobby', { schluessel, nur: [t.schluessel] })}>send again</button>
              )}
              {hand && <button type="button" className="text-[11px] text-slate-600 hover:text-slate-300" disabled={!!laeuft} onClick={() => void tu('hand-runter', { id: hand.s.id })}>lower hand</button>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
