'use client';

/*
 * Creator-Seiten anlegen (Betreiber, 30.11.2026: "CompHub for creators who host customs"). Der Admin legt hier das Profil an (Seitenname =
 * thecomphub.com/<slug>), unter Konten (/admin/accounts, "Creator page") bekommt ein CompHub-Konto das Recht, genau diesen Creator zu pflegen.
 * Alles Weitere (Profil, Sessions, Anmeldungen, Ergebnisse) macht der Creator selbst unter /c/<slug>/manage.
 */

import { useCallback, useEffect, useState } from 'react';
import SeitenKopf from '@/app/components/SeitenKopf';

interface Creator {
  slug: string; name: string; bio: string; twitch: string | null; unlisted: boolean; demo?: boolean; angelegt: number;
  konten: Array<{ id: string; name: string }>;
  /** Die eigenen Preise des Creators (oeffentlicher Inhalt) - der Admin kann sie entfernen. */
  preise?: Array<{ id: string; name: string; text: string; betrag: string; bild: string | null; session: string; sessionName: string }>;
}

const feld = 'w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-500';

export default function CreatorsAdmin() {
  const [liste, setListe] = useState<Creator[] | null>(null);
  const [fehler, setFehler] = useState('');
  const [neu, setNeu] = useState({ slug: '', name: '', twitch: '', unlisted: true });
  const [laeuft, setLaeuft] = useState(false);

  const laden = useCallback(async () => {
    const r = await fetch('/api/admin/creators', { cache: 'no-store' }).catch(() => null);
    const j = await r?.json().catch(() => null);
    if (!r?.ok || !j?.ok) { setFehler('Only the admin can open this page.'); return; }
    setListe(j.creators);
  }, []);
  useEffect(() => { void Promise.resolve().then(laden); }, [laden]);

  const anlegen = async (e: React.FormEvent) => {
    e.preventDefault();
    setLaeuft(true); setFehler('');
    const r = await fetch('/api/admin/creators', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(neu) }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setLaeuft(false);
    if (!j?.ok) { setFehler(j?.fehler ?? 'Not saved.'); return; }
    setNeu({ slug: '', name: '', twitch: '', unlisted: true });
    void laden();
  };

  const loeschen = async (c: Creator) => {
    if (!window.confirm(`Remove the creator page /${c.slug}? Its sessions stay stored, but the page is gone.`)) return;
    await fetch(`/api/admin/creators?slug=${encodeURIComponent(c.slug)}`, { method: 'DELETE' });
    void laden();
  };

  return (
    <main className="flex-1 bg-zinc-950 px-4 py-8">
      <div className="mx-auto max-w-3xl">
        <SeitenKopf className="mb-6" marke="Custom games" titel="Creators"
          text="Creators who host custom games get their own page: profile, sessions, sign-ups with verified Epic accounts, drop map, leaderboard and final map. Create the page here, then give a CompHub account the rights under Accounts (“Creator page”)." />

        <form onSubmit={anlegen} className="mb-6 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5">
          <h2 className="text-sm font-bold uppercase tracking-[0.16em] text-slate-400">New creator</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-slate-400">Page name (thecomphub.com/…)
              <input value={neu.slug} onChange={(e) => setNeu({ ...neu, slug: e.target.value.toLowerCase() })} placeholder="e.g. lachlan" className={`${feld} mt-1`} />
            </label>
            <label className="text-xs text-slate-400">Display name
              <input value={neu.name} onChange={(e) => setNeu({ ...neu, name: e.target.value })} placeholder="e.g. Lachlan" className={`${feld} mt-1`} />
            </label>
            <label className="text-xs text-slate-400">Twitch channel (optional)
              <input value={neu.twitch} onChange={(e) => setNeu({ ...neu, twitch: e.target.value })} placeholder="login" className={`${feld} mt-1`} />
            </label>
            <label className="mt-5 flex items-center gap-2 text-sm text-slate-300">
              <input type="checkbox" checked={neu.unlisted} onChange={(e) => setNeu({ ...neu, unlisted: e.target.checked })} className="h-4 w-4 accent-sky-500" />
              Unlisted (noindex, only people with the link)
            </label>
          </div>
          {fehler && <p className="mt-3 text-sm text-rose-400">{fehler}</p>}
          <button type="submit" disabled={laeuft || !neu.slug} className="mt-4 rounded-lg bg-sky-500 px-4 py-2 text-sm font-bold text-zinc-950 hover:bg-sky-400 disabled:opacity-50">Create creator page</button>
        </form>

        {!liste ? <p className="text-sm text-slate-500">{fehler || 'Loading…'}</p> : liste.length === 0 ? <p className="text-sm text-slate-500">No creators yet.</p> : (
          <ul className="space-y-3">
            {liste.map((c) => (
              <li key={c.slug} className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-slate-100">{c.name} {c.demo && <span className="ml-1 rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-300">Demo</span>}
                      {c.unlisted && <span className="ml-1 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-400">Unlisted</span>}</p>
                    <p className="text-xs text-slate-500">thecomphub.com/{c.slug}{c.twitch ? ` · twitch.tv/${c.twitch}` : ''}</p>
                    <p className="mt-1 text-xs text-slate-400">Can edit: {c.konten.length ? c.konten.map((k) => k.name).join(', ') : <span className="text-amber-300">nobody yet - set it under <a href="/admin/accounts" className="underline">Accounts</a></span>}</p>
                  </div>
                  <a href={`/c/${c.slug}`} className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-sky-500">Page</a>
                  <a href={`/c/${c.slug}/manage`} className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-sky-500">Manage</a>
                  <button type="button" onClick={() => void loeschen(c)} className="text-xs font-semibold text-slate-500 hover:text-rose-400">Remove</button>
                </div>
                {(c.preise ?? []).length > 0 && (
                  <div className="mt-3 border-t border-zinc-800 pt-3">
                    <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Prizes by {c.name} (public)</p>
                    <ul className="mt-2 space-y-1.5">
                      {c.preise!.map((p) => (
                        <li key={`${p.session}-${p.id}`} className="flex items-center gap-2 text-xs text-slate-300">
                          {p.bild && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={p.bild} alt="" className="h-8 w-8 rounded object-cover" />
                          )}
                          <span className="min-w-0 flex-1 truncate"><b className="text-slate-100">{p.name}</b>{p.betrag ? ` · ${p.betrag}` : ''}{p.text ? ` · ${p.text}` : ''} <span className="text-slate-500">({p.sessionName})</span></span>
                          <button type="button" className="font-semibold text-slate-500 hover:text-rose-400" onClick={async () => {
                            if (!window.confirm(`Remove the prize "${p.name}" (text and image)?`)) return;
                            await fetch('/api/admin/creators', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ was: 'preis-weg', slug: c.slug, session: p.session, id: p.id }) });
                            void laden();
                          }}>Remove prize</button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
