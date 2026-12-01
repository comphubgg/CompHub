'use client';

/*
 * Match-ID im Twitch-Chat (Betreiber, 1.12.2026) - die Admin-Karte zu lib/twitchMatchId: Bot-Konto verbinden, Streamer eintragen (Twitch-Kanal +
 * Epic-Konten), Modus, an/aus, Probe-Nachricht, Protokoll aller gesendeten Nachrichten. Keine Bestaetigung durch den Streamer - der Admin entscheidet.
 * Texte englisch (Betreiber).
 */

import { useCallback, useEffect, useState } from 'react';
import SeitenKopf from '@/app/components/SeitenKopf';

interface Chat { folgen: boolean; folgenMin: number; langsamSek: number; abo: boolean; emotes: boolean }
interface Streamer {
  id: string; kanal: string; kanalId: string; name: string; epicIds: string[]; epicNamen: Array<string | null>;
  an: boolean; immer: boolean; aufAnfrage: boolean; ankuendigung: boolean; wer: 'mods' | 'alle'; quelle: 'spieler' | 'cup'; cup: { regionen: string[]; runden: 'finale' | 'alle' }; modus: 'turniere' | 'br'; pausiert: { grund: string; seit: string } | null; chat: Chat | null;
}
interface Log { zeit: string; kanal: string; matchId: string | null; grund: string; ok: boolean; info?: string; text?: string }
interface CupZeile { titel: string; region: string; windowId: string; zaehlt: boolean; eineLobby: boolean | null; grund: string | null; spiel: number | null; matchId: string | null }
interface Daten { ok: boolean; error?: string; aktiv: boolean; erlaubt: string[]; cupEin: string[]; cupAus: string[]; regionen: string[]; cups: CupZeile[] | null; bot: { login: string; scopesOk: boolean; problem?: string | null } | null; streamer: Streamer[]; log: Log[] }

const GRUND: Record<string, string> = { erste: 'new match', zweite: '+5 min repeat', test: 'test', anfrage: 'on request', ankuendigung: 'pre-cup' };
const zeit = (iso: string) => new Date(iso).toLocaleString([], { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });

