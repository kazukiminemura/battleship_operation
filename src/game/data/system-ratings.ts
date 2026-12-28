import type { WeatherCondition } from '../simulation/types'
import { commandDelaySeconds } from '../simulation/command-delay'
import { bridgeModels, equipmentSeries } from './equipment-series'

export const systemLabels = {
  command: '指揮能力', accuracy: '射撃精度', concentration: '射撃集中度',
  dispersionArea: '散布界縮小率',
  sonar: '水中索敵', radar: 'レーダー性能', electronic: '電子戦能力',
  aaControl: '対空管制', fireControl: '消火能力', pumping: '排水能力',
  reload: '装填能力', mainGunReload: '主砲装填能力', ammunition: '弾薬搭載能力', stealth: '隠密性能',
  steering: '操舵性能', acceleration: '加速性能', barrier: '防壁耐久値',
}
type SystemKey = keyof typeof systemLabels
export type SystemRatings = Record<SystemKey, number>
export const systemKeys = Object.keys(systemLabels) as SystemKey[]

const fireDelayRates = [10, 20, 27, 35, 42, 48, 54, 60, 66] as const

export function systemLimit(key: SystemKey) {
  return key === 'dispersionArea' ? Math.max(...fireDelayRates) : 100
}

export const missileDetectionRange = (radar: number) => 600 + 24 * radar
export const sonarDetectionRange = (sonar: number) => sonar * 30
// Interpolate combined ratings between I (10 km), β (31 km) and γ (35 km).
export function radarDetectionRange(radar: number, weather: WeatherCondition = 'clear') {
  const points = Math.max(0, Math.min(systemLimit('radar'), radar))
  const metres = points <= 20 ? points * 500
    : points <= 90 ? 10_000 + (points - 20) * 300 : 31_000 + (points - 90) * 400
  return weather === 'rain' ? metres * 0.8 : metres
}
export const radarSpreadReduction = (radar: number) => .4 * radar / 100

export function systemEffect(key: SystemKey, points = systemLimit(key)): string {
  const half = points / 2
  switch (key) {
    case 'command': return `僚艦の隊形修正時間と砲の散布角を${half}%縮小。自艦の装填後の自動射撃待ち ${commandDelaySeconds(points).toFixed(2)}秒`
    case 'accuracy': return `砲の散布角を${half}%縮小`
    case 'concentration': return `連装・複数砲座の散布角をさらに${half}%縮小`
    case 'dispersionArea': return `砲の散布界面積を${points}%縮小（最高値のみ有効）`
    case 'sonar': return `潜航中の敵艦を探知。接近する敵魚雷を${sonarDetectionRange(points).toLocaleString('ja-JP')}m以内で警告`
    case 'radar': return `晴天・夜間は最大${radarDetectionRange(points) / 1000}km、雨天は最大${radarDetectionRange(points, 'rain') / 1000}km。小型艇40%、駆逐艦70%、巡洋艦85%、戦艦・空母100%。捕捉で自動射撃。敵ミサイルを最大${missileDetectionRange(points).toLocaleString('ja-JP')}mで探知。遠距離の砲の散布角を最大${Math.round(radarSpreadReduction(points) * 100)}%縮小（妨害中を除く）`
    case 'electronic': return `自艦を狙う敵ミサイルの照準誤差+${points}%`
    case 'aaControl': return `対空迎撃の命中判定半径+${half}%`
    case 'fireControl': return `消火速度+${points}%`
    case 'pumping': return `排水速度+${points}%`
    case 'reload': return `装填速度+${half}%`
    case 'mainGunReload': return `通常主砲の装填速度にさらに+${points}%`
    case 'ammunition': return `最大弾数+${half}%（四捨五入）`
    case 'stealth': return `敵艦に発見される距離を${half}%短縮`
    case 'steering': return `旋回速度+${half}%`
    case 'acceleration': return `加減速+${points}%`
    case 'barrier': return `装甲軽減後の被害を合計${points} HP吸収（再生なし）`
  }
}

type Bonus = Partial<SystemRatings>
const ratings = new Map<string, Bonus>()

// Each mark interpolates from the first model to the final model, inclusive.
function register(id: string, initial: Bonus, final = initial) {
  const models = equipmentSeries(id)
  if (!models.length) ratings.set(id, initial)
  models.forEach((model, index) => {
    const bonus: Bonus = {}
    for (const key of systemKeys) {
      const start = initial[key]
      if (start === undefined) continue
      const value = Math.round(start + ((final[key] ?? start) - start) * index / Math.max(1, models.length - 1))
      if (value) bonus[key] = value
    }
    ratings.set(model.id, bonus)
  })
}

