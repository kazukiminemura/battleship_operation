"""Bake a periodic Blender Ocean surface into slope and whitecap channels."""

from pathlib import Path
import struct
import zlib

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
output = ROOT / "src/assets/ocean"
output.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.mesh.primitive_plane_add()
sea = bpy.context.object
sea.name = "Open water - wind swell"
waves = sea.modifiers.new("Wind waves", "OCEAN")
waves.viewport_resolution = waves.resolution = 24
waves.spatial_size = 140
waves.wind_velocity = 13
waves.wave_alignment = 0.63
waves.wave_direction = 0.48
waves.choppiness = 1.18
waves.wave_scale = 1.2
waves.random_seed = 1942
waves.time = 3.75
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "assets/blender/battle-ocean.blend"))

# Ocean's last vertex on each axis duplicates the opposite boundary.
grid = sea.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
size = waves.resolution**2
coords = np.empty((size + 1, size + 1, 3), dtype=np.float32)
grid.vertices.foreach_get("co", coords.ravel())
surface = coords[:-1, :-1].copy()
step = waves.spatial_size / size
y, x = np.indices((size, size))
surface[:, :, 0] -= (x - size / 2) * step
surface[:, :, 1] -= (y - size / 2) * step


def derivative(axis):
    tangent = (np.roll(surface, -1, axis) - np.roll(surface, 1, axis)) / (2 * step)
    tangent[:, :, 1 - axis] += 1
    return tangent


normal = np.cross(derivative(1), derivative(0))
# Horizontal compression concentrates breaking foam at the leading wave face.
foam = np.clip((0.87 - normal[:, :, 2]) / 0.34, 0, 1)
normal /= np.maximum(0.001, np.linalg.norm(normal, axis=2, keepdims=True))
pixels = np.dstack((0.5 + normal[:, :, :2] * 0.85, foam))
print("slope and foam", pixels.mean((0, 1)), pixels.std((0, 1)))
pixels = np.rint(255 * np.clip(pixels, 0, 1)).astype(np.uint8)


def chunk(kind, body):
    return (
        struct.pack(">I", len(body))
        + kind
        + body
        + struct.pack(">I", zlib.crc32(kind + body))
    )


# Raw data: no display transform, gamma metadata or premultiplication.
rows = b"".join(b"\x00" + row.tobytes() for row in pixels[::-1])
(output / "wind-sea.png").write_bytes(
    b"\x89PNG\r\n\x1a\n"
    + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0))
    + chunk(b"IDAT", zlib.compress(rows, 9))
    + chunk(b"IEND", b"")
)
