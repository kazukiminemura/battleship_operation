import { MAX_TORPEDO_TUBES } from '../game/data/default-armament'
import { MAX_MAIN_GUN_BARRELS, MAX_WEAPON_SLOTS } from '../game/simulation/types'
import type { HLGRotation, HLGCell, HLGPartDefinition, HLGComponentInstance, HLGDesign } from './hlg-types'
import { HLG_PART_BY_ID } from './hlg-parts'
import { depthMount, clamp } from './hlg-grid'

export function mainGunCount(part: HLGPartDefinition, barrels = part.barrels): number {
  return clamp(Math.round(Number.isFinite(barrels) ? barrels! : part.barrels ?? 1), 1, MAX_MAIN_GUN_BARRELS)
}

export function isTorpedoRack(part: HLGPartDefinition): boolean {
  return part.type === 'torpedo' && part.weaponFamily !== '機雷兵装' && !depthMount(part)
}

export function mountCount(part: HLGPartDefinition, barrels?: number): number {
  if (part.type === 'gun') return mainGunCount(part, barrels)
  if (!isTorpedoRack(part)) return part.barrels ?? 1
  return clamp(Math.round(Number.isFinite(barrels) ? barrels! : part.barrels ?? 1), 1, MAX_TORPEDO_TUBES)
}

export function mountedWeight(part: HLGPartDefinition, barrels?: number): number {
  if (part.type !== 'gun' && !isTorpedoRack(part)) return part.weight
  // The housing is shared. Each extra tube adds 20% of a single mount's mass.
  return Math.round(part.weight * (4 + mountCount(part, barrels)) / (4 + mountCount(part)))
}

export function slotBarrels(design: HLGDesign, part: HLGPartDefinition, slot?: number) {
  if ((part.type !== 'gun' && !isTorpedoRack(part)) || slot == null) return part.barrels
  return mountCount(part, design.components.find(c => c.weaponSlot === slot && c.partId === part.partId)?.barrels)
}

export function makeComponent(part: HLGPartDefinition, cell: HLGCell, rotation: HLGRotation, weaponSlot?: number): HLGComponentInstance {
  return {
    instanceId: `${part.partId}.${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 7)}`,
    partId: part.partId,
    category: part.category,
    cell,
    rotation: part.fixedRotation ?? rotation,
    barrels: part.barrels,
    weaponSlot: part.type ? clamp(Math.round(weaponSlot ?? 0), 0, MAX_WEAPON_SLOTS - 1) : undefined,
  }
}

export function normalizeWeaponSlots(components: HLGComponentInstance[]): HLGComponentInstance[] {
  const slotParts = new Map<number, string>()
  const tubes = new Map<number, number>()
  const next = components.map(component => {
    const part = HLG_PART_BY_ID[component.partId]
    if (!part?.type) return { ...component, weaponSlot: undefined }
    const requested = Number.isInteger(component.weaponSlot) ? component.weaponSlot : undefined
    const canKeep = requested != null
      && requested >= 0
      && requested < MAX_WEAPON_SLOTS
      && (!slotParts.has(requested) || slotParts.get(requested) === part.partId)
    const slot = canKeep ? requested : firstCompatibleWeaponSlot(slotParts, part.partId)
    slotParts.set(slot, part.partId)
    // Old additions sometimes mixed four tubes with three in one slot.
    // Prefer the smaller rack to avoid enlarging the footprint on load.
    if (isTorpedoRack(part)) tubes.set(slot, Math.min(tubes.get(slot) ?? MAX_TORPEDO_TUBES, mountCount(part, component.barrels)))
    return { ...component, weaponSlot: slot }
  })
  for (const component of next) {
    if (component.weaponSlot == null) continue
    const count = tubes.get(component.weaponSlot)
    if (count != null && slotParts.get(component.weaponSlot) === component.partId) component.barrels = count
  }
  return next
}

function firstCompatibleWeaponSlot(slotParts: Map<number, string>, partId: string): number {
  for (let slot = 0; slot < MAX_WEAPON_SLOTS; slot++) {
    const slotPart = slotParts.get(slot)
    if (!slotPart || slotPart === partId) return slot
  }
  return MAX_WEAPON_SLOTS - 1
}

export function nextAvailableWeaponSlot(components: HLGComponentInstance[]): number | undefined {
  const used = new Set(components.flatMap(component => component.weaponSlot == null ? [] : [component.weaponSlot]))
  for (let slot = 0; slot < MAX_WEAPON_SLOTS; slot++) {
    if (!used.has(slot)) return slot
  }
  return undefined
}

export function weaponSlotGroups(design: HLGDesign): Array<{ slot: number; partId: string; components: HLGComponentInstance[] }> {
  const groups = new Map<number, { slot: number; partId: string; components: HLGComponentInstance[] }>()
  for (const component of normalizeWeaponSlots(design.components)) {
    const part = HLG_PART_BY_ID[component.partId]
    if (!part?.type || component.weaponSlot == null) continue
    const existing = groups.get(component.weaponSlot)
    if (existing) {
      if (existing.partId === part.partId) existing.components.push(component)
      continue
    }
    groups.set(component.weaponSlot, { slot: component.weaponSlot, partId: part.partId, components: [component] })
  }
  return [...groups.values()].sort((a, b) => a.slot - b.slot).slice(0, MAX_WEAPON_SLOTS)
}
