'use client';

import { ortJetzt } from '@/app/lib/ort';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import VIPLoginForm from '../login/VIPLoginForm';

import T from '@/app/components/T';
import SpielerPlatzhalter from '@/app/components/SpielerPlatzhalter';
import { useT } from '@/app/components/SprachProvider';
import { useSektionen, zustandFuer } from '@/app/lib/sektionen-stand';
import { sichtbarerTakt, geteilterAbruf, vergissAbruf } from '@/app/lib/takt';
import V2Schalter from './V2Schalter';

/*
 * Die Leiste und die schaltbaren Bereiche sind dieselbe Liste.
 *
 * "schluessel" verbindet den Eintrag mit dem Zustand aus
 * data/sektionen.json. Steht ein Bereich auf "offline", faellt er hier
 * heraus - fuer alle ausser dem Admin, der ihn weiterhin sieht, mit einer
 * kleinen Marke daneben.
 */
const navItems: Array<{ href: string; label: string; schluessel: string; gold?: boolean }> = [
  { href: '/', label: 'Home', schluessel: 'home' },
  { href: '/streams', label: 'Streams', schluessel: 'streams' },
  { href: '/power-rankings', label: 'Rankings', schluessel: 'rankings' },
  { href: '/events', label: 'Events', schluessel: 'events' },
  // Der CompHub Cup steht nicht mehr in der Leiste - auch nicht fuer den Admin (Betreiber, 5.12.2026: "Er soll nicht mehr da oben
  // drin sein. Und auch nicht mal auf der Homepage oder sonst wo."). Die Seite /cup bleibt offline (lib/sektionen, Bereich "cup");
  // der Admin erreicht sie nur noch direkt bzw. ueber die Cup-Tag-Vorschau im Dashboard. Wieder rein: diese Zeile zurueck.
  { href: '/statistics', label: 'Statistiken', schluessel: 'statistiken' },
  // Prognosen und Archiv stehen bewusst nicht in der Leiste - der Betreiber:
  // "Prediction und Archiv soll oben in der Taskleiste nicht sein." Das
  // Archiv lebt im Spielerprofil, die Prognosen bleiben unter ihrer Adresse.
  { href: '/tierlist', label: 'Tierlist', schluessel: 'tierlist' },
  /*
   * Maps statt Overlays.
   *
   * Der Betreiber (12.10.2026): oben die Maps, die Overlays "unter Dashboard ... fuer jeden VIP". Die Overlays
   * stehen im Dashboard im Schnellzugriff (app/admin/page.tsx) und unter ihrer Adresse /overlays.
   */
  { href: '/tournament-maps', label: 'Maps', schluessel: 'maps' },
  // Die FNCS-Seite (13.10.2026): alle Endspiele und die Eliminierungen der Grand Finals.
  { href: '/fncs', label: 'FNCS', schluessel: 'fncs' },
  // Replays stehen bewusst nicht in der Leiste - der Betreiber (14.10.2026): "da oben soll keine Replay-Section sein, das soll nur im
  // Dashboard sein". Sie liegen im Dashboard (app/admin/Ebenen.tsx) und unter ihren festen Adressen /replays/....
];

/** Gehoert dieser Pfad zu diesem Eintrag der Leiste? Unterseiten (/events/xyz) zaehlen zu ihrem Bereich. */
const istAktiv = (pfad: string | null, href: string) => (href === '/' ? pfad === '/' : !!pfad && (pfad === href || pfad.startsWith(href + '/')));

