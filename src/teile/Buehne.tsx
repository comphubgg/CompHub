import type { ReactNode } from 'react';

/*
 * Die Poster-Buehne der Awards- und Cup-Seite (Vorschlag aus dem Audit, 30.11.2026) - uebernommen von main (app/awards/AwardsHero STIL/Wand/mischen,
 * app/cup/CupBuehne), dort vom Betreiber am 30.11.2026 so bestellt: "viel cooler, mit einem Hintergrund wie die Awards-Seite und ein bisschen
 * Gold-Effekt - aber nur als Effekt, nicht als Hauptfarbe". Zwei Bilderwaende (Cup-Banner, Karten, Fotos) laufen links und rechts in die Tiefe,
 * blaues Licht, Dunst, dunkler Boden; mit `gold` dazu Goldschein, aufsteigende Funken und eine Goldlinie. prefers-reduced-motion: alles still.
 * Bilder: /hero/* der echten Seite (kleine Kopien, ueber den Proxy), Fotos z. B. aus den Power Rankings.
 */

const CUPS = ['/hero/cup-performance.webp', '/hero/cup-division.webp', '/hero/cup-global.webp', '/hero/cup-reload.webp'];
const KARTEN = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `/hero/karte-${n}.webp`);

const STIL = `
.awh{position:relative;isolation:isolate;overflow:hidden;min-height:560px;display:flex;align-items:center;border-radius:28px;border:1px solid rgba(56,189,248,.16);background:#04070d}
.awh-buehne{position:absolute;inset:0;z-index:-1;perspective:1100px;perspective-origin:50% 42%;pointer-events:none}
.awh-wand{position:absolute;top:4%;height:84%;width:64%;transform-style:preserve-3d}
.awh-wand.l{left:-18%;transform:rotateY(52deg);transform-origin:left center}
.awh-wand.r{right:-18%;transform:rotateY(-52deg);transform-origin:right center}
.awh-raster{display:grid;grid-template-rows:repeat(3,minmax(0,1fr));grid-auto-flow:column;grid-auto-columns:clamp(170px,17vw,280px);gap:16px;height:100%;width:max-content;animation:awh-drift 90s linear infinite alternate;will-change:transform}
.awh-wand.r .awh-raster{margin-left:auto;animation-name:awh-drift-r}
.awh-raster img{width:100%;height:100%;object-fit:cover;border-radius:14px;border:1px solid rgba(56,189,248,.28);box-shadow:0 0 28px rgba(14,165,233,.18);opacity:.62;filter:saturate(.9) brightness(.85)}
.awh-raster img.foto{object-position:center 18%}
@keyframes awh-drift{from{transform:translateX(0)}to{transform:translateX(-14%)}}
@keyframes awh-drift-r{from{transform:translateX(0)}to{transform:translateX(14%)}}
.awh-dunst{position:absolute;inset:0;background:radial-gradient(ellipse 46% 60% at 50% 46%, rgba(4,7,13,.92), rgba(4,7,13,.55) 55%, rgba(4,7,13,0) 80%),linear-gradient(90deg, rgba(4,7,13,0) 0%, rgba(4,7,13,.35) 30%, rgba(4,7,13,.35) 70%, rgba(4,7,13,0) 100%)}
.awh-licht{position:absolute;left:50%;top:-30%;width:70%;height:90%;transform:translateX(-50%);background:radial-gradient(ellipse at center, rgba(56,189,248,.22), rgba(56,189,248,0) 65%)}
.awh-boden{position:absolute;left:0;right:0;bottom:0;height:34%;background:linear-gradient(180deg, rgba(4,7,13,0), #04070d 85%)}
.awh-rampe{position:absolute;left:50%;bottom:9%;width:56%;height:18px;transform:translateX(-50%);border-radius:50%;background:radial-gradient(ellipse at center, rgba(56,189,248,.75), rgba(56,189,248,0) 70%);filter:blur(6px);opacity:.8}
.cupb-licht-gold{position:absolute;left:50%;top:6%;width:520px;height:420px;transform:translateX(-50%);background:radial-gradient(ellipse at center,rgba(252,211,77,.16),rgba(252,211,77,0) 62%)}
.cupb-pokal{position:relative;display:inline-grid;place-items:center;width:150px;height:150px}
.cupb-halo{position:absolute;inset:-34px;border-radius:50%;background:radial-gradient(circle,rgba(253,230,138,.42) 0%,rgba(251,191,36,.18) 30%,rgba(251,191,36,0) 66%);filter:blur(2px)}
.cupb-strahlen{position:absolute;inset:-70px;border-radius:50%;background:repeating-conic-gradient(from 0deg,rgba(253,230,138,.16) 0deg 4deg,rgba(253,230,138,0) 4deg 22deg);-webkit-mask:radial-gradient(circle,#000 8%,rgba(0,0,0,.5) 34%,transparent 62%);mask:radial-gradient(circle,#000 8%,rgba(0,0,0,.5) 34%,transparent 62%);animation:cupb-drehen 80s linear infinite}
.cupb-pokal svg{position:relative;width:92px;height:92px;filter:drop-shadow(0 0 18px rgba(251,191,36,.45)) drop-shadow(0 6px 14px rgba(0,0,0,.6))}
@keyframes cupb-drehen{to{transform:rotate(360deg)}}
.cupb-glanz{background:linear-gradient(105deg,#fff 0%,#fff 42%,#fde68a 49%,#fff7d6 51%,#fff 58%,#fff 100%);background-size:260% 100%;background-position:100% 0;-webkit-background-clip:text;background-clip:text;color:transparent;animation:cupb-glanz 7s ease-in-out infinite}
.cupb-geld{background-image:linear-gradient(105deg,rgba(255,255,255,0) 42%,rgba(255,255,255,.85) 50%,rgba(255,255,255,0) 58%),linear-gradient(180deg,#fff7d6 0%,#fde68a 30%,#fbbf24 62%,#d97706 100%);background-size:260% 100%,100% 100%;background-position:100% 0,0 0;-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 0 22px rgba(251,191,36,.35));animation:cupb-geld 7s ease-in-out 1.2s infinite}
@keyframes cupb-geld{0%,55%{background-position:100% 0,0 0}85%,100%{background-position:0 0,0 0}}
@keyframes cupb-glanz{0%,55%{background-position:100% 0}85%,100%{background-position:0 0}}
.cupb-funken{position:absolute;inset:0;overflow:hidden}
.cupb-funke{position:absolute;bottom:-8px;border-radius:50%;background:radial-gradient(circle,#fff7d6,#fbbf24 55%,rgba(251,191,36,0) 72%);opacity:0;animation:cupb-steigen linear infinite}
@keyframes cupb-steigen{0%{transform:translate3d(0,0,0);opacity:0}12%{opacity:.85}70%{opacity:.5}100%{transform:translate3d(var(--dx),-520px,0);opacity:0}}
.cupb-goldlinie{position:absolute;left:50%;bottom:0;width:min(880px,90%);height:1px;transform:translateX(-50%);background:linear-gradient(90deg,rgba(252,211,77,0),rgba(252,211,77,.75) 50%,rgba(252,211,77,0));box-shadow:0 0 14px rgba(251,191,36,.45)}
@media (max-width:767px){
  .awh{min-height:520px}
  .awh-wand{width:78%;top:10%;height:70%}
  .awh-wand.l{left:-46%;transform:rotateY(58deg)}
  .awh-wand.r{right:-46%;transform:rotateY(-58deg)}
  .awh-raster{grid-auto-columns:120px;gap:10px}
  .awh-raster img{opacity:.5}
  .awh-dunst{background:radial-gradient(ellipse 80% 60% at 50% 45%, rgba(4,7,13,.9), rgba(4,7,13,.5) 70%, rgba(4,7,13,.2))}
  .cupb-pokal{width:104px;height:104px}
  .cupb-pokal svg{width:60px;height:60px}
  .cupb-strahlen{inset:-54px}
  .cupb-licht-gold{width:340px;height:320px}
}
@media (prefers-reduced-motion:reduce){.awh-raster,.cupb-strahlen,.cupb-glanz,.cupb-geld{animation:none}.cupb-funke{display:none}.cupb-glanz{background-position:100% 0}}
`;

