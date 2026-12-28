"""Maquete da casa de caldeira (Etapa 14A), feita por script: disposição, medidas principais e colisão.

    blender --background --factory-startup --python tools/models/caldeira/build.py -- saida.blend

Medidas do cenário (scenarios/caldeira/README.md): tubulão de 1,2 m por 4 m. Os equipamentos fiéis entram na
Etapa 14B, sobre esta disposição. Convenção de nomes em tools/models/README.md.
"""

import math
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from geometry import Part, marker, material  # noqa: E402

bpy.ops.wm.read_factory_settings(use_empty=True)

# --- Materiais -------------------------------------------------------------------------------------------------


def noise(size, seed, octaves):
    """Ruído repetível sem emenda, de 0 a 1 (soma de senos com direções inteiras)."""
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:size, 0:size] / size * 2 * np.pi
    total = np.zeros((size, size))
    for octave in range(octaves):
        for _ in range(10):
            kx, ky = rng.integers(-(2**octave) * 2, 2**octave * 2 + 1, 2)
            total += np.sin(kx * x + ky * y + rng.uniform(0, 2 * np.pi)) / 1.6**octave
    return (total - total.min()) / (total.max() - total.min())


def image(name, rgb, data=False):
    size = rgb.shape[0]
    img = bpy.data.images.new(name, size, size, is_data=data)
    img.pixels.foreach_set(np.dstack([rgb, np.ones((size, size))]).astype(np.float32).ravel())
    img.pack()
    return img


def concrete():
    """Piso de concreto liso, com manchas e juntas de dilatação a cada 2 m."""
    size = 1024
    stains, grain = noise(size, 14, 4), np.random.default_rng(7).random((size, size))
    tone = 0.52 + 0.03 * stains + 0.05 * grain
    joint = np.ones((size, size))
    joint[:3, :] = joint[:, :3] = 0.55
    color = np.dstack([tone * joint, tone * joint * 0.99, tone * joint * 0.96])
    rough = 0.62 + 0.12 * stains
    mat = material("piso", "#808080", 0.0, 0.7)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    base = nodes.new("ShaderNodeTexImage")
    base.image = image("piso_cor", color)
    links.new(base.outputs["Color"], bsdf.inputs["Base Color"])
    # glTF: rugosidade no canal G e metal no canal B da mesma imagem.
    orm = nodes.new("ShaderNodeTexImage")
    orm.image = image("piso_rugosidade", np.dstack([np.ones_like(rough), rough, np.zeros_like(rough)]), data=True)
    split = nodes.new("ShaderNodeSeparateColor")
    links.new(orm.outputs["Color"], split.inputs["Color"])
    links.new(split.outputs["Green"], bsdf.inputs["Roughness"])
    links.new(split.outputs["Blue"], bsdf.inputs["Metallic"])
    return mat


FLOOR = concrete()
WALL = material("parede", "#C9CCC8", 0.0, 0.85)
PLINTH = material("barrado", "#6F7B80", 0.0, 0.7)
STRUCTURE = material("estrutura", "#59636B", 0.35, 0.55)
ROOF = material("telha", "#A9AFB1", 0.6, 0.5)
GLASS = material("vidro", "#CFE0E6", 0.0, 0.1, alpha=0.35)
LAMP = material("luminaria", "#FFFFFF", 0.0, 0.5, emission="#FFF4E0")
CASING = material("chaparia", "#AEB6BA", 0.7, 0.42)
DARK = material("ferro_fundido", "#33393D", 0.5, 0.55)
STEEL = material("aco", "#8E979C", 0.9, 0.35)
BOLT = material("parafuso", "#6A7074", 0.95, 0.4)
INSULATION = material("isolamento", "#C6CBCD", 0.85, 0.38)
SAFETY = material("amarelo_seguranca", "#E0B21C", 0.0, 0.5)
MOTOR = material("motor", "#2F5E86", 0.25, 0.45)
INSTRUMENT = material("instrumento", "#2B4F77", 0.2, 0.4)
RED = material("volante", "#A3281F", 0.1, 0.45)
PANEL = material("painel", "#C4C8C6", 0.2, 0.5)
SCREEN = material("tela", "#10161A", 0.0, 0.2)
# Tubulação por fluido (a conferir com a NBR 6493 na Etapa 14B): água verde, gás amarelo; vapor isolado.
WATER = material("tubo_agua", "#2E7D4F", 0.2, 0.45)
GAS = material("tubo_gas", "#E0B21C", 0.2, 0.45)
COLLIDER = material("colisao", "#FF00FF")

