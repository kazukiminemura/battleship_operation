"""Bake directional naval muzzle gas and cold launch plumes with Blender Cycles."""

import math
from pathlib import Path

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
WIDTH, HEIGHT = 224, 128
FRAMES, COLS = 12, 4
ROWS = 2 * FRAMES // COLS
out = ROOT / "src/assets/muzzle"
work = ROOT / ".vite/muzzle"
for directory in (out, work):
    directory.mkdir(parents=True, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 24
scene.cycles.use_denoising = False
scene.cycles.max_bounces = 0
scene.cycles.volume_max_steps = 96
scene.cycles.volume_step_rate = 0.5
scene.render.film_transparent = True
scene.render.resolution_x = WIDTH
scene.render.resolution_y = HEIGHT
scene.render.resolution_percentage = 100
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.file_format = "PNG"
scene.render.use_persistent_data = True
scene.view_settings.view_transform = "Standard"
scene.render.fps = 30
scene.frame_end = FRAMES * 2
bpy.ops.object.camera_add(location=(0.7, 0, 4))
camera = scene.camera = bpy.context.object
camera.data.type = "ORTHO"
camera.data.ortho_scale = 2.8
bpy.ops.mesh.primitive_cube_add(location=(0.7, 0, 0))
domain = bpy.context.object
domain.scale = (1.4, 0.8, 0.8)
domain.name = "Muzzle gas | bore at world origin | +X"
mat = bpy.data.materials.new("Powder gas and compressed air")
domain.data.materials.append(mat)
mat.use_nodes = True
tree = mat.node_tree
tree.nodes.clear()


def feed(node, key, value):
    if isinstance(value, bpy.types.NodeSocket):
        tree.links.new(value, node.inputs[key])
    else:
        node.inputs[key].default_value = value


def make(kind, x, y, *args):
    node = tree.nodes.new("ShaderNode" + kind)
    node.location = (x * 200, y * 160)
    for i, arg in enumerate(args):
        feed(node, i, arg)
    return node


def math_node(op, x, y, a, b):
    node = make("Math", x, y)
    node.operation = op
    feed(node, 0, a)
    feed(node, 1, b)
    return node.outputs[0]


def animate(name, x, y, fn):
    node = make("Value", x, y)
    node.label = name
    for i in range(2 * FRAMES):
        node.outputs[0].default_value = fn((i % FRAMES) / (FRAMES - 1), i >= FRAMES)
        node.outputs[0].keyframe_insert("default_value", frame=i + 1)
    return node.outputs[0]


# A turbulent three-dimensional pressure front stretches along the bore axis.
pos = make("NewGeometry", -12, 3).outputs["Position"]
center = animate("Forward drift", -12, 5, lambda t, cold: 0.34 + 0.56 * (1 - math.exp(-4 * t)))
origin = make("CombineXYZ", -11, 6, center).outputs[0]
relative = make("VectorMath", -10, 5, pos, origin)
relative.operation = "SUBTRACT"
stretch = animate("Lateral expansion", -10, 7, lambda t, cold: 3.6 - 2.3 * t)
axes = make("CombineXYZ", -9, 8, 1, stretch, stretch)
shape = make("VectorMath", -8, 5, relative.outputs[0], axes.outputs[0])
shape.operation = "MULTIPLY"
length = make("VectorMath", -7, 5, shape.outputs[0])
length.operation = "LENGTH"
extent = animate("Expansion", -7, 7, lambda t, cold: 0.39 + 0.39 * (1 - math.exp(-13 * t)))
depth = math_node("SUBTRACT", -6, 5, extent, length.outputs[1])
noise = make("TexNoise", -9, 1)
noise.noise_dimensions = "4D"
feed(noise, "Vector", relative.outputs[0])
feed(noise, "W", animate("Mixing", -10, 0, lambda t, cold: 0.83 * t))
feed(noise, "Scale", 3.8)
feed(noise, "Detail", 5.0)
feed(noise, "Roughness", 0.62)
feed(noise, "Distortion", 0.32)
swirl = math_node("SUBTRACT", -7, 1, noise.outputs[0], 0.5)
rough = math_node("MULTIPLY", -6, 1, swirl, 2.6)
cloud = math_node("ADD", -5, 4, depth, rough)
positive = math_node("MAXIMUM", -4, 4, cloud, 0)
density = math_node("MULTIPLY", -3, 4, positive, 23)
cool = animate("Cooling", -5, -1, lambda t, cold: 0.24 - 1.75 * t)
heat = math_node("ADD", -4, 1, depth, cool)
heat = math_node("ADD", -3, 1, heat, math_node("MULTIPLY", -4, -2, swirl, -1.7))
fire = make("ValToRGB", -2, 1, heat)
ramp = fire.color_ramp
ramp.elements[0].color = (0.075, 0.075, 0.08, 1)
ramp.elements[1].color = (10, 8, 5, 1)
for threshold, rgb in [
    (0.12, (0.34, 0.12, 0.04)),
    (0.23, (1.4, 0.12, 0.006)),
    (0.39, (2.1, 0.44, 0.025)),
    (0.54, (3.8, 1.7, 0.32)),
    (0.7, (6, 4, 1.6)),
]:
    ramp.elements.new(threshold).color = (*rgb, 1)
mist = make("MixRGB", 0, 1)
feed(mist, 0, animate("Cold launch", -2, -2, lambda t, cold: int(cold)))
feed(mist, 1, fire.outputs[0])
feed(mist, 2, (0.47, 0.72, 0.89, 1))
light = math_node("MULTIPLY", -3, -3, swirl, 4.5)
light = math_node("MAXIMUM", -1, -3, math_node("ADD", -2, -4, light, 1), 0.2)
strength = math_node("MULTIPLY", 0, 4, density, light)
volume = make("VolumePrincipled", 2, 4)
feed(volume, "Density", density)
feed(volume, "Emission Color", mist.outputs[0])
feed(volume, "Emission Strength", strength)
feed(make("OutputMaterial", 4, 4), "Volume", volume.outputs[0])
scene.frame_set(3)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "assets/blender/muzzle.blend"))
atlas = np.zeros((HEIGHT * ROWS, WIDTH * COLS, 4), dtype=np.float32)
for frame in range(FRAMES * 2):
    scene.frame_set(frame + 1)
    scene.render.filepath = str(work / f"muzzle-{frame}.png")
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(scene.render.filepath)
    tile = np.array(image.pixels[:], dtype=np.float32).reshape(HEIGHT, WIDTH, 4)
    y = (ROWS - 1 - frame // COLS) * HEIGHT
    x = frame % COLS * WIDTH
    atlas[y:y + HEIGHT, x:x + WIDTH] = tile
    bpy.data.images.remove(image)
sheet = bpy.data.images.new("Launch atlas", width=WIDTH * COLS, height=HEIGHT * ROWS, alpha=True)
sheet.pixels.foreach_set(atlas.ravel())
sheet.filepath_raw = str(out / "muzzle.png")
sheet.file_format = "PNG"
sheet.save()
