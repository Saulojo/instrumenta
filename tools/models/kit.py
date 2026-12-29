"""Peças de instalação industrial em medida de norma, com UV em metros (Etapa 14B).

Tudo em metros, Z para cima. As UV saem em metros divididos pelo tamanho da textura do material (`tile`), para a foto
aparecer na escala certa em qualquer peça.
"""

import math
import os
import random

import bpy
from mathutils import Matrix, Vector

# Flanges ASME B16.5 classe 150, sobreposto (medidas em mm): diâmetro externo do tubo (B36.10), do flange, do círculo de
# furos, espessura, quantidade e diâmetro dos parafusos. A conferir com a edição em vigor da norma na ficha das peças.
FLANGES = {
    25: (33.4, 110, 79.4, 14.3, 4, 12.7),
    50: (60.3, 150, 120.7, 19.1, 4, 15.9),
    80: (88.9, 190, 152.4, 23.9, 4, 15.9),
    200: (219.1, 345, 298.5, 28.6, 8, 19.1),
}
# Perfis laminados (EN 10365), em mm: altura, largura, alma e aba.
PROFILES = {"HEA240": (230, 240, 7.5, 12), "IPE330": (330, 160, 7.5, 11.5), "HEA140": (133, 140, 5.5, 8.5), "UPN160": (160, 65, 7.5, 10.5)}


# MODEL_LIGHT=1 gera a versão do site: mesmas medidas, com menos lados nas peças redondas e parafusos simples.
LIGHT = os.environ.get("MODEL_LIGHT") == "1"

_shift = random.Random(5)


def sides(count):
    return count if not LIGHT or count <= 8 else max(8, round(count * 0.8 / 2) * 2)


def shifted(uvs):
    """Cada peça usa outro pedaço da foto: sem isto, o mesmo risco aparece em todas as vigas."""
    du, dv = _shift.random(), _shift.random()
    return [[(u + du, v + dv) for u, v in face] for face in uvs]


def axes(direction, up=None):
    d = Vector(direction).normalized()
    ref = Vector(up) if up else (Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0)))
    u = d.cross(ref).normalized()
    return d, u, u.cross(d).normalized()


