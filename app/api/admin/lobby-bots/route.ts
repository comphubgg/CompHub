import { NextResponse } from 'next/server';
import { istAdminAnfrage } from '@/lib/adminPruefung';
import { lobbyBotFreunde, lobbyBotFreundAktion } from '@/lib/lobbyDienst';

/*
 * Die Freunde der Lobby-Bots, die sie fuer Events geschlossen haben, mit geplanter Entfernung (lib/lobbyFreunde.mjs) - nur Admin, serverseitig
 * geprueft. Angezeigt auf /cup (app/cup/BotFreundeTafel.tsx), auch solange der Cup offline ist.
 *
 *   GET                                         je Bot die verfolgten Freunde (Epic-Id, Name, Grund, seit, geplant ab, warum)
 *   POST { bot, epicId, was: 'jetzt' }          "Remove now" (verteilt wie das automatische Entfernen)
 *   POST { bot, epicId, was: 'behalten' }       "Keep": nicht mehr verfolgen - der Bot entfernt diesen Freund nie automatisch
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const privat = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' };

export async function GET() {
  if (!await istAdminAnfrage()) return NextResponse.json({ ok: false, text: 'not allowed' }, { status: 403, headers: privat });
  const d = await lobbyBotFreunde();
  return NextResponse.json(d ? { ok: true, ...d } : { ok: false, text: 'The lobby service is not reachable.' }, { headers: privat });
}

export async function POST(request: Request) {
  if (!await istAdminAnfrage()) return NextResponse.json({ ok: false, text: 'not allowed' }, { status: 403, headers: privat });
  const k = await request.json().catch(() => ({})) as Record<string, unknown>;
  const bot = Number(k.bot);
  const epicId = String(k.epicId ?? '').replace(/-/g, '').toLowerCase();
  const was = k.was === 'behalten' ? 'behalten' : k.was === 'jetzt' ? 'jetzt' : null;
  if (!Number.isInteger(bot) || !/^[0-9a-f]{32}$/.test(epicId) || !was) return NextResponse.json({ ok: false, text: 'bot, epicId, was' }, { status: 400, headers: privat });
  const r = await lobbyBotFreundAktion(bot, epicId, was);
  if (!r) return NextResponse.json({ ok: false, text: 'The lobby service is not reachable.' }, { status: 503, headers: privat });
  return NextResponse.json({ ok: r.ok, text: r.ok ? (was === 'jetzt' ? 'Removed within the next minutes (spread out).' : 'Kept - the bot never removes this friend automatically.') : r.fehler ?? 'Failed.' }, { status: r.ok ? 200 : 404, headers: privat });
}
