"""Planta inteira: o galpão (hall.py), os equipamentos (equipment.py), a caldeira com chaparia e as plaquetas.

blender -b sources/work/galpao.blend --python-exit-code 1 --python caldeira/plant.py -- sources/work/planta.blend
"""

import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from kit import Part  # noqa: E402
from surfaces import bare, paint, picture, plain  # noqa: E402

WORK = ROOT / "sources" / "work"
scene = bpy.context.scene
MAT = bpy.data.materials
FRAME, ALU, BOLT, GALV, PRIMER, RUBBER, GASKET, WELD = (MAT[n] for n in ("estrutura_cinza", "aluminio_capa", "parafuso", "zincado", "aco_escuro", "cabo", "junta", "solda"))
CLAD = paint("chapa_caldeira", "#8E9BA3", 2.0, "container_side", 0.35, contrast=1.7, strength=0.3)
TRIM = paint("arremate_caldeira", "#33444F", 1.6, wear=0.5, contrast=1.0)
INOX = bare("inox_plaqueta", "#B9BCBC", 1.0, 0.3, 0.3, contrast=0.4, strength=0.06)
INK = plain("gravacao", "#111315", 0.6)
WHITE = plain("fundo_visor", "#E4E7E4", 0.4)
BLUE = plain("agua_do_visor", "#3E8FB5", 0.08)
FIRE = picture("chama_fornalha", WORK / "chama.png", 0.2, emission=2.0)

# os equipamentos ficam ao lado do galpão aberto: na pasta da versão de render ou na do site
with bpy.data.libraries.load(str(Path(bpy.data.filepath).parent / "equipamentos.blend")) as (source, target):
    target.collections = source.collections
KIT = {c.name.split(".")[0]: c for c in target.collections}


def place(kind, tag, location, turn=0.0, scale=1.0):
    """Põe uma cópia do equipamento, com as partes chamadas `TAG_parte`."""
    base = Matrix.Translation(Vector(location)) @ Matrix.Rotation(math.radians(turn), 4, "Z") @ Matrix.Scale(scale, 4)
    for o in KIT[kind].objects:
        n = o.copy()
        n.name = f"{tag}_{o.name.split('_', 1)[1]}"
        n.matrix_world = base @ o.matrix_world
        scene.collection.objects.link(n)
    return base


def append(blend, names):
    with bpy.data.libraries.load(str(WORK / blend)) as (_, data):
        data.objects = names
    for o in data.objects:
        scene.collection.objects.link(o)
    return data.objects


def vertices(o):
    c = np.empty(len(o.data.vertices) * 3)
    o.data.vertices.foreach_get("co", c)
    return c.reshape(-1, 3)


# --- Válvulas e instrumentos de linha --------------------------------------------------------------------------
WY, WZ, SZ, GY, GZ = 2.7, 1.45, 1.3, -1.6, 1.2
place("VALVULA_MANUAL", "HV-101", (-7.2, WY, WZ), 0, 0.664)
place("VALVULA_MANUAL", "HV-104", (-7.6, GY, GZ), 0, 0.83)
place("VALVULA_MANUAL", "HV-102", (5.9, 0, SZ), 0, 1.5)
place("VALVULA_MANUAL", "HV-103", (2.85, 0, 0.88), 0, 0.664)
place("VALVULA_CONTROLE", "FV-102", (-5.8, GY, GZ), 180, 0.54)  # posicionador para o corredor
place("VALVULA_CONTROLE", "FV-103", (8.4, 0, SZ), 180, 0.965)
place("RAMPA", "GT-101", (-4.45, GY, GZ))

pump, butterfly, sensor = append("pecas.blend", ["101.012", "9000162780", "Surface 844"])
for o in (pump, butterfly, sensor):
    o.data.transform(o.matrix_basis)
    o.matrix_basis = Matrix()
c = vertices(pump)
top = c[c[:, 2] > c[:, 2].max() - 0.012]
pump.data.transform(Matrix.Translation(-Vector((top.min(0) + top.max(0)) / 2)))
pump.scale, pump.location, pump.name = (1.12,) * 3, (-8.3, WY, 0.857), "P-101_conjunto"
c = vertices(butterfly)
butterfly.data.transform(Matrix.Translation(-Vector(((c[:, 0].min() + c[:, 0].max()) / 2, (c[:, 1].min() + c[:, 1].max()) / 2, c[:, 2].min() + 0.059))))
butterfly.scale, butterfly.location, butterfly.rotation_euler, butterfly.name = (1.05,) * 3, (-5.995, WY, WZ), (0, 0, math.radians(90)), "FV-101_conjunto"
c = vertices(sensor)
sensor.data.transform(Matrix.Translation(-Vector(((c[:, 0].min() + c[:, 0].max()) / 2, (c[:, 1].min() + c[:, 1].max()) / 2, c[:, 2].min() + 0.05))))
PZ = 3.7
stands = Part("INSTRUMENTOS_pedestais")
for k, (tag, x, y, z, base) in enumerate((("FT-101", -4.8, 2.42, 1.2, 0), ("FT-102", 7.2, -0.42, 1.15, 0), ("LT-101", 3.05, 0.55, 4.75, PZ), ("PT-101", 3.05, 1.1, 4.75, PZ))):
    o = sensor if k == 0 else sensor.copy()
    if k:
        scene.collection.objects.link(o)
    o.name, o.location = f"{tag}_conjunto", (x, y, z)
    stands.rod((x, y + 0.07, base), (x, y + 0.07, z + 0.1), 0.03, GALV, 20)
    stands.box((x, y + 0.07, base + 0.006), (0.2, 0.2, 0.012), FRAME)
    for dx in (-0.075, 0.075):
        for dy in (-0.075, 0.075):
            stands.bolt((x + dx, y + 0.07 + dy, base + 0.012), (0, 0, 1), 0.01, 0.004, BOLT)

