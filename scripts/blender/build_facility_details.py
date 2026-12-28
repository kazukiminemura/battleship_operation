"""Create original, indexed, vertex-painted fittings for the close chase camera."""

import json
import math
from pathlib import Path
from random import Random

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
ASH, SOOT, RUST, BEACON, COPPER = range(8, 13)
palette = [0x405259, 0xEA9D32, 0xA9462A, 0xCDD5CA, 0x205368, 0x192124, 0x798884, 0xFFE296,
           0x564F44, 0x241E1D, 0x733C2A, 0xFF4131, 0x698D78]


def box(pos, size, paint=IRON, rotation=None):
    matrix = Matrix.LocRotScale(Vector(pos), rotation, Vector(size))
    vertices = bmesh.ops.create_cube(bm, size=1, matrix=matrix)["verts"]
    for v in vertices:
        for f in v.link_faces:
            f.material_index = paint


def beam(a, b, width, paint=IRON):
    # Narrow rails are only a few pixels across in the closest view.
    if width <= 3:
        pipe(a, b, width * .72, paint, sides=3)
        return
    a, b = Vector(a), Vector(b)
    d = b - a
    box((a + b) / 2, (width, width, d.length), paint, d.to_track_quat("Z", "Y"))


def pipe(a, b, radius, paint, sides=8):
    a, b = Vector(a), Vector(b)
    axis = b - a
    matrix = Matrix.LocRotScale((a + b) / 2, axis.to_track_quat("Z", "Y"), None)
    result = bmesh.ops.create_cone(
        bm, cap_ends=True, segments=sides, radius1=radius, radius2=radius,
        depth=axis.length, matrix=matrix)
    for vertex in result["verts"]:
        for face in vertex.link_faces:
            face.material_index = paint


def panel(points, paint):
    face = bm.faces.new([bm.verts.new(p) for p in points])
    face.material_index = paint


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
    box((-13, 0, 169), (5, 5, 5), BEACON)
    for x in (-38, -18, 9):
        beam((x, 17, 89), (x, 17, 105), 1, LIGHT)
    beam((-38, 17, 105), (9, 17, 105), 1.1, LIGHT)
    for s in (-1, 1):
        box((22, s * 15, 88), (5, 5, 5), LAMP)
    finish("crane")


def tank():
    for i in range(12):
        a, b = math.tau * i / 12, math.tau * (i + 1) / 12
        x, y = 43 * math.cos(a), 43 * math.sin(a)
        beam((x, y, 67), (x, y, 76), 1, IRON)
        beam((x, y, 76), (43 * math.cos(b), 43 * math.sin(b), 76), 1.2, IRON)
    for x in (-4, 4):
        box((x, -51, 38), (1.4, 1.5, 76), GOLD)
        beam((x, -51, 76), (x, -43, 76), 1.3, GOLD)
    for z in range(4, 72, 7):
        beam((-4, -51, z), (4, -51, z), 1, LIGHT)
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
        for y in range(-60, 61, 24):
            beam((s * 68.6, y, 0), (s * 68.6, y, 42), 2, PAINT)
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
        beam((x, -68.2, 1.5), (x, -68.2, 34.5), 1, PAINT)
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
    box((0, 0, 104), (5, 5, 5), BEACON)
    finish("tower")


def apron_ribs():
    # All hangar variants use the same wall span. The vaulted variant has
    # curved ribs, the others have a corrugated pitched roof.
    for s in (-1, 1):
        for y in (-61, 0, 61):
            box((s * 68.8, y, 21), (2.4, 3, 42), PAINT)
        box((s * 69, 0, 30), (2, 108, 9), GLASS)
        box((s * 60, -66, 13), (12, 4, 26), IRON)
        box((s * 56, 68, 38), (6, 4, 3), LAMP)
    finish("hangar")
    for s in (-1, 1):
        for y in (-59, 0, 59):
            beam((0, y, 68), (s * 73, y, 44), 1.9, PAINT)
        box((s * 24, 4, 61), (15, 80, 3), GLASS)
    box((0, 0, 67), (8, 138, 3), PAINT)
    finish("ridge")
    for y in (-66, 66):
        for i in range(8):
            a, b = math.pi * i / 8, math.pi * (i + 1) / 8
            beam((74 * math.cos(a), y, 42 + 25 * math.sin(a)),
                 (74 * math.cos(b), y, 42 + 25 * math.sin(b)), 2.6, LIGHT)
    finish("arch")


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

