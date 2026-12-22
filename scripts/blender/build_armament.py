"""Original modular naval armament for the game. One Blender unit = one metre.

Blender +Y points toward the muzzle. Only the single tube is exported, so that
the game can assemble the actual barrel count of a saved or custom loadout.
See docs/blender-armament.md for sources and estimated dimensions.
"""

import json
import math
from pathlib import Path
import sys

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from mesh_export import export_parts  # noqa: E402

from naval_parts import box, collections, loft, part, rod, scene  # noqa: E402


ROOT = Path(__file__).resolve().parents[2]


def tube(name, rings, material, height, folds=False):
    rows = []
    for y, radius in rings:
        row = []
        for i in range(32):
            a = i * math.tau / 32
            r = radius * (1 + 0.055 * math.sin(a * 10 + y * 9) if folds else 1)
            row.append((r * math.cos(a), y, height - r * math.sin(a)))
        rows.append(row)
    loft(name, rows, material, smooth=True)


def gunhouse(w, length, h, kind):
    # Broad low face on the heavy gunhouse, rounded shoulders on the high-angle twin.
    x, y = w / 2, length / 2
    rod("Barbette", (0, 0, 0), (0, 0, h * 0.19), w * 0.445, "paint", 32)
    rod("Rotating seal", (0, 0, h * 0.14), (0, 0, h * 0.20), w * 0.45, "dark", 32)
    rod("Race lip", (0, 0, h * 0.19), (0, 0, h * 0.22), w * 0.46, "edge", 32)
    rows = []
    roof = 0.92 if kind == "light" else 0.78 if kind == "heavy" else 0.84
    for level, scale, front in [(0.20, 1, 1), (0.62, 0.98, 0.96), (1, roof, 0.76)]:
        a, b = x * scale, y * front
        rows.append(
            [
                (u, v, h * level)
                for u, v in [
                    (-a * 0.8, -y * scale),
                    (a * 0.8, -y * scale),
                    (a, -y * 0.68),
                    (a, b * 0.48),
                    (a * 0.74, b),
                    (-a * 0.74, b),
                    (-a, b * 0.48),
                    (-a, -y * 0.68),
                ]
            ]
        )
    loft("Faceted gun shield", rows, "paint", w * 0.009)
    box(
        "Inspection hatch",
        (0, -y * 0.31, h + 0.04),
        (w * 0.20, length * 0.18, 0.09),
        "edge",
        0.035,
    )
    for side in [-1, 1]:
        sx = side * x
        for i in range(5):
            box(
                "Uptake slit",
                (sx * (0.22 + i * 0.09), -y * 0.99, h * 0.39),
                (0.065, 0.09, h * 0.18),
                "dark",
            )
        for dy in [-0.52, 0.36]:
            rod(
                "Handrail post",
                (sx * 0.62, y * dy, h - 0.06),
                (sx * 0.62, y * dy, h + 0.24),
                0.027,
            )
        rod(
            "Handrail",
            (sx * 0.62, -y * 0.52, h + 0.24),
            (sx * 0.62, y * 0.36, h + 0.24),
            0.026,
        )
        for i in range(4):
            z = h * (0.29 + i * 0.115)
            fx = sx * (1.04 - i * 0.022)
            rod("Ladder rung", (fx, -0.36 * y, z), (fx, -0.36 * y + 0.39, z), 0.024)
            for fy in [-0.36 * y, -0.36 * y + 0.39]:
                rod("Ladder foot", (fx, fy, z), (fx - side * 0.10 * w, fy, z), 0.019)
        if kind in ("heavy", "medium"):
            box(
                "Sight housing",
                (sx * 0.91, -y * 0.32, h * 0.81),
                (w * 0.22, length * 0.23, h * 0.26),
                "paint",
                0.06,
            )
            box(
                "Sight aperture",
                (sx * 0.91, -y * 0.085, h * 0.82),
                (w * 0.135, 0.05, h * 0.081),
                "glass",
            )
            for j in [-0.45, 0.20]:
                rod(
                    "Plate joint",
                    (sx * 0.89, j * y, h * 0.8),
                    (sx * 0.98, j * y, h * 0.29),
                    0.022,
                    "edge",
                    6,
                )
        else:
            rod(
                "Periscope hood",
                (sx * 0.44, y * 0.20, h - 0.06),
                (sx * 0.44, y * 0.20, h + 0.20),
                0.215,
                "paint",
                16,
            )
            box(
                "Viewing slit",
                (sx * 0.44, y * 0.20 + 0.199, h + 0.09),
                (0.27, 0.04, 0.068),
                "glass",
            )
    if kind == "highAngle":
        rod(
            "Gun captain shelter",
            (0, -y * 0.57, h * 0.94),
            (0, -y * 0.57, h + 0.40),
            0.52,
            "paint",
            16,
        )
        rod(
            "Observation band",
            (0, -y * 0.57, h + 0.28),
            (0, -y * 0.57, h + 0.36),
            0.53,
            "glass",
            16,
        )


