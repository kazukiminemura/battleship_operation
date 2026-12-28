import { hudLayout } from '../rendering/battle-viewport'
import broadside from '../../assets/title/broadside.webm'
import fallbackFilm from '../../assets/title/broadside.mp4'
import poster from '../../assets/title/broadside.webp'
import { drawAccessKeyHint, isAccessKey } from './accesskeys'
import { roundRect } from '../rendering/canvas-utils'
import { gameLevels, type GameLevel } from '../campaign/game-level'
import './start-level.css'
import { MAX_MAP_SHIPS, MIN_MAP_SHIPS } from '../data/fleet-exercise'

const BATTLE_KEY = 'SPACE'
const levels: GameLevel[] = ['easy', 'normal', 'threat']

interface Region { x: number; y: number; w: number; h: number }

export class StartScreen {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private readonly film = document.createElement('video')
  private filmSource = broadside
  private attached = false
  private readonly still = new Image()
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  private btnRegion: Region | null = null
  private hovered = false
  private keyboardFocused = false
  private onMoveRef: (e: MouseEvent) => void
  private readonly levelPicker = document.createElement('fieldset')
  private readonly exercise = document.querySelector<HTMLButtonElement>('#fleet-exercise')!
  private readonly exerciseDialog = document.querySelector<HTMLDialogElement>('#exercise-dialog')!
  private readonly levelStats = document.createElement('span')
  private readonly choices = levels.map(level => {
    const label = document.createElement('label')
    const radio = document.createElement('input')
    radio.type = 'radio'
    radio.name = 'game-level'
    radio.value = level
    radio.addEventListener('change', () => {
      this.showLevel(level)
      this.onSelectLevel?.(level)
    })
    label.append(radio, gameLevels[level].label)
    this.levelPicker.append(label)
    return radio
  })
  private onSelectLevel?: (level: GameLevel) => void

