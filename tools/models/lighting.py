"""Luz da casa de caldeira: a mesma no render de aprovação, na luz gravada e no panorama dos reflexos."""

import bpy
from mathutils import Vector

from caldeira.sizes import LAMP_Z, LAMPS, MODERN, ROOM


def light_plant(scene):
    """Sol pelas janelas do fundo e pelo telhado, céu claro e as luminárias."""
    world = bpy.data.worlds.new("ceu")
    scene.world = world
    world.use_nodes = True
    sky = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    sky.inputs[0].default_value, sky.inputs[1].default_value = (0.55, 0.72, 1, 1), 2.2
    sun = bpy.data.lights.new("sol", "SUN")
    sun.energy, sun.angle, sun.color = 9, 0.02, (1, 0.93, 0.82)
    holder = bpy.data.objects.new("sol", sun)
    holder.rotation_euler = Vector((-0.55, 0.75, -0.62)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(holder)
    for x, y in LAMPS:
        lamp = bpy.data.lights.new("luminaria", "AREA")
        lamp.shape, lamp.size, lamp.energy, lamp.color = "DISK", 0.3, 165 if MODERN else 150, (1, 0.98, 0.95) if MODERN else (1, 0.95, 0.87)
        holder = bpy.data.objects.new("luminaria", lamp)
        holder.location = (x, y, LAMP_Z - 0.02)
        scene.collection.objects.link(holder)
    if MODERN:
        light_room(scene)


def light_room(scene):
    """Placas de LED do teto da sala de controle."""
    for x in (-9.0, -7.4, -5.9):
        lamp = bpy.data.lights.new("placa_led", "AREA")
        lamp.shape, lamp.size, lamp.size_y, lamp.energy, lamp.color = "RECTANGLE", 1.1, 0.28, 32, (0.97, 0.98, 1)
        holder = bpy.data.objects.new("placa_led", lamp)
        holder.location = (x, -7.95, ROOM[2] - 0.04)
        scene.collection.objects.link(holder)


def use_gpu(scene):
    """Cycles na placa de vídeo, se houver uma da NVIDIA."""
    preferences = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA"):
        try:
            preferences.compute_device_type = kind
        except TypeError:
            continue
        preferences.get_devices()
        for device in preferences.devices:
            device.use = device.type == kind
        scene.cycles.device = "GPU"
        return
