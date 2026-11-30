import Link from 'next/link';
import type { Awards } from '@/lib/awards';
import Countdown from './Countdown';

/*
 * Der Kopf von /awards (Betreiber, 30.11.2026, nach seinem Screenshot): links gross "COMPHUB AWARDS 2026" mit "Explore Awards" und "View Nominees",
 * dahinter eine Buehne aus zwei Bilderwaenden - Cup-Banner, Karten und die Fotos der Nominierten -, die links und rechts in die Tiefe laufen,
 * blaues Licht, dunkler Boden. KEIN Pokal (Betreiber: bewusst geschwaerzt). Die Waende treiben ganz langsam; wer weniger Bewegung will
 * (prefers-reduced-motion), sieht sie still. Auf dem Handy werden die Waende schmaler und blasser, die Schrift steht davor.
 *
 * Bilder: dieselben kleinen Kopien wie der Hintergrund der Startseite (public/hero, scripts/hero-bilder.mjs) und die Fotos der Nominierten.
 */

const CUPS = ['/hero/cup-performance.webp', '/hero/cup-division.webp', '/hero/cup-global.webp', '/hero/cup-reload.webp'];
const KARTEN = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `/hero/karte-${n}.webp`);

/** Die Buehne (Waende, Licht, Dunst, Boden) - auch fuer den Kopf von /cup (app/cup/CupBuehne). */
export const STIL = `
.awh{position:relative;isolation:isolate;overflow:hidden;min-height:600px;display:flex;align-items:center}
.awh-buehne{position:absolute;inset:0;z-index:-1;perspective:1100px;perspective-origin:50% 42%;pointer-events:none}
.awh-wand{position:absolute;top:4%;height:84%;width:64%;transform-style:preserve-3d}
.awh-wand.l{left:-18%;transform:rotateY(52deg);transform-origin:left center}
.awh-wand.r{right:-18%;transform:rotateY(-52deg);transform-origin:right center}
.awh-raster{display:grid;grid-template-rows:repeat(3,minmax(0,1fr));grid-auto-flow:column;grid-auto-columns:clamp(170px,17vw,280px);gap:16px;height:100%;width:max-content;animation:awh-drift 90s linear infinite alternate;will-change:transform}
.awh-wand.r .awh-raster{margin-left:auto;animation-direction:alternate-reverse}
.awh-raster img{width:100%;height:100%;object-fit:cover;border-radius:14px;border:1px solid rgba(56,189,248,.28);box-shadow:0 0 28px rgba(14,165,233,.18);opacity:.62;filter:saturate(.9) brightness(.85)}
.awh-raster img.foto{object-position:center 18%}
@keyframes awh-drift{from{transform:translateX(0)}to{transform:translateX(-14%)}}
.awh-wand.r .awh-raster{animation-name:awh-drift-r}
@keyframes awh-drift-r{from{transform:translateX(0)}to{transform:translateX(14%)}}
.awh-dunst{position:absolute;inset:0;background:
  radial-gradient(ellipse 46% 60% at 50% 46%, rgba(4,7,13,.92), rgba(4,7,13,.55) 55%, rgba(4,7,13,0) 80%),
  linear-gradient(90deg, rgba(4,7,13,.0) 0%, rgba(4,7,13,.35) 30%, rgba(4,7,13,.35) 70%, rgba(4,7,13,0) 100%)}
.awh-licht{position:absolute;left:50%;top:-30%;width:70%;height:90%;transform:translateX(-50%);background:radial-gradient(ellipse at center, rgba(56,189,248,.22), rgba(56,189,248,0) 65%)}
.awh-boden{position:absolute;left:0;right:0;bottom:0;height:34%;background:linear-gradient(180deg, rgba(4,7,13,0), #04070d 85%)}
.awh-rampe{position:absolute;left:50%;bottom:9%;width:56%;height:18px;transform:translateX(-50%);border-radius:50%;background:radial-gradient(ellipse at center, rgba(56,189,248,.75), rgba(56,189,248,0) 70%);filter:blur(6px);opacity:.8}
.awh-titel{font-weight:800;letter-spacing:-.01em;line-height:.95}
@media (max-width:767px){
  .awh{min-height:560px}
  .awh-wand{width:78%;top:10%;height:70%}
  .awh-wand.l{left:-46%;transform:rotateY(58deg)}
  .awh-wand.r{right:-46%;transform:rotateY(-58deg)}
  .awh-raster{grid-auto-columns:120px;gap:10px}
  .awh-raster img{opacity:.5}
  .awh-dunst{background:radial-gradient(ellipse 80% 60% at 50% 45%, rgba(4,7,13,.9), rgba(4,7,13,.5) 70%, rgba(4,7,13,.2))}
}
@media (prefers-reduced-motion:reduce){.awh-raster{animation:none}}
`;

