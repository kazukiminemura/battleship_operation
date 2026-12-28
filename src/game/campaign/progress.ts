import { specialWeaponStats } from '../data/special-weapon-stats'
import { ballisticProfile } from '../simulation/gun-profiles'
import { flagshipSunk } from '../simulation/mission'
import { SeededRandom } from '../simulation/random'
import { applyGameLevel, type GameLevel } from './game-level'
import { approachFirepower, type Approach } from '../data/approach'
import { balanceEnemy } from './balance'
import { masteryReward } from './mastery'
import { commandedSystems, rankAt, settleRank } from './rank'
import type { PlayerShipType } from '../data/masterdata'
import { activeRefits } from './equipment'
import { systemRatings } from '../data/system-ratings'
import { applyRefits } from './refits'
import { stations } from '../simulation/escort-formation'
import { escortFor, escortShop, type PurchasedEscort } from '../data/escort-projects'
import { deployEscorts, escortProjects, type EscortRole } from '../simulation/escorts'
import { campaignStages } from '../data/campaign-stages'
import { phaseFor } from '../data/campaign-phases'
import type { CombatState, WeaponType } from '../simulation/types'
import type { HLGDesign, HLGStats } from '../../designer/hlg-system'
import { crewLevel, designKey, difficultyOf, payout, recordBattle, threat, type Career } from './career'

export type Research = 'guns' | 'hull' | 'reload'
export interface CampaignProgress {
  gameLevel?: GameLevel
  huntBest?: number
  armaments?: Record<string, number>
  career?: Career
  approach?: Approach
  // Null keeps later ships at their assigned stations.
  escorts: (EscortRole | null)[]
  escortStock?: Partial<Record<PurchasedEscort, number>>
  stage: number
  unlocked: number
  credits: number
  levels: Record<Research, number>
  specialties: string[]
  equipment: string[]
  refits: string[]
  shipClass: PlayerShipType
  lightCruiserOnly?: boolean
  nationalHulls: string[]
  hullLevels: Record<PlayerShipType, number>
  owned: string[]
  equipped: string | null
  laps: number
  bestScores: number[]
  totalScore: number
}
export interface CampaignReward {
  scoreBonus?: ReturnType<typeof victoryPoints>
  rank?: ReturnType<typeof settleRank>
  report?: string
  bonus?: number
  mastery?: number
  credits: number
  balance: number
  drop?: string
  best: number
  newRecord: boolean
  lapComplete: boolean
  saved: boolean
}

// Three completed tracks use about half of a first campaign's earnings.
const researchPrices = [500, 1000, 2200, 4000, 7500]
export const MAX_LEVEL = researchPrices.length
export const researchTracks: {id: Research; name: string; detail: string; partId: string}[] = [
  { id: 'guns', name: '砲撃', detail: '主砲・副砲威力', partId: 'part.weapon.weapon.gun.research.flash' },
  { id: 'hull', name: '耐久', detail: '最大耐久', partId: 'part.weapon.weapon.aa.research.guard' },
  { id: 'reload', name: '装填', detail: '装填速度', partId: 'part.weapon.weapon.secondary.research.laser' },
]
export const specialtyLevel = 2
export const specialtyCost = 1200
interface Specialty {
  id: string
  track: Research
  name: string
  detail: string
  weapon?: WeaponType
  damage?: number
  hull?: number
  reload?: number
}
export const specialties: Specialty[] = [
  { id: 'main-shell', track: 'guns', name: '主砲弾改良', detail: '主砲威力 +15%', weapon: 'gun', damage: .15 },
  { id: 'secondary-shell', track: 'guns', name: '副砲弾改良', detail: '副砲威力 +15%', weapon: 'secondary', damage: .15 },
  { id: 'bulkheads', track: 'hull', name: '水密隔壁', detail: '最大耐久 +15%', hull: .15 },
  { id: 'aa-shell', track: 'hull', name: '対空弾改良', detail: '対空兵装威力 +15%', weapon: 'aa', damage: .15 },
  { id: 'torpedo-loader', track: 'reload', name: '魚雷装填機', detail: '魚雷装填速度 +20%', weapon: 'torpedo', reload: .2 },
  { id: 'missile-loader', track: 'reload', name: 'ミサイル給弾機', detail: 'ミサイル系装填速度 +20%', weapon: 'missile', reload: .2 },
]

