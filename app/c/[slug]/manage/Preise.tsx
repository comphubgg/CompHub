'use client';

/*
 * Preise einer Session - nur eigene Preise des Creators (Betreiber, 30.11.2026): Name, optional Betrag, Beschreibung und ein selbst hochgeladenes Bild
 * (app/api/creator/bild: PNG/JPG/WebP/GIF, neu kodiert als WebP). CompHub VIP & Co. kann nur CompHub vergeben - der Server lehnt Preise ab, die CompHub
 * nennen (lib/creatorWertung preisePruefen), die Meldung steht dann hier.
 */

import { useState } from 'react';
import { knopf } from '../../Teile';

interface Preis { id?: string; art: string; von: number | null; bis: number | null; name: string; text: string; betrag: string; bild: string | null }
const ARTEN: Array<[string, string]> = [['platz', 'Placement'], ['mvp', 'MVP'], ['elims', 'Most elims'], ['sieg', 'Per Victory Royale'], ['sonst', 'Special']];
const klein = 'rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm text-slate-100 focus:border-sky-500 focus:outline-none';

export default function Preise({ slug, creatorName, preise, senden }: {
  slug: string; creatorName: string; preise: Preis[];
  senden: (felder: Record<string, unknown>) => Promise<boolean>;
}) {
  const [liste, setListe] = useState<Preis[]>(preise);
  const [laedt, setLaedt] = useState<number | null>(null);
  const [meldung, setMeldung] = useState<string | null>(null);
  const setze = (i: number, teil: Partial<Preis>) => setListe(liste.map((p, j) => (j === i ? { ...p, ...teil } : p)));
  const hochladen = async (i: number, datei: File) => {
    setLaedt(i); setMeldung(null);
    const f = new FormData(); f.append('slug', slug); f.append('datei', datei);
    const r = await fetch('/api/creator/bild', { method: 'POST', body: f, credentials: 'include' }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setLaedt(null);
    if (j?.ok) setze(i, { bild: j.bild }); else setMeldung(j?.fehler ?? 'The image was not uploaded.');
  };
  return (
    <div>
      <p className="text-xs text-slate-400">Shown as <b className="text-slate-200">“Prizes by {creatorName}”</b>. Only your own prizes (e.g. “Twitch VIP”, “$20 PayPal”, “Custom skin code”) - CompHub VIP and other CompHub perks can only be awarded by CompHub.</p>
      <div className="mt-3 space-y-2">
        {liste.map((p, i) => (
          <div key={p.id ?? i} className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950/60 p-2.5">
            <select value={p.art} onChange={(e) => setze(i, { art: e.target.value, von: e.target.value === 'platz' ? p.von ?? 1 : null, bis: e.target.value === 'platz' ? p.bis ?? 1 : null })} className={klein} aria-label="Prize type">
              {ARTEN.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
            </select>
            {p.art === 'platz' && (
              <span className="flex items-center gap-1 text-xs text-slate-400">
                <input aria-label="From place" inputMode="numeric" value={p.von ?? ''} onChange={(e) => setze(i, { von: Number(e.target.value) || null })} className={`${klein} w-14 text-center`} />–
                <input aria-label="To place" inputMode="numeric" value={p.bis ?? ''} onChange={(e) => setze(i, { bis: Number(e.target.value) || null })} className={`${klein} w-14 text-center`} />
              </span>
            )}
            <input aria-label="Prize name" value={p.name} onChange={(e) => setze(i, { name: e.target.value })} maxLength={60} placeholder="Prize, e.g. $20 PayPal" className={`${klein} min-w-[10rem] flex-1`} />
            <input aria-label="Amount" value={p.betrag} onChange={(e) => setze(i, { betrag: e.target.value })} maxLength={20} placeholder="Amount (optional)" className={`${klein} w-32`} />
            <input aria-label="Description" value={p.text} onChange={(e) => setze(i, { text: e.target.value })} maxLength={140} placeholder="Description (optional)" className={`${klein} min-w-[10rem] flex-1`} />
            {p.bild
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={p.bild} alt="" className="h-10 w-10 rounded-lg border border-zinc-700 object-cover" />
              : null}
            <label className="cursor-pointer rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:border-sky-500/60">
              {laedt === i ? 'Uploading…' : p.bild ? 'Change image' : 'Upload image'}
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void hochladen(i, f); }} />
            </label>
            {p.bild && <button type="button" onClick={() => setze(i, { bild: null })} className="text-xs text-slate-500 hover:text-rose-400">Remove image</button>}
            <button type="button" aria-label="Remove prize" onClick={() => setListe(liste.filter((_, j) => j !== i))} className="px-1 text-slate-500 hover:text-rose-400">×</button>
          </div>
        ))}
      </div>
      <button type="button" onClick={() => { const bis = Math.max(0, ...liste.filter((p) => p.art === 'platz').map((p) => p.bis ?? 0)); setListe([...liste, { art: 'platz', von: bis + 1, bis: bis + 1, name: '', text: '', betrag: '', bild: null }]); }} className="mt-2 text-xs font-semibold text-sky-400 hover:underline">+ Add prize</button>
      {meldung && <p className="mt-2 text-xs text-rose-300">{meldung}</p>}
      <div className="mt-3"><button type="button" className={knopf} onClick={() => void senden({ preise: liste })}>Save prizes</button></div>
      <p className="mt-2 text-[11px] text-slate-500">Images: PNG, JPG, WebP or GIF up to 5 MB, stored by CompHub as WebP. Prize texts and images are public; CompHub can remove them.</p>
    </div>
  );
}