def truck(forklift):
    # Facing +X. The wheels are separate from the undercarriage so the tyres
    # meet the apron at z=0, even when the truck is rotated.
    wheelbase = 8 if forklift else 16
    for x in (-wheelbase, wheelbase):
        for side in (-1, 1):
            pipe((x, side * 5, 4), (x, side * 9, 4), 4, BLACK)
    if forklift:
        box((-3, 0, 8), (23, 14, 9), GOLD)
        box((-6, 0, 16), (11, 12, 8), GLASS)
        box((-5, 0, 21), (15, 15, 2), BLACK)
        for side in (-4, 4):
            box((11, side, 16), (3, 2, 31), IRON)
            box((19, side, 4), (17, 2, 2), BLACK)
        box((21, 0, 12), (14, 17, 14), COPPER)
        finish("forklift")
    else:
        box((0, 0, 7), (49, 15, 6), IRON)
        pipe((-25, 0, 16), (8, 0, 16), 8.8, LIGHT, 12)
        for x in (-20, 1):
            pipe((x - 1, 0, 16), (x + 1, 0, 16), 9.2, RED)
        box((-9, 0, 25), (8, 6, 2), IRON)
        box((17, 0, 12), (14, 17, 9), RED)
        box((16, 0, 19), (12, 15, 6), GLASS)
        box((16, 0, 23), (14, 17, 2), RED)
        for side in (-6, 6):
            box((24, side, 11), (2, 3, 3), LAMP)
        finish("tanker")


def service_yard():
    # Tank manifolds behind the sheds. The two halves leave an open approach
    # to the command building and clear all battery and warehouse footprints.
    for side in (-1, 1):
        for y, color in ((155, RUST), (164, PAINT)):
            pipe((side * 137, y, 9), (side * 647, y, 9), 3.5, color)
        for i in range(5):
            x = side * (190 + 108 * i)
            box((x, 160, 3), (10, 20, 6), IRON)
            pipe((x, 164, 9), (x, 183, 9), 3.5, RED)
            box((x, 172, 14), (5, 4, 6), GOLD)
        for y in (8, 16):
            beam((side * 121, 287, y), (side * 639, 287, y), 1.4, PAINT)
        for x in range(121, 640, 43):
            box((side * x, 287, 9), (2, 2, 18), IRON)
        for x in (117, 727):
            # Harbor floodlight gantries with a ladder and two lamp faces.
            u = x * side
            box((u, -138, 4), (14, 14, 8), PAINT)
            for v in (-5, 5):
                beam((u + v, -138, 8), (u + v * .5, -138, 83), 2.5, IRON)
                beam((u + v, -138, 8), (u - v * .5, -138, 83), 1.1, IRON)
                box((u + 1.5 * v, -138, 84), (12, 6, 10), IRON)
                box((u + 1.5 * v, -141.2, 84), (10, 1.4, 7), LAMP)
            box((u, -138, 78), (34, 8, 3), GOLD)
    finish("yard")


def burned_tank():
    # Fold the shell inwards and leave a breached arc facing the water.
    rng = Random(371)
    n = 16
    edges = []
    for i in range(n + 1):
        angle = math.tau * (i / n - .25)
        dx, dy = math.cos(angle), math.sin(angle)
        z = rng.uniform(10, 45) if 1 < i < n - 1 else 3
        r = rng.uniform(32, 49)
        edges.append(((dx * 46, dy * 46, 0), (dx * r, dy * r, z)))
    for (a, b), (c, d) in zip(edges, edges[1:]):
        panel((a, c, d, b), rng.choice((ASH, SOOT, RUST)))
        panel((b, d, c, a), SOOT)
        beam(b, d, 2, IRON)
    box((5, -11, 6), (42, 11, 3), RUST, Matrix.Rotation(-.31, 3, "Y").to_quaternion())
    finish("buckled")


def wreckage():
    rng = Random(712)
    # Short, broken steel frames with slumped corrugated roof sections.
    for s in (-1, 1):
        for y in (-52, -12, 29, 58):
            top = (s * rng.uniform(39, 67), y, rng.uniform(10, 38))
            beam((s * 65, y, 0), top, 4, SOOT)
            beam(top, (s * rng.uniform(-7, 26), y, rng.uniform(3, 17)), 4, ASH)
        box((s * 61, 0, 5), (11, 123, 10), ASH)
    for i in range(9):
        box((rng.uniform(-38, 38), rng.uniform(-46, 46), 7 + i * .8),
            (rng.uniform(26, 53), rng.uniform(7, 22), 2), rng.choice((SOOT, ASH, RUST)),
            Matrix.Rotation(rng.uniform(-.55, .55), 3, "Y").to_quaternion())
    finish("collapse")


def crater():
    rng = Random(952)
    # Local radius 1. The raised, fractured lip hides the pavement below.
    rim = []
    for i in range(16):
        a = math.tau * i / 16
        r = rng.uniform(.65, 1)
        rim.append([(r * f * math.cos(a), r * f * math.sin(a), z) for f, z in
                    ((.52, .04), (.77, rng.uniform(.08, .22)), (1, .018))])
    for a, b in zip(rim, rim[1:] + rim[:1]):
        panel(((0, 0, .04), a[0], b[0]), SOOT)
        panel((a[0], a[1], b[1], b[0]), RUST)
        panel((a[1], a[2], b[2], b[1]), ASH)
    finish("crater")


