'use client';

import { useState } from 'react';
import { StimmHinweis, useStimme } from '../../stimmen';

/* Der Stimm-Knopf auf der Detailseite eines Nominierten - derselbe Stand wie auf der Kategorie-Seite (app/awards/stimmen). */
export default function DetailStimme({ kategorie, nominierter, name, offen, entwurf }: { kategorie: string; nominierter: string; name: string; offen: boolean; entwurf: boolean }) {
  const { stand, sendet, meldung, abstimmen } = useStimme(kategorie, offen && !entwurf);
  const [sicher, setSicher] = useState(false);
  if (!offen || entwurf) return null;
  const heute = !stand.laedt ? stand.heute : null;
  const darf = !stand.laedt && stand.darf && !heute;
  return (
    <div className="mt-6">
      <StimmHinweis stand={stand} kategorie={kategorie} name={(id) => (id === nominierter ? name : 'another nominee')} offen={offen} zurueck={`/awards/${kategorie}/${nominierter}`} />
      {meldung && <p className="mb-4 rounded-xl border border-rose-400/40 bg-rose-400/10 px-4 py-3 text-sm font-semibold text-rose-200">{meldung}</p>}
      {darf && (
        <button
          type="button"
          disabled={sendet}
          onClick={() => { if (!sicher) { setSicher(true); return; } void abstimmen(nominierter).then(() => setSicher(false)); }}
          className={`rounded-xl px-6 py-3 text-base font-bold transition disabled:opacity-60 ${sicher ? 'bg-sky-400 text-slate-950 hover:bg-sky-300' : 'bg-sky-500 text-white hover:bg-sky-400'}`}
        >
          {sicher ? (sendet ? 'Saving…' : `Confirm vote for ${name}`) : `Vote for ${name}`}
        </button>
      )}
    </div>
  );
}
