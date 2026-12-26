import { batterySpec } from '../data/coastal-battery'
import type { CombatState } from '../simulation/types'

export const gameLevels = {
  easy:   { label: '爽快', hp: .65, attack: .65, speed: .8 },
  normal: { label: '通常', hp: 1, attack: 1, speed: 1 },
  threat: { label: '脅威', hp: 1.4, attack: 1.3, speed: 1.15 },
} as const

export type GameLevel = keyof typeof gameLevels

// Select once per sortie, after campaign, route and lap adjustments.
export function applyGameLevel(state: CombatState, level: GameLevel): CombatState {
  if (level === 'normal' || state.enemyModifiers) return state
  const { hp, attack, speed } = gameLevels[level]
  const entities = new Map(state.entities)
  for (const e of state.entities.values()) {
    if (!('team' in e) || e.team !== 'enemy') continue
    if (e.kind === 'building' && !batterySpec(e.templateId)) continue
    const maxHp = Math.max(1, Math.round(e.maxHp * hp))
    const health = { maxHp, hp: maxHp * (e.hp / e.maxHp) }
    if (e.kind === 'ship') {
      const weapons = e.weapons.map(w => ({ ...w, damageRate: (w.damageRate ?? 1) * attack }))
      entities.set(e.id, { ...e, ...health, maxSpeed: e.maxSpeed * speed, weapons })
    } else {
      entities.set(e.id, { ...e, ...health })
    }
  }
  return { ...state, entities, enemyModifiers: { hp, attack, speed } }
}
