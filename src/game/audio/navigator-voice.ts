import orders from '../../assets/audio/aivis-orders/orders.json'
import type { CombatState, ShipEntity } from '../simulation/types'
import { CONTACT_PERSIST_TICKS, enemyCanDetectPlayer } from '../simulation/detection'
import combatStartVoiceUrl from '../../assets/audio/aivis-navigator/combat-start.wav?url'
import enemySunkVoiceUrl from '../../assets/audio/aivis-navigator/enemy-sunk.wav?url'
import missionCompletedVoiceUrl from '../../assets/audio/aivis-navigator/mission-completed.wav?url'
import missionFailedVoiceUrl from '../../assets/audio/aivis-navigator/mission-failed.wav?url'
import hpDangerVoiceUrl from '../../assets/audio/aivis-navigator/hp-danger.wav?url'
import hpHeavyVoiceUrl from '../../assets/audio/aivis-navigator/hp-heavy.wav?url'
import hpMediumVoiceUrl from '../../assets/audio/aivis-navigator/hp-medium.wav?url'
import bossAlertVoiceUrl from '../../assets/audio/aivis-navigator/boss-alert.wav?url'
import enemyCloseVoiceUrl from '../../assets/audio/aivis-navigator/enemy-close.wav?url'
import spottedVoiceUrl from '../../assets/audio/aivis-navigator/enemy-spotted-us.wav?url'
import ammoEmptyVoiceUrl from '../../assets/audio/aivis-navigator/ammo-empty.wav?url'

type Priority = 'high' | 'warning' | 'normal' | 'low'
type VoiceClipId =
  | 'combat-start'
  | 'enemy-sunk'
  | 'mission-completed'
  | 'mission-failed'
  | 'hp-danger'
  | 'hp-heavy'
  | 'hp-medium'
  | 'boss-alert'
  | 'enemy-close'
  | 'enemy-spotted-us'
  | 'ammo-empty'

const files = import.meta.glob<string>(
  '../../assets/audio/aivis-orders/*.mp3', { eager: true, query: '?url', import: 'default' },
)
const missionOrders = new Map(orders.map(order => [
  order.objective, { text: order.text, url: files[`../../assets/audio/aivis-orders/${order.id}.mp3`] },
]))

interface QueuedLine {
  text: string
  priority: Priority
  url?: string
}

const VOICE_CLIPS: Record<VoiceClipId, string> = {
  'combat-start': combatStartVoiceUrl,
  'enemy-sunk': enemySunkVoiceUrl,
  'mission-completed': missionCompletedVoiceUrl,
  'mission-failed': missionFailedVoiceUrl,
  'hp-danger': hpDangerVoiceUrl,
  'hp-heavy': hpHeavyVoiceUrl,
  'hp-medium': hpMediumVoiceUrl,
  'boss-alert': bossAlertVoiceUrl,
  'enemy-close': enemyCloseVoiceUrl,
  'enemy-spotted-us': spottedVoiceUrl,
  'ammo-empty': ammoEmptyVoiceUrl,
}

export class NavigatorVoice {
  private queue: QueuedLine[] = []
  private speaking = false
  private currentAudio: HTMLAudioElement | null = null
  private utterance: SpeechSynthesisUtterance | null = null
  private generation = 0
  private volume = 0.9
  private paused = false
  private pausedAt = 0
  private subtitleText = ''
  private subtitleExpiry = 0   // Date.now() ms
  private lastProcessedTick = -1

  // per-battle state
  private hpTier = 0           // 0=full 1=75% 2=50% 3=25%
  private bossAlerted = false
  private enemySunkCount = 0
  private enemyApproachNextTick = 0
  private lastSpottedTick = -Infinity
  private ammoAlerted = new Set<string>()

  constructor(private readonly onSpotted?: () => void) {}

  reset(): void {
    this.queue = []
    this.speaking = false
    this.stopCurrentAudio()
    this.subtitleText = ''
    this.subtitleExpiry = 0
    this.lastProcessedTick = -1
    this.hpTier = 0
    this.bossAlerted = false
    this.enemySunkCount = 0
    this.enemyApproachNextTick = 0
    this.lastSpottedTick = -Infinity
    this.ammoAlerted.clear()
  }

  get isSpeaking(): boolean { return this.speaking && !this.paused }

