import { Vector3 } from 'three'
import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { FLAGSHIP_ID } from '../../src/game/simulation/mission'
import { shipContactDimensions } from '../../src/game/simulation/ship-contact'
import type { AircraftEntity, ShipEntity } from '../../src/game/simulation/types'
import { aircraftPose, renderAircraft } from '../../src/game/rendering/aircraft-renderer'
import { AircraftEffectsRenderer } from '../../src/game/rendering/aircraft-effects'
import { visibleScene } from '../../src/game/rendering/visible-scene'
import { WORLD_SIZE } from '../../src/game/data/sea-scale'
import { clippedSeaBoundary } from '../../src/game/rendering/battle-environment'
import { battleViewport } from '../../src/game/rendering/battle-viewport'
import { ChaseCamera } from '../../src/game/rendering/chase-camera'
import { createShipVisual } from '../../src/game/rendering/combat-ship-visual'
import { setShipWorldPose } from '../../src/game/rendering/ship-projection'
import { projectShipWaterline } from '../../src/game/rendering/ship-waterline'

it('clips the long dashed perimeter without changing the visible side of a sea border', () => {
  const ship = createInitialState('battleship', 1).entities.get('ship.player') as ShipEntity
  const corners = [{ x: 0, y: 0 }, { x: WORLD_SIZE, y: 0 }, { x: WORLD_SIZE, y: WORLD_SIZE }, { x: 0, y: WORLD_SIZE }]
  const width = 1920, height = 1080
  let inside = 0, outside = 0
  for (const d of [800, WORLD_SIZE / 2, WORLD_SIZE - 800]) {
    for (let step = 0; step < 12; step++) {
      const camera = new ChaseCamera()
      camera.follow({ ...ship, pos: { x: d, y: d, z: 0 }, angle: step * Math.PI / 6 }, 0, width, height, 1.35)
      const top = camera.seaRowAtDepth(6000)
      const border = clippedSeaBoundary(camera.seaPolygon(corners), width, height, top)
      for (const [x, y] of border) {
        expect(x).toBeGreaterThan(-40)
        expect(x).toBeLessThan(width + 40)
        expect(y).toBeGreaterThan(top - 40)
        expect(y).toBeLessThan(height + 40)
      }
      // Test the shaded side of the rendered polygon against a ray through
      // each screen point, independent of the camera's polygon projection.
      for (const x of [1, 535, 960, 1290, width - 1]) for (const y of [top + 1, (top + height) / 2, height - 1]) {
        const [wx, wy] = camera.unproject(x, y)
        const playable = wx >= 0 && wx <= WORLD_SIZE && wy >= 0 && wy <= WORLD_SIZE
        if (playable) inside++
        else outside++
        let crossings = 0
        border.forEach(([ax, ay], i) => {
          const [bx, by] = border[(i + 1) % border.length]!
          if ((ay > y) !== (by > y) && x < ax + (y - ay) * (bx - ax) / (by - ay)) crossings++
        })
        expect(crossings % 2 === 1).toBe(playable)
      }
    }
  }
  expect(inside).toBeGreaterThan(0)
  expect(outside).toBeGreaterThan(0)
})

it.each([10, 20, 23])('keeps stage %i weather independent of the boss storm, including after sinking', stage => {
  const state = createInitialState('destroyer', stage)
  const weather = state.weather
  const boss = state.entities.get(FLAGSHIP_ID)
  if (boss?.kind !== 'ship') throw new Error('Missing boss')
  const ctx = { canvas: { width: 1280, height: 720 } } as CanvasRenderingContext2D
  const scene = () => visibleScene({ ctx, project: () => [640, 360], iso: { scale: 1, tiltFactor: .5 } }, [], state)
  expect(scene().ships).not.toContain(boss)
  expect(scene().roughSea).toBe(true)
  boss.destroyed = true
  expect(scene().roughSea).toBe(weather === 'rain')
  expect(state.weather).toBe(weather)
})

