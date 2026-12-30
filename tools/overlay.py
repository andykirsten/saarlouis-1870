"""Plan- oder Kartenausschnitt mit Koordinatengitter und den Objekten aus data/stadt.json und data/umland.json.

python -I tools/overlay.py BILD.jpg AUSGABE.jpg [x0 y0 x1 y1] [gitter]
BILD ist der Originalscan des Plans von 1767 oder data/karte-1882.jpg. Koordinaten sind immer Plan-Pixel.
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

Image.MAX_IMAGE_PIXELS = None  # der Originalscan hat 80 Megapixel
FARBEN = {"land": "#0050ff", "vorgraben": "#0050ff", "wall": "#d00000", "vorwerk": "#ff7a00", "tenaille": "#ff7a00",
          "glacis": "#008a30", "block": "#c000c0", "platz": "#7a5c00", "weg": "#7a5c00",
          "saar": "#0050ff", "bach": "#0050ff", "teich": "#0050ff", "strasse": "#c000c0", "dorf": "#d00000", "friedhof": "#008a30", "hoehe": "#7a5c00", "erdwall": "#d00000", "rayon": "#c000c0", "ruine": "#d00000"}  # sonst schwarz

plan, ausgabe, *rest = sys.argv[1:]
DATEN = Path(__file__).parent.parent / "data"
stadt, umland = (json.loads((DATEN / f"{n}.json").read_text(encoding="utf-8")) if (DATEN / f"{n}.json").exists() else {"objekte": []} for n in ("stadt", "umland"))
bild = Image.open(plan).convert("RGB")
rx0, ry0, rx1, ry1 = umland["meta"]["rahmen"] if Path(plan).name == "karte-1882.jpg" else (0, 0, *bild.size)
f = bild.width / (rx1 - rx0)  # Bildpunkte je Plan-Pixel
x0, y0, x1, y1 = map(int, rest[:4]) if len(rest) >= 4 else (rx0, ry0, rx1, ry1)
gitter = int(rest[4]) if len(rest) > 4 else 500
s = min(1, 1500 / max(x1 - x0, y1 - y0))
bild = bild.crop(tuple(round(v * f) for v in (x0 - rx0, y0 - ry0, x1 - rx0, y1 - ry0))).resize((round((x1 - x0) * s), round((y1 - y0) * s)))
d = ImageDraw.Draw(bild)
schrift = ImageFont.load_default(15)


def p(x, y):
    return ((x - x0) * s, (y - y0) * s)


for x in range(-(-x0 // gitter) * gitter, x1, gitter):
    d.line([p(x, y0), p(x, y1)], fill="#888888")
    d.text((p(x, y0)[0] + 2, 2), str(x), fill="#0000aa", font=schrift)
for y in range(-(-y0 // gitter) * gitter, y1, gitter):
    d.line([p(x0, y), p(x1, y)], fill="#888888")
    d.text((2, p(x0, y)[1] + 1), str(y), fill="#0000aa", font=schrift)

for o in stadt["objekte"] + umland["objekte"]:
    if o["art"] in ("boden", "fernorte"):
        continue
    farbe = FARBEN.get(o["art"], "#000000")
    ringe = [o["polygon"], *o.get("loecher", [])] if "polygon" in o else o.get("neben", [])
    linien = [r + r[:1] for r in ringe] + o.get("linien", []) + o.get("zeilen", []) + ([o["linie"]] if "linie" in o else [])
    for linie in linien:
        d.line([p(*q) for q in linie], fill=farbe, width=max(1, round(o["breite"] * s)) if "breite" in o else 2)
    d.text(p(*linien[0][0]), o["id"], fill=farbe, font=schrift)
bild.save(ausgabe, quality=85)
