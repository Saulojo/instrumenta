"""Equipamentos da caldeira a partir do CAD convertido (sources/work/cad): reduz, tira marcas, separa o que se move e põe
materiais. Sai um .blend com uma coleção por equipamento, com a origem no centro da conexão.

blender -b --factory-startup --python caldeira/equipment.py -- sources/work/equipamentos.blend
"""

import math
import os
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from cad_mesh import apply_normals, reduce  # noqa: E402
from caldeira.panel import interior, zones  # noqa: E402
from panel_labels import uv  # noqa: E402
from surfaces import bare, paint, picture, plain  # noqa: E402

CAD = ROOT / "sources" / "work" / "cad"
LIGHT = os.environ.get("MODEL_LIGHT") == "1"  # versão do site
bpy.ops.wm.read_factory_settings(use_empty=True)

M = {
    "ferro": paint("ferro_cinza", "#5C6468", 0.5, wear=0.7, contrast=1.3, rough=0.05, strength=1.2),
    "aco_fundido": bare("aco_fundido", "#8E9190", 0.8, 0.46, 0.35, contrast=0.4, strength=0.3),
    "atuador": bare("tinta_atuador", "#2A6650", 0.0, 0.4, 0.8, contrast=0.12, strength=0.04),
    "preto": paint("tinta_preta", "#23272A", 0.6, wear=0.7, contrast=1.2, rough=0.05),
    "grafite": paint("tinta_grafite", "#454C52", 0.8, wear=0.6, contrast=1.0),
    "azul_queimador": bare("tinta_queimador", "#2C567A", 0.0, 0.34, 1.2, contrast=0.10, strength=0.03),
    "vermelho": paint("tinta_volante", "#9C1F19", 0.4, wear=0.8, contrast=0.9),
    "laranja": paint("tinta_laranja", "#C9640F", 0.5, wear=0.2, contrast=0.6),
    "amarelo": paint("tinta_alavanca", "#D2A017", 0.4, wear=0.6, contrast=0.8),
    "ral7035": paint("chapa_ral7035", "#B4B8B3", 2.4, "container_side", 0.0, contrast=1.2, strength=0.12),
    "aluminio": bare("aluminio_fundido", "#AEB2B3", 0.85, 0.44, 0.4, contrast=0.16, strength=0.1),
    "inox": bare("inox", "#B4B7B7", 1.0, 0.24, 0.4, contrast=0.5, strength=0.08),
    "zincado": bare("parafuso_zincado", "#A4A6A3", 0.95, 0.36, 0.2, contrast=0.25),
    "haste": bare("haste_polida", "#C3C5C4", 1.0, 0.15, 0.3, contrast=0.4, strength=0.05),
    "latao": bare("latao", "#7E6A45", 0.9, 0.52, 0.35, contrast=0.35, strength=0.08),
    "cobre": bare("cobre", "#9C5B3C", 1.0, 0.36, 0.2, contrast=0.9, strength=0.1),
    "pvc": bare("pvc_cinza", "#8F9391", 0.0, 0.55, 0.4, contrast=0.3, strength=0.1),
    "plastico_claro": bare("plastico_claro", "#C6C7C1", 0.0, 0.48, 0.3, contrast=0.25, strength=0.08),
    "plastico_preto": bare("plastico_preto", "#1D1F21", 0.0, 0.42, 0.3, contrast=0.4, strength=0.1),
    "plastico_verde": bare("plastico_verde", "#3F7A3D", 0.0, 0.5, 0.3, contrast=0.3, strength=0.08),
    "plastico_vermelho": bare("plastico_vermelho", "#A51E1A", 0.0, 0.35, 0.3, contrast=0.25, strength=0.06),
    "plastico_amarelo": bare("plastico_amarelo", "#D8AE1E", 0.0, 0.42, 0.3, contrast=0.25, strength=0.06),
    "etiquetas": picture("etiquetas_quadro", ROOT / "sources" / "work" / "etiquetas_quadro.png", 0.42),
    "calha": bare("calha_pvc", "#B4B9B8", 0.0, 0.5, 0.5, contrast=0.08, strength=0.03),
    "borne": bare("borne_cinza", "#9A9F9D", 0.0, 0.45, 0.5, contrast=0.06, strength=0.02),
    "borne_azul": bare("borne_azul", "#2C5C9C", 0.0, 0.45, 0.5, contrast=0.06, strength=0.02),
    "borne_terra": bare("borne_terra", "#5E9A2E", 0.0, 0.45, 0.5, contrast=0.06, strength=0.02),
    "rele": bare("rele_vermelho", "#8E1A1C", 0.0, 0.4, 0.5, contrast=0.06, strength=0.02),
    "inversor": bare("caixa_grafite", "#33393D", 0.0, 0.48, 0.5, contrast=0.08, strength=0.04),
    "inversor_frente": bare("caixa_cinza", "#9AA0A3", 0.0, 0.45, 0.5, contrast=0.06, strength=0.02),
    "fonte_cinza": bare("fonte_aluminio", "#BFC4C6", 0.35, 0.42, 0.5, contrast=0.08, strength=0.03),
    "sinal_verde": plain("lente_verde", "#2FBF5B", 0.2, emission=1.2),
    "mostrador": picture("mostrador_pi101", ROOT / "sources" / "work" / "mostrador.png", 0.5),
    "mostrador_ar": picture("mostrador_ar", ROOT / "sources" / "work" / "mostrador_ar.png", 0.4),
    "tela": picture("tela_ihm", ROOT / "sources" / "work" / "ihm.png", emission=0.55),
    "agua": plain("agua_visor", "#7FA9B8", 0.03, transmission=0.6),
    "vidro": plain("vidro_mostrador", "#E9EFEF", 0.05, alpha=0.12),
}


