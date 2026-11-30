import { NextResponse } from 'next/server';
import { speicher } from '@/lib/ablage';
import { istAdminAnfrage } from '@/lib/adminPruefung';
import { v2Einstellung, v2EinstellungSetzen, V2_STUFEN, type V2Offen } from '@/lib/v2Zugang';
import { tabelleAbgelehnt, V2_TABELLEN, v2TabellenName } from '@/lib/v2Dienste';

/*
 * V2 verwalten (Admin -> Accounts, Karte "V2"): fuer wen V2 offen ist, und die festen Tabellen des Hubs in der privaten Ablage
 * (lib/v2Dienste V2_TABELLEN - nur eigene Daten und reine Fakten-Tabellen, nie Spieldateien-Kunst).
 *   GET                  Stufe und welche Tabellen da sind
 *   POST { offen }       Stufe setzen: admin | recht | vip | alle
 *   PUT ?name=<datei>    Tabelle hochladen (Koerper: das JSON)
 *   DELETE ?name=<datei> Tabelle entfernen
 */
export const dynamic = 'force-dynamic';
const KOPF = { 'Cache-Control': 'private, no-store', 'Netlify-CDN-Cache-Control': 'no-store' };

async function stand() {
  const tabellen = await Promise.all(Object.entries(V2_TABELLEN).map(async ([name, art]) => {
    let da = false;
    try { da = !!(await speicher.lies(v2TabellenName(name))); } catch { /* nicht erreichbar */ }
    return { name, art, da };
  }));
  return { offen: (await v2Einstellung()).offen, tabellen };
}

export async function GET() {
  if (!(await istAdminAnfrage())) return NextResponse.json({ fehler: 'nur Admin' }, { status: 403, headers: KOPF });
  return NextResponse.json(await stand(), { headers: KOPF });
}

export async function POST(request: Request) {
  if (!(await istAdminAnfrage())) return NextResponse.json({ fehler: 'nur Admin' }, { status: 403, headers: KOPF });
  const koerper = await request.json().catch(() => ({})) as { offen?: string };
  if (!V2_STUFEN.includes(koerper.offen as V2Offen)) return NextResponse.json({ fehler: 'unknown setting' }, { status: 400, headers: KOPF });
  await v2EinstellungSetzen(koerper.offen as V2Offen);
  return NextResponse.json(await stand(), { headers: KOPF });
}

export async function PUT(request: Request) {
  if (!(await istAdminAnfrage())) return NextResponse.json({ fehler: 'nur Admin' }, { status: 403, headers: KOPF });
  const name = new URL(request.url).searchParams.get('name') ?? '';
  if (!V2_TABELLEN[name]) return NextResponse.json({ fehler: 'This file is not allowed online.' }, { status: 400, headers: KOPF });
  const text = await request.text();
  const grund = tabelleAbgelehnt(text);
  if (grund) return NextResponse.json({ fehler: grund }, { status: 400, headers: KOPF });
  await speicher.schreib(v2TabellenName(name), Buffer.from(text, 'utf8'));
  return NextResponse.json(await stand(), { headers: KOPF });
}

export async function DELETE(request: Request) {
  if (!(await istAdminAnfrage())) return NextResponse.json({ fehler: 'nur Admin' }, { status: 403, headers: KOPF });
  const name = new URL(request.url).searchParams.get('name') ?? '';
  if (!V2_TABELLEN[name]) return NextResponse.json({ fehler: 'unknown file' }, { status: 400, headers: KOPF });
  await speicher.loesche(v2TabellenName(name));
  return NextResponse.json(await stand(), { headers: KOPF });
}
