import { coastalWaypoint } from './coastal-route'
import { WORLD_SIZE } from './movement'
import { courseBlocked, firstShoreImpact, hullTouchesLand } from './shore-contact'
import type { CombatState, ShipEntity, Vec3 } from './types'

export const EXTRACTION_RADIUS = 400
const LEG = 2400

function edgeDistance({ x, y }: Vec3) {
  return Math.min(x, y, WORLD_SIZE - x, WORLD_SIZE - y)
}

// Select the station once on completing the objective. Never reveal unseen
// ships through a change in the suggested course.
export function extractionTarget(state: CombatState, player: ShipEntity): Vec3 {
  const islands = state.mapObstacles
  const contacts: Vec3[] = []
  for (const entity of state.entities.values()) {
    if (entity.kind === 'ship' && entity.team === 'enemy' && !entity.destroyed &&
        state.detectedByPlayer.has(entity.id)) contacts.push(entity.pos)
  }
  const { x, y } = player.pos
  const alternatives: Vec3[] = []
  let needsPivot: Vec3 | undefined
  // Prefer a full leg. In a narrow bay use a shorter straight leg before
  // considering a station which needs the coastal routing algorithm.
  for (const distance of [LEG, 1800, 1200, 800]) {
    let best: Vec3 | undefined
    let bestCost = Infinity
    for (let i = -15; i <= 16; i++) {
      const angle = player.angle + i * Math.PI / 16
      const dx = Math.cos(angle), dy = Math.sin(angle)
      const pos = { x: x + distance * dx, y: y + distance * dy, z: 0 }
      if (edgeDistance(pos) < EXTRACTION_RADIUS || hullTouchesLand(player, pos.x, pos.y, islands)) continue
      if (courseBlocked(player, angle, distance, islands)) {
        alternatives.push(pos)
        continue
      }
      // A straight corridor may still be impossible to enter if swinging
      // the stern through the intervening headings would hit a pier.
      let clearTurn = true
      for (let j = 1; j < Math.abs(i) * 2; j++) {
        if (courseBlocked(player, player.angle + Math.sign(i) * j * Math.PI / 32, 0, islands)) {
          clearTurn = false
          break
        }
      }
      if (!clearTurn) {
        needsPivot ??= pos
        continue
      }
      let cost = edgeDistance(pos) - 900 * Math.cos(angle - player.angle)
      for (const contact of contacts) {
        const along = Math.min(distance, Math.max(0, (contact.x - x) * dx + (contact.y - y) * dy))
        const gap = Math.hypot(contact.x - x - dx * along, contact.y - y - dy * along)
        cost += Math.max(0, 1600 - gap) * 2
      }
      if (cost < bestCost) {
        best = pos
        bestCost = cost
      }
    }
    if (best) return best
  }
  if (needsPivot) return needsPivot
  // A grounded bow may initially need to back away from a pier. If even
  // the centre line is obstructed, require a charted way around the coast.
  for (const target of alternatives) {
    if (!firstShoreImpact(player.pos, target, islands)) return target
    if (coastalWaypoint(player.pos, target, islands) !== target) return target
  }
  // Very small inlets can lie wholly between radial samples. Search the
  // wider chart for open water rather than completing at the current pose.
  for (let distance = LEG + EXTRACTION_RADIUS; distance < WORLD_SIZE; distance += EXTRACTION_RADIUS) {
    for (let i = 0; i < 32; i++) {
      const angle = player.angle + i * Math.PI / 16
      const target = { x: x + distance * Math.cos(angle), y: y + distance * Math.sin(angle), z: 0 }
      if (edgeDistance(target) >= EXTRACTION_RADIUS && !hullTouchesLand(player, target.x, target.y, islands)) return target
    }
  }
  throw new Error('No offshore extraction station on this chart')
}
