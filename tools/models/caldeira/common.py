"""Materiais e peças que os dois galpões e a tubulação usam. Ao ser importado por um roteiro, começa um arquivo vazio."""

import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from caldeira.sizes import *  # noqa: E402, F403
from kit import Part  # noqa: E402
from surfaces import bare, blocks, paint, panels, photo, picture, plain  # noqa: E402

if "--" in sys.argv:
    bpy.ops.wm.read_factory_settings(use_empty=True)
rng = random.Random(14)

# --- Materiais -------------------------------------------------------------------------------------------------
FLOOR = bare("piso", "#8E918E", 0.0, 0.4, 3.0, contrast=0.5, strength=0.3)  # concreto polido
CURB = photo("concreto", "painted_plaster_wall", 1.6, gain=0.82, gray=0.7)
YARD = photo("patio", "asphalt_02", 3.0)
WALL_LOW = blocks("blocos_cinza", "#7F8A8C")
WALL_HIGH = blocks("blocos_claros", "#C9CAC2")
SHEET = paint("telha_branca", "#C5C8C4", 2.0, "container_side", 0.3, contrast=1.6, strength=0.35)
ROOF = bare("telha_zincada", "#A7ABAC", 0.9, 0.42, 1.5, contrast=0.5)
FRAME = paint("estrutura_cinza", "#66737B", 1.8, wear=0.65, contrast=1.1)
RAIL = paint("amarelo_seguranca", "#D9A514", 1.5, wear=0.55, contrast=0.8)
STRIPE = paint("faixa_amarela", "#C99A1C", 1.6, "hangar_concrete_floor", 0.0, contrast=0.9, rough=0.1)
DOOR = paint("portao", "#4C6A78", 2.0, "container_side", 0.4, contrast=1.5, strength=0.3)
WATER = paint("tubo_agua_verde", "#1F6B3E", 0.8, wear=0.7, contrast=0.9)
GAS = paint("tubo_gas_amarelo", "#D6A818", 0.8, wear=0.8, contrast=0.9)
PRIMER = paint("aco_escuro", "#3A4044", 0.8, wear=0.9, contrast=1.2)
FLOOR_RED = paint("faixa_vermelha", "#8E1F18", 1.6, "hangar_concrete_floor", 0.0, contrast=0.9, rough=0.1)
IMAGES = Path(__file__).resolve().parents[1] / "sources" / "work"
SIGN = picture("placa_extintor", IMAGES / "placa_extintor.png", 0.45)
LABEL = picture("rotulo_extintor", IMAGES / "rotulo_extintor.png", 0.4)
AIR_GAUGE = picture("mostrador_ar", IMAGES / "mostrador_ar.png", 0.4)
BRASS = bare("latao_registro", "#7E6A45", 0.9, 0.5, 0.35, contrast=0.35, strength=0.08)
RED = paint("vermelho", "#A21D17", 0.6, wear=0.3, contrast=0.7)
GALV = bare("zincado", "#A2A7A8", 0.95, 0.42, 0.6, contrast=0.3)
ALU = bare("aluminio_capa", "#BFC2C3", 0.97, 0.34, 1.6, contrast=0.22, strength=0.05)
BOLT = bare("parafuso", "#959897", 0.95, 0.38, 0.25, contrast=0.25)
WELD = bare("solda", "#6A6663", 0.8, 0.5, 0.05, contrast=0.8, strength=0.5)
GRATE = bare("grade", "#7D8283", 0.9, 0.48, 0.3, contrast=0.7)
CHECKER = photo("chapa_xadrez", "metal_plate", 1.0, gain=1.5, gray=0.85, tint="#C8CDD0")
GASKET = plain("junta", "#1B1B1B", 0.8)
RUBBER = plain("cabo", "#17181A", 0.6)
GLASS = plain("vidro", "#DDE6E6", 0.08, alpha=0.18)
SKYLIGHT = plain("telha_translucida", "#E4E8DF", 0.5, emission=1.6)
LED = plain("led", "#FFF6E8", 0.5, emission=14.0)
WHITE = plain("placa", "#E9E9E4", 0.5)
BLACK = plain("preto", "#101112", 0.5)

def renew(name):
    """Tira o material de mesmo nome, para o do galpão moderno ficar com ele."""
    bpy.data.materials.remove(bpy.data.materials[name])


def sheet(part, origin, along, across, length, width, mat, pitch=0.25, depth=0.038):
    """Telha trapezoidal: ondas ao longo de `along`, repetidas em `across`."""
    a, b = Vector(along).normalized(), Vector(across).normalized()
    n, o, t = a.cross(b).normalized(), Vector(origin), mat["tile"]
    line, x = [], 0.0
    while x < width - 1e-6:
        line += [(x + dx, dz) for dx, dz in ((0, 0), (pitch * 0.42, 0), (pitch * 0.52, depth), (pitch * 0.9, depth)) if x + dx < width]
        x += pitch
    line.append((width, 0))
    verts = [o + a * s + b * x + n * z for s in (0, length) for x, z in line]
    k, faces, uvs, run = len(line), [], [], 0.0
    for i in range(k - 1):
        step = math.dist(line[i], line[i + 1])
        faces.append((i, i + 1, k + i + 1, k + i))
        uvs.append([(run / t, 0), ((run + step) / t, 0), ((run + step) / t, length / t), (run / t, length / t)])
        run += step
    part.add(verts, faces, uvs, mat)