  constructor(canvas: HTMLCanvasElement, private readonly resetControl: { show(): void; hide(): void }) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')!
    // Hardware decoding can fail after play() resolves and the first frame appears.
    this.film.addEventListener('error', () => {
      if (this.filmSource === fallbackFilm) return
      this.filmSource = fallbackFilm
      this.updatePlayback()
    })
    this.onMoveRef = (e) => this.onMouseMove(e)
    this.levelPicker.className = 'start-level'
    const legend = document.createElement('legend')
    legend.textContent = '敵レベル'
    this.levelPicker.prepend(legend)
    this.levelStats.setAttribute('aria-live', 'polite')
    this.levelPicker.append(this.levelStats)
    this.showLevel('normal')
  }

  setLevel(level: GameLevel, onSelect: (level: GameLevel) => void) {
    this.onSelectLevel = onSelect
    this.showLevel(level)
  }

  setExercise(begin: (units?: number, wave?: boolean) => void) {
    const dialog = this.exerciseDialog
    const input = dialog.querySelector<HTMLInputElement>('#exercise-size')!
    const wave = dialog.querySelector<HTMLInputElement>('#exercise-wave')!
    input.min = String(MIN_MAP_SHIPS)
    input.max = input.value = String(MAX_MAP_SHIPS)
    const hint = dialog.querySelector('output')!
    const update = () => {
      hint.value = input.validity.valid
        ? `自艦1隻 ＋ 敵${input.valueAsNumber - 1}隻（最大${MAX_MAP_SHIPS}隻）`
        : `${MIN_MAP_SHIPS}〜${MAX_MAP_SHIPS}の整数を入力してください`
    }
    update()
    input.addEventListener('input', update)
    for (const control of [this.exercise, dialog]) control.addEventListener('keydown', e => e.stopPropagation())
    this.exercise.addEventListener('click', () => dialog.showModal())
    dialog.querySelector('button[type=button]')!.addEventListener('click', () => dialog.close())
    dialog.querySelector('form')!.addEventListener('submit', e => {
      e.preventDefault()
      dialog.close()
      begin(input.valueAsNumber, wave.checked)
    })
  }

  private showLevel(level: GameLevel) {
    const { hp, attack, speed } = gameLevels[level]
    this.choices[levels.indexOf(level)]!.checked = true
    this.levelStats.textContent = `耐久 ×${hp}　攻撃 ×${attack}　速力 ×${speed}`
  }

  private readonly updatePlayback = (): void => {
    if (!this.attached || this.reducedMotion.matches || document.hidden) {
      this.film.pause()
      return
    }
    if (this.film.getAttribute('src') !== this.filmSource) this.film.src = this.filmSource
    // Some browsers block even muted playback. Keep the poster visible.
    void this.film.play().catch(() => {})
  }

  attach(): void {
    this.attached = true
    if (!this.still.src) this.still.src = poster
    this.film.muted = true
    this.film.loop = true
    this.film.playsInline = true
    this.reducedMotion.addEventListener('change', this.updatePlayback)
    document.addEventListener('visibilitychange', this.updatePlayback)
    this.updatePlayback()
    this.resetControl.show()
    this.exercise.hidden = false
    document.body.append(this.levelPicker)
    this.canvas.addEventListener('mousemove', this.onMoveRef)
    this.keyboardFocused = true
  }

  detach(): void {
    this.attached = false
    this.reducedMotion.removeEventListener('change', this.updatePlayback)
    document.removeEventListener('visibilitychange', this.updatePlayback)
    this.film.pause()
    this.resetControl.hide()
    this.exerciseDialog.close()
    this.exercise.hidden = true
    this.levelPicker.remove()
    this.canvas.removeEventListener('mousemove', this.onMoveRef)
    this.hovered = false
    this.keyboardFocused = false
  }

  checkKeyDown(e: KeyboardEvent): boolean {
    if (!e.altKey && !e.ctrlKey && !e.metaKey && (e.target === document.body || e.target === this.canvas)) {
      const step = e.code === 'ArrowLeft' ? -1 : e.code === 'ArrowRight' ? 1 : 0
      if (step) {
        e.preventDefault()
        const index = this.choices.findIndex(radio => radio.checked)
        const next = this.choices[(index + step + levels.length) % levels.length]!
        next.focus()
        next.click()
        return false
      }
    }
    const matched = e.altKey ? isAccessKey(e, BATTLE_KEY) : (e.code === 'Enter' || e.code === 'Space')
    if (matched) this.keyboardFocused = true
    return matched
  }

  checkClick(e: MouseEvent): boolean {
    if (!this.btnRegion) return false
    const rect = this.canvas.getBoundingClientRect()
    const mx = e.clientX - rect.left
    const my = e.clientY - rect.top
    const r = this.btnRegion
    return mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h
  }

  private onMouseMove(e: MouseEvent): void {
    this.hovered = this.checkClick(e)
  }

  render(showAccessKeys = false): void {
    const { ctx, canvas } = this
    const W = canvas.width
    const H = canvas.height
    const cx = W / 2

    ctx.save()
    ctx.fillStyle = '#041222'
    ctx.fillRect(0, 0, W, H)
    // Keep both batteries in frame on narrow screens. Fade the edges into the UI.
    const filmH = Math.max(W / 2, Math.min(W * .52, H * .55))
    const filmW = filmH * 2
    const top = H * .43 - filmH / 2
    const frame = !this.film.error && !this.film.paused && this.film.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
      ? this.film : this.still
    if (frame === this.film || this.still.naturalWidth) {
      ctx.drawImage(frame, cx - filmW / 2, top, filmW, filmH)
    }
    const shade = ctx.createLinearGradient(0, Math.max(0, top), 0, Math.min(H, top + filmH))
    shade.addColorStop(0, '#041222')
    shade.addColorStop(.22, 'rgba(4,18,34,.35)')
    shade.addColorStop(.55, 'rgba(4,18,34,0)')
    shade.addColorStop(.78, 'rgba(4,18,34,.82)')
    shade.addColorStop(1, '#041222')
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, W, H)

    ctx.textAlign = 'center'
    ctx.shadowColor = '#031120'
    ctx.shadowBlur = 12
    ctx.shadowOffsetY = 3
    const size = Math.min(W * .124, H * .112)
    const baseline = Math.max(H * .14, top * .55 + size * .5)
    ctx.fillStyle = '#fff6df'
    ctx.font = `bold ${Math.round(size)}px Georgia, serif`
    ctx.fillText('BATTLESHIP', cx, baseline, W * .9)
    ctx.fillStyle = '#ffda95'
    ctx.font = `bold ${Math.round(size * .39)}px sans-serif`
    ctx.letterSpacing = `${size * .14}px`
    ctx.fillText('OPERATION', cx + size * .07, baseline + size * .48)
    ctx.letterSpacing = '0px'
    ctx.shadowBlur = 0
    ctx.shadowOffsetY = 0
    const btnW = Math.min(W * .88, Math.max(240, W * .26))
    const { scale: menuScale } = hudLayout({ width: W, height: H })
    const btnH = Math.max(48, Math.min(60 * menuScale, H * .074))
    const btnX = cx - btnW / 2
    // Short landscapes share a single row for the level and its multipliers.
    const btnY = W >= 550 ? Math.min(H * .64, H * .90 - 108) : H * .64
    this.btnRegion = { x: btnX, y: btnY, w: btnW, h: btnH }

    const active = this.hovered || this.keyboardFocused
    ctx.fillStyle = active ? '#12506b' : '#0f2944'
    roundRect(ctx, btnX, btnY, btnW, btnH, 5)
    ctx.fill()
    ctx.strokeStyle = active ? '#ffda95' : '#6892ac'
    ctx.lineWidth = 2
    roundRect(ctx, btnX, btnY, btnW, btnH, 5)
    ctx.stroke()
    ctx.fillStyle = active ? '#ffffff' : '#7dd3fc'
    ctx.font = `bold ${Math.round(btnH * 0.50)}px sans-serif`
    ctx.fillText('スタート', cx, btnY + btnH * 0.67, btnW * .88)
    if (showAccessKeys) drawAccessKeyHint(ctx, BATTLE_KEY, btnX + 8, btnY + 8)

    ctx.fillStyle = '#93acc2'
    ctx.font = `${Math.round(Math.min(.04 * W, Math.max(12, H * .022)))}px sans-serif`
    ctx.fillText(W < 800 || H < 550 ? '戦闘中は一時停止からタイトルへ戻れます' : 'R キーで戦闘中にタイトルへ戻る', cx, H * 0.97)

    ctx.fillStyle = '#6f94ab'
    ctx.font = `${Math.round(Math.max(12, H * 0.018))}px sans-serif`
    ctx.fillText('音楽制作　OpenAI Sound', cx, H * 0.93, W * 0.9)
    ctx.restore()
  }
}
