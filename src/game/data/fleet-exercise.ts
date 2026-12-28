import { hullTouchesLand } from '../simulation/shore-contact'
import { shipContact } from '../simulation/ship-contact'
import type { MapObstacle, ShipEntity } from '../simulation/types'
import { specialistClasses } from './enemy-classes'

export const MAX_MAP_SHIPS = 300
export const MIN_MAP_SHIPS = 2 // Player and enemy flagship.

export function exercisePatrols(units: number) {
  const size = Number.isFinite(units) ? Math.max(MIN_MAP_SHIPS, Math.min(MAX_MAP_SHIPS, Math.trunc(units))) : MAX_MAP_SHIPS
  // Every fifth ship is a specialist. Place each cruiser just before the next specialist.
  return Array.from({ length: size - MIN_MAP_SHIPS }, (_, i) => {
    if (i % 5 === 0) return specialistClasses[Math.floor(i / 5) % specialistClasses.length]!.templateId
    return i % 5 === 4 ? 'hull.cruiser.basic' : 'hull.enemy.destroyer.basic'
  })
}

// Spread successive divisions over the maze, starting close to the flagship.
// Use a coprime stride so small fleets cover both sides of the channel too.
export function placeExerciseFleet(player: ShipEntity, boss: ShipEntity, patrols: ShipEntity[], islands: MapObstacle[]) {
  const placed = [player, boss]
  const columns = 23, rows = 20, spacing = 930
  let cursor = 0
  for (const ship of patrols) {
    for (;;) {
      if (cursor >= columns * rows) throw new Error('No free exercise station')
      const cell = (cursor++ * 73 + 12) % (columns * rows)
      const x = 550 + (cell % columns) * spacing
      let y = 13200 - Math.floor(cell / columns) * spacing
      if (y < 500) y += rows * spacing
      if (Math.hypot(player.pos.x - x, player.pos.y - y) < 2000) continue
      ship.pos = { x, y, z: 0 }
      ship.angle = Math.atan2(player.pos.y - y, player.pos.x - x)
      if (hullTouchesLand(ship, x, y, islands) || placed.some(other => shipContact(ship, other))) continue
      placed.push(ship)
      break
    }
  }
}
