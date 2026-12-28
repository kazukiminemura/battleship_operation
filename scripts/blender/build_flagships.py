"""Build the three original capital-ship shells and their static fittings in Blender.

Forward is +X, port +Y, up +Z. Coordinates are metres at the common boss scale.
The real weapons, training motors and elevation pivots are supplied by the game.
"""

import json
import math
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "src/assets/flagships"
OUT.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)

# Naval paints. Keep exposed edges, deep recesses and lights separate.
SHADOW = 0x172027
DARK = 0x293B48
RIM = 0xA3B6BC
IRON = 0x495D67
GREY = 0x778891
ZINC = 0xC3CCC8
GLASS = 0x13232C
BOOT = 0x21262B
BOTTOM = 0x833829
COPPER = 0xA35D32
BRASS = 0xD3A058
WHITE = 0xEBE5D3
OCHRE = 0xEBAB47
RED = 0xA23E32
DECK = 0x515D65
# Negative IDs are luminous surfaces. They do not cast a second shadow.
ICE = -0x80E7EB
SKY = -0x7AC9F4
AMBER = -0xFFBD60
EMBER = -0xFF642C
LAMP = -0xFFF1BB
SIGNAL = -0xF84326

B = 23.287  # 340 m / 7.3 / 2, rounded inward to the nearest millimetre.
SIDES = (-1, 1)
meshes = {key: bmesh.new() for key in ("hull", "plate", "lamps")}
palette = []
kit = {"palette": palette, "parts": {}, "outlets": {}, "bridges": {}}
outlets = []


def paint(rgb):
    if abs(rgb) not in palette:
        palette.append(abs(rgb))
    return palette.index(abs(rgb))


def solid(rings, color, *, hull=False):
    """Loft matching polygonal cross sections, allowing different belt colours."""
    bm = meshes["hull" if hull else "lamps" if color < 0 else "plate"]
    rows = [[bm.verts.new(p) for p in row] for row in rings]
    bm.faces.new(rows[0][::-1]).material_index = paint(color)
    bm.faces.new(rows[-1]).material_index = paint(color)
    for a, b in zip(rows[:-1], rows[1:]):
        for i in range(len(a)):
            j = (i + 1) % len(a)
            face = bm.faces.new((a[i], a[j], b[j], b[i]))
            if hull:
                face.material_index = paint(BOTTOM if face.calc_center_median().z < -1.4 else
                                            BOOT if face.calc_center_median().z < .6 else color)
                face.smooth = face.calc_center_median().z < -1.4
            else:
                face.material_index = paint(color)


def box(pos, dimensions, color, rotation=None):
    matrix = Matrix.LocRotScale(Vector(pos), rotation, Vector(dimensions))
    bm = meshes["lamps" if color < 0 else "plate"]
    verts = bmesh.ops.create_cube(bm, size=1, matrix=matrix)["verts"]
    index = paint(color)
    for v in verts:
        for f in v.link_faces:
            f.material_index = index


def beam(a, b, width, color, depth=None):
    a, b = Vector(a), Vector(b)
    d = b - a
    box((a + b) / 2, (width, depth or width, d.length), color, d.to_track_quat("Z", "Y"))


def barrel(a, b, radius, color, n=12, end=None):
    a, b = Vector(a), Vector(b)
    rotation = (b - a).to_track_quat("Z", "Y")
    circle = [rotation @ Vector((math.cos(math.tau * i / n), math.sin(math.tau * i / n), 0)) for i in range(n)]
    solid([[center + p * r for p in circle] for center, r in [(a, radius), (b, end or radius)]], color)


def drum(x, y, z, radius, height, color, n=12, end=None):
    barrel((x, y, z), (x, y, z + height), radius, color, n, end)


def rect(x, y, z, length, width, cut):
    a, b = length / 2, width / 2
    q = min(a, b) * cut
    return [(x + u, y + v, z) for u, v in [
        (-a, -b + q), (-a + q, -b), (a - q, -b), (a, -b + q),
        (a, b - q), (a - q, b), (-a + q, b), (-a, b - q),
    ]]


def shield(x, y, z, length, width, height, color, *, taper=.93, cut=.35, rake=0, edge=.2):
    """Clipped armour corners with a narrow bevel along the crown."""
    h = min(height * .25, edge)
    rings = [rect(x, y, z, length, width, cut)]
    if height > .5:
        rings.append(rect(x + rake, y, z + height - h, length * taper, width * taper, cut))
    rings.append(rect(x + rake, y, z + height, length * taper - h, width * taper - h, cut))
    solid(rings, color)


def panel(outline, base, height, color):
    solid([[(x, y, z) for x, y in outline] for z in (base, base + height)], color)


def rake(x, deck, draft, z, twin):
    """Project both the shell and its trim along the same raked stems."""
    bow = max(0, (x - 125) / 45) * min(1, (deck - z) / deck)
    stern = max(0, (-x - 135) / 35) * min(1, (deck - z) / (2.4 if twin else deck + draft))
    return x + stern * (5.85 if twin else 8.3) - bow * (2.7 if twin else 5.6)


def hull(stations, color, offset=0):
    """Keel, bilge, waterline belt, knuckle and weather deck at each frame."""
    rings = []
    for x, w, deck, draft in stations:
        frame = [
            (.18, -draft), (.52, -draft * .95), (.77, -draft * .78), (.91, -draft * .50),
            (.96, -1.4), (.97, .6), (1, deck * .67), (.96, deck - .58), (.92, deck),
        ]
        rings.append([(rake(x, deck, draft, z, offset), offset + side * w * k, z)
                      for side in (1, -1) for k, z in (frame if side > 0 else reversed(frame))])
    solid(rings, color, hull=True)


def rails(a, b, count, height=1.1):
    a, b = Vector(a), Vector(b)
    rise = Vector((0, 0, height))
    beam(a + rise, b + rise, .12, RIM)
    for i in range(count + 1):
        p = a.lerp(b, i / count)
        beam(p, p + rise, .12, GREY)


