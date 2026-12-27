import { expect, it } from 'vitest'
import { HLG_PART_BY_ID } from '../../src/designer/hlg-system'
import { refitCandidates } from '../../src/designer/refit-series'

const part = (id: string) => HLG_PART_BY_ID['part.weapon.weapon.' + id]!

it('ranks longer barrels first for a legacy 40.6 cm gun without mixing in larger bores', () => {
  const options = ['gun.460mm.l55', 'gun.406mm.l30', 'gun.406mm.l50', 'gun.406mm.l65'].map(part)
  const rows = refitCandidates(part('gun.406mm.twin'), options)
  expect(rows.map(r => r.part)).toEqual([options[3], options[2], options[1], options[0]])
  expect(rows.map(r => r.kind)).toEqual(['upgrade', 'upgrade', 'related', undefined])
})

it('links starter weapons to their research lines and keeps unrelated branches separate', () => {
  for (const [base, next, other] of [
    ['aa.20mm.dd', 'aa.machinegun.20mm.2', 'aa.machinegun.25mm.2'],
    ['torpedo.533mm.basic', 'torpedo.560mm.standard', 'torpedo.533mm.guided'],
    ['missile.rocket.cluster', 'missile.cluster', 'gun.rail.orbital'],
  ] as const) {
    const options = [part(other), part(next)]
    expect(refitCandidates(part(base), options).map(r => r.kind)).toEqual(['upgrade', undefined])
    expect(refitCandidates(null, options).map(r => r.part)).toEqual(options)
  }
})
