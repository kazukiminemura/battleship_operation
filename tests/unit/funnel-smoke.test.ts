import { Group, Vector3 } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { funnelPartId, funnelShape } from '../../src/game/data/funnel-shape'
import { createInitialState } from '../../src/game/data/masterdata'
import type { ShipEntity } from '../../src/game/simulation/types'
import * as art from '../../src/game/rendering/chase-art'
import { ChaseCamera } from '../../src/game/rendering/chase-camera'
import { createShipVisual } from '../../src/game/rendering/combat-ship-visual'
import { funnelOutlets, FunnelSmokeRenderer } from '../../src/game/rendering/funnel-smoke'
import { setShipScreenPose, setShipWorldPose } from '../../src/game/rendering/ship-projection'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('retains the two raked cruiser outlets after tactical meshes are merged', () => {
  const ship = createInitialState('cruiser').entities.get('ship.player') as ShipEntity
  const detailed = createShipVisual(ship, 1)
  detailed.group.updateMatrixWorld(true)
  const mouths = funnelOutlets(detailed.model)
  expect(mouths).toHaveLength(2)
  expect(mouths[0]!.x).not.toBe(mouths[1]!.x)
  const compact = createShipVisual(ship, .15, undefined, true)
  for (const [i, mouth] of mouths.entries()) {
    for (const key of ['x', 'y', 'z', 'radius'] as const) {
      expect(compact.model.userData.funnelOutlets[i][key]).toBeCloseTo(mouth[key], 8)
    }
  }
})

it('tracks a rotated designer outlet at the lip and skips hidden stacks', () => {
  const model = new Group()
  const mount = new Group()
  mount.userData.partId = funnelPartId('jp', 'large', 5)
  mount.position.set(1, 2, .3)
  mount.rotation.y = Math.PI / 2
  const funnel = new Group()
  funnel.name = 'national-funnel'
  funnel.scale.set(2, 3, 1)
  mount.add(funnel)
  model.add(mount)
  model.updateMatrixWorld(true)
  const lip = funnelShape(mount.userData.partId)!.rings.at(-1)!
  const mid = (lip.outline[0]![0] + lip.outline[12]![0]) / 2
  const [outlet] = funnelOutlets(model)
  expect(outlet!.z).toBeCloseTo(.3 - 2 * mid)
  expect(outlet!.y).toBeCloseTo(2 + 3 * lip.y)
  mount.visible = false
  expect(funnelOutlets(model)).toHaveLength(0)
})

it.each([false, true])('anchors exhaust and respects engine load and reduced motion (chase %s)', chaseMode => {
  const ship = createInitialState('battleship').entities.get('ship.player') as ShipEntity
  const chase = chaseMode ? new ChaseCamera() : undefined
  const project = (x: number, y: number): [number, number] => [640 + x - ship.pos.x, 360 + y - ship.pos.y]
  const { group, model } = createShipVisual(ship, 1)
  if (chase) {
    chase.follow(ship, 0, 1280, 720, 1)
    setShipWorldPose(group, ship)
  } else setShipScreenPose(group, ship, project, 1, 1280, 720)
  group.updateMatrixWorld(true)
  const [mouth] = funnelOutlets(model)
  const p = new Vector3().copy(mouth!).applyMatrix4(model.matrixWorld)
  const origin = chase ? chase.project(p.x, -p.y, p.z) : [640 + p.x, 360 - p.y]
  vi.spyOn(art, 'smokeArt').mockReturnValue({
    image: { complete: true, naturalWidth: 768, naturalHeight: 192 } as HTMLImageElement,
    ready: Promise.resolve(),
  })
  vi.stubGlobal('OffscreenCanvas', class {
    height = 192
    getContext() { return { drawImage() {}, fillRect() {} } }
  })
  const smoke = new FunnelSmokeRenderer()
  const draw = (speed: number, tick: number, reduced = false, night = false) => {
    const frames: number[][] = []
    const pen = {
      canvas: { width: 1280, height: 720 }, globalAlpha: 1, save() {}, restore() {},
      drawImage(_sheet: unknown, ...args: number[]) {
        frames.push([args[4]! + args[6]! / 2, args[5]! + args[7]! / 2, pen.globalAlpha])
      },
    }
    const view = { ctx: pen as unknown as CanvasRenderingContext2D, iso: { scale: 1, tiltFactor: .6 }, project, chase, night }
    smoke.render(view, [{ ...ship, speed }], tick, { shipModel: () => model }, reduced)
    return frames
  }
  const idle = draw(0, 0)
  const full = draw(ship.maxSpeed, 0)
  expect(full.at(-1)!.slice(0, 2)).toEqual(origin)
  expect(full.at(-2)![2]).toBeGreaterThan(idle.at(-2)![2]!)
  expect(draw(ship.maxSpeed, 0, false, true).at(-2)![2]).toBeLessThan(full.at(-2)![2]!)
  expect(draw(ship.maxSpeed, 23)).not.toEqual(full)
  expect(draw(0, 23, true)).toEqual(draw(0, 97, true))
  ship.brokenSection = '機関'
  expect(draw(ship.maxSpeed, 0)).toHaveLength(0)
  ship.brokenSection = undefined
  ship.destroyed = true
  expect(draw(ship.maxSpeed, 0)).toHaveLength(0)
})
