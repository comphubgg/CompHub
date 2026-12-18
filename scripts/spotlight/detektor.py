#!/usr/bin/env python3
"""
SPOTLIGHT-Karten in einem Twitch-Standbild erkennen, Koepfe zuschneiden, Namen lesen.

Die offizielle Fortnite-Uebertragung blendet vor jedem Spiel "SPOTLIGHT"-Karten ein:
ein Kopffoto des Spielers auf tuerkisfarbenem Blaetter-Hintergrund, darunter sein
E-Sport-Name ("AUR T3ENY"), rechts eine Statistik-Tabelle. Bei Duos/Trios stehen 2
bzw. 3 Koepfe nebeneinander.

Erkennung (bewusst robust ueber die Jahre, in denen sich das Layout leicht aenderte):
  1. Gate per OCR: steht oben gross "SPOTLIGHT"? Nur dann ist es eine Karte.
  2. Modus (SOLO/DUOS/TRIOS) aus der Unterzeile -> Anzahl Koepfe. Faellt die OCR aus,
     wird die Zahl aus den weissen Namensleisten gezaehlt.
  3. Kopf-Bereich: der tuerkise Blaetter-Block links (nie die Tabelle rechts).
  4. Je Kopf: Zuschnitt (Kartenoberkante -> Oberkante der Namensleiste) + Name per OCR.

Aufruf:  python3 detektor.py <bild> [--debug]
Ausgabe (stdout): eine JSON-Zeile  {"spotlight":bool,"modus":...,"koepfe":[{"name":...,"box":[...]}]}
Die eigentlichen Zuschnitte macht der Aufrufer (orchestrator) ueber crop_heads().
"""
import sys, json, subprocess, re, os
import numpy as np
from PIL import Image


# ---- Farben ----------------------------------------------------------------
def _teal(a):
    r, g, b = a[..., 0].astype(int), a[..., 1].astype(int), a[..., 2].astype(int)
    return (g > 120) & (g - r > 40) & (g - b > 10) & (b > 80)


def _white(a):
    r, g, b = a[..., 0].astype(int), a[..., 1].astype(int), a[..., 2].astype(int)
    return (r > 205) & (g > 205) & (b > 205)


def _silhouette(a):
    """Spieler-Silhouette: weder weiss (Blaetter-Grund) noch tuerkis noch Studio-Hintergrund/Schwarz."""
    r, g, b = a[..., 0].astype(int), a[..., 1].astype(int), a[..., 2].astype(int)
    br = (r + g + b) / 3
    return (~_white(a)) & (~_teal(a)) & (br > 25) & (br < 185)


# ---- OCR (tesseract als CLI) ----------------------------------------------
def ocr(im, whitelist=None, psm=7):
    """Text aus einem PIL-Bildausschnitt. Leerer String, wenn tesseract fehlt/nichts findet."""
    import tempfile
    args = ["tesseract", "-", "-", "--psm", str(psm)]
    if whitelist:
        args += ["-c", f"tessedit_char_whitelist={whitelist}"]
    try:
        # auf 3x hochskalieren hilft tesseract bei Overlay-Schrift
        w, h = im.size
        if h < 90:
            im = im.resize((w * 3, h * 3), Image.LANCZOS)
        import io
        buf = io.BytesIO()
        im.convert("RGB").save(buf, format="PNG")
        p = subprocess.run(args, input=buf.getvalue(), capture_output=True, timeout=25)
        return p.stdout.decode("utf-8", "ignore").strip()
    except Exception:
        return ""