export default function MatchIdChatSeite() {
  const [d, setD] = useState<Daten | null>(null);
  const [fehler, setFehler] = useState('');
  const [hinweis, setHinweis] = useState('');
  const [laeuft, setLaeuft] = useState('');
  const [kanal, setKanal] = useState('');
  const [epic, setEpic] = useState('');
  const [quelle, setQuelle] = useState<'cup' | 'spieler'>('cup');
  const [regionen, setRegionen] = useState<string[]>(['EU']);
  const [runden, setRunden] = useState<'finale' | 'alle'>('finale');
  const [cupEin, setCupEin] = useState<string | null>(null);
  const [cupAus, setCupAus] = useState<string | null>(null);
  const [erlaubt, setErlaubt] = useState<string | null>(null);

  const laden = useCallback(async () => {
    try {
      const r = await fetch('/api/admin/match-id-chat', { cache: 'no-store' });
      const j = await r.json() as Daten;
      if (!j.ok) { setFehler(j.error ?? `HTTP ${r.status}`); return; }
      setD(j); setFehler('');
    } catch { setFehler('Could not load.'); }
  }, []);

  useEffect(() => {
    const start = setTimeout(() => {
      const p = new URLSearchParams(window.location.search);
      if (p.get('bot') === 'verbunden') setHinweis('Bot account connected.');
      if (p.get('fehler')) setFehler('The bot account could not be connected - try again.');
      void laden();
    }, 0);
    const t = setInterval(() => { void laden(); }, 20_000);
    return () => { clearTimeout(start); clearInterval(t); };
  }, [laden]);

  async function senden(body: Record<string, unknown>, schluessel: string, erfolg?: string) {
    setLaeuft(schluessel); setHinweis('');
    try {
      const r = await fetch('/api/admin/match-id-chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json() as Daten;
      if (j.streamer) setD(j);
      if (!j.ok) setFehler(j.error ?? `HTTP ${r.status}`);
      else { setFehler(''); if (erfolg) setHinweis(erfolg); }
      return j.ok;
    } catch { setFehler('No answer from the server.'); return false; } finally { setLaeuft(''); }
  }

  async function hinzufuegen(e: React.FormEvent) {
    e.preventDefault();
    const ok = await senden({ aktion: 'eintragen', kanal, epic: epic.split(/[,\n]/).map((x) => x.trim()).filter(Boolean), modus: 'turniere', quelle, regionen, runden }, 'neu', 'Saved.');
    if (ok) { setKanal(''); setEpic(''); }
  }

  const knopf = 'rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50';

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 text-slate-200">
      <SeitenKopf className="mb-6" marke="Live" titel="Match-ID chat"
        text="Posts a streamer's match ID into his Twitch chat - automatically (immediately + again after 5 min, optional short pre-cup note) and/or when a mod types !matchid. The bot is a normal chatter: the streamer does nothing." />

      {d && (
        <section className={`mb-5 flex flex-wrap items-center gap-3 rounded-2xl border p-4 ${d.aktiv ? 'border-emerald-500/40 bg-emerald-500/[0.06]' : 'border-amber-500/50 bg-amber-500/10'}`}>
          <span className={`text-sm font-bold ${d.aktiv ? 'text-emerald-300' : 'text-amber-300'}`}>{d.aktiv ? 'Bot active' : 'Bot paused - nothing is sent anywhere'}</span>
          <button type="button" disabled={!!laeuft} onClick={() => senden({ aktion: 'allgemein', aktiv: !d.aktiv }, 'aktiv', d.aktiv ? 'Bot paused.' : 'Bot active.')}
            className={`ml-auto ${knopf} ${d.aktiv ? 'bg-amber-500 text-zinc-950 hover:bg-amber-400' : 'bg-emerald-600 text-white hover:bg-emerald-500'}`}>
            {d.aktiv ? 'Pause bot' : 'Activate bot'}
          </button>
        </section>
      )}

      {fehler && <p className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{fehler}</p>}
      {hinweis && <p className="mb-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">{hinweis}</p>}

      <section className="mb-5 rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
        <h2 className="text-sm font-bold text-white">1. Twitch bot account</h2>
        {!d ? <p className="mt-2 text-sm text-slate-400">Loading …</p> : d.bot ? (
          <p className="mt-2 text-sm text-slate-300">
            Connected as <b className="text-white">{d.bot.login}</b> · {d.bot.problem ? <span className="text-rose-400">{d.bot.problem}</span>
              : d.bot.scopesOk ? <span className="text-emerald-400">scopes ok</span> : <span className="text-rose-400">chat scope missing - reconnect</span>}
          </p>
        ) : <p className="mt-2 text-sm text-amber-300">Not connected yet - messages cannot be sent.</p>}
        <p className="mt-2 text-xs text-slate-400">
          Log in to Twitch as the bot account first (twitch.tv in this browser - not your own channel), then click the button. Twitch asks for the account
          and the permissions (read/send chat). The token stays on the server and renews itself.
        </p>
        <a href="/api/twitch-bot/verbinden?zurueck=match-id-chat" className="mt-3 inline-block rounded-lg bg-violet-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-violet-400">
          {d?.bot ? 'Reconnect Twitch bot account' : 'Connect Twitch bot account'}
        </a>
      </section>

      <section className="mb-5 rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
        <h2 className="text-sm font-bold text-white">Allowed Twitch users for !matchid</h2>
        <p className="mt-1 text-xs text-slate-400">Besides the streamer, his mods and VIPs, these Twitch logins may use !matchid in every channel (comma-separated).</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <input value={erlaubt ?? (d?.erlaubt ?? []).join(', ')} onChange={(e) => setErlaubt(e.target.value)} placeholder="e.g. yourlogin, friend2"
            className="min-w-[240px] flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-violet-500" />
          <button type="button" disabled={!!laeuft || erlaubt === null} onClick={async () => { if (await senden({ aktion: 'allgemein', erlaubt: (erlaubt ?? '').split(/[,\s]+/).filter(Boolean) }, 'erlaubt', 'Saved.')) setErlaubt(null); }}
            className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-400 disabled:opacity-50">Save</button>
        </div>
      </section>

      <section className="mb-5 rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
        <h2 className="text-sm font-bold text-white">2. Add a streamer</h2>
        <form onSubmit={hinzufuegen} className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto_1.4fr_auto]">
          <input value={kanal} onChange={(e) => setKanal(e.target.value)} placeholder="Twitch channel (e.g. bugha)" required
            className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-violet-500" />
          <select value={quelle} onChange={(e) => setQuelle(e.target.value as 'cup' | 'spieler')} className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm">
            <option value="cup">Source: Cup (no players needed)</option>
            <option value="spieler">Source: Players</option>
          </select>
          {quelle === 'spieler' ? (
            <input value={epic} onChange={(e) => setEpic(e.target.value)} placeholder="Epic account ID(s), comma-separated (empty = linked account)"
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-violet-500" />
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
              {(d?.regionen ?? ['EU']).map((r) => (
                <label key={r} className="flex items-center gap-1">
                  <input type="checkbox" checked={regionen.includes(r)} onChange={(e) => setRegionen((l) => (e.target.checked ? [...l, r] : l.filter((x) => x !== r)))} />{r}
                </label>
              ))}
              <select value={runden} onChange={(e) => setRunden(e.target.value as 'finale' | 'alle')} className="rounded border border-zinc-700 bg-zinc-950 px-1.5 py-1">
                <option value="finale">Finals only (single lobby)</option>
                <option value="alle">All rounds</option>
              </select>
            </div>
          )}
          <button type="submit" disabled={laeuft === 'neu'} className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-400 disabled:opacity-50">
            {laeuft === 'neu' ? 'Saving …' : 'Add'}
          </button>
        </form>
        <p className="mt-2 text-xs text-slate-400">
          Source &quot;Cup&quot;: the match ID of the running game in a matching cup window (regions, finals = one lobby, big cups only - see &quot;Cup types&quot; below);
          only posted when it is unambiguous. It comes from any Epic friend of the bot &quot;comphub.&quot; in that final (already on the warm-up island) or from
          Epic&apos;s live leaderboard after the first elimination. Source &quot;Players&quot;: first Epic account = the streamer&apos;s own, teammates after it.
        </p>
      </section>

      <section className="mb-5 rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
        <h2 className="text-sm font-bold text-white">Streamers</h2>
        {!d?.streamer.length ? <p className="mt-2 text-sm text-slate-400">None yet.</p> : (
          <ul className="mt-3 divide-y divide-zinc-800">
            {d.streamer.map((s) => (
              <li key={s.id} className="py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <a href={`https://twitch.tv/${s.kanal}`} target="_blank" rel="noreferrer" className="font-semibold text-white hover:underline">{s.name || s.kanal}</a>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${s.pausiert ? 'bg-rose-500/20 text-rose-300' : s.an ? 'bg-emerald-500/20 text-emerald-300' : 'bg-zinc-700 text-slate-300'}`}>
                    {s.pausiert ? 'paused' : s.an ? 'on' : 'off'}
                  </span>
                  <span className="text-xs text-slate-400">
                    {s.quelle === 'cup' ? `Cup: ${s.cup.regionen.join(', ')} · ${s.cup.runden === 'finale' ? 'finals only' : 'all rounds'}`
                      : `Epic: ${s.epicIds.map((id, i) => s.epicNamen[i] ?? id.slice(0, 8)).join(', ')} · ${s.modus === 'br' ? 'all BR' : 'tournaments'}`}
                  </span>
                  <div className="ml-auto flex flex-wrap gap-1.5">
                    <button type="button" disabled={!!laeuft} onClick={() => senden({ aktion: 'schalten', id: s.id, an: !s.an }, s.id)}
                      className={`${knopf} ${s.an ? 'bg-zinc-700 text-white hover:bg-zinc-600' : 'bg-emerald-600 text-white hover:bg-emerald-500'}`}>{s.an ? 'Disable' : 'Enable'}</button>
                    <button type="button" disabled={!!laeuft} onClick={() => { if (confirm(`This posts "CompHub bot connected." in ${s.kanal}'s chat - continue?`)) void senden({ aktion: 'test', id: s.id }, `t${s.id}`, `Test message sent to ${s.kanal}.`); }}
                      className={`${knopf} bg-violet-600 text-white hover:bg-violet-500`}>{laeuft === `t${s.id}` ? 'Sending …' : 'Send test message'}</button>
                    {s.pausiert && <button type="button" disabled={!!laeuft} onClick={() => senden({ aktion: 'schalten', id: s.id, fortsetzen: true }, s.id)}
                      className={`${knopf} bg-amber-500 text-zinc-950 hover:bg-amber-400`}>Resume</button>}
                    <button type="button" disabled={!!laeuft} onClick={() => { if (confirm(`Remove ${s.kanal}?`)) void senden({ aktion: 'schalten', id: s.id, loeschen: true }, s.id); }}
                      className={`${knopf} bg-zinc-800 text-rose-300 hover:bg-rose-500/20`}>Remove</button>
                  </div>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-3 text-xs text-slate-400">
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={s.immer} disabled={!!laeuft} onChange={(e) => senden({ aktion: 'schalten', id: s.id, immer: e.target.checked }, s.id)} />
                    Auto-post (immediately + again after 5 min)
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={s.ankuendigung} disabled={!!laeuft || !s.immer} onChange={(e) => senden({ aktion: 'schalten', id: s.id, ankuendigung: e.target.checked }, s.id)} />
                    Pre-cup note
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={s.aufAnfrage} disabled={!!laeuft} onChange={(e) => senden({ aktion: 'schalten', id: s.id, aufAnfrage: e.target.checked }, s.id)} />
                    On request: !matchid / !mid (silent when not in a match, 30 s cooldown)
                  </label>
                  <select value={s.wer} disabled={!!laeuft || !s.aufAnfrage} onChange={(e) => senden({ aktion: 'schalten', id: s.id, wer: e.target.value }, s.id)}
                    className="rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5">
                    <option value="mods">Streamer, mods, VIPs + allowed users</option>
                    <option value="alle">Everyone</option>
                  </select>
                  <select value={s.quelle} disabled={!!laeuft} onChange={(e) => senden({ aktion: 'schalten', id: s.id, quelle: e.target.value }, s.id)}
                    className="rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5">
                    <option value="cup">Source: Cup</option>
                    <option value="spieler" disabled={!s.epicIds.length}>Source: Players</option>
                  </select>
                  {s.quelle === 'cup' && (
                    <>
                      {(d?.regionen ?? []).map((r) => (
                        <label key={r} className="flex items-center gap-1">
                          <input type="checkbox" checked={s.cup.regionen.includes(r)} disabled={!!laeuft}
                            onChange={(e) => senden({ aktion: 'schalten', id: s.id, regionen: e.target.checked ? [...s.cup.regionen, r] : s.cup.regionen.filter((x) => x !== r) }, s.id)} />{r}
                        </label>
                      ))}
                      <select value={s.cup.runden} disabled={!!laeuft} onChange={(e) => senden({ aktion: 'schalten', id: s.id, runden: e.target.value }, s.id)}
                        className="rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5">
                        <option value="finale">Finals only (single lobby)</option>
                        <option value="alle">All rounds (needs players for multi-lobby rounds)</option>
                      </select>
                    </>
                  )}
                  {s.quelle !== 'cup' && <select value={s.modus} disabled={!!laeuft} onChange={(e) => senden({ aktion: 'schalten', id: s.id, modus: e.target.value }, s.id)}
                    className="rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5">
                    <option value="turniere">Tournaments only</option>
                    <option value="br">All Battle Royale</option>
                  </select>}
                  {s.chat && (s.chat.folgen || s.chat.langsamSek > 0 || s.chat.abo || s.chat.emotes) && (
                    <span className="text-amber-300">
                      Chat: {[s.chat.folgen && `follower-only${s.chat.folgenMin ? ` (${s.chat.folgenMin} min)` : ''} - the bot account must follow this channel once: log in as ${d.bot?.login ?? 'the bot account'} on twitch.tv → open twitch.tv/${s.kanal} → click Follow${s.chat.folgenMin ? `, then wait ${s.chat.folgenMin} min` : ''}`,
                        s.chat.langsamSek > 0 && `slow mode ${s.chat.langsamSek}s`, s.chat.abo && 'subscriber-only (bot cannot post)', s.chat.emotes && 'emote-only (bot cannot post)'].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </div>
                {s.pausiert && <p className="mt-1.5 text-xs text-rose-300">Paused since {zeit(s.pausiert.seit)}: {s.pausiert.grund}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mb-5 rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
        <h2 className="text-sm font-bold text-white">Cup types (source &quot;Cup&quot;)</h2>
        <p className="mt-1 text-xs text-slate-400">A cup counts if its title contains an &quot;include&quot; word and no &quot;exclude&quot; word. Never: Ranked Cups, Mobile Cups and brand/skin cups (catalog type).</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <input value={cupEin ?? (d?.cupEin ?? []).join(', ')} onChange={(e) => setCupEin(e.target.value)} title="Include"
            className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs outline-none focus:border-violet-500" />
          <input value={cupAus ?? (d?.cupAus ?? []).join(', ')} onChange={(e) => setCupAus(e.target.value)} title="Exclude"
            className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs outline-none focus:border-violet-500" />
          <button type="button" disabled={!!laeuft || (cupEin === null && cupAus === null)}
            onClick={async () => {
              const teile = (x: string | null) => (x === null ? undefined : x.split(',').map((w) => w.trim()).filter(Boolean));
              if (await senden({ aktion: 'allgemein', cupEin: teile(cupEin), cupAus: teile(cupAus) }, 'cups', 'Saved.')) { setCupEin(null); setCupAus(null); }
            }}
            className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-400 disabled:opacity-50">Save</button>
        </div>
        <p className="mt-1 text-[11px] text-slate-500">Left: include words · right: exclude words (comma-separated).</p>
        <h3 className="mt-4 text-xs font-bold text-slate-300">Live cups right now</h3>
        {!d?.cups?.length ? <p className="mt-1 text-xs text-slate-400">No cup is live.</p> : (
          <div className="mt-1 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-500"><tr><th className="py-1 pr-3">Cup</th><th className="pr-3">Region</th><th className="pr-3">Counts</th><th className="pr-3">One lobby</th><th>Current game</th></tr></thead>
              <tbody>
                {d.cups.map((c) => (
                  <tr key={c.windowId} className="border-t border-zinc-800">
                    <td className="py-1 pr-3">{c.titel}</td>
                    <td className="pr-3">{c.region}</td>
                    <td className={`pr-3 ${c.zaehlt ? 'text-emerald-400' : 'text-slate-500'}`}>{c.zaehlt ? 'yes' : 'no'}</td>
                    <td className="pr-3">{c.eineLobby === null ? '-' : c.eineLobby ? 'yes' : `no (${c.grund === 'mehrere Lobbys' ? 'several lobbies' : 'not proven'})`}</td>
                    <td className="font-mono">{c.matchId ? `Game ${c.spiel}: ${c.matchId}` : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
        <h2 className="text-sm font-bold text-white">Sent messages</h2>
        {!d?.log.length ? <p className="mt-2 text-sm text-slate-400">Nothing sent yet.</p> : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-500"><tr><th className="py-1 pr-3">Time</th><th className="pr-3">Channel</th><th className="pr-3">Why</th><th className="pr-3">Match ID</th><th>Result</th></tr></thead>
              <tbody>
                {d.log.map((l, i) => (
                  <tr key={i} className="border-t border-zinc-800">
                    <td className="py-1 pr-3 whitespace-nowrap text-slate-400">{zeit(l.zeit)}</td>
                    <td className="pr-3">{l.kanal}</td>
                    <td className="pr-3 whitespace-nowrap">{GRUND[l.grund] ?? l.grund}</td>
                    <td className="pr-3 font-mono">{l.matchId ?? '-'}</td>
                    <td className={l.ok ? 'text-emerald-400' : 'text-rose-300'}>{l.ok ? 'sent' : l.info ?? 'not sent'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
