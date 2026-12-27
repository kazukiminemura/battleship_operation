// Public designer API. Implementations import their dependencies directly, never via this entry point.
export type {
  HLGComponentCategory, HLGZone, HLGRotation, HLGCell, HLGFootprint, ArmorDefenseKey,
  HLGPartDefinition, HLGComponentInstance, HLGDesign, HLGGridSpec, HLGStats, ArmorDefenseOption,
} from './hlg-types'
export { HLG_PARTS, HLG_PART_BY_ID } from './hlg-parts'
export {
  hlgGridSpec, depthMount, placementRotation, rotateFootprint, hlgCellIsInsideHull, hlgCellZones,
  componentRect, turretRing, hlgHullHalfWidth,
} from './hlg-grid'
export { mainGunCount, isTorpedoRack, mountCount, mountedWeight, slotBarrels, makeComponent } from './hlg-slots'
export { ARMOR_DEFENSE_OPTIONS, calculateVitalPartRatio } from './hlg-armor'
export {
  MAX_AUX_SLOTS, auxiliarySlots, equipAuxiliary, equipmentCategory, modelRestriction,
  validateHLGDesign, canPlaceHLGPart, placementIssue, findNearestValidCell,
} from './hlg-placement'
export {
  defaultHLGDesign, cloneHLGDesign, normalizeHLGDesign, migrateLegacyDesignerState, blankDesign,
} from './hlg-layout'
export { calculateHLGStats } from './hlg-stats'
export { hlgDesignToLoadout, previewWeaponsFromHLG, designLayoutFromHLG, towerMountFromHLG } from './hlg-loadout'
