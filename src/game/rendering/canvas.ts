import { EnergyImpacts } from './energy-impacts'
import { applyImpactShake } from './impact-shake'
import { drawOperationBounds } from './operation-bounds'
import { aimStatus, drawReticle, drawTargetLock } from './aim-reticle'
import { renderEnergyImpacts } from './energy-traces'
import { collectWaveBeams, renderWaveCannons, waveSight } from './wave-cannon-art'
import { depthChargeRadius } from '../simulation/depth-charge'
import { drawChargeRadius } from './depth-charge-art'
import { hudLayout, battleViewport, maxCombatZoom, minCombatZoom } from './battle-viewport'
import { shipContactDimensions } from '../simulation/ship-contact'
import { ChaseCamera } from './chase-camera'
import { chaseArt } from './chase-art'
import type { CombatEvent, CombatState, MapObstacle, ShipEntity, Vec3, WeaponState, WeaponType } from '../simulation/types'
import { getWeaponConfig } from '../simulation/weapon-strategies'
import { maxSmokeTicks } from './chase-gunfire'
import { renderShipExplosions } from './effects-renderer'
import { ThreeBattlefieldRenderer } from './three-battlefield-renderer'
import { HullDamageLog } from './hull-damage'
import { DamageSmokeRenderer } from './damage-smoke'
import { renderAircraft } from './aircraft-renderer'
import { AircraftEffectsRenderer } from './aircraft-effects'
import { IslandTerrainRenderer } from './island-terrain'
import { FogOfWarRenderer } from './fog-of-war-renderer'
import type { BattleLayer } from './battle-layer'
import { visibleScene } from './visible-scene'
import { renderSeaBoundary, renderGrid, renderRain, renderTacticalAtmosphere } from './battle-environment'
import { BuildingRenderer } from './building-renderer'
import { renderShipFires, renderShipStatusOverlays, renderShipSmoke } from './ship-overlays'
import { renderWaterSplashes, renderMuzzleBursts, renderProjectile } from './weapon-effects'

// Isometric projection parameters
interface IsoParams {
  tiltFactor: number
  scale: number    // world units → screen pixels (horizontal component)
  ox: number       // screen origin X (maps world 0,0 → ox, oy in screen)
  oy: number
}