# --- Prédio ----------------------------------------------------------------------------------------------------

X0, X1, Y0, Y1, H = -10.0, 10.0, -7.0, 5.0, 8.0
colliders = []


def collide(name, center, size, yaw=0.0):
    Part(f"COL_{name}").box(center, size, COLLIDER, yaw).build()


Part("PREDIO_piso").box(((X0 + X1) / 2, (Y0 + Y1) / 2, -0.1), (X1 - X0, Y1 - Y0, 0.2), FLOOR).build(uv_scale=2.0)
collide("piso", (0, -1, -0.5), (X1 - X0 + 2, Y1 - Y0 + 2, 1.0))

walls = Part("PREDIO_paredes")
for name, center, size in (
    ("fundo", (0, Y1 + 0.1, H / 2), (X1 - X0 + 0.4, 0.2, H)),
    ("frente", (0, Y0 - 0.1, H / 2), (X1 - X0 + 0.4, 0.2, H)),
    ("esquerda", (X0 - 0.1, -1, H / 2), (0.2, Y1 - Y0, H)),
    ("direita", (X1 + 0.1, -1, H / 2), (0.2, Y1 - Y0, H)),
):
    walls.box(center, size, WALL)
    # Paredes de colisão mais grossas: nem correndo se passa de um lado ao outro num quadro lento.
    thick = [s + 1.0 if s < 1 else s for s in size]
    offset = [math.copysign(0.5, c) if s < 1 else 0 for c, s in zip(center, size)]
    collide(f"parede_{name}", [c + o for c, o in zip(center, offset)], thick)
walls.build()

plinth = Part("PREDIO_barrado")
plinth.box((0, Y1 - 0.01, 0.6), (X1 - X0, 0.02, 1.2), PLINTH).box((0, Y0 + 0.01, 0.6), (X1 - X0, 0.02, 1.2), PLINTH)
plinth.box((X0 + 0.01, -1, 0.6), (0.02, Y1 - Y0, 1.2), PLINTH).box((X1 - 0.01, -1, 0.6), (0.02, Y1 - Y0, 1.2), PLINTH)
plinth.build()

frame_part, windows = Part("PREDIO_estrutura"), Part("PREDIO_janelas")
for x in (-9.8, -5, 0, 5, 9.8):
    for y in (Y0 + 0.12, Y1 - 0.12):
        frame_part.box((x, y, H / 2), (0.2, 0.2, H), STRUCTURE)
    frame_part.box((x, -1, H - 0.15), (0.16, Y1 - Y0, 0.3), STRUCTURE)
    frame_part.box((x, -1, H - 0.9), (0.1, Y1 - Y0, 0.1), STRUCTURE)
    for k in range(12):
        y = Y0 + 0.5 + k
        frame_part.cylinder((x, y, H - 0.9), (x, y + (0.5 if k % 2 else -0.5), H - 0.3), 0.03, STRUCTURE, 6)
for y in (-5, -3, -1, 1, 3):
    frame_part.box((0, y, H + 0.03), (X1 - X0, 0.08, 0.08), STRUCTURE)
for x in (-7.5, -2.5, 2.5, 7.5):
    for y in (Y0 + 0.02, Y1 - 0.02):
        windows.box((x, y, 6.0), (3.6, 0.05, 1.5), GLASS)
        for dx in (-1.8, -0.6, 0.6, 1.8):
            frame_part.box((x + dx, y, 6.0), (0.05, 0.08, 1.5), STRUCTURE)
        for z in (5.25, 6.75):
            frame_part.box((x, y, z), (3.65, 0.08, 0.05), STRUCTURE)
frame_part.build()
windows.build()
Part("PREDIO_cobertura").box((0, -1, H + 0.12), (X1 - X0 + 0.4, Y1 - Y0 + 0.4, 0.1), ROOF).build()

