"""Versão do site: parte da planta montada com MODEL_LIGHT=1, junta peças, grava a luz e põe colisões e lugares.

blender -b sources/work/site/planta.blend --python-exit-code 1 --python caldeira/site.py -- caldeira/caldeira.blend

A luz não é calculada no navegador. As superfícies grandes levam uma textura de luz (UV "Light"), e as peças, a luz por
vértice (atributo "Light"). O export.mjs e o web/src/scene/bakedLight.ts leem os dois com as escalas daqui.
"""

import math
import os
import re
import sys
from collections import defaultdict
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from cad_mesh import apply_normals, reduce, turn_normals  # noqa: E402
from caldeira.places import place_all  # noqa: E402
from caldeira.sizes import Y0, Y1  # noqa: E402
from lighting import light_plant, use_gpu  # noqa: E402
from surfaces import paint, plain  # noqa: E402

OUTPUT = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
QUALITY = float(os.environ.get("BAKE_QUALITY", 1))  # menor que 1 para testar depressa
# 3520 é perto do máximo que o compressor aceita (12 milhões de pontos)
MAP_SIZE, MAP_SAMPLES, VERTEX_SAMPLES = 3520, max(1, int(400 * QUALITY)), max(1, int(512 * QUALITY))
MAP_RANGE, VERTEX_RANGE = 4.0, 8.0  # maior luz que cabe na textura (raiz cúbica) e no vértice (linear)
scene = bpy.context.scene
MAT = bpy.data.materials


def meshes():
    return [o for o in scene.objects if o.type == "MESH"]


def triangles(objects):
    return sum(len(p.vertices) - 2 for o in objects for p in o.data.polygons)


def select(objects):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def join(name, objects):
    if not objects:
        raise SystemExit(f"{name}: nada para juntar")
    select(objects)
    if len(objects) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = name
    return o


# --- Só o que se vê: o miolo da caldeira volta na vista em corte (14E) -------------------------------------------
for name in ("TB-101_vasos", "Q-101_tubos"):
    bpy.data.objects.remove(bpy.data.objects[name])
texts = [o for o in scene.objects if o.type == "FONT"]
for o in texts:
    o.data.resolution_u = 2
    o.location.y -= 0.0008 if abs(o.rotation_euler.z) < 0.1 else 0
    o.location.x += 0.0008 if abs(o.rotation_euler.z) > 0.1 else 0
select(texts)
bpy.ops.object.convert(target="MESH")

# --- Malhas próprias, em coordenadas da cena, fora as peças que se movem -----------------------------------------
MOVES = re.compile(r"_(ponteiro|volante|haste|agua)$")
bpy.context.view_layer.update()
for o in meshes():
    if o.data.users > 1:
        o.data = o.data.copy()
    if not MOVES.search(o.name):
        turn_normals(o.data, o.matrix_world)
        o.data.transform(o.matrix_world)
        o.matrix_world = Matrix()

# --- CAD do protótipo: materiais com textura e menos triângulos --------------------------------------------------
BLUE = paint("epoxi_azul_foto", "#1D4F8C", 0.5, wear=0.35, contrast=0.8, rough=0.05)
SCREEN = plain("visor_transmissor", "#0A0D0F", 0.25)
SWAP = {
    "aluminio_fundido.001": MAT["aluminio_fundido"], "ferro_pintado": MAT["tinta_preta"], "epoxi_azul": BLUE, "motor_azul": BLUE,
    "zincado.001": MAT["parafuso_zincado"], "inox.001": MAT["inox"], "plastico_preto.001": MAT["plastico_preto"], "plaqueta": MAT["inox_plaqueta"], "tela": SCREEN,
}


