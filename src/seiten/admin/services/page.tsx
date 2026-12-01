// Die Zugangsdaten der Anmeldedienste eintragen.
//
// Bis hierher standen Client-Id und Secret nur in .env.local - der Betreiber
// musste also eine Datei im Projektordner bearbeiten und den Server neu
// starten. Hier wird eingefuegt, gespeichert, fertig; die Anmeldewege lesen
// die Werte bei der naechsten Anfrage.
//
// Design-System 3.0 (28.11.2026): je Dienst eine gleich grosse Karte mit Logo, Zustand, Feldern und der Rueckrufadresse zum Kopieren.
//
// Angezeigt wird nie ein hinterlegter Wert, nur ob einer da ist. Ein Feld,
// das das Secret zurueckliest, waere ein zweiter Ort, an dem es steht.

import { useCallback, useEffect, useState } from 'react';
import T from '../port/app/components/T';
import SeitenKopf from '../port/app/components/SeitenKopf';

interface Stand {
  dienst: 'twitch' | 'discord' | 'google' | 'epic';
  woher: 'eingetragen' | 'umgebung' | 'fehlt';
  seite: string;
  rueckrufVoll: string;
}

const LOGO: Record<string, string> = {
  twitch: '/icons/twitch.png',
  discord: '/icons/discord.png',
  google: '/icons/google.svg',
  epic: '/icons/epic.svg',
};


