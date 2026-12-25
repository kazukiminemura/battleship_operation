"""Original low-poly strike aircraft. Blender +Y is forward, +Z is up."""

import json
import math
import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from mesh_export import export_parts  # noqa: E402
from naval_parts import box, collections, loft, materials, part, rod  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
for name, rgb in {
    "ivory": (0.83, 0.81, 0.68),
    "sage": (0.32, 0.47, 0.38),
    "azure": (0.25, 0.47, 0.64),
    "silver": (0.69, 0.74, 0.78),
    "gold": (1, 0.48, 0.025),
    "scarlet": (0.8, 0.055, 0.025),
    "rotor": (0.025, 0.034, 0.04),
    "sky": (0.06, 0.36, 0.52),
}.items():
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*rgb, 1)
    materials[name] = mat


def body(name, x, z, rings, color):
    rows = []
    for y, w, h in rings:
        rows.append(
            [
                (
                    x + w * math.cos(i * math.tau / 12),
                    y,
                    z - h * math.sin(i * math.tau / 12),
                )
                for i in range(12)
            ]
        )
    loft(name, rows, color, smooth=True)


def wing(name, sections, color):
    # Sections from port to starboard: span, leading edge, trailing edge, height.
    rows = []
    for x, front, back, z in sections:
        chord = front - back
        rows.append(
            [
                (x, front - u * chord, z + v * chord)
                for u, v in [
                    (0, 0),
                    (0.18, 0.065),
                    (0.65, 0.04),
                    (1, 0),
                    (0.65, -0.025),
                    (0.15, -0.04),
                ]
            ]
        )
    loft(name, rows, color)


def engine(x, y):
    hubs[key].append([x, 0, -y - 0.12])
    body(
        "Cowling",
        x,
        0,
        [(y - 1.5, 0.08, 0.08), (y - 0.65, 0.54, 0.55), (y, 0.53, 0.53)],
        "steel",
    )
    rod("Cowl band", (x, y - 0.22, 0), (x, y + 0.02, 0), 0.545, "gold", 16)
    rod("Intake", (x, y, 0), (x, y + 0.06, 0), 0.48, "dark", 16)
    body("Spinner", x, 0, [(y + 0.05, 0.23, 0.23), (y + 0.4, 0.01, 0.01)], "scarlet")
    for i in range(3):
        a = i * math.tau / 3
        box(
            "Propeller",
            (x + 0.72 * math.sin(a), y + 0.12, 0.72 * math.cos(a)),
            (0.14, 0.055, 1.15),
            "rotor",
        ).rotation_euler.y = a