def load(name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(CAD / f"{name}.glb"))
    new = [o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()
    parts = [o for o in new if o.type == "MESH"]
    for o in parts:
        matrix = o.matrix_world.copy()
        if o.data.users > 1:
            o.data = o.data.copy()
        o.parent = None
        o.data.transform(matrix)
        o.matrix_world = Matrix()
        for attribute in [a.name for a in o.data.color_attributes]:
            o.data.color_attributes.remove(o.data.color_attributes[attribute])
    for o in new:
        if o.type != "MESH":
            bpy.data.objects.remove(o)
    return parts


def weld(o, distance=2e-5):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=distance)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-7)
    bm.to_mesh(o.data)
    bm.free()


def islands(o):
    """Separa em peças soltas."""
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    before = set(bpy.data.objects)
    bpy.ops.mesh.separate(type="LOOSE")
    return [o] + [x for x in bpy.data.objects if x not in before]


def bounds(o):
    c = np.empty(len(o.data.vertices) * 3)
    o.data.vertices.foreach_get("co", c)
    c = c.reshape(-1, 3)
    return c.min(0) * 1000, c.max(0) * 1000


def erase(parts):
    for o in parts:
        bpy.data.objects.remove(o)


def finish(collection, name, parts, material, triangles, sharp=35, dirt=0.75, uv_scale=1.0):
    """Junta, reduz, suaviza, mapeia e suja uma parte do equipamento."""
    if LIGHT:
        triangles = min(triangles, max(100, round(triangles * 0.85)))
    if not parts:
        raise SystemExit(f"{collection}/{name}: nenhuma peça")
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    o = parts[0]
    bpy.context.view_layer.objects.active = o
    if len(parts) > 1:
        bpy.ops.object.join()
    weld(o)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(1.5), verts=bm.verts, edges=bm.edges)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    reduce(o, triangles, sharp)
    o.data.materials.clear()
    o.data.materials.append(M[material])
    box_uv(o, M[material]["tile"] * uv_scale or 1.0)
    soil(o, dirt)
    apply_normals(o)
    o.name = o.data.name = name
    for c in o.users_collection:
        c.objects.unlink(o)
    group = bpy.data.collections.get(collection) or bpy.data.collections.new(collection)
    if collection not in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.link(group)
    group.objects.link(o)
    return o


def finish_zones(collection, name, o, kind, budget, flatten=0.0):
    """Peça do quadro: tira o relevo dos lados (marcas), reduz pouco e pinta cada região (`zones`), sem sujeira."""
    low, high = bounds(o)
    if flatten:
        for v in o.data.vertices:
            for side in (low[0], high[0]):
                if abs(v.co.x * 1000 - side) < flatten:
                    v.co.x = side / 1000
    weld(o)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(1), verts=bm.verts, edges=bm.edges)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    reduce(o, budget, 30)
    materials, rule = zones(kind)
    o.data.materials.clear()
    for key in materials:
        o.data.materials.append(M[key])
    for p in o.data.polygons:
        c = p.center * 1000
        p.material_index = rule(c.y - low[1], c.x - low[0], c.z - low[2], p.normal)
    box_uv(o, 0.5)
    apply_normals(o)
    adopt(o, collection, name)


