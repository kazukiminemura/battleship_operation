export type EnergyShot = 'railgun' | 'laser' | 'pulse'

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
  const bass = filter(155), mid = filter(1550), air = filter(3200), edge = filter(5400)
  let treble = 0
  const decay = Math.exp(-1 / (.0022 * rate))
  const sparkChance = 26 * 4294967296 / rate
  let low = 0, body = 0, reflected = 0, arc = 0, seed = 43281
  for (let i = 0; i < out.length; i++) {
    const t = i / rate
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1
    low += bass * (noise - low)
    body += mid * (noise - body)
    treble += edge * (noise - treble)
    const high = treble - body
    const u = t - .058
    let dry = 0
    if (u < 0) {
      const phase = 2 * Math.PI * t * (150 + 9100 * t)
      dry = .22 * high * Math.exp(-t / .005) +
        (.056 + 2.6 * t) * (Math.sin(phase) + .51 * Math.sin(phase * 2.035) + .6 * body)
    } else {
      // Two sharp pressure fronts, then the slower wake of the projectile.
      const snap = 1.65 * Math.exp(-u / .005) + (u < .012 ? 0 : .92 * Math.exp((.012 - u) / .009))
      const shock = u < .7 ? Math.sin(glide(u, 175, 43, .021)) * .91 * Math.exp(-u / .19) : 0
      const rush = Math.min(1, u / .048) * Math.exp(-u / .129)
      const whizz = rush * (.66 * high + .18 * Math.sin(glide(u, 2570, 480, .057)))
      const metal = (.13 * Math.sin(2 * Math.PI * 119 * u) + .071 * Math.sin(2 * Math.PI * 312 * u)) * Math.exp(-u / .32)
      const roar = (3.2 * low + .25 * body) * Math.exp(-u / .25)
      const zip = u < .19 ? .31 * Math.sin(glide(u, 3300, 220, .018)) * Math.exp(-u / .039) : 0
      // Sparse discharges, independent of the simulation's random streams.
      arc *= decay
      if (u > .19 && u < .81 && seed < sparkChance) arc = .47 * (1 - u)
      dry = high * (1.8 * snap + 1.4 * arc) + zip + shock + roar + whizz + metal
    }
    const echo = (out[i - near] ?? 0) * .34 + (out[i - far] ?? 0) * .245
    reflected += air * (echo - reflected)
    const fade = Math.min(1, t / .0006, (out.length - 1 - i) / (.075 * rate))
    out[i] = .75 * fade * Math.tanh(dry + reflected)
  }
}

// An accelerating oscillator feeds a detuned metallic carrier. Integrate the
// changing frequency so neither the attack nor the falling tail clicks.
function laserBeam(out: Float32Array, rate: number) {
  let phase = 0, buzz = 0, seed = 8931, previous = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / rate
    const u = t - .105
    const tail = Math.max(0, (t - 1.43) / .29)
    const hz = u < 0 ? 270 + 2450 * (t / .105) ** 2
      : (635 + 2150 * Math.exp(-u / .032) + 25 * Math.sin(39 * u)) * (1 - .85 * tail ** 2)
    phase += 2 * Math.PI * hz / rate
    buzz += 2 * Math.PI * (83 + 9 * Math.sin(14 * t)) / rate
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1
    const arc = noise - previous
    previous = noise
    const carrier = Math.sin(phase + .63 * Math.sin(phase * 2.03))
    const metal = Math.sin(phase * 2.012 + .67 * Math.sin(buzz)) + .52 * Math.sin(phase * 3.07)
    const edge = u < 0 ? 0 : Math.exp(-u / .026)
    const power = u < 0 ? .055 + t * .85 : .115 + .21 * edge + .047 * Math.exp(-u / .42)
    const body = u < 0 ? 0 : Math.sin(glide(u, 172, 74, .045)) * (.15 + .24 * Math.exp(-u / .12))
      + .064 * Math.sin(glide(u, 344, 148, .045))
    const growl = u < 0 ? 0 : .14 * Math.sin(2.48 * buzz + 1.4 * Math.sin(buzz)) * (1 - tail)
    const sustain = (carrier + .73 * metal) * (.83 + .17 * Math.sin(buzz))
    const fade = Math.min(1, t / .007, (out.length - 1 - i) / (.23 * rate))
    out[i] = fade * .69 * Math.tanh(body + growl + power * sustain + (.009 + .34 * edge) * arc)
  }
}