def array_mast(x, y, z, height, spread, tint):
    """Shrouds, tapered lattice truss, radar array and navigation lights."""
    high = z + height
    for s in SIDES:
        for t in SIDES:
            beam((x + s * 2.5, y + t * 2.4, z), (x - 2 + s * .5, y + t * .5, high - 5), .39, IRON)
        beam((x + s * 2.3, y - 2, z), (x - 2 - s * 1.4, y - 1, high - 8), .19, RIM)
        beam((x, y, z + 1), (x - 1, y + s * spread, z + height * .45), .31, GREY)
        beam((x - 1, y + s * spread, z + height * .45), (x - 2, y, high), .10, DARK)
        drum(x - 1, y + s * spread, z + height * .45, .23, .67, SIGNAL if s == 1 else ICE, 6)
    box((x - 1, y, z + height * .45), (.73, spread * 2, .42), RIM)
    # Open slats on a rotating radar head.
    barrel((x - 2, y, high - 6), (x - 2, y, high + 2), .34, GREY, 8)
    for i in range(4):
        box((x - 2, y, high - 5 + i * .66), (1.16, spread * 1.21, .38), IRON)
    for i in range(-3, 4):
        box((x - 1.38, y + i * spread * .186, high - 4), (.24, .24, 2.6), GREY)
    drum(x - 2, y, high + 2, .29, .64, tint, 6)


def bridge(x, y, z, length, width, tint):
    """Angled bridge windscreen with metal mullions and a projecting hood."""
    shield(x, y, z, length, width, 1.12, IRON, taper=1.07)
    shield(x, y, z + 1, length * 1.04, width * 1.04, 2.8, GLASS, taper=1.04)
    shield(x, y, z + 2, length * 1.064, width * 1.065, .79, tint, taper=1.04)
    shield(x, y, z + 3.8, length * 1.17, width * 1.17, .78, RIM, taper=.98)
    for s in SIDES:
        for i in range(-4, 5):
            p = x + i * length * .084
            beam((p, y + s * width * .52, z + 1), (p, y + s * width * .56, z + 3.8), .24, IRON)
        for i in range(-3, 4):
            p = y + i * width * .11
            beam((x + s * length * .52, p, z + 1), (x + s * length * .56, p, z + 3.8), .24, IRON)


def gallery(x, y, z, length, height, color, accent):
    """Ventilated cooling grille, long axis fore/aft."""
    s = math.copysign(1, y)
    box((x, y, z), (length, .55, height), color)
    box((x, y + s * .31, z), (length - .7, .18, height - .5), SHADOW)
    for i in range(4):
        box((x + .2, y + s * .41, z - height * .33 + i * height * .22),
            (length - 1.4, .36, .23), accent if i == 3 else GREY)


def life_capsules(x, y, z, count):
    box((x, y, z), (count * 1.5, 2.5, .48), DARK)
    for i in range(count):
        u = x + (i + .5 - count * .5) * 1.5
        barrel((u, y - 1.4, z + .8), (u, y + 1.4, z + .8), .59, ZINC, 8)
        barrel((u, y - .21, z + .8), (u, y + .21, z + .8), .62, IRON, 8)


def ring(x, y, z, radius, color, n=16, thickness=.17):
    for i in range(n):
        a, b = math.tau * i / n, math.tau * (i + 1) / n
        beam((x + radius * math.cos(a), y + radius * math.sin(a), z),
             (x + radius * math.cos(b), y + radius * math.sin(b), z), thickness, color)


def sockets(heavy=False):
    # These three padded seats terminate beneath the original gun races.
    for x, z in [(115.6, 12.38), (64.26, 10.24), (-108.8, 9.52)]:
        drum(x, 0, z - 2.7, 10.2 if heavy else 9.2, 2.68, DARK, 24, 8.2 if heavy else 7.31)
        ring(x, 0, z - .05, 8.75 if heavy else 7.96, BRASS if heavy else RIM, 24, .26)
        if heavy:
            for i in range(12):
                t = math.tau * i / 12
                beam((x + 8 * math.cos(t), 8 * math.sin(t), z - .25),
                     (x + 10.6 * math.cos(t), 10.6 * math.sin(t), z - 1.92), .83, GREY)
    for s in SIDES:
        drum(-27.2, s * 13.04, 8.5, 4.4, 1, IRON, 16, 3.9)
    for x, z, length, width in [(-41.41, 9.52, 4, 3.55), (-61.2, 9.6, 5, 4), (-77.11, 9.52, 10, 4)]:
        shield(x, 0, 8.45, length, width, z - 8.45, GREY)


def mooring(x, y, z):
    box((x, y, z), (5.2, 2.1, .34), IRON)
    for p in (x - 1.25, x + 1.25):
        drum(p, y, z, .65, 1.2, DARK, 8)
        drum(p, y, z + 1.2, .81, .2, RIM, 8)


def vls_bank(x, y, z, nx, ny, tone):
    shield(x, y, z, nx * 1.8 + 1.8, ny * 1.8 + 1.8, .98, SHADOW, taper=.97)
    for i in range(nx):
        for j in range(ny):
            box((x + (i - (nx - 1) * .5) * 1.8, y + (j - (ny - 1) * .5) * 1.8, z + 1), (1.5, 1.5, .24),
                tone if (i + j) % 3 else IRON)


def propulsor(x, y, z, r, tint):
    # Shrouded pump jet with a recessed hub, radial stators and outlet lip.
    barrel((x + r * 2.4, y, z), (x, y, z), r * .75, IRON, 18, r)
    barrel((x, y, z), (x - .28, y, z), r, RIM, 18)
    barrel((x - .28, y, z), (x - .51, y, z), r * .87, SHADOW, 18)
    barrel((x - .51, y, z), (x - 1.15, y, z), r * .38, tint, 12, r * .24)
    for i in range(9):
        a = math.tau * i / 9
        beam((x - .64, y + r * .31 * math.cos(a), z + r * .31 * math.sin(a)),
             (x - .63, y + r * .82 * math.cos(a + .3), z + r * .82 * math.sin(a + .3)), r * .13, GREY)



def ship_furniture(x, y, z):
    """Anchor pocket, stockless flukes, cable and capstan."""
    s = math.copysign(1, y)
    barrel((x, y - 1.9 * s, z), (x, y + .15 * s, z), 1.74, IRON, 10, 1.45)
    barrel((x, y, z), (x, y + .44 * s, z), 1.18, SHADOW, 10)
    beam((x, y + .49 * s, z), (x - .84, y + .82 * s, z - 4.23), .63, DARK)
    for t in SIDES:
        beam((x - .84, y + .82 * s, z - 4.23), (x - .69 + t * 2.28, y + .83 * s, z - 3.53), .72, DARK)
        beam((x - .69 + t * 2.28, y + .83 * s, z - 3.53), (x - .49 + t * 2.53, y + .83 * s, z - 2.36), .81, IRON)


