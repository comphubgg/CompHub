import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { kontoAus, nachId } from '@/lib/konten';
import { istAdminAnfrage } from '@/lib/adminPruefung';
import {
  creatorAuskunft, sessionAuskunft, darfCreator, creatorNach, kartenWahl, creatorAendern, sessionAnlegen, sessionAendern, sessionLoeschen,
  qualiSetzen, anmelden, abmelden, dropSetzen, demoStart, demoEnde, demoDrop, imDemoModus, dropVerwalten, entscheiden, spielManuell, spielLoeschen, sessionsVon, creatorSperrliste, creatorSperre, creatorEntsperren,
} from '@/lib/creator';
import { epicNamenSuche } from '@/lib/konten';
import { STANDARD_PLATZ, STANDARD_ELIM, MODI } from '@/lib/creatorWertung.mjs';

/*
 * Creator-Seiten (lib/creator) - eine Schnittstelle fuer die oeffentliche Seite, die Anmeldung und das Creator-Admin.
 *
 *   GET ?slug=                       -> Profil (mit Twitch-Live-Stand) und Sessions
 *   GET ?slug=&session=              -> eine Session: Teams, Drop Map, Leaderboard, Spiele mit Endkarte, eigene Anmeldung (Creator: alles)
 *   GET ?slug=&verwalten=1           -> fuer /c/<slug>/manage: Karten zur Wahl, Vorgaben, alle Sessions (nur Creator/Admin)
 *   POST { slug, session, was, ... } -> Spieler: anmelden, abmelden, drop ({ form }). Creator: drop-karte ({ art: formen|standard|sperren|team|leeren }), profil, session-neu, session-aendern, session-loeschen,
 *                                       anmeldung, quali, manuell, spiel-loeschen, sperre { epicId, name, grund }, entsperren { epicId },
 *                                       epic-suche { q } (Sperrliste NUR dieses Creators).
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const nie = { 'Cache-Control': 'no-store' };

async function ich() {
  const id = kontoAus((await cookies()).get('streamer_dashboard_konto')?.value);
  const k = id ? await nachId(id) : null;
  return k && !k.gesperrt ? k : null;
}

/** Twitch: Live-Stand, Bild und Banner des Kanals (lib/streamerSeite, eine Minute gemerkt). Ohne Twitch-Zugang: null. */
async function twitchVon(login: string | null) {
  if (!login) return null;
  try {
    const { streamerDaten } = await import('@/lib/streamerSeite');
    const d = await streamerDaten(login);
    return d ? { login: d.login, name: d.name, bild: d.bild, banner: d.banner, bio: d.bio, live: d.live } : null;
  } catch { return null; }
}

export async function GET(request: Request) {
  const p = new URL(request.url).searchParams;
  const slug = (p.get('slug') ?? '').trim().toLowerCase();
  if (!/^[a-z0-9-]{3,32}$/.test(slug)) return NextResponse.json({ ok: false, fehler: 'Unknown creator.' }, { status: 404, headers: nie });
  const [k, admin] = await Promise.all([ich(), istAdminAnfrage()]);
  const verwalter = darfCreator(k, slug, admin);
  const session = p.get('session');
  if (session) {
    const a = await sessionAuskunft(slug, session, k, verwalter);
    if (!a) return NextResponse.json({ ok: false, fehler: 'Unknown session.' }, { status: 404, headers: nie });
    return NextResponse.json({ ok: true, ...a }, { headers: nie });
  }
  if (p.get('verwalten')) {
    if (!verwalter) return NextResponse.json({ ok: false, fehler: k ? 'This account cannot manage this creator page.' : 'Please sign in.' }, { status: k ? 403 : 401, headers: nie });
    const c = await creatorNach(slug);
    if (!c) return NextResponse.json({ ok: false, fehler: 'Unknown creator.' }, { status: 404, headers: nie });
    const sessions = await sessionsVon(slug);
    return NextResponse.json({
      ok: true, creator: c, karten: await kartenWahl(), vorgabe: { platz: STANDARD_PLATZ, elim: STANDARD_ELIM }, modi: MODI,
      sessions: await Promise.all(sessions.sort((a, b) => b.beginn - a.beginn).map(async (s) => (await sessionAuskunft(slug, s.id, k, true))!)),
      sperrliste: await creatorSperrliste(slug),
      admin,
    }, { headers: nie });
  }
  const a = await creatorAuskunft(slug);
  if (!a) return NextResponse.json({ ok: false, fehler: 'Unknown creator.' }, { status: 404, headers: nie });
  return NextResponse.json({ ok: true, ...a, twitch: await twitchVon(a.creator.twitch), verwalter }, { headers: nie });
}

