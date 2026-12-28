import { expect, it } from 'vitest'
import { initialProgress, outfitFleet } from '../../src/game/campaign/progress'
import { enemyClasses, enemyFormation, enemyGrade, enemyLabel } from '../../src/game/data/enemy-formation'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { FLAGSHIP_ID } from '../../src/game/simulation/mission'
import { SeededRandom } from '../../src/game/simulation/random'
import { fireWeapon, stepWeaponCooldowns } from '../../src/game/simulation/weapons'
import { isShip } from '../../src/game/simulation/types'

it('masses the late fleets in staggered columns while keeping the previous patrols intact', () => {
  const enemies = (stage: number) => [...createInitialState('battleship', stage).entities.values()]
    .filter(isShip).filter(s => s.team === 'enemy')
  expect(enemies(39)).toHaveLength(20)
  expect(enemies(59)).toHaveLength(68)
  expect(enemies(60)).toHaveLength(60)
  for (const chart of STATIC_DATA.stages.slice(39)) {
    const fleet = enemies(chart.stage)
    const specialists = enemyClasses.filter(e => e.group === 'specialist')
    expect(specialists.filter(e => fleet.some(ship => ship.templateId === e.templateId))).toHaveLength(2)
    expect(fleet.length).toBeGreaterThanOrEqual(40)
    expect(fleet.length).toBeLessThanOrEqual(chart.weather === 'rain' ? 60 : 68)
    const wings = fleet.filter(s => s.id !== FLAGSHIP_ID)
    expect(wings.length).toBeLessThanOrEqual(chart.patrols.length * 10)
    for (const [i, ship] of wings.entries()) {
      const [x, y] = chart.patrols[i % chart.patrols.length]!
      const dx = ship.pos.x - x, dy = ship.pos.y - y
      const across = dx * Math.sin(ship.angle) - dy * Math.cos(ship.angle)
      expect(Math.abs(across)).toBeLessThanOrEqual(551)
      expect(Math.hypot(dx, dy)).toBeLessThan(2500)
    }
  }
})

it('deploys all 18 classes at their debut and rotates every grade without adding patrol slots', () => {
  const seen = new Map<string, Set<string>>()
  expect(enemyClasses).toHaveLength(18)
  expect(STATIC_DATA.stages).toHaveLength(60)
  for (const stage of STATIC_DATA.stages) {
    const n = stage.stage
    const state = createInitialState('destroyer', n)
    const enemies = [...state.entities.values()].filter(isShip).filter(s => s.team === 'enemy')
    expect(state.entities.has(FLAGSHIP_ID)).toBe(Boolean(stage.boss))
    const patrols = enemies.filter(s => s.id !== FLAGSHIP_ID)
    expect(patrols).toHaveLength([0, 5, 3, 5][n] ?? stage.destroyers + stage.cruisers)
    for (const { templateId, count } of enemyFormation(stage)) {
      expect(patrols.filter(s => s.templateId === templateId)).toHaveLength(count)
    }
    for (const { templateId, debut, label, template } of enemyClasses) {
      const ship = patrols.find(s => s.templateId === templateId)
      if (n === debut) expect(ship, label).toBeDefined()
      if (!ship) continue
      expect(n).toBeGreaterThanOrEqual(debut)
      expect(ship.weapons.some(w => w.ammo > 0)).toBe(true)
      const grade = enemyGrade(n, templateId)
      expect(enemyLabel(n, templateId)).toBe(`${label} ${grade}`)
      const tier = ['原型', 'II型', 'III型', 'IV型', 'V型', 'VI型', 'VII型'].indexOf(grade)
      expect(ship.armor).toBe(template.armor + tier * 2)
      expect(ship.detectionRange).toBe(Math.round(template.detectionRange * (1 + tier * .05)))
      for (const weapon of ship.weapons) {
        expect(weapon.damageRate ?? 1).toBeCloseTo(1 + tier * .03)
        expect(weapon.reloadRate ?? 1).toBeCloseTo(1 + tier * .02)
      }
      const grades = seen.get(templateId) ?? new Set<string>()
      grades.add(grade)
      seen.set(templateId, grades)
    }
  }
  expect(seen.size).toBe(18)
  for (const [id, grades] of seen) expect([...grades], id).toEqual(['原型', 'II型', 'III型', 'IV型', 'V型', 'VI型', 'VII型'])
})

it('keeps the grade after campaign refits, including the missile cruiser radar upgrade', () => {
  for (const [stage, grade, range] of [[11, 'II型', 3360], [31, 'III型', 3520], [38, 'IV型', 3680], [45, 'V型', 3840], [52, 'VI型', 4000], [59, 'VII型', 4160]] as const) {
    const state = outfitFleet(createInitialState('destroyer', stage), { ...initialProgress(), stage, unlocked: stage })
    const cruiser = state.entities.get('ship.enemy.cruiser.01')
    if (cruiser?.kind !== 'ship') throw new Error('missing cruiser')
    expect(enemyGrade(stage, cruiser.templateId)).toBe(grade)
    expect(cruiser.detectionRange).toBe(range)
  }
})

it('increases actual shell power and reload speed at each destroyer upgrade', () => {
  function fire(stage: number) {
    const state = createInitialState('destroyer', stage)
    const ship = state.entities.get('ship.enemy.destroyer.01')
    if (ship?.kind !== 'ship') throw new Error('missing destroyer')
    const target = { x: ship.pos.x + Math.cos(ship.angle) * 600, y: ship.pos.y + Math.sin(ship.angle) * 600, z: 0 }
    const fired = fireWeapon(state, ship.id, 'gun', target, new SeededRandom(42))
    const shot = [...fired.entities.values()].find(e => e.kind === 'projectile' && e.ownerId === ship.id)
    const reloading = stepWeaponCooldowns(fired).entities.get(ship.id)
    if (shot?.kind !== 'projectile' || reloading?.kind !== 'ship') throw new Error('missing shot')
    return { power: shot.damage, remaining: reloading.weapons[0]!.cooldownTick }
  }
  const base = fire(2)
  for (const [i, stage] of [11, 31, 38, 45, 52, 59].entries()) {
    const shot = fire(stage)
    expect(shot.power).toBeCloseTo(base.power * (1 + (i + 1) * .03))
    expect(shot.remaining).toBeCloseTo(base.remaining - (i + 1) * .02)
  }
})
