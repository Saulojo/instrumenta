"""Placas e telas do galpão moderno (sources/work/moderno_*.png).

uv run --with pillow python hall_signs.py
"""

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).parents[2]
FONTS = ROOT / "web" / "node_modules" / "@fontsource"
OUT = Path(__file__).parent / "sources" / "work"


def text(d, x, y, value, size, fill="#14171A", anchor="mm", weight=600):
    d.text((x, y), value, font=ImageFont.truetype(str(FONTS / "ibm-plex-sans" / "files" / f"ibm-plex-sans-latin-{weight}-normal.woff"), size), fill=fill, anchor=anchor)


def sign(name, size, back, lines, border=None):
    img = Image.new("RGB", size, back)
    d = ImageDraw.Draw(img)
    if border:
        d.rounded_rectangle([14, 14, size[0] - 15, size[1] - 15], 24, outline=border, width=8)
    for x, y, value, points, color, weight in lines:
        text(d, x, y, value, points, color, weight=weight)
    img.save(OUT / f"moderno_{name}.png")
    return img


def supervisory():
    """Tela do supervisório na sala de controle: a mesma planta, com valores de operação normal."""
    w, h = 1920, 1080
    img = Image.new("RGB", (w, h), "#1B2228")
    d = ImageDraw.Draw(img)
    line, dim, value = "#8FA0AB", "#9FB0BA", "#F1F5F7"
    d.rectangle([0, 0, w, 84], fill="#26313A")
    text(d, 40, 42, "CALDEIRA B-101", 44, value, "lm", 700)
    text(d, 1880, 42, "OPERAÇÃO NORMAL", 36, "#66D18F", "rm")
    # tubulação
    for pts in ([(80, 420), (560, 420)], [(1100, 330), (1500, 330)], [(80, 820), (640, 820)], [(830, 560), (830, 700)]):
        d.line(pts, fill=line, width=9)
    # tubulão com nível
    drum = [560, 240, 1100, 560]
    d.rounded_rectangle(drum, 150, fill="#10161B", outline=line, width=8)
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle([570, 250, 1090, 550], 142, fill=255)
    cut = Image.new("L", (w, h), 0)
    cut.paste(mask.crop((0, 385, w, h)), (0, 385))
    img.paste("#2F6FA8", (0, 0), cut)
    d.rounded_rectangle([640, 700, 1020, 940], 16, fill="#2A343C", outline=line, width=8)
    d.polygon([(700, 900), (735, 790), (765, 850), (800, 750), (840, 850), (870, 780), (910, 900)], fill="#E8862B")
    for x, y in ((330, 420), (1330, 330), (330, 820)):
        d.polygon([(x - 44, y - 28), (x + 44, y + 28), (x + 44, y - 28), (x - 44, y + 28)], fill="#DCE4E8")
    for x, y, tag, reading in ((330, 300, "FT-101", "2,00 kg/s"), (830, 170, "PT-101", "10,0 bar"), (830, 455, "LT-101", "0,600 m"), (1330, 210, "FT-102", "2,00 kg/s"), (330, 950, "FV-102", "48,0 %")):
        d.rounded_rectangle([x - 130, y - 54, x + 130, y + 54], 12, fill="#26313A", outline="#50616D", width=3)
        text(d, x, y - 26, tag, 30, dim)
        text(d, x, y + 20, reading, 44, value, weight=700)
    # tendências
    d.rectangle([1130, 480, 1880, 1000], fill="#12181D", outline="#50616D", width=3)
    for k in range(1, 6):
        d.line([(1130, 480 + k * 87), (1880, 480 + k * 87)], fill="#27323A", width=2)
        d.line([(1130 + k * 125, 480), (1130 + k * 125, 1000)], fill="#27323A", width=2)
    for base, amp, color, phase in ((610, 34, "#5CB3FF", 0), (740, 26, "#F0B73A", 1.4), (880, 20, "#66D18F", 2.6)):
        d.line([(1135 + k * 5, base + amp * math.sin(k / 13 + phase) * math.exp(-k / 90)) for k in range(149)], fill=color, width=6)
    img.save(OUT / "moderno_supervisorio.png")


if __name__ == "__main__":
    blue, white = "#164F86", "#F4F6F6"
    sign("caldeira", (1600, 400), blue, [(800, 150, "CASA DE CALDEIRAS", 150, white, 700), (800, 300, "B-101  ·  VAPOR SATURADO", 76, "#BFD9F0", 600)])
    sign("sala", (1000, 220), blue, [(500, 110, "SALA DE CONTROLE", 96, white, 700)])
    sign("saida", (900, 300), "#0A7A3E", [(450, 150, "SAÍDA", 210, white, 700)], white)
    sign("epi", (700, 900), "#F4F6F6", [(350, 130, "USO", 120, blue, 700), (350, 260, "OBRIGATÓRIO", 92, blue, 700), (350, 440, "Capacete", 74, "#14171A", 600), (350, 545, "Óculos", 74, "#14171A", 600), (350, 650, "Protetor auricular", 74, "#14171A", 600), (350, 755, "Calçado de segurança", 62, "#14171A", 600)], blue)
    supervisory()