export function Wand({ bilder, seite }: { bilder: string[]; seite: 'l' | 'r' }) {
  return (
    <div className={`awh-wand ${seite}`}>
      <div className="awh-raster">
        {bilder.map((b, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={`${b}-${i}`} src={b} alt="" suppressHydrationWarning decoding="async" loading={i < 9 ? 'eager' : 'lazy'} draggable={false} className={b.includes('/hero/') ? '' : 'foto'} />
        ))}
      </div>
    </div>
  );
}

/** Banner, Karten und Fotos reihum mischen - fest (gleiche Reihenfolge auf Server und Browser). */
export function mischen(fotos: string[], versatz: number): string[] {
  const grund = [...CUPS, ...KARTEN];
  const aus: string[] = [];
  const n = Math.max(grund.length, fotos.length, 15);
  for (let i = 0; i < n && aus.length < 24; i++) {
    aus.push(grund[(i + versatz) % grund.length]);
    if (fotos.length) aus.push(fotos[(i + versatz) % fotos.length]);
  }
  return aus;
}

export default function AwardsHero({ a, naechst, phaseText, ersteKategorie }: { a: Awards; naechst: { ziel: string; was: string } | null; phaseText: string; ersteKategorie: string | null }) {
  const fotos = [...new Set(a.kategorien.flatMap((k) => k.nominierte.flatMap((n) => (n.mitglieder.length ? n.mitglieder.map((m) => m.bild) : [n.art === 'spieler' ? n.bild : null]))).filter((b): b is string => !!b && b.includes('/spielerbilder')))].slice(0, 16);
  return (
    <section className="awh">
      <style>{STIL}</style>
      <div className="awh-buehne" aria-hidden>
        <Wand bilder={mischen(fotos, 0)} seite="l" />
        <Wand bilder={mischen(fotos.slice().reverse(), 5)} seite="r" />
        <div className="awh-licht" />
        <div className="awh-dunst" />
        <div className="awh-boden" />
        <div className="awh-rampe" />
      </div>

      <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 py-20 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="text-center lg:text-left">
          <div className="flex items-center justify-center gap-3 lg:justify-start">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logos/CompHub-Logo-frei.png" alt="" className="h-11 w-auto sm:h-14" />
            <span className="schrift-anzeige awh-titel text-5xl sm:text-7xl"><span className="text-sky-400">COMP</span><span className="text-white">HUB</span></span>
          </div>
          <h1 className="schrift-anzeige awh-titel mt-2 text-5xl text-white sm:text-7xl">AWARDS <span className="text-sky-400">2026</span></h1>
          <p className="mx-auto mt-5 max-w-xl text-base text-slate-200 sm:text-lg lg:mx-0">Celebrating the best of competitive Fortnite: {a.kategorien.length} {a.kategorien.length === 1 ? 'award' : 'awards'}, voted by the community - <b className="text-white">once per category, every day</b>.</p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
            <a href="#categories" className="rounded-full bg-sky-500 px-7 py-3 text-sm font-bold text-white shadow-lg shadow-sky-500/25 transition hover:-translate-y-0.5 hover:bg-sky-400">Explore Awards →</a>
            {ersteKategorie && (
              <Link href={`/awards/${ersteKategorie}`} className="rounded-full border border-slate-500/70 bg-slate-950/60 px-7 py-3 text-sm font-bold text-slate-100 backdrop-blur transition hover:-translate-y-0.5 hover:border-sky-400 hover:text-sky-300">View Nominees</Link>
            )}
          </div>
          <span className="mt-6 inline-flex items-center gap-2 rounded-full border border-sky-400/40 bg-sky-400/10 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.18em] text-sky-300">
            <span className="h-2 w-2 animate-pulse rounded-full bg-sky-400 motion-reduce:animate-none" />{phaseText}
          </span>
        </div>
        {naechst ? <div className="mx-auto lg:mx-0"><Countdown ziel={naechst.ziel} was={naechst.was} /></div> : null}
      </div>
    </section>
  );
}