crane()
tank()
shed()
radar()
bunker()
artillery()
tower()
apron_door()
apron_ribs()
aircraft()
truck(True)
truck(False)
service_yard()
burned_tank()
wreckage()
crater()
(OUT / "fittings.json").write_text(
    json.dumps(dict(palette=palette, parts=parts), separators=(",", ":")) + "\n",
    encoding="utf8",
)


def tactical_hangars():
    # Add the wall and roof volumes used by facility-geometry.ts. Keep
    # these bake-only parts out of the indexed chase-camera model.
    for style in ("gable", "arch", "monitor"):
        box((0, 0, 21), (137, 126, 42), LIGHT if style != "arch" else PAINT)
        box((0, -65, 17), (106, 4, 34), IRON)
        box((0, -68, 25), (102, 3, 8), GLASS)
        if style == "arch":
            for i in range(12):
                a, b = math.pi * i / 12, math.pi * (i + 1) / 12
                ax, az = 74 * math.cos(a), 42 + 24 * math.sin(a)
                bx, bz = 74 * math.cos(b), 42 + 24 * math.sin(b)
                panel(((ax, -68, az), (ax, 68, az), (bx, 68, bz), (bx, -68, bz)), COPPER)
                panel(((0, -68, 42), (ax, -68, az), (bx, -68, bz)), PAINT)
        else:
            panel(((-69, -65, 42), (69, -65, 42), (0, -65, 64)), LIGHT)
            for side in (-1, 1):
                box((side * 36, 0, 53), (78, 136, 5), IRON if style == "gable" else RUST,
                    Matrix.Rotation(side * .32, 3, "Y").to_quaternion())
            if style == "monitor":
                box((0, 0, 67), (31, 110, 13), GLASS)
                box((0, 0, 74), (36, 116, 4), PAINT)
        finish(style + "_shell")


def tactical_atlas():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 8
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 2
    scene.render.film_transparent = True
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 512
    scene.render.resolution_percentage = 100
    scene.render.image_settings.color_mode = "RGBA"
    scene.world = bpy.data.worlds.new("Cloudy sky")
    scene.world.color = (.54, .67, .78)
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    bpy.ops.object.light_add(type="SUN", location=(0, 0, 200))
    sun = bpy.context.object
    sun.data.energy = 4.6
    sun.data.angle = .18
    sun.rotation_euler = Vector((.25, .65, -1)).to_track_quat("-Z", "Y").to_euler()
    bpy.ops.object.camera_add()
    camera = scene.camera = bpy.context.object
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 5
    direction = Vector((1, -1, math.sqrt(2) * math.tan(.6))).normalized()
    right = Vector((1, 1, 0)).normalized()
    up = direction.cross(right)
    camera.rotation_euler = (-direction).to_track_quat("-Z", "Y").to_euler()
    camera.location = direction * 6
    paint = []
    for value in palette:
        material = bpy.data.materials.new("Pigment")
        rgb = [((value >> shift & 255) / 255) ** 2.2 for shift in (16, 8, 0)]
        shader = material.node_tree.nodes.get("Principled BSDF")
        shader.inputs["Base Color"].default_value = (*rgb, 1)
        shader.inputs["Roughness"].default_value = .67
        paint.append(material)

    def place(index, span, names, angle=0, proportions=(1, 1, 1)):
        for name in names:
            data = parts[name]
            p, ids = data["positions"], data["indices"]
            mesh = bpy.data.meshes.new(name)
            mesh.from_pydata([p[i:i + 3] for i in range(0, len(p), 3)], [],
                             [ids[i:i + 3] for i in range(0, len(ids), 3)])
            for color in paint:
                mesh.materials.append(color)
            for face in mesh.polygons:
                face.material_index = data["colors"][face.vertices[0]]
            model = bpy.data.objects.new(name, mesh)
            model.location = right * (index % 5 - 2) + up * (.28 - index // 5)
            model.scale = Vector(proportions) / span
            model.rotation_euler.z = angle
            bpy.context.collection.objects.link(model)

    place(0, 320, ("crane",))
    place(1, 320, ("crane",), math.pi)
    place(2, 70, ("tanker",))
    place(3, 78, ("forklift",), .24)
    place(4, 66, ("plane",), -.2)
    for i, style in enumerate(("gable", "arch", "monitor")):
        names = ["hangar", "door", style + "_shell"]
        if style != "monitor":
            names.append("arch" if style == "arch" else "ridge")
        place(5 + i, 220, names, proportions=(1, .78, 1.08))
    place(8, 220, ("collapse",))
    place(9, 155, ("buckled",))
    scene.render.filepath = str(OUT / "machinery.png")
    bpy.ops.render.render(write_still=True)


tactical_hangars()
bm.free()
tactical_atlas()