def box_uv(o):
    me = o.data
    layer = me.uv_layers.get("UVMap") or me.uv_layers.new(name="UVMap")
    tile = [s.material.get("tile", 1.0) or 1.0 for s in o.material_slots]
    for p in me.polygons:
        n = [abs(c) for c in p.normal]
        i, j = (0, 1) if n[2] >= max(n[0], n[1]) else (0, 2) if n[1] >= n[0] else (1, 2)
        for loop in p.loop_indices:
            c = me.vertices[me.loops[loop].vertex_index].co
            layer.uv[loop].vector = (c[i] / tile[p.material_index], c[j] / tile[p.material_index])


for name, budget in (("P-101_conjunto", 28000), ("FV-101_conjunto", 45000), ("FT-101_conjunto", 22000), ("FT-102_conjunto", 22000), ("LT-101_conjunto", 22000), ("PT-101_conjunto", 22000)):
    o = bpy.data.objects[name]
    for slot in o.material_slots:
        slot.material = SWAP.get(slot.material.name, slot.material)
    reduce(o, budget)
    bpy.ops.object.material_slot_remove_unused()
    box_uv(o)

# --- Uma peça por conjunto, e à parte o que se move, brilha ou é transparente ------------------------------------
KEEP = r"(?!(?:.*_)?(?:ponteiro|volante|haste|agua|vidro|mostrador|fundo|regua|tela|led\w*)$)"
GROUPS = [(rf"{tag}_", f"{tag}_corpo") for tag in ("HV-101", "HV-102", "HV-103", "HV-104", "FV-102", "FV-103", "PSV-101", "GT-101", "LG-101", "PSH-101", "LSLL-101", "LSHH-101", "PI-101")]
GROUPS += [("Q-101_queimador", "Q-101_queimador"), ("PAINEL_caixa", "PAINEL_caixa"), ("PAINEL_eletrodutos", "PAINEL_eletrodutos"), ("PAINEL_porta", "PAINEL_porta"), ("PLAQUETA_", "PLAQUETAS_texto")]
for prefix, name in GROUPS:
    join(name, [o for o in meshes() if re.match(prefix + KEEP, o.name)])

# Parafusos e grades são miúdos demais para a textura de luz: saem das superfícies grandes.
MAPPED = ["PREDIO_piso", "PREDIO_faixas", "PREDIO_bases", "PREDIO_estrutura", "PREDIO_paredes", "PREDIO_caixilhos", "PREDIO_cobertura", "PREDIO_portao", "PLATAFORMA_piso", "Q-101_chaparia"]
WEIGHT = {"PREDIO_piso": 1.7, "PREDIO_faixas": 0.5, "Q-101_chaparia": 1.5, "PREDIO_estrutura": 0.7, "PREDIO_cobertura": 0.55, "PREDIO_caixilhos": 0.5, "PLATAFORMA_piso": 0.8}
mapped = [bpy.data.objects[n] for n in MAPPED]
small = []
for o in mapped:
    slots = [i for i, s in enumerate(o.material_slots) if s.material.name in ("parafuso", "grade")]
    if not slots:
        continue
    piece = o.copy()
    piece.data = o.data.copy()
    scene.collection.objects.link(piece)
    for target, keep in ((o, False), (piece, True)):
        bm = bmesh.new()
        bm.from_mesh(target.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if (f.material_index in slots) != keep], context="FACES")
        bm.to_mesh(target.data)
        bm.free()
    small.append(piece)
join("PREDIO_miudezas", small)
for o in meshes():
    select([o])
    bpy.ops.object.material_slot_remove_unused()

