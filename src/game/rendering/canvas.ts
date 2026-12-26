import { TEST_SHIP } from '../data/debug-batteries'
import { drawOperationBounds } from './operation-bounds'
import { aimStatus, drawReticle } from './aim-reticle'
import { traceFor } from '../data/extended-weapons'
import { drawEnergyTrace, renderEnergyImpacts } from './energy-traces'
import { fuelTank, isPortSite } from '../data/port'
import { drawPortSite } from './port-art'
import { drawWaterImpact } from './water-impact'
import { depthChargeRadius, isDepthCharge, isSeabedBase } from '../simulation/depth-charge'
import { drawChargeRadius, drawSeabedBase } from './depth-charge-art'
import { destructionScars, drawRunwayDamage } from './runway-damage'
import { airfield, airfieldSites, airfieldAxes, airfieldPoint } from '../data/airfield'
import { batterySpec } from '../data/coastal-battery'
import { batteryColor, buildingSite, drawBattery, drawFacility, facilities } from './facility-art'
import { drawBlast } from './blast-art'
import { battleViewport } from './battle-viewport'
import { shipInViewport } from './ship-projection'
import type { AircraftEntity, BuildingEntity, CombatEvent, CombatState, Entity, MapObstacle, ShipEntity, ProjectileEntity, Vec3, WeaponState, WeaponType } from '../simulation/types'
import { isOnLand, WORLD_SIZE } from '../simulation/movement'
import { fleetObservers } from '../simulation/detection'
import { getWeaponConfig } from '../simulation/weapon-strategies'
import { renderShipExplosions } from './effects-renderer'
import { renderProjectile as renderProjectileEntity } from './projectile-renderer'
import { SHIP_SHAPES, scaledShipDims } from './ship-rendering-data'
import { ThreeBattlefieldRenderer } from './three-battlefield-renderer'
import { DamageSmokeRenderer, damageSmokeLevel } from './damage-smoke'
import { renderAircraft } from './aircraft-renderer'
import { AircraftEffectsRenderer } from './aircraft-effects'
import { IslandTerrainRenderer } from './island-terrain'
import { FogOfWarRenderer } from './fog-of-war-renderer'

// Isometric projection parameters
interface IsoParams {
  tiltFactor: number
  scale: number    // world units → screen pixels (horizontal component)
  ox: number       // screen origin X (maps world 0,0 → ox, oy in screen)
  oy: number
}

export type WeatherMode = 'clear' | 'storm'

