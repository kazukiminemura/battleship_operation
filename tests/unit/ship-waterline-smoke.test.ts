import { describe, expect, it, vi } from 'vitest'
import { renderShipFires } from '../../src/game/rendering/ship-overlays'
import { initialControl, SMOKE_DURATION_TICKS } from '../../src/game/simulation/damage-control'
import { makeShipFromTemplate } from '../../src/game/data/masterdata'
import * as THREE from 'three'
import { projectShipWaterline } from '../../src/game/rendering/ship-waterline'
import { ShipWakeRenderer } from '../../src/game/rendering/wake-renderer'
import { damageSmokeLevel } from '../../src/game/rendering/damage-smoke'
import type { ShipEntity } from '../../src/game/simulation/types'

describe('hull attachments and damage smoke', () => {
  it.each([0, Math.PI / 3, Math.PI, Math.PI * 1.6])('attaches the wake to the model stern at heading %f', angle => {
    const camera = new THREE.OrthographicCamera(-400, 400, 300, -300, -1000, 1000)
    camera.position.z = 500
    camera.lookAt(0, 0, 0)
    const group = new THREE.Group()
    group.position.set(30, 40, 0)
    group.rotation.set(-.5, .08, angle)
    const model = new THREE.Group()
    model.userData.waterlineLength = 10
    model.userData.waterlineBeam = 2
    model.rotation.x = Math.PI / 2
    model.position.z = 10
    model.scale.setScalar(12)
    group.add(model)
    const stern = projectShipWaterline(model, camera, 800, 600, -.5)
    const expected = model.localToWorld(new THREE.Vector3(-5, 0, 0)).project(camera)
    expect(stern[0]).toBeCloseTo((expected.x + 1) * 400, 8)
    expect(stern[1]).toBeCloseTo((1 - expected.y) * 300, 8)
    const wake = new ShipWakeRenderer()
    const ship = { id: 'ship', speed: 2 } as ShipEntity
    wake.update([ship], 2, () => ({ x: stern[0], y: stern[1] }))
    const history = wake.trail(ship.id)
    expect(history[0]).toMatchObject({ x: stern[0], y: stern[1] })
  })

  it('samples odd render ticks, changes ends in reverse and lets old foam expire at rest', () => {
    const wake = new ShipWakeRenderer()
    const ship = { id: 'ship', speed: 2 } as ShipEntity
    const anchor = (_ship: ShipEntity, longitudinal: number) => ({ x: longitudinal * 100, y: 0 })
    for (const tick of [1, 1, 3]) wake.update([ship], tick, anchor)
    ship.speed = -1
    wake.update([ship], 4, anchor)
    const history = wake.trail(ship.id)
    expect(history.map(point => point.x)).toEqual([-50, -50, 50])
    ship.speed = 0
    wake.update([ship], 200, anchor)
    expect(history).toHaveLength(0)
  })
  it('breaks the trail on collision displacement and resumes at the new stern', () => {
    const wake = new ShipWakeRenderer()
    const ship = { id: 'ship', speed: 2, angle: 0 } as ShipEntity
    for (const [tick, x] of [[1, 10], [3, 16], [4, 86], [6, 92]] as const) {
      wake.update([ship], tick, () => ({ x, y: 20 }))
    }
    const history = wake.trail(ship.id)
    expect(history.map(point => point.gap)).toEqual([true, false, true, false])
  })

  it('leaves smoke along a turn only after deployment and fades the trail at rest', () => {
    const ship = makeShipFromTemplate({
      id: 'test', templateId: 'hull.enemy.destroyer.basic', team: 'enemy', x: 0, y: 0, angle: 0,
    })
    ship.speed = 2
    const wake = new ShipWakeRenderer()
    for (const tick of [0, 10, 20]) wake.update([ship], tick, () => ({ x: tick, y: -100 }))
    ship.speed = 0
    ship.angle = Math.PI / 2
    const project = vi.fn((x: number, y: number): [number, number] => [x, y])
    const ctx = { globalAlpha: 1, save() {}, restore() {}, fillRect() {},
      createRadialGradient: () => ({ addColorStop() {} }) } as unknown as CanvasRenderingContext2D
    const draw = (tick: number) => {
      project.mockClear()
      ship.damageControl = { ...initialControl(), smoke: SMOKE_DURATION_TICKS - (tick - 5) }
      renderShipFires({ ctx, project, iso: { scale: 1, tiltFactor: .5 } }, [ship], tick,
        { detailedFires: new Set(), shipWakeRenderer: wake })
      return project.mock.calls.filter(([, y]) => y === -100)
    }
    expect(draw(21)).toEqual([[20, -100], [10, -100]])
    expect(draw(81)).toEqual([])
  })

  it('emits smoke on the first damage, thickens with damage, and leaves smoking ruins', () => {
    expect(damageSmokeLevel(100, 100)).toBe(0)
    expect(damageSmokeLevel(99, 100)).toBeGreaterThan(0)
    expect(damageSmokeLevel(20, 100)).toBeGreaterThan(damageSmokeLevel(99, 100))
    expect(damageSmokeLevel(0, 100, true)).toBe(1)
    expect(damageSmokeLevel(0, 0)).toBe(0)
  })
})