def adopt(o, collection, name=None):
    if name:
        o.name = o.data.name = name
    for c in list(o.users_collection):
        c.objects.unlink(o)
    bpy.data.collections[collection].objects.link(o)


def box_uv(o, tile):
    me = o.data
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    index = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get("vertex_index", index)
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)[index]
    normal, total = np.empty(len(me.polygons) * 3), np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get("normal", normal)
    me.polygons.foreach_get("loop_total", total)
    axis = np.repeat(np.abs(normal.reshape(-1, 3)).argmax(1), total)[:, None]
    uv = np.where(axis == 2, co[:, [0, 1]], np.where(axis == 1, co[:, [0, 2]], co[:, [1, 2]])) / tile
    me.uv_layers.new(name="UVMap").uv.foreach_set("vector", uv.astype(np.float32).ravel())


def soil(o, strength):
    """Escurece os cantos (peso dos ângulos côncavos em volta de cada vértice) e guarda por vértice."""
    me, n = o.data, len(o.data.vertices)
    co, no = np.empty(n * 3), np.empty(n * 3)
    me.vertices.foreach_get("co", co)
    me.vertices.foreach_get("normal", no)
    co, no = co.reshape(-1, 3), no.reshape(-1, 3)
    e = np.empty(len(me.edges) * 2, np.int64)
    me.edges.foreach_get("vertices", e)
    e = e.reshape(-1, 2)
    d = co[e[:, 1]] - co[e[:, 0]]
    d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-12)
    # Aresta comprida é chapa lisa: a sujeira de um canto não se espalha por ela.
    near = np.clip(0.02 / np.maximum(np.linalg.norm(co[e[:, 1]] - co[e[:, 0]], axis=1), 1e-9), 0, 1)
    hollow, count = np.zeros(n), np.zeros(n)
    np.add.at(hollow, e[:, 0], (d * no[e[:, 0]]).sum(1) * near)
    np.add.at(hollow, e[:, 1], (-d * no[e[:, 1]]).sum(1) * near)
    np.add.at(count, e.ravel(), 1)
    hollow = np.clip(hollow / np.maximum(count, 1), -0.3, 0.6)
    for _ in range(2):  # espalha para os vizinhos
        total = np.zeros(n)
        np.add.at(total, e[:, 0], hollow[e[:, 1]])
        np.add.at(total, e[:, 1], hollow[e[:, 0]])
        hollow = 0.5 * hollow + 0.5 * total / np.maximum(count, 1)
    value = np.clip(1 - strength * np.clip(hollow / 0.35, 0, 1), 0.2, 1)
    layer = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    layer.data.foreach_set("color", np.column_stack([value, value * 0.985, value * 0.96, np.ones(n)]).astype(np.float32).ravel())


def move(parts, offset, scale=1.0):
    for o in parts:
        o.data.transform(Matrix.Scale(scale, 4) @ Matrix.Translation(-Vector(offset)))


