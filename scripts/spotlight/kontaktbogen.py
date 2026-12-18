#!/usr/bin/env python3
"""Kontaktbogen (contact sheet) aus einem Bilderordner bauen - zur Sichtkontrolle.

Legt alle Bilder eines Ordners als beschriftete Kacheln in ein grosses PNG. Wird im
Workflow genutzt, um die gefundenen Zuschnitte / Debug-Frames an ein GitHub-Release zu
haengen (von dort lesbar, anders als die Azure-Artefakte).

Aufruf: python3 kontaktbogen.py <quell-ordner> <ziel.png> [--kachel 180] [--spalten 6] [--limit 120]
"""
import sys, argparse
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont


def bilder(ordner):
    out = []
    for p in sorted(Path(ordner).rglob("*")):
        if p.suffix.lower() in (".png", ".jpg", ".jpeg"):
            out.append(p)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("quelle")
    ap.add_argument("ziel")
    ap.add_argument("--kachel", type=int, default=180)
    ap.add_argument("--spalten", type=int, default=6)
    ap.add_argument("--limit", type=int, default=160)
    args = ap.parse_args()

    ps = bilder(args.quelle)[: args.limit]
    if not ps:
        print(f"keine Bilder in {args.quelle}")
        return
    kw = args.kachel
    kh = int(kw * 1.1)
    beschrift = 16
    cols = args.spalten
    rows = (len(ps) + cols - 1) // cols
    W = cols * kw
    H = rows * (kh + beschrift)
    blatt = Image.new("RGB", (W, H), (245, 245, 247))
    draw = ImageDraw.Draw(blatt)
    try:
        font = ImageFont.load_default()
    except Exception:
        font = None
    for i, p in enumerate(ps):
        r, c = divmod(i, cols)
        x, y = c * kw, r * (kh + beschrift)
        try:
            im = Image.open(p).convert("RGB")
            im.thumbnail((kw - 6, kh - 6))
            blatt.paste(im, (x + 3, y + 3))
        except Exception:
            pass
        label = p.parent.name if p.parent.name not in (".",) else p.stem
        label = label[:26]
        draw.rectangle([x, y + kh, x + kw, y + kh + beschrift], fill=(20, 20, 20))
        draw.text((x + 3, y + kh + 2), label, fill=(255, 255, 255), font=font)
    blatt.save(args.ziel)
    print(f"{args.ziel}: {len(ps)} Kacheln ({cols}x{rows})")


if __name__ == "__main__":
    main()
