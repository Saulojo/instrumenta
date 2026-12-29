"""Casa de caldeira em qualidade de render (Etapa 14B): galpão, tubulação e plataforma, em medidas de norma.

blender --background --factory-startup --python tools/models/caldeira/hall.py -- saida.blend

A disposição, em metros, é a mesma da maquete (build.py), de onde vêm as vistas e a colisão.
"""

import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from kit import Part  # noqa: E402
from surfaces import bare, blocks, paint, photo, picture, plain  # noqa: E402

if "--" in sys.argv:
    bpy.ops.wm.read_factory_settings(use_empty=True)
rng = random.Random(14)

# --- Materiais -------------------------------------------------------------------------------------------------
FLOOR = photo("piso", "hangar_concrete_floor", 3.0, gain=2.45, gray=0.55, rough=-0.12)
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

X0, X1, Y0, Y1 = -10.0, 10.0, -7.0, 5.0
EAVE, RIDGE, YR = 7.6, 8.5, -1.0
FRAMES = (-10.0, -5.0, 0.0, 5.0, 10.0)


def slope(y):
    """Altura do eixo do pórtico em y."""
    return RIDGE - (RIDGE - EAVE) * abs(y - YR) / (Y1 - YR)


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


# --- Piso, bases e canaleta ------------------------------------------------------------------------------------
floor = Part("PREDIO_piso")
TX0, TX1, TY0, TY1 = 1.2, 9.2, 3.35, 3.65  # canaleta
# o piso passa por baixo das paredes
FX0, FX1, FY0, FY1 = X0 - 0.2, X1 + 0.21, Y0 - 0.2, Y1 + 0.2
for x0, x1, y0, y1 in ((FX0, FX1, FY0, TY0), (FX0, FX1, TY1, FY1), (FX0, TX0, TY0, TY1), (TX1, FX1, TY0, TY1)):
    floor.flat([(x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0)], [(0, 1, 2, 3)], FLOOR)
floor.box(((TX0 + TX1) / 2, (TY0 + TY1) / 2, -0.33), (TX1 - TX0, TY1 - TY0, 0.06), CURB)
for y in (TY0 - 0.01, TY1 + 0.01):
    floor.box(((TX0 + TX1) / 2, y, -0.17), (TX1 - TX0, 0.02, 0.32), CURB)
    floor.box(((TX0 + TX1) / 2, y, -0.004), (TX1 - TX0 + 0.08, 0.04, 0.01), GALV)
for x in (-6.0, -2.0, 2.0, 6.0):  # juntas serradas
    floor.box((x, (Y0 + Y1) / 2, 0), (0.005, Y1 - Y0, 0.0012), GASKET)
for y in (-3.4, 1.9):
    floor.box((0, y, 0), (X1 - X0, 0.005, 0.0012), GASKET)
floor.build()

grate = Part("PREDIO_grade")
for k in range(int((TX1 - TX0) / 0.034)):
    grate.box((TX0 + 0.02 + 0.034 * k, (TY0 + TY1) / 2, -0.018), (0.004, TY1 - TY0 - 0.01, 0.03), GRATE)
for y in (TY0 + 0.03, (TY0 + TY1) / 2, TY1 - 0.03):
    grate.rod((TX0, y, -0.006), (TX1, y, -0.006), 0.004, GRATE, 6)
grate.build()

stripes = Part("PREDIO_faixas")
for cx, cy, sx, sy in ((-0.2, -3.75, 15.6, 0.1), (-0.2, -5.15, 15.6, 0.1), (-8.0, -4.45, 0.1, 1.3)):
    stripes.box((cx, cy, 0.0006), (sx, sy, 0.0012), STRIPE)

bases = Part("PREDIO_bases")
bases.box((0, 0.6, 0.12), (5.0, 3.9, 0.24), CURB, chamfer=0.02)
bases.box((-8.05, 2.7, 0.14), (1.25, 0.62, 0.28), CURB, chamfer=0.02)
bases.build()

