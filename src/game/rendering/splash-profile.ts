import { traceFor, WAVE_CANNON_ID } from '../data/extended-weapons'
import { isDepthCharge } from '../simulation/depth-charge'
import type { CombatEvent } from '../simulation/types'
import { pulseTravelTicks } from './energy-traces'
import { impactFamily } from './attack-style'

export const railColumnLimit = 12

// Keep the baked central column, the free-flying water and the reflected
// pulse on one clock. A depth charge breaks the surface after its shock wave.
export function splashProfile(ev: CombatEvent, tick: number, chase: boolean) {
  const id = ev.weaponId ?? ''
  const wave = id === WAVE_CANNON_ID
  const rail = impactFamily(id) === 'rail'
  const beam = !wave && traceFor(id) === 'beam'
  if (beam && !chase) return
  const duration = beam ? 20 : rail ? 48 : 40
  const age = tick - ev.tick - (beam && ev.launchPosition ? pulseTravelTicks : 0)
  if (age < 0 || age >= duration) return
  const torpedo = id.includes('torpedo'), missile = id.includes('missile')
  const aa = id.includes('aa')
  const base = torpedo ? 190 : missile ? 150 : id.includes('secondary') ? 65 : aa ? 42 : 85
  const radius = wave ? 185 : rail ? 138 : beam ? 46 : ev.blastRadius ? ev.blastRadius * 1.5 : base
  const kind = wave ? 'wave' : rail ? 'rail'
    : torpedo || missile || id === 'weapon.aircraft.bomb' ? 'fan' : beam || aa ? 'spray' : 'column'
  const delay = ev.blastRadius && isDepthCharge(id) ? 4 : 0
  return { age, progress: (age - delay) / (duration - delay), radius, kind, beam } as const
}