# --- Cabos dos instrumentos ------------------------------------------------------------------------------------
cables = Part("INSTRUMENTOS_cabos")


def entry(x, y, z):
    """Entrada de cabo de um transmissor, do lado direito; a da esquerda fica com o bujão do modelo."""
    return (x + 0.0685, y + 0.015, z + 0.1506), (1, 0, 0)


def connect(points, target, r=0.0135, reach=0.16):
    """Eletroduto até perto, e dali um flexível até o prensa-cabo do instrumento."""
    cables.conduit(points, GALV, r)
    end, before = Vector(points[-1]), Vector(points[-2])
    place_, out = target
    cables.flex(end, end - before, cables.gland(place_, out, BOLT), out, RUBBER, 0.0085, reach)


connect([(-4.42, 4.2, 3.6), (-4.42, 2.54, 3.6), (-4.42, 2.54, 1.75)], entry(-4.8, 2.42, 1.2))
connect([(-5.55, 4.2, 3.6), (-5.55, 2.7, 3.6), (-5.55, 2.7, 2.15)], ((-5.889, 2.7, 1.795), (1, 0, 0)))
connect([(6.6, 4.2, 3.6), (6.6, 4.97, 3.6), (6.6, 4.97, 0.03), (6.6, -0.35, 0.03), (7.29, -0.35, 0.03), (7.29, -0.35, 0.9)], entry(7.2, -0.42, 1.15), reach=0.12)
connect([(8.0, 4.2, 3.6), (8.0, 4.97, 3.6), (8.0, 4.97, 0.03), (8.0, -0.22, 0.03), (8.0, -0.22, 1.5)], ((8.312, -0.135, 1.86), (-1, 0, 0)))
connect([(-9.55, -2.35, 3.6), (-9.97, -2.35, 3.6), (-9.97, -2.35, 0.03), (-6.15, -2.35, 0.03), (-6.15, -1.8, 0.03), (-6.15, -1.8, 1.2)], ((-5.846, -1.68, 1.5), (-1, 0, 0)))
# rampa de gás: caixa de passagem num pedestal, e um cabo para cada solenoide
cables.conduit([(-6.4, -2.35, 0.03), (-4.47, -2.35, 0.03), (-4.47, -1.9, 0.03), (-4.47, -1.9, 0.72)], GALV)
cables.box((-4.47, -1.9, 0.8), (0.16, 0.09, 0.16), GALV, chamfer=0.004)
cables.box((-4.47, -1.948, 0.8), (0.17, 0.008, 0.17), GALV, chamfer=0.003)
for x in (-0.055, 0.055):
    for z in (0.735, 0.865):
        cables.lathe((-4.47 + x * 1.2, -1.952, z), (0, -1, 0), [(0, 0.004), (0.002, 0.004), (0.002, 0)], BOLT, 8)
for x, valve in ((-4.5, -4.538), (-4.44, -4.412)):
    cables.flex(cables.gland((x, -1.9, 0.88), (0, 0, 1), BOLT, 0.008), (0, 0, 1), cables.gland((valve, -1.702, 1.33), (0, -1, 0), BOLT, 0.008), (0, -1, 0), RUBBER, 0.0065, 0.16)
# plataforma: caixa de passagem no guarda-corpo, com LT, PT, chaves de nível e pressostato
cables.conduit([(2.95, 4.2, 3.6), (2.95, 1.54, 3.6), (2.95, 1.54, 4.44)], GALV, 0.0165)
cables.box((2.95, 1.5, 4.6), (0.26, 0.12, 0.3), GALV, chamfer=0.004)
cables.box((2.95, 1.436, 4.6), (0.27, 0.01, 0.31), GALV, chamfer=0.003)
for x in (-0.115, 0.115):
    for z in (-0.135, 0.135):
        cables.lathe((2.95 + x, 1.431, 4.6 + z), (0, -1, 0), [(0, 0.005), (0.003, 0.005), (0.003, 0)], BOLT, 8)
for z, (target, out), reach in ((4.52, entry(3.05, 1.1, 4.75), 0.2), (4.6, entry(3.05, 0.55, 4.75), 0.35)):
    cables.flex(cables.gland((3.08, 1.5, z), (1, 0, 0), BOLT), (1, 0, 0), cables.gland(target, out, BOLT), out, RUBBER, 0.0085, reach)
for z, target in ((4.68, (2.62, 0.384, 4.685)), (4.6, (2.62, 0.144, 4.085))):
    cables.flex(cables.gland((2.82, 1.5, z), (-1, 0, 0), BOLT), (-1, 0, 0), cables.gland(target, (0, 1, 0), BOLT, 0.008), (0, 1, 0), RUBBER, 0.0065, 0.3)
