// Nominal damage per projectile and reload in simulation seconds, in research order.
// Prices, magazines and mount sizes are independent of these combat values.
function shot(power: number, reload: number) {
  return { power, reload }
}

export const specialWeaponStats: ReadonlyMap<string, ReturnType<typeof shot>> = new Map([
  ['weapon.gun.laser', shot(32, 1)],
  ['weapon.gun.laser.krypton', shot(48, 1.4)],
  ['weapon.gun.laser.krypton.ii', shot(84, 2)],
  ['weapon.aa.pulse-laser', shot(34, .4)],
  ['weapon.aa.pulse-laser.ii', shot(46, .5)],
  ['weapon.gun.laser.ring', shot(60, 1.5)],
  ['weapon.gun.laser.diffuse', shot(76, 1.8)],
  ['weapon.gun.laser.focus', shot(96, 2.2)],
  ['weapon.gun.laser.ring.ii', shot(120, 2.6)],
  ['weapon.gun.laser.band0', shot(72, 1.6)],
  ['weapon.gun.laser.band1', shot(100, 2)],
  ['weapon.gun.laser.band2', shot(136, 2.6)],
  ['weapon.gun.laser.band3', shot(180, 3.2)],
  ['weapon.gun.laser.band4', shot(232, 4)],

  ['weapon.gun.laser.electron', shot(64, 1.7)],
  ['weapon.gun.laser.gas', shot(88, 2)],
  ['weapon.gun.laser.x', shot(124, 2.6)],
  ['weapon.gun.laser.triangle', shot(164, 3.2)],
  ['weapon.gun.particle', shot(144, 3)],
  ['weapon.gun.beam.particle.ii', shot(192, 3.6)],
  ['weapon.gun.beam.charged', shot(248, 4.4)],
  ['weapon.gun.beam.particle.guided', shot(308, 5.2)],
  // Spread mounts launch three projectiles. Allow for all three hitting at close range.
  ['weapon.gun.beam.particle.spread', shot(324, 12)],
  ['weapon.gun.beam.plasma', shot(180, 3.6)],
  ['weapon.gun.beam.plasma.ii', shot(244, 4.4)],
  ['weapon.gun.beam.compressed', shot(320, 5.4)],
  ['weapon.gun.beam.plasma.spread', shot(344, 13)],
  ['weapon.secondary.neutrino', shot(108, 2.2)],
  ['weapon.gun.beam.force', shot(224, 4.2)],
  ['weapon.gun.beam.force.ii', shot(348, 6)],
  ['weapon.gun.beam.antimatter', shot(520, 8)],

  ['weapon.gun.coil.small', shot(96, 2.2)],
  ['weapon.gun.railgun', shot(184, 3.4)],
  ['weapon.gun.rail.turret', shot(280, 4.8)],
  ['weapon.gun.rail.orbital', shot(400, 6.4)],
  ['weapon.gun.rail.ultimate', shot(640, 10)],
  ['weapon.gun.gravity', shot(820, 14)],
  ['weapon.gun.photon', shot(1040, 18)],
  // Wave damage is applied at 3× on impact and 1× over the rest of the beam.
  ['weapon.gun.wave', shot(1080, 30)],
])
