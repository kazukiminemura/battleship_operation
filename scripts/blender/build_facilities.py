"""Bake original island installations to orthographic sprites for the combat map."""

import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from naval_parts import box, collections, loft, materials, part, rod, scene  # noqa: E402

OUT = ROOT / "src/assets/facilities"
OUT.mkdir(parents=True, exist_ok=True)

for name, rgb in {
    "concrete": (0.28, 0.30, 0.29),
    "runway": (0.105, 0.115, 0.125),
    "white": (0.72, 0.74, 0.70),
    "rust": (0.35, 0.085, 0.034),
    "yellow": (0.74, 0.41, 0.055),
    "copper": (0.13, 0.21, 0.22),
    "light": (0.97, 0.61, 0.16),
}.items():
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*rgb, 1)
    materials[name] = m

for name, material in materials.items():
    material.use_nodes = True
    nodes = material.node_tree.nodes
    shader = nodes.get("Principled BSDF")
    color = material.diffuse_color
    shader.inputs["Roughness"].default_value = 0.22 if name == "glass" else 0.71
    noise = nodes.new("ShaderNodeTexNoise")
    coords = nodes.new("ShaderNodeTexCoord")
    noise.inputs["Scale"].default_value = 0.22
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = (*(v * 0.42 for v in color[:3]), 1)
    ramp.color_ramp.elements[1].position = 0.75
    ramp.color_ramp.elements[1].color = color
    links = material.node_tree.links
    links.new(coords.outputs["Object"], noise.inputs["Vector"])
    links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], shader.inputs["Base Color"])


def slab(w, d):
    box("Concrete apron", (0, 0, 0.5), (w, d, 1), "concrete", 0.24)
    for x in range(10, w, 12):
        box("Expansion joint", (x - w / 2, 0, 1), (0.15, d, 0.05), "steel")
    for y in range(10, d, 12):
        box("Expansion joint", (0, y - d / 2, 1), (w, 0.15, 0.05), "steel")


def drum(x, y, z, r, h, material):
    rod("Cylinder", (x, y, z), (x, y, z + h), r, material, 32)


def blinds(x, y, z, w):
    box("Opening", (x, y, z), (w, 1, 5), "glass")
    for i in range(0, w, 5):
        box("Mullion", (x + i - w / 2, y - 0.45, z), (0.45, 0.4, 5), "edge")
    box("Sill", (x, y - 0.6, z - 2.6), (w + 1, 1.6, 0.56), "white")


def arch(x):
    return [
        (x, 25 * math.cos(i * math.pi / 22), 20 + 14 * math.sin(i * math.pi / 22))
        for i in range(23)
    ]


def hangar():
    slab(76, 56)
    box("Bay", (0, 0, 10.5), (68, 48, 20), "paint", 0.4)
    loft("Barrel roof", [arch(-35), arch(35)], "edge")
    for x in range(-34, 35, 4):
        ring = arch(x)
        loft(
            "Standing seam",
            [ring, [(a + 0.4, b * 1.018, c + 0.45) for a, b, c in ring]],
            "steel",
            smooth=True,
        )
        box("Rib", (x, -24, 11), (0.66, 1, 20), "edge")
    blinds(0, -24.6, 15, 62)
    box("Roof monitor", (0, 0, 34), (52, 6, 2.5), "steel", 0.45)
    box("Ridge cap", (0, 0, 35.6), (55, 8, 0.8), "edge")
    box("Large sliding door", (34, 0, 11), (1, 43, 20), "dark")
    for i in [-1, 1]:
        box("Panel", (35, 16 * i, 11), (1, 11, 20), "steel")
        for t in range(12, 22, 3):
            box("Brace", (36, i * t, 11), (0.7, 0.6, 20), "edge")
        box("Caution", (36, i * 10.5, 11), (0.65, 1, 19), "yellow")
        box("Roof lights", (35, 9 * i, 25), (0.6, 16, 3), "glass")
    box("Door header", (36, 0, 21.6), (2, 46, 1), "white")


def depot():
    slab(123, 95)
    box("Pump house", (-6, 23, 16), (100, 36, 31), "paint", 0.55)
    loft(
        "Seamed roof",
        [[(x, 3, 31), (x, 23, 43), (x, 43, 31)] for x in [-58, 46]],
        "steel",
    )
    for x in range(-57, 46, 6):
        for y in [3, 43]:
            rod("Rib", (x, y, 31.4), (x, 23, 43.4), 0.39)
    blinds(-6, 5, 23, 92)
    for x in [-40, 0, 40]:
        drum(x, -21, 1, 17, 34, "white")
        for z in [2, 19, 33]:
            drum(x, -21, z, 17.45, 1.45, "rust" if z == 19 else "steel")
        drum(x, -21, 35, 16.7, 1, "edge")
        drum(x, -21, 36, 5, 1, "steel")
        for i in range(14):
            a = i * math.tau / 14
            b = (i + 1) * math.tau / 14
            start = (x + 16 * math.cos(a), -21 + 16 * math.sin(a), 39)
            rod("Stanchion", start, (*start[:2], 35), 0.31, "steel")
            rod(
                "Safety railing",
                start,
                (x + 16 * math.cos(b), -21 + 16 * math.sin(b), 39),
                0.33,
                "steel",
            )
        rod("Intake", (x, -38, 4), (x, -38, 37), 0.75, "rust")
        rod("Intake", (x, -38, 37), (x, -25, 37), 0.75, "rust")
    rod("Main pipe", (-58, -40, 4), (58, -40, 4), 1.6, "rust")
    for x in range(-50, 51, 10):
        box("Support", (x, -40, 2), (2, 4, 2), "steel")


