'use client';

import { useMemo, useState } from 'react';
import { teamsBilden, MODI } from '@/lib/cupAnmeldung.mjs';
import type { Auskunft } from './CupSeite';
import LobbyTafel from './LobbyTafel';
import BotFreundeTafel from './BotFreundeTafel';
import DropKarte from '@/app/components/drop/DropKarte';
import SperrlisteTafel from '@/app/components/SperrlisteTafel';

/*
 * Die Tafel des Admins auf /cup (nur wenn /api/comphub-cup admin mitliefert; jede Aktion prueft der Server noch einmal).
 * Ablauf: Aushaenge in die Discord-Kanaele -> bei 500 Followern "close vote & select" -> Auswahl anpassen -> "Notify everyone"
 * -> spaeter Drop-Map-Link und "Unlock cup day".
 */

type Modus = keyof typeof MODI;
const knopf = 'rounded-full border border-zinc-700 bg-zinc-950 px-4 py-2 text-xs font-bold text-slate-200 transition hover:border-amber-400 hover:text-amber-300 disabled:opacity-40';

export default function CupAdmin({ stand, neu }: { stand: Auskunft; neu: () => Promise<void> }) {
  const a = stand.admin!;
  const [meldung, setMeldung] = useState('');
  const [laeuft, setLaeuft] = useState('');
  const [wahl, setWahl] = useState<Modus | ''>('');
  const [karte, setKarte] = useState(a.karte);

  const alle = useMemo(() => Object.fromEntries(a.anmeldungen.map((x) => [x.id, x])), [a.anmeldungen]);
  // Die Zaehlung aller Stimmen (seit 30.11.2026 jedes CompHub-Konto, nicht nur Angemeldete) - vom Server, wie fuer alle.
  const z = stand.stimmen;
  const ansicht: Modus = (stand.modus as Modus | null) ?? (wahl || (z.sieger as Modus | null) || 'duo');
  const teams = teamsBilden(alle, ansicht);
  const geschlossen = stand.phase === 'geschlossen';
  const drin = new Set(a.auswahl);
  const benachrichtigt = a.anmeldungen.filter((x) => x.benachrichtigt).length;

  const tu = async (was: string, extra: Record<string, unknown> = {}, frage?: string) => {
    if (frage && !window.confirm(frage)) return;
    setLaeuft(was); setMeldung('');
    try {
      const r = await fetch('/api/comphub-cup/admin', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ was, ...extra }),
      });
      const j = await r.json().catch(() => ({}));
      setMeldung(`${j?.ok ? '✓' : '⚠'} ${j?.text ?? r.status}`);
      await neu();
    } catch (e) {
      setMeldung(`⚠ ${(e as Error).message}`);
    } finally { setLaeuft(''); }
  };

  return (
    <section className="rounded-2xl border border-sky-500/40 bg-zinc-900/85 p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline gap-3">
        <h2 className="schrift-anzeige text-2xl font-extrabold">Admin</h2>
        <span className="text-xs text-slate-400">only you see this</span>
      </div>
      <p className="mt-2 text-sm text-slate-300">
        {a.anmeldungen.length} registered · votes {Object.entries(z.zahl).map(([m, n]) => `${MODI[m as Modus].name} ${n}`).join(' · ')}
        {geschlossen ? ` · closed: ${MODI[stand.modus as Modus]?.name} · ${a.auswahl.length} selected · ${benachrichtigt} notified` : ' · vote open'}
        {!a.mailDa && ' · email sending is not set up (MAIL_HOST) - no-Discord players only see their status on this page'}
      </p>

      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
          <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">1 · Discord</h3>
          <p className="mt-2 text-xs text-slate-400">Posts (or updates) the texts in every channel of the COMPHUB CUP category and pins them. No ping.{a.discord.length ? ` Posted: ${a.discord.length}/9.` : ''}</p>
          <button type="button" className={`${knopf} mt-3`} disabled={!!laeuft} onClick={() => void tu('kanaele')}>{laeuft === 'kanaele' ? 'Posting…' : 'Post cup channel texts'}</button>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
          <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">2 · 500 reached</h3>
          {!geschlossen ? (
            <>
              <p className="mt-2 text-xs text-slate-400">Closes the vote, fixes the mode and selects by sign-up order. Posts the start in #cup-announcements (@everyone).</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <select value={wahl} onChange={(e) => setWahl(e.target.value as Modus | '')} className="rounded-full border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-slate-200">
                  <option value="">Most votes{z.sieger ? ` (${MODI[z.sieger as Modus].name})` : ' (tie - pick one)'}</option>
                  {(Object.keys(MODI) as Modus[]).map((m) => <option key={m} value={m}>{MODI[m].name}</option>)}
                </select>
                <button type="button" className={`${knopf} border-amber-400/60 text-amber-300`} disabled={!!laeuft}
                  onClick={() => void tu('schliessen', wahl ? { modus: wahl } : {}, 'Close the vote and select now? Players see the result right away.')}>
                  Close vote &amp; select
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="mt-2 text-xs text-slate-400">Adjust the selection below (tick/untick), then notify everyone: Discord DM if linked (else their chat under Chats), otherwise email. Nobody gets the same message twice.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={`${knopf} border-amber-400/60 text-amber-300`} disabled={!!laeuft}
                  onClick={() => void tu('benachrichtigen', {}, `Notify all ${a.anmeldungen.length} registered players now?`)}>{laeuft === 'benachrichtigen' ? 'Sending…' : 'Notify everyone (in / waiting list)'}</button>
                <button type="button" className={knopf} disabled={!!laeuft} onClick={() => void tu('oeffnen', {}, 'Re-open the vote? The selection and the notification marks are cleared.')}>Re-open vote</button>
              </div>
            </>
          )}
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
          <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">3 · Cup day</h3>
          <div className="mt-2 flex gap-2">
            <input value={karte} onChange={(e) => setKarte(e.target.value)} placeholder="Drop map link (thecomphub.com/…)"
              className="min-w-0 flex-1 rounded-full border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-slate-200" />
            <button type="button" className={knopf} disabled={!!laeuft} onClick={() => void tu('einstellen', { karte })}>Save</button>
          </div>
          <a href="/admin/juanito/cup" className={`${knopf} mt-3 mr-2 inline-block`}>Preview cup day (example data)</a>
          <button type="button" className={`${knopf} mt-3`} disabled={!!laeuft}
            onClick={() => void tu('einstellen', { cupTag: !stand.cupTag }, stand.cupTag ? 'Lock the cup-day sections again?' : 'Unlock drop map, statistics, leaderboard and streams for everyone?')}>
            {stand.cupTag ? 'Lock cup-day sections' : 'Unlock cup-day sections'}
          </button>
        </div>
      </div>

      {meldung && <pre className="mt-4 whitespace-pre-wrap rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-3 text-xs text-slate-200">{meldung}</pre>}

      {geschlossen && <LobbyTafel stand={stand} neu={neu} tu={tu} laeuft={laeuft} />}
      {/* Freunde der Lobby-Bots und wann sie wieder entfernt werden - immer (auch ohne Cup: Creator-Sessions, Proben). */}
      <BotFreundeTafel />
      {/* Drop Map des Cups einrichten (auch vor dem Cup-Tag): Formen, Teams setzen, Schloss - derselbe Baustein wie Vorschau und Creator-Sessions. */}
      {stand.drop && (
        <div className="mt-6 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
          <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Drop map {stand.cupTag ? '' : '(players see it once cup day is unlocked)'}</h3>
          <div className="mt-3">
            <DropKarte daten={stand.drop} solo={stand.modus === 'solo'} ansicht="host" laeuft={!!laeuft} host={{
              speichern: async (formen) => { const r = await fetch('/api/comphub-cup/admin', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ was: 'drop-karte', art: 'formen', formen }) }); const j = await r.json().catch(() => null); await neu(); return Boolean(j?.ok); },
              standard: () => tu('drop-karte', { art: 'standard' }),
              sperren: (zu) => tu('drop-karte', { art: 'sperren', gesperrt: zu }),
              teamSetzen: async (team, form) => { await tu('drop-karte', { art: 'team', team, form }); return true; },
              leeren: () => tu('drop-karte', { art: 'leeren' }),
            }} />
          </div>
        </div>
      )}
      <div className="mt-6 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4 text-sm">
        <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-sky-300">Discord · Connect account</h3>
        <p className="mt-1 text-[11px] text-slate-500">Epic verification (role &quot;Verified&quot;), CompHub account, Twitch and stats now live in the general Discord category CONNECT ACCOUNT (#comphub-account, #epic-games, #twitch, #my-account, #stats). Build it, check permissions and sync roles in the general admin.</p>
        <a href="/admin/accounts#discord-connect" className={`${knopf} mt-3 inline-block`}>Open Discord · Connect account</a>
      </div>
      <div className="mt-6">
        <SperrlisteTafel titel="Ban list · CompHub Cup" liste={a.lobby.sperrliste} senden={async (was, daten) => {
          const r = await fetch('/api/comphub-cup/admin', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ was, ...daten }) });
          const j = await r.json().catch(() => null);
          if (was !== 'epic-suche') await neu();
          return j;
        }} />
      </div>

      <h3 className="mt-6 text-xs font-bold uppercase tracking-[0.16em] text-slate-400">
        {geschlossen ? `Teams (${MODI[ansicht].name}) - tick = selected` : `Preview: teams if it were ${MODI[ansicht].name} (sign-up order)`}
      </h3>
      {!teams.length && <p className="mt-2 text-sm text-slate-500">No registrations yet.</p>}
      <ol className="mt-2 divide-y divide-zinc-800 text-sm">
        {teams.map((t) => {
          const ist = drin.has(t.schluessel);
          return (
            <li key={t.schluessel} className={`flex flex-wrap items-center gap-x-3 gap-y-1 py-2 ${!geschlossen && t.nr > MODI[ansicht].teams ? 'opacity-50' : ''}`}>
              {geschlossen
                ? <input type="checkbox" checked={ist} disabled={!!laeuft} onChange={() => void tu('auswahl', { schluessel: t.schluessel, drin: !ist })} className="h-4 w-4 accent-amber-400" aria-label={`Team ${t.nr} selected`} />
                : null}
              <span className="w-8 tabular-nums text-slate-500">#{t.nr}</span>
              <span className="flex flex-1 flex-wrap gap-x-3 gap-y-1">
                {t.spieler.map((s) => {
                  const x = alle[s.id];
                  return (
                    <span key={s.id} className="inline-flex items-center gap-1.5">
                      <b className="text-slate-100">{s.epic}</b>
                      <span className="text-[11px] text-slate-500">
                        {x.stimme ? MODI[x.stimme as Modus].name : 'no vote'}
                        {x.discord ? ' · DC' : ''}{x.twitch ? ` · ttv/${x.twitch}` : ''}{x.benachrichtigt ? ` · sent (${x.benachrichtigt.art})` : ''}
                        {x.mitspieler?.length ? ` · wants: ${x.mitspieler.join(', ')}` : ''}
                      </span>
                      <button type="button" title="Remove registration" disabled={!!laeuft}
                        onClick={() => void tu('entfernen', { id: s.id }, `Remove ${s.epic}'s registration?`)} className="text-slate-600 hover:text-rose-400">×</button>
                    </span>
                  );
                })}
              </span>
              {!t.voll && <span className="text-[11px] text-amber-300/80">not full</span>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