# --- Estrutura -------------------------------------------------------------------------------------------------
steel = Part("PREDIO_estrutura")
for x in FRAMES:
    for y, s in ((Y0 + 0.13, 1), (Y1 - 0.13, -1)):
        steel.beam("HEA240", (x, y, 0.02), (x, y, EAVE), FRAME, up=(0, 1, 0))
        steel.box((x, y, 0.012), (0.42, 0.42, 0.024), FRAME)
        for dx in (-0.16, 0.16):
            for dy in (-0.16, 0.16):
                steel.bolt((x + dx, y + dy, 0.022), (0, 0, 1), 0.024, 0.01, BOLT)
        a, b = Vector((x, y + s * 0.1, slope(y) - 0.05)), Vector((x, YR, RIDGE - 0.05))
        steel.beam("IPE330", a, b, FRAME, up=(0, 0, 1))
        # mísula, chapa de topo e parafusos da ligação
        d = (b - a).normalized()
        q = a + Vector((0, 0, -0.16))
        web = [(x, a.y, q.z), (x, a.y, q.z - 0.42), (x, a.y + s * 1.5, q.z + d.z * 1.5)]
        for off in (-0.005, 0.005):
            steel.flat([(x + off, p[1], p[2]) for p in web], [(0, 1, 2) if (off > 0) == (s < 0) else (2, 1, 0)], FRAME)
        steel.extrude([(-0.08, -0.006), (0.08, -0.006), (0.08, 0.006), (-0.08, 0.006)], web[1], web[2], FRAME, up=(0, 0, 1))
        steel.box((x, a.y - s * 0.008, q.z - 0.02), (0.2, 0.02, 0.95), FRAME)
        for z in (0.33, 0.12, -0.12, -0.34):
            for dx in (-0.06, 0.06):
                steel.bolt((x + dx, a.y - s * 0.008, q.z + z), (0, 1, 0), 0.02, 0.045, BOLT)
        steel.box((x, YR - s * 0.012, RIDGE - 0.07), (0.18, 0.02, 0.46), FRAME)
PURLIN = [(0, -0.1), (0.075, -0.1), (0.075, -0.08), (0.072, -0.08), (0.072, -0.097), (0.003, -0.097), (0.003, 0.097), (0.072, 0.097), (0.072, 0.08), (0.075, 0.08), (0.075, 0.1), (0, 0.1)]
for s in (-1, 1):
    for k in range(6):
        y = YR + s * (0.25 + k * 1.12)
        steel.extrude(PURLIN, (X0, y, slope(y) + 0.22), (X1, y, slope(y) + 0.22), GALV, up=(0, 0, 1))
for y, s in ((Y0 + 0.02, 1), (Y1 - 0.02, -1)):
    for z in (4.35, 6.35, 7.35):
        steel.extrude(PURLIN, (X0, y, z), (X1, y, z), GALV, up=(0, 0, 1))
# contraventos com esticador nos vãos das pontas
for x0, x1 in ((-10, -5), (5, 10)):
    for y in (Y1 - 0.2,):
        for a, b in (((x0, 2.6), (x1, 7.3)), ((x0, 7.3), (x1, 2.6))):
            steel.rod((a[0], y, a[1]), (b[0], y, b[1]), 0.01, GALV, 8)
    for s in (-1, 1):
        ya, yb = YR + s * 5.6, YR + s * 0.4
        for u, v in ((x0, x1), (x1, x0)):
            steel.rod((u, ya, slope(ya) + 0.05), (v, yb, slope(yb) + 0.05), 0.01, GALV, 8)
steel.build()

# --- Fechamento ------------------------------------------------------------------------------------------------
LOW, SILL, HEAD = 1.4, 4.4, 6.2
DY0, DY1, DH = -6.1, -2.7, 4.2  # portão na parede direita
walls = Part("PREDIO_paredes")


def masonry(x0, y0, x1, y1, z0, z1, mat):
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    walls.box((cx, cy, (z0 + z1) / 2), (max(x1 - x0, 0.19), max(y1 - y0, 0.19), z1 - z0), mat)


for y in (Y0 - 0.1, Y1 + 0.1):
    masonry(X0 - 0.2, y, X1 + 0.2, y, 0, LOW, WALL_LOW)
    masonry(X0 - 0.2, y, X1 + 0.2, y, LOW, 2.8, WALL_HIGH)
for z0, z1, mat in ((0, LOW, WALL_LOW), (LOW, 2.8, WALL_HIGH)):
    masonry(X0 - 0.1, Y0, X0 - 0.1, Y1, z0, z1, mat)
    masonry(X1 + 0.1, Y0, X1 + 0.1, DY0, z0, z1, mat)
    masonry(X1 + 0.1, DY1, X1 + 0.1, Y1, z0, z1, mat)
