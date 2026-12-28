import { ballisticProfile } from '../simulation/gun-profiles'
import { energyBuffer, playEnergyShot, type EnergyShot } from './energy-shot'
import { cannonBlast } from './cannon-blast'
import { isDepthCharge } from '../simulation/depth-charge'
import type { BgmMode } from './music-tracks'
import { BgmPlayer } from './bgm-player'
import { CombatSamples, type LaunchSample } from './combat-samples'
import { filteredNoise, pulseTone, sineDecay, sweepTone } from './sound-synthesis'
import { clampVolume } from './volume'
import { WaveCannonAudio } from './wave-cannon'
import recoilUrl from '../../assets/audio/energy/recoil.wav?url'
import torrentUrl from '../../assets/audio/energy/torrent.wav?url'
import waveUrl from '../../assets/audio/energy/wave-cannon.wav?url'
import { traceFor, WAVE_CANNON_ID } from '../data/extended-weapons'
import type { CombatEvent, ShipEntity, WeaponType } from '../simulation/types'
import dockCloseUrl from '../../assets/audio/ui/dock-close.wav?url'
import dockOpenUrl from '../../assets/audio/ui/dock-open.wav?url'
import buttonUrl from '../../assets/audio/ui/bridge-switch.wav?url'
import { inferWeaponSoundClass, inferWeaponType, type WeaponSoundClass } from './weapon-audio'

type SpeedDirection = 'up' | 'down'

export class SoundSystem {
  private actx: AudioContext | null = null
  private bus: DynamicsCompressorNode | null = null
  private energyBuffers: Partial<Record<EnergyShot, AudioBuffer>> = {}
  private readonly energyLayers: Partial<Record<EnergyShot, AudioBuffer>> = {}
  private readonly wave = new WaveCannonAudio()
  private blastBuffer?: AudioBuffer
  private lastProcessedTick = -1
  private readonly music = new BgmPlayer()
  private samples!: CombatSamples
  private buttonBuffer: Promise<AudioBuffer | null> | undefined
  private readonly dockBuffers: Partial<Record<'close' | 'open', AudioBuffer>> = {}
  private lastButtonTime = -Infinity
  private effectsGain: GainNode | null = null
  private eventDestination: AudioNode | null = null
  private activeEvents: { expires: number, node: GainNode, panner: StereoPannerNode }[] = []
  private effectWindowStart = -1
  private effectWindowCount = 0
  private paused = false
  private effectsVolume = 0.8

  reset(): void {
    this.wave.stop()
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
    return this.music.isBgmEnabled()
  }

  setBgmEnabled(enabled: boolean, mode?: BgmMode): void {
    this.music.setBgmEnabled(enabled, mode)
  }

  toggleBgm(): boolean {
    return this.music.toggleBgm()
  }

  beginMovie(phase: number): void {
    this.music.beginMovie(phase)
  }

  beginBriefing(stage: number, enabled: boolean): void {
    this.music.beginBriefing(stage, enabled)
  }

  beginSortie(stage: number, enabled: boolean): void {
    this.music.beginSortie(stage, enabled)
  }

  setBgmMode(mode: BgmMode): void {
    this.music.setBgmMode(mode)
  }

  /** Call from a user gesture; a rejected autoplay attempt is safe to retry. */
  unlock(): void {
    if (typeof AudioContext !== 'undefined') {
      const ctx = this.getCtx()
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
    }
    this.music.unlock()
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return
    if (paused) this.wave.stop()
    this.paused = paused
    this.updateEffectsVolume()
    this.music.setPaused(paused)
  }

  setMusicVolume(volume: number): void {
    this.music.setMusicVolume(volume)
  }

  setEffectsVolume(volume: number): void {
    this.effectsVolume = clampVolume(volume)
    this.updateEffectsVolume()
  }

  setVoiceActive(active: boolean): void {
    this.music.setVoiceActive(active)
  }

  getAudioContext(): AudioContext {
    return this.getCtx()
  }

  getEffectsDestination(): AudioNode {
    this.getCtx()
    return this.effectsGain!
  }