lamps = Part("PREDIO_luminarias")
for x in (-7.5, -2.5, 2.5, 7.5):
    for y in (-5, 3.2):
        lamps.lathe((x, y, 6.75), (0, 0, 1), [(0, 0.24), (0.16, 0.12), (0.3, 0.07)], STRUCTURE, 20)
        lamps.cylinder((x, y, 6.735), (x, y, 6.75), 0.22, LAMP, 20)
        lamps.cylinder((x, y, 7.05), (x, y, 7.7), 0.012, STRUCTURE, 6)
lamps.build()

# --- Caldeira (Q-101) e tubulão (TB-101) -----------------------------------------------------------------------

boiler = Part("Q-101_fornalha")
boiler.box((0, 0, 2.0), (5.0, 3.2, 3.4), CASING)
boiler.box((0, 0, 0.18), (5.2, 3.4, 0.24), STRUCTURE)
for x in (-2.5, -1.25, 0, 1.25, 2.5):
    for y in (-1.62, 1.62):
        boiler.box((x, y, 2.0), (0.1, 0.06, 3.4), STRUCTURE)
for z in (1.0, 2.6):
    for y in (-1.62, 1.62):
        boiler.box((0, y, z), (5.0, 0.05, 0.08), STRUCTURE)
boiler.box((-0.7, -1.66, 1.5), (0.6, 0.06, 0.9), DARK)  # porta de visita
boiler.build()
# Mais alta que a fornalha: ninguém anda sobre o teto dela.
collide("fornalha", (0, 0, 2.5), (5.2, 3.4, 5.0))

chimney = Part("Q-101_chamine")
chimney.cylinder((1.6, 0.95, 3.7), (1.6, 0.95, 8.0), 0.3, INSULATION, 28).ring((1.6, 0.95, 5.0), (0, 0, 1), 0.31, 0.02, STRUCTURE)
chimney.build()

burner = Part("Q-101_queimador")
burner.lathe((-2.5, 0, 1.6), (-1, 0, 0), [(0, 0.55), (0.12, 0.55), (0.12, 0.42), (0.7, 0.42), (0.85, 0.25)], DARK, 28)
burner.lathe((-3.05, 0.55, 1.6), (0, 1, 0), [(0, 0.3), (0.3, 0.3), (0.3, 0.2), (0.65, 0.2)], MOTOR, 24)
burner.cylinder((-3.0, -0.2, 2.02), (-3.0, -0.2, 2.18), 0.05, STEEL, 12)
burner.build()
collide("queimador", (-3.0, 0.3, 1.1), (1.0, 1.9, 2.2))

RADIUS, HALF, DRUM_Z = 0.6, 2.0, 4.55
drum = Part("TB-101_corpo")
head = [(RADIUS / 2 * math.sin(a), RADIUS * math.cos(a)) for a in (math.pi / 2 * k / 8 for k in range(9))]
profile = [(-HALF - h, r) for h, r in reversed(head)] + [(HALF + h, r) for h, r in head]
profile[0], profile[-1] = (profile[0][0], 0.0), (profile[-1][0], 0.0)
drum.lathe((0, 0, DRUM_Z), (1, 0, 0), profile, INSULATION, 40)
for x in (-1.6, -0.5, 0.6, 1.6):
    drum.ring((x, 0, DRUM_Z), (1, 0, 0), RADIUS + 0.005, 0.012, STRUCTURE, 40)
for x in (-1.5, 1.5):
    drum.box((x, 0, 3.85), (0.25, 0.9, 0.34), STRUCTURE)
drum.build()
collide("tubulao", (0, 0, DRUM_Z), (4.7, 1.2, 1.3))

# --- Plataforma e escada ---------------------------------------------------------------------------------------

PZ = 3.7
platform, rails = Part("PLATAFORMA_piso"), Part("PLATAFORMA_guarda_corpo")


def deck(x0, x1, y0, y1):
    platform.box(((x0 + x1) / 2, (y0 + y1) / 2, PZ - 0.05), (x1 - x0, y1 - y0, 0.1), STRUCTURE)
    for x in (x0 + 0.08, x1 - 0.08):
        for y in (y0 + 0.08, y1 - 0.08):
            platform.box((x, y, (PZ - 0.1) / 2), (0.12, 0.12, PZ - 0.1), STRUCTURE)


