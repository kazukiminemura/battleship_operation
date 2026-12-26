export type EnergyShot = 'railgun' | 'laser'

// Integrate an exponentially falling frequency so the waveform stays phase continuous.
function glide(t: number, from: number, to: number, fall: number) {
  return 2 * Math.PI * (to * t + (from - to) * fall * (1 - Math.exp(-t / fall)))
}

// Render once per timbre. Noise and echoes are baked in so each shot uses one source.
export function energyBuffer(ctx: BaseAudioContext, kind: EnergyShot): AudioBuffer {
  const rail = kind === 'railgun'
  const rate = ctx.sampleRate
  const buffer = ctx.createBuffer(1, Math.ceil(rate * (rail ? .78 : .38)), rate)
  const out = buffer.getChannelData(0)
  const echo = Math.round(rate * (rail ? .087 : .051))
  const cutoff = 1 - Math.exp(-2 * Math.PI * (rail ? 480 : 3100) / rate)
  let low = 0
  let seed = 8931
  for (let i = 0; i < out.length; i++) {
    const t = i / rate
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1
    low += (noise - low) * cutoff
    let sample: number
    if (rail) {
      // Arc crack, magnetic whine, then the pressure wave and metallic ring.
      const crack = .39 * (noise - low) * Math.exp(-t / .009)
      const phase = glide(t, 2120, 155, .038)
      const arc = .32 * Math.sin(phase + .72 * Math.sin(phase * 1.97)) * Math.exp(-t / .075)
      const u = Math.max(0, t - .009)
      const body = .52 * Math.sin(glide(u, 178, 47, .032)) + 1.05 * low
      const ring = .066 * Math.sin(glide(t, 935, 610, .055)) * Math.exp(-t / .129)
      sample = crack + arc + ring + body * Math.min(1, u / .004) * Math.exp(-u / .127)
    } else {
      // A bright, fast sweep with a detuned harmonic and a short low punch.
      const phase = glide(t, 2380, 430, .023)
      const beam = Math.sin(phase + .6 * Math.sin(phase * 2.02)) + .36 * Math.sin(phase * 1.018)
      const spark = .24 * low * Math.exp(-t / .014)
      const kick = .25 * Math.sin(glide(t, 310, 88, .017)) * Math.exp(-t / .047)
      sample = spark + kick + .32 * beam * Math.exp(-t / .051)
    }
    const reflection = i >= echo ? out[i - echo]! * (rail ? .20 : .26) : 0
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
