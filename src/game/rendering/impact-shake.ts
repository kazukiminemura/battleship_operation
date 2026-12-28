import type { CombatEvent } from '../simulation/types'
import { impactFamily } from './attack-style'
import type { ChaseCamera } from './chase-camera'

/** Use only the strongest nearby impulse. A penetrating shot or a salvo can
 * report many hits in one tick, but must never multiply the camera excursion. */
export function applyImpactShake(
  events: readonly CombatEvent[], tick: number, camX: number, camY: number,
  iso: { ox: number; oy: number }, chase: ChaseCamera | undefined, reducedMotion: boolean,
) {
  if (reducedMotion) return
  let strength = 0, phase = 0
  // The renderer appends events in tick order.
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i]!
    const age = tick - ev.tick
    if (age >= 24) break
    if (age < 0 || !ev.position || (ev.type !== 'weapon.hit' && ev.type !== 'weapon.missed')) continue
    const family = impactFamily(ev.weaponId)
    const wave = family === 'wave'
    if (!wave && (age >= 12 || family !== 'rail')) continue
    const d2 = (ev.position.x - camX) ** 2 + (ev.position.y - camY) ** 2
    const range = wave ? 4200 : 1800
    const decay = 1 - age / (wave ? 24 : 12)
    const amplitude = (wave ? 8 : 4) * decay ** 2 / (1 + d2 / (range * range))
    if (amplitude > strength) {
      strength = amplitude
      phase = age * (wave ? 1.12 : 1.71)
    }
  }
  if (strength < .1) return
  const x = strength * .6 * Math.sin(phase * 1.4)
  const y = strength * .8 * Math.cos(phase)
  if (chase) chase.setImpactOffset(x, y)
  else {
    iso.ox += x
    iso.oy += y
  }
}
