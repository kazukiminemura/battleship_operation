import { afterEach, describe, expect, it, vi } from 'vitest'
import { HLG_PART_BY_ID } from '../../src/designer/hlg-system'
import {
  initialProgress, invest, investSpecialty, isResearched, MAX_LEVEL, outfitFleet, researchTracks, settleMission,
  specialtyCost,
} from '../../src/game/campaign/progress'
import { campaignKey, loadProgress, saveProgress } from '../../src/game/campaign/storage'
import { rankAt, ranks, settleRank } from '../../src/game/campaign/rank'
import { createDebugState, createInitialState } from '../../src/game/data/masterdata'
import { initialRush } from '../../src/game/simulation/rush'
import { createRngStreams } from '../../src/game/simulation/random'
import { fireWeaponAtSlot, stepWeaponCooldowns } from '../../src/game/simulation/weapons'
import type { CombatState, ProjectileEntity, ShipEntity } from '../../src/game/simulation/types'

const player = (s: CombatState) => s.entities.get('ship.player') as ShipEntity
function victory(stage = 1): CombatState {
  const s = createInitialState('battleship', stage)
  s.missionResult = 'completed'
  s.metrics.enemiesDestroyed = 5
  s.rush = { ...initialRush, best: 5, score: 15526 }
  return s
}
describe('officer promotion', () => {
  it.each([[0, 3], [30_000, 4], [120_000, 5], [400_000, 6], [1_000_000, 7], [5_000_000, 8], [40_000_000, 9]] as const)(
    'respects the escort limit on loading and on deployment at %i points', (totalScore, limit) => {
      const escorts = Array(10).fill('guard')
      vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ bestScores: [totalScore], escorts }) })
      try {
        const progress = loadProgress()
        expect(progress.escorts).toHaveLength(limit)
        const deployed = outfitFleet(createInitialState(), { ...progress, escorts })
        expect([...deployed.entities.keys()].filter(id => id.startsWith('ship.escort.'))).toHaveLength(limit)
        if (totalScore) expect(rankAt(totalScore - 1).escortLimit).toBe(limit - 1)
      } finally {
        vi.unstubAllGlobals()
      }
    })
  it('crosses each threshold exactly once and caps the allowance at marshal', () => {
    for (const [i, step] of ranks.entries()) {
      if (!i) continue
      const before = rankAt(step.score - 1)
      expect(before).toMatchObject({ next: step.name, remaining: 1 })
      expect(settleRank(before.total, 1, 0)).toMatchObject({ promoted: true, name: step.name, grant: step.grant })
      expect(settleRank(step.score, 0, 1000)).toMatchObject({ promoted: false, grant: 0, allowance: i * 20 })
    }
    expect(rankAt(999_999_998)).toMatchObject({ name: '元帥', remaining: 1 })
    expect(settleRank(0, 999_999_999, 0)).toMatchObject({
      name: '大元帥', next: undefined, remaining: 0, fraction: 1, rate: 36, commandBonus: 72,
      grant: ranks.reduce((sum, rank) => sum + rank.grant, 0),
    })
  })
  it('credits defeats, persists across reloads and pays the new rate from the next victory', () => {
    const defeat = settleMission({ ...initialProgress(), totalScore: 60_000 }, { ...victory(), missionResult: 'failed' })!
    expect(defeat.reward.rank).toMatchObject({ total: 75_526, previous: '一等水兵', name: '上等兵', grant: 500, allowance: 0 })
    expect(defeat.reward.credits).toBe(590)
    let saved = ''
    vi.stubGlobal('localStorage', { getItem: () => saved, setItem: (_: string, value: string) => { saved = value } })
    try {
      expect(saveProgress(defeat.progress)).toBe(true)
      const replay = settleMission(loadProgress(), victory())!
      expect(replay.reward.rank).toMatchObject({ total: 98_552, allowance: 27, grant: 0 })
      expect(replay.progress.credits).toBe(590 + 681 + 27)
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it('preserves rank across laps without granting the same bonus again', () => {
    const final = settleMission({ ...initialProgress(), stage: 60, unlocked: 60, totalScore: 200_000_000 }, victory(60))!
    expect(final.progress).toMatchObject({ stage: 1, laps: 1, totalScore: 200_285_526 })
    expect(final.reward.rank).toMatchObject({ name: '元帥', grant: 0, promoted: false })
  })
})

describe('campaign settlement', () => {
  it('awards the first clear after a defeat even without kills and never pays it again', () => {
    const defeat = settleMission(initialProgress(), { ...victory(), missionResult: 'failed' })!
    expect(defeat.reward.scoreBonus).toBeUndefined()
    expect(defeat.progress.totalScore).toBe(15_526)
    const clear = { ...victory(), rush: initialRush }
    clear.metrics.enemiesDestroyed = 0
    const first = settleMission(defeat.progress, clear)!
    expect(first.reward.scoreBonus).toEqual({ mission: 2_500, firstClear: 5_000 })
    expect(first.progress.totalScore).toBe(23_026)
    expect(first.reward.best).toBe(15_526)
    const replay = settleMission({ ...first.progress, stage: 1 }, clear)!
    expect(replay.reward.scoreBonus).toEqual({ mission: 2_500, firstClear: 0 })
    expect(replay.progress.totalScore).toBe(25_526)
  })
  it('awards 6,825,000 victory points per first campaign and only mission points thereafter', () => {
    let p = initialProgress()
    for (const expected of [6_825_000, 9_100_000]) {
      for (let stage = 1; stage <= 60; stage++) {
        p = settleMission(p, { ...victory(stage), rush: initialRush })!.progress
      }
      expect(p.totalScore).toBe(expected)
    }
  })
  it('pays bounty without first-clear equipment while retaining the best score on replay', () => {
    const p = initialProgress()
    const first = settleMission(p, victory())!
    expect(first.progress).toMatchObject({ stage: 2, unlocked: 2, credits: 681, owned: [] })
    expect(first.reward).toMatchObject({ newRecord: true, drop: undefined })
    expect(settleMission(first.progress, victory())).toBeUndefined()
    const replay = settleMission({ ...first.progress, stage: 1 }, victory())!
    expect(replay.reward.newRecord).toBe(false)
    expect(replay.reward.drop).toBeUndefined()
    // Both sorties count towards the first promotion, even without a new best.
    expect(replay.reward.rank).toMatchObject({ name: '一等水兵', total: 41052, promoted: true, grant: 300 })
    expect(replay.progress.credits).toBe(1362 + 300)
    expect(p).toEqual(initialProgress())
  })
  it('excludes in-progress and debug missions and pays only half the bounty for a defeat', () => {
    const p = initialProgress()
    expect(settleMission(p, createInitialState())).toBeUndefined()
    expect(settleMission(p, { ...createDebugState(), missionResult: 'completed' })).toBeUndefined()
    const failed = settleMission(p, { ...victory(), missionResult: 'failed' })!
    expect(failed.progress).toMatchObject({ credits: 90, owned: [], stage: 1, unlocked: 1 })
  })
  it('caps farming and applies route risk to the base payment after chapter one only', () => {
    const settle = (stage: number, approachRoute: 'direct' | 'standard' | 'flank') => {
      const state = victory(stage)
      state.approachRoute = approachRoute
      state.metrics.enemiesDestroyed = 30
      state.bonus = { kind: 'intercept', status: 'complete', reward: 600, progress: 2, required: 2, deadline: 3000, initialKills: 0 }
      const reward = settleMission({ ...initialProgress(), stage, unlocked: stage }, state)!.reward
      return reward.credits - reward.rank!.grant
    }
    expect(settle(10, 'flank')).toBe(settle(10, 'direct'))
    expect(settle(11, 'standard')).toBe(1050 + 600)
    expect(settle(11, 'direct')).toBe(1207 + 600)
    expect(settle(11, 'flank')).toBe(892 + 600)
  })
  it.each([
    { stage: 10, credits: 981 },
    { stage: 30, credits: 981 + 800 },
    { stage: 20, credits: 981 + 300 },
  ])('continues past stage $stage without starting a new lap', ({ stage, credits }) => {
    const p = { ...initialProgress(), stage, unlocked: stage }
    const next = settleMission(p, victory(stage))!
    expect(next.progress).toMatchObject({ stage: stage + 1, unlocked: stage + 1, laps: 0, owned: [] })
    expect(next.reward).toMatchObject({ lapComplete: false, credits })
  })
  it('returns to the first area only after stage 60 and strengthens enemy hulls on the next lap', () => {
    const p = { ...initialProgress(), stage: 60, unlocked: 60, owned: ['loader'], equipped: 'loader' }
    const failed = settleMission(p, { ...victory(60), missionResult: 'failed' })!
    expect(failed.progress).toMatchObject({ stage: 60, laps: 0, owned: ['loader'] })
    const next = settleMission(p, victory(60))!
    expect(next.reward).toMatchObject({ lapComplete: true, credits: 981 + 2300 })
    expect(next.progress).toMatchObject({ laps: 1, stage: 1, unlocked: 60, owned: ['loader'], equipped: 'loader' })
    const s = createInitialState()
    const id = 'ship.enemy.boat.01'
    const before = s.entities.get(id) as ShipEntity
    const after = outfitFleet(s, next.progress).entities.get(id) as ShipEntity
    expect(after.hp).toBe(Math.round(before.hp * 1.2))
  })
})

describe('research and recovered equipment', () => {
  it.each([
    { equipped: 'core', hp: 1, reload: 1.25, damage: 1.25 },
    { equipped: 'armored-loader', hp: 1.2, reload: 1.2, damage: 1 },
    { equipped: 'flagship-control', hp: 1.15, reload: 1, damage: 1.3 },
  ])('applies only the equipped milestone part $equipped', ({ equipped, hp, reload, damage }) => {
    const s = createInitialState('battleship')
    const owned = ['core', 'armored-loader', 'flagship-control']
    const ship = player(outfitFleet(s, { ...initialProgress(), owned, equipped }))
    expect(ship.hp).toBe(Math.round(player(s).maxHp * hp))
    expect(ship.maxHp).toBe(ship.hp)
    for (const weapon of ship.weapons) {
      expect(weapon.reloadRate).toBeCloseTo(reload)
      expect(weapon.damageRate).toBeCloseTo(damage)
    }
  })
  it('leaves exactly funded investments at zero and rejects a shortfall at every tier', () => {
    let p = initialProgress()
    for (const credits of [500, 1000, 2200, 4000, 7500]) {
      const short = { ...p, credits: credits - 1 }
      expect(invest(short, 'guns')).toBe(short)
      p = invest({ ...p, credits }, 'guns')
      expect(p.credits).toBe(0)
    }
    expect(p.levels.guns).toBe(MAX_LEVEL)
  })
  it('requires funds and unlocks each prototype only at the final level', () => {
    for (const track of researchTracks) {
      expect(HLG_PART_BY_ID[track.partId]?.weaponFamily).toBe('研究開発')
      const empty = initialProgress()
      expect(invest(empty, track.id)).toBe(empty)
      let p = { ...empty, credits: 100000 }
      for (let i = 0; i <= MAX_LEVEL; i++) {
        expect(isResearched(track.partId, p)).toBe(i === MAX_LEVEL)
        p = invest(p, track.id)
      }
      expect(p.levels[track.id]).toBe(MAX_LEVEL)
      expect(invest(p, track.id)).toBe(p)
    }
  })
  it('applies the selected effects to live shots and reloads without changing base stats', () => {
    const s = createInitialState('battleship')
    const boosted = outfitFleet(s, { ...initialProgress(), levels: { guns: 2, hull: 1, reload: 1 }, owned: ['loader'], equipped: 'loader' })
    expect(player(boosted).hp).toBe(Math.round(player(s).hp * 1.1))
    const fire = (input: CombatState) => fireWeaponAtSlot(input, 'ship.player', 0, { x: 5000, y: 8400, z: 0 }, createRngStreams(5).combat)
    const shot = (input: CombatState) => [...input.entities.values()].find(e => e.kind === 'projectile') as ProjectileEntity
    const fired = fire(boosted)
    expect(shot(fired).damage).toBeCloseTo(shot(fire(s)).damage * 1.2)
    const cooldown = (input: CombatState) => player(input).weapons[0]!.cooldownTick
    expect(cooldown(stepWeaponCooldowns(fired))).toBeCloseTo(cooldown(fired) - 1.3)
    expect(player(s).weapons[0]!.damageRate).toBeUndefined()
  })
})
describe('research specialties', () => {
  it('requires the matching Lv2 track and charges once per independent branch', () => {
    const start = { ...initialProgress(), credits: 6000, levels: { guns: 1, hull: 5, reload: 5 } }
    expect(investSpecialty(start, 'main-shell')).toBe(start)
    const ready = invest(start, 'guns')
    const poor = { ...ready, credits: specialtyCost - 1 }
    expect(investSpecialty(poor, 'main-shell')).toBe(poor)
    expect(investSpecialty(ready, 'unknown')).toBe(ready)
    const first = investSpecialty(ready, 'main-shell')
    expect(investSpecialty(first, 'main-shell')).toBe(first)
    const both = investSpecialty(first, 'secondary-shell')
    expect(both.specialties).toEqual(['main-shell', 'secondary-shell'])
    expect(both.credits).toBe(ready.credits - 2400)
    expect(invest(both, 'guns').levels.guns).toBe(3)
    expect(ready.specialties).toEqual([])
  })
  it.each([
    ['main-shell', 'gun'], ['secondary-shell', 'secondary'], ['bulkheads', 'hull'],
    ['aa-shell', 'aa'], ['torpedo-loader', 'torpedo'], ['missile-loader', 'missile'],
  ] as const)('applies %s only to %s, adding to normal research and equipment', (id, target) => {
    const s = createInitialState('battleship')
    const ship = player(s)
    const types = ['gun', 'secondary', 'torpedo', 'aa', 'missile'] as const
    ship.weapons = types.map(type => ({ ...ship.weapons[0]!, type }))
    const p = {
      ...initialProgress(), levels: { guns: 2, hull: 2, reload: 2 }, credits: specialtyCost, owned: ['core'], equipped: 'core',
    }
    const next = investSpecialty(p, id)
    expect(next.credits).toBe(0)
    const boosted = player(outfitFleet(s, next))
    expect(boosted.maxHp).toBe(Math.round(ship.maxHp * (target === 'hull' ? 1.35 : 1.2)))
    expect(boosted.hp).toBe(boosted.maxHp)
    for (const w of boosted.weapons) {
      const base = w.type === 'gun' || w.type === 'secondary' ? 1.45 : 1.25
      const loader = w.type === 'torpedo' || w.type === 'missile'
      expect(w.damageRate).toBeCloseTo(base + (target === w.type && !loader ? .15 : 0))
      expect(w.reloadRate).toBeCloseTo(1.45 + (target === w.type && loader ? .2 : 0))
    }
  })
})
function stubCampaignStorage() {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: store.get.bind(store), setItem: store.set.bind(store) })
  return store
}

