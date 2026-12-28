"""Bake a pair of bubble trails, a breaking crest and a tube splash in Cycles."""

from math import cos, sin, pi
from pathlib import Path
from random import Random

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
WIDTH, HEIGHT = 192, 128
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 12
scene.cycles.max_bounces = 0
scene.cycles.use_denoising = False
scene.render.film_transparent = True
scene.render.resolution_percentage = 100
scene.render.resolution_x = WIDTH * 4
scene.render.resolution_y = HEIGHT
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.file_format = "PNG"
scene.render.filepath = "//../../src/assets/water/chase-wake.png"
scene.view_settings.view_transform = "Standard"
bpy.ops.object.camera_add(location=(WIDTH * 2, HEIGHT / 2, 300))
scene.camera = bpy.context.object
scene.camera.data.type = "ORTHO"
scene.camera.data.ortho_scale = WIDTH * 4
bpy.ops.object.light_add(type="SUN", rotation=(.33, -.75, .28))
bpy.context.object.data.energy = 3.45

materials = []
for name, color in [
    ("Undertow", (.13, .42, .53, 1)),
    ("Spindrift", (.46, .75, .79, 1)),
    ("Whitecaps", (.94, .98, 1, 1)),
]:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = color
    shader.inputs["Emission Color"].default_value = color
    shader.inputs["Emission Strength"].default_value = .43
    shader.inputs["Roughness"].default_value = .28
    materials.append(mat)


def build_tile(index, name):
    rng = Random(734 + index)
    vertices, faces, slots = [], [], []

    def droplet(x, y, z, r, stretch, angle):
        if abs(x) + r * stretch > 94 or abs(y) + r * stretch > 62:
            return
        point = Vector(((index + .5) * WIDTH + x, HEIGHT / 2 + y, z))
        axis = Vector((cos(angle), sin(angle), 0)) * r * stretch
        tangent = Vector((-sin(angle), cos(angle), 0)) * r
        normal = Vector((0, 0, r))
        start = len(vertices)
        vertices.extend((point + axis, point + tangent, point + normal,
                         point - tangent, point - normal, point - axis))
        for i in range(4):
            a, b = start + 1 + i, start + 1 + (i + 1) % 4
            faces.extend(((start, a, b), (start + 5, b, a)))
            shade = 2 if z > 1 else 1 if z > -3 else 0
            slots.extend((shade, shade))

    if index < 3:
        # Correlated clusters of bubbles, with quieter water in the troughs.
        for _ in range(145):
            x = rng.uniform(-89, 89)
            envelope = cos(x / 90 * pi * .5)
            y = rng.gauss(0, 9 if index == 2 else 18) * envelope + 5 * sin(x * .09 + index)
            for _ in range(15):
                radius = rng.uniform(.4, 3.8) * envelope ** .45
                z = rng.uniform(-6, 8) - radius
                droplet(x + rng.gauss(0, 7), y + rng.gauss(0, 4), z,
                        radius, rng.uniform(1, 3.5), rng.uniform(-.44, .44))
    else:
        # At a tube the water parts in low arcs, with a few faster drops.
        for _ in range(25):
            spread = rng.uniform(-83, 83)
            lift = rng.uniform(22, 112) * (1 - abs(spread) / 127)
            for _ in range(80):
                t = rng.random() ** 1.65
                x = spread * t + rng.gauss(0, 6)
                y = lift * t * (2 - t) - 45 + rng.gauss(0, 4)
                r = rng.uniform(.5, 4.5) * (1 - .88 * t)
                droplet(x, y, rng.uniform(-7, 8) + t * 4, r, 2.2, pi / 2 - spread / 72)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.polygons.foreach_set("use_smooth", [True] * len(faces))
    for mat in materials:
        mesh.materials.append(mat)
    mesh.polygons.foreach_set("material_index", slots)
    scene.collection.objects.link(bpy.data.objects.new(name, mesh))


for i, name in enumerate(("Bubbles 1", "Bubbles 2", "Crest", "Spray")):
    build_tile(i, name)

bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "assets/blender/chase-wake.blend"), compress=True)
bpy.ops.render.render(write_still=True)
