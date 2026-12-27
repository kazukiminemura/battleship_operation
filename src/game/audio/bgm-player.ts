import { BGM_TRACKS, bossTrackIndex, type BgmMode } from './music-tracks'
import { clampVolume } from './volume'

export class BgmPlayer {
  private bgmEnabled = false
  private paused = false
  private musicVolume = 0.7
  private voiceActive = false
  private bgmMode: BgmMode = 'normal'
  private bgmAudio: HTMLAudioElement | null = null
  private bgmFades = new Map<HTMLAudioElement, ReturnType<typeof setInterval>>()
  private bgmTrackIndex: Record<BgmMode, number> = {
    title: 0,
    prep: 0,
    movie: 0,
    intro: 0,
    cruise: 0,
    normal: 0,
    boss: 0,
    bossBattle: 0,
    results: 0,
    defeat: 0,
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

  beginMovie(phase: number): void {
    this.bgmTrackIndex.movie = phase - 1
    this.setBgmMode('movie')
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

  unlock(): void {
    this.startBgm()
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return
    this.paused = paused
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

  setVoiceActive(active: boolean): void {
    if (this.voiceActive === active) return
    this.voiceActive = active
    this.updateMusicVolume()
  }

  private musicTarget(): number {
    const underVoice = this.bgmMode === 'movie' ? 0.55 : 0.30
    return BGM_TRACKS[this.bgmMode].volume * this.musicVolume * (this.voiceActive ? underVoice : 1)
  }

  private updateMusicVolume(): void {
    if (this.paused && this.bgmAudio) this.bgmAudio.volume = this.musicTarget()
    // Old crossfade tails must also yield to voice or a music mute.
    if (this.voiceActive || this.musicVolume === 0) {
      // fadeBgmTo deletes and reinserts keys. Iterate a snapshot to avoid revisiting them.
      const fading = [...this.bgmFades.keys()]
      for (const audio of fading) {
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
}
