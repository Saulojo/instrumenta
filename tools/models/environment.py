"""Panoramas HDR da casa de caldeira, para os reflexos da cena, com a mesma luz da planta.

blender -b sources/work/site/planta.blend --python environment.py -- ../../web/src/scene/assets

`hall.hdr` sai do centro do galpão vazio: a cena o corrige pela caixa do prédio, e ele serve às peças do térreo.
`platform.hdr` sai de junto do tubulão, com tudo em volta, e serve às peças do alto (PlantScene.ts).
"""

import math
import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).parent))
from caldeira.sizes import Y0, Y1  # noqa: E402
from lighting import light_plant, use_gpu  # noqa: E402

scene = bpy.context.scene
light_plant(scene)
camera = bpy.data.cameras.new("panorama")
camera.type = "PANO"
camera.panorama_type = "EQUIRECTANGULAR"
view = bpy.data.objects.new("panorama", camera)
view.rotation_euler = (math.radians(90), 0, 0)
scene.collection.objects.link(view)
scene.camera = view
scene.render.engine = "CYCLES"
scene.cycles.samples, scene.cycles.use_denoising, scene.cycles.seed = 256, True, 14
use_gpu(scene)
scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 768, 384, 100
scene.render.image_settings.file_format = "HDR"
scene.render.image_settings.color_mode = "RGB"
folder = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
objects = [o for o in scene.objects if o.type != "LIGHT"]
for name, place, keep in (("hall", (0.0, (Y0 + Y1) / 2, 4.1), ("PREDIO_", "EXTERIOR_")), ("platform", (0.6, -1.5, 5.1), ("",))):
    for obj in objects:
        obj.hide_render = not obj.name.startswith(keep)
    view.location = place
    scene.render.filepath = str(folder / f"{name}.hdr")
    bpy.ops.render.render(write_still=True)
