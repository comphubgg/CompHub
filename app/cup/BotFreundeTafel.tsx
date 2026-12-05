'use client';

import { useCallback, useEffect, useState } from 'react';
import type { LobbyBotFreunde } from '@/lib/lobbyDienst';

/*
 * Admin auf /cup: die Freunde, die die Lobby-Bots fuer Events geschlossen haben, und wann jeder Bot sie von selbst wieder entfernt
 * (lib/lobbyFreunde.mjs: 2 h nach dem Event, ohne Event 24 h nach der Freundschaft; nie, solange der Spieler mit dem Bot noch ein Event hat).
 * "Remove now" loest die Freundschaft in den naechsten Minuten (verteilt), "Keep" nimmt sie aus der Liste (nie automatisch entfernen).
 * Sichtbar auch, solange der Cup offline ist (Creator-Sessions, Proben).
 */

const GRUND: Record<string, string> = {
  vorfreund: 'pre-friend (cup / session)', auftrag: 'dispatch', probe: 'probe', altbestand: 'older friend (before tracking)',
};
const knopf = 'rounded-full border border-zinc-700 bg-zinc-950 px-2.5 py-0.5 text-[11px] font-bold text-slate-200 transition disabled:opacity-40';

function wann(ms: number | null): string {
  if (ms === null) return 'stays for now';
  const d = ms - Date.now();
  const zeit = new Date(ms).toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  if (d <= 0) return `due now (${zeit})`;
  const h = Math.floor(d / 3_600_000);
  const m = Math.round((d % 3_600_000) / 60_000);
  return `${zeit} (in ${h ? `${h} h ` : ''}${m} min)`;
}

export default function BotFreundeTafel() {
  const [d, setD] = useState<(LobbyBotFreunde & { ok: boolean; text?: string }) | null>(null);
  const [meldung, setMeldung] = useState('');
  const [laeuft, setLaeuft] = useState('');

  const laden = useCallback(async () => {
    try {
      const r = await fetch('/api/admin/lobby-bots', { credentials: 'include', cache: 'no-store' });
      setD(await r.json());
    } catch (e) { setMeldung(`⚠ ${(e as Error).message}`); }
  }, []);
  useEffect(() => {
    // Der Zustand aendert sich erst nach dem Abruf (await), nicht synchron im Effekt.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void laden();
    const u = setInterval(() => { if (document.visibilityState === 'visible') void laden(); }, 30_000);
    return () => clearInterval(u);
  }, [laden]);

  const tu = async (bot: number, epicId: string, was: 'jetzt' | 'behalten', frage: string) => {
    if (!window.confirm(frage)) return;
    setLaeuft(`${bot}:${epicId}`); setMeldung('');
    try {
      const r = await fetch('/api/admin/lobby-bots', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bot, epicId, was }),
      });
      const j = await r.json().catch(() => ({}));
      setMeldung(`${j?.ok ? '✓' : '⚠'} ${j?.text ?? r.status}`);
      await laden();
    } finally { setLaeuft(''); }
  };

  const summe = d?.bots?.reduce((z, b) => z + b.liste.length, 0) ?? 0;
  return (
    <details className="mt-6 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4" open={summe > 0}>
      <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.16em] text-amber-300">
        Lobby bot friends · auto-remove {d?.ok ? <span className="ml-2 font-normal normal-case tracking-normal text-slate-400">{summe} tracked</span> : null}
      </summary>
      <p className="mt-2 text-[11px] text-slate-400">
        Each bot removes the players it befriended for a cup, session or probe by itself: 2 h after the event ended, or 24 h after the friendship if
        there is no event. Never while the player still has an event with that bot. Removals are spread out (one per bot per minute at most).
        Other friends of the bot accounts are never touched.
      </p>
      {!d && <p className="mt-2 text-xs text-slate-500">Loading…</p>}
      {d && !d.ok && <p className="mt-2 text-xs text-rose-300">{d.text ?? 'Lobby service not reachable.'}</p>}
      {d?.ok && !d.termineFrisch && (
        <p className="mt-2 text-[11px] text-amber-200">No event times from the site in the last 30 min - pre-friends of cup/sessions wait until they arrive (probes and older friends are not affected).</p>
      )}
      {meldung && <p className="mt-2 text-xs text-slate-200">{meldung}</p>}
      {d?.ok && d.bots.map((b) => (
        <div key={b.nr} className="mt-3">
          <p className="text-xs text-slate-300">Bot {b.nr} <b className="text-slate-100">{b.name ?? '?'}</b> · {b.freunde} friends · {b.liste.length} tracked</p>
          {b.liste.length > 0 && (
            <div className="mt-1 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-[11px] text-slate-300">
                <thead className="text-slate-500">
                  <tr><th className="py-1 pr-2">Player</th><th className="pr-2">Why</th><th className="pr-2">Friends since</th><th className="pr-2">Planned removal</th><th /></tr>
                </thead>
                <tbody>
                  {b.liste.map((f) => (
                    <tr key={f.epicId} className="border-t border-zinc-800/70 align-top">
                      <td className="py-1 pr-2"><span className="text-slate-100">{f.name || '—'}</span> <span className="text-slate-500">{f.epicId.slice(0, 8)}…</span></td>
                      <td className="pr-2">{GRUND[f.grund] ?? f.grund}{f.quelle && f.grund !== 'probe' ? <span className="text-slate-500"> · {f.quelle}</span> : null}</td>
                      <td className="pr-2">{new Date(f.seit).toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                      <td className="pr-2" title={f.warum}>
                        <span className={f.faellig ? 'text-amber-200' : f.ab === null ? 'text-emerald-300' : ''}>{wann(f.ab)}</span>
                        <span className="block text-slate-500">{f.warum}</span>
                        {f.fehler && <span className="block text-rose-300">last try: {f.fehler}</span>}
                      </td>
                      <td className="whitespace-nowrap py-1">
                        <button type="button" className={`${knopf} hover:border-rose-400 hover:text-rose-300`} disabled={!!laeuft}
                          onClick={() => void tu(b.nr, f.epicId, 'jetzt', `Bot ${b.nr} removes ${f.name || 'this player'} as a friend within the next minutes. Continue?`)}>Remove now</button>{' '}
                        <button type="button" className={`${knopf} hover:border-emerald-400 hover:text-emerald-300`} disabled={!!laeuft}
                          onClick={() => void tu(b.nr, f.epicId, 'behalten', `Keep ${f.name || 'this player'} as a friend of bot ${b.nr}? The bot will never remove this friend automatically.`)}>Keep</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}
    </details>
  );
}
