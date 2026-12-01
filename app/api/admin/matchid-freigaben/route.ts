import { NextResponse } from 'next/server';
import { wer } from '@/lib/pov';
import { getToken, holeTop } from '@/lib/epicCups';
import { epicIdNorm, freigabeDazu, freigabeWeg, freigaben, freigabenSenden, vorrang, vorrangDazu, vorrangWeg } from '@/lib/matchIdFreigaben';

/*
 * Die Freigabeliste des Bot-Kontos (lib/matchIdFreigaben) - nur fuer den Admin, im Match-ID-Finder.
 *
 *   GET                       -> { ok, eintraege: [{ id, name, seit, von }], dienst: { ids } | null, prioritaet: [...], anfragen: <Dienst GET /anfragen> | null }
 *   POST { eingabe }          -> Epic-Konto-Id (32 Zeichen) oder genauer Epic-Name; nimmt das Konto auf
 *   POST { aktion: 'vorrang', eingabe }                  -> Vorrang-Ziele: Epic-Ids oder genaue Namen, getrennt durch Komma/Zeilenumbruch
 *   POST { aktion: 'quali', eventId, windowId, bis }     -> Vorrang-Ziele: alle Spieler der Teams auf Rang 1..bis dieses Fensters (Epic-Bestenliste)
 *   DELETE ?id=<epicId>       -> nimmt es heraus;  DELETE ?vorrang=<epicId|alle> -> Vorrang-Ziel(e) heraus
 *
 * Aufgenommen heisst: schickt dieses Konto dem Bot "comphub." selbst eine Freundschaftsanfrage, wird sie angenommen. Vorrang-Ziele bekommen zudem
 * selbst eine Anfrage vom Bot (gedrosselt, Takt im XMPP-Dienst) - ihr Stand (angenommen / offen / abgelehnt ...) kommt aus GET /anfragen des Dienstes.
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const nie = { 'Cache-Control': 'no-store' };
const HEX32 = /^[0-9a-f]{32}$/;

async function nurAdmin() {
  const ich = await wer();
  return ich.rolle === 'admin' ? ich : null;
}

/** Ein Abruf beim XMPP-Dienst (nur im Compose-Netz). */
async function vomDienst<T>(pfad: string): Promise<T | null> {
  const d = (process.env.XMPP_DIENST_URL || '').replace(/\/+$/, '');
  if (!d) return null;
  try {
    const r = await fetch(`${d}${pfad}`, { cache: 'no-store', signal: AbortSignal.timeout(4_000), headers: process.env.XMPP_DIENST_GEHEIM ? { Authorization: `Bearer ${process.env.XMPP_DIENST_GEHEIM}` } : {} });
    return r.ok ? await r.json() as T : null;
  } catch { return null; }
}
/** Was der XMPP-Dienst gerade haelt - zur Kontrolle in der Anzeige. "prioritaet" fehlt bei einem Dienst von vor dem 01.12.2026. */
const dienstStand = () => vomDienst<{ ids: string[]; prioritaet?: string[] }>('/freigaben');
/** Stand der eigenen Anfragen des Bots (Takt, heute gesendet, je Vorrang-Ziel der Stand). */
const anfragenStand = () => vomDienst<unknown>('/anfragen');
const gleich = (a: string[], b: string[]) => a.slice().sort().join() === b.slice().sort().join();

/** Ein genauer Epic-Name -> Konto (wie /api/match-finder?name=). */
async function kontoZuName(name: string): Promise<{ id: string; name: string } | null> {
  const { token } = await getToken();
  for (const v of [...new Set([name, name.replace(/!/g, 'ǃ'), name.replace(/ǃ/g, '!')])]) {
    const r = await fetch(`https://account-public-service-prod.ol.epicgames.com/account/api/public/account/displayName/${encodeURIComponent(v)}`,
      { headers: { Authorization: token }, cache: 'no-store', signal: AbortSignal.timeout(8_000) });
    if (!r.ok && r.status !== 404) throw new Error(`Epic ${r.status}`);
    const j = r.ok ? await r.json() as { id?: string; displayName?: string } : null;
    if (j?.id) return { id: epicIdNorm(j.id), name: j.displayName ?? name };
  }
  return null;
}

export async function GET() {
  if (!await nurAdmin()) return NextResponse.json({ ok: false, error: 'Nur für den Admin.' }, { status: 403, headers: nie });
  const [eintraege, prioritaet] = await Promise.all([freigaben(), vorrang()]);
  let dienst = await dienstStand();
  // Weicht der Dienst ab (z. B. nach einem Neustart), gleich nachschicken.
  if (dienst && (!gleich(dienst.ids, eintraege.map((e) => e.id)) || (dienst.prioritaet && !gleich(dienst.prioritaet, prioritaet.map((e) => e.id))))
    && await freigabenSenden()) dienst = await dienstStand();
  return NextResponse.json({ ok: true, eintraege, dienst, prioritaet, anfragen: await anfragenStand() }, { headers: nie });
}