def _saeubere_name(roh):
    """OCR-Rohtext einer Namensleiste zu einem brauchbaren Namen (z. B. 'AUR T3ENY').

    Die Overlay-Schrift liest tesseract am Rand oft mit Zusatz-Rauschen ('AURT3ENY AA',
    '-ROCKAM AA'). Darum: fuehrendes Nicht-Alnum weg, und kurze Rausch-Tokens am Rand
    (<=3 Zeichen aus wenigen gleichen Buchstaben) streichen, sobald ein echtes Token da ist.
    """
    roh = re.sub(r"[^A-Za-z0-9 ._-]", " ", roh or "")
    toks = [t.strip("-._") for t in roh.split()]
    toks = [t for t in toks if t]
    if not toks:
        return ""

    def rausch(t):
        # kurze Tokens mit hoechstens zwei verschiedenen Buchstaben = Artefakt (AA, SOO, HAA, EEE)
        return len(t) <= 3 and len(set(t.upper())) <= 2

    haupt = max(len(t) for t in toks)
    # Nur HINTEN entrauschen (Org-Tag steht vorne und ist oft kurz: AUR, AG, M8).
    while len(toks) > 1 and rausch(toks[-1]) and haupt >= 3:
        toks.pop()
    return " ".join(toks).strip().upper()


def name_gueltig(name):
    """Sieht der Name nach einem echten Spieler aus? Sonst -> zur Sichtung, nicht als Spieler."""
    name = (name or "").strip()
    s = re.sub(r"[^A-Za-z0-9]", "", name)
    if len(s) < 3:
        return False
    buchst = re.sub(r"[^A-Za-z]", "", s)
    if len(buchst) < 2:
        return False
    # von einem einzigen Buchstaben dominiert (EEEEEEE, AAAA) -> Rauschen
    if len(set(buchst.upper())) <= 2 and len(buchst) >= 4:
        return False
    # Echte E-Sport-Namen sind kurz (Org-Tag + Name): zu lang / zu viele Tokens = OCR-Muell
    # (z. B. "AC ESE EELC RR EE BEET EE HUMURLLUCURCUCULUCURE EL URE ELCUE").
    if len(s) > 20 or len(name.split()) > 4:
        return False
    return True


# ---- Pre-Filter (billig, ohne OCR) ----------------------------------------
def quick_candidate(arr):
    """Schnell: hat der linke Bereich grosse tuerkise Kartenflaechen? Spart OCR auf Nicht-Karten."""
    H, W = arr.shape[:2]
    L = int(W * 0.6)
    t = _teal(arr[:, :L])
    frac = t.sum() / (H * L)
    # SPOTLIGHT-Karten haben spuerbar Tuerkis links (Blaetter-Hintergrund)
    return 0.015 < frac < 0.5


# ---- Hauptanalyse ----------------------------------------------------------
def analyse(path):
    im = Image.open(path).convert("RGB")
    W, H = im.size
    a = np.asarray(im)

    if not quick_candidate(a):
        return {"spotlight": False}

    # Gate: oben "SPOTLIGHT"? (Titel sitzt im oberen Fuenftel, mittig). psm 6 und 7,
    # weil je nach Jahrgang/Aufloesung mal das eine, mal das andere greift.
    titel = im.crop((int(W * 0.25), 0, int(W * 0.80), int(H * 0.22)))
    ttxt = ""
    for psm in (6, 7):
        ttxt += " " + ocr(titel, whitelist="ABCDEFGHIJKLMNOPQRSTUVWXYZ ", psm=psm).upper()
    flat = ttxt.replace(" ", "")
    if not any(s in flat for s in ("SPOTLIGHT", "SPOTLIGH", "POTLIGHT", "SPOTLI")):
        return {"spotlight": False}

    # Modus-Hinweis aus der Unterzeile (kleine Pille) - optional; die verbindliche
    # Zahl kommt aus den Namensleisten (crop_boxes/len).
    sub = im.crop((int(W * 0.33), int(H * 0.14), int(W * 0.66), int(H * 0.32)))
    stxt = ocr(sub, whitelist="ABCDEFGHIJKLMNOPQRSTUVWXYZ", psm=7).upper()
    modus = None
    for m in ("TRIOS", "DUOS", "SOLO"):
        if m in stxt:
            modus = m.lower()
            break

    # Kopf-Bereich + Namensleisten
    heads = crop_boxes(im, a, erwartet={"solo": 1, "duos": 2, "trios": 3}.get(modus))
    if not heads:
        return {"spotlight": True, "modus": modus, "koepfe": []}

    # Namen lesen (die weisse Leiste direkt unter jedem Kopf)
    out = []
    for (x0, y0, x1, y1, ny0, ny1) in heads:
        label = im.crop((x0, ny0, x1, ny1))
        roh = ocr(label, psm=7)
        name = _saeubere_name(roh)
        out.append({"name": name, "box": [x0, y0, x1, y1]})
    if modus is None:
        modus = {1: "solo", 2: "duos", 3: "trios"}.get(len(out))
    return {"spotlight": True, "modus": modus, "koepfe": out}


