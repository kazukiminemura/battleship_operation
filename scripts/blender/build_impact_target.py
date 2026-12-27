"""Render a waterline cutout of the existing, assembled reference battleship."""

from math import cos, radians, sin
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
bpy.ops.wm.open_mainfile(filepath=str(ROOT / "assets/blender/battleship-kit.blend"))
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 24
scene.cycles.max_bounces = 2
scene.cycles.use_denoising = True
scene.render.film_transparent = True
scene.render.resolution_percentage = 100
scene.render.resolution_x = 672
scene.render.resolution_y = 304
scene.render.use_stamp_filename = False
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.filepath = str(ROOT / "src/assets/impact/target.png")
scene.world.color = (.34, .44, .6)
scene.view_settings.look = "AgX - Medium High Contrast"

# Remove the immersed keel while keeping the source collections unmodified.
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

target = Vector((0, 0, .24))
azimuth, elevation = radians(21), radians(28)
offset = Vector((-sin(azimuth) * cos(elevation), -cos(azimuth) * cos(elevation), sin(elevation)))
bpy.ops.object.camera_add(location=target + offset * 25)
camera = scene.camera = bpy.context.object
camera.rotation_euler = (-offset).to_track_quat("-Z", "Y").to_euler()
camera.data.type = "ORTHO"
camera.data.ortho_scale = 12.65
bpy.ops.render.render(write_still=True)
