import { ballisticProfile } from '../simulation/gun-profiles'
import { energyBuffer, playEnergyShot, type EnergyShot } from './energy-shot'
import { cannonBlast } from './cannon-blast'
import { isDepthCharge } from '../simulation/depth-charge'
import { BGM_TRACKS, bossTrackIndex, type BgmMode } from './music-tracks'
import { traceFor } from '../data/extended-weapons'
import type { CombatEvent, WeaponType } from '../simulation/types'
import dockCloseUrl from '../../assets/audio/ui/dock-close.wav?url'
import dockOpenUrl from '../../assets/audio/ui/dock-open.wav?url'
import buttonUrl from '../../assets/audio/ui/bridge-switch.wav?url'
import surfaceExplosionUrl from '../../assets/audio/soundeffect-lab/bomb4.mp3?url'
import heavyExplosionUrl from '../../assets/audio/soundeffect-lab/big-explosion1.mp3?url'
import cannon04Url from '../../assets/audio/cannon/cannon-04.mp3?url'
import cannon06Url from '../../assets/audio/cannon/cannon-06.mp3?url'
import cannon08Url from '../../assets/audio/cannon/cannon-08.mp3?url'
import cannon09Url from '../../assets/audio/cannon/cannon-09.mp3?url'
import cannon09bUrl from '../../assets/audio/cannon/cannon-09b.mp3?url'
import torpedoUrl from '../../assets/audio/patrol/torpedo.wav?url'
import { inferWeaponSoundClass, inferWeaponType, type WeaponSoundClass } from './weapon-audio'

type ExplosionSample = keyof typeof EXPLOSION_SAMPLE_URLS
type LaunchSample = keyof typeof LAUNCH_SAMPLE_URLS
type SpeedDirection = 'up' | 'down'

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

export class SoundSystem {
  private actx: AudioContext | null = null
  private bus: DynamicsCompressorNode | null = null
  private energyBuffers: Partial<Record<EnergyShot, AudioBuffer>> = {}
  private blastBuffer?: AudioBuffer
  private lastProcessedTick = -1
  private explosionBuffers: Partial<Record<ExplosionSample, AudioBuffer>> = {}
  private explosionLoads: Partial<Record<ExplosionSample, Promise<AudioBuffer | null>>> = {}
  private launchBuffers: Partial<Record<LaunchSample, AudioBuffer>> = {}
  private launchLoads: Partial<Record<LaunchSample, Promise<AudioBuffer | null>>> = {}
  private bgmEnabled = false
  private buttonBuffer: Promise<AudioBuffer | null> | undefined
  private readonly dockBuffers: Partial<Record<'close' | 'open', AudioBuffer>> = {}
  private lastButtonTime = -Infinity
  private effectsGain: GainNode | null = null
  private eventDestination: AudioNode | null = null
  private activeEvents: { expires: number, node: GainNode, panner: StereoPannerNode }[] = []
  private effectWindowStart = -1
  private effectWindowCount = 0
  private paused = false
  private musicVolume = 0.7
  private effectsVolume = 0.8
  private voiceActive = false
  private bgmMode: BgmMode = 'normal'
  private bgmAudio: HTMLAudioElement | null = null
  private bgmFades = new Map<HTMLAudioElement, ReturnType<typeof setInterval>>()
  private bgmTrackIndex: Record<BgmMode, number> = {
    title: 0,
    prep: 0,
    intro: 0,
    cruise: 0,
    normal: 0,
    boss: 0,
    bossBattle: 0,
    results: 0,
    defeat: 0,
  }

  reset(): void {
    this.lastProcessedTick = -1
    for (const voice of this.activeEvents) {
      voice.node.disconnect()
      voice.panner.disconnect()
    }
    this.activeEvents = []
    this.effectWindowStart = -1
    this.effectWindowCount = 0
  }

  isBgmEnabled(): boolean {
    return this.bgmEnabled
  }

  setBgmEnabled(enabled: boolean, mode: BgmMode = this.bgmMode): void {
    const previousMode = this.bgmMode
    this.bgmMode = mode
    if (enabled === this.bgmEnabled) {
      if (enabled && this.bgmAudio && previousMode !== mode &&
          !BGM_TRACKS[previousMode].playlist && !BGM_TRACKS[mode].playlist &&
          this.trackUrl(previousMode) === this.trackUrl(mode)) {
        // Preserve playback when consecutive screens share one loop.
        this.updateMusicVolume()
      } else if (enabled && previousMode !== mode) {
        this.restartBgm()
      } else if (enabled && !this.bgmAudio) {
        this.startBgm()
      }
      return
    }
    this.bgmEnabled = enabled
    if (enabled) {
      this.startBgm()
    } else {
      this.stopBgm()
    }
  }

  toggleBgm(): boolean {
    this.setBgmEnabled(!this.bgmEnabled)
    return this.bgmEnabled
  }

  beginBriefing(stage: number, enabled: boolean): void {
    this.bgmTrackIndex.intro = (stage - 1) % BGM_TRACKS.intro.urls.length
    this.setBgmEnabled(enabled, 'intro')
  }

