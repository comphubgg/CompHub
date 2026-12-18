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


def crop_boxes(im, a, erwartet=None):
    """Liefert je Kopf (x0,y0,x1,y1, namensleiste_y0, namensleiste_y1). y1==Oberkante der Namensleiste."""
    W, H = im.size
    L = int(W * 0.60)
    t = _teal(a[:, :L])
    trows = np.where(t.sum(axis=1) > W * 0.012)[0]
    if len(trows) == 0:
        return []
    ty0, ty1 = int(trows.min()), int(trows.max())

    # Namensleiste: dichteste weisse Zeile im unteren Drittel der Kartenspanne
    lo = int(ty0 + 0.5 * (ty1 - ty0))
    w = _white(a[:, :L])
    roww = w[lo:ty1 + 1].sum(axis=1)
    if roww.size and roww.max() > L * 0.22:
        peak = lo + int(np.argmax(roww))
        top = peak
        while top > lo and roww[top - lo] > roww[peak - lo] * 0.4:
            top -= 1
        bot = peak
        while bot < ty1 and roww[bot - lo] > roww[peak - lo] * 0.4:
            bot += 1
        nb0, nb1 = top, bot
    else:
        nb0, nb1 = ty1, ty1

    # Namensleisten-Bereich (weisse Balken), nur links (die Statistik-Tabelle rechts
    # hat ebenfalls weisse Zellen und darf nicht mitzaehlen). Ergibt die x-Spanne, in
    # der ueberhaupt Namen/Koepfe stehen.
    Ln = int(W * 0.55)
    nbw = _white(a[nb0:nb1 + 1, :Ln]).sum(axis=0)
    thr = max(1, (nb1 - nb0 + 1)) * 0.30
    labelcols = np.where(nbw > thr)[0]
    if len(labelcols):
        lab0, lab1 = int(labelcols.min()), int(labelcols.max())
    else:
        lab0, lab1 = 0, Ln

    # Tuerkiser Kartenbereich (zum Begrenzen der Zuschnitte), aber an die Namensleiste
    # geklemmt: die links sitzende FNCS-Logo-Grafik ist ebenfalls tuerkis und wuerde
    # den Zuschnitt sonst nach links aufziehen.
    tcol = t[ty0:nb0].sum(axis=0)
    xa = np.where(tcol > max(1, (nb0 - ty0)) * 0.03)[0]
    gx0, gx1 = (int(xa.min()), int(xa.max())) if len(xa) else (0, L)
    gx0 = max(gx0, lab0 - 15)
    gx1 = min(gx1, lab1 + 15)

    # Gesichter zaehlen: dunkle Silhouetten-Humps im Kopfbereich, aber nur die, deren
    # Mitte unter der Namensleiste liegt (so faellt die linke FNCS-Logo-Grafik weg).
    sil = _silhouette(a[ty0:nb0, :L]).sum(axis=0).astype(float)
    k = 21
    sil = np.convolve(sil, np.ones(k) / k, mode="same")
    mx = sil.max() if sil.size else 0
    humps = []
    st = None
    for x in range(L):
        on = mx > 0 and sil[x] > mx * 0.33
        if on and st is None:
            st = x
        elif not on and st is not None:
            if x - st > 45:
                humps.append([st, x])
            st = None
    if st is not None and L - st > 45:
        humps.append([st, L])
    # nur Humps mit Mitte innerhalb des Namensleisten-Bereichs
    pad = 30
    humps = [h for h in humps if lab0 - pad <= (h[0] + h[1]) / 2 <= lab1 + pad]

    if not humps:
        # Rueckfall: ganze Namensleiste als ein Kopf
        return [(max(gx0, lab0 - 10), ty0, min(gx1, lab1 + 10), nb0, nb0, min(nb1 + 4, H))]

    # Grenzen zwischen benachbarten Koepfen = Mitte zwischen den Humps
    boxes = []
    n = len(humps)
    for i, (hx0, hx1) in enumerate(humps):
        left = gx0 if i == 0 else (humps[i - 1][1] + hx0) // 2
        right = gx1 if i == n - 1 else (hx1 + humps[i + 1][0]) // 2
        left = max(gx0, left); right = min(gx1, right)
        if right - left < 40:
            continue
        boxes.append((left, ty0, right, nb0, nb0, min(nb1 + 4, H)))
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