def rail(a, b, name):
    """Guarda-corpo de 1,1 m entre dois pontos do piso da plataforma."""
    (ax, ay), (bx, by) = a, b
    length = math.dist(a, b)
    for z in (0.55, 1.1):
        rails.cylinder((ax, ay, PZ + z), (bx, by, PZ + z), 0.021, SAFETY, 10)
    rails.box(((ax + bx) / 2, (ay + by) / 2, PZ + 0.07), (abs(bx - ax) + 0.02, abs(by - ay) + 0.02, 0.14), SAFETY)
    count = max(1, round(length / 1.2))
    for k in range(count + 1):
        x, y = ax + (bx - ax) * k / count, ay + (by - ay) * k / count
        rails.cylinder((x, y, PZ), (x, y, PZ + 1.1), 0.021, SAFETY, 10)
    collide(f"guarda_{name}", ((ax + bx) / 2, (ay + by) / 2, PZ + 0.6), (abs(bx - ax) + 0.1, abs(by - ay) + 0.1, 1.2))


deck(-2.8, 3.9, -2.9, -1.72)
deck(2.72, 3.9, -1.72, 1.5)
platform.build()
collide("plataforma_frente", (0.55, -2.31, PZ - 0.15), (6.7, 1.18, 0.3))
collide("plataforma_lado", (3.31, -0.11, PZ - 0.15), (1.18, 3.22, 0.3))
rail((-2.76, -2.86), (3.86, -2.86), "frente")
rail((-2.76, -1.76), (2.68, -1.76), "caldeira")
rail((2.76, -1.76), (2.76, -0.75), "costado")
rail((-2.76, -2.86), (-2.76, -1.76), "esquerda")
rail((3.86, -1.72), (3.86, 1.46), "direita")
rail((2.76, 1.46), (3.86, 1.46), "fundo")

STEPS, RUN = 18, 4.4
stairs = Part("PLATAFORMA_escada")
for k in range(STEPS):
    stairs.box((3.9 + RUN * (k + 0.5) / STEPS, -2.36, PZ - PZ * (k + 1) / STEPS + 0.02), (0.27, 0.9, 0.04), STRUCTURE)
for y in (-2.84, -1.88):
    stairs.sweep([(3.9, y, PZ - 0.1), (3.9 + RUN, y, -0.05)], 0.06, STRUCTURE, 8)
    rails.cylinder((3.9, y, PZ + 1.0), (3.9 + RUN, y, 1.0), 0.021, SAFETY, 10)
    for k in range(5):
        x = 3.9 + RUN * k / 4
        rails.cylinder((x, y, PZ * (1 - k / 4)), (x, y, PZ * (1 - k / 4) + 1.0), 0.021, SAFETY, 10)
stairs.build()
rails.build()
# Rampa de colisão no lugar dos degraus: sobe-se sem solavancos.
ramp = Part("COL_escada")
r0, r1 = (3.85, PZ), (3.9 + RUN + 0.05, 0.0)
ramp._add(
    [(x, y, z) for y in (-2.9, -1.82) for x, z in (r0, r1, (r1[0], -0.4), (r0[0], PZ - 0.6))],
    [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)],
    COLLIDER,
)
ramp.build()
for y, name in ((-2.88, "a"), (-1.84, "b")):
    side = Part(f"COL_corrimao_{name}")
    side._add(
        [(x, y + dy, z) for dy in (-0.04, 0.04) for x, z in ((3.9, PZ - 0.6), (3.9 + RUN, -0.4), (3.9 + RUN, 1.1), (3.9, PZ + 1.1))],
        [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)],
        COLLIDER,
    )
    side.build()

# --- Válvulas, instrumentos e linhas ---------------------------------------------------------------------------


