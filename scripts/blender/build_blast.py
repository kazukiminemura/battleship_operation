"""Bake an original animated turbulent combustion volume in Blender Cycles."""

from pathlib import Path
import math
import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
SIZE = 144
COLS, ROWS = 6, 4
FRAMES = COLS * ROWS
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 32
scene.cycles.use_denoising = False
scene.cycles.max_bounces = 0
scene.cycles.volume_step_rate = 0.5
scene.cycles.volume_max_steps = 128
scene.render.resolution_percentage = 100
scene.render.resolution_x = scene.render.resolution_y = SIZE
scene.render.film_transparent = True
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "Standard"
scene.render.fps = 15
scene.frame_end = FRAMES
bpy.ops.object.camera_add(location=(0, 0, 4))
cam = scene.camera = bpy.context.object
cam.data.type = "ORTHO"
cam.data.ortho_scale = 2.2
bpy.ops.mesh.primitive_cube_add()
obj = bpy.context.object
obj.name = "Expanding blast domain"
mat = bpy.data.materials.new("Combustion and cooling smoke")
obj.data.materials.append(mat)
mat.use_nodes = True
tree = mat.node_tree
tree.nodes.clear()


def node(kind, x, y):
    n = tree.nodes.new("ShaderNode" + kind)
    n.location = (x, y)
    return n


def feed(n, key, value):
    if isinstance(value, bpy.types.NodeSocket):
        tree.links.new(value, n.inputs[key])
    else:
        n.inputs[key].default_value = value


def op(fn, a, b, x, y):
    n = node("Math", x, y)
    n.operation = fn
    feed(n, 0, a)
    feed(n, 1, b)
    return n.outputs[0]


def anim(label, x, y, func):
    n = node("Value", x, y)
    n.label = label
    for i in range(FRAMES):
        n.outputs[0].default_value = func(i / (FRAMES - 1))
        n.outputs[0].keyframe_insert("default_value", frame=i + 1)
    return n.outputs[0]


pos = node("NewGeometry", -1900, 30).outputs["Position"]
length = node("VectorMath", -1690, 440)
length.operation = "LENGTH"
feed(length, 0, pos)
radius = anim("Expansion", -1700, 650, lambda t: 0.18 + 0.44 * (1 - math.exp(-9 * t)))
distance = op("SUBTRACT", radius, length.outputs[1], -1470, 540)
phase = anim("Plume rise", -1700, -490, lambda t: t * 1.35)
noise = node("TexNoise", -1400, -160)
noise.noise_dimensions = "4D"
for key, val in [
    ("Vector", pos),
    ("W", phase),
    ("Scale", 2.3),
    ("Detail", 4.5),
    ("Roughness", 0.66),
    ("Distortion", 0.38),
]:
    feed(noise, key, val)
swirl = op("SUBTRACT", noise.outputs[0], 0.5, -1150, 0)
billow = op("MULTIPLY", swirl, 1.58, -920, 0)
depth = op("ADD", distance, billow, -700, 420)
density = op("MAXIMUM", depth, 0, -470, 420)
density = op("MULTIPLY", density, 45, -250, 420)
cooling = anim("Fuel exhaustion", -700, -190, lambda t: 0.7 - 1.18 * t)
heat = op("ADD", cooling, distance, -430, -110)
heat = op("SUBTRACT", heat, billow, -205, -100)
ramp = node("ValToRGB", 20, -145)
feed(ramp, 0, heat)
colors = ramp.color_ramp
colors.elements[0].color = (0.011, 0.012, 0.014, 1)
colors.elements[1].color = (9, 6, 2.8, 1)
for x, c in [
    (0.16, (0.07, 0.058, 0.053)),
    (0.31, (0.16, 0.059, 0.014)),
    (0.42, (0.9, 0.098, 0.003)),
    (0.54, (2.4, 0.43, 0.025)),
    (0.72, (5, 1.45, 0.23)),
]:
    colors.elements.new(x).color = (*c, 1)
volume = node("VolumePrincipled", 450, 400)
feed(volume, "Density", density)
feed(volume, "Color", (0.05, 0.05, 0.05, 1))
# Approximate sky fill on the upper face. Keep the ember core incandescent.
vertical = node("SeparateXYZ", -1190, -630)
feed(vertical, 0, pos)
sky = op("MULTIPLY", vertical.outputs[1], 2.6, -920, -650)
sky = op("ADD", sky, 1.22, -620, -650)
shade = op("MULTIPLY", swirl, 4.5, -390, -630)
sky = op("ADD", sky, shade, -140, -630)
sky = op("MAXIMUM", sky, 0.34, 75, -630)
strength = op("MULTIPLY", density, sky, 190, 670)
feed(volume, "Emission Strength", strength)
feed(volume, "Emission Color", ramp.outputs[0])
output = node("OutputMaterial", 820, 250)
feed(output, "Volume", volume.outputs[0])
scene.frame_set(6)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "assets/blender/blast.blend"))
out = ROOT / "src/assets/blast"
work = ROOT / ".vite/realism"
work.mkdir(exist_ok=True, parents=True)
atlas = np.zeros((SIZE * ROWS, SIZE * COLS, 4), dtype=np.float32)
scene.render.use_persistent_data = True
for i in range(FRAMES):
    scene.frame_set(i + 1)
    frame = work / f"blast-{i:02}.png"
    scene.render.filepath = str(frame)
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(str(frame))
    tile = np.array(image.pixels[:], dtype=np.float32).reshape((SIZE, SIZE, 4))
    row = (ROWS - 1 - i // COLS) * SIZE
    col = i % COLS * SIZE
    atlas[row : row + SIZE, col : col + SIZE] = tile
    bpy.data.images.remove(image)
sheet = bpy.data.images.new(
    "Fireball atlas", width=SIZE * COLS, height=SIZE * ROWS, alpha=True
)
sheet.pixels.foreach_set(atlas.ravel())
sheet.filepath_raw = str(out / "blast.png")
sheet.file_format = "PNG"
sheet.save()
