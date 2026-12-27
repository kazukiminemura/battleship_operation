// Metres of travel before expiry or emplacement, not the underwater blast radius.
// Reference models and estimates are documented in docs/undersea-weapon-ranges.md.
const ranges = new Map<string, number>([
  ['weapon.torpedo.533mm.basic', 7_000],
  ['weapon.torpedo.560mm.standard', 10_000],
  ['weapon.torpedo.610mm.dd', 15_000],
  ['weapon.torpedo.610mm.cl', 15_000],
  ['weapon.torpedo.610mm.bb', 15_000],
  ['weapon.torpedo.680mm.standard', 20_000],
  ['weapon.torpedo.740mm.standard', 20_000],
  ['weapon.torpedo.800mm.standard', 20_000],
  ['weapon.torpedo.1000mm.standard', 20_000],

  ['weapon.torpedo.324mm.oxygen', 4_000],
  ['weapon.torpedo.450mm.oxygen', 5_500],
  ['weapon.torpedo.483mm.oxygen', 8_000],
  ['weapon.torpedo.533mm.oxygen', 12_000],
  ['weapon.torpedo.560mm.oxygen', 22_000],
  ['weapon.torpedo.610mm.oxygen', 40_000],
  ['weapon.torpedo.680mm.oxygen', 40_000],
  ['weapon.torpedo.740mm.oxygen', 40_000],
  ['weapon.torpedo.800mm.oxygen', 40_000],
  ['weapon.torpedo.1000mm.oxygen', 40_000],

  ['weapon.torpedo.324mm.guided', 7_300],
  ['weapon.torpedo.450mm.guided', 12_000],
  ['weapon.torpedo.483mm.guided', 13_650],
  ['weapon.torpedo.533mm.guided', 32_000],
  ['weapon.torpedo.560mm.guided', 32_000],
  ['weapon.torpedo.610mm.guided', 32_000],
  ['weapon.torpedo.680mm.guided', 32_000],
  ['weapon.torpedo.740mm.guided', 32_000],
  ['weapon.torpedo.800mm.guided', 32_000],
  ['weapon.torpedo.1000mm.guided', 32_000],

  ['weapon.torpedo.asw.guided', 5_490],
  ['weapon.torpedo.asw.advanced', 7_300],
  ['weapon.torpedo.depth', 250],
  ['weapon.torpedo.depth.ii', 910],
  ['weapon.torpedo.asw.depth', 5_800],
  ['weapon.torpedo.mine.contact', 12_900],
  ['weapon.torpedo.mine.field', 910],
  ['weapon.torpedo.mine.guided', 910],
  ['weapon.torpedo.mine.timer', 910],

  ['weapon.torpedo.supersonic', 7_000],
  ['weapon.torpedo.special', 13_650],
  ['weapon.torpedo.photon', 32_000],
  ['weapon.torpedo.quantum', 40_000],
  ['weapon.torpedo.yukimura.yukidaru', 5_490],
])

export function underseaWeaponRange(id: string): number | undefined {
  return ranges.get(id)
}
