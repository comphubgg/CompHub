import { Component, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

/*
 * Fehlerschutz fuer jede Seite (Vorschlag Audit 01.12.2026). Vorher gab es keinen: ein Fehler in einer Seite oder eine fehlende Skript-Datei
 * (online nach jedem neuen Deploy - die alten Dateinamen gibt es dann nicht mehr) machte den ganzen Bildschirm leer.
 *   - Fehlt eine nachgeladene Datei: einmal still neu laden (dann kommt die neue Version), nicht in einer Schleife.
 *   - Sonst: Karte mit "Try again" und dem Weg zum Start; Kopf und Leiste der Seite bleiben stehen.
 * `schluessel` (die Adresse) setzt den Schutz bei jedem Seitenwechsel zurueck.
 */
// "Unable to preload CSS": Vite laedt zu einer Seite erst ihre CSS-Datei (z. B. Admin) - fehlt die nach einem Deploy, kommt dieser Fehler statt des Import-Fehlers.
const DATEI_FEHLT = /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Unable to preload CSS/i;
const MERKER = 'hub-neu-geladen';

export default class Fehlerschutz extends Component<{ schluessel: string; children: ReactNode }, { fehler: Error | null }> {
  state = { fehler: null as Error | null };
  static getDerivedStateFromError(fehler: Error) { return { fehler }; }
  componentDidCatch(fehler: Error) {
    if (!DATEI_FEHLT.test(String(fehler?.message))) return;
    try {
      const zuletzt = Number(sessionStorage.getItem(MERKER) ?? 0);
      if (Date.now() - zuletzt > 15_000) { sessionStorage.setItem(MERKER, String(Date.now())); window.location.reload(); }
    } catch { /* ohne Speicher: Karte zeigen */ }
  }
  componentDidUpdate(vorher: { schluessel: string }) { if (vorher.schluessel !== this.props.schluessel && this.state.fehler) this.setState({ fehler: null }); }
  render() {
    if (!this.state.fehler) return this.props.children;
    const datei = DATEI_FEHLT.test(String(this.state.fehler.message));
    return (
      <div className="grid min-h-[60vh] place-items-center px-4">
        <div className="fl w-full max-w-md p-8 text-center">
          <p className="ueber">{datei ? 'New version' : 'Error'}</p>
          <h1 className="titel mt-2 text-5xl">{datei ? 'CompHub was updated' : 'Something broke'}</h1>
          <p className="mt-2 text-sm text-white/55">{datei ? 'Part of this page changed in the meantime. Reload to get the new version.' : 'This page hit an error. Try again – the rest of CompHub still works.'}</p>
          <div className="mt-6 flex justify-center gap-2">
            <button type="button" onClick={() => window.location.reload()} className="knopf-prim">{datei ? 'Reload' : 'Try again'}</button>
            <Link to="/" onClick={() => this.setState({ fehler: null })} className="inline-flex items-center rounded-xl border border-white/10 bg-white/[0.05] px-5 py-2.5 text-sm font-semibold text-white/80 transition hover:bg-white/10">Hub start</Link>
          </div>
        </div>
      </div>
    );
  }
}
