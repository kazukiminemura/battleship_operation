import { fuelTank, isPortSite } from '../data/port'
import { drawEquipment } from './facility-chart'
import { hangarRoof, parkedVehicle, runwayLights } from './facility-layout'
import { drawPortSite } from './port-art'
import { isSeabedBase } from '../simulation/depth-charge'
import { drawSeabedBase } from './depth-charge-art'
import { destructionScars, drawRunwayDamage } from './runway-damage'
import { airfield, airfieldSites, airfieldAxes, airfieldPoint } from '../data/airfield'
import { batterySpec } from '../data/coastal-battery'
import { batteryColor, buildingSite, drawBattery, drawFacility, facilities } from './facility-art'
import { drawBlast } from './blast-art'
import type { BuildingEntity, Vec3 } from '../simulation/types'
import { type DamageSmokeRenderer, damageSmokeLevel } from './damage-smoke'
import { type BattleLayer, renderTargetLabel, surfaceScale } from './battle-layer'

export class BuildingRenderer {
  constructor(
    private readonly view: BattleLayer,
    private readonly damageSmoke: DamageSmokeRenderer,
  ) {}

  renderBuilding(building: BuildingEntity, tick: number, target?: Vec3): void {
    const { ctx, iso } = this.view
    if (this.view.chase) {
      if (building.destroyed || (isPortSite(building) && building.hp === building.maxHp)) return
      const [x, y] = this.view.chase.project(building.pos.x, building.pos.y, 112)
      const battery = batterySpec(building.templateId)
      if (isSeabedBase(building.templateId)) renderTargetLabel(ctx, '海底基地・爆雷有効', x, y, '#97faff')
      if (battery) renderTargetLabel(ctx, battery.name, x, y, batteryColor[battery.kind])
      const ratio = building.hp / Math.max(1, building.maxHp)
      ctx.save()
      ctx.fillStyle = '#0c151f'
      ctx.fillRect(x - 16, y - 2, 32, 5)
      ctx.fillStyle = ratio > .5 ? '#ffd673' : '#ef4444'
      ctx.fillRect(x - 15, y - 1, 30 * ratio, 3)
      ctx.restore()
      return
    }
    const [cx, cy] = this.view.project(building.pos.x, building.pos.y)
    if (isSeabedBase(building.templateId)) {
      const top = drawSeabedBase(ctx, building, cx, cy, iso.scale, iso.tiltFactor)
      if (!building.destroyed) renderTargetLabel(ctx, '海底基地・爆雷有効', cx, top, '#97faff')
      return
    }
    ctx.save()
    if (isPortSite(building)) {
      const tank = building.templateId === fuelTank
      if (building.destroyed && drawEquipment(ctx, tank ? 'buckled' : 'collapse', cx, cy, iso.scale)) {
        const phase = tick * .18 + building.pos.x * .21
        drawBlast(ctx, cx, cy - 9 * iso.scale, Math.max(6, (tank ? 146 : 78) * iso.scale),
          .28 + .08 * Math.cos(phase), building.pos.x)
      } else drawPortSite(ctx, building, cx, cy, iso.scale, iso.tiltFactor, tick)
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
        const [tx, ty] = target ? this.view.project(target.x, target.y) : [cx - 1, cy]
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
    if (battery) renderTargetLabel(ctx, battery.name, cx, barY, batteryColor[battery.kind])
  }

  renderSmoke(buildings: readonly BuildingEntity[], tick: number) {
    const { ctx } = this.view
    for (const building of buildings) {
      if (isSeabedBase(building.templateId) || this.view.detailedSites?.has(building.id)) continue
      const baseScale = surfaceScale(this.view, building.pos)
      const [x, y] = this.view.project(building.pos.x, building.pos.y)
      if (isPortSite(building)) {
        const tank = building.templateId === fuelTank
        this.damageSmoke.render(ctx, x, y, Math.max(4, baseScale * (tank ? 72 : 34)),
          damageSmokeLevel(building.hp, building.maxHp, building.destroyed), tick, building.pos.x)
        continue
      }
      const site = buildingSite(building.templateId)
      if (site === 'airfield' && (building.destroyed || building.runwayHits?.length)) continue
      const model = facilities[site === 'airfield' ? 'hangar' : site]
      const scale = baseScale * (batterySpec(building.templateId)?.scale ?? 1)
      this.damageSmoke.render(ctx, x, y - (building.destroyed ? 0 : model.roof * scale),
        Math.max(6, model.length * scale * .4), damageSmokeLevel(building.hp, building.maxHp, building.destroyed), tick, building.id.length)
    }
  }

  private renderAirfield(building: BuildingEntity, tick: number): void {
    const { ctx, iso } = this.view
    const project = (x: number, y: number) => this.view.project(...airfieldPoint(building, x, y))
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
    if (!building.destroyed && iso.scale > .05) {
      const r = Math.max(.6, iso.scale * 3)
      for (const lamp of runwayLights) {
        const [x, y] = project(lamp.x, lamp.y)
        ctx.fillStyle = '#' + lamp.color.toString(16)
        ctx.fillRect(x - r, y - r, r * 2, r * 2)
      }
      for (const site of airfieldSites) {
        if (site.kind !== 'hangar') continue
        const vehicle = parkedVehicle(site.x)
        drawEquipment(ctx, vehicle.kind, ...project(vehicle.x, vehicle.y), iso.scale)
      }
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
      if (building.destroyed && drawEquipment(ctx, 'collapse', x, y, iso.scale * model.length / 144)) continue
      if (kind === 'hangar' && !building.destroyed && drawEquipment(ctx, hangarRoof(dx), x, y, iso.scale * model.length / 144)) continue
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
    const { ctx, iso } = this.view
    const kind = buildingSite(building.templateId)
    const sites = kind === 'airfield' ? airfieldSites : [{ kind, x: 0, y: 0 }] as const
    const scale = iso.scale * (batterySpec(building.templateId)?.scale ?? 1)
    ctx.save()
    for (let i = 0; i < sites.length; i++) {
      const site = sites[i]!
      const model = facilities[site.kind]
      const [x, y0] = this.view.project(...airfieldPoint(building, site.x, site.y))
      const y = y0 - model.roof * .75 * scale
      const diameter = Math.max(9, model.width * .82 * scale)
      const phase = tick * .21 + i * 2
      drawBlast(ctx, x, y - diameter * .11, diameter * (1 + .09 * Math.sin(phase)), .24 + .089 * Math.cos(phase), i * 13)
    }
    ctx.restore()
    const [x, y] = this.view.project(building.pos.x, building.pos.y)
    ctx.save()
    ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'
    ctx.strokeStyle = '#17120e'; ctx.lineWidth = 3
    ctx.strokeText('破壊済', x, y + 17)
    ctx.fillStyle = '#ffc789'; ctx.fillText('破壊済', x, y + 17)
    ctx.restore()
  }

  private drawIsoBox(wx: number, wy: number, w: number, d: number, h: number, top: string, side: string): void {
    const { ctx, iso } = this.view
    const hw = w / 2
    const hd = d / 2
    const hPx = h * iso.scale
    const base = [
      this.view.project(wx - hw, wy - hd),
      this.view.project(wx + hw, wy - hd),
      this.view.project(wx + hw, wy + hd),
      this.view.project(wx - hw, wy + hd),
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