for y in (Y0 - 0.1, Y1 + 0.1):
    walls.box((0, y, 2.84), (X1 - X0 + 0.44, 0.24, 0.08), CURB)
    for z0, z1 in ((2.88, SILL), (HEAD, EAVE + 0.35)):
        sheet(walls, (X0, y, z0), (0, 0, 1), (1, 0, 0), z1 - z0, X1 - X0, SHEET)
for x, holes in ((X0 - 0.1, False), (X1 + 0.1, True)):
    # empena em faixas, para acompanhar a inclinação; ao lado e acima do portão, elas param no batente
    cuts = sorted({Y0 + k for k in range(13)} | ({DY0, DY1} if holes else set()))
    for y0, y1 in zip(cuts, cuts[1:]):
        z0 = DH + 0.1 if holes and y0 >= DY0 - 1e-6 and y1 <= DY1 + 1e-6 else 2.8
        sheet(walls, (x, y0, z0), (0, 0, 1), (0, 1, 0), slope((y0 + y1) / 2) + 0.3 - z0, y1 - y0, SHEET)
walls.build()

win, glass = Part("PREDIO_caixilhos"), Part("PREDIO_vidros")
for y in (Y0 - 0.06, Y1 + 0.06):
    for z in (SILL, HEAD, (SILL + HEAD) / 2):
        win.box((0, y, z), (X1 - X0, 0.09 if z != (SILL + HEAD) / 2 else 0.05, 0.06), FRAME)
    for k in range(17):
        x = X0 + 1.25 * k
        win.box((x, y, (SILL + HEAD) / 2), (0.045, 0.06, HEAD - SILL), FRAME)
    glass.flat([(X0, y, SILL), (X1, y, SILL), (X1, y, HEAD), (X0, y, HEAD)], [(0, 1, 2, 3)], GLASS)
win.build()
glass.build()

roof = Part("PREDIO_cobertura")
for s in (-1, 1):
    top, low = Vector((X0, YR, RIDGE + 0.33)), Vector((X0, YR + s * 6.25, slope(YR + s * 6.25) + 0.33))
    x = X0
    while x < X1:
        clear = round((x - X0) / 1.0) % 5 == 2
        sheet(roof, (x, low.y, low.z), top - low, (1, 0, 0), (top - low).length, 1.0, SKYLIGHT if clear else ROOF)
        x += 1.0
roof.box((0, YR, RIDGE + 0.4), (X1 - X0 + 0.3, 0.5, 0.02), ROOF)
roof.build()

door = Part("PREDIO_portao")
for y in (DY0, DY1):
    door.box((X1 + 0.02, y, DH / 2), (0.16, 0.12, DH), FRAME, chamfer=0.004)
door.box((X1 - 0.12, (DY0 + DY1) / 2, DH + 0.18), (0.42, DY1 - DY0 + 0.3, 0.4), FRAME, chamfer=0.01)
OPEN = 2.6
for k in range(int((DH - OPEN) / 0.09)):
    z = OPEN + 0.045 + 0.09 * k
    door.extrude([(-0.012, -0.045), (0.006, -0.03), (0.012, 0), (0.006, 0.03), (-0.012, 0.045)], (X1 + 0.04, DY0, z), (X1 + 0.04, DY1, z), DOOR, up=(0, 0, 1))
door.box((X1 + 0.04, (DY0 + DY1) / 2, OPEN), (0.05, DY1 - DY0, 0.06), GASKET)
door.build()

yard = Part("EXTERIOR_patio")
yard.flat([(X1 + 0.2, -40, -0.03), (60, -40, -0.03), (60, 40, -0.03), (X1 + 0.2, 40, -0.03)], [(0, 1, 2, 3)], YARD)
yard.box((26, 0, 1.2), (0.2, 60, 2.4), WALL_HIGH)
yard.build()