class Part:
    def __init__(self, name):
        self.name = name
        self.verts, self.faces, self.uvs, self.slots, self.mats, self.smooth = [], [], [], [], [], []

    def add(self, verts, faces, uvs, mat, smooth=False):
        base = len(self.verts)
        if mat not in self.mats:
            self.mats.append(mat)
        self.verts += [Vector(v) for v in verts]
        self.faces += [[base + i for i in f] for f in faces]
        self.uvs += uvs
        self.slots += [self.mats.index(mat)] * len(faces)
        self.smooth += [smooth] * len(faces)
        return self

    def flat(self, verts, faces, mat):
        """Faces planas com UV pela projeção da normal."""
        verts, uvs = [Vector(v) for v in verts], []
        for f in faces:
            n = (verts[f[1]] - verts[f[0]]).cross(verts[f[2]] - verts[f[0]])
            a = [abs(c) for c in n]
            i, j = (0, 1) if a[2] >= max(a[0], a[1]) else (0, 2) if a[1] >= a[0] else (1, 2)
            uvs.append([(verts[k][i] / mat["tile"], verts[k][j] / mat["tile"]) for k in f])
        return self.add(verts, faces, uvs, mat)

    def box(self, center, size, mat, yaw=0.0, chamfer=0.0):
        cx, cy, cz = center
        hx, hy, hz = (s / 2 for s in size)
        c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
        k = min(chamfer, hx * 0.9, hy * 0.9, hz * 0.9)

        def at(x, y, z):
            return (cx + x * c - y * s, cy + x * s + y * c, cz + z)

        if k <= 0:
            v = [at(x, y, z) for z in (-hz, hz) for x, y in ((-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy))]
            return self.flat(v, [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], mat)
        ring = [(-hx + k, -hy), (hx - k, -hy), (hx, -hy + k), (hx, hy - k), (hx - k, hy), (-hx + k, hy), (-hx, hy - k), (-hx, -hy + k)]
        inner = [(max(-hx + k, min(hx - k, x)), max(-hy + k, min(hy - k, y))) for x, y in ring]
        levels = [(inner, -hz), (ring, -hz + k), (ring, hz - k), (inner, hz)]
        v = [at(x, y, z) for r, z in levels for x, y in r]
        f = [tuple(reversed(range(8))), tuple(range(24, 32))]
        f += [(l * 8 + i, l * 8 + (i + 1) % 8, l * 8 + 8 + (i + 1) % 8, l * 8 + 8 + i) for l in range(3) for i in range(8)]
        return self.flat(v, f, mat)

    def extrude(self, profile, start, end, mat, up=None, caps=True):
        """Perfil fechado (lista de (lado, altura)) de `start` a `end`."""
        d, u, w = axes(Vector(end) - Vector(start), up)
        n, v = len(profile), []
        for p in (Vector(start), Vector(end)):
            v += [p + u * a + w * b for a, b in profile]
        length = (Vector(end) - Vector(start)).length
        faces, uvs, run, t = [], [], 0.0, mat["tile"]
        for i in range(n):
            j = (i + 1) % n
            step = math.dist(profile[i], profile[j])
            faces.append((i, j, n + j, n + i))
            uvs.append([(run / t, 0), ((run + step) / t, 0), ((run + step) / t, length / t), (run / t, length / t)])
            run += step
        self.add(v, faces, shifted(uvs), mat)
        if caps:
            uv = [(a / t, b / t) for a, b in profile]
            self.add(v[:n], [tuple(reversed(range(n)))], [list(reversed(uv))], mat)
            self.add(v[n:], [tuple(range(n))], [uv], mat)
        return self

    def beam(self, kind, start, end, mat, up=None):
        """Viga I (ou U, para UPN): `up` é a direção da alma."""
        h, b, tw, tf = (x / 1000 for x in PROFILES[kind])
        if kind.startswith("UPN"):
            p = [(0, -h / 2), (b, -h / 2), (b, -h / 2 + tf), (tw, -h / 2 + tf), (tw, h / 2 - tf), (b, h / 2 - tf), (b, h / 2), (0, h / 2)]
        else:
            r = [(b / 2, -h / 2), (b / 2, -h / 2 + tf), (tw / 2, -h / 2 + tf), (tw / 2, h / 2 - tf), (b / 2, h / 2 - tf), (b / 2, h / 2)]
            p = r + [(-x, -y) for x, y in r]
        return self.extrude(p, start, end, mat, up)

    def lathe(self, origin, axis, profile, mat, segments=32):
        """Revolução de (distância no eixo, raio); quinas vivas onde o perfil repete o ponto."""
        segments = sides(segments)
        d, u, w = axes(axis)
        o, t, v, faces, uvs, run = Vector(origin), mat["tile"], [], [], [], [0.0]
        for a, b in zip(profile, profile[1:]):
            run.append(run[-1] + math.dist(a, b))
        top = max(r for _, r in profile)
        around = max(1, round(2 * math.pi * top / t * 2)) / 2 if 2 * math.pi * top > t / 2 else 2 * math.pi * top / t
        for along, r in profile:
            v += [o + d * along + (u * math.cos(a) + w * math.sin(a)) * r for a in (2 * math.pi * k / segments for k in range(segments))]
        for i in range(len(profile) - 1):
            if math.dist(profile[i], profile[i + 1]) < 1e-6:
                continue
            for k in range(segments):
                j = (k + 1) % segments
                faces.append((i * segments + k, i * segments + j, (i + 1) * segments + j, (i + 1) * segments + k))
                a0, a1 = around * k / segments, around * (k + 1) / segments
                uvs.append([(a0, run[i] / t), (a1, run[i] / t), (a1, run[i + 1] / t), (a0, run[i + 1] / t)])
        return self.add(v, faces, shifted(uvs), mat, True)

    def rod(self, a, b, r, mat, segments=12):
        """Barra cilíndrica com topos fechados."""
        length = (Vector(b) - Vector(a)).length
        return self.lathe(a, Vector(b) - Vector(a), [(0, 0), (0, r), (0, r), (length, r), (length, r), (length, 0)], mat, segments)

    def sweep(self, path, r, mat, segments=20, closed=False):
        segments = sides(segments)
        pts, n, t = [Vector(p) for p in path], len(path), mat["tile"]
        _, u, _ = axes(pts[1] - pts[0])
        v, faces, uvs, run = [], [], [], [0.0]
        around = max(0.25, round(2 * math.pi * r / t * 4) / 4)
        for i, p in enumerate(pts):
            a = pts[i - 1] if i or closed else p
            b = pts[(i + 1) % n] if i < n - 1 or closed else p
            d = (b - a).normalized()
            u = (u - d * u.dot(d)).normalized()
            w = d.cross(u)
            v += [p + (u * math.cos(x) + w * math.sin(x)) * r for x in (2 * math.pi * k / segments for k in range(segments))]
            run.append(run[-1] + (pts[(i + 1) % n] - p).length)
        for i in range(n if closed else n - 1):
            for k in range(segments):
                j, m = (k + 1) % segments, (i + 1) % n
                faces.append((i * segments + k, i * segments + j, m * segments + j, m * segments + k))
                a0, a1 = around * k / segments, around * (k + 1) / segments
                uvs.append([(a0, run[i] / t), (a1, run[i] / t), (a1, run[i + 1] / t), (a0, run[i + 1] / t)])
        return self.add(v, faces, shifted(uvs), mat, True)

    def ring(self, center, axis, radius, r, mat, segments=40, sides=10):
        _, u, w = axes(axis)
        c = Vector(center)
        return self.sweep([c + (u * math.cos(a) + w * math.sin(a)) * radius for a in (2 * math.pi * k / segments for k in range(segments))], r, mat, sides, True)

    def bolt(self, center, axis, d, grip, mat):
        """Parafuso com cabeça sextavada, porca e arruelas, com aperto `grip` centrado em `center`."""
        a, c = Vector(axis).normalized(), Vector(center)
        s, h = d * 0.87, d * 0.66
        if LIGHT:
            for side in (-1, 1):
                self.lathe(c + a * side * grip / 2, a * side, [(0, s), (h * 0.8, s), (h * 0.8, s), (h, s * 0.86), (h, s * 0.86), (h, 0)], mat, 6)
            return self
        for side in (-1, 1):
            face = c + a * side * grip / 2
            self.lathe(face, a * side, [(0, d * 1.1), (0.003, d * 1.1), (0.003, d * 1.1), (0.003, 0)], mat, 16)
            self.lathe(face + a * side * 0.003, a * side, [(0, s), (h * 0.85, s), (h, s * 0.86), (h, 0)], mat, 6)
        tip = c + a * (grip / 2 + 0.003 + h)
        return self.lathe(tip, a, [(0, d / 2), (d * 0.35, d / 2), (d * 0.45, d * 0.4), (d * 0.45, 0)], mat, 10)

    def flange(self, center, axis, dn, mat, bolt_mat, gasket_mat, single=False, mate=0.0, bolts=0):
        """Par de flanges sobrepostos com ressalto, junta, solda e parafusos.

        Com `single`, um só, com a face em `center` e `axis` apontando para o equipamento, cujo flange tem espessura `mate`;
        `bolts` acompanha a furação dele.
        """
        od, fd, bc, th, count, bd = FLANGES[dn]
        count = bolts or count
        ro, rf, rb, th, bd = od / 2000, fd / 2000, bc / 2000, th / 1000, bd / 1000
        d, u, w = axes(axis)
        c = Vector(center)
        gap = 0.0015
        for side in (-1,) if single else (-1, 1):
            rr = (rb - bd * 0.9)
            prof = [(gap, ro * 0.9), (gap, rr), (gap, rr), (gap + 0.002, rr), (gap + 0.002, rf - 0.002), (gap + 0.004, rf), (gap + th - 0.002, rf), (gap + th, rf - 0.002)]
            hub = ro + th * 0.75
            prof += [(gap + th, hub + 0.004), (gap + th + 0.004, hub), (gap + th * 1.7, ro + 0.007), (gap + th * 1.7 + 0.007, ro)]
            self.lathe(c, d * side, prof, mat, 40)
        # Junta de face inteira, até quase a borda: sem ela, sobra uma fresta escura e a união parece solta.
        slit = gap + 0.002
        self.lathe(c - d * slit, d, [(0, rf - 0.003), (slit + 0.004 if single else 2 * slit, rf - 0.003)], gasket_mat, 40)
        grip = th + mate + 0.004 if single else 2 * (gap + th)
        shift = d * ((mate - th) / 2) if single else Vector()
        for k in range(count):
            a = 2 * math.pi * (k + 0.5) / count
            self.bolt(c + shift + (u * math.cos(a) + w * math.sin(a)) * rb, d, bd, grip, bolt_mat)
        return self

    def pipe(self, corners, dn, mat, weld_mat, clad=0.0, clad_mat=None):
        """Linha com curvas de raio longo (1,5 DN) e cordões de solda; com `clad`, isolada e com capa de alumínio."""
        ro = FLANGES[dn][0] / 2000
        radius = max(1.5 * dn / 1000, (ro + clad) * 1.35 if clad else 0)
        pts = [Vector(p) for p in corners]
        path, joints = [pts[0]], []
        for a, p, b in zip(pts, pts[1:], pts[2:]):
            x, y = (a - p).normalized(), (b - p).normalized()
            angle = x.angle(y)
            cut = radius / math.tan(angle / 2)
            center = p + (x + y).normalized() * radius / math.sin(angle / 2)
            s, e = p + x * cut - center, p + y * cut - center
            normal, sweep = s.cross(e).normalized(), math.pi - angle
            arc = [center + Matrix.Rotation(sweep * k / 10, 3, normal) @ s for k in range(11)]
            path += arc
            joints += [(arc[0], -x), (arc[-1], y)]
        path.append(pts[-1])
        if not clad:
            self.sweep(path, ro, mat, 28)
            for p, d in joints:
                self.ring(p, d, ro - 0.0005, 0.0032, weld_mat, 28, 6)
            return self
        r = ro + clad
        self.sweep(path, r, clad_mat, 36)
        for p, d in ((pts[0], pts[0] - pts[1]), (pts[-1], pts[-1] - pts[-2])):  # arremate que fecha o isolamento
            self.lathe(p, d, [(-0.004, r + 0.003), (0.002, r + 0.003), (0.002, r + 0.003), (clad, ro + 0.012), (clad, ro + 0.012), (clad + 0.004, ro - 0.001)], clad_mat, 36)
        # Capa em chapas de 1 m: friso na emenda, cinta de aço e fileira de parafusos no fecho.
        for a, b in zip(pts, pts[1:]):
            line, length = (b - a).normalized(), (b - a).length
            _, u, w = axes(line)
            pos = radius * 1.05
            while pos < length - radius * 0.8:
                p = a + line * pos
                self.lathe(p - line * 0.012, line, [(0, r), (0.004, r + 0.004), (0.02, r + 0.004), (0.024, r)], clad_mat, 36)
                self.lathe(p + line * 0.45, line, [(0, r), (0.0005, r + 0.0015), (0.019, r + 0.0015), (0.0195, r)], weld_mat, 36)
                for k in range(0 if LIGHT else 6):
                    q = p + line * (0.08 + 0.15 * k) + (u * 0.6 - w * 0.8) * r
                    self.lathe(q, u * 0.6 - w * 0.8, [(0, 0.005), (0.002, 0.004), (0.003, 0)], weld_mat, 8)
                pos += 1.0
        return self

    def picture(self, center, right, up, width, height, mat):
        """Retângulo com a imagem inteira do material (`surfaces.picture`)."""
        c, u, v = Vector(center), Vector(right).normalized() * width / 2, Vector(up).normalized() * height / 2
        return self.add([c - u - v, c + u - v, c + u + v, c - u + v], [(0, 1, 2, 3)], [[(0, 0), (1, 0), (1, 1), (0, 1)]], mat)

    def disc(self, center, right, up, radius, mat, segments=40):
        """Disco com a imagem inteira do material."""
        c, u, v = Vector(center), Vector(right).normalized(), Vector(up).normalized()
        ring = [(math.cos(2 * math.pi * k / segments), math.sin(2 * math.pi * k / segments)) for k in range(segments)]
        return self.add([c + (u * x + v * y) * radius for x, y in ring], [tuple(range(segments))], [[(0.5 + x / 2, 0.5 + y / 2) for x, y in ring]], mat)

    def conduit(self, points, mat, r=0.0135, every=1.4):
        """Eletroduto com curvas, luvas e buchas nas pontas."""
        pts = [Vector(p) for p in points]
        path = [pts[0]]
        for a, p, b in zip(pts, pts[1:], pts[2:]):
            c = min(0.12, (a - p).length * 0.45, (b - p).length * 0.45)
            s, e = p + (a - p).normalized() * c, p + (b - p).normalized() * c
            path += [s * (1 - t) ** 2 + p * 2 * t * (1 - t) + e * t * t for t in (k / 6 for k in range(7))]
        path.append(pts[-1])
        self.sweep(path, r, mat, 14)
        for a, b in zip(pts, pts[1:]):
            d = (b - a).normalized()
            for k in range(int((b - a).length / every)):
                self.lathe(a + d * (0.5 + every * k), d, [(0, r), (0, r + 0.004), (0.02, r + 0.004), (0.02, r)], mat, 12)
        for p, d in ((pts[0], pts[1] - pts[0]), (pts[-1], pts[-2] - pts[-1])):
            self.lathe(p, d, [(0, 0), (0, r + 0.005), (0, r + 0.005), (0.018, r + 0.005), (0.018, r + 0.005), (0.018, r)], mat, 6)
        return self

    def gland(self, point, out, mat, r=0.0105):
        """Prensa-cabo: porca de encosto, corpo sextavado e porca de aperto, para fora em `out`. Devolve a ponta."""
        p, d = Vector(point), Vector(out).normalized()
        self.lathe(p - d * 0.004, d, [(0, r * 1.75), (0.009, r * 1.75), (0.009, r * 1.75), (0.009, r * 1.3), (0.013, r * 1.3)], mat, 6)
        self.lathe(p, d, [(0.009, r * 1.55), (0.022, r * 1.55), (0.022, r * 1.55), (0.034, r * 1.1), (0.034, r * 0.8)], mat, 20)
        return p + d * 0.03

    def flex(self, start, start_out, end, end_out, mat, r=0.0085, reach=0.18):
        """Cabo ou conduíte flexível entre duas pontas, saindo de cada uma na direção dada."""
        a, b = Vector(start), Vector(end)
        p, q = a + Vector(start_out).normalized() * reach, b + Vector(end_out).normalized() * reach
        path = [a * (1 - t) ** 3 + p * 3 * t * (1 - t) ** 2 + q * 3 * t * t * (1 - t) + b * t ** 3 for t in (k / 22 for k in range(23))]
        return self.sweep(path, r, mat, 12)

    def build(self, parent=None, origin=(0, 0, 0)):
        base = Vector(origin)
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata([v - base for v in self.verts], [], self.faces)
        for m in self.mats:
            mesh.materials.append(m)
        mesh.polygons.foreach_set("material_index", self.slots)
        mesh.polygons.foreach_set("use_smooth", self.smooth)
        layer = mesh.uv_layers.new(name="UVMap")
        layer.uv.foreach_set("vector", [c for face in self.uvs for uv in face for c in uv])
        mesh.set_sharp_from_angle(angle=math.radians(38))
        obj = bpy.data.objects.new(self.name, mesh)
        obj.location, obj.parent = base, parent
        bpy.context.scene.collection.objects.link(obj)
        return obj
