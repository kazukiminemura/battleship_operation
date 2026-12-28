import { specialWeaponStats } from './special-weapon-stats'
// Families and size ranges informed by https://w.atwiki.jp/wsc3kai/pages/15.html
// Ranges use the references in docs/weapon-ranges.md. Prices and progression are game values.
import { weaponRange } from './weapon-range'
import { mainGunRange } from './main-gun-range'
import { gunSizes, gunReloadSeconds, machineGunSpeed, muzzleSpeedMps } from './gun-sizes'
import type { ShopWeapon } from './weapon-shop'
import type { WeaponConfig } from '../simulation/weapon-strategies'
import type { GunProfile } from '../simulation/gun-profiles'
import type { WeaponType } from '../simulation/types'
import { TICKS_PER_SECOND } from '../simulation/ticker'
import { laser, railgun } from './debug-batteries'

type Specification = ShopWeapon & {
  family: string
  config: WeaponConfig
  weight: number
  mountPower?: number
  barrels: number
  profile?: GunProfile
  trace?: 'beam' | 'rail'
}
const entries: Specification[] = []

type Options = (
  | { trace: 'beam' }
  | { trace?: 'rail'; speed: number }
  | { trace?: never; muzzleMps: number }
) & {
  mass: number
  barrels?: number
  profile?: GunProfile
  usage?: string
} & (
  | { power: number; reload: number; pricePower?: number }
  | { pricePower: number; ammoPerBarrel: number }
)

export function reloadTicks(seconds: number) {
  return Math.max(1, Math.round(seconds * TICKS_PER_SECOND))
}

export function shotConfig({ power, reload }: { power: number; reload: number }) {
  return {
    cooldown: reloadTicks(reload),
    damageMin: Math.max(1, Math.round(power * .85)),
    damageMax: Math.round(power * 1.15),
  }
}

export function projectileFlight(speed: number, maxRange: number) {
  return { speed, maxRange, lifetime: Math.ceil(maxRange / speed) }
}

export function gunFlight(muzzleMps: number, maxRange: number) {
  return { muzzleMps, ...projectileFlight(muzzleMps / TICKS_PER_SECOND, maxRange) }
}

function register(type: WeaponType, family: string, key: string, name: string, options: Options) {
  const id = 'weapon.' + type + '.' + key
  const range = options.profile ? mainGunRange(options.profile.caliber, options.profile.barrelLength) : weaponRange(id)
  if (range === undefined) throw new Error('Missing weapon range for ' + id)
  const { mass, profile, trace, usage, barrels = 1 } = options
  const stats = 'power' in options ? options : specialWeaponStats.get(id)
  if (!stats) throw new Error('Missing special weapon stats for ' + id)
  const { power, reload } = stats
  const special = 'ammoPerBarrel' in options
  const flight = options.trace === 'beam' ? projectileFlight(range, range)
    : 'muzzleMps' in options ? gunFlight(options.muzzleMps, range)
    : projectileFlight(options.speed, range)
  const weight = Math.round(mass)
  const cost = Math.round(100 + weight * .42 + (options.pricePower ?? power) * 3 + (trace ? 850 : 0))
  const shot = shotConfig(stats)
  entries.push({
    id, name, family, type, cost, barrels, weight, profile, trace,
    mountPower: special ? options.pricePower : undefined,
    desc: [usage, '威力 ' + power, '射程 ' + range, '装填 ' + +(shot.cooldown / TICKS_PER_SECOND).toFixed(2) + '秒'].filter(Boolean).join(' ／ '),
    minStage: Math.min(10, Math.ceil(cost / 360)),
    // Keep main-gun magazines tied to caliber, independent of reload tuning.
    ammo: (special ? options.ammoPerBarrel : Math.max(12, Math.ceil(profile ? 13000 / profile.caliber : 130 / reload))) * barrels,
    config: {
      ...flight, ...shot,
      hitRadius: type === 'aa' ? 16 : type === 'torpedo' ? 30 : 24,
      maxHeight: trace || type === 'torpedo' ? 0 : Math.round(range * .14),
    },
  })
}

for (const { mm, length, key, original } of gunSizes()) {
  if (original) continue
  const family = mm >= 560 ? '超大口径主砲' : mm >= 381 ? '大口径主砲' : mm >= 203 ? '中口径主砲' : '小口径主砲'
  const light = mm <= 127
  const pricePower = Math.round(mm * .32)
  register('gun', family, key, mm / 10 + 'cm ' + length + '口径砲', {
    muzzleMps: muzzleSpeedMps(mm, length), pricePower, power: light ? pricePower + (mm === 100 ? 4 : 3) : pricePower,
    reload: gunReloadSeconds(mm), mass: mm * mm * length / 6000, profile: { caliber: mm, barrelLength: length, shellType: 'AP' },
  })
}
register('secondary', '両用砲', '127mm.dual', '12.7cm 両用砲', {muzzleMps: muzzleSpeedMps(127), power: 31, reload: 5, mass: 210, barrels: 2})