# --- Instalações -----------------------------------------------------------------------------------------------
LAMPS = [(x, y) for x in (-7.5, -2.5, 2.5, 7.5) for y in (-4.6, 2.9)]
lamps = Part("PREDIO_luminarias")
for x, y in LAMPS:
    z = 6.75
    lamps.lathe((x, y, z), (0, 0, 1), [(0, 0), (0, 0.15), (0, 0.15)], LED, 32)
    lamps.lathe((x, y, z - 0.004), (0, 0, 1), [(0, 0.152), (0, 0.17), (0.02, 0.172), (0.05, 0.165), (0.055, 0.12), (0.055, 0.0)], PRIMER, 32)
    for k in range(20):
        lamps.box((x + 0.1 * math.cos(k * math.pi / 10), y + 0.1 * math.sin(k * math.pi / 10), z + 0.085), (0.1, 0.004, 0.06), PRIMER, yaw=k * 18)
    lamps.rod((x, y, z + 0.05), (x, y, z + 0.2), 0.05, GALV, 20)
    lamps.rod((x, y, z + 0.2), (x, y, slope(y) + 0.1), 0.003, GALV, 6)
    lamps.sweep([(x + 0.03, y, z + 0.18), (x + 0.09, y, z + 0.35), (x + 0.04, y, slope(y) + 0.05)], 0.005, RUBBER, 6)
lamps.build()

tray = Part("PREDIO_eletrocalha")


def ladder(a, b, z, width=0.3):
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


ladder((-9.6, 4.3), (9.0, 4.3), 3.6)
ladder((-9.55, 4.15), (-9.55, -4.6), 3.6)


# Bomba P-101; os cabos dos instrumentos estão no plant.py, junto deles.
tray.conduit([(-7.9, 4.2, 3.6), (-7.9, 4.86, 3.6), (-7.9, 4.86, 0.03), (-7.9, 3.14, 0.03), (-7.9, 3.14, 0.69), (-7.9, 2.82, 0.69)], GALV)
tray.build()

safety = Part("PREDIO_seguranca")


def extinguisher(x, y, out):
    """Extintor de pó de 6 kg pendurado na parede em (x, y), com placa em cima e área demarcada no piso. `out` sai da parede."""
    o, up = Vector(out), Vector((0, 0, 1))
    side = up.cross(o)
    wall = Vector((x, y, 0))
    c = wall + o * 0.115 + up * 0.72  # eixo do cilindro
    # suporte: chapa na parede, gancho no gargalo e cinta no meio
    safety.box(wall + o * 0.004 + up * 1.16, (0.09 if abs(o.y) > 0.5 else 0.008, 0.008 if abs(o.y) > 0.5 else 0.09, 0.2), FRAME, chamfer=0.002)
    for s in (-1, 1):
        safety.rod(wall + o * 0.004 + side * 0.028 * s + up * 1.225, wall + o * 0.125 + side * 0.028 * s + up * 1.225, 0.004, FRAME, 10)
        safety.bolt(wall + o * 0.008 + side * 0.03 * s + up * 1.1, o, 0.007, 0.002, BOLT)
    safety.lathe(c + up * 0.045, up, [(0, 0.0815), (0.001, 0.083), (0.024, 0.083), (0.025, 0.0815)], FRAME, 40)
    safety.rod(wall + up * 0.777, wall + o * 0.04 + up * 0.777, 0.012, FRAME, 12)
    # cilindro com saia, ombro redondo e gargalo
    dome = [(0.415 + 0.075 * math.sin(a), 0.028 + 0.052 * math.cos(a)) for a in (math.pi / 2 * k / 8 for k in range(9))]
    safety.lathe(c, up, [(0, 0), (0, 0.072), (0, 0.072), (0.012, 0.079), (0.02, 0.079), (0.02, 0.079), (0.024, 0.08), (0.415, 0.08)] + dome[1:] + [(0.505, 0.028), (0.505, 0.0)], RED, 40)
    # válvula de latão, manômetro, alças e pino com anel
    v = c + up * 0.505
    safety.lathe(v, up, [(0, 0.021), (0.02, 0.021), (0.02, 0.021), (0.02, 0.015), (0.055, 0.015), (0.055, 0.0)], BRASS, 20)
    safety.lathe(v + up * 0.032, o, [(0, 0.008), (0.018, 0.008), (0.018, 0.008), (0.018, 0.017), (0.018, 0.017), (0.026, 0.017), (0.026, 0.017), (0.0265, 0.0)], GALV, 24)
    safety.disc(v + up * 0.032 + o * 0.0268, up.cross(o), up, 0.0145, AIR_GAUGE)
    for height, tilt in ((0.056, 0.0), (0.082, 0.028)):
        a, b = v + up * height - side * 0.018, v + up * (height + tilt) + side * 0.105
        safety.extrude([(-0.011, -0.004), (0.011, -0.004), (0.013, 0.005), (-0.013, 0.005)], a, b, BLACK, up=up)
    safety.rod(v + up * 0.07 - o * 0.018, v + up * 0.07 + o * 0.022, 0.002, GALV, 8)
    safety.ring(v + up * 0.07 + o * 0.031, side, 0.009, 0.0012, GALV, 20, 6)
    # mangueira presa ao corpo, com o bico para baixo
    a = v + up * 0.035 - side * 0.015
    points = [a, a - side * 0.05 + up * 0.012, c - side * 0.118 + up * 0.44, c - side * 0.112 + up * 0.3, c - side * 0.106 + up * 0.17]
    hose = []
    for k in range(25):
        s = k / 24 * (len(points) - 1)
        n = min(int(s), len(points) - 2)
        p0, p1, p2, p3 = (points[max(0, min(len(points) - 1, n + d))] for d in (-1, 0, 1, 2))
        f = s - n
        hose.append(0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f ** 3))
    safety.sweep(hose, 0.0085, RUBBER, 12)
    safety.lathe(hose[-1] + up * 0.01, -up, [(0, 0.011), (0.02, 0.012), (0.02, 0.012), (0.1, 0.017), (0.1, 0.017), (0.1, 0.012)], BLACK, 20)
    safety.box(c - side * 0.095 + up * 0.2, (0.03, 0.03, 0.014), BLACK)
    # rótulo enrolado na frente do cilindro
    n, half = 14, 1.05
    front = [math.pi * 0 + half * (2 * k / n - 1) for k in range(n + 1)]
    ring = [(o * math.cos(q) + side * math.sin(q)) * 0.0806 for q in front]
    verts = [c + p + up * z for z in (0.09, 0.36) for p in ring]
    safety.add(verts, [(k, k + 1, n + 2 + k, n + 1 + k) for k in range(n)], [[(k / n, 0), ((k + 1) / n, 0), ((k + 1) / n, 1), (k / n, 1)] for k in range(n)], LABEL, True)
    # placa a 1,80 m do piso e quadrado de 1 m no piso, livre, vermelho com borda amarela
    safety.box(wall + o * 0.002 + up * 1.95, (0.3 if abs(o.y) > 0.5 else 0.004, 0.004 if abs(o.y) > 0.5 else 0.3, 0.3), WHITE)
    safety.picture(wall + o * 0.0045 + up * 1.95, side, up, 0.3, 0.3, SIGN)
    m = wall + o * 0.52
    stripes.box((m.x, m.y, 0.0005), (1.0, 1.0, 0.001), STRIPE)
    stripes.box((m.x, m.y, 0.0011), (0.7, 0.7, 0.0012), FLOOR_RED)


