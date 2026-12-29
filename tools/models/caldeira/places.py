"""Colisões (`COL_`) e lugares (`VISTA_` e `ALVO_`) da casa de caldeira. O site.py os põe; para mudá-los sem gravar a luz de
novo:

blender -b caldeira/caldeira.blend --python-exit-code 1 --python caldeira/places.py
"""

import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from caldeira.sizes import EAVE, MODERN, ROOM, ROOM_DOOR, X0, Y0, Y1  # noqa: E402

PZ = 3.7  # piso da plataforma
VIEWS = {
    "inicio": ((-7.6, -6.1, 0), (0.4, 0.2, 2.3)),
    "TB-101": ((-1.2, -2.3, PZ), (0.6, 0, 4.9)),
    "Q-101": ((-5.0, -4.4, 0), (-3.1, 0.3, 1.5)),
    "P-101": ((-6.8, 1.0, 0), (-8.0, 2.7, 0.7)),
    "HV-101": ((-7.2, 1.5, 0), (-7.2, 2.7, 1.55)),
    "FV-101": ((-6.0, 1.4, 0), (-6.0, 2.7, 1.6)),
    "FT-101": ((-4.7, 1.2, 0), (-4.8, 2.45, 1.3)),
    "HV-104": ((-7.6, -2.9, 0), (-7.6, -1.6, 1.4)),
    "FV-102": ((-5.7, -3.0, 0), (-5.75, -1.6, 1.45)),
    "HV-103": ((4.2, -1.0, 0), (2.85, 0, 0.9)),
    "HV-102": ((5.9, 1.7, 0), (5.9, 0, 1.6)),
    "FT-102": ((7.2, -1.7, 0), (7.2, -0.3, 1.3)),
    "FV-103": ((8.6, 1.7, 0), (8.4, 0, 1.75)),
    "LG-101": ((3.45, -0.62, PZ), (2.65, -0.45, 4.2)),
    "LT-101": ((3.15, -0.75, PZ), (3.05, 0.5, 4.75)),
    "PT-101": ((3.55, 0.0, PZ), (3.05, 1.05, 4.75)),
    "PI-101": ((1.4, -2.3, PZ), (1.45, -0.4, 5.4)),
    "PSV-101": ((-1.3, -2.3, PZ), (-0.35, 0, 5.4)),
    "PAINEL": ((-8.3, -5.0, 0), (-9.85, -4.5, 1.55)),
}


def solid(name, corners, faces):
    mesh = bpy.data.meshes.new(f"COL_{name}")
    mesh.from_pydata(corners, [], faces)
    # Todas as faces para fora: o Babylon só para quem anda nas faces viradas para a pessoa.
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    bpy.context.scene.collection.objects.link(bpy.data.objects.new(f"COL_{name}", mesh))


def collide(name, center, size):
    x, y, z = ([c - s / 2, c + s / 2] for c, s in zip(center, size))
    solid(name, [(x[i], y[j], z[k]) for i, j, k in ((0, 0, 0), (1, 0, 0), (1, 1, 0), (0, 1, 0), (0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1))], [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])


def around(name, tag, pad=0.05, floor=True):
    """Caixa em volta das peças de um equipamento, até o chão."""
    points = [o.matrix_world @ Vector(c) for o in bpy.context.scene.objects if o.type == "MESH" and o.name.startswith(tag) for c in o.bound_box]
    low, high = ([f(p[i] for p in points) + s * pad for i in range(3)] for f, s in ((min, -1), (max, 1)))
    low[2] = 0 if floor else low[2]
    collide(name, [(a + b) / 2 for a, b in zip(low, high)], [b - a for a, b in zip(low, high)])