export default function DienstePage() {
  const [stand, setStand] = useState<Stand[] | null>(null);
  const [fehler, setFehler] = useState('');
  const [eingabe, setEingabe] = useState<Record<string, { id: string; secret: string }>>({});
  const [laeuft, setLaeuft] = useState('');

  const laden = useCallback(() => {
    fetch('/api/admin/dienste')
      .then((r) => r.json())
      .then((j) => {
        if (j?.error) { setFehler(j.error); setStand([]); return; }
        setStand(j.dienste ?? []);
      })
      .catch((e) => setFehler(String(e)));
  }, []);

  useEffect(() => { laden(); }, [laden]);

  // werte: ausdruecklich mitgeben (Loeschen schickt leer) - sonst die Felder. Beide leer heisst auf dem Server "Eintrag loeschen".
  async function speichern(dienst: string, ausdruecklich?: { id: string; secret: string }) {
    const werte = ausdruecklich ?? eingabe[dienst] ?? { id: '', secret: '' };
    setLaeuft(dienst);
    try {
      const r = await fetch('/api/admin/dienste', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dienst, id: werte.id, secret: werte.secret }),
      });
      const j = await r.json();
      if (!r.ok) { setFehler(j?.error ?? 'not saved'); return; }
      setEingabe((v) => ({ ...v, [dienst]: { id: '', secret: '' } }));
      laden();
    } finally { setLaeuft(''); }
  }

  return (
    <main className="text-white/85">
      <div className="">
        <SeitenKopf className="mb-5" marke={<T>Anmeldung</T>} titel={<T>Sign-in services</T>}
          text={<T>Paste client ID and secret — no file, no restart.</T>}
          rechts={stand?.length ? <span className="rounded-full border border-white/10 px-3 py-1 text-xs font-semibold text-white/70">{stand.filter((d) => d.woher !== 'fehlt').length} of {stand.length} set up</span> : null} />

        {fehler && (
          <p className="mb-4 rounded-lg border border-amber-800 bg-amber-950/30 px-3
                        py-2 text-xs text-amber-300">{fehler}</p>
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          {(stand ?? []).map((d) => {
            const werte = eingabe[d.dienst] ?? { id: '', secret: '' };
            return (
              <div key={d.dienst}
                className={`fl-fest relative overflow-hidden p-6 ${d.woher === 'fehlt' ? '' : 'border-emerald-400/20'}`}>
                <div className="mb-5 flex items-center gap-4">
                  <span className="grid h-14 w-14 place-items-center rounded-2xl border border-white/10 bg-black/40"><img src={LOGO[d.dienst]} alt="" className="h-8 w-8 object-contain" /></span>
                  <span className="titel text-4xl capitalize">
                    {d.dienst}
                  </span>
                  <span className={`ml-auto flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase
                                    tracking-wider ${d.woher === 'fehlt'
                    ? 'bg-white/[0.07] text-white/45'
                    : 'bg-emerald-500/15 text-emerald-300'}`}><span className={`h-1.5 w-1.5 rounded-full ${d.woher === 'fehlt' ? 'bg-white/40' : 'bg-emerald-400'}`} />
                    {d.woher === 'fehlt' ? <T>not set up</T>
                      : d.woher === 'eingetragen' ? <T>eingetragen</T>
                        : <T>from .env.local</T>}
                  </span>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  <input value={werte.id} spellCheck={false}
                    onChange={(e) => setEingabe((v) => ({
                      ...v, [d.dienst]: { ...werte, id: e.target.value } }))}
                    placeholder="Client ID"
                    className="rounded-lg border border-white/10 bg-black/40 px-3 py-2
                               font-mono text-xs text-white outline-none
                               placeholder:text-white/30 focus:border-akz" />
                  <input value={werte.secret} spellCheck={false} type="password"
                    onChange={(e) => setEingabe((v) => ({
                      ...v, [d.dienst]: { ...werte, secret: e.target.value } }))}
                    placeholder="Client Secret"
                    className="rounded-lg border border-white/10 bg-black/40 px-3 py-2
                               font-mono text-xs text-white outline-none
                               placeholder:text-white/30 focus:border-akz" />
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-3">
                  {/* Speichern erst mit beiden Feldern - ein leeres "Save" hat frueher die Anmeldung fuer alle geloescht. */}
                  <button onClick={() => void speichern(d.dienst)}
                    disabled={laeuft === d.dienst || !werte.id.trim() || !werte.secret.trim()}
                    title={!werte.id.trim() || !werte.secret.trim() ? 'Enter client ID and secret first' : undefined}
                    className="rounded-lg bg-akz px-3 py-1.5 text-xs font-medium
                               text-[#04050a] transition hover:brightness-110
                               disabled:opacity-40">
                    <T>Speichern</T>
                  </button>
                  {d.woher === 'eingetragen' && (
                    <button onClick={() => {
                      if (!window.confirm(`Delete the ${d.dienst} sign-in entry? Signing in with ${d.dienst} stops working until a new one is saved.`)) return;
                      setEingabe((v) => ({ ...v, [d.dienst]: { id: '', secret: '' } }));
                      void speichern(d.dienst, { id: '', secret: '' });
                    }}
                      className="text-[11px] text-white/40 underline hover:text-rose-400">
                      <T>Delete entry</T>
                    </button>
                  )}
                </div>

                {/* Was der Betreiber beim Anbieter eintragen muss. Ohne diese
                    Zeile sucht er die Rueckrufadresse jedes Mal neu. */}
                <p className="mt-4 rounded-xl border border-white/[0.06] bg-black/30 px-3 py-2.5 text-[11px] leading-relaxed text-white/45">
                  <T>Get it at</T>{' '}
                  <a href={`https://${d.seite}`} target="_blank" rel="noreferrer"
                    className="text-akz underline">{d.seite}</a>
                    {' · '}<T>enter there as callback:</T>{' '}
                    <code className="break-all rounded bg-black/40 px-1 py-0.5 text-white/75">
                      {d.rueckrufVoll}
                    </code>{' '}
                    <button type="button" onClick={() => void navigator.clipboard?.writeText(d.rueckrufVoll)} className="font-semibold text-akz hover:brightness-125">Copy</button>
                </p>
              </div>
            );
          })}
          {stand?.length === 0 && !fehler && (
            <p className="text-sm text-white/40"><T>Nothing to show.</T></p>
          )}
        </div>
      </div>
    </main>
  );
}
