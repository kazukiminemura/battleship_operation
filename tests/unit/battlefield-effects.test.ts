import { EnergyImpacts } from '../../src/game/rendering/energy-impacts'
import { renderWaterSplashes } from '../../src/game/rendering/weapon-effects'
import { renderShipStatusOverlays } from '../../src/game/rendering/ship-overlays'
import type { BattleLayer } from '../../src/game/rendering/battle-layer'
import { drawWaterImpact } from '../../src/game/rendering/water-impact'
import { describe, expect, it, vi } from 'vitest'
import { createDebugState, createInitialState } from '../../src/game/data/masterdata'
import { CanvasRenderer } from '../../src/game/rendering/canvas'
import { renderShipExplosions } from '../../src/game/rendering/effects-renderer'
import { drawBlast } from '../../src/game/rendering/blast-art'
import { bossFlash, bossWreckTicks } from '../../src/game/rendering/boss-sinking'
import { drawGroundDebris } from '../../src/game/rendering/ground-art'
import type { CombatEvent } from '../../src/game/simulation/types'

vi.mock('../../src/game/rendering/blast-art', () => ({ drawBlast: vi.fn(() => true) }))
vi.mock('../../src/game/rendering/ground-art', () => ({ drawGroundDebris: vi.fn() }))

vi.mock('../../src/game/rendering/water-impact', () => ({ drawWaterImpact: vi.fn(), drawSurfaceFoam: vi.fn() }))

const state = createDebugState()
const hit: CombatEvent = { tick: 20, type: 'weapon.hit', targetId: 'building.debug.airfield',
  weaponId: 'weapon.gun.460mm', position: { x: 300, y: 260, z: 0 } }

function render(events: CombatEvent[], tick: number, project = (x: number, y: number): [number, number] => [x, y],
  entities = state.entities, obstacles = [] as typeof state.mapObstacles) {
  const ctx = new Proxy({ canvas: { width: 800, height: 600 }, createRadialGradient: () => ({ addColorStop() {} }) },
    { get: (obj, key) => Reflect.get(obj, key) ?? (() => {}) })
  vi.mocked(drawBlast).mockClear()
  vi.mocked(drawGroundDebris).mockClear()
  renderShipExplosions(ctx as unknown as CanvasRenderingContext2D, { scale: .25 }, project, events, tick, entities, obstacles)
  return vi.mocked(drawBlast).mock.calls
}

