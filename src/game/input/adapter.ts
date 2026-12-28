import { MAX_WEAPON_SLOTS, type Command, type Vec3 } from '../simulation/types'
import type { WeaponMode } from '../ui/hud'
import type { CanvasRenderer } from '../rendering/canvas'

interface InputFeedback {
  weaponIndex?: (slot: number) => number
  onWeaponSelected?: (weaponMode: WeaponMode) => void
  onSpeedChanged?: (direction: 'up' | 'down') => void
  onZoomIn?: () => void
  onZoomOut?: () => void
  canFireAt?: (x: number, y: number) => boolean
  onTouchTurn?: () => void
  touchTurnAt?: (x: number, y: number) => 'left' | 'right' | undefined
}

export class InputAdapter {
  private commands: Command[] = []
  private keys = new Set<string>()
  private weaponMode: WeaponMode = -1
  private aimPoint: Vec3 | null = null
  private canvas: HTMLCanvasElement
  private renderer: CanvasRenderer
  private feedback: InputFeedback
  private suspended = false
  private fireHeld = false
  private fireTouch: number | null = null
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

  getAimPoint(): Vec3 | null {
    return this.aimPoint ? { ...this.aimPoint } : null
  }

  setSuspended(suspended: boolean): void {
    this.suspended = suspended
    if (suspended) this.resetInput()
  }

  private resetInput(): void {
    this.keys.clear()
    this.commands = []
    this.fireHeld = false
    this.fireTouch = null
    this.helmTouch = null
    this.pointer = null
    this.aimPoint = null
  }

  private turnAt(e: PointerEvent) {
    const rect = this.canvas.getBoundingClientRect()
    return this.feedback.touchTurnAt?.(e.clientX - rect.left, e.clientY - rect.top)
  }

  private releasePointer(e: PointerEvent): void {
    if (e.pointerType === 'touch') {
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
    if (e.pointerType === 'touch' || e.type !== 'pointerup') {
      this.pointer = null
      this.aimPoint = null
    }
  }

  private bindEvents(): void {
    this.canvas.addEventListener('wheel', (e) => {
      if (this.suspended || !e.deltaY || e.altKey) return
      const rect = this.canvas.getBoundingClientRect()
      if (this.feedback.canFireAt && !this.feedback.canFireAt(e.clientX - rect.left, e.clientY - rect.top)) return
      const zoom = e.deltaY < 0 ? this.feedback.onZoomIn : this.feedback.onZoomOut
      if (!zoom) return
      e.preventDefault()
      zoom()
      this.updateAim()
    }, { passive: false })

    window.addEventListener('keydown', (e) => {
      if (this.suspended || e.altKey) return
      // JIS keyboards produce "+" on Shift+Semicolon.
      const zoomIn = e.key === '+' || e.code === 'Equal' || e.code === 'NumpadAdd'
      const zoomOut = e.key === '-' || e.code === 'Minus' || e.code === 'NumpadSubtract'
      const zoom = zoomIn ? this.feedback.onZoomIn : zoomOut ? this.feedback.onZoomOut : undefined
      if (zoom) {
        e.preventDefault()
        if (!e.repeat) {
          zoom()
          this.updateAim()
        }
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
        if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'ArrowRight' || e.code === 'KeyE') {
          // Preserve even a tap that starts and ends between simulation ticks.
          const left = e.code === 'ArrowLeft' || e.code === 'KeyA'
          this.commands.push({ tick: 0, actorId: 'ship.player', type: 'rotate', value: left ? -0.04 : 0.04 })
        }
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
      this.updateAim()
    })

    this.canvas.addEventListener('pointerleave', e => this.releasePointer(e))

    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.suspended || e.button !== 0) return
      // Each finger keeps its original role, regardless of which touched first.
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
      this.updateAim()
      if (!this.aimPoint) return
      if (e.pointerType === 'touch') this.fireTouch = e.pointerId
      this.fireHeld = true
      // Preserve a brief tap between simulation ticks.
      this.queueAim('fire.slot')
    })
    window.addEventListener('pointerup', e => this.releasePointer(e))
    window.addEventListener('pointercancel', e => this.releasePointer(e))
    this.canvas.addEventListener('click', (e) => {
      // Pointer gestures are handled above; keep assistive/synthetic clicks.
      if (this.suspended || e.detail !== 0) return
      this.pointer = { x: e.clientX, y: e.clientY }
      this.updateAim()
      this.queueAim('fire.slot')
    })
  }

  private updateAim(): void {
    if (!this.pointer || this.weaponMode < 0) return
    const rect = this.canvas.getBoundingClientRect()
    const x = this.pointer.x - rect.left, y = this.pointer.y - rect.top
    if (this.feedback.canFireAt && !this.feedback.canFireAt(x, y)) { this.aimPoint = null; return }
    const [wx, wy] = this.renderer.s2w(x, y)
    this.aimPoint = { x: wx, y: wy, z: 0 }
  }

  private weaponIndex(slot: number): number {
    return this.feedback.weaponIndex?.(slot) ?? slot
  }

  private queueAim(type: 'aim.slot' | 'fire.slot'): void {
    const value = this.weaponIndex(this.weaponMode)
    if (this.aimPoint && value >= 0) this.commands.push({ tick: 0, actorId: 'ship.player', type, value, target: { ...this.aimPoint } })
  }

  selectWeaponMode(weaponMode: WeaponMode): void {
    if (weaponMode < 0 || weaponMode >= MAX_WEAPON_SLOTS) return
    if (this.weaponIndex(weaponMode) < 0) return
    if (this.weaponMode === weaponMode) return this.clearWeaponSelection()
    this.commands = this.commands.filter(command => command.type !== 'fire.slot')
    this.weaponMode = weaponMode
    this.feedback.onWeaponSelected?.(weaponMode)
    this.updateAim()
  }

  clearWeaponSelection(): void {
    if (this.weaponMode < 0) return
    this.weaponMode = -1
    this.fireHeld = false
    this.fireTouch = null
    this.aimPoint = null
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
    } else if (action === 'weapon.next') {
      for (let slot = this.weaponMode + 1; slot < MAX_WEAPON_SLOTS; slot++) {
        if (this.weaponIndex(slot) >= 0) return this.selectWeaponMode(slot)
      }
      this.clearWeaponSelection()
    }
  }

  pollCommands(tick: number): Command[] {
    if (this.suspended) return []
    // Reproject a stationary pointer as the camera follows the moving ship.
    this.updateAim()
    if (this.aimPoint && !this.commands.some(c => c.type === 'fire.slot')) {
      this.queueAim(this.fireHeld ? 'fire.slot' : 'aim.slot')
    }
    const cmds: Command[] = []

    if (this.helmTouch) this.helmTouch.polled = true
    if ((this.helmTouch?.direction === 'left' || this.keys.has('ArrowLeft') || this.keys.has('KeyA')) &&
      !this.commands.some(c => c.type === 'rotate' && (c.value ?? 0) < 0)) {
      cmds.push({ tick, actorId: 'ship.player', type: 'rotate', value: -0.04 })
    }
    if ((this.helmTouch?.direction === 'right' || this.keys.has('ArrowRight') || this.keys.has('KeyE')) &&
      !this.commands.some(c => c.type === 'rotate' && (c.value ?? 0) > 0)) {
      cmds.push({ tick, actorId: 'ship.player', type: 'rotate', value: 0.04 })
    }

    const queued = this.commands.splice(0)
    for (const cmd of queued) cmds.push({ ...cmd, tick })

    return cmds
  }
}
