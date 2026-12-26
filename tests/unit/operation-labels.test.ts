import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { drawOperationBounds } from '../../src/game/rendering/operation-bounds'

it('keeps all target frames but shares overlapping captions and avoids the touch radar', () => {
  const state = createInitialState('destroyer', 1)
  const positions = [[100, 320], [110, 330], [200, 330], [320, 110], [12, 510]] as const
  const ships = [...state.entities.values()].filter(e => e.kind === 'ship' && e.team === 'enemy')
  for (const [index, ship] of ships.entries()) {
    if (ship.kind !== 'ship') continue
    const [x, y] = positions[index]!
    ship.pos = { x, y, z: 0 }
    state.detectedByPlayer.add(ship.id)
  }
  const labels: [string, number][] = []
  let corners = 0
  const ctx = {
    canvas: { width: 390, height: 844 },
    save() {}, restore() {}, setLineDash() {}, beginPath() {}, stroke() {}, lineTo() {}, fillRect() {},
    moveTo() { corners++ },
    measureText: () => ({ width: 48 }),
    fillText(text: string, x: number) { labels.push([text, x]) },
  } as unknown as CanvasRenderingContext2D
  drawOperationBounds(ctx, state, (x, y) => [x, y], 'battle')
  expect(corners).toBe(positions.length * 4)
  expect(labels).toEqual([['高速ボート・撃沈目標', 100], ['高速ボート・撃沈目標', 200]])
})
