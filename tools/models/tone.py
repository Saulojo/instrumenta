"""Tabela de cores do site: a transformação de imagem do Blender (AgX, contraste médio-alto), a mesma dos renders aprovados.

blender -b --factory-startup --python tone.py -- ../../web/src/scene/assets/tone.bin

Cubo de 33 × 33 × 33 em RGB de 8 bits, com o vermelho variando mais depressa. Cada eixo é o log2 da luz, de −11 a 6
(web/src/scene/bakedLight.ts).
"""

import sys
import tempfile
from pathlib import Path

import bpy
import numpy as np

SIZE, LOW, HIGH = 33, -11.0, 6.0
view = bpy.context.scene.view_settings
view.view_transform, view.look, view.exposure, view.gamma = "AgX", "AgX - Medium High Contrast", 0, 1
axis = 2 ** np.linspace(LOW, HIGH, SIZE)
axis[0] = 0
blue, green, red = np.meshgrid(axis, axis, axis, indexing="ij")
pixels = np.stack([red, green, blue, np.ones_like(red)], -1).reshape(SIZE, SIZE * SIZE, 4)
image = bpy.data.images.new("tabela", SIZE * SIZE, SIZE, float_buffer=True)
image.colorspace_settings.name = "Linear Rec.709"
image.pixels.foreach_set(pixels.astype(np.float32).ravel())
settings = bpy.context.scene.render.image_settings
settings.file_format, settings.color_mode, settings.color_depth = "PNG", "RGB", "16"
with tempfile.TemporaryDirectory() as folder:
    path = str(Path(folder) / "tabela.png")
    image.save_render(path, scene=bpy.context.scene)
    done = bpy.data.images.load(path)
    done.colorspace_settings.name = "Non-Color"
    out = np.empty(SIZE**3 * 4, np.float32)
    done.pixels.foreach_get(out)
    out = out.reshape(-1, 4)[:, :3]
Path(sys.argv[sys.argv.index("--") + 1]).write_bytes(np.round(out * 255).astype(np.uint8).tobytes())
for name, index in (("preto", 0), ("branco", SIZE**3 - 1)):
    print("TABELA", name, out[index].round(3))
gray = int(round((np.log2(0.18) - LOW) / (HIGH - LOW) * (SIZE - 1)))
print("TABELA cinza 18%", out[gray * (SIZE * SIZE + SIZE + 1)].round(3))
