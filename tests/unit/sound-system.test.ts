import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SoundSystem } from '../../src/game/audio/sounds'
import { BGM_TRACKS } from '../../src/game/audio/music-tracks'
import type { CombatEvent } from '../../src/game/simulation/types'

it('uses only the 28 bundled Pages tracks across all scenes', () => {
  const tracks = new Set(Object.values(BGM_TRACKS).flatMap(mode => mode.urls))
  expect(tracks.size).toBe(28)
  for (const url of tracks) expect(url).toContain('/assets/audio/patrol/')
})

class Param {
  value = 0
  setValueAtTime(value: number) { this.value = value }
  linearRampToValueAtTime(value: number) { this.value = value }
  exponentialRampToValueAtTime(value: number) { this.value = value }
  setTargetAtTime(value: number) { this.value = value }
}
class Node {
  gain = new Param()
  pan = new Param()
  frequency = new Param()
  Q = new Param()
  playbackRate = new Param()
  threshold = new Param()
  knee = new Param()
  ratio = new Param()
  attack = new Param()
  release = new Param()
  connect = vi.fn()
  disconnect = vi.fn()
  start = vi.fn()
  stop = vi.fn()
}
class Context {
  currentTime = 0
  sampleRate = 100
  state = 'running'
  destination = new Node()
  gains: Node[] = []
  panners: Node[] = []
  resume = vi.fn(async () => { this.state = 'running' })
  createDynamicsCompressor() { return new Node() }
  createGain() { const node = new Node(); this.gains.push(node); return node }
  createStereoPanner() { const node = new Node(); this.panners.push(node); return node }
  createBufferSource() { return new Node() }
  createOscillator() { return new Node() }
  createBiquadFilter() { return new Node() }
  createBuffer(_channels: number, length: number) {
    const data = new Float32Array(length)
    return { duration: length / this.sampleRate, getChannelData: () => data }
  }
}
class Music {
  static all: Music[] = []
  static blocked = false
  volume = 0
  currentTime = 17
  paused = true
  loop = false
  preload = ''
  onended: (() => void) | null = null
  play = vi.fn(async () => {
    if (Music.blocked) throw new Error('autoplay blocked')
    this.paused = false
  })
  pause = vi.fn(() => { this.paused = true })
  constructor(public src: string) { Music.all.push(this) }
}
const fired = (tick: number, x = 0): CombatEvent => ({
  tick, type: 'weapon.fired', weaponId: 'weapon.torpedo.533mm.basic', position: { x, y: 0, z: 0 },
})
const settle = async () => { await Promise.resolve(); await Promise.resolve() }

// Carry the asset URL through the same byte copy and decode path as a real fetch.
async function withSamples(samples: Record<string, { duration: number }>) {
  vi.stubGlobal('fetch', async (url: string) => ({
    ok: true, arrayBuffer: async () => new TextEncoder().encode(url).buffer,
  }))
  const sound = new SoundSystem()
  const ctx = sound.getAudioContext() as unknown as Context
  Object.assign(ctx, {
    decodeAudioData: async (data: ArrayBuffer) => {
      const url = new TextDecoder().decode(data)
      return Object.entries(samples).find(([name]) => url.includes(name))?.[1] ?? null
    },
  })
  await new Promise(resolve => setTimeout(resolve, 0))
  return { sound, ctx }
}