  setVolume(volume: number): void {
    if (!Number.isFinite(volume)) return
    this.volume = Math.max(0, Math.min(1, volume))
    if (this.currentAudio) this.currentAudio.volume = this.volume
    if (this.utterance) this.utterance.volume = this.volume
    if (this.volume === 0) {
      this.queue = []
      this.stopCurrentAudio()
      this.speaking = false
    }
  }

  setPaused(paused: boolean): void {
    if (paused === this.paused) return
    this.paused = paused
    if (paused) {
      this.pausedAt = Date.now()
      this.currentAudio?.pause()
      if (this.utterance) window.speechSynthesis?.pause()
    } else {
      this.subtitleExpiry += Date.now() - this.pausedAt
      const audio = this.currentAudio
      const generation = this.generation
      if (audio) void audio.play().catch(() => {
        if (!this.paused && this.generation === generation && this.currentAudio === audio) this.finishSpeaking(generation)
      })
      if (this.utterance) window.speechSynthesis?.resume()
      this.trySpeakNext()
    }
  }

  announceCombatStart(objective?: string): void {
    this.enqueue('出撃！戦闘を開始します', 'high', 'combat-start')
    if (!objective) return
    const order = missionOrders.get(objective)
    this.enqueue(order?.text ?? objective, 'normal', order, objective)
  }

  update(state: CombatState): void {
    if (state.tick === this.lastProcessedTick) return
    this.lastProcessedTick = state.tick

    this.handleEvents(state)
    if (state.missionResult === 'none') this.checkPlayerState(state)
  }

  getSubtitle(): string {
    return (this.paused ? this.pausedAt : Date.now()) < this.subtitleExpiry ? this.subtitleText : ''
  }

  private handleEvents(state: CombatState): void {
    for (const ev of state.eventLog) {
      if (ev.type === 'entity.destroyed' && ev.targetId) {
        const entity = state.entities.get(ev.targetId)
        if (entity?.kind === 'ship' && (entity as ShipEntity).team === 'enemy') {
          this.enemySunkCount++
          const suffix = this.enemySunkCount === 1 ? '' : `　${this.enemySunkCount}隻目`
          this.enqueue(`敵艦撃沈！${suffix}`, 'normal', 'enemy-sunk')
        }
      }
      if (ev.type === 'mission.completed') {
        this.enqueue('任務完了！見事な戦果です', 'high', 'mission-completed')
      }
      if (ev.type === 'mission.failed') {
        this.enqueue('任務失敗。撤退を勧告します', 'high', 'mission-failed')
      }
    }
  }

  private checkPlayerState(state: CombatState): void {
    const player = state.entities.get('ship.player') as ShipEntity | undefined
    if (!player || player.destroyed || player.hp <= 0) return

    const ratio = player.hp / player.maxHp

    if (ratio < 0.25 && this.hpTier < 3) {
      this.hpTier = 3
      this.enqueue('危険！船体が限界です', 'high', 'hp-danger')
    } else if (ratio < 0.50 && this.hpTier < 2) {
      this.hpTier = 2
      this.enqueue('大破！損傷が深刻です', 'high', 'hp-heavy')
    } else if (ratio < 0.75 && this.hpTier < 1) {
      this.hpTier = 1
      this.enqueue('中破。損傷を確認してください', 'normal', 'hp-medium')
    }

    // boss detection
    if (!this.bossAlerted) {
      const bossVisible = [...state.entities.values()].some(e =>
        e.kind === 'ship' &&
        !(e as ShipEntity).destroyed &&
        (e as ShipEntity).templateId === 'hull.enemy.boss.dreadnought' &&
        state.detectedByPlayer.has(e.id)
      )
      if (bossVisible) {
        this.bossAlerted = true
        this.enqueue('ボス艦隊発見！最大警戒態勢！', 'high', 'boss-alert')
      }
    }

    // Like enemy AI, ignore the entry route and unarmed convoy transports.
    // Brief gaps at the edge of sight still belong to the same encounter.
    let spotted = false
    if (!state.entryPath?.length) {
      for (const enemy of state.entities.values()) {
        if (enemy.kind !== 'ship' || enemy.team !== 'enemy' || enemy.destroyed || enemy.hp <= 0 ||
            enemy.templateId === 'hull.enemy.transport' || !enemyCanDetectPlayer(enemy, player, state.weather)) continue
        spotted = state.tick - this.lastSpottedTick > CONTACT_PERSIST_TICKS
        this.lastSpottedTick = state.tick
        break
      }
    }
    if (spotted) this.enemyApproachNextTick = state.tick + 300

    // enemy close approach (cooldown 10 sec = 300 ticks)
    if (state.tick >= this.enemyApproachNextTick) {
      const CLOSE = 1200
      const close = [...state.entities.values()].some(e => {
        if (e.kind !== 'ship' || (e as ShipEntity).team !== 'enemy' || (e as ShipEntity).destroyed) return false
        if (!state.detectedByPlayer.has(e.id)) return false
        const dx = (e as ShipEntity).pos.x - player.pos.x
        const dy = (e as ShipEntity).pos.y - player.pos.y
        return dx * dx + dy * dy < CLOSE * CLOSE
      })
      if (close) {
        this.enemyApproachNextTick = state.tick + 300
        this.enqueue('敵艦接近！', 'normal', 'enemy-close')
      }
    }

    // ammo empty
    for (const w of player.weapons) {
      if (w.ammo === 0 && w.maxAmmo > 0 && !this.ammoAlerted.has(w.id)) {
        this.ammoAlerted.add(w.id)
        this.enqueue(`${w.name}、弾薬切れ`, 'low', 'ammo-empty')
      }
    }

    if (spotted) {
      this.onSpotted?.()
      this.enqueue('敵に見つかりました', 'warning', 'enemy-spotted-us')
    }
  }