/** Banner, Karten und Fotos reihum mischen - feste Reihenfolge. */
function mischen(fotos: string[], versatz: number): string[] {
  const grund = [...CUPS, ...KARTEN];
  const aus: string[] = [];
  const n = Math.max(grund.length, fotos.length, 15);
  for (let i = 0; i < n && aus.length < 24; i++) {
    aus.push(grund[(i + versatz) % grund.length]);
    if (fotos.length) aus.push(fotos[(i + versatz) % fotos.length]);
  }
  return aus;
}

function Wand({ bilder, seite }: { bilder: string[]; seite: 'l' | 'r' }) {
  return (
    <div className={`awh-wand ${seite}`}>
      <div className="awh-raster">
        {bilder.map((b, i) => <img key={`${b}-${i}`} src={b} alt="" decoding="async" loading={i < 9 ? 'eager' : 'lazy'} draggable={false} className={b.includes('/hero/') ? '' : 'foto'} onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />)}
      </div>
    </div>
  );
}

const FUNKEN = Array.from({ length: 16 }, (_, i) => ({ links: 18 + ((i * 37) % 64), groesse: 2 + (i % 3), dauer: 9 + ((i * 7) % 8), warten: -((i * 13) % 15), dx: ((i % 5) - 2) * 14 }));

