"""Peças básicas de malha para montar plantas no Blender por script (Etapa 14A).

Tudo em metros, com Z para cima (o exportador glTF troca para Y para cima). Cada `Part` vira um objeto com o
nome dado (`TAG_parte`), e cada chamada acrescenta geometria com um material.
"""

import math

import bpy
from mathutils import Vector


def material(name, color, metallic=0.0, roughness=0.6, alpha=1.0, emission=None):
    """Material PBR (Principled BSDF) com cor em sRGB hexadecimal."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*srgb(color), 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.surface_render_method = "BLENDED"
    if emission:
        bsdf.inputs["Emission Color"].default_value = (*srgb(emission), 1.0)
        bsdf.inputs["Emission Strength"].default_value = 1.0
    return mat


def srgb(hex_color):
    values = [int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in values]


def frame(direction):
    """Dois vetores perpendiculares a `direction` (e entre si)."""
    d = Vector(direction).normalized()
    ref = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))
    u = d.cross(ref).normalized()
    return d, u, d.cross(u).normalized()


class Part:
    """Um objeto da cena, montado aos poucos."""

    def __init__(self, name):
        self.name = name
        self.verts, self.faces, self.slots, self.materials = [], [], [], []

    def _slot(self, mat):
        if mat not in self.materials:
            self.materials.append(mat)
        return self.materials.index(mat)

    def _add(self, verts, faces, mat):
        base, slot = len(self.verts), self._slot(mat)
        self.verts += [tuple(v) for v in verts]
        self.faces += [tuple(base + i for i in f) for f in faces]
        self.slots += [slot] * len(faces)
        return self

    def box(self, center, size, mat, yaw=0.0):
        """Caixa de `size` (x, y, z) em volta de `center`, girada `yaw` graus em Z."""
        c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
        verts = []
        for z in (-0.5, 0.5):
            for x, y in ((-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5)):
                dx, dy = x * size[0], y * size[1]
                verts.append((center[0] + dx * c - dy * s, center[1] + dx * s + dy * c, center[2] + z * size[2]))
        faces = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        return self._add(verts, faces, mat)

    def lathe(self, origin, axis, profile, mat, segments=24):
        """Sólido de revolução: `profile` é uma lista de (distância no eixo, raio)."""
        d, u, v = frame(axis)
        o = Vector(origin)
        verts, faces = [], []
        for along, radius in profile:
            for k in range(segments):
                a = 2 * math.pi * k / segments
                verts.append(o + d * along + (u * math.cos(a) + v * math.sin(a)) * radius)
        for r in range(len(profile) - 1):
            for k in range(segments):
                a, b = r * segments + k, r * segments + (k + 1) % segments
                faces.append((a, b, b + segments, a + segments))
        if profile[0][1] > 0:
            faces.append(tuple(reversed(range(segments))))
        if profile[-1][1] > 0:
            faces.append(tuple((len(profile) - 1) * segments + k for k in range(segments)))
        return self._add(verts, faces, mat)

    def cylinder(self, start, end, radius, mat, segments=24):
        start, end = Vector(start), Vector(end)
        length = (end - start).length
        return self.lathe(start, end - start, [(0, radius), (length, radius)], mat, segments)

    def sweep(self, points, radius, mat, segments=16, closed=False):
        """Tubo de seção circular ao longo de `points`."""
        pts = [Vector(p) for p in points]
        n = len(pts)
        verts, faces = [], []
        _, u, _ = frame(pts[1] - pts[0])
        for i, p in enumerate(pts):
            before = pts[i - 1] if (i or closed) else p
            after = pts[(i + 1) % n] if (i < n - 1 or closed) else p
            t = (after - before).normalized()
            u = (u - t * u.dot(t)).normalized()
            w = t.cross(u)
            verts += [p + (u * math.cos(a) + w * math.sin(a)) * radius for a in (2 * math.pi * k / segments for k in range(segments))]
        for r in range(n if closed else n - 1):
            for k in range(segments):
                a, b = r * segments + k, r * segments + (k + 1) % segments
                c, e = ((r + 1) % n) * segments + (k + 1) % segments, ((r + 1) % n) * segments + k
                faces.append((a, b, c, e))
        if not closed:
            faces.append(tuple(reversed(range(segments))))
            faces.append(tuple((n - 1) * segments + k for k in range(segments)))
        return self._add(verts, faces, mat)

    def pipe(self, corners, radius, mat, bend=None, segments=20):
        """Tubulação por `corners`, com curvas de raio longo (1,5 vez o diâmetro) em cada quina."""
        bend = bend or 3 * radius
        pts = [Vector(p) for p in corners]
        path = [pts[0]]
        for i in range(1, len(pts) - 1):
            a, b = (pts[i - 1] - pts[i]), (pts[i + 1] - pts[i])
            cut = min(bend, a.length * 0.45, b.length * 0.45)
            start, end = pts[i] + a.normalized() * cut, pts[i] + b.normalized() * cut
            for k in range(9):
                t = k / 8
                path.append(start * (1 - t) ** 2 + pts[i] * 2 * t * (1 - t) + end * t**2)
        path.append(pts[-1])
        return self.sweep(path, radius, mat, segments)

    def ring(self, center, axis, radius, thickness, mat, segments=28):
        """Aro (volante, corrimão redondo)."""
        _, u, v = frame(axis)
        c = Vector(center)
        points = [c + (u * math.cos(a) + v * math.sin(a)) * radius for a in (2 * math.pi * k / segments for k in range(segments))]
        return self.sweep(points, thickness, mat, 8, closed=True)

    def flange(self, center, axis, pipe_radius, mat, bolt_mat, bolts=8):
        """Par de flanges com junta e parafusos, centrado em `center`."""
        d, u, v = frame(axis)
        c, outer, half = Vector(center), pipe_radius * 1.9 + 0.02, max(0.018, pipe_radius * 0.3)
        for side in (-1, 1):
            self.cylinder(c + d * side * 0.003, c + d * side * half, outer, mat, 28)
        for k in range(bolts):
            a = 2 * math.pi * (k + 0.5) / bolts
            p = c + (u * math.cos(a) + v * math.sin(a)) * (pipe_radius + outer) / 2
            self.cylinder(p - d * (half + 0.014), p + d * (half + 0.014), max(0.007, pipe_radius * 0.11), bolt_mat, 6)
        return self

    def build(self, parent=None, uv_scale=None, origin=None):
        """Cria o objeto. `origin` é o ponto em volta do qual a peça gira (disco, volante, rotor)."""
        base = Vector(origin or (0, 0, 0))
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata([Vector(v) - base for v in self.verts], [], self.faces)
        for mat in self.materials:
            mesh.materials.append(mat)
        mesh.polygons.foreach_set("material_index", self.slots)
        mesh.shade_smooth()
        mesh.set_sharp_from_angle(angle=math.radians(35))
        if uv_scale:
            self._box_uv(mesh, uv_scale)
        mesh.validate()
        obj = bpy.data.objects.new(self.name, mesh)
        obj.location = base
        obj.parent = parent
        bpy.context.scene.collection.objects.link(obj)
        return obj

    @staticmethod
    def _box_uv(mesh, scale):
        """UV por projeção na direção da normal: `scale` metros por repetição da textura."""
        uv = mesh.uv_layers.new(name="UVMap")
        for poly in mesh.polygons:
            n = [abs(c) for c in poly.normal]
            i, j = ((0, 1), (0, 2), (1, 2))[0 if n[2] >= max(n[0], n[1]) else 1 if n[1] >= n[0] else 2]
            for loop in poly.loop_indices:
                co = mesh.vertices[mesh.loops[loop].vertex_index].co
                uv.data[loop].uv = (co[i] / scale, co[j] / scale)


def marker(name, location):
    """Ponto sem geometria (`VISTA_…`, `ALVO_…`)."""
    obj = bpy.data.objects.new(name, None)
    obj.location = location
    bpy.context.scene.collection.objects.link(obj)
    return obj