def control_valve():
    [o] = load("valvula-controle")
    o.data.transform(Matrix.Scale(0.001, 4))  # o IGES veio mil vezes maior
    for v in o.data.vertices:  # rebaixa a marca em relevo até o pescoço do corpo, que é redondo (raio de 120 mm)
        radius = math.hypot(v.co.x, v.co.y)
        if 0.1201 < radius < 0.1225 and 0.098 < v.co.z < 0.18 and v.co.y > 0.08 and abs(v.co.x) < 0.09:
            v.co.x, v.co.y = v.co.x * 0.12 / radius, v.co.y * 0.12 / radius
        if -0.054 < v.co.x < 0.002 and 0.2259 < v.co.y < 0.2272 and 0.596 < v.co.z < 0.614:  # a da plaqueta do posicionador
            v.co.y = 0.226
    weld(o)
    groups = {k: [] for k in ("corpo", "castelo", "haste", "atuador", "posicionador", "regulador", "relogios", "tubo", "parafusos", "fora")}
    for p in islands(o):
        lo, hi = bounds(p)
        c, size = (lo + hi) / 2, hi - lo
        if hi[0] > 290 or lo[0] < -290 or (size.max() < 46 and abs(size[2] - 10) < 1 and c[1] > 165):
            key = "fora"  # prisioneiros da linha (a tubulação traz os dela) e o nome do fabricante
        elif lo[2] > 740 and size.max() < 130 and hi[2] < 950 and abs(c[0]) < 5 and abs(c[1]) < 5:
            key = "fora"  # mola e pratos dentro do cilindro
        elif abs(c[0]) < 30 and abs(c[1]) < 60 and lo[2] >= 60 and 300 < size[2] and size[0] < 230:
            key = "haste" if size[0] < 120 else "fora"
        elif 555 < lo[2] < 562 and size[2] < 50 and size[0] > 100:
            key = "haste"
        elif len(p.data.polygons) > 30000 and lo[2] < 0 or size[2] > 150 and hi[2] < 300:
            key = "corpo"
        elif lo[2] > 950 and size[0] > 300 or len(p.data.polygons) > 30000:
            key = "atuador"
        elif 160 < lo[2] and hi[2] < 380 and size[0] > 120:
            key = "castelo"
        elif c[1] > 180 and c[0] < -125 and size[1] > 30:
            key = "relogios"
        elif c[0] < -190 and c[1] > 120:
            key = "regulador"
        elif size[2] > 350 and c[0] < -140:
            key = "tubo"
        elif c[1] > 95 and 430 < c[2] < 760 and size.max() > 40:
            key = "posicionador"
        else:
            key = "parafusos"
        groups[key].append(p)
    print("válvula de controle", {k: len(v) for k, v in groups.items()})
    erase(groups.pop("fora"))
    spec = {"corpo": ("aco_fundido", 9000), "castelo": ("aco_fundido", 2500), "haste": ("haste", 1500), "atuador": ("atuador", 14000), "posicionador": ("aluminio", 7000), "regulador": ("grafite", 5000), "relogios": ("inox", 4000), "tubo": ("cobre", 900), "parafusos": ("zincado", 8000)}
    for key, parts in groups.items():
        if parts:
            finish("VALVULA_CONTROLE", f"VC_{key}", parts, *spec[key])
    # os três manômetros do posicionador: suprimento, sinal e saída
    points = np.array([v.co for v in bpy.data.objects["VC_relogios"].data.vertices])
    low, high = points.min(0), points.max(0)
    for k in range(3):
        z = low[2] + (high[2] - low[2]) * (2 * k + 1) / 6
        disc("VALVULA_CONTROLE", f"VC_mostrador{k}", Vector(((low[0] + high[0]) / 2, high[1] + 0.0008, z)), (high[2] - low[2]) / 6 * 0.84, "mostrador_ar", front="Y")


def gate_valve():
    parts = load("valvula-manual")
    main = next(o for o in parts if o.name.startswith("IT-GV"))
    others = [o for o in parts if o is not main]
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = main
    main.select_set(True)
    before = set(bpy.data.objects)
    bpy.ops.mesh.separate(type="MATERIAL")
    pieces = [main] + [o for o in bpy.data.objects if o not in before]
    for p in pieces:
        print("   manual", len(p.data.polygons), *[b.round() for b in bounds(p)])
    groups = {"corpo": [], "volante": [], "haste": [], "parafusos": others}
    for p in [q for piece in pieces for q in (weld(piece), islands(piece))[1]]:
        lo, hi = bounds(p)
        size = hi - lo
        if lo[2] > 240 and size[0] > 150:
            groups["volante"].append(p)
        elif size[0] < 45 and size[1] < 45 and size[2] > 200:
            groups["haste"].append(p)
        else:
            groups["corpo"].append(p)
    print("válvula manual", {k: len(v) for k, v in groups.items()})
    move([o for g in groups.values() for o in g], (0.009, 0, -0.2175))
    spec = {"corpo": ("ferro", 13000), "volante": ("vermelho", 3500), "haste": ("haste", 900), "parafusos": ("zincado", 7000)}
    for key, members in groups.items():
        if members:
            finish("VALVULA_MANUAL", f"VM_{key}", members, *spec[key])


def relief_valve():
    [o] = load("valvula-alivio")
    weld(o)
    groups = {"corpo": [], "castelo": [], "parafusos": []}
    for p in islands(o):
        lo, hi = bounds(p)
        groups["parafusos" if (hi - lo).max() < 70 else "castelo" if lo[2] > 60 else "corpo"].append(p)
    print("alívio", {k: len(v) for k, v in groups.items()})
    for key, material, count in (("corpo", "ferro", 11000), ("castelo", "ferro", 5000), ("parafusos", "zincado", 4000)):
        if groups[key]:
            finish("ALIVIO", f"PSV_{key}", groups[key], material, count)