def boat(x, y, z, side):
    """Rescue cutter on a pair of crossed davits."""
    along = [(x - 6.7, -1.61), (x + 2.66, -1.61), (x + 7, 0), (x + 2.66, 1.61), (x - 6.7, 1.61)]
    panel([(p, y + t) for p, t in along], z, 1.8, OCHRE)
    panel([(p, y + t) for p, t in along], z + 1.8, .29, DARK)
    shield(x - .4, y, z + 2, 6.9, 2.72, 1.41, ZINC, taper=.68)
    box((x + 1.2, y, z + 3.4), (2.58, 2, .65), GLASS)
    for t in SIDES:
        p = x + 4.6 * t
        beam((p, y - 2.48 * side, z - .74), (p, y - 2.58 * side, z + 4.3), .54, GREY)
        beam((p, y - 2.58 * side, z + 4.3), (p, y, z + 5), .51, RIM)
        beam((p, y, z + 5), (p, y, z + 1.86), .14, DARK)


def access_ladder(a, b, n):
    start, end = Vector(a), Vector(b)
    for s in SIDES:
        offset = Vector((s * .76, 0, 0))
        beam(start + offset, end + offset, .14, RIM)
    for i in range(n):
        center = start.lerp(end, i / n)
        box(center, (1.55, .14, .14), GREY)


def running_ports(stations, offset=0):
    """Project drains and scuttles onto the flared sides of each frame."""
    for a, b in zip(stations[1:-2], stations[2:-1]):
        count = max(1, int((b[0] - a[0]) / 5))
        for i in range(count):
            t = (i + .5) / count
            x, w, deck = [a[k] + (b[k] - a[k]) * t for k in range(3)]
            if abs(x) > 145:
                continue
            for s in SIDES:
                if offset and offset * s < 0:
                    continue
                y = offset + s * w * .983
                box((x, y, deck * .784), (1.03, .43, .55), SHADOW)
                if i % 4 == 1:
                    box((x, y + s * .23, deck * .794), (.67, .19, .24), AMBER)
                if i % 3 == 2:
                    box((x, offset + s * w * .969, deck - .49), (1.4, .22, .34), DARK)


def foredeck(x, y, z):
    drum(x, y, z, 1.92, .73, IRON, 12)
    drum(x, y, z + .73, 1.38, 1.13, GREY, 12)
    drum(x, y, z + 1.87, 1.81, .31, BRASS, 12)
    beam((x - 1, y, z + .53), (x + 10, y, z + .85), .61, DARK)
    for i in range(8):
        box((x + i + 2, y, z + .68 + i * .047), (.47, .87, .67), IRON)


def shade(surfaces):
    """Non-directional cavity term only, never bake the sun or a ground plane."""
    points, faces = [], []
    for item in surfaces:
        if item["material"] == "lamps":
            continue
        offset = len(points)
        p, ix = item["positions"], item["indices"]
        points.extend(tuple(p[i:i + 3]) for i in range(0, len(p), 3))
        faces.extend(tuple(offset + k for k in ix[i:i + 3]) for i in range(0, len(ix), 3))
    index = BVHTree.FromPolygons(points, faces, all_triangles=True)
    # Fixed cosine-weighted directions keep re-exported colours deterministic.
    samples = []
    for i in range(12):
        r, a = math.sqrt((i + .5) / 12), i * 2.399963
        samples.append(Vector((math.cos(a) * r, math.sin(a) * r, math.sqrt(1 - r * r))))
    for item in surfaces:
        p, normals = item["positions"], item["normals"]
        if not normals:
            continue
        values = []
        for i in range(0, len(p), 3):
            normal = Vector(normals[i:i + 3])
            origin = Vector(p[i:i + 3]) + normal * .035
            transform = normal.to_track_quat("Z", "Y")
            shadow = 0
            for sample in samples:
                distance = index.ray_cast(origin, transform @ sample, 3.5)[3]
                if distance is not None:
                    shadow += 1 - distance / 3.5
            values.append(round(15 * shadow / len(samples)))
        item["cavity"] = values


