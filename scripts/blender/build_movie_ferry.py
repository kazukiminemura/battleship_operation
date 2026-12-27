"""Original island passenger ferry. Bow +X, waterline z=0, length 12.8."""

import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from naval_parts import loft, materials, part  # noqa: E402


def color(name, rgb, emission=0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*rgb, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = mat.diffuse_color
    if emission:
        shader.inputs["Emission Color"].default_value = mat.diffuse_color
        shader.inputs["Emission Strength"].default_value = emission
    materials[name] = mat


color("cream", (0.84, 0.80, 0.66))
color("dark", (0.017, 0.023, 0.03))
color("steel", (0.12, 0.14, 0.15))
color("glass", (0.02, 0.1, 0.14))
color("navy", (0.025, 0.073, 0.115))
color("vermilion", (0.74, 0.086, 0.035))
color("teak", (0.35, 0.19, 0.09))
color("safety", (0.95, 0.245, 0.025))
color("cabin", (1, 0.53, 0.14), 3.5)
color("lounge", (1, 0.78, 0.37), 2)
color("beacon", (1, 0.02, 0.006), 9)
color("green", (0.01, 0.9, 0.24), 6)


def panel(name, center, size, paint, radius=0):
    x, y, z = center
    a, b, c = [d / 2 for d in size]
    return loft(
        name,
        [
            [(x - a, y - b, h), (x + a, y - b, h), (x + a, y + b, h), (x - a, y + b, h)]
            for h in (z - c, z + c)
        ],
        paint,
        radius,
    )


def tube(a, b, radius, paint="cream", name="Railing"):
    direction = (Vector(b) - Vector(a)).normalized()
    u = direction.orthogonal().normalized() * radius
    v = direction.cross(u)
    ring = [
        u * math.cos(i * math.pi / 5) + v * math.sin(i * math.pi / 5) for i in range(10)
    ]
    return loft(name, [[Vector(p) + d for d in ring] for p in (a, b)], paint)


def rail(a, b, height=0.14):
    a, b = Vector(a), Vector(b)
    for h in [height * 0.45, height]:
        rise = Vector((0, 0, h))
        tube(a + rise, b + rise, 0.009)
    count = math.ceil((b - a).length / 0.32)
    for i in range(count + 1):
        p = a.lerp(b, i / count)
        tube(p, p + Vector((0, 0, height)), 0.011)


part("01 Hull and promenade")
# Stations run from transom to prow. Underwater sections contract towards the keel.
stations = [
    (-6.4, 0.72, 0.83),
    (-6.14, 0.95, 0.81),
    (-5.48, 1.08, 0.8),
    (-4.8, 1.13, 0.8),
    (3.25, 1.13, 0.8),
    (4.15, 1.04, 0.85),
    (5.05, 0.82, 0.95),
    (5.74, 0.52, 1.07),
    (6.4, 0.015, 1.19),
]


def hull_ring(z, scale, inset, *, follow_deck=False):
    def vertex(x, beam, deck, sign):
        return (
            x - inset * (x / 6.4) ** 5,
            sign * beam * scale,
            deck + z if follow_deck else z,
        )

    return [vertex(x, w, h, -1) for x, w, h in stations] + [
        vertex(x, w, h, 1) for x, w, h in reversed(stations)
    ]


def hull_row(offset):
    return hull_ring(offset, 1, 0, follow_deck=True)


loft(
    "Antifouling",
    [
        hull_ring(-0.56, 0.45, 0.96),
        hull_ring(-0.41, 0.79, 0.72),
        hull_ring(-0.21, 0.92, 0.55),
        hull_ring(0.09, 0.97, 0.43),
    ],
    "vermilion",
)
loft(
    "Flared hull",
    [
        hull_ring(0.09, 0.97, 0.43),
        hull_ring(0.4, 1, 0.27),
        hull_row(-0.1),
        hull_row(-0.04),
    ],
    "navy",
)
loft("Sheer stripe", [hull_row(-0.04), hull_row(-0.01)], "cream")
loft("Foredeck", [hull_row(-0.01), hull_row(0)], "teak")
for side in (-1, 1):
    edge = [(x, side * w, h) for x, w, h in stations]
    for a, b in zip(edge, edge[1:]):
        rail(a, b)
    for i in range(22):
        x = -4.56 + i * 0.36
        tube(
            (x, side * 1.115, 0.54),
            (x, side * 1.145, 0.54),
            0.052,
            "lounge" if i % 5 in (1, 3) else "dark",
            "Porthole",
        )
    for x in [-5.6, 4.95]:
        tube((x, side * 0.53, 0.8), (x, side * 0.53, 1.06), 0.08, "steel", "Bollard")
rail((-6.4, -0.72, 0.83), (-6.4, 0.72, 0.83))


def cabin(x, length, width, bottom, windows, label):
    panel(label, (x, 0, bottom + 0.24), (length, width, 0.48), "cream", 0.028)
    panel(
        "Overhang",
        (x, 0, bottom + 0.49),
        (length + 0.25, width + 0.21, 0.06),
        "cream",
        0.014,
    )
    panel(
        "Sun deck", (x, 0, bottom + 0.528), (length + 0.17, width + 0.14, 0.016), "teak"
    )
    for side in (-1, 1):
        y = side * width / 2
        panel(
            "Window band", (x, y, bottom + 0.29), (length - 0.1, 0.026, 0.245), "navy"
        )
        step = (length - 0.2) / windows
        for i in range(windows):
            paint = ("lounge", "cabin", "glass", "cabin", "lounge")[(i + windows) % 5]
            panel(
                "Cabin glass",
                (x - length / 2 + 0.1 + step * (i + 0.5), y * 1.023, bottom + 0.29),
                (step * 0.78, 0.024, 0.183),
                paint,
            )
    for i in range(6):
        panel(
            "Forward glass",
            (x + length / 2, (i - 2.5) * width / 7, bottom + 0.285),
            (0.029, width / 8, 0.21),
            "glass" if i in (2, 3) else "lounge",
        )


part("02 Passenger decks")
cabin(-0.68, 8.06, 1.81, 0.8, 22, "Saloon")
cabin(-0.41, 6.96, 1.53, 1.335, 18, "Observation lounge")
cabin(1.83, 1.73, 1.81, 1.87, 6, "Bridge")
for side in (-1, 1):
    rail((-4.78, side * 0.986, 1.335), (3.42, side * 0.986, 1.335))
    rail((-3.91, side * 0.84, 1.87), (0.94, side * 0.84, 1.87))
    for i in range(10):
        x = -3.82 + i * 0.75
        tube((x, side * 0.853, 1.34), (x, side * 0.853, 1.81), 0.018)
    for x in [-4, -1, 0.4]:
        panel("Door", (x, side * 0.93, 1.03), (0.21, 0.026, 0.41), "navy")
        panel("Door glass", (x, side * 0.945, 1.12), (0.138, 0.018, 0.136), "lounge")
    panel(
        "Running light",
        (2.58, side * 0.994, 2.379),
        (0.1, 0.054, 0.065),
        "green" if side < 0 else "beacon",
    )

part("03 Lifeboats and davits")
for side in (-1, 1):
    for x in (-3.04, -1.61):
        y = side * 0.974
        rings = []
        for offset, w in [(-0.57, 0.025), (-0.39, 0.15), (0.31, 0.15), (0.59, 0.01)]:
            rings.append(
                [
                    (x + offset, y + v * w, z)
                    for v, z in [(-1, 2.14), (-0.47, 2.012), (0.47, 2.012), (1, 2.14)]
                ]
            )
        loft("Rescue launch", rings, "safety")
        panel("Canvas cover", (x, y, 2.15), (0.87, 0.263, 0.09), "cream", 0.042)
        for dx in (-0.36, 0.36):
            tube(
                (x + dx, side * 0.7, 1.87), (x + dx, y, 2.295), 0.023, "steel", "Davit"
            )
            tube((x + dx, y, 2.295), (x + dx, y, 2.17), 0.012, "steel", "Falls")

part("04 Stack and aerials")
for z1, z2, paint in [
    (1.87, 2.44, "cream"),
    (2.44, 2.69, "vermilion"),
    (2.69, 2.77, "cream"),
    (2.77, 3, "dark"),
]:
    loft(
        "Raked funnel",
        [
            [
                (
                    -1.88 - 0.23 * (z - 2) + 0.45 * math.cos(i * math.pi / 12),
                    0.345 * math.sin(i * math.pi / 12),
                    z,
                )
                for i in range(24)
            ]
            for z in (z1, z2)
        ],
        paint,
    )
for x, base, tip in [(-5.16, 0.8, 3.05), (1.62, 2.4, 3.99)]:
    tube((x, 0, base), (x, 0, tip), 0.037, "cream", "Signal mast")
    for offset in [0.25, 0.65]:
        tube(
            (x, -0.55, tip - offset), (x, 0.55, tip - offset), 0.02, "steel", "Yardarm"
        )
    for side in (-1, 1):
        tube((x, 0, tip - 0.2), (x, side * 0.75, base), 0.008, "dark", "Shroud")
    panel("Masthead", (x, 0, tip), (0.072, 0.072, 0.09), "beacon")
tube((-5.16, 0, 2.93), (1.62, 0, 3.84), 0.009, "dark", "Antenna")
tube((1.62, 0, 3.72), (6.18, 0, 1.17), 0.009, "dark", "Forestay")
tube((-5.16, 0, 2.82), (-6.25, 0, 0.84), 0.009, "dark", "Backstay")
tube((0.25, 0, 1.87), (0.25, 0, 2.78), 0.058, "steel", "Radar post")
panel("Radar scanner", (0.25, 0, 2.8), (0.65, 0.09, 0.075), "cream", 0.02)

target = Path(__file__).resolve().parents[2] / "assets/blender/movie-ferry.blend"
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(target), compress=True)