  private enqueue(text: string, priority: Priority, clip?: VoiceClipId | { url?: string }, subtitle = text): void {
    this.subtitleText = subtitle
    this.subtitleExpiry = Date.now() + Math.max(2500, text.length * 120)

    if (this.volume === 0) return

    const url = typeof clip === 'string' ? VOICE_CLIPS[clip] : clip?.url
    if (priority === 'high') {
      this.queue = [{ text, priority, url }]
      this.stopCurrentAudio()
      this.speaking = false
    } else if (priority === 'warning') {
      // Sound the alarm immediately, then speak at the next gap in current orders.
      this.queue.unshift({ text, priority, url })
    } else if (this.queue.length < 3) {
      this.queue.push({ text, priority, url })
    }

    this.trySpeakNext()
  }

  private trySpeakNext(): void {
    if (this.paused || this.volume === 0 || this.speaking || this.queue.length === 0) return
    const msg = this.queue.shift()!
    this.speaking = true

    if (msg.url) this.playVoiceClip(msg.url, msg.text)
    else this.speakWithBrowser(msg.text)
  }

  private playVoiceClip(url: string, text: string): void {
    const audio = new Audio(url)
    const generation = ++this.generation
    audio.volume = this.volume
    let failed = false
    const fallback = (): void => {
      if (generation !== this.generation || this.currentAudio !== audio || failed) return
      failed = true
      audio.onended = null
      audio.onerror = null
      audio.pause()
      this.currentAudio = null
      this.speakWithBrowser(text)
    }
    audio.onended = () => this.finishSpeaking(generation)
    audio.onerror = fallback
    this.currentAudio = audio
    void audio.play().catch(() => { if (!this.paused) fallback() })
  }

  private speakWithBrowser(text: string): void {
    const generation = ++this.generation
    const synth = window.speechSynthesis
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined' || this.volume === 0) {
      this.finishSpeaking(generation)
      return
    }

    const utt = new SpeechSynthesisUtterance(text)
    utt.lang = 'ja-JP'
    utt.rate = 1.05
    utt.pitch = 1.0
    utt.volume = this.volume
    this.utterance = utt
    utt.onend = () => this.finishSpeaking(generation)
    utt.onerror = () => this.finishSpeaking(generation)
    try {
      synth.speak(utt)
      if (this.paused) synth.pause()
    } catch {
      this.finishSpeaking(generation)
    }
  }

  private finishSpeaking(generation: number): void {
    if (generation !== this.generation) return
    this.stopCurrentAudio()
    this.speaking = false
    this.trySpeakNext()
  }

  private stopCurrentAudio(): void {
    this.generation++
    if (this.currentAudio) {
      this.currentAudio.onended = null
      this.currentAudio.onerror = null
      this.currentAudio.pause()
      this.currentAudio.currentTime = 0
      this.currentAudio = null
    }
    if (this.utterance) {
      this.utterance.onend = null
      this.utterance.onerror = null
      this.utterance = null
      window.speechSynthesis?.cancel()
    }
  }
}
