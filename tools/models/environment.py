"""Panorama HDR do interior da casa de caldeira, para a luz ambiente e os reflexos da cena (Etapa 14A).

blender --background --factory-startup tools/models/caldeira/caldeira.blend --python tools/models/environment.py -- web/src/scene/assets/boiler-house.hdr
"""

import math
import sys

import bpy

scene = bpy.context.scene
for obj in list(bpy.data.objects):
    if obj.name.startswith("COL_"):
        bpy.data.objects.remove(obj, do_unlink=True)

world = bpy.data.worlds.new("ceu")
scene.world = world
world.use_nodes = True
background = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
background.inputs["Color"].default_value = (0.62, 0.75, 1.0, 1.0)
background.inputs["Strength"].default_value = 4.0

for x in (-7.5, -2.5, 2.5, 7.5):
    for y in (-5.0, 3.2):
        light = bpy.data.lights.new("luminaria", "AREA")
        light.shape, light.size, light.energy = "DISK", 0.5, 220
        light.color = (1.0, 0.93, 0.82)
        obj = bpy.data.objects.new("luminaria", light)
        obj.location = (x, y, 6.7)
        scene.collection.objects.link(obj)

camera = bpy.data.cameras.new("panorama")
camera.type = "PANO"
camera.panorama_type = "EQUIRECTANGULAR"
view = bpy.data.objects.new("panorama", camera)
view.location, view.rotation_euler = (-1.0, -4.2, 2.6), (math.radians(90), 0, 0)
scene.collection.objects.link(view)
scene.camera = view

scene.render.engine = "CYCLES"
scene.cycles.samples, scene.cycles.use_denoising, scene.cycles.seed = 96, True, 14
preferences = bpy.context.preferences.addons["cycles"].preferences
for kind in ("OPTIX", "CUDA"):
    try:
        preferences.compute_device_type = kind
        preferences.get_devices()
        for device in preferences.devices:
            device.use = device.type == kind
        scene.cycles.device = "GPU"
        break
    except TypeError:
        continue
scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 512, 256, 100
scene.render.image_settings.file_format = "HDR"
scene.render.image_settings.color_mode = "RGB"
scene.render.filepath = sys.argv[sys.argv.index("--") + 1]
bpy.ops.render.render(write_still=True)