# A luz é gravada no lado da frente de cada face: nas peças fechadas, a frente é o lado de fora; nas chapas de um lado
# só, é o lado de onde se vê (telhas por dentro do galpão, chaparia por fora da caldeira).
def seen_from(o, kind, c):
    """Para que lado olha uma chapa de um lado só; nulo nas peças fechadas."""
    if o.name == "PREDIO_cobertura" and kind.startswith("telha"):
        return Vector((0, 0, -1))
    if o.name == "PREDIO_paredes" and kind.startswith("telha"):
        return Vector((0, -math.copysign(1, c.y), 0)) if abs(c.y - (Y0 + Y1) / 2) > (Y1 - Y0) / 2 - 0.02 else Vector((-math.copysign(1, c.x), 0, 0))
    if o.name == "Q-101_chaparia" and kind == "chapa_caldeira":
        if c.z > 4.1 or (c.y < -0.6 and c.z > 3.71):
            return Vector((0, 0, 1))
        if abs(c.x) > 2.2 and -1.0 < c.y < 2.3:
            return Vector((math.copysign(1, c.x), 0, 0))
        return Vector((0, math.copysign(1, c.y - 0.65), 0))
    if o.name in ("PREDIO_piso", "EXTERIOR_patio") and kind in ("piso", "patio"):
        return Vector((0, 0, 1))
    return None


for o in meshes():
    if o.name.startswith(("PLAQUETAS", "PAINEL_porta_tela", "PI-101_mostrador")):
        continue
    slots = [s.material.name for s in o.material_slots]
    bm = bmesh.new()
    bm.from_mesh(o.data)
    # Chapa solta (três ou quatro lados, sem espessura) já vem do hall.py virada para o lado certo.
    loose = {f for f in bm.faces if all(e.is_boundary for e in f.edges)}
    bmesh.ops.recalc_face_normals(bm, faces=[f for f in bm.faces if f not in loose])
    flip = []
    for f in bm.faces:
        side = seen_from(o, slots[f.material_index] if slots else "", f.calc_center_median())
        if side and f.normal.dot(side) < 0:
            flip.append(f)
    bmesh.ops.reverse_faces(bm, faces=flip)
    # Os mesmos triângulos na gravação e no arquivo: sem isto, sobram riscos pretos entre uns e outros.
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4 or o in mapped], ngon_method="BEAUTY")
    bm.to_mesh(o.data)
    bm.free()

# --- Luz por vértice: corta o que é comprido, para a sombra ter onde aparecer ------------------------------------
FINE = {"TB-101_isolamento": 0.11, "L-10": 0.22, "Q-101_queimador": 0.25, "PLATAFORMA": 0.5, "PREDIO_eletrocalha": 1.6, "INSTRUMENTOS_cabos": 0.4, "PREDIO_sala": 0.45, "PREDIO_duto": 0.6}
lit = [o for o in meshes() if o not in mapped]
for o in lit:
    bm = bmesh.new()
    bm.from_mesh(o.data)
    scale = o.matrix_world.to_scale().x
    # Onde a sombra das peças vizinhas aparece (isolamento, tubos), os vértices ficam mais juntos.
    limit = next((size for name, size in FINE.items() if o.name.startswith(name)), 0.75)
    if o.name != "EXTERIOR_patio":
        for _ in range(7):
            long = [e for e in bm.edges if e.calc_length() * scale > limit]
            if not long:
                break
            bmesh.ops.subdivide_edges(bm, edges=long, cuts=1, use_grid_fill=True)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.to_mesh(o.data)
    bm.free()
for o in meshes():
    o.data.validate()
print("MALHA", triangles(meshes()), "triângulos em", len(meshes()), "objetos;", triangles(mapped), "com textura de luz")
for o in sorted(meshes(), key=lambda o: -triangles([o]))[:16]:
    print("  ", triangles([o]), o.name)

# --- UV da textura de luz ----------------------------------------------------------------------------------------
for o in mapped:
    o.data.uv_layers["UVMap"].active_render = True
    o.data.uv_layers.active = o.data.uv_layers.new(name="Light")
select(mapped)
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=0)
bpy.ops.uv.average_islands_scale()
bpy.ops.object.mode_set(mode="OBJECT")
for o in mapped:
    layer = o.data.uv_layers["Light"]
    uv = np.empty(len(layer.uv) * 2, np.float32)
    layer.uv.foreach_get("vector", uv)
    layer.uv.foreach_set("vector", uv * WEIGHT.get(o.name, 1.0))
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION", margin=2.5 / MAP_SIZE, shape_method="AABB")
bpy.ops.object.mode_set(mode="OBJECT")

