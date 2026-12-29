"""Exporta o .blend aberto para .glb, sem compressão (a compressão é do export.mjs).

blender --background --factory-startup planta.blend --python export_glb.py -- saida.glb
"""

import sys

import bpy

output = sys.argv[sys.argv.index("--") + 1]
bpy.ops.export_scene.gltf(
    filepath=output,
    export_format="GLB",
    export_yup=True,
    export_apply=True,
    export_texcoords=True,
    export_normals=True,
    export_animations=False,
    export_cameras=False,
    export_lights=False,
    export_extras=False,
    export_image_format="AUTO",
    # A luz de cada vértice é o atributo de cor ativo (caldeira/site.py).
    export_vertex_color="ACTIVE",
    export_all_vertex_colors=False,
)
