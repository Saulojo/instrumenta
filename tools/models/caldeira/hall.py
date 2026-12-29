"""Casa de caldeira (Etapa 14B): galpão, tubulação e plataforma, em medidas de norma.

blender --background --factory-startup --python tools/models/caldeira/hall.py -- saida.blend

Com PLANT_HALL=classico, o prédio é o do building_classic.py; tubulação e plataforma são as mesmas.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from caldeira.common import *  # noqa: E402, F403

if MODERN:
    from caldeira.building_modern import stripes  # noqa: E402
else:
    from caldeira.building_classic import stripes  # noqa: E402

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