# --- Gravação ----------------------------------------------------------------------------------------------------
light_plant(scene)
scene.render.engine = "CYCLES"
use_gpu(scene)
scene.cycles.max_bounces, scene.cycles.use_adaptive_sampling = 8, False
image = bpy.data.images.new("light_map", MAP_SIZE, MAP_SIZE, float_buffer=True, is_data=True)
restore = []
for m in {s.material for o in meshes() for s in o.material_slots}:
    tree = m.node_tree
    bsdf = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    # A luz que chega não depende do metal nem do relevo, que o navegador aplica depois.
    for key in ("Metallic", "Normal"):
        for link in list(bsdf.inputs[key].links):
            restore.append((tree, link.from_socket, link.to_socket))
            tree.links.remove(link)
    restore.append((bsdf.inputs["Metallic"], bsdf.inputs["Metallic"].default_value))
    bsdf.inputs["Metallic"].default_value = 0
    node = tree.nodes.new("ShaderNodeTexImage")
    node.image, node.name = image, "alvo"
    tree.nodes.active = node
bake = {"type": "DIFFUSE", "pass_filter": {"DIRECT", "INDIRECT"}}
select(mapped)
scene.cycles.samples = MAP_SAMPLES
bpy.ops.object.bake(**bake, target="IMAGE_TEXTURES", margin=4, margin_type="EXTEND", use_clear=True)


def corner_keys(me):
    """Um número por canto (face e vértice), que não muda quando a face é virada."""
    total, vertex = np.empty(len(me.polygons), np.int64), np.empty(len(me.loops), np.int64)
    me.polygons.foreach_get("loop_total", total)
    me.loops.foreach_get("vertex_index", vertex)
    return np.repeat(np.arange(len(total)), total) * (len(me.vertices) + 1) + vertex, vertex


def bake_corners(samples):
    """Luz em cada canto de cada peça."""
    select(lit)
    scene.cycles.samples = samples
    bpy.ops.object.bake(**bake, target="VERTEX_COLORS")
    result = {}
    for o in lit:
        light = np.empty(len(o.data.loops) * 4, np.float32)
        o.data.color_attributes["Light"].data.foreach_get("color", light)
        result[o] = light.reshape(-1, 4)[:, :3]
    return result


def brightest(light, vertex, count):
    tone = np.zeros(count)
    np.maximum.at(tone, vertex, light.mean(1))
    return tone


for o in lit:
    o.data.color_attributes.active_color = o.data.color_attributes.new("Light", "FLOAT_COLOR", "CORNER")
DARK = 0.012
# Trecho curto de tubo com as duas pontas dentro dos flanges: ganha vértices no meio, que ficam à vista.
for o, light in bake_corners(max(1, int(48 * QUALITY))).items():
    if not o.name.startswith(("L-10", "PSV-101", "INSTRUMENTOS", "PAINEL_eletrodutos", "TB-101", "FT-101_impulso")):
        continue
    _, vertex = corner_keys(o.data)
    dark = brightest(light, vertex, len(o.data.vertices)) < DARK
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.verts.ensure_lookup_table()
    edges = [e for e in bm.edges if dark[e.verts[0].index] and dark[e.verts[1].index] and e.calc_length() > 0.05]
    bmesh.ops.subdivide_edges(bm, edges=edges, cuts=3, use_grid_fill=True)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.to_mesh(o.data)
    bm.free()
for o in lit:
    apply_normals(o)
front = bake_corners(VERTEX_SAMPLES)
front = {o: (light, corner_keys(o.data)) for o, light in front.items()}
# O CAD tem cascas com a frente para dentro: grava também o avesso e fica com o lado que recebe luz.
for o in lit:
    o.data.flip_normals()
