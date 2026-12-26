import { enemyClasses } from '../data/enemy-formation'
import { approachStage } from '../data/approach'
import type { HLGDesign } from '../../designer/hlg-system'
import { naturalCoastline } from '../data/coastlines'
import { campaignStages } from '../data/campaign-stages'
import type { StageDefinition } from '../data/masterdata'
import { WEAPON_SHOP } from '../data/weapon-shop'
import { SeededRandom } from '../simulation/random'
import type { CombatState, ShipEntity } from '../simulation/types'
import type { CampaignProgress } from './progress'

export type Difficulty = 'normal' | 'solo' | 'elite' | 'night'
export interface ServiceRecord {
  key: string
  hull: string
  sorties: number
  victories: number
  kills: number
  bosses: number
  escapes: number
}
export interface Career {
  difficulty: Difficulty
  victories: number
  scrap: number
  plans: number
  nightWins: number[]
  records: ServiceRecord[]
  weapons: string[]
  enemies: string[]
}
export const newCareer = (): Career => ({
  difficulty: 'normal', victories: 0, scrap: 0, plans: 0, nightWins: [], records: [], weapons: [], enemies: [],
})
export const enemies = [
  { id: 'hull.enemy.boat', name: '高速ボート', loot: 'boost' },
  { id: 'hull.enemy.patrol', name: '哨戒艇', loot: 'boost' },
  { id: 'hull.enemy.transport', name: '輸送船', loot: 'jackets' },
  { id: 'hull.enemy.destroyer.basic', name: '駆逐艦', loot: 'boost' },
  { id: 'hull.cruiser.basic', name: '巡洋艦', loot: 'jackets' },
  ...enemyClasses.map(({ templateId, label, debut, group }) => ({
    id: templateId, name: label, debut,
    loot: group === 'screen' ? 'boost' : 'jackets',
  })),
  { id: 'hull.enemy.boss.dreadnought', name: '弩級旗艦', loot: 'warhead-control' },
  ...['疾風', '天蓋', '大和城'].map(id => ({ id, name: id, loot: 'warhead-control' })),
]
export const prototypes = [
  { id: 'prototype', name: '試製二段徹甲弾', detail: '主砲・副砲威力 ＋45%', guns: .45, scrap: 12, plans: 2 },
  { id: 'wake-drive', name: '試製雷撃機関', detail: '魚雷・ミサイル威力 ＋60%・旋回速度 ＋35%', warhead: .6, turn: .35, scrap: 24, plans: 1 },
  { id: 'relay-array', name: '試製広域管制塔', detail: '夜間索敵範囲 ＋70%・装填速度 ＋25%', detection: .7, reload: .25, scrap: 36, plans: 3 },
]
export const salvage = [
  { id: 'boost', name: '高速操舵機', detail: '旋回速度 ＋25%', turn: .25 },
  { id: 'jackets', name: '耐圧防壁', detail: '最大耐久 ＋15%・旋回速度 ＋12%', hull: .15, turn: .12 },
  { id: 'warhead-control', name: '遠隔信管', detail: '魚雷・ミサイル威力 ＋70%', warhead: .7 },
  ...prototypes,
  { id: 'night-sight', name: '夜光照準器', detail: '夜間索敵範囲 ＋40%・全兵装威力 ＋25%', detection: .4, damage: .25 },
]
export const nightTarget = 3

export function developPrototype(p: CampaignProgress, id = 'prototype'): CampaignProgress {
  const c = p.career
  const part = prototypes.find(item => item.id === id)
  if (!c || !part || c.scrap < part.scrap || c.plans < part.plans || p.owned.includes(id)) return p
  return { ...p, owned: [...p.owned, id], career: {
    ...c, scrap: c.scrap - part.scrap, plans: c.plans - part.plans,
  } }
}

export function difficultyOf(p: CampaignProgress) {
  const mode = p.career?.difficulty
  return mode === 'solo' || mode === 'elite' || (mode === 'night' && p.laps > 0) ? mode : 'normal'
}
// Keep story progress and records in sync, including the night route.
const nightStages = campaignStages.map((stage): StageDefinition => {
  if (stage.stage !== 1) return { ...stage, weather: 'night' }
  const reefs = [2100, 4400].map((x, index) => {
    const land = { id: 'night.reef.' + index, x, y: 8100, rx: 690, ry: 1220 }
    return { ...land, points: naturalCoastline(land, index, .56) }
  })
  return {
    ...stage, opening: undefined, weather: 'night', name: '双礁水道', destroyers: 6, cruisers: 2,
    approach: '双礁水道。狭い水道を抜け、北の巡洋艦を叩け。',
    deployment: { x: 3200, y: 10100, angle: -Math.PI / 2 },
    patrols: [[3200, 8850], [3300, 7350], [2780, 6520], [3900, 6280],
      [1460, 6440], [4700, 5810], [2660, 5740], [3550, 5100]],
    mapObstacles: [...stage.mapObstacles, ...reefs],
  }
})

