import type { ReactNode } from 'react';
import { STIL as BUEHNE_STIL, Wand, mischen } from '@/app/awards/AwardsHero';

/*
 * Hintergrund und Kopf von /cup (Betreiber, 30.11.2026: "viel cooler, mit einem Hintergrund wie die Awards-Seite und ein bisschen Gold-Effekt -
 * aber nur als Effekt, nicht als Hauptfarbe"). Die Buehne (zwei Bilderwaende mit Cup-Bannern und Karten, blaues Licht, Dunst, Boden) kommt
 * unveraendert aus app/awards/AwardsHero. Grundfarben wie die ganze Seite: dunkles Navy und Himmelblau. Gold nur als Licht: ein weicher Schein
 * mit langsam drehenden Strahlen hinter dem Pokal, ein Glanz, der ueber "CUP #1" und die Preissumme zieht, ein paar aufsteigende Funken und eine
 * feine Goldlinie am Boden der Buehne. Wer weniger Bewegung will (prefers-reduced-motion), sieht alles still.
 */

export const CUP_STIL = `
.cup-seite{background:linear-gradient(135deg,#04070d 0%,#0a1324 60%,#06101f 100%);color:#fff;position:relative;overflow:clip;min-height:100vh}
.cup-schein{position:absolute;border-radius:50%;pointer-events:none}
.cup-schein.a{left:-260px;top:-300px;width:900px;height:900px;background:radial-gradient(circle,rgba(14,165,233,.24),rgba(14,165,233,0) 70%)}
.cup-schein.b{right:-320px;top:45%;width:900px;height:900px;background:radial-gradient(circle,rgba(56,189,248,.11),rgba(56,189,248,0) 70%)}
.cup-schein.g{left:50%;top:120px;width:760px;height:520px;transform:translateX(-50%);background:radial-gradient(ellipse,rgba(251,191,36,.07),rgba(251,191,36,0) 70%)}

.awh.cupb{min-height:560px}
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

/* Reiterleiste: Glas, aktiver Reiter weiss mit goldener Haarlinie */
.cup-reiterleiste{background:rgba(4,7,13,.82);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border-top:1px solid rgba(56,189,248,.14);border-bottom:1px solid rgba(56,189,248,.18)}
.cup-reiter.an::after{content:"";position:absolute;left:10px;right:10px;bottom:0;height:2px;border-radius:2px;background:linear-gradient(90deg,rgba(252,211,77,.25),#fcd34d 50%,rgba(252,211,77,.25));box-shadow:0 0 10px rgba(251,191,36,.7),0 -4px 14px rgba(251,191,36,.18)}

/* Karten: dunkel wie auf den Awards, blauer Rand */
.cup-box{background:rgba(10,17,32,.72);border:1px solid rgba(56,189,248,.2);border-radius:20px;backdrop-filter:blur(6px)}
.cup-box-innen{background:rgba(4,7,13,.55);border:1px solid rgba(56,189,248,.14);border-radius:14px}
/* Gold-Haarlinie (Preise, eigener Platz): oben eine feine goldene Kante mit Schein */
.cup-gold-kante{position:relative}
.cup-gold-kante::before{content:"";position:absolute;left:18px;right:18px;top:-1px;height:1px;background:linear-gradient(90deg,rgba(252,211,77,0),rgba(252,211,77,.9) 50%,rgba(252,211,77,0));box-shadow:0 0 12px rgba(251,191,36,.55)}
.cup-gold-rand{border-color:rgba(252,211,77,.35)!important;box-shadow:0 0 36px rgba(251,191,36,.08),inset 0 1px 0 rgba(252,211,77,.12)}
.cup-kicker{color:#38bdf8;font-weight:800;letter-spacing:.24em;text-transform:uppercase}
.cup-inhalt{animation:cup-ein .28s ease-out}
@keyframes cup-ein{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}

@media (max-width:767px){
  .awh.cupb{min-height:520px}
  .cupb-pokal{width:104px;height:104px}
  .cupb-pokal svg{width:60px;height:60px}
  .cupb-strahlen{inset:-54px}
  .cupb-licht-gold{width:340px;height:320px}
  .cup-schein.g{width:420px}
}
@media (prefers-reduced-motion:reduce){
  .cupb-strahlen,.cupb-glanz,.cupb-geld,.cup-inhalt{animation:none}
  .cupb-glanz{background-position:100% 0}
  .cupb-funke{display:none}
}
`;