def burner():
    parts = {o.name.split(".")[0]: o for o in load("queimador")}
    cover = parts["NAUO4"]
    weld(cover)
    keep, brand = [], []
    for p in islands(cover):
        lo, hi = bounds(p)
        (brand if (hi - lo).max() < 45 and len(p.data.polygons) < 900 else keep).append(p)
    print("queimador: peças da capa", len(keep), "letras fora", len(brand))
    erase(brand)
    finish("QUEIMADOR", "QB_capa", keep, "azul_queimador", 7000)
    finish("QUEIMADOR", "QB_base", [parts["NAUO3"]], "aluminio", 4000)
    finish("QUEIMADOR", "QB_cabeca", [parts["NAUO1"]], "aluminio", 4500)
    finish("QUEIMADOR", "QB_tubo_chama", [parts["NAUO2"]], "aco_fundido", 800)


def gas_train():
    parts = load("rampa-gas")
    groups = {k: [] for k in ("valvulas", "alavancas", "tubos", "bloco", "solenoides", "pressostatos", "linha", "relogio", "conexoes", "modulacao")}
    drop = []
    for o in parts:
        n = o.name
        lo, _ = bounds(o)
        if lo[1] < -800:
            drop.append(o)
        elif n.startswith("3 ball"):
            groups["valvulas"].append(o)
        elif n.startswith(("44615K127",)):
            groups["tubos"].append(o)
        elif n.startswith("VGD20"):
            groups["bloco"].append(o)
        elif n.startswith("SKP"):
            groups["solenoides"].append(o)
        elif "SWITCH" in n:
            groups["pressostatos"].append(o)
        elif n.startswith("Sensor"):
            groups["linha"].append(o)
        elif n.startswith("User"):
            groups["relogio"].append(o)
        elif n.startswith("BV-Pak"):
            groups["modulacao"].append(o)
        else:
            groups["conexoes"].append(o)
    erase(drop)
    everything = [o for g in groups.values() for o in g]
    turn = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))  # as solenoides ficam para cima
    for o in everything:
        o.data.transform(turn @ Matrix.Translation((0, 0.0105, -0.0445)))
    for o in list(groups["valvulas"]):
        # a alavanca é da mesma peça que o corpo: sai pela posição, para ter outra cor
        lever = o.copy()
        lever.data = o.data.copy()
        bpy.context.scene.collection.objects.link(lever)
        for piece, outside in ((o, False), (lever, True)):
            bm = bmesh.new()
            bm.from_mesh(piece.data)
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if (max(v.co.y for v in f.verts) < -0.066) != outside], context="FACES")
            bm.to_mesh(piece.data)
            bm.free()
        groups["alavancas"].append(lever)
    print("rampa", {k: len(v) for k, v in groups.items()})
    spec = {"valvulas": ("latao", 17000), "alavancas": ("amarelo", 5000), "tubos": ("preto", 5000), "bloco": ("aluminio", 9000), "solenoides": ("grafite", 8000), "pressostatos": ("plastico_preto", 3500), "linha": ("inox", 1500), "relogio": ("inox", 3000), "conexoes": ("zincado", 4000), "modulacao": ("grafite", 7000)}
    for key, members in groups.items():
        if members:
            finish("RAMPA", f"RG_{key}", members, *spec[key])


