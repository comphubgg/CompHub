'use client';

import { useState } from 'react';

/*
 * Die Sperrliste EINES Veranstalters (lib/sperrliste.mjs) - auf /cup (Admin, CompHub Cup) und /c/<slug>/manage (der Creator). Jede Liste gilt nur
 * fuer ihren Veranstalter. Spieler suchen (bekannte, bestaetigte Epic-Konten) oder die Epic-Id einfuegen, Grund optional; "unban" loescht.
 *   senden(was, daten): 'sperre' { epicId, name, grund } | 'entsperren' { epicId } | 'epic-suche' { q } -> Antwort der Schnittstelle
 */

export interface SperrEintragSicht { epicId: string; name: string; grund: string; zeit: number; von: string }

const knopf = 'rounded-full border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-bold text-slate-200 transition hover:border-rose-400 hover:text-rose-300 disabled:opacity-40';

export default function SperrlisteTafel({ liste, senden, titel = 'Ban list' }: {
  liste: Record<string, SperrEintragSicht>;
  senden: (was: string, daten: Record<string, unknown>) => Promise<{ ok?: boolean; text?: string; treffer?: Array<{ epicId: string; epicName: string }> } | null>;
  titel?: string;
}) {
  const [q, setQ] = useState('');
  const [treffer, setTreffer] = useState<Array<{ epicId: string; epicName: string }>>([]);
  const [wahl, setWahl] = useState<{ epicId: string; name: string } | null>(null);
  const [grund, setGrund] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  const [meldung, setMeldung] = useState('');
  const eintraege = Object.values(liste).sort((a, b) => b.zeit - a.zeit);
  const alsId = q.replace(/-/g, '').trim().toLowerCase();

  const suchen = async () => {
    if (/^[0-9a-f]{32}$/.test(alsId)) { setWahl({ epicId: alsId, name: '' }); setTreffer([]); return; }
    const r = await senden('epic-suche', { q });
    setTreffer(r?.treffer ?? []);
    if (!r?.treffer?.length) setMeldung('No verified CompHub player with that Epic name - paste the 32-character Epic account id instead.');
  };
  const sperren = async () => {
    if (!wahl) return;
    setLaeuft(true); setMeldung('');
    const r = await senden('sperre', { epicId: wahl.epicId, name: wahl.name, grund });
    setMeldung(`${r?.ok ? '✓' : '⚠'} ${r?.text ?? ''}`);
    if (r?.ok) { setWahl(null); setQ(''); setGrund(''); setTreffer([]); }
    setLaeuft(false);
  };

  return (
    <div className="rounded-xl border border-rose-500/30 bg-zinc-950/60 p-4 text-sm">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-rose-300">{titel}</h3>
        <span className="text-[11px] text-slate-500">only for your events · banned players can&apos;t sign up, aren&apos;t selected, and the lobby bot sets no key while one is in the party</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <input value={q} onChange={(e) => { setQ(e.target.value); setWahl(null); }} onKeyDown={(e) => { if (e.key === 'Enter') void suchen(); }}
          placeholder="Epic name or Epic account id" className="min-w-0 flex-1 rounded-full border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-slate-200" />
        <button type="button" className={knopf} disabled={q.trim().length < 2} onClick={() => void suchen()}>Find</button>
      </div>
      {treffer.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {treffer.map((t) => (
            <button key={t.epicId} type="button" onClick={() => { setWahl({ epicId: t.epicId, name: t.epicName }); setTreffer([]); }}
              className="rounded-full border border-zinc-700 px-3 py-1 text-xs text-slate-200 hover:border-rose-400">{t.epicName} <span className="text-slate-500">{t.epicId.slice(0, 8)}…</span></button>
          ))}
        </div>
      )}
      {wahl && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-300">Ban <b>{wahl.name || wahl.epicId}</b></span>
          <input value={grund} onChange={(e) => setGrund(e.target.value)} maxLength={300} placeholder="Reason (optional, only you see it)"
            className="min-w-0 flex-1 rounded-full border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-slate-200" />
          <button type="button" className={`${knopf} border-rose-500/60 text-rose-300`} disabled={laeuft} onClick={() => void sperren()}>Ban</button>
        </div>
      )}
      {meldung && <p className="mt-2 text-xs text-slate-300">{meldung}</p>}
      <ul className="mt-3 divide-y divide-zinc-800">
        {!eintraege.length && <li className="py-1 text-xs text-slate-500">Nobody is banned.</li>}
        {eintraege.map((e) => (
          <li key={e.epicId} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5 text-xs">
            <b className="text-slate-100">{e.name || `${e.epicId.slice(0, 8)}…`}</b>
            <span className="text-slate-500">{new Date(e.zeit).toLocaleDateString()}</span>
            {e.grund && <span className="text-slate-400">{e.grund}</span>}
            <button type="button" className="ml-auto text-slate-500 hover:text-emerald-300" disabled={laeuft}
              onClick={() => { void senden('entsperren', { epicId: e.epicId }).then((r) => setMeldung(`${r?.ok ? '✓' : '⚠'} ${r?.text ?? ''}`)); }}>unban</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
