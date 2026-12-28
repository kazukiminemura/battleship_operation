"""Bake four self-shadowing powder smoke volumes for the chase camera."""

import math
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parents[2]
TILE = 192
COUNT = 4
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 48
scene.cycles.use_denoising = True
scene.cycles.denoising_use_gpu = False
scene.cycles.max_bounces = 0
scene.cycles.volume_max_steps = 96
scene.cycles.volume_step_rate = 0.5
scene.render.film_transparent = True
scene.render.resolution_x = TILE * COUNT
scene.render.resolution_y = TILE
scene.render.resolution_percentage = 100
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.file_format = "PNG"
scene.view_settings.view_transform = "Standard"
bpy.ops.object.camera_add(location=(0, 0, 5))
camera = scene.camera = bpy.context.object
camera.data.type = "ORTHO"
camera.data.ortho_scale = 2 * COUNT

# Raking sunlight illuminates the upper edges and leaves pockets in shadow.
bpy.ops.object.light_add(type="SUN", rotation=(math.radians(-62), -0.38, 0))
sun = bpy.context.object.data
sun.energy = 10.5
sun.angle = 0.15
sun.color = (1, 0.95, 0.84)

mat = bpy.data.materials.new("Turbulent propellant smoke")
tree = mat.node_tree
tree.nodes.clear()


def feed(node, key, value):
    if isinstance(value, bpy.types.NodeSocket):
        tree.links.new(value, node.inputs[key])
    else:
        node.inputs[key].default_value = value


def node(kind, x, y, *args):
    n = tree.nodes.new("ShaderNode" + kind)
    n.location = (200 * x, 160 * y)
    for i, value in enumerate(args):
        feed(n, i, value)
    return n


def scalar(op, x, y, a, b):
    n = node("Math", x, y, a, b)
    n.operation = op
    return n.outputs[0]


# Shared local envelope, independent world-space turbulence for each tile.
local = node("TexCoord", -9, 4).outputs["Object"]
world = node("NewGeometry", -9, -2).outputs["Position"]
noise = node("TexNoise", -8, -2)
feed(noise, "Vector", world)
feed(noise, "Scale", 2.15)
feed(noise, "Detail", 5.5)
feed(noise, "Roughness", 0.65)
feed(noise, "Distortion", 0.33)
swirl = scalar("SUBTRACT", -6, -2, noise.outputs["Fac"], 0.5)
edge = scalar("MULTIPLY", -5, -2, swirl, 2.1)
cloud = None
for i, (center, radius) in enumerate([
    ((-0.25, -0.1, 0), 0.42),
    ((0.09, 0.2, -0.08), 0.47),
    ((0.29, -0.20, 0.05), 0.37),
]):
    distance = node("VectorMath", -8, 7 - i * 3, local, center)
    distance.operation = "DISTANCE"
    lobe = scalar("SUBTRACT", -7, 7 - i * 3, radius, distance.outputs["Value"])
    cloud = lobe if cloud is None else scalar("MAXIMUM", -7 + i, 7 - i * 2, lobe, cloud)
shape = scalar("ADD", -4, 2, cloud, edge)
# Keep each plume clear of the next tile, even in a dense region of noise.
length = node("VectorMath", -6, 8, local)
length.operation = "LENGTH"
fade = scalar("SUBTRACT", -5, 8, 0.95, length.outputs["Value"])
envelope = scalar("MULTIPLY", -4, 8, fade, 1.2)
bounded = scalar("MINIMUM", -3, 5, shape, envelope)
positive = scalar("MAXIMUM", -3, 2, bounded, 0)
density = scalar("MULTIPLY", -2, 2, positive, 20)
volume = node("VolumePrincipled", 0, 2)
feed(volume, "Density", density)
feed(volume, "Color", (0.87, 0.88, 0.9, 1))
feed(volume, "Emission Color", (0.87, 0.91, 1, 1))
feed(volume, "Emission Strength", scalar("MULTIPLY", -1, -1, density, 0.055))
feed(node("OutputMaterial", 2, 2), "Volume", volume.outputs[0])

for i in range(COUNT):
    bpy.ops.mesh.primitive_cube_add(location=(2 * i - COUNT + 1, 0, 0))
    domain = bpy.context.object
    domain.name = f"Powder cloud {i + 1}"
    domain.data.materials.append(mat)

scene.render.filepath = str(ROOT / "src/assets/muzzle/chase-smoke.png")
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "assets/blender/chase-smoke.blend"))
bpy.ops.render.render(write_still=True)
