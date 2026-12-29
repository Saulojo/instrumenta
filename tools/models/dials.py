"""Desenha, em sources/work, as imagens das peças: mostrador do PI-101 (0 a 16 bar), manômetros de ar do posicionador, tela da
IHM de campo, placa e rótulo do extintor e a chama vista pelo visor da fornalha.

uv run --with pillow --with numpy python dials.py
"""

import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = Path(__file__).parent / "sources" / "work"
# A mesma fonte do site; a padrão do Pillow não tem acentos.
FONT = Path(__file__).parents[2] / "web" / "node_modules" / "@fontsource" / "ibm-plex-sans" / "files" / "ibm-plex-sans-latin-600-normal.woff"
START, SWEEP, TOP = 225, 270, 16  # graus (0 à direita, sentido anti-horário) e fundo de escala, em bar


def dial():
    n = 2048
    img = Image.new("RGB", (n, n), "#F1F0EA")
    d = ImageDraw.Draw(img)
    c, r = n / 2, n * 0.46

    def at(value, radius):
        a = math.radians(START - SWEEP * value / TOP)
        return c + radius * math.cos(a), c - radius * math.sin(a)

    # Números e ponteiro grandes, para ler a dois metros. Faixa vermelha a partir da abertura da PSV-101 (13 bar).
    box = [c - r * 0.985, c - r * 0.985, c + r * 0.985, c + r * 0.985]
    d.arc(box, -(START - SWEEP * 13 / TOP), -(START - SWEEP), fill="#C4231B", width=int(n * 0.045))
    d.arc([c - r, c - r, c + r, c + r], -START, -(START - SWEEP), fill="#0E1011", width=9)
    for k in range(TOP * 2 + 1):
        v = k / 2
        size, width = (0.17, 26) if k % 4 == 0 else (0.13, 16) if k % 2 == 0 else (0.08, 9)
        d.line([at(v, r), at(v, r * (1 - size))], fill="#0E1011", width=width)
    for v in range(0, TOP + 1, 2):
        d.text(at(v, r * 0.655), str(v), font=ImageFont.load_default(235), fill="#0E1011", anchor="mm", stroke_width=5, stroke_fill="#0E1011")
    d.text((c, c + r * 0.40), "bar", font=ImageFont.load_default(190), fill="#0E1011", anchor="mm", stroke_width=3, stroke_fill="#0E1011")
    d.text((c, c + r * 0.70), "PI-101", font=ImageFont.load_default(130), fill="#0E1011", anchor="mm", stroke_width=2, stroke_fill="#0E1011")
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


def air_gauge():
    """Manômetro de ar de 0 a 7 bar, com o ponteiro parado em 1,4 bar (20 psi, o suprimento usual)."""
    n = 512
    img = Image.new("RGB", (n, n), "#F2F1EC")
    d = ImageDraw.Draw(img)
    c, r = n / 2, n * 0.45

    def at(value, radius):
        a = math.radians(225 - 270 * value / 7)
        return c + radius * math.cos(a), c - radius * math.sin(a)

    d.ellipse([3, 3, n - 3, n - 3], outline="#2A2D2F", width=14)
    d.arc([c - r * 0.93, c - r * 0.93, c + r * 0.93, c + r * 0.93], -225, 45, fill="#16181A", width=4)
    for k in range(71):
        size, width = (0.17, 8) if k % 10 == 0 else (0.08, 3)
        if k % 10 == 0 or k % 2 == 0:
            d.line([at(k / 10, r * 0.93), at(k / 10, r * (0.93 - size))], fill="#16181A", width=width)
    for v in range(8):
        d.text(at(v, r * 0.6), str(v), font=ImageFont.load_default(56), fill="#16181A", anchor="mm", stroke_width=1, stroke_fill="#16181A")
    d.text((c, c + r * 0.62), "bar", font=ImageFont.load_default(46), fill="#16181A", anchor="mm")
    x, y = at(1.4, r * 0.82)
    bx, by = at(1.4, -r * 0.2)
    d.line([(bx, by), (x, y)], fill="#0B0C0D", width=11)
    d.ellipse([c - 20, c - 20, c + 20, c + 20], fill="#0B0C0D")
    img.save(OUT / "mostrador_ar.png")