for (const mm of [324,450,483,533,560,610,680,740,800,1000]) {
  for (const kind of ['standard','oxygen','guided']) {
    if (kind === 'standard' && (mm <= 533 || mm === 610)) continue
    if (kind === 'oxygen' && mm === 1000) continue
    const oxygen = kind === 'oxygen', guided = kind === 'guided'
    const family = oxygen ? '酸素魚雷' : guided ? '誘導魚雷' : '魚雷'
    register('torpedo', family, mm + 'mm.' + kind, mm / 10 + 'cm ' + family, {
      speed: oxygen ? 16 : guided ? 14 : 10, power: Math.round(mm * (oxygen ? .30 : .24)),
      reload: mm / 40, mass: mm * .6, barrels: 3,
    })
  }
}

// Additional barrels increase the salvo, while larger calibers trade weight for range and power.
for (const mm of [20, 25, 30]) {
  for (const [barrels, label] of [[2, '連装'], [3, '三連装'], [4, '四連装']] as const) {
    register('aa', '機銃', `machinegun.${mm}mm.${barrels}`, `${mm}mm ${label}機銃`, {
      speed: machineGunSpeed(mm), power: 7 + mm / 5,
      reload: 1 / 3, mass: 15 + mm * barrels * .75, barrels,
    })
  }
}

function automatic(family: string, key: string, sizes: number[], type: WeaponType, interval: number) {
  for (const mm of sizes) register(type, family, key + '.' + mm + 'mm', mm + 'mm ' + family, {
    ...(type === 'secondary' ? { muzzleMps: muzzleSpeedMps(mm) } : { speed: 42 }), power: Math.ceil(mm * .18),
    reload: interval + mm / 600, mass: 30 + mm * 2, barrels: mm < 90 ? 2 : 1,
  })
}
automatic('ガトリング砲', 'gatling', [102,127,152,356], 'secondary', .18)
automatic('バルカン砲', 'vulcan', [40], 'aa', .12)
automatic('機関砲', 'autocannon', [20,30,37,40], 'aa', .22)
automatic('全方位機関砲', 'allround', [15,20,25,40,57], 'aa', .15)
automatic('速射砲', 'rapid', [76,88,102,114,152], 'secondary', .38)
automatic('先進砲 AGS', 'ags', [178,203,228,254,280], 'secondary', .76)

for (const cm of [12,28,30,38,45,50,60,70,80]) {
  const barrels = cm === 12 ? 30 : cm === 28 ? 9 : 1
  register('missile', '噴進砲', 'rocket.' + cm + 'cm', cm + 'cm ' + (barrels > 1 ? barrels + '連装' : '') + '噴進砲', {
    speed: 30, power: cm * 3, reload: 5 + cm / 10, mass: 180 + cm * 5, barrels,
  })
}

function series(type: WeaponType, family: string, models: Record<string,string>, base: Options) {
  for (const [key, name] of Object.entries(models)) {
    register(type, family, key, name, base)
  }
}

series('missile', '垂直発射装置 VLS', {
  'vls.ship': '対艦ミサイルVLS', 'vls.multi': '多目的ミサイルVLS', 'vls.flare': '照明弾頭ミサイルVLS',
}, {speed: 28, power: 92, reload: 12, mass: 400, barrels: 4})
series('aa', '防空ミサイル', {
  'sam.vls': '対空ミサイルVLS', 'sam.dual': '複合防空ミサイル発射機', 'sam.launcher': '対空ミサイル発射機',
}, {speed: 55, power: 32, reload: 2, mass: 230, barrels: 2})
series('missile', 'ミサイル発射機', {
  'ssm.cluster': '多弾頭対艦ミサイル発射機', 'ssm.quad': '4連装ミサイル発射機', 'ssm.multi': '多目的ミサイル発射機',
}, {speed: 24, power: 86, reload: 9, mass: 330, barrels: 4})
register('missile', 'ミサイル発射機', 'ssm.twin', '2連装ミサイル発射機', {speed: 26, power: 110, reload: 7, mass: 260, barrels: 2})
series('missile', '噴進砲', {'rocket.cluster': '多弾頭噴進砲', 'cluster': '集束爆弾発射機'},
  {speed: 21, power: 58, reload: 8, mass: 310, barrels: 6})

