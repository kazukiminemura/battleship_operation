import { afterEach, describe, expect, it, vi } from 'vitest'
import { crewLevel, designKey, developPrototype, medals, newCareer } from '../../src/game/campaign/career'
import { initialProgress, outfitFleet, settleMission, type CampaignProgress } from '../../src/game/campaign/progress'
import { loadProgress } from '../../src/game/campaign/storage'
import { enemyClasses } from '../../src/game/data/enemy-formation'
import { createInitialState } from '../../src/game/data/masterdata'
import type { CombatState, ShipEntity } from '../../src/game/simulation/types'
import type { HLGDesign } from '../../src/designer/hlg-system'

const player = (s: CombatState) => s.entities.get('ship.player') as ShipEntity
function battle(stage = 1) {
  const s = createInitialState('destroyer', stage)
  s.missionResult = 'completed'
  for (const e of s.entities.values()) if (e.kind === 'ship' && e.team === 'enemy') e.destroyed = true
  player(s).hp = 1
  return s
}
const design: HLGDesign = {
  hullTemplateId: 'hull.destroyer.basic', gridVersion: 1, shipClass: 'destroyer',
  components: [{ partId: 'gun', cell: { r: 1, c: 2 }, category: 'weapon', rotation: 0, instanceId: 'A' }],
  armorPlan: { belt: 0, deck: 0, bulkhead: 0 },
}
afterEach(() => { vi.unstubAllGlobals() })