back = bake_corners(VERTEX_SAMPLES)
LIGHT = {}
for o in lit:
    light, (keys, vertex) = front[o]
    other, _ = corner_keys(o.data)
    turned = np.empty_like(light)
    turned[np.argsort(keys)] = back[o][np.argsort(other)]
    o.data.flip_normals()
    apply_normals(o)
    now, _ = corner_keys(o.data)
    best = np.where((turned.mean(1) > light.mean(1))[:, None], turned, light)
    LIGHT[o] = np.empty_like(best)
    LIGHT[o][np.argsort(now)] = best[np.argsort(keys)]
for item in reversed(restore):
    if len(item) == 3:
        item[0].links.new(item[1], item[2])
    else:
        item[0].default_value = item[1]



def denoise(pixels):
    """Média dos vizinhos parecidos: tira o ruído sem borrar a borda da sombra nem misturar pedaços vizinhos."""
    rgb = pixels[:, :, :3]
    tone = np.log(rgb.mean(2) + 0.02)
    total, weight = rgb.copy(), np.ones(tone.shape, np.float32)
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            if dx or dy:
                near, near_tone = np.roll(rgb, (dy, dx), (0, 1)), np.roll(tone, (dy, dx), (0, 1))
                w = np.exp(-((near_tone - tone) ** 2) / 0.07 - (dx * dx + dy * dy) / 4).astype(np.float32)
                total += near * w[:, :, None]
                weight += w
    return total / weight[:, :, None]


raw = np.empty(MAP_SIZE * MAP_SIZE * 4, np.float32)
image.pixels.foreach_get(raw)
raw = raw.reshape(MAP_SIZE, MAP_SIZE, 4)
baked = denoise(denoise(raw))
# Raiz cúbica em 8 bits: gasta mais níveis no escuro, onde o olho nota os degraus.
coded = np.cbrt(np.clip(baked / MAP_RANGE, 0, 1))
light_map = bpy.data.images.new("light_map_site", MAP_SIZE, MAP_SIZE, is_data=True)
light_map.pixels.foreach_set(np.dstack([coded, np.ones((MAP_SIZE, MAP_SIZE), np.float32)]).astype(np.float32).ravel())
light_map.pack()
print("TEXTURA DE LUZ média", raw[:, :, :3].mean().round(3), "p99", np.percentile(raw[:, :, :3], 99).round(2))

for o in lit:
    me = o.data
    n, count = len(me.loops), len(me.vertices)
    light, vertex, normal = LIGHT[o], np.empty(n, np.int32), np.empty(n * 3, np.float32)
    me.loops.foreach_get("vertex_index", vertex)
    me.corner_normals.foreach_get("vector", normal)
    # Vértice escondido dentro de outra peça: pega a luz dos vizinhos à vista, para não escurecer a face inteira.
    edges = np.empty(len(me.edges) * 2, np.int64)
    me.edges.foreach_get("vertices", edges)
    edges = np.vstack([edges.reshape(-1, 2), edges.reshape(-1, 2)[:, ::-1]])
    for _ in range(2):
        tone = brightest(light, vertex, count)
        shown = np.column_stack([np.bincount(vertex, light[:, c], count) for c in range(3)]) / np.maximum(np.bincount(vertex, minlength=count), 1)[:, None]
        link = edges[(tone[edges[:, 0]] < DARK) & (tone[edges[:, 1]] >= DARK)]
        near = np.maximum(np.bincount(link[:, 0], minlength=count), 1)[:, None]
        borrowed = np.column_stack([np.bincount(link[:, 0], shown[link[:, 1], c], count) for c in range(3)]) / near * 0.7
        light = np.where((tone[vertex] < DARK)[:, None], np.maximum(light, borrowed[vertex]), light)
    # Mesma ponta e mesma normal, mesma luz: tira o ruído e não multiplica os vértices do arquivo.
    key = np.column_stack([vertex, np.round(normal.reshape(-1, 3) * 20).astype(np.int32)])
    _, group = np.unique(key, axis=0, return_inverse=True)
    group = group.ravel()
    mean = np.column_stack([np.bincount(group, light[:, c]) for c in range(3)]) / np.bincount(group)[:, None]
    dirt = np.ones(len(me.vertices) * 4, np.float32)
    if "Color" in me.color_attributes and me.color_attributes["Color"].domain == "POINT":
        me.color_attributes["Color"].data.foreach_get("color", dirt)
    value = np.clip(mean[group] * dirt.reshape(-1, 4)[vertex, :3] / VERTEX_RANGE, 0, 1)
    me.color_attributes["Light"].data.foreach_set("color", np.column_stack([value, np.ones(n)]).astype(np.float32).ravel())
