"""Fotos de estúdio dos equipamentos tratados (caldeira/equipment.py), para aprovação.

blender -b sources/work/equipamentos.blend --python render_equipment.py -- pasta/prefixo grupo1 grupo2 ...
"""

import math
import sys

import bpy
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index("--") + 1 :]
prefix, wanted = args[0], args[1:]
# coleção: (giro em Z, em graus, distância relativa, altura da câmera relativa ao tamanho)
VIEWS = {
    "VALVULA_CONTROLE": (155, 1.55, 0.28), "VALVULA_MANUAL": (-35, 1.6, 0.35), "ALIVIO": (-40, 1.5, 0.2), "QUEIMADOR": (-35, 1.6, 0.35), "RAMPA": (-20, 1.05, 0.3),
    "VISOR": (50, 1.35, 0.1), "PRESSOSTATO": (-35, 1.7, 0.35), "CHAVE_NIVEL": (140, 1.6, 0.25), "MANOMETRO": (-68, 1.6, 0.12), "PAINEL": (-22, 1.45, 0.08),
}
scene = bpy.context.scene
world = bpy.data.worlds.new("estudio")
scene.world = world
world.use_nodes = True
background = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
background.inputs[0].default_value, background.inputs[1].default_value = (0.55, 0.6, 0.66, 1), 0.45
floor = bpy.data.materials.new("fundo")
floor.use_nodes = True
next(n for n in floor.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (0.32, 0.33, 0.34, 1)
camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
scene.collection.objects.link(camera)
scene.camera, camera.data.lens = camera, 70
scene.render.engine = "CYCLES"
scene.cycles.samples, scene.cycles.use_denoising = 128, True
preferences = bpy.context.preferences.addons["cycles"].preferences
preferences.compute_device_type = "OPTIX"
preferences.get_devices()
for device in preferences.devices:
    device.use = device.type == "OPTIX"
scene.cycles.device = "GPU"
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.render.resolution_x, scene.render.resolution_y = 900, 900
scene.render.image_settings.file_format = "JPEG"
scene.render.image_settings.quality = 90
groups = {c.name: c for c in scene.collection.children}
for c in groups.values():
    c.hide_render = True
for name in wanted or groups:
    c, (turn, far, up) = groups[name], VIEWS[name]
    c.hide_render = False
    points = [o.matrix_world @ Vector(p) for o in c.objects for p in o.bound_box]
    low, high = (Vector([f(p[i] for p in points) for i in range(3)]) for f in (min, max))
    middle, size = (low + high) / 2, (high - low).length
    spin = Matrix.Rotation(math.radians(turn), 4, "Z")
    made = []
    plane = bpy.data.meshes.new("chao")
    r = size * 12
    plane.from_pydata([(-r, -r, low.z), (r, -r, low.z), (r, r, low.z), (-r, r, low.z)], [], [(0, 1, 2, 3)])
    plane.materials.append(floor)
    made.append(bpy.data.objects.new("chao", plane))
    for direction, power, width, color in (((-0.9, -1.0, 1.3), 95, 0.9, (1, 0.95, 0.88)), ((1.3, -0.7, 0.7), 40, 0.7, (0.82, 0.9, 1)), ((0.3, 1.2, 1.1), 80, 1.0, (1, 1, 1))):
        lamp = bpy.data.lights.new("luz", "AREA")
        lamp.energy, lamp.size, lamp.color = power * size * size, width * size, color
        o = bpy.data.objects.new("luz", lamp)
        o.location = middle + spin @ Vector(direction) * size * 1.2
        o.rotation_euler = (middle - o.location).to_track_quat("-Z", "Y").to_euler()
        made.append(o)
    for o in made:
        scene.collection.objects.link(o)
    camera.location = middle + spin @ Vector((0, -far * size * 1.2, up * size * 1.2))
    camera.rotation_euler = (middle - camera.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = f"{prefix}{name.lower()}.jpg"
    bpy.ops.render.render(write_still=True)
    for o in made:
        bpy.data.objects.remove(o)
    c.hide_render = True
