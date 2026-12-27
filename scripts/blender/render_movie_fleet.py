"""Render the campaign's waterline views in Blender background mode."""

import sys
from math import cos, radians, sin
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "src/assets/campaign"
OUT.mkdir(parents=True, exist_ok=True)

# Model, azimuth from broadside, elevation, lighting. Each image is framed
# with the middle of the waterline at (512, 384) for the animated ocean.
VIEWS = {
    "flagship": ("battleship-kit", 34, 10, "dawn"),
    "screen": ("cruiser-kit", -12, 6, "dawn"),
    "rescue": ("destroyer-kit", 42, 12, "storm"),
    "passage": ("movie-ferry", 25, 8, "night"),
    "harbor": ("movie-ferry", -36, 12, "dawn"),
    "home": ("movie-ferry", 38, 8, "dawn"),
}


def sunlight(position, power, color):
    bpy.ops.object.light_add(type="SUN", location=position)
    lamp = bpy.context.object
    lamp.data.color = color
    lamp.data.energy = power
    lamp.data.angle = radians(6)
    lamp.rotation_euler = (-lamp.location).to_track_quat("-Z", "Y").to_euler()


def render(name):
    model, angle, height, light = VIEWS[name]
    bpy.ops.wm.open_mainfile(filepath=str(ROOT / f"assets/blender/{model}.blend"))
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 12
    scene.cycles.max_bounces = 2
    scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.render.resolution_percentage = 100
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 512
    scene.render.use_stamp_filename = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    if not scene.world:
        scene.world = bpy.data.worlds.new("Ocean sky")
    scene.world.use_nodes = False
    scene.world.color = (.075, .12, .2) if light == "dawn" else (.018, .042, .094)
    scene.view_settings.look = "AgX - Medium High Contrast"
    bpy.ops.mesh.primitive_plane_add(size=100)
    plane = bpy.context.object
    plane.is_holdout = True
    plane.visible_shadow = False
    plane.visible_diffuse = False
    plane.visible_glossy = False
    if light == "dawn":
        sunlight((-3, 7, 3), 6.5, (1, .56, .23))
        sunlight((6, -3, 4), 1.55, (1, .79, .63))
    else:
        sunlight((4, 6, 3), 3.6, (.43, .79, 1))
        sunlight((-2, -4, 3), .56 if light == "night" else 1.1, (.33, .58, .88))
    az, el = radians(angle), radians(height)
    offset = Vector((sin(az) * cos(el), -cos(az) * cos(el), sin(el)))
    scale = 13.6 * cos(az) + .8
    target = Vector((0, 0, scale / 8 / cos(el)))
    bpy.ops.object.camera_add(location=target + offset * 26)
    camera = scene.camera = bpy.context.object
    camera.rotation_euler = (-offset).to_track_quat("-Z", "Y").to_euler()
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = scale
    scene.render.filepath = str(OUT / f"{name}.png")
    bpy.ops.render.render(write_still=True)


for view in (sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else VIEWS):
    render(view)