it.each(['destroyer', 'cruiser', 'battleship'] as const)('frames the %s from astern and projects its waterline through the actual camera', kind => {
  const ship = createInitialState(kind).entities.get('ship.player') as ShipEntity
  const before = JSON.stringify(ship)
  const visual = createShipVisual(ship, 1)
  const { length } = shipContactDimensions(ship)
  const view = new ChaseCamera()
  for (const [w, h] of [[1680, 990], [844, 390], [390, 844], [320, 568]] as const) {
    for (const zoom of [.5, 1, 2]) {
      for (const angle of [0, 1.1, Math.PI, 4.7]) {
        const pose = { ...ship, angle }
        view.follow(pose, 0, w, h, zoom, true)
        setShipWorldPose(visual.group, pose)
        const bow = projectShipWaterline(visual.model, view.camera, w, h, .5)
        const stern = projectShipWaterline(visual.model, view.camera, w, h, -.5)
        expect(stern[0]).toBeCloseTo(w / 2, 5)
        expect(stern[1]).toBeLessThan(h - battleViewport(w, h).bottom)
        expect(bow[1]).toBeLessThan(stern[1])
        expect(bow[1]).toBeGreaterThan(view.horizon)
        const [x, y] = view.unproject(...bow)
        expect(x).toBeCloseTo(ship.pos.x + length * .5 * Math.cos(angle), 5)
        expect(y).toBeCloseTo(ship.pos.y + length * .5 * Math.sin(angle), 5)
        if (w < 620) expect(view.horizon).toBeGreaterThan(250)
      }
    }
  }
  expect(JSON.stringify(ship)).toBe(before)
})

it('follows a turn across north without flipping, drifting while paused or lagging with reduced motion', () => {
  const ship = createInitialState('cruiser').entities.get('ship.player') as ShipEntity
  const view = new ChaseCamera()
  view.follow({ ...ship, angle: Math.PI - .05 }, 13, 1280, 720, 1)
  const pose = { ...ship, angle: -Math.PI + .08 }
  view.follow(pose, 14, 1280, 720, 1)
  const eye = view.camera.position.clone()
  expect(eye.x).toBeGreaterThan(ship.pos.x)
  expect(eye.y).toBeGreaterThan(-ship.pos.y)
  view.follow(pose, 14, 1280, 720, 1)
  expect(view.camera.position.distanceTo(eye)).toBeLessThan(1e-7)
  view.follow(pose, 15, 1280, 720, 1, true)
  expect(view.camera.position.y).toBeLessThan(-ship.pos.y)
})

it('ignores sky clicks and aligns water, elevated rounds and the map with the same perspective', () => {
  const ship = createInitialState('destroyer').entities.get('ship.player') as ShipEntity
  const view = new ChaseCamera()
  view.follow(ship, 30, 1280, 720, 1)
  expect(view.canAimAt(640, view.horizon - 1)).toBe(false)
  expect(view.unproject(0, 134).every(Number.isFinite)).toBe(true)
  for (const [x, y] of [[210, 355], [640, 553], [1050, 480]] as const) {
    expect(view.canAimAt(x, y)).toBe(true)
    const [wx, wy] = view.unproject(x, y)
    const [sx, sy] = view.project(wx, wy)
    expect(sx).toBeCloseTo(x, 6)
    expect(sy).toBeCloseTo(y, 6)
    const ndc = new Vector3(wx, -wy, 33).project(view.camera)
    const [hx, hy] = view.project(wx, wy, 33)
    expect(hx).toBeCloseTo(640 * (1 + ndc.x), 5)
    expect(hy).toBeCloseTo(360 * (1 - ndc.y), 5)
  }
  const arc = view.ring(ship.pos, 42000)
  expect(arc.length).toBeGreaterThan(20)
  for (const [x, y] of arc) {
    expect(Number.isFinite(x)).toBe(true)
    expect(y).toBeGreaterThan(view.horizon)
  }
})

it('keeps ships, aircraft and smoke behind the eye out of the forward view', () => {
  const state = createInitialState('destroyer')
  const ship = state.entities.get('ship.player') as ShipEntity
  const chase = new ChaseCamera()
  chase.follow({ ...ship, angle: 0 }, 0, 1280, 720, 1)
  const eye = chase.camera.position
  const pos = { x: eye.x - 400, y: -eye.y, z: 0 }
  state.entities.set('ship.rear', { ...ship, id: 'ship.rear', pos })
  const ctx = { canvas: { width: 1280, height: 720 }, save() {}, restore() {} } as CanvasRenderingContext2D
  const project = chase.project.bind(chase)
  const { ships } = visibleScene({ ctx, project, chase, iso: { scale: 1, tiltFactor: .5 } }, [], state)
  expect(ships.map(s => s.id)).not.toContain('ship.rear')
  const plane = { pos: { ...pos, z: 150 }, angle: 0, hp: 5, maxHp: 30, phase: 'crashing' } as AircraftEntity
  // The mock has no drawing functions. Rear contacts must not paint anything.
  renderAircraft(ctx, plane, 1, project, 2, .5, chase)
  new AircraftEffectsRenderer().render(ctx, [plane], 1, project, 2, chase)
  const front = { ...plane, pos: { x: eye.x + 1500, y: pos.y, z: 150 } }
  const pose = aircraftPose(front, 1, project, 3, .5, chase)
  expect([pose.x, pose.y]).toEqual(chase.project(front.pos.x, front.pos.y, front.pos.z))
})
