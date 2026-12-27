"""Render an original 32-frame naval splash as one orthographic Cycles atlas."""

from math import cos, exp, sin, tau
from pathlib import Path
from random import Random

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
(ROOT / "src/assets/water").mkdir(exist_ok=True, parents=True)
WIDTH, HEIGHT, COLS, ROWS = 160, 192, 8, 4

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 8
scene.cycles.max_bounces = 0
scene.cycles.use_denoising = False
scene.render.film_transparent = True
scene.render.resolution_percentage = 100
scene.render.resolution_x = WIDTH * COLS
scene.render.resolution_y = HEIGHT * ROWS
scene.render.use_stamp_filename = False
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.filepath = "//../../src/assets/water/water.png"
scene.view_settings.view_transform = "Standard"
bpy.ops.object.camera_add(location=(WIDTH * COLS / 2, HEIGHT * ROWS / 2, 400))
camera = scene.camera = bpy.context.object
camera.data.type = "ORTHO"
camera.data.ortho_scale = WIDTH * COLS
camera.data.clip_end = 1000

# Three densities of aerated water. A key light picks up the ridges of the jets.
bpy.ops.object.light_add(type="SUN", rotation=(.25, -1.05, -.65))
bpy.context.object.data.energy = 4.1
bpy.context.object.data.angle = .18
materials = []
for name, tint in [("Deep", (.09, .33, .54)), ("Spray", (.32, .64, .83)), ("Foam", (.88, 1, 1))]:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*tint, 1)
    shader.inputs["Emission Color"].default_value = (*tint, 1)
    shader.inputs["Emission Strength"].default_value = .36
    shader.inputs["Roughness"].default_value = .37
    materials.append(mat)


def frame_mesh(index):
    vertices, faces, slots = [], [], []
    rng = Random(982)
    time = (index + .55) / (COLS * ROWS)
    origin = Vector(((index % COLS + .5) * WIDTH, (ROWS - 1 - index // COLS) * HEIGHT + 22, 0))

    # Correlated velocities make plumes branch. Fine spray outruns the core.
    for jet in range(19):
        angle = jet * tau * .382
        spread = (jet / 18)**1.4
        velocity = rng.uniform(530, 647) * (1 - .49 * spread)
        lateral = 23 + spread * 260
        for particle in range(105):
            mist = particle > 64
            start = rng.uniform(0, .19) * rng.random()
            speed = rng.uniform(.62, 1.02) if mist else rng.uniform(.18, .92)
            vy = speed * velocity
            vx = cos(angle) * lateral * speed + rng.gauss(0, 22 if mist else 7)
            vz = sin(angle) * lateral * speed + rng.gauss(0, 12)
            size = rng.uniform(.45, 1.48) if mist else rng.uniform(1.45, 5.35)
            t = time - start
            if t <= 0:
                continue
            # Exponential horizontal drag and ballistic fall back to sea level.
            travel = (1 - exp(-2.5 * t)) / 2.5
            y = (vy - 690 * t) * t
            x, z = vx * travel, vz * travel
            if y <= 0 or abs(x) > 71:
                continue
            pivot = origin + Vector((x, y - z * .23, z))
            radius = size * (1 - .6 * t)
            axis = Vector((vx * exp(-2.5 * t), vy - 1380 * t, vz * exp(-2.5 * t)))
            length = min(12, radius + axis.length * (.006 if mist else .018))
            axis.normalize()
            side = Vector((-axis.y, axis.x, 0)).normalized() * radius
            depth = axis.cross(side)
            base = len(vertices)
            vertices.extend((pivot + length * axis, pivot + side, pivot + depth,
                             pivot - side, pivot - depth, pivot - length * axis))
            material = 2 if mist or speed > .80 else 1 if speed > .46 else 0
            for j in range(4):
                a, b = base + 1 + j, base + 1 + (j + 1) % 4
                faces.extend(((base, a, b), (base + 5, b, a)))
                slots.extend((material, material))
    mesh = bpy.data.meshes.new(f"Jet {index:02d}")
    mesh.from_pydata(vertices, [], faces)
    for mat in materials:
        mesh.materials.append(mat)
    mesh.polygons.foreach_set("material_index", slots)
    scene.collection.objects.link(bpy.data.objects.new(mesh.name, mesh))


for index in range(COLS * ROWS):
    frame_mesh(index)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "assets/blender/water.blend"), compress=True)
bpy.ops.render.render(write_still=True)
