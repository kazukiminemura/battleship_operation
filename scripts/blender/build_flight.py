"""Build the original naval projectile atlas or its multi-angle chase camera variant."""

from math import cos, sin, tau
import sys
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parents[2]
ATLAS = ROOT / "src/assets/flight"
ATLAS.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 12
scene.cycles.max_bounces = 2
scene.cycles.use_denoising = True
scene.render.resolution_x = 768
scene.render.resolution_y = 1152
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.render.use_stamp_filename = False
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.world = bpy.data.worlds.new("Overcast")
scene.world.color = (0.32, 0.43, 0.62)
bpy.ops.object.camera_add(location=(0, 0, 16))
camera = scene.camera = bpy.context.object
camera.data.type = "ORTHO"
camera.data.ortho_scale = 12


def material(name, rgb, metal=0.48):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*rgb, 1)
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Roughness"].default_value = 0.28
    return mat


steel = material("Machined steel", (0.42, 0.52, 0.62), 0.73)
dark = material("Gunmetal", (0.036, 0.063, 0.095))
gold = material("Brass", (0.95, 0.46, 0.06), 0.68)
red = material("Vermilion", (0.91, 0.035, 0.012), 0.2)
white = material("Ivory", (0.86, 0.88, 0.89), 0.15)
sea = material("Oxide", (0.04, 0.2, 0.24))
green = material("Olive", (0.21, 0.24, 0.115), 0.3)


