import './game/ui/navy.css'
import { bindButtonFeedback } from './game/audio/button-feedback'
import { sortieStage } from './game/campaign/career'
import { createBridgeControls } from './game/ui/bridge-controls'
import { outfitFleet, settleMission, type CampaignProgress, type CampaignReward } from './game/campaign/progress'
import { loadProgress, saveProgress } from './game/campaign/storage'
import { resetGameData } from './game/storage/reset-game-data'
import { createResetControl } from './game/ui/reset-control'
import { showEnding } from './game/ui/ending'
import { showPromotion } from './game/ui/promotion'
import { campaignMovies, movieAfterVictory } from './game/data/campaign-movies'
import { BossAlert } from './game/ui/boss-alert'
import { BattleSequence } from './game/ui/battle-sequence'
import { missionBrief } from './game/ui/mission-brief'
import { CanvasRenderer } from './game/rendering/canvas'
import { HUD } from './game/ui/hud'
import { battleViewport, nextCombatZoom } from './game/rendering/battle-viewport'
import { TargetLock } from './game/input/target-lock'
import { InputAdapter } from './game/input/adapter'
import { FixedTicker } from './game/simulation/ticker'
import { combatStep } from './game/simulation/combat'
import { createRngStreams } from './game/simulation/random'
import { stepDetection } from './game/simulation/detection'
import { withTurretGeometry } from './game/rendering/turret-geometry'
import { createDebugState, createInitialState, STATIC_DATA, type PlayerShipType } from './game/data/masterdata'
import { HAYATE_ID, HAYATE_WEAPONS } from './game/data/hayate'
import { isShip, type CombatState } from './game/simulation/types'
import { WORLD_SIZE } from './game/simulation/movement'
import { SoundSystem } from './game/audio/sounds'
import { CombatMusicDirector } from './game/audio/combat-music'
import { createAudioSettings } from './game/audio/audio-settings'
import { NavigatorVoice } from './game/audio/navigator-voice'
import { StageBriefingVoice } from './game/audio/stage-briefing-voice'
import { StartScreen } from './game/ui/startscreen'
import { StageIntroScreen } from './game/ui/stageintroscreen'
import { ResultsScreen, type ResultAction } from './game/ui/resultsscreen'
import { ScreenManager, type GameMode } from './game/ui/screen-manager'
import type { WeaponTemplate } from './game/data/masterdata'
import { getDefaultLoadout } from './game/data/weapon-catalog'
import { isAccessKey } from './game/ui/accesskeys'
import { calculateHLGStats, designLayoutFromHLG, type HLGDesign } from './designer/hlg-system'
import { hullById } from './game/data/hull-catalog'
import type { PrepResult } from './designer/types'
import {
  renderPauseOverlay,
  hitPauseRegion,
  pauseAccessKey,
  type PauseAction,
  type PauseRegion,
} from './game/ui/pause-overlay'
import {
  playerWeaponIndex,
  selectedWeapon,
  toggleWeaponAutoFire,
  toggleAutoPilot,
  toggleAllAutoFire,
} from './game/simulation/player-commands'

const BASE_SEED = 12345