def hand_valve(tag, x, y, z, r, mat, up=(0, 0, 1)):
    """Válvula de bloqueio com castelo, haste e volante, na linha em X."""
    body = Part(f"{tag}_corpo")
    body.lathe((x - 2.2 * r, y, z), (1, 0, 0), [(0, r * 1.05), (r, r * 1.5), (2.2 * r, r * 1.9), (3.4 * r, r * 1.5), (4.4 * r, r * 1.05)], mat)
    top = z + 4.2 * r + 0.05
    body.cylinder((x, y, z), (x, y, top), r * 0.9, mat, 16).cylinder((x, y, top), (x, y, top + 0.03), r * 1.4, mat, 16)
    for side in (-1, 1):
        body.flange((x + side * 2.6 * r, y, z), (1, 0, 0), r, mat, BOLT)
    body.build()
    wheel_z, wheel = top + 0.2, Part(f"{tag}_volante")
    wheel_r = 0.1 + r * 1.2
    wheel.ring((x, y, wheel_z), (0, 0, 1), wheel_r, 0.013, RED)
    for k in range(4):
        a = math.pi / 2 * k
        wheel.cylinder((x, y, wheel_z), (x + wheel_r * math.cos(a), y + wheel_r * math.sin(a), wheel_z), 0.009, RED, 8)
    wheel.cylinder((x, y, wheel_z - 0.02), (x, y, wheel_z + 0.03), 0.025, RED, 12)
    wheel.build(origin=(x, y, wheel_z))
    Part(f"{tag}_haste").cylinder((x, y, top), (x, y, wheel_z + 0.06), 0.012, STEEL, 10).build()


def control_valve(tag, x, y, z, r, mat, butterfly=False):
    """Válvula de controle: atuador, posicionador e, na borboleta, o disco à parte."""
    body = Part(f"{tag}_corpo")
    if butterfly:
        body.cylinder((x - 0.045, y, z), (x + 0.045, y, z), r * 1.9, DARK, 28)
        Part(f"{tag}_disco").cylinder((x - 0.008, y, z), (x + 0.008, y, z), r * 0.96, STEEL, 28).build(origin=(x, y, z))
    else:
        body.lathe((x - 2.4 * r, y, z), (1, 0, 0), [(0, r), (r, r * 1.6), (2.4 * r, r * 2), (3.8 * r, r * 1.6), (4.8 * r, r)], DARK)
        for side in (-1, 1):
            body.flange((x + side * 2.7 * r, y, z), (1, 0, 0), r, DARK, BOLT)
    neck = z + 2 * r + 0.16
    body.cylinder((x, y, z), (x, y, neck), 0.035, DARK, 12)
    body.build()
    actuator = Part(f"{tag}_atuador")
    if butterfly:
        actuator.box((x, y, neck + 0.08), (0.34, 0.14, 0.16), CASING)
        for side in (-1, 1):
            actuator.cylinder((x + side * 0.17, y, neck + 0.08), (x + side * 0.23, y, neck + 0.08), 0.075, DARK, 20)
        actuator.cylinder((x, y, neck + 0.16), (x, y, neck + 0.22), 0.05, SAFETY, 16)
    else:
        for side in (-1, 1):
            actuator.box((x + side * 0.07, y, neck + 0.1), (0.025, 0.05, 0.26), DARK)
        actuator.lathe((x, y, neck + 0.22), (0, 0, 1), [(0, 0.08), (0.04, 0.2), (0.07, 0.2), (0.12, 0.17), (0.2, 0.05)], CASING, 28)
    actuator.build()
    Part(f"{tag}_posicionador").box((x, y - 0.17, neck + 0.06), (0.14, 0.12, 0.16), INSTRUMENT).build()


def transmitter(tag, x, y, z, facing=-1, stand=None):
    """Transmissor de campo: célula, invólucro redondo e mostrador voltado para `facing` em Y."""
    body = Part(f"{tag}_corpo")
    body.box((x, y, z), (0.12, 0.1, 0.1), STEEL).cylinder((x, y, z), (x, y, z + 0.12), 0.03, STEEL, 12)
    body.cylinder((x, y - facing * 0.07, z + 0.19), (x, y + facing * 0.07, z + 0.19), 0.065, INSTRUMENT, 24)
    if stand is not None:
        body.cylinder((x, y, stand), (x, y, z), 0.025, STRUCTURE, 10).cylinder((x, y, stand), (x, y, stand + 0.015), 0.09, STRUCTURE, 16)
    body.build()
    Part(f"{tag}_mostrador").cylinder((x, y + facing * 0.07, z + 0.19), (x, y + facing * 0.074, z + 0.19), 0.05, SCREEN, 24).build()


