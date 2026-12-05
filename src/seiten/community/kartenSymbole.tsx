import { useEffect, useState, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

/*
 * Karten-Symbole (Neubau 5.12.2026, Betreiber: die alten wirkten "fake KI-generiert"). Jedes Symbol ist eine EIGENE, flache Zeichnung im
 * Stil der Minimap-Marker von Fortnite - Truhe goldene Schatztruhe mit Deckel, Munitionskiste gruen, Slurp-Fass blau ... - auf einem dunklen,
 * abgerundeten Aufkleber mit leichtem Schatten. Reine Vektoren (32er-Raster), daher bei jeder Groesse scharf; die Karte setzt sie per <use> ein
 * (SymbolVorlagen), die Seitenleiste zeichnet sie direkt (Abzeichen).
 *
 * NICHT aus den Spieldateien und NICHT von fortnite.gg kopiert - alles hier ist von Hand gezeichnet.
 *
 * Nur lokal (nie online, nie im Repo): liegt public/hub-daten/icons/karte/<typ>.png aus dem lokalen Export, nimmt die Karte dieses Bild auf
 * demselben Aufkleber. Online wird gar nicht erst danach gefragt (NUR_LOKAL).
 */

export const NUR_LOKAL = import.meta.env.BASE_URL === '/';
export const ORIGINAL_PFAD = (typ: string) => `/hub-daten/icons/karte/${typ}.png`;

export interface Ebene { typ: string; titel: string; einzeln: string; farbe: string; namen: string[]; gruppe: string }

/** Ebenen wie bei fortnite.gg (Loot, Sprites, Movement, Vehicles, Healing, Fishing, NPCs, Other). Die Reihenfolge ist auch die Zeichenreihenfolge (vorne = oben). */
export const EBENEN: Ebene[] = [
  { gruppe: 'Loot', typ: 'vault', titel: 'Vaults', einzeln: 'Vault', farbe: '#cbd5e1', namen: ['vault', 'tresor'] },
  { gruppe: 'Loot', typ: 'chest', titel: 'Chests', einzeln: 'Chest', farbe: '#fbbf24', namen: ['chest', 'chests', 'truhe', 'tiered_chest', 'tieredchest'] },
  { gruppe: 'Loot', typ: 'buried', titel: 'Buried chests', einzeln: 'Buried chest', farbe: '#d6a35c', namen: ['buried', 'buriedchest', 'buried_chest'] },
  { gruppe: 'Loot', typ: 'rarechest', titel: 'Rare chests', einzeln: 'Rare chest', farbe: '#a78bfa', namen: ['rarechest', 'rare_chest'] },
  { gruppe: 'Loot', typ: 'lootcannon', titel: 'Loot cannons', einzeln: 'Loot cannon', farbe: '#f87171', namen: ['lootcannon', 'loot_cannon'] },
  { gruppe: 'Loot', typ: 'ammo', titel: 'Ammo boxes', einzeln: 'Ammo box', farbe: '#84cc16', namen: ['ammo', 'ammobox', 'ammo_box', 'munition', 'munitionskiste'] },
  { gruppe: 'Loot', typ: 'vending', titel: 'Vending machines', einzeln: 'Vending machine', farbe: '#c084fc', namen: ['vending', 'vendingmachine', 'vending_machine', 'automat'] },
  { gruppe: 'Sprites', typ: 'spritechest', titel: 'Sprite chests', einzeln: 'Sprite chest', farbe: '#e879f9', namen: ['spritechest', 'sprite_chest'] },
  { gruppe: 'Sprites', typ: 'wanted', titel: 'Wanted posters', einzeln: 'Wanted poster', farbe: '#e7c48a', namen: ['wanted', 'wantedposter', 'wanted_poster'] },
  { gruppe: 'Sprites', typ: 'extraction', titel: 'Extraction sites', einzeln: 'Extraction site', farbe: '#34d399', namen: ['extraction', 'extractionsite', 'extraction_site'] },
  { gruppe: 'Movement', typ: 'launchpad', titel: 'Launch pads', einzeln: 'Launch pad', farbe: '#fb923c', namen: ['launchpad', 'launch_pad', 'sprungpad'] },
  { gruppe: 'Movement', typ: 'cannon', titel: 'Cannons', einzeln: 'Cannon', farbe: '#94a3b8', namen: ['cannon', 'pirate_cannon', 'piratecannon'] },
  { gruppe: 'Movement', typ: 'zipline', titel: 'Ziplines', einzeln: 'Zipline', farbe: '#e2e8f0', namen: ['zipline', 'ziplines', 'seilrutsche'] },
  { gruppe: 'Movement', typ: 'portapotty', titel: 'Port-a-Potty', einzeln: 'Port-a-Potty', farbe: '#60a5fa', namen: ['portapotty', 'port_a_potty', 'portaloo'] },
  { gruppe: 'Movement', typ: 'whirlpool', titel: 'Whirlpools', einzeln: 'Whirlpool', farbe: '#67e8f9', namen: ['whirlpool'] },
  { gruppe: 'Vehicles', typ: 'sportscar', titel: 'Sports cars', einzeln: 'Sports car', farbe: '#f472b6', namen: ['sportscar', 'sports_car', 'car'] },
  { gruppe: 'Vehicles', typ: 'suv', titel: 'SUVs', einzeln: 'SUV', farbe: '#a78bfa', namen: ['suv', 'truck'] },
  { gruppe: 'Vehicles', typ: 'boat', titel: 'Motorboats', einzeln: 'Motorboat', farbe: '#38bdf8', namen: ['boat', 'motorboat'] },
  { gruppe: 'Vehicles', typ: 'tires', titel: 'Off-road tires', einzeln: 'Off-road tires', farbe: '#a8a29e', namen: ['tires', 'offroadtires', 'off_road_tires'] },
  { gruppe: 'Vehicles', typ: 'service', titel: 'Service stations', einzeln: 'Service station', farbe: '#f87171', namen: ['service', 'servicestation', 'gas', 'gasstation'] },
  { gruppe: 'Healing', typ: 'campfire', titel: 'Campfires', einzeln: 'Campfire', farbe: '#fb923c', namen: ['campfire'] },
  { gruppe: 'Healing', typ: 'produce', titel: 'Produce boxes', einzeln: 'Produce box', farbe: '#4ade80', namen: ['produce', 'producebox', 'produce_box'] },
  { gruppe: 'Healing', typ: 'slurp', titel: 'Slurp barrels', einzeln: 'Slurp barrel', farbe: '#38bdf8', namen: ['slurp', 'slurpbarrel', 'slurp_barrel', 'slurpfass'] },
  { gruppe: 'Healing', typ: 'slurptruck', titel: 'Slurp trucks', einzeln: 'Slurp truck', farbe: '#22d3ee', namen: ['slurptruck', 'slurp_truck'] },
  { gruppe: 'Fishing', typ: 'fishingrod', titel: 'Fishing rods', einzeln: 'Fishing rod', farbe: '#d6a35c', namen: ['fishingrod', 'fishing_rod', 'rodbarrel'] },
  { gruppe: 'Fishing', typ: 'fishing', titel: 'Fishing spots', einzeln: 'Fishing spot', farbe: '#fb923c', namen: ['fishing', 'fishingspot', 'fishing_spot', 'fishinghole', 'angelstelle'] },
  { gruppe: 'NPCs', typ: 'npc', titel: 'Characters', einzeln: 'Character', farbe: '#fcd34d', namen: ['npc', 'character', 'figur'] },
  { gruppe: 'Other', typ: 'reboot', titel: 'Reboot vans', einzeln: 'Reboot van', farbe: '#60a5fa', namen: ['reboot', 'rebootvan', 'reboot_van'] },
  { gruppe: 'Other', typ: 'bush', titel: 'Bushes', einzeln: 'Bush', farbe: '#4ade80', namen: ['bush', 'busch'] },
  { gruppe: 'Other', typ: 'other', titel: 'Other objects', einzeln: 'Object', farbe: '#94a3b8', namen: [] },
];
export const GRUPPEN_KARTE = [...new Set(EBENEN.map((e) => e.gruppe))];
export const ebeneVon = (typ: string) => EBENEN.find((e) => e.typ === typ) ?? EBENEN[EBENEN.length - 1];
export const typVon = (roh: string) => {
  const n = roh.toLowerCase().replace(/[\s-]/g, '');
  return EBENEN.find((e) => e.typ === n || e.namen.includes(n))?.typ ?? 'other';
};

/* ------------------------------------------------------------------------------------------------ Zeichnungen */
const O = '#0a0d14'; // Umriss
const ow = { stroke: O, strokeWidth: 1.25, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
const nurLinie = (farbe: string, breite = 1.25) => ({ fill: 'none', stroke: farbe, strokeWidth: breite, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const });

/** Schatztruhe: gewoelbter Deckel, Kasten, Beschlaege, Schloss. `a` = Grundton, `h` = hell, `d` = dunkel. */
function Truhe({ a, h, d }: { a: string; h: string; d: string }) {
  return (
    <g>
      <path d="M6.5 15.2v-2.6A5 5 0 0 1 11.5 7.6h9a5 5 0 0 1 5 5v2.6z" fill={h} {...ow} />
      <path d="M8.6 9.4q1.6-.9 3-.9h9q1.5 0 2.8.8" {...nurLinie('#fff', 0.9)} opacity={0.55} />
      <rect x="6.5" y="15.2" width="19" height="9.6" rx="1.6" fill={a} {...ow} />
      <path d="M11 7.9v7.3M21 7.9v7.3M11 15.2v9.6M21 15.2v9.6" stroke={d} strokeWidth={1.6} />
      <path d="M6.5 15.2h19" {...ow} />
      <rect x="13.6" y="13" width="4.8" height="5.6" rx="1" fill="#fff7d6" {...ow} strokeWidth={1.05} />
      <path d="M16 14.9v1.8" stroke={O} strokeWidth={1.2} strokeLinecap="round" />
    </g>
  );
}

/** Das Zeichen einer Objektart im 32er-Raster (Mitte 16/16), ohne Aufkleber. */
export function Zeichen({ typ }: { typ: string }): ReactNode {
  switch (typ) {
    case 'chest': return <Truhe a="#f2b01e" h="#ffd34d" d="#a8670c" />;
    case 'rarechest': return <g><Truhe a="#7c6cf2" h="#a99cff" d="#4b3fb3" /><path d="M25.6 5.2l.8 1.8 1.8.8-1.8.8-.8 1.8-.8-1.8-1.8-.8 1.8-.8z" fill="#fff" /></g>;
    case 'spritechest': return <g><Truhe a="#d946ef" h="#f0abfc" d="#86198f" /><circle cx="25.5" cy="7" r="1.6" fill="#fff" /></g>;
    case 'ammo': // gruene Munitionskiste: Deckelleiste, Kasten, drei Patronen vorn
      return (
        <g>
          <rect x="6" y="9.4" width="20" height="3.6" rx="1.2" fill="#4d7c0f" {...ow} />
          <rect x="6" y="13" width="20" height="11.4" rx="1.6" fill="#84cc16" {...ow} />
          <path d="M7.6 14.6h16.8" stroke="#bef264" strokeWidth={1} opacity={0.8} />
          {[10.6, 16, 21.4].map((x) => (
            <g key={x}>
              <path d={`M${x - 1.6} 22.6v-4.4c0-1.3.9-2.6 1.6-3.2.7.6 1.6 1.9 1.6 3.2v4.4z`} fill="#fde68a" stroke={O} strokeWidth={0.95} strokeLinejoin="round" />
              <path d={`M${x - 1.6} 20.4h3.2`} stroke="#b45309" strokeWidth={0.9} />
            </g>
          ))}
        </g>
      );
    case 'vault': // Tresortuer mit Rad
      return (
        <g>
          <rect x="6" y="6" width="20" height="20" rx="3" fill="#94a3b8" {...ow} />
          <rect x="8.2" y="8.2" width="15.6" height="15.6" rx="2" fill="#cbd5e1" stroke="#64748b" strokeWidth={0.9} />
          <circle cx="16" cy="16" r="4.6" fill="#475569" {...ow} />
          <path d="M16 10.4v2M16 19.6v2M10.4 16h2M19.6 16h2" stroke={O} strokeWidth={1.6} strokeLinecap="round" />
          <circle cx="16" cy="16" r="1.5" fill="#e2e8f0" />
        </g>
      );
    case 'buried': // Sandhuegel mit Truhendeckel und Schaufel
      return (
        <g>
          <path d="M4.6 24.4c2.2-5.4 6.4-8 11.4-8s9.2 2.6 11.4 8z" fill="#d6a35c" {...ow} />
          <path d="M11.2 19.4v-1.6a3 3 0 0 1 3-3h3.6a3 3 0 0 1 3 3v1.6z" fill="#f2b01e" {...ow} strokeWidth={1.1} />
          <path d="M20.4 6.6l2.6 2.6-4.2 4.2" fill="none" stroke="#7c4a1a" strokeWidth={2} strokeLinecap="round" />
          <path d="M23.4 5.4l3.2 3.2-1.6 1.6-3.2-3.2z" fill="#cbd5e1" {...ow} strokeWidth={1} />
          <path d="M8 22.4h2M21.6 22.2h2.6" stroke="#a16207" strokeWidth={1.1} strokeLinecap="round" />
        </g>
      );
    case 'lootcannon': // rote Kanone, Kiste im Rohr
      return (
        <g>
          <path d="M8.2 21.4l13-8 2.8 4.4-13 8z" fill="#ef4444" {...ow} />
          <path d="M20.6 12.6l3.2-2 3.4 5.4-3.2 2z" fill="#b91c1c" {...ow} />
          <circle cx="11.2" cy="23" r="3.6" fill="#374151" {...ow} />
          <circle cx="11.2" cy="23" r="1.2" fill="#9ca3af" />
          <rect x="22.4" y="5.4" width="5.4" height="4.4" rx="0.8" fill="#f2b01e" {...ow} strokeWidth={1} />
        </g>
      );
    case 'vending': // Automat: Kasten, Fenster mit Faechern, Tasten, Ausgabe
      return (
        <g>
          <rect x="8.4" y="5.4" width="15.2" height="21.2" rx="2" fill="#a855f7" {...ow} />
          <rect x="10.4" y="7.6" width="7.6" height="11.6" rx="1" fill="#1e1b4b" stroke={O} strokeWidth={0.9} />
          <path d="M10.4 11.4h7.6M10.4 15.2h7.6" stroke="#c4b5fd" strokeWidth={0.9} />
          <circle cx="13" cy="9.6" r="0.9" fill="#fbbf24" /><circle cx="15.6" cy="13.4" r="0.9" fill="#34d399" /><circle cx="13.2" cy="17.2" r="0.9" fill="#f87171" />
          <rect x="19.4" y="8.2" width="2.6" height="2" rx="0.5" fill="#f5f3ff" /><rect x="19.4" y="11.4" width="2.6" height="2" rx="0.5" fill="#f5f3ff" />
          <rect x="10.4" y="21.2" width="11.2" height="3" rx="0.8" fill="#3b0764" />
        </g>
      );
    case 'wanted': // Steckbrief: Pergament mit Kopf und Zeilen
      return (
        <g>
          <path d="M8.4 5.6h15.2v20.8H8.4z" fill="#f1d9a7" {...ow} />
          <path d="M8.4 5.6h15.2v2.8H8.4z" fill="#b45309" {...ow} strokeWidth={1} />
          <circle cx="16" cy="14" r="3" fill="#78350f" />
          <path d="M11.2 21.2c.8-2.4 2.6-3.4 4.8-3.4s4 1 4.8 3.4z" fill="#78350f" />
          <path d="M11 23.8h10" stroke="#92400e" strokeWidth={1} strokeLinecap="round" />
        </g>
      );
    case 'extraction': // Ring mit Pfeil nach oben
      return (
        <g>
          <ellipse cx="16" cy="22.6" rx="9.6" ry="3.4" fill="#065f46" {...ow} />
          <ellipse cx="16" cy="22.2" rx="6.4" ry="1.9" fill="#34d399" />
          <path d="M16 21.4V9.8" stroke={O} strokeWidth={4.6} strokeLinecap="round" />
          <path d="M10.6 12.6L16 6.6l5.4 6" fill="none" stroke={O} strokeWidth={4.6} strokeLinecap="round" strokeLinejoin="round" />
          <path d="M16 21.4V9.8M10.6 12.6L16 6.6l5.4 6" fill="none" stroke="#6ee7b7" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );
    case 'launchpad': // Startrampe: Platte schraeg von oben mit zwei Pfeilen
      return (
        <g>
          <path d="M5.4 21.6L10 9h12l4.6 12.6z" fill="#f97316" {...ow} />
          <path d="M7.4 21.6h17.2l.9 2.8H6.5z" fill="#9a3412" {...ow} strokeWidth={1.1} />
          <path d="M12 16.4l4-4 4 4M12 20l4-4 4 4" fill="none" stroke="#fff7ed" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );
    case 'cannon': // Piratenkanone: Rohr auf Holzwagen
      return (
        <g>
          <path d="M6.4 17.4l14.2-7.2 2.6 5-14.2 7.2z" fill="#475569" {...ow} />
          <rect x="21.2" y="8.6" width="3.4" height="7.2" rx="1.2" transform="rotate(-27 22.9 12.2)" fill="#334155" {...ow} strokeWidth={1.1} />
          <path d="M8.6 21.6h12.6l-1.6 3.2H10.2z" fill="#92400e" {...ow} strokeWidth={1.1} />
          <circle cx="11.4" cy="24.6" r="2.2" fill="#78350f" {...ow} strokeWidth={1} /><circle cx="18.6" cy="24.6" r="2.2" fill="#78350f" {...ow} strokeWidth={1} />
          <path d="M9 15.6l9.6-4.9" stroke="#94a3b8" strokeWidth={0.9} strokeLinecap="round" />
        </g>
      );
    case 'zipline': // zwei Pfosten, Seil, Griff
      return (
        <g>
          <path d="M6.4 26V9.4M25.6 26V14" stroke={O} strokeWidth={3.4} strokeLinecap="round" />
          <path d="M6.4 26V9.4M25.6 26V14" stroke="#cbd5e1" strokeWidth={1.6} strokeLinecap="round" />
          <path d="M6.4 9.6L25.6 14.2" stroke={O} strokeWidth={2.4} strokeLinecap="round" />
          <path d="M6.4 9.6L25.6 14.2" stroke="#f8fafc" strokeWidth={1} strokeLinecap="round" />
          <path d="M15.2 11.8v4.2M13 16.6h4.4" stroke={O} strokeWidth={3} strokeLinecap="round" />
          <path d="M15.2 11.8v4.2M13 16.6h4.4" stroke="#fbbf24" strokeWidth={1.4} strokeLinecap="round" />
        </g>
      );
    case 'portapotty': // blaue Kabine mit Mond in der Tuer
      return (
        <g>
          <path d="M9 9.6a7 3.4 0 0 1 14 0z" fill="#1d4ed8" {...ow} />
          <rect x="9" y="9.6" width="14" height="17" rx="1" fill="#3b82f6" {...ow} />
          <rect x="11.6" y="12" width="8.8" height="12.6" rx="0.8" fill="#60a5fa" stroke={O} strokeWidth={0.9} />
          <path d="M17.4 13.6a1.8 1.8 0 1 0 0 3 2.2 2.2 0 0 1 0-3z" fill="#fef08a" />
          <circle cx="18.6" cy="19.6" r="0.8" fill={O} />
        </g>
      );
    case 'whirlpool': // Wirbel
      return (
        <g>
          <circle cx="16" cy="16" r="10" fill="#0e7490" {...ow} />
          <path d="M16 16a1.6 1.6 0 1 1 1.6 1.6 3.4 3.4 0 1 1 1.8-5.4 5.6 5.6 0 1 1-9 4.4" fill="none" stroke="#a5f3fc" strokeWidth={1.9} strokeLinecap="round" />
        </g>
      );
    case 'sportscar': // flacher Sportwagen von der Seite
      return (
        <g>
          <path d="M4.6 20.2v-2.4l4.2-1 3.6-3.6h6.4l4.2 3.4 3.6.8 .8 2.8z" fill="#ec4899" {...ow} />
          <path d="M13.2 14.4h2.8v2.4h-5zM17.2 14.4h1.4l2.6 2.4h-4z" fill="#1e293b" />
          <circle cx="9.6" cy="20.8" r="2.6" fill="#1f2937" {...ow} /><circle cx="22.4" cy="20.8" r="2.6" fill="#1f2937" {...ow} />
          <circle cx="9.6" cy="20.8" r="0.9" fill="#d1d5db" /><circle cx="22.4" cy="20.8" r="0.9" fill="#d1d5db" />
        </g>
      );
    case 'suv': // hoher Gelaendewagen
      return (
        <g>
          <path d="M5 21.4v-6.2l2.6-5.4h13.6l3.2 5.2 2.6 1v5.4z" fill="#8b5cf6" {...ow} />
          <path d="M8.8 11.6h4.6v3.8H7.2zM15 11.6h5.2l2 3.8H15z" fill="#1e293b" />
          <circle cx="10" cy="22" r="2.8" fill="#1f2937" {...ow} /><circle cx="22" cy="22" r="2.8" fill="#1f2937" {...ow} />
          <circle cx="10" cy="22" r="1" fill="#d1d5db" /><circle cx="22" cy="22" r="1" fill="#d1d5db" />
        </g>
      );
    case 'boat': // Motorboot mit Welle
      return (
        <g>
          <path d="M4.4 17.4h23.2l-3.4 5.6H8.6z" fill="#f8fafc" {...ow} />
          <path d="M7 20.2h18.6" stroke="#0ea5e9" strokeWidth={1.4} />
          <path d="M11 17.4l2-5h6.6l2.4 5z" fill="#0ea5e9" {...ow} />
          <path d="M14 13.6h4.6l1.2 2.6h-6.8z" fill="#1e293b" />
          <path d="M4.6 26.2c1.6-1.2 3.2-1.2 4.8 0s3.2 1.2 4.8 0 3.2-1.2 4.8 0 3.2 1.2 4.8 0 2.4-1 3.4-.4" {...nurLinie('#7dd3fc', 1.5)} />
        </g>
      );
    case 'tires': // Gelaendereifen
      return (
        <g>
          <circle cx="16" cy="16" r="10" fill="#292524" {...ow} />
          {Array.from({ length: 10 }, (_, i) => { const w = (i / 10) * Math.PI * 2; return <rect key={i} x="14.8" y="5.4" width="2.4" height="3" rx="0.6" fill="#57534e" transform={`rotate(${(w * 180) / Math.PI} 16 16)`} />; })}
          <circle cx="16" cy="16" r="5.2" fill="#a8a29e" {...ow} />
          <circle cx="16" cy="16" r="1.8" fill="#44403c" />
        </g>
      );
    case 'service': // rote Zapfsaeule mit Schlauch
      return (
        <g>
          <rect x="7.4" y="6" width="12.4" height="20.4" rx="1.8" fill="#ef4444" {...ow} />
          <rect x="9.6" y="8.4" width="8" height="5" rx="0.8" fill="#fee2e2" stroke={O} strokeWidth={0.9} />
          <rect x="6.4" y="24.2" width="14.4" height="2.4" rx="0.8" fill="#7f1d1d" {...ow} strokeWidth={1} />
          <path d="M19.8 11h2.6l2.2 2.6v7.6a1.6 1.6 0 0 1-3.2 0v-3h-1.6" {...nurLinie(O, 3)} />
          <path d="M19.8 11h2.6l2.2 2.6v7.6a1.6 1.6 0 0 1-3.2 0v-3h-1.6" {...nurLinie('#e5e7eb', 1.3)} />
        </g>
      );
    case 'campfire': // Flamme ueber gekreuzten Scheiten
      return (
        <g>
          <path d="M6.6 25.2l18.8-4.4M25.4 25.2L6.6 20.8" stroke={O} strokeWidth={4.4} strokeLinecap="round" />
          <path d="M6.6 25.2l18.8-4.4M25.4 25.2L6.6 20.8" stroke="#92400e" strokeWidth={2.4} strokeLinecap="round" />
          <path d="M16 4.8c3.8 3.8 6 6.8 6 10.2a6 6 0 0 1-12 0c0-2.1 1-3.8 2.6-5.2.3 2 1.2 3.1 2.4 3.6-.5-3.1.1-5.6 1-8.6z" fill="#f97316" {...ow} />
          <path d="M16 11.6c1.8 1.9 2.8 3.4 2.8 5a2.8 2.8 0 0 1-5.6 0c0-1.6 1-3.1 2.8-5z" fill="#fde047" />
        </g>
      );
    case 'produce': // Kiste mit Apfel und Blatt
      return (
        <g>
          <rect x="5.6" y="16.4" width="20.8" height="9.6" rx="1.2" fill="#a16207" {...ow} />
          <path d="M5.6 21.2h20.8" stroke="#713f12" strokeWidth={1.2} />
          <path d="M16 9.4c-1.5-1.1-6.2-1.4-6.6 3.2-.3 3.2 1.8 6 3.8 6 .9 0 1.4-.5 2.8-.5s1.9.5 2.8.5c2 0 4.1-2.8 3.8-6-.4-4.6-5.1-4.3-6.6-3.2z" fill="#ef4444" {...ow} />
          <path d="M16 9.4V7.2" stroke={O} strokeWidth={1.3} strokeLinecap="round" />
          <path d="M16.4 7.6c1-1.6 2.8-2 4-1.4-.5 1.5-2.1 2.2-4 1.4z" fill="#4ade80" {...ow} strokeWidth={1} />
          <path d="M11.6 11.8q.6-1.3 1.8-1.6" {...nurLinie('#fff', 1)} opacity={0.7} />
        </g>
      );
    case 'slurp': // Slurp-Fass: blaues Fass mit Reifen und Wirbel
      return (
        <g>
          <path d="M9 6.4h14l1.8 9.6L23 25.6H9L7.2 16z" fill="#0ea5e9" {...ow} />
          <path d="M8.2 10.6h15.6M8.2 21.4h15.6" stroke="#0c4a6e" strokeWidth={1.6} />
          <path d="M12.4 16a3.6 3.6 0 1 0 3.6-3.6" {...nurLinie('#e0f2fe', 1.8)} />
          <path d="M16 12.4a1.9 1.9 0 1 1-1.9 1.9" {...nurLinie('#e0f2fe', 1.4)} />
          <path d="M10.2 7.8l-.8 2" stroke="#bae6fd" strokeWidth={1} strokeLinecap="round" opacity={0.8} />
        </g>
      );
    case 'slurptruck': // Tankwagen
      return (
        <g>
          <rect x="4" y="9.6" width="15.6" height="10.4" rx="5" fill="#22d3ee" {...ow} />
          <path d="M19.6 12.4h3.8l3.4 4v4.4h-7.2z" fill="#0891b2" {...ow} />
          <path d="M21 13.6h2l1.6 2.2H21z" fill="#1e293b" />
          <path d="M3.8 20.8h23.4" stroke={O} strokeWidth={1.3} strokeLinecap="round" />
          <path d="M11.8 11.6c1.6 1.9 2.2 2.9 2.2 3.8a2.2 2.2 0 0 1-4.4 0c0-.9.6-1.9 2.2-3.8z" fill="#ecfeff" />
          <circle cx="9" cy="22.2" r="2.4" fill="#1f2937" {...ow} /><circle cx="22.6" cy="22.2" r="2.4" fill="#1f2937" {...ow} />
        </g>
      );
    case 'fishingrod': // Angel mit Rolle, Schnur und Haken
      return (
        <g>
          <path d="M7 26.4L22.6 5.6" stroke={O} strokeWidth={3.6} strokeLinecap="round" />
          <path d="M7 26.4L22.6 5.6" stroke="#d6a35c" strokeWidth={1.8} strokeLinecap="round" />
          <path d="M7 26.4l3.2-4.3" stroke="#57534e" strokeWidth={1.8} strokeLinecap="round" />
          <circle cx="12.4" cy="20.4" r="2.6" fill="#94a3b8" {...ow} />
          <path d="M22.6 5.6c2.4 3.8 2.8 8.6 2.6 12.6" {...nurLinie('#e5e7eb', 1)} />
          <path d="M25.2 18.2c0 2.4-3 2.4-3 .4" {...nurLinie(O, 2.4)} /><path d="M25.2 18.2c0 2.4-3 2.4-3 .4" {...nurLinie('#e5e7eb', 1.1)} />
        </g>
      );
    case 'fishing': // orangefarbener Fisch ueber Wellenkreisen
      return (
        <g>
          <ellipse cx="16" cy="23.6" rx="10" ry="2.8" fill="none" stroke="#7dd3fc" strokeWidth={1.3} />
          <path d="M5.2 14.4c3.6-5 10.4-6 14.6 0-4.2 6-11 5-14.6 0z" fill="#fb923c" {...ow} />
          <path d="M18.8 14.4l6.8-5.2v10.4z" fill="#f97316" {...ow} />
          <path d="M11.2 9.8c1.2 1.4 1.6 3 1.4 4.6M11.2 19c1.2-1.4 1.6-3 1.4-4.6" stroke="#c2410c" strokeWidth={1} fill="none" />
          <circle cx="8.6" cy="13.4" r="1.15" fill={O} />
        </g>
      );
    case 'npc': // Figur (Kopf und Schultern)
      return (
        <g>
          <circle cx="16" cy="11.4" r="4.8" fill="#fcd34d" {...ow} />
          <path d="M6.8 25.4c.8-5.4 4.4-8.2 9.2-8.2s8.4 2.8 9.2 8.2z" fill="#f59e0b" {...ow} />
          <path d="M14.2 9.6q1-1 2.4-.9" {...nurLinie('#fff', 1)} opacity={0.7} />
        </g>
      );
    case 'reboot': // Reboot-Van: blauer Transporter mit Neustart-Pfeil
      return (
        <g>
          <path d="M4.4 21.6V10.4a1.6 1.6 0 0 1 1.6-1.6h14l4.4 5.2 3.2 1.2v6.4z" fill="#3b82f6" {...ow} />
          <path d="M20.4 10.4l3 3.6h-3z" fill="#1e293b" />
          <circle cx="9.2" cy="22.2" r="2.6" fill="#1f2937" {...ow} /><circle cx="22.6" cy="22.2" r="2.6" fill="#1f2937" {...ow} />
          <path d="M15.6 15.2a3.4 3.4 0 1 1-1-2.4" {...nurLinie('#f8fafc', 1.6)} />
          <path d="M15 10.8v2.4h-2.4" {...nurLinie('#f8fafc', 1.6)} />
        </g>
      );
    case 'bush': // Busch
      return (
        <g>
          <path d="M6 24.4c-2.2 0-2.6-4.6.4-5.4-.6-3.6 3.2-5.4 5.4-3.4.6-4.2 7.2-4.8 8.4-.4 2.6-1.4 6 .8 5 4 3.4 1 2.2 5.2.2 5.2z" fill="#22c55e" {...ow} />
          <path d="M10.4 18.6q1.2-1.6 3-1.6M17.4 15.6q1.6-1 3 0" {...nurLinie('#bbf7d0', 1.1)} />
        </g>
      );
    case 'ort': // benannter Ort: Stecknadel
      return (
        <g>
          <path d="M16 27s-7.6-7.4-7.6-13a7.6 7.6 0 0 1 15.2 0c0 5.6-7.6 13-7.6 13z" fill="#f8fafc" {...ow} />
          <circle cx="16" cy="13.8" r="3" fill="#2dd4bf" stroke={O} strokeWidth={1.1} />
        </g>
      );
    case 'landmarke': // Wahrzeichen: kleine Fahne
      return (
        <g>
          <path d="M10 26.4V6" stroke={O} strokeWidth={3.2} strokeLinecap="round" />
          <path d="M10 26.4V6" stroke="#e2e8f0" strokeWidth={1.5} strokeLinecap="round" />
          <path d="M10.8 6.6h12.4l-3 4.2 3 4.2H10.8z" fill="#2dd4bf" {...ow} />
        </g>
      );
    default:
      return <circle cx="16" cy="16" r="5.4" fill="#94a3b8" {...ow} />;
  }
}

/** Der dunkle, abgerundete Aufkleber mit leichtem Schatten (32er-Raster). */
export function Aufkleber() {
  return (
    <g>
      <rect x="1.6" y="2.9" width="28.8" height="28.8" rx="8" fill="#000" opacity={0.42} />
      <rect x="1.6" y="1.6" width="28.8" height="28.8" rx="8" fill="#151b28" stroke="#05070c" strokeWidth={1.2} />
      <rect x="2.6" y="2.6" width="26.8" height="26.8" rx="7.1" fill="none" stroke="#fff" strokeOpacity={0.11} strokeWidth={0.9} />
    </g>
  );
}

/** Welche Arten ein Original-Bild aus dem lokalen Export haben (nur lokal, einmal je Sitzung geprueft). */
let originalSuche: Promise<Set<string>> | null = null;
function originaleSuchen() {
  if (!NUR_LOKAL) return Promise.resolve(new Set<string>());
  originalSuche ??= Promise.all(EBENEN.map((e) => fetch(ORIGINAL_PFAD(e.typ), { method: 'HEAD', cache: 'no-store' })
    .then((r) => (r.ok && (r.headers.get('content-type') ?? '').startsWith('image/') ? e.typ : null)).catch(() => null)))
    .then((l) => new Set(l.filter((x): x is string => !!x)));
  return originalSuche;
}
export function useOriginalSymbole() {
  const [da, setDa] = useState<Set<string>>(new Set());
  useEffect(() => { let weg = false; originaleSuchen().then((s) => { if (!weg) setDa(s); }).catch(() => {}); return () => { weg = true; }; }, []);
  return da;
}

/** Inhalt eines Symbols (Aufkleber + Zeichen oder lokales Original) im 32er-Raster. */
const GROESSER: Record<string, number> = { sportscar: 1.2, suv: 1.12, boat: 1.08, slurptruck: 1.1, reboot: 1.1 };
function Inhalt({ typ, original }: { typ: string; original?: boolean }) {
  const k = (GROESSER[typ] ?? 1) * 1.06;
  return (
    <>
      <Aufkleber />
      {original ? <image href={ORIGINAL_PFAD(typ)} x="5" y="5" width="22" height="22" preserveAspectRatio="xMidYMid meet" />
        : <g transform={`translate(16 16) scale(${k}) translate(-16 -16)`}><Zeichen typ={typ} /></g>}
    </>
  );
}

/** Die <symbol>-Vorlagen fuer die Karte (einmal je SVG einhaengen, dann <use href="#ks-chest" />). */
export function SymbolVorlagen({ original }: { original: Set<string> }) {
  return (
    <defs>
      {EBENEN.map((e) => <symbol key={e.typ} id={`ks-${e.typ}`} viewBox="0 0 32 32" overflow="visible"><Inhalt typ={e.typ} original={original.has(e.typ)} /></symbol>)}
    </defs>
  );
}

/** Symbol als kleines Bild (Seitenleiste, Hinweise). */
export function Abzeichen({ typ, groesse = 22, ohneAufkleber = false, className = '' }: { typ: string; groesse?: number; ohneAufkleber?: boolean; className?: string }) {
  return (
    <svg viewBox={ohneAufkleber ? '3 3 26 26' : '0 0 32 32'} width={groesse} height={groesse} className={`shrink-0 ${className}`} aria-hidden="true">
      {ohneAufkleber ? <Zeichen typ={typ} /> : <Inhalt typ={typ} />}
    </svg>
  );
}

/** Ein Symbol als Bildadresse (fuer den PNG-Export der Karte). */
const ALS_BILD = new Map<string, string>();
export function symbolBild(typ: string) {
  let u = ALS_BILD.get(typ);
  if (!u) {
    u = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="128" height="128">${renderToStaticMarkup(<Inhalt typ={typ} />)}</svg>`)}`;
    ALS_BILD.set(typ, u);
  }
  return u;
}

/*
 * Spawn-Chancen: steht im Export bei einem Objekt `chance`, gilt die. Sonst die Grundchance der Klasse aus den Spieldaten (normale Truhe 67 %,
 * Munitionskiste 75 %). Objekte mit AlwaysSpawn bekommen im Export chance 1. Fuer alle anderen Arten gibt es keine Grundchance.
 * Truhen aus unseren Cup-Replays haben keine Spawn-Chance (dort zaehlt, wie oft sie geoeffnet wurden) - `ausReplays` schaltet sie ab.
 */
export const STANDARD_CHANCE: Record<string, number> = { chest: 0.67, ammo: 0.75 };
export function chanceVon(o: { typ: string; chance?: number | null; beute?: unknown }): { wert: number; standard: boolean } | null {
  if (typeof o.chance === 'number' && Number.isFinite(o.chance)) return { wert: Math.min(1, Math.max(0, o.chance)), standard: false };
  if (o.beute) return null;
  const s = STANDARD_CHANCE[o.typ];
  return s === undefined ? null : { wert: s, standard: true };
}
