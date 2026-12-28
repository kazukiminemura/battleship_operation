import { EnergyImpacts } from '../game/rendering/energy-impacts'
import { loadSpriteSheet } from '../game/rendering/canvas-utils'
import type { Attack } from '../game/data/attack-catalog'
import targetUrl from '../assets/impact/target.png'
import { specialVisual } from '../game/rendering/special-visuals'
import { impactFamily, specialShot, visualTrace } from '../game/rendering/attack-style'
import { flashTicks, launchKind } from '../game/rendering/muzzle-art'
import { traceFor, WAVE_BEAM_TICKS, WAVE_CANNON_ID } from '../game/data/extended-weapons'
import { createInitialState } from '../game/data/masterdata'
import { galleryGuns } from '../game/data/yamato-aa'
import { depthChargeRadius } from '../game/simulation/depth-charge'
import { mineKind } from '../game/simulation/mines'
import { blastRadius } from '../game/simulation/projectile-blast'
import { getWeaponConfig } from '../game/simulation/weapon-strategies'
import type { CombatEvent, ProjectileEntity } from '../game/simulation/types'
import type { BattleLayer } from '../game/rendering/battle-layer'
import { impactDuration, renderShipExplosions } from '../game/rendering/effects-renderer'
import { createIslandSurface } from '../game/rendering/island-surface'
import { renderEnergyImpacts, pulseTravelTicks } from '../game/rendering/energy-traces'
import { drawWaveCharge, renderWaveCannons } from '../game/rendering/wave-cannon-art'
import { projectileVisualPoint } from '../game/rendering/projectile-renderer'
import { renderMuzzleBursts, renderProjectile, renderWaterSplashes } from '../game/rendering/weapon-effects'

export const phases = ['発射', '飛翔・敷設', '艦への命中', '着水', '地上爆発'] as const
type Phase = typeof phases[number]
const state = createInitialState()
const start = { x: 0, y: 0, z: 0 }
const end = { x: 600, y: 0, z: 0 }
const island = { id: 'preview.land', x: end.x, y: end.y, rx: 360, ry: 295 }
let terrain: HTMLCanvasElement | undefined
function groundTexture() {
  if (!terrain) {
    const { pixels, size } = createIslandSurface(island, 192)
    terrain = document.createElement('canvas')
    terrain.width = terrain.height = size
    terrain.getContext('2d')!.putImageData(new ImageData(pixels, size, size), 0, 0)
  }
  return terrain
}
const flight = 32
const { image: target, ready: targetReady } = loadSpriteSheet(targetUrl)
export { targetReady }

const specialNames = {
  water: '放水', foam: '消火剤', flame: '火炎', arrow: '矢弾', signal: '電波',
  balloon: '風船爆弾', chaff: 'チャフ', decoy: '囮魚雷',
}

const impacts = new EnergyImpacts('gallery')

export function effectName({ id, type }: Attack) {
  const profile = specialVisual(id)
  if (profile) return profile.label
  const special = specialShot(id)
  if (special) return specialNames[special]
  const family = impactFamily(id)
  if (family === 'laser') return '白金色レーザー'
  if (family === 'rail') return '黄緑色の放電'
  if (visualTrace(id) === 'beam') return '赤色光線'
  if (visualTrace(id) === 'rail') return '青色光弾'
  if (mineKind(id)) return '機雷敷設'
  if (depthChargeRadius(id)) return '投射・水中爆発'
  if (type === 'torpedo') return '気泡航跡'
  if (type === 'missile' || id.includes('.sam.')) return '噴射炎・煙跡'
  if (id === 'weapon.aircraft.bomb') return '爆弾投下'
  return type === 'aa' ? '対空曳光弾' : '砲弾・曳光'
}

