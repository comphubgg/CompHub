#!/usr/bin/env python3
"""
SPOTLIGHT-Spielerfotos aus den offiziellen Fortnite-Twitch-VODs sammeln.

Ablauf je VOD:
  1. kurzes, niedrig aufgeloestes Stueck (oder den ganzen VOD) mit yt-dlp holen,
  2. mit ffmpeg sparsam Frames abtasten (1 Bild / N Sekunden),
  3. jeden Frame durch den Detektor (detektor.py) schicken: SPOTLIGHT? Modus? Koepfe?
  4. je Spieler den besten Zuschnitt behalten und nach player-pictures/<Name>/ ablegen,
  5. das Video sofort loeschen (nie behalten - nur die kleinen Fotos bleiben).

Nichts wird dauerhaft heruntergeladen: das Video liegt nur waehrend der Verarbeitung
im Arbeitsverzeichnis des Laeufers und wird danach geloescht.

Aufrufe:
  python3 sammeln.py --vod 2960695465 --sektion 0-50:00 --res 480   # Testlauf, 1 VOD
  python3 sammeln.py --neueste 3                                     # die 3 neuesten VODs
  python3 sammeln.py --alle                                          # alle, wiederaufnehmbar

Zustand (welche VODs schon fertig): data/spotlight/erledigt.json
Ausgabe:                            data/spotlight/player-pictures/<NAME>/<vod>_<zeit>.png
"""
import argparse, json, os, re, shutil, subprocess, sys, tempfile, time
from pathlib import Path

HIER = Path(__file__).resolve().parent
sys.path.insert(0, str(HIER))
import detektor as D  # noqa: E402

CID = "kimne78kx3ncx6brgo4mv6wki5h1ko"  # oeffentliche Twitch-Web-Client-ID (kein Geheimnis)
PROJEKT = Path(os.environ.get("COMPHUB_PROJEKT", HIER.parent.parent))
DATEN = Path(os.environ.get("COMPHUB_DATEN", PROJEKT / "data")) / "spotlight"
ZIEL = DATEN / "player-pictures"
ERLEDIGT = DATEN / "erledigt.json"


