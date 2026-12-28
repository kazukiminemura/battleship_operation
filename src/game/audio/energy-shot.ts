export type EnergyShot = 'railgun' | 'laser'

// Integrate an exponentially falling frequency so the waveform stays phase continuous.
function glide(t: number, from: number, to: number, fall: number) {
  return 2 * Math.PI * (to * t + (from - to) * fall * (1 - Math.exp(-t / fall)))
}

// Keep the leading contact at the firing tick. The main shock follows the
// short coil rise, well before the first distant reflection.
function railPulse(out: Float32Array, rate: number) {
  const near = Math.max(1, Math.round(rate * .161))
  const far = Math.max(1, Math.round(rate * .293))
  const filter = (hz: number) => 1 - Math.exp(-2 * Math.PI * hz / rate)
  const bass = filter(165), mid = filter(1550), air = filter(3200)
  const decay = Math.exp(-1 / (.0022 * rate))
  const sparkChance = 26 * 4294967296 / rate
  let low = 0, body = 0, reflected = 0, arc = 0, seed = 43281
  for (let i = 0; i < out.length; i++) {
    const t = i / rate
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1
    low += bass * (noise - low)
    body += mid * (noise - body)
    const high = noise - body
    const u = t - .058
    let dry = 0
    if (u < 0) {
      const phase = 2 * Math.PI * t * (230 + 13100 * t)
      dry = .22 * high * Math.exp(-t / .005) +
        (.056 + 2.6 * t) * (Math.sin(phase) + .51 * Math.sin(phase * 2.035) + .6 * body)
    } else {
      // Two sharp pressure fronts, then the slower wake of the projectile.
      const snap = 1.65 * Math.exp(-u / .005) + (u < .012 ? 0 : .92 * Math.exp((.012 - u) / .009))
      const shock = u < .7 ? Math.sin(glide(u, 225, 48, .025)) * .62 * Math.exp(-u / .115) : 0
      const roar = (3.2 * low + .61 * body) * Math.exp(-u / .255)
      const zip = u < .19 ? .31 * Math.sin(glide(u, 4200, 290, .018)) * Math.exp(-u / .039) : 0
      // Sparse discharges, independent of the simulation's random streams.
      arc *= decay
      if (u > .19 && u < .81 && seed < sparkChance) arc = .47 * (1 - u)
      dry = high * (snap + arc) + zip + shock + roar
    }
    const echo = (out[i - near] ?? 0) * .34 + (out[i - far] ?? 0) * .245
    reflected += air * (echo - reflected)
    const fade = Math.min(1, t / .0006, (out.length - 1 - i) / (.075 * rate))
    out[i] = .75 * fade * Math.tanh(dry + reflected)
  }
}

// Render once per timbre. Noise and echoes are baked in so each shot uses one source.
export function energyBuffer(ctx: BaseAudioContext, kind: EnergyShot): AudioBuffer {
  const rate = ctx.sampleRate
  const buffer = ctx.createBuffer(1, Math.ceil(rate * (kind === 'railgun' ? 1.42 : .38)), rate)
  const out = buffer.getChannelData(0)
  if (kind === 'railgun') {
    railPulse(out, rate)
    return buffer
  }
  const echo = Math.round(rate * .051)
  const cutoff = 1 - Math.exp(-2 * Math.PI * 3100 / rate)
  let low = 0
  let seed = 8931
  for (let i = 0; i < out.length; i++) {
    const t = i / rate
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1
    low += (noise - low) * cutoff
    const phase = glide(t, 2380, 430, .023)
    const beam = Math.sin(phase + .6 * Math.sin(phase * 2.02)) + .36 * Math.sin(phase * 1.018)
    const spark = .24 * low * Math.exp(-t / .014)
    const kick = .25 * Math.sin(glide(t, 310, 88, .017)) * Math.exp(-t / .047)
    const sample = spark + kick + .32 * beam * Math.exp(-t / .051)
    const reflection = i >= echo ? out[i - echo]! * .26 : 0
    const fade = Math.min(1, t / .001, (out.length - 1 - i) / (.02 * rate))
    out[i] = fade * .8 * Math.tanh(sample + reflection)
  }
  return buffer
}

export function playEnergyShot(ctx: BaseAudioContext, dst: AudioNode, buffer: AudioBuffer,
  kind: EnergyShot, weaponId: string, salvo: number): number {
  const rapid = weaponId.startsWith('weapon.aa.') || weaponId.startsWith('weapon.secondary.')
  const rate = rapid ? 1.45 : weaponId.includes('coil.small') ? 1.18 : 1
  const count = Math.max(1, Math.min(3, salvo))
  const now = ctx.currentTime
  let end = now
  for (let i = 0; i < count; i++) {
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = rate * (1 - .038 * i)
    const gain = ctx.createGain()
    gain.gain.value = (rapid ? .48 : 1) * (i === 0 ? 1 : .55 / i)
    source.connect(gain)
    gain.connect(dst)
    const start = now + i * (kind === 'railgun' ? .039 : .023)
    source.start(start)
    end = start + buffer.duration / source.playbackRate.value
  }
  return end
}
