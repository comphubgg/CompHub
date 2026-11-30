'use client';

import { useEffect, useState } from 'react';

/*
 * Discord · Connect account - die Kategorie CONNECT ACCOUNT (lib/discordVerbinden, app/api/admin/discord-verbinden) - auf /admin/accounts neben "Server einrichten".
 * Die Cup-Verwaltung (/cup) verlinkt hierher (#discord-connect).
 */

interface Stand { gepostet: boolean; kategorie: string | null; altKanal: boolean; emojis: string[]; spitzname: boolean; streamerRolle: boolean; abgleich: { zeit: string; text: string } | null }

const knopf = 'rounded-lg border border-zinc-800 px-3 py-1.5 text-[11px] text-slate-300 transition hover:border-sky-500 hover:text-sky-300 disabled:cursor-not-allowed disabled:opacity-40';

export default function DiscordVerbinden() {
  const [stand, setStand] = useState<Stand | null>(null);
  const [laeuft, setLaeuft] = useState<string | null>(null);
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let aus = false;
    fetch('/api/admin/discord-verbinden', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (!aus && j?.ok) setStand(j as Stand); })
      .catch(() => null);
    return () => { aus = true; };
  }, []);

  async function tu(was: string, extra: Record<string, unknown> = {}) {
    setLaeuft(was); setMeldung(null);
    try {
      const r = await fetch('/api/admin/discord-verbinden', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ was, ...extra }),
      });
      const j = await r.json().catch(() => ({}));
      setMeldung({ ok: Boolean(j?.ok), text: String(j?.text ?? j?.fehler ?? `HTTP ${r.status}`) });
      if (typeof j?.gepostet === 'boolean') setStand({ gepostet: j.gepostet, kategorie: j.kategorie ?? null, altKanal: Boolean(j.altKanal), emojis: Array.isArray(j.emojis) ? j.emojis : [], spitzname: Boolean(j.spitzname), streamerRolle: Boolean(j.streamerRolle), abgleich: j.abgleich ?? null });
    } catch (e) {
      setMeldung({ ok: false, text: (e as Error).message });
    } finally { setLaeuft(null); }
  }

  return (
    <div id="discord-connect" className="scroll-mt-24">
      <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">Discord · Connect account</div>
      <p className="mt-1 text-[10px] leading-relaxed text-slate-600">
        A category &quot;🔗 CONNECT ACCOUNT&quot; below the welcome category, one read-only channel per topic: #comphub-account (role &quot;CompHub Account&quot;),
        #epic-games (role &quot;Verified&quot;), #twitch (role &quot;Streamer&quot;), #my-account and #stats (the existing #check-stats is moved in, not duplicated).
        Rebuilding edits the posts in place; the old single channel{stand?.altKanal ? ' (still there)' : ''} is deleted - only the one the bot stored.
        The bot needs &quot;Manage Roles&quot; with its role above those three, and &quot;Manage Channels&quot;.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className={knopf} disabled={!!laeuft} onClick={() => void tu('emojis')}>
          {laeuft === 'emojis' ? 'Uploading …' : `Upload brand emojis${stand?.emojis.length ? ` (${stand.emojis.length}/3)` : ''}`}
        </button>
        <button type="button" className={knopf} disabled={!!laeuft} onClick={() => void tu('posten')}>
          {laeuft === 'posten' ? 'Building …' : 'Rebuild connect category'}
        </button>
        <button type="button" className={knopf} disabled={!!laeuft} onClick={() => void tu('pruefen')}>{laeuft === 'pruefen' ? 'Checking …' : 'Check bot permissions'}</button>
        <button type="button" className={knopf} disabled={!!laeuft} onClick={() => void tu('sync')}>{laeuft === 'sync' ? 'Syncing … (up to 4 min)' : 'Sync roles'}</button>
        <button type="button" className={knopf} disabled={!!laeuft} onClick={() => void tu('befehle')}>{laeuft === 'befehle' ? 'Registering …' : 'Register commands'}</button>
      </div>
      <div className="mt-2 flex flex-wrap gap-4">
        <label className="flex items-center gap-2 text-[11px] text-slate-400">
          <input type="checkbox" className="accent-sky-500" checked={stand?.streamerRolle ?? true} disabled={!!laeuft || !stand}
            onChange={(e) => void tu('streamer', { an: e.target.checked })} />
          Give the &quot;Streamer&quot; role when someone links Twitch
        </label>
        <label className="flex items-center gap-2 text-[11px] text-slate-400">
          <input type="checkbox" className="accent-sky-500" checked={stand?.spitzname ?? false} disabled={!!laeuft || !stand}
            onChange={(e) => void tu('spitzname', { an: e.target.checked })} />
          Set server nickname to the Epic name (needs &quot;Manage Nicknames&quot;)
        </label>
      </div>
      {stand?.abgleich && !meldung && (
        <p className="mt-2 text-[10px] text-slate-600">Last role sync {new Date(stand.abgleich.zeit).toLocaleString('en-GB')}: {stand.abgleich.text.split('\n')[1] ?? stand.abgleich.text}</p>
      )}
      {meldung && (
        <pre className={`mt-3 whitespace-pre-wrap rounded-lg border px-3 py-2 text-[11px] ${meldung.ok ? 'border-emerald-900 text-emerald-300/90' : 'border-amber-900 text-amber-300/90'}`}>{meldung.text}</pre>
      )}
    </div>
  );
}
