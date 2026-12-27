import { TICKS_PER_SECOND } from '../simulation/ticker'
import { machineGunSpeed, muzzleSpeedMps } from './gun-sizes'
import { airWeaponRange } from './air-weapon-range'

export type Section = 'bridge' | 'funnel'
type Station = [type: 'twin' | 'triple', forward: number, outboard: number, height: number]

// Each station is mirrored about the ship centreline. Keep the higher, lighter
// mounts inboard so their line of fire passes over the twin shields.
export const stations: Record<Section, Station[]> = {
  bridge: [
    ['twin', .22, .65, .26], ['twin', -.155, .65, .26], ['twin', -.53, .65, .26],
    ['triple', .277, .469, .49], ['triple', .055, .51, .72],
    ['triple', -.202, .493, .49], ['triple', -.47, .42, .79],
  ],
  funnel: [
    ['twin', .48, .584, .39], ['twin', .098, .584, .39], ['twin', -.284, .584, .39],
    ['triple', .43, .365, .602], ['triple', .19, .365, .602],
    ['triple', -.052, .365, .602], ['triple', -.304, .365, .602],
    ['triple', -.57, .33, .39], ['triple', -.813, .33, .39],
  ],
}


// Game balance per barrel. A full salvo is the contribution to the design rating.
export const galleryGuns = {
  twin: { id: 'weapon.aa.yamato.127mm', barrels: 2, damage: 5, range: airWeaponRange('weapon.aa.yamato.127mm')!, speed: muzzleSpeedMps(127) / TICKS_PER_SECOND, reload: 2.4, slew: 44, arc: 64, reserve: 540, spread: .055 },
  triple: { id: 'weapon.aa.yamato.25mm', barrels: 3, damage: 1, range: airWeaponRange('weapon.aa.yamato.25mm')!, speed: machineGunSpeed(25), reload: .4, slew: 95, arc: 87, reserve: 2700, spread: .08 },
} as const

export function gallerySection(partId: string, factoryGallery = false): Section | undefined {
  if (partId.endsWith('.aa')) {
    if (/^part\.bridge\.(ca|bb)(\.front\.[^.]+(\.[^.]+)?)?\.aa$/.test(partId)) return 'bridge'
    if (partId.startsWith('part.funnel.large.')) return 'funnel'
  }
  return factoryGallery ? factorySection(partId) : undefined
}

export function factorySection(partId: string): Section | undefined {
  if (partId === 'part.funnel.large') return 'funnel'
  if (partId === 'part.bridge.bb') return 'bridge'
}

export function galleryRating(section: Section) {
  return stations[section].reduce((sum, [type]) => {
    const gun = galleryGuns[type]
    return sum + 2 * gun.barrels * gun.damage
  }, 0)
}
