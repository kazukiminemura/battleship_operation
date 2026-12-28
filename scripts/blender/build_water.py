"""Render an original 32-frame naval splash as one orthographic Cycles atlas."""

import sys
from math import cos, exp, sin, tau
from pathlib import Path
from random import Random

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
(ROOT / "src/assets/water").mkdir(exist_ok=True, parents=True)
WIDTH, HEIGHT, COLS, ROWS = 160, 192, 8, 4
CHASE = "--chase" in sys.argv
NAME = "chase-water" if CHASE else "water"
SCALE = 1.5 if CHASE else 1

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 8
scene.cycles.max_bounces = 0
scene.cycles.use_denoising = False
scene.render.film_transparent = True
scene.render.resolution_percentage = 100
scene.render.resolution_x = int(WIDTH * COLS * SCALE)
scene.render.resolution_y = int(HEIGHT * ROWS * SCALE)
scene.render.use_stamp_filename = False
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.filepath = f"//../../src/assets/water/{NAME}.png"
scene.view_settings.view_transform = "Standard"
bpy.ops.object.camera_add(location=(WIDTH * COLS / 2, HEIGHT * ROWS / 2, 400))
camera = scene.camera = bpy.context.object
camera.data.type = "ORTHO"
camera.data.ortho_scale = WIDTH * COLS
camera.data.clip_end = 1000

# Three densities of aerated water. A key light picks up the ridges of the jets.
bpy.ops.object.light_add(type="SUN", rotation=(.25, -1.05, -.65))
bpy.context.object.data.energy = 3.35 if CHASE else 4.1
bpy.context.object.data.angle = .18
materials = []
tints = [(.14, .30, .4), (.46, .64, .72), (.9, .97, 1)] if CHASE else [
    (.09, .33, .54), (.32, .64, .83), (.88, 1, 1)]
for name, tint in zip(("Deep", "Spray", "Foam"), tints):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*tint, 1)
    shader.inputs["Emission Color"].default_value = (*tint, 1)
    shader.inputs["Emission Strength"].default_value = .36
    shader.inputs["Roughness"].default_value = .37
    if CHASE:
        nodes = mat.node_tree.nodes
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 33
        noise.inputs["Detail"].default_value = 3
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = .62
        bump.inputs["Distance"].default_value = 1.8
        mat.node_tree.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        mat.node_tree.links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    materials.append(mat)


def water_curtain(origin, time, vertices, faces, slots):
    """Build the lifting core and fluted sheets swept out along its edges."""
    rng = Random(392)
    for jet in range(21):
        angle = jet * tau * .382
        spread = (jet / 20) ** 1.7
        t = time - rng.uniform(.0, .064)
        lift = rng.uniform(470, 582) * (1 - .5 * spread)
        width = rng.uniform(5, 10)
        peak = (lift - 655 * t) * t
        if t <= 0 or peak < 1:
            continue
        travel = (1 - exp(-2.5 * t)) / 2.5
        reach = (28 + 173 * spread) * travel
        # The upper rim flares and then tears away as denser water falls back.
        for row in range(21):
            u = row / 20
            a = angle + .16 * sin(6 * u + jet + time * 3)
            r = reach * (.32 + .68 * u)
            thickness = width * (1 - .5 * t) * (1 - u ** 12) * (1 + .19 * sin(11 * u + jet))
            for side in range(10):
                phase = side * tau / 10
                ripple = 1 + .23 * cos(phase * 3 + u * 7) + .13 * sin(row * 16 + side * 5 + jet)
                radial = r + thickness * ripple * cos(phase) * .63
                tangent = thickness * ripple * sin(phase)
                x = radial * cos(a) - tangent * sin(a)
                z = radial * sin(a) + tangent * cos(a)
                y = peak * u + 1.3 * sin(phase + row) * sin(u * tau)
                vertices.append(origin + Vector((x, y - z * .08, z)))
            if row > 0:
                start = len(vertices) - 20
                for side in range(10):
                    p, q = start + side, start + (side + 1) % 10
                    faces.append((p, p + 10, q + 10, q))
                    foam = u + .09 * sin(side + jet + u * 6)
                    slots.append(0 if foam < .17 else 1 if foam < .84 else 2)


def frame_mesh(index):
    vertices, faces, slots = [], [], []
    rng = Random(982)
    time = (index + .55) / (COLS * ROWS)
    origin = Vector(((index % COLS + .5) * WIDTH, (ROWS - 1 - index // COLS) * HEIGHT + 22, 0))
    if CHASE:
        water_curtain(origin, time, vertices, faces, slots)

    # Correlated velocities make plumes branch. Fine spray outruns the core.
    for jet in range(19):
        angle = jet * tau * .382
        spread = (jet / 18)**1.4
        velocity = rng.uniform(530, 647) * (1 - .49 * spread)
        lateral = 23 + spread * 260
        for particle in range(175 if CHASE else 105):
            mist = particle > (82 if CHASE else 64)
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
            pivot = origin + Vector((x, y - z * (.08 if CHASE else .23), z))
            radius = size * (1 - .6 * t)
            axis = Vector((vx * exp(-2.5 * t), vy - 1380 * t, vz * exp(-2.5 * t)))
            length = min(12, radius + axis.length * (.006 if mist else .018))
            if CHASE:
                length *= .82
                radius *= .85 if mist else 1.1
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
    if CHASE:
        mesh.polygons.foreach_set("use_smooth", [True] * len(faces))
    for mat in materials:
        mesh.materials.append(mat)
    mesh.polygons.foreach_set("material_index", slots)
    scene.collection.objects.link(bpy.data.objects.new(mesh.name, mesh))


for index in range(COLS * ROWS):
    frame_mesh(index)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / f"assets/blender/{NAME}.blend"), compress=True)
bpy.ops.render.render(write_still=True)
