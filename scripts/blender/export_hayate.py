"""Export the Hayate scene as indexed, flat-shaded surfaces in millimetres."""

import json
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "src/game/rendering/assets/hayate-07.json"


def part_for(obj):
    name = obj.name.split(".")[0]
    if name in {"舷側", "チャイン", "ガンネル", "水線帯", "船底"}:
        return "shell"
    if name in {"砲塔", "点検扉", "砲塔通気口", "旋回部", "砲身"}:
        # The source uses world coordinates even for the two turret housings.
        x = (obj.matrix_world @ obj.data.vertices[0].co).x
        gun = "forward" if x > 0 else "aft"
        return gun + ("Barrel" if name == "砲身" else "Housing")
    if name in {
        "ミサイル発射筒",
        "受台",
        "密閉蓋",
        "発射台",
        "端板",
        "蓋中心",
        "補強枠",
        "警戒線",
    }:
        return "launcher"
    if obj.users_collection[0].name.startswith(("02 ", "03 ")):
        return "bridge"
    return "hull"


def export():
    graph = bpy.context.evaluated_depsgraph_get()
    parts = {}
    for obj in bpy.context.scene.objects:
        if obj.type not in ("MESH", "FONT"):
            continue
        part = parts.setdefault(part_for(obj), {})
        material = obj.active_material
        surface = part.setdefault(
            material.name,
            {
                "color": [round(v, 4) for v in material.diffuse_color[:3]],
                "positions": [],
                "indices": [],
            },
        )
        evaluated = obj.evaluated_get(graph)
        data = evaluated.to_mesh()
        data.calc_loop_triangles()
        base = len(surface["positions"]) // 3
        for vertex in data.vertices:
            x, y, z = evaluated.matrix_world @ vertex.co
            surface["positions"].extend(round(a * 1000) for a in (x, z, -y))
        for triangle in data.loop_triangles:
            surface["indices"].extend(base + i for i in triangle.vertices)
        evaluated.to_mesh_clear()
    return {name: list(groups.values()) for name, groups in parts.items()}


parts = export()
for name, groups in parts.items():
    print(name, sum(len(g["indices"]) // 3 for g in groups))
OUTPUT.write_text(json.dumps(parts, separators=(",", ":")), encoding="utf8")
