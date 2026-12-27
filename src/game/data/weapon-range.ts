import { airWeaponRange } from './air-weapon-range'
import { underseaWeaponRange } from './undersea-weapon-range'
import { specialWeaponRange } from './special-weapon-range'
import { mainGunRange } from './main-gun-range'

// Surface fire in metres. Mount count and position do not change ammunition.
// References and fictional equivalents are listed in docs/weapon-ranges.md.
const surface: Record<string, number> = {
  'weapon.gun.40mm.boat': 10076,
  'weapon.gun.76mm.patrol': 16000,
  'weapon.gun.hayate.forward': 16000,
  'weapon.gun.coastal': mainGunRange(152, 45),
  'weapon.secondary.hayate.aft': 10076,
  'weapon.secondary.100mm.cl': mainGunRange(100, 65),
  'weapon.secondary.127mm.dual': mainGunRange(127, 40),
  'weapon.secondary.127mm.rapid': mainGunRange(127, 50),
  'weapon.secondary.pulse.30mm': 4000,
  'weapon.secondary.vulcan.88mm': 11950,
  'weapon.secondary.rapid.76mm': 16000,
  'weapon.secondary.rapid.88mm': 11950,
  'weapon.secondary.rapid.102mm': 18150,
  'weapon.secondary.rapid.114mm': 22000,
  'weapon.secondary.rapid.152mm': mainGunRange(152, 55),
  'weapon.secondary.gatling.102mm': 18150,
  'weapon.secondary.gatling.127mm': mainGunRange(127, 50),
  'weapon.secondary.gatling.152mm': mainGunRange(152, 55),
  'weapon.secondary.gatling.203mm': mainGunRange(203, 50),
  'weapon.secondary.gatling.356mm': mainGunRange(356, 45),
}

export function weaponRange(id: string): number | undefined {
  if (id.startsWith('weapon.aa.') || id.startsWith('weapon.missile.')) return airWeaponRange(id)
  if (id.startsWith('weapon.torpedo.')) return underseaWeaponRange(id)
  if (id.startsWith('weapon.secondary.ags.') || id === 'weapon.secondary.155mm.ags') return 44000
  if (id.startsWith('weapon.gun.yukimura.snowball.')) return mainGunRange(127, 40)
  if (id.startsWith('weapon.secondary.yukimura.marshmallow.')) return 10076
  return surface[id] ?? specialWeaponRange(id)
}
