import { traceFor } from '../game/data/extended-weapons'
import { partRatings, systemEffect, systemLabels, systemLimit, type SystemRatings } from '../game/data/system-ratings'
import { blastRadius } from '../game/simulation/projectile-blast'
import { depthChargeRadius } from '../game/simulation/depth-charge'
import { TICKS_PER_SECOND } from '../game/simulation/ticker'
import { getWeaponConfig, projectileSpeedMps, type WeaponConfig } from '../game/simulation/weapon-strategies'
import type { HLGPartDefinition } from './hlg-system'

function range(min: number, max: number) {
  return min === max ? String(min) : min + '〜' + max
}

export function researchWeapon(part: HLGPartDefinition) {
  const id = part.partId.slice('part.weapon.'.length)
  return part.type ? getWeaponConfig(id, part.type) : undefined
}

export function speedLabel(config: WeaponConfig) {
  return config.muzzleMps === undefined ? '弾速' : '初速'
}

export function researchSpeed(part: HLGPartDefinition, config: WeaponConfig) {
  const speed = config.muzzleMps ?? projectileSpeedMps(part.partId.slice('part.weapon.'.length), config)
  return speed === null ? '瞬着' : speed + ' m/s'
}

export function researchSummary(parts: HLGPartDefinition[]) {
  const configs = parts.flatMap(part => researchWeapon(part) ?? [])
  if (!configs.length) {
    const weights = parts.map(p => p.weight)
    return '重量 ' + range(Math.min(...weights), Math.max(...weights)) + ' t'
  }
  const damage = range(Math.min(...configs.map(c => c.damageMin)), Math.max(...configs.map(c => c.damageMax)))
  const reach = configs.map(c => c.maxRange)
  return '攻撃力 ' + damage + '　射程 ' + range(Math.min(...reach), Math.max(...reach))
}

export function researchBlast(part: HLGPartDefinition) {
  const radius = depthChargeRadius(part.partId.slice('part.weapon.'.length))
  if (radius) return String(radius)
  const config = researchWeapon(part)
  if (!config || part.type === 'aa' || traceFor(part.partId.slice('part.weapon.'.length))) return
  return range(Math.round(blastRadius(config.damageMin)), Math.round(blastRadius(config.damageMax)))
}

export function systemRows(ratings: Partial<SystemRatings>) {
  return (Object.keys(ratings) as Array<keyof SystemRatings>).map(key => {
    const value = ratings[key] ?? 0
    const limit = systemLimit(key)
    const effect = systemEffect(key)
    const percent = key === 'dispersionArea'
    return {
      key, label: systemLabels[key], value, limit,
      bonus: percent ? `${value}%` : `+${value}`,
      total: percent ? `${value}% / ${limit}%` : `${value} / ${limit}`,
      maximum: percent ? `最大で${effect}` : `${limit}で${effect}`,
    }
  })
}

export function researchDetails(part: HLGPartDefinition) {
  const config = researchWeapon(part)
  if (!config) {
    return [
      ...systemRows(partRatings(part.partId)).map(row => `${row.label} ${row.bonus}`),
      part.requires?.power && '必要電力 ' + part.requires.power,
    ].filter(Boolean).join('　')
  }
  const blast = researchBlast(part)
  return [
    researchSummary([part]),
    speedLabel(config) + ' ' + researchSpeed(part, config),
    '装填 ' + +(config.cooldown / TICKS_PER_SECOND).toFixed(2) + '秒',
    blast && '爆風半径 ' + blast,
  ].filter(Boolean).join('　')
}