register('torpedo', '爆雷', 'depth', '爆雷投射機',
  {speed: 10, power: 240, reload: 6, mass: 120, usage: '艦尾から投射。水中衝撃で潜水艦・海底基地を攻撃'})
register('torpedo', '対潜兵装', 'asw.guided', '対潜誘導魚雷',
  {speed: 12, power: 125, reload: 6, mass: 120, usage: '潜航中の潜水艦にも有効'})
register('torpedo', '爆雷', 'asw.depth', '噴進爆雷砲',
  {speed: 26, power: 260, reload: 8, mass: 140, usage: '前方に投射。水中衝撃で潜水艦・海底基地を攻撃'})
series('missile', '対潜兵装', {'asw.rocket': '対潜ロケット', 'asw.spread': '拡散対潜ロケット', 'asw.vls': '対潜ミサイルVLS', 'asw.missile': '対潜ミサイル発射機'},
  {speed: 32, power: 64, reload: 7, mass: 240, barrels: 3, usage: '潜航中の潜水艦にも有効'})
const mine = {speed: 8, power: 195, reload: 9, mass: 210}
register('torpedo', '機雷兵装', 'mine.contact', '触発機雷敷設魚雷', {...mine, usage: '着点を20秒封鎖'})
register('torpedo', '機雷兵装', 'mine.field', '機雷投射機', {...mine, power: 110, barrels: 3, usage: '3方向を20秒封鎖'})
register('torpedo', '機雷兵装', 'mine.guided', '誘導機雷投射機', {...mine, usage: '着点から半径75で感応・20秒'})
register('torpedo', '機雷兵装', 'mine.timer', '時限機雷投射機', {...mine, usage: '着点から4秒で爆発'})
series('aa', '囮発射機', {'chaff': 'チャフロケット発射機', 'decoy': '囮魚雷発射機'},
  {speed: 50, power: 6, reload: .65, mass: 65, barrels: 3, usage: '飛来弾の迎撃用'})

series('gun', '光学兵装', {
  laser: laser.name, 'laser.krypton': 'クリプトンレーザー', 'laser.electron': '電子励起レーザー',
  'laser.gas': 'ガスダイナミックレーザー', 'laser.x': 'X線レーザー', 'laser.triangle': '三角照射レーザー',
  'laser.ring': 'リングレーザー', 'laser.diffuse': '拡散リングレーザー', 'laser.focus': '集束リングレーザー',
}, {pricePower: 38, ammoPerBarrel: 82, mass: 950, trace: 'beam'})
series('gun', '粒子兵装', {
  'beam.force': '高出力照射砲', 'beam.plasma': 'プラズマ砲', 'beam.compressed': '圧縮プラズマ砲',
  'beam.antimatter': '反物質ビーム砲', 'beam.charged': '集束荷電粒子砲',
}, {speed: 145, pricePower: 195, ammoPerBarrel: 26, mass: 2400, trace: 'rail'})
series('gun', '特殊兵装', {
  railgun: railgun.name, 'rail.turret': '砲塔型レールガン', 'rail.orbital': '対宙レールガン',
}, {speed: 280, pricePower: 198, ammoPerBarrel: 41, mass: 2050, trace: 'rail'})
register('gun', '特殊兵装', 'coil.small', '小型レールガン', {speed: 180, pricePower: 85, ammoPerBarrel: 65, mass: 420, trace: 'rail'})
series('gun', '特殊兵装', {'gravity': '重力砲', 'photon': '光子榴弾砲'},
  {speed: 98, pricePower: 470, ammoPerBarrel: 12, mass: 4100, trace: 'rail'})
series('secondary', '特殊投射兵装', {'arrow': '連射弓砲'},
  {speed: 21, power: 16, reload: .24, mass: 90, usage: '近接攻撃用'})
register('secondary', '特殊投射兵装', 'flame', '火炎放射砲',
  {speed: 21, power: 16, reload: .24, mass: 90, usage: '直撃で火災'})
series('secondary', '特殊投射兵装', {'water': '放水砲', 'foam': '消火剤噴射砲'},
  {speed: 21, power: 16, reload: .24, mass: 90, usage: '搭載時に消火を加速'})

// Late designs trade magazine endurance for faster or heavier salvos.
register('torpedo', '対潜兵装', 'asw.advanced', '改良型対潜誘導魚雷',
  {speed: 16, power: 160, reload: 7, mass: 190, usage: '潜航中の潜水艦にも有効'})
register('torpedo', '爆雷', 'depth.ii', '重爆雷投射機',
  {speed: 12, power: 320, reload: 7, mass: 190, usage: '艦尾から投射。広い水中衝撃で潜水艦・海底基地を攻撃'})