interface Relic {
  id: string
  name: string
  detail: string
  guns?: number
  warhead?: number
  damage?: number
  hull?: number
  reload?: number
  turn?: number
  detection?: number
}

export const relics: Relic[] = [
  { id: 'loader', name: '試製自動装填機', detail: '装填速度 ＋20%', reload: .2 },
  { id: 'warhead', name: '強化弾頭', detail: '魚雷・ミサイル威力 ＋50%', warhead: .5 },
  { id: 'bulkhead', name: '多層隔壁', detail: '最大耐久 ＋30%', hull: .3 },
  { id: 'sight', name: '精密射撃管制盤', detail: '主砲・副砲威力 ＋25%', guns: .25 },
  { id: 'core', name: '巨艦の動力炉', detail: '全兵装スロットの威力と装填速度 ＋25%', damage: .25, reload: .25 },
  { id: 'armored-loader', name: '装甲給弾機', detail: '最大耐久と装填速度 ＋20%', hull: .2, reload: .2 },
  { id: 'flagship-control', name: '旗艦の火器管制装置', detail: '最大耐久 ＋15%・全兵装威力 ＋30%', hull: .15, damage: .3 },
  { id: 'storm-radar', name: '嵐海電探', detail: '夜間索敵範囲 ＋35%・装填速度 ＋30%', detection: .35, reload: .3 },
  { id: 'deep-keel', name: '深海竜骨', detail: '最大耐久 ＋40%・旋回速度 ＋25%', hull: .4, turn: .25 },
  { id: 'ocean-reactor', name: '蒼海動力炉', detail: '全兵装威力 ＋35%・装填速度 ＋30%', damage: .35, reload: .3 },
  { id: 'boost', name: '高速操舵機', detail: '旋回速度 ＋25%', turn: .25 },
  { id: 'jackets', name: '耐圧防壁', detail: '最大耐久 ＋15%・旋回速度 ＋12%', hull: .15, turn: .12 },
  { id: 'warhead-control', name: '遠隔信管', detail: '魚雷・ミサイル威力 ＋70%', warhead: .7 },
  { id: 'prototype', name: '試製二段徹甲弾', detail: '主砲・副砲威力 ＋45%', guns: .45 },
  { id: 'wake-drive', name: '試製雷撃機関', detail: '魚雷・ミサイル威力 ＋60%・旋回速度 ＋35%', warhead: .6, turn: .35 },
  { id: 'relay-array', name: '試製広域管制塔', detail: '夜間索敵範囲 ＋70%・装填速度 ＋25%', detection: .7, reload: .25 },
  { id: 'night-sight', name: '夜光照準器', detail: '夜間索敵範囲 ＋40%・全兵装威力 ＋25%', detection: .4, damage: .25 },
]

export function initialProgress(): CampaignProgress {
  return {
    gameLevel: 'normal', escorts: [], stage: 1, unlocked: 1, credits: 0, levels: { guns: 0, hull: 0, reload: 0 },
    nationalHulls: [], totalScore: 0,
    hullLevels: { destroyer: 1, cruiser: 1, battleship: 1 },
    specialties: [], equipment: [], refits: [], shipClass: 'destroyer', owned: [], equipped: null, laps: 0, bestScores: campaignStages.map(() => 0),
  }
}

export function researchCost(level: number) {
  return researchPrices[level] ?? Infinity
}

export function invest(p: CampaignProgress, id: Research): CampaignProgress {
  const level = p.levels[id]
  const cost = researchCost(level)
  if (level >= MAX_LEVEL || p.credits < cost) return p
  return { ...p, credits: p.credits - cost, levels: { ...p.levels, [id]: level + 1 } }
}

export function investSpecialty(p: CampaignProgress, id: string): CampaignProgress {
  const tech = specialties.find(item => item.id === id)
  if (!tech || p.levels[tech.track] < specialtyLevel || p.credits < specialtyCost || p.specialties.includes(id)) return p
  return { ...p, credits: p.credits - specialtyCost, specialties: [...p.specialties, id] }
}

export function isResearched(partId: string, p: CampaignProgress) {
  const track = researchTracks.find(t => t.partId === partId)
  return !track || p.levels[track.id] >= MAX_LEVEL
}

export function approachPayout(stage: number, route: Approach) {
  if (stage <= 10) return 1
  return route === 'direct' ? 1.15 : route === 'flank' ? .85 : 1
}

