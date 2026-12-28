import { Vector3, type Object3D } from 'three'
import type { ShipEntity } from '../simulation/types'
import { puff, type BillowBatch } from './billow-batch'
import type { Scar } from './hull-damage'

const station = new Vector3()

// Positions are sampled on the moving deck. Flames and buoyant smoke then
// rise vertically, even on a rolling or listing ship.
export function deckFires(batch: BillowBatch, model: Object3D, ship: ShipEntity,
  marks: readonly Scar[] | undefined, seconds: number, chase: boolean) {
  if (ship.destroyed || ship.maxHp <= 0) return false
  const burning = !!ship.damageControl?.fire
  const damage = Math.max(burning ? .51 : 0, 1 - ship.hp / ship.maxHp)
  if (damage <= 0) return false
  model.updateWorldMatrix(true, false)
  const l = Number(model.userData.waterlineLength), w = Number(model.userData.waterlineBeam)
  const beam = w * model.scale.x
  const count = damage >= .61 ? 3 : damage >= .39 ? 2 : 1
  for (let i = 0; i < count; i++) {
    const hit = marks?.at(-1 - i)
    const along = hit?.along ?? (ship.brokenSection === '機関' ? -.33 : [-.14, .26, -.35][i]!)
    const across = hit?.across ?? (i % 2 ? -.23 : .18)
    station.set(along * l, (hit?.side ? .16 : .229) * w, across * w).applyMatrix4(model.matrixWorld)
    const { x, y, z } = station
    const seed = ((hit?.tick ?? ship.id.length) * .237 + i * .37) % 1
    const size = beam * (.105 + .33 * damage) * (i ? .78 : 1)
    const speed = Math.min(1, Math.abs(ship.speed) / Math.max(.01, ship.maxSpeed))
    const dx = model.matrixWorld.elements[0]! / model.scale.x
    const dy = model.matrixWorld.elements[1]! / model.scale.x
    for (let j = 11; j >= 0; j--) {
      const age = (seconds * .32 + seed + j / 12) % 1
      const noise = Math.sin(age * 6 + j * 25 + seed)
      const drift = size * age * (1.45 + age * 2.6)
      const rise = size * (.45 + age * (4.2 + damage * 1.5))
      batch.add(puff.soot, x + drift * (.67 - dx * speed) + noise * age * size * .56,
        y - drift * (.21 + dy * speed) + (chase ? 0 : rise),
        z + rise, size * (.71 + age * 1.77), seed + j * .371,
        (.16 + damage * .68) * (1 - age) ** 1.35)
    }
    if (!burning && damage < .36) continue
    for (let j = 0; j < 7; j++) {
      const phi = j * 2.4 + seed
      const flicker = .9 + .19 * Math.sin(seconds * 9.5 + phi) + .12 * Math.sin(seconds * 17.1 + j)
      const reach = j ? .48 : 0
      const radius = size * (j ? .52 : .79) * flicker
      const rise = radius * (j ? .66 : .95)
      batch.add(puff.fire, x + Math.cos(phi) * reach * size,
        y + Math.sin(phi) * reach * size + (chase ? 0 : rise),
        z + rise, radius, seed + j * .29, .94, j ? 1.38 : 1.61)
    }
  }
  return true
}
