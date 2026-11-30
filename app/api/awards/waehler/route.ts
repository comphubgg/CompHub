import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { istAdminAnfrage } from '@/lib/adminPruefung';
import { liesAlleStimmen, liesAusschluss, liesAwards, setzeAusschluss, tagVon } from '@/lib/awards';
import { waehlerAnalyse } from '@/lib/awardsZaehlung.mjs';
import { graeberAusVerlauf, graeberMitNachfolger, kennungVonKonto, kontenFuerAwards } from '@/lib/konten';

/*
 * Die Waehler der Awards - NUR fuer den Admin (Betreiber, 30.11.2026: "ich will sehen, welche Konten wofuer gestimmt haben"). Fuer alle anderen gibt
 * es diese Adresse nicht (404), nie zwischengespeichert, nie indexiert.
 *
 *   GET  -> { waehler: [{ ref, konto: { name, angelegt, bestaetigung[], epicName, discordName }, stimmen: { kat: { tag: nom } }, gesamt, tage,
 *            letzteStimme, gruppe, hinweise[], ausschluss }], gruppen: { A: n } }
 *   POST { ref, ausschliessen: boolean, grund } -> Stimmen dieses Waehlers nicht werten / wieder werten (mit Pruefnotiz)
 *
 * Statt der Waehler-Kennung (Konto- oder Epic-Id) traegt jede Zeile nur "ref", einen Hash, den nur dieser Server zuordnen kann. Die Anschluesse der
 * Konten (lib/konten ips) gehen nur in die Gruppenbildung ein und werden nie ausgegeben - nur "Gruppe A" und die Anzahl.
 *
 * Gibt es das Konto eines Waehlers nicht mehr (Betreiber, 30.11.2026: "(no account)" - warum?), sagt die Zeile "weg": wann und wie es verschwand
 * (geloescht vom Nutzer, vom Admin, oder laut Verlauf von konten.json ersetzt) und, wenn heute ein Konto mit derselben bestaetigten Adresse oder
 * demselben Zugang besteht, "jetzt": dessen Name und ref - verglichen ueber die Merkmale der Grabsteine (lib/konten), nie ueber Adressen in der Antwort.
 * Konten, die vor den Grabsteinen verschwanden, werden einmal im Verlauf von konten.json nachgesehen (lib/konten graeberAusVerlauf).
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NEIN = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' };
const weg = () => NextResponse.json({ error: 'Not found' }, { status: 404, headers: NEIN });
const GEHEIM = process.env.AUTH_COOKIE_SECRET || process.env.DISCORD_CLIENT_SECRET || 'comphub-awards';
const refVon = (w: string) => crypto.createHash('sha256').update(`awards-waehler|${GEHEIM}|${w}`).digest('hex').slice(0, 16);

async function waehlerListe() {
  const a = await liesAwards();
  const [alle, ausschluss, konten] = await Promise.all([liesAlleStimmen(a), liesAusschluss(), kontenFuerAwards()]);
  const nachId = new Map(konten.map((k) => [k.id, k]));
  // Waehler ohne Konto: einmal im Verlauf nachsehen (Zeitpunkt: ihre letzte Stimme - da bestand das Konto sicher noch).
  const fehlend = new Map<string, number>();
  for (const [tag, s] of Object.entries(alle)) {
    for (const [kat, l] of Object.entries(s ?? {})) {
      if (kat.startsWith('_')) continue;
      for (const w of Object.keys(l ?? {})) {
        if (!w.startsWith('k:') || nachId.has(w.slice(2))) continue;
        const t = (s._zeit?.[kat]?.[w] as number | undefined) ?? Date.parse(`${tag}T00:00:00Z`);
        fehlend.set(w.slice(2), Math.max(fehlend.get(w.slice(2)) ?? 0, t));
      }
    }
  }
  await graeberAusVerlauf(fehlend).catch((e) => console.warn('[awards] Verlauf der Konten nicht gelesen:', (e as Error).message));
  const graeber = await graeberMitNachfolger().catch(() => []);
  const grabVon = new Map<string, (typeof graeber)[number]>();
  for (const g of graeber) { grabVon.set(`k:${g.id}`, g); if (g.kennung && !nachId.has(g.id)) grabVon.set(g.kennung, g); }
  const nachEpic = new Map<string, (typeof konten)[number]>();
  for (const k of konten) if (k.epicId && k.epicVerifiziert && (!nachEpic.has(k.epicId) || k.rolle === 'admin')) nachEpic.set(k.epicId, k);
  const kontoVon = (w: string) => (w.startsWith('e:') ? nachEpic.get(w.slice(2)) : w.startsWith('k:') ? nachId.get(w.slice(2)) : undefined);
  const fuerAnalyse = new Map<string, { name: string; angelegt?: string | null; anschluesse?: string[] }>();
  const alleWaehler = new Set<string>();
  for (const s of Object.values(alle)) for (const [k, l] of Object.entries(s ?? {})) if (!k.startsWith('_')) for (const w of Object.keys(l ?? {})) alleWaehler.add(w);
  for (const w of alleWaehler) { const k = kontoVon(w); if (k) fuerAnalyse.set(w, { name: k.name, angelegt: k.angelegt, anschluesse: k.anschluesse }); }
  const analyse = waehlerAnalyse(alle, fuerAnalyse, { heute: tagVon(), tagVon: (ms: number) => tagVon(ms) });
  const gruppen: Record<string, number> = {};
  const stimmenVon = new Map(analyse.map((x) => [x.waehler, x.stimmen]));
  const vorgaenger = new Map<string, string[]>(); // heutige Kennung -> Kennungen geloeschter Konten derselben Person
  for (const [w, g] of grabVon) {
    if (kontoVon(w) || !g.nachfolger || !stimmenVon.has(w)) continue; // nur Vorgaenger, die selbst abgestimmt haben (sonst gibt es keine Zeile)
    const jetzt = kennungVonKonto(g.nachfolger);
    vorgaenger.set(jetzt, [...(vorgaenger.get(jetzt) ?? []), w]);
  }
  const zeilen = analyse.map((x) => {
    const k = kontoVon(x.waehler);
    if (x.gruppe) gruppen[x.gruppe] = x.gruppeGroesse ?? 0;
    const aus = ausschluss[x.waehler];
    const g = k ? undefined : grabVon.get(x.waehler);
    const hinweise = [...x.hinweise];
    // Dieselbe Person vor und nach dem Neuanlegen am selben Tag in derselben Kategorie: gezaehlt wird nur die fruehere Stimme (lib/awards liesZaehlung).
    for (const alt of vorgaenger.get(x.waehler) ?? []) {
      const frueher = stimmenVon.get(alt) ?? {};
      const doppelt = Object.entries(x.stimmen).flatMap(([kat, tage]) => Object.keys(tage).filter((t) => frueher[kat]?.[t]).map((t) => `${kat} (${t})`));
      if (doppelt.length) hinweise.push({ art: 'doppelt', text: `Voted again after the account was re-created: ${doppelt.join(', ')} - only the earlier vote counts` });
    }
    return {
      ref: refVon(x.waehler),
      art: x.waehler.startsWith('e:') ? 'epic' : 'konto',
      konto: k ? {
        name: k.name, angelegt: k.angelegt,
        bestaetigung: [...(k.bestaetigt ? ['email'] : []), ...k.dienste, ...(k.epicVerifiziert ? ['epic'] : [])],
        epicName: k.epicVerifiziert ? k.epicName : null,
        discordName: k.discordName, gesperrt: k.gesperrt,
      } : null,
      // Konto nicht mehr da: wie und wann, und wer es heute ist (Name + ref der Zeile) - keine Adresse, kein Merkmal.
      weg: !k ? {
        art: g ? (g.art === 'verlauf' ? (g.ersetzt ? 'ersetzt' : 'entfernt') : g.art) : 'unbekannt',
        seit: g?.seit ?? null,
        jetzt: g?.nachfolger ? { name: g.nachfolger.name, ref: refVon(kennungVonKonto(g.nachfolger)) } : null,
      } : null,
      vorher: (vorgaenger.get(x.waehler) ?? []).map(refVon),
      stimmen: x.stimmen, gesamt: x.gesamt, tage: x.tage, letzteStimme: x.letzteStimme,
      gruppe: x.gruppe, hinweise,
      ausschluss: aus ? { aktiv: aus.aktiv, grund: aus.grund, seit: aus.seit, verlauf: aus.verlauf } : null,
    };
  });
  return { zeilen, gruppen, refs: new Map([...alleWaehler, ...Object.keys(ausschluss)].map((w) => [refVon(w), w])) };
}

export async function GET() {
  if (!await istAdminAnfrage()) return weg();
  try {
    const { zeilen, gruppen } = await waehlerListe();
    return NextResponse.json({ ok: true, waehler: zeilen, gruppen, stand: Date.now() }, { headers: NEIN });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 424, headers: NEIN });
  }
}

export async function POST(request: Request) {
  if (!await istAdminAnfrage()) return weg();
  const j = await request.json().catch(() => null) as { ref?: unknown; ausschliessen?: unknown; grund?: unknown } | null;
  const ref = String(j?.ref ?? '');
  const grund = String(j?.grund ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 300);
  if (!/^[0-9a-f]{16}$/.test(ref)) return NextResponse.json({ ok: false, error: 'Unknown voter.' }, { status: 400, headers: NEIN });
  if (j?.ausschliessen === true && !grund) return NextResponse.json({ ok: false, error: 'Please give a reason.' }, { status: 400, headers: NEIN });
  try {
    const { refs } = await waehlerListe();
    const w = refs.get(ref);
    if (!w) return NextResponse.json({ ok: false, error: 'Unknown voter.' }, { status: 404, headers: NEIN });
    const e = await setzeAusschluss(w, j?.ausschliessen === true, grund || 'votes counted again');
    return NextResponse.json({ ok: true, ausschluss: { aktiv: e.aktiv, grund: e.grund, seit: e.seit, verlauf: e.verlauf } }, { headers: NEIN });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 424, headers: NEIN });
  }
}