cables.conduit([(2.9, 1.5, 4.75), (2.9, 1.5, 5.36), (1.95, 1.5, 5.36), (1.95, -0.43, 5.36)], GALV)
cables.rod((1.95, 1.5, 4.3), (1.95, 1.5, 5.36), 0.0135, GALV, 14)
cables.flex((1.95, -0.43, 5.36), (0, -1, 0), cables.gland((1.707, -0.43, 5.37), (1, 0, 0), BOLT, 0.008), (1, 0, 0), RUBBER, 0.0065, 0.09)
cables.disc((-3.797, -1.6172, 1.304), (1, 0, 0), (0, 0, 1), 0.0225, MAT["mostrador_ar"])  # manômetro da rampa
cables.build()

# --- Caldeira --------------------------------------------------------------------------------------------------
vessels, tubes = append("caldeira.blend", ["TB-101_vasos", "Q-101_tubos"])
for o, m in ((vessels, FRAME), (tubes, PRIMER)):
    o.data.materials.clear()
    o.data.materials.append(m)
    index = np.empty(len(o.data.loops), np.int32)
    o.data.loops.foreach_get("vertex_index", index)
    co = vertices(o)[index]
    normal, total = np.empty(len(o.data.polygons) * 3), np.empty(len(o.data.polygons), np.int32)
    o.data.polygons.foreach_get("normal", normal)
    o.data.polygons.foreach_get("loop_total", total)
    axis = np.repeat(np.abs(normal.reshape(-1, 3)).argmax(1), total)[:, None]
    uv = np.where(axis == 2, co[:, [0, 1]], np.where(axis == 1, co[:, [0, 2]], co[:, [1, 2]]))
    o.data.uv_layers.new(name="UVMap").uv.foreach_set("vector", uv.astype(np.float32).ravel())

DY, DZ, DR = -0.04, 4.17, 0.68  # eixo do tubulão e raio com o isolamento
BX0, BX1, BY0, BY1 = -2.26, 2.24, -1.02, 2.32
casing = Part("Q-101_chaparia")
section = [(BY0, 0.42), (BY1, 0.42), (BY1, 4.1), (0.9, 4.42), (0.2, 4.3), (-0.5, 3.95), (BY0, 3.7)]


def ribbed(origin, along, across, length, width):
    """Chapa trapezoidal de revestimento, com ondas de 20 cm."""
    a, b = Vector(along), Vector(across)
    n, o, t = a.cross(b).normalized(), Vector(origin), CLAD["tile"]
    line, x = [], 0.0
    while x < width - 1e-6:
        line += [(x + dx, dz) for dx, dz in ((0, 0), (0.1, 0), (0.115, 0.018), (0.185, 0.018)) if x + dx < width]
        x += 0.2
    line.append((width, 0))
    verts = [o + a * s + b * u + n * z for s in (0, length) for u, z in line]
    k = len(line)
    faces = [(i, i + 1, k + i + 1, k + i) for i in range(k - 1)]
    casing.add(verts, faces, [[(line[i][0] / t, 0), (line[i + 1][0] / t, 0), (line[i + 1][0] / t, length / t), (line[i][0] / t, length / t)] for i in range(k - 1)], CLAD)


ribbed((BX1, BY0, 0.5), (0, 0, 1), (-1, 0, 0), 3.2, BX1 - BX0)  # frente (corredor)
ribbed((BX0, BY1, 0.5), (0, 0, 1), (1, 0, 0), 3.6, BX1 - BX0)  # costas
# topo em chapa lisa, por cima dos coletores, e empenas recortadas em volta do tubulão
roof = [(BY1 + 0.03, 4.12), (0.95, 4.47), (0.50, 4.47)]
for (y0, z0), (y1, z1) in zip(roof, roof[1:]):
    casing.flat([(BX0 - 0.03, y0, z0), (BX1 + 0.03, y0, z0), (BX1 + 0.03, y1, z1), (BX0 - 0.03, y1, z1)], [(0, 1, 2, 3)], CLAD)
casing.flat([(BX0 - 0.03, -0.62, 3.95), (BX1 + 0.03, -0.62, 3.95), (BX1 + 0.03, BY0 - 0.03, 3.7), (BX0 - 0.03, BY0 - 0.03, 3.7)], [(0, 1, 2, 3)], CLAD)
for x, out in ((BX0, -1), (BX1, 1)):
    ring = [(DY + DR * math.cos(a), DZ + DR * math.sin(a)) for a in (math.radians(v) for v in range(25, -200, -9))]
    outline = [(BY0, 0.42), (BY1, 0.42), (BY1, 4.1), (0.95, 4.45), (0.58, 4.45)] + ring + [(-0.62, 3.95), (BY0, 3.7)]
    lower = [(y, z) for y, z in outline]
    verts = [(x, y, z) for y, z in lower]
    face = tuple(range(len(verts)))
    casing.flat(verts, [face if out > 0 else tuple(reversed(face))], CLAD)
for y, z0, z1 in ((BY0, 0.42, 3.72), (BY1, 0.42, 4.12)):  # cantoneiras
    for x in (BX0, BX1):
        sx, sy = (1 if x > 0 else -1), (1 if y > 0 else -1)
        casing.box((x + sx * 0.012, y - sy * 0.06, (z0 + z1) / 2), (0.028, 0.17, z1 - z0), TRIM, chamfer=0.004)
        casing.box((x - sx * 0.06, y + sy * 0.018, (z0 + z1) / 2), (0.17, 0.028, z1 - z0), TRIM, chamfer=0.004)
