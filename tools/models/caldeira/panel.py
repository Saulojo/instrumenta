"""Interior do quadro elétrico, em milímetros no sistema do CAD dele: frente em −Y, x para a direita, z para cima.

Do CAD vêm disjuntores, relé de segurança, inversor, contator, fonte e trilhos, com a cor de cada região. O que nele era ruim
ou faltava é feito aqui, nas medidas usuais: calhas ranhuradas, bornes numerados, relés de interface, remota de E/S, fios,
etiquetas (panel_labels.py) e a luminária interna.
"""

import math

import bpy
from mathutils import Vector

from kit import Part
from panel_labels import RECTS, uv
from surfaces import plain

MM = 0.001


def zones(kind):
    """Regra que escolhe a cor de cada face: recebe profundidade a partir da frente, x e z a partir do canto, em mm."""
    if kind == "disjuntor":  # alavancas pretas; parafusos no fundo dos furos dos bornes
        return ("plastico_claro", "plastico_preto", "zincado"), lambda d, x, z, n: 1 if z < 47.5 and d < 14 else 2 if 30 < d < 37 and n.y < -0.9 and not 18 < z < 76 else 0
    if kind == "rele":
        return ("rele", "plastico_preto"), lambda d, x, z, n: 1 if z < 19.5 or z > 79.5 else 0
    if kind == "inversor":
        return ("inversor", "inversor_frente", "plastico_preto", "plastico_claro"), lambda d, x, z, n: 3 if d < 3.2 else 2 if d < 6.2 and z > 80 else 1 if d < 12 and 41 < x < 113 else 0
    if kind == "contator":
        return ("inversor", "plastico_claro", "zincado"), lambda d, x, z, n: 2 if n.y < -0.9 and (12 < d < 27 or 55 < d < 75) else 1 if d < 38.5 else 0
    if kind == "fonte":
        return ("fonte_cinza", "plastico_verde"), lambda d, x, z, n: 1 if 2.4 < x < 32.6 and (z > 108 or z < 16.2) and d > 2 else 0
    raise KeyError(kind)


class Bench(Part):
    """Peças em milímetros, com a etiqueta e o LED tirados da imagem comum."""

    def __init__(self, name, labels):
        super().__init__(name)
        self.labels = labels

    def block(self, x0, x1, y0, y1, z0, z1, mat, chamfer=0.0):
        self.box([(a + b) / 2 * MM for a, b in ((x0, x1), (y0, y1), (z0, z1))], [abs(b - a) * MM for a, b in ((x0, x1), (y0, y1), (z0, z1))], mat, chamfer=chamfer * MM)

    def label(self, name, x0, x1, z0, z1, y):
        u0, v0, u1, v1 = uv(name)
        self.add([Vector(p) * MM for p in ((x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1))], [(0, 1, 2, 3)], [[(u0, v0), (u1, v0), (u1, v1), (u0, v1)]], self.labels)

    def led(self, name, frame, px, py, r, mat, lift=0.0):
        """Luz sobre o LED desenhado no ponto (px, py) da etiqueta `name`, que ocupa `frame` = (x0, x1, z0, z1, y)."""
        x0, x1, z0, z1, y = frame
        _, _, w, h = RECTS[name]
        c = Vector((x0 + (x1 - x0) * px / w, y - 0.25 - lift, z1 - (z1 - z0) * py / h)) * MM
        self.lathe(c, (0, -1, 0), [(0, r * MM), (0.0003, r * 0.8 * MM), (0.0005, 0)], mat, 14)


