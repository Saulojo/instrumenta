"""Materiais da planta: fotos CC0 (fetch_textures.py) com a cor da tinta trocada, guardadas como texturas comuns.

Só usa imagem de cor, normal e oclusão/rugosidade/metal, que é o que o glTF leva ao navegador: o que se vê no render é o
que vai para o site. A sujeira maior e as sombras entram depois, na luz gravada.
"""

from pathlib import Path

import bpy
import numpy as np

SOURCE = Path(__file__).parent / "sources" / "textures"
_cache = {}


def pixels(name):
    if name not in _cache:
        img = bpy.data.images.load(str(SOURCE / f"{name}.jpg"))
        img.colorspace_settings.name = "Non-Color"  # valores do arquivo, sem conversão
        data = np.empty(img.size[0] * img.size[1] * 4, np.float32)
        img.pixels.foreach_get(data)
        _cache[name] = data.reshape(img.size[1], img.size[0], 4)[:, :, :3].copy()
        bpy.data.images.remove(img)
    return _cache[name]


def save(name, rgb, srgb):
    h, w = rgb.shape[:2]
    img = bpy.data.images.new(name, w, h, is_data=not srgb)
    img.pixels.foreach_set(np.dstack([np.clip(rgb, 0, 1), np.ones((h, w), np.float32)]).astype(np.float32).ravel())
    img.pack()
    return img


