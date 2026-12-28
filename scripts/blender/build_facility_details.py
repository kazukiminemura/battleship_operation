"""Create original, indexed, vertex-painted fittings for the close chase camera."""

import json
import math
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "src/assets/harbor"
OUT.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
parts = {}
bm = bmesh.new()
IRON, GOLD, RED, LIGHT, GLASS, BLACK, PAINT, LAMP = range(8)
palette = [0x405259, 0xEA9D32, 0xA9462A, 0xCDD5CA, 0x205368, 0x192124, 0x798884, 0xFFE296]


def box(pos, size, paint=IRON, rotation=None):
    matrix = Matrix.LocRotScale(Vector(pos), rotation, Vector(size))
    vertices = bmesh.ops.create_cube(bm, size=1, matrix=matrix)["verts"]
    for v in vertices:
        for f in v.link_faces:
            f.material_index = paint


def beam(a, b, width, paint=IRON):
    a, b = Vector(a), Vector(b)
    d = b - a
    box((a + b) / 2, (width, width, d.length), paint, d.to_track_quat("Z", "Y"))


def finish(name):
    """Store triangle indices and per-vertex palette IDs. All faces are flat."""
    bm.normal_update()
    data = bpy.data.meshes.new(name)
    bm.to_mesh(data)
    bm.clear()
    data.calc_loop_triangles()
    positions = [round(axis, 2) for v in data.vertices for axis in v.co]
    indices = [i for face in data.loop_triangles for i in face.vertices]
    colors = [0] * len(data.vertices)
    for face in data.polygons:
        for i in face.vertices:
            colors[i] = face.material_index
    parts[name] = dict(positions=positions, indices=indices, colors=colors)
    bpy.data.meshes.remove(data)


def crane():
    # Rail-mounted portal, machinery room, counterweight and glazed operator cab.
    for s in (-1, 1):
        box((s * 26, 0, 1), (3, 112, 2), BLACK)
        for t in (-1, 1):
            box((s * 26, t * 25, 5), (11, 23, 8), IRON)
            beam((s * 26, t * 25, 8), (s * 16, t * 14, 70), 7, GOLD)
            beam((s * 25, t * 23, 24), (s * 16, -t * 14, 66), 3, RED)
        beam((-24, s * 20, 41), (24, s * 20, 41), 5, GOLD)
        beam((-24, s * 21, 38), (0, s * 14, 69), 3, GOLD)
        beam((24, s * 21, 38), (0, s * 14, 69), 3, GOLD)
    box((0, 0, 71), (54, 44, 7), IRON)
    box((0, 0, 79), (31, 31, 10), BLACK)
    box((-10, 0, 86), (80, 41, 6), GOLD)
    box((-22, 0, 100), (42, 32, 24), RED)
    box((-22, 0, 112), (45, 35, 3), IRON)
    box((14, -15, 93), (21, 17, 10), GOLD)
    box((14, -15, 104), (21, 17, 12), GLASS)
    box((14, -15, 111), (24, 20, 3), LIGHT)
    for x in (-39, -33, -27, -21):
        box((x, -16.5, 101), (3, 2, 16), BLACK)
    for s in (-1, 1):
        y = s * 8
        beam((0, y, 88), (-13, y, 164), 5, GOLD)
        beam((-42, y, 113), (-13, y, 164), 3, GOLD)
        beam((-13, y, 164), (157, y, 154), 1.4, BLACK)
        for z in (92, 110):
            beam((19, y, z), (157, y, z + 44), 3.5, GOLD)
        for i in range(8):
            beam((19 + i * 17.25, y, 92 + i * 5.5 + 18 * (i % 2)),
                 (19 + (i + 1) * 17.25, y, 92 + (i + 1) * 5.5 + 18 * (1 - i % 2)), 2, GOLD)
        beam((157, y, 136), (157, y, 154), 3, GOLD)
        beam((157, y, 140), (157, s * 2, 52), 1.1, BLACK)
    box((157, 0, 140), (5, 20, 6), IRON)
    box((157, 0, 50), (10, 9, 9), RED)
    box((157, 0, 44), (3, 3, 6), BLACK)
    box((-13, 0, 164), (7, 21, 6), RED)
    finish("crane")


def tank():
    for i in range(16):
        a, b = math.tau * i / 16, math.tau * (i + 1) / 16
        x, y = 43 * math.cos(a), 43 * math.sin(a)
        beam((x, y, 67), (x, y, 76), 1, IRON)
        beam((x, y, 76), (43 * math.cos(b), 43 * math.sin(b), 76), 1.2, IRON)
    for x in (-4, 4):
        box((x, -51, 38), (1.4, 1.5, 76), GOLD)
        beam((x, -51, 76), (x, -43, 76), 1.3, GOLD)
    for z in range(4, 72, 5):
        box((0, -51, z), (8, 1, 1), LIGHT)
    for s in (-1, 1):
        x = s * 19
        beam((x, -47, 5), (x, -47, 74), 3, RED)
        beam((x, -47, 74), (x, -14, 74), 3, RED)
        box((x, -14, 72), (6, 5, 4), IRON)
        box((x, -47, 14), (6, 6, 4), GOLD)
    box((0, -48, 5), (86, 4, 4), IRON)
    finish("tank")


