import type { CampaignProgress } from '../campaign/progress'
import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ShipDesigner } from '../../designer/ShipDesigner'
import type { PrepResult } from '../../designer/types'
import { enterDock, type Destination } from './dock-transition'
import { playCampaignMovie } from './campaign-movie'
import type { CampaignMovie } from '../data/campaign-movies'
import type { StartScreen } from './startscreen'
import type { StageIntroScreen } from './stageintroscreen'
import type { ResultsScreen } from './resultsscreen'
import type { SoundSystem } from '../audio/sounds'
import type { InputAdapter } from '../input/adapter'
import type { StageBriefingVoice } from '../audio/stage-briefing-voice'
import type { NavigatorVoice } from '../audio/navigator-voice'

export type GameMode = 'start' | 'designer' | 'stage-intro' | 'combat' | 'results'

interface Deps {
  start: StartScreen
  stageIntro: StageIntroScreen
  results: ResultsScreen
  sound: SoundSystem
  input: InputAdapter
  briefingVoice: StageBriefingVoice
  navigator: NavigatorVoice
}

/**
 * Owns the game-mode state machine and screen attach/detach lifecycle.
 * Game simulation state (CombatState, RNG, selected loadout) stays in main.ts.
 */
export class ScreenManager {
  private _mode: GameMode
  private moving = false
  private designerRoot: Root | null = null

  constructor(
    private readonly d: Deps,
    initialMode: GameMode = 'start',
  ) {
    this._mode = initialMode
  }

  get mode(): GameMode { return this._mode }
  get transitioning(): boolean { return this.moving }

  readonly move = (destination: Destination, changeScreen: () => void, movie?: CampaignMovie): void => {
    if (this.moving) return
    this.moving = true
    const enter = () => enterDock(destination, changeScreen, action => this.d.sound.playDockDoor(action), this.mode !== 'start')
    const transition = movie ? this.showMovie(movie).then(enter) : enter()
    void transition.finally(() => { this.moving = false })
  }

  private async showMovie(movie: CampaignMovie): Promise<void> {
    const { sound, navigator, briefingVoice } = this.d
    navigator.reset()
    try {
      await playCampaignMovie(movie, () => {
        sound.beginMovie(movie.phase.number)
        briefingVoice.playMovie(movie.phase.number)
      })
    } finally {
      briefingVoice.stop()
    }
  }

  toStart(bgmEnabled: boolean): void {
    this._mode = 'start'
    this.d.input.setSuspended(true)
    this.d.results.detach()
    this.d.start.attach()
    this.d.briefingVoice.stop()
    this.d.sound.setBgmEnabled(bgmEnabled, 'title')
    this.d.sound.reset()
  }

  toStageIntro(stage: number, bgmEnabled: boolean, narrate = true): void {
    this._mode = 'stage-intro'
    this.d.input.setSuspended(true)
    this.d.start.detach()
    this.d.results.detach()
    this.d.stageIntro.attach()
    if (narrate) this.d.briefingVoice.play(stage)
    else this.d.briefingVoice.stop()
    this.d.sound.beginBriefing(stage, bgmEnabled)
  }

  toCombat(bgmEnabled: boolean, stage: number, objective?: string): void {
    this._mode = 'combat'
    this.d.input.setSuspended(false)
    this.d.start.detach()
    this.d.stageIntro.detach()
    this.d.results.detach()
    this.d.briefingVoice.stop()
    this.d.sound.reset()
    this.d.sound.beginSortie(stage, bgmEnabled)
    this.d.navigator.reset()
    this.d.navigator.announceCombatStart(objective)
  }

  toResults(bgmEnabled: boolean, won: boolean): void {
    this._mode = 'results'
    this.d.input.setSuspended(true)
    this.d.briefingVoice.stop()
    // Let the final hit and sinking tails finish under the results music.
    this.d.sound.setBgmEnabled(bgmEnabled, won ? 'results' : 'defeat')
    this.d.results.attach()
  }

  openDesigner(
    onClose: () => void,
    onConfirm: (result: PrepResult) => void,
    initialResult?: PrepResult | null,
    stage = 1,
    campaign?: CampaignProgress,
    onCampaignChange?: (progress: CampaignProgress) => boolean,
    startAtPort = true,
  ): void {
    const el = document.getElementById('designer-root')!
    el.style.display = 'block'
    this._mode = 'designer'
    this.d.start.detach()
    this.d.results.detach()
    this.d.stageIntro.detach()
    this.d.briefingVoice.stop()
    this.d.sound.setBgmEnabled(this.d.sound.isBgmEnabled(), 'prep')
    if (!this.designerRoot) this.designerRoot = createRoot(el)
    this.designerRoot.render(createElement(ShipDesigner, {
      move: this.move,
      onPlaced: () => this.d.sound.playDesignPlace(),
      onRemoved: () => this.d.sound.playDesignRemove(),
      onClose, onConfirm, initialResult, stage, campaign, onCampaignChange, startAtPort,
    }))
  }

  closeDesigner(restoreToStart = true): void {
    document.getElementById('designer-root')!.style.display = 'none'
    if (this.designerRoot) {
      this.designerRoot.unmount()
      this.designerRoot = null
    }
    if (restoreToStart && this._mode === 'designer') {
      this._mode = 'start'
      this.d.start.attach()
      this.d.sound.setBgmEnabled(this.d.sound.isBgmEnabled(), 'title')
    }
  }
}
