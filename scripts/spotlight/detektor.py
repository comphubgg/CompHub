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
    s = re.sub(r"[^A-Za-z0-9]", "", name or "")
    if len(s) < 3:
        return False
    buchst = re.sub(r"[^A-Za-z]", "", s)
    if len(buchst) < 2:
        return False
    # von einem einzigen Buchstaben dominiert (EEEEEEE, AAAA) -> Rauschen
    if len(set(buchst.upper())) <= 2 and len(buchst) >= 4:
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

    # Vertikaler Block: laengster Zeilen-Lauf mit nennenswert Tuerkis (absolute Schwelle),
    # kleine Luecken ueberbrueckt. So faellt die duenne SOLO-Pille / der Regenbogenstreifen
    # oben weg (durch die titellose Luecke abgesetzt), und das ganze Foto bleibt drin
    # (relative Schwellen wuerden Kopf/Koerper als teal-arme Zeilen abschneiden).
    trow = teal.sum(axis=1).astype(float)
    vb = _laengster_lauf(trow > W * 0.012, gap=max(6, H // 25))
    if vb is None:
        return []
    ty0, ty1 = vb
    if ty1 - ty0 < H * 0.12:          # zu duenn -> keine echte Foto-Karte
        return []

    # Horizontale Ausdehnung: Spalten, die im Block in >=10% der Hoehe Tuerkis zeigen.
    # Min/Max ueberspannt den Spieler (verdeckt die Blaetter mittig), endet aber vor der
    # schwarzen Statistik-Tabelle rechts (dort kein Tuerkis).
    bh = ty1 - ty0 + 1
    pres = teal[ty0:ty1 + 1].sum(axis=0).astype(float)
    cols = np.where(pres > bh * 0.10)[0]
    if len(cols) == 0:
        return []
    gx0, gx1 = int(cols.min()), int(cols.max())
    if gx1 - gx0 < W * 0.08:
        return []
    bw = gx1 - gx0 + 1

    # Namensleiste: dichteste weisse Zeile direkt UNTER dem Foto-Block, nur ueber der
    # Foto-Breite gemessen (die Tabelle rechts hat auch weisse Zellen).
    band0, band1 = ty1, min(H, ty1 + int(H * 0.22))
    wln = _white(a[:, gx0:gx1 + 1])
    roww = wln[band0:band1].sum(axis=1).astype(float)
    if roww.size and roww.max() > bw * 0.25:
        peak = band0 + int(np.argmax(roww))
        top = peak
        while top > band0 and roww[top - band0] > roww[peak - band0] * 0.4:
            top -= 1
        bot = peak
        while bot < band1 - 1 and roww[bot - band0] > roww[peak - band0] * 0.4:
            bot += 1
        nb0, nb1 = top, min(H, bot + 4)
    else:
        nb0, nb1 = ty1, min(H, ty1 + int(H * 0.06))

    # Gesichter nur INNERHALB des Foto-Blocks zaehlen (dunkle Silhouetten-Humps).
    seg = _silhouette(a[ty0:ty1 + 1, gx0:gx1 + 1]).sum(axis=0).astype(float)
    k = max(9, bw // 20)
    seg = np.convolve(seg, np.ones(k) / k, mode="same")
    mx = seg.max() if seg.size else 0
    minw = max(40, bw // 8)
    humps = []
    st = None
    for x in range(bw):
        on = mx > 0 and seg[x] > mx * 0.35
        if on and st is None:
            st = x
        elif not on and st is not None:
            if x - st > minw:
                humps.append([gx0 + st, gx0 + x])
            st = None
    if st is not None and bw - st > minw:
        humps.append([gx0 + st, gx1])

    if not humps:
        if erwartet and erwartet > 1:        # gleichmaessig teilen, falls Humps fehlen
            humps = [[gx0 + i * bw // erwartet, gx0 + (i + 1) * bw // erwartet]
                     for i in range(erwartet)]
        else:
            return [(gx0, ty0, gx1, ty1, nb0, nb1)]

    # Grenzen zwischen benachbarten Koepfen = Mitte zwischen den Humps
    boxes = []
    n = len(humps)
    for i, (hx0, hx1) in enumerate(humps):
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
