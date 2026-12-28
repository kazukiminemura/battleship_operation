"""Build original coastal trees and fractured rocks for the chase view.

Run from the project root with Blender 5.3 in background mode.
Two orthographic bakes keep fine foliage affordable in a large fleet.
"""

import json
from math import cos, pi, sin, tau
from pathlib import Path
from random import Random

import bmesh
import bpy
from mathutils import Vector

OUT = Path(__file__).resolve().parents[2] / "src/assets/coast"
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 12
scene.cycles.max_bounces = 0
scene.cycles.use_denoising = False
scene.render.film_transparent = True
scene.render.resolution_percentage = 100
scene.render.resolution_x = 1024
scene.render.resolution_y = 512
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.file_format = "PNG"
scene.render.filepath = str(OUT / "woodland.png")
scene.view_settings.view_transform = "Standard"
bpy.ops.object.camera_add(location=(2, -6, 1), rotation=(pi / 2, 0, 0))
scene.camera = bpy.context.object
scene.camera.data.type = "ORTHO"
scene.camera.data.ortho_scale = 4

# Radial and vertical pigments vary with shoot growth. No sun direction or
# cast shadow is baked into the trees. The in-game lights supply both.
palette = []


def pigments(label, rgb):
    base = len(palette)
    for i, scale in enumerate((.27, .44, .61, .76, .93, 1.13, 1.39, 1.74, 2.11)):
        material = bpy.data.materials.new(f"{label} {i}")
        graph = material.node_tree
        graph.nodes.clear()
        output = graph.nodes.new("ShaderNodeOutputMaterial")
        shader = graph.nodes.new("ShaderNodeEmission")
        shader.inputs["Color"].default_value = (*(v * scale for v in rgb), 1)
        graph.links.new(shader.outputs[0], output.inputs["Surface"])
        palette.append(material)
    return base


bark = pigments("Bark", (.128, .09, .055))
fir = pigments("Fir", (.052, .119, .066))
spruce = pigments("Spruce", (.045, .099, .072))
pine = pigments("Pine", (.105, .161, .062))
oak = pigments("Oak", (.123, .182, .061))
beech = pigments("Beech", (.163, .209, .07))
alder = pigments("Alder", (.069, .137, .055))
up = Vector((0, 0, 1))


def radial(a, rise=0):
    return Vector((cos(a), sin(a), rise))