def level_gauge():
    [o] = load("visor-nivel")
    weld(o)
    pieces = islands(o)
    # Alonga o meio: o corpo estica, e grampos, porcas e válvulas só mudam de lugar.
    low, high = bounds(o)
    limits = [bounds(p) for p in pieces]
    middle = (min(b[0][2] for b in limits) + max(b[1][2] for b in limits)) / 2
    factor = 2.35
    for p, (lo, hi) in zip(pieces, limits):
        c = (lo[2] + hi[2]) / 2
        half = 135.0

        def stretched(z):
            return middle + max(-half, min(half, z - middle)) * factor + (z - middle - max(-half, min(half, z - middle)))

        z = np.empty(len(p.data.vertices) * 3)
        p.data.vertices.foreach_get("co", z)
        z = z.reshape(-1, 3)
        if hi[2] - lo[2] > 150:
            z[:, 2] = [stretched(v * 1000) / 1000 for v in z[:, 2]]
        else:
            z[:, 2] += (stretched(c) - c) / 1000
        p.data.vertices.foreach_set("co", z.ravel())
        p.data.update()
    groups = {"corpo": [], "placa": [], "vidro": [], "parafusos": [], "volantes": [], "conexoes": []}
    for p in pieces:
        lo, hi = bounds(p)
        size = hi - lo
        if size[2] > 450 and size[1] < 32 and lo[0] > 10:
            groups["vidro"].append(p)
        elif size[2] > 300:
            groups["placa" if size[0] < 30 and size[1] > 40 else "corpo"].append(p)
        elif size[2] < 20 and size[0] < 90 and size[1] < 90 and abs((lo[2] + hi[2]) / 2 - middle) < 340 and abs((lo[2] + hi[2]) / 2 - middle) < 330:
            groups["parafusos"].append(p)
        elif lo[0] > 70 and size[1] > 52:
            groups["volantes"].append(p)
        else:
            groups["conexoes"].append(p)
    everything = [p for g in groups.values() for p in g]
    lows, highs = np.min([bounds(p)[0] for p in everything], 0), np.max([bounds(p)[1] for p in everything], 0)
    print("visor", {k: len(v) for k, v in groups.items()}, lows.round(), highs.round())
    for g in ("placa", "corpo"):
        for p in groups[g]:
            print("   ", g, *[b.round() for b in bounds(p)])
    move(everything, (lows[0] / 1000, (lows[1] + highs[1]) / 2000, middle / 1000))
    spec = {"corpo": ("aco_fundido", 2500), "placa": ("preto", 2000), "vidro": ("vidro", 300), "parafusos": ("zincado", 6000), "volantes": ("vermelho", 2000), "conexoes": ("aco_fundido", 6000)}
    for key, members in groups.items():
        if members:
            finish("VISOR", f"LG_{key}", members, *spec[key])


def pressure_switch():
    [o] = load("pressostato")
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    before = set(bpy.data.objects)
    bpy.ops.mesh.separate(type="MATERIAL")
    pieces = [o] + [p for p in bpy.data.objects if p not in before]
    groups = {"preta": [], "tampa": []}
    for p in pieces:
        m = p.data.materials[0]
        color = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value
        groups["preta" if sum(color[:3]) < 0.25 else "tampa"].append(p)
    print("pressostato", {k: len(v) for k, v in groups.items()})
    if groups["preta"]:
        finish("PRESSOSTATO", "PSH_base", groups["preta"], "plastico_preto", 5000)
    finish("PRESSOSTATO", "PSH_tampa", groups["tampa"], "plastico_claro", 5000)


def level_switch():
    parts = load("chave-nivel")
    named = {o.name.split(".")[0]: o for o in parts}
    head = named.pop("NAUO3")
    clamp = [named.pop(k) for k in list(named) if int(k[4:]) >= 13]
    weld(head)
    cap, box = [], []
    for p in islands(head):
        lo, hi = bounds(p)
        (cap if lo[2] > 270 or (hi - lo).max() < 45 else box).append(p)
    bolts = [named.pop(k) for k in ("NAUO4", "NAUO5", "NAUO6", "NAUO7", "NAUO8", "NAUO9", "NAUO10", "NAUO11")]
    erase(clamp)
    everything = [*cap, *box, *bolts, *named.values()]
    move(everything, (0.0905, -0.1155, 0.0))
    print("chave de nível", len(cap), len(box), {k: [b.round() for b in bounds(o)] for k, o in named.items()})
    finish("CHAVE_NIVEL", "LS_camara", list(named.values()), "inox", 7000)
    finish("CHAVE_NIVEL", "LS_cabecote", box, "laranja", 2500)
    if cap:
        finish("CHAVE_NIVEL", "LS_tampa", cap, "plastico_preto", 2500)
    finish("CHAVE_NIVEL", "LS_parafusos", bolts, "zincado", 2500)


