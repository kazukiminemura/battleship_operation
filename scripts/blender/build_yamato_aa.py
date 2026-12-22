"""Original trainable AA galleries. Dimensions in battleship kit coordinates."""

import json
import math
from pathlib import Path
import sys

import bpy

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from mesh_export import export_parts  # noqa: E402
from naval_parts import box, collections, loft, part, rod, scene  # noqa: E402

scene.unit_settings.scale_length = 263 / 12.825


def tub(radius, height):
    rod("Gallery floor", (0, 0, -0.023), (0, 0, 0), radius, "steel", 20)
    # Open splinter screen with a rolled lip.
    rings = []
    for r, z in [
        (radius, 0),
        (radius, height),
        (radius - 0.009, height),
        (radius - 0.009, 0),
    ]:
        rings.append(
            [
                (r * math.cos(i * math.pi / 10), r * math.sin(i * math.pi / 10), z)
                for i in range(20)
            ]
        )
    loft("Splinter screen", rings, "edge", smooth=True)
    box(
        "Cantilever",
        (0, -radius, -0.014),
        (1.45 * radius, radius * 1.45, 0.025),
        "paint",
    )
    for side in [-1, 1]:
        x = side * radius * 0.56
        rod(
            "Gusset",
            (x, -radius * 1.68, -radius * 0.87),
            (x, radius * 0.21, -0.02),
            radius * 0.077,
            "paint",
            6,
        )
    rod("Training race", (0, 0, 0), (0, 0, 0.025), radius * 0.69, "dark", 16)


def barrel(x, length, radius):
    def at(t):
        return x, t * length, 0

    rod("Recoil jacket", at(0), at(0.52), radius * 1.45, "steel", 10)
    rod("Gun tube", at(0.5), at(1), radius, "edge", 10)
    rod("Muzzle ring", at(0.96), at(1), radius * 1.13, "steel")
    rod("Bore", at(1), at(1.006), radius * 0.83, "dark")


part("twinBase")
tub(0.158, 0.047)
part("twinHousing")
# Angled shoulders and clipped rear corners on the weather shield.
outline = [
    (-0.078, -0.113),
    (0.078, -0.113),
    (0.117, -0.052),
    (0.117, 0.075),
    (0.073, 0.114),
    (-0.073, 0.114),
    (-0.117, 0.075),
    (-0.117, -0.052),
]
loft(
    "Twin 12.7 cm shield",
    [
        [(x * k, y * k, z) for x, y in outline]
        for k, z in [(1, 0.024), (0.98, 0.111), (0.74, 0.157)]
    ],
    "paint",
    0.004,
)
box("Roof hatch", (0, -0.031, 0.159), (0.078, 0.066, 0.008), "edge")
for side in [-1, 1]:
    x = side * 0.04
    box("Elevating slot", (x, 0.097, 0.11), (0.041, 0.035, 0.081), "dark")
    box("Sight hood", (side * 0.11, -0.026, 0.109), (0.036, 0.073, 0.04), "steel")
part("twinTubes")
for x in [-0.04, 0.04]:
    barrel(x, 0.17652, 0.009)

part("tripleBase")
tub(0.096, 0.049)
part("tripleHousing")
rod("Training pedestal", (0, 0, 0.023), (0, 0, 0.072), 0.029, "paint", 12)
box("Cradle", (0, 0.003, 0.074), (0.105, 0.06, 0.035), "steel")
for x in [-0.023, 0, 0.023]:
    box("Receiver", (x, -0.013, 0.089), (0.018, 0.093, 0.024), "dark")
    box("Magazine", (x, -0.025, 0.113), (0.013, 0.036, 0.033), "steel")
for s in [-1, 1]:
    box("Gunner seat", (s * 0.058, -0.03, 0.058), (0.023, 0.04, 0.012), "canvas")
    box("Shield wing", (s * 0.056, 0.032, 0.09), (0.034, 0.008, 0.07), "paint")

part("tripleTubes")
for x in [-0.023, 0, 0.023]:
    barrel(x, 0.11315, 0.004)

# Three.js pitch pivots are expressed relative to the training race.
pivots = {
    "twin": dict(height=0.12148, forward=0.096, pitch=math.atan(0.38)),
    "triple": dict(height=0.089, forward=0, pitch=math.atan(0.48)),
}
kit = {
    "pivots": pivots,
    "generator": "Blender " + bpy.app.version_string,
    "parts": export_parts(collections),
}
(ROOT / "src/game/rendering/assets/yamato-aa.json").write_text(
    json.dumps(kit, separators=(",", ":"))
)

# Mirror the game hierarchy in the editable scene, after exporting local meshes.
for name, pivot in pivots.items():
    x = 0.39 if name == "triple" else 0
    for obj in collections[name + "Base"].objects:
        obj.location.x += x
    yaw = bpy.data.objects.new(name + " training axis", None)
    yaw.empty_display_size = 0.1
    scene.collection.objects.link(yaw)
    yaw.location.x = x
    for obj in collections[name + "Housing"].objects:
        obj.parent = yaw
    pitch = bpy.data.objects.new(name + " trunnion", None)
    pitch.empty_display_size = 0.04
    scene.collection.objects.link(pitch)
    pitch.parent = yaw
    pitch.location = (0, pivot["forward"], pivot["height"])
    pitch.rotation_euler.x = pivot["pitch"]
    for obj in collections[name + "Tubes"].objects:
        obj.parent = pitch
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "assets/blender/yamato-aa.blend"))