for z in (0.46,):
    casing.box(((BX0 + BX1) / 2, BY0 - 0.012, z), (BX1 - BX0 + 0.1, 0.05, 0.16), TRIM)
    casing.box(((BX0 + BX1) / 2, BY1 + 0.012, z), (BX1 - BX0 + 0.1, 0.05, 0.16), TRIM)
    for x in (BX0 - 0.012, BX1 + 0.012):
        casing.box((x, (BY0 + BY1) / 2, z), (0.05, BY1 - BY0 + 0.1, 0.16), TRIM)
for z in (1.45, 2.6):  # vigas de reforço
    casing.beam("UPN160", (BX0 - 0.05, BY0 - 0.02, z), (BX1 + 0.05, BY0 - 0.02, z), FRAME, up=(0, -1, 0))
    casing.beam("UPN160", (BX1 + 0.05, BY1 + 0.02, z), (BX0 - 0.05, BY1 + 0.02, z), FRAME, up=(0, 1, 0))
for x in range(-20, 22, 2):  # parafusos da chaparia
    for z in (0.62, 1.95, 3.5):
        casing.lathe((x / 10 + 0.05, BY0 - 0.001, z), (0, -1, 0), [(0, 0.009), (0.004, 0.009), (0.007, 0.005), (0.007, 0)], BOLT, 8)
for x in (BX0 - 0.03, BX1 + 0.03):  # rufo que fecha a fresta entre o telhado e as empenas
    for (y0, z0), (y1, z1) in ((roof[0], roof[1]), (roof[1], roof[2]), ((-0.62, 3.95), (BY0 - 0.03, 3.7))):
        casing.flat(
            [(x + s, y, z + dz) for s in (-0.004, 0.004) for y, z, dz in ((y0, z0, 0.004), (y1, z1, 0.004), (y1, z1, -0.075), (y0, z0, -0.075))],
            [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (2, 6, 7, 3), (1, 5, 6, 2), (3, 7, 4, 0)], TRIM)
# rufos no encontro do tubulão com o corpo: aba sobre o telhado e aba encostada no tubulão, com parafusos
for (y, z), roof_way, drum_way in (((-0.672, 3.92), Vector((0, -0.43, -0.25)), Vector((0, -0.25, 0.632))), ((0.57, 4.47), Vector((0, 1, 0)), Vector((0, -0.30, 0.61)))):
    for way in (roof_way.normalized() * 0.09, drum_way.normalized() * 0.07):
        off = Vector((0, 0, 1)).cross(Vector((1, 0, 0))) * 0  # as duas abas saem da mesma linha
        normal = Vector((1, 0, 0)).cross(way).normalized() * (1 if Vector((1, 0, 0)).cross(way).z > 0 else -1)
        a, b = Vector((BX0 - 0.03, y, z)) + normal * 0.006 + off, Vector((BX1 + 0.03, y, z)) + normal * 0.006
        casing.flat([p + q for q in (Vector(), normal * 0.003) for p in (a, b, b + way, a + way)], [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], TRIM)
        for k in range(13):
            casing.lathe(a + (b - a) * (k + 0.5) / 13 + way * 0.6 + normal * 0.003, normal, [(0, 0.008), (0.004, 0.008), (0.006, 0.004), (0.006, 0)], BOLT, 8)
for x, s in ((BX0, -1), (BX1, 1)):  # colarinho nas duas pontas, só onde há parede
    angles = [math.radians(26 - 184.5 * k / 40) for k in range(41)]
    for a0, a1 in zip(angles, angles[1:]):
        quad = [(x + s * 0.004, DY + q * math.cos(a), DZ + q * math.sin(a)) for a, q in ((a0, DR - 0.004), (a1, DR - 0.004), (a1, DR + 0.075), (a0, DR + 0.075))]
        outward = (Vector(quad[1]) - Vector(quad[0])).cross(Vector(quad[2]) - Vector(quad[0])).x * s > 0
        casing.flat(quad, [(0, 1, 2, 3) if outward else (3, 2, 1, 0)], TRIM)
casing.build()

fittings = Part("Q-101_acessorios")


def door(x, z, w, h):
    """Porta de inspeção com dobradiças, fechos e puxador, na frente."""
    y = BY0 - 0.03
    fittings.box((x, y, z), (w + 0.12, 0.05, h + 0.12), TRIM, chamfer=0.006)
    fittings.box((x, y - 0.035, z), (w, 0.03, h), PRIMER, chamfer=0.008)
    for s in (-1, 1):
        fittings.rod((x - w / 2 - 0.02, y - 0.05, z + s * h * 0.3 - 0.05), (x - w / 2 - 0.02, y - 0.05, z + s * h * 0.3 + 0.05), 0.013, BOLT, 12)
        fittings.box((x - w / 2 + 0.05, y - 0.055, z + s * h * 0.3), (0.13, 0.01, 0.045), BOLT)
        fittings.box((x + w / 2 - 0.01, y - 0.057, z + s * h * 0.3), (0.09, 0.016, 0.03), BOLT, chamfer=0.003)
    fittings.sweep([(x + w * 0.28, y - 0.05, z - 0.07), (x + w * 0.28, y - 0.1, z - 0.06), (x + w * 0.28, y - 0.1, z + 0.06), (x + w * 0.28, y - 0.05, z + 0.07)], 0.008, BOLT, 10)