  beginSortie(stage: number, enabled: boolean): void {
    this.bgmTrackIndex.cruise = (stage - 1) % BGM_TRACKS.cruise.urls.length
    this.bgmTrackIndex.bossBattle = bossTrackIndex(stage)
    this.bgmTrackIndex.normal = (stage - 1) % BGM_TRACKS.normal.urls.length
    this.setBgmEnabled(enabled, 'cruise')
  }

  setBgmMode(mode: BgmMode): void {
    if (mode === this.bgmMode) return
    this.bgmMode = mode
    if (this.bgmEnabled) {
      this.restartBgm()
    }
  }

  /** Call from a user gesture; a rejected autoplay attempt is safe to retry. */
  unlock(): void {
    if (typeof AudioContext !== 'undefined') {
      const ctx = this.getCtx()
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
    }
    if (this.bgmEnabled && !this.paused) this.startBgm()
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return
    this.paused = paused
    this.updateEffectsVolume()
    if (paused) {
      if (this.bgmAudio) this.clearBgmFade(this.bgmAudio)
      this.bgmAudio?.pause()
      for (const audio of this.bgmFades.keys()) this.stopBgmAudio(audio)
    } else if (this.bgmEnabled) {
      this.startBgm()
    }
  }

  setMusicVolume(volume: number): void {
    this.musicVolume = clampVolume(volume)
    this.updateMusicVolume()
  }

  setEffectsVolume(volume: number): void {
    this.effectsVolume = clampVolume(volume)
    this.updateEffectsVolume()
  }

  setVoiceActive(active: boolean): void {
    if (this.voiceActive === active) return
    this.voiceActive = active
    this.updateMusicVolume()
  }

  getAudioContext(): AudioContext {
    return this.getCtx()
  }

  getEffectsDestination(): AudioNode {
    this.getCtx()
    return this.effectsGain!
  }

  processEvents(events: CombatEvent[], currentTick: number, listener?: { x: number, y: number }): void {
    if (this.paused || typeof AudioContext === 'undefined') {
      this.lastProcessedTick = currentTick
      return
    }
    const cue = events.find(ev => ev.tick > this.lastProcessedTick && ev.type.startsWith('rush.'))
    if (cue) {
      const ctx = this.getUiContext()
      if (ctx) {
        const pitch = cue.type === 'rush.started' ? 330 : cue.type === 'rush.ready' ? 880 : 550
        pulseTone(ctx, this.dest(), ctx.currentTime, pitch, 0.045, 0.075, 'triangle')
        pulseTone(ctx, this.dest(), ctx.currentTime + 0.065, pitch * 1.5, 0.036, 0.12, 'sine')
      }
    }
    const playerMain = (event: CombatEvent) => event.type === 'weapon.fired' &&
      event.sourceId === 'ship.player' && event.weaponId?.startsWith('weapon.gun.') &&
      inferWeaponSoundClass(event.weaponId) === 'cannon'
    // An area detonation has a blast radius but no direct-hit event.
    const explosion = (event: CombatEvent) => event.type === 'weapon.hit' ||
      (event.type === 'weapon.missed' && !!event.blastRadius && isDepthCharge(event.weaponId))
    const priority = (event: CombatEvent) => playerMain(event) ? -1 : event.type === 'entity.destroyed' ? 0
      : explosion(event) ? 1 : event.type === 'weapon.fired' ? 2 : 3
    const audible = events.filter(ev => ev.tick > this.lastProcessedTick &&
      (['weapon.fired', 'weapon.hit', 'weapon.missed'].includes(ev.type) ||
        (ev.type === 'entity.destroyed' && (ev.targetId?.startsWith('ship.') || ev.sourceId?.includes('.port.')))))
      .sort((a, b) => priority(a) - priority(b))
    for (const ev of audible) {
      if (ev.type === 'weapon.missed' && traceFor(ev.weaponId) === 'beam') continue
      const ctx = this.getCtx()
      if (ctx.state !== 'running') continue
      const now = ctx.currentTime
      this.activeEvents = this.activeEvents.filter(voice => {
        if (voice.expires > now) return true
        voice.node.disconnect()
        voice.panner.disconnect()
        return false
      })
      if (now - this.effectWindowStart >= 0.1 || this.effectWindowStart < 0) {
        this.effectWindowStart = now
        this.effectWindowCount = 0
      }
      // Leave room for gunfire arriving a tick after a burst of impacts.
      const main = playerMain(ev)
      if (this.activeEvents.length >= (main ? 32 : 28) || this.effectWindowCount >= (main ? 10 : 8)) continue
      const position = ev.position
      const dx = listener && position ? position.x - listener.x : 0
      const dy = listener && position ? position.y - listener.y : 0
      const distance = Math.hypot(dx, dy)
      const gain = ctx.createGain()
      gain.gain.value = 1 / (1 + (distance / 900) ** 2)
      const panner = ctx.createStereoPanner()
      panner.pan.value = Math.max(-0.85, Math.min(0.85, (dx - dy) / (Math.SQRT2 * 1200)))
      gain.connect(panner)
      panner.connect(this.getEffectsDestination())
      const voice = { expires: now + (ev.type === 'entity.destroyed' ? 4 : ev.type === 'weapon.missed' && !explosion(ev) ? 0.8 : 3.6), node: gain, panner }
      this.activeEvents.push(voice)
      this.effectWindowCount++
      this.eventDestination = gain
      try {
        if (ev.type === 'weapon.fired' && ev.weaponId) {
          voice.expires = this.playFired(inferWeaponSoundClass(ev.weaponId), ev.weaponId, ev.salvoCount ?? 1)
        } else if (explosion(ev)) {
          this.playShipHit(ev.damage ?? (isDepthCharge(ev.weaponId) ? 100 : 30), ev.weaponId ?? 'gun')
        } else if (ev.type === 'weapon.missed' && ev.weaponId) {
          this.playSplash(inferWeaponType(ev.weaponId))
        } else if (ev.type === 'entity.destroyed') {
          if (ev.sourceId?.includes('.port.')) this.playExplosionSample('heavy', now, .5, .85)
          else this.playSinking()
        }
      } finally {
        this.eventDestination = null
      }
    }
    this.lastProcessedTick = currentTick
  }