def place_all():
    """Tira as colisões e os lugares que houver e põe os daqui."""
    for o in list(bpy.data.objects):
        if o.name.startswith(("COL_", "VISTA_", "ALVO_")):
            bpy.data.objects.remove(o)
    middle, depth, top = (Y0 + Y1) / 2, Y1 - Y0, EAVE + 0.4
    collide("piso", (0, middle, -0.5), (22, depth + 2, 1.0))
    for name, center, size in (("fundo", (0, Y1 + 0.5, top / 2), (20.4, 1, top)), ("frente", (0, Y0 - 0.5, top / 2), (20.4, 1, top)), ("esquerda", (-10.5, middle, top / 2), (1, depth, top)), ("direita", (10.45, middle, top / 2), (1, depth, top))):
        collide(f"parede_{name}", center, size)
    if MODERN:  # sala de controle: vidros, mesa e cadeira; entra-se pela porta aberta
        rx, ry, rh = ROOM
        for name, x0, x1 in (("a", X0, ROOM_DOOR[0]), ("b", ROOM_DOOR[1], rx)):
            collide(f"sala_{name}", ((x0 + x1) / 2, ry + 0.02, rh / 2), (x1 - x0, 0.18, rh))
        collide("sala_lado", (rx, (Y0 + ry) / 2, rh / 2), (0.1, ry - Y0, rh))
        collide("sala_mesa", (-8.2, -7.4, 0.7), (2.65, 0.9, 1.4))
        collide("sala_cadeira", (-8.0, -8.25, 0.6), (0.55, 0.6, 1.2))
    # Mais alta que a caldeira: ninguém anda sobre o teto dela.
    collide("fornalha", (0, 0.65, 2.5), (4.9, 3.75, 5.0))
    collide("tubulao", (0, -0.04, 4.2), (5.2, 1.4, 1.9))
    around("queimador", "Q-101_queimador")
    around("bomba", "P-101")
    collide("linha_agua", (-5.8, 2.7, 0.95), (5.3, 0.3, 1.9))
    collide("FT-101", (-4.8, 2.45, 0.75), (0.3, 0.3, 1.5))
    collide("linha_vapor", (7.2, 0, 1.0), (5.4, 0.5, 2.0))
    collide("FT-102", (7.2, -0.38, 0.75), (0.3, 0.3, 1.5))
    collide("linha_gas", (-6.1, -1.6, 0.95), (7.7, 0.45, 1.9))
    collide("purga", (2.9, 0, 0.6), (1.3, 0.4, 1.2))
    collide("purga_piso", (3.45, 1.8, 0.12), (0.15, 3.6, 0.24))
    collide("painel", (-9.65, -4.6, 1.05), (0.7, 1.2, 2.1))
    collide("instrumentos", (3.05, 0.87, PZ + 0.65), (0.25, 0.95, 1.3))
    collide("visor", (2.6, -0.02, PZ + 0.7), (0.32, 1.2, 1.4))
    collide("plataforma_frente", (0.55, -2.31, PZ - 0.15), (6.7, 1.18, 0.3))
    collide("plataforma_lado", (3.31, -0.11, PZ - 0.15), (1.18, 3.22, 0.3))
    # Guarda-corpos e corrimãos param até acima da cabeça: com menos, pulando se passa por cima.
    for name, (ax, ay), (bx, by) in (("frente", (-2.76, -2.86), (3.86, -2.86)), ("caldeira", (-2.76, -1.76), (2.76, -1.76)), ("costado", (2.76, -1.76), (2.76, -0.75)), ("ponta", (-2.76, -2.86), (-2.76, -1.76)), ("lado", (3.86, -1.76), (3.86, 1.46)), ("fundo", (2.76, 1.46), (3.86, 1.46))):
        collide(f"guarda_{name}", ((ax + bx) / 2, (ay + by) / 2, PZ + 1.2), (abs(bx - ax) + 0.1, abs(by - ay) + 0.1, 2.4))
    collide("costado_aberto", (2.76, 0.35, PZ + 1.2), (0.1, 2.2, 2.4))
    for k, (x, y) in enumerate(((-2.7, -2.8), (0.55, -2.8), (3.8, -2.8), (-2.7, -1.82), (3.8, 1.4), (2.82, 1.4))):
        collide(f"pe_{k}", (x, y, 1.7), (0.18, 0.18, 3.4))
    # Escada: rampa no lugar dos degraus, para subir sem solavancos.
    slab = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    foot = 3.9 + 4.4
    solid("escada", [(x, y, z) for y in (-2.9, -1.82) for x, z in ((3.85, PZ), (foot + 0.05, 0), (foot + 0.05, -0.2), (3.85, PZ - 0.25))], slab)
    for name, y in (("a", -2.88), ("b", -1.84)):
        solid(f"corrimao_{name}", [(x, y + dy, z) for dy in (-0.06, 0.06) for x, z in ((3.9, PZ - 0.25), (foot, -0.25), (foot, 2.4), (3.9, PZ + 2.4))], slab)
    # Debaixo dela, onde ninguém cabe em pé, é fechado até o chão: sem isto, a pessoa entra de lado e fica presa.
    low = 5.4
    high = PZ * (foot - low) / (foot - 3.9)
    solid("vao_escada", [(x, y, z) for y in (-2.96, -1.76) for x, z in ((low, 0), (foot, 0), (low, high))], [(0, 1, 2), (3, 5, 4), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)])
    places = VIEWS | ({"SALA": ((-6.7, -7.7, 0), (-7.75, -8.95, 1.7))} if MODERN else {})
    for name, points in places.items():
        for kind, place in zip(("VISTA", "ALVO"), points):
            marker = bpy.data.objects.new(f"{kind}_{name}", None)
            marker.location = place
            bpy.context.scene.collection.objects.link(marker)


if __name__ == "__main__":
    place_all()
    bpy.ops.outliner.orphans_purge(do_recursive=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_mainfile(compress=True)