export function sortieStage(p: CampaignProgress, stage: number) {
  const chart = (difficultyOf(p) === 'night' ? nightStages : campaignStages)[stage - 1]!
  return approachStage(chart, p.approach ?? 'standard')
}

export const threat = { normal: 1, solo: 1, elite: 1.25, night: 1.4 }
export const payout = { normal: 1, solo: 1.5, elite: 1.3, night: 1.6 }

// Stable across save slots, fresh component instance IDs and insertion order.
export function designKey(design: HLGDesign | null | undefined, hull: string) {
  if (!design) return hull
  const { belt, deck, bulkhead } = design.armorPlan
  const parts = design.components.map(c => [c.partId, c.cell.c, c.cell.r, c.rotation, c.barrels ?? 1,
    c.weaponSlot ?? '-', c.mountHeight ?? 0].join(':')).sort()
  let hash = 2166136261
  for (const ch of [belt, deck, bulkhead, ...parts].join('|')) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619)
  return hull + '#' + (hash >>> 0).toString(16).padStart(8, '0')
}

export function crewLevel(record?: ServiceRecord) {
  return Math.min(5, 1 + Math.floor((record?.victories ?? 0) / 3))
}

export function medals(record: ServiceRecord) {
  return [record.escapes > 0 && '不沈艦', record.kills >= 30 && '武勲艦', record.bosses > 0 && '巨艦狩り',
    record.victories >= 12 && '歴戦の艦'].filter(Boolean).join('・')
}

export function recordBattle(p: CampaignProgress, state: CombatState, design: HLGDesign | null | undefined, seed: number) {
  const player = state.entities.get('ship.player')
  if (player?.kind !== 'ship') return
  const c = p.career ?? newCareer()
  const won = state.missionResult === 'completed'
  const wrecks = [...state.entities.values()].filter((s): s is ShipEntity => s.kind === 'ship' && s.team === 'enemy' && s.destroyed)
  const bosses = wrecks.filter(s => s.superweapon).length
  const key = designKey(design, player.templateId)
  const old = c.records.find(r => r.key === key)
  const record: ServiceRecord = {
    key, hull: player.templateId, sorties: (old?.sorties ?? 0) + 1,
    victories: (old?.victories ?? 0) + Number(won), kills: (old?.kills ?? 0) + wrecks.length,
    bosses: (old?.bosses ?? 0) + bosses, escapes: (old?.escapes ?? 0) + Number(won && player.hp > 0 && player.hp <= player.maxHp * .2),
  }
  const mode = difficultyOf(p)
  const loot = new SeededRandom(seed ^ Math.imul(c.victories + 1, 1009))
  const found = new Set<string>()
  const discovered = new Set(c.enemies)
  for (const ship of wrecks) {
    const entry = enemies.find(e => e.id === (ship.superweapon ?? ship.templateId))
    if (!entry) continue
    discovered.add(entry.id)
    if (won && !p.owned.includes(entry.loot) && loot.next() < (mode === 'normal' ? .04 : .08)) found.add(entry.loot)
  }
  const scrap = won ? wrecks.length : 0
  const plans = won ? bosses : 0
  const nightWins = new Set(c.nightWins)
  if (won && mode === 'night') nightWins.add(state.stage)
  if (nightWins.size >= nightTarget && !p.owned.includes('night-sight')) found.add('night-sight')
  const used = new Set([...c.weapons, ...player.weapons.map(w => w.id)])
  const career: Career = {
    ...c, victories: c.victories + Number(won), scrap: c.scrap + scrap, plans: c.plans + plans,
    nightWins: [...nightWins], enemies: [...discovered], weapons: WEAPON_SHOP.filter(w => used.has(w.id)).map(w => w.id),
    records: [record, ...c.records.filter(r => r.key !== key)],
  }
  const report = ['乗員Lv.' + crewLevel(record), scrap && '部品+' + scrap, plans && '設計図+' + plans,
    found.size && 'レア+' + found.size].filter(Boolean).join('　')
  return { career, found: [...found], report }
}
