"""Blender scene and mesh primitives for modular armament kits."""

import bpy
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
materials = {}
for name, rgb in {
    "paint": (0.24, 0.30, 0.33),
    "dark": (0.025, 0.034, 0.04),
    "edge": (0.4, 0.45, 0.46),
    "glass": (0.02, 0.1, 0.14),
    "canvas": (0.42, 0.39, 0.31),
    "steel": (0.12, 0.14, 0.15),
}.items():
    material = bpy.data.materials.new(name)
    material.diffuse_color = (*rgb, 1)
    materials[name] = material
collections = {}


def part(name):
    global active
    collection = bpy.data.collections.new(name)
    collections[name] = collection
    scene.collection.children.link(collection)
    active = collection
    return collection


def finish(obj, name, material, bevel=0):
    obj.name = name
    for old in list(obj.users_collection):
        old.objects.unlink(obj)
    active.objects.link(obj)
    obj.data.materials.append(materials[material])
    if bevel:
        mod = obj.modifiers.new("Edge radius", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        obj.modifiers.new("Panel normals", "WEIGHTED_NORMAL")
    return obj


def box(name, pos, dims, material="paint", bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=pos)
    obj = bpy.context.object
    obj.scale = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(obj, name, material, bevel)


def rod(name, a, b, radius, material="edge", sides=10):
    a, b = Vector(a), Vector(b)
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=sides, radius=radius, depth=(b - a).length, location=(a + b) / 2
    )
    obj = bpy.context.object
    obj.rotation_euler = (b - a).to_track_quat("Z", "Y").to_euler()
    for face in obj.data.polygons:
        face.use_smooth = len(face.vertices) == 4
    return finish(obj, name, material)


def loft(name, rows, material, bevel=0, smooth=False):
    n = len(rows[0])
    faces = []
    for j in range(len(rows) - 1):
        for i in range(n):
            a, b = j * n + i, j * n + (i + 1) % n
            faces.append((a, b, b + n, a + n))
    if not smooth:
        faces.extend(
            [tuple(reversed(range(n))), tuple(range(len(rows) * n - n, len(rows) * n))]
        )
    data = bpy.data.meshes.new(name)
    data.from_pydata([v for row in rows for v in row], [], faces)
    data.update()
    for face in data.polygons:
        face.use_smooth = smooth
    return finish(bpy.data.objects.new(name, data), name, material, bevel)
