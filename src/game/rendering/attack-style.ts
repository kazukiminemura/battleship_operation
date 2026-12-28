import { specialVisual } from './special-visuals'
import { traceFor } from '../data/extended-weapons'

// Visual families only. These legacy weapons still follow their simulated flight paths.
export function visualTrace(id?: string): 'beam' | 'rail' | undefined {
  switch (id) {
    case 'weapon.gun.rail.ultimate':
    case 'weapon.gun.particle':
      return 'rail'
    case 'weapon.aa.pulse-laser':
    case 'weapon.aa.pulse-laser.ii':
    case 'weapon.secondary.neutrino':
      return 'beam'
    default:
      return traceFor(id)
  }
}

const special = ['water', 'foam', 'flame', 'arrow', 'signal', 'balloon', 'chaff', 'decoy'] as const
const specialIds = new Map<string, typeof special[number]>()
for (const kind of special) {
  const type = kind === 'balloon' ? 'missile' : kind === 'chaff' || kind === 'decoy' ? 'aa' : 'secondary'
  const base = 'weapon.' + type + '.' + kind
  for (const suffix of ['', '.ii', '.heavy']) specialIds.set(base + suffix, kind)
}

export function specialShot(id = '') {
  return specialIds.get(id)
}

export function impactFamily(id?: string) {
  if (id === 'weapon.gun.research.flash') return 'rail'
  if (id === 'weapon.secondary.research.laser') return 'laser'
  return specialVisual(id)?.impact
}
