# Island facilities

Original project artwork. No third-party meshes or image textures. Materials use procedural object-space noise.
Run `blender --background --factory-startup --python scripts/blender/build_facilities.py` from the repository root with Blender 4.5 to rebuild the editable collection library in `assets/blender/facilities.blend` and five RGBA sprites in this folder. This overwrites prior generated files. Cycles uses a fixed orthographic view matching the default battlefield tilt. Ground anchors are at 70% of image height for low buildings and 80% for towers.
