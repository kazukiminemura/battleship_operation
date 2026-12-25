# Island facilities

Original project artwork. No third-party meshes or image textures. Materials use procedural object-space noise.
Run `blender --background --factory-startup --python scripts/blender/build_facilities.py` from the repository root with Blender 4.5 to rebuild the editable collection library in `assets/blender/facilities.blend` and five RGBA sprites in this folder. This overwrites prior generated files. Cycles uses a fixed orthographic view matching the default battlefield tilt. Ground anchors are at 70% of image height for low buildings and 80% for towers.

## Source dimensions and combat scale

The table lists source dimensions. For visibility in battle, `src/game/data/facilities.ts` scales the hangars by 1.4 and the other buildings by 1.65. Runway dimensions stay fixed. Port warehouses and fuel tanks use separate footprints shared by rendering and hit detection in `src/game/data/port.ts`.

The five buildings are fictional. Their design dimensions use the same world units per metre as the 263 m battleship. They are not measurements of a particular historical base. The tower uses a 3.25 m spacing between balcony levels. The hangar has a 16.125 m sliding door. The depot has 10.2 m diameter tanks. The sprite framing includes transparent margins, so the calibration uses the orthographic camera width in the Blender script.

| Facility | Foundation (m) | Height including antenna (m, approx.) |
| --- | --- | --- |
| Command | 29.25 × 23.5 | 24.25 |
| Radar | 13.5 × 12 | 34.5 |
| Depot | 36.9 × 28.5 | 12.9 |
| Hangar | 28.5 × 21 | 13.5 |
| Tower | 9.5 × 9 | 22 |

The island airfield uses a 1,200 × 40 m runway and a 920 × 15 m taxiway with six hangars and a control tower. Aircraft start 40 m from the runway end and follow its axis (north–south on the debug island). The paved surfaces share the base's HP. The last 16 direct runway impacts leave craters. Destruction triggers seven sequential blasts and stops new launches. The geometry is defined in src/game/data/airfield.ts and the damage art is generated procedurally in src/game/rendering/runway-damage.ts.