describe('battlefield effects', () => {
  it('propagates boss detonations along the hull, then extinguishes the magazine and smoke', () => {
    const exercise = 'ship.debug.enemy.boss.dreadnought'
    const flagship = 'ship.enemy.boss.dreadnought'
    function explosion(stage: number, age: number) {
      const entities = stage ? createInitialState('battleship', stage).entities : state.entities
      const targetId = stage ? flagship : exercise
      const boss = entities.get(targetId)
      if (boss?.kind !== 'ship') throw new Error('Missing boss')
      const events: CombatEvent[] = [{ type: 'entity.destroyed', targetId, tick: 1, position: boss.pos }]
      return render(events, 1 + age, (x, y) => [400 + (x - boss.pos.x) * .25, 300 + (y - boss.pos.y) * .25], entities)
        .map(([, x, y, diameter]) => ({ x, y, diameter }))
    }
    expect(explosion(0, 0)).toHaveLength(1)
    const peak = explosion(60, 25)
    expect(peak).toEqual(explosion(60, 25))
    expect(new Set(peak.map(point => point.y)).size).toBeGreaterThan(4)
    const size = (stage: number) => Math.max(...explosion(stage, 25).map(point => point.diameter))
    expect(size(60)).toBeGreaterThan(size(10))
    expect(bossFlash(20)).toBeGreaterThan(bossFlash(0))
    expect(bossFlash(64)).toBe(0)
    expect(explosion(60, 80).length).toBeGreaterThan(0)
    expect(explosion(60, bossWreckTicks)).toHaveLength(0)
  })

  it('adds a fireball and debris only to surface misses on land', () => {
    const miss: CombatEvent = { ...hit, type: 'weapon.missed', targetId: undefined, blastRadius: 100 }
    const land = [{ id: 'island', x: 300, y: 260, rx: 50, ry: 50 }]
    const draw = (event: CombatEvent, tick: number) => render([event], tick, undefined, state.entities, land)
    expect(draw(miss, 27)).toHaveLength(1)
    expect(drawGroundDebris).toHaveBeenCalledTimes(1)
    expect(draw(miss, 60)).toHaveLength(0)
    expect(draw({ ...miss, position: { x: 300, y: 260, z: 30 } }, 27)).toHaveLength(0)
    expect(render([miss], 27)).toHaveLength(0)
    expect(drawGroundDebris).not.toHaveBeenCalled()
  })

  it('keeps facility debris off ship hits and delays laser dust until the pulse arrives', () => {
    const beam = { ...hit, launchPosition: { x: 0, y: 0, z: 0 }, weaponId: 'weapon.gun.laser' }
    expect(render([beam], 21)).toHaveLength(0)
    // Laser heat replaces the generic explosion. Dust still waits for arrival.
    expect(render([beam], 24)).toHaveLength(0)
    const ctx = new Proxy({ canvas: { width: 800, height: 600 }, createRadialGradient: () => ({ addColorStop() {} }) },
      { get: (obj, key) => Reflect.get(obj, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D
    const view: BattleLayer = { ctx, iso: { scale: .25, tiltFactor: .5 }, project: (x, y) => [x, y] }
    const impacts = new EnergyImpacts()
    impacts.prepare(view, [beam], 21, false)
    expect(impacts.count).toBe(0)
    impacts.prepare(view, [beam], 24, false)
    impacts.draw(ctx)
    expect(drawGroundDebris).toHaveBeenCalledTimes(1)
    render([{ ...hit, targetId: 'ship.player' }], 24)
    expect(drawGroundDebris).not.toHaveBeenCalled()
  })

  it('keeps impacts from intermediate simulation ticks and drops them on restart', () => {
    vi.stubGlobal('window', {
      innerWidth: 800, innerHeight: 600, addEventListener: vi.fn(), matchMedia: () => ({ matches: false }),
    })
    let renderer: CanvasRenderer
    try {
      renderer = new CanvasRenderer({ getContext: () => ({}) } as unknown as HTMLCanvasElement)
    } finally {
      vi.unstubAllGlobals()
    }
    renderer.recordEffects({ ...state, tick: 20, eventLog: [hit] })
    renderer.recordEffects({ ...state, tick: 20, eventLog: [hit] })
    renderer.recordEffects({ ...state, tick: 21, eventLog: [] })
    expect(renderer['effectLog']).toEqual([hit])
    renderer.recordEffects(state)
    expect(renderer['effectLog']).toEqual([])
  })

  it('only draws active sea misses and preserves the splash phase on pause', () => {
    const view: BattleLayer = {
      ctx: { canvas: { width: 800, height: 600 } } as CanvasRenderingContext2D,
      iso: { scale: .4, tiltFactor: 1 }, project: (x, y) => [x, y],
    }
    const miss: CombatEvent = { ...hit, type: 'weapon.missed' }
    const events = [hit, miss, { ...miss, tick: 31 }, { ...miss, position: { x: 300, y: 260, z: 20 } }]
    for (let frame = 0; frame < 2; frame++) renderWaterSplashes(view, events, 30, [])
    renderWaterSplashes(view, [miss], 60, [])
    renderWaterSplashes(view, [miss], 30, [{ id: 'island', x: 300, y: 260, rx: 50, ry: 50 }])
    const calls = vi.mocked(drawWaterImpact).mock.calls
    expect(calls).toHaveLength(2)
    expect(calls[0]).toEqual(calls[1])
    expect(calls[0]?.[4]).toBe(.25)
  })

  it('projects one travelling wave trough per hull and a taller rail splash only on water', () => {
    const view: BattleLayer = {
      ctx: { canvas: { width: 800, height: 600 } } as CanvasRenderingContext2D,
      iso: { scale: .4, tiltFactor: .6 }, project: (x, y) => [x, y],
    }
    const wave = { ...hit, weaponId: 'weapon.gun.wave', position: { x: 300, y: 260, z: 8 } }
    const rail: CombatEvent = { ...hit, type: 'weapon.missed', weaponId: 'weapon.gun.railgun' }
    const draw = vi.mocked(drawWaterImpact)
    draw.mockClear()
    renderWaterSplashes(view, [wave, { ...wave, tick: 26 }, rail], 30, [])
    expect(draw.mock.calls.map(c => c[6])).toEqual(['wave', 'rail'])
    expect(draw.mock.calls[0]?.[4]).toBe(.25)
    expect(draw.mock.calls[0]?.[8]).toBe(.6)
    expect(draw.mock.calls[1]?.[3]).toBeGreaterThan(85 * view.iso.scale)
    draw.mockClear()
    renderWaterSplashes(view, [wave, rail], 30, [{ id: 'island', x: 300, y: 260, rx: 50, ry: 50 }])
    expect(draw).not.toHaveBeenCalled()
  })

  it('plays a distinct hit, then expires it without altering the facility', () => {
    expect(render([hit], 27)[0]?.[4]).toBeCloseTo(7 / 42)
    expect(render([hit], 62)).toHaveLength(0)
    expect(state.entities.get(hit.targetId!)).toMatchObject({ destroyed: false })
  })

  it('spreads explosions from one end of the runway to the other and then stops', () => {
    const targetId = 'building.debug.airfield'
    const base = state.entities.get(targetId)
    if (base?.kind !== 'building') throw new Error('Missing debug airfield')
    const events: CombatEvent[] = [{ ...hit, targetId, type: 'entity.destroyed', position: base.pos }]
    const draw = (tick: number) => render(events, tick,
      (x, y) => [400 + (x - base.pos.x) / 10, 300 + (y - base.pos.y) / 10]).length
    expect(draw(24)).toBe(1)
    expect(draw(75)).toBe(7)
    expect(draw(135)).toBe(0)
  })

  it.each(['building.debug.command.north', 'ship.player'])('staggers detonations on %s', targetId => {
    const events: CombatEvent[] = [{ ...hit, targetId }, { ...hit, targetId, type: 'entity.destroyed' }]
    expect(render(events, 24)).toHaveLength(1)
    expect(render(events, 40)).toHaveLength(3)
    expect(render(events, 125)).toHaveLength(0)
  })
})

it('scales the fireball and its lifetime from the simulation blast radius', () => {
  const small = { ...hit, blastRadius: 45 }
  const large = { ...hit, blastRadius: 135 }
  const diameter = render([small], 25)[0]![3]
  expect(render([large], 25)[0]![3]).toBeCloseTo(diameter * 3)
  expect(render([small], 55)).toHaveLength(0)
  expect(render([large], 55)).toHaveLength(1)
})

it('shows a large tank fireball and two delayed bursts for one fuel explosion', () => {
  const pulse: CombatEvent = { ...hit, type: 'tank.exploded', targetId: undefined, blastRadius: 600 }
  const calls = render([pulse], 30)
  expect(calls).toHaveLength(3)
  expect(calls[0]?.[3]).toBeCloseTo(240)
  expect(render([pulse], 96)).toHaveLength(0)
})

it('makes a starter shell hit smaller and shorter than a destroyed warehouse', () => {
  const { entities } = createInitialState()
  const warehouse = [...entities.values()].find(e =>
    e.kind === 'building' && e.templateId === 'building.port.warehouse')
  if (!warehouse) throw new Error('Missing warehouse')
  const impact: CombatEvent = { ...hit, weaponId: 'weapon.gun.100mm.l30', targetId: warehouse.id, blastRadius: 50 }
  const destroyed: CombatEvent = { ...impact, type: 'entity.destroyed', blastRadius: undefined }
  const draw = (events: CombatEvent[], tick: number) => render(events, tick, undefined, entities)
  const diameter = draw([impact], 25)[0]![3]
  expect(draw([impact, destroyed], 25)[0]![3]).toBeGreaterThan(diameter * 2)
  expect(draw([impact], 40)).toHaveLength(0)
  expect(draw([impact, destroyed], 40)).toHaveLength(1)
  expect(draw([impact, destroyed], 70)).toHaveLength(0)
})

it.each([1, .8])('labels only the flagship among enemies at zoom %s', zoomLevel => {
  const battle = createInitialState('destroyer', 10)
  const ships = [...battle.entities.values()].filter(e => e.kind === 'ship')
  const labels: string[] = []
  const ctx = new Proxy({ fillText: (label: string) => labels.push(label) },
    { get: (obj, key) => Reflect.get(obj, key) ?? (() => {}) })
  const view: BattleLayer = {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    iso: { scale: .1, tiltFactor: 1 }, project: () => [100, 100],
  }
  renderShipStatusOverlays(view, ships, false, zoomLevel, { shipWaterlinePoint: () => undefined })
  expect(labels.filter(label => label === 'BOSS')).toHaveLength(1)
  expect(labels).not.toContain('Enemy')
  expect(labels.filter(label => label === '自艦')).toHaveLength(1)
  expect(labels).not.toContain('ALLY')
})
