"""Etiquetas e frentes impressas dos componentes do quadro, numa imagem só (sources/work/etiquetas_quadro.png).

`RECTS` diz onde cada uma está, em pontos, e o caldeira/panel.py lê daqui.

uv run --with pillow python panel_labels.py
"""

from pathlib import Path

SIZE = 2048
RECTS = {  # x, y (de cima), largura, altura
    "disjuntor_geral": (0, 0, 708, 226), "disjuntor_comando": (720, 0, 708, 226), "disjuntor_ihm": (1440, 0, 354, 226),
    "rele": (0, 240, 452, 1160), "fonte": (470, 240, 350, 940), "remota": (840, 240, 1200, 1104), "interface": (470, 1190, 224, 470),
    "inversor": (840, 1360, 760, 420), "visor_inversor": (1620, 1360, 400, 150), "contator": (1620, 1530, 400, 140), "tampa_quadro": (840, 1800, 760, 190),
    "bornes": (0, 2008, 2048, 34),
}


def uv(name):
    """Canto inferior esquerdo e superior direito, de 0 a 1."""
    x, y, w, h = RECTS[name]
    return x / SIZE, 1 - (y + h) / SIZE, (x + w) / SIZE, 1 - y / SIZE


def draw():
    from PIL import Image, ImageDraw, ImageFont

    fonts = Path(__file__).parents[2] / "web" / "node_modules" / "@fontsource"
    img = Image.new("RGB", (SIZE, SIZE), "#808080")
    d = ImageDraw.Draw(img)

    def text(x, y, value, size, fill="#14171A", anchor="mm", weight=600):
        d.text((x, y), value, font=ImageFont.truetype(str(fonts / "ibm-plex-sans" / "files" / f"ibm-plex-sans-latin-{weight}-normal.woff"), size), fill=fill, anchor=anchor)

    def base(name, color):
        x, y, w, h = RECTS[name]
        d.rectangle([x, y, x + w - 1, y + h - 1], fill=color)
        return x, y, w, h

    def led(x, y, color, r=9):
        d.ellipse([x - r - 3, y - r - 3, x + r + 3, y + r + 3], fill="#2A2D30")
        d.ellipse([x - r, y - r, x + r, y + r], fill=color)

    for name, rating, tag, poles in (("disjuntor_geral", "C25", "QF1  GERAL", 2), ("disjuntor_comando", "C6", "QF2  COMANDO", 2), ("disjuntor_ihm", "C2", "QF3", 1)):
        x, y, w, h = base(name, "#E3E4E0")
        text(x + 30, y + 72, rating, 92, anchor="lm", weight=700)
        text(x + 30, y + 158, "230/400 V~" if poles == 2 else "230 V~", 40, "#3A3F43", "lm")
        d.rectangle([x + 14, y + 192, x + w - 14, y + 222], fill="#F7F7F2")
        text(x + w / 2, y + 207, tag, 28, weight=700)
        if poles == 2:
            text(x + w - 30, y + 72, "6000", 48, "#3A3F43", "rm")
            d.rectangle([x + w - 150, y + 44, x + w - 24, y + 100], outline="#3A3F43", width=4)

    x, y, w, h = base("rele", "#8E1A1C")
    text(x + w / 2, y + 70, "RELÉ DE", 58, "#F2EFEA", weight=700)
    text(x + w / 2, y + 135, "SEGURANÇA", 58, "#F2EFEA", weight=700)
    d.rectangle([x + 36, y + 190, x + w - 36, y + 262], fill="#F4F3EE")
    text(x + w / 2, y + 226, "KS1", 58, weight=700)
    for k, (name, color) in enumerate((("PWR", "#4BE07A"), ("CH 1", "#4BE07A"), ("CH 2", "#4BE07A"), ("SAÍDA", "#4BE07A"))):
        led(x + 90, y + 360 + k * 105, color, 17)
        text(x + 140, y + 360 + k * 105, name, 50, "#F2EFEA", "lm")
    text(x + w / 2, y + 850, "24 Vcc", 54, "#F2EFEA")
    text(x + w / 2, y + 930, "EMERGÊNCIA", 44, "#F2EFEA")
    d.line([(x + 60, y + 990), (x + w - 60, y + 990)], fill="#F2EFEA", width=5)
    text(x + w / 2, y + 1060, "S11 S12  A1 A2", 40, "#F2EFEA")

    x, y, w, h = base("fonte", "#C9CDCE")
    text(x + w / 2, y + 62, "FONTE", 66, weight=700)
    text(x + w / 2, y + 128, "24 Vcc  5 A", 48)
    d.rectangle([x + 40, y + 180, x + w - 40, y + 240], fill="#F4F3EE")
    text(x + w / 2, y + 210, "G1", 50, weight=700)
    led(x + 90, y + 320, "#4BE07A", 19)
    text(x + 135, y + 320, "CC OK", 46, anchor="lm")
    d.ellipse([x + 62, y + 390, x + 122, y + 450], fill="#E7E8E4", outline="#3A3F43", width=5)
    d.line([(x + 74, y + 438), (x + 110, y + 402)], fill="#3A3F43", width=8)
    text(x + 145, y + 420, "AJUSTE", 42, anchor="lm")
    for k in range(9):
        d.rounded_rectangle([x + 50, y + 520 + k * 30, x + w - 50, y + 534 + k * 30], 7, fill="#5B6266")
    text(x + w / 2, y + 850, "L  N  PE", 44)
    text(x + w / 2, y + 905, "100-240 V~", 40)

    x, y, w, h = base("remota", "#E4E6E3")
    d.rectangle([x, y, x + 300, y + h], fill="#26313A")
    text(x + 150, y + 70, "REMOTA", 60, "#F2F4F2", weight=700)
    text(x + 150, y + 132, "DE E/S", 60, "#F2F4F2", weight=700)
    text(x + 150, y + 205, "MODBUS TCP", 38, "#9FC6E8")
    for k, (name, color) in enumerate((("RUN", "#4BE07A"), ("ERR", "#4A2422"), ("LINK", "#4BE07A"), ("DADOS", "#F0B73A"))):
        led(x + 60, y + 300 + k * 72, color, 15)
        text(x + 100, y + 300 + k * 72, name, 42, "#E6EAE8", "lm")
    for k in range(2):  # portas de rede
        top = y + 640 + k * 205
        d.rounded_rectangle([x + 60, top, x + 240, top + 160], 10, fill="#A9AFB2", outline="#0E1114", width=5)
        d.rectangle([x + 86, top + 36, x + 214, top + 132], fill="#0B0D0F")
        for c in range(8):
            d.rectangle([x + 97 + c * 14, top + 36, x + 102 + c * 14, top + 62], fill="#C99B3B")
        text(x + 150, top + 180, f"X{k + 1}", 34, "#E6EAE8")
    modules = (("ED", "#2F6FB3", 8, 0b00111010), ("SD", "#C98A1B", 8, 0b00000101), ("EA", "#2E7D3A", 4, 0b1111), ("EA", "#2E7D3A", 4, 0b0011), ("SA", "#8A3FA0", 4, 0b0111))
    for m, (name, color, points, state) in enumerate(modules):
        left = x + 312 + m * 177
        d.rectangle([left, y, left + 165, y + h], fill="#ECEDEA", outline="#9BA1A3", width=3)
        d.rectangle([left, y, left + 165, y + 90], fill=color)
        text(left + 82, y + 46, name, 64, "#FFFFFF", weight=700)
        for k in range(points):
            px, py = left + (48 if k % 2 == 0 else 117), y + 145 + (k // 2) * 52
            led(px, py, "#4BE07A" if state >> k & 1 else "#3B4A40", 13)
        for k in range(8):
            px, py = left + (48 if k % 2 == 0 else 117), y + 470 + (k // 2) * 140
            d.rounded_rectangle([px - 26, py - 44, px + 26, py + 6], 6, fill="#F08A24" if k % 2 else "#D8DBD8", outline="#6E7577", width=3)
            d.ellipse([px - 23, py + 16, px + 23, py + 62], fill="#15181A", outline="#6E7577", width=3)
            text(px, py - 60, str(k + 1), 26, "#4A5054")
        text(left + 82, y + h - 24, f"A{m + 1}", 32, "#4A5054")

    x, y, w, h = base("interface", "#23272A")
    d.rectangle([x + 22, y + 24, x + w - 22, y + 200], fill="#B9803A")
    d.rectangle([x + 34, y + 36, x + w - 34, y + 188], outline="#8A5C24", width=5)
    for k in range(5):
        d.line([(x + 48, y + 62 + k * 25), (x + w - 48, y + 62 + k * 25)], fill="#95652A", width=9)
    led(x + w / 2, y + 250, "#F0B73A", 15)
    d.rectangle([x + 28, y + 295, x + w - 28, y + 372], fill="#F4F3EE")
    text(x + w / 2, y + 333, "24 Vcc", 46)
    text(x + w / 2, y + 425, "A1  A2", 42, "#DADDDA")

    x, y, w, h = base("inversor", "#9AA0A3")
    d.rectangle([x + 20, y + 20, x + w - 20, y + 130], fill="#26313A")
    text(x + w / 2, y + 76, "INVERSOR DE FREQUÊNCIA", 52, "#F2F4F2", weight=700)
    text(x + 40, y + 190, "MOTOR", 40, "#30363A", "lm")
    text(x + 260, y + 190, "P-101  ALIMENTAÇÃO", 46, anchor="lm", weight=700)
    d.polygon([(x + 110, y + 240), (x + 190, y + 385), (x + 30, y + 385)], fill="#F2C21C", outline="#111315")
    d.polygon([(x + 118, y + 280), (x + 92, y + 334), (x + 110, y + 334), (x + 98, y + 372), (x + 134, y + 318), (x + 114, y + 318)], fill="#111315")
    text(x + 220, y + 290, "PERIGO: ALTA TENSÃO", 44, anchor="lm", weight=700)
    text(x + 220, y + 345, "Espere 5 min depois de desligar", 36, "#30363A", "lm")

    x, y, w, h = base("visor_inversor", "#1A0605")
    for k, digit in enumerate("60.0"):
        text(x + (70, 175, 232, 300)[k], y + 76, digit, 150, "#FF3B24", weight=700)
    text(x + 368, y + 112, "Hz", 34, "#FF3B24")

    x, y, w, h = base("contator", "#F4F3EE")
    text(x + w / 2, y + 48, "KM1", 72, weight=700)
    text(x + w / 2, y + 108, "P-101", 44, "#30363A")

    x, y, w, h = base("tampa_quadro", "#F4F3EE")
    d.rectangle([x + 8, y + 8, x + w - 8, y + h - 8], outline="#14171A", width=5)
    text(x + w / 2, y + 66, "QC-101", 84, weight=700)
    text(x + w / 2, y + 144, "COMANDO DA CALDEIRA", 48)

    x, y, w, h = base("bornes", "#F4F3EE")
    for k in range(61):
        left = x + k * w / 61
        d.line([(left, y), (left, y + h)], fill="#9BA1A3", width=1)
        text(left + w / 122, y + h / 2, str(k + 1), 24, weight=600)
    img.save(Path(__file__).parent / "sources" / "work" / "etiquetas_quadro.png")


if __name__ == "__main__":
    draw()
