import { nominalGunSpread } from '../game/simulation/weapons'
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

function weaponId(part: HLGPartDefinition) {
  return part.partId.slice('part.weapon.'.length)
}

export function researchWeapon(part: HLGPartDefinition) {
  return part.type ? getWeaponConfig(weaponId(part), part.type) : undefined
}

export function gunSpreadMeters(part: HLGPartDefinition, barrels = part.barrels ?? 1) {
  if (part.type !== 'gun' && part.type !== 'secondary') return
  const width = nominalGunSpread(weaponId(part), part.type, barrels)
  return width === undefined ? undefined : Number(width.toFixed(1))
}

export function speedLabel(config: WeaponConfig) {
  return config.muzzleMps === undefined ? '弾速' : '初速'
}

export function displayedSpeedMps(part: HLGPartDefinition, config: WeaponConfig) {
  return config.muzzleMps ?? projectileSpeedMps(weaponId(part), config)
}

export function blastBounds(part: HLGPartDefinition, config = researchWeapon(part)): [number, number] | undefined {
  const id = weaponId(part)
  const radius = depthChargeRadius(id)
  if (radius) return [radius, radius]
  if (!config || part.type === 'aa' || traceFor(id)) return
  return [Math.round(blastRadius(config.damageMin)), Math.round(blastRadius(config.damageMax))]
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

export function researchDetails(part: HLGPartDefinition, barrels?: number) {
  const config = researchWeapon(part)
  if (!config) {
    return [
      ...systemRows(partRatings(part.partId)).map(row => `${row.label} ${row.bonus}`),
      part.requires?.power && '必要電力 ' + part.requires.power,
    ].filter(Boolean).join('　')
  }
  const blast = blastBounds(part, config)
  const speed = displayedSpeedMps(part, config)
  const spread = gunSpreadMeters(part, barrels)
  return [
    '攻撃力 ' + range(config.damageMin, config.damageMax) + '　射程 ' + config.maxRange,
    speedLabel(config) + ' ' + (speed === null ? '瞬着' : speed + ' m/s'),
    '装填 ' + +(config.cooldown / TICKS_PER_SECOND).toFixed(2) + '秒',
    spread !== undefined && '散布界（1km） ' + spread + 'm',
    blast && '爆風半径 ' + range(...blast),
  ].filter(Boolean).join('　')
}