door(-0.9, 2.02, 0.42, 0.55)
door(1.25, 2.02, 0.42, 0.55)
door(0.2, 0.98, 0.5, 0.4)
flame = Part("Q-101_chama")
for x, y, z, axis in ((-1.72, BY0, 2.02, (0, -1, 0)), (BX0, 1.75, 1.6, (-1, 0, 0))):  # visores da chama
    a = Vector(axis)
    fittings.lathe((x, y, z), a, [(0, 0.075), (0.09, 0.075), (0.09, 0.075), (0.09, 0.095), (0.09, 0.095), (0.115, 0.095), (0.115, 0.095), (0.115, 0.045), (0.115, 0.045), (0.1, 0.045)], TRIM, 28)
    flame.disc(Vector((x, y, z)) + a * 0.1, Vector((0, 0, 1)).cross(a), (0, 0, 1), 0.046, FIRE)
    for k in range(6):
        _, u, w = (a, Vector((0, 0, 1)), a.cross(Vector((0, 0, 1))))
        t = math.pi * k / 3
        fittings.lathe(Vector((x, y, z)) + a * 0.115 + (u * math.cos(t) + w * math.sin(t)) * 0.07, a, [(0, 0.009), (0.008, 0.009), (0.008, 0)], BOLT, 6)
# isolamento do tubulão, em chapas de 60 cm com cintas
flame.build()
drum = Part("TB-101_isolamento")
x = BX0 - 0.03
while x < BX1:
    end = min(x + 0.76, BX1 + 0.03)
    drum.lathe((x, DY, DZ), (1, 0, 0), [(0, DR), (0.004, DR + 0.005), (0.03, DR + 0.005), (0.034, DR), (end - x, DR)], ALU, 72)
    drum.lathe((x + 0.38, DY, DZ), (1, 0, 0), [(0, DR), (0.0005, DR + 0.002), (0.019, DR + 0.002), (0.0195, DR)], BOLT, 72)
    x = end
for x, s in ((BX0 - 0.03, -1), (BX1 + 0.03, 1)):
    # calota isolada em gomos, com a boca de visita no centro
    dome = [(0.16 * math.sin(a), 0.24 + (DR - 0.24) * math.cos(a)) for a in (math.pi / 2 * k / 8 for k in range(9))]
    drum.lathe((x, DY, DZ), (s, 0, 0), dome, ALU, 72)
    for k in range(12):
        t0 = 2 * math.pi * k / 12
        ribs = [Vector((x + s * (a + 0.001), DY + q * math.cos(t0), DZ + q * math.sin(t0))) for a, q in dome]
        drum.sweep(ribs, 0.004, ALU, 6)
    drum.lathe((x, DY, DZ), (s, 0, 0), [(0.10, 0.24), (0.19, 0.24), (0.19, 0.24), (0.205, 0.23), (0.205, 0.0)], TRIM, 48)
    drum.lathe((x + s * 0.205, DY, DZ), (s, 0, 0), [(0, 0.17), (0.02, 0.165), (0.02, 0.165), (0.024, 0.0)], PRIMER, 40)
    for k in (-1, 1):  # travessas da boca de visita
        drum.box((x + s * 0.255, DY + k * 0.085, DZ), (0.03, 0.035, 0.42), FRAME, chamfer=0.006)
        drum.bolt((x + s * 0.262, DY + k * 0.085, DZ), (s, 0, 0), 0.02, 0.04, BOLT)
    for k in range(10):
        t0 = 2 * math.pi * k / 10
        drum.lathe((x + s * 0.205, DY + 0.205 * math.cos(t0), DZ + 0.205 * math.sin(t0)), (s, 0, 0), [(0, 0.014), (0.012, 0.014), (0.012, 0.0)], BOLT, 6)
drum.build()
# chaminé isolada, com colarinho no telhado
cx, cy = 1.35, 2.0  # entre duas terças do telhado, para não cruzar nenhuma
fittings.box((cx, cy, 4.29), (0.66, 0.62, 0.36), TRIM, chamfer=0.02)
z = 4.47
fittings.lathe((cx, cy, z), (0, 0, 1), [(0, 0.31), (0.004, 0.33), (0.03, 0.33), (0.034, 0.30), (0.26, 0.30)], ALU, 40)
z = 4.73
while z < 10.4:
    fittings.lathe((cx, cy, z), (0, 0, 1), [(0, 0.30), (0.005, 0.306), (0.03, 0.306), (0.035, 0.30), (0.95, 0.30)], ALU, 40)
    fittings.lathe((cx, cy, z + 0.45), (0, 0, 1), [(0, 0.30), (0.0005, 0.302), (0.019, 0.302), (0.0195, 0.30)], BOLT, 40)
    z += 0.95


def through_roof(part, x, y, r):
    """Passagem de um tubo pelo telhado: travessas entre as terças, chapa sob a telha e colarinho com cinta."""
    slope = Vector((0, 0.15 if y > -1 else -0.15, 1)).normalized()
    height = 8.5 - 0.15 * abs(y + 1)
    along = Vector((0, 1, -0.15 if y > -1 else 0.15)).normalized()
    c = Vector((x, y, height + 0.3))
    for s in (-1, 1):
        part.beam("UPN160", c + Vector((s * (r + 0.16), 0, -0.09)) - along * 0.53, c + Vector((s * (r + 0.16), 0, -0.09)) + along * 0.53, FRAME, up=(0, 0, 1))
    part.lathe(c, -slope, [(0, r + 0.12), (0.004, r + 0.12), (0.004, r + 0.12), (0.004, r + 0.02), (0.05, r + 0.004)], GALV, 40)
    part.lathe((x, y, c.z - 0.16), (0, 0, 1), [(0, r + 0.001), (0, r + 0.005), (0.03, r + 0.005), (0.03, r + 0.001)], BOLT, 40)


