import stage01VoiceUrl from '../../assets/audio/aivis-briefing/stage-01.wav?url'
import stage02VoiceUrl from '../../assets/audio/aivis-briefing/stage-02.wav?url'
import stage03VoiceUrl from '../../assets/audio/aivis-briefing/stage-03.wav?url'
import stage04VoiceUrl from '../../assets/audio/aivis-briefing/stage-04.wav?url'
import stage05VoiceUrl from '../../assets/audio/aivis-briefing/stage-05.wav?url'
import stage06VoiceUrl from '../../assets/audio/aivis-briefing/stage-06.wav?url'
import stage07VoiceUrl from '../../assets/audio/aivis-briefing/stage-07.wav?url'
import stage08VoiceUrl from '../../assets/audio/aivis-briefing/stage-08.wav?url'
import stage09VoiceUrl from '../../assets/audio/aivis-briefing/stage-09.wav?url'
import stage10VoiceUrl from '../../assets/audio/aivis-briefing/stage-10.wav?url'

const MOVIE_CLIPS = import.meta.glob<string>('../../assets/audio/aivis-movies/movie-*.mp3', {
  query: '?url', import: 'default', eager: true,
})

const BRIEFING_CLIPS: Record<number, string> = {
  1: stage01VoiceUrl,
  2: stage02VoiceUrl,
  3: stage03VoiceUrl,
  4: stage04VoiceUrl,
  5: stage05VoiceUrl,
  6: stage06VoiceUrl,
  7: stage07VoiceUrl,
  8: stage08VoiceUrl,
  9: stage09VoiceUrl,
  10: stage10VoiceUrl,
}

export class StageBriefingVoice {
  private currentAudio: HTMLAudioElement | null = null
  private currentUrl: string | null = null
  private volume = 0.9
  private paused = false

  get isSpeaking(): boolean { return this.currentAudio !== null && !this.paused }

  setVolume(volume: number): void {
    if (!Number.isFinite(volume)) return
    this.volume = Math.max(0, Math.min(1, volume))
    if (this.currentAudio) this.currentAudio.volume = this.volume
    if (this.volume === 0) this.stop()
  }

  setPaused(paused: boolean): void {
    if (paused === this.paused) return
    this.paused = paused
    const audio = this.currentAudio
    if (!audio) return
    if (paused) audio.pause()
    else void audio.play().catch(() => {
      if (!this.paused && this.currentAudio === audio) this.stop()
    })
  }

  play(stage: number): void {
    this.playClip(BRIEFING_CLIPS[stage])
  }

  playMovie(phase: number): void {
    this.playClip(MOVIE_CLIPS[`../../assets/audio/aivis-movies/movie-${phase}.mp3`])
  }

  private playClip(url: string | undefined): void {
    if (this.volume === 0) return
    if (this.currentUrl === url && this.currentAudio && !this.currentAudio.ended) return

    this.stop()
    if (!url) return

    const audio = new Audio(url)
    audio.volume = this.volume
    audio.onended = audio.onerror = () => {
      if (this.currentAudio === audio) this.stop()
    }

    this.currentAudio = audio
    this.currentUrl = url
    if (this.paused) return
    void audio.play().catch(() => {
      if (!this.paused && this.currentAudio === audio) {
        this.stop()
      }
    })
  }

  stop(): void {
    if (!this.currentAudio) return
    this.currentAudio.onended = null
    this.currentAudio.onerror = null
    this.currentAudio.pause()
    this.currentAudio.currentTime = 0
    this.currentAudio = null
    this.currentUrl = null
  }
}