register('torpedo', '魚雷', 'special', '特殊弾頭魚雷', {speed: 13, power: 320, reload: 26, mass: 560})
series('missile', '対潜兵装', {'asw.rocket.ii': '対潜ロケットⅡ', 'asw.new': '高速対潜ロケット', 'asw.new.ii': '高速対潜ロケットⅡ', 'asw.vls.ii': '対潜ミサイルVLSⅡ'},
  {speed: 40, power: 90, reload: 8, mass: 315, barrels: 3, usage: '潜航中の潜水艦にも有効'})
register('missile', '垂直発射装置 VLS', 'vls.ship.ii', '対艦ミサイルVLSⅡ', {speed: 35, power: 117, reload: 13, mass: 510, barrels: 4})
series('aa', '防空ミサイル', {'sam.vls.ii': '対空ミサイルVLSⅡ', 'sam.hybrid': '対空・対潜ミサイルVLS'},
  {speed: 65, power: 42, reload: 2, mass: 270, barrels: 2, usage: '防空用として運用'})
register('aa', '囮発射機', 'chaff.ii', 'チャフロケット発射機Ⅱ', {speed: 60, power: 8, reload: .5, mass: 95, barrels: 4, usage: '飛来弾の迎撃用'})
register('aa', '光学兵装', 'pulse-laser.ii', '対空パルスレーザーⅡ', {speed: 110, pricePower: 14, ammoPerBarrel: 542, mass: 340})
series('gun', '光学兵装', {'laser.krypton.ii': '増幅クリプトンレーザー', 'laser.ring.ii': '追尾リングレーザー'},
  {pricePower: 76, ammoPerBarrel: 55, mass: 1350, trace: 'beam'})
for (const [i, band] of ['α','β','γ','δ','ε'].entries()) {
  register('gun', '光学兵装', 'laser.band' + i, band + 'レーザー', {
    pricePower: 24 + i * 30, ammoPerBarrel: [217, 93, 60, 44, 35][i]!, mass: 320 + i * 500, trace: 'beam',
  })
}
series('gun', '粒子兵装', {'beam.force.ii': '超高出力照射砲', 'beam.plasma.ii': '強化プラズマ砲', 'beam.particle.ii': '荷電粒子砲Ⅱ', 'beam.particle.guided': '誘導荷電粒子砲'},
  {speed: 210, pricePower: 245, ammoPerBarrel: 20, mass: 2900, trace: 'rail'})
series('gun', '粒子兵装', {'beam.plasma.spread': '拡散プラズマ砲', 'beam.particle.spread': '拡散荷電粒子砲'},
  {speed: 130, pricePower: 70, ammoPerBarrel: 29, mass: 2200, trace: 'rail', barrels: 3})
series('missile', '特殊投射兵装', {'balloon': '風船爆弾', 'balloon.ii': '大型風船爆弾'},
  {speed: 9, power: 140, reload: 11, mass: 110, usage: '低速の対地・対艦弾'})
series('secondary', '特殊投射兵装', {'arrow.heavy': '重弩砲'},
  {speed: 48, power: 36, reload: .72, mass: 180, usage: '直撃ダメージ型'})
series('secondary', '特殊投射兵装', {'signal': '電波投射砲', 'signal.ii': '広域電波投射砲'},
  {speed: 48, power: 36, reload: .72, mass: 180, usage: '索敵・射撃妨害（8秒間隔）'})

register('gun', '研究開発', 'research.flash', '閃光レールガン',
  {speed: 310, power: 148, reload: 2.2, mass: 340, trace: 'rail'})
register('aa', '研究開発', 'research.guard', '防空速射砲',
  {speed: 74, power: 17, reload: .35, mass: 145, barrels: 2})
register('secondary', '研究開発', 'research.laser', '連射レーザー',
  {power: 28, reload: .52, mass: 180, trace: 'beam'})

export const extendedWeapons: readonly Specification[] = entries
export const specifications = new Map(entries.map(w => [w.id, w]))

export const WAVE_CANNON_ID = 'weapon.gun.wave'
// Half-width of the damaging column in world units, independent of camera zoom.
export const WAVE_RADIUS = 48
export const WAVE_CHARGE_TICKS = reloadTicks(1.2)
export const WAVE_BEAM_TICKS = reloadTicks(1.2)
export const WAVE_PULSE_TICKS = reloadTicks(.2)

export function traceFor(id?: string) {
  if (id === WAVE_CANNON_ID) return 'beam'
  return id ? specifications.get(id)?.trace : undefined
}