def shed():
    # 144 x 136, 42 high. The client scales it to the depot / hangar dimensions.
    for s in (-1, 1):
        for y in range(-60, 61, 15):
            box((s * 68.6, y, 21), (2, 2, 42), PAINT)
            beam((0, y, 68), (s * 73, y, 44), 1.4, PAINT)
        for y in (-36, 36):
            box((s * 68.7, y, 29), (1.2, 38, 9), GLASS)
        box((s * 52, -68, 18), (3, 3, 36), GOLD)
        box((s * 60, -65, 11), (10, 4, 22), IRON)
        box((s * 60, -66, 25), (6, 4, 2), LAMP)
        box((s * 34, 22, 58), (11, 12, 18), PAINT)
        box((s * 34, 22, 68), (15, 15, 3), BLACK)
    box((0, 0, 67), (7, 138, 3), PAINT)
    for x in range(-48, 49, 12):
        box((x, -68.2, 18), (1, 1, 33), PAINT)
    finish("shed")


def radar():
    for s in (-1, 1):
        for t in (-1, 1):
            beam((s * 18, t * 15, 21), (s * 6, t * 6, 120), 2.2, LIGHT)
        for i in range(5):
            a, b = 18 - i * 2.4, 15.6 - i * 2.4
            beam((s * a, a * .85, 21 + i * 20), (-s * b, b * .85, 41 + i * 20), 1.5, IRON)
            beam((s * a, -a * .85, 21 + i * 20), (-s * b, -b * .85, 41 + i * 20), 1.5, IRON)
    box((0, 0, 120), (30, 24, 4), LIGHT)
    for x in range(-40, 41, 10):
        box((x, -4, 139), (1.6, 2, 27), PAINT)
    for z in (126, 139, 152):
        box((0, -4, z), (82, 2, 2), LIGHT)
    beam((0, 0, 150), (0, 0, 165), 1.8, RED)
    finish("radar")


def bunker():
    for s in (-1, 1):
        box((0, s * 43, 33), (90, 2, 11), GLASS)
        for x in range(-45, 46, 15):
            box((x, s * 44, 33), (2, 2, 13), PAINT)
        box((s * 54, 0, 32), (3, 64, 10), GLASS)
        box((s * 41, 0, 66), (7, 8, 34), IRON)
        box((s * 41, 0, 89), (2, 2, 17), RED)
        beam((s * 41, 0, 97), (0, 0, 102), 1, BLACK)
    box((0, -44, 10), (18, 5, 20), BLACK)
    finish("command")


def artillery():
    for s in (-1, 1):
        box((s * 26, 0, 20), (8, 26, 19), PAINT)
        box((s * 26, -13, 22), (6, 3, 6), BLACK)
        box((s * 14, 9, 32), (10, 13, 6), LIGHT)
        box((s * 14, 4, 35), (9, 3, 3), BLACK)
    box((0, 20, 31), (12, 9, 7), BLACK)
    box((0, 20, 37), (24, 5, 5), IRON)
    finish("battery")


def tower():
    for z in (19, 39, 60):
        box((0, 0, z), (33, 32, 2.5), LIGHT)
        box((0, 0, z - 7), (27, 27, 8), GLASS)
    for x in range(-20, 21, 8):
        for s in (-1, 1):
            box((x, s * 20, 69), (2, 2, 16), LIGHT)
            box((s * 21, x, 69), (2, 2, 16), LIGHT)
    box((0, 0, 92), (2, 2, 24), RED)
    box((0, 0, 104), (4, 4, 4), LAMP)
    finish("tower")


def apron_door():
    # The hangar's second opening faces its parked aircraft (+Y locally).
    box((0, 66, 17), (111, 6, 34), IRON)
    box((0, 69, 25), (106, 2, 7), GLASS)
    box((0, 68, 35), (118, 9, 3), RED)
    for x in (-54, -18, 18, 54):
        box((x, 70, 17), (2, 2, 34), GOLD if abs(x) == 54 else PAINT)
    finish("door")


def aircraft():
    box((0, 0, 5), (4, 30, 5), PAINT)
    box((0, 5, 5), (41, 7, 2), LIGHT)
    box((0, -12, 6), (14, 4, 2), PAINT)
    box((0, -12, 9), (1, 5, 8), IRON)
    box((0, 1, 8), (3, 7, 3), GLASS)
    box((0, 16, 5), (10, 1, 1), BLACK)
    for s in (-1, 1):
        box((s * 5, 5, 2), (2, 3, 4), BLACK)
        box((s * 19, 5, 5), (3, 8, 2.3), GOLD)
    finish("plane")


crane()
tank()
shed()
radar()
bunker()
artillery()
tower()
apron_door()
aircraft()
bm.free()
(OUT / "fittings.json").write_text(
    json.dumps(dict(palette=palette, parts=parts), separators=(",", ":")) + "\n",
    encoding="utf8",
)