extinguisher(-4.0, 5.004, (0, -1, 0))
extinguisher(9.996, -1.7, (-1, 0, 0))
safety.build()
stripes.build()

# --- Plataforma ------------------------------------------------------------------------------------------------
PZ = 3.7
plat, rails = Part("PLATAFORMA_piso"), Part("PLATAFORMA_guarda_corpo")


def deck(x0, x1, y0, y1):
    plat.box(((x0 + x1) / 2, (y0 + y1) / 2, PZ - 0.003), (x1 - x0, y1 - y0, 0.006), CHECKER)
    for a, b in (((x0, y0), (x1, y0)), ((x1, y0), (x1, y1)), ((x1, y1), (x0, y1)), ((x0, y1), (x0, y0))):
        plat.beam("UPN160", (*a, PZ - 0.087), (*b, PZ - 0.087), FRAME, up=(0, 0, 1))
    n = int((x1 - x0) / 0.9)
    for k in range(1, n + 1):
        x = x0 + (x1 - x0) * k / (n + 1)
        plat.box((x, (y0 + y1) / 2, PZ - 0.04), (0.008, y1 - y0 - 0.02, 0.07), FRAME)


def leg(x, y):
    plat.beam("HEA140", (x, y, 0.015), (x, y, PZ - 0.17), FRAME, up=(0, 1, 0))
    plat.box((x, y, 0.008), (0.26, 0.26, 0.016), FRAME)
    plat.box((x, y, PZ - 0.172), (0.18, 0.18, 0.012), FRAME)
    for dx in (-0.1, 0.1):
        for dy in (-0.1, 0.1):
            plat.bolt((x + dx, y + dy, 0.016), (0, 0, 1), 0.016, 0.004, BOLT)