export class CanvasRenderer {
  private readonly aircraftEffects = new AircraftEffectsRenderer()
  private ctx: CanvasRenderingContext2D
  private canvas: HTMLCanvasElement
  private iso: IsoParams = { scale: 0.08, ox: 0, oy: 0, tiltFactor: Math.sin(0.6) }
  private camX = 5000
  private camY = 5000
  private viewport = battleViewport(0, 0)
  private zoomLevel = 1
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  private tiltAngle = 0.6  // カメラ틸ト角度 (ラジアン) - 斜め上から見下ろす角度
  // イベントはシミュレーション毎ティック消去されるためレンダラー側で蓄積
  private effectLog: CombatEvent[] = []
  private lastEffectTick = -1
  private fogRenderer = new FogOfWarRenderer()
  private terrainRenderer = new IslandTerrainRenderer()
  private damageSmoke = new DamageSmokeRenderer()
  private readonly threeRenderer: ThreeBattlefieldRenderer
  private readonly project = this.w2s.bind(this)
  private readonly unproject = this.s2w.bind(this)

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Could not get 2D context')
    this.ctx = ctx
    this.threeRenderer = new ThreeBattlefieldRenderer(canvas)
    this.resize()
    window.addEventListener('resize', () => this.resize())
  }

  setCamera(x: number, y: number): void {
    this.camX = x
    this.camY = y
  }

  setZoom(level: number): void {
    this.zoomLevel = Math.max(.5, Math.min(4, level))
    this.recalcIso()
  }

  getZoom(): number {
    return this.zoomLevel
  }

  setTilt(angle: number): void {
    this.tiltAngle = Math.max(0.3, Math.min(1.2, angle))
  }

  getTilt(): number {
    return this.tiltAngle
  }

  private resize(): void {
    this.canvas.width = window.innerWidth
    this.canvas.height = window.innerHeight
    this.threeRenderer.resize(this.canvas.width, this.canvas.height)
    this.recalcIso()
  }

  private recalcIso(cameraScale = 1): void {
    const W = this.canvas.width
    this.viewport = battleViewport(W, this.canvas.height)
    const contentH = this.canvas.height - this.viewport.top - this.viewport.bottom
    const tacticalScale = this.viewport.compact ? Math.min(W / 6900, contentH / 4400) : Math.min(W / 12400, contentH / 7000)
    // The default 1× view uses the former 1.5× framing on both layouts.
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
    this.lastEffectTick = state.tick
    this.effectLog = this.effectLog.filter(ev => state.tick - ev.tick < 120)
    this.effectLog.push(...state.eventLog)
  }

  render(state: CombatState, selectedWeapon?: WeaponState, aimPoint?: Vec3 | null, cameraScale = 1): void {
    this.recalcIso(cameraScale)
    const { ctx } = this
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    this.recordEffects(state)

    const { player, weather, ships, projectiles, buildings, aircraft, visibleEffects } = this.visibleScene(state)
    this.threeRenderer.render(state, ships, weather, this.iso, this.project, this.unproject)
    if (state.stage >= 90) this.renderGrid()
    this.renderIslands(state.mapObstacles, state.tick)
    if (state.weather === 'night') {
      ctx.save()
      ctx.fillStyle = 'rgba(3,15,58,.52)'
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)
      ctx.restore()
    }

    this.renderSeaBoundary()

    if (selectedWeapon && player && !player.destroyed) this.renderRangeEllipse(player, selectedWeapon)

    this.renderWaterSplashes(visibleEffects, state.tick, state.mapObstacles)
    for (const b of buildings) this.renderBuilding(b, state.tick, player?.pos)
    renderEnergyImpacts(ctx, this.project, visibleEffects, state.tick)
    this.renderMuzzleBursts(visibleEffects, state.tick)
    this.renderShipFires(ships, state.tick)
    for (const ship of ships) {
      const severity = damageSmokeLevel(ship.hp, ship.maxHp)
      if (!severity) continue
      const anchor = this.threeRenderer.shipWaterlinePoint(ship.id, 0.06)
      if (!anchor) continue
      const dim = scaledShipDims(ship.templateId, ship.armorBonus)
      this.damageSmoke.render(ctx, anchor[0], anchor[1] - dim.h * this.iso.scale * .8,
        Math.max(5, dim.w * this.iso.scale * .8), severity, state.tick, ship.id.length)
    }
    for (const building of buildings) {
      if (isSeabedBase(building.templateId)) continue
      const [x, y] = this.w2s(building.pos.x, building.pos.y)
      if (isPortSite(building)) {
        const tank = building.templateId === fuelTank
        this.damageSmoke.render(ctx, x, y, Math.max(4, this.iso.scale * (tank ? 72 : 34)),
          damageSmokeLevel(building.hp, building.maxHp, building.destroyed), state.tick, building.pos.x)
        continue
      }
      const site = buildingSite(building.templateId)
      if (site === 'airfield' && (building.destroyed || building.runwayHits?.length)) continue
      const model = facilities[site === 'airfield' ? 'hangar' : site]
      const scale = this.iso.scale * (batterySpec(building.templateId)?.scale ?? 1)
      this.damageSmoke.render(ctx, x, y - (building.destroyed ? 0 : model.roof * scale),
        Math.max(6, model.length * scale * .4), damageSmokeLevel(building.hp, building.maxHp, building.destroyed), state.tick, building.id.length)
    }
    this.renderLandDust(visibleEffects, state.tick, state.entities, state.mapObstacles)
    renderShipExplosions(this.ctx, this.iso, this.project, visibleEffects, state.tick, state.entities)
    for (const p of projectiles) this.renderProjectile(p, state)
    this.renderShipStatusOverlays(ships)
    // Avoid full-screen canvas copies and blend passes on the debug fleet map.
    if (state.stage < 90) this.renderTacticalAtmosphere(weather)

    this.fogRenderer.render(state, {
      ctx: this.ctx,
      canvasWidth: this.canvas.width,
      canvasHeight: this.canvas.height,
      isoScale: this.iso.scale,
      tiltFactor: this.iso.tiltFactor,
      w2s: this.project,
    })

    drawOperationBounds(ctx, state, this.project, 'battle')
    this.aircraftEffects.render(ctx, aircraft, this.iso.scale, this.project, state.tick)
    for (const plane of aircraft) renderAircraft(ctx, plane, this.iso.scale, this.project, state.tick, this.iso.tiltFactor)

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

    if (selectedWeapon && aimPoint && player && !player.destroyed) {
      const target = this.w2s(aimPoint.x, aimPoint.y)
      const status = aimStatus(player, selectedWeapon, aimPoint, state.mapObstacles)
      const radius = depthChargeRadius(selectedWeapon.id)
      if (radius && !status.warning) drawChargeRadius(ctx, this.iso, ...target, radius)
      drawReticle(ctx, this.w2s(player.pos.x, player.pos.y), target,
        status, this.reducedMotion.matches,
        this.canvas.height - this.viewport.bottom)
    }
  }

  private visibleScene(state: CombatState) {
    const player = state.entities.get('ship.player') as ShipEntity | undefined
    const observers = fleetObservers(state)
    const canSeePosition = (pos: Vec3 | undefined): boolean => (
      !pos || !player || player.destroyed || observers.some(o => distanceSq(pos, o.pos) <= o.range ** 2)
    )
    const canSeeEvent = (ev: CombatEvent): boolean => {
      if (ev.position) return canSeePosition(ev.position)
      const source = ev.sourceId ? state.entities.get(ev.sourceId) : undefined
      const target = ev.targetId ? state.entities.get(ev.targetId) : undefined
      return canSeeEntity(source, state, canSeePosition) || canSeeEntity(target, state, canSeePosition)
    }

    const visibleEffects = this.effectLog.filter(canSeeEvent)

    const ships: ShipEntity[] = []
    const projectiles: ProjectileEntity[] = []
    const buildings: BuildingEntity[] = []
    const aircraft: AircraftEntity[] = []
    let weather: WeatherMode = 'clear'
    for (const e of state.entities.values()) {
      if (e.kind === 'ship' && !e.destroyed) {
        // Boss weather applies outside the camera and before detection.
        if (e.templateId === 'hull.enemy.boss.dreadnought') weather = 'storm'
        if (e.team === 'player' || (state.detectedByPlayer.has(e.id) &&
          shipInViewport(e, this.w2s(e.pos.x, e.pos.y), this.iso.scale, this.canvas.width, this.canvas.height))) {
          ships.push(e)
        }
      } else if (e.kind === 'projectile' && !e.destroyed && canSeePosition(e.pos)) {
        projectiles.push(e)
      } else if (e.kind === 'building' && canSeeEntity(e, state, canSeePosition)) {
        buildings.push(e)
      } else if (e.kind === 'aircraft' && state.detectedByPlayer.has(e.id)) {
        aircraft.push(e)
      }
    }
    ships.sort((a, b) => a.pos.y - b.pos.y)
    buildings.sort((a, b) => (a.pos.x + a.pos.y) - (b.pos.x + b.pos.y))
    return { player, weather, ships, projectiles, buildings, aircraft, visibleEffects }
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

  private static readonly SPLASH_TICKS = 40
  private static readonly DUST_TICKS = 46

  private renderWaterSplashes(events: CombatEvent[], tick: number, obstacles: readonly MapObstacle[]): void {
    const { ctx } = this
    const D = CanvasRenderer.SPLASH_TICKS

    for (const ev of events) {
      if (ev.type !== 'weapon.missed' || traceFor(ev.weaponId) === 'beam' || !ev.position || ev.position.z > 0) continue
      if (isOnLand(ev.position.x, ev.position.y, obstacles)) continue
      const age = tick - ev.tick
      if (age < 0 || age >= D) continue

      const t   = age / D
      const pos = ev.position
      const wtype = weaponTypeFromId(ev.weaponId)
      const s   = this.iso.scale
      const [cx, cy] = this.w2s(pos.x, pos.y)

      const maxR = wtype === 'torpedo' ? 190 : wtype === 'missile' ? 150 : wtype === 'gun' ? 85 : wtype === 'secondary' ? 65 : 42
      const radius = (ev.blastRadius ? ev.blastRadius * 1.5 : maxR) * s
      const margin = radius * 3
      if (cx < -margin || cx > ctx.canvas.width + margin || cy < -margin || cy > ctx.canvas.height + margin) continue
      // Let the pressure wave break the surface before the plume rises.
      const splash = isDepthCharge(ev.weaponId) && ev.blastRadius ? (age - 4) / (D - 4) : t
      drawWaterImpact(ctx, cx, cy, radius, splash, Math.floor(pos.x + pos.y * 11 + ev.tick))
    }
  }

  // ── land dust ─────────────────────────────────────────────────────────────

  private renderLandDust(events: CombatEvent[], tick: number, entities: Map<string, Entity>, obstacles: readonly MapObstacle[]): void {
    const { ctx } = this
    const D = CanvasRenderer.DUST_TICKS

    for (const ev of events) {
      if (!ev.position) continue

      const target = ev.targetId ? entities.get(ev.targetId) : undefined
      const isLandImpact =
        (ev.type === 'weapon.missed' && ev.position.z <= 0 && isOnLand(ev.position.x, ev.position.y, obstacles)) ||
        (ev.type === 'weapon.hit' && target?.kind === 'building')
      if (!isLandImpact) continue

      const age = tick - ev.tick
      if (age < 0 || age >= D) continue

      const t = age / D
      const pos = ev.position
      const s = this.iso.scale
      const [cx, cy] = this.w2s(pos.x, pos.y)
      const wtype = weaponTypeFromId(ev.weaponId)
      const maxR = ev.blastRadius ?? impactWorldRadius(wtype) * 0.82

      if (t < 0.18) {
        const ft = t / 0.18
        ctx.save()
        ctx.translate(cx, cy)
        ctx.scale(1.35, 0.55)
        const flashR = maxR * s * (0.18 + ft * 0.45)
        const flash = ctx.createRadialGradient(0, 0, 0, 0, 0, flashR)
        flash.addColorStop(0, `rgba(255,245,190,${(1 - ft) * 0.75})`)
        flash.addColorStop(0.45, `rgba(232,154,74,${(1 - ft) * 0.32})`)
        flash.addColorStop(1, 'rgba(232,154,74,0)')
        ctx.beginPath()
        ctx.arc(0, 0, flashR, 0, Math.PI * 2)
        ctx.fillStyle = flash
        ctx.fill()
        ctx.restore()
      }

      ctx.save()
      ctx.translate(cx, cy)
      ctx.scale(1.48, 0.64)
      const groundR = maxR * s * (0.20 + t * 0.90)
      const ground = ctx.createRadialGradient(0, 0, 0, 0, 0, groundR)
      ground.addColorStop(0, `rgba(96,74,48,${(1 - t) * 0.36})`)
      ground.addColorStop(0.62, `rgba(148,112,75,${(1 - t) * 0.22})`)
      ground.addColorStop(1, 'rgba(148,112,75,0)')
      ctx.beginPath()
      ctx.arc(0, 0, groundR, 0, Math.PI * 2)
      ctx.fillStyle = ground
      ctx.fill()
      ctx.restore()

      const puffCount = wtype === 'missile' ? 22 : wtype === 'torpedo' ? 16 : wtype === 'gun' ? 14 : wtype === 'secondary' ? 11 : 8
      for (let i = 0; i < puffCount; i++) {
        const n = Math.abs(signedNoise(pos.x, pos.y, i + 190))
        const a = (i / puffCount) * Math.PI * 2 + signedNoise(pos.y, pos.x, i + 203) * 0.65
        const spread = maxR * (0.10 + n * 0.88) * Math.min(1, t * 1.7)
        const [px, pyBase] = this.w2s(pos.x + Math.cos(a) * spread, pos.y + Math.sin(a) * spread)
        const lift = maxR * s * (0.18 + n * 0.62) * Math.sin(Math.PI * Math.min(1, t * 1.15))
        const r = Math.max(1.4, maxR * s * (0.026 + n * 0.050) * (1 - t * 0.28))
        const alpha = Math.max(0, (1 - t) * (0.28 + n * 0.24))
        ctx.beginPath()
        ctx.arc(px, pyBase - lift, r, 0, Math.PI * 2)
        ctx.fillStyle = i % 3 === 0 ? `rgba(64,58,51,${alpha})` : `rgba(153,126,90,${alpha})`
        ctx.fill()
      }
    }
  }

  private renderMuzzleBursts(events: CombatEvent[], tick: number): void {
    const { ctx } = this
    const D = 9

    for (const ev of events) {
      if (ev.type !== 'weapon.fired' || !ev.position || traceFor(ev.weaponId)) continue
      const age = tick - ev.tick
      if (age < 0 || age >= D) continue

      const t = age / D
      const isTorpedo = ev.weaponId?.includes('torpedo') && !isDepthCharge(ev.weaponId)
      const muzzlePositions = ev.muzzlePositions?.length ? ev.muzzlePositions : [ev.position]
      if (isTorpedo) {
        for (const pos of muzzlePositions) {
          const [cx, cy] = this.w2s(pos.x, pos.y)
          const target = ev.targetPosition ?? { x: pos.x + 1, y: pos.y, z: 0 }
          const dx = target.x - pos.x
          const dy = target.y - pos.y
          const len = Math.hypot(dx, dy) || 1
          const wakeStart = this.w2s(pos.x - (dx / len) * 42, pos.y - (dy / len) * 42)
          const wakeEnd = this.w2s(pos.x + (dx / len) * 28, pos.y + (dy / len) * 28)

          ctx.save()
          ctx.globalCompositeOperation = 'screen'
          ctx.lineCap = 'round'
          ctx.beginPath()
          ctx.moveTo(wakeStart[0], wakeStart[1])
          ctx.lineTo(wakeEnd[0], wakeEnd[1])
          ctx.strokeStyle = `rgba(159,232,255,${(1 - t) * 0.82})`
          ctx.lineWidth = Math.max(1.4, 8 * this.iso.scale * (1 - t * 0.25))
          ctx.stroke()
          ctx.beginPath()
          ctx.ellipse(cx, cy, Math.max(2, 18 * this.iso.scale * (1 + t)), Math.max(1, 7 * this.iso.scale * (1 + t)), -Math.PI * 0.2, 0, Math.PI * 2)
          ctx.strokeStyle = `rgba(221,250,255,${(1 - t) * 0.70})`
          ctx.lineWidth = Math.max(0.8, 2.5 * this.iso.scale)
          ctx.stroke()
          ctx.restore()
        }
        continue
      }

      const isMissile  = ev.weaponId?.includes('missile')   ?? false
      const isAa       = ev.weaponId?.includes('aa')        ?? false
      const isSecondary = ev.weaponId?.includes('secondary') ?? false
      const r = (isMissile ? 38 : isAa ? 18 : isSecondary ? 22 : 28) * this.iso.scale * (1 + t * 1.5)

      for (const pos of muzzlePositions) {
        const [cx, cy] = this.w2s(pos.x, pos.y)
        ctx.save()
        ctx.translate(cx, cy - pos.z * this.iso.scale)
        ctx.scale(1.35, 0.55)
        const flash = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(3, r))
        flash.addColorStop(0, `rgba(255,244,160,${(1 - t) * 0.95})`)
        flash.addColorStop(0.42, `rgba(255,184,45,${(1 - t) * 0.55})`)
        flash.addColorStop(1, 'rgba(255,184,45,0)')
        ctx.beginPath()
        ctx.arc(0, 0, Math.max(3, r), 0, Math.PI * 2)
        ctx.fillStyle = flash
        ctx.fill()
        ctx.restore()
      }
    }
  }

  // ── ocean ──────────────────────────────────────────────────────────────────

  private renderSeaBoundary(): void {
    const { ctx, canvas } = this
    const area = new Path2D()
    area.moveTo(...this.w2s(0, 0))
    area.lineTo(...this.w2s(WORLD_SIZE, 0))
    area.lineTo(...this.w2s(WORLD_SIZE, WORLD_SIZE))
    area.lineTo(...this.w2s(0, WORLD_SIZE))
    area.closePath()
    const outside = new Path2D(area)
    outside.rect(0, 0, canvas.width, canvas.height)
    ctx.save()
    ctx.fillStyle = 'rgba(4, 11, 24, .68)'
    ctx.fill(outside, 'evenodd')
    ctx.strokeStyle = '#241908'
    ctx.lineWidth = 5
    ctx.stroke(area)
    ctx.setLineDash([14, 8])
    ctx.strokeStyle = '#ffbd62'
    ctx.lineWidth = 3
    ctx.stroke(area)
    ctx.restore()
  }

  private renderGrid(): void {
    const { ctx } = this
    ctx.strokeStyle = 'rgba(120,210,255,0.11)'
    ctx.lineWidth = 0.45
    const step = 500
    for (let i = 0; i <= WORLD_SIZE; i += step) {
      const [ax, ay] = this.w2s(i, 0)
      const [bx, by] = this.w2s(i, WORLD_SIZE)
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke()
      const [cx, cy] = this.w2s(0, i)
      const [dx, dy] = this.w2s(WORLD_SIZE, i)
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(dx, dy); ctx.stroke()
    }
  }

  // ── island and buildings ──────────────────────────────────────────────────

  private renderIslands(obstacles: readonly MapObstacle[], tick: number): void {
    for (const obstacle of obstacles) this.terrainRenderer.render(this.ctx, obstacle, this.project, tick)
  }

  private renderBuilding(building: BuildingEntity, tick: number, target?: Vec3): void {
    const { ctx, iso } = this
    const [cx, cy] = this.w2s(building.pos.x, building.pos.y)
    if (isSeabedBase(building.templateId)) {
      const top = drawSeabedBase(ctx, building, cx, cy, iso.scale, iso.tiltFactor)
      if (!building.destroyed) this.renderTargetLabel('海底基地・爆雷有効', cx, top, '#97faff')
      return
    }
    ctx.save()
    if (isPortSite(building)) {
      drawPortSite(ctx, building, cx, cy, iso.scale, iso.tiltFactor, tick)
      ctx.restore()
      return
    }
    const hpRatio = building.hp / building.maxHp
    const site = buildingSite(building.templateId)
    const model = facilities[site === 'airfield' ? 'hangar' : site]
    const battery = batterySpec(building.templateId)
    const size = battery?.scale ?? 1
    if (site === 'airfield') {
      this.renderAirfield(building, tick)
    } else {
      this.drawIsoBox(building.pos.x, building.pos.y, model.length * size, model.depth * size, 1, building.destroyed ? '#494842' : '#777e7c', '#394348')
      if (site === 'battery') {
        const [tx, ty] = target ? this.w2s(target.x, target.y) : [cx - 1, cy]
        drawBattery(ctx, cx, cy, iso.scale * size, iso.tiltFactor, Math.atan2(ty - cy, tx - cx), building.destroyed, battery?.kind)
      } else if (!drawFacility(ctx, site, cx, cy, iso.scale, building.destroyed)) {
        this.drawIsoBox(building.pos.x, building.pos.y, model.length * .9, model.depth * .8, model.roof, '#8a9494', '#535e61')
      }
    }
    ctx.restore()
    if (building.destroyed) {
      this.renderBuildingFire(building, tick)
      return
    }
    const barW = Math.max(18, building.radius * iso.scale * 1.4)
    const clearance = site === 'airfield'
      ? airfield.width * iso.tiltFactor
      : model.top * Math.SQRT2 * Math.cos(.6) + model.depth * .42
    const barY = cy - clearance * size * iso.scale - 8
    ctx.fillStyle = 'rgba(0,0,0,0.62)'
    ctx.fillRect(cx - barW / 2 - 1, barY - 1, barW + 2, 5)
    ctx.fillStyle = hpRatio > 0.5 ? '#22c55e' : hpRatio > 0.25 ? '#eab308' : '#ef4444'
    ctx.fillRect(cx - barW / 2, barY, barW * hpRatio, 3)
    if (battery) this.renderTargetLabel(battery.name, cx, barY, batteryColor[battery.kind])
  }

  private renderTargetLabel(name: string, cx: number, barY: number, color = '#ffda91') {
    const ctx = this.ctx
    ctx.save()
    ctx.font = 'bold 12px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    ctx.lineWidth = 3
    ctx.strokeStyle = '#12191e'
    ctx.strokeText(name, cx, barY - 4)
    ctx.fillStyle = color
    ctx.fillText(name, cx, barY - 4)
    ctx.restore()
  }

  private renderAirfield(building: BuildingEntity, tick: number): void {
    const { ctx, iso } = this
    const project = (x: number, y: number) => this.w2s(...airfieldPoint(building, x, y))
    const slab = (x: number, y: number, w: number, d: number, top: string, side: string) => {
      this.drawIsoBox(...airfieldPoint(building, x, y), ...airfieldAxes(building, w, d), 1, top, side)
    }
    const { runway, width, apron, depth, joint, row, marking, taxiway, taxiWidth, lane, threshold } = airfield
    const far = row + depth / 3
    const line = (x: number, y: number, dx: number, dy: number) => {
      ctx.beginPath()
      ctx.moveTo(...project(x, y))
      ctx.lineTo(...project(x + dx, y + dy))
      ctx.stroke()
    }
    slab(0, (lane + far) / 2, apron, far - lane, '#828985', '#535e5e')
    ctx.strokeStyle = 'rgba(39,46,43,.30)'
    ctx.lineWidth = .55
    for (let x = -apron / 2; x < apron / 2; x += joint) line(x, lane, 0, far - lane)
    for (let y = lane; y < far; y += joint) line(-apron / 2, y, apron, 0)
    for (const side of [-1, 1]) {
      slab(side * (taxiway - taxiWidth) / 2, lane / 2, taxiWidth, lane, '#676e69', '#535e5e')
    }
    slab(0, lane, taxiway, taxiWidth, '#686f6b', '#535e5e')
    ctx.strokeStyle = '#e6bf60'
    ctx.lineWidth = Math.max(.55, marking * iso.scale * .55)
    line(-(taxiway - taxiWidth) / 2, lane, taxiway - taxiWidth, 0)
    for (const side of [-1, 1]) line(side * (taxiway - taxiWidth) / 2, lane, 0, -lane)
    for (const site of airfieldSites) {
      if (site.kind === 'hangar') line(site.x, lane, 0, row - lane - facilities.hangar.depth / 2)
    }
    slab(0, 0, runway, width, building.destroyed ? '#343839' : '#464d4d', '#373d39')
    ctx.strokeStyle = '#e2e0c9'
    ctx.lineWidth = Math.max(.65, marking * iso.scale)
    for (let i = -10; i <= 10; i++) line(i * runway / 24 - joint, 0, joint * 2, 0)
    for (const side of [-1, 1]) {
      line(-runway * .49, side * width * .45, runway * .98, 0)
      ctx.lineWidth = Math.max(.8, marking * iso.scale * 2)
      for (const stripe of [-3, -2, -1, 1, 2, 3]) line(side * threshold - joint, stripe * width / 9, joint * 2, 0)
      ctx.lineWidth = Math.max(.65, marking * iso.scale)
    }
    const impacts = building.runwayHits ?? []
    drawRunwayDamage(ctx, project, runway, width, building.destroyed ? 1 : 1 - building.hp / building.maxHp, tick, impacts)
    if (building.destroyed) {
      for (const [index, scar] of destructionScars.entries()) {
        const [x, y] = project(scar.along * runway, scar.across * width)
        const size = Math.max(8, width * iso.scale)
        if (index % 2 === 0) drawBlast(ctx, x, y - size * .15, size, .26 + .09 * Math.sin(tick * .15 + index), index)
        this.damageSmoke.render(ctx, x, y, size * .48, index % 2 ? .45 : .85, tick, index)
      }
    } else {
      for (const hit of impacts) {
        const age = tick - hit.tick
        if (age < 0 || age > 150) continue
        this.damageSmoke.render(ctx, ...project(hit.along, hit.across), Math.max(4, width * iso.scale * .3),
          .8 * (1 - age / 150), tick, hit.tick)
      }
    }
    for (const { kind, x: dx, y: dy } of airfieldSites) {
      const model = facilities[kind]
      const [x, y] = project(dx, dy)
      if (!drawFacility(ctx, kind, x, y, iso.scale, building.destroyed)) {
        this.drawIsoBox(...airfieldPoint(building, dx, dy), ...airfieldAxes(building, model.length, model.depth), model.roof, '#929b8c', '#555f55')
      }
    }
    ctx.font = '10px sans-serif'; ctx.fillStyle = '#e6dba8'; ctx.textAlign = 'center'
    if (!building.destroyed) {
      ctx.strokeStyle = '#172126'
      ctx.lineWidth = 3
      ctx.strokeText('敵航空基地', ...project(width, -width))
      ctx.fillText('敵航空基地', ...project(width, -width))
    }
    ctx.textAlign = 'left'
  }

  private renderBuildingFire(building: BuildingEntity, tick: number): void {
    const { ctx, iso } = this
    const kind = buildingSite(building.templateId)
    const sites = kind === 'airfield' ? airfieldSites : [{ kind, x: 0, y: 0 }] as const
    const scale = iso.scale * (batterySpec(building.templateId)?.scale ?? 1)
    ctx.save()
    for (let i = 0; i < sites.length; i++) {
      const site = sites[i]!
      const model = facilities[site.kind]
      const [x, y0] = this.w2s(...airfieldPoint(building, site.x, site.y))
      const y = y0 - model.roof * .75 * scale
      const diameter = Math.max(9, model.width * .82 * scale)
      const phase = tick * .21 + i * 2
      drawBlast(ctx, x, y - diameter * .11, diameter * (1 + .09 * Math.sin(phase)), .24 + .089 * Math.cos(phase), i * 13)
    }
    ctx.restore()
    const [x, y] = this.w2s(building.pos.x, building.pos.y)
    ctx.save()
    ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'
    ctx.strokeStyle = '#17120e'; ctx.lineWidth = 3
    ctx.strokeText('破壊済', x, y + 17)
    ctx.fillStyle = '#ffc789'; ctx.fillText('破壊済', x, y + 17)
    ctx.restore()
  }

  private drawIsoBox(wx: number, wy: number, w: number, d: number, h: number, top: string, side: string): void {
    const { ctx, iso } = this
    const hw = w / 2
    const hd = d / 2
    const hPx = h * iso.scale
    const base = [
      this.w2s(wx - hw, wy - hd),
      this.w2s(wx + hw, wy - hd),
      this.w2s(wx + hw, wy + hd),
      this.w2s(wx - hw, wy + hd),
    ] as [number, number][]
    const roof = base.map(([x, y]) => [x, y - hPx]) as [number, number][]

    ctx.beginPath()
    ctx.moveTo(base[1]![0], base[1]![1])
    ctx.lineTo(base[2]![0], base[2]![1])
    ctx.lineTo(roof[2]![0], roof[2]![1])
    ctx.lineTo(roof[1]![0], roof[1]![1])
    ctx.closePath()
    ctx.fillStyle = side
    ctx.fill()

    ctx.beginPath()
    ctx.moveTo(base[2]![0], base[2]![1])
    ctx.lineTo(base[3]![0], base[3]![1])
    ctx.lineTo(roof[3]![0], roof[3]![1])
    ctx.lineTo(roof[2]![0], roof[2]![1])
    ctx.closePath()
    ctx.fillStyle = lerpHex(side, top, 0.35)
    ctx.fill()

    drawClosedPath(ctx, roof)
    ctx.fillStyle = top
    ctx.fill()
    ctx.strokeStyle = lerpHex(top, '#ffffff', 0.25)
    ctx.lineWidth = 0.8
    ctx.stroke()
  }

  // ── projectile ─────────────────────────────────────────────────────────────

  private renderProjectile(proj: ProjectileEntity, state: CombatState): void {
    const trace = traceFor(proj.weaponId)
    if ((trace === 'rail' || proj.weaponId === 'weapon.aa.pulse-laser.ii') && proj.launchPos) {
      drawEnergyTrace(this.ctx, this.project, proj.launchPos, proj.pos, trace !== 'rail', 1)
      return
    }
    const owner = state.entities.get(proj.ownerId)
    // Coastal beams charge at the muzzle until the final tick. Mark their locked aim before impact.
    if (trace === 'beam' && owner?.kind === 'building' && proj.targetPos) {
      const ctx = this.ctx
      ctx.save()
      ctx.setLineDash([7, 5])
      ctx.lineWidth = 2
      ctx.strokeStyle = batteryColor.laser
      ctx.globalAlpha = 1 - .55 * proj.lifetime / proj.initialLifetime
      ctx.beginPath()
      ctx.moveTo(...this.w2s(proj.pos.x, proj.pos.y))
      ctx.lineTo(...this.w2s(proj.targetPos.x, proj.targetPos.y))
      ctx.stroke()
      ctx.restore()
      return
    }
    const shape = owner?.kind === 'ship' ? SHIP_SHAPES[owner.templateId] : undefined
    renderProjectileEntity(this.ctx, this.iso, this.project, proj, shape, !!owner && 'team' in owner && owner.team === 'enemy')
  }

  private renderShipFires(ships: readonly ShipEntity[], tick: number): void {
    const { ctx } = this

    for (const ship of ships) {
      const hpRatio = ship.maxHp > 0 ? ship.hp / ship.maxHp : 1
      if (ship.damageControl?.smoke) {
        const [x, y] = this.w2s(ship.pos.x, ship.pos.y)
        const radius = Math.max(16, Math.min(100, this.iso.scale * 140))
        ctx.save()
        ctx.translate(x, y)
        ctx.scale(1, .55)
        for (let i = 0; i < 8; i++) {
          const angle = i * Math.PI / 4 + tick * .012
          const cx = Math.cos(angle) * radius, cy = Math.sin(angle) * radius
          const cloud = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius)
          cloud.addColorStop(0, 'rgba(226,239,240,.48)')
          cloud.addColorStop(1, 'rgba(192,211,218,0)')
          ctx.fillStyle = cloud
          ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2)
        }
        ctx.restore()
      }
      if (hpRatio > 0.64 && !ship.damageControl?.fire) continue

      const dim = scaledShipDims(ship.templateId, ship.armorBonus)
      const cosA = Math.cos(ship.angle)
      const sinA = Math.sin(ship.angle)
      const damage = Math.max(ship.damageControl?.fire ? .6 : 0, 1 - hpRatio)
      const sourceCount = hpRatio < 0.25 ? 4 : hpRatio < 0.45 ? 3 : 2

      for (let i = 0; i < sourceCount; i++) {
        const lon = dim.l * signedNoise(ship.pos.x, ship.pos.y, i + 1140) * 0.30
        const lat = dim.w * signedNoise(ship.pos.y, ship.pos.x, i + 1150) * 0.26
        const wx = ship.pos.x + cosA * lon + sinA * lat
        const wy = ship.pos.y + sinA * lon - cosA * lat
        const [sx, sy] = this.w2s(wx, wy)
        const phase = tick * 0.18 + i * 1.91 + ship.id.length
        const pulse = 0.76 + Math.sin(phase) * 0.24
        const baseR = Math.max(2.5, dim.w * this.iso.scale * (0.18 + damage * 0.22))
        const lift = dim.h * this.iso.scale * (0.62 + damage * 0.85)

        ctx.save()
        ctx.globalCompositeOperation = 'screen'
        ctx.translate(sx, sy - lift)
        ctx.scale(1.18, 0.86)
        const fire = ctx.createRadialGradient(0, 0, 0, 0, 0, baseR * (2.0 + pulse))
        fire.addColorStop(0, `rgba(255,244,182,${0.45 * damage})`)
        fire.addColorStop(0.34, `rgba(255,111,24,${0.42 * damage})`)
        fire.addColorStop(1, 'rgba(120,24,8,0)')
        ctx.beginPath()
        ctx.arc(0, 0, baseR * (2.0 + pulse), 0, Math.PI * 2)
        ctx.fillStyle = fire
        ctx.fill()
        ctx.restore()


      }
    }
  }

  private renderShipStatusOverlays(ships: readonly ShipEntity[]): void {
    const { ctx } = this
    for (const ship of ships) {
      const dim = scaledShipDims(ship.templateId, ship.armorBonus)
      const [cx, cy] = this.w2s(ship.pos.x, ship.pos.y)
      const hPx = dim.h * this.iso.scale * 0.9
      const barW = Math.max(12, dim.l * this.iso.scale * 0.65)
      const transport = ship.templateId === 'hull.enemy.transport'
      const barY = transport
        ? Math.min(this.threeRenderer.shipWaterlinePoint(ship.id, -.5)?.[1] ?? cy,
          this.threeRenderer.shipWaterlinePoint(ship.id, .5)?.[1] ?? cy) - dim.w * this.iso.scale * 2 - 9
        : cy - hPx - 12
      const hpRatio = Math.max(0, Math.min(1, ship.hp / ship.maxHp))
      const accent = ship.team === 'player' ? '94,234,212' : '250,204,21'
      const boss = ship.team === 'enemy' && ship.templateId === 'hull.enemy.boss.dreadnought'
      const compact = (this.viewport.compact || this.zoomLevel < 1) && ship.team !== 'player'

      ctx.save()
      if (!compact && (boss || ship.team === 'player')) {
        ctx.globalCompositeOperation = 'screen'
        ctx.strokeStyle = `rgba(${accent},0.30)`
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(cx + barW * 0.28, barY + 2)
        ctx.lineTo(cx + barW * 0.72, barY - 18)
        ctx.lineTo(cx + barW * 1.04, barY - 18)
        ctx.stroke()
      }

      ctx.globalCompositeOperation = 'source-over'
      ctx.fillStyle = 'rgba(0,12,18,0.48)'
      ctx.fillRect(cx - barW / 2 - 2, barY - 2, barW + 4, 8)
      ctx.fillStyle = hpRatio > 0.55 ? '#22c55e' : hpRatio > 0.25 ? '#f59e0b' : '#ef4444'
      ctx.fillRect(cx - barW / 2, barY, barW * hpRatio, 4)
      ctx.strokeStyle = `rgba(${accent},0.70)`
      ctx.lineWidth = 0.8
      ctx.strokeRect(cx - barW / 2 - 1, barY - 1, barW + 2, 6)

      if (ship.team === 'enemy' && !boss) {
        if (transport) this.renderTargetLabel('輸送船', cx, barY)
        ctx.restore()
        continue
      }
      ctx.font = 'bold 10px monospace'
      ctx.fillStyle = `rgba(${accent},0.72)`
      ctx.textAlign = 'left'
      if (boss) {
        const x = compact ? cx + barW / 2 + 3 : cx + barW * 1.07
        const y = compact ? barY + 5 : barY - 14
        ctx.font = 'bold 13px sans-serif'
        ctx.strokeStyle = '#150f16'
        ctx.lineWidth = 3
        ctx.lineJoin = 'round'
        ctx.strokeText('BOSS', x, y)
        ctx.fillStyle = '#ffaff1'
        ctx.fillText('BOSS', x, y)
      } else if (ship.id === 'ship.player') {
        const label = ship.templateId === TEST_SHIP.templateId ? TEST_SHIP.name : '自艦'
        ctx.font = 'bold 12px sans-serif'
        ctx.strokeStyle = '#061725'
        ctx.lineWidth = 2
        ctx.strokeText(label, cx + barW * 1.07, barY - 14)
        ctx.fillStyle = '#90ffec'
        ctx.fillText(label, cx + barW * 1.07, barY - 14)
      } else if (ship.id.startsWith('ship.escort.')) ctx.fillText('僚' + ship.id.slice(-1), cx + barW / 2 + 3, barY + 5)
      else ctx.fillText(ship.id === 'ship.transport' ? '輸送' : 'ALLY', cx + barW * 1.07, barY - 14)
      ctx.restore()
    }
  }

  // ── range ellipse (isometric circle = ellipse) ─────────────────────────────

  private renderRangeEllipse(player: ShipEntity, weapon: WeaponState): void {
    const { ctx } = this
    const weaponType = weapon.type
    const cfg = getWeaponConfig(weapon.id, weaponType)
    const R = cfg.maxRange
    const STEPS = 72

    ctx.beginPath()
    for (let i = 0; i <= STEPS; i++) {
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
    ctx.fill()
    ctx.strokeStyle = strokes[weaponType]
    ctx.lineWidth = 1.2
    ctx.setLineDash([5, 4])
    ctx.stroke()
    ctx.setLineDash([])
  }

  private renderTacticalAtmosphere(weather: WeatherMode): void {
    const { ctx, canvas } = this
    const cx = canvas.width / 2
    const cy = this.viewport.top + (canvas.height - this.viewport.top - this.viewport.bottom) / 2
    const radius = Math.max(canvas.width, canvas.height) * 0.72

    ctx.save()
    ctx.globalCompositeOperation = 'multiply'
    const storm = ctx.createLinearGradient(0, this.viewport.top, 0, canvas.height - this.viewport.bottom)
    if (weather === 'storm') {
      storm.addColorStop(0, 'rgba(30,36,42,0.44)')
      storm.addColorStop(0.42, 'rgba(20,28,35,0.28)')
      storm.addColorStop(1, 'rgba(2,8,14,0.36)')
    } else {
      storm.addColorStop(0, 'rgba(255,255,255,0.03)')
      storm.addColorStop(0.46, 'rgba(31,62,82,0.08)')
      storm.addColorStop(1, 'rgba(5,34,56,0.13)')
    }
    ctx.fillStyle = storm
    ctx.fillRect(0, this.viewport.top, canvas.width, canvas.height - this.viewport.top - this.viewport.bottom)
    ctx.restore()

    ctx.save()
    ctx.globalCompositeOperation = 'multiply'
    const vignette = ctx.createRadialGradient(cx, cy, radius * 0.18, cx, cy, radius)
    vignette.addColorStop(0, 'rgba(255,255,255,0)')
    vignette.addColorStop(0.62, weather === 'storm' ? 'rgba(48,55,61,0.16)' : 'rgba(29,70,90,0.07)')
    vignette.addColorStop(1, weather === 'storm' ? 'rgba(0,0,0,0.68)' : 'rgba(0,15,26,0.36)')
    ctx.fillStyle = vignette
    ctx.fillRect(0, this.viewport.top, canvas.width, canvas.height - this.viewport.top - this.viewport.bottom)
    ctx.restore()

    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    ctx.globalAlpha = weather === 'storm' ? 0.10 : 0.045
    ctx.drawImage(canvas, -1, this.viewport.top, canvas.width, canvas.height - this.viewport.top - this.viewport.bottom, 0, this.viewport.top, canvas.width, canvas.height - this.viewport.top - this.viewport.bottom)
    ctx.globalAlpha = weather === 'storm' ? 0.08 : 0.035
    ctx.drawImage(canvas, 1, this.viewport.top, canvas.width, canvas.height - this.viewport.top - this.viewport.bottom, 0, this.viewport.top, canvas.width, canvas.height - this.viewport.top - this.viewport.bottom)
    ctx.restore()

    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    ctx.fillStyle = weather === 'storm' ? 'rgba(190,225,235,0.035)' : 'rgba(255,255,255,0.020)'
    for (let y = this.viewport.top; y < canvas.height - this.viewport.bottom; y += 3) {
      ctx.fillRect(0, y, canvas.width, 1)
    }
    ctx.restore()

    ctx.save()
    ctx.globalCompositeOperation = 'overlay'
    const count = Math.round((canvas.width * (canvas.height - this.viewport.top - this.viewport.bottom)) / (weather === 'storm' ? 7000 : 11500))
    for (let i = 0; i < count; i++) {
      const x = (signedNoise(this.camX * 0.021, this.camY * 0.019, i + 2500) * 0.5 + 0.5) * canvas.width
      const y = this.viewport.top + (signedNoise(this.camY * 0.023, this.camX * 0.017, i + 2600) * 0.5 + 0.5) * (canvas.height - this.viewport.top - this.viewport.bottom)
      const alpha = (weather === 'storm' ? 0.04 : 0.025) + Math.abs(signedNoise(x, y, i + 2700)) * (weather === 'storm' ? 0.10 : 0.055)
      ctx.fillStyle = i % 2 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`
      ctx.fillRect(x, y, 1, 1)
    }
    ctx.restore()
  }
}

// linear interpolate between two hex colors
function lerpHex(a: string, b: string, t: number): string {
  const parse = (h: string) => [
    parseInt(h.slice(1, 3), 16),
    parseInt(h.slice(3, 5), 16),
    parseInt(h.slice(5, 7), 16),
  ]
  const [ar, ag, ab] = parse(a)
  const [br, bg, bb] = parse(b)
  const r = Math.round(ar! + (br! - ar!) * t)
  const g = Math.round(ag! + (bg! - ag!) * t)
  const bl2 = Math.round(ab! + (bb! - ab!) * t)
  return `rgb(${r},${g},${bl2})`
}

function drawClosedPath(ctx: CanvasRenderingContext2D, points: [number, number][]): void {
  ctx.beginPath()
  ctx.moveTo(points[0]![0], points[0]![1])
  for (const [x, y] of points.slice(1)) ctx.lineTo(x, y)
  ctx.closePath()
}

// Catmull-Rom spline through all points (closed loop) — smoother coastlines.
function signedNoise(x: number, y: number, salt: number): number {
  const n = Math.sin(x * 12.9898 + y * 78.233 + salt * 37.719) * 43758.5453
  return (n - Math.floor(n)) * 2 - 1
}

function distanceSq(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x
  const dy = a.y - b.y
  return dx * dx + dy * dy
}

function canSeeEntity(
  entity: Entity | undefined,
  state: CombatState,
  canSeePosition: (pos: Vec3 | undefined) => boolean,
): boolean {
  if (!entity) return false
  if (entity.kind === 'objective') return true
  if (entity.kind === 'ship') return entity.team === 'player' || state.detectedByPlayer.has(entity.id)
  if (entity.kind === 'building') return state.detectedByPlayer.has(entity.id) || canSeePosition(entity.pos)
  if (entity.kind === 'projectile') return canSeePosition(entity.pos)
  return false
}

function impactWorldRadius(type: WeaponType): number {
  return type === 'torpedo' ? 210 : type === 'missile' ? 185 : type === 'gun' ? 120 : type === 'secondary' ? 90 : 64
}

function weaponTypeFromId(weaponId: string | undefined): WeaponType {
  if (!weaponId) return 'gun'
  if (weaponId.includes('torpedo')) return 'torpedo'
  if (weaponId.includes('missile')) return 'missile'
  if (weaponId.includes('secondary')) return 'secondary'
  if (weaponId.includes('aa')) return 'aa'
  return 'gun'
}