def orifice(tag, x, y, z, r, mat):
    """Placa de orifício entre flanges, com tomadas até o transmissor de vazão."""
    part = Part(f"{tag}_placa")
    part.flange((x, y, z), (1, 0, 0), r, mat, BOLT)
    part.box((x, y, z + r * 1.9 + 0.08), (0.006, 0.03, 0.12), STEEL)
    for side in (-1, 1):
        part.pipe([(x + side * 0.05, y - r, z), (x + side * 0.05, y - r - 0.22, z), (x + side * 0.05, y - r - 0.22, 1.16)], 0.008, STEEL, 0.03, 8)
    part.build()
    transmitter(tag, x, y - r - 0.22, 1.1, stand=0)


# Água: P-101 → HV-101 → FV-101 → FT-101 → tubulão. DN 50 (raio externo 30 mm): 4 kg/s dão cerca de 2 m/s.
WY, WZ, WR = 2.7, 1.45, 0.03
water = Part("L-101_tubo")
water.pipe([(-9.98, WY, 0.55), (-8.55, WY, 0.55)], 0.04, WATER)
water.pipe([(-8.3, WY, 0.8), (-8.3, WY, WZ), (-3.2, WY, WZ), (-3.2, WY, 5.7), (-1.2, WY, 5.7), (-1.2, 0, 5.7), (-1.2, 0, 5.1)], WR, WATER)
water.flange((-8.3, WY, 0.92), (0, 0, 1), WR, WATER, BOLT).flange((-1.2, 0, 5.25), (0, 0, 1), WR, WATER, BOLT)
water.build()

pump = Part("P-101_corpo")
pump.box((-8.0, WY, 0.1), (1.6, 0.6, 0.2), WALL).box((-8.0, WY, 0.23), (1.45, 0.45, 0.06), STRUCTURE)
pump.lathe((-8.42, WY, 0.55), (1, 0, 0), [(0, 0.09), (0.03, 0.19), (0.17, 0.19), (0.22, 0.09)], DARK, 28)
pump.cylinder((-8.3, WY, 0.55), (-8.3, WY, 0.9), 0.045, DARK, 16)
pump.box((-8.3, WY, 0.32), (0.16, 0.26, 0.14), DARK).box((-7.62, WY, 0.33), (0.4, 0.28, 0.16), MOTOR)
pump.build()
motor = Part("P-101_motor")
motor.lathe((-7.9, WY, 0.55), (1, 0, 0), [(0, 0.1), (0.02, 0.17), (0.5, 0.17), (0.52, 0.18), (0.64, 0.17), (0.66, 0.1)], MOTOR, 32)
for k in range(20):
    a = 2 * math.pi * k / 20
    motor.box((-7.65, WY + 0.18 * math.cos(a), 0.55 + 0.18 * math.sin(a)), (0.44, 0.012, 0.012), MOTOR)
motor.box((-7.65, WY, 0.77), (0.2, 0.16, 0.1), DARK)
motor.build()
Part("P-101_acoplamento").cylinder((-8.2, WY, 0.55), (-7.9, WY, 0.55), 0.025, STEEL, 12).cylinder((-8.12, WY, 0.55), (-7.98, WY, 0.55), 0.07, SAFETY, 20).build(origin=(-8.05, WY, 0.55))
collide("bomba", (-8.0, WY, 0.6), (1.7, 0.8, 1.2))

hand_valve("HV-101", -7.2, WY, WZ, WR, WATER)
control_valve("FV-101", -6.0, WY, WZ, WR, WATER, butterfly=True)
orifice("FT-101", -4.8, WY, WZ, WR, WATER)
collide("linha_agua", (-5.8, WY, 0.95), (5.3, 0.3, 1.9))
collide("FT-101", (-4.8, WY - 0.25, 0.75), (0.3, 0.3, 1.5))