  playWeaponSelected(type: WeaponType): void {
    const ctx = this.getUiContext()
    if (!ctx) return
    const dst = this.dest()
    const now = ctx.currentTime
    const baseFreq: Record<WeaponType, number> = {
      gun: 310,
      secondary: 360,
      torpedo: 230,
      aa: 420,
      missile: 270,
    }
    const freq = baseFreq[type]

    filteredNoise(ctx, dst, now + 0.000, 0.070, 'bandpass',  420, 1.2, 0.001, 0.060)
    filteredNoise(ctx, dst, now + 0.014, 0.030, 'highpass', 2600, 0.7, 0.001, 0.040)
    pulseTone(ctx, dst, now + 0.028, freq,        0.035, 0.060, 'triangle')
    pulseTone(ctx, dst, now + 0.090, freq * 1.34, 0.026, 0.060, 'sine')
  }

  playSpeedChange(direction: SpeedDirection): void {
    const ctx = this.getUiContext()
    if (!ctx) return
    const dst = this.dest()
    const now = ctx.currentTime
    const startFreq = direction === 'up' ? 82 : 132
    const endFreq = direction === 'up' ? 132 : 74

    filteredNoise(ctx, dst, now + 0.000, 0.075, 'bandpass',  260, 1.4, 0.002, 0.075)
    filteredNoise(ctx, dst, now + 0.030, 0.035, 'lowpass',   120, 0.9, 0.010, 0.210)
    sweepTone(ctx, dst, now + 0.018, startFreq, endFreq, 0.070, 0.210)
    pulseTone(ctx, dst, now + 0.190, direction === 'up' ? 410 : 260, 0.026, 0.060, 'triangle')
  }

  playButton(): void {
    if (this.paused || this.effectsVolume === 0) return
    const ctx = this.getUiContext()
    if (!ctx) return
    const requested = performance.now()
    void this.buttonBuffer?.then(async buffer => {
      if (ctx.state === 'suspended') await ctx.resume().catch(() => {})
      if (!buffer || this.paused || this.effectsVolume === 0 || ctx.state !== 'running') return
      // Discard stale input after a slow load and coalesce simultaneous activations.
      if (performance.now() - requested > 250 || ctx.currentTime - this.lastButtonTime < 0.035) return
      this.lastButtonTime = ctx.currentTime
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.connect(this.getEffectsDestination())
      source.start()
    })
  }

  playDockDoor(action: 'close' | 'open'): void {
    if (this.paused || this.effectsVolume === 0) return
    const ctx = this.getUiContext()
    const buffer = this.dockBuffers[action]
    // Never play a late impact after the doors have moved on.
    if (!buffer || ctx?.state !== 'running') return
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = action === 'close' ? .84 : .9
    source.connect(this.getEffectsDestination())
    source.start()
  }

  playDesignSelect(): void {
    const ctx = this.getUiContext()
    if (!ctx) return
    const dst = this.dest()
    const now = ctx.currentTime
    filteredNoise(ctx, dst, now + 0.000, 0.026, 'bandpass', 1300, 1.4, 0.001, 0.035)
    pulseTone(ctx, dst, now + 0.006, 440, 0.030, 0.055, 'triangle')
    pulseTone(ctx, dst, now + 0.052, 660, 0.020, 0.060, 'sine')
  }

  playDesignPlace(): void {
    if (this.paused || this.effectsVolume === 0) return
    const ctx = this.getUiContext()
    if (!ctx) return
    const dst = this.dest()
    const now = ctx.currentTime
    this.lastButtonTime = now
    // A short contact followed by the bright snap of the locking tabs.
    sineDecay(ctx, dst, now, 365, .125, .001, .048)
    filteredNoise(ctx, dst, now, .105, 'bandpass', 1050, 1.1, .001, .024)
    const snap = now + .029
    filteredNoise(ctx, dst, snap, .145, 'bandpass', 3250, 1.6, .0005, .022)
    pulseTone(ctx, dst, snap, 1260, .075, .045, 'triangle')
    pulseTone(ctx, dst, snap, 2970, .032, .028, 'sine')
  }

  playDesignRemove(): void {
    if (this.paused || this.effectsVolume === 0) return
    const ctx = this.getUiContext()
    if (!ctx) return
    const dst = this.dest()
    const now = ctx.currentTime
    this.lastButtonTime = now
    // A latch opens, then the released bracket rattles down.
    pulseTone(ctx, dst, now, 1430, .026, .058, 'sine')
    filteredNoise(ctx, dst, now, .040, 'bandpass', 2800, 1.4, .001, .042)
    filteredNoise(ctx, dst, now + .054, .055, 'bandpass', 880, .9, .002, .075)
    pulseTone(ctx, dst, now + .055, 632, .028, .118, 'triangle')
    sineDecay(ctx, dst, now + .056, 210, .056, .003, .084)
  }