def rail(a, b, z=(PZ, PZ), toe=True):
    """Guarda-corpo tubular: 1,10 m, travessão a 0,70 m e rodapé de 20 cm (NR-12)."""
    A, B = Vector((*a, z[0])), Vector((*b, z[1]))
    d, up = (B - A).normalized(), Vector((0, 0, 1))
    for h in (0.7, 1.1):
        rails.rod(A + up * h, B + up * h, 0.0212 if h > 1 else 0.0167, RAIL, 14)
    n = max(1, math.ceil((B - A).length / 1.3))
    for k in range(n + 1):
        p = A + (B - A) * k / n
        rails.rod(p, p + up * 1.1, 0.0212, RAIL, 14)
        rails.lathe(p + up * 1.1, up, [(-0.0212, 0.0212), (0, 0.0212), (0.015, 0.015), (0.0212, 0)], RAIL, 14)
        rails.box(p + up * 0.005, (0.1, 0.1, 0.01), RAIL)
    if toe:
        rails.extrude([(-0.003, 0), (0.003, 0), (0.003, 0.2), (-0.003, 0.2)], A, B, RAIL, up=up)


deck(-2.8, 3.9, -2.9, -1.72)
deck(2.72, 3.9, -1.72, 1.5)
for x, y in ((-2.7, -2.8), (0.55, -2.8), (3.8, -2.8), (-2.7, -1.82), (3.8, 1.4), (2.82, 1.4)):
    leg(x, y)
for a, b in (((-2.76, -2.86), (3.86, -2.86)), ((-2.76, -2.86), (-2.76, -1.76)), ((3.86, -1.76), (3.86, 1.46)), ((2.76, 1.46), (3.86, 1.46)), ((-2.76, -1.76), (2.76, -1.76)), ((2.76, -1.76), (2.76, -0.75))):
    rail(a, b)
STEPS, RUN = 18, 4.4
for y in (-2.86, -1.86):
    plat.beam("UPN160", (3.9, y, PZ - 0.08), (3.9 + RUN, y, 0.02), FRAME, up=(0, 0, 1))
    rail((3.95, y), (3.9 + RUN - 0.05, y), (PZ, 0.05), toe=False)
for k in range(1, STEPS):
    x, z = 3.9 + RUN * k / STEPS, PZ * (1 - k / STEPS)
    for j in range(8):
        plat.box((x + 0.02 + 0.034 * j, -2.36, z - 0.015), (0.004, 0.93, 0.03), GRATE)
    plat.box((x + 0.275, -2.36, z - 0.015), (0.012, 0.93, 0.034), RAIL)
    for y in (-2.3, -2.6, -2.1):
        plat.rod((x + 0.02, y, z - 0.004), (x + 0.27, y, z - 0.004), 0.003, GRATE, 6)
plat.build()
rails.build()

# --- Tubulação -------------------------------------------------------------------------------------------------
WY, WZ, SZ, GY, GZ = 2.7, 1.45, 1.3, -1.6, 1.2


def support(x, y, z, dn, clad=0.0):
    """Coluna com chapa de base, berço e grampo U."""
    r = {50: 0.0302, 80: 0.0445, 200: 0.1096}[dn] + clad
    h = z - r - 0.05
    if dn >= 150:
        pipes.beam("HEA140", (x, y, 0.012), (x, y, h), FRAME, up=(0, 1, 0))
        plate = 0.13
    else:  # tubo quadrado de 60 mm
        pipes.box((x, y, h / 2), (0.06, 0.06, h - 0.012), FRAME, chamfer=0.006)
        for yaw in (0, 90):
            pipes.box((x, y, 0.05), (0.15, 0.006, 0.08), FRAME, yaw=yaw)
        plate = 0.09
    pipes.box((x, y, 0.006), (2 * plate, 2 * plate, 0.012), FRAME)
    pipes.box((x, y, h + 0.004), (0.1, max(0.13, 2.4 * r), 0.008), FRAME)
    pipes.box((x, y, h + 0.029), (0.09, 0.05, 0.042), FRAME)
    for dx in (-plate + 0.025, plate - 0.025):
        for dy in (-plate + 0.025, plate - 0.025):
            pipes.bolt((x + dx, y + dy, 0.012), (0, 0, 1), 0.012, 0.004, BOLT)
    arc = [(x, y - math.cos(a) * (r + 0.005), z + math.sin(a) * (r + 0.005)) for a in (math.pi * k / 12 for k in range(13))]
    pipes.sweep([(x, y - r - 0.005, h)] + arc + [(x, y + r + 0.005, h)], 0.005, BOLT, 8)


