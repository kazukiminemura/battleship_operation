import { batterySpec } from './coastal-battery'
import { worldUnitsPerMetre } from './ship-dimensions'

// The orthographic bake spans frame / sqrt(2) Blender units horizontally.
// The map projects a diagonal metre to sqrt(2) * iso.scale, cancelling that divisor.
// Enlarge the combat footprints without changing the runway or ship scale.
export const buildingScale = 1.65
const metre = worldUnitsPerMetre('battleship')
function dimensions(frame: number, metresPerUnit: number, slabX: number, slabY: number, roof: number, top = roof, scale = buildingScale) {
  const unit = metre * metresPerUnit * scale
  return {
    width: frame * unit, length: slabX * unit, depth: slabY * unit,
    roof: roof * unit, top: top * unit,
  }
}

// Frame, slab and height values are from scripts/blender/build_facilities.py.
export const facilities = {
  battery: dimensions(110, .25, 64, 64, 27, 34),
  hangar: dimensions(138, .375, 76, 56, 36, 36, 1.4),
  tower: dimensions(82, .25, 38, 36, 69, 88),
  command: dimensions(220, .25, 117, 94, 70, 97),
  depot: dimensions(226, .3, 123, 95, 43),
  radar: dimensions(124, .25, 54, 48, 26, 138),
} as const

export function buildingSite(templateId: string) {
  if (batterySpec(templateId)) return 'battery'
  if (templateId.includes('airfield')) return 'airfield'
  if (templateId.includes('radar')) return 'radar'
  if (templateId.includes('depot')) return 'depot'
  return 'command'
}