def pressure_gauge():
    [o] = load("manometro")
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_area() > 0.003], context="FACES")  # planos de construção
    bm.to_mesh(o.data)
    bm.free()
    weld(o)
    pieces = islands(o)
    keep = [p for p in pieces if (bounds(p)[1] - bounds(p)[0]).max() > 20 and bounds(p)[0][0] < 7.9 or bounds(p)[0][0] > 12]
    erase([p for p in pieces if p not in keep])  # ponteiro, números e letras do modelo saem
    finish("MANOMETRO", "PI_corpo", keep, "inox", 9000)
    disc("MANOMETRO", "PI_mostrador", Vector((0.0092, 0, 0)), 0.0445, "mostrador")
    disc("MANOMETRO", "PI_vidro", Vector((0.0035, 0, 0)), 0.0455, "vidro")
    # Ponteiro à parte, com a origem no eixo: 0 aponta para −135° do alto, e cada bar vale 270/16 graus.
    outline = [(-0.0012, 0.036), (0.0012, 0.036), (0.0022, 0), (0.003, -0.014), (-0.003, -0.014), (-0.0022, 0)]
    mesh = bpy.data.meshes.new("PI_ponteiro")
    mesh.from_pydata([(x, y, z) for x in (0.0074, 0.0080) for y, z in outline], [], [(5, 4, 3, 2, 1, 0), (6, 7, 8, 9, 10, 11)] + [(i, (i + 1) % 6, 6 + (i + 1) % 6, 6 + i) for i in range(6)])
    pointer = bpy.data.objects.new("PI_ponteiro", mesh)
    bpy.context.scene.collection.objects.link(pointer)
    finish("MANOMETRO", "PI_ponteiro", [pointer], "plastico_preto", 100)