through_roof(fittings, cx, cy, 0.30)
fittings.build()
place("QUEIMADOR", "Q-101_queimador", (-2.28 + 0.012 * 2.1, 0.65, 1.6), -90, 2.1)
skid = Part("Q-101_apoios")
for x in (-1.55, 1.55):
    skid.beam("HEA240", (x, -1.05, 0.36), (x, 2.35, 0.36), FRAME, up=(0, 0, 1))
skid.build()

# --- Em cima e na ponta do tubulão -----------------------------------------------------------------------------
top = Part("PSV-101_ligacao")
TOP = DZ + DR
place("ALIVIO", "PSV-101", (-0.35, DY, 5.02 + 0.191 * 0.9), 90, 0.9)
top.rod((-0.35, DY, TOP - 0.12), (-0.35, DY, 5.0), 0.0445, PRIMER, 28)
top.flange((-0.35, DY, 5.02), (0, 0, 1), 80, PRIMER, BOLT, GASKET, single=True, mate=0.04, bolts=8)
out = DY + 0.178 * 0.9
zc = 5.02 + 0.191 * 0.9
top.pipe([(-0.35, out + 0.004, zc), (-0.35, 0.93, zc), (-0.35, 0.93, 10.0)], 80, PRIMER, WELD)
top.flange((-0.35, out, zc), (0, -1, 0), 80, PRIMER, BOLT, GASKET, single=True, mate=0.03, bolts=8)
through_roof(top, -0.35, 0.93, 0.0445)


def tap(points, r, mat=GALV):
    """Tubo fino com curvas suaves."""
    pts = [Vector(p) for p in points]
    path = [pts[0]]
    for a, p, b in zip(pts, pts[1:], pts[2:]):
        cut = min(0.05, (a - p).length * 0.45, (b - p).length * 0.45)
        s, e = p + (a - p).normalized() * cut, p + (b - p).normalized() * cut
        path += [s * (1 - t) ** 2 + p * 2 * t * (1 - t) + e * t * t for t in (k / 6 for k in range(7))]
    top.sweep(path + [pts[-1]], r, mat, 14)


# alavanca de teste: garfo no capuz, pino e braço que levanta a haste
lx, lz = -0.35, 5.02 + (0.191 + 0.675) * 0.9
top.lathe((lx, DY, lz - 0.05), (0, 0, 1), [(0, 0.029), (0, 0.036), (0, 0.036), (0.03, 0.036), (0.03, 0.036), (0.034, 0.03)], TRIM, 28)
for s in (-1, 1):
    top.box((lx + 0.034, DY + s * 0.014, lz + 0.005), (0.026, 0.006, 0.075), TRIM, chamfer=0.002)
top.rod((lx + 0.036, DY - 0.022, lz + 0.03), (lx + 0.036, DY + 0.022, lz + 0.03), 0.006, BOLT, 12)
top.box((lx - 0.115, DY, lz + 0.03), (0.33, 0.012, 0.024), MAT["tinta_volante"], chamfer=0.003)
top.ring((lx - 0.27, DY, lz + 0.03), (0, 1, 0), 0.016, 0.004, BOLT, 20, 8)

# bocal de reserva do CAD, fechado com flange cego
top.rod((0.89, 0, 4.78), (0.89, 0, 4.885), 0.0445, PRIMER, 28)
top.lathe((0.89, 0, 4.885), (0, 0, 1), [(0, 0), (0, 0.118), (0, 0.118), (0.02, 0.118), (0.02, 0.118), (0.02, 0.066), (0.0235, 0.063), (0.0235, 0.0635), (0.0235, 0.118), (0.0235, 0.118), (0.0435, 0.118), (0.0435, 0.118), (0.0435, 0.0)], PRIMER, 48)
for k in range(8):
    a = math.pi * (k + 0.5) / 4
    top.bolt((0.89 + 0.09 * math.cos(a), 0.09 * math.sin(a), 4.9068), (0, 0, 1), 0.016, 0.0435, BOLT)

# PI-101 com sifão, e PSH-101, no mesmo coletor
px, py = 1.32, -0.42
tap([(px, DY - 0.2, TOP - 0.06), (px, DY - 0.2, 5.02), (px, py, 5.02), (px, py, 5.08)], 0.0107)
loop = [(px + 0.055 * math.sin(a), py + 0.018 * a / (2 * math.pi) * 2 - 0.018, 5.135 - 0.055 * math.cos(a)) for a in (2 * math.pi * k / 28 for k in range(29))]
top.sweep(loop, 0.0107, GALV, 12)
tap([(px, py + 0.018, 5.08), (px, py + 0.018, 5.2), (px, py, 5.24), (px, py, 5.385)], 0.0107)
G = 2.5  # mostrador de 250 mm, o usual em caldeira: lê-se do piso
place("MANOMETRO", "PI-101", (px, py - 0.0325 * G, 5.30 + 0.0895 * G), 90, G)
pointer = bpy.data.objects["PI-101_ponteiro"]
pointer.matrix_world = pointer.matrix_world @ Matrix.Rotation(math.radians(-(-135 + 270 * 10 / 16)) * -1, 4, "X")
tap([(px + 0.35, DY - 0.2, TOP - 0.06), (px + 0.35, DY - 0.2, 5.02), (px + 0.35, py, 5.02), (px + 0.35, py, 5.345)], 0.0107)
place("PRESSOSTATO", "PSH-101", (px + 0.35, py + 0.05, 5.26 + 0.1 * 1.25), 0, 1.25)

