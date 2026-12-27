import { nationalSizes } from './national-hulls'

// Design grid dimensions are kept stable for existing saved component coordinates.
const sizes: Record<string, { lengthM: number; beamM: number; maxWeight: number }> = {
  'hull.destroyer.basic': { lengthM: 118, beamM: 10.8, maxWeight: 3500 },
  'hull.dd.improved': { lengthM: 126, beamM: 11.4, maxWeight: 3850 },
  'hull.dd.elite': { lengthM: 134, beamM: 12, maxWeight: 4375 },
  'hull.cruiser.light': { lengthM: 157, beamM: 15, maxWeight: 7500 },
  'hull.cruiser.player': { lengthM: 174, beamM: 16.5, maxWeight: 10000 },
  'hull.cl.heavy': { lengthM: 203, beamM: 20.5, maxWeight: 11000 },
  'hull.ca.elite': { lengthM: 214, beamM: 21.8, maxWeight: 12500 },
  'hull.battleship.basic': { lengthM: 242, beamM: 32, maxWeight: 30000 },
  'hull.bb.fast': { lengthM: 247, beamM: 33, maxWeight: 33000 },
  'hull.bb.super': { lengthM: 263, beamM: 38.9, maxWeight: 37500 },
  'hull.bb.yukimura': { lengthM: 238, beamM: 34.5, maxWeight: 30000 },
}

Object.assign(sizes, nationalSizes(sizes))

export function designHullSize(templateId: string) {
  const size = sizes[templateId]
  if (!size) throw new Error('Unknown design hull: ' + templateId)
  return size
}