# Half-span, nose, tail length, tip leading edge, tip trailing edge, livery
specs = {
    "bomber": (6, 4, 5.8, 1.35, -0.14, "ivory"),
    "heavy": (9, 5, 7, 1.7, -0.25, "sage"),
    "attacker": (6.6, 4.6, 6.4, 0.65, -0.85, "azure"),
    "fighter": (5, 3.65, 4.45, -0.45, -1.25, "silver"),
}
hubs = {name: [] for name in specs}
for key, (span, nose, tail, front, back, paint) in specs.items():
    part(key)
    heavy = key == "heavy"
    stripe = "scarlet" if key in ("fighter", "heavy") else "gold"
    body(
        "Fuselage",
        0,
        0,
        [
            (-tail, 0.01, 0.01),
            (-tail + 0.6, 0.19, 0.25),
            (-2, 0.46, 0.58),
            (0.7, 0.66, 0.76),
            (nose - 1, 0.59, 0.63),
            (nose, 0.01, 0.01) if heavy else (nose, 0.49, 0.49),
        ],
        paint,
    )
    cabin = 1.9 if heavy else 0.85
    rear = -1.55 if key == "attacker" else -0.65
    body(
        "Cockpit",
        0,
        0.55,
        [
            (rear - 0.3, 0.04, 0.05),
            (rear, 0.38, 0.44),
            (cabin, 0.42, 0.53),
            (cabin + 0.6, 0.18, 0.09),
        ],
        "glass",
    )
    for y in [rear + 0.13, cabin - 0.18]:
        body(
            "Canopy frame", 0, 0.55, [(y, 0.43, 0.545), (y + 0.09, 0.43, 0.545)], "edge"
        )
    if heavy:
        body(
            "Nose glazing",
            0,
            0.04,
            [
                (nose - 1, 0.6, 0.625),
                (nose - 0.4, 0.48, 0.48),
                (nose + 0.15, 0.01, 0.01),
            ],
            "sky",
        )
    else:
        engine(0, nose)
    for side in [-1, 1]:
        if heavy:
            engine(side * 2.55, 3.55)
        for a, b, color in [(0, 0.86, paint), (0.86, 0.94, stripe), (0.94, 1, paint)]:
            sections = []
            for t in (a, b):
                z = -0.17 + t * 0.52
                if key == "attacker":
                    z = abs(t - 0.35) * 1.55 - 0.58
                sections.append(
                    (side * span * t, 2.65 + (front - 2.65) * t, -1 + (back + 1) * t, z)
                )
            if key == "attacker" and a == 0:
                sections.insert(1, (side * span * 0.35, 1.95, -0.9475, -0.58))
            wing("Main wing", sorted(sections), color)
        x = side * span * 0.68
        y = 0.825 * 0.32 + (front + back) * 0.34
        z = 0.19 if key != "attacker" else -0.065
        for radius, dz, color in [(0.55, 0.18, "ivory"), (0.41, 0.21, "scarlet")]:
            slope = (1.55 if key == "attacker" else 0.52) / span
            tilt = side * math.atan(slope)
            rod(
                "Insignia", (x, y, z + dz - 0.08), (x, y, z + dz), radius, color, 16
            ).rotation_euler.y = -tilt
        wing(
            "Tailplane",
            sorted(
                [
                    (0, -tail + 2, -tail + 0.25, 0.12),
                    (side * span * 0.4, -tail + 0.95, -tail + 0.12, 0.26),
                ]
            ),
            stripe if key == "fighter" else paint,
        )
    for x in [-2.8, 2.8] if heavy else [0]:
        for low, high, color in [(0, 0.76, paint), (0.76, 1, stripe)]:
            loft(
                "Rudder",
                [
                    [
                        (x + u, -tail + v, 0.1 + t * 1.55)
                        for u, v in [
                            (-0.08, 0.28),
                            (0.08, 0.28),
                            (0.05, 2.08 - t * 1.2),
                            (-0.05, 2.08 - t * 1.2),
                        ]
                    ]
                    for t in (low, high)
                ],
                color,
            )
    box("Radio mast", (0, rear - 0.44, 0.95), (0.065, 0.1, 0.9), "dark")

bpy.context.view_layer.update()
data = export_parts(collections)
for surfaces in data.values():
    for surface in surfaces:
        del surface["uv"]
# Share the three-bladed propeller and rotate it around each engine hub at runtime.
rotor = next(s for s in data["bomber"] if s["material"] == "rotor")
rotor["positions"] = [
    round(v - hubs["bomber"][0][i % 3], 5) for i, v in enumerate(rotor["positions"])
]
data = {
    "rotor": rotor,
    "hubs": hubs,
    "frames": {
        key: [s for s in surfaces if s["material"] != "rotor"]
        for key, surfaces in data.items()
    },
}
(ROOT / "src/game/rendering/assets/aircraft.json").write_text(
    json.dumps(data, separators=(",", ":")), encoding="utf8"
)
for key, (x, y) in zip(specs, [(-10, 9), (10, 9), (-10, -9), (10, -9)]):
    for obj in collections[key].objects:
        obj.location.x += x
        obj.location.y += y
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == "VIEW_3D":
            area.spaces.active.region_3d.view_distance = 48
            area.spaces.active.shading.color_type = "MATERIAL"
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "assets/blender/aircraft.blend"))
