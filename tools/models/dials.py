"""Desenha o mostrador do manômetro (0 a 16 bar) e a tela da IHM de campo, em sources/work.

uv run --with pillow python dials.py
"""

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).parent / "sources" / "work"
START, SWEEP, TOP = 225, 270, 16  # graus (0 à direita, sentido anti-horário) e fundo de escala, em bar


def dial():
    n = 2048
    img = Image.new("RGB", (n, n), "#F1F0EA")
    d = ImageDraw.Draw(img)
    c, r = n / 2, n * 0.46

    def at(value, radius):
        a = math.radians(START - SWEEP * value / TOP)
        return c + radius * math.cos(a), c - radius * math.sin(a)

    # Faixa vermelha a partir da abertura da PSV-101 (13 bar)
    box = [c - r * 0.97, c - r * 0.97, c + r * 0.97, c + r * 0.97]
    d.arc(box, -(START - SWEEP * 13 / TOP), -(START - SWEEP), fill="#B3261E", width=int(n * 0.022))
    d.arc([c - r, c - r, c + r, c + r], -START, -(START - SWEEP), fill="#16181A", width=5)
    for k in range(TOP * 5 + 1):
        v = k / 5
        size, width = (0.13, 14) if k % 10 == 0 else (0.10, 9) if k % 5 == 0 else (0.06, 5)
        d.line([at(v, r), at(v, r * (1 - size))], fill="#16181A", width=width)
    font = ImageFont.load_default(150)
    for v in range(0, TOP + 1, 2):
        d.text(at(v, r * 0.72), str(v), font=font, fill="#16181A", anchor="mm")
    d.text((c, c + r * 0.36), "bar", font=ImageFont.load_default(140), fill="#16181A", anchor="mm")
    d.text((c, c + r * 0.60), "PI-101", font=ImageFont.load_default(90), fill="#16181A", anchor="mm")
    d.text((c, c + r * 0.74), "CL. 1.0", font=ImageFont.load_default(56), fill="#4A4D50", anchor="mm")
    img.save(OUT / "mostrador.png")


def screen():
    w, h = 1280, 800
    img = Image.new("RGB", (w, h), "#D9DCDD")
    d = ImageDraw.Draw(img)
    big, mid, small = (ImageFont.load_default(s) for s in (44, 30, 22))
    ink, line = "#22282C", "#5B656B"
    d.rectangle([0, 0, w, 64], fill="#EEF0F0")
    d.text((24, 32), "TB-101", font=mid, fill=ink, anchor="lm")
    d.text((w - 24, 32), "12:00:00", font=mid, fill=ink, anchor="rm")
    d.rounded_rectangle([400, 230, 860, 420], 95, fill="#F4F5F5", outline=line, width=5)
    d.rounded_rectangle([406, 328, 854, 414], 80, fill="#9DB6CB")
    d.rectangle([406, 328, 854, 350], fill="#9DB6CB")
    for a, b in (((60, 370), (400, 370)), ((860, 280), (1210, 280)), ((630, 420), (630, 560)), ((60, 600), (560, 600))):
        d.line([a, b], fill=line, width=6)
    d.rectangle([560, 550, 700, 650], fill="#C4CACD", outline=line, width=4)
    for x, y, tag, value, unit in ((190, 300, "FT-101", "2.00", "kg/s"), (980, 205, "FT-102", "2.00", "kg/s"), (630, 180, "PT-101", "10.0", "bar"), (630, 300, "LT-101", "0.600", "m")):
        d.rounded_rectangle([x - 105, y - 44, x + 105, y + 44], 8, fill="#FFFFFF", outline=line, width=2)
        d.text((x, y - 24), tag, font=small, fill=line, anchor="mm")
        d.text((x, y + 14), f"{value} {unit}", font=mid, fill=ink, anchor="mm")
    for x, y, tag in ((300, 370, "FV-101"), (1080, 280, "FV-103"), (300, 600, "FV-102")):
        d.polygon([(x - 28, y - 18), (x - 28, y + 18), (x + 28, y - 18), (x + 28, y + 18)], fill="#FFFFFF", outline=line)
        d.text((x, y + 42), tag, font=small, fill=ink, anchor="mm")
    d.rectangle([740, 480, 1240, 740], fill="#FFFFFF", outline=line, width=2)
    for k, (color, base, amp) in enumerate((("#1D5C94", 560, 16), ("#6B4FA0", 640, 10))):
        points = [(750 + 4 * i, base + amp * math.sin(i / 9 + k) * math.exp(-i / 70)) for i in range(121)]
        d.line(points, fill=color, width=4)
    img.save(OUT / "ihm.png")


dial()
screen()
