import { MAX_WEAPON_SLOTS, type Command, type Vec3 } from '../simulation/types'
import type { WeaponMode } from '../ui/hud'
import type { CanvasRenderer } from '../rendering/canvas'

const turns = [
  { direction: 'left', keys: ['ArrowLeft', 'KeyA'], value: -0.04 },
  { direction: 'right', keys: ['ArrowRight', 'KeyD', 'KeyE'], value: 0.04 },
]

interface InputFeedback {
  lockedAim?: (slot: number) => Vec3 | undefined
  weaponIndex?: (slot: number) => number
  onWeaponSelected?: (weaponMode: WeaponMode) => void
  onSpeedChanged?: (direction: 'up' | 'down') => void
  onZoomIn?: () => void
  onZoomOut?: () => void
  onPinch?: (zoom: number) => void
  canZoomAt?: (x: number, y: number) => boolean
  canFireAt?: (x: number, y: number) => boolean
  onTouchTurn?: () => void
  touchTurnAt?: (x: number, y: number) => 'left' | 'right' | undefined
}

export class InputAdapter {
  private commands: Command[] = []
  private keys = new Set<string>()
  private weaponMode: WeaponMode = -1
  private canvas: HTMLCanvasElement
  private renderer: CanvasRenderer
  private feedback: InputFeedback
  private suspended = false
  private fireHeld = false
  private fireTouch: number | null = null
  private seaTouches = new Map<number, PointerEvent>()
  private pinch?: { distance: number; zoom: number }
  private pendingTouch?: number
  private helmTouch: { id: number; direction: 'left' | 'right'; polled: boolean } | null = null
  private pointer: { x: number; y: number } | null = null

  constructor(canvas: HTMLCanvasElement, renderer: CanvasRenderer, feedback: InputFeedback = {}) {
    this.canvas = canvas
    this.renderer = renderer
    this.feedback = feedback
    this.bindEvents()
  }

  getWeaponMode(): WeaponMode {
    return this.weaponMode
  }

  getTouchTurn() {
    return this.helmTouch?.direction
  }

  aimCursor() {
    if (!this.pointer || this.weaponMode < 0 || this.suspended) return
    const rect = this.canvas.getBoundingClientRect()
    return { x: this.pointer.x - rect.left, y: this.pointer.y - rect.top }
  }

  getAimPoint(firing = false): Vec3 | null {
    if (this.weaponMode < 0) return null
    const locked = this.feedback.lockedAim?.(this.weaponMode)
    if (locked && !firing) return locked
    const cursor = this.aimCursor()
    if (!cursor) return null
    const { x, y } = cursor
    if (this.feedback.canFireAt && !this.feedback.canFireAt(x, y)) return null
    if (locked) return locked
    const [wx, wy] = this.renderer.s2w(x, y)
    return { x: wx, y: wy, z: 0 }
  }

  setSuspended(suspended: boolean): void {
    this.suspended = suspended
    if (suspended) this.resetInput()
  }

  private resetInput(): void {
    this.cancelPendingTouch()
    this.seaTouches.clear()
    this.pinch = undefined
    this.keys.clear()
    this.commands = []
    this.fireHeld = false
    this.fireTouch = null
    this.helmTouch = null
    this.pointer = null
  }

  private turnAt(e: PointerEvent) {
    const rect = this.canvas.getBoundingClientRect()
    return this.feedback.touchTurnAt?.(e.clientX - rect.left, e.clientY - rect.top)
  }

  private cancelPendingTouch() {
    if (this.pendingTouch !== undefined) window.clearTimeout(this.pendingTouch)
    this.pendingTouch = undefined
  }

