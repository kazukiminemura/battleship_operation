import type { HLGComponentCategory } from './hlg-system'

// The funnel is on deck, but it is selected alongside the machinery it serves.
export function isMachinery(category: HLGComponentCategory) {
  return category === 'boiler' || category === 'turbine' || category === 'funnel'
}
