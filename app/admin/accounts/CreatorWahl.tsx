'use client';

import { useEffect, useState } from 'react';

/*
 * Creator-Rechte eines Kontos (Creator-Seiten, Betreiber 30.11.2026): der Admin ordnet ein Konto einem Creator zu (lib/creator). Das Konto
 * pflegt danach Profil und Custom-Sessions dieses einen Creators unter /c/<slug>/manage - sonst nichts. "none" nimmt das Recht wieder weg.
 * Creator anlegen: /admin/creators.
 */

interface CreatorKurz { slug: string; name: string }
let merker: Promise<CreatorKurz[]> | null = null;
const liste = () => (merker ??= fetch('/api/admin/creators', { cache: 'no-store' }).then((r) => r.json())
  .then((j) => ((j?.creators ?? []) as CreatorKurz[]).map((c) => ({ slug: c.slug, name: c.name })).sort((a, b) => a.name.localeCompare(b.name)))
  .catch(() => { merker = null; return [] as CreatorKurz[]; }));

export default function CreatorWahl({ kontoId, creator }: { kontoId: string; creator: string | null }) {
  const [alle, setAlle] = useState<CreatorKurz[]>([]);
  const [wert, setWert] = useState(creator ?? '');
  const [stand, setStand] = useState<'' | 'speichert' | 'gespeichert' | 'fehler'>('');
  useEffect(() => { let weg = false; void liste().then((l) => { if (!weg) setAlle(l); }); return () => { weg = true; }; }, []);

  const setzen = async (neu: string) => {
    setWert(neu); setStand('speichert');
    try {
      const r = await fetch('/api/admin/konten', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: kontoId, aktion: 'creator', creator: neu }) });
      setStand(r.ok ? 'gespeichert' : 'fehler');
    } catch { setStand('fehler'); }
  };

  return (
    <div className="mt-3 rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
      <p className="mb-2 text-[10px] uppercase tracking-wider text-slate-600">Creator page (custom games)</p>
      <div className="flex flex-wrap items-center gap-3">
        <select value={wert} onChange={(e) => void setzen(e.target.value)}
          className="min-w-[14rem] rounded-lg border border-zinc-800 bg-zinc-900/80 px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-500">
          <option value="">— none —</option>
          {alle.map((c) => <option key={c.slug} value={c.slug}>{c.name} (/{c.slug})</option>)}
          {wert && !alle.some((c) => c.slug === wert) && <option value={wert}>{wert}</option>}
        </select>
        {stand === 'speichert' && <span className="text-xs text-slate-500">…</span>}
        {stand === 'gespeichert' && <span className="text-xs font-semibold text-sky-500">saved</span>}
        {stand === 'fehler' && <span className="text-xs font-semibold text-rose-400">Not saved.</span>}
        {wert && <a href={`/c/${wert}/manage`} className="text-xs font-semibold text-sky-400 hover:underline">Open creator admin</a>}
      </div>
      <p className="mt-2 text-[11px] leading-snug text-slate-500">
        The account can then edit this creator&apos;s profile and host custom sessions. Create creators under <a href="/admin/creators" className="text-sky-400 hover:underline">Creators</a>.
      </p>
    </div>
  );
}