describe('campaign career', () => {
  it('tracks a crew by exact layout and applies its training only to the same design', () => {
    let p = initialProgress()
    for (let i = 0; i < 3; i++) p = settleMission({ ...p, stage: 1 }, battle(), design)!.progress
    const record = p.career!.records[0]!
    expect(record).toMatchObject({ sorties: 3, victories: 3, kills: 15, escapes: 3 })
    expect(medals(record)).toBe('不沈艦')
    expect(crewLevel(record)).toBe(2)
    const same = { ...design, components: [{ ...design.components[0]!, instanceId: 'B' }] }
    expect(designKey(same, record.hull)).toBe(record.key)
    const modified = { ...same, armorPlan: { belt: 1, deck: 0, bulkhead: 0 } }
    const s = createInitialState('destroyer', 2)
    expect(player(outfitFleet(s, p, same)).weapons[0]?.reloadRate).toBeCloseTo(1.02)
    expect(player(outfitFleet(s, p, modified)).weapons[0]?.reloadRate).toBe(1)
    expect(p.career!.weapons.length).toBeGreaterThan(0)
    expect(p.career!.enemies).toEqual(['hull.enemy.boat', 'hull.enemy.patrol'])
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(p) })
    expect(loadProgress()).toEqual(p)
  })
  it('records new hulls at their debut and retains their discoveries after loading', () => {
    let p = initialProgress()
    for (const { templateId, debut } of enemyClasses) {
      const result = settleMission({ ...p, stage: debut, unlocked: debut }, battle(debut))
      if (!result) throw new Error('No mission result')
      p = result.progress
      expect(p.career?.enemies).toContain(templateId)
    }
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(p) })
    expect(loadProgress().career?.enemies).toEqual(p.career?.enemies)
  })
  it('salvages only on victory, rerolls reproducibly and never duplicates a rare drop', () => {
    const s = battle()
    const p = initialProgress()
    const failed = settleMission(p, { ...s, missionResult: 'failed' })!.progress
    expect(failed.career).toMatchObject({ scrap: 0, plans: 0, victories: 0 })
    expect(failed.owned).toEqual([])
    const rolls = Array.from({ length: 50 }, (_, seed) => settleMission(p, s, design, seed)!)
    const seed = rolls.findIndex(r => r.progress.owned.includes('boost'))
    expect(seed).toBeGreaterThanOrEqual(0)
    expect(settleMission(p, s, design, seed)).toEqual(rolls[seed])
    expect(rolls.some(r => !r.progress.owned.includes('boost'))).toBe(true)
    const recovered = rolls[seed]!.progress
    expect(recovered.career!.scrap).toBe(5)
    expect(settleMission({ ...recovered, stage: 1 }, s)!.progress.owned).toEqual(recovered.owned)
    const next = createInitialState('destroyer', 2)
    expect(player(outfitFleet(next, { ...recovered, equipped: 'boost' })).turnRate).toBe(player(next).turnRate * 1.25)
  })
  it('spends wreck parts and superweapon plans exactly once, then authorizes prototype shells', () => {
    let p: CampaignProgress = { ...initialProgress(), unlocked: 10 }
    for (let i = 0; i < 2; i++) p = settleMission({ ...p, stage: 10 }, battle(10))!.progress
    expect(p.career!.plans).toBe(2)
    expect(p.career!.records[0]!.bosses).toBe(2)
    const built = developPrototype(p)
    expect(built.career!.scrap).toBe(p.career!.scrap - 12)
    expect(built.career!.plans).toBe(0)
    expect(developPrototype(built)).toBe(built)
    const next = createInitialState('destroyer', 11)
    const ship = player(outfitFleet(next, { ...built, equipped: 'prototype' }))
    expect(ship.weapons.find(w => w.type === 'gun')!.damageRate).toBe(1.45)
  })
  it('uses scarce plans for different builds without spending on unknown projects', () => {
    const p = { ...initialProgress(), career: { ...newCareer(), scrap: 60, plans: 4 } }
    expect(developPrototype(p, 'missing')).toBe(p)
    const torpedo = developPrototype(p, 'wake-drive')
    expect(torpedo.career).toMatchObject({ scrap: 36, plans: 3 })
    const radar = developPrototype(torpedo, 'relay-array')
    expect(radar.career).toMatchObject({ scrap: 0, plans: 0 })
    expect(developPrototype(radar)).toBe(radar)
    const base = createInitialState()
    const ship = player(outfitFleet(base, { ...radar, equipped: 'relay-array' }))
    expect(ship.detectionRange).toBeCloseTo(player(base).detectionRange * 1.7)
  })
  it('keeps the roster on solo sorties and changes side orders only on subsequent laps', () => {
    const p: CampaignProgress = { ...initialProgress(), escorts: ['guard'], career: { ...newCareer(), difficulty: 'solo' } }
    const s = outfitFleet(createInitialState(), p)
    expect(s.entities.has('ship.escort.1')).toBe(false)
    expect(s.bonusSeed).toBeUndefined()
    const next = settleMission(p, battle())!
    expect(next.progress.escorts).toEqual(['guard'])
    expect(next.reward.credits).toBeGreaterThan(settleMission(initialProgress(), battle())!.reward.credits)
    const replay = { ...next.progress, stage: 1, laps: 1 }
    expect(outfitFleet(createInitialState(), replay).bonusSeed).toBe(1010)
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(replay) })
    expect(loadProgress().career?.difficulty).toBe('solo')
  })
  it('gates night operations by lap and requires three distinct victories', () => {
    let p: CampaignProgress = { ...initialProgress(), career: { ...newCareer(), difficulty: 'night' } }
    const s = createInitialState()
    expect(outfitFleet(s, p).weather).toBe(s.weather)
    p = { ...p, laps: 1 }
    const night = outfitFleet(s, p)
    expect(night.weather).toBe('night')
    expect((night.entities.get('ship.enemy.boat.01') as ShipEntity).weapons[0]?.damageRate).toBe(1.4)
    for (const stage of [1, 1, 2]) p = settleMission({ ...p, stage }, battle(stage))!.progress
    expect(p.owned).not.toContain('night-sight')
    expect(settleMission(p, battle(3))!.progress.owned).toContain('night-sight')
  })
  it('discards broken records without losing the previous campaign', () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({
      credits: 723, career: { records: [null, {}, { key: 'x', hull: 'z' }], difficulty: 'night', plans: -1, enemies: ['fake'] },
    }) })
    expect(loadProgress()).toMatchObject({ credits: 723, career: newCareer() })
  })
})
