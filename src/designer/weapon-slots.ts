import { getHullsByClass } from './data'
import {
  HLG_PART_BY_ID,
  depthMount,
  hlgGridSpec,
  rotateFootprint,
  type HLGCell,
  type HLGComponentInstance,
  type HLGDesign,
  type HLGPartDefinition,
} from './hlg-system'
import { MAX_WEAPON_SLOTS } from '../game/simulation/types'

export interface WeaponSlotItem {
  slot: number
  part: HLGPartDefinition | null
  count: number
  components: HLGComponentInstance[]
}

export function availableSlot(design: HLGDesign, part: HLGPartDefinition): number | null {
  const slots = weaponSlotItems(design)
  return slots.find(slot => slot.part?.partId === part.partId)?.slot ?? slots.find(slot => !slot.part)?.slot ?? null
}

export function weaponSlotItems(design: HLGDesign): WeaponSlotItem[] {
  return Array.from({ length: MAX_WEAPON_SLOTS }, (_, slot) => {
    const components = design.components.filter(component => component.weaponSlot === slot && !!HLG_PART_BY_ID[component.partId]?.type)
    const part = components[0] ? HLG_PART_BY_ID[components[0].partId] ?? null : null
    return { slot, part, count: components.length, components }
  })
}

export function preferredCellForGroupedPart(
  hull: ReturnType<typeof getHullsByClass>[number],
  part: HLGPartDefinition,
  previous?: HLGComponentInstance,
): HLGCell {
  const spec = hlgGridSpec(hull)
  if (previous) {
    const footprint = rotateFootprint(part.footprint, previous.rotation)
    return { c: previous.cell.c, r: previous.cell.r + Math.ceil(footprint.h) + 2 }
  }
  const rack = depthMount(part)
  if (rack) return { c: spec.centerC, r: spec.topR + Math.round(spec.lengthCells * (rack === 'stern' ? .965 : .03)) }
  const r =
    part.type === 'torpedo' ? spec.topR + Math.round(spec.lengthCells * 0.55)
        : part.type === 'missile' || part.type === 'aa' ? spec.topR + Math.round(spec.lengthCells * 0.62)
          : spec.topR + Math.round(spec.lengthCells * 0.25)
  const c = part.type === 'torpedo' ? spec.centerC + Math.max(2, Math.round(spec.beamCells * 0.26)) : spec.centerC
  return { c, r }
}