def _groesster_blob(zellen):
    """Groesste 8-zusammenhaengende True-Komponente in einem 2D-Bool-Gitter.
    Liefert (r0, c0, r1, c1) der umschliessenden Box in Zellkoordinaten, oder None."""
    gh, gw = zellen.shape
    gesehen = np.zeros((gh, gw), bool)
    best = None
    best_n = 0
    for sr in range(gh):
        for sc in range(gw):
            if not zellen[sr, sc] or gesehen[sr, sc]:
                continue
            stack = [(sr, sc)]
            gesehen[sr, sc] = True
            r0 = r1 = sr
            c0 = c1 = sc
            n = 0
            while stack:
                r, c = stack.pop()
                n += 1
                if r < r0: r0 = r
                if r > r1: r1 = r
                if c < c0: c0 = c
                if c > c1: c1 = c
                for dr in (-1, 0, 1):
                    for dc in (-1, 0, 1):
                        nr, nc = r + dr, c + dc
                        if 0 <= nr < gh and 0 <= nc < gw and zellen[nr, nc] and not gesehen[nr, nc]:
                            gesehen[nr, nc] = True
                            stack.append((nr, nc))
            if n > best_n:
                best_n = n
                best = (r0, c0, r1, c1)
    return best


def _foto_block(teal, white, W, H):
    """Umschliessende Box des Blaetter-Fotos als (gx0, ty0, gx1, ty1) in Pixeln.

    Das Foto ist tuerkise Blaetter AUF Weiss (mittlere Tuerkis-Dichte je Zelle + viel
    Weiss) - das unterscheidet es von soliden tuerkisen Flaechen (Polygone unten,
    SOLO-Pille: sehr hohe Dichte, wenig Weiss) und von Schwarz/Studio (keine Dichte).
    Gesucht: groesster zusammenhaengender Block solcher 'Blatt'-Zellen.
    """
    b = max(6, W // 120)
    gh, gw = H // b, W // b
    if gh < 4 or gw < 4:
        return None
    tb = teal[:gh * b, :gw * b].reshape(gh, b, gw, b).mean(axis=(1, 3))
    wb = white[:gh * b, :gw * b].reshape(gh, b, gw, b).mean(axis=(1, 3))
    leaf = (tb > 0.06) & (tb < 0.62) & (wb > 0.12)
    comp = _groesster_blob(leaf)
    if comp is None:
        return None
    r0, c0, r1, c1 = comp
    # Innerhalb des vertikalen Bands die horizontale Ausdehnung der Blattzellen nehmen,
    # aber nur den um den Blob zusammenhaengenden Lauf (so bleiben ferne Polygon-Raender
    # draussen) - der Spieler verdeckt mittig, Blaetter stehen links und rechts.
    band = leaf[r0:r1 + 1].any(axis=0)
    lauf = _laengster_lauf(band, gap=max(1, gw // 40))
    if lauf is None:
        cc0, cc1 = c0, c1
    else:
        cc0, cc1 = lauf
        cc0 = min(cc0, c0); cc1 = max(cc1, c1)
    return (cc0 * b, r0 * b, min(W - 1, (cc1 + 1) * b - 1), min(H - 1, (r1 + 1) * b - 1))


def _laengster_lauf(maske, gap=0):
    """Laengster zusammenhaengender True-Lauf in einer Bool-Maske; Luecken bis 'gap'
    Elemente werden ueberbrueckt. Liefert (start, ende) inklusive, oder None."""
    if maske.size == 0 or not maske.any():
        return None
    best = None
    st = None
    luecke = 0
    for i, v in enumerate(maske):
        if v:
            if st is None:
                st = i
            luecke = 0
        elif st is not None:
            luecke += 1
            if luecke > gap:
                ende = i - luecke
                if best is None or (ende - st) > (best[1] - best[0]):
                    best = (st, ende)
                st = None
                luecke = 0
    if st is not None:
        ende = len(maske) - 1 - luecke
        if best is None or (ende - st) > (best[1] - best[0]):
            best = (st, ende)
    return best


def crop_boxes(im, a, erwartet=None):
    """Liefert je Kopf (x0,y0,x1,y1, namensleiste_y0, namensleiste_y1).

    Anker ist der dichte tuerkise Blaetter-Block = das eigentliche Spielerfoto. Zeilen-
    und Spaltendichte des Tuerkis grenzen ihn sauber ab: der Titel 'SPOTLIGHT' sitzt
    darueber auf Weiss (kein Tuerkis), die 'SOLO'-Pille/der Regenbogenstreifen sind
    duenn und abgesetzt, die Statistik-Tabelle rechts ist schwarz (kein Tuerkis).
    """
    W, H = im.size
    teal = _teal(a)
    white = _white(a)

    # Das Blaetter-Foto als groessten zusammenhaengenden 'Blatt-auf-Weiss'-Block finden
    # (robust gegen Streu-Tuerkis im Vollbild: SOLO-Pille, Polygone unten, FNCS-Logo).
    blk = _foto_block(teal, white, W, H)
    if blk is None:
        return []
    gx0, ty0, gx1, ty1 = blk
    if ty1 - ty0 < H * 0.15 or gx1 - gx0 < W * 0.08:
        return []
    bw = gx1 - gx0 + 1

    # Namensleiste: solide weisse, BLATTFREIE Querleiste unter dem Foto. Sie markiert die
    # Unterkante des Fotos (ty1 := ihre Oberkante). Der Spieler verdeckt mittig die
    # Blaetter, daher ist die Unterkante nicht aus der Blatt-Dichte ablesbar - die Leiste
    # schon: im Foto hat jede Zeile etwas Tuerkis (Blaetter), erst in der Leiste faellt es
    # auf 0 und Weiss springt hoch.
    wrow = white[:, gx0:gx1 + 1].mean(axis=1)
    trow = teal[:, gx0:gx1 + 1].mean(axis=1)
    # Schwellen aus echten Zeilenprofilen: die Namensleiste hat ~0,7-1,0 Weiss und ~0
    # Tuerkis; ein weisses Spieler-Trikot kommt nur auf ~0,5 Weiss und hat noch Blaetter
    # an den Seiten (Tuerkis ~0,02-0,04) - deshalb Weiss>0,62 UND Tuerkis<0,02.
    bar = (wrow > 0.62) & (trow < 0.02)
    unten = min(H - 1, ty0 + int(H * 0.12))
    minh = max(5, int(H * 0.012))
    nb0 = nb1 = None
    st = None
    for y in range(unten, H):
        if bar[y]:
            if st is None:
                st = y
        elif st is not None:
            if y - st >= minh:
                nb0, nb1 = st, y
                break
            st = None
    if nb0 is None and st is not None and H - st >= minh:
        nb0, nb1 = st, H - 1
    if nb0 is None:                      # Rueckfall: Blob-Unterkante
        nb0, nb1 = ty1, min(H, ty1 + int(H * 0.06))
    ty1 = nb0                            # Foto-Unterkante = Oberkante der Namensleiste
    nb1 = min(H, nb1 + 4)

    # gx0/gx1 ueber die Namensleiste praezisieren: ihr weisser Balken ist exakt so breit
    # wie das Foto - zuverlaessiger als die asymmetrische Blatt-Dichte (sonst wird eine
    # Seite des Kopfes angeschnitten). Der laengste Weiss-Lauf in der Leiste = der Balken
    # (die Statistik-Tabelle rechts ist schmaler und durch den schwarzen Rand abgesetzt).
    if nb1 > nb0 + 1:
        wcol = white[nb0:nb1, :].mean(axis=0)
        lauf = _laengster_lauf(wcol > 0.35, gap=max(4, W // 60))
        if lauf and (lauf[1] - lauf[0]) > W * 0.08 and lauf[0] <= gx1 and lauf[1] >= gx0:
            gx0, gx1 = int(lauf[0]), int(lauf[1])
            bw = gx1 - gx0 + 1

    # Gesichter nur INNERHALB des Foto-Blocks zaehlen (dunkle Silhouetten-Humps).
    seg = _silhouette(a[ty0:ty1 + 1, gx0:gx1 + 1]).sum(axis=0).astype(float)
    k = max(9, bw // 20)
    seg = np.convolve(seg, np.ones(k) / k, mode="same")
    mx = seg.max() if seg.size else 0
    minw = max(40, bw // 8)
    humps = []                            # je (start, ende, masse)
    st = None
    for x in range(bw):
        on = mx > 0 and seg[x] > mx * 0.35
        if on and st is None:
            st = x
        elif not on and st is not None:
            if x - st > minw:
                humps.append([gx0 + st, gx0 + x, float(seg[st:x].sum())])
            st = None
    if st is not None and bw - st > minw:
        humps.append([gx0 + st, gx1, float(seg[st:bw].sum())])

    # Benachbarte Humps nur bei TIEFEM Tal getrennt lassen (zwei echte Spieler stossen
    # mit einem weissen Rand/Spalt aneinander -> Silhouette faellt fast auf 0). Ein
    # flaches Tal (ein Solo-Spieler, nur Schulter/Blattschatten) wird verschmolzen.
    if mx > 0 and len(humps) > 1:
        verschmolzen = [humps[0]]
        for h in humps[1:]:
            a0 = verschmolzen[-1][1] - gx0
            a1 = h[0] - gx0
            tal = seg[min(a0, a1):max(a0, a1) + 1].min() if a1 > a0 else mx
            if tal > mx * 0.18:
                verschmolzen[-1][1] = h[1]
                verschmolzen[-1][2] += h[2]
            else:
                verschmolzen.append(h)
        humps = verschmolzen

    # Modus-Vorgabe hat Vorrang: die 'erwartet' massereichsten Humps behalten (bei SOLO
    # genau einen = ganzes Foto), sonst gleichmaessig teilen, wenn zu wenige gefunden.
    if erwartet:
        if len(humps) > erwartet:
            humps = sorted(sorted(humps, key=lambda h: -h[2])[:erwartet], key=lambda h: h[0])
        elif len(humps) < erwartet:
            humps = [[gx0 + i * bw // erwartet, gx0 + (i + 1) * bw // erwartet, 0.0]
                     for i in range(erwartet)]

    if not humps:
        return [(gx0, ty0, gx1, ty1, nb0, nb1)]

    # Grenzen zwischen benachbarten Koepfen = Mitte zwischen den Humps
    boxes = []
    n = len(humps)
    for i, (hx0, hx1, _m) in enumerate(humps):
        left = gx0 if i == 0 else (humps[i - 1][1] + hx0) // 2
        right = gx1 if i == n - 1 else (hx1 + humps[i + 1][0]) // 2
        left = max(gx0, left); right = min(gx1, right)
        if right - left < max(40, bw // 10):
            continue
        boxes.append((left, ty0, right, ty1, nb0, nb1))
    return boxes


def crop_heads(path, boxes):
    """Koepfe aus den Boxen (ohne Namensleiste) ausschneiden; Liste von PIL-Bildern."""
    im = Image.open(path).convert("RGB")
    return [im.crop((b[0], b[1], b[2], b[3])) for b in boxes]


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(json.dumps({"spotlight": False, "fehler": "kein Bild"}))
        sys.exit(0)
    try:
        res = analyse(sys.argv[1])
    except Exception as e:
        res = {"spotlight": False, "fehler": str(e)}
    print(json.dumps(res, ensure_ascii=False))