describe('SoundSystem mix and playback lifecycle', () => {
  it('tracks wave charge speed and cancellation and releases only on the firing event', async () => {
    const sample = { duration: 7 }
    const { sound, ctx } = await withSamples({ 'wave-cannon.wav': sample })
    const sources = vi.spyOn(ctx, 'createBufferSource')
    const ship = { weapons: [{ waveCharge: { startedAt: 10, fireAt: 46 } }] } as import('../../src/game/simulation/types').ShipEntity
    sound.syncWaveCharge(ship, 10, 1)
    sound.syncWaveCharge(ship, 11, 1)
    expect(sources).toHaveBeenCalledTimes(1)
    const first = sources.mock.results[0]!.value
    expect(first.start).toHaveBeenCalledWith(0, 0)
    expect(first.stop).toHaveBeenCalledWith(1.2)
    sound.syncWaveCharge(ship, 28, 2)
    expect(first.stop).toHaveBeenLastCalledWith()
    const resumed = sources.mock.results[1]!.value
    expect(resumed.playbackRate.value).toBe(2)
    expect(resumed.start.mock.calls[0][1]).toBeCloseTo(.6)
    expect(resumed.stop.mock.calls[0][0]).toBeCloseTo(.3)
    sound.syncWaveCharge(undefined, 29, 2)
    expect(resumed.stop).toHaveBeenLastCalledWith()
    expect(sources).toHaveBeenCalledTimes(2)
    sound.processEvents([{ ...fired(46), sourceId: 'ship.player', weaponId: 'weapon.gun.wave', salvoCount: 3 }], 46)
    expect(sources).toHaveBeenCalledTimes(3)
    expect(sources.mock.results[2]!.value.buffer).toBe(sample)
    expect(sources.mock.results[2]!.value.start).toHaveBeenCalledWith(0, 1.2)
  })

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date', 'performance'] })
    Music.all = []
    Music.blocked = false
    vi.stubGlobal('AudioContext', Context)
    vi.stubGlobal('Audio', Music)
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('sounds two short detection pulses and respects pause and effects mute', () => {
    const sound = new SoundSystem()
    const ctx = sound.getAudioContext() as unknown as Context
    const tones = vi.spyOn(ctx, 'createOscillator')
    sound.setPaused(true)
    sound.playSpottedWarning()
    sound.setPaused(false)
    sound.setEffectsVolume(0)
    sound.playSpottedWarning()
    expect(tones).not.toHaveBeenCalled()
    sound.setEffectsVolume(.8)
    sound.playSpottedWarning()
    expect(tones).toHaveBeenCalledTimes(2)
    for (const [i, result] of tones.mock.results.entries()) {
      expect(result.value.start).toHaveBeenCalledWith(i * .16)
      expect(result.value.stop).toHaveBeenCalledOnce()
    }
  })

  it('retries blocked music on unlock and resumes the audio context', async () => {
    const sound = new SoundSystem()
    Music.blocked = true
    sound.setBgmEnabled(true, 'title')
    await settle()
    expect(Music.all[0]!.paused).toBe(true)
    Music.blocked = false
    ;(sound.getAudioContext() as unknown as Context).state = 'suspended'
    sound.unlock()
    await settle()
    expect(Music.all).toHaveLength(1)
    expect(Music.all[0]!.play).toHaveBeenCalledTimes(2)
    expect(sound.getAudioContext().state).toBe('running')
    await vi.advanceTimersByTimeAsync(750)
    expect(Music.all[0]!.volume).toBeCloseTo(0.42 * 0.7)
  })

  it('alternates preparation music and uses dedicated title, victory and defeat loops', () => {
    const sound = new SoundSystem()
    sound.setBgmEnabled(true, 'title')
    expect(Music.all.at(-1)!.src).toContain('dawn-fleet.mp3')
    expect(Music.all.at(-1)!.loop).toBe(true)
    sound.setBgmMode('prep')
    for (const track of ['drydock.mp3', 'dockyard.mp3', 'blueprint.mp3', 'chart-room.mp3']) {
      const current = Music.all.at(-1)!
      expect(current.src).toContain(track)
      expect(current.loop).toBe(false)
      current.onended!()
    }
    expect(Music.all.at(-1)!.src).toContain('drydock.mp3')
    sound.setBgmMode('results')
    expect(Music.all.at(-1)!.src).toContain('homeward.mp3')
    expect(Music.all.at(-1)!.loop).toBe(true)
    sound.setBgmMode('defeat')
    expect(Music.all.at(-1)!.src).toContain('last-watch.mp3')
    expect(Music.all.at(-1)!.loop).toBe(true)
  })

  it('keeps the briefing loop on departure and rotates the first battle track by stage', async () => {
    const sound = new SoundSystem()
    sound.beginBriefing(1, true)
    await settle()
    sound.beginSortie(1, true)
    expect(Music.all).toHaveLength(1)
    expect(Music.all[0]!.src).toContain('night-patrol.mp3')
    expect(Music.all[0]!.loop).toBe(true)
    expect(Music.all[0]!.currentTime).toBe(17)
    sound.setBgmMode('normal')
    await settle()
    const first = Music.all[1]!.src
    sound.beginSortie(2, true)
    sound.setBgmMode('normal')
    await settle()
    expect(Music.all[3]!.src).not.toEqual(first)
    sound.setBgmMode('defeat')
    sound.setBgmMode('results')
    expect(Music.all[4]!.src).not.toEqual(Music.all[5]!.src)
  })

  it.each([
    [10, 'glass-sea', 'leviathan'],
    [20, 'northbound', 'whiteout'],
    [21, 'night-patrol', 'iron-tempest'],
    [23, 'silent-bearing', 'whiteout'],
    [24, 'northbound', 'black-orbit'],
    [30, 'glass-sea', 'last-meridian'],
  ] as const)('keeps the approach loop and selects the boss theme for stage %i', (stage, approach, boss) => {
    const sound = new SoundSystem()
    sound.beginBriefing(stage, true)
    sound.beginSortie(stage, true)
    expect(Music.all).toHaveLength(1)
    expect(Music.all[0]!.src).toContain(approach + '.mp3')
    expect(Music.all[0]!.loop).toBe(true)
    sound.setBgmMode('bossBattle')
    expect(Music.all.at(-1)!.src).toContain(boss + '.mp3')
    expect(Music.all.at(-1)!.loop).toBe(true)
  })

  it('cycles the eleven battle tracks and switches to separate looping boss cues', async () => {
    const sound = new SoundSystem()
    sound.beginSortie(1, true)
    sound.setBgmMode('normal')
    for (const track of [
      'undertow', 'red-shift', 'vector', 'first-salvo', 'iron-rain', 'breakwater',
      'rip-current', 'crosscurrent', 'thin-line', 'skyfire', 'daybreak',
    ]) {
      const current = Music.all.at(-1)!
      expect(current.src).toContain(track + '.mp3')
      expect(current.loop).toBe(false)
      current.onended!()
    }
    expect(Music.all.at(-1)!.src).toContain('undertow.mp3')
    for (const [mode, track] of [['boss', 'black-signal'], ['bossBattle', 'iron-tempest']] as const) {
      sound.setBgmMode(mode)
      await settle()
      await vi.advanceTimersByTimeAsync(200)
      const active = Music.all.filter(audio => !audio.paused)
      expect(active).toHaveLength(1)
      expect(active[0]!.src).toContain(track + '.mp3')
      expect(active[0]!.loop).toBe(true)
    }
  })

  it('crossfades modes, ducks speech, and pauses/resumes without seeking', async () => {
    const sound = new SoundSystem()
    sound.setBgmEnabled(true, 'cruise')
    await settle()
    await vi.advanceTimersByTimeAsync(750)
    const old = Music.all[0]!
    sound.setBgmMode('normal')
    await settle()
    expect(old.paused).toBe(false)
    expect(Music.all[1]!.paused).toBe(false)
    await vi.advanceTimersByTimeAsync(750)
    expect(old.paused).toBe(true)
    const current = Music.all[1]!
    sound.setMusicVolume(0.5)
    sound.setVoiceActive(true)
    await vi.advanceTimersByTimeAsync(500)
    expect(current.volume).toBeCloseTo(0.44 * 0.5 * 0.3)
    sound.setPaused(true)
    expect(current.paused).toBe(true)
    expect(current.currentTime).toBe(17)
    sound.setPaused(false)
    await settle()
    expect(current.paused).toBe(false)
    expect(Music.all).toHaveLength(2)
    sound.setVoiceActive(false)
    await vi.advanceTimersByTimeAsync(750)
    expect(current.volume).toBeCloseTo(0.22)
  })

  it('attenuates and pans events, deduplicates ticks, and bounds busy salvos', () => {
    const sound = new SoundSystem()
    const ctx = sound.getAudioContext() as unknown as Context
    sound.processEvents([fired(1, 900)], 1, { x: 0, y: 0 })
    expect(ctx.panners[0]!.pan.value).toBeCloseTo(0.75 / Math.SQRT2)
    expect(ctx.gains[1]!.gain.value).toBeCloseTo(0.5)
    sound.processEvents([fired(1)], 1)
    expect(ctx.panners).toHaveLength(1)
    sound.processEvents(Array.from({ length: 50 }, () => fired(2)), 2)
    expect(ctx.panners).toHaveLength(8)
    const main = { ...fired(3), sourceId: 'ship.player', weaponId: 'weapon.gun.500mm.debug' }
    sound.processEvents([main, main, main], 3)
    expect(ctx.panners).toHaveLength(10)
    ctx.currentTime = 4
    sound.processEvents([fired(4, -2000)], 4, { x: 0, y: 0 })
    expect(ctx.panners.at(-1)!.pan.value).toBe(-0.85)
    expect(ctx.panners[0]!.disconnect).toHaveBeenCalledOnce()
  })

  it('plays one underwater blast for an area-only depth charge', () => {
    const sound = new SoundSystem()
    const ctx = sound.getAudioContext() as unknown as Context
    const oscillators = vi.spyOn(ctx, 'createOscillator')
    const event = { ...fired(1), type: 'weapon.missed' as const, weaponId: 'weapon.torpedo.depth', blastRadius: 180 }
    sound.processEvents([event], 1)
    expect(oscillators).toHaveBeenCalledTimes(2)
    ctx.currentTime = 1
    sound.processEvents([{ ...event, tick: 2, blastRadius: undefined }], 2)
    expect(ctx.panners[0]!.disconnect).not.toHaveBeenCalled()
  })

  it('prepares the railgun once and retains the crack and fading echo at common sample rates', () => {
    for (const rate of [44100, 48000]) {
      let prepare: () => void
      vi.stubGlobal('requestIdleCallback', (callback: () => void) => { prepare = callback })
      const sound = new SoundSystem()
      const ctx = sound.getAudioContext() as unknown as Context
      ctx.sampleRate = rate
      const buffers = vi.spyOn(ctx, 'createBuffer')
      prepare!()
      sound.processEvents([{ ...fired(1), weaponId: 'weapon.gun.railgun' }], 1)
      expect(buffers).toHaveBeenCalledTimes(1)
      const samples = buffers.mock.results[0]!.value.getChannelData(0) as Float32Array
      const rms = (from: number, to: number) => {
        const segment = samples.subarray(Math.round(from * rate), Math.round(to * rate))
        return Math.sqrt(segment.reduce((sum, s) => sum + s * s, 0) / segment.length)
      }
      expect(samples.every(s => Math.abs(s) < 1)).toBe(true)
      expect(Math.abs(samples[0]!)).toBe(0)
      expect(Math.abs(samples.at(-1)!)).toBe(0)
      expect(rms(.058, .08)).toBeGreaterThan(2 * rms(0, .05))
      expect(rms(.8, .95)).toBeGreaterThan(.002)
      expect(rms(1.32, 1.42)).toBeLessThan(rms(.8, .95))
    }
  })

  it('mixes decoded recoil into cached pulses without filling their silent gaps', async () => {
    const layer = { duration: 1.5, getChannelData: () => new Float32Array(72000).fill(.45) }
    const { sound, ctx } = await withSamples({ 'recoil.wav': layer })
    ctx.sampleRate = 48000
    const sources = vi.spyOn(ctx, 'createBufferSource')
    for (const tick of [1, 2]) {
      sound.processEvents([{ ...fired(tick), weaponId: 'weapon.gun.laser', salvoCount: 1 }], tick)
    }
    expect(sources).toHaveBeenCalledTimes(2)
    const pulse = sources.mock.results[0]!.value.buffer
    expect(sources.mock.results[1]!.value.buffer).toBe(pulse)
    const data = pulse.getChannelData(0) as Float32Array
    for (let start = 0; start < data.length; start += 4800) {
      expect(data[start]).toBeGreaterThan(.25)
      expect(data.slice(start + 4080, start + 4800).every(x => x === 0)).toBe(true)
    }
  })

  it('reuses distinct energy shots, bounds salvos and frees short voices during rapid fire', () => {
    const sound = new SoundSystem()
    const ctx = sound.getAudioContext() as unknown as Context
    ctx.sampleRate = 48000
    const buffers = vi.spyOn(ctx, 'createBuffer')
    const sources = vi.spyOn(ctx, 'createBufferSource')
    const fire = (tick: number, weaponId: string, salvoCount = 1) =>
      sound.processEvents([{ ...fired(tick), weaponId, salvoCount }], tick)
    fire(1, 'weapon.gun.railgun', 7)
    expect(sources).toHaveReturnedTimes(3)
    expect(sources.mock.results[1]!.value.start).toHaveBeenCalledWith(.039)
    fire(2, 'weapon.gun.laser.krypton')
    expect(sources.mock.results[3]!.value.buffer.duration).toBeCloseTo(1.72)
    fire(3, 'weapon.aa.pulse-laser.ii')
    const pulse = sources.mock.results[4]!.value
    expect(pulse.start).toHaveBeenCalledWith(0, 0, .2)
    expect(buffers).toHaveBeenCalledTimes(3)
    const samples = pulse.buffer.getChannelData(0) as Float32Array
    for (let offset = 0; offset < samples.length; offset += 4800) {
      expect(samples.slice(offset, offset + 4080).some(x => Math.abs(x) > .3)).toBe(true)
      expect(samples.slice(offset + 4080, offset + 4800).every(x => x === 0)).toBe(true)
    }
    ctx.currentTime = .42
    fire(4, 'weapon.gun.laser', 3)
    expect(sources.mock.results[5]!.value.buffer).toBe(pulse.buffer)
    expect(sources.mock.results[5]!.value.start).toHaveBeenCalledWith(.42, 0, .4)
    expect(ctx.panners[0]!.disconnect).not.toHaveBeenCalled()
    expect(ctx.panners[1]!.disconnect).not.toHaveBeenCalled()
    expect(ctx.panners[2]!.disconnect).toHaveBeenCalledOnce()
    sound.setPaused(true)
    fire(5, 'weapon.gun.railgun')
    expect(sources).toHaveReturnedTimes(6)
  })

  it('applies music mute while paused before playback resumes', async () => {
    const sound = new SoundSystem()
    sound.setBgmEnabled(true, 'title')
    await settle()
    await vi.advanceTimersByTimeAsync(750)
    sound.setPaused(true)
    sound.setMusicVolume(0)
    sound.setPaused(false)
    await settle()
    expect(Music.all[0]!.paused).toBe(false)
    expect(Music.all[0]!.volume).toBe(0)
  })

  it('reserves the player railgun cue when other ships fill the firing window', () => {
    const sound = new SoundSystem()
    const ctx = sound.getAudioContext() as unknown as Context
    sound.processEvents(Array.from({ length: 8 }, () => fired(1)), 1)
    expect(ctx.panners).toHaveLength(8)
    const sources = vi.spyOn(ctx, 'createBufferSource')
    const rail = { ...fired(2), weaponId: 'weapon.gun.railgun', salvoCount: 1 }
    sound.processEvents([{ ...rail, sourceId: 'ship.enemy' }, { ...rail, sourceId: 'ship.player' }], 2)
    expect(sources).toHaveBeenCalledTimes(1)
    expect(ctx.panners).toHaveLength(9)
  })

  it('plays the player main battery through a saturated battle without cutting older voices', async () => {
    const sample = { duration: 3.45 }
    const { sound, ctx } = await withSamples({ 'cannon-09b.mp3': sample })
    for (let tick = 1; tick <= 4; tick++) {
      ctx.currentTime = tick * 0.15
      sound.processEvents(Array.from({ length: 10 }, () => fired(tick)), tick)
    }
    expect(ctx.panners).toHaveLength(28)
    const sources = vi.spyOn(ctx, 'createBufferSource')
    sound.processEvents([{ ...fired(5), sourceId: 'ship.player', weaponId: 'weapon.gun.500mm.debug', salvoCount: 3 }], 5)
    expect(sources.mock.results.filter(({ value }) => value.buffer === sample)).toHaveLength(3)
    expect(ctx.panners[0]!.disconnect).not.toHaveBeenCalled()
    ctx.currentTime += 2.3
    sound.processEvents([fired(6)], 6)
    expect(ctx.panners[28]!.disconnect).not.toHaveBeenCalled()
    ctx.currentTime += 1.4
    sound.processEvents([fired(7)], 7)
    expect(ctx.panners[28]!.disconnect).toHaveBeenCalledOnce()
  })

  it.each([100, 203, 460, 500])('lets a %i mm salvo ring out without sustained tones', async caliber => {
    const sample = { duration: 4 }
    const { sound, ctx } = await withSamples({ 'cannon-08.mp3': sample, 'cannon-04.mp3': sample, 'cannon-09b.mp3': sample })
    const oscillators = vi.spyOn(ctx, 'createOscillator')
    const sources = vi.spyOn(ctx, 'createBufferSource')
    const filters = vi.spyOn(ctx, 'createBiquadFilter')
    sound.processEvents([{ ...fired(1), weaponId: `weapon.gun.${caliber}mm`, salvoCount: 3 }], 1)
    expect(oscillators).not.toHaveBeenCalled()
    const cut = filters.mock.results.find(({ value }) => value.type === 'highpass')!.value.frequency.value
    expect(cut).toBeGreaterThanOrEqual(55)
    expect(cut).toBeLessThanOrEqual(110)
    const shots = sources.mock.results.filter(({ value }) => value.buffer === sample)
    expect(shots).toHaveLength(3)
    for (const { value } of shots) {
      const length = value.stop.mock.calls[0][0] - value.start.mock.calls[0][0]
      expect(length).toBeGreaterThan(caliber >= 460 ? 1.9 : 1.2)
      expect(length).toBeLessThan(2.6)
    }
  })

  it('selects cannon samples and pitch by bore in mm, independent of barrel length', async () => {
    const light = { duration: 4 }, thunder = { duration: 4 }
    const { sound, ctx } = await withSamples({ 'cannon-08.mp3': light, 'cannon-09b.mp3': thunder })
    const sources = vi.spyOn(ctx, 'createBufferSource')
    let tick = 0
    const pitch = (id: string, sample: typeof light) => {
      sources.mockClear()
      sound.processEvents([{ ...fired(++tick), weaponId: 'weapon.gun.' + id }], tick)
      const shot = sources.mock.results.find(({ value }) => value.buffer === sample)
      expect(shot, id).toBeDefined()
      return shot!.value.playbackRate.value
    }
    expect(pitch('hayate.forward', light)).toBe(pitch('76mm.patrol', light))
    expect(pitch('100mm.l30', light)).toBe(pitch('100mm.l65', light))
    expect(pitch('460mm.l45', thunder)).toBe(pitch('460mm.l60', thunder))
    expect(pitch('500mm.debug', thunder)).toBeLessThan(pitch('460mm.l45', thunder))
  })

  it('deepens the report through 1000 mm without multiplying the pressure tail per barrel', async () => {
    const sample = { duration: 4 }
    const { sound, ctx } = await withSamples({ 'cannon-08.mp3': sample, 'cannon-04.mp3': sample, 'cannon-09b.mp3': sample })
    const sources = vi.spyOn(ctx, 'createBufferSource')
    let previous = Infinity
    for (const mm of [100, 203, 460, 500, 1000]) {
      sources.mockClear()
      sound.processEvents([{ ...fired(mm), weaponId: 'weapon.gun.' + mm + 'mm', salvoCount: 3 }], mm)
      const shots = sources.mock.results.filter(({ value }) => value.buffer === sample)
      const rate = shots[0]!.value.playbackRate.value
      expect(rate).toBeLessThan(previous)
      previous = rate
      expect(sources).toHaveBeenCalledTimes(mm === 100 ? 9 : 10)
    }
  })

  it('keeps one continuous, fading rumble through the end of a 50 cm salvo', () => {
    const sound = new SoundSystem()
    const ctx = sound.getAudioContext() as unknown as Context
    ctx.sampleRate = 48000
    const sources = vi.spyOn(ctx, 'createBufferSource')
    const fire = (tick: number) => {
      sources.mockClear()
      sound.processEvents([{ ...fired(tick), weaponId: 'weapon.gun.500mm.debug', salvoCount: 3 }], tick)
      return sources.mock.results[0]!.value
    }
    const shot = fire(1)
    expect(fire(2).buffer).toBe(shot.buffer)
    const samples: Float32Array = shot.buffer.getChannelData(0)
    const rate = ctx.sampleRate * shot.playbackRate.value
    const rms = (start: number, end: number) => {
      const block = samples.subarray(start * rate, end * rate)
      return Math.sqrt(block.reduce((sum, x) => sum + x * x, 0) / block.length)
    }
    for (let i = 0; i < 12; i++) expect(rms(i / 5, (i + 1) / 5)).toBeGreaterThan(.01)
    expect(rms(3.4, 3.5)).toBeLessThan(.004)
  })

  it('uses screen-space left/right for the isometric camera', () => {
    const sound = new SoundSystem()
    const ctx = sound.getAudioContext() as unknown as Context
    sound.processEvents([
      { ...fired(1), position: { x: 0, y: 900, z: 0 } },
      { ...fired(1), position: { x: 900, y: 900, z: 0 } },
    ], 1, { x: 0, y: 0 })
    expect(ctx.panners[0]!.pan.value).toBeLessThan(0)
    expect(ctx.panners[1]!.pan.value).toBe(0)
  })

  it('releases a weapon with a distinct descending latch and respects mute and pause', () => {
    const sound = new SoundSystem()
    const ctx = sound.getAudioContext() as unknown as Context
    const oscillators = vi.spyOn(ctx, 'createOscillator')
    const noise = vi.spyOn(ctx, 'createBufferSource')
    sound.setEffectsVolume(0)
    sound.playDesignRemove()
    sound.setEffectsVolume(1)
    sound.setPaused(true)
    sound.playDesignRemove()
    expect(oscillators).not.toHaveBeenCalled()
    expect(noise).not.toHaveBeenCalled()
    sound.setPaused(false)
    sound.playDesignRemove()
    const [latch, bracket] = oscillators.mock.results.map(result => result.value)
    expect(latch.frequency.value).toBe(1430)
    expect(bracket.frequency.value).toBe(632)
    expect(latch.start.mock.calls[0][0]).toBeLessThan(bracket.start.mock.calls[0][0])
    expect(noise).toHaveBeenCalledTimes(2)
  })

  it('unlocks each standalone designer UI sound and tolerates blocked resume', async () => {
    const sound = new SoundSystem()
    const ctx = sound.getAudioContext() as unknown as Context
    const actions = [
      () => sound.playWeaponSelected('gun'), () => sound.playSpeedChange('up'),
      () => sound.playDesignSelect(), () => sound.playDesignPlace(), () => sound.playDesignRemove(),
      () => sound.playDesignEquip(), () => sound.playDesignBack(),
      () => sound.playDesignConfirm(), () => sound.playDesignDenied(),
    ]
    for (const action of actions) {
      ctx.state = 'suspended'
      action()
    }
    expect(ctx.resume).toHaveBeenCalledTimes(actions.length)
    ctx.state = 'suspended'
    ctx.resume.mockRejectedValueOnce(new Error('user gesture required'))
    sound.playDesignSelect()
    await settle()
  })

  it('silences outgoing crossfade tails when music is muted or voice starts', async () => {
    for (const change of ['mute', 'voice']) {
      const sound = new SoundSystem()
      sound.setBgmEnabled(true, 'title')
      await settle()
      await vi.advanceTimersByTimeAsync(750)
      const outgoing = Music.all.at(-1)!
      sound.setBgmMode('normal')
      await settle()
      if (change === 'mute') sound.setMusicVolume(0)
      else sound.setVoiceActive(true)
      await vi.advanceTimersByTimeAsync(160)
      expect(outgoing.volume).toBe(0)
      expect(outgoing.paused).toBe(true)
      sound.setBgmEnabled(false)
      await vi.advanceTimersByTimeAsync(800)
    }
  })

  it('ignores intercepted projectiles, plays sinking ships, and keeps effects/music independent', async () => {
    const sound = new SoundSystem()
    const ctx = sound.getAudioContext() as unknown as Context
    const bus = sound.getEffectsDestination() as unknown as Node
    sound.processEvents([{ tick: 1, type: 'entity.destroyed', targetId: 'projectile.1' }], 1)
    expect(ctx.panners).toHaveLength(0)
    sound.processEvents([{ tick: 2, type: 'entity.destroyed', targetId: 'ship.enemy.1' }], 2)
    expect(ctx.panners).toHaveLength(1)
    sound.setBgmEnabled(true)
    await settle()
    sound.setEffectsVolume(0)
    expect(bus.gain.value).toBe(0)
    await vi.advanceTimersByTimeAsync(750)
    expect(Music.all[0]!.volume).toBeGreaterThan(0)
    sound.setEffectsVolume(2)
    expect(bus.gain.value).toBe(1)
    sound.setPaused(true)
    sound.processEvents([fired(3)], 3)
    expect(ctx.panners).toHaveLength(1)
    expect(bus.gain.value).toBe(0)
    sound.setPaused(false)
    expect(bus.gain.value).toBe(1)
    sound.processEvents([fired(3)], 3)
    expect(ctx.panners).toHaveLength(1)
    sound.reset()
    sound.processEvents([fired(1)], 1)
    expect(ctx.panners).toHaveLength(2)
  })

  it('keeps heavy cannon and underwater explosion buffers distinct', async () => {
    const cannon = { duration: 4 }, blast = { duration: 1 }
    const { sound, ctx } = await withSamples({ 'cannon-04.mp3': cannon, 'big-explosion1.mp3': blast })
    const sources = vi.spyOn(ctx, 'createBufferSource')
    sound.processEvents([{ ...fired(1), weaponId: 'weapon.gun.203mm' }], 1)
    expect(sources.mock.results.some(({ value }) => value.buffer === cannon)).toBe(true)
    sources.mockClear()
    sound.processEvents([{ ...fired(2), type: 'weapon.hit' }], 2)
    expect(sources.mock.results.some(({ value }) => value.buffer === blast)).toBe(true)
  })

  it('shares pending launch and blast loads and avoids retrying failed samples on each event', async () => {
    const requests = vi.mocked(fetch)
    const sound = new SoundSystem()
    const ctx = sound.getAudioContext() as unknown as Context
    const play = (tick: number) => sound.processEvents([fired(tick), { ...fired(tick), type: 'weapon.hit' }], tick)
    play(1)
    await new Promise(resolve => setTimeout(resolve, 0))
    play(2)
    expect(ctx.panners).toHaveLength(4)
    for (const name of ['torpedo.wav', 'big-explosion1.mp3']) {
      expect(requests.mock.calls.filter(([url]) => String(url).includes(name))).toHaveLength(1)
    }
  })

  it('plays one tube latch per torpedo salvo, even with four tubes', async () => {
    const latch = { duration: 0.9 }
    const { sound, ctx } = await withSamples({ 'torpedo.wav': latch })
    const sources = vi.spyOn(ctx, 'createBufferSource')
    const salvo = { ...fired(1), salvoCount: 4 }
    sound.processEvents([salvo], 1)
    sound.processEvents([salvo], 2)
    expect(sources.mock.results.filter(({ value }) => value.buffer === latch && value.start.mock.calls.length)).toHaveLength(1)
  })

  it('does not queue pre-gesture battle sounds in a suspended context', () => {
    const sound = new SoundSystem()
    const ctx = sound.getAudioContext() as unknown as Context
    ctx.state = 'suspended'
    sound.processEvents([fired(1)], 1)
    expect(ctx.panners).toHaveLength(0)
    sound.unlock()
    sound.processEvents([fired(1), fired(2)], 2)
    expect(ctx.panners).toHaveLength(1)
  })

  it('allows music unlock and event processing without Web Audio support', () => {
    vi.stubGlobal('AudioContext', undefined)
    const sound = new SoundSystem()
    expect(() => sound.unlock()).not.toThrow()
    expect(() => sound.playDesignSelect()).not.toThrow()
    expect(() => sound.processEvents([fired(1)], 1)).not.toThrow()
  })
})
