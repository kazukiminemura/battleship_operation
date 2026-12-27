"""Bake five original impact fans as a transparent Cycles atlas."""

from math import cos, exp, sin, tau
from pathlib import Path
from random import Random

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
(ROOT / "src/assets/impact").mkdir(exist_ok=True, parents=True)
W, H, FRAMES = 192, 128, 16
# Linear RGB emission, from the cooler wake to the incandescent fragments.
PALETTES = {
    "Steel": [(1, .12, .006), (2, .52, .02), (4, 1.3, .36)],
    "Spray": [(.08, .33, .54), (.36, .77, 1.1), (1.1, 1.6, 1.8)],
    "Laser": [(1, .005, .11), (3, .06, .2), (4, 1.5, 1.8)],
    "Rail": [(.015, .18, 1), (.025, .88, 3), (1.75, 3, 4)],
    "Fuel": [(.85, .04, .001), (3, .25, .005), (5, 1.4, .12)],
}
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 16
scene.cycles.max_bounces = 0
scene.cycles.use_denoising = False
scene.render.film_transparent = True
scene.render.resolution_percentage = 100
scene.render.resolution_x = W * len(PALETTES)
scene.render.resolution_y = H * FRAMES
scene.render.use_stamp_filename = False
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.filepath = "//../../src/assets/impact/impact.png"
scene.view_settings.view_transform = "Standard"
bpy.ops.object.camera_add(location=(W * len(PALETTES) / 2, H * FRAMES / 2, 400))
camera = scene.camera = bpy.context.object
camera.data.type = "ORTHO"
camera.data.ortho_scale = H * FRAMES
camera.data.clip_end = 1000


def emission(name, color):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    source = tree.nodes.new("ShaderNodeEmission")
    source.inputs["Color"].default_value = (*color, 1)
    output = tree.nodes.new("ShaderNodeOutputMaterial")
    tree.links.new(source.outputs[0], output.inputs["Surface"])
    return mat


def bake(column, family, colors):
    vertices, faces, slots = [], [], []

    def fleck(tip, tail, width, material):
        # Asymmetric spindle. The narrow end follows the particle's previous position.
        axis = (tip - tail).normalized()
        side = Vector((-axis.y, axis.x, 0)).normalized() * width
        depth = axis.cross(side)
        hub = tip.lerp(tail, .26)
        i = len(vertices)
        vertices.extend((tip, hub + side, hub + depth, hub - side, hub - depth, tail))
        for j in range(4):
            a, b = i + 1 + j, i + 1 + (j + 1) % 4
            faces.extend(((i, a, b), (i + 5, b, a)))
            slots.extend((material, material))

    rng = Random(341 + column)
    water = family == "Spray"
    electric = family in ("Laser", "Rail")
    streams = 12 if water else 32
    for i in range(streams):
        angle = rng.uniform(0, tau)
        strength = rng.uniform(.44, 1)
        if water:
            angle = (i / (streams - 1) - .5) * 2.68
        for j in range(48 if water else 6):
            theta = angle + rng.gauss(0, .045 if j < 4 else .17)
            power = strength * (1 if j == 0 else rng.uniform(.24, 1))
            if water:
                velocity = Vector((65 * sin(theta), 83 * cos(theta), rng.uniform(-24, 24)))
            else:
                velocity = Vector((86 * cos(theta), 48 * sin(theta) + 34, rng.uniform(-36, 36)))
            velocity *= power
            life = rng.uniform(.48, 1)
            radius = rng.uniform(.4, 1.3)
            span = rng.uniform(.014, .052)
            if j == 0 and not water:
                radius = 1.5 if family == "Fuel" else 1.05
                span = .18 if electric else .095
            gravity = 0 if electric else 67 if water else 34
            for frame in range(FRAMES):
                t = (frame + .6) / FRAMES
                if t >= life:
                    break
                origin = Vector(((column + .5) * W, (FRAMES - frame - .72) * H, 0))

                def position(age):
                    distance = 1 - exp(-5 * age)
                    return origin + velocity * distance - Vector((0, gravity * age**2, 0))

                tip, tail = position(t), position(max(0, t - span))
                if min(tip.y, tail.y) <= origin.y - 32:
                    continue
                size = radius * (1 - (t / life)**2)
                if (tip - tail).length < size * 2:
                    tail = tip - (tip - tail).normalized() * size * 2
                color = 2 if j == 0 or j % 5 == 2 else j % 2
                fleck(tip, tail, size, color)
                if electric and j == 0:
                    branch = tail.lerp(tip, .6) + Vector((3 * sin(i), 5 * cos(i), 1))
                    fleck(tip, branch, size * .48, 1)
    mesh = bpy.data.meshes.new(family)
    mesh.from_pydata(vertices, [], faces)
    for color in colors:
        mesh.materials.append(emission(family, color))
    mesh.polygons.foreach_set("material_index", slots)
    scene.collection.objects.link(bpy.data.objects.new(family, mesh))


for index, (family, colors) in enumerate(PALETTES.items()):
    bake(index, family, colors)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "assets/blender/impact.blend"), compress=True)
bpy.ops.render.render(write_still=True)
