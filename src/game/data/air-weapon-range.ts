import { WORLD_DIAGONAL } from './sea-scale'

// Metres. Air defence uses engagement distance, strike weapons use maximum reach.
// Historical references and fictional equivalents are listed in docs/air-weapon-ranges.md.
const ranges = new Map<string, number>()

function group(type: 'aa' | 'missile', metres: number, ...models: string[]) {
  for (const model of models) ranges.set(`weapon.${type}.${model}`, Math.min(metres, WORLD_DIAGONAL))
}

for (const [mm, reach] of [[20, 910], [25, 1_500], [30, 2_000]] as const) {
  for (const barrels of [2, 3, 4]) group('aa', reach, `machinegun.${mm}mm.${barrels}`)
}
group('aa', 910, '20mm.dd', 'allround.15mm')
group('aa', 1_500, 'yamato.25mm', 'ciws.bb', 'allround.20mm', 'autocannon.20mm')
group('aa', 2_000, 'allround.25mm')
group('aa', 2_290, 'cruiser')
group('aa', 3_000, 'autocannon.37mm', 'photon.ciws')
group('aa', 4_000, 'autocannon.30mm', 'allround.30mm', 'autocannon.40mm', 'allround.40mm',
  'vulcan.40mm', 'pulse-laser', 'research.guard')
group('aa', 6_000, 'pulse-laser.ii')
group('aa', 7_600, '57mm.vulcan', 'allround.57mm', 'heavy')
group('aa', 9_400, 'yamato.127mm')
group('aa', 1_000, 'chaff', 'decoy')
group('aa', 2_000, 'chaff.ii')

group('missile', 9_000, 'sam.dd')
group('aa', 9_000, 'sam.launcher')
group('aa', 15_000, 'sam.dual', 'sam.vls', 'sam.hybrid')
group('aa', 50_000, 'sam.cl', 'sam.vls.ii')

group('missile', 40_000, 'antiship.dd', 'hayate', 'ssm.twin')
group('missile', 70_000, 'cruiser.standard', 'ssm.quad', 'ssm.multi', 'ssm.cluster', 'vls.flare')
group('missile', 124_000, 'antiship.bb', 'vls.ship', 'vls.multi', 'vls.multiwarhead')
group('missile', 180_000, 'battleship.longrange', 'vls.ship.ii', 'vls.special', 'large', 'dimension')
group('missile', 1_600_000, 'cruise.cl')

group('missile', 2_800, 'asw.rocket', 'asw.spread')
group('missile', 5_800, 'asw.rocket.ii', 'asw.new')
group('missile', 19_000, 'asw.new.ii', 'asw.missile')
group('missile', 22_000, 'asw.vls', 'asw.vls.ii')

group('missile', 1_500, 'rocket.12cm')
group('missile', 2_500, 'rocket.20cm')
group('missile', 20_000, 'rocket.cluster', 'cluster')
for (const cm of [28, 30, 38, 45, 50, 60, 70, 80]) {
  group('missile', 125 * cm, `rocket.${cm}cm`)
}
group('missile', 2_500, 'balloon')
group('missile', 5_000, 'balloon.ii')

export function airWeaponRange(id: string): number | undefined {
  return ranges.get(id)
}