  syncWaveCharge(ship: ShipEntity | undefined, tick: number, speed: number) {
    if (this.paused || !ship || !this.actx || this.actx.state !== 'running') return this.wave.stop()
    this.wave.sync(this.actx, this.getEffectsDestination(), ship, tick, speed)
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
    const playerMain = (event: CombatEvent) => {
      if (event.type !== 'weapon.fired' || event.sourceId !== 'ship.player' ||
          !event.weaponId?.startsWith('weapon.gun.')) return false
      const kind = inferWeaponSoundClass(event.weaponId)
      return kind === 'cannon' || kind === 'railgun'
    }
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
          if (ev.sourceId?.includes('.port.')) this.samples.playExplosion(gain, 'heavy', now, .5, .85)
          else this.playSinking()
        }
      } finally {
        this.eventDestination = null
      }
    }
    this.lastProcessedTick = currentTick
  }

  playSpottedWarning(): void {
    if (this.paused || !this.effectsVolume) return
    const ctx = this.getUiContext()
    if (!ctx) return
    const out = this.getEffectsDestination()
    for (const delay of [0, .16]) {
      pulseTone(ctx, out, ctx.currentTime + delay, 880, .11, .15, 'square')
    }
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

  private energyShot(ctx: AudioContext, kind: EnergyShot) {
    return this.energyBuffers[kind] ??= energyBuffer(ctx, kind, this.energyLayers[kind])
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
      // Keep the two synthesis passes on separate idle callbacks.
      globalThis.requestIdleCallback?.(() => {
        this.energyShot(context, 'railgun')
        globalThis.requestIdleCallback?.(() => {
          this.energyShot(context, 'laser')
        })
      })
      const loadClip = (url: string) => fetch(url)
        .then(response => response.arrayBuffer())
        .then(data => context.decodeAudioData(data))
        .catch(() => null)
      const prepareLayer = (url: string, kinds: EnergyShot[]) => {
        void loadClip(url).then(layer => {
          if (!layer) return
          for (const kind of kinds) {
            this.energyLayers[kind] = layer
            delete this.energyBuffers[kind]
            globalThis.requestIdleCallback?.(() => this.energyShot(context, kind))
          }
        })
      }
      prepareLayer(recoilUrl, ['railgun', 'pulse'])
      prepareLayer(torrentUrl, ['laser'])
      void loadClip(waveUrl).then(buffer => { if (buffer) this.wave.buffer = buffer })
      this.buttonBuffer = loadClip(buttonUrl)
      void loadClip(dockCloseUrl).then(buffer => { if (buffer) this.dockBuffers.close = buffer })
      void loadClip(dockOpenUrl).then(buffer => { if (buffer) this.dockBuffers.open = buffer })
      this.samples = new CombatSamples(context)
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

  private playSinking(): void {
    const ctx = this.getCtx()
    const dst = this.dest()
    const now = ctx.currentTime
    this.samples.playExplosion(dst, 'heavy', now, 0.58, 0.65, { type: 'lowpass', freq: 650, Q: 0.6 })
    filteredNoise(ctx, dst, now + 0.12, 0.32, 'bandpass', 190, 2.6, 0.12, 1.8)
    filteredNoise(ctx, dst, now + 0.45, 0.30, 'lowpass', 420, 0.7, 0.4, 3.2)
    sineDecay(ctx, dst, now + 0.16, 52, 0.42, 0.1, 2.8)
  }

  private playFired(type: WeaponSoundClass, weaponId: string, salvoCount: number): number {
    const ctx = this.getCtx()
    const dst = this.dest()
    const now = ctx.currentTime

    if (weaponId === WAVE_CANNON_ID) {
      const end = this.wave.fire(ctx, dst)
      if (end !== undefined) return end
      // A slow or unavailable asset must not turn the shot into a powder gun.
      sineDecay(ctx, dst, now, 49, .62, .005, 2.6)
      sweepTone(ctx, dst, now, 1750, 112, 1.5, .2)
      return now + 2.6
    }
    if (type === 'railgun' || (type === 'laser' && traceFor(weaponId) !== 'rail')) {
      const kind = weaponId === 'weapon.gun.laser' || weaponId.startsWith('weapon.aa.pulse-laser') ? 'pulse' : type
      const buffer = this.energyShot(ctx, kind)
      return playEnergyShot(ctx, dst, buffer, kind, weaponId, salvoCount)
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

      this.samples.playLaunch(dst, sample, t, sampleVolume, sampleRate,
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
    this.samples.playLaunch(dst, 'torpedo', now, 0.42, 1)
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
      this.samples.playExplosion(dst, 'heavy', now + 0.000, vol * 0.55, 0.76, { type: 'lowpass', freq: 520, Q: 0.65 })
      filteredNoise(ctx, dst, now + 0.000, vol * 0.22, 'bandpass',  700, 1.3, 0.002, 0.075)
      filteredNoise(ctx, dst, now + 0.005, vol * 0.82, 'lowpass',   140, 0.8, 0.012, 0.680)
      sineDecay   (ctx, dst, now + 0.005, 30,          vol * 0.95,       0.015, 1.000)
      filteredNoise(ctx, dst, now + 0.060, vol * 0.48, 'lowpass',    72, 0.8, 0.050, 1.150)
      sineDecay   (ctx, dst, now + 0.080, 21,          vol * 0.42,       0.060, 0.900)
    } else {
      // Surface explosion: Effect Lab "bomb4" sample with extra naval low-end.
      this.samples.playExplosion(dst, 'surface', now + 0.000, vol * 0.78, 0.92)
      filteredNoise(ctx, dst, now + 0.000, vol * 0.22, 'bandpass', 3200, 2.5, 0.001, 0.045)
      filteredNoise(ctx, dst, now + 0.004, vol * 0.52, 'lowpass',   360, 0.8, 0.004, 0.300)
      sineDecay   (ctx, dst, now + 0.006, 40,          vol * 0.68,       0.007, 0.540)
      filteredNoise(ctx, dst, now + 0.035, vol * 0.34, 'lowpass',    95, 0.8, 0.030, 0.760)
    }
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
