import type { ShipEntity } from './types'

/**
 * Keep potential contacts in ship-ID order even when several hulls touch at
 * once. A pair outside both swept bounds cannot collide on any substep.
 */
export function hullPairs(ships: ShipEntity[], hulls: { diagonal: number }[], travel: number) {
  if (ships.length < 48) return
  const stride = Math.ceil(ships.length / 32)
  const bits = new Uint32Array(stride * ships.length)
  const first = new Uint32Array(ships.length).fill(ships.length)
  const start = ships.map(ship => ship.pos)
  // A little slack keeps ordinary separation pushes inside the sweep.
  const margin = travel + 8
  const sorted = ships.map((_, i) => i).sort((a, b) => start[a]!.x - start[b]!.x)
  const maxReach = hulls.reduce((largest, h) => Math.max(largest, h.diagonal), 0) + 2 * margin
  function include(row: number, column: number) {
    first[row] = Math.min(first[row]!, column)
    bits[row * stride + (column >>> 5)]! |= 1 << column
  }
  for (let a = 0; a < sorted.length; a++) {
    const i = sorted[a]!, p = start[i]!
    for (let b = a + 1; b < sorted.length; b++) {
      const j = sorted[b]!, q = start[j]!
      const dx = q.x - p.x
      if (dx > maxReach) break
      const reach = (hulls[i]!.diagonal + hulls[j]!.diagonal) / 2 + 2 * margin
      if (dx > reach || Math.abs(q.y - p.y) > reach) continue
      include(Math.min(i, j), Math.max(i, j))
    }
  }

  // A grounding or collision can push a hull arbitrarily far. Restore all
  // its pairs immediately, including later checks in the current pass.
  const unrestricted = new Uint8Array(ships.length)
  function check(i: number) {
    if (unrestricted[i]) return
    const p = start[i]!, q = ships[i]!.pos
    if (Math.abs(q.x - p.x) <= margin && Math.abs(q.y - p.y) <= margin) return
    unrestricted[i] = 1
    bits.fill(0xffffffff, i * stride, (i + 1) * stride)
    first[i] = i + 1
    for (let j = 0; j < i; j++) include(j, i)
  }
  return { bits, stride, first, check }
}