def ladder(tray, a, b, z, width=0.3):
    """Leito de cabos em escada, com os cabos dentro."""
    a, b = Vector((*a, z)), Vector((*b, z))
    d = (b - a).normalized()
    side = Vector((-d.y, d.x, 0))
    for s in (-1, 1):
        tray.extrude([(0, 0), (0.02, 0), (0.02, 0.003), (0.003, 0.003), (0.003, 0.097), (0.02, 0.097), (0.02, 0.1), (0, 0.1)], a + side * s * width / 2, b + side * s * width / 2, GALV, up=(0, 0, 1))
    length = (b - a).length
    for k in range(int(length / 0.25)):
        p = a + d * (0.12 + 0.25 * k) + Vector((0, 0, 0.012))
        tray.extrude([(-0.015, 0), (0.015, 0), (0.015, 0.015), (-0.015, 0.015)], p - side * width / 2, p + side * width / 2, GALV, up=(0, 0, 1))
    for k in range(9):
        off, r = -width / 2 + 0.035 + k * 0.029, rng.choice((0.007, 0.009, 0.012))
        pts = [a + d * length * i / 12 + side * (off + rng.uniform(-0.006, 0.006)) + Vector((0, 0, 0.028 + r + rng.uniform(0, 0.006))) for i in range(13)]
        tray.sweep(pts, r, RUBBER, 8)
    for k in range(int(length / 2.0) + 1):
        p = a + d * min(0.4 + 2.0 * k, length - 0.1)
        for s in (-1, 1):
            q = p + side * s * (width / 2 + 0.03)
            tray.rod(q, (q.x, q.y, slope(q.y) + 0.1), 0.005, GALV, 6)
        tray.extrude([(-0.02, -0.02), (0.02, -0.02), (0.02, 0.02), (-0.02, 0.02)], p - side * (width / 2 + 0.06) - Vector((0, 0, 0.022)), p + side * (width / 2 + 0.06) - Vector((0, 0, 0.022)), GALV, up=(0, 0, 1))


if MODERN:  # prédio novo: as mesmas peças, com pintura limpa e outras cores
    for old in (FLOOR, CURB, FRAME, RAIL, STRIPE, FLOOR_RED, ROOF, WATER, GAS, PRIMER, CHECKER):
        renew(old.name)
    FLOOR = bare("piso", "#A9B0B3", 0.0, 0.13, 3.0, contrast=0.16, strength=0.015)
    CURB = photo("concreto", "painted_plaster_wall", 1.6, gain=1.0, gray=0.8)
    FRAME = paint("estrutura_cinza", "#3E484F", 1.8, wear=0.08, contrast=0.4, strength=0.5)
    RAIL = paint("amarelo_seguranca", "#EDB40E", 1.5, wear=0.05, contrast=0.35, strength=0.4)
    STRIPE = bare("faixa_amarela", "#E8B416", 0.0, 0.24, 1.6, contrast=0.12, strength=0.01)
    FLOOR_RED = bare("faixa_vermelha", "#A81D16", 0.0, 0.24, 1.6, contrast=0.12, strength=0.01)
    ROOF = paint("telha_zincada", "#59636A", 2.0, wear=0.0, contrast=0.3, strength=0.3)
    WATER = paint("tubo_agua_verde", "#1C7A45", 0.8, wear=0.1, contrast=0.4, strength=0.5)
    GAS = paint("tubo_gas_amarelo", "#EDB612", 0.8, wear=0.1, contrast=0.4, strength=0.5)
    PRIMER = paint("aco_escuro", "#33393D", 0.8, wear=0.1, contrast=0.5, strength=0.5)
    CHECKER = bare("chapa_xadrez", "#9BA3A7", 0.85, 0.45, 1.0, source="metal_plate", contrast=0.3, strength=0.9)

SIGNS = {name: picture(f"placa_{name}", IMAGES / f"moderno_{name}.png", 0.4, emission=1.6 if name == "saida" else 0.0) for name in ("caldeira", "sala", "saida", "epi")}


def base(bases, cx, cy, sx, sy, h, mat):
    """Base de concreto com cantoneiras amarelas nas quinas."""
    bases.box((cx, cy, h / 2), (sx, sy, h), mat)
    t, w = 0.006, 0.07
    x0, x1, y0, y1 = cx - sx / 2, cx + sx / 2, cy - sy / 2, cy + sy / 2
    for y, s in ((y0, 1), (y1, -1)):
        bases.box((cx, y + s * (w / 2 - t), h + t / 2), (sx + 2 * t, w, t), RAIL)
        bases.box((cx, y - s * t / 2, h - w / 2), (sx + 2 * t, t, w), RAIL)
    for x, s in ((x0, 1), (x1, -1)):
        bases.box((x + s * (w / 2 - t), cy, h + t / 2 + 0.0004), (w, sy + 2 * t, t), RAIL)
        bases.box((x - s * t / 2, cy, h - w / 2), (t, sy + 2 * t, w), RAIL)
        for y, r in ((y0, 1), (y1, -1)):
            bases.box((x - s * t / 2, y + r * (w / 2 - t), h / 2), (t + 0.0006, w, h), RAIL)
            bases.box((x + s * (w / 2 - t), y - r * t / 2, h / 2), (w, t + 0.0006, h), RAIL)


def guard(steel, x, y, s):
    """Protetor de coluna, em faixas amarelas e pretas, do lado de dentro (`s`)."""
    for k in range(6):
        steel.box((x, y + s * 0.125, 0.13 + 0.2 * k), (0.27, 0.016, 0.2), BLACK if k % 2 else RAIL)


def plate(signs, center, side, w, h, name):
    """Placa de parede em `center`, lida da esquerda para a direita no sentido de `side`."""
    c, u, up = Vector(center), Vector(side), Vector((0, 0, 1))
    n = u.cross(up)
    signs.box(c - n * 0.004, (w if abs(u.x) > 0.5 else 0.008, 0.008 if abs(u.x) > 0.5 else w, h), WHITE)
    signs.picture(c + n * 0.0006, u, up, w, h, SIGNS[name])
