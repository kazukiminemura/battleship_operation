import { loadSpriteSheet } from './canvas-utils'
import muzzleUrl from '../../assets/muzzle/muzzle.png'
import { chaseArt, moonlitSheet } from './chase-art'
import { isDepthCharge } from '../simulation/depth-charge'
import { mineKind } from '../simulation/mines'
import { specialShot, visualTrace } from './attack-style'
import { type BattleLayer, surfaceScale } from './battle-layer'
import type { CombatEvent } from '../simulation/types'
import { caliberMm, isMachineGun } from './munition-art'
import { drawFlightBody } from './flight-art'
import { drawChaseGunfire, maxSmokeTicks } from './chase-gunfire'
import { drawRocketLaunch } from './chase-ordnance'
import { drawTubeSpray } from './chase-wake'

const { image: sheet, ready: muzzleReady } = loadSpriteSheet(muzzleUrl)
export { muzzleReady }
export const muzzleTicks = 12

export function launchKind(id = '') {
  if (visualTrace(id)) return 'energy'
  const special = specialShot(id)
  if (id === 'weapon.aircraft.bomb' || special === 'balloon') return 'release'
  if (mineKind(id)) return 'mine'
  if (id === 'weapon.torpedo.asw.depth' || id.includes('missile') || id.includes('.sam.') || special === 'chaff') return 'rocket'
  if (isDepthCharge(id) || special === 'arrow') return 'eject'
  if (id.includes('torpedo') || special === 'decoy') return 'tube'
  if (special === 'water' || special === 'foam') return 'spray'
  if (special === 'signal') return 'signal'
  if (special === 'flame') return 'flame'
  if (isMachineGun(id)) return 'machineGun'
  return id.includes('.aa.') ? 'rapid' : 'gun'
}

export function flashTicks(kind: ReturnType<typeof launchKind>) {
  return kind === 'machineGun' ? 3 : kind === 'rapid' ? 5 : muzzleTicks
}

type Pen = CanvasRenderingContext2D

// The bore is a quarter of the way across each Cycles frame.
function plume(ctx: Pen, age: number, width: number, aspect: number, cold: boolean) {
  const index = age + (cold ? muzzleTicks : 0)
  const h = width * aspect
  if (sheet?.complete && sheet.naturalWidth) {
    ctx.drawImage(sheet, index % 4 * 224, Math.floor(index / 4) * 128, 224, 128, -width / 4, -h / 2, width, h)
  } else {
    ctx.fillStyle = cold ? '#ceefff' : '#ffd65e'
    ctx.beginPath()
    ctx.ellipse(width * .18, 0, width * .19, h * .06, 0, 0, Math.PI * 2)
    ctx.fill()
  }
}

function ignition(ctx: Pen, width: number, t: number, seed: number, gun: boolean) {
  if (t > .54) return
  if (gun) ctx.translate(width * .1, 0)
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha *= 1 - t / .54
  const radius = width * (.14 + .2 * t)
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, radius)
  halo.addColorStop(0, '#fffff1')
  halo.addColorStop(.22, '#ffcf6d')
  halo.addColorStop(.58, '#ff68064f')
  halo.addColorStop(1, '#ff3d0000')
  ctx.fillStyle = halo
  ctx.fillRect(-radius, -radius, 2 * radius, 2 * radius)
  if (gun || width < 20) return
  ctx.lineWidth = Math.max(.7, width * .008)
  ctx.strokeStyle = '#ffcf74'
  ctx.beginPath()
  for (let i = 0; i < 9; i++) {
    const spread = Math.sin(seed + i * 2.4) * .39
    const x = width * (.22 + .82 * t) * (.96 + .34 * Math.cos(i * 7 + seed))
    ctx.moveTo(.72 * x, .72 * x * spread)
    ctx.lineTo(x, x * spread)
  }
  ctx.stroke()
}