def interior(M):
    """Tudo o que não vem do CAD. Devolve os objetos."""
    labels = M["etiquetas"]
    green, amber = plain("led_verde", "#22D65A", 0.3, emission=0.9), plain("led_ambar", "#F5A010", 0.3, emission=0.9)
    colors = [plain(f"fio_{name}", color, 0.42) for name, color in (("azul", "#1D4C96"), ("preto", "#17181A"), ("vermelho", "#A3211C"), ("cinza", "#8A8F93"), ("branco", "#D6D7D3"), ("laranja", "#D46A17"))]
    tip = plain("terminal_fio", "#C9CCCE", 0.35, metallic=0.9)

    # --- Calhas ranhuradas -------------------------------------------------------------------------------------
    ducts = Bench("PE_caixa_calhas", labels)
    back, front = -16.5, -54.5

    def duct(x0, x1, z0, z1, along_x):
        ducts.block(x0, x1, back, back - 1.5, z0, z1, M["calha"])
        start, end = (x0, x1) if along_x else (z0, z1)
        low, high = (z0, z1) if along_x else (x0, x1)
        for wall in (low, high):
            t0, t1 = (wall, wall + 1.6) if wall == low else (wall - 1.6, wall)
            spans = [(start, end, back, back - 9)]
            p = start + 2
            while p + 6 < end:
                spans.append((p, p + 6.2, back - 9, front))
                p += 10
            for a, b, y0, y1 in spans:
                ducts.block(*((a, b) if along_x else (t0, t1)), y1, y0, *((t0, t1) if along_x else (a, b)), M["calha"])
        ducts.block(x0 - 0.4, x1 + 0.4, front - 2.6, front, z0 - 0.4, z1 + 0.4, M["calha"], 0.8)

    for x0 in (-251, 212):
        duct(x0, x0 + 40, -368, 366, False)
    for z0 in (-368, -178, 102, 327):
        duct(-210, 211, z0, z0 + 40, True)

    # --- Bornes ------------------------------------------------------------------------------------------------
    strip = Bench("PE_caixa_bornes", labels)
    earth = {0, 4, 8, 25, 42, 51, 60}
    for k in range(61):
        x = -183 + 6 * k
        mat = M["borne_terra"] if k in earth else M["borne"] if k < 26 or k > 42 else M["borne_azul"]
        strip.block(x + 0.15, x + 5.85, -42, -18.6, -290, -233, mat, 0.6)
        strip.block(x + 0.15, x + 5.85, -55.3, -42, -276.5, -246.5, mat, 0.8)
        for z in (-283.5, -239.5):
            c = Vector((x + 3, -42.1, z)) * MM
            strip.lathe(c, (0, -1, 0), [(0, 0.0021), (0.0004, 0.0021), (0.0004, 0.0021), (0.0004, 0)], tip, 10)
            strip.box(c + Vector((0, -0.00055, 0)), (0.0034, 0.0003, 0.0006), M["plastico_preto"])
        for z in (-272.5, -250.5):
            strip.box(Vector((x + 3, -55.35, z)) * MM, (0.0026, 0.0003, 0.0032), M["plastico_preto"])
    for x0, x1 in ((-192, -183.5), (183.5, 192)):  # postes de fim de trilho
        strip.block(x0, x1, -44, -18.6, -286, -237, M["borne"], 1.2)
    strip.label("bornes", -183, 183, -264.5, -258.5, -55.6)

    # --- Relés de interface e remota de E/S --------------------------------------------------------------------
    extra = Bench("PE_caixa_modulos", labels)
    for k in range(4):
        x = -31 + 15.5 * k
        extra.block(x, x + 15, -62, -18.6, 184, 268, M["plastico_preto"], 1.2)
        extra.block(x + 0.6, x + 14.4, -78, -62, 206, 246, M["plastico_preto"], 1.0)
        frame = (x + 0.9, x + 14.1, 212, 239.7, -78.25)
        extra.label("interface", *frame)
        if k < 3:
            extra.led("interface", frame, 112, 250, 0.9, amber)
        for z in (194, 258):
            for dx in (4, 11):
                extra.lathe(Vector((x + dx, -62.1, z)) * MM, (0, -1, 0), [(0, 0.0024), (0.0005, 0.0024), (0.0005, 0.0024), (0.0005, 0)], tip, 12)
    rx0, rx1, rz0, rz1 = 78, 186, 175.6, 275
    extra.block(rx0, rx0 + 27, -80, -18.6, rz0, rz1, M["inversor"], 1.2)
    for m in range(5):
        x = rx0 + 27.6 + 16.1 * m
        extra.block(x, x + 15.7, -78, -18.6, rz0 + 0.5, rz1 - 0.5, M["plastico_claro"], 1.0)
    remote = (rx0, rx1, rz0, rz1, -80.3)
    extra.label("remota", *remote)
    # os que piscam: por baixo, o LED apagado; por cima, o aceso, num objeto à parte que o site mostra e esconde
    off = plain("led_apagado", "#26332B", 0.35)
    blinking = []
    for k, tag, mat in ((0, "run", green), (2, "link", green), (3, "dados", amber)):
        extra.led("remota", remote, 60, 300 + k * 72, 1.75, off)
        lamp = Bench(f"PE_caixa_led_{tag}", labels)
        lamp.led("remota", remote, 60, 300 + k * 72, 1.75, mat, 0.15)
        blinking.append(lamp)
    lit = [(m, k) for m, state in enumerate((0b00111010, 0b00000101, 0b1111, 0b0011, 0b0111)) for k in range(8) if state >> k & 1]
    for m, k in lit:
        extra.led("remota", remote, 312 + m * 177 + (48 if k % 2 == 0 else 117), 145 + (k // 2) * 52, 1.15, green)

    # --- Etiquetas dos componentes do CAD ----------------------------------------------------------------------
    for name, x0, x1 in (("disjuntor_geral", -130, -94.6), ("disjuntor_comando", -94.6, -59.2), ("disjuntor_ihm", -59.2, -41.5)):
        extra.label(name, x0 + 0.3, x1 - 0.3, 230.2, 241.1, -87.75)
    relay = (42.7, 64.7, 192.6, 250.3, -131.2)
    extra.label("rele", *relay)
    for k in range(4):
        extra.led("rele", relay, 90, 360 + k * 105, 0.9, green)
    supply = (116.2, 150.8, -67.8, 25.8, -150.9)
    extra.label("fonte", *supply)
    extra.led("fonte", supply, 90, 320, 1.7, green)
    extra.label("contator", 35.4, 61.4, -27.0, -17.9, -144.0)
    extra.label("inversor", -113, -53, -76, -42.8, -162.0)
    extra.label("visor_inversor", -98, -68, 21.6, 32.8, -165.2)
    # fundo do quadro: chapa com os prensa-cabos dos cabos de campo
    extra.block(-215, 215, -238, -26, -397.5, -394.5, M["ral7035"], 0.8)
    extra.block(-290, 290, 0.3, 2.0, -390, 390, M["plastico_preto"])  # fecha os furos de fixação no fundo
    for k in range(6):
        c = Vector((-125 + 50 * k, -118 - 32 * (k % 2), -394.5)) * MM
        extra.lathe(c, (0, 0, 1), [(0, 0.016), (0.005, 0.016), (0.005, 0.016), (0.005, 0.0)], M["plastico_preto"], 6)
        extra.lathe(c, (0, 0, -1), [(0.003, 0.0165), (0.012, 0.0165), (0.012, 0.0165), (0.026, 0.012), (0.026, 0.0)], M["plastico_preto"], 14)
    # luminária de LED no teto do quadro: acende com a porta aberta
    extra.block(-150, 150, -205, -175, 383, 397, M["plastico_claro"], 2)
    extra.block(-144, 144, -202, -178, 381.8, 383, plain("lampada_quadro", "#F4F8FF", 0.4, emission=9.0))

    # --- Fios --------------------------------------------------------------------------------------------------
    wires = Bench("PE_caixa_fiacao", labels)

    def run(points, color, r):
        pts = [Vector(p) * MM for p in points]
        path = [pts[0]]
        for a, p, b in zip(pts, pts[1:], pts[2:]):
            c = min(0.008, (a - p).length * 0.45, (b - p).length * 0.45)
            s, e = p + (a - p).normalized() * c, p + (b - p).normalized() * c
            path += [s * (1 - t) ** 2 + p * 2 * t * (1 - t) + e * t * t for t in (0, 0.5, 1)]
        wires.sweep(path + [pts[-1]], r * MM, colors[color], 5)

    def wire(x, y, z, duct_z, color, r=1.25, bulge=7, shift=0.0):
        """Do borne em (x, y, z) até a calha em `duct_z`: ponta metálica, luva colorida e uma folga para fora."""
        way = math.copysign(1, duct_z - z)
        wires.rod(Vector((x, y, z)) * MM, Vector((x, y, z + way * 3)) * MM, r * 0.55 * MM, tip, 5)
        wires.rod(Vector((x, y, z + way * 3)) * MM, Vector((x, y, z + way * 8)) * MM, r * 1.35 * MM, colors[color if color != 1 else 3], 6)
        run([(x, y, z + way * 7), (x, y - bulge * 0.4, z + way * 13), (x + shift * 0.6, 0.45 * y - 27, 0.4 * z + 0.6 * duct_z), (x + shift, -45, duct_z - way * 6), (x + shift, -42, duct_z + way * 9)], color, r)

    for k in range(61):
        x = -180 + 6 * k
        wire(x, -46.5, -234, -178, (0, 0, 1, 0, 3, 0, 2)[k % 7], shift=((k * 7) % 5 - 2) * 0.35)
        wire(x, -46.5, -289, -328, (1, 0, 4, 0, 0, 3)[k % 6], shift=((k * 5) % 5 - 2) * 0.35)
    for x, color in zip((-121.1, -103.5, -85.7, -68.1, -50.3), (1, 0, 1, 0, 2)):
        wire(x, -62, 266, 327, color, 1.9)
        wire(x, -62, 187, 142, color, 1.9)
    for k in range(4):
        for dx, color in ((4, 0), (11, 3)):
            wire(-31 + 15.5 * k + dx, -66, 262, 327, color)
            wire(-31 + 15.5 * k + dx, -66, 190, 142, 5 if dx == 4 else 1)
    for k in range(4):
        wire(45.9 + 5.1 * k, -108, 267, 327, (2, 0, 3, 3)[k])
        wire(45.9 + 5.1 * k, -108, 176, 142, (0, 0, 5, 5)[k])
    for x in (40.5, 55, 69.5):
        wire(x, -84, 12, 102, 1, 1.9)
        wire(x, -84, -58, -138, 1, 1.9)
    for k, color in enumerate((1, 1, 1, 1, 1, 2)):
        wire(-140 + 22 * k, -72, -94, -138, color, 2.1)
    for k, color in enumerate((2, 2, 0, 0)):
        wire(121.5 + 6 * k, -118, 40, 102, color, 1.4)
    for k, color in enumerate((1, 0, 3)):
        wire(125 + 7.5 * k, -118, -80, -138, color, 1.4)
    # da remota: cada ponto ligado sai do furo, desce pela frente e entra na calha
    for m, points in enumerate((8, 4, 4, 2, 3)):
        for k in range(points):
            px, py = 312 + m * 177 + (48 if k % 2 == 0 else 117), 509 + (k // 2) * 140
            x, z = rx0 + (rx1 - rx0) * px / 1200, rz1 - (rz1 - rz0) * py / 1104
            out = -86 - (k // 2) * 1.6 - (k % 2) * 1.2
            run([(x, -80.5, z), (x, out, z - 1), (x + 0.6 * (k // 2) - 1, out - 1, z - 9), (x + 0.6 * (k // 2) - 1, out + 4, 168), (x, -52, 146), (x, -44, 134)], (0, 5, 3, 3, 4)[m], 1.05)
    # cabo de rede com o conector
    x, z = rx0 + (rx1 - rx0) * 150 / 1200, rz1 - (rz1 - rz0) * 725 / 1104
    wires.block(x - 5.5, x + 5.5, -98, -80, z - 5, z + 4, M["plastico_claro"], 1)
    run([(x, -98, z), (x, -112, z - 1), (x - 1, -112, z - 22), (x - 2, -96, 172), (x - 2, -56, 150), (x - 2, -44, 130)], 5, 2.7)
    return [part.build() for part in (ducts, strip, extra, wires, *blinking)]