// Each column has its own camera and time scale. No commands enter a live battle.
export function paintAttack(ctx: CanvasRenderingContext2D, attack: Attack, phase: Phase, progress?: number) {
  const { id, type } = attack
  const { width, height } = ctx.canvas
  ctx.clearRect(0, 0, width, height)
  const trace = traceFor(id)
  const wave = id === WAVE_CANNON_ID
  const beam = !wave && trace === 'beam'
  const charge = depthChargeRadius(id)
  const mine = mineKind(id)
  const airOnly = id === galleryGuns.twin.id || id === galleryGuns.triple.id
  const water = phase === '着水'
  const land = phase === '地上爆発'
  const launch = phase === '発射'
  const travel = phase === '飛翔・敷設'
  const config = getWeaponConfig(id, type)
  const damage = (config.damageMin + config.damageMax) / 2
  const radius = charge || (trace || type === 'aa' || (water && type === 'torpedo' && mine !== 'timer')
    ? undefined : blastRadius(damage))
  const splashSize = radius ? radius * 1.5 : type === 'torpedo' ? 190 : wave || type === 'missile' ? 150 : type === 'gun' ? 85 : 65
  const kind = launchKind(id)
  const hitScale = type === 'aa' && !visualTrace(id) ? 1 : Math.min(.64, 34 / (radius ?? 90))
  const groundScale = radius ? Math.min(.9, 26 / radius) : type === 'aa' ? .72 : .31
  const scale = launch ? 1.25 : travel ? 1 : water ? 28 / splashSize : land ? groundScale : hitScale
  const view: BattleLayer = {
    ctx, iso: { scale, tiltFactor: .56 },
    project: (x, y) => [width / 2 + (x - end.x) * scale, height * (water ? .73 : land ? .65 : .58) + y * scale * .56],
  }
  const tick = (duration: number, still: number) => progress === undefined ? still : Math.floor(progress * duration)
  if (launch) {
    if (wave) {
      view.project = () => [width / 2, height / 2]
      view.iso.scale = .14
      drawWaveCharge(view, start, progress ?? .78, false)
      return
    }
    const originX = kind === 'rocket' ? .69 : kind === 'release' || kind === 'mine' || kind === 'energy' ? .5 : .33
    view.project = (wx, wy) => [width * originX + wx * scale, height / 2 + wy * scale * .56]
    const fired: CombatEvent = { type: 'weapon.fired', weaponId: id, position: start, targetPosition: end, tick: 0 }
    renderMuzzleBursts(view, [fired], tick(flashTicks(kind), 1))
    renderEnergyImpacts(ctx, view.project, [fired], tick(3, 0))
    return
  }
  if (travel) {
    const p = progress ?? .55
    const x = width * (.18 + .64 * p)
    if (wave || beam) {
      const event: CombatEvent = { type: 'weapon.hit', weaponId: id, position: end, launchPosition: start, tick: 0 }
      if (wave) {
        // Keep the impact outside this frame. The next columns show it up close.
        view.project = wx => [width * (.16 + 1.18 * wx / end.x), height / 2]
        renderWaveCannons(view, [], 0, false, [{ start, end, age: tick(WAVE_BEAM_TICKS, 4) }])
      } else renderEnergyImpacts(ctx, wx => [wx / end.x * (width - 36) + 18, height / 2], [event], tick(4, 1))
      return
    }
    const anchored = !!mine && p >= .45
    const age = Math.floor(flight * p)
    const shot: ProjectileEntity = {
      kind: 'projectile', id: 'preview', ownerId: 'ship.player', weaponId: id, weaponType: type,
      launchPos: id === 'weapon.aircraft.bomb' ? { ...start, z: 150 } : start, targetPos: end,
      pos: { x: anchored ? end.x : end.x * age / flight, y: 0, z: 0 },
      vel: { x: anchored ? 0 : end.x / flight, y: 0, z: 0 },
      lifetime: flight - age, initialLifetime: flight, maxHeight: config.maxHeight, damage, destroyed: false,
    }
    // Follow the projectile's projected height, including parabolic shells and sinking charges.
    const direct = trace === 'rail' || id === 'weapon.aa.pulse-laser.ii'
    const heightPx = direct ? 0 : projectileVisualPoint(view.iso, view.project, shot, age / flight).heightPx
    const zoom = mine ? 1.6 : charge ? 1.4 : visualTrace(id) ? 1.6
      : id === 'weapon.aircraft.bomb' ? 6 : type === 'missile' || id.includes('.sam.') ? 3.4
      : type === 'torpedo' ? 2.4 : 3
    if (anchored) view.iso.scale = .24
    ctx.save()
    ctx.translate(anchored ? width / 2 : x, height / 2)
    ctx.scale(zoom, zoom)
    view.project = (wx, wy) => [wx - shot.pos.x, heightPx + wy * view.iso.tiltFactor]
    renderProjectile(view, shot, state)
    ctx.restore()
    return
  }
  const seaOnly = land && type === 'torpedo'
  if (airOnly || seaOnly || (water && beam)) {
    ctx.fillStyle = '#99b7c4'
    ctx.font = '15px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(airOnly ? '対空専用' : seaOnly ? '水上・水中専用' : '水柱なし', width / 2, height / 2 + 5)
    return
  }
  if (land) ctx.drawImage(groundTexture(), 5, 27, width - 10, height * .73)
  else if (!water && target?.naturalWidth) ctx.drawImage(target, width / 2 - 88, height * .58 - 40, 176, 80)
  const event: CombatEvent = {
    type: water || land ? 'weapon.missed' : 'weapon.hit', weaponId: id, tick: 0, position: end,
    targetId: water || land ? undefined : 'ship.player', launchPosition: start, blastRadius: radius,
  }
  const age = tick(water ? 40 : land ? impactDuration(id, radius) : 30, water ? 12 : land ? 7 : 5)
  if (water) renderWaterSplashes(view, [event], age, [])
  renderShipExplosions(ctx, view.iso, view.project, [event], age + (beam ? pulseTravelTicks : 0), state.entities, land ? [island] : [])
  if (wave) {
    const exit = { ...end, x: end.x + width / scale }
    renderWaveCannons(view, [], age, false, [{ start, end: exit, age }])
  }
  impacts.prepare(view, [event], age + (beam ? pulseTravelTicks : 0), false)
  impacts.draw(ctx)
}