export async function POST(request: Request) {
  const e = await request.json().catch(() => ({})) as Record<string, unknown>;
  const slug = String(e.slug ?? '').trim().toLowerCase();
  const session = String(e.session ?? '');
  const was = String(e.was ?? '');
  const [k, admin] = await Promise.all([ich(), istAdminAnfrage()]);
  if (!(await creatorNach(slug))) return NextResponse.json({ ok: false, fehler: 'Unknown creator.' }, { status: 404, headers: nie });

  // Demo-Spielermodus (nur Demo-Sessions des Demo-Creators, lib/creator demoUeberlagern): starten, beenden - und solange er laeuft, gehen
  // "drop" und "abmelden" nur in den eigenen Demo-Zustand, nie in die echte Session.
  if (was === 'anmelden' && await imDemoModus(slug, session, k)) {
    return NextResponse.json({ ok: false, fehler: 'In demo player mode your sign-up is simulated - leave the demo to sign up for real.' }, { status: 400, headers: nie });
  }
  if (was === 'demo-start' || was === 'demo-ende' || (['abmelden', 'drop'].includes(was) && await imDemoModus(slug, session, k))) {
    if (!k) return NextResponse.json({ ok: false, fehler: 'Please sign in to your CompHub account first.' }, { status: 401, headers: nie });
    const r = was === 'demo-start' ? await demoStart(slug, session, k, e.als)
      : was === 'drop' ? await demoDrop(slug, session, k, e.punkt === null || e.form === null ? null : typeof e.form === 'string' ? { form: e.form } : (e.punkt as { form?: unknown }) ?? null)
        : await demoEnde(slug, session, k);
    return NextResponse.json(r, { status: r.ok ? 200 : 400, headers: nie });
  }

  // Spieler
  if (['anmelden', 'abmelden', 'drop'].includes(was)) {
    if (!k) return NextResponse.json({ ok: false, fehler: 'Please sign in to your CompHub account first.' }, { status: 401, headers: nie });
    const r = was === 'anmelden' ? await anmelden(slug, session, k, { team: e.team })
      : was === 'abmelden' ? await abmelden(slug, session, k)
        // Die Form der Drop Map ({ form }), alte Aufrufe mit { x, y } bekommen die Form unter dem Punkt; null gibt die Stelle frei.
        : await dropSetzen(slug, session, k, e.punkt === null || e.form === null ? null : typeof e.form === 'string' ? { form: e.form } : (e.punkt as { form?: unknown; x?: unknown; y?: unknown }) ?? null);
    return NextResponse.json(r, { status: r.ok ? 200 : 400, headers: nie });
  }

  // Creator
  if (!darfCreator(k, slug, admin)) return NextResponse.json({ ok: false, fehler: 'This account cannot manage this creator page.' }, { status: 403, headers: nie });
  const felder = (e.felder ?? {}) as Record<string, unknown>;
  // Das Demo-Merkmal setzt nur der Admin.
  if (!admin) { delete felder.demo; delete e.demo; }
  const r = was === 'profil' ? await creatorAendern(slug, felder)
    : was === 'session-neu' ? await sessionAnlegen(slug, felder)
      : was === 'session-aendern' ? await sessionAendern(slug, session, felder)
        : was === 'session-loeschen' ? { ok: await sessionLoeschen(slug, session) }
          : was === 'anmeldung' ? await entscheiden(slug, session, String(e.kontoId ?? ''), String(e.status ?? ''))
            : was === 'quali' ? await qualiSetzen(slug, session, { ids: e.ids, vonSession: e.vonSession, topN: e.topN, ersetzen: e.ersetzen })
              : was === 'manuell' ? await spielManuell(slug, session, Number(e.nr), e.teams)
                : was === 'spiel-loeschen' ? await spielLoeschen(slug, session, Number(e.nr))
                  : was === 'sperre' ? await creatorSperre(slug, { epicId: e.epicId, name: e.name, grund: e.grund }, k?.name ?? 'creator')
                    : was === 'entsperren' ? await creatorEntsperren(slug, String(e.epicId ?? ''))
                      : was === 'epic-suche' ? { ok: true, treffer: await epicNamenSuche(String(e.q ?? '')) }
                        : was === 'drop-karte' ? await dropVerwalten(slug, session, e)
                  : { ok: false, fehler: 'Unknown action.' };
  return NextResponse.json(r, { status: r.ok ? 200 : 400, headers: nie });
}