# Vapor: tubulão → HV-102 → FT-102 → FV-103 → parede. DN 200 com isolamento: 5 kg/s a 10 bar dão cerca de 30 m/s.
SZ, SR = 1.3, 0.11
steam = Part("L-102_tubo")
steam.pipe([(0.6, 0, 5.1), (0.6, 0, 6.1), (4.7, 0, 6.1), (4.7, 0, SZ), (9.98, 0, SZ)], SR, INSULATION, 0.3, 28)
steam.flange((0.6, 0, 5.3), (0, 0, 1), SR, STEEL, BOLT, 12)
steam.build()
hand_valve("HV-102", 5.9, 0, SZ, SR, DARK)
orifice("FT-102", 7.2, 0, SZ, SR, DARK)
control_valve("FV-103", 8.4, 0, SZ, SR, DARK)
collide("linha_vapor", (7.2, 0, 1.0), (5.4, 0.5, 2.0))
collide("FT-102", (7.2, -0.33, 0.75), (0.3, 0.3, 1.5))

# Gás: parede → HV-104 → FV-102 → queimador. DN 80.
GY, GZ, GR = -1.6, 1.2, 0.044
gas = Part("L-103_tubo")
gas.pipe([(-9.98, GY, GZ), (-3.1, GY, GZ), (-3.1, GY, 1.6), (-3.1, -0.4, 1.6)], GR, GAS)
gas.build()
hand_valve("HV-104", -7.6, GY, GZ, GR, GAS)
control_valve("FV-102", -5.8, GY, GZ, GR, GAS)
collide("linha_gas", (-6.5, GY, 0.95), (7.0, 0.35, 1.9))

# Purga de fundo: caldeira → HV-103 → ralo.
drain = Part("L-104_tubo")
drain.pipe([(2.5, 0.9, 0.6), (4.1, 0.9, 0.6), (4.1, 0.9, 0.02)], 0.03, DARK)
drain.box((4.1, 0.9, 0.005), (0.4, 0.4, 0.01), DARK)
drain.build()
hand_valve("HV-103", 3.2, 0.9, 0.6, 0.03, DARK)
collide("purga", (3.35, 0.9, 0.55), (1.7, 0.35, 1.1))

supports = Part("L-101_suportes")
for x, y, z in ((-6.6, WY, WZ - WR), (-3.8, WY, WZ - WR), (-8.7, GY, GZ - GR), (-6.7, GY, GZ - GR), (-4.4, GY, GZ - GR), (5.2, 0, SZ - SR), (9.3, 0, SZ - SR)):
    supports.box((x, y, z / 2), (0.08, 0.08, z), STRUCTURE).box((x, y, 0.01), (0.22, 0.22, 0.02), STRUCTURE)
supports.build()

psv = Part("PSV-101_corpo")
psv.cylinder((-0.3, 0, 5.1), (-0.3, 0, 5.4), 0.05, STEEL, 16).lathe((-0.3, 0, 5.4), (0, 0, 1), [(0, 0.09), (0.18, 0.1), (0.2, 0.07), (0.5, 0.055), (0.55, 0.03)], DARK)
psv.pipe([(-0.3, 0, 5.5), (-0.3, 0.45, 5.5), (-0.3, 0.45, 7.98)], 0.07, STEEL)
psv.build()

# Instrumentos do tubulão, na plataforma lateral.
gauge = Part("LG-101_visor")
gauge.box((2.55, -0.3, DRUM_Z), (0.06, 0.09, 0.95), DARK).box((2.582, -0.3, DRUM_Z), (0.006, 0.035, 0.85), GLASS)
for z in (-0.42, 0.42):
    gauge.cylinder((2.1, -0.3, DRUM_Z + z * 0.8), (2.55, -0.3, DRUM_Z + z * 0.8), 0.014, STEEL, 10)