/** Goldener Pokal mit Halo und langsam drehenden Strahlen. */
export function Pokal() {
  return (
    <span className="cupb-pokal" aria-hidden>
      <span className="cupb-strahlen" />
      <span className="cupb-halo" />
      <svg viewBox="0 0 64 64">
        <defs>
          <linearGradient id="buehne-gold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff7d6" /><stop offset=".38" stopColor="#fcd34d" /><stop offset=".72" stopColor="#f59e0b" /><stop offset="1" stopColor="#92400e" />
          </linearGradient>
        </defs>
        <path d="M19 12H11v4c0 6.5 4.2 10.5 9.5 11.4" fill="none" stroke="url(#buehne-gold)" strokeWidth="3.2" strokeLinecap="round" />
        <path d="M45 12h8v4c0 6.5-4.2 10.5-9.5 11.4" fill="none" stroke="url(#buehne-gold)" strokeWidth="3.2" strokeLinecap="round" />
        <path d="M17 7h30v15c0 8.8-6.7 15-15 15s-15-6.2-15-15z" fill="url(#buehne-gold)" />
        <path d="M23.5 11v10c0 4.6 2.4 8 6 9.6" fill="none" stroke="#fffbeb" strokeOpacity=".55" strokeWidth="2" strokeLinecap="round" />
        <path d="M28.5 36.5h7v7.5h-7z" fill="url(#buehne-gold)" />
        <path d="M22 44h20l2.6 7H19.4z" fill="url(#buehne-gold)" />
        <rect x="16" y="51" width="32" height="5.5" rx="1.6" fill="url(#buehne-gold)" />
      </svg>
    </span>
  );
}

/** Die Buehne: zwei Bilderwaende, Licht, Dunst, Boden - mit `gold` dazu Goldschein, Funken und Goldlinie. Der Inhalt steht davor. */
export default function Buehne({ children, fotos = [], gold = false }: { children: ReactNode; fotos?: string[]; gold?: boolean }) {
  return (
    <section className="awh">
      <style>{STIL}</style>
      <div className="awh-buehne" aria-hidden>
        <Wand bilder={mischen(fotos, 0)} seite="l" />
        <Wand bilder={mischen(fotos.slice().reverse(), 5)} seite="r" />
        <div className="awh-licht" />
        <div className="awh-dunst" />
        {gold && <div className="cupb-licht-gold" />}
        {gold && (
          <div className="cupb-funken">
            {FUNKEN.map((f, i) => <span key={i} className="cupb-funke" style={{ left: `${f.links}%`, width: f.groesse, height: f.groesse, animationDuration: `${f.dauer}s`, animationDelay: `${f.warten}s`, ['--dx' as string]: `${f.dx}px` }} />)}
          </div>
        )}
        <div className="awh-boden" />
        <div className="awh-rampe" />
        {gold && <div className="cupb-goldlinie" />}
      </div>
      {children}
    </section>
  );
}