def tower():
    slab(38, 36)
    box("Stairwell", (0, 0, 28), (22, 21, 55), "concrete", 0.7)
    for h in [13, 26, 39, 52]:
        blinds(0, -10.5, h - 3, 17)
        box("Balcony", (0, 0, h), (25, 24, 1.3), "edge")
    box("Observation deck", (0, 0, 55), (37, 35, 4), "white", 0.45)
    box("Control room", (0, 0, 62), (33, 31, 11), "glass", 0.36)
    for x in range(-16, 17, 4):
        box("Window posts", (x, -15.7, 62), (0.7, 1, 11), "white")
        box("Window posts", (16.7, x * 0.95, 62), (1, 0.7, 11), "white")
    box("Roof", (0, 0, 68), (37, 35, 2), "edge", 0.44)
    box("Generator", (-6, 4, 71), (14, 10, 5), "steel", 0.7)
    rod("Antenna", (10, 0, 69), (10, 0, 87), 0.56, "rust")
    drum(10, 0, 87, 0.9, 1, "light")


def command():
    slab(117, 94)
    box("Bunker", (0, 0, 12), (103, 77, 22), "concrete", 2)
    for x in range(-45, 46, 10):
        box("Buttress", (x, -39, 10), (4, 5, 20), "paint")
    box("Entrance", (0, -40, 11), (21, 2, 17), "dark")
    box("Canopy", (0, -41, 20), (27, 8, 2), "edge")
    box("Roof", (0, 0, 24), (108, 83, 5), "edge", 1)
    box("Operations", (0, 0, 39), (88, 60, 25), "paint", 1.2)
    blinds(0, -30, 43, 80)
    for y in range(-23, 24, 10):
        box("Slit", (44, y, 42), (2, 7, 5), "glass")
    box("Cap", (0, 0, 52), (94, 66, 5), "edge", 1)
    box("Signal room", (-20, 0, 61), (37, 36, 15), "concrete")
    blinds(-20, -18, 64, 32)
    box("Cap", (-20, 0, 69), (42, 41, 3), "white", 1)
    rod("Mast", (-19, 0, 70), (-19, 0, 97), 0.8, "steel")
    rod("Crossbar", (-29, 0, 89), (-9, 0, 89), 0.72)
    for i in [10, 23, 36]:
        box("Vent", (i, 0, 57), (8, 16, 6), "steel", 0.8)
        for y in range(-7, 8, 3):
            box("Grille", (i, y, 60), (8, 1, 1), "edge")


def radar():
    slab(54, 48)
    box("Radio room", (0, 0, 12), (43, 37, 23), "concrete", 0.7)
    blinds(0, -18.6, 17, 35)
    box("Roof", (0, 0, 25), (46, 40, 3), "edge")
    for level in range(5):
        z = 26 + level * 16
        r = 15 - 2 * level
        for i in range(4):
            sx, sy = [(1, 1), (-1, 1), (-1, -1), (1, -1)][i]
            rod(
                "Truss",
                (sx * r, sy * r, z),
                (sx * (r - 2), sy * (r - 2), z + 16),
                1.3,
                "rust" if level % 2 else "white",
            )
            rod(
                "Brace",
                (sx * r, sy * r, z),
                (-sy * (r - 2), sx * (r - 2), z + 16),
                0.76,
                "steel",
            )
        box("Landing", (0, 0, z), (r * 2 + 2, r * 2 + 2, 1.75), "steel")
    drum(0, 0, 106, 9, 6, "paint")
    for x in range(-32, 33, 4):
        rod("Dipole", (x, x * 0.75, 112), (x, x * 0.75, 137), 0.66, "white")
    for z in [112, 125, 137]:
        rod("Array", (-32, -24, z), (32, 24, z), 1, "steel")
        rod("Array strut", (0, 0, 110), (25, 19, z), 0.74, "steel")


scene.render.engine = "CYCLES"
scene.cycles.samples = 5
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 2
scene.render.film_transparent = True
scene.render.resolution_x = 320
scene.render.resolution_percentage = 100
scene.render.image_settings.color_mode = "RGBA"
scene.world = bpy.data.worlds.new("Cloudy sky")
scene.world.color = (0.54, 0.67, 0.78)
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
bpy.ops.object.light_add(type="SUN", location=(0, 0, 200))
sun = bpy.context.object
sun.data.energy = 4.6
sun.data.angle = 0.18
sun.rotation_euler = Vector((0.25, 0.65, -1)).to_track_quat("-Z", "Y").to_euler()
bpy.ops.object.camera_add()
camera = scene.camera = bpy.context.object
camera.data.type = "ORTHO"
elevation = math.asin(0.565)
direction = Vector((1, -1, math.sqrt(2) * math.tan(elevation))).normalized()
camera.rotation_euler = (-direction).to_track_quat("-Z", "Y").to_euler()
for i, (build, width, height) in enumerate(
    [
        (hangar, 138, 320),
        (depot, 226, 320),
        (command, 220, 320),
        (radar, 124, 640),
        (tower, 82, 544),
    ]
):
    col = part(build.__name__)
    build()
    origin = Vector((i * 205, 0, 0))
    for obj in col.objects:
        obj.location += origin
    scene.render.resolution_y = height
    camera.data.ortho_scale = width / math.sqrt(2) * height / 320
    camera.location = origin + direction * 380
    camera.data.shift_y = 0.3 if height > 320 else 0.2
    for candidate in collections.values():
        candidate.hide_render = candidate != col
    scene.render.filepath = str(OUT / (build.__name__ + ".png"))
    bpy.ops.render.render(write_still=True)
for candidate in collections.values():
    candidate.hide_render = False
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(
    filepath=str(ROOT / "assets/blender/facilities.blend"), compress=True
)
