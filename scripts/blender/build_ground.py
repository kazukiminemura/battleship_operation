"""Bake an oblique view of a ring of rolling soil, dust jets and ballistic debris."""

from math import cos, exp, sin, tau
from pathlib import Path
from random import Random

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
(ROOT / "src/assets/ground").mkdir(exist_ok=True, parents=True)
W, H, COLS, ROWS = 256, 160, 4, 6

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 16
scene.cycles.max_bounces = 0
scene.cycles.transparent_max_bounces = 20
scene.cycles.use_denoising = False
scene.render.film_transparent = True
scene.render.resolution_percentage = 100
scene.render.resolution_x = W * COLS
scene.render.resolution_y = H * ROWS
scene.render.use_stamp_filename = False
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.filepath = "//../../src/assets/ground/ground.png"
scene.view_settings.view_transform = "Standard"
bpy.ops.object.camera_add(location=(W * COLS / 2, H * ROWS / 2, 400))
camera = scene.camera = bpy.context.object
camera.data.type = "ORTHO"
camera.data.ortho_scale = W * COLS
camera.data.clip_end = 1000
bpy.ops.object.light_add(type="SUN", rotation=(-.72, -.55, 0))
bpy.context.object.data.energy = 3.7
bpy.context.object.data.angle = .36

materials = []
for name, tint, alpha in [
    ("Shale", (.072, .043, .031), 1), ("Clay", (.22, .103, .038), 1),
    ("Earth", (.34, .167, .067), .72), ("Dust", (.55, .333, .165), .35),
    ("Silt", (.62, .398, .215), .17),
]:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*tint, 1)
    shader.inputs["Emission Color"].default_value = (*tint, 1)
    shader.inputs["Emission Strength"].default_value = .32
    shader.inputs["Roughness"].default_value = .91
    shader.inputs["Alpha"].default_value = alpha
    materials.append(mat)

bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1)
sphere = bpy.context.object
points = [v.co.copy() for v in sphere.data.vertices]
triangles = [tuple(f.vertices) for f in sphere.data.polygons]
bpy.data.objects.remove(sphere, do_unlink=True)


def frame_mesh(index):
    rng = Random(153)
    t = (index + .55) / (ROWS * COLS)
    origin = Vector(((index % COLS + .5) * W, (ROWS - 1 - index // COLS) * H + 50, 0))
    verts, faces, slots = [], [], []

    def clod(x, y, z, size, aspect, slot, seed):
        center = origin + Vector((x, y - .33 * z, z))
        start = len(verts)
        for p in points:
            jitter = 1 + .2 * sin(21 * p.x + 53 * p.y + seed + t * 7)
            verts.append(center + Vector((p.x, p.y * aspect, p.z)) * size * jitter)
        faces.extend((start + a, start + b, start + c) for a, b, c in triangles)
        slots.extend([slot] * len(triangles))

    # A widening torus of tumbling smoke lobes. Hot dust lifts as it slows.
    for group in range(34):
        angle = group * tau / 34
        speed = rng.uniform(54, 93)
        lift = rng.uniform(7, 31)
        for j in range(10):
            a = angle + rng.gauss(0, .085)
            u = t - rng.uniform(0, .13)
            radius = speed * (1 - exp(-4 * u)) * rng.uniform(.61, 1.04)
            size = rng.uniform(3, 12) * (1 - exp(-12 * u)) * (1 + .55 * u)
            y = u * lift + rng.uniform(-1, 13) * sin(4 * u + j) + size * .53
            if u > 0:
                clod(cos(a) * radius, max(0, y), sin(a) * radius, size, .81, 4 if j > 3 else 3, group * 10 + j)

    # Ejecta follow clustered paths with separate vertical gravity and lateral drag.
    for jet in range(19):
        angle = jet * tau * .382
        velocity = rng.uniform(146, 386)
        lateral = rng.uniform(92, 258)
        for i in range(37):
            grit = i < 17
            power = rng.uniform(.44, 1.08) if grit else rng.uniform(.36, .95)
            a = angle + rng.gauss(0, .082)
            u = t - rng.uniform(0, .11)
            r = lateral * power * (1 - exp(-2.4 * u)) / 2.4
            y = u * (velocity * power - 540 * u)
            size = rng.uniform(.46, 2.87) if grit else rng.uniform(1.4, 5.5)
            if u > 0 and y > 0:
                clod(cos(a) * r, y, sin(a) * r, size, 1.35, i % 2 if grit else 2 + i % 3, jet * 37 + i)
    mesh = bpy.data.meshes.new(f"Earth {index:02d}")
    mesh.from_pydata(verts, [], faces)
    for mat in materials:
        mesh.materials.append(mat)
    mesh.polygons.foreach_set("material_index", slots)
    scene.collection.objects.link(bpy.data.objects.new(mesh.name, mesh))


for index in range(ROWS * COLS):
    frame_mesh(index)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "assets/blender/ground.blend"), compress=True)
bpy.ops.render.render(write_still=True)
