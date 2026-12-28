"""Render a four-step plasma flash for each chase-camera energy family."""

from math import cos, sin, tau
from pathlib import Path
from random import Random

import bpy

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "src/assets/energy"
OUTPUT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 12
scene.cycles.max_bounces = 0
scene.cycles.use_denoising = False
scene.cycles.transparent_max_bounces = 12
scene.render.film_transparent = True
scene.render.resolution_x = 640
scene.render.resolution_y = 320
scene.render.resolution_percentage = 100
scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "Standard"
bpy.ops.object.camera_add(location=(0, 0, 6))
camera = scene.camera = bpy.context.object
camera.data.type = "ORTHO"
camera.data.ortho_scale = 8


def plasma(name, color):
    material = bpy.data.materials.new(name)
    tree = material.node_tree
    tree.nodes.clear()
    output = tree.nodes.new("ShaderNodeOutputMaterial")
    emission = tree.nodes.new("ShaderNodeEmission")
    emission.location = (-440, -460)
    emission.inputs["Color"].default_value = (*color, 1)
    emission.inputs["Strength"].default_value = 1.25
    surface = tree.nodes.new("ShaderNodeMixShader")
    surface.location = (-190, 0)
    transparent = tree.nodes.new("ShaderNodeBsdfTransparent")
    transparent.location = (-440, -270)
    noise = tree.nodes.new("ShaderNodeTexNoise")
    noise.location = (-950, 0)
    noise.inputs["Scale"].default_value = 9
    noise.inputs["Detail"].default_value = 4
    noise.inputs["Roughness"].default_value = .72
    turbulence = tree.nodes.new("ShaderNodeMapRange")
    turbulence.location = (-600, 0)
    turbulence.inputs["From Min"].default_value = .42
    turbulence.inputs["From Max"].default_value = .72
    tree.links.new(noise.outputs["Fac"], turbulence.inputs["Value"])
    tree.links.new(turbulence.outputs[0], surface.inputs[0])
    tree.links.new(transparent.outputs[0], surface.inputs[1])
    tree.links.new(emission.outputs[0], surface.inputs[2])
    tree.links.new(surface.outputs[0], output.inputs["Surface"])
    return material


def filament(name, material, length, radius):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2)
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(material)
    obj.scale = (length, radius, radius)
    return obj


core = plasma("White hot centre", (1, .95, .94))
for row, (name, color) in enumerate([
    ("Laser ablation", (1, .048, .008)), ("Rail discharge", (.055, .59, 1))
]):
    ion = plasma(name, color)
    rng = Random(127 + row)
    for i in range(56):
        # Sample each trajectory once, then advance the same jet in every tile.
        angle = tau * i / 56 + rng.uniform(-.18, .18)
        speed = rng.uniform(.17, .8)
        tilt = rng.uniform(-.8, .8)
        width = rng.uniform(.006, .032)
        stretch = rng.uniform(.08, .5)
        material = core if i % 5 == 0 else ion
        for t in range(4):
            u = (t + 1) / 4
            reach = speed * u
            jet = filament(name, material, reach * stretch * (1 - .6 * u), width * (1 - .6 * u))
            jet.rotation_euler = (0, tilt, angle)
            jet.location = (2 * t - 3 + reach * cos(tilt) * cos(angle),
                            1 - 2 * row + reach * cos(tilt) * sin(angle), -reach * sin(tilt))
    for t in range(4):
        flash = filament("Flash", core, .15 - t * .026, .095 - t * .02)
        flash.location = (2 * t - 3, 1 - 2 * row, .16)

scene.render.filepath = str(OUTPUT / "chase-energy.png")
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "assets/blender/chase-energy.blend"))
bpy.ops.render.render(write_still=True)
