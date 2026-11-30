import { NextResponse } from 'next/server';
import { istAdminAnfrage } from '@/lib/adminPruefung';

/*
 * #connect-account im CompHub-Discord (lib/discordVerbinden) - die Knoepfe auf /admin/accounts ("Discord · #connect-account").
 *
 *   GET                                   Stand: gepostet?, Kanal, Schalter, letzter Rollen-Abgleich
 *   POST { was: 'posten' }                Post / update #connect-account (Kanal anlegen oder #epic-verification umbenennen, vier Aushaenge, Rollen)
 *   POST { was: 'pruefen' }               Check bot permissions (Rechte, Rollen-Reihenfolge inkl. "Streamer")
 *   POST { was: 'sync' }                  Sync roles: jedes Konto mit Discord bekommt "CompHub Account" (+ Verified / Streamer)
 *   POST { was: 'befehle' }               Register commands: /comphub, /stats, /cup, /help, /link-account, /unlink-account als Gildenbefehle
 *   POST { was: 'spitzname' | 'streamer', an: boolean }   Schalter
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
// "Sync roles" geht alle Konten durch (mit Pausen gegen Discords Bremse) - hoechstens vier Minuten, dann sagt es "press again".
export const maxDuration = 300;

export async function GET() {
  if (!await istAdminAnfrage()) return NextResponse.json({ fehler: 'nicht erlaubt' }, { status: 403 });
  const { verbindenAuskunft } = await import('@/lib/discordVerbinden');
  return NextResponse.json({ ok: true, ...(await verbindenAuskunft()) });
}

export async function POST(request: Request) {
  if (!await istAdminAnfrage()) return NextResponse.json({ fehler: 'nicht erlaubt' }, { status: 403 });
  const k = await request.json().catch(() => ({})) as { was?: string; an?: unknown };
  try {
    const V = await import('@/lib/discordVerbinden');
    let r: { ok: boolean; text: string };
    if (k.was === 'posten') r = await V.verbindenPosten();
    else if (k.was === 'pruefen') { const p = await V.verbindenPruefen(); r = { ok: p.ok, text: p.zeilen.join('\n') }; }
    else if (k.was === 'sync') r = await V.rollenAbgleichen();
    else if (k.was === 'befehle') r = await (await import('@/lib/discord')).befehleEinrichten();
    else if (k.was === 'spitzname') {
      const an = k.an === true;
      await V.aendereStand((s) => { s.spitzname = an; });
      r = { ok: true, text: an ? 'Verified players get their Epic name as server nickname.' : 'Nicknames stay as they are.' };
    } else if (k.was === 'streamer') {
      const an = k.an === true;
      await V.aendereStand((s) => { s.streamerRolle = an; });
      r = { ok: true, text: an ? 'Linking Twitch gives the "Streamer" role. Press "Update #connect-account" so the Twitch post says so.' : 'No "Streamer" role for linked Twitch (roles already given stay). Press "Update #connect-account" so the Twitch post says so.' };
    } else r = { ok: false, text: 'Unknown action.' };
    return NextResponse.json({ ...r, ...(await V.verbindenAuskunft()) }, { status: r.ok ? 200 : 207 });
  } catch (e) {
    return NextResponse.json({ ok: false, text: (e as Error).message }, { status: 424 });
  }
}
