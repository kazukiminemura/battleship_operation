import { Vector3, type Object3D } from 'three'
import type { ShipEntity } from '../simulation/types'
import { puff, type BillowBatch } from './billow-batch'
import type { Scar } from './hull-damage'

const station = new Vector3()

// Positions are sampled on the moving deck. Flames and buoyant smoke then
// rise vertically, even on a rolling or listing ship.
export function deckFires(batch: BillowBatch, model: Object3D, ship: ShipEntity,
  marks: readonly Scar[] | undefined, seconds: number, chase: boolean, pixels = 400) {
  if (ship.destroyed || ship.maxHp <= 0) return false
  const burning = !!ship.damageControl?.fire
  const damage = Math.max(burning ? .51 : 0, 1 - ship.hp / ship.maxHp)
  if (damage <= 0) return false
  if (batch.remaining < 64) return false
  model.updateWorldMatrix(true, false)
  const l = Number(model.userData.waterlineLength), w = Number(model.userData.waterlineBeam)
  const beam = w * model.scale.x
  const count = damage >= .61 ? 3 : damage >= .39 ? 2 : 1
  const fine = pixels >= 230 && batch.remaining > 320
  const smoke = fine ? 25 : 12
  const flames = fine ? 9 : 4
  const speed = Math.min(1, Math.abs(ship.speed) / Math.max(.01, ship.maxSpeed))
  const windX = .67 - speed * model.matrixWorld.elements[0]! / model.scale.x
  const windY = -.21 - speed * model.matrixWorld.elements[1]! / model.scale.x
  for (let i = 0; i < count; i++) {
    const hit = marks?.at(-1 - i)
    const along = hit?.along ?? (ship.brokenSection === '機関' ? -.33 : [-.14, .26, -.35][i]!)
    const across = hit?.across ?? (i % 2 ? -.23 : .18)
    station.set(along * l, (hit?.side ? .16 : .229) * w, across * w).applyMatrix4(model.matrixWorld)
    const { x, y, z } = station
    const seed = ((hit?.tick ?? ship.id.length) * .237 + i * .37) % 1
    const size = beam * (.105 + .33 * damage) * (i ? .78 : 1)
    // Curl small dark billows into a widening, translucent plume.
    for (let j = smoke - 1; j >= 0; j--) {
      const age = (seconds * .32 + seed + j / smoke) % 1
      const phi = j * 2.4 + seed + age * 5
      const drift = size * age * (1.45 + age * 2.6)
      const spread = size * (.32 + age * .84)
      const rise = size * (.35 + age * (4.2 + damage * 1.5))
      batch.add(puff.soot, x + windX * drift + Math.cos(phi) * spread,
        y + windY * drift + Math.sin(phi) * spread + (chase ? 0 : rise),
        z + rise, size * (.51 + age * 1.32) * (1 + .22 * Math.sin(j * 34)), seed + j * .371,
        (.24 + damage * .8) * (1 - age) ** 1.18)
    }
    if (!burning && damage < .36) continue
    batch.add(puff.glow, x, y, z + size * .18, size * 1.8, seed, .38 + .08 * Math.sin(seconds * 12 + seed), .61)
    // Overlap sheets at the fuel bed. The centre feeds the tallest plume;
    // the lower flames around its rim share the same sway.
    const sway = .12 * Math.sin(seconds * 5 + seed * 19) + .07 * Math.sin(seconds * 11 + seed)
    for (let j = 0; j < flames; j++) {
      const phi = j * 2.4 + seed * 6
      const reach = Math.sqrt(j / flames)
      const halfWidth = size * (1.03 - reach * .49)
      const height = size * (2.74 - reach * 1.66) * (1 + sway + .14 * Math.sin(seconds * 8 + phi))
      batch.add(puff.deckFlame, x + Math.cos(phi) * reach * size * .75,
        y + Math.sin(phi) * reach * size * .6, z, halfWidth, seed + j * .371,
        .92 - reach * .21, height / (2 * halfWidth))
    }
    if (!fine) continue
    for (let j = 0; j < 16; j++) {
      const age = (seconds * (.81 + .25 * Math.sin(j)) + seed + j * .618) % 1
      const rise = size * (.32 + age * (3.4 + Math.sin(j * 43)))
      const phi = j * 2.4 + age * 3.6
      const drift = size * age * 1.6
      batch.add(puff.ember, x + windX * drift + Math.cos(phi) * size * .81,
        y + windY * drift + Math.sin(phi) * size * .74 + (chase ? 0 : rise),
        z + rise, size * (.032 + .018 * Math.cos(j)), seed + j, (1 - age) ** .65, 1.9)
    }
  }
  return true
}
