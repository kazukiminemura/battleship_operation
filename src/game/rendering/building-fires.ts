import { airfield, airfieldPoint, airfieldSites } from '../data/airfield'
import { buildingSite, facilities } from '../data/facilities'
import { batterySpec } from '../data/coastal-battery'
import { fuelTank, isPortSite } from '../data/port'
import { isSeabedBase } from '../simulation/depth-charge'
import type { BuildingEntity } from '../simulation/types'
import { type BillowBatch, puff } from './billow-batch'
import type { ChaseCamera } from './chase-camera'
import { destructionScars } from './runway-damage'

function fire(batch: BillowBatch, x: number, y: number, z: number, size: number,
  damage: number, time: number, oil = false) {
  const seed = Math.abs(Math.sin(.71 * x + 1.77 * y))
  const r = size * (.46 + .54 * damage)
  const n = oil ? 17 : 11
  for (let i = 0; i < n; i++) {
    const age = (time * .17 + i / n + seed) % 1
    const drift = age * r * (1 + age * 3.4)
    const roll = .38 * Math.cos(age * 6 + seed + i * 2.4) * r
    batch.add(puff.soot, x + drift + roll, -y - drift * .29 + .46 * roll,
      z + r * age * (oil ? 6.4 : 4.65), r * (.68 + age * 1.58), seed + .18 * i,
      (oil ? .94 : .63) * (1 - age) * (.44 + .56 * damage))
  }
  if (damage < .43) return
  for (let i = 0; i < 5; i++) {
    const a = seed + i * 2.4
    const radius = r * (.41 + .12 * Math.sin(a + 8.5 * time)) * (oil ? 1.41 : 1)
    batch.add(puff.fire, x + .38 * r * Math.cos(a), -y + .35 * r * Math.sin(a),
      z + radius * .98, radius, a, .83, 1.65)
  }
}

// Damage anchors are on the roofs until collapse, then on the rubble.
// Runway hits are in base-local coordinates, including north-south strips.
export function buildingFires(batch: BillowBatch, buildings: readonly BuildingEntity[],
  time: number, chase: ChaseCamera | undefined, drawn: Set<string>) {
  drawn.clear()
  if (!chase) return
  for (const site of buildings) {
    if (drawn.size >= 14 || batch.remaining < 180) break
    if ((!site.destroyed && site.hp >= site.maxHp) || isSeabedBase(site.templateId)) continue
    const { x, y } = site.pos
    if (chase.forwardDistance(x, y) < 0 || chase.scaleAt(x, y) < .11) continue
    const damage = site.destroyed ? 1 : 1 - site.hp / Math.max(1, site.maxHp)
    const kind = buildingSite(site.templateId)
    const oil = site.templateId === fuelTank
    if (isPortSite(site)) {
      fire(batch, x, y, site.destroyed ? 18 : oil ? 81 : 60, oil ? 49 : 39, damage, time, oil)
    } else if (kind === 'airfield') {
      if (site.destroyed) {
        for (const [i, hangar] of airfieldSites.entries()) {
          if (i % 2 || hangar.kind === 'tower') continue
          fire(batch, ...airfieldPoint(site, hangar.x, hangar.y), 30, 43, damage, time)
        }
        for (const [i, mark] of destructionScars.entries()) {
          if (i % 3) continue
          fire(batch, ...airfieldPoint(site, mark.along * airfield.runway, mark.across * airfield.width),
            23, 28, damage, time)
        }
      } else if (site.runwayHits?.length) {
        for (const hit of site.runwayHits.slice(-3)) {
          fire(batch, ...airfieldPoint(site, hit.along, hit.across), 23, 26, damage, time)
        }
      } else {
        const hangar = airfieldSites[2]!
        fire(batch, ...airfieldPoint(site, hangar.x, hangar.y), 20 + facilities.hangar.roof, 30, damage, time)
      }
    } else {
      const scale = batterySpec(site.templateId)?.scale ?? 1
      fire(batch, x, y, site.destroyed ? 30 : 20 + facilities[kind].roof * scale,
        Math.min(64, facilities[kind].length * scale * .43), damage, time)
    }
    drawn.add(site.id)
  }
}
