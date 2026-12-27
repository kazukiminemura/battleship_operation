import { researchBlast, researchSpeed, researchWeapon, speedLabel, systemRows } from './research-stats'
import { partRatings, radarDetectionRange, sonarDetectionRange } from '../game/data/system-ratings'
import { TICKS_PER_SECOND } from '../game/simulation/ticker'
import type { HLGPartDefinition } from './hlg-system'
import { footprintLabel } from './PartDrawing'

interface Props {
  part: HLGPartDefinition
  peers: HLGPartDefinition[]
}

export function ComparisonStats({ part, peers }: Props) {
  function stat(name: string, read: (p: HLGPartDefinition) => number, unit = '', lower = false, prefix = '') {
    const values = peers.map(read)
    const value = read(part)
    const best = Math.min(...values) !== Math.max(...values) &&
      value === (lower ? Math.min(...values) : Math.max(...values))
    return <span>{name}<b data-best={best}>{best && <em>★</em>}{prefix}{value}{unit}</b></span>
  }
  if (part.engineType || part.category === 'funnel') {
    const standalone = part.engineType === 'gas' || part.engineType === 'nuclear'
    return <div className="sd-national-stats">
      {part.category === 'funnel' ? <span>排煙能力<b>{part.provides?.smokeExhaust}</b></span> : <>
        <span>{part.engineType === 'turbine' ? '推進' : '出力'}<b>+{part.provides?.power}</b></span>
        {part.engineType === 'turbine'
          ? <span>出力要求<b>{part.requires?.power}</b></span>
          : <span>排煙要求<b>{part.requires?.funnelCapacity ?? 0}</b></span>}
        {standalone && <span>主缶・主機<b>兼用</b></span>}
      </>}
      <span>重量<b>{part.weight} t</b></span>
      <span>占有マス<b>{part.category === 'funnel' ? footprintLabel(part) : `${part.footprint.w} × ${part.footprint.h}`}</b></span>
    </div>
  }
  if (part.category === 'weapon') {
    const config = researchWeapon(part)!
    return <div className="sd-national-stats">
      {stat('攻撃力', p => researchWeapon(p)!.damageMax, '', false,
        config.damageMin === config.damageMax ? '' : config.damageMin + '〜')}
      {stat('射程', p => researchWeapon(p)!.maxRange)}
      <span>{speedLabel(config)}<b>{researchSpeed(part, config)}</b></span>
      {part.weaponFamily === '機銃'
        ? <span>同時発射<b>{part.barrels}発</b></span>
        : <span>爆風半径<b>{researchBlast(part) ?? '—'}</b></span>}
      {stat('装填', p => +(researchWeapon(p)!.cooldown / TICKS_PER_SECOND).toFixed(2), '秒', true)}
      {stat('重量', p => p.weight, ' t', true)}
    </div>
  }
  const ratings = partRatings(part.partId)
  return <div className="sd-national-stats">
    {systemRows(ratings).map(row => <span className="sd-rating" key={row.key}>
      {row.label}<b>{row.bonus}</b>
    </span>)}
    {ratings.sonar && <span>音探単体<b>{sonarDetectionRange(ratings.sonar)}m</b></span>}
    {ratings.radar && <span>電探単体・晴天最大<b>{(radarDetectionRange(ratings.radar) / 1000).toFixed(1)}km</b></span>}
    {stat('重量', p => p.weight, ' t', true)}
    {part.category === 'aux' && stat('必要電力', p => p.requires?.power ?? 0, '', true)}
    {part.category === 'bridge' && <span>占有マス<b>{footprintLabel(part)}</b></span>}
  </div>
}
