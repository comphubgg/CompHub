'use client';

import React from 'react';
import { Region, TierListEntry } from '../types';
import { SearchBar } from './SearchBar';
import { PlayerPool } from './PlayerPool';
import { CreatePanel } from './CreatePanel';
import { BilderSchalter } from './BilderKontext';

interface SidebarProps {
  // Search state
  searchQuery: string;
  onSearchChange: (query: string) => void;

  // Pool state
  poolEntries: TierListEntry[];
  /** Welche Kachel gerade gezogen wird (fuer das Abdunkeln). */
  ziehId: string | null;
  /** Hervorhebung, wenn der Pool gerade das Ziel ist. */
  poolZiel?: boolean;
  existingEntries: TierListEntry[];

  // Pool interactions - der eine Pointer-Griff (hooks/useZeigerZiehen).
  onPoolPointerDown: (e: React.PointerEvent<HTMLElement>) => void;

  // Mode switching
  currentMode: 'solo' | 'duo' | 'trio';
  onSwitchMode: (mode: 'solo' | 'duo' | 'trio') => void;

  // List operations
  onReset: () => void;

  // Create operations
  onCreatePlayer: (name: string, region: Region, countryCode: string) => Promise<void>;
  onCreateDuo: (player1: string, player2: string, countryCode1: string, countryCode2: string) => Promise<void>;
  onCreateTrio?: (namen: [string, string, string], laender: [string, string, string]) => Promise<void>;

  // Admin controls
  isAdmin?: boolean;
  currentUser?: string;
  onDeleteEntry?: (entryId: string) => void;
  /** Einen Namen aendern - siehe PlayerCard. */
  onRenameEntry?: (rohName: string, neuerName: string, welcher?: 1 | 2 | 3) => void;
  /** Das gepflegte Land zu einem Namen - siehe PlayerCard. */
  landVon?: (name: string) => string | undefined;
  /** Der gepflegte Anzeigename - siehe PlayerCard. */
  anzeigeVon?: (name: string) => string | undefined;
  /** Die Herkunft festhalten - siehe PlayerCard. */
  onLand?: (name: string, land: string) => void;
  /** Was dastehen soll, wenn die Liste selbst leer ist - siehe PlayerPool. */
  leerHinweis?: string;
  /** Laedt die Liste noch? Siehe PlayerPool. */
  laedt?: boolean;

  // UI state
  createDisabled?: boolean;
}

/**
 * Sidebar: Right sidebar with search, pool, create panel, toolbar
 */
export const Sidebar: React.FC<SidebarProps> = ({
  searchQuery,
  onSearchChange,
  poolEntries,
  ziehId,
  poolZiel = false,
  onPoolPointerDown,
  currentMode,
  onSwitchMode,
  onReset,
  onCreatePlayer,
  onCreateDuo,
  onCreateTrio,
  existingEntries,
  isAdmin = false,
  currentUser,
  onDeleteEntry,
  onRenameEntry,
  landVon,
  anzeigeVon,
  onLand,
  leerHinweis,
  laedt = false,
  createDisabled = false,
}) => {
  return (
    <aside className="sidebar">
      <div className="sidebar-card sidebar-search">
        <div className="sidebar-section-title"></div>
        <div className="sidebar-search-zeile">
          <SearchBar
            value={searchQuery}
            onChange={onSearchChange}
            placeholder="Search player..."
          />
          <BilderSchalter />
        </div>
      </div>

      {/* data-pool: der Pool ist selbst ein Ablegeziel - so laesst sich eine
          eingestufte Kachel per Zug zurueck in den Pool holen (hooks/useZeigerZiehen). */}
      <div className={`sidebar-card sidebar-pool${poolZiel ? ' drag-over' : ''}`} data-pool="1">
        <div className="sidebar-section-title"></div>
        <div className="duo-pool">
          <PlayerPool
            entries={poolEntries}
            searchQuery={searchQuery}
            ziehId={ziehId}
            onPointerDown={onPoolPointerDown}
            isAdmin={isAdmin}
            currentUser={currentUser}
            onDelete={onDeleteEntry}
            onRename={onRenameEntry}
            landVon={landVon}
            anzeigeVon={anzeigeVon}
            onLand={onLand}
            leerHinweis={leerHinweis}
            laedt={laedt}
            // Kein disabled mehr: auch Gaeste ziehen aus dem Pool (Betreiber, 1.12.2026). Gesperrt bleibt nur das Anlegen
            // darunter (CreatePanel); Bearbeiten und Loeschen an der Kachel haengen ohnehin am Admin bzw. am eigenen Eintrag.
          />
        </div>
      </div>

      <div className="sidebar-card sidebar-create">
        <CreatePanel
          mode={currentMode}
          onCreatePlayer={onCreatePlayer}
          onCreateDuo={onCreateDuo}
          onCreateTrio={onCreateTrio}
          existingEntries={existingEntries}
          disabled={createDisabled}
          // Bei einem schon vorhandenen Namen die Suche darauf setzen -
          // dann steht der Eintrag oben in der Liste darueber.
          onShowExisting={onSearchChange}
        />
      </div>
    </aside>
  );
};