for o in meshes():
    if "Color" in o.data.color_attributes:
        o.data.color_attributes.remove(o.data.color_attributes["Color"])
    if "Light" in o.data.color_attributes:
        o.data.color_attributes.active_color = o.data.color_attributes["Light"]
        o.data.color_attributes.render_color_index = list(o.data.color_attributes).index(o.data.color_attributes["Light"])

MAT["vidro"].node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.6  # sem o panorama torto na vidraça
if "vidro_sala" in MAT:
    MAT["vidro_sala"].node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.35

for o in meshes():
    if "N" in o.data.attributes:
        o.data.attributes.remove(o.data.attributes["N"])

# --- Materiais do arquivo: cor direta da foto, sem o nó da sujeira, e imagens do tamanho que a peça pede ---------
LARGE = {"piso", "blocos_cinza", "blocos_claros", "painel_isolante", "painel_grafite", "chapa_caldeira", "chapa_xadrez", "tubo_agua_verde", "tubo_gas_amarelo", "estrutura_cinza"}
for m in MAT:
    if not m.node_tree:
        continue
    nodes, links = m.node_tree.nodes, m.node_tree.links
    if "alvo" in nodes:
        nodes.remove(nodes["alvo"])
    for mix in [n for n in nodes if n.type == "MIX" and n.inputs[6].links]:
        links.new(mix.inputs[6].links[0].from_socket, next(n for n in nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"])
        nodes.remove(mix)
    for n in nodes:
        if n.type == "TEX_IMAGE" and (kind := re.search(r"_(color|normal|arm)(\.\d+)?$", n.image.name)):
            # uns 1,5 mm por ponto; a foto de lado menor precisa de menos pontos
            size = 1024 if m.name in LARGE else 512 if m.get("tile", 1) > 0.45 else 256
            size //= 2 if kind[1] == "arm" or (kind[1] == "normal" and m.name == "chapa_caldeira") else 1
            if n.image.size[0] > size:
                n.image.scale(size, size)
                n.image.pack()

# A textura de luz vai no lugar da oclusão, com a segunda UV: é o caminho que o glTF tem para ela.
group = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
group.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
copies = {}
for o in mapped:
    for slot in o.material_slots:
        if slot.material not in copies:
            m = copies[slot.material] = slot.material.copy()
            m.name = f"{slot.material.name}_luz"
            nodes, links = m.node_tree.nodes, m.node_tree.links
            out, tex, uv = nodes.new("ShaderNodeGroup"), nodes.new("ShaderNodeTexImage"), nodes.new("ShaderNodeUVMap")
            out.node_tree, tex.image, uv.uv_map = group, light_map, "Light"
            links.new(uv.outputs[0], tex.inputs[0])
            links.new(tex.outputs[0], out.inputs[0])
        slot.material = copies[slot.material]

# --- Colisões e lugares ------------------------------------------------------------------------------------------
place_all()

for o in [o for o in scene.objects if o.type == "LIGHT"]:
    bpy.data.objects.remove(o)
bpy.ops.outliner.orphans_purge(do_recursive=True)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT), compress=True)
uses = defaultdict(int)
for o in meshes():
    uses[len(o.material_slots)] += 1
print("SITE", triangles(o for o in meshes() if not o.name.startswith("COL_")), "triângulos,", sum(k * v for k, v in uses.items()), "grupos de desenho")
