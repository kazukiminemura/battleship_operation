import type { CombatState, ShipEntity } from '../simulation/types'
import { weaponFault } from '../simulation/damage-control'
import { weaponIndexForSlot } from '../simulation/player-commands'
import { KNOTS_PER_UNIT, SPEED_LEVEL_LABEL } from '../simulation/movement'
import { battleViewport } from '../rendering/battle-viewport'
import { waveStatus, waveStopLabel } from '../rendering/aim-reticle'
import { WAVE_CANNON_ID } from '../data/extended-weapons'
import type { ClickRegion } from './hud'
import { drawGalleryStatus } from './gallery-status'

export function drawTouchHud(ctx: CanvasRenderingContext2D, state: CombatState, ship: ShipEntity,
  slot: number, subtitle: string, weaponLabel: string, turn?: 'left' | 'right'): ClickRegion[] {
  const { width, height } = ctx.canvas
  const { top, bottom, stacked, radar } = battleViewport(width, height)
  const bar = height - bottom
  const weaponIndex = weaponIndexForSlot(ship, slot)
  const weapon = ship.weapons[weaponIndex]
  const fault = weaponFault(ship, weaponIndex)
  const wave = waveStatus(weapon, state.tick, fault)
  const regions: ClickRegion[] = []
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  function text(value: string, x: number, y: number, max: number, color = '#eaf8ff', size = 13) {
    ctx.font = 'bold ' + size + 'px sans-serif'
    ctx.fillStyle = color
    ctx.fillText(value, x, y, max)
  }
  function button(id: string, x: number, y: number, w: number, label: string, detail = '', on = false) {
    const h = 46
    regions.push({ id, x, y, w, h })
    const hot = id === 'command:rush'
    const accent = hot ? '#ffd37a' : '#68e9e1'
    ctx.fillStyle = on ? (hot ? '#47341d' : '#0d4045') : '#112b3c'
    ctx.strokeStyle = on ? accent : '#42667c'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.roundRect(x + .5, y + .5, w - 1, h - 1, 7)
    ctx.fill()
    ctx.stroke()
    text(label, x + w / 2, y + (detail ? 15 : 24), w - 7, on ? accent : '#eaf8ff', detail ? 13 : 15)
    const meter = id === 'command:weapon.next' ? wave : undefined
    if (detail) text(detail, x + w / 2, y + 33, w - 6, meter?.color ?? (on ? '#fff6cf' : '#b5cfdd'), 12)
    if (meter) ctx.fillRect(x + 6, y + 41, (w - 12) * meter.progress, 2)
  }
  ctx.fillStyle = '#051624'
  ctx.fillRect(0, 0, width, top)
  ctx.fillRect(0, bar, width, bottom)
  const hpW = Math.min(182, width * .31)
  const hp = Math.max(0, ship.hp / ship.maxHp)
  text('耐久 ' + Math.max(0, Math.ceil(ship.hp)) + ' / ' + Math.ceil(ship.maxHp), 9 + hpW / 2, 16, hpW)
  ctx.fillStyle = '#304753'
  ctx.fillRect(9, 30, hpW, 7)
  ctx.fillStyle = hp > .3 ? '#64e6bb' : '#ff9477'
  ctx.fillRect(9, 30, hpW * hp, 7)
  const guideSpace = state.stage === 1 && !stacked && height < 500 ? 92 : 0
  const middle = (hpW + 12 + width - 62 - guideSpace) / 2
  const span = width - hpW - 79 - guideSpace
  text(state.stage === 99 ? '演習' : '第' + state.stage + '海域', middle, 15, span, '#91dcff')
  if (ship.weapons.some(w => w.waveCharge)) text(waveStopLabel, middle, 35, span, '#ffd48c')
  else text(SPEED_LEVEL_LABEL[ship.speedLevel] + ' ' + Math.round(Math.abs(ship.speed * KNOTS_PER_UNIT)) + 'kt', middle, 35, span, '#eaf8ff')
  button('command:pause', width - 58, 3, 54, '一時停止')
  regions.push({ id: 'switch-map', x: width - radar - 6, y: top + 5, w: radar, h: radar })

  const rush = state.rush
  const active = rush && rush.until > state.tick
  const columns = stacked ? 5 : 10
  const step = (width - 6) / columns
  let index = 0
  function control(id: string, label: string, detail = '', on = false) {
    const row = Math.floor(index / columns)
    button(id, 5 + (index % columns) * step, bar + 5 + row * 50, step - 4, label, detail, on)
    index++
  }
  control('command:turn.left', turn === 'left' ? '◀ 旋回中' : '◀ 左舵', '', turn === 'left')
  control('command:turn.right', turn === 'right' ? '旋回中 ▶' : '右舵 ▶', '', turn === 'right')
  control('command:speed.down', '− 減速')
  control('command:speed.up', '＋ 増速')
  control('toggle-autopilot', '操艦', ship.autoPilot ? '自動' : '手動', ship.autoPilot)
  control('command:weapon.previous', step < 70 ? '‹ 前へ' : '‹ 前の兵装')
  const name = weapon?.id === WAVE_CANNON_ID ? '波動砲' : weaponLabel
  const detail = !weapon ? '未選択' : wave ? wave.label : !weapon.ammo ? '弾切れ'
    : fault || (weapon.cooldownTick > 0 ? '装填中' : '残 ' + weapon.ammo)
  control('command:weapon.next', weapon ? (slot + 1) + ' ' + name + ' ›' : '兵装選択 ›', detail, !!weapon)
  control('clear-weapon', '選択解除', weapon ? '手動中' : '—', !!weapon)
  const all = ship.weapons.length > 0 && ship.weapons.every(w => w.autoFire)
  control('toggle-all', '全砲自動', all ? 'ON' : 'OFF', all)
  control('command:rush', '一斉射撃', active ? '発動中' : rush?.armed ? '取消' : rush?.charge === 100 ? '発動' : (rush?.charge ?? 0) + '%', active || rush?.armed || rush?.charge === 100)
  const aaHeight = ship.gallery?.length ? (width < 560 ? 40 : 26) : 0
  // Mark the two steering zones above the thumb controls without blocking taps.
  const cueY = bar - aaHeight - (stacked ? 66 : 48)
  for (const side of ['left', 'right'] as const) {
    const left = side === 'left'
    const active = side === turn
    const x = left ? 0 : width - 28
    ctx.fillStyle = active ? '#085752ed' : '#03182999'
    ctx.beginPath()
    ctx.roundRect(x, cueY - 22, 28, 44, left ? [0, 9, 9, 0] : [9, 0, 0, 9])
    ctx.fill()
    ctx.strokeStyle = active ? '#72ffda' : '#ceeaffcc'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(x + (left ? 18 : 10), cueY - 8)
    ctx.lineTo(x + (left ? 10 : 18), cueY)
    ctx.lineTo(x + (left ? 18 : 10), cueY + 8)
    ctx.stroke()
  }
  if (ship.gallery?.length) {
    drawGalleryStatus(ctx, ship.gallery, state.tick, 0, bar - aaHeight, width, aaHeight)
    regions.push({ id: 'gallery-status', x: 0, y: bar - aaHeight, w: width, h: aaHeight })
  }
  if (subtitle) {
    const y = bar - aaHeight - 32
    const w = Math.min(width - 16, subtitle.length * 14 + 26)
    ctx.fillStyle = 'rgba(2,17,30,.85)'
    ctx.fillRect((width - w) / 2, y, w, 28)
    text(subtitle, width / 2, y + 14, w - 12)
    regions.push({ id: 'subtitle', x: (width - w) / 2, y, w, h: 28 })
  }
  ctx.restore()
  return regions
}