def disc(collection, name, center, radius, material, front="-X"):
    """Disco virado para −X (ou +Y), com UV de 0 a 1."""
    n = 64
    ring = [(math.cos(2 * math.pi * k / n), math.sin(2 * math.pi * k / n)) for k in range(n)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([center + Vector((0, -c * radius, s * radius)) for c, s in ring], [], [tuple(range(n))])
    if mesh.polygons[0].normal.x > 0:
        mesh.flip_normals()
    if front == "Y":
        mesh.transform(Matrix.Translation(center) @ Matrix.Rotation(math.radians(-90), 4, "Z") @ Matrix.Translation(-center))
    layer = mesh.uv_layers.new(name="UVMap")
    for loop in mesh.loops:
        c, s = ring[loop.vertex_index]
        layer.uv[loop.index].vector = (0.5 + c * 0.5, 0.5 + s * 0.5)
    mesh.materials.append(M[material])
    bpy.data.collections[collection].objects.link(bpy.data.objects.new(name, mesh))


DOOR = ("NSYCRN86250P_ASM_BODY_CRN86_250#BODY_CRN86_250;BODY_CRN86_250_2", "IHM", "SW1", "P20BKR1", "Reset", "SINALEIRO", "Button Housing", "NO Contact", "Yellow LED")
PANEL = (  # começo do nome, material, triângulos por ocorrência
    ("NSYCRN", "ral7035", 9000), ("Pano Ray", "zincado", 2400), ("IHM", "plastico_preto", 2500), ("SW1", "plastico_preto", 1500), ("P20BKR1", "plastico_vermelho", 2500), ("SINALEIRO", "sinal_verde", 900),
    ("194", "plastico_amarelo", 1200), ("ALLEN", "plastico_amarelo", 1200), ("KC NAME", None, 0), ("XBM", None, 0),
    # refeitos em medida no caldeira/panel.py
    ("Calha", None, 0), ("Tampa_Calha", None, 0), ("borne 2", None, 0), ("Borner", None, 0),
)
ZONES = (("Q2A5", "disjuntor", 9000, 0), ("DISJUNTOR", "disjuntor", 9000, 0), ("msr127", "rele", 5000, 0.9), ("SVO", "inversor", 18000, 0), ("CWBC18", "contator", 15000, 0), ("fonte", "fonte", 5000, 0))


def panel():
    parts = load("painel")
    unknown = []
    bpy.data.collections.new("PAINEL")
    bpy.context.scene.collection.children.link(bpy.data.collections["PAINEL"])
    for o in parts:
        name = o.name
        special = next((z for z in ZONES if name.startswith(z[0])), None)
        if special:
            finish_zones("PAINEL", f"PE_caixa_{name[:16]}", o, *special[1:])
            continue
        rule = next((r for r in PANEL if name.startswith(r[0])), None)
        if rule is None:
            unknown.append(name)
            rule = ("", "plastico_preto", 500)
        if rule[1] is None:
            bpy.data.objects.remove(o)
            continue
        side = "porta" if name.startswith(DOOR) else "caixa"
        finish("PAINEL", f"PE_{side}_{name[:24]}", [o], rule[1], rule[2], dirt=0.25)
    print("painel sem regra", unknown)
    for o in interior(M):
        adopt(o, "PAINEL")
    # Chapas grandes em pedaços: a luz é gravada nos vértices, e só com os dos cantos, escondidos, o fundo ficaria escuro.
    for o in [o for o in bpy.data.collections["PAINEL"].objects if "NSYCRN" in o.name]:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        for _ in range(4):
            long = [e for e in bm.edges if e.calc_length() > 0.14]
            bmesh.ops.subdivide_edges(bm, edges=long, cuts=1, use_grid_fill=True)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
        bm.to_mesh(o.data)
        bm.free()
        apply_normals(o)
    for o in bpy.data.collections["PAINEL"].objects:
        if "IHM" in o.name:
            # Tela acesa na frente da IHM. A porta está aberta a 45°: `out` sai dela, e `side` vai para a direita de quem olha.
            out, side = Vector((1, -1, 0)).normalized(), Vector((1, 1, 0)).normalized()
            points = [v.co for v in o.data.vertices]
            front = max(p.dot(out) for p in points) + 0.0004
            across = [p.dot(side) for p in points]
            height = [p.z for p in points]
            c = out * front + side * (min(across) + max(across)) / 2 + Vector((0, 0, (min(height) + max(height)) / 2 + 0.008))
            # moldura: a face da frente do CAD tem furos demais para sobreviver à redução
            w, h = side * ((max(across) - min(across)) / 2 - 0.002), Vector((0, 0, (max(height) - min(height)) / 2 - 0.002))
            b = c - out * 0.0002 - Vector((0, 0, 0.008))
            frame = bpy.data.meshes.new("PE_porta_moldura")
            frame.from_pydata([b - w - h, b + w - h, b + w + h, b - w + h], [], [(0, 1, 2, 3)])
            frame.uv_layers.new(name="UVMap").uv.foreach_set("vector", [0, 0, 0.5, 0, 0.5, 0.4, 0, 0.4])
            frame.materials.append(M["plastico_preto"])
            bpy.data.collections["PAINEL"].objects.link(bpy.data.objects.new("PE_porta_moldura", frame))
            # plaqueta do quadro na porta, entre a tela e o sinaleiro
            door = next(x for x in bpy.data.collections["PAINEL"].objects if x.name.startswith("PE_porta_NSYCRN"))
            face = max(v.co.dot(out) for v in door.data.vertices) + 0.0006
            b, u0, v0, u1, v1 = out * face + side * (min(across) + max(across)) / 2 + Vector((0, 0, 0.265)), *uv("tampa_quadro")
            w, h = side * 0.057, Vector((0, 0, 0.01425))
            plate = bpy.data.meshes.new("PE_porta_plaqueta")
            plate.from_pydata([b - w - h, b + w - h, b + w + h, b - w + h], [], [(0, 1, 2, 3)])
            plate.uv_layers.new(name="UVMap").uv.foreach_set("vector", [u0, v0, u1, v0, u1, v1, u0, v1])
            plate.materials.append(M["etiquetas"])
            bpy.data.collections["PAINEL"].objects.link(bpy.data.objects.new("PE_porta_plaqueta", plate))
            w, h = side * 0.080, Vector((0, 0, 0.050))
            mesh = bpy.data.meshes.new("PE_porta_tela")
            mesh.from_pydata([c - w - h, c + w - h, c + w + h, c - w + h], [], [(0, 1, 2, 3)])
            mesh.uv_layers.new(name="UVMap").uv.foreach_set("vector", [0, 0, 1, 0, 1, 1, 0, 1])
            mesh.materials.append(M["tela"])
            bpy.data.collections["PAINEL"].objects.link(bpy.data.objects.new("PE_porta_tela", mesh))
            break


ONLY = sys.argv[sys.argv.index("--") + 2 :]
for build in (control_valve, gate_valve, relief_valve, burner, gas_train, level_gauge, pressure_switch, level_switch, pressure_gauge, panel):
    if not ONLY or build.__name__ in ONLY:
        build()
for c in bpy.context.scene.collection.children:
    print("COLECAO", c.name, len(c.objects), sum(len(o.data.polygons) for o in c.objects))
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(Path(sys.argv[sys.argv.index("--") + 1]).resolve()), compress=True)