def gql(body):
    import urllib.request
    req = urllib.request.Request(
        "https://gql.twitch.tv/gql",
        data=json.dumps(body).encode(),
        headers={"Client-ID": CID, "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode())


def vods(limit):
    """Liste der ARCHIVE-VODs des fortnite-Kanals, neueste zuerst: [{id,title,publishedAt,lengthSeconds}]."""
    q = ("query($l:String!,$n:Int!,$c:Cursor){user(login:$l){videos(first:$n,type:ARCHIVE,sort:TIME,after:$c)"
         "{pageInfo{hasNextPage} edges{cursor node{id title lengthSeconds publishedAt}}}}}")
    out, cursor = [], None
    while len(out) < limit:
        d = gql({"query": q, "variables": {"l": "fortnite", "n": min(30, limit - len(out)), "c": cursor}})
        v = (((d.get("data") or {}).get("user") or {}).get("videos") or {})
        edges = v.get("edges") or []
        if not edges:
            break
        for e in edges:
            out.append(e["node"])
        cursor = edges[-1]["cursor"]
        if not (v.get("pageInfo") or {}).get("hasNextPage"):
            break
    return out[:limit]


def lauf(cmd, timeout=None):
    return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)


def hole_video(vod_id, arbeits, res, sektion):
    """Video (Teil) mit yt-dlp holen. Gibt Pfad oder None."""
    url = f"https://www.twitch.tv/videos/{vod_id}"
    ziel = arbeits / f"{vod_id}.mp4"
    fmt = f"best[height<={res}]/worst"
    cmd = ["yt-dlp", "-f", fmt, "--no-part", "--retries", "5", "-o", str(ziel)]
    if sektion:
        cmd += ["--download-sections", f"*{sektion}", "--force-keyframes-at-cuts"]
    cmd += [url]
    r = lauf(cmd, timeout=60 * 60)
    if r.returncode != 0 or not ziel.exists():
        print(f"  yt-dlp Fehler: {r.stderr.strip()[-300:]}")
        return None
    return ziel


def frames(video, arbeits, jede_sek):
    """Mit ffmpeg alle jede_sek Sekunden ein Bild ziehen. Gibt Ordner der Frames."""
    fdir = arbeits / "frames"
    fdir.mkdir(exist_ok=True)
    r = lauf(["ffmpeg", "-nostdin", "-i", str(video), "-vf", f"fps=1/{jede_sek}",
              "-q:v", "3", str(fdir / "f_%06d.jpg")], timeout=60 * 60)
    if r.returncode != 0:
        print(f"  ffmpeg Fehler: {r.stderr.strip()[-300:]}")
    return sorted(fdir.glob("f_*.jpg"))


def ordnername(name):
    """Namensleisten-Text -> Ordnername. Leer -> 'unbekannt' (zum spaeteren Nachsehen, nie verwerfen)."""
    s = re.sub(r"[^A-Za-z0-9 ._-]", "", name or "").strip()
    s = re.sub(r"\s+", " ", s)
    return s if len(s) >= 2 else "unbekannt"


def verarbeite_vod(node, res, sektion, jede_sek, debug=False):
    vod_id = node["id"]
    datum = (node.get("publishedAt") or "")[:10]
    print(f"\n=== VOD {vod_id} | {datum} | {node.get('title','')[:60]} ===")
    arbeits = Path(tempfile.mkdtemp(prefix=f"spot_{vod_id}_"))
    treffer = 0
    gesehen = {}  # name -> (flaeche, PIL-Bild)
    import numpy as np
    from PIL import Image
    dbg_dir = DATEN / "_debug" / str(vod_id)
    n_cand = n_gate = n_saved = n_sample = n_nogate = 0
    try:
        video = hole_video(vod_id, arbeits, res, sektion)
        if not video:
            return 0, False
        fr = frames(video, arbeits, jede_sek)
        print(f"  {len(fr)} Frames abgetastet")
        # Video jetzt schon weg - ab hier nur noch Bilder
        try:
            video.unlink()
        except OSError:
            pass
        for i, f in enumerate(fr):
            # Diagnose: welche Frames haben ueberhaupt tuerkise Karten, und was liest die
            # Titel-OCR dort? So sehen wir, ob SPOTLIGHT-Karten vorkommen und warum das Gate greift/nicht.
            if debug:
                try:
                    a0 = np.asarray(Image.open(str(f)).convert("RGB"))
                    cand = D.quick_candidate(a0)
                    if i % 120 == 0 and n_sample < 20:
                        dbg_dir.mkdir(parents=True, exist_ok=True)
                        im0 = Image.open(str(f)).convert("RGB")
                        im0.thumbnail((640, 640)); im0.save(dbg_dir / f"sample_{i:05d}.jpg"); n_sample += 1
                    if cand:
                        n_cand += 1
                        W = a0.shape[1]; H = a0.shape[0]
                        im0 = Image.open(str(f)).convert("RGB")
                        titel = im0.crop((int(W*0.25), 0, int(W*0.80), int(H*0.22)))
                        ttxt = ""
                        for psm in (6, 7):
                            ttxt += " " + D.ocr(titel, whitelist="ABCDEFGHIJKLMNOPQRSTUVWXYZ ", psm=psm).upper()
                        hit = any(s in ttxt.replace(" ", "") for s in ("SPOTLIGHT", "SPOTLIGH", "POTLIGHT", "SPOTLI"))
                        if hit:
                            n_gate += 1
                        # GATE-Treffer immer sichern (sie sind selten und die eigentliche
                        # Kontrolle); Nicht-Treffer nur bis zu einer kleinen Grenze.
                        if hit or n_nogate < 40:
                            dbg_dir.mkdir(parents=True, exist_ok=True)
                            tag = re.sub(r"[^A-Z]", "", ttxt)[:16] or "none"
                            thumb = im0.copy(); thumb.thumbnail((720, 720))
                            thumb.save(dbg_dir / f"cand_{i:05d}_{'GATE' if hit else 'nogate'}_{tag}.jpg")
                            n_saved += 1
                            if not hit:
                                n_nogate += 1
                except Exception:
                    pass
            try:
                res_d = D.analyse(str(f))
            except Exception as e:
                continue
            if not res_d.get("spotlight") or not res_d.get("koepfe"):
                continue
            from PIL import Image
            import numpy as np
            im = Image.open(str(f)).convert("RGB")
            boxes = D.crop_boxes(im, np.asarray(im))
            heads = D.crop_heads(str(f), boxes)
            namen_hier = []   # je Kopf der normalisierte Schluessel (oder None), fuer das Kombi-Bild
            for idx, kopf in enumerate(res_d["koepfe"]):
                if idx >= len(heads):
                    continue
                h = heads[idx]
                flaeche = h.width * h.height
                roh = (kopf.get("name") or "").strip()
                if D.name_gueltig(roh):
                    # normalisierter Schluessel: OCR-Varianten desselben Namens (AURT3ENY/AURTSENY)
                    # werden zusammengefuehrt, indem verwechselte Ziffern/Buchstaben vereinheitlicht werden.
                    key = re.sub(r"[^A-Z0-9]", "", roh.upper())
                    key = key.replace("0", "O").replace("1", "I").replace("5", "S").replace("8", "B").replace("3", "E")
                    namen_hier.append(key)
                    if key not in gesehen or flaeche > gesehen[key][0]:
                        gesehen[key] = (flaeche, h, roh, res_d.get("modus"))
                else:
                    # unleserlich -> zur Sichtung behalten (nie verwerfen), jedes Vorkommen einzeln
                    namen_hier.append(None)
                    gesehen[f"_u::{i}::{idx}"] = (flaeche, h, "_unsortiert", res_d.get("modus"))

            # Kombiniertes Bild fuer Duos/Trios: Vereinigung der Kopf-Boxen (die beiden/drei
            # Spieler zusammen auf dem Blaetter-Grund), wie vom Betreiber gewuenscht.
            if len(boxes) >= 2:
                lx = min(b[0] for b in boxes); rx = max(b[2] for b in boxes)
                ty = min(b[1] for b in boxes); by = max(b[3] for b in boxes)
                if rx - lx > 60 and by - ty > 60:
                    kombi = im.crop((lx, ty, rx, by))
                    gnamen = [k for k in namen_hier if k]
                    if len(gnamen) >= 2:
                        tkey = "_team::" + "+".join(sorted(gnamen))
                        label = " & ".join(sorted(gnamen))
                    else:
                        tkey = f"_team::_u::{i}"          # Namen unklar -> trotzdem behalten
                        label = "_team (Namen unklar)"
                    fl = kombi.width * kombi.height
                    if tkey not in gesehen or fl > gesehen[tkey][0]:
                        gesehen[tkey] = (fl, kombi, label, res_d.get("modus"))
        if debug:
            print(f"  [debug] Kandidaten (tuerkis): {n_cand} | davon SPOTLIGHT-Gate bestanden: {n_gate}"
                  f" | gespeicherte Debug-Frames: {n_saved} (+{n_sample} Stichproben)")
        # ablegen
        for key, (flaeche, h, folder, modus) in gesehen.items():
            if key.startswith("_team::"):
                d = ZIEL / "_teams"
                d.mkdir(parents=True, exist_ok=True)
                safe = re.sub(r"[^A-Za-z0-9]+", "-", folder).strip("-")[:48] or "team"
                p = d / f"{datum}_{vod_id}__{safe}.png"
            else:
                d = ZIEL / ordnername(folder)
                d.mkdir(parents=True, exist_ok=True)
                stamp = re.sub(r"[^A-Za-z0-9_]", "_", key) if folder == "_unsortiert" else f"{datum}_{vod_id}"
                p = d / f"{stamp}.png"
            h.save(p)
            treffer += 1
            print(f"  + {folder:22s} ({modus or '?'}) -> {p.relative_to(DATEN)}")
        return treffer, True
    finally:
        shutil.rmtree(arbeits, ignore_errors=True)


def lies_erledigt():
    try:
        return set(json.loads(ERLEDIGT.read_text()))
    except Exception:
        return set()


def schreib_erledigt(s):
    ERLEDIGT.parent.mkdir(parents=True, exist_ok=True)
    ERLEDIGT.write_text(json.dumps(sorted(s)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--vod", help="genau dieser VOD (Testlauf)")
    ap.add_argument("--neueste", type=int, help="die N neuesten VODs")
    ap.add_argument("--alle", action="store_true", help="alle VODs, wiederaufnehmbar")
    ap.add_argument("--sektion", default=None, help="z. B. 0-50:00 (nur dieses Stueck); leer = ganzer VOD")
    ap.add_argument("--res", type=int, default=480, help="max. Hoehe des Videos (480/720/1080)")
    ap.add_argument("--takt", type=int, default=2, help="alle wie viele Sekunden ein Frame")
    ap.add_argument("--minuten", type=int, default=0, help="Zeitbudget; 0 = unbegrenzt")
    ap.add_argument("--debug", action="store_true", help="Diagnose-Frames (Kandidaten/Stichproben) ablegen")
    args = ap.parse_args()

    if args.vod:
        liste = [{"id": args.vod, "title": "(Testlauf)", "publishedAt": time.strftime("%Y-%m-%d")}]
    else:
        n = args.neueste or (540 if args.alle else 1)
        liste = vods(n)
    print(f"{len(liste)} VOD(s) zu verarbeiten")

    erledigt = lies_erledigt()
    ende = time.time() + args.minuten * 60 if args.minuten else None
    gesamt = 0
    for node in liste:
        if not args.vod and node["id"] in erledigt:
            continue
        if ende and time.time() > ende:
            print("Zeitbudget aufgebraucht - Rest kommt im naechsten Lauf.")
            break
        anz, ok = verarbeite_vod(node, args.res, args.sektion, args.takt, debug=args.debug)
        gesamt += anz
        if ok and not args.vod:
            erledigt.add(node["id"])
            schreib_erledigt(erledigt)
    print(f"\nFertig: {gesamt} Spielerfotos abgelegt unter {ZIEL}")


if __name__ == "__main__":
    main()