  playDesignEquip(): void {
    const ctx = this.getUiContext()
    if (!ctx) return
    const dst = this.dest()
    const now = ctx.currentTime
    filteredNoise(ctx, dst, now + 0.000, 0.040, 'highpass', 2200, 0.8, 0.001, 0.030)
    pulseTone(ctx, dst, now + 0.010, 330, 0.036, 0.070, 'square')
    pulseTone(ctx, dst, now + 0.075, 495, 0.030, 0.085, 'triangle')
    pulseTone(ctx, dst, now + 0.140, 660, 0.020, 0.090, 'sine')
  }

  playDesignBack(): void {
    const ctx = this.getUiContext()
    if (!ctx) return
    const dst = this.dest()
    const now = ctx.currentTime
    pulseTone(ctx, dst, now + 0.000, 390, 0.030, 0.070, 'triangle')
    pulseTone(ctx, dst, now + 0.060, 260, 0.024, 0.090, 'sine')
    filteredNoise(ctx, dst, now + 0.012, 0.018, 'bandpass', 760, 0.9, 0.002, 0.070)
  }

  playDesignConfirm(): void {
    const ctx = this.getUiContext()
    if (!ctx) return
    const dst = this.dest()
    const now = ctx.currentTime
    filteredNoise(ctx, dst, now + 0.000, 0.052, 'bandpass', 520, 1.2, 0.002, 0.080)
    pulseTone(ctx, dst, now + 0.000, 330, 0.040, 0.110, 'triangle')
    pulseTone(ctx, dst, now + 0.080, 495, 0.036, 0.120, 'triangle')
    pulseTone(ctx, dst, now + 0.165, 660, 0.032, 0.150, 'sine')
    sweepTone(ctx, dst, now + 0.030, 220, 660, 0.030, 0.260)
  }

  playDesignDenied(): void {
    const ctx = this.getUiContext()
    if (!ctx) return
    const dst = this.dest()
    const now = ctx.currentTime
    filteredNoise(ctx, dst, now + 0.000, 0.026, 'bandpass', 180, 0.8, 0.002, 0.085)
    pulseTone(ctx, dst, now + 0.000, 180, 0.030, 0.070, 'square')
    pulseTone(ctx, dst, now + 0.060, 150, 0.022, 0.090, 'square')
  }

  private getUiContext(): AudioContext | null {
    if (typeof AudioContext === 'undefined') return null
    const ctx = this.getCtx()
    // UI feedback may be called directly from a user gesture.
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
    return ctx
  }

  private getCtx(): AudioContext {
    if (!this.actx) {
      this.actx = new AudioContext()
      // Master bus compressor prevents clipping when many guns fire at once
      this.bus = this.actx.createDynamicsCompressor()
      this.bus.threshold.value = -16
      this.bus.knee.value    = 8
      this.bus.ratio.value   = 5
      this.bus.attack.value  = 0.003
      this.bus.release.value = 0.12
      this.bus.connect(this.actx.destination)
      this.effectsGain = this.actx.createGain()
      this.effectsGain.gain.value = this.paused ? 0 : this.effectsVolume
      this.effectsGain.connect(this.bus)
      const context = this.actx
      const loadUi = (url: string) => fetch(url)
        .then(response => response.arrayBuffer())
        .then(data => context.decodeAudioData(data))
        .catch(() => null)
      this.buttonBuffer = loadUi(buttonUrl)
      void loadUi(dockCloseUrl).then(buffer => { if (buffer) this.dockBuffers.close = buffer })
      void loadUi(dockOpenUrl).then(buffer => { if (buffer) this.dockBuffers.open = buffer })
      this.preloadExplosionSamples(this.actx)
      this.preloadLaunchSamples(this.actx)
    }
    return this.actx
  }

  private dest(): AudioNode {
    return this.eventDestination ?? this.getEffectsDestination()
  }

  private updateEffectsVolume(): void {
    if (!this.effectsGain || !this.actx) return
    this.effectsGain.gain.setTargetAtTime(this.paused ? 0 : this.effectsVolume, this.actx.currentTime, 0.025)
  }

  private musicTarget(): number {
    return BGM_TRACKS[this.bgmMode].volume * this.musicVolume * (this.voiceActive ? 0.30 : 1)
  }

  private updateMusicVolume(): void {
    if (this.paused && this.bgmAudio) this.bgmAudio.volume = this.musicTarget()
    // Old crossfade tails must also yield to voice or a music mute.
    if (this.voiceActive || this.musicVolume === 0) {
      for (const audio of [...this.bgmFades.keys()]) {
        if (audio !== this.bgmAudio) {
          this.fadeBgmTo(audio, 0, 120, () => this.stopBgmAudio(audio))
        }
      }
    }
    if (this.bgmAudio && this.bgmEnabled && !this.paused) {
      this.fadeBgmTo(this.bgmAudio, this.musicTarget(), this.voiceActive ? 120 : 450)
    }
  }