def flush(name, control):
    surfaces = []
    for material, bm in meshes.items():
        if not bm.faces:
            continue
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.normal_update()
        data = bpy.data.meshes.new(name + "-" + material)
        bm.to_mesh(data)
        bm.clear()
        data.calc_loop_triangles()
        # Indexed, quantised metres. A vertex is split at a hard edge or material change.
        vertices = {}
        positions, normals, indices, colors = [], [], [], []
        for triangle in data.loop_triangles:
            for k, v in enumerate(triangle.vertices):
                p = data.vertices[v].co
                uvw = (round(p.x, 3), round(p.z, 3), round(-p.y, 3))
                normal = Vector(triangle.split_normals[k])
                axis = (round(normal.x, 3), round(normal.z, 3), round(-normal.y, 3))
                key = (uvw, axis if material != "lamps" else (), triangle.material_index)
                if key not in vertices:
                    vertices[key] = len(colors)
                    positions.extend(uvw)
                    if material != "lamps":
                        normals.extend(axis)
                    colors.append(triangle.material_index)
                indices.append(vertices[key])
        surfaces.append(dict(material=material, positions=positions, normals=normals, colors=colors, indices=indices))
        bpy.data.meshes.remove(data)
    shade(surfaces)
    kit["parts"][name] = surfaces
    if control is not None:
        kit["outlets"][name] = outlets.copy()
        kit["bridges"][name] = control
    outlets.clear()
    print(name, "triangles", sum(len(s["indices"]) // 3 for s in surfaces))


def hayate():
    # Knife bows and long wave-piercing demi-hulls, bridged only over the battery.
    blue, slate = 0x36546D, 0x567286
    hull_stations = [
        (-170, 6.4, 7, 5.8), (-161, 7.21, 8.7, 7), (-140, 7.86, 9.3, 8),
        (-100, 8.23, 9.35, 8.5), (-60, 8.49, 9.35, 8.5), (14, 8.49, 9.35, 8.5),
        (72, 8.21, 9.93, 8), (99, 7.86, 10.62, 7.9), (128, 6.45, 11.6, 7.4),
        (145, 5.1, 12.12, 6), (159, 2.8, 12.9, 5), (170, .28, 13.5, 3.4),
    ]
    for s in SIDES:
        y = s * 14.6
        hull(hull_stations, blue, y)
        running_ports(hull_stations, y)
        ship_furniture(145, y + 4.56 * s, 9.2)
        foredeck(118, y, 11.39)
        propulsor(-168.68, y, .5, 5.2, ICE)
        # A recessed ventral intake, transverse stabiliser and spray chine.
        shield(-145, y, -8.63, 25, 8.8, 2.7, DARK)
        for i in range(5):
            box((-154 + i * 4.25, y, -8.56), (.92, 7.4, .56), GREY)
        for a, b in zip(hull_stations[1:-1], hull_stations[2:]):
            for h, tint in ((.59, RIM), (.47, DARK)):
                u = rake(a[0], a[2], a[3], a[2] * h, True)
                v = rake(b[0], b[2], b[3], b[2] * h, True)
                beam((u, y + s * a[1] * .999, a[2] * h), (v, y + s * b[1] * .999, b[2] * h), .33, tint)
        for i in range(4):
            p = -136 + i * 5.3
            beam((p, y + s * 8.03, 1), (p + 4.4, y + s * 7.82, 8.9), .42, OCHRE, 2.4)
        # Faceted waterjet fairings above each stern.
        shield(-149, y, 7.3, 38, 11.5, 4.5, slate, taper=.69, rake=2)
        for i in range(6):
            box((-159 + i * 2.5, y, 11.87), (1.26, 6.2, .35), SHADOW)
        shield(-134, y, 8, 17, 10, 3.3, IRON, taper=.77)
        shield(-109, y, 9.25, 33, 7.8, .31, DECK)
        rails((-126, y + s * 5.4, 9.35), (-87, y + s * 5.4, 9.35), 9)
        # Twin ramjet scoops. The nozzles and hot core rise above the spray.
        shield(-62, y, 9.15, 52, 14.4, 7.05, blue, taper=.94, cut=.58, rake=-3)
        barrel((-91, y, 17.5), (-49, y, 17.5), 5.2, slate, 16, 6.55)
        for u in (-88, -82, -74, -66, -58):
            r = 5.41 + (u + 91) * .033
            barrel((u, y, 17.5), (u + 1.43, y, 17.5), r, IRON, 16)
        for u, radius, tone in [(-91, 5.38, BRASS), (-92.2, 5.55, DARK), (-93.6, 5.3, GREY),
                                (-94.8, 4.7, SHADOW), (-95.4, 3.86, ICE), (-95.8, 3.12, SHADOW)]:
            barrel((u + 1.43, y, 17.5), (u, y, 17.5), radius, tone, 16)
        barrel((-50, y, 17.5), (-43, y, 17.5), 6.55, DARK, 16, 5.6)
        barrel((-43, y, 17.5), (-41.7, y, 17.5), 5.74, RIM, 16, 5.81)
        barrel((-41.7, y, 17.5), (-41.22, y, 17.5), 4.92, GLASS, 16)
        for i in range(9):
            a = math.tau * i / 9
            beam((-41, y + 1.2 * math.cos(a), 17.5 + 1.2 * math.sin(a)),
                 (-41, y + 4.85 * math.cos(a + .39), 17.5 + 4.85 * math.sin(a + .39)), .68, slate)
        barrel((-41.1, y, 17.5), (-39.1, y, 17.5), 1.8, RIM, 12, .7)
        gallery(-62, s * 21.72, 12.8, 32, 4.5, IRON, ICE)
        # Sloping gas stacks behind the compressor housing.
        shield(-62, y, 21.7, 16, 5.4, 9.9, blue, taper=.67, rake=-7.4)
        shield(-69.4, y, 31.6, 11, 3.9, .7, OCHRE)
        shield(-69.4, y, 32.3, 9.5, 3.2, .6, DARK)
        outlets.append([-69.4, 32.9, -y, 2.4])
        rails((29, y + s * 6.3, 9.52), (84, y + s * 6.3, 10.55), 14)
        rails((84, y + s * 6.3, 10.55), (118, y + s * 5.65, 11.35), 9)
        shield(7, y, 9.25, 51, 12.7, 4.75, slate, taper=.68, rake=-6, cut=.68)
        gallery(2, s * 19.9, 11.46, 29, 3.46, IRON, RIM)
        life_capsules(3, y, 14.2, 4)
        boat(-9, y, 14.19, s)
        vls_bank(47, y, 9.77, 6, 4, GREY)
        vls_bank(80, y, 10.22, 6, 3, slate)
        # Arrowhead striping and polished rub strips on the twin forecastles.
        for t in SIDES:
            beam((60, y + t * 4.2, 9.94), (123, y + t * 3.5, 11.63), .39, RIM)
            beam((123, y + t * 3.5, 11.63), (164, y + t * .38, 13.41), .43, RIM)
        for p in (132, 140, 148):
            for t in SIDES:
                beam((p, y + t * (4.25 - (p - 132) / 12), 11.92 + (p - 132) * .042),
                     (p + 5, y, 12.14 + (p - 132) * .042), 1.14, OCHRE)
        mooring(92, y, 10.49)
        mooring(-92, y, 9.4)
    # Deep box girders keep a visible air gap below the bridge deck.
    for x in (-128, -106, -82, -49, -19, 18, 52, 100, 120):
        shield(x, 0, 4.4, 6, 29, 3.51, DARK, taper=1.12)
    shield(-30, 0, 7.01, 201, 22, 2.41, IRON, taper=.99)
    shield(89, 0, 7.02, 78, 21, 3.13, slate, taper=.98)
    shield(115, 0, 10.15, 33, 18.5, 2.19, IRON, taper=.93)
    sockets()
    # Low, swept wedge. Optical band and two raked planar radar cheeks.
    shield(8, 0, 9.36, 65, 23.8, 6.46, blue, taper=.75, rake=-1, cut=.73)
    shield(5, 0, 15.8, 52, 18.6, 10.8, slate, taper=.68, rake=-6.7, cut=.71)
    shield(5.5, 0, 24.8, 32, 19.8, 2.9, DARK, taper=1.1)
    bridge(6, 0, 27.53, 24, 22.1, ICE)
    shield(1, 0, 32, 17.1, 12.9, 10.4, slate, taper=.48, rake=-5)
    for s in SIDES:
        gallery(4, s * 8.13, 20.55, 19.8, 3.96, DARK, GREY)
        access_ladder((15.56, s * 9.34, 15.92), (15.56, s * 6.88, 26.51), 12)
        beam((-9, s * 8.84, 15), (22.6, s * 8.8, 16.2), .69, OCHRE)
        beam((2.7, s * 4.32, 35), (-10, s * 11.6, 46), 1.72, IRON)
        beam((-4, s * 5, 38), (-10, s * 11.6, 46), .97, GREY)
        beam((-9.9, s * 11.6, 46), (-11, s * 11.7, 48), .41, ICE)
        beam((-19, s * 6.5, 16.2), (-6, s * 2, 40), .78, DARK)
        beam((-63, s * 14.6, 30.14), (-6, s * 2, 45), .096, SHADOW)
        drum(19.4, s * 8.6, 15.6, 2.14, 5, GREY, 10, 1.33)
        drum(19.4, s * 8.6, 20.6, 1.27, .61, ICE, 10)
    array_mast(-4, 0, 42.4, 12.6, 8.1, SIGNAL)
    flush("hayate", [6, 29.5, 0])


def heavy_hull(color, flat_top=False):
    # One broad section amidships, with a finer entry below the forecastle.
    frames = [
        (-170, 9.4, 8.94, 4), (-162, 12.6, 9.1, 5), (-150, 15.2, 9.2, 7.3),
        (-134, 16.7, 9.35, 10.5), (-112, 18.7, 9.4, 12.3), (-87, 20.1, 9.4, 13.1),
        (-58, 21.2, 9.4, 13.5), (-28, 21.9, 9.4, 13.5), (0, 22.2, 9.4, 13.5),
        (27, 22.2, 9.4, 13.5), (58, 21.8, 9.9, 12.9), (82, 20.3, 10.5, 12.2),
        (106, 17.9, 11.43, 11.3), (119, 16.2, 11.85, 10.9), (132, 13.6, 12.23, 10.2),
        (145, 10, 12.73, 9.4), (157, 6, 13.4, 8.64), (166, 2.24, 13.7, 7.4), (170, .51, 14.2, 6.25),
    ]
    if flat_top:
        frames = [(x, w * .85, min(8.8, h), d) for x, w, h, d in frames]
    hull(frames, color)
    running_ports(frames)
    for s in SIDES:
        ship_furniture(145, (7.22 if flat_top else 8.52) * s, 6.5 if flat_top else 9.61)
        foredeck(134, s * 3.64, 9.31 if flat_top else 12.49)
        rails((-147, s * 11.9, 9.38), (-123, s * 14.27, 9.39), 7)
        for i in range(5):
            box((-164.1 + i * 2.2, s * 8, 9.44), (.66, 1.81, .12), GREY)
    for s in SIDES:
        for a, b in zip(frames[1:-1], frames[2:]):
            def trim(frame, waterline):
                x, width, deck, draft = frame
                z = deck * .49 if waterline else deck - .21
                return min(169.7, rake(x, deck, draft, z, False)), s * width * (.99 if waterline else .925), z

            beam(trim(a, True), trim(b, True), .46, IRON)
            beam(trim(a, False), trim(b, False), .38, RIM)
        # Two shafts per side mounted under the stern overhang.
        for i in range(2):
            y = s * (5.1 + 7.5 * i)
            u = -159 + i * 11
            barrel((u, y, -8), (u + 47, y * .53, -6), .88, IRON, 8)
            barrel((u + 14, y, -8), (u + 37, y * .62, -6), 1.43, BOTTOM, 8, 3.8)
            barrel((u - 1, y, -8), (u + 2, y, -8), 1.3, COPPER, 10, .87)
            for j in range(5):
                t = math.tau * j / 5
                beam((u + .35, y + math.sin(t), -8 + math.cos(t)),
                     (u, y + 3.77 * math.sin(t + .25), -8 + 3.77 * math.cos(t + .25)), .42, BRASS, 1.26)
        shield(-163.4, s * 4.5, -12.2, 7.74, 1.24, 9, BOTTOM, taper=.95, rake=.46)



def aircraft(x, y, z):
    # Deck-parked twin-engine interceptor with folded outer panels.
    for p in [-2, 3]:
        box((x + p, y, z + .47), (1.1, 1.75 if p < 0 else .51, .9), SHADOW)
    barrel((x - 5.65, y, z + 1.66), (x + 3.24, y, z + 1.66), .91, ZINC, 8, .76)
    barrel((x + 3.24, y, z + 1.66), (x + 6.76, y, z + 1.56), .76, WHITE, 8, .08)
    barrel((x - .24, y, z + 2.34), (x + 3.46, y, z + 2.23), .48, GLASS, 6, .32)
    for s in SIDES:
        panel([(x - 3.3, y), (x + 1.8, y), (x - 1.8, y + s * 4.5), (x - 3.57, y + s * 4.5)], z + 1.33, .37, RIM)
        beam((x - 2.68, y + s * 4.44, z + 1.45), (x - 2.98, y + s * 4.77, z + 2.8), 1.6, ZINC, .31)
        beam((x - 2.96, y + s * 4.76, z + 2.81), (x - 3, y + s * 4.83, z + 3.15), 1.6, RED, .31)
        barrel((x - 6.1, y + s * .82, z + 1.5), (x - 2, y + s * .72, z + 1.5), .45, DARK, 6)
        beam((x - 4, y + s * .89, z + 1.64), (x - 5.32, y + s * 1.56, z + 4.12), .43, GREY, 1.56)
        panel([(x - 6.45, y), (x - 4.2, y), (x - 5.61, y + s * 3.2), (x - 6.55, y + s * 3.1)], z + 1.7, .22, ZINC)


def lift(x, y, z):
    shield(x, y, z, 14, 11.8, .18, DARK)
    shield(x, y, z + .18, 13.47, 11.25, .13, GREY)
    for s in SIDES:
        for i in range(7):
            box((x - 6 + i * 2, y + 5.18 * s, z + .35), (1.1, .51, .07), OCHRE)
        for i in range(5):
            box((x + 6.06 * s, y - 4 + i * 2, z + .35), (.51, 1.1, .07), OCHRE)
        for v in SIDES:
            box((x + 5.1 * s, y + 4.7 * v, z + .35), (.32, .32, .08), LAMP)


def tengai():
    blue, sea = 0x435966, 0x76959F
    heavy_hull(blue, flat_top=True)
    # A flat weather deck, retaining a recessed waist for the port secondary.
    panel([(-167, -10), (-126, -19), (-91, -21), (89, -21), (124, -16), (161, -5), (169, 0),
           (156, 7), (120, 15), (77, 20), (-118, 20), (-165, 11)], 7.62, 1.55, IRON)
    shield(116, 0, 9.14, 44, 17.2, 3.07, blue, taper=.94, cut=.45)
    sockets()
    # Angled aft recovery deck and forward catapult are split around the gun tub.
    panel([(-167, -13.4), (-140, -17.1), (-132, -14), (-132, 8.94), (-40, 9.7), (-34, 14),
           (-34, 22.6), (-164, 22.6), (-167, 19.1)], 7.91, 1.48, DECK)
    panel([(-20, 10), (1, 4.7), (34, 4.7), (48, 9.25), (147, 9.25), (156, 13),
           (156, 20), (151, 23.21), (-15, 23.21), (-20, 19.5)], 7.83, 1.58, DECK)
    box((-27, 21.4, 8.22), (17, 3.4, 1.75), GREY)
    for x in (-164, -38, -16, 152):
        box((x, 16.2, 9.49), (.47, 11, .14), WHITE)
    for u, v in [(-164, -38), (-16, 152)]:
        for y in [10.69, 21.41]:
            box(((u + v) / 2, y, 9.445), (v - u, .47, .11), WHITE)
        for x in range(u + 2, v - 1, 9):
            box((x, 16.1, 9.48), (4.86, .35, .15), OCHRE)
            box((x, 22.46, 9.48), (.52, .52, .26), SKY)
    for x in range(-161, -151, 2):
        box((x, 16.13, 9.48), (.68, 8.23, .13), WHITE)
    for x in range(-145, -122, 6):
        beam((x, 10.6, 9.55), (x + 1, 21.4, 9.55), .31, SHADOW)
    for y in [12.56, 18.92]:
        box((88, y, 9.5), (120, .81, .17), SHADOW)
        box((88, y, 9.6), (118, .26, .1), RIM)
    for p in (35, 41, 47):
        for s in SIDES:
            beam((p, 16.1 + s * 2.5, 9.6), (p + 2, 16.1, 9.6), .28, WHITE)
    # Hull number 02 on the rear apron.
    for z, dy in [(9.5, -4.5), (9.5, 4.5)]:
        box((-153, dy - 3.4, z), (12, .89, .17), WHITE)
        box((-153, dy + 3.4, z), (12, .89, .17), WHITE)
        for x in [-158.74, -147.26]:
            box((x, dy, z), (1, 6.8, .17), WHITE)
    box((-153, 4.5, 9.5), (1, 6.8, .17), WHITE)
    for x, y in [(-150.2, 7.9), (-155.8, 1.1)]:
        box((x, y, 9.61), (4.53, 1, .08), DECK)
    # Aircraft elevators and folded-wing reserve aircraft on the opposite apron.
    for x in (-58, 7):
        lift(x, 16.1, 9.42)
        aircraft(x, 16.1, 9.83)
    shield(-66.5, -13.75, 8.85, 55, 14.5, .44, DECK, taper=1)
    for x in (-82, -66, -50):
        aircraft(x, -13.2, 9.32)
        box((x - 7.5, -13.5, 9.39), (.31, 11.5, .12), WHITE)
    rails((-92, -20, 9.44), (-39, -20, 9.44), 13)
    # Deep hangar apertures, a trussed overhang, machinery hoists and safety nets.
    for x, length in [(-109, 104), (68, 162)]:
        box((x, 18.25, 5.12), (length, 3.77, 6.56), IRON)
        box((x, 20.18, 5.1), (length - 1.4, .52, 5.96), SHADOW)
        for u in range(x - length // 2 + 2, x + length // 2, 9):
            beam((u, 19.91, 2.24), (u, 22.51, 8.1), .67, GREY)
            beam((u, 20.38, 2.44), (u + 7.59, 22.18, 7.94), .32, RIM)
            box((u + 2, 20.56, 6.72), (3.74, .31, .38), AMBER)
        box((x, 22.89, 8.11), (length, .51, .65), RIM)
        box((x, 20.13, 2.14), (length, .71, .71), GREY)
    for x in (-149, -89, -54, 13, 45, 88, 122):
        box((x, 21.7, 8.7), (16.4, 3, 1.59), sea)
        box((x, 22.94, 8.87), (12.2, .65, .66), OCHRE)
    # Island offset towards starboard, including bridge, anemometers and twin radar sets.
    shield(11, -7.45, 9.05, 51, 19.4, 8.83, blue, taper=.86)
    shield(13, -7.2, 17.81, 36, 14.5, 12.57, sea, taper=.82, rake=-2.3)
    bridge(19, -7.4, 21.4, 27, 18.2, SKY)
    bridge(11.8, -7.4, 30.22, 20, 14.9, SKY)
    shield(8, -7.42, 34.74, 13, 10.85, 7.4, GREY, taper=.62, rake=-2.18)
    array_mast(6, -7.4, 42.07, 20.1, 10.5, SIGNAL)
    for x in (-11, -3):
        shield(x, -8.1, 13.3, 8.02, 10.9, 18.1, GREY, taper=.92, rake=-4.3)
        shield(x - 4.3, -8.1, 31.4, 7.91, 10.9, 1.15, RED)
        shield(x - 4.3, -8.1, 32.55, 7.6, 10.7, 2.02, DARK)
        shield(x - 4.3, -8.1, 34.57, 6.6, 9.47, .24, SHADOW)
        outlets.append([x - 4.3, 34.81, 8.1, 3.1])
    for x in (-15, 27):
        drum(x, -4, 16, 2.7, 3.1, DARK, 10)
        drum(x, -4, 19.1, 2.4, 2.8, ZINC, 12, 1.8)
        drum(x, -4, 21.9, 1.8, .65, RIM, 12, .94)
    # Port operations catwalk above the intake banks. Keep the flight lane clear.
    gallery(12, 1.84, 13.24, 32, 4.1, IRON, RIM)
    gallery(13, -.56, 28.14, 16.74, 2.32, IRON, RIM)
    shield(11, 1.96, 16.9, 36.5, 4.27, .81, GREY, taper=1)
    rails((-6.3, 3.89, 17.71), (28.3, 3.89, 17.71), 9)
    for a in [-5, 2, 9, 16, 23, 28]:
        beam((a, 1.8, 15.23), (a, 3.74, 17.1), .47, DARK)
    access_ladder((30, 2.41, 9.3), (30, 1.12, 17.72), 9)
    # Repeat the landing deck's number on the signal station.
    box((8, -2.68, 38), (8.1, .77, 5.95), DARK)
    number = ["1110111", "1010001", "1010111", "1010100", "1110111"]
    for row, line in enumerate(number):
        for col, lit in enumerate(line):
            if lit == "1":
                box((11 - col, -2.21, 40 - row), (1.01, .23, 1.01), WHITE)
    for x in (-11, -3):
        for i in range(-2, 3):
            box((x - 4.31, -8.1 + i * 1.72, 34.95), (6.44, .63, .55), IRON)
    # Sling the cutter outboard under the deck lip. The boat and both davits
    # stay below the full sweep of the aft battery even at zero elevation.
    boat(-100.6, -21.55, 4.61, -1)
    rails((-127, -18, 9.28), (-103, -19.94, 9.28), 7)
    for x in (-14, 2, 29):
        drum(x, -16.2, 17.63, 1.21, 3.2, RIM, 8)
        drum(x, -16.2, 20.83, .93, 2.1, WHITE, 8, .51)
    beam((-14, -5, 32), (5, -5, 53), .13, SHADOW)
    gallery(10, -16.34, 13.2, 32.42, 5.3, IRON, RIM)
    for x in (-8, 16, 31):
        life_capsules(x, -18.3, 9.53, 4)
    for x in (48, 79):
        vls_bank(x, -13.3, 9.22, 7, 4, GREY)
    mooring(144, 0, 9.22)
    rails((41, -19.7, 9.2), (90, -19.7, 9.2), 12)
    flush("tengai", [19, 23.4, 7.4])


def core(x, z, side):
    """Armoured side aperture, exposed flywheel vanes, illuminated reactor annulus."""
    for y, r, thickness, color in [
        (14, 11, 2.5, IRON), (16.5, 10.3, 1.4, BRASS), (17.9, 9.6, .96, DARK),
        (18.86, 8.8, .73, SHADOW), (19.59, 7.2, .34, EMBER), (19.93, 6, .32, DARK),
        (20.25, 4.7, .34, AMBER), (20.59, 3.2, .36, SHADOW), (20.95, 2.5, .53, BRASS),
        (21.48, 1.45, .22, LAMP),
    ]:
        barrel((x, side * y, z), (x, side * (y + thickness), z), r, color, 20)
    for i in range(16):
        a = math.tau * i / 16
        beam((x + 8.16 * math.cos(a), side * 20.13, z + 8.16 * math.sin(a)),
             (x + 10.5 * math.cos(a + .08), side * 18.6, z + 10.5 * math.sin(a + .08)), 1.48, GREY)
        beam((x + 3.4 * math.cos(a), side * 21.21, z + 3.4 * math.sin(a)),
             (x + 6.8 * math.cos(a - .21), side * 20.7, z + 6.8 * math.sin(a - .21)), .54, IRON)


def fortress_windows(x, z, length, width, color):
    """Deeply undercut fighting tops and elongated winged eaves."""
    shield(x, 0, z, length, width, 1.6, DARK, taper=1.12, cut=.49)
    shield(x, 0, z + 1.6, length * 1.08, width * 1.08, 1.51, color, taper=1.04, cut=.45)
    shield(x - .3, 0, z + 3.11, length * 1.25, width * 1.29, 1.85, IRON, taper=.91, cut=.43)
    shield(x - .3, 0, z + 3.32, length * 1.25, width * 1.29, .38, BRASS, taper=.99, cut=.43)
    for s in SIDES:
        for i in range(-3, 4):
            box((x + i * length * .11, s * width * .552, z + 2.25), (.52, 1, 2.4), DARK)
        for i in range(-2, 3):
            box((x + s * length * .546, i * width * .131, z + 2.25), (1.23, .73, 2.4), DARK)
        for t in SIDES:
            beam((x + t * length * .33, s * width * .57, z + 3.86),
                 (x + t * length * .57, s * width * .61, z + 5.66), .47, BRASS)


def yamato():
    charcoal, slate, wine = 0x3D4D5A, 0x607381, 0x833630
    heavy_hull(charcoal)
    sockets(heavy=True)
    for s in SIDES:
        # Segmented anti-torpedo blisters follow each station, not a rectangular slab.
        points = [(-147, 16), (-132, 17.6), (-114, 20.2), (-95, 21.3), (-77, 22.22),
                  (-58, 22.84), (-40, B), (-20, B), (0, B), (20, B), (40, B), (60, 22.93),
                  (79, 21.82), (97, 20.12), (113, 18.87), (131, 15.7), (147, 10.3)]
        for i, ((a, w), (b, v)) in enumerate(zip(points[:-1], points[1:])):
            h = 8.8 if i < 10 else 9.54 + (i - 10) * .44
            profile = [(4.5, -1.2), (1.5, -1.2), (0, 2), (.52, h - .94), (2, h), (5, h)]
            solid([[(x, s * (width - t), z) for t, z in profile] for x, width in [(a + .18, w), (b - .18, v)]],
                  slate if i % 3 else GREY)
            beam((a + .51, s * (w - .32), 4.33), (b - .52, s * (v - .32), 4.33), .59, DARK)
            beam((a + .52, s * (w - .32), 4.92), (b - .53, s * (v - .32), 4.92), .43, BRASS)
            if 3 <= i <= 12:
                beam((a + 2, s * (w - .72), 2.34), (a + 3, s * (w - 1.43), h + .38), .94, IRON)
                beam((a + 4.16, s * (w - .72), 2.34), (a + 5.16, s * (w - 1.43), h + .38), .89,
                     RED if i % 4 else OCHRE)
        # Angled paired machinery decks, behind the gun arcs.
        boat(-88.72, s * 12.53, 9.44, s)
        shield(-56.5, s * 13.55, 9.1, 42, 16.15, 7.14, IRON, taper=.82, cut=.53, rake=-2.39)
        shield(-57, s * 13.55, 16.21, 36, 14.15, 2.11, charcoal, taper=.92)
        for j in range(3):
            x = -69 + 10.5 * j
            shield(x, s * 13.55, 18.24, 10, 12.3, 10 - j * 1.48, slate,
                   taper=.78, rake=-2, cut=.43)
            shield(x - 2, s * 13.55, 28.24 - j * 1.48, 8.3, 9.9, .57, wine)
            shield(x - 2, s * 13.55, 28.8 - j * 1.48, 7.73, 9.3, .87, SHADOW)
            for k in range(-2, 3):
                box((x - 2 + k * 1.26, s * 13.55, 29.75 - j * 1.48), (.61, 7.47, .37),
                    EMBER if k % 2 else IRON)
        outlets.append([-60.5, 29, -s * 13.55, 4.42])
        access_ladder((-57.13, s * 19.48, 18.27), (-57.13, s * 18.58, 27.2), 9)
        gallery(-58.3, s * 21.24, 12.92, 28.5, 4.9, DARK, AMBER)
        # Sloped armour near the waist leaves cutouts for the trained secondaries.
        shield(12, s * 12.86, 9.26, 55, 17.65, 8.16, slate, taper=.87, rake=-1.27)
        shield(9, s * 12.9, 17.4, 42, 14.4, 5.26, charcoal, taper=.92)
        core(6.5, 24.1, s)
        gallery(6.5, s * 21.07, 12.89, 17.5, 3.14, DARK, BRASS)
        for x in [-8, 22]:
            beam((x, s * 20.6, 11.41), (x + .36, s * 13.94, 32.6), 1.79, IRON)
            beam((x, s * 21, 11.41), (x + .36, s * 14.77, 32.6), .49, BRASS)
        for x in [38, -13]:
            drum(x, s * 13, 12.4, 3.6, 5.65, IRON, 12, 2.91)
            drum(x, s * 13, 18.05, 2.97, 1.16, BRASS, 12)
            drum(x, s * 13, 19.21, 2.86, .47, DARK, 12)
            drum(x, s * 13, 19.68, 2, 2.45, GREY, 12, .9)
        # Forward batteries have their own armoured shoulders beneath the barrels.
        shield(67.5, s * 14.16, 9.44, 52.1, 11.04, 2.58, IRON, taper=.89)
        vls_bank(64, s * 14.26, 12, 9, 4, slate)
        shield(87, s * 10.2, 10.11, 14, 8.14, 1.2, slate, taper=.94)
        for i in range(6):
            box((81.8 + i * 2, s * 10.2, 11.41), (1.1, 5.86, .37), DARK)
        life_capsules(-135, s * 11, 9.42, 4)
        life_capsules(88, s * 4, 10.91, 3)
        rails((98, s * 15, 11.28), (121, s * 14.3, 12.28), 6)
        rails((-126, s * 14.14, 9.46), (-93, s * 16.89, 9.5), 7)
        mooring(-149, s * 7.1, 9.36)
        mooring(134, s * 6.8, 12.42)
        beam((129, s * 10, 12.46), (165, s * .78, 13.97), .68, BRASS)
        beam((-129, s * 11, 9.61), (-162, s * 2.73, 9.32), .68, BRASS)
        # Catwalk and tensioned signal halyards between the after towers and main mast.
        beam((-69, s * 13.64, 29.37), (-11, s * 4.2, 54.38), .114, DARK)
        beam((-48, s * 13.64, 26.43), (4, s * 1.6, 67.8), .123, DARK)
    # Deep central redoubt and a flared, four-tier armoured island.
    shield(8, 0, 9.24, 63.2, 26.42, 13.6, charcoal, taper=.87, cut=.61)
    shield(8, 0, 22.6, 50, 30.4, 12.19, slate, taper=.81, cut=.58, rake=-1.68)
    fortress_windows(8, 32.22, 39, 24, EMBER)
    shield(8, 0, 37.04, 36, 24, 9.46, charcoal, taper=.68, cut=.47, rake=-2.4)
    fortress_windows(6, 43.55, 28, 19.64, AMBER)
    shield(6, 0, 48.48, 26, 18.14, 8.64, slate, taper=.66, cut=.62, rake=-1.12)
    fortress_windows(5, 54.4, 19.3, 14, AMBER)
    shield(5, 0, 59.25, 18, 12.47, 4.87, IRON, taper=.68)
    fortress_windows(5, 63.26, 11.2, 9.54, LAMP)
    array_mast(5, 0, 68.1, 13.6, 9.8, SIGNAL)
    for s in SIDES:
        # Raked arrays embrace the command tower.
        beam((-8, s * 10.2, 36.4), (-18.4, s * 15.2, 61), 2.52, slate)
        beam((-2, s * 11.7, 36.4), (-14.6, s * 15.2, 60), 1.64, IRON)
        beam((-18, s * 15.2, 60), (-19.6, s * 15.2, 68.14), .66, BRASS)
        drum(-19.6, s * 15.2, 68.14, .38, .58, SIGNAL, 8)
        for i in range(4):
            box((-15 - i, s * 15.2, 50.2 + i * 2.3), (9.76, 1.44, .57), IRON)
        gallery(7, s * 10.32, 40, 14, 3, DARK, BRASS)
        access_ladder((12, s * 9.2, 48.6), (12, s * 7.44, 54.35), 6)
        beam((23, s * 8, 36.8), (28, s * 12.5, 48.8), 1.71, slate)
        barrel((28, s * 12.5, 48.8), (28, s * 12.5, 53), .39, BRASS, 8)
        beam((27.9, s * 11.73, 47.4), (4, s * 3, 72), .104, SHADOW)
        drum(24, s * 8.26, 37.11, 2.1, 2.04, GREY, 12)
    # Recess the steering gear hatch below the horizontal line of the aft guns.
    shield(-139, 0, 9.31, 16.2, 13.41, 1.31, IRON, taper=.81)
    drum(-139, 0, 10.61, 4.13, .63, BRASS, 16)
    drum(-139, 0, 11.24, 3.66, .43, DARK, 16)
    for i in range(-2, 3):
        box((-139 + 1.07 * i, 0, 11.69), (.56, 4.29, .38), GREY)
    flush("yamato", [8, 34.2, 0])


def heavy_mantlet():
    # A bolt-on assembly in mount space. +Y now points down the gun axis.
    for side in SIDES:
        x = side * 6.53
        shield(x, -.6, 1.4, 3.06, 10.59, 4.13, DARK, taper=.85, cut=.59)
        shield(x, -.64, 5.5, 2.78, 9.18, .52, BRASS, taper=.94)
        shield(x, -.71, 6, 2.63, 8.56, .66, IRON)
        box((side * 7.91, -.94, 3.67), (.56, 6.7, 1.57), SHADOW)
        for y in (-3.3, -1.8, -.3, 1.2):
            box((side * 8.15, y, 3.63), (.24, .71, 1.19), EMBER)
        box((side * 6.47, 3.92, 3.48), (1.03, 1.8, .58), AMBER)
    shield(0, -3, 5.91, 13, 4.67, 1.43, IRON)
    box((0, -3, 7.36), (10.3, 1.37, .18), RED)
    for side in SIDES:
        shield(side * 4.6, -3, 7.31, 2.6, 2.74, .72, BRASS)
    flush("mantlet", None)


def barrel_jacket():
    # In the heavy gun kit's metre frame. Stay behind the existing muzzle.
    z = 3.5685
    barrel((0, 7.6, z), (0, 13.55, z), 1.14, DARK, 12, .84)
    barrel((0, 13.54, z), (0, 16.5, z), .75, IRON, 12, .59)
    for p, width, radius, tone in [
            (7.81, .91, 1.32, IRON), (8.81, .43, 1.22, BRASS),
            (11.76, .52, 1.09, GREY), (12.88, .68, .99, BRASS),
            (15.93, .75, .78, DARK), (16.54, .32, .72, BRASS)]:
        barrel((0, p, z), (0, p + width, z), radius, tone, 12)
    for s in SIDES:
        beam((s * 1.08, 8.72, z), (s * .95, 11.92, z), .43, GREY)
    flush("jacket", None)

hayate()
tengai()
yamato()
heavy_mantlet()
barrel_jacket()
for mesh in meshes.values():
    mesh.free()
(OUT / "flagships.json").write_text(json.dumps(kit, separators=(",", ":")), encoding="utf-8")