// Four contacts in a single voice. Leave 15 ms of silence between chirps.
function pulseBurst(out: Float32Array, rate: number) {
  let seed = 481
  for (let shot = 0; shot < 4; shot++) {
    const start = Math.round(rate * shot / 10)
    const pitch = [1, .97, 1.025, .955][shot]!
    for (let i = 0; i < .085 * rate; i++) {
      const t = i / rate
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const snap = (seed / 2147483648 - 1) * .56 * Math.exp(-t / .002)
      const phase = glide(t, 4350, 520, .018) * pitch
      const chirp = Math.sin(phase + .32 * Math.sin(phase * 1.94)) * .46 * Math.exp(-t / .036)
      const ring = Math.sin(2 * Math.PI * 2880 * t) * .09 * Math.exp(-t / .024)
      const thump = Math.sin(glide(t, 167, 67, .011)) * .43 * Math.exp(-t / .033)
      const fade = Math.min(1, t / .0004, (.085 - t) / .014)
      out[start + i] = fade * .74 * Math.tanh(1.6 * (snap + chirp + ring + thump))
    }
  }
}

// decodeAudioData resamples the mono layers to the context rate. Bake them
// into the cached voice so a salvo needs no additional playback nodes.
function mixImpact(out: Float32Array, rate: number, kind: EnergyShot, layer: Float32Array) {
  const pulse = kind === 'pulse'
  const laser = kind === 'laser'
  const onset = Math.round(rate * (pulse ? 0 : laser ? .105 : .058))
  const span = pulse ? Math.round(rate * .085) : out.length - onset
  const strength = pulse ? .78 : laser ? .58 : 1.48
  for (let shot = 0; shot < (pulse ? 4 : 1); shot++) {
    const start = onset + Math.round(rate * shot / 10)
    for (let i = 0; i < span; i++) {
      const fade = Math.min(1, (span - 1 - i) / (rate * (pulse ? .019 : .22)))
      const impact = layer[i] ?? 0
      const tone = out[start + i]!
      out[start + i] = .91 * Math.tanh(tone * (laser ? 1.32 : .83) + strength * fade * impact)
    }
  }
}

// Baked oscillators and echoes cost one buffer source per voice during combat.
export function energyBuffer(ctx: BaseAudioContext, kind: EnergyShot, layer?: AudioBuffer): AudioBuffer {
  const rate = ctx.sampleRate
  const seconds = { railgun: 1.42, laser: 1.72, pulse: .4 }[kind]
  const buffer = ctx.createBuffer(1, Math.ceil(rate * seconds), rate)
  const render = { railgun: railPulse, laser: laserBeam, pulse: pulseBurst }[kind]
  const samples = buffer.getChannelData(0)
  render(samples, rate)
  if (layer) mixImpact(samples, rate, kind, layer.getChannelData(0))
  return buffer
}

export function playEnergyShot(ctx: BaseAudioContext, dst: AudioNode, buffer: AudioBuffer,
  kind: EnergyShot, weaponId: string, salvo: number): number {
  const rapid = weaponId.startsWith('weapon.aa.') || weaponId.startsWith('weapon.secondary.')
  if (kind === 'pulse') {
    // Stop AA after two contacts, inside the silent gap. Stacking salvos
    // would fill the gaps and erase the pulse rhythm.
    const source = ctx.createBufferSource()
    source.buffer = buffer
    const gain = ctx.createGain()
    gain.gain.value = rapid ? .4 : .76
    source.connect(gain)
    gain.connect(dst)
    const duration = rapid ? .2 : buffer.duration
    const now = ctx.currentTime
    source.start(now, 0, duration)
    return now + duration
  }
  const rate = rapid ? 1.45 : weaponId.includes('coil.small') ? 1.18 : 1
  // Point defence keeps a short burst even while main lasers sustain.
  const burst = rapid && kind === 'laser'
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
    if (burst) {
      gain.gain.setValueAtTime(gain.gain.value, start + .14)
      gain.gain.linearRampToValueAtTime(0, start + .21)
    }
    source.start(start)
    end = start + (burst ? .21 : buffer.duration / source.playbackRate.value)
    if (burst) source.stop(end)
  }
  return end
}