  // Make the boss cue distinct even while the navigator is speaking.
  private get trackFadeMs(): number {
    return this.bgmMode === 'boss' || this.bgmMode === 'bossBattle' ? 150 : 700
  }

  private trackUrl(mode: BgmMode): string {
    const { urls } = BGM_TRACKS[mode]
    return urls[this.bgmTrackIndex[mode] % urls.length]!
  }

  private startBgm(): void {
    if (!this.bgmEnabled || this.paused) return
    const track = BGM_TRACKS[this.bgmMode]
    if (!this.bgmAudio) {
      const audio = new Audio(this.trackUrl(this.bgmMode))
      audio.loop = !track.playlist
      audio.preload = 'auto'
      audio.volume = 0
      const mode = this.bgmMode
      if (track.playlist) audio.onended = () => this.playNextBgmTrack(mode)
      this.bgmAudio = audio
    }
    const audio = this.bgmAudio
    if (!audio.paused) return
    void audio.play().then(() => {
      if (this.bgmAudio === audio && this.bgmEnabled && !this.paused) {
        this.fadeBgmTo(audio, this.musicTarget(), this.trackFadeMs)
      } else {
        // A pending play can resolve after a pause or rapid screen transition.
        audio.pause()
      }
    }).catch(() => {
      // unlock() retries this same track on the next user gesture.
    })
  }

  private playNextBgmTrack(mode: BgmMode): void {
    if (!this.bgmEnabled || mode !== this.bgmMode || this.paused) return
    this.bgmTrackIndex[mode] = (this.bgmTrackIndex[mode] + 1) % BGM_TRACKS[mode].urls.length
    this.restartBgm()
  }

  private restartBgm(): void {
    const previous = this.bgmAudio
    this.bgmAudio = null
    if (previous) {
      previous.onended = null
      this.fadeBgmTo(previous, 0, this.trackFadeMs, () => this.stopBgmAudio(previous))
    }
    this.startBgm()
  }

  private stopBgm(): void {
    const previous = this.bgmAudio
    this.bgmAudio = null
    if (previous) {
      previous.onended = null
      this.fadeBgmTo(previous, 0, 350, () => this.stopBgmAudio(previous))
    }
  }

  private stopBgmAudio(audio: HTMLAudioElement): void {
    this.clearBgmFade(audio)
    audio.onended = null
    audio.pause()
    audio.currentTime = 0
  }

  private fadeBgmTo(audio: HTMLAudioElement, target: number, durationMs: number, done?: () => void): void {
    this.clearBgmFade(audio)
    const from = audio.volume
    const startedAt = performance.now()
    const timer = setInterval(() => {
      const t = Math.min(1, (performance.now() - startedAt) / durationMs)
      audio.volume = clampVolume(from + (target - from) * t)
      if (t >= 1) {
        this.clearBgmFade(audio)
        done?.()
      }
    }, 32)
    this.bgmFades.set(audio, timer)
  }

  private clearBgmFade(audio: HTMLAudioElement): void {
    const timer = this.bgmFades.get(audio)
    if (timer !== undefined) clearInterval(timer)
    this.bgmFades.delete(audio)
  }

  private playSinking(): void {
    const ctx = this.getCtx()
    const dst = this.dest()
    const now = ctx.currentTime
    this.playExplosionSample('heavy', now, 0.58, 0.65, { type: 'lowpass', freq: 650, Q: 0.6 })
    filteredNoise(ctx, dst, now + 0.12, 0.32, 'bandpass', 190, 2.6, 0.12, 1.8)
    filteredNoise(ctx, dst, now + 0.45, 0.30, 'lowpass', 420, 0.7, 0.4, 3.2)
    sineDecay(ctx, dst, now + 0.16, 52, 0.42, 0.1, 2.8)
  }

  private playFired(type: WeaponSoundClass, weaponId: string, salvoCount: number): number {
    const ctx = this.getCtx()
    const dst = this.dest()
    const now = ctx.currentTime

    if (type === 'railgun' || (type === 'laser' && traceFor(weaponId) !== 'rail')) {
      const buffer = this.energyBuffers[type] ??= energyBuffer(ctx, type)
      return playEnergyShot(ctx, dst, buffer, type, weaponId, salvoCount)
    }
    if (traceFor(weaponId) === 'rail') {
      sweepTone(ctx, dst, now, 2300, 110, .16, .16)
      filteredNoise(ctx, dst, now, .12, 'bandpass', 650, 1.2, .004, .18)
    } else if (type === 'cannon') {
      return this.playNavalGunFired(ctx, dst, now, weaponId, salvoCount)
    } else if (type === 'torpedo') {
      this.playTorpedoLaunch(ctx, dst, now, salvoCount)
    } else if (type === 'machineGun') {
      this.playAutoCannonBurst(ctx, dst, now, weaponId, salvoCount)
    } else if (type === 'missile') {
      this.playMissileLaunch(ctx, dst, now, weaponId, salvoCount)
    }
    return now + 3.6
  }