  private fingerDistance() {
    const [a, b] = this.seaTouches.values()
    return a && b ? Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)) : 1
  }

  private startSeaTouch(e: PointerEvent) {
    this.seaTouches.set(e.pointerId, e)
    if (this.pinch) return
    if (this.seaTouches.size === 1) {
      // Give the second finger time to land before firing or taking the helm.
      this.pendingTouch = window.setTimeout(() => {
        this.pendingTouch = undefined
        const current = this.seaTouches.get(e.pointerId)
        if (current) this.pressPointer(current)
      }, 80)
      return
    }
    this.cancelPendingTouch()
    if (this.helmTouch && this.seaTouches.has(this.helmTouch.id)) this.helmTouch = null
    if (this.fireTouch !== null && this.seaTouches.has(this.fireTouch)) {
      this.fireTouch = null
      this.fireHeld = false
      this.pointer = null
      this.commands = this.commands.filter(c => c.type !== 'fire.slot')
    }
    this.pinch = { distance: this.fingerDistance(), zoom: this.renderer.getZoom() }
  }

  private releasePointer(e: PointerEvent): void {
    if (e.pointerType === 'touch') {
      const start = this.seaTouches.get(e.pointerId)
      if (start) {
        this.seaTouches.delete(e.pointerId)
        if (this.pinch) {
          if (!this.seaTouches.size) this.pinch = undefined
          return
        }
        if (this.pendingTouch !== undefined) {
          this.cancelPendingTouch()
          if (e.type === 'pointerup' && this.turnAt(start) === this.turnAt(e)) this.pressPointer(e)
        }
      }
      const helm = this.helmTouch
      if (helm && helm.id === e.pointerId) {
        if (!helm.polled && e.type === 'pointerup') {
          this.commands.push({ tick: 0, actorId: 'ship.player', type: 'rotate', value: helm.direction === 'left' ? -0.04 : 0.04 })
        }
        this.helmTouch = null
        return
      }
      if (this.fireTouch !== e.pointerId) return
      this.fireTouch = null
    } else if (this.fireTouch !== null || e.isPrimary === false) return

    this.fireHeld = false
    if (e.type === 'pointercancel') this.commands = this.commands.filter(command => command.type !== 'fire.slot')
    if (e.pointerType === 'touch' || e.type !== 'pointerup') this.pointer = null
  }

  private bindEvents(): void {
    this.canvas.addEventListener('wheel', (e) => {
      if (this.suspended || !e.deltaY || e.altKey) return
      const rect = this.canvas.getBoundingClientRect()
      const canZoom = this.feedback.canZoomAt ?? this.feedback.canFireAt
      if (canZoom && !canZoom(e.clientX - rect.left, e.clientY - rect.top)) return
      const zoom = e.deltaY < 0 ? this.feedback.onZoomIn : this.feedback.onZoomOut
      if (!zoom) return
      e.preventDefault()
      zoom()
    }, { passive: false })

    window.addEventListener('keydown', (e) => {
      if (this.suspended || e.altKey) return
      // JIS keyboards produce "+" on Shift+Semicolon.
      const zoomIn = e.key === '+' || e.code === 'Equal' || e.code === 'NumpadAdd'
      const zoomOut = e.key === '-' || e.code === 'Minus' || e.code === 'NumpadSubtract'
      const zoom = zoomIn ? this.feedback.onZoomIn : zoomOut ? this.feedback.onZoomOut : undefined
      if (zoom) {
        e.preventDefault()
        if (!e.repeat) zoom()
        return
      }
      if (e.ctrlKey || e.metaKey) return
      this.keys.add(e.code)
      if (e.code.startsWith('Arrow')) e.preventDefault()

      if (!e.repeat && e.code === 'Digit0') this.clearWeaponSelection()
      if (!e.repeat && e.code.startsWith('Digit')) {
        const slot = Number(e.code.slice(5)) - 1
        if (slot >= 0 && slot < MAX_WEAPON_SLOTS) this.selectWeaponMode(slot)
      }

      if (!e.repeat) {
        if (e.code === 'KeyC') this.performControl('repair')
        if (e.code === 'KeyX') this.performControl('smoke')
        if (e.code === 'KeyG') this.performControl(e.shiftKey ? 'fleet.select' : 'fleet.next')
        if (e.code === 'KeyF') this.performControl('rush')
        // Preserve a short tap even if released between simulation ticks.
        const turn = turns.find(t => t.keys.includes(e.code))
        if (turn) this.commands.push({ tick: 0, actorId: 'ship.player', type: 'rotate', value: turn.value })
        if (e.code === 'ArrowUp' || e.code === 'KeyW') {
          this.commands.push({ tick: 0, actorId: 'ship.player', type: 'speed.up' })
          this.feedback.onSpeedChanged?.('up')
        } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
          this.commands.push({ tick: 0, actorId: 'ship.player', type: 'speed.down' })
          this.feedback.onSpeedChanged?.('down')
        }
      }
    })
    window.addEventListener('keyup', (e) => this.keys.delete(e.code))
    window.addEventListener('blur', () => this.resetInput())

    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') {
        const previous = this.seaTouches.get(e.pointerId)
        if (previous) {
          // A slip between the helm and the firing area must not change the gesture.
          if (this.pendingTouch !== undefined && this.turnAt(previous) !== this.turnAt(e)) {
            this.cancelPendingTouch()
          }
          this.seaTouches.set(e.pointerId, e)
          if (this.pinch) {
            if (this.seaTouches.size === 2) {
              this.feedback.onPinch?.(this.pinch.zoom * this.fingerDistance() / this.pinch.distance)
            }
            return
          }
        }
        if (this.helmTouch && this.helmTouch.id === e.pointerId && this.turnAt(e) !== this.helmTouch.direction) {
          this.helmTouch = null
        }
        if (e.pointerId !== this.fireTouch) return
      } else {
        if (e.isPrimary === false || this.fireTouch !== null) return
        // Releasing one of several pressed buttons sends pointermove, not pointerup.
        if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) this.fireHeld = false
      }
      this.pointer = { x: e.clientX, y: e.clientY }
    })

    this.canvas.addEventListener('pointerleave', e => this.releasePointer(e))

    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.suspended || e.button !== 0) return
      if (e.pointerType === 'touch' && this.feedback.onPinch) {
        const rect = this.canvas.getBoundingClientRect()
        if (this.feedback.canZoomAt?.(e.clientX - rect.left, e.clientY - rect.top)) {
          return this.startSeaTouch(e)
        }
      }
      this.pressPointer(e)
    })
    window.addEventListener('pointerup', e => this.releasePointer(e))
    window.addEventListener('pointercancel', e => this.releasePointer(e))
    this.canvas.addEventListener('click', (e) => {
      // Pointer gestures are handled above; keep assistive/synthetic clicks.
      if (this.suspended || e.detail !== 0) return
      this.pointer = { x: e.clientX, y: e.clientY }
      this.queueAim('fire.slot')
    })
  }

  private pressPointer(e: PointerEvent) {
    if (e.pointerType === 'touch') {
      const direction = this.turnAt(e)
      if (direction) {
        if (!this.helmTouch) this.feedback.onTouchTurn?.()
        this.helmTouch ??= { id: e.pointerId, direction, polled: false }
        return
      }
      if (this.fireHeld) return
    } else if (e.isPrimary === false || this.fireTouch !== null) return
    this.pointer = { x: e.clientX, y: e.clientY }
    if (!this.queueAim('fire.slot')) return
    if (e.pointerType === 'touch') this.fireTouch = e.pointerId
    this.fireHeld = true
  }

  private weaponIndex(slot: number): number {
    return this.feedback.weaponIndex?.(slot) ?? slot
  }

  private queueAim(type: 'aim.slot' | 'fire.slot'): boolean {
    const target = this.getAimPoint(type === 'fire.slot')
    if (!target) return false
    const value = this.weaponIndex(this.weaponMode)
    if (value < 0) return false
    this.commands.push({ tick: 0, actorId: 'ship.player', type, value, target })
    return true
  }

  selectWeaponMode(weaponMode: WeaponMode): void {
    if (weaponMode < 0 || weaponMode >= MAX_WEAPON_SLOTS) return
    if (this.weaponIndex(weaponMode) < 0) return
    if (this.weaponMode === weaponMode) return this.clearWeaponSelection()
    this.commands = this.commands.filter(command => command.type !== 'fire.slot')
    this.weaponMode = weaponMode
    this.feedback.onWeaponSelected?.(weaponMode)
  }

  clearWeaponSelection(): void {
    if (this.weaponMode < 0) return
    this.weaponMode = -1
    this.fireHeld = false
    this.fireTouch = null
    this.commands = this.commands.filter(command => command.type !== 'fire.slot')
    this.feedback.onWeaponSelected?.(-1)
  }

  performControl(action: string): void {
    if (this.suspended) return
    if (action === 'rush' || action === 'repair' || action === 'smoke' || action === 'fleet.next' || action === 'fleet.select') {
      this.commands.push({ tick: 0, actorId: 'ship.player', type: action })
    } else if (action === 'speed.up' || action === 'speed.down') {
      this.commands.push({ tick: 0, actorId: 'ship.player', type: action })
      this.feedback.onSpeedChanged?.(action === 'speed.up' ? 'up' : 'down')
    } else if (action === 'turn.left' || action === 'turn.right') {
      this.commands.push({ tick: 0, actorId: 'ship.player', type: 'rotate', value: action === 'turn.left' ? -0.12 : 0.12 })
    } else if (action === 'weapon.next' || action === 'weapon.previous') {
      const step = action === 'weapon.next' ? 1 : -1
      const start = step < 0 && this.weaponMode < 0 ? MAX_WEAPON_SLOTS : this.weaponMode
      for (let slot = start + step; slot >= 0 && slot < MAX_WEAPON_SLOTS; slot += step) {
        if (this.weaponIndex(slot) >= 0) return this.selectWeaponMode(slot)
      }
      this.clearWeaponSelection()
    }
  }

  pollCommands(tick: number): Command[] {
    if (this.suspended) return []
    if (!this.commands.some(c => c.type === 'fire.slot')) {
      this.queueAim(this.fireHeld ? 'fire.slot' : 'aim.slot')
    }
    const cmds: Command[] = []

    if (this.helmTouch) this.helmTouch.polled = true
    for (const { direction, keys, value } of turns) {
      if (this.helmTouch?.direction !== direction && !keys.some(code => this.keys.has(code))) continue
      if (!this.commands.some(c => c.type === 'rotate' && Math.sign(c.value ?? 0) === Math.sign(value))) {
        cmds.push({ tick, actorId: 'ship.player', type: 'rotate', value })
      }
    }

    const queued = this.commands.splice(0)
    for (const cmd of queued) cmds.push({ ...cmd, tick })

    return cmds
  }
}