for (const [index, hull] of ['dd', 'ca', 'bb'].entries()) {
  register('part.bridge.' + hull, { command: (index + 1) * 10, ...(index && { aaControl: index * 5 }) })
}
for (const bridge of bridgeModels) {
  const command = 12 + 8 * bridge.command
  const aaControl = 5 * bridge.aaControl
  register(bridge.partId, { command, aaControl }, { command: command + 20, aaControl: aaControl + 10 })
}

register('part.aux.acoustic', { sonar: 20 }, { sonar: 90 })
register('part.aux.radar', { radar: 20, aaControl: 5 }, { radar: 90, aaControl: 12 })
register('part.aux.gravity-field', { barrier: 40, electronic: 10 }, { barrier: 100, electronic: 50 })
register('part.aux.mystery', { command: 15, stealth: 10 }, { command: 65, stealth: 60 })
register('part.aux.mystery-drive', { acceleration: 70, steering: 25 }, { acceleration: 100, steering: 50 })
register('part.aux.aegis-basic', { aaControl: 35, radar: 10 }, { aaControl: 65, radar: 25 })
register('part.aux.charm', { barrier: 50 })
register('part.aux.surprise', { stealth: 30, reload: 20 })
register('part.aux.bargain', { ammunition: 30 }, { ammunition: 60 })
register('part.aux.fake-results', { command: 50 })
register('part.aux.drain', { electronic: 75 })
register('part.aux.acceleration', { acceleration: 90 })
register('part.aux.fire-director', { accuracy: 50, aaControl: 30 })
register('part.aux.explosive', { concentration: 50 })
register('part.aux.radio-sight', { accuracy: 20, aaControl: 5 }, { accuracy: 60, aaControl: 15 })
// One combined unit replaces both mark V sensors without losing detection range.
register('part.aux.sonar', { sonar: 60, radar: 60 }, { sonar: 100, radar: 100 })
equipmentSeries('part.aux.fire-delay').forEach((model, index) => {
  ratings.set(model.id, { dispersionArea: fireDelayRates[index] })
})
register('part.aux.convergence', { concentration: 30, accuracy: 10 }, { concentration: 80, accuracy: 30 })
register('part.aux.autoload.gamma', { reload: 20, mainGunReload: 10 }, { reload: 60, mainGunReload: 90 })
register('part.aux.damage-control', { fireControl: 30 }, { fireControl: 100 })
register('part.aux.flood-control', { pumping: 30 }, { pumping: 100 })
register('part.aux.radio-jammer', { electronic: 30 }, { electronic: 100 })
register('part.aux.em-barrier', { barrier: 30 }, { barrier: 100 })
register('part.aux.ammo-magazine', { ammunition: 60 })
register('part.aux.burst-control', { reload: 25, concentration: 40 })
register('part.aux.auto-loader', { reload: 40, ammunition: 20 })
register('part.aux.infinite-loader', { reload: 70, ammunition: 80 })
register('part.aux.fantasy-radar', { radar: 60, accuracy: 20 })
register('part.aux.satellite-vision', { radar: 80, accuracy: 30 })
register('part.aux.perfect-aim', { accuracy: 80, concentration: 20 })
register('part.aux.gravity-stabilizer', { concentration: 50, steering: 20 })
register('part.aux.steering', { steering: 80 })
register('part.aux.thruster', { acceleration: 100, steering: 20 })
register('part.aux.optical-camo', { stealth: 100 })
register('part.aux.aegis', { aaControl: 80, radar: 30 })

export function partRatings(partId: string): Bonus {
  return ratings.get(partId.startsWith('part.bridge.') ? partId.replace(/\.aa$/, '') : partId) ?? {}
}

export function systemRatings(components: readonly { partId: string }[]): SystemRatings {
  const total = Object.fromEntries(systemKeys.map(key => [key, 0])) as SystemRatings
  for (const { partId } of components) {
    const bonus = partRatings(partId)
    for (const key of systemKeys) {
      const value = bonus[key]
      if (value === undefined) continue
      total[key] = key === 'dispersionArea' ? Math.max(total[key], value) : Math.min(systemLimit(key), total[key] + value)
    }
  }
  return total
}
