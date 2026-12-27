import { afterEach, expect, it, vi } from 'vitest'
import orders from '../../src/assets/audio/aivis-orders/orders.json'
import { NavigatorVoice } from '../../src/game/audio/navigator-voice'
import { campaignStages } from '../../src/game/data/campaign-stages'
import { missionBrief } from '../../src/game/ui/mission-brief'

afterEach(() => vi.unstubAllGlobals())

function start(stage: number, volume = 0.45) {
  const synth = { speak: vi.fn(), cancel: vi.fn(), pause: vi.fn(), resume: vi.fn() }
  vi.stubGlobal('window', { speechSynthesis: synth })
  vi.stubGlobal('SpeechSynthesisUtterance', class {
    constructor(readonly text: string) {}
  })
  class Clip {
    onended: (() => void) | null = null
    onerror: (() => void) | null = null
    volume = 1
    constructor(readonly url: string) { clips.push(this) }
    play = vi.fn(() => Promise.resolve())
    pause = vi.fn()
  }
  const clips: Clip[] = []
  vi.stubGlobal('Audio', Clip)
  const navigator = new NavigatorVoice()
  navigator.setVolume(volume)
  const objective = missionBrief(campaignStages[stage - 1]!)
  navigator.announceCombatStart(objective)
  const finishClip = () => clips[0]!.onended!()
  return { navigator, objective, synth, clips, finishClip }
}

it('uses actual objectives rather than approach status or progress counters', () => {
  expect(missionBrief(campaignStages[0]!)).toContain('高速ボート3隻と哨戒艇2隻')
  expect(missionBrief(campaignStages[2]!)).toContain('輸送船3隻')
  expect(missionBrief(campaignStages[30]!)).toMatch(/防衛.*必須/)
  expect(missionBrief({ stage: 10, flagshipGoal: true })).toContain('敵旗艦')
  expect(missionBrief({ stage: 11, facilityGoal: 45 })).toContain('45%を破壊、または敵艦隊を全滅')
  expect(missionBrief({ stage: 10 })).toContain('全て撃沈')
})

it('has a matching AI recording for every campaign objective', () => {
  const objectives = new Set(campaignStages.map(missionBrief))
  expect(orders).toHaveLength(objectives.size)
  expect(new Set(orders.map(order => order.objective))).toEqual(objectives)
  expect(new Set(orders.map(order => order.id)).size).toBe(orders.length)
  for (const stage of campaignStages) {
    const { objective, synth, clips, finishClip } = start(stage.stage)
    const order = orders.find(entry => entry.objective === objective)!
    expect(clips).toHaveLength(1)
    expect(clips[0]!.url).toContain('combat-start')
    finishClip()
    expect(clips[1]!.url).toContain('/' + order.id + '.mp3')
    expect(synth.speak).not.toHaveBeenCalled()
    expect(order.text.match(/離脱/g)).toHaveLength(1)
  }
})

it('pauses and resumes the recorded order and cancels it on reset', () => {
  const { navigator, clips, finishClip } = start(6)
  finishClip()
  const order = clips[1]!
  expect(order.volume).toBe(0.45)
  navigator.setPaused(true)
  expect(order.pause).toHaveBeenCalledOnce()
  navigator.setPaused(false)
  expect(order.play).toHaveBeenCalledTimes(2)
  navigator.reset()
  expect(order.pause).toHaveBeenCalledTimes(2)
  expect(navigator.getSubtitle()).toBe('')
  expect(navigator.isSpeaking).toBe(false)
})

it('stops on mute and keeps the objective visible', () => {
  const { navigator, clips, finishClip } = start(4)
  finishClip()
  navigator.setVolume(0)
  expect(clips[1]!.pause).toHaveBeenCalledOnce()
  expect(navigator.getSubtitle()).toContain('潜水艦2隻')
  const muted = start(3, 0)
  expect(muted.clips).toHaveLength(0)
  expect(muted.navigator.getSubtitle()).toBe(muted.objective)
})

it('only uses browser speech when a recording fails and releases the queue on rejection', () => {
  const { navigator, synth, objective, clips, finishClip } = start(1)
  synth.speak.mockImplementation(() => { throw new Error('speech unavailable') })
  finishClip()
  expect(synth.speak).not.toHaveBeenCalled()
  clips[1]!.onerror!()
  expect(synth.speak).toHaveBeenCalledOnce()
  expect(navigator.isSpeaking).toBe(false)
  expect(navigator.getSubtitle()).toBe(objective)
})
