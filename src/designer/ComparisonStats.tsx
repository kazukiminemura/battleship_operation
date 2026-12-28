import { gunSpreadMeters, blastBounds, displayedSpeedMps, researchWeapon, speedLabel, systemRows } from './research-stats'
import { partRatings, radarDetectionRange, sonarDetectionRange } from '../game/data/system-ratings'
import { TICKS_PER_SECOND } from '../game/simulation/ticker'
import { mountedWeight, type HLGPartDefinition } from './hlg-system'
import { armamentPrice } from './armament-cost'
import { footprintLabel } from './PartDrawing'
import { useInstalled } from './EquipmentComparison'
import { comparedNumber, comparedRange } from './performance-delta'

interface Props {
  part: HLGPartDefinition
  peers: HLGPartDefinition[]
  spreadBarrels?: number
}

export function ComparisonStats({ part, peers, spreadBarrels }: Props) {
  const installed = useInstalled(part)
  const base = installed?.part
  const reference = base && !part.type && <small className="sd-reference">比較元　{base.name}</small>
  function stat(name: string, read: (p: HLGPartDefinition, barrels?: number) => number | undefined, unit = '', lower = false, lowerBound?: (p: HLGPartDefinition) => number) {
    const value = read(part, spreadBarrels)
    if (value === undefined) return null
    const values = peers.map(p => p === part ? value : read(p, spreadBarrels)).filter(v => v !== undefined)
    const min = Math.min(...values)
    const max = Math.max(...values)
    const best = min !== max && value === (lower ? min : max)
    const previous = base && read(base, installed.barrels)
    return <span>{name}<i data-best={best}>{best && <em>★</em>}
      {lowerBound ? comparedRange([lowerBound(part), value], base && previous !== undefined ? [lowerBound(base), previous] : undefined)
        : comparedNumber(value, previous, value + unit, lower)}
    </i></span>
  }
  const area = (p: HLGPartDefinition) => p.footprint.w * p.footprint.h
  const size = <span>占有マス{comparedNumber(area(part), base && area(base),
    footprintLabel(part), true)}</span>
  if (part.engineType || part.category === 'funnel') {
    return <div className="sd-national-stats">
      {reference}
      {part.category === 'funnel' ? stat('排煙能力', p => p.provides?.smokeExhaust) : <>
        {stat(part.engineType === 'turbine' ? '推進' : '出力', p => p.provides?.power)}
        {part.engineType === 'turbine'
          ? stat('出力要求', p => p.requires?.power, '', true)
          : part.engineType === 'nuclear' ? <span>煙突<b>不要</b></span>
          : stat('排煙要求', p => p.requires?.funnelCapacity ?? 0, '', true)}
        {part.engineType === 'gas' && <span>主缶・主機<b>兼用</b></span>}
        {part.engineType === 'nuclear' && <span>蒸気タービン<b>必須</b></span>}
      </>}
      {stat('重量', p => p.weight, ' t', true)}
      {size}
    </div>
  }
  if (part.category === 'weapon') {
    const config = researchWeapon(part)!
    const old = base && researchWeapon(base)
    const speed = displayedSpeedMps(part, config)
    const previous = base && old && speedLabel(old) === speedLabel(config) ? displayedSpeedMps(base, old) : undefined
    const blast = blastBounds(part, config)
    return <div className="sd-national-stats">
      {stat('攻撃力', p => researchWeapon(p)!.damageMax, '', false, p => researchWeapon(p)!.damageMin)}
      {stat('射程', p => researchWeapon(p)!.maxRange)}
      {stat('散布界', gunSpreadMeters, 'm', true)}
      <span>{speedLabel(config)}{speed == null ? <b>瞬着</b> : comparedNumber(speed, previous, speed + ' m/s')}</span>
      {part.weaponFamily === '機銃'
        ? stat('同時発射', (p, count) => count ?? p.barrels, '発')
        : <span>爆風半径{blast ? comparedRange(blast, base && blastBounds(base, old)) : <b>—</b>}</span>}
      {stat('装填', p => +(researchWeapon(p)!.cooldown / TICKS_PER_SECOND).toFixed(2), '秒', true)}
      {stat('重量', mountedWeight, ' t', true)}
      {stat('単価', armamentPrice, '', true)}
    </div>
  }
  const ratings = partRatings(part.partId)
  const old = base && partRatings(base.partId)
  const radarKm = (n: number) => +(radarDetectionRange(n) / 1000).toFixed(1)
  return <div className="sd-national-stats">
    {reference}
    {systemRows(ratings).map(row => <span className="sd-rating" key={row.key}>
      {row.label}{comparedNumber(row.value, old?.[row.key], row.bonus)}
    </span>)}
    {ratings.sonar && stat('音探単体', p => {
      const sonar = partRatings(p.partId).sonar
      return sonar && sonarDetectionRange(sonar)
    }, 'm')}
    {ratings.radar && <span>電探単体・晴天最大{comparedNumber(radarKm(ratings.radar), old?.radar && radarKm(old.radar), radarKm(ratings.radar).toFixed(1) + 'km')}</span>}
    {stat('重量', p => p.weight, ' t', true)}
    {part.category === 'aux' && stat('単価', armamentPrice, '', true)}
    {part.category === 'aux' && stat('必要電力', p => p.requires?.power ?? 0, '', true)}
    {part.category === 'bridge' && size}
  </div>
}
