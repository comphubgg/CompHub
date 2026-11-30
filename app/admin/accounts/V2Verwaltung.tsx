'use client';

import { useEffect, useState } from 'react';

/*
 * V2 (der Hub unter /v2, lib/v2Zugang) - fuer wen er offen ist, und die festen Tabellen des Hubs in der privaten Ablage.
 * Wer einzeln Zugang bekommt, steht unten bei jedem Konto ("V2 access"). Gespeichert und geprueft wird nur auf dem Server (app/api/admin/v2).
 */

type Offen = 'admin' | 'recht' | 'vip' | 'alle';
interface Stand { offen: Offen; tabellen: Array<{ name: string; art: 'eigen' | 'fakten'; da: boolean }> }

const STUFEN: Array<{ k: Offen; titel: string; was: string }> = [
  { k: 'admin', titel: 'Admin only', was: 'Nobody else, even with the tick' },
  { k: 'recht', titel: 'Accounts with the tick', was: 'Default - tick "V2 access" on an account below' },
  { k: 'vip', titel: 'All VIPs', was: 'Every VIP (and manager/pro) plus ticked accounts' },
  { k: 'alle', titel: 'Everyone signed in', was: 'Any account that is signed in' },
];

export default function V2Verwaltung() {
  const [stand, setStand] = useState<Stand | null>(null);
  const [meldung, setMeldung] = useState('');

  async function laden(antwort?: Response) {
    const r = antwort ?? await fetch('/api/admin/v2', { cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMeldung(j?.fehler ?? 'Not saved'); return; }
    setStand(j as Stand);
  }
  useEffect(() => {
    let weg = false;
    fetch('/api/admin/v2', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null))
      .then((j: Stand | null) => { if (!weg && j) setStand(j); }).catch(() => null);
    return () => { weg = true; };
  }, []);

  async function stufe(offen: Offen) {
    setMeldung('saving …');
    await laden(await fetch('/api/admin/v2', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ offen }) }));
    setMeldung('saved'); setTimeout(() => setMeldung(''), 2000);
  }
  async function hochladen(name: string, datei: File) {
    setMeldung(`uploading ${name} …`);
    const r = await fetch(`/api/admin/v2?name=${encodeURIComponent(name)}`, { method: 'PUT', body: await datei.text() });
    await laden(r);
    if (r.ok) { setMeldung('saved'); setTimeout(() => setMeldung(''), 2000); }
  }
  async function entfernen(name: string) {
    if (!window.confirm(`Remove ${name} from V2?`)) return;
    await laden(await fetch(`/api/admin/v2?name=${encodeURIComponent(name)}`, { method: 'DELETE' }));
  }

  return (
    <section className="mb-6 rounded-xl border border-sky-500/25 bg-sky-950/10 p-4">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="text-sm font-bold text-slate-100">V2</h2>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- /v2 ist keine Seite von Next (app/v2 route.ts) */}
        <a href="/v2" className="text-xs font-semibold text-sky-400 hover:underline">Open V2 →</a>
        {meldung && <span className="ml-auto text-[11px] text-slate-400">{meldung}</span>}
      </div>
      <p className="mt-1 text-[11px] text-slate-500">The new CompHub under /v2. Main stays the default for everyone; admins always have V2.</p>
      <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
        {STUFEN.map((s) => {
          const an = stand?.offen === s.k;
          return (
            <label key={s.k} className={`flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 transition ${an ? 'bg-sky-500/10' : 'hover:bg-zinc-900'}`}>
              <input type="radio" name="v2-offen" checked={an} disabled={!stand} onChange={() => void stufe(s.k)} className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-sky-500" />
              <span className="min-w-0">
                <span className={`block text-xs font-semibold ${an ? 'text-sky-400' : 'text-slate-300'}`}>{s.titel}</span>
                <span className="block text-[10px] text-slate-600">{s.was}</span>
              </span>
            </label>
          );
        })}
      </div>
      {stand && (
        <details className="mt-3">
          <summary className="cursor-pointer text-[11px] font-semibold text-slate-400">Hub data tables ({stand.tabellen.filter((x) => x.da).length}/{stand.tabellen.length} online)</summary>
          <p className="mt-2 text-[10px] text-slate-600">Plain JSON tables only, kept in the private archive. Game-file art (3D, textures, icons, renders) is never published.</p>
          <ul className="mt-2 grid gap-1 sm:grid-cols-2">
            {stand.tabellen.map((t) => (
              <li key={t.name} className="flex items-center gap-2 rounded-lg bg-zinc-900/60 px-2 py-1.5 text-[11px]">
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${t.da ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
                <span className="min-w-0 flex-1 truncate font-mono text-slate-300">{t.name}</span>
                <span className="text-[10px] text-slate-600">{t.art === 'eigen' ? 'own' : 'facts'}</span>
                <label className="cursor-pointer text-sky-400 hover:underline">
                  {t.da ? 'replace' : 'upload'}
                  <input type="file" accept="application/json,.json" className="hidden"
                    onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void hochladen(t.name, f); }} />
                </label>
                {t.da && <button type="button" onClick={() => void entfernen(t.name)} className="text-slate-500 hover:text-rose-400">remove</button>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