export function victoryPoints({ stage, unlocked, laps }: CampaignProgress) {
  const mission = 2_500 * phaseFor(stage).number ** 2
  // A defeat can set a best score. Only advancing the frontier proves a clear.
  // At the final stage the frontier stays put, so check the completed lap.
  const firstClear = stage === unlocked && (stage < campaignStages.length || laps === 0)
    ? mission * 2 : 0
  return { mission, firstClear }
}

// Called only on the transition from a live mission to its terminal tick.
export function settleMission(p: CampaignProgress, state: CombatState, design?: HLGDesign | null, lootSeed = 0) {
  const stage = state.stage
  if (state.missionResult === 'none' || stage !== p.stage || stage > p.unlocked) return
  const won = state.missionResult === 'completed'
  const lapComplete = won && stage === campaignStages.length
  const score = state.rush?.score ?? 0
  const bestScores = p.bestScores.slice()
  const previous = bestScores[stage - 1] ?? 0
  const best = Math.max(score, previous)
  bestScores[stage - 1] = best
  const chain = Math.min(10, state.rush?.best ?? 0)
  // Reward objectives more than farming large formations in the later chapters.
  const bounty = Math.min(550, state.metrics.enemiesDestroyed * 20 + chain * 10 + Math.floor(score / 500))
  const bonus = won && state.bonus?.status === 'complete' ? state.bonus.reward : 0
  const mastery = masteryReward(state)
  const base = 500 + (stage % 10 === 0 ? 300 : 0) + Math.min(5, p.laps) * 250 + bounty
  const routePercent = Math.round(100 * approachPayout(stage, state.approachRoute ?? 'standard'))
  const payment = won
    ? Math.floor((bonus + base * routePercent / 100) * payout[difficultyOf(p)]) + mastery
    : Math.floor(bounty / 2)
  const scoreBonus = won ? victoryPoints(p) : undefined
  const earned = score + (scoreBonus?.mission ?? 0) + (scoreBonus?.firstClear ?? 0)
  const rank = settleRank(p.totalScore, earned, won ? payment : 0)
  const credits = payment + rank.grant + rank.allowance
  const service = recordBattle(p, state, design)
  const stageAfter = won ? (lapComplete ? 1 : stage + 1) : stage
  const pool = flagshipSunk(state) ? relics.filter(item => !p.owned.includes(item.id)) : []
  const loot = new SeededRandom(lootSeed ^ Math.imul((p.career?.victories ?? 0) + 1, 1009))
  const drop = pool.length ? pool[loot.nextInt(0, pool.length - 1)] : undefined
  const progress: CampaignProgress = {
    ...p, stage: stageAfter, unlocked: Math.max(stageAfter, p.unlocked),
    laps: p.laps + Number(lapComplete), bestScores, totalScore: rank.total, credits: p.credits + credits,
    owned: drop ? [...p.owned, drop.id] : p.owned,
    career: service?.career ?? p.career,
  }
  const reward: CampaignReward = {
    bonus: state.bonus ? bonus : undefined, credits, balance: progress.credits, best, newRecord: score > previous,
    lapComplete, drop: drop?.name, saved: false,
    report: service?.report, mastery, rank, scoreBonus,
  }
  return { progress, reward }
}

export function escortCount(p: CampaignProgress) {
  return p.escorts.filter(Boolean).length
}

export function developedEscorts(p: CampaignProgress) {
  return escortProjects.filter(role => p.equipment.includes(role.id))
}

export function escortQuote(p: CampaignProgress, id: PurchasedEscort, index: number) {
  const reserve = (p.escortStock?.[id] ?? 0) - p.escorts.filter(role => role === id).length
  const price = reserve > 0 ? 0 : escortShop.find(item => item.id === id)!.price
  const same = p.escorts[index] === id
  const full = !p.escorts[index] && escortCount(p) >= rankAt(p.totalScore).escortLimit
  const short = price > p.credits
  return { reserve, same, price, short, disabled: !stations[index] || same || full || short }
}

export function assignPurchasedEscort(p: CampaignProgress, id: PurchasedEscort, index: number) {
  const { disabled, price } = escortQuote(p, id, index)
  if (disabled) return p
  const escorts = [...p.escorts]
  while (escorts.length <= index) escorts.push(null)
  escorts[index] = id
  if (!price) return { ...p, escorts }
  const escortStock = { ...p.escortStock, [id]: (p.escortStock?.[id] ?? 0) + 1 }
  return { ...p, escorts, escortStock, credits: p.credits - price }
}