export function renderMuzzleBursts(view: BattleLayer, events: CombatEvent[], tick: number) {
  const { ctx, project, iso } = view
  const smoke = view.chase && chaseArt().smoke
  const sheets = sheet?.complete && sheet.naturalWidth && smoke?.complete && smoke.naturalWidth
    ? { flash: sheet, smoke: view.night ? moonlitSheet(smoke) : smoke } : null
  for (const ev of events) {
    if (ev.type !== 'weapon.fired' || !ev.position) continue
    const age = tick - ev.tick
    if (age < 0 || age >= (view.chase ? maxSmokeTicks : muzzleTicks)) continue
    const id = ev.weaponId ?? ''
    const kind = launchKind(id)
    if (kind === 'energy') continue // renderEnergyImpacts handles the emitter and its trace together.
    if (view.chase && id === 'weapon.aircraft.bomb') continue // The falling bomb is the release.
    const rapid = kind === 'rapid' || kind === 'machineGun'
    const duration = flashTicks(kind)
    if (age >= duration && !(sheets && kind === 'gun')) continue
    const t = age / duration
    const sea = kind === 'tube' || kind === 'mine'
    let size = rapid ? 64 : 110
    const mm = kind === 'gun' ? caliberMm(id) || (id.includes('secondary') ? 100 : 203) : 0
    if (mm) size = 80 + Math.min(mm, 520) * .18
    const scale = surfaceScale(view, ev.position)
    const width = Math.max(rapid ? 8 : 14, Math.min(200, size * scale))
    const target = ev.targetPosition && project(ev.targetPosition.x, ev.targetPosition.y)
    const positions = ev.muzzlePositions?.length ? ev.muzzlePositions : [ev.position]
    for (const [index, launch] of positions.entries()) {
      const bore = ev.bores?.[index]
      const pos = bore?.origin ?? launch
      if (view.chase && kind === 'tube' && !specialShot(id) && !id.includes('yukimura.')) {
        drawTubeSpray(ctx, view.chase, pos, ev.targetPosition, age, !!view.night)
        continue
      }
      if (view.chase && kind === 'rocket' && !isDepthCharge(id) && !specialShot(id)) {
        drawRocketLaunch(ctx, view.chase, pos, ev.targetPosition, age, !!view.night)
        continue
      }
      if (view.chase && sheets && kind === 'gun') {
        drawChaseGunfire(ctx, view.chase, sheets, pos, bore?.direction, ev.targetPosition, mm, age, ev.tick + index, view.volumetric?.has(ev))
        continue
      }
      const [x, y] = view.chase ? view.chase.project(pos.x, pos.y, sea ? 0 : pos.z) : project(pos.x, pos.y)
      const height = sea || view.chase ? 0 : pos.z * iso.scale
      let angle = target ? Math.atan2(target[1] - y, target[0] - x) : 0
      if (bore) {
        const { direction: d } = bore
        const [fx, fy] = view.chase ? view.chase.project(pos.x + d.x, pos.y + d.y, pos.z + d.z)
          : project(pos.x + d.x, pos.y + d.y)
        angle = Math.atan2(fy - y - (view.chase ? 0 : d.z * iso.scale), fx - x)
      }
      ctx.save()
      ctx.translate(x, y - height)
      ctx.rotate(angle)
      ctx.globalAlpha = Math.min(1, (1 - t) * 1.55)
      if (kind === 'machineGun') {
        const reach = Math.max(4, width * .22) * (1 - age * .28)
        ctx.globalCompositeOperation = 'lighter'
        ctx.fillStyle = '#ffb53c90'
        ctx.beginPath()
        ctx.ellipse(reach * .35, 0, reach * .65, reach * .2, 0, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#fffde0'
        ctx.fillRect(0, -.8, reach, 1.6)
      } else if (kind === 'release') {
        // A gravity release has no propellant flash.
        ctx.translate(t * width * .23, t * width * .17)
        ctx.rotate(t * .46)
        drawFlightBody(ctx, id.endsWith('.bomb') ? 'bomb' : 'balloon', width * .25)
      } else if (sea) {
        const mine = kind === 'mine'
        ctx.strokeStyle = '#c6f7ff'
        ctx.lineWidth = Math.max(.8, width * .012)
        ctx.beginPath()
        ctx.ellipse(0, 0, width * (.09 + t * .36), width * (.035 + t * .16), 0, 0, 2 * Math.PI)
        ctx.stroke()
        for (const side of [-1, 1]) {
          ctx.save()
          ctx.rotate(side * (mine ? .95 : .36))
          ctx.globalAlpha *= .74
          plume(ctx, age, width * (mine ? .54 : .78), .32, true)
          ctx.restore()
        }
        drawFlightBody(ctx, mine ? 'mine' : 'torpedo', Math.min(40, width * (mine ? .13 : .27)))
      } else if (kind === 'signal') {
        ctx.strokeStyle = '#89f6ff'
        ctx.lineWidth = 1.6
        for (let i = 0; i < 3; i++) {
          ctx.beginPath()
          ctx.arc(0, 0, width * (.045 + .08 * i + .3 * t), -.58, .58)
          ctx.stroke()
        }
      } else {
        const rocket = kind === 'rocket'
        const steam = kind === 'spray' || kind === 'eject'
        if (rocket) ctx.rotate(Math.PI)
        const frame = rapid ? age * 2 : kind === 'flame' ? Math.floor(age * .38) : age
        plume(ctx, frame, width, kind === 'spray' ? .26 : rocket ? .44 : .57, steam)
        if (!steam) {
          const gun = kind === 'gun'
          ignition(ctx, width, gun ? t * 1.45 : t, ev.tick + pos.x, gun)
        }
      }
      ctx.restore()
    }
  }
}