gauge.build()
transmitter("LT-101", 2.95, 0.35, PZ + 1.0, stand=PZ)
transmitter("PT-101", 2.95, 0.85, PZ + 1.0, stand=PZ)
switches = Part("LSLL-101_corpo")
switches.box((2.5, 0.12, DRUM_Z - 0.3), (0.12, 0.1, 0.16), INSTRUMENT).cylinder((2.1, 0.12, DRUM_Z - 0.3), (2.5, 0.12, DRUM_Z - 0.3), 0.016, STEEL, 10)
switches.build()
high = Part("LSHH-101_corpo")
high.box((2.5, 0.12, DRUM_Z + 0.3), (0.12, 0.1, 0.16), INSTRUMENT).cylinder((2.1, 0.12, DRUM_Z + 0.3), (2.5, 0.12, DRUM_Z + 0.3), 0.016, STEEL, 10)
high.build()
pressure = Part("PSH-101_corpo")
pressure.box((1.2, 0, 5.45), (0.12, 0.1, 0.16), INSTRUMENT).cylinder((1.2, 0, 5.1), (1.2, 0, 5.4), 0.014, STEEL, 10)
pressure.build()
dial = Part("PI-101_mostrador")
dial.cylinder((1.7, 0, 5.1), (1.7, 0, 5.4), 0.014, STEEL, 10).cylinder((1.7, 0.03, 5.5), (1.7, -0.03, 5.5), 0.1, DARK, 28)
dial.cylinder((1.7, -0.03, 5.5), (1.7, -0.034, 5.5), 0.088, WALL, 28)
dial.build()
collide("instrumentos", (2.95, 0.6, PZ + 0.65), (0.25, 0.75, 1.3))
collide("visor", (2.45, -0.1, PZ + 0.85), (0.3, 0.7, 1.7))

# Painel de campo, na parede esquerda.
panel = Part("PAINEL_gabinete")
panel.box((-9.72, -4.6, 1.05), (0.5, 1.6, 2.1), PANEL).box((-9.72, -4.6, 0.05), (0.52, 1.62, 0.1), DARK)
panel.box((-9.465, -4.6, 1.05), (0.012, 0.012, 1.9), DARK)
for y, mat in ((-5.15, RED), (-5.0, SAFETY), (-4.85, WATER)):
    panel.cylinder((-9.47, y, 1.85), (-9.44, y, 1.85), 0.022, mat, 16)
panel.build()
Part("PAINEL_tela").box((-9.462, -4.2, 1.55), (0.012, 0.52, 0.34), SCREEN).build()
collide("painel", (-9.72, -4.6, 1.05), (0.6, 1.7, 2.1))

# --- Vistas: onde a pessoa fica e para onde olha ---------------------------------------------------------------

VIEWS = {
    "inicio": ((-6.5, -5.6, 0), (0.5, 0, 2.6)),
    "TB-101": ((1.2, -2.3, PZ), (0.4, 0, 4.7)),
    "Q-101": ((-5.0, -4.6, 0), (-2.6, 0, 1.6)),
    "P-101": ((-7.6, 1.0, 0), (-8.0, WY, 0.7)),
    "HV-101": ((-7.2, 1.5, 0), (-7.2, WY, 1.6)),
    "FV-101": ((-6.0, 1.4, 0), (-6.0, WY, 1.6)),
    "FT-101": ((-4.7, 1.0, 0), (-4.8, 2.4, 1.3)),
    "HV-104": ((-7.6, -2.9, 0), (-7.6, GY, 1.4)),
    "FV-102": ((-5.8, -2.9, 0), (-5.8, GY, 1.4)),
    "HV-103": ((3.2, 2.3, 0), (3.2, 0.9, 0.7)),
    "HV-102": ((5.9, 1.6, 0), (5.9, 0, 1.6)),
    "FT-102": ((7.2, -1.7, 0), (7.2, -0.3, 1.3)),
    "FV-103": ((8.4, -1.6, 0), (8.4, 0, 1.7)),
    "LG-101": ((3.45, -0.45, PZ), (2.55, -0.3, 4.6)),
    "LT-101": ((3.1, -0.75, PZ), (2.95, 0.35, 4.85)),
    "PT-101": ((3.5, 0.0, PZ), (2.95, 0.85, 4.85)),
    "PSV-101": ((-1.6, -2.3, PZ), (-0.3, 0, 5.6)),
    "PAINEL": ((-8.1, -4.4, 0), (-9.5, -4.4, 1.5)),
}
for name, (stand, target) in VIEWS.items():
    marker(f"VISTA_{name}", stand)
    marker(f"ALVO_{name}", target)

output = sys.argv[sys.argv.index("--") + 1]
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(Path(output).resolve()), compress=True)
print("TRIANGULOS", sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for p in o.data.polygons), "OBJETOS", len(bpy.data.objects))
