import { NextRequest } from 'next/server';
import { ergebnisSeite, leseMarke, markeEinloesen } from '@/lib/discordEpicKonto';
import { kontoAus, nachDienst, nachId, verknuepfe } from '@/lib/konten';

/*
 * "Connect CompHub account" aus Kategorie CONNECT ACCOUNT (lib/discordVerbinden): der persoenliche Link /api/discord/verbinden/<Inhalt>/<Unterschrift>.
 * Die Marke steht im Pfad (statt ?m=), weil die Anmeldeseite als Ruecksprung (?weiter=) nur einen Pfad annimmt.
 *
 *   Angemeldet auf der Seite  -> Discord (aus der Marke) an dieses Konto, Rolle "CompHub Account", DM. Fertig.
 *   Nicht angemeldet          -> Auswahl: "Continue with Discord" (Anmeldung mit Discord - findet das Konto oder legt es an, app/api/auth/discord/callback
 *                                Weg "verbinden") oder erst mit dem vorhandenen Konto anmelden (kommt hierher zurueck).
 * Gehoert dieses Discord-Konto schon einem anderen CompHub-Konto, wird nichts umgehaengt - die Seite sagt es.
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const html = (s: string) => s.replace(/[<>&"]/g, '');

export async function GET(req: NextRequest, { params }: { params: Promise<{ inhalt: string; sig: string }> }) {
  const { inhalt, sig } = await params;
  const marke = `${inhalt}.${sig}`;
  const m = leseMarke(marke);
  if (!m) return ergebnisSeite(false, 'Link expired', 'This link is only valid for 10 minutes and works once. Press <b>Connect CompHub account</b> in #comphub-account on the CompHub Discord again.');

  const kontoId = kontoAus(req.cookies.get('streamer_dashboard_konto')?.value);
  const konto = kontoId ? await nachId(kontoId) : null;
  if (!konto || konto.gesperrt) {
    const pfad = `/api/discord/verbinden/${inhalt}/${sig}`;
    return ergebnisSeite('frage', 'Connect your CompHub account',
      'Sign in to connect this Discord account to CompHub.',
      `<a class="k" href="/api/auth/discord/authorize?verbinden=${encodeURIComponent(marke)}">Continue with Discord</a>`
      + '<p style="font-size:13px;color:#9ca3af;margin:6px 0 0">Finds your CompHub account (or creates one if you have none).</p>'
      + `<a class="k z" href="/sign-in?weiter=${encodeURIComponent(pfad)}">I have an account with email and password</a>`
      + '<p style="font-size:13px;color:#9ca3af;margin:6px 0 0">Sign in, then you come back here and it is connected.</p>');
  }

  const anderes = await nachDienst('discord', m.discordId);
  if (anderes && anderes.id !== konto.id) {
    return ergebnisSeite(false, 'Discord already connected',
      'This Discord account is already connected to a different CompHub account. Sign in with that account, or remove Discord there first (thecomphub.com/account).');
  }
  const e = await markeEinloesen(marke);
  if ('grund' in e) {
    return ergebnisSeite(false, e.grund === 'verbraucht' ? 'Link already used' : 'Link expired',
      'Press <b>Connect CompHub account</b> in #comphub-account on the CompHub Discord again for a new link.');
  }
  if (konto.dienste?.discord !== m.discordId) await verknuepfe(konto.id, 'discord', m.discordId);
  try {
    await (await import('@/lib/discordVerbinden')).nachKontoVerbunden(m.discordId, konto);
  } catch { /* die Verbindung steht trotzdem */ }
  return ergebnisSeite(true, 'Connected to CompHub',
    `Connected to <b>${html(konto.name)}</b>. You can close this tab - back in Discord you have the CompHub Account role and a DM.`);
}