# LG-101 e chaves de nível na ponta do tubulão: 0 m de nível em z = 3,57
HEAD = BX1 + 0.05
base = place("VISOR", "LG-101", (2.47, -0.42, 3.57 + 0.6), 0, 1.2)
for s in (-1, 1):
    z = 3.57 + 0.6 + s * 0.392 * 1.2 * 0.98
    top.rod((HEAD, -0.42, z), (2.485, -0.42, z), 0.0135, GALV, 16)
    top.lathe((HEAD + 0.075, -0.42, z), (1, 0, 0), [(0, 0.035), (0.03, 0.035), (0.03, 0.0135)], GALV, 6)
glass = Part("LG-101_fundo")
glass.box((2.47 + 0.1185 * 1.2, -0.42, 3.57 + 0.6), (0.002, 0.024, 0.60), WHITE)
glass.build()
water = Part("LG-101_agua")  # a altura muda com o nível na 14C: escala em Z a partir da origem, que é 0,30 m
water.box((2.47 + 0.1205 * 1.2, -0.42, 3.57 + 0.45), (0.003, 0.022, 0.30), BLUE)
water.build(origin=(2.47 + 0.1205 * 1.2, -0.42, 3.57 + 0.30))
for tag, y, level in (("LSLL-101", 0.10, 0.30), ("LSHH-101", 0.34, 0.90)):
    place("CHAVE_NIVEL", tag, (2.62, y, 3.57 + level - 0.09), -90, 1.15)
    for dz in (0.03, 0.09):
        top.rod((HEAD - 0.02, y, 3.57 + level - 0.09 + dz * 1.15 + 0.03), (2.52, y, 3.57 + level - 0.09 + dz * 1.15 + 0.03), 0.009, GALV, 12)
for dy, z in ((0.0, 4.62), (0.045, 3.80)):  # tomadas do LT-101
    tap([(HEAD - 0.03, 0.22 + dy, z), (2.80, 0.22 + dy, z), (2.80, 0.5 + dy, z), (3.02 + dy, 0.5 + dy, z), (3.02 + dy, 0.58, 4.72)], 0.00635)
tap([(1.5, 0.3, TOP - 0.12), (1.5, 0.3, 5.0), (2.6, 0.3, 5.0), (2.6, 1.17, 5.0), (3.05, 1.17, 5.0), (3.05, 1.13, 4.74)], 0.00635)
top.build()
stands.build()

# --- Painel, na parede esquerda --------------------------------------------------------------------------------
place("PAINEL", "PAINEL", (-9.985, -4.6, 1.6), 90)
wires = Part("PAINEL_eletrodutos")
for k, r in ((-0.18, 0.0165), (-0.06, 0.0165), (0.06, 0.0135), (0.18, 0.0135)):
    wires.rod((-9.87, -4.6 + k, 2.0), (-9.87, -4.6 + k, 3.6), r, GALV, 16)
    wires.lathe((-9.87, -4.6 + k, 2.0), (0, 0, 1), [(0, r + 0.012), (0.018, r + 0.012), (0.018, r)], GALV, 6)
for z in (2.4, 3.1):
    wires.box((-9.95, -4.6, z), (0.12, 0.5, 0.04), GALV)
wires.build()
# fiação: cada borne, disjuntor e módulo ligado à calha mais próxima, em cores de comando
harness = Part("PAINEL_fiacao")
WIRES = [plain(f"fio_{name}", color, 0.45) for name, color in (("azul", "#1F3F73"), ("preto", "#17181A"), ("vermelho", "#8C1F1B"), ("cinza", "#7C8084"), ("branco", "#C9CAC6"))]
XT = -9.934


def jumper(y, z, duct, k, x=XT, r=0.0011):
    """Fio de um terminal em (y, z) até a calha na altura `duct`, com a barriga para fora."""
    way = math.copysign(1, duct - z)
    mid = (z + duct) / 2
    path = [(x - 0.004, y, z), (x + 0.006, y, z + way * 0.006), (x + 0.011, y + 0.001 * ((k * 7) % 5 - 2), mid), (x + 0.003, y + 0.002 * ((k * 5) % 3 - 1), duct - way * 0.004), (x - 0.006, y, duct)]
    harness.sweep(path, r, WIRES[k], 6)


for n in range(61):
    y = -4.780 + 0.006 * n
    jumper(y, 1.366, 1.424, (0, 1, 0, 3, 1)[n % 5])
    jumper(y, 1.311, 1.270, (1, 0, 0, 4, 2)[(n * 3) % 5])
for n, y in enumerate((-4.721, -4.703, -4.686, -4.668, -4.650)):
    jumper(y, 1.868, 1.929, (1, 1, 1, 0, 2)[n], -9.915, 0.0017)
    jumper(y, 1.784, 1.740, (1, 1, 1, 0, 2)[n], -9.915, 0.0017)