// Feste Funken (gleich auf Server und Browser): Lage, Groesse, Dauer, Versatz, Drift.
const FUNKEN = Array.from({ length: 16 }, (_, i) => ({
  links: 18 + ((i * 37) % 64),
  groesse: 2 + (i % 3),
  dauer: 9 + ((i * 7) % 8),
  warten: -((i * 13) % 15),
  dx: ((i % 5) - 2) * 14,
}));

export function Pokal() {
  return (
    <span className="cupb-pokal" aria-hidden>
      <span className="cupb-strahlen" />
      <span className="cupb-halo" />
      <svg viewBox="0 0 64 64">
        <defs>
          <linearGradient id="cupb-gold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff7d6" />
            <stop offset=".38" stopColor="#fcd34d" />
            <stop offset=".72" stopColor="#f59e0b" />
            <stop offset="1" stopColor="#92400e" />
          </linearGradient>
        </defs>
        <path d="M19 12H11v4c0 6.5 4.2 10.5 9.5 11.4" fill="none" stroke="url(#cupb-gold)" strokeWidth="3.2" strokeLinecap="round" />
        <path d="M45 12h8v4c0 6.5-4.2 10.5-9.5 11.4" fill="none" stroke="url(#cupb-gold)" strokeWidth="3.2" strokeLinecap="round" />
        <path d="M17 7h30v15c0 8.8-6.7 15-15 15s-15-6.2-15-15z" fill="url(#cupb-gold)" />
        <path d="M23.5 11v10c0 4.6 2.4 8 6 9.6" fill="none" stroke="#fffbeb" strokeOpacity=".55" strokeWidth="2" strokeLinecap="round" />
        <path d="M28.5 36.5h7v7.5h-7z" fill="url(#cupb-gold)" />
        <path d="M22 44h20l2.6 7H19.4z" fill="url(#cupb-gold)" />
        <rect x="16" y="51" width="32" height="5.5" rx="1.6" fill="url(#cupb-gold)" />
      </svg>
    </span>
  );
}

/** Die Buehne des Kopfs: Awards-Waende mit Cup-Bannern und Karten, darueber Goldschein, Funken und Goldlinie. */
export function CupKopf({ children }: { children: ReactNode }) {
  return (
    <section className="awh cupb">
      <style>{BUEHNE_STIL}</style>
      <div className="awh-buehne" aria-hidden>
        <Wand bilder={mischen([], 0)} seite="l" />
        <Wand bilder={mischen([], 5)} seite="r" />
        <div className="awh-licht" />
        <div className="awh-dunst" />
        <div className="cupb-licht-gold" />
        <div className="cupb-funken">
          {FUNKEN.map((f, i) => (
            <span key={i} className="cupb-funke" style={{
              left: `${f.links}%`, width: f.groesse, height: f.groesse, animationDuration: `${f.dauer}s`, animationDelay: `${f.warten}s`,
              ['--dx' as string]: `${f.dx}px`,
            }} />
          ))}
        </div>
        <div className="awh-boden" />
        <div className="awh-rampe" />
        <div className="cupb-goldlinie" />
      </div>
      {children}
    </section>
  );
}

/** Der Rahmen der ganzen Seite: Navy-Verlauf mit blauem (und ganz leise goldenem) Schein wie /awards. */
export function CupHintergrund({ children }: { children: ReactNode }) {
  return (
    <div className="cup-seite">
      <style>{CUP_STIL}</style>
      <span aria-hidden className="cup-schein a" />
      <span aria-hidden className="cup-schein b" />
      <span aria-hidden className="cup-schein g" />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