def gun_tube(caliber, overall, depth, height):
    # Include the breech inside the armored volume. Do not add overall length to the face.
    rear = -depth * 0.245
    face = depth * 0.47
    tip = rear + overall
    d = caliber
    tube(
        "Stepped jacket",
        [
            (rear, 1.75 * d),
            (face, 1.52 * d),
            (face + 0.17 * overall, 1.25 * d),
            (face + 0.174 * overall, 1.04 * d),
            (tip - 0.27 * overall, 0.88 * d),
            (tip - 0.266 * overall, 0.81 * d),
            (tip - 0.42 * d, 0.72 * d),
            (tip - 0.40 * d, 0.79 * d),
            (tip, 0.79 * d),
            (tip, 0.5 * d),
        ],
        "paint",
        height,
    )
    tube("Bore", [(tip, 0.5 * d), (tip - 3 * d, 0.5 * d)], "dark", height)
    rod(
        "Bore shadow",
        (0, tip - 3.1 * d, height),
        (0, tip - 3 * d, height),
        0.51 * d,
        "dark",
        32,
    )
    tube(
        "Pleated spray cover",
        [
            (face - 1.2 * d, 2.65 * d),
            (face + 0.22 * d, 2.6 * d),
            (face + 0.55 * d, 2.22 * d),
            (face + 0.8 * d, 2.32 * d),
            (face + 1.33 * d, 1.52 * d),
        ],
        "canvas",
        height,
        True,
    )
    tube(
        "Binding",
        [(face + 1.26 * d, 1.62 * d), (face + 1.49 * d, 1.61 * d)],
        "steel",
        height,
    )


# Calibre, total gun length, axis spacing, estimated housing width/depth/height.
specs = {}
for key, caliber, overall, pitch, w, depth, h in [
    ("light", 0.127, 6.483, 1.5, 4.9, 4.8, 2.55),
    ("medium", 0.2032, 10.310, 1.9, 7.1, 7.6, 3.45),
    ("heavy", 0.46, 21.13, 3.5, 15.0, 15.1, 5.85),
    ("highAngle", 0.127, 5.284, 1.3, 4.35, 4.08, 2.28),
]:
    specs[key] = dict(
        caliber=caliber, overall=overall, pitch=pitch, width=w, depth=depth, height=h
    )
    part(key + "Housing")
    gunhouse(w, depth, h, key)
    part(key + "Barrel")
    gun_tube(caliber, overall, depth, h * 0.61)

part("launcher")
rod("Turntable base", (0, 0, 0), (0, 0, 0.38), 1.34, "paint", 32)
rod("Slewing race", (0, 0, 0.38), (0, 0, 0.48), 1.29, "dark", 32)
for y in [-3.22, -1.2, 1.2, 3.22]:
    box("Saddle", (0, y, 0.535), (2.78, 0.25, 0.22), "paint", 0.045)
box("Weather shelter", (0, -1.18, 1.61), (2.81, 2.7, 0.69), "paint", 0.1)
box("Operator hood", (-0.72, -0.64, 2.06), (0.76, 0.94, 0.44), "edge", 0.065)
box("Operator window", (-0.72, -0.162, 2.09), (0.62, 0.024, 0.15), "glass")
for side in [-1, 1]:
    box("Walkway", (side * 1.396, 0, 0.68), (0.31, 6.95, 0.075), "steel")
    for y in [-2.9, -1.66, -0.42, 0.82, 2.06, 3.3]:
        rod("Rail post", (side * 1.5, y, 0.68), (side * 1.5, y, 1.46), 0.025)
    rod("Safety rail", (side * 1.5, -2.9, 1.46), (side * 1.5, 3.3, 1.46), 0.027)
part("launcherTube")
tube(
    "Launch tube",
    [(-4.78, 0.36), (4.58, 0.36), (4.60, 0.40), (4.8, 0.40), (4.8, 0.305)],
    "steel",
    1,
)
tube("Tube liner", [(4.8, 0.305), (3.8, 0.305)], "dark", 1)
rod("Recess", (0, 3.75, 1), (0, 3.8, 1), 0.306, "dark", 24)
rod("Breech cover", (0, -4.8, 1), (0, -4.71, 1), 0.389, "paint", 24)
for y in [-4.1, -3.28, -1.26, 1.14, 3.16, 4.27]:
    tube(
        "Reinforcing band",
        [(y, 0.35), (y, 0.395), (y + 0.12, 0.395), (y + 0.12, 0.35)],
        "edge",
        1,
    )
rod("External line", (0.26, -4.1, 1.31), (0.26, 4.26, 1.31), 0.043, "edge")
specs["launcher"] = dict(
    caliber=0.61, overall=9.6, pitch=0.89, width=3.09, depth=9.6, height=2.28
)

kit = dict(
    generator="Blender " + bpy.app.version_string,
    specs=specs,
    parts=export_parts(collections),
)
(ROOT / "src/game/rendering/assets/armament-kit.json").write_text(
    json.dumps(kit, separators=(",", ":")), encoding="utf8"
)
for c in collections.values():
    scene.collection.children.unlink(c)


def instance(name, x, y):
    obj = bpy.data.objects.new(name, None)
    obj.instance_type = "COLLECTION"
    obj.instance_collection = collections[name]
    obj.location = (x, y, 0)
    scene.collection.objects.link(obj)


for key, x, y, count in [
    ("heavy", -10, -5, 3),
    ("medium", 4, -6, 2),
    ("light", 12, -6, 2),
    ("highAngle", 4, 5, 2),
    ("launcher", 12, 5, 3),
]:
    launcher = key == "launcher"
    instance(key if launcher else key + "Housing", x, y)
    for i in range(count):
        instance(
            "launcherTube" if launcher else key + "Barrel",
            x + (i - (count - 1) / 2) * specs[key]["pitch"],
            y,
        )
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == "VIEW_3D":
            area.spaces.active.region_3d.view_distance = 45
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "assets/blender/armament-kit.blend"))