export default function MainHeader({ sektionenAnfang }: {
  /*
   * Der Stand der Bereiche, wie ihn der Server schon kennt.
   *
   * Ohne ihn stuende ein abgeschalteter Bereich fuer einen Wimpernschlag
   * doch in der Leiste - und ohne Javascript sogar dauerhaft.
   */
  sektionenAnfang?: { admin: boolean; staende: Record<string, { zustand: string }> };
} = {}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isPreviewMode = searchParams.get('preview') === '1';
  const isTourMode = searchParams.get('tour') === '1';
  const t = useT();
  const sektionen = useSektionen(sektionenAnfang
    ? { admin: sektionenAnfang.admin,
        staende: sektionenAnfang.staende as never,
        sektionen: navItems.map((n) => ({
          schluessel: n.schluessel, pfad: n.href, titel: n.label })) }
    : undefined);
  /*
   * Ist das Menue auf dem Handy offen?
   *
   * Auf dem Telefon passten die sieben Bereiche nicht in eine Zeile und
   * brachen auf drei um - die Leiste war damit vierhundert Pixel hoch, also
   * die halbe Bildhoehe, bevor der Inhalt ueberhaupt anfing. Ab jetzt liegen
   * sie hinter einem Knopf und klappen bei Bedarf auf.
   */
  const [menueOffen, setMenueOffen] = useState(false);

  const [profileName, setProfileName] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<'unknown' | 'loading' | 'authorized' | 'unauthorized'>('unknown');
  /** Das eigene CompHub-Konto - unabhaengig vom alten VIP-Zugang. */
  const [kontoName, setKontoName] = useState<string | null>(null);
  const [kontoBild, setKontoBild] = useState<string | null>(null);
  /** Das Profilbild des VIP-Zugangs (Dashboard-Profil), solange kein Konto-Bild da ist - wer nur mit Schluessel hereinkommt, hat sonst nie eines in der Kopfzeile. */
  const [vipBild, setVipBild] = useState<string | null>(null);
  /** Was dieses Konto ist - Admin, Manager, VIP. */
  const [kontoRolle, setKontoRolle] = useState<string | null>(null);
  const [kontoVip, setKontoVip] = useState<boolean>(false);
  /** Die Org, die dieses Konto verwaltet - dann steht neben dem Bild der Weg ins Team-Dashboard. */
  const [kontoOrg, setKontoOrg] = useState<string | null>(null);
  const [vipBis, setVipBis] = useState<number | null>(null);
  /** Einmalige Nachricht, wenn das VIP frisch vergeben wurde. */
  const [vipNeu, setVipNeu] = useState<boolean>(false);

  /*
   * Die Kopfzeile fragte nur ein einziges Mal beim Laden.
   *
   * Damit blieb eine Marke stehen, nachdem der Admin die Rolle entzogen
   * hatte - bis jemand die Seite neu lud. Der Nutzer wollte das anders:
   * nimmt er ein Recht weg, soll die Marke verschwinden.
   *
   * Also derselbe Takt wie beim Zugang: alle dreissig Sekunden und bei
   * jeder Rueckkehr ins Fenster. Haeufiger waere Unfug - eine
   * Rechteaenderung kommt nicht auf die Sekunde an.
   */
  useEffect(() => {
    let fort = false;

    const holen = async () => {
      try {
        const j = (await geteilterAbruf<{ angemeldet?: boolean; konto?: {
          name?: string; bild?: string; rolle?: string; vip?: boolean;
          vipBis?: number | null; vipNeu?: boolean; org?: string | null;
        } }>('/api/konto')).daten;
        if (fort) return;
        setKontoName(j?.angemeldet ? (j.konto?.name ?? null) : null);
        setKontoBild(j?.angemeldet ? (j.konto?.bild ?? null) : null);
        setKontoRolle(j?.angemeldet ? (j.konto?.rolle ?? null) : null);
        setKontoVip(Boolean(j?.angemeldet && j.konto?.vip));
        setKontoOrg(j?.angemeldet ? (j.konto?.org ?? null) : null);
        setVipBis(j?.angemeldet ? (j.konto?.vipBis ?? null) : null);
        setVipNeu(Boolean(j?.angemeldet && j.konto?.vipNeu));
      } catch { /* ohne Auskunft bleibt es beim letzten Stand */ }
    };

    void Promise.resolve().then(() => { if (!fort) return holen(); });

    // Zwei Minuten und nur bei sichtbarem Tab - siehe app/lib/takt.
    const stopp = sichtbarerTakt(() => { void holen(); }, 120_000);

    return () => {
      fort = true;
      stopp();
    };
  }, []);

  useEffect(() => {
    const verifyLogin = async () => {
      // Only show debug status on localhost
      const isLocal = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
      if (isLocal) setAuthStatus('loading');

      try {
        const response = await geteilterAbruf<{ authorized?: boolean; user?: string }>('/api/auth/verify');

        if (!response.ok) {
          if (isLocal) setAuthStatus('unauthorized');
          throw new Error('Not authorized');
        }

        const data = response.daten;
        if (data?.authorized && data?.user) {
          setProfileName(data.user);
          if (isLocal) setAuthStatus('authorized');
          return;
        }

        if (typeof window !== 'undefined') {
          window.localStorage.removeItem('streamer_dashboard_user_avatar');
          window.localStorage.removeItem('streamer_dashboard_user_login');
          window.localStorage.removeItem('streamer_dashboard_logged_in');
        }
        if (isLocal) setAuthStatus('unauthorized');
      } catch {
        if (typeof window !== 'undefined') {
          window.localStorage.removeItem('streamer_dashboard_user_avatar');
          window.localStorage.removeItem('streamer_dashboard_user_login');
          window.localStorage.removeItem('streamer_dashboard_logged_in');
        }
      }

      setProfileName(null);
    };

    verifyLogin();
  }, []);

  useEffect(() => {
    if (!profileName) { setVipBild(null); return undefined; }
    let fort = false;
    void geteilterAbruf<{ profile?: { avatarUrl?: string | null } }>('/api/profile').then((r) => {
      if (!fort && r.ok) setVipBild(r.daten?.profile?.avatarUrl ?? null);
    }).catch(() => { /* ohne Profil bleibt der Platzhalter */ });
    return () => { fort = true; };
  }, [profileName]);

  // Vor dem Effekt darunter deklariert - der benutzt den Setzer bereits.
  const [showVipLogin, setShowVipLogin] = useState(false);

  // Listen for external requests to open the VIP login modal (e.g. from pages)
  useEffect(() => {
    const handler = () => setShowVipLogin(true);
    if (typeof window !== 'undefined') {
      window.addEventListener('openVipLogin', handler as EventListener);
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('openVipLogin', handler as EventListener);
      }
    };
  }, []);

  const handleLogout = () => {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem('streamer_dashboard_user_avatar');
      window.localStorage.removeItem('streamer_dashboard_user_login');
      window.localStorage.removeItem('streamer_dashboard_logged_in');
    }
    // Logout action kept for manual use, but header logout button removed per UI request.
    window.location.href = '/api/auth/logout';
  };

  /*
   * Es gibt zwei Zugaenge nebeneinander: das CompHub-Konto und den alten
   * VIP-Schluessel. Wer nur ueber den VIP-Weg drin war, sah bisher trotzdem
   * "Sign in" - die Kopfzeile fragte nur nach dem Konto. Angemeldet ist,
   * wer auf einem der beiden Wege hereingekommen ist.
   */
  const angemeldet = Boolean(kontoName || profileName);
  const anzeige = kontoName || profileName || '';

  /*
   * Ein Seitenwechsel schliesst das Menue.
   *
   * Ohne das bliebe es offen ueber der neuen Seite stehen - man haette
   * angetippt, was man wollte, saehe aber weiter nur die Liste.
   */
  useEffect(() => { setMenueOffen(false); }, [pathname]);

  /*
   * Kopfzeile automatisch ausblenden (Zahnrad): am Desktop macht das allein
   * das CSS (Maus am oberen Rand oder auf dem Logo). Auf dem Touchscreen gibt
   * es kein Schweben - dort klappt der erste Tipp auf das Logo die Leiste
   * auf, statt zu navigieren; ein Tipp daneben klappt sie wieder zu.
   */
  const kopfRef = useRef<HTMLElement>(null);
  // Der Pfad, auf dem aufgeklappt wurde - ein Seitenwechsel klappt damit von selbst wieder zu.
  const [beruehrtPfad, setBeruehrtPfad] = useState<string | null>(null);
  const beruehrtOffen = beruehrtPfad !== null && beruehrtPfad === pathname;
  const logoAntippen = (e: React.MouseEvent) => {
    if (document.documentElement.dataset.kopfzeile !== 'auto' || !window.matchMedia('(hover: none)').matches || beruehrtOffen) return;
    e.preventDefault();
    setBeruehrtPfad(pathname);
  };
  useEffect(() => {
    if (!beruehrtOffen) return undefined;
    const daneben = (e: PointerEvent) => {
      if (kopfRef.current && !kopfRef.current.contains(e.target as Node)) setBeruehrtPfad(null);
    };
    document.addEventListener('pointerdown', daneben);
    return () => document.removeEventListener('pointerdown', daneben);
  }, [beruehrtOffen]);

  return (
    <header ref={kopfRef} data-offen={beruehrtOffen ? 'ja' : undefined}
      className="kopf sticky top-0 z-50 w-full border-b border-zinc-800 bg-zinc-950/95 backdrop-blur-xl">
      {/* Nur bei "Kopfzeile automatisch ausblenden" sichtbar (design.css): der Streifen am oberen Rand und der Grund der Leiste, der herunterfaehrt. */}
      <div className="kopf-streifen" aria-hidden />
      <div className="kopf-grund border-b border-zinc-800 bg-zinc-950/95 backdrop-blur-xl" aria-hidden />
      <div className="flex w-full flex-wrap items-center gap-2 px-3 py-2 sm:px-4">
        {/* Das Zeichen und der Schriftzug - ohne Kasten, in der Anzeigeschrift des neuen Designs. */}
        <Link href="/" prefetch={false} onClick={logoAntippen} className="kopf-logo flex min-w-0 items-center gap-2.5 pr-2 sm:gap-3 sm:pr-6" aria-label="CompHub">
          <img
            src="/logos/CompHub-Logo-96.webp"
            alt=""
            className="h-9 w-9 rounded-xl object-cover sm:h-10 sm:w-10"
          />
          <span className="schrift-anzeige text-[1.4rem] font-extrabold leading-none tracking-tight text-slate-100">
            Comp<span className="text-sky-500">Hub</span>
          </span>
        </Link>
        <div className="kopf-rest flex flex-1 items-center justify-end gap-2 sm:gap-3">
          {isPreviewMode && isTourMode ? (
            <div className="rounded-full border border-slate-700 bg-slate-900/90 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-300">
              <T>Preview tour active</T>
            </div>
          ) : (
            <>
              {/*
                * Ab Tablet die Leiste, darunter der Knopf weiter unten.
                * Am Desktop aendert sich damit nichts.
                */}
              <nav className="kopf-nav hidden flex-wrap items-center gap-0.5 lg:flex">
                {navItems.map((item) => {
                  /*
                   * Was ausgeblendet ist, steht hier nicht.
                   *
                   * Solange keine Auskunft da ist, bleibt alles stehen -
                   * sonst huepfte die Leiste bei jedem Seitenaufruf.
                   */
                  const zustand = sektionen.laedt
                    ? 'online' : zustandFuer(sektionen, item.schluessel);
                  if (zustand === 'offline' && !sektionen.admin) return null;

                  /*
                   * Fuer den Admin eine kleine Marke daneben: er sieht
                   * jeden Bereich, soll aber erkennen, welcher davon
                   * gerade fuer niemanden sonst offen ist.
                   */
                  const eigen = sektionen.admin
                    ? sektionen.staende[item.schluessel]?.zustand ?? 'online'
                    : 'online';

                  const params = new URLSearchParams();
                  if (isPreviewMode) params.set('preview', '1');
                  if (isTourMode) params.set('tour', '1');
                  const href = params.toString() ? `${item.href}?${params.toString()}` : item.href;
                  return (
                    <Link
                      key={item.href}
                      href={href}
                      prefetch={false}
                      title={eigen === 'standby' ? t('Standby — nur für dich sichtbar nutzbar')
                        : eigen === 'offline' ? t('Offline — nur du siehst das hier')
                        : undefined}
                      aria-current={istAktiv(pathname, item.href) ? 'page' : undefined}
                      className={item.gold
                        ? `flex items-center gap-1.5 px-[0.9rem] py-2.5 text-[1.05rem] font-extrabold tracking-tight transition ${
                          istAktiv(pathname, item.href) ? 'text-amber-300' : 'text-amber-400 hover:text-amber-300'}`
                        : `flex items-center gap-1.5 px-[0.9rem] py-2.5
                                  text-[0.95rem] font-semibold transition ${
                        istAktiv(pathname, item.href)
                          ? 'text-slate-100'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {item.gold ? <span>🏆 {item.label}</span> : <T>{item.label}</T>}
                      {eigen !== 'online' && (
                        <span aria-hidden
                          className={`h-1.5 w-1.5 rounded-full ${eigen === 'standby'
                            ? 'bg-amber-400' : 'bg-rose-500'}`} />
                      )}
                    </Link>
                  );
                })}
              </nav>
              {isPreviewMode && (
                <div className="rounded-full border border-slate-700 bg-slate-900/90 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-300">
                  Preview mode{isTourMode ? ' / tour' : ''}
                </div>
              )}
            </>
          )}

          <div className="flex items-center gap-2">
            {/*
              * Der Menueknopf - nur auf schmalen Bildschirmen.
              *
              * Er steht links neben Konto und Anmeldung, weil man ihn dort
              * mit dem Daumen erreicht, ohne das Telefon umzugreifen.
              */}
            {!(isPreviewMode && isTourMode) && (
              <button type="button" onClick={() => setMenueOffen((o) => !o)}
                aria-expanded={menueOffen}
                aria-label={t('Menü')}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg
                           border border-zinc-800 text-slate-300 transition
                           hover:border-sky-500 hover:text-sky-400 lg:hidden">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" strokeWidth="2" strokeLinecap="round"
                  aria-hidden>
                  {menueOffen
                    ? <><path d="M6 6l12 12" /><path d="M18 6L6 18" /></>
                    : <><path d="M4 7h16" /><path d="M4 12h16" /><path d="M4 17h16" /></>}
                </svg>
              </button>
            )}

            {/*
              * Die Verwaltung bleibt ein eigener Knopf und erscheint nur dem
              * Admin. Frueher stand hier fuer jeden VIP sein Name und fuehrte
              * ebenfalls nach /admin - dorthin gehoert aber nicht jeder.
              */}

            {/*
              * Der Weg zum eigenen Konto - fuer alle, ob VIP oder nicht.
              *
              * Angemeldet steht hier nur noch das Bild: das Wort "Anmelden"
              * neben einem angemeldeten Konto ist eine Aufforderung ins
              * Leere. Nicht angemeldet fuehrt der Knopf auf /anmelden, wo
              * man sich ebenso registriert.
              */}
            {/*
              * Was dieses Konto ist. Neben dem Bild, nicht darauf - auf
              * sechsunddreissig Pixeln waere jede Schrift unlesbar. Zwei
              * Marken hoechstens: die Rolle und das VIP.
              */}
            {/* V2 (lib/v2Zugang): nur fuer Konten mit Zugang sichtbar, sonst nichts. */}
            <V2Schalter angemeldet={angemeldet} />
            {angemeldet ? (
              /*
               * Das Profilbild fuehrt direkt ins Dashboard (Betreiber, 27.10.2026: "um unter das Dashboard zu kommen, muss man nur auf das Profilbild druecken - keine Wahl zwischen
               * My Account, Dashboard oder Sign in"). Zwischen Dashboard und Konto wechselt man dort selbst (die zwei Reiter oben im Dashboard). Wer kein Dashboard hat, kommt auf sein Konto.
               */
              <Link href={(profileName || kontoRolle || kontoVip) ? '/admin' : kontoName ? '/account' : '/vip'} prefetch={false}
                title={`${t('Dashboard')} — ${anzeige}`} aria-label={`${t('Dashboard')} — ${anzeige}`}
                className="relative grid h-9 w-9 place-items-center overflow-hidden rounded-lg border border-zinc-700 bg-slate-800 text-sm font-semibold uppercase text-slate-100 transition hover:border-sky-500">
                {(kontoBild || vipBild)
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={kontoBild || vipBild || ''} alt="" className="h-full w-full object-cover" />
                  : <SpielerPlatzhalter name={anzeige} />}
              </Link>
            ) : (
              <Link
                href="/sign-in"
                prefetch={false}
                /* whitespace-nowrap: auf dem Handy brach "Sign in" mitten
                   entzwei und der Knopf wurde zu einem hohen Kreis. */
                className="whitespace-nowrap rounded-full bg-sky-500 px-3 py-2
                           text-sm font-semibold text-white transition
                           hover:bg-sky-400 sm:px-4"
              >
                <T>Sign in</T>
              </Link>
            )}
          </div>
        </div>
      </div>

      {/*
        * Die Bereiche als Liste - nur auf dem Handy, nur wenn aufgeklappt.
        *
        * Eine Liste und kein Raster: sieben Eintraege nebeneinander waeren
        * wieder das Gedraenge, das hier gerade beseitigt wurde. Jede Zeile
        * ist so hoch, dass sie sich mit dem Daumen treffen laesst.
        */}
      {menueOffen && !(isPreviewMode && isTourMode) && (
        <nav className="kopf-rest border-t border-zinc-800 bg-zinc-950 px-3 py-2 lg:hidden">
          {navItems.map((item) => {
            const zustand = sektionen.laedt
              ? 'online' : zustandFuer(sektionen, item.schluessel);
            if (zustand === 'offline' && !sektionen.admin) return null;
            const eigen = sektionen.admin
              ? sektionen.staende[item.schluessel]?.zustand ?? 'online'
              : 'online';

            const params = new URLSearchParams();
            if (isPreviewMode) params.set('preview', '1');
            if (isTourMode) params.set('tour', '1');
            const href = params.toString()
              ? `${item.href}?${params.toString()}` : item.href;

            return (
              <Link key={item.href} href={href} prefetch={false}
                onClick={() => setMenueOffen(false)}
                aria-current={istAktiv(pathname, item.href) ? 'page' : undefined}
                className={`flex items-center gap-2 rounded-lg px-3 py-3 text-base
                            transition ${item.gold ? 'font-extrabold text-amber-400' : ''} ${istAktiv(pathname, item.href)
                    ? 'bg-zinc-800 text-slate-100'
                    : 'text-slate-300 active:bg-zinc-900'}`}>
                {item.gold ? <span className="text-amber-400">🏆 {item.label}</span> : <T>{item.label}</T>}
                {eigen !== 'online' && (
                  <span aria-hidden
                    className={`h-1.5 w-1.5 rounded-full ${eigen === 'standby'
                      ? 'bg-amber-400' : 'bg-rose-500'}`} />
                )}
              </Link>
            );
          })}
        </nav>
      )}

      {/*
        * Die Nachricht zum VIP-Geschenk - genau einmal.
        *
        * Sie erscheint, solange der Nutzer sie nicht bestaetigt hat; das
        * Abhaken merkt sich der Server am Konto, nicht der Browser. Sonst
        * kaeme sie auf jedem Geraet erneut.
        */}
      {vipNeu && (
        <div className="border-b border-amber-900/40 bg-amber-950/20 px-4 py-3">
          <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-3">
            <span className="text-lg" aria-hidden>🎁</span>
            <p className="min-w-0 flex-1 text-sm text-amber-200">
              <T>Du hast VIP bekommen</T>
              {vipBis
                ? ` — ${t('läuft bis')} ${new Date(vipBis).toLocaleDateString(ortJetzt())}`
                : ` — ${t('ohne Ende')}`}
              . <span className="text-amber-200/70">
                <T>Overlays, eigene Ordner, Turnierfilter und der Vergleich
                sind jetzt frei.</T>
              </span>
            </p>
            <button
              onClick={async () => {
                setVipNeu(false);
                await fetch('/api/konto', {
                  method: 'POST', headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ was: 'vipGesehen' }),
                }).catch(() => { /* beim naechsten Mal wieder */ });
                vergissAbruf('/api/konto');
              }}
              className="rounded-lg border border-amber-700/60 px-3 py-1.5
                         text-xs font-semibold text-amber-200 transition
                         hover:border-amber-500 hover:text-amber-100">
              <T>Alles klar</T>
            </button>
          </div>
        </div>
      )}

      {showVipLogin && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4">
          <div className="relative w-full max-w-3xl">
            <button
              type="button"
              onClick={() => setShowVipLogin(false)}
              className="absolute right-3 top-3 z-10 rounded-full bg-white/10 px-3 py-2 text-sm font-semibold text-white hover:bg-white/20"
            >
              <T>Close</T>
            </button>
            <VIPLoginForm />
          </div>
        </div>
      )}
    </header>
  );
}