export class CanvasRenderer {
  private readonly aircraftEffects = new AircraftEffectsRenderer()
  private ctx: CanvasRenderingContext2D
  private canvas: HTMLCanvasElement
  private iso: IsoParams = { scale: 0.08, ox: 0, oy: 0, tiltFactor: Math.sin(0.6) }
  private camX = 5000
  private camY = 5000
  private viewport = battleViewport(0, 0)
  private zoomLevel = 1
  private chase?: ChaseCamera
  private chaseZoom = 1
  private bridgeZoom = 1
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  private tiltAngle = 0.6  // カメラ틸ト角度 (ラジアン) - 斜め上から見下ろす角度
  // イベントはシミュレーション毎ティック消去されるためレンダラー側で蓄積
  private effectLog: CombatEvent[] = []
  private lastEffectTick = -1
  private fogRenderer = new FogOfWarRenderer()
  private terrainRenderer = new IslandTerrainRenderer()
  private readonly impacts = new EnergyImpacts()
  private readonly damage = new HullDamageLog()
  private damageSmoke = new DamageSmokeRenderer()
  private threeRenderer?: ThreeBattlefieldRenderer
  private readonly project = this.w2s.bind(this)
  private readonly unproject = this.s2w.bind(this)

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Could not get 2D context')
    this.ctx = ctx
    this.resize()
    window.addEventListener('resize', () => this.resize())
  }

  setCamera(x: number, y: number): void {
    this.camX = x
    this.camY = y
  }

  followPlayer(player: ShipEntity, tick: number): void {
    this.setCamera(player.pos.x, player.pos.y)
    this.chase?.follow(player, tick, this.canvas.width, this.canvas.height, this.getZoom(), this.reducedMotion.matches)
  }

  // Test the projected hull segment, so the bow and stern count at high zoom.
  aimDistance(ship: ShipEntity, cursor: { x: number; y: number }): number {
    const { x, y } = ship.pos
    if (this.chase && this.chase.forwardDistance(x, y) <= 0) return Infinity
    const { length, beam } = shipContactDimensions(ship)
    const dx = Math.cos(ship.angle) * length * .45, dy = Math.sin(ship.angle) * length * .45
    const [ax, ay] = this.w2s(x - dx, y - dy)
    const [bx, by] = this.w2s(x + dx, y + dy)
    const vx = bx - ax, vy = by - ay
    const t = Math.max(0, Math.min(1, ((cursor.x - ax) * vx + (cursor.y - ay) * vy) / Math.max(1, vx * vx + vy * vy)))
    const distance = Math.hypot(cursor.x - ax - vx * t, cursor.y - ay - vy * t)
    const scale = this.chase?.scaleAt(x, y) ?? this.iso.scale
    return distance <= 18 * hudLayout(this.canvas).scale + beam * scale * .6 ? distance : Infinity
  }

  setChaseCamera(enabled: boolean, bridge = false): void {
    this.chase = enabled ? new ChaseCamera(bridge) : undefined
    if (enabled) chaseArt()
  }

  isChaseCamera(): boolean {
    return !!this.chase
  }

  isBridgeCamera(): boolean {
    return !!this.chase?.bridge
  }

  resetCamera(): void {
    this.threeRenderer?.resetSortie()
    this.setChaseCamera(false)
    this.bridgeZoom = this.chaseZoom = 1
    this.setZoom(1)
  }

  canAimAt(x: number, y: number): boolean {
    return this.chase?.canAimAt(x, y) ?? true
  }

  setZoom(level: number): void {
    if (this.chase) {
      if (this.chase.bridge) this.bridgeZoom = Math.max(.5, Math.min(maxCombatZoom, level))
      else this.chaseZoom = Math.max(.5, Math.min(2, level))
      return
    }
    this.zoomLevel = Math.max(minCombatZoom, Math.min(maxCombatZoom, level))
    this.recalcIso()
  }

  getZoom(): number {
    if (this.chase?.bridge) return this.bridgeZoom
    return this.chase ? this.chaseZoom : this.zoomLevel
  }

  setTilt(angle: number): void {
    this.tiltAngle = Math.max(0.3, Math.min(1.2, angle))
  }

  private resize(): void {
    this.canvas.width = window.innerWidth
    this.canvas.height = window.innerHeight
    this.recalcIso()
  }

  private recalcIso(cameraScale = 1): void {
    const W = this.canvas.width
    this.viewport = battleViewport(W, this.canvas.height)
    const contentH = this.canvas.height - this.viewport.top - this.viewport.bottom
    const tacticalScale = this.viewport.compact ? Math.min(W / 6900, contentH / 4400) : Math.min(W / 12400, contentH / 7000)
    // Tactical zoom is independent of the size of the playable chart.
    const scale = tacticalScale * 1.5 * this.zoomLevel * cameraScale
    this.iso = {
      scale,
      tiltFactor: Math.sin(this.tiltAngle),
      ox: W / 2,
      oy: this.viewport.top + contentH * 0.54,
    }
  }

  // World → screen (camera-relative isometric with tilt for 3D perspective)
  w2s(wx: number, wy: number): [number, number] {
    if (this.chase) return this.chase.project(wx, wy)
    const { scale, ox, oy } = this.iso
    const rx = wx - this.camX
    const ry = wy - this.camY
    // Apply tilt angle to create more 3D-like perspective from above
    const tiltFactor = Math.sin(this.tiltAngle)
    return [
      ox + (rx - ry) * scale,
      oy + (rx + ry) * scale * tiltFactor,
    ]
  }

  // Screen → world (inverse isometric with tilt)
  s2w(sx: number, sy: number): [number, number] {
    if (this.chase) return this.chase.unproject(sx, sy)
    const { scale, ox, oy } = this.iso
    const tiltFactor = Math.sin(this.tiltAngle)
    const dx = sx - ox
    const dy = sy - oy
    return [
      (dx / scale + dy / (scale * tiltFactor)) / 2 + this.camX,
      (dy / (scale * tiltFactor) - dx / scale) / 2 + this.camY,
    ]
  }

  // A slow frame can contain multiple combat ticks. Preserve each hit once.
  recordEffects(state: CombatState): void {
    if (state.tick === this.lastEffectTick) return
    if (state.tick < this.lastEffectTick) this.effectLog = []
    this.damage.record(state)
    this.lastEffectTick = state.tick
    // Keep rendered events only. Damage history is handled above, and HUD,
    // audio and scoring consume the original log separately on every tick.
    let count = 0
    for (const event of this.effectLog) {
      const age = state.tick - event.tick
      if (age < (event.type === 'weapon.fired' ? maxSmokeTicks : 120)) this.effectLog[count++] = event
    }
    this.effectLog.length = count
    for (const event of state.eventLog) {
      if (event.type === 'weapon.fired' || event.type === 'weapon.hit' || event.type === 'weapon.missed' ||
          event.type === 'entity.destroyed' || event.type === 'tank.exploded' || event.type === 'rush.kill') {
        this.impacts.recordBurn(event, state)
        this.effectLog.push(event)
      }
    }
  }

  render(state: CombatState, selectedWeapon?: WeaponState, aimPoint?: Vec3 | null, cameraScale = 1, tracked?: ShipEntity, progress = 0): void {
    this.recalcIso(cameraScale)
    const { ctx } = this
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    this.recordEffects(state)

    const chase = this.chase
    const view: BattleLayer = { ctx, iso: this.iso, project: this.project, chase, night: state.weather === 'night' }
    const { player, roughSea, ships, sinking, projectiles, torpedoes, buildings, aircraft, visibleEffects,
      tubeLaunches, muzzleBursts } = visibleScene(view, this.effectLog, state)
    this.threeRenderer ??= new ThreeBattlefieldRenderer(this.canvas, this.damage)
    const { ox, oy } = this.iso
    applyImpactShake(visibleEffects, state.tick, this.camX, this.camY, this.iso, chase, this.reducedMotion.matches)
    this.impacts.prepare(view, visibleEffects, state.tick, this.reducedMotion.matches, this.threeRenderer.impactSparks, state)
    // The sea shader consumes this pass synchronously before the canvas
    // is reused for airborne effects and HUD. No pixel readback or hull masks.
    const busy = torpedoes.length + projectiles.length >= 72
    const closeTorpedoes = this.threeRenderer.surfaceTraces.partition(view, state, torpedoes, busy)
    const closeShots = this.threeRenderer.airborneTraces.partition(view, state, projectiles, busy)
    const surface = closeTorpedoes.length || tubeLaunches.length
    const waves = collectWaveBeams(ships, state.tick)
    const reflected = waves.find(ray => ray.weapon && player?.weapons.includes(ray.weapon)) ?? waves[0]
    if (surface) {
      renderMuzzleBursts(view, tubeLaunches, state.tick)
      for (const p of closeTorpedoes) renderProjectile(view, p, state)
    }
    this.threeRenderer.render(state, ships, roughSea, this.iso, this.project, this.unproject, sinking,
      chase, buildings, this.reducedMotion.matches, visibleEffects, surface ? this.canvas : undefined, reflected, closeShots, aircraft)
    view.detailedSites = this.threeRenderer.detailedSites
    view.modelledShells = this.threeRenderer.shells.modelled
    view.volumetric = this.threeRenderer.volumetric
    if (surface) ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    if (!chase) {
      if (state.stage >= 90) renderGrid(view, this.zoomLevel)
      this.renderIslands(state.mapObstacles, state.tick)
    }
    if (state.weather === 'night' && !chase) {
      ctx.save()
      // Shade only the chart islands. Water, ships and lamps are lit in WebGL.
      ctx.globalCompositeOperation = 'source-atop'
      ctx.fillStyle = 'rgba(3,15,58,.52)'
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)
      ctx.restore()
    }

    if (state.weather === 'rain') renderRain(ctx, this.viewport, this.reducedMotion.matches ? 0 : state.tick)
    renderSeaBoundary(view)

    if (selectedWeapon && player && !player.destroyed) this.renderRangeEllipse(player, selectedWeapon)

    renderWaterSplashes(view, visibleEffects, state.tick, state.mapObstacles)
    const sites = new BuildingRenderer(view, this.damageSmoke)
    for (const b of buildings) sites.renderBuilding(b, state.tick, player?.pos)
    renderEnergyImpacts(ctx, this.project, visibleEffects, state.tick, chase, this.reducedMotion.matches, this.iso.scale)
    renderMuzzleBursts(view, muzzleBursts, state.tick)
    renderShipFires(view, ships, state.tick, this.threeRenderer)
    if (!chase) this.threeRenderer.funnels.render(view, ships, state.tick, this.threeRenderer, this.reducedMotion.matches)
    renderShipSmoke(view, ships, state.tick, this.threeRenderer, this.damageSmoke)
    sites.renderSmoke(buildings, state.tick)
    renderShipExplosions(this.ctx, this.iso, this.project, visibleEffects, state.tick, state.entities, state.mapObstacles,
      chase, view.night, this.reducedMotion.matches)
    renderWaveCannons(view, ships, state.tick, this.reducedMotion.matches, waves)
    this.impacts.draw(ctx, this.threeRenderer.impactBackground, this.reducedMotion.matches)
    for (const p of closeShots) renderProjectile(view, p, state)
    renderShipStatusOverlays(view, ships, this.viewport.compact, this.zoomLevel, this.threeRenderer)
    // Avoid full-screen canvas copies and blend passes on the debug fleet map.
    if (!chase && state.stage < 90 && state.weather !== 'night') renderTacticalAtmosphere(view, this.viewport, this.camX, this.camY, roughSea)

    this.fogRenderer.render(state, {
      ctx: this.ctx,
      canvasWidth: this.canvas.width,
      canvasHeight: this.canvas.height,
      isoScale: this.iso.scale,
      tiltFactor: this.iso.tiltFactor,
      w2s: this.project,
      chase: !!chase,
    })

    drawOperationBounds(ctx, state, this.project, 'battle', undefined, chase)
    this.aircraftEffects.render(ctx, aircraft, this.iso.scale, this.project, state.tick, chase)
    if (!chase) for (const plane of aircraft) renderAircraft(ctx, plane, this.iso.scale, this.project, state.tick, this.iso.tiltFactor)

    this.renderAwards(visibleEffects, state)
    const target = state.bonus?.target
    if (state.bonus?.status === 'active' && target) {
      const [tx, ty] = this.w2s(target.x, target.y)
      const x = Math.max(32, Math.min(this.canvas.width - 32, tx))
      const y = Math.max(this.viewport.top + 68, Math.min(this.canvas.height - this.viewport.bottom - 46, ty))
      ctx.save()
      ctx.translate(x, y)
      ctx.strokeStyle = '#ffe57c'
      ctx.lineWidth = 2
      ctx.beginPath()
      if (tx === x && ty === y) {
        ctx.moveTo(0, -11); ctx.lineTo(11, 0); ctx.lineTo(0, 11); ctx.lineTo(-11, 0)
      } else {
        ctx.rotate(Math.atan2(ty - y, tx - x))
        ctx.moveTo(-6, -8); ctx.lineTo(12, 0); ctx.lineTo(-6, 8)
      }
      ctx.closePath()
      ctx.stroke()
      ctx.restore()
    }

    if (tracked && player) {
      drawTargetLock(ctx, this.w2s(tracked.pos.x, tracked.pos.y), player, tracked, progress)
    }
    const sight = waveSight(selectedWeapon, waves) ?? aimPoint
    if (selectedWeapon && sight && player && !player.destroyed) {
      const target = this.w2s(sight.x, sight.y)
      const status = aimStatus(player, selectedWeapon, sight, state.mapObstacles, state.tick)
      const radius = depthChargeRadius(selectedWeapon.id)
      if (radius && !status.warning) {
        if (chase) {
          ctx.save()
          ctx.beginPath()
          for (const p of chase.ring(sight, radius)) ctx.lineTo(...p)
          ctx.closePath()
          ctx.strokeStyle = '#8efbff'
          ctx.setLineDash([5, 4])
          ctx.stroke()
          ctx.restore()
        } else drawChargeRadius(ctx, this.iso, ...target, radius)
      }
      drawReticle(ctx, chase?.bridge ? [this.canvas.width / 2, this.canvas.height - this.viewport.bottom] : this.w2s(player.pos.x, player.pos.y), target,
        status, this.reducedMotion.matches,
        this.canvas.height - this.viewport.bottom, !!tracked)
    }
    this.iso.ox = ox
    this.iso.oy = oy
    chase?.setImpactOffset(0, 0)
  }

  private renderAwards(events: CombatEvent[], state: CombatState): void {
    const ctx = this.ctx
    const labels: [number, number][] = []
    ctx.save()
    ctx.textAlign = 'center'
    ctx.font = 'bold 18px sans-serif'
    ctx.lineWidth = 4
    ctx.strokeStyle = '#10202a'
    ctx.fillStyle = '#ffe492'
    for (let i = events.length - 1; i >= 0 && labels.length < 4; i--) {
      const ev = events[i]!
      const age = state.tick - ev.tick
      if (ev.type !== 'rush.kill' || !ev.position || age >= 40) continue
      const [x, base] = this.w2s(ev.position.x, ev.position.y)
      let y = base - 32 - age
      while (labels.some(([a, b]) => Math.abs(x - a) < 134 && Math.abs(y - b) < 24)) y -= 24
      if (y < this.viewport.top + 26 || x < 0 || x > this.canvas.width) continue
      labels.push([x, y])
      const kind = state.entities.get(ev.targetId!)?.kind
      const label = kind === 'ship' ? '撃沈' : kind === 'aircraft' ? '撃墜' : '破壊'
      const text = label + '  +' + ev.points!.toLocaleString('ja-JP')
      ctx.globalAlpha = Math.min(1, (40 - age) / 12)
      ctx.strokeText(text, x, y)
      ctx.fillText(text, x, y)
    }
    ctx.restore()
  }

  private renderIslands(obstacles: readonly MapObstacle[], tick: number): void {
    this.terrainRenderer.renderAll(this.ctx, obstacles, this.project, tick)
  }

  private renderRangeEllipse(player: ShipEntity, weapon: WeaponState): void {
    const { ctx } = this
    const weaponType = weapon.type
    const cfg = getWeaponConfig(weapon.id, weaponType)
    const R = cfg.maxRange
    const STEPS = 72

    ctx.beginPath()
    if (this.chase) {
      for (const p of this.chase.ring(player.pos, R)) ctx.lineTo(...p)
    } else for (let i = 0; i <= STEPS; i++) {
      const a = (i / STEPS) * Math.PI * 2
      const [sx, sy] = this.w2s(player.pos.x + Math.cos(a) * R, player.pos.y + Math.sin(a) * R)
      if (i === 0) ctx.moveTo(sx, sy)
      else ctx.lineTo(sx, sy)
    }
    ctx.closePath()

    const fills: Record<WeaponType, string> = {
      gun:       'rgba(251,191,36,0.06)',
      secondary: 'rgba(250,204,21,0.06)',
      torpedo:   'rgba(249,115,22,0.06)',
      aa:        'rgba(103,232,249,0.06)',
      missile:   'rgba(167,139,250,0.06)',
    }
    const strokes: Record<WeaponType, string> = {
      gun:       'rgba(251,191,36,0.45)',
      secondary: 'rgba(250,204,21,0.40)',
      torpedo:   'rgba(249,115,22,0.45)',
      aa:        'rgba(103,232,249,0.45)',
      missile:   'rgba(167,139,250,0.45)',
    }

    ctx.fillStyle = fills[weaponType]
    if (!this.chase) ctx.fill()
    ctx.strokeStyle = strokes[weaponType]
    ctx.lineWidth = 1.2
    ctx.setLineDash([5, 4])
    ctx.stroke()
    ctx.setLineDash([])
  }
}
