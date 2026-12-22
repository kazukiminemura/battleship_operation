"""Shared Blender evaluated mesh export. Convert Z-up to Three.js Y-up."""

import bpy


def export_parts(collections):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    parts = {}
    for name, col in collections.items():
        groups = {}
        for obj in col.objects:
            if obj.type != "MESH":
                continue
            evaluated = obj.evaluated_get(depsgraph)
            data = evaluated.to_mesh()
            data.calc_loop_triangles()
            matrix = obj.matrix_world
            normal_matrix = matrix.to_3x3().inverted().transposed()
            for tri in data.loop_triangles:
                mat = data.materials[tri.material_index].name
                g = groups.setdefault(
                    mat,
                    {
                        "material": mat,
                        "positions": [],
                        "normals": [],
                        "uv": [],
                        "indices": [],
                        "lookup": {},
                    },
                )
                for loop in tri.loops:
                    co = matrix @ data.vertices[data.loops[loop].vertex_index].co
                    normal = (
                        normal_matrix @ data.corner_normals[loop].vector
                    ).normalized()
                    # Right-handed Z-up -> Y-up, same as glTF's Blender convention.
                    p = tuple(round(n, 5) for n in (co.x, co.z, -co.y))
                    n = tuple(round(n, 5) for n in (normal.x, normal.z, -normal.y))
                    key = p + n
                    if key not in g["lookup"]:
                        g["lookup"][key] = len(g["positions"]) // 3
                        g["positions"].extend(p)
                        g["normals"].extend(n)
                        # Wall surfaces need vertical UVs; top-down projection alone
                        # stretched all hull paint into featureless stripes.
                        uv = (
                            (co.x, co.z)
                            if abs(normal.y) > 0.6
                            else (co.y, co.z)
                            if abs(normal.x) > 0.6
                            else (co.x, -co.y)
                        )
                        g["uv"].extend([round(uv[0], 5), round(uv[1], 5)])
                    g["indices"].append(g["lookup"][key])
            evaluated.to_mesh_clear()
        parts[name] = []
        for g in groups.values():
            del g["lookup"]
            parts[name].append(g)
    return parts