function main(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement
  if (!canvas) throw new Error('canvas#game-canvas not found')

  const params = new URLSearchParams(window.location.search)
  const debugMapEnabled = params.get('debug') === 'map'
  const debugHayate = debugMapEnabled && params.get('ship') === 'hayate'
  let exerciseWave = debugMapEnabled && !debugHayate && params.get('weapon') === 'wave'
  const requestedUnits = debugMapEnabled && params.get('units')
  let exerciseUnits = requestedUnits ? Number(requestedUnits) : undefined
  let debugMode = debugMapEnabled
  const fps = document.getElementById('debug-fps')!
  let sampleStart = 0
  let frames = 0
  const updateFps = (): void => {
    const now = performance.now()
    if (fps.hidden) {
      sampleStart = now
      frames = 0
      fps.textContent = '— FPS'
      fps.hidden = false
      return
    }
    frames++
    const elapsed = now - sampleStart
    if (elapsed < 500) return
    fps.textContent = `${(frames * 1000 / elapsed).toFixed(1)} FPS`
    sampleStart = now
    frames = 0
  }

  // ── Construct all subsystems ──────────────────────────────────────────────
  const renderer     = new CanvasRenderer(canvas)
  const hud          = new HUD(canvas, (x, y) => renderer.w2s(x, y), (x, y) => renderer.s2w(x, y))
  const resetControl = createResetControl(() => {
    resetGameData(localStorage)
    location.reload()
  })
  const start = new StartScreen(canvas, resetControl)
  const stageIntro   = new StageIntroScreen(canvas)
  const results      = new ResultsScreen(canvas)
  const sound        = new SoundSystem()
  const navigator    = new NavigatorVoice(() => sound.playSpottedWarning())
  const briefingVoice = new StageBriefingVoice()
  const musicDirector = new CombatMusicDirector()
  const audioSettings = createAudioSettings({
    onMusicVolume: volume => sound.setMusicVolume(volume),
    onEffectsVolume: volume => sound.setEffectsVolume(volume),
    onVoiceVolume: volume => { navigator.setVolume(volume); briefingVoice.setVolume(volume) },
  })
  document.body.append(audioSettings.element)
  bindButtonFeedback(document, () => sound.playButton())
  // The floating audio panel must not cover a screen's own top-right controls.
  // The designer header is a fixed toolbar, so the panel starts under it.
  const designerHeaderPx = ((): number => {
    const cssVar = getComputedStyle(document.documentElement).getPropertyValue('--sd-header-h')
    const parsed = Number.parseFloat(cssVar)
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 34 // Keep in sync with ShipDesigner.css.
  })()
  const audioPanelTop = (mode: GameMode): number =>
    mode === 'combat' ? 146 : mode === 'designer' ? designerHeaderPx + 12 : 12
  // Media playback must be unlocked in a real user gesture, including after autoplay rejection.
  const unlockAudio = () => sound.unlock()
  window.addEventListener('pointerdown', unlockAudio, { capture: true })
  window.addEventListener('keydown', unlockAudio, { capture: true })
  const speedButton = document.getElementById('combat-speed')!
  let battleSpeed: number
  const setBattleSpeed = (rate: number) => {
    battleSpeed = rate
    speedButton.textContent = `${rate === 1 ? '▶' : '▶▶'} ${rate}×`
    speedButton.setAttribute('aria-label', `${speedButton.title} ${rate}倍`)
  }
  speedButton.addEventListener('click', () => setBattleSpeed(battleSpeed === 4 ? 1 : battleSpeed * 2))
  setBattleSpeed(2)
  const zoomPanel = document.getElementById('combat-zoom')!
  const zoomReset = document.getElementById('zoom-reset')!
  const cameraButton = document.getElementById('camera-toggle')!
  const bridgeButton = document.getElementById('bridge-view')!
  const lockButton = document.getElementById('target-lock')!
  const lock = new TargetLock()
  let previousChase = false
  const initialZoom = renderer.getZoom()
  const syncCamera = () => {
    const inBridge = renderer.isBridgeCamera()
    bridgeButton.setAttribute('aria-pressed', String(inBridge))
    const chase = renderer.isChaseCamera() && !inBridge
    cameraButton.textContent = chase ? '後方' : '俯瞰'
    cameraButton.setAttribute('aria-pressed', String(chase))
    zoomReset.textContent = `${renderer.getZoom().toFixed(2)}×`
  }
  cameraButton.addEventListener('click', () => {
    if (!battleRunning()) return
    renderer.setChaseCamera(!renderer.isChaseCamera())
    syncCamera()
  })
  bridgeButton.addEventListener('click', () => {
    if (!battleRunning()) return
    if (renderer.isBridgeCamera()) renderer.setChaseCamera(previousChase)
    else {
      previousChase = renderer.isChaseCamera()
      renderer.setChaseCamera(true, true)
    }
    syncCamera()
  })
  lockButton.addEventListener('click', () => {
    if (!battleRunning()) return
    if (lock.current(state)) lock.clear(true)
  })
  const setCombatZoom = (level: number) => {
    renderer.setZoom(level)
    syncCamera()
  }
  const onZoomIn = () => setCombatZoom(nextCombatZoom(renderer.getZoom(), 1))
  const onZoomOut = () => setCombatZoom(nextCombatZoom(renderer.getZoom(), -1))
  document.getElementById('zoom-in')!.addEventListener('click', onZoomIn)
  document.getElementById('zoom-out')!.addEventListener('click', onZoomOut)
  zoomReset.addEventListener('click', () => setCombatZoom(initialZoom))
  syncCamera()
  const onBattlefield = (x: number, y: number): boolean => battleRunning() && !hud.containsPanel(x, y)
  let restoreAutoSlot: number | undefined
  const input        = new InputAdapter(canvas, renderer, {
    onTouchTurn: () => sound.playButton(),
    touchTurnAt: (x, y) => battleRunning() ? hud.touchTurnAt(x, y) : undefined,
    onPinch: setCombatZoom,
    canZoomAt: onBattlefield,
    lockedAim: slot => lock.aim(state, slot),
    canFireAt: (x, y) => onBattlefield(x, y) && (!!lock.current(state) || renderer.canAimAt(x, y)),
    weaponIndex: slot => playerWeaponIndex(state, slot),
    onWeaponSelected: (weaponMode) => {
      if (restoreAutoSlot !== undefined && selectedWeapon(state, restoreAutoSlot)?.autoFire === false) {
        state = toggleWeaponAutoFire(state, restoreAutoSlot)
      }
      const weapon = selectedWeapon(state, weaponMode)
      restoreAutoSlot = weapon?.autoFire ? weaponMode : undefined
      if (weapon?.autoFire) state = toggleWeaponAutoFire(state, weaponMode)
      if (screens.mode === 'combat' && weapon) sound.playWeaponSelected(weapon.type)
    },
    onSpeedChanged: (direction) => {
      if (screens.mode === 'combat') sound.playSpeedChange(direction)
    },
    onZoomIn,
    onZoomOut,
  })

  const bridge = createBridgeControls(action => input.performControl(action))

  // ── Game variables ────────────────────────────────────────────────────────
  let rng              = createRngStreams(BASE_SEED)
  let selectedShip: PlayerShipType = 'destroyer'
  let selectedTemplateId: string | undefined = undefined
  let selectedLoadout: WeaponTemplate[] = getDefaultLoadout('destroyer')
  let selectedArmorBonus = 0
  let selectedTowerMount: { x: number; y: number } | undefined
  let selectedSaveSlot: PrepResult['saveSlot']
  let selectedFreeformDesign: HLGDesign | undefined
  let campaign = loadProgress()
  let reward: CampaignReward | undefined
  let currentStage = campaign.stage
  let openingLap: number | undefined
  const updateCampaign = (next: CampaignProgress) => {
    const saved = saveProgress(next)
    // Keep payment and ownership together if the browser refuses the purchase.
    if (!saved && (next.armaments !== campaign.armaments || next.escortStock !== campaign.escortStock)) return false
    campaign = next
    currentStage = next.stage
    return saved
  }
  start.setLevel(campaign.gameLevel ?? 'normal', gameLevel => {
    updateCampaign({ ...campaign, gameLevel })
  })
  let normalShip: PlayerShipType = selectedShip
  let normalStage      = currentStage
  let bgmEnabled       = true
  let accessKeysVisible = false
  const sequence = new BattleSequence()
  const bossAlert = new BossAlert()
  let paused           = false
  let pauseRegions: PauseRegion[] = []
  let state: CombatState = debugMode
    ? withTurretGeometry(createDebugState(debugHayate ? 'destroyer' : 'battleship', debugHayate ? HAYATE_ID : undefined,
      exerciseUnits, exerciseWave))
    : createInitialState(selectedShip, currentStage)

  // ── Screen manager (owns mode state machine + screen lifecycle) ───────────
  const screens = new ScreenManager(
    { start, stageIntro, results, sound, input, briefingVoice, navigator },
    debugMode ? 'combat' : 'start',
  )

  if (!debugMode) {
    input.setSuspended(true)
    start.attach()
    sound.setBgmEnabled(bgmEnabled, 'title')
  } else {
    if (debugHayate) {
      selectedTemplateId = HAYATE_ID
      selectedLoadout = HAYATE_WEAPONS
    } else selectedShip = 'battleship'
    currentStage = state.stage
    rng = createRngStreams(BASE_SEED + 99099)
    sound.beginSortie(currentStage, bgmEnabled)
  }

  // ── Screen transition helpers (game-state concerns remain here) ───────────
  const openDesigner = (continueCurrentDesign = false, destination: 'port' | 'design' = 'port'): void => {
    sound.playButton()
    navigator.reset()
    const showDesigner = () => screens.openDesigner(
      () => screens.move('title', () => screens.closeDesigner(true)),
      (result) => {
        const opening = currentStage === 1 && openingLap !== campaign.laps
        screens.move('briefing', () => {
          if (opening) openingLap = campaign.laps
          screens.closeDesigner(false)
          applyPrepResult(result)
          screens.toStageIntro(currentStage, bgmEnabled, STATIC_DATA.stages[currentStage - 1]?.opening !== 'submarines')
        }, opening ? campaignMovies[0] : undefined)
      },
      continueCurrentDesign ? currentPrepResult() : null,
      currentStage, campaign, updateCampaign, destination === 'port',
    )
    screens.move(destination, showDesigner)
  }

  const goToStart = (): void => screens.move('title', restoreTitle)
  const restoreTitle = (): void => {
    if (debugMode) {
      debugMode = false
      selectedShip = normalShip
      currentStage = normalStage
    }
    paused = false
    navigator.reset()
    screens.toStart(bgmEnabled)
  }

  const enterCombat = (seed: number): void => {
    rng = createRngStreams(seed)
    musicDirector.reset()
    bossAlert.reset()
    lock.clear()
    renderer.resetCamera()
    syncCamera()
    screens.toCombat(bgmEnabled, currentStage, debugMode ? undefined : missionBrief(state))
    sequence.start(debugMode)
    input.setSuspended(sequence.active)
  }

  const beginCombat = (): void => screens.move('combat', startMission)
  const startMission = (): void => {
    sound.playButton()
    paused = false
    debugMode = false
    const designedHull = selectedTemplateId ? hullById.get(selectedTemplateId) : undefined
    const layout = selectedFreeformDesign && designedHull ? designLayoutFromHLG(designedHull, selectedFreeformDesign) : undefined
    reward = undefined
    const stats = selectedFreeformDesign && designedHull ? calculateHLGStats(designedHull, selectedFreeformDesign) : undefined
    const mission = createInitialState(selectedShip, sortieStage(campaign, currentStage), selectedLoadout, selectedTemplateId, selectedArmorBonus, selectedTowerMount, layout, stats?.speed)
    input.clearWeaponSelection()
    state = stepDetection(withTurretGeometry(outfitFleet(mission, campaign, selectedFreeformDesign, stats)))
    hud.guide.start(state.stage)

    enterCombat(BASE_SEED + currentStage * 1009)
  }

  const beginDebugCombat = (units?: number, wave = false): void => {
    exerciseUnits = units
    exerciseWave = wave
    paused = false
    if (!debugMode) {
      normalShip = selectedShip
      normalStage = currentStage >= 1 && currentStage <= STATIC_DATA.stages.length ? currentStage : 1
    }
    debugMode = true
    reward = undefined
    const hayate = !wave && selectedTemplateId === HAYATE_ID
    selectedShip = hayate ? 'destroyer' : 'battleship'
    input.clearWeaponSelection()
    state = withTurretGeometry(createDebugState(selectedShip, hayate ? HAYATE_ID : undefined, exerciseUnits, wave))

    currentStage = state.stage
    enterCombat(BASE_SEED + 99099)
  }

  start.setExercise(beginDebugCombat)

  const toggleDebugMap = (): void => {
    if (debugMode) {
      restoreTitle()
    } else {
      beginDebugCombat()
    }
  }

  let dismissPromotion: (() => void) | undefined
  const enterResults = (): void => {
    paused = false
    if (!debugMode && state.stage === 1) hud.guide.finish()
    screens.toResults(bgmEnabled, state.missionResult === 'completed')
    const announce = () => {
      if (screens.mode === 'results') dismissPromotion = showPromotion(reward?.rank)
    }
    if (reward?.lapComplete) showEnding(announce)
    else announce()
  }

  const applyResultAction = (action: ResultAction | null): void => {
    if (action === 'title' || (debugMode && action === 'retry')) sound.playButton()
    if (debugMode && action === 'retry') {
      beginDebugCombat(exerciseUnits, exerciseWave)
    } else if (action === 'next' || action === 'retry') {
      openDesigner(true)
    } else if (action === 'title') {
      goToStart()
    }
  }

  const applyPrepResult = (result: PrepResult): void => {
    selectedSaveSlot = result.saveSlot
    selectedShip = result.shipType
    selectedTemplateId = result.templateId
    selectedLoadout = result.loadout
    selectedArmorBonus = result.armorBonus
    selectedTowerMount = result.towerMount
    selectedFreeformDesign = result.hlgDesign
  }

  const currentPrepResult = (): PrepResult | null => {
    if (!selectedTemplateId) return null
    return {
      templateId: selectedTemplateId,
      shipType: selectedShip,
      loadout: selectedLoadout,
      armorBonus: selectedArmorBonus,
      towerMount: selectedTowerMount,
      hlgDesign: selectedFreeformDesign,
      saveSlot: selectedSaveSlot,
    }
  }

  const applyHudAction = (id: string | null): boolean => {
    if (!id) return false
    if (id === 'clear-weapon') { input.clearWeaponSelection(); return true }
    if (id.startsWith('select:')) {
      input.selectWeaponMode(Number(id.slice(7)))
      return true
    }
    if (!id.startsWith('command:speed.')) sound.playButton()
    if (id.startsWith('command:')) {
      const action = id.slice(8)
      if (action === 'pause') togglePause()
      else input.performControl(action)
      return true
    }
    if (id === 'switch-map') { hud.switchMap(); return true }
    if (id === 'battle-guide') { hud.guide.toggle(); return true }
    if (id === 'toggle-autopilot') { state = toggleAutoPilot(state); return true }
    if (id === 'toggle-all') {
      state = toggleAllAutoFire(state)
      input.clearWeaponSelection()
      return true
    }
    if (id === 'toggle-bgm')       { bgmEnabled = sound.toggleBgm(); return true }
    if (id.startsWith('toggle:')) {
      const slot = Number(id.slice(7))
      state = toggleWeaponAutoFire(state, slot)
      if (slot === input.getWeaponMode()) input.clearWeaponSelection()
      return true
    }
    return false
  }

  const togglePause = (): void => {
    if (screens.mode !== 'combat' || state.missionResult !== 'none') return
    paused = !paused
    input.setSuspended(paused || sequence.active)
  }

  const applyPauseAction = (action: PauseAction | null): void => {
    if (action === 'resume') { paused = false; input.setSuspended(sequence.active) }
    else if (action === 'title') { goToStart() }
    if (action) {
      sound.setPaused(false)
      sound.playButton()
    }
  }

  // ── Keyboard input ────────────────────────────────────────────────────────
  window.addEventListener('keydown', (e) => {
    if (e.code === 'AltLeft' || e.code === 'AltRight') {
      accessKeysVisible = true
      e.preventDefault()
      return
    }

    if (document.hidden) return

    if (battleRunning() && ['KeyV', 'KeyB', 'KeyL'].includes(e.code) && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      e.preventDefault()
      if (!e.repeat) (e.code === 'KeyB' ? bridgeButton : e.code === 'KeyL' ? lockButton : cameraButton).click()
      return
    }

    if (screens.mode === 'combat' && state.stage === 1 && !paused && !sequence.active &&
        e.code === 'KeyH' && !e.repeat && !e.altKey && !e.ctrlKey && !e.metaKey) {
      hud.guide.toggle()
      return
    }
    if (screens.mode === 'combat' && !paused && e.code === 'Space' && !e.altKey && !e.ctrlKey && !e.metaKey) {
      // Let a focused battle control receive its native keyboard click.
      if (!sequence.active && e.target instanceof HTMLButtonElement) return
      e.preventDefault()
      if (e.repeat) return
      if (sequence.active) sequence.step(true)
      else input.performControl('weapon.next')
      return
    }

    if (e.altKey) {
      accessKeysVisible = true

      if (screens.mode === 'start' && start.checkKeyDown(e)) {
        e.preventDefault()
        if (!e.repeat) openDesigner()
        return
      }

      if (screens.mode === 'stage-intro') {
        const action = stageIntro.checkKeyDown(e)
        if (action === 'sortie') {
          e.preventDefault()
          if (!e.repeat) beginCombat()
          return
        }
      }

      const hudAction = battleRunning() ? hud.checkAccessKey(e) : null
      if (hudAction) {
        e.preventDefault()
        if (!e.repeat) applyHudAction(hudAction)
        return
      }

      if (screens.mode === 'combat' && paused) {
        if (isAccessKey(e, pauseAccessKey('resume'))) {
          e.preventDefault()
          if (!e.repeat) applyPauseAction('resume')
          return
        }
        if (isAccessKey(e, pauseAccessKey('title'))) {
          e.preventDefault()
          if (!e.repeat) applyPauseAction('title')
          return
        }
      }

      if (screens.mode === 'results') {
        const action = results.checkKeyDown(e, state)
        if (action) {
          e.preventDefault()
          if (!e.repeat) applyResultAction(action)
          return
        }
      }
    }

    if (e.code === 'KeyD' && e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && screens.mode !== 'designer') {
      e.preventDefault()
      if (!e.repeat) toggleDebugMap()
      return
    }

    if (screens.mode === 'combat' && !e.altKey && (e.code === 'KeyP' || e.code === 'Escape')) {
      e.preventDefault()
      if (!e.repeat) togglePause()
      return
    }

    if (screens.mode === 'start' && start.checkKeyDown(e)) {
      e.preventDefault()
      if (!e.repeat) openDesigner()
      return
    }

    if (screens.mode === 'stage-intro' && !e.altKey && !e.ctrlKey && !e.metaKey) {
      const action = stageIntro.checkKeyDown(e)
      if (action) e.preventDefault()
      if (!e.repeat && (action === 'design' || action === 'port')) openDesigner(true, action)
      if (!e.repeat && action === 'sortie') beginCombat()
      return
    }

    if (screens.mode === 'results') {
      const action = results.checkKeyDown(e, state)
      if (
        action ||
        e.code === 'ArrowLeft' || e.code === 'ArrowRight' ||
        e.code === 'Tab'       || e.code === 'Enter'      ||
        e.code === 'Space'     || e.code === 'KeyN'       || e.code === 'KeyT'
      ) {
        e.preventDefault()
        if (!e.repeat) applyResultAction(action)
        return
      }
    }

    if (e.code === 'KeyR' && !e.altKey && (screens.mode === 'combat' || screens.mode === 'results')) {
      goToStart()
    }
  })

  window.addEventListener('keyup', (e) => {
    if (e.code === 'AltLeft' || e.code === 'AltRight') {
      accessKeysVisible = e.altKey
      e.preventDefault()
    }
  })

  // ── Mouse / click input ───────────────────────────────────────────────────
  // A pointer click must not redirect the next weapon shortcut to the button.
  document.addEventListener('click', e => {
    if (e.detail === 0 || screens.mode !== 'combat' || !(e.target instanceof Element)) return
    e.target.closest<HTMLButtonElement>('#combat-controls button, .bridge-controls button')?.blur()
  })

  canvas.addEventListener('click', (e) => {
    if (screens.mode === 'start') {
      if (start.checkClick(e)) openDesigner()
      e.stopImmediatePropagation()
      return
    }

    if (screens.mode === 'stage-intro') {
      const action = stageIntro.checkClick(e)
      if (action === 'design' || action === 'port') openDesigner(true, action)
      if (action === 'sortie') beginCombat()
      e.stopImmediatePropagation()
      return
    }

    if (screens.mode === 'results') {
      applyResultAction(results.checkClick(e))
      e.stopImmediatePropagation()
      return
    }

    if (screens.mode === 'combat' && paused) {
      applyPauseAction(hitPauseRegion(canvas, pauseRegions, e))
      e.stopImmediatePropagation()
      return
    }

    if (sequence.active) {
      if (battleViewport(canvas.width, canvas.height).compact) sequence.step(true)
      return
    }
    const rect = canvas.getBoundingClientRect()
    const cx = e.clientX - rect.left
    const cy = e.clientY - rect.top
    for (const region of hud.getClickRegions()) {
      if (cx >= region.x && cx <= region.x + region.w && cy >= region.y && cy <= region.y + region.h) {
        if (e.pointerType === 'touch' && hud.touchTurnAt(cx, cy)) return
        applyHudAction(region.id)
        e.stopImmediatePropagation()
        return
      }
    }
    // Non-interactive HUD space must not become a shot at the sea behind it.
    if (hud.containsPanel(cx, cy)) e.stopImmediatePropagation()
  }, true)

  // ── Game loop ─────────────────────────────────────────────────────────────
  const canAdvance = () => screens.mode === 'combat' && !paused && !document.hidden && !screens.transitioning
  const battleRunning = (): boolean => canAdvance() && !sequence.active && state.missionResult === 'none'
  const ticker = new FixedTicker({
    getSpeed: () => battleRunning() ? battleSpeed : 1,
    onTick: (tick) => {
      if (!canAdvance()) return
      if (sequence.active) {
        sequence.step()
        return
      }
      if (state.missionResult !== 'none') return
      state = combatStep(state, input.pollCommands(tick), rng, STATIC_DATA)
      renderer.recordEffects(state)
      // Consume every tick, including the final mission event, before the next render.
      const listener = state.entities.get('ship.player')
      const flagship = listener && isShip(listener) ? listener : undefined
      sound.syncWaveCharge(flagship, state.tick, battleSpeed)
      sound.processEvents(state.eventLog, state.tick, flagship?.pos)
      navigator.update(state)
      const music = musicDirector.update(state)
      bossAlert.update(state, music === 'bossBattle')
      if (state.missionResult === 'none') sound.setBgmMode(music)
      else {
        const settlement = debugMode ? undefined : settleMission(campaign, state, selectedFreeformDesign, rng.loot.nextInt(0, 0x7fffffff))
        if (settlement) {
          reward = { ...settlement.reward, saved: updateCampaign(settlement.progress) }
        }
        input.setSuspended(true)
        renderer.setChaseCamera(false)
        syncCamera()
        sequence.finish()
      }
    },
    onRender: (_alpha) => {
      const mode = screens.mode
      if (dismissPromotion && mode !== 'results') {
        dismissPromotion()
        dismissPromotion = undefined
      }
      const compact = battleViewport(canvas.width, canvas.height).compact
      audioSettings.element.hidden = compact && mode !== 'start' && !paused
      const hideZoom = mode !== 'combat' || paused || (compact && sequence.active)
      // Resolve the cursor against the same camera that will draw this frame.
      const player = state.entities.get('ship.player')
      if (mode === 'combat' && player && isShip(player) && !player.destroyed) renderer.followPlayer(player, state.tick)
      const weapon = mode === 'combat' && !sequence.active ? selectedWeapon(state, input.getWeaponMode()) : undefined
      if (!weapon) lock.clear()
      const cursor = battleRunning() && weapon ? input.aimCursor() : undefined
      const tracked = lock.update(state, performance.now(), cursor && onBattlefield(cursor.x, cursor.y)
        ? ship => renderer.aimDistance(ship, cursor) : undefined)
      const target = lock.current(state)
      const aim = weapon && !paused ? input.getAimPoint() : null
      canvas.style.cursor = aim && !target ? 'none' : ''
      bridge.render(mode === 'combat' && !paused && !sequence.active && state.missionResult === 'none' ? state : undefined)
      const hideControls = !battleRunning()
      if (speedButton.hidden !== hideControls) speedButton.hidden = hideControls
      for (const button of [cameraButton, bridgeButton, lockButton]) {
        if (button.hidden !== hideControls) button.hidden = hideControls
      }
      if (!hideControls) {
        const label = target ? '解除' : tracked ? '捕捉中' : 'ロック'
        if (lockButton.textContent !== label) {
          lockButton.textContent = label
          lockButton.setAttribute('aria-pressed', String(!!target))
          lockButton.toggleAttribute('disabled', !target)
        }
      }
      if (zoomPanel.hidden !== hideZoom) zoomPanel.hidden = hideZoom
      if (debugMode && mode === 'combat' && !document.hidden) updateFps()
      else if (!fps.hidden) fps.hidden = true
      audioSettings.element.style.top = `var(--port-audio-top, ${compact ? 4 : audioPanelTop(mode)}px)`
      const audioPaused = document.hidden || (mode === 'combat' && paused)
      // Keep battle and voices paused, but let the doors sound on the way out.
      sound.setPaused(document.hidden || (audioPaused && !screens.transitioning))
      navigator.setPaused(audioPaused)
      briefingVoice.setPaused(audioPaused)
      sound.setVoiceActive(navigator.isSpeaking || briefingVoice.isSpeaking)
      if (mode === 'start')   { start.render(accessKeysVisible); return }
      if (mode === 'designer') return
      if (mode === 'stage-intro') {
        stageIntro.render(sortieStage(campaign, currentStage), selectedShip, accessKeysVisible, selectedLoadout, selectedTemplateId)
        return
      }
      if (mode === 'results') { results.render(state, accessKeysVisible, reward); return }

      // combat
      if (sequence.resultsReady) {
        if (!screens.transitioning) {
          const movie = reward && state.missionResult === 'completed' ? movieAfterVictory(state.stage) : undefined
          screens.move('results', enterResults, movie)
        }
        return
      }
      if (!sequence.active && !paused && !document.hidden) input.setSuspended(false)

      const frame = sequence.frame(state)
      renderer.render(frame, weapon, aim, sequence.cameraScale, tracked, lock.progress)
      if (!paused) bossAlert.draw(canvas, frame, (x, y) => renderer.w2s(x, y))
      const autoPilotOn = (player && isShip(player) ? player.autoPilot : false) ?? false

      if (paused) {
        hud.render(state, input.getWeaponMode(), WORLD_SIZE, bgmEnabled, '', accessKeysVisible, autoPilotOn)
        pauseRegions = renderPauseOverlay(canvas, accessKeysVisible)
        return
      }

      hud.render(state, input.getWeaponMode(), WORLD_SIZE, bgmEnabled, navigator.getSubtitle(), accessKeysVisible, autoPilotOn, !sequence.active, input.getTouchTurn())
      sequence.draw(canvas, state)
    },
  })

  // Browsers may stop rendering hidden tabs; silence immediately instead of waiting for a frame.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) fps.hidden = true
    const suspended = document.hidden || (screens.mode === 'combat' && paused)
    sound.setPaused(suspended)
    navigator.setPaused(suspended)
    briefingVoice.setPaused(suspended)
    input.setSuspended(suspended || sequence.active || screens.mode !== 'combat')
  })
  window.addEventListener('pagehide', () => {
    sound.setPaused(true)
    navigator.setPaused(true)
    briefingVoice.setPaused(true)
  })

  ticker.start()
}

main()
