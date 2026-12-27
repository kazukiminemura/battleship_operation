import { expect, it } from 'vitest'
import { calculateHLGStats, defaultHLGDesign, findNearestValidCell, HLG_PART_BY_ID, hlgDesignToLoadout, makeComponent, normalizeHLGDesign } from '../../src/designer/hlg-system'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { createInitialState } from '../../src/game/data/masterdata'
import { createRngStreams } from '../../src/game/simulation/random'
import type { ShipEntity } from '../../src/game/simulation/types'
import { getWeaponConfig } from '../../src/game/simulation/weapon-strategies'
import { fireWeaponAtSlot } from '../../src/game/simulation/weapons'

const starterId = 'weapon.aa.20mm.dd'
const starter = getWeaponConfig(starterId, 'aa')
const hull = HULL_CATALOG.find(h => h.templateId === 'hull.destroyer.basic')!

it.each([20, 25, 30])('deploys and fires each %imm machine gun with its selected barrel count', mm => {
  expect(HLG_PART_BY_ID['part.weapon.' + starterId]?.weaponFamily).toBe('機銃')
  const base = defaultHLGDesign(hull)
  const original = base.components.find(c => c.partId === 'part.weapon.' + starterId)!
  for (const barrels of [2, 3, 4]) {
    const id = `weapon.aa.machinegun.${mm}mm.${barrels}`
    const part = HLG_PART_BY_ID['part.weapon.' + id]!
    expect(part).toMatchObject({ weaponFamily: '機銃', barrels })
    const components = base.components.filter(c => c.weaponSlot !== original.weaponSlot)
    const cell = findNearestValidCell(hull, { ...base, components }, part, original.cell, original.rotation, original.weaponSlot)
    if (!cell) throw new Error('No valid position for ' + id)
    components.push(makeComponent(part, cell, original.rotation, original.weaponSlot))
    const design = normalizeHLGDesign(hull, { ...base, components })
    const stats = calculateHLGStats(hull, design)
    expect(stats.canDeploy, stats.warnings.join(', ')).toBe(true)
    const loadout = hlgDesignToLoadout(hull, design)
    const slot = loadout.findIndex(w => w.id === id)
    const state = createInitialState(hull.shipType, 1, loadout)
    const ship = state.entities.get('ship.player') as ShipEntity
    const config = getWeaponConfig(id, 'aa')
    if (mm === 20) expect(config.maxRange).toBe(starter.maxRange)
    else expect(config.maxRange).toBeGreaterThan(starter.maxRange)
    expect(config.cooldown).toBeLessThan(starter.cooldown)
    const fired = fireWeaponAtSlot(state, ship.id, slot, { ...ship.pos, y: ship.pos.y - 500 }, createRngStreams(42).combat)
    expect(fired.eventLog[0]).toMatchObject({ type: 'weapon.fired', weaponId: id, salvoCount: barrels })
    expect((fired.entities.get(ship.id) as ShipEntity).weapons[slot]).toMatchObject({
      id, ammo: ship.weapons[slot]!.ammo - barrels, cooldownTick: config.cooldown,
    })
  }
})
