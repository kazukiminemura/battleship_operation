import { extendedWeapons } from '../data/extended-weapons'
import { triple500 } from '../data/debug-batteries'
export type ShellType = 'AP' | 'HE' | 'SAP'

export interface GunProfile {
  caliber: number       // mm
  barrelLength: number  // 口径倍数 (e.g. 45 = L/45)
  shellType: ShellType
}

// Some secondary weapons encode their calibre only in the catalogue ID.
const secondaryProfiles = new Map<string, GunProfile>()
export function ballisticProfile(weaponId?: string) {
  if (!weaponId) return undefined
  if (GUN_PROFILES[weaponId]) return GUN_PROFILES[weaponId]
  return secondaryProfiles.get(weaponId)
}

/**
 * 散布界の半角（ラジアン）を返す。
 *
 * - 口径大 → 散布大。ただし口径へ線形比例させず、累乗で穏やかに増やす
 * - 砲身長 → 長いほど初速↑・弾道安定 → 散布小
 * - 弾種 AP < SAP < HE の順で散布大
 * - 距離依存: 最大射程に近づくほど散布増大
 *
 * 返す値は照準線からの半角。長距離砲は1kmを超えると距離の平方根で角度を補正する。
 */
export function calcDispersionHalfAngle(
  profile: GunProfile,
  range: number,
  maxRange: number,
): number {
  const barrelFactor  = 45 / profile.barrelLength
  const caliberFactor = (profile.caliber / 127) ** .28
  const shellFactor   = profile.shellType === 'AP'  ? 0.90
                      : profile.shellType === 'SAP' ? 1.00
                      : 1.12

  const baseAngle = 0.060 * caliberFactor * barrelFactor * shellFactor
  const ratio = Math.max(0, Math.min(1, range / Math.max(1, maxRange)))
  const rangeFactor = 0.35 + 0.65 * Math.pow(ratio, 1.25)

  // Long-range main guns retain a widening impact pattern, but a constant
  // angular error would spread full-range salvos across kilometres of sea.
  const scale = maxRange > 10000 ? Math.sqrt(Math.max(1, range / 1000)) : 1
  return baseAngle * rangeFactor / scale
}

// 武器ID → 砲諸元（砲身長は実在艦砲を参考にした代表値）
export const GUN_PROFILES: Record<string, GunProfile> = {
  ...Object.fromEntries(extendedWeapons.flatMap(w => w.profile ? [[w.id, w.profile]] : [])),
  'weapon.gun.203mm.patrol': { caliber: 203, barrelLength: 55, shellType: 'AP' },
  // 主砲 — 正規ID（位置情報なし）
  'weapon.gun.127mm.twin':  { caliber: 127, barrelLength: 38, shellType: 'HE' },
  'weapon.gun.127mm.ap':    { caliber: 127, barrelLength: 38, shellType: 'AP' },
  'weapon.gun.152mm.twin':  { caliber: 152, barrelLength: 55, shellType: 'AP' },
  'weapon.gun.203mm':       { caliber: 203, barrelLength: 55, shellType: 'AP' },
  'weapon.gun.406mm.twin':  { caliber: 406, barrelLength: 45, shellType: 'AP' },
  'weapon.gun.406mm.he':    { caliber: 406, barrelLength: 45, shellType: 'HE' },
  'weapon.gun.460mm':       { caliber: 460, barrelLength: 45, shellType: 'AP' },
  'weapon.gun.508mm.long': { caliber: 508, barrelLength: 65, shellType: 'AP' },
  [triple500.id]: { caliber: 500, barrelLength: 45, shellType: 'AP' },
  'weapon.gun.610mm.long': { caliber: 610, barrelLength: 60, shellType: 'AP' },
  'weapon.gun.800mm.super': { caliber: 800, barrelLength: 60, shellType: 'AP' },
  'weapon.gun.1000mm.hyper': { caliber: 1000, barrelLength: 35, shellType: 'HE' },
  'weapon.gun.rail.ultimate': { caliber: 320, barrelLength: 80, shellType: 'AP' },
  // 副砲 — 正規ID
  'weapon.secondary.127mm.twin':  { caliber: 127, barrelLength: 38, shellType: 'HE' },
  'weapon.secondary.152mm.twin':  { caliber: 152, barrelLength: 55, shellType: 'AP' },
  'weapon.secondary.127mm.bb':    { caliber: 127, barrelLength: 38, shellType: 'HE' },
  // 位置別エイリアス（ships.json の敵艦互換）
  'weapon.gun.152mm.twin.forward': { caliber: 152, barrelLength: 55, shellType: 'AP' },
  'weapon.gun.152mm.twin.aft':     { caliber: 152, barrelLength: 55, shellType: 'AP' },
  'weapon.boss.460mm.twin.forward': { caliber: 460, barrelLength: 45, shellType: 'AP' },
}

// ships.json keeps position-specific IDs. Only these mounts share both ballistics
// and combat stats. The 152 mm main guns above share ballistics only.
export function addGunMountAliases<T extends object>(table: Record<string, T>) {
  const mounts = (id: string, positions: string[], source = id) => {
    for (const position of positions) table[`${id}.${position}`] = { ...table[source]! }
  }
  const turrets = ['forward', 'center', 'aft']
  mounts('weapon.gun.203mm', ['forward', 'aft'])
  mounts('weapon.gun.406mm.twin', turrets)
  mounts('weapon.gun.406mm.he', turrets)
  mounts('weapon.gun.460mm', turrets)
  mounts('weapon.boss.460mm.twin', ['center', 'aft'], 'weapon.boss.460mm.twin.forward')
  mounts('weapon.secondary.152mm.twin', ['port', 'starboard'])
  mounts('weapon.secondary.127mm.bb', ['port', 'starboard'])
}

addGunMountAliases(GUN_PROFILES)

for (const id of [...extendedWeapons.map(w => w.id), 'weapon.secondary.100mm.cl', 'weapon.secondary.pulse.30mm',
  'weapon.secondary.gatling.203mm', 'weapon.secondary.vulcan.88mm', 'weapon.secondary.127mm.rapid', 'weapon.secondary.155mm.ags']) {
  const match = id.startsWith('weapon.secondary.') && id.match(/(\d+)mm/)
  if (match) secondaryProfiles.set(id, { caliber: Number(match[1]), barrelLength: 45, shellType: 'HE' })
}