for n in range(4):
    jumper(-4.555 + 0.006 * n, 1.866, 1.929, (0, 0, 2, 1)[n], -9.90)
    jumper(-4.555 + 0.006 * n, 1.776, 1.740, (0, 3, 2, 1)[n], -9.90)
    jumper(-4.560 + 0.010 * n, 1.612, 1.704, (1, 1, 1, 0)[n], -9.90, 0.0017)
    jumper(-4.560 + 0.010 * n, 1.541, 1.460, (1, 1, 1, 0)[n], -9.90, 0.0017)
    jumper(-4.480 + 0.008 * n, 1.642, 1.704, (1, 0, 2, 3)[n], -9.90, 0.0014)
for n in range(6):
    jumper(-4.735 + 0.020 * n, 1.508, 1.460, (1, 1, 1, 1, 1, 2)[n], -9.90, 0.0022)
# chicote até a porta, com folga para ela abrir
door = [(-9.94, -4.37, 1.60), (-9.90, -4.345, 1.59), (-9.80, -4.325, 1.54), (-9.72, -4.335, 1.53), (-9.655, -4.39, 1.57), (-9.615, -4.45, 1.63), (-9.60, -4.49, 1.69)]
harness.sweep(door, 0.008, RUBBER, 12)
# corpo da IHM, por dentro da porta aberta a 45°
harness.box((-9.523 - 0.036, -4.503 - 0.036, 1.735), (0.262, 0.05, 0.185), WIRES[1], chamfer=0.006, yaw=-45)
harness.build()

# --- Plaquetas: a tag gravada em inox --------------------------------------------------------------------------
# tag: (x, y, z, de onde pende: y e z do ponto de amarração, ou None se está presa na peça)
TAGS = {
    "P-101": (-7.95, 2.385, 0.17, None), "HV-101": (-7.05, 2.66, 1.33, (WY, WZ - 0.03)), "FV-101": (-5.8, 2.66, 1.33, (WY, WZ - 0.03)), "FT-101": (-4.8, 2.457, 1.02, None),
    "HV-104": (-7.4, -1.655, 1.06, (GY, GZ - 0.044)), "FV-102": (-5.55, -1.655, 1.06, (GY, GZ - 0.044)),
    "HV-102": (6.34, -0.1862, SZ, None), "FT-102": (7.2, -0.383, 0.95, None), "FV-103": (8.92, -0.1862, SZ, None), "HV-103": (3.1, -0.04, 0.76, (0, 0.85)),
    "TB-101": (0.0, -1.043, 3.3, None), "Q-101": (0.55, -1.043, 3.05, None), "PSV-101": (-0.35, -0.142, 5.33, None), "PI-101": (px, py - 0.013, 5.27, None), "PSH-101": (px + 0.35, py - 0.013, 5.16, None),
    "LT-101": (3.05, 0.587, 4.25, None), "PT-101": (3.05, 1.137, 4.25, None),
}
SIDE = {"LG-101": (2.60, -0.535, 4.17), "LSLL-101": (2.689, 0.10, 3.86), "LSHH-101": (2.689, 0.34, 4.46)}  # viradas para a plataforma lateral
plates = Part("PLAQUETAS_chapa")
big = {"TB-101": 2.6, "Q-101": 2.6}


def engrave(tag, x, y, z, k, turn):
    curve = bpy.data.curves.new(f"PLAQUETA_{tag}", "FONT")
    curve.body, curve.size, curve.align_x, curve.align_y, curve.resolution_u = tag, 0.026 * k, "CENTER", "CENTER", 3
    text = bpy.data.objects.new(f"PLAQUETA_{tag}", curve)
    text.location, text.rotation_euler = (x, y, z), (math.pi / 2, 0, turn)
    curve.materials.append(INK)
    scene.collection.objects.link(text)


for tag, (x, y, z, hang) in TAGS.items():
    k = big.get(tag, 1.0)
    plates.box((x, y, z), (0.13 * k, 0.0015, 0.042 * k), INOX)
    for s in (-1, 1):
        plates.lathe((x + s * 0.058 * k, y - 0.0008, z), (0, -1, 0), [(0, 0.003 * k), (0.0015, 0.0025 * k), (0.002, 0)], BOLT, 10)
        if hang:  # arame até o tubo
            plates.rod((x + s * 0.058, y, z + 0.012), (x + s * 0.02, hang[0], hang[1]), 0.0009, BOLT, 6)
    engrave(tag, x, y - 0.0011, z, k, 0)
for tag, (x, y, z) in SIDE.items():
    plates.box((x, y, z), (0.0015, 0.13, 0.042), INOX)
    engrave(tag, x + 0.0011, y, z, 1.0, math.pi / 2)
plates.build()

# Toda malha precisa do atributo de sujeira: branco onde ela não foi calculada.
for mesh in bpy.data.meshes:
    if "Color" not in mesh.color_attributes and mesh.vertices:
        layer = mesh.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
        layer.data.foreach_set("color", np.ones(len(mesh.vertices) * 4, np.float32))
count = sum(len(p.vertices) - 2 for o in scene.objects if o.type == "MESH" for p in o.data.polygons)
print("PLANTA", len(scene.objects), "objetos", count, "triângulos")
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(Path(sys.argv[sys.argv.index("--") + 1]).resolve()), compress=True)
