import type { HLGComponentCategory } from './hlg-system'

// Physical classification for propulsion and placement rules.
export function isMachinery(category: HLGComponentCategory) {
  return category === 'boiler' || category === 'turbine' || category === 'funnel'
}

export function isSharedDeckPart(category: HLGComponentCategory | 'all') {
  return category === 'bridge' || category === 'funnel'
}

export function inDesignArea(category: HLGComponentCategory, machinery: boolean) {
  return isSharedDeckPart(category) || isMachinery(category) === machinery
}