  private playNavalGunFired(ctx: AudioContext, dst: AudioNode, now: number, weaponId: string, salvoCount: number): number {
    const caliber = soundBoreMm(weaponId)
    const size = Math.max(0, Math.min(1, (caliber - 100) / 360))
    const isMainGun = !weaponId.includes('secondary')
    const heavyMain = isMainGun ? Math.max(0, Math.min(1, (caliber - 100) / 900)) ** .6 : 0
    const shots = Math.max(1, Math.min(4, Math.round(salvoCount)))
    const spacing = caliber >= 300 ? 0.045 : 0.026
    const duration = isMainGun ? 1.25 + heavyMain * 1.25 : 0.65

    let end = now + (shots - 1) * spacing + duration + 0.02
    if (heavyMain > 0) {
      const blast = ctx.createBufferSource()
      blast.buffer = this.blastBuffer ??= cannonBlast(ctx)
      const rate = 1.65 - .9 * heavyMain
      blast.playbackRate.value = rate
      const level = ctx.createGain()
      level.gain.value = 1.3 * heavyMain
      blast.connect(level)
      level.connect(dst)
      blast.start(now)
      end = Math.max(end, now + blast.buffer.duration / rate + .02)
    }

    for (let i = 0; i < shots; i++) {
      const t = now + i * spacing
      const stagger = 1 - i * 0.08
      const sample = cannonSampleForBore(caliber)
      const sampleRate = cannonPlaybackRateForBore(caliber, i) * (1 - heavyMain * .21)
      const sampleVolume = (0.26 + size * 0.30 + heavyMain * 0.22) * stagger / (1 + heavyMain * shots * .45)

      this.playLaunchSample(sample, t, sampleVolume, sampleRate,
        { type: 'lowpass', freq: 2400 - size * 900, Q: 0.55 }, 110 - heavyMain * 55, duration)
      // A short pressure burst keeps the impact without a pitched engine-like tail.
      filteredNoise(ctx, dst, t, (0.08 + size * 0.08) * stagger, 'highpass', 900 + size * 550, 0.42, 0.002, 0.040)
      filteredNoise(ctx, dst, t + 0.004, (0.85 + size * 0.75) * stagger, 'bandpass', 225 - size * 75, 0.68, 0.008, 0.22 + size * 0.12)
    }
    return end
  }

  private playAutoCannonBurst(ctx: AudioContext, dst: AudioNode, now: number, weaponId: string, salvoCount: number): void {
    const caliber = soundBoreMm(weaponId)
    const isCiws = weaponId.includes('ciws') || caliber <= 25
    const rounds = isCiws ? 8 : Math.max(3, Math.min(6, salvoCount * 2))
    const spacing = isCiws ? 0.012 : 0.026
    const bodyFreq = isCiws ? 780 : 460

    for (let i = 0; i < rounds; i++) {
      const t = now + i * spacing
      const falloff = 1 - i / (rounds * 1.7)
      filteredNoise(ctx, dst, t, 0.16 * falloff, 'highpass', isCiws ? 3100 : 1900, 0.75, 0.001, 0.014)
      filteredNoise(ctx, dst, t + 0.001, 0.12 * falloff, 'bandpass', bodyFreq, 1.25, 0.001, 0.026)
      sineDecay(ctx, dst, t, isCiws ? 190 : 135, 0.028 * falloff, 0.001, 0.024)
    }
    filteredNoise(ctx, dst, now + 0.004, isCiws ? 0.08 : 0.13, 'lowpass', 190, 0.7, 0.006, isCiws ? 0.110 : 0.180)
  }

  private playMissileLaunch(ctx: AudioContext, dst: AudioNode, now: number, weaponId: string, salvoCount: number): void {
    const shots = Math.max(1, Math.min(4, Math.round(salvoCount)))
    const heavy = weaponId.includes('longrange') || weaponId.includes('cruise')
    for (let i = 0; i < shots; i++) {
      const t = now + i * 0.055
      filteredNoise(ctx, dst, t + 0.000, heavy ? 0.24 : 0.18, 'highpass', 2600, 0.7, 0.001, 0.040)
      filteredNoise(ctx, dst, t + 0.006, heavy ? 0.38 : 0.28, 'bandpass', heavy ? 390 : 560, 0.85, 0.018, heavy ? 0.780 : 0.520)
      filteredNoise(ctx, dst, t + 0.035, heavy ? 0.34 : 0.24, 'lowpass', heavy ? 125 : 170, 0.7, 0.060, heavy ? 1.050 : 0.720)
      sweepTone(ctx, dst, t + 0.008, heavy ? 105 : 150, heavy ? 55 : 80, heavy ? 0.16 : 0.12, heavy ? 0.780 : 0.520)
    }
  }

  private playTorpedoLaunch(ctx: AudioContext, dst: AudioNode, now: number, salvoCount: number): void {
    // One latch transient per salvo. The synthesized air and water still follow each tube.
    this.playLaunchSample('torpedo', now, 0.42, 1)
    const tubes = Math.max(1, Math.min(4, Math.round(salvoCount)))
    for (let i = 0; i < tubes; i++) {
      const t = now + i * 0.060
      // Compressed-air pop and tube clank, followed by a water churn instead of a cannon boom.
      filteredNoise(ctx, dst, t + 0.000, 0.12, 'highpass', 1800, 0.75, 0.001, 0.040)
      filteredNoise(ctx, dst, t + 0.010, 0.20, 'bandpass', 240, 1.0, 0.018, 0.320)
      filteredNoise(ctx, dst, t + 0.038, 0.18, 'lowpass', 95, 0.65, 0.050, 0.720)
      sineDecay(ctx, dst, t + 0.014, 62, 0.17, 0.020, 0.420)
    }
  }

