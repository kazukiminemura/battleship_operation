import { WORLD_DIAGONAL } from './sea-scale'

// Metres. References and fictional scaling rules are in docs/special-weapon-ranges.md.
const nauticalMile = 1852
const laserTrial = 2_000

const ranges = new Map<string, number>([
  ['weapon.gun.68lb', 3_310],
  ['weapon.gun.90lb', 3_492],
  ['weapon.gun.110lb', 3_658],

  ['weapon.secondary.arrow', 183],
  ['weapon.secondary.arrow.heavy', 460],
  ['weapon.secondary.flame', 110],
  ['weapon.secondary.water', 150],
  ['weapon.secondary.foam', 120],
  ['weapon.secondary.signal', 1_000],
  ['weapon.secondary.signal.ii', 2_000],

  ['weapon.secondary.research.laser', laserTrial],
  ['weapon.gun.laser', 2 * laserTrial],
  ['weapon.gun.laser.krypton', 3 * laserTrial],
  ['weapon.gun.laser.krypton.ii', 4 * laserTrial],
  ['weapon.gun.laser.ring', 3 * laserTrial],
  ['weapon.gun.laser.diffuse', 2 * laserTrial],
  ['weapon.gun.laser.focus', 5 * laserTrial],
  ['weapon.gun.laser.ring.ii', 6 * laserTrial],
  ['weapon.gun.laser.band0', laserTrial],
  ['weapon.gun.laser.band1', 2 * laserTrial],
  ['weapon.gun.laser.band2', 3 * laserTrial],
  ['weapon.gun.laser.band3', 4 * laserTrial],
  ['weapon.gun.laser.band4', 5 * laserTrial],
  ['weapon.gun.laser.electron', 4 * laserTrial],
  ['weapon.gun.laser.gas', 5 * laserTrial],
  ['weapon.gun.laser.x', 6 * laserTrial],
  ['weapon.gun.laser.triangle', 7 * laserTrial],

  ['weapon.gun.particle', 6 * laserTrial],
  ['weapon.gun.beam.particle.ii', 8 * laserTrial],
  ['weapon.gun.beam.charged', 10 * laserTrial],
  ['weapon.gun.beam.particle.guided', 12 * laserTrial],
  ['weapon.gun.beam.particle.spread', 4 * laserTrial],
  ['weapon.gun.beam.plasma', 5 * laserTrial],
  ['weapon.gun.beam.plasma.ii', 7 * laserTrial],
  ['weapon.gun.beam.compressed', 9 * laserTrial],
  ['weapon.gun.beam.plasma.spread', 4 * laserTrial],
  ['weapon.secondary.neutrino', 3 * laserTrial],
  ['weapon.gun.beam.force', 8 * laserTrial],
  ['weapon.gun.beam.force.ii', 10 * laserTrial],
  ['weapon.gun.beam.antimatter', 15 * laserTrial],

  ['weapon.gun.coil.small', 25 * nauticalMile],
  ['weapon.gun.research.flash', 40 * nauticalMile],
  ['weapon.gun.railgun', 50 * nauticalMile],
  ['weapon.gun.rail.turret', 60 * nauticalMile],
  ['weapon.gun.rail.orbital', 70 * nauticalMile],
  ['weapon.gun.rail.ultimate', WORLD_DIAGONAL],
  ['weapon.gun.gravity', 50 * nauticalMile],
  ['weapon.gun.photon', 60 * nauticalMile],
  ['weapon.gun.wave', WORLD_DIAGONAL],
])

export function specialWeaponRange(id: string): number | undefined {
  return ranges.get(id)
}