def extinguisher_sign():
    """Placa de extintor: símbolo branco sobre vermelho, com a chama ao lado."""
    n = 1024
    img = Image.new("RGB", (n, n), "#EDEDE8")
    d = ImageDraw.Draw(img)
    d.rectangle([34, 34, n - 34, n - 34], fill="#B0161B")
    w = "#F1F1EC"
    d.rounded_rectangle([300, 400, 540, 880], 46, fill=w)  # corpo
    d.pieslice([300, 330, 540, 500], 180, 360, fill=w)
    d.rectangle([382, 270, 458, 350], fill=w)  # válvula
    d.polygon([(340, 232), (600, 180), (610, 214), (350, 272)], fill=w)  # alças
    d.polygon([(382, 288), (596, 262), (598, 290), (382, 318)], fill=w)
    d.line([(384, 300), (286, 300), (236, 360), (226, 480), (232, 640)], fill=w, width=30, joint="curve")  # mangueira
    d.polygon([(212, 630), (252, 630), (272, 770), (192, 770)], fill=w)
    d.rectangle([330, 520, 510, 540], fill="#B0161B")
    d.rectangle([330, 720, 510, 740], fill="#B0161B")
    flame = [(740, 880), (650, 820), (628, 720), (668, 620), (690, 690), (716, 560), (700, 440), (800, 540), (836, 650), (862, 600), (888, 720), (860, 830), (800, 880)]
    big = Image.new("L", (n, n), 0)
    ImageDraw.Draw(big).polygon(flame, fill=255)
    ImageDraw.Draw(big).polygon([(752, 880), (716, 820), (734, 740), (764, 690), (790, 760), (806, 820), (780, 880)], fill=0)
    big = big.filter(ImageFilter.GaussianBlur(14)).point(lambda v: 255 if v > 128 else 0).filter(ImageFilter.GaussianBlur(1.2))
    img.paste(Image.new("RGB", (n, n), w), mask=big)
    img.save(OUT / "placa_extintor.png")


