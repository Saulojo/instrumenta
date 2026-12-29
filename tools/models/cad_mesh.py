"""Redução de malhas de CAD sem estragar o sombreamento.

Menos triângulos mudam pouco a forma, mas a luz numa face plana passa a "escorrer" para as quinas, e a peça parece
amassada. Aqui as normais vêm da peça antes da redução, e seguem num atributo próprio (`N`), porque as edições de malha
seguintes apagariam as do Blender.
"""

import math

import bpy
import numpy as np


def only(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def smooth(o, sharp):
    """Suaviza até o ângulo `sharp`, com as faces grandes mandando na normal."""
    o.data.shade_smooth()
    o.data.set_sharp_from_angle(angle=math.radians(sharp))
    only(o)
    modifier = o.modifiers.new("peso", "WEIGHTED_NORMAL")
    modifier.mode, modifier.weight, modifier.keep_sharp = "FACE_AREA_WITH_ANGLE", 90, True
    bpy.ops.object.modifier_apply(modifier="peso")


def count(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


def reduce(o, budget, sharp=35):
    """Reduz a `budget` triângulos e copia as normais da peça original."""
    o.modifiers.clear()
    if count(o) <= budget:
        smooth(o, sharp)
        store_normals(o)
        return
    original = o.copy()
    original.data = o.data.copy()
    bpy.context.scene.collection.objects.link(original)
    smooth(original, sharp)
    only(o)
    modifier = o.modifiers.new("reduz", "DECIMATE")
    modifier.ratio = budget / count(o)
    bpy.ops.object.modifier_apply(modifier="reduz")
    o.data.shade_smooth()
    o.data.set_sharp_from_angle(angle=math.radians(sharp))
    modifier = o.modifiers.new("normais", "DATA_TRANSFER")
    modifier.object, modifier.use_loop_data = original, True
    modifier.data_types_loops, modifier.loop_mapping = {"CUSTOM_NORMAL"}, "NEAREST_POLYNOR"
    bpy.ops.object.modifier_apply(modifier="normais")
    mesh = original.data
    bpy.data.objects.remove(original)
    bpy.data.meshes.remove(mesh)
    store_normals(o)


def store_normals(o):
    me = o.data
    normal = np.empty(len(me.loops) * 3, np.float32)
    me.corner_normals.foreach_get("vector", normal)
    if "N" in me.attributes:
        me.attributes.remove(me.attributes["N"])
    me.attributes.new("N", "FLOAT_VECTOR", "CORNER").data.foreach_set("vector", normal)


def turn_normals(me, matrix):
    """Acompanha um giro aplicado à malha."""
    if "N" not in me.attributes:
        return
    layer = me.attributes["N"]
    normal = np.empty(len(me.loops) * 3, np.float32)
    layer.data.foreach_get("vector", normal)
    turn = np.array(matrix.to_3x3().normalized(), np.float32)
    layer.data.foreach_set("vector", (normal.reshape(-1, 3) @ turn.T).ravel())


def apply_normals(o):
    """Põe as normais guardadas de volta na malha."""
    me = o.data
    if "N" not in me.attributes:
        return
    n = len(me.loops)
    kept, now, face = np.empty(n * 3, np.float32), np.empty(n * 3, np.float32), np.empty(len(me.polygons) * 3, np.float32)
    total = np.empty(len(me.polygons), np.int32)
    me.attributes["N"].data.foreach_get("vector", kept)
    me.corner_normals.foreach_get("vector", now)
    me.polygons.foreach_get("normal", face)
    me.polygons.foreach_get("loop_total", total)
    kept, now, face = kept.reshape(-1, 3), now.reshape(-1, 3), np.repeat(face.reshape(-1, 3), total, 0)
    side = (kept * face).sum(1)
    kept = np.where(side[:, None] < 0, -kept, kept)
    # Longe demais da face (mais de uns 75°) ou sem valor: fica a normal da própria malha.
    good = (np.linalg.norm(kept, axis=1) > 0.5) & (np.abs(side) > 0.25)
    me.normals_split_custom_set(np.where(good[:, None], kept, now).tolist())