/** Die Spieler der Teams auf Rang 1..bis eines Cup-Fensters (Epic-Bestenliste, wie /api/cup-leaderboard). */
async function qualifizierte(eventId: string, windowId: string, bis: number): Promise<{ id: string; name: string }[]> {
  const top = await holeTop(eventId, windowId, bis);
  const raus: { id: string; name: string }[] = [];
  for (const e of (top.entries ?? []).filter((x) => x.rank >= 1 && x.rank <= bis).sort((x, y) => x.rank - y.rank)) {
    const namen = new Map((e.players ?? []).map((p) => [epicIdNorm(p.id), p.name]));
    for (const id of String(e.teamId ?? '').split(':').map(epicIdNorm).filter((x) => HEX32.test(x))) raus.push({ id, name: namen.get(id) ?? '' });
  }
  return raus;
}

async function vorrangPost(ich: { name?: string }, body: { aktion?: string; eingabe?: string; eventId?: string; windowId?: string; bis?: number }) {
  const von = ich.name || 'admin';
  let neu: { id: string; name: string }[] = [];
  let quelle = von;
  if (body.aktion === 'quali') {
    const eventId = String(body.eventId ?? '').trim();
    const windowId = String(body.windowId ?? '').trim();
    const bis = Math.floor(Number(body.bis));
    if (!/^[\w-]{3,120}$/.test(eventId) || !/^[\w-]{3,120}$/.test(windowId) || !(bis >= 1 && bis <= 100)) {
      return NextResponse.json({ ok: false, error: 'Event, window and a rank limit (1-100) are required.' }, { status: 400, headers: nie });
    }
    try { neu = await qualifizierte(eventId, windowId, bis); } catch {
      return NextResponse.json({ ok: false, error: 'Epic leaderboard not reachable right now.' }, { status: 424, headers: nie });
    }
    if (!neu.length) return NextResponse.json({ ok: false, error: 'No leaderboard entries for this window yet.' }, { status: 404, headers: nie });
    quelle = `${windowId} Top ${bis}`;
  } else {
    const teile = [...new Set(String(body.eingabe ?? '').split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean))].slice(0, 100);
    if (!teile.length) return NextResponse.json({ ok: false, error: 'Paste Epic account ids or exact Epic names.' }, { status: 400, headers: nie });
    const fehlt: string[] = [];
    for (const t of teile) {
      if (HEX32.test(epicIdNorm(t))) { neu.push({ id: epicIdNorm(t), name: '' }); continue; }
      const k = await kontoZuName(t).catch(() => null);
      if (k) neu.push(k); else fehlt.push(t);
    }
    if (!neu.length) return NextResponse.json({ ok: false, error: `Not found: ${fehlt.slice(0, 5).join(', ')}` }, { status: 404, headers: nie });
  }
  const r = await vorrangDazu(neu, quelle);
  return NextResponse.json({ ok: true, prioritaet: r.liste, dazu: r.dazu, gesendet: r.gesendet, eintraege: await freigaben(), dienst: await dienstStand(), anfragen: await anfragenStand() }, { headers: nie });
}

export async function POST(request: Request) {
  const ich = await nurAdmin();
  if (!ich) return NextResponse.json({ ok: false, error: 'Nur für den Admin.' }, { status: 403, headers: nie });
  const body = await request.json().catch(() => ({})) as { aktion?: string; eingabe?: string; eventId?: string; windowId?: string; bis?: number };
  if (body.aktion === 'vorrang' || body.aktion === 'quali') return vorrangPost(ich, body);
  const { eingabe } = body;
  const roh = String(eingabe ?? '').trim();
  if (!roh || roh.length > 60) return NextResponse.json({ ok: false, error: 'Epic-Name oder Konto-Id eingeben.' }, { status: 400, headers: nie });
  let konto: { id: string; name: string } | null;
  try {
    konto = HEX32.test(epicIdNorm(roh)) ? { id: epicIdNorm(roh), name: '' } : await kontoZuName(roh);
  } catch {
    return NextResponse.json({ ok: false, error: 'Epic antwortet gerade nicht' }, { status: 424, headers: nie });
  }
  if (!konto) return NextResponse.json({ ok: false, error: `Kein Epic-Konto "${roh}" gefunden.` }, { status: 404, headers: nie });
  const r = await freigabeDazu(konto.id, konto.name, ich.name || 'admin');
  return NextResponse.json({ ok: true, eintraege: r.liste, gesendet: r.gesendet, dienst: await dienstStand() }, { headers: nie });
}

export async function DELETE(request: Request) {
  if (!await nurAdmin()) return NextResponse.json({ ok: false, error: 'Nur für den Admin.' }, { status: 403, headers: nie });
  const sp = new URL(request.url).searchParams;
  if (sp.has('vorrang')) {
    const v = await vorrangWeg(sp.get('vorrang') ?? '');
    return NextResponse.json({ ok: true, prioritaet: v.liste, gesendet: v.gesendet, eintraege: await freigaben(), dienst: await dienstStand(), anfragen: await anfragenStand() }, { headers: nie });
  }
  const id = sp.get('id') ?? '';
  const r = await freigabeWeg(id);
  return NextResponse.json({ ok: true, eintraege: r.liste, gesendet: r.gesendet, dienst: await dienstStand() }, { headers: nie });
}