  private playShipHit(damage: number, weaponId: string): void {
    const ctx = this.getCtx()
    const dst = this.dest()
    const now = ctx.currentTime
    const vol = Math.min(damage / 100, 1) * 0.4 + 0.20

    if (inferWeaponSoundClass(weaponId) === 'torpedo') {
      // Underwater explosion: sampled blast, filtered down into a deep hull-shaking thump.
      this.playExplosionSample('heavy', now + 0.000, vol * 0.55, 0.76, { type: 'lowpass', freq: 520, Q: 0.65 })
      filteredNoise(ctx, dst, now + 0.000, vol * 0.22, 'bandpass',  700, 1.3, 0.002, 0.075)
      filteredNoise(ctx, dst, now + 0.005, vol * 0.82, 'lowpass',   140, 0.8, 0.012, 0.680)
      sineDecay   (ctx, dst, now + 0.005, 30,          vol * 0.95,       0.015, 1.000)
      filteredNoise(ctx, dst, now + 0.060, vol * 0.48, 'lowpass',    72, 0.8, 0.050, 1.150)
      sineDecay   (ctx, dst, now + 0.080, 21,          vol * 0.42,       0.060, 0.900)
    } else {
      // Surface explosion: Effect Lab "bomb4" sample with extra naval low-end.
      this.playExplosionSample('surface', now + 0.000, vol * 0.78, 0.92)
      filteredNoise(ctx, dst, now + 0.000, vol * 0.22, 'bandpass', 3200, 2.5, 0.001, 0.045)
      filteredNoise(ctx, dst, now + 0.004, vol * 0.52, 'lowpass',   360, 0.8, 0.004, 0.300)
      sineDecay   (ctx, dst, now + 0.006, 40,          vol * 0.68,       0.007, 0.540)
      filteredNoise(ctx, dst, now + 0.035, vol * 0.34, 'lowpass',    95, 0.8, 0.030, 0.760)
    }
  }

  private preloadExplosionSamples(ctx: AudioContext): void {
    this.loadExplosionSample(ctx, 'surface')
    this.loadExplosionSample(ctx, 'heavy')
  }

  private preloadLaunchSamples(ctx: AudioContext): void {
    for (const sample of Object.keys(LAUNCH_SAMPLE_URLS) as LaunchSample[]) {
      this.loadLaunchSample(ctx, sample)
    }
  }

  private loadExplosionSample(ctx: AudioContext, sample: ExplosionSample): Promise<AudioBuffer | null> {
    const loaded = this.explosionBuffers[sample]
    if (loaded) return Promise.resolve(loaded)

    const loading = this.explosionLoads[sample]
    if (loading) return loading

    const url = EXPLOSION_SAMPLE_URLS[sample]
    const request = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load explosion sample: ${res.status}`)
        return res.arrayBuffer()
      })
      .then((data) => ctx.decodeAudioData(data.slice(0)))
      .then((buffer) => {
        this.explosionBuffers[sample] = buffer
        return buffer
      })
      .catch(() => null)

    this.explosionLoads[sample] = request
    return request
  }

  private loadLaunchSample(ctx: AudioContext, sample: LaunchSample): Promise<AudioBuffer | null> {
    const loaded = this.launchBuffers[sample]
    if (loaded) return Promise.resolve(loaded)

    const loading = this.launchLoads[sample]
    if (loading) return loading

    const url = LAUNCH_SAMPLE_URLS[sample]
    const request = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load launch sample: ${res.status}`)
        return res.arrayBuffer()
      })
      .then((data) => ctx.decodeAudioData(data.slice(0)))
      .then((buffer) => {
        this.launchBuffers[sample] = buffer
        return buffer
      })
      .catch(() => null)

    this.launchLoads[sample] = request
    return request
  }

  private playExplosionSample(
    sample: ExplosionSample,
    start: number,
    volume: number,
    playbackRate: number,
    filter?: { type: BiquadFilterType, freq: number, Q: number },
  ): void {
    const ctx = this.getCtx()
    const buffer = this.explosionBuffers[sample]
    if (!buffer) {
      this.loadExplosionSample(ctx, sample)
      return
    }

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

    gain.connect(this.dest())
    src.start(start)
    src.stop(start + duration + 0.02)
  }

  private playLaunchSample(
    sample: LaunchSample,
    start: number,
    volume: number,
    playbackRate: number,
    filter?: { type: BiquadFilterType, freq: number, Q: number },
    bassCutoff = 110,
    maxDuration = Infinity,
  ): void {
    const ctx = this.getCtx()
    const buffer = this.launchBuffers[sample]
    if (!buffer) {
      this.loadLaunchSample(ctx, sample)
      return
    }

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
    gain.connect(this.dest())
    src.start(start)
    src.stop(start + duration + 0.02)
  }

  private playSplash(type: WeaponType): void {
    const ctx = this.getCtx()
    const dst = this.dest()
    const now = ctx.currentTime

    // Scale splash size to weapon caliber
    const volScale = type === 'missile' ? 1.1 : type === 'torpedo' ? 1.0 : type === 'gun' ? 0.75 : 0.45

    // Initial water impact thwack
    filteredNoise(ctx, dst, now + 0.000, 0.35 * volScale, 'bandpass',  480, 1.5, 0.002, 0.090)
    // Water column rising
    filteredNoise(ctx, dst, now + 0.015, 0.28 * volScale, 'lowpass',   200, 0.8, 0.025, 0.350)
    // Fine spray hiss
    filteredNoise(ctx, dst, now + 0.000, 0.12 * volScale, 'bandpass', 2200, 2.0, 0.008, 0.250)
    // Low thud (larger calibers only)
    if (type !== 'aa') {
      sineDecay   (ctx, dst, now + 0.005, 55, 0.20 * volScale,          0.010, 0.300)
    }
  }
}

