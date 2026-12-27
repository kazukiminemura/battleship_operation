import { afterEach, describe, expect, it, vi } from 'vitest'
import { NavigatorVoice } from '../../src/game/audio/navigator-voice'
import { StageBriefingVoice } from '../../src/game/audio/stage-briefing-voice'
import { createInitialState } from '../../src/game/data/masterdata'
import { CONTACT_PERSIST_TICKS } from '../../src/game/simulation/detection'

class FakeAudio {
  static instances: FakeAudio[] = []
  volume = 1
  currentTime = 0
  ended = false
  onended: (() => void) | null = null
  onerror: (() => void) | null = null
  pause = vi.fn()
  play = vi.fn(() => Promise.resolve())
  constructor(readonly url: string) { FakeAudio.instances.push(this) }
}

afterEach(() => { vi.unstubAllGlobals(); FakeAudio.instances = [] })

function setup(): void {
  vi.stubGlobal('Audio', FakeAudio)
  vi.stubGlobal('window', { speechSynthesis: { cancel: vi.fn(), speak: vi.fn(), pause: vi.fn(), resume: vi.fn() } })
}

describe('voice playback controls', () => {
  it('releases movie narration before the briefing and respects the voice channel', () => {
    setup()
    const voice = new StageBriefingVoice()
    voice.setVolume(.6)
    for (let phase = 1; phase <= 6; phase++) {
      voice.playMovie(phase)
      const clip = FakeAudio.instances[phase - 1]!
      expect(clip.url).toContain(`movie-${phase}.mp3`)
      expect(clip.volume).toBe(.6)
      voice.setPaused(true)
      expect(clip.pause).toHaveBeenCalledOnce()
      voice.setPaused(false)
      expect(clip.play).toHaveBeenCalledTimes(2)
      voice.stop()
      expect(clip.pause).toHaveBeenCalledTimes(2)
      expect(voice.isSpeaking).toBe(false)
    }
    voice.setVolume(0)
    voice.playMovie(1)
    expect(FakeAudio.instances).toHaveLength(6)
    voice.setVolume(.8)
    voice.play(1)
    expect(FakeAudio.instances[6]!.url).toContain('stage-01.wav')
  })

  it('warns once per enemy sighting even when several ships spot the flagship', () => {
    setup()
    const alarm = vi.fn()
    const voice = new NavigatorVoice(alarm)
    const state = createInitialState()
    const player = state.entities.get('ship.player')
    if (player?.kind !== 'ship') throw new Error('missing flagship')
    const enemy = { ...player, id: 'lookout', team: 'enemy' as const, pos: { ...player.pos, x: player.pos.x + 800 } }
    state.entities.clear()
    state.entities.set(player.id, player)
    state.entities.set(enemy.id, enemy)
    state.entryPath = [{ x: 10, y: 10 }]
    const step = (tick: number) => voice.update({ ...state, tick })
    step(1)
    state.entryPath = []
    enemy.pos.x = player.pos.x + 50000
    state.detectedByPlayer.add(enemy.id)
    step(2)
    expect(alarm).not.toHaveBeenCalled()
    enemy.pos.x = player.pos.x + 800
    state.entities.set('second', { ...enemy, id: 'second' })
    state.detectedByPlayer.clear()
    step(3)
    step(4)
    expect(alarm).toHaveBeenCalledOnce()
    expect(voice.getSubtitle()).toBe('敵に見つかりました')
    expect(FakeAudio.instances[0]!.url).toContain('enemy-spotted-us.wav')
    FakeAudio.instances[0]!.onended!()
    state.entities.delete('second')
    enemy.destroyed = true
    step(5)
    enemy.destroyed = false
    step(6)
    expect(alarm).toHaveBeenCalledOnce()
    enemy.pos.x += 50000
    step(6 + CONTACT_PERSIST_TICKS)
    enemy.pos.x -= 50000
    step(7 + CONTACT_PERSIST_TICKS)
    expect(alarm).toHaveBeenCalledTimes(2)
    voice.reset()
    voice.setVolume(0)
    step(1)
    expect(alarm).toHaveBeenCalledTimes(3)
    expect(voice.isSpeaking).toBe(false)
    expect(voice.getSubtitle()).toBe('敵に見つかりました')
  })

  it('retains subtitles with muted narration and pauses/resumes an active clip', () => {
    setup()
    const voice = new NavigatorVoice()
    voice.setVolume(0)
    voice.announceCombatStart()
    expect(voice.getSubtitle()).toContain('出撃')
    expect(FakeAudio.instances).toHaveLength(0)
    voice.setVolume(0.4)
    voice.announceCombatStart()
    const clip = FakeAudio.instances[0]!
    expect(clip.volume).toBe(0.4)
    voice.setPaused(true)
    expect(clip.pause).toHaveBeenCalled()
    expect(voice.isSpeaking).toBe(false)
    voice.setPaused(false)
    expect(clip.play).toHaveBeenCalledTimes(2)
    expect(voice.isSpeaking).toBe(true)
  })

  it('ignores an old completion callback after reset and a new announcement', () => {
    setup()
    const voice = new NavigatorVoice()
    voice.announceCombatStart()
    const oldEnd = FakeAudio.instances[0]!.onended!
    voice.reset()
    voice.announceCombatStart()
    oldEnd()
    expect(voice.isSpeaking).toBe(true)
    expect(FakeAudio.instances[1]!.pause).not.toHaveBeenCalled()
  })

  it('does not restart narration after a stale play rejection', async () => {
    setup()
    let rejectPlay: (reason: Error) => void = () => {}
    const originalAudio = FakeAudio
    vi.stubGlobal('Audio', class extends originalAudio {
      constructor(url: string) {
        super(url)
        this.play = vi.fn(() => new Promise<void>((_resolve, reject) => { rejectPlay = reject }))
      }
    })
    const voice = new NavigatorVoice()
    voice.announceCombatStart()
    voice.reset()
    rejectPlay(new Error('stale playback'))
    await Promise.resolve()
    expect(window.speechSynthesis.speak).not.toHaveBeenCalled()
    expect(voice.isSpeaking).toBe(false)
  })

  it('briefing pause resumes the same clip and mute prevents further playback', () => {
    setup()
    const voice = new StageBriefingVoice()
    voice.play(1)
    const clip = FakeAudio.instances[0]!
    voice.setPaused(true)
    expect(voice.isSpeaking).toBe(false)
    voice.setPaused(false)
    expect(clip.play).toHaveBeenCalledTimes(2)
    voice.setVolume(0)
    voice.play(2)
    expect(voice.isSpeaking).toBe(false)
    expect(FakeAudio.instances).toHaveLength(1)
  })
})