def hexa(color):
    return np.array([int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)


def surface(name, color, normal, arm, tile, strength=1.0):
    """Material com as três imagens. `tile` é o lado da textura, em metros."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat["tile"] = tile
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    tex = {}
    for key, data in (("color", color), ("normal", normal), ("arm", arm)):
        tex[key] = nodes.new("ShaderNodeTexImage")
        tex[key].image = save(f"{name}_{key}", data, key == "color")
    # Sujeira dos cantos, guardada por vértice (atributo "Color", que o glTF leva junto da malha).
    dirt = nodes.new("ShaderNodeVertexColor")
    dirt.layer_name = "Color"
    mix = nodes.new("ShaderNodeMix")
    mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
    mix.inputs[0].default_value = 1.0
    links.new(tex["color"].outputs[0], mix.inputs[6])
    links.new(dirt.outputs[0], mix.inputs[7])
    links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    bump = nodes.new("ShaderNodeNormalMap")
    bump.inputs["Strength"].default_value = strength
    if strength > 0.02:  # relevo que não se vê não vai para o arquivo
        links.new(tex["normal"].outputs[0], bump.inputs["Color"])
        links.new(bump.outputs[0], bsdf.inputs["Normal"])
    split = nodes.new("ShaderNodeSeparateColor")
    links.new(tex["arm"].outputs[0], split.inputs[0])
    links.new(split.outputs[1], bsdf.inputs["Roughness"])
    links.new(split.outputs[2], bsdf.inputs["Metallic"])
    return mat


def paint(name, color, tile=1.0, source="green_metal_rust", wear=1.0, rough=0.0, contrast=1.0, strength=1.0, step=2):
    """Tinta da cor dada sobre a foto: guarda riscos, manchas e pontos de ferrugem (o que foge da cor da tinta original)."""
    photo, arm, normal = (pixels(f"{source}_{k}")[::step, ::step] for k in ("color", "arm", "normal"))
    mean = np.median(photo.reshape(-1, 3), axis=0)
    light = photo.mean(axis=2) / mean.mean()
    hue = photo / (photo.sum(axis=2, keepdims=True) + 1e-4) - mean / mean.sum()
    rust = np.clip((np.abs(hue).sum(axis=2) - 0.10) / 0.10, 0, 1)[..., None] * wear
    painted = hexa(color) * np.clip(1 + (light - 1) * contrast, 0.3, 1.5)[..., None]
    metal = arm.copy()
    metal[:, :, 2] = 0
    metal[:, :, 1] = np.clip(arm[:, :, 1] + rough, 0.12, 1)
    return surface(name, painted * (1 - rust) + photo * rust, normal, metal, tile, strength)


def bare(name, color, metallic, rough, tile=0.6, source="hangar_concrete_floor", contrast=0.35, strength=0.12, step=2):
    """Metal sem tinta (zincado, alumínio, aço): brilho manchado, com a variação da foto e quase sem relevo."""
    photo, normal = pixels(f"{source}_color")[::step, ::step], pixels(f"{source}_normal")[::step, ::step]
    light = photo.mean(axis=2) / np.median(photo.mean(axis=2))
    tone = np.clip(1 + (light - 1) * contrast, 0.6, 1.35)
    arm = np.dstack([np.ones_like(tone), np.clip(rough * (2 - tone), 0.08, 1), np.full_like(tone, metallic)])
    return surface(name, hexa(color) * tone[..., None], normal, arm, tile, strength)


def photo(name, source, tile, gain=1.0, gray=0.0, tint="#FFFFFF", rough=0.0, strength=1.0, step=1):
    color = pixels(f"{source}_color")[::step, ::step] * gain
    color = color * (1 - gray) + color.mean(axis=2, keepdims=True) * gray
    arm = pixels(f"{source}_arm")[::step, ::step].copy()
    arm[:, :, 1] = np.clip(arm[:, :, 1] + rough, 0.05, 1)
    return surface(name, color * hexa(tint), pixels(f"{source}_normal")[::step, ::step], arm, tile, strength)


def blocks(name, color, tile=1.6):
    """Parede de blocos de concreto pintada: 8 fiadas de 20 cm e 4 blocos de 40 cm, com o rejunte rebaixado."""
    plaster, arm = pixels("painted_plaster_wall_color")[::2, ::2], pixels("painted_plaster_wall_arm")[::2, ::2]
    base = pixels("painted_plaster_wall_normal")[::2, ::2]
    size = plaster.shape[0]
    y, x = np.mgrid[0:size, 0:size] / size
    row = np.floor(y * 8)
    fx, fy = (x * 4 + 0.5 * (row % 2)) % 1, (y * 8) % 1
    dist = np.minimum(np.minimum(fx, 1 - fx) * 0.4, np.minimum(fy, 1 - fy) * 0.2)
    height = np.clip((dist - 0.003) / 0.006, 0, 1)
    block = (np.sin((np.floor(x * 4 + 0.5 * (row % 2)) % 4 * 12.9 + row * 78.2)) * 43758.5) % 1
    normal = base.copy()
    normal[:, :, 0] -= np.gradient(height, axis=1) * 1.1
    normal[:, :, 1] -= np.gradient(height, axis=0) * 1.1
    light = plaster.mean(axis=2) / np.median(plaster.mean(axis=2))
    tone = np.clip(1 + (light - 1) * 0.8, 0.5, 1.2) * (0.72 + 0.28 * height) * (0.96 + 0.06 * block)
    return surface(name, hexa(color) * tone[..., None], normal, arm, tile, 0.9)


def panels(name, color, joint=0.3):
    """Parede de painel isolante, 1 m por repetição: junta deitada na altura `joint` e três frisos entre as juntas."""
    size = 1024
    z = (np.arange(size) + 0.5) / size  # a primeira linha da imagem é a de baixo
    height = np.ones(size)
    for k in range(4):
        d = np.abs((z - joint - k / 4 + 0.5) % 1 - 0.5)
        flat, edge = (0.004, 0.009) if k == 0 else (0.002, 0.005)
        height = np.minimum(height, np.clip((d - flat) / (edge - flat), 0, 1) if k == 0 else 0.45 + 0.55 * np.clip((d - flat) / (edge - flat), 0, 1))
    photo = pixels("hangar_concrete_floor_color")[::2, ::2][:size, :size].mean(axis=2)
    tone = np.clip(1 + (photo / np.median(photo) - 1) * 0.04, 0.9, 1.1) * (0.55 + 0.45 * height)[:, None]
    normal = np.full((size, size, 3), 0.5)
    normal[:, :, 1] -= np.clip(np.gradient(height) * 2.2, -0.42, 0.42)[:, None]
    normal[:, :, 2] = np.sqrt(np.clip(1 - (2 * normal[:, :, 1] - 1) ** 2, 0, 1)) / 2 + 0.5
    arm = np.dstack([np.ones_like(tone), np.full_like(tone, 0.4), np.zeros_like(tone)])
    return surface(name, hexa(color) * tone[..., None], normal, arm, 1.0, 1.0)


def plain(name, color, rough=0.5, metallic=0.0, emission=0.0, alpha=1.0, transmission=0.0):
    """Sem textura: só para vidro, luz e juntas."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat["tile"] = 1.0
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    rgb = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in hexa(color)]
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Alpha"].default_value = alpha
    bsdf.inputs["Transmission Weight"].default_value = transmission
    if emission:
        bsdf.inputs["Emission Color"].default_value = (*rgb, 1)
        bsdf.inputs["Emission Strength"].default_value = emission
    return mat


def picture(name, path, rough=0.35, emission=0.0):
    """Imagem inteira na peça (mostrador, tela), com UV de 0 a 1."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat["tile"] = 0.0
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(str(path))
    tex.image.pack()
    bsdf.inputs["Roughness"].default_value = rough
    links.new(tex.outputs[0], bsdf.inputs["Emission Color" if emission else "Base Color"])
    if emission:
        bsdf.inputs["Base Color"].default_value = (0.01, 0.01, 0.01, 1)
        bsdf.inputs["Emission Strength"].default_value = emission
    return mat
