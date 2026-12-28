"""Bake a short Mantaflow fire and smoke pulse into a transparent Cycles atlas."""

from pathlib import Path
import math
import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
SIZE = 144
COLS, ROWS = 6, 4
FRAMES = COLS * ROWS
# Evaluating frame one with a previous cache seeds the next blast with old smoke.
for frame in range(1, FRAMES + 1):
    (ROOT / f".vite/blast-cache/data/fluid_data_{frame:04}.vdb").unlink(missing_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 32
scene.cycles.use_denoising = False
scene.cycles.max_bounces = 0
scene.cycles.volume_step_rate = 0.7
scene.render.resolution_percentage = 100
scene.render.resolution_x = scene.render.resolution_y = SIZE
scene.render.film_transparent = True
scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Very High Contrast"
scene.render.fps = 24
scene.frame_end = FRAMES
bpy.ops.object.camera_add(location=(0, -10, 0), rotation=(math.pi / 2, 0, 0))
cam = scene.camera = bpy.context.object
cam.data.type = "ORTHO"
cam.data.ortho_scale = 5

# A rough shell injects a short radial impulse. Keep it out of the render.
bpy.ops.mesh.primitive_ico_sphere_add(
    subdivisions=3, radius=0.69, location=(0, 0, -0.32)
)
source = bpy.context.object
source.hide_render = True
source.display_type = "WIRE"
for v in source.data.vertices:
    x, y, z = v.co
    v.co *= (
        1
        + 0.23 * math.cos(x * 10 + y * 4) * math.sin(z * 12 - y * 7)
        + 0.12 * math.sin(y * 19 + z * 7)
    )
flow = source.modifiers.new("Ignition", "FLUID")
flow.fluid_type = "FLOW"
bpy.context.view_layer.update()
f = flow.flow_settings
f.flow_type = "BOTH"
f.flow_behavior = "INFLOW"
f.volume_density = 1
for frame, scale in [(1, 0.72), (2, 1.12), (4, 1.6)]:
    source.scale = (scale,) * 3
    source.keyframe_insert("scale", frame=frame)
f.fuel_amount = 1.1
f.density = 0.75
for frame, enabled in [(1, True), (5, False)]:
    f.use_inflow = enabled
    f.keyframe_insert("use_inflow", frame=frame)

bpy.ops.mesh.primitive_cube_add(size=5)
domain = bpy.context.object
mod = domain.modifiers.new("Fire and soot", "FLUID")
mod.fluid_type = "DOMAIN"
bpy.context.view_layer.update()
gas = mod.domain_settings
gas.resolution_max = 80
gas.cache_type = "MODULAR"
gas.cache_frame_end = FRAMES
gas.cache_directory = "//../../.vite/blast-cache"
gas.vorticity = 0.62
gas.flame_vorticity = 0.95
gas.burning_rate = 1.05
gas.time_scale = 0.48
gas.beta = 1.2

# Fire illuminates the core, angled skylight reveals the rolling smoke.
bpy.ops.object.light_add(type="SUN", rotation=(0.7, -0.65, -0.3))
bpy.context.object.data.energy = 5
scene.world = bpy.data.worlds.new("Sky")
scene.world.color = (0.38, 0.42, 0.5)
mat = bpy.data.materials.new("Incandescent gas")
domain.data.materials.append(mat)
nodes = mat.node_tree.nodes
nodes.clear()
link = mat.node_tree.links.new
volume = nodes.new("ShaderNodeVolumePrincipled")
volume.inputs["Density"].default_value = 8
volume.inputs["Color"].default_value = (0.37, 0.34, 0.31, 1)
flame = nodes.new("ShaderNodeAttribute")
flame.attribute_name = "flame"
flame.location = (-1000, 0)
noise = nodes.new("ShaderNodeTexNoise")
noise.location = (-1000, -290)
noise.inputs["Scale"].default_value = 7
noise.inputs["Detail"].default_value = 4
mix = nodes.new("ShaderNodeMath")
mix.operation = "MULTIPLY"
mix.location = (-680, 0)
link(flame.outputs["Fac"], mix.inputs[0])
link(noise.outputs["Fac"], mix.inputs[1])
ramp = nodes.new("ShaderNodeValToRGB")
ramp.location = (-380, 0)
colors = ramp.color_ramp.elements
colors[0].color = (0, 0, 0, 1)
colors[1].color = (1, 0.65, 0.14, 1)
colors.new(0.26).color = (0.002, 0.00005, 0, 1)
colors.new(0.48).color = (0.24, 0.041, 0.0002, 1)
link(mix.outputs[0], ramp.inputs[0])
link(ramp.outputs[0], volume.inputs["Emission Color"])
for frame, strength in [(1, 38), (6, 18), (14, 4), (20, 0)]:
    emission = volume.inputs["Emission Strength"]
    emission.default_value = strength
    emission.keyframe_insert("default_value", frame=frame)
output = nodes.new("ShaderNodeOutputMaterial")
output.location = (360, 0)
link(volume.outputs[0], output.inputs["Volume"])
scene.frame_set(1)
bpy.context.view_layer.objects.active = domain
domain.select_set(True)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "assets/blender/blast.blend"))
if "FINISHED" not in bpy.ops.fluid.bake_data():
    raise RuntimeError("Fire simulation failed")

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
    alpha = tile[:, :, 3]
    if not alpha.any() or max(alpha[[0, -1]].max(), alpha[:, [0, -1]].max()) > 0.05:
        raise ValueError(f"Empty or clipped explosion frame {i + 1}")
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