def extinguisher_label():
    """Rótulo genérico, sem fabricante: classe, carga e modo de usar."""
    w, h = 1024, 1640
    img = Image.new("RGB", (w, h), "#EFEFEA")
    d = ImageDraw.Draw(img)

    def text(x, y, value, size, fill="#17191B", bold=2, anchor="mm"):
        d.text((x, y), value, font=ImageFont.truetype(str(FONT), size), fill=fill, anchor=anchor, stroke_width=bold // 2, stroke_fill=fill)

    d.rectangle([0, 0, w, 250], fill="#1D3F73")
    text(w / 2, 90, "EXTINTOR DE INCÊNDIO", 74, "#F2F2EE")
    text(w / 2, 185, "CARGA DE PÓ ABC", 66, "#F2F2EE")
    for k, (letter, color, name) in enumerate((("A", "#2E7D3A", "SÓLIDOS"), ("B", "#B3261E", "LÍQUIDOS"), ("C", "#1D5C94", "ELÉTRICOS"))):
        x = w / 6 + k * w / 3
        if letter == "A":
            d.polygon([(x, 300), (x - 120, 500), (x + 120, 500)], fill=color)
        elif letter == "B":
            d.rectangle([x - 100, 310, x + 100, 500], fill=color)
        else:
            d.ellipse([x - 102, 302, x + 102, 502], fill=color)
        text(x, 425, letter, 130, "#F2F2EE", 4)
        text(x, 545, name, 40)
    text(w / 2, 660, "6 kg", 150, bold=5)
    d.line([(60, 760), (w - 60, 760)], fill="#17191B", width=5)
    text(w / 2, 820, "MODO DE USAR", 64, bold=3)
    for k, line in enumerate(("1  Retire o pino de segurança", "2  Segure a mangueira na ponta", "3  Aperte o gatilho", "4  Mire na base do fogo")):
        d.rounded_rectangle([60, 890 + k * 150, w - 60, 1010 + k * 150], 18, fill="#E0E1DB", outline="#8C8F8E", width=3)
        text(100, 950 + k * 150, line, 52, bold=1, anchor="lm")
    d.rectangle([0, h - 110, w, h], fill="#B0161B")
    text(w / 2, h - 56, "INSPECIONAR TODO MÊS", 54, "#F2F2EE")
    img.save(OUT / "rotulo_extintor.png")


def flame():
    """Chama de gás dentro da fornalha: línguas amarelas e alaranjadas sobre o refratário em brasa, com a base azulada."""
    n = 512
    rng = np.random.default_rng(14)
    y, x = np.mgrid[0:n, 0:n] / n

    def noise(u, v, cells):
        grid = rng.random((cells + 2, cells + 2))
        a, b = np.clip(u, 0, 0.9999) * cells, np.clip(v, 0, 0.9999) * cells
        i, j = a.astype(int), b.astype(int)
        f, g = a - i, b - j
        f, g = f * f * (3 - 2 * f), g * g * (3 - 2 * g)
        return (grid[i, j] * (1 - f) + grid[i + 1, j] * f) * (1 - g) + (grid[i, j + 1] * (1 - f) + grid[i + 1, j + 1] * f) * g

    sway = (noise(y, x, 4) - 0.5) * 0.22 + (noise(y, x, 9) - 0.5) * 0.09
    u = np.clip(x + sway * (1 - y) * 1.6, 0, 1)
    tongues = 0.55 * noise(y * 0.45, u, 9) + 0.3 * noise(y * 0.6, u, 19) + 0.15 * noise(y, u, 34)
    body = 1 - np.abs(x - 0.5 + sway * 0.5) * 1.55
    heat = np.clip((tongues * 1.55 - 0.36) * body * (0.55 + 0.75 * y), 0, 1) ** 1.15
    glow = np.clip(1.15 - 1.6 * np.hypot(x - 0.5, y - 0.62), 0, 1)
    red = np.clip(0.20 * glow + 2.6 * heat, 0, 1)
    green = np.clip(0.045 * glow + 1.95 * heat**1.55, 0, 1)
    blue = np.clip(0.012 * glow + 1.25 * heat**3.4, 0, 1)
    base = np.clip((y - 0.82) / 0.18, 0, 1) * np.clip(body, 0, 1)
    red, green, blue = red * (1 - 0.55 * base), green * (1 - 0.25 * base) + 0.06 * base, blue + 0.55 * base * tongues
    img = Image.fromarray((np.dstack([red, green, blue]).clip(0, 1) * 255).astype(np.uint8))
    img.filter(ImageFilter.GaussianBlur(1.3)).save(OUT / "chama.png")


def write(d, x, y, value, size, fill="#17191B", anchor="mm"):
    d.text((x, y), value, font=ImageFont.truetype(str(FONT), size), fill=fill, anchor=anchor)


def level_scale():
    """Régua do visor de nível, de 0,30 a 0,90 m: faixa normal em verde, e os níveis de LSLL-101 e LSHH-101 em vermelho."""
    w, h = 256, 3100
    img = Image.new("RGB", (w, h), "#F3F2EC")
    d = ImageDraw.Draw(img)
    meter = h / 0.63

    def at(level):
        return h / 2 - (level - 0.6) * meter

    d.rectangle([0, at(0.65), 46, at(0.55)], fill="#2E7D3A")
    d.rectangle([0, at(0.90), 46, at(0.85)], fill="#B3261E")
    d.rectangle([0, at(0.35), 46, at(0.30)], fill="#B3261E")
    for k in range(61):
        level = 0.30 + k / 100
        size, width = (120, 15) if k % 10 == 0 else (84, 9) if k % 5 == 0 else (52, 5)
        d.line([(w, at(level)), (w - size, at(level))], fill="#17191B", width=width)
    for k in range(3, 10):
        y = min(max(at(k / 10) - (62 if k == 3 else -62 if k == 9 else 0), 60), h - 60)
        write(d, 52, y, f"{k / 10:.1f}".replace(".", ","), 92 if k in (3, 9) else 84, anchor="lm")
    write(d, 100, at(0.75), "m", 80)
    img.save(OUT / "regua_nivel.png")


def burner_plate():
    img = Image.new("RGB", (1000, 652), "#B9BDBE")
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([14, 14, 986, 638], 30, outline="#2A2D2F", width=8)
    for x in (48, 952):
        for y in (48, 604):
            d.ellipse([x - 15, y - 15, x + 15, y + 15], fill="#6E7375", outline="#3A3D3F", width=4)
    d.rectangle([80, 90, 920, 200], fill="#1D3F73")
    write(d, 500, 145, "QUEIMADOR A GÁS", 76, "#F2F2EE")
    for k, (name, value) in enumerate((("TAG", "Q-101"), ("COMBUSTÍVEL", "GÁS NATURAL"), ("REGULAGEM", "CONTÍNUA, PELA FV-102"), ("BLOQUEIO", "HV-104"))):
        y = 262 + k * 92
        write(d, 90, y, name, 42, "#3A3D3F", "lm")
        write(d, 385, y, value, 48, "#101214", "lm")
        d.line([(90, y + 44), (910, y + 44)], fill="#7E8385", width=3)
    img.save(OUT / "plaqueta_queimador.png")


def hot_surface():
    """Aviso de superfície quente: triângulo amarelo com as ondas de calor."""
    n = 512
    img = Image.new("RGB", (n, n), "#E9B417")
    d = ImageDraw.Draw(img)
    d.rectangle([8, 8, n - 8, n - 8], outline="#111315", width=10)
    d.polygon([(256, 54), (456, 390), (56, 390)], fill="#111315")
    d.polygon([(256, 108), (412, 368), (100, 368)], fill="#F2C21C")
    for x in (206, 256, 306):
        points = [(x + 13 * math.sin(k / 24 * 2 * math.pi * 1.5), 300 - k * 4.4) for k in range(25)]
        d.line(points, fill="#111315", width=13, joint="curve")
    d.rectangle([172, 318, 340, 336], fill="#111315")
    write(d, 256, 446, "SUPERFÍCIE QUENTE", 46)
    img.save(OUT / "aviso_quente.png")


level_scale()
burner_plate()
hot_surface()
dial()
air_gauge()
screen()
extinguisher_sign()
extinguisher_label()
flame()