// White noise through a biquad filter with envelope
function filteredNoise(
  ctx:    AudioContext,
  dst:    AudioNode,
  start:  number,
  volume: number,
  type:   BiquadFilterType,
  freq:   number,
  Q:      number,
  attack: number,
  decay:  number,
): void {
  const len = Math.ceil(ctx.sampleRate * (attack + decay + 0.02))
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1

  const src = ctx.createBufferSource()
  src.buffer = buf

  const filt = ctx.createBiquadFilter()
  filt.type = type
  filt.frequency.value = freq
  filt.Q.value = Q

  const gain = ctx.createGain()
  const t0 = start
  gain.gain.setValueAtTime(0, t0)
  gain.gain.linearRampToValueAtTime(volume, t0 + Math.max(attack, 0.001))
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay)

  src.connect(filt)
  filt.connect(gain)
  gain.connect(dst)
  src.start(t0)
  src.stop(t0 + attack + decay + 0.02)
}

// Sine oscillator with pitch drop and envelope
function sineDecay(
  ctx:    AudioContext,
  dst:    AudioNode,
  start:  number,
  freq:   number,
  volume: number,
  attack: number,
  decay:  number,
): void {
  const osc = ctx.createOscillator()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(freq, start)
  osc.frequency.exponentialRampToValueAtTime(freq * 0.35, start + attack + decay)

  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0, start)
  gain.gain.linearRampToValueAtTime(volume, start + Math.max(attack, 0.001))
  gain.gain.exponentialRampToValueAtTime(0.0001, start + attack + decay)

  osc.connect(gain)
  gain.connect(dst)
  osc.start(start)
  osc.stop(start + attack + decay + 0.02)
}

function pulseTone(
  ctx: AudioContext,
  dst: AudioNode,
  start: number,
  freq: number,
  volume: number,
  duration: number,
  type: OscillatorType,
): void {
  const osc = ctx.createOscillator()
  osc.type = type
  osc.frequency.setValueAtTime(freq, start)

  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0, start)
  gain.gain.linearRampToValueAtTime(volume, start + 0.006)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)

  osc.connect(gain)
  gain.connect(dst)
  osc.start(start)
  osc.stop(start + duration + 0.01)
}

function sweepTone(
  ctx: AudioContext,
  dst: AudioNode,
  start: number,
  startFreq: number,
  endFreq: number,
  volume: number,
  duration: number,
): void {
  const osc = ctx.createOscillator()
  osc.type = 'sawtooth'
  osc.frequency.setValueAtTime(startFreq, start)
  osc.frequency.exponentialRampToValueAtTime(endFreq, start + duration)

  const filt = ctx.createBiquadFilter()
  filt.type = 'lowpass'
  filt.frequency.setValueAtTime(1000, start)
  filt.frequency.exponentialRampToValueAtTime(520, start + duration)
  filt.Q.value = 0.7

  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0, start)
  gain.gain.linearRampToValueAtTime(volume, start + 0.010)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)

  osc.connect(filt)
  filt.connect(gain)
  gain.connect(dst)
  osc.start(start)
  osc.stop(start + duration + 0.01)
}

function soundBoreMm(weaponId: string): number {
  // Use projectile diameter in mm, independent of barrel length (L/30, L/45, ...).
  const profile = ballisticProfile(weaponId)
  if (profile) return profile.caliber
  if (weaponId === 'weapon.gun.hayate.forward') return 76
  if (weaponId === 'weapon.secondary.hayate.aft') return 40
  const match = weaponId.match(/(\d+)mm/i)
  if (match) return Number(match[1])
  if (weaponId.includes('ciws')) return 20
  if (weaponId.includes('aa')) return 40
  if (weaponId.includes('secondary')) return 127
  if (weaponId.includes('boss')) return 460
  return 152
}

function cannonSampleForBore(caliber: number): LaunchSample {
  if (caliber >= 450) return 'thunder'
  if (caliber >= 380) return 'superHeavy'
  if (caliber >= 200) return 'heavy'
  if (caliber >= 150) return 'medium'
  return 'light'
}

function cannonPlaybackRateForBore(caliber: number, shotIndex: number): number {
  const base = caliber >= 450 ? 0.62
    : caliber >= 380 ? 0.70
      : caliber >= 200 ? 0.82
        : caliber >= 150 ? 0.96
          : 1.08 + Math.max(0, 100 - caliber) * .002
  return base + (shotIndex % 2 === 0 ? 0 : 0.025)
}

function clampVolume(volume: number): number {
  return Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 0
}