# Válvulas: tag, posição do centro, escala do CAD e meia distância entre as faces. Quem as põe no lugar é o plant.py.
GATE, GLOBE = (0.1145, 0.022), (0.279, 0.045)  # meia distância e espessura do flange, no tamanho do CAD
VALVES = {
    "HV-101": ((-7.2, WY, WZ), 0.664, GATE), "HV-104": ((-7.6, GY, GZ), 0.83, GATE), "HV-102": ((5.9, 0, SZ), 1.5, GATE), "HV-103": ((2.85, 0, 0.88), 0.664, GATE),
    "FV-102": ((-5.8, GY, GZ), 0.54, GLOBE), "FV-103": ((8.4, 0, SZ), 0.965, GLOBE),
}


def ends(tag):
    (x, _, _), scale, (half, _) = VALVES[tag]
    return x - half * scale, x + half * scale


def valve_flanges(tag, dn, mat):
    (x, y, z), scale, (half, thick) = VALVES[tag]
    for s in (-1, 1):
        pipes.flange((x + s * half * scale, y, z), (-s, 0, 0), dn, mat, BOLT, GASKET, single=True, mate=thick * scale, bolts=8)


pipes = Part("L-101_tubo")  # água de alimentação, DN 50
pipes.pipe([(-9.95, WY, 0.504), (-8.535, WY, 0.504)], 80, WATER, WELD)
pipes.flange((-8.524, WY, 0.504), (1, 0, 0), 80, WATER, BOLT, GASKET, single=True)
pipes.flange((-9.2, WY, 0.504), (1, 0, 0), 80, WATER, BOLT, GASKET)
a, b = ends("HV-101")
pipes.pipe([(-8.3, WY, 0.87), (-8.3, WY, WZ), (a - 0.002, WY, WZ)], 50, WATER, WELD)
pipes.pipe([(b + 0.002, WY, WZ), (-6.028, WY, WZ)], 50, WATER, WELD)
pipes.pipe([(-5.962, WY, WZ), (-3.2, WY, WZ), (-3.2, WY, 5.75), (-1.2, WY, 5.75), (-1.2, 0, 5.75), (-1.2, 0, 4.72)], 50, WATER, WELD)
for c, axis in (((-8.3, WY, 1.12), (0, 0, 1)), ((-4.8, WY, WZ), (1, 0, 0)), ((-3.2, WY, 3.0), (0, 0, 1)), ((-1.2, 0, 5.32), (0, 0, 1))):
    pipes.flange(c, axis, 50, WATER, BOLT, GASKET)
for x, s in ((-6.026, 1), (-5.964, -1)):  # a borboleta fica apertada entre os dois flanges
    pipes.flange((x, WY, WZ), (s, 0, 0), 50, WATER, BOLT, GASKET, single=True, mate=0.031)
valve_flanges("HV-101", 50, WATER)
for x in (-6.6, -5.35, -3.75):
    support(x, WY, WZ, 50)
pipes.build()

pipes = Part("L-102_tubo")  # vapor, DN 200, isolado com 75 mm e capa de alumínio
pipes.pipe([(0.6, 0, 5.2), (0.6, 0, 6.3), (4.7, 0, 6.3), (4.7, 0, SZ), (ends("HV-102")[0] - 0.11, 0, SZ)], 200, PRIMER, BOLT, 0.075, ALU)
for x0, x1 in ((ends("HV-102")[1] + 0.11, 7.05), (7.35, ends("FV-103")[0] - 0.11), (ends("FV-103")[1] + 0.11, 9.98)):
    pipes.pipe([(x0, 0, SZ), (x1, 0, SZ)], 200, PRIMER, BOLT, 0.075, ALU)
for x0, x1 in ((ends("HV-102")[0] - 0.12, ends("HV-102")[0]), (ends("HV-102")[1], ends("HV-102")[1] + 0.12), (7.0, 7.4), (ends("FV-103")[0] - 0.12, ends("FV-103")[0]), (ends("FV-103")[1], ends("FV-103")[1] + 0.12)):
    pipes.rod((x0, 0, SZ), (x1, 0, SZ), 0.1096, PRIMER, 32)
pipes.rod((0.6, 0, 4.7), (0.6, 0, 5.2), 0.1096, PRIMER, 32)
for c, axis in (((0.6, 0, 5.02), (0, 0, 1)), ((7.2, 0, SZ), (1, 0, 0))):
    pipes.flange(c, axis, 200, PRIMER, BOLT, GASKET)
