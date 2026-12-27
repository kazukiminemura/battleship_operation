"""Render the project's assembled battleship sinking stern first for the VFX gallery."""

from math import cos, radians, sin
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "src/assets/sinking"
WORK = ROOT / ".vite/sinking"
WIDTH, HEIGHT, COLS, ROWS = 320, 160, 4, 8
OUT.mkdir(parents=True, exist_ok=True)
WORK.mkdir(parents=True, exist_ok=True)

bpy.ops.wm.open_mainfile(filepath=str(ROOT / "assets/blender/battleship-kit.blend"))
scene = bpy.context.scene
ship = bpy.data.objects.new("Flooded stern", None)
scene.collection.objects.link(ship)
for obj in scene.objects:
    if obj.instance_type == "COLLECTION":
        obj.parent = ship

scene.render.engine = "CYCLES"
scene.cycles.samples = 10
scene.cycles.max_bounces = 2
scene.cycles.use_denoising = True
scene.render.use_persistent_data = True
scene.render.film_transparent = True
scene.render.resolution_percentage = 100
scene.render.resolution_x = WIDTH
scene.render.resolution_y = HEIGHT
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.world.color = (.34, .44, .6)
scene.view_settings.look = "AgX - Medium High Contrast"

# A fixed holdout surface clips the immersed geometry as the ship rotates.
bpy.ops.mesh.primitive_plane_add(size=80)
surface = bpy.context.object
surface.is_holdout = True
surface.visible_shadow = False
surface.visible_diffuse = False
surface.visible_glossy = False

for position, strength, color in [
    ((5, -4, 9), 4.4, (1, .95, .85)),
    ((-3, 5, 4), 2.8, (.72, .87, 1)),
]:
    bpy.ops.object.light_add(type="SUN", location=position)
    lamp = bpy.context.object
    lamp.data.color = color
    lamp.data.energy = strength
    lamp.data.angle = radians(4)
    lamp.rotation_euler = (-lamp.location).to_track_quat("-Z", "Y").to_euler()

azimuth, elevation = radians(21), radians(28)
# The waterline centre projects to (160,96) throughout the sequence.
target = Vector((0, 0, 16 * 13.5 / WIDTH / cos(elevation)))
offset = Vector((-sin(azimuth) * cos(elevation), -cos(azimuth) * cos(elevation), sin(elevation)))
bpy.ops.object.camera_add(location=target + offset * 25)
camera = scene.camera = bpy.context.object
camera.rotation_euler = (-offset).to_track_quat("-Z", "Y").to_euler()
camera.data.type = "ORTHO"
camera.data.ortho_scale = 13.5

atlas = np.zeros((HEIGHT * ROWS, WIDTH * COLS, 4), dtype=np.float32)
for frame in range(ROWS * COLS):
    t = frame / (ROWS * COLS)
    ship.rotation_euler = (radians(18) * t, -radians(23) * (.15 * t + .85 * t**1.65), 0)
    ship.location.z = -(.4 * t + 2.57 * t**3.2)
    scene.render.filepath = str(WORK / f"hull-{frame:02}.png")
    bpy.ops.render.render(write_still=True)
    tile = bpy.data.images.load(scene.render.filepath)
    pixels = np.array(tile.pixels[:], dtype=np.float32).reshape(HEIGHT, WIDTH, 4)
    y = (ROWS - 1 - frame // COLS) * HEIGHT
    x = frame % COLS * WIDTH
    atlas[y:y + HEIGHT, x:x + WIDTH] = pixels
    bpy.data.images.remove(tile)

sheet = bpy.data.images.new("Sinking hull", width=WIDTH * COLS, height=HEIGHT * ROWS, alpha=True)
sheet.pixels.foreach_set(atlas.ravel())
sheet.filepath_raw = str(OUT / "sinking.png")
sheet.file_format = "PNG"
sheet.save()