def cell(index, name):
    parent = bpy.data.objects.new(name, None)
    scene.collection.objects.link(parent)
    parent.location = (4 * (index % 2) - 2, 5 - 2 * (index // 2), 0)
    return parent


def shape(parent, name, vertices, faces, material, smooth=False):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    obj.parent = parent
    scene.collection.objects.link(obj)
    if smooth:
        for polygon in mesh.polygons:
            polygon.use_smooth = len(polygon.vertices) == 4
    else:
        edge = obj.modifiers.new("Machined edges", "BEVEL")
        edge.width = 0.015
        edge.segments = 2
    return obj


def lathe(parent, material, profile, *, capped=True):
    n = 48
    vertices = [
        (x, r * cos(tau * i / n), r * sin(tau * i / n))
        for x, r in profile
        for i in range(n)
    ]
    faces = [tuple(reversed(range(n))), tuple(range(len(vertices) - n, len(vertices)))] if capped else []
    for j in range(0, len(vertices) - n, n):
        for i in range(n):
            a, b = j + i, j + (i + 1) % n
            faces.append((a, b, b + n, a + n))
    return shape(parent, material.name, vertices, faces, material, True)


def ring(parent, material, x, width, radius):
    lathe(
        parent,
        material,
        [
            (x, radius * 0.96),
            (x + 0.01, radius),
            (x + width - 0.01, radius),
            (x + width, radius * 0.96),
        ],
    )


def fins(parent, x, radius, height, chord, mat):
    profile = [
        (x, radius),
        (x + chord, radius),
        (x + chord * 0.28, height),
        (x - 0.14, height),
    ]
    airfoils(parent, profile, mat, 4, 0.35)


def airfoils(parent, profile, mat, count, roll, thickness=0.025):
    for i in range(count):
        obj = shape(
            parent,
            "Stabilizer",
            [(u, v, z) for z in [-thickness, thickness] for u, v in profile],
            [
                (3, 2, 1, 0),
                (4, 5, 6, 7),
                (0, 1, 5, 4),
                (1, 2, 6, 5),
                (2, 3, 7, 6),
                (3, 0, 4, 7),
            ],
            mat,
        )
        obj.rotation_euler.x = i * tau / count + roll


shell_types = [("AP", steel, dark), ("HE", green, red), ("SAP", dark, white)]


def build_shell(shell, i, paint, nose):
    lathe(
        shell,
        paint,
        [(-1.72, 0.42), (-1.63, 0.49), (-1.4, 0.5), (0.36, 0.5), (0.66, 0.47)],
    )
    lathe(
        shell,
        nose,
        [(0.65, 0.47), (0.93, 0.41), (1.19, 0.32), (1.5, 0.18), (1.74, 0.035)],
    )
    ring(shell, gold, -1.42, 0.23, 0.53)
    ring(shell, gold, -1.06, 0.085, 0.52)
    ring(shell, white if i == 0 else gold, 0.37, 0.135, 0.5)


def chase_views(names):
    # Positive Y rotation sends the nose away from the camera on +Z.
    # A 128 x 64 px cell spans 4 x 2 scene units, in steps of 15 degrees.
    camera.data.ortho_scale = 52
    scene.render.resolution_x = 1664
    scene.render.resolution_y = 64 * len(names)
    for row, name in enumerate(names):
        for column in range(13):
            angle = 90 - column * 15
            body = cell(0, f"{name} {angle:+d}")
            body.location = (4 * (column - 6), len(names) - 1 - 2 * row, 0)
            body.rotation_euler.y = angle * tau / 360
            yield row, body


def chase_shells():
    tracer = material("Tracer insert", (1.0, 0.32, 0.025), 0.2)
    glow = tracer.node_tree.nodes.get("Principled BSDF")
    glow.inputs["Emission Color"].default_value = (1, 0.24, 0.025, 1)
    glow.inputs["Emission Strength"].default_value = 5
    for row, shell in chase_views([name for name, _, _ in shell_types]):
        _, paint, nose = shell_types[row]
        build_shell(shell, row, paint, nose)
        # Recessed base, brass rim, luminous tracer and crimp grooves.
        lathe(shell, dark, [(-1.74, 0.38), (-1.71, 0.41)])
        ring(shell, gold, -1.76, 0.035, 0.27)
        lathe(shell, tracer, [(-1.77, 0.18), (-1.755, 0.19)])
        for x in (-1.36, -1.27):
            ring(shell, dark, x, 0.03, 0.534)


def chase_missile(body, kind, exhaust):
    paint, cap, radius = [(white, dark, 0.19), (green, gold, 0.16), (steel, red, 0.145)][kind]
    lathe(body, paint, [(-1.59, 0.13), (-1.42, radius), (0.92, radius), (1.1, radius * 0.94)])
    lathe(body, cap, [(1.09, radius * 0.94), (1.29, radius * 0.83), (1.5, radius * 0.6),
                      (1.7, radius * 0.23), (1.75, 0.018)])
    for x, width, band in [(-1.41, 0.08, dark), (-0.79, 0.035, steel), (0.69, 0.13, red),
                           (0.88, 0.05, gold)]:
        ring(body, band, x, width, radius + 0.007)
    # Heat-stained lip around a luminous throat. The game adds the moving plume.
    lathe(body, dark, [(-1.73, 0.16), (-1.62, 0.12), (-1.53, 0.14)])
    ring(body, steel, -1.745, 0.04, 0.165)
    lathe(body, exhaust, [(-1.75, 0.112), (-1.72, 0.12)])
    fins(body, -1.48, radius * 0.78, [0.46, 0.34, 0.54][kind], 0.56, paint)
    if kind == 0:
        # Long opposed wings distinguish the cruise silhouette from a SAM.
        wing = [(-0.34, 0.12), (0.27, 0.12), (-0.38, 0.88), (-0.61, 0.88)]
        airfoils(body, wing, white, 2, 0.25, 0.028)
    elif kind == 2:
        fins(body, -0.61, 0.12, 0.44, 1.06, white)
        fins(body, 0.38, 0.12, 0.27, 0.24, steel)


def chase_torpedo(body):
    lathe(body, steel, [(-1.55, 0.08), (-1.26, 0.16), (-0.93, 0.2), (1.05, 0.2)])
    lathe(body, sea, [(1.04, 0.2), (1.53, 0.2), (1.68, 0.155), (1.73, 0.09), (1.75, 0.03)])
    ring(body, gold, 1.04, 0.07, 0.209)
    ring(body, dark, -0.86, 0.055, 0.205)
    fins(body, -1.34, 0.1, 0.37, 0.4, dark)
    lathe(body, gold, [(-1.75, 0.035), (-1.67, 0.078), (-1.51, 0.078)])
    for i in range(5):
        # Pitch and sweep the outer edges of each bronze blade.
        blade = shape(body, "Propeller blade", [
            (-1.66, 0.045, -0.023), (-1.62, 0.21, -0.034), (-1.61, 0.26, 0.01),
            (-1.68, 0.22, 0.104), (-1.71, 0.14, 0.1), (-1.69, 0.045, 0.02),
        ], [(0, 1, 2, 3, 4, 5)], gold)
        blade.rotation_euler.x = tau * i / 5
        blade.modifiers.new("Blade thickness", "SOLIDIFY").thickness = 0.024


def chase_bomb(body):
    lathe(body, green, [(-1.72, 0.085), (-1.03, 0.16), (-0.32, 0.34), (0.1, 0.37),
                        (1.02, 0.37), (1.34, 0.31), (1.55, 0.21), (1.67, 0.089)])
    ring(body, gold, 0.8, 0.15, 0.38)
    ring(body, steel, 1.65, 0.10, 0.082)
    ring(body, dark, -1.75, 0.1, 0.105)
    fins(body, -1.59, 0.08, 0.54, 1.18, green)
    # An open cylindrical tail brace, visible when the bomb drops away.
    brace = lathe(body, green, [(-1.71, 0.54), (-1.45, 0.54)], capped=False)
    brace.modifiers.new("Tail band thickness", "SOLIDIFY").thickness = 0.024


def chase_ordnance():
    nozzle = material("Nozzle glow", (1, 0.24, 0.01), 0.10)
    glow = nozzle.node_tree.nodes.get("Principled BSDF")
    glow.inputs["Emission Color"].default_value = (1, 0.25, 0.035, 1)
    glow.inputs["Emission Strength"].default_value = 7
    for row, body in chase_views(["Cruise", "Rocket", "SAM", "Torpedo", "Aerial bomb"]):
        if row < 3:
            chase_missile(body, row, nozzle)
        elif row == 3:
            chase_torpedo(body)
        else:
            chase_bomb(body)


def side_views():
    for i, (name, paint, nose) in enumerate(shell_types):
        build_shell(cell(i, name), i, paint, nose)

    for i, (name, paint, nose) in enumerate(
        [("Cruise", white, dark), ("Rocket", green, gold), ("SAM", steel, red)]
    ):
        missile = cell(i + 3, name)
        lathe(missile, paint, [(-1.6, 0.165), (-1.52, 0.21), (0.92, 0.21), (1.22, 0.18)])
        lathe(missile, nose, [(1.21, 0.18), (1.46, 0.125), (1.72, 0.025)])
        ring(missile, red, 0.74, 0.13, 0.218)
        ring(missile, dark, -1.74, 0.18, 0.19)
        ring(missile, gold, -1.57, 0.08, 0.2)
        fins(missile, -1.52, 0.15, 0.51, 0.58, steel)
        if i != 1:
            fins(
                missile,
                -0.63 if i == 0 else 0.45,
                0.16,
                0.77 if i == 0 else 0.41,
                1.02 if i == 0 else 0.47,
                white,
            )

    fish = cell(6, "Torpedo")
    lathe(fish, steel, [(-1.61, 0.09), (-1.38, 0.19), (-1.04, 0.23), (0.89, 0.23)])
    lathe(fish, sea, [(0.88, 0.23), (1.45, 0.23), (1.61, 0.18), (1.69, 0.11), (1.72, 0.02)])
    ring(fish, gold, 0.87, 0.12, 0.236)
    ring(fish, gold, -1.73, 0.12, 0.27)
    fins(fish, -1.45, 0.095, 0.41, 0.48, dark)

    bomb = cell(7, "Aerial bomb")
    lathe(
        bomb,
        green,
        [
            (-1.71, 0.09),
            (-1.04, 0.19),
            (-0.28, 0.45),
            (0.07, 0.48),
            (0.96, 0.48),
            (1.29, 0.41),
            (1.52, 0.28),
            (1.67, 0.1),
        ],
    )
    ring(bomb, gold, 0.76, 0.19, 0.49)
    ring(bomb, steel, 1.63, 0.12, 0.1)
    fins(bomb, -1.58, 0.08, 0.57, 1.15, green)

    charge = cell(8, "Depth charge")
    lathe(charge, dark, [(-1.31, 0.72), (-1.21, 0.8), (1.21, 0.8), (1.31, 0.72)])
    for x in (-1.13, 0.92):
        ring(charge, steel, x, 0.21, 0.85)
    ring(charge, gold, 0.51, 0.18, 0.82)
    ring(charge, steel, 1.3, 0.16, 0.27)

    mine = cell(9, "Contact mine")
    lathe(
        mine,
        sea,
        [(-0.56 * cos(tau * i / 48), 0.56 * sin(tau * i / 48)) for i in range(25)],
    )
    ring(mine, steel, -0.04, 0.08, 0.58)
    for i in range(8):
        spike = lathe(mine, gold, [(0.48, 0.12), (0.65, 0.079), (0.87, 0.066)])
        spike.rotation_euler.z = i * tau / 8 + 0.18

    arrow = cell(10, "Ballista bolt")
    ring(arrow, gold, -1.7, 2.77, 0.078)
    fins(arrow, -1.51, 0.04, 0.26, 0.6, red)
    lathe(arrow, steel, [(0.85, 0.11), (1.1, 0.24), (1.76, 0.01)])

    balloon = cell(11, "Barrage balloon")
    lathe(
        balloon,
        white,
        [(-1.53 * cos(tau * i / 48), 0.81 * sin(tau * i / 48)) for i in range(25)],
    )
    ring(balloon, red, 0.5, 0.14, 0.78)
    ring(balloon, dark, -0.54, 0.05, 0.776)
    fins(balloon, -1.45, 0.18, 0.84, 0.97, gold)


if "--ordnance" in sys.argv:
    output = "chase-ordnance"
    chase_ordnance()
elif "--chase" in sys.argv:
    output = "chase-shells"
    chase_shells()
else:
    output = "flight"
    side_views()

for location, power, color in [
    ((0, 8, 4), 1900, (1, 0.94, 0.84)),
    ((0, -7, 1), 620, (0.46, 0.72, 1)),
]:
    bpy.ops.object.light_add(type="AREA", location=location)
    light = bpy.context.object
    light.rotation_euler = (-light.location).to_track_quat("-Z", "Y").to_euler()
    light.data.shape = "RECTANGLE"
    light.data.size = 14
    light.data.size_y = 3
    if output != "flight":
        light.data.size = 64
        power *= 4
    light.data.energy = power
    light.data.color = color

scene.render.filepath = f"//../../src/assets/flight/{output}.png"
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(
    filepath=str(ROOT / f"assets/blender/{output}.blend"), compress=True
)
bpy.ops.render.render(write_still=True)
