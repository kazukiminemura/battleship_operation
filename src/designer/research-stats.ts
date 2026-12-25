import { traceFor } from '../game/data/extended-weapons'
import { partRatings, systemEffect, systemLabels, type SystemRatings } from '../game/data/system-ratings'
import { blastRadius } from '../game/simulation/projectile-blast'
import { TICKS_PER_SECOND } from '../game/simulation/ticker'
import { getWeaponConfig } from '../game/simulation/weapon-strategies'
import type { HLGPartDefinition } from './hlg-system'

function range(min: number, max: number) {
  return min === max ? String(min) : min + '〜' + max
}

export function researchWeapon(part: HLGPartDefinition) {
  const id = part.partId.slice('part.weapon.'.length)
  return part.type ? getWeaponConfig(id, part.type) : undefined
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
  const config = researchWeapon(part)
  if (!config || part.type === 'aa' || traceFor(part.partId.slice('part.weapon.'.length))) return
  return range(Math.round(blastRadius(config.damageMin)), Math.round(blastRadius(config.damageMax)))
}

export function systemRows(ratings: Partial<SystemRatings>) {
  return (Object.keys(ratings) as Array<keyof SystemRatings>).map(key => ({
    key, label: systemLabels[key], value: ratings[key]!, effect: systemEffect(key),
  }))
}

export function researchDetails(part: HLGPartDefinition) {
  const config = researchWeapon(part)
  if (!config) {
    return [
      ...systemRows(partRatings(part.partId)).map(row => row.label + ' +' + row.value),
      part.requires?.power && '必要電力 ' + part.requires.power,
    ].filter(Boolean).join('　')
  }
  const blast = researchBlast(part)
  return [
    researchSummary([part]),
    '装填 ' + +(config.cooldown / TICKS_PER_SECOND).toFixed(2) + '秒',
    blast && '爆風半径 ' + blast,
  ].filter(Boolean).join('　')
}