class Tree:
    def __init__(self, seed, pigment):
        self.rng = Random(42715 + seed)
        self.paint = pigment
        self.verts, self.faces, self.colors = [], [], []

    def triangle(self, a, b, c, color):
        self.faces.append((a, b, c))
        self.colors.append(color)

    def branch(self, a, b, start, end, sides=5):
        axis = (b - a).normalized()
        normal = axis.orthogonal().normalized()
        tangent = axis.cross(normal)
        first = len(self.verts)
        for center, radius in ((a, start), (b, end)):
            for i in range(sides):
                m = i * tau / sides
                self.verts.append(center + (normal * cos(m) + tangent * sin(m)) * radius)
        for i in range(sides):
            x, y = first + i, first + (i + 1) % sides
            self.triangle(x, y, x + sides, bark + 2)
            self.triangle(x + sides, y, y + sides, bark + 3)

    def leaves(self, p, size, direction, shade, narrow=False):
        # Bent, split sprays catch different portions of the sky. Keep a
        # partially open canopy around the tips instead of a solid crown.
        rand = self.rng.uniform
        axis = radial(direction, rand(-.4, .9)).normalized() * size
        width = radial(direction + pi * .5, rand(-.3, .3)) * size * (.29 if narrow else .64)
        first = len(self.verts)
        self.verts.extend((
            p - axis * .4, p + width, p + axis * 1.15, p - width,
            p + axis * .35 + up * rand(.16, .55) * size,
        ))
        for i in range(4):
            color = int(shade + rand(-1, 2) + (1 if i in (1, 2) else 0))
            self.triangle(first + i, first + (i + 1) % 4, first + 4,
                          self.paint + max(0, min(8, color)))

    def conifer(self, radius, start, tiers, curl):
        rand = self.rng.uniform
        self.branch(Vector(), up, .021, .002, 8)
        for i in range(tiers):
            frac = i / tiers
            level = start + (1 - start) * frac
            for j in range(7):
                t = j * tau / 7 + i * 2.39 + rand(-.26, .26)
                span = radius * (1 - frac) ** .79 * rand(.61, 1.16)
                v = radial(t)
                root = up * (level + rand(-.019, .019))
                tip = root + (v + up * rand(-.47, .08)) * span
                self.branch(root, tip, .006, .0014, 3)
                lateral = radial(t + pi / 2)
                for k in range(10):
                    f = (k + 1) / 10
                    base = root.lerp(tip, f) + up * curl * span * f * f
                    extent = (.25 + rand(-.06, .1)) * (1 - f * .77) * span
                    for side in (-1, 1):
                        shoot = (lateral * side + v * .6 + up * rand(-.48, .68)) * extent
                        for h in range(5):
                            q = base + shoot * (h + 1) / 5 + up * rand(-.009, .009)
                            shade = .75 + f * 2 + level * 1.2 + h * .35
                            self.leaves(q, (.012 + .093 * span) * rand(.7, 1.28),
                                        t + side * rand(.2, 1.55), shade, True)
        for _ in range(240):
            self.leaves(up * rand(.9, .99), rand(.009, .029), rand(0, tau), 5, True)

    def crown(self, center, width, depth):
        rand = self.rng.uniform
        for k in range(6):
            bulge = radial(k * tau / 6, rand(-.35, .5))
            node = center + bulge * width * .55
            for _ in range(110):
                radius = rand(.17, .87) * width
                t = rand(0, tau)
                q = rand(-1, 1)
                leaf = node + radial(t) * radius * (1 - q * q) ** .5 + up * q * depth
                shade = 2.4 + q * 2.5 + (leaf.z - .55) * 2 + bulge.z
                self.leaves(leaf, rand(.011, .039), t, shade)

    def broadleaf(self, height, width, density, wind):
        rand = self.rng.uniform
        bend = Vector((wind, 0, height))
        self.branch(Vector(), bend, .027, .016, 8)
        for i in range(density):
            t = i * 2.39 + rand(-.45, .45)
            a = bend * rand(.7, .99)
            spread = width * rand(.45, 1.1)
            b = Vector((wind, 0, height + rand(.055, .155))) + radial(t) * spread * .53
            self.branch(a, b, .013, .007)
            for j in range(3):
                h = rand(.54, .87) + .1 * (1 - spread / width)
                p = Vector((wind, 0, h)) + radial(t + (j - 1) * .7) * spread
                self.branch(b, p, .008, .002)
                self.crown(p, rand(.069, .124), rand(.069, .134))
        self.crown(Vector((wind, 0, .9)), width * .47, .12)

    def plant(self, index, name):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.verts, [], self.faces)
        for material in palette:
            mesh.materials.append(material)
        mesh.polygons.foreach_set("material_index", self.colors)
        tree = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(tree)
        left = min(p.x for p in self.verts)
        right = max(p.x for p in self.verts)
        size = .944 / max(right - left, max(p.z for p in self.verts))
        tree.scale = (size, size, size)
        tree.location = (index % 4 + .5 - size * (left + right) / 2, 0, index // 4 + .019)
        return tree


def rocks():
    # Fracture multiple joined chunks rather than cloning a regular polyhedron.
    rng = Random(931)
    bm = bmesh.new()
    for x, y, z, scale in [
        (0, 0, 0, (1, .75, .86)),
        (.62, .36, -.15, (.72, .43, .59)),
        (-.8, -.35, -.22, (.55, .53, .47)),
    ]:
        for v in bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)["verts"]:
            p = v.co * rng.uniform(.77, 1.17)
            p.z = min(p.z, .63 + .18 * p.x + rng.uniform(-.065, .048))
            v.co = (x + scale[0] * (p.x + p.z * .17),
                    y + scale[1] * p.y, z + scale[2] * p.z)
    bm.normal_update()
    mesh = bpy.data.meshes.new("Weathered basalt")
    bm.to_mesh(mesh)
    bm.free()
    outcrop = bpy.data.objects.new("Shore outcrop", mesh)
    bpy.context.collection.objects.link(outcrop)
    modifier = outcrop.modifiers.new("Preserve main fractures", "DECIMATE")
    modifier.ratio = .435
    bpy.context.view_layer.objects.active = outcrop
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    outcrop.hide_render = True
    mesh.calc_loop_triangles()
    payload = {
        "vertices": [round(x, 4) for v in mesh.vertices for x in v.co],
        "indices": [i for face in mesh.loop_triangles for i in face.vertices],
    }
    (OUT / "basalt.json").write_text(json.dumps(payload, separators=(",", ":")) + "\n")


def overhead(trees):
    # Use the same species in the tactical texture. Mirror every tree that
    # straddles an edge onto its opposite side to keep the tile seamless.
    rng = Random(46188)
    span = 45
    for tree in trees:
        tree.hide_render = True
    for _ in range(220):
        x, y = rng.random() * span, rng.random() * span
        radius = rng.uniform(1.25, 5.45)
        for _ in range(rng.randint(3, 13)):
            px = (x + rng.gauss(0, radius * .44)) % span
            py = (y + rng.gauss(0, radius * .44)) % span
            sample = rng.choice(trees)
            size = sample.scale * rng.uniform(.41, 1.48)
            turn = rng.random() * tau
            for left in (px, px - span if px > span * .5 else px + span):
                for back in (py, py - span if py > span * .5 else py + span):
                    if min(left, back) < -1 or max(left, back) > span + 1:
                        continue
                    tree = bpy.data.objects.new("Canopy", sample.data)
                    tree.location = (left, back, 0)
                    tree.scale = size
                    tree.rotation_euler.z = turn
                    bpy.context.collection.objects.link(tree)
    scene.camera.location = (span / 2, span / 2, 60)
    scene.camera.rotation_euler = (0, 0, 0)
    scene.camera.data.ortho_scale = span
    scene.render.resolution_x = scene.render.resolution_y = 512
    scene.render.filepath = str(OUT / "canopy.png")
    bpy.ops.render.render(write_still=True)


trees = []
for index, (family, args) in enumerate((
    (fir, (.26, .11, 17, .29)),
    (spruce, (.19, .15, 14, .14)),
    (pine, (.32, .35, 11, .24)),
    (fir, (.29, .16, 12, .37)),
    (oak, (.29, .29, 10, .05)),
    (beech, (.42, .21, 11, -.087)),
    (pine, (.53, .32, 8, .12)),
    (alder, (.19, .34, 12, -.05)),
)):
    tree = Tree(index, family)
    if index < 4:
        tree.conifer(*args)
    else:
        tree.broadleaf(*args)
    trees.append(tree.plant(index, f"Coastal tree {index + 1}"))
rocks()
bpy.ops.render.render(write_still=True)
overhead(trees)
