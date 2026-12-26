// One continuous pressure wave per salvo. Cache the waveform and vary its
// playback rate by bore so the rumble never restarts between barrels.
export function cannonBlast(ctx: BaseAudioContext): AudioBuffer {
  const rate = ctx.sampleRate
  const buffer = ctx.createBuffer(1, Math.ceil(rate * 3.8), rate)
  const data = buffer.getChannelData(0)
  const cutoff = (hz: number) => 1 - Math.exp(-2 * Math.PI * hz / rate)
  const sub = cutoff(34), bass = cutoff(130), mid = cutoff(510)
  const scale = Math.sqrt(rate / 48000)
  let seed = 9873
  let floor = 0, low = 0, body = 0, air = 0
  for (let i = 0; i < data.length; i++) {
    const t = i / rate
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const noise = (seed / 2147483648 - 1) * scale
    air += mid * (noise - air)
    body += bass * (air - body)
    low += bass * (body - low)
    floor += sub * (low - floor)

    // A brief falling thump gives way to broadband rolling thunder.
    const phase = 2 * Math.PI * (43 * t + 3.2 * (1 - Math.exp(-t / .035)))
    const punch = (.52 * Math.sin(phase) + .17 * Math.sin(2 * phase)) * Math.exp(-t / .135)
    const roll = (low - floor) * 9.6 * Math.exp(-t / 1.04)
    const roar = (air - body) * 1.2 * Math.exp(-t / .66)
    const envelope = Math.min(1, t / .008, (buffer.duration - t) / .85)
    data[i] = Math.tanh(punch + roll + roar) * envelope
  }
  return buffer
}