valve_flanges("HV-102", 200, PRIMER)
valve_flanges("FV-103", 200, PRIMER)
for x in (5.2, 9.3):
    support(x, 0, SZ, 200, 0.079)
pipes.build()

TRAIN, BURNER = -4.45, (-2.28, 0.65, 1.6)  # centro da rampa e flange do queimador
pipes = Part("L-103_tubo")  # gás, DN 80
pipes.pipe([(-9.95, GY, GZ), (ends("HV-104")[0] - 0.002, GY, GZ)], 80, GAS, WELD)
pipes.pipe([(ends("HV-104")[1] + 0.002, GY, GZ), (ends("FV-102")[0] - 0.002, GY, GZ)], 80, GAS, WELD)
pipes.pipe([(ends("FV-102")[1] + 0.002, GY, GZ), (TRAIN - 0.74, GY, GZ)], 80, GAS, WELD)
pipes.pipe([(TRAIN + 0.80, GY, GZ), (-2.45, GY, GZ), (-2.45, GY, 1.6), (-2.45, 0.44, 1.6)], 80, GAS, WELD)
valve_flanges("HV-104", 80, GAS)
valve_flanges("FV-102", 80, GAS)
for c, axis in (((-3.3, GY, GZ), (1, 0, 0)), ((-2.45, -0.55, 1.6), (0, 1, 0))):
    pipes.flange(c, axis, 80, GAS, BOLT, GASKET)
pipes.flange((-2.45, 0.45, 1.6), (0, 1, 0), 80, GAS, BOLT, GASKET, single=True, mate=0.02)
for x in (-8.7, -6.75, -2.95):
    support(x, GY, GZ, 80)
pipes.build()

pipes = Part("L-104_tubo")  # purga de fundo, DN 50, até a canaleta
a, b = ends("HV-103")
pipes.pipe([(1.95, 0, 0.88), (a - 0.002, 0, 0.88)], 50, PRIMER, WELD)
pipes.pipe([(b + 0.002, 0, 0.88), (3.45, 0, 0.88), (3.45, 0, 0.16), (3.45, 3.5, 0.16), (3.45, 3.5, -0.2)], 50, PRIMER, WELD)
valve_flanges("HV-103", 50, PRIMER)
pipes.build()

# Tomadas de impulso das placas de orifício: tubo de 1/2" em inox, com válvula de raiz, até o transmissor.
impulse = Part("FT-101_impulso")
for x, y, z, r, ty, tz in ((-4.8, WY, WZ, 0.03, 2.46, 1.2), (7.2, 0.0, SZ, 0.11, -0.38, 1.15)):
    front = -1
    for s in (-1, 1):
        a = Vector((x + s * 0.034, y + front * r, z))
        b = a + Vector((s * 0.05, front * 0.1, 0))
        end = Vector((x + s * 0.027, ty + 0.03, tz - 0.01))
        impulse.lathe(a, b - a, [(0, 0.014), (0.03, 0.014), (0.03, 0.02), (0.06, 0.02), (0.06, 0.012), (0.07, 0.012)], GALV, 6)
        impulse.rod(a.lerp(b, 0.4), a.lerp(b, 0.4) + Vector((0, 0, 0.06)), 0.005, BOLT, 8)
        impulse.rod(a.lerp(b, 0.4) + Vector((-0.025, 0, 0.06)), a.lerp(b, 0.4) + Vector((0.025, 0, 0.06)), 0.005, BOLT, 8)
        drop = Vector((b.x, b.y, tz - 0.12))
        path = [a.lerp(b, 0.5), b] + [b.lerp(drop, k / 6) for k in range(1, 6)]
        path += [drop * (1 - t) ** 2 + Vector((end.x, drop.y, tz - 0.16)) * 2 * t * (1 - t) + end * t * t for t in (k / 8 for k in range(9))]
        impulse.sweep(path, 0.00635, GALV, 10)
impulse.build()

if "--" in sys.argv:
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(sys.argv[sys.argv.index("--") + 1]).resolve()), compress=True)
    count = sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for p in o.data.polygons)
    print("TRIANGULOS", count)
    for o in sorted((o for o in bpy.data.objects if o.type == "MESH"), key=lambda o: -len(o.data.polygons)):
        print("  ", o.name, len(o.data.polygons))
