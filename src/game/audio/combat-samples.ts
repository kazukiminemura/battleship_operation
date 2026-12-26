import surfaceExplosionUrl from '../../assets/audio/soundeffect-lab/bomb4.mp3?url'
import heavyExplosionUrl from '../../assets/audio/soundeffect-lab/big-explosion1.mp3?url'
import cannon04Url from '../../assets/audio/cannon/cannon-04.mp3?url'
import cannon06Url from '../../assets/audio/cannon/cannon-06.mp3?url'
import cannon08Url from '../../assets/audio/cannon/cannon-08.mp3?url'
import cannon09Url from '../../assets/audio/cannon/cannon-09.mp3?url'
import cannon09bUrl from '../../assets/audio/cannon/cannon-09b.mp3?url'
import torpedoUrl from '../../assets/audio/patrol/torpedo.wav?url'

type ExplosionSample = keyof typeof EXPLOSION_SAMPLE_URLS
export type LaunchSample = keyof typeof LAUNCH_SAMPLE_URLS

const EXPLOSION_SAMPLE_URLS = {
  surface: surfaceExplosionUrl,
  heavy: heavyExplosionUrl,
} as const

const LAUNCH_SAMPLE_URLS = {
  torpedo: torpedoUrl,
  light: cannon08Url,
  medium: cannon06Url,
  heavy: cannon04Url,
  superHeavy: cannon09Url,
  thunder: cannon09bUrl,
} as const

// Load each recording once per context. Skip cues until ready, including failed samples.
function preload<K extends string>(ctx: AudioContext, urls: Record<K, string>) {
  const buffers: Partial<Record<K, AudioBuffer>> = {}
  for (const key of Object.keys(urls) as K[]) {
    void fetch(urls[key])
      .then(response => {
        if (!response.ok) throw new Error(`Failed to load audio sample: ${response.status}`)
        return response.arrayBuffer()
      })
      .then(data => ctx.decodeAudioData(data.slice(0)))
      .then(buffer => { buffers[key] = buffer })
      .catch(() => {})
  }
  return buffers
}

export class CombatSamples {
  private readonly explosionBuffers
  private readonly launchBuffers

  constructor(private readonly ctx: AudioContext) {
    this.explosionBuffers = preload(ctx, EXPLOSION_SAMPLE_URLS)
    this.launchBuffers = preload(ctx, LAUNCH_SAMPLE_URLS)
  }

  playExplosion(
    dst: AudioNode,
    sample: ExplosionSample,
    start: number,
    volume: number,
    playbackRate: number,
    filter?: { type: BiquadFilterType, freq: number, Q: number },
  ): void {
    const ctx = this.ctx
    const buffer = this.explosionBuffers[sample]
    if (!buffer) return

    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.playbackRate.setValueAtTime(playbackRate, start)

    const gain = ctx.createGain()
    const duration = buffer.duration / playbackRate
    const fadeOutStart = Math.max(start + 0.03, start + duration - 0.060)
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(volume, start + 0.006)
    gain.gain.setValueAtTime(volume, fadeOutStart)
    gain.gain.linearRampToValueAtTime(0, start + duration)

    if (filter) {
      const filt = ctx.createBiquadFilter()
      filt.type = filter.type
      filt.frequency.value = filter.freq
      filt.Q.value = filter.Q
      src.connect(filt)
      filt.connect(gain)
    } else {
      src.connect(gain)
    }

    gain.connect(dst)
    src.start(start)
    src.stop(start + duration + 0.02)
  }

  playLaunch(
    dst: AudioNode,
    sample: LaunchSample,
    start: number,
    volume: number,
    playbackRate: number,
    filter?: { type: BiquadFilterType, freq: number, Q: number },
    bassCutoff = 110,
    maxDuration = Infinity,
  ): void {
    const ctx = this.ctx
    const buffer = this.launchBuffers[sample]
    if (!buffer) return

    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.playbackRate.setValueAtTime(playbackRate, start)

    const gain = ctx.createGain()
    const cannon = sample !== 'torpedo'
    const duration = Math.min(buffer.duration / playbackRate, maxDuration)
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(volume, start + 0.010)
    if (cannon && maxDuration > 0.65) {
      // Preserve the body of the slowed recording, then roll off the bass tail.
      gain.gain.setValueAtTime(volume, start + duration * 0.2)
      gain.gain.exponentialRampToValueAtTime(volume * 0.16, start + duration * 0.7)
      gain.gain.linearRampToValueAtTime(0, start + duration)
    } else if (cannon) {
      // The recordings contain sustained bass, especially at battleship playback rates.
      gain.gain.setValueAtTime(volume, start + Math.min(0.18, duration / 2))
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    } else {
      gain.gain.setValueAtTime(volume, start + Math.max(0.025, duration - 0.070))
      gain.gain.linearRampToValueAtTime(0, start + duration)
    }

    let output: AudioNode = src
    if (cannon) {
      const cut = ctx.createBiquadFilter()
      cut.type = 'highpass'
      cut.frequency.value = bassCutoff
      cut.Q.value = 0.7
      output.connect(cut)
      output = cut
    }
    if (filter) {
      const filt = ctx.createBiquadFilter()
      filt.type = filter.type
      filt.frequency.value = filter.freq
      filt.Q.value = filter.Q
      output.connect(filt)
      output = filt
    }
    output.connect(gain)
    gain.connect(dst)
    src.start(start)
    src.stop(start + duration + 0.02)
  }
}