describe('campaign storage', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  it('combines retired guns and tubes with existing stock exactly once', () => {
    const store = stubCampaignStorage()
    const gun = 'part.weapon.weapon.gun.'
    const stock = { [gun + '100mm.l30']: 2, [gun + '68lb']: 1, [gun + '90lb']: 3,
      [gun + '110lb']: 1, [gun + '90lb:tube']: 2, [gun + '100mm.l30:tube']: 1 }
    const career = { weapons: ['weapon.gun.68lb', 'weapon.gun.110lb', 'unknown'] }
    store.set(campaignKey, JSON.stringify({ armaments: stock, career }))
    const restored = loadProgress()
    expect(restored.career?.weapons).toEqual(['weapon.gun.100mm.l30'])
    expect(restored.armaments).toEqual({ [gun + '100mm.l30']: 7, [gun + '100mm.l30:tube']: 3 })
    expect(saveProgress(restored)).toBe(true)
    expect(loadProgress().armaments).toEqual(restored.armaments)
  })
  it('retains purchased specialties in order and removes duplicates, unknowns and locked entries', () => {
    const store = stubCampaignStorage()
    const p = { ...initialProgress(), levels: { guns: 2, hull: 1, reload: 5 }, specialties: ['missile-loader', 'main-shell'] }
    expect(saveProgress(p)).toBe(true)
    expect(loadProgress()).toEqual(p)
    store.set(campaignKey, JSON.stringify({ ...p, specialties: [...p.specialties, 'unknown', 'main-shell', 'bulkheads'] }))
    expect(loadProgress()).toEqual(p)
  })
  it('keeps empty or invalid stations vacant and counts only valid escort roles', () => {
    const data = { escorts: ['guard', 'invalid', null, 'aa', 'aa', 'torpedo'] }
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(data) })
    const progress = loadProgress()
    expect(progress.escorts).toEqual(['guard', null, null, 'aa', 'aa'])
  })
  it('deploys a lone escort at the ninth station after saving and loading', () => {
    let saved = ''
    vi.stubGlobal('localStorage', { getItem: () => saved, setItem: (_: string, value: string) => { saved = value } })
    const progress = initialProgress()
    progress.escorts[8] = 'torpedo'
    saveProgress(progress)
    const state = createInitialState()
    state.mapObstacles = []
    const fleet = outfitFleet(state, loadProgress())
    expect(fleet.entities.has('ship.escort.1')).toBe(false)
    const leader = fleet.entities.get('ship.player') as ShipEntity
    const ship = fleet.entities.get('ship.escort.9') as ShipEntity
    expect(ship.weapons.some(w => w.type === 'torpedo')).toBe(true)
    expect(ship.pos.x).toBeCloseTo(leader.pos.x + 1150 * Math.cos(leader.angle))
    expect(ship.pos.y).toBeCloseTo(leader.pos.y + 1150 * Math.sin(leader.angle))
  })
  it.each([10, 30])('does not treat random loot as a legacy victory at stage %i', unlocked => {
    let saved = ''
    vi.stubGlobal('localStorage', { getItem: () => saved, setItem: (_: string, value: string) => { saved = value } })
    const owned = ['core', 'flagship-control']
    expect(saveProgress({ ...initialProgress(), unlocked, owned })).toBe(true)
    expect(loadProgress()).toMatchObject({ unlocked, owned })
  })
  it('opens stage 11 for a legacy winner without changing the selected replay or past rewards', () => {
    const legacy = {
      stage: 6, unlocked: 10, laps: 2, credits: 4500, levels: { guns: 4, hull: 2, reload: 3 },
      owned: ['loader', 'core'], equipped: 'core', bestScores: [1, 2, 3, 4, 5, 6, 7, 8, 9, 5000],
    }
    let saved = JSON.stringify(legacy)
    vi.stubGlobal('localStorage', { getItem: () => saved, setItem: (_: string, value: string) => { saved = value } })
    const migrated = loadProgress()
    expect(migrated).toEqual({ ...legacy, totalScore: 5045, gameLevel: 'normal', nationalHulls: [], escorts: [], specialties: [], equipment: [], refits: [], shipClass: 'destroyer', hullLevels: { destroyer: 3, cruiser: 1, battleship: 1 }, unlocked: 11, bestScores: [...legacy.bestScores, ...Array(50).fill(0)] })
    expect(saveProgress(migrated)).toBe(true)
    expect(loadProgress()).toEqual(migrated)
  })
  it.each([
    { laps: 0, owned: [], unlocked: 10 },
    { laps: 1, owned: [], unlocked: 11 },
    { laps: 0, owned: ['core'], unlocked: 11 },
  ])('requires a legacy victory marker beyond a stage 10 score ($laps laps, $owned)', ({ laps, owned, unlocked }) => {
    const saved = { stage: 10, unlocked: 10, laps, owned, bestScores: Array(10).fill(1000) }
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(saved) })
    expect(loadProgress()).toMatchObject({ stage: 10, unlocked, laps, owned })
  })
  it('unlocks the return voyage for an old finale victory and preserves lap and records', () => {
    const saved = { stage: 1, unlocked: 30, laps: 1, owned: ['flagship-control'], bestScores: Array(30).fill(123) }
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(saved) })
    expect(loadProgress()).toMatchObject({ ...saved, unlocked: 31, bestScores: [...saved.bestScores, ...Array(30).fill(0)] })
    saved.owned = []
    expect(loadProgress().unlocked).toBe(30)
  })
  it('round trips progress and ignores invalid references and malformed saves', () => {
    const store = stubCampaignStorage()
    const p = settleMission(initialProgress(), victory())!.progress
    expect(saveProgress(p)).toBe(true)
    expect(loadProgress()).toEqual(p)
    store.set(campaignKey, JSON.stringify({ stage: 99, unlocked: 3, credits: -1, equipped: 'core', owned: ['unknown'] }))
    expect(loadProgress()).toMatchObject({ stage: 3, credits: 0, equipped: null, owned: [] })
    store.set(campaignKey, '{')
    expect(loadProgress()).toEqual(initialProgress())
    vi.stubGlobal('localStorage', undefined)
    expect(saveProgress(p)).toBe(false)
  })
})