export function eligibleEscorts(p: CampaignProgress, roles: readonly unknown[]): CampaignProgress['escorts'] {
  const limit = rankAt(p.totalScore).escortLimit
  const remaining = { ...p.escortStock }
  const result: CampaignProgress['escorts'] = []
  let count = 0
  for (let i = 0; i < stations.length && count < limit; i++) {
    const role = escortFor(roles[i])
    if (!role) continue
    if ('price' in role) {
      const available = remaining[role.id] ?? 0
      if (available <= 0) continue
      remaining[role.id] = available - 1
    } else if (!('legacy' in role) && !p.equipment.includes(role.id)) continue
    while (result.length < i) result.push(null)
    result.push(role.id)
    count++
  }
  return result
}

export function outfitFleet(state: CombatState, p: CampaignProgress, design?: HLGDesign | null,
  stats?: Pick<HLGStats, 'systems' | 'turnRate'>): CombatState {
  if (state.stage !== p.stage || state.stage > p.unlocked) return state
  const player = state.entities.get('ship.player')
  if (player?.kind !== 'ship') return state
  const entities = new Map(state.entities)
  const part = relics.find(r => r.id === p.equipped && p.owned.includes(r.id))
  const active = specialties.filter(item => p.specialties.includes(item.id))
  const hullBonus = active.reduce((sum, item) => sum + (item.hull ?? 0), 0)
  const hp = Math.round(player.maxHp * (1 + p.levels.hull / 10 + (part?.hull ?? 0) + hullBonus))
  const key = designKey(design, player.templateId)
  const crew = crewLevel(p.career?.records.find(r => r.key === key))
  const equipment = stats?.systems ?? systemRatings(design?.components ?? player.designLayout?.structures ?? [])
  const systems = commandedSystems(equipment, p.totalScore)
  // Design turn rate includes weight and steering, in milliradians per tick.
  const turnRate = stats ? stats.turnRate / 1000 : player.turnRate * (1 + systems.steering / 200)
  const baseReload = 1 + p.levels.reload / 10 + systems.reload / 200 + (part?.reload ?? 0) + (crew - 1) * .02
  const weapons = player.weapons.map(w => {
    const tech = active.find(item => item.weapon === w.type)
    const mainGunBonus = w.type === 'gun' && !specialWeaponStats.has(w.id) && ballisticProfile(w.id) ? systems.mainGunReload / 100 : 0
    const reloadRate = baseReload + mainGunBonus + (tech?.reload ?? 0)
    const gun = w.type === 'gun' || w.type === 'secondary'
    const warhead = w.type === 'torpedo' || w.type === 'missile'
    const damageRate = 1 + (gun ? p.levels.guns / 10 : 0) + (part?.damage ?? 0) +
      (gun ? part?.guns ?? 0 : 0) + (warhead ? part?.warhead ?? 0 : 0) + (tech?.damage ?? 0)
    const extra = Math.round(w.maxAmmo * systems.ammunition / 200)
    return { ...w, reloadRate, damageRate, ammo: w.ammo + extra, maxAmmo: w.maxAmmo + extra }
  })
  entities.set(player.id, applyRefits({ ...player, hp, maxHp: hp, weapons,
    systems, barrier: systems.barrier,
    turnRate: turnRate * (1 + (part?.turn ?? 0)),
    detectionRange: player.detectionRange * (1 + (part?.detection ?? 0)),
  }, activeRefits(p.equipment, p.refits)))
  const mode = difficultyOf(p)
  for (const ship of entities.values()) {
    if (ship.kind !== 'ship' || ship.team !== 'enemy') continue
    entities.set(ship.id, balanceEnemy(ship, state.stage, p.laps, threat[mode] * approachFirepower[state.approachRoute ?? 'standard']))
  }
  const escorts = mode === 'solo' ? [] : eligibleEscorts(p, p.escorts)
  const bonusSeed = p.laps > 0 ? p.laps * 1009 + (p.career?.victories ?? 0) : undefined
  const fleet = deployEscorts({ ...state, entities, bonusSeed, weather: mode === 'night' ? 'night' : state.weather }, escorts)
  return applyGameLevel(fleet, p.gameLevel ?? 'normal')
}
