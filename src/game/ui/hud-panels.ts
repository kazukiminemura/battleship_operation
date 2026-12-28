import { weaponFault } from '../simulation/damage-control'
import { weaponIndexForSlot } from '../simulation/player-commands'
import { isAnchoredMine, mineKind } from '../simulation/mines'
import { depthChargeRadius, isDepthCharge } from '../simulation/depth-charge'
import { isDebugBattery } from '../data/debug-batteries'
import { WAVE_CANNON_ID } from '../data/extended-weapons'
import { phaseFor } from '../data/campaign-phases'
import { MAX_WEAPON_SLOTS, type ShipEntity, type WeaponType, type SpeedLevel } from '../simulation/types'
import { fitText, roundRect } from '../rendering/canvas-utils'
import { waveChargeHint, waveStatus, waveStopLabel } from '../rendering/aim-reticle'
import { SPEED_LEVEL_LABEL, SPEED_LEVEL_ORDER, KNOTS_PER_UNIT } from '../simulation/movement'
import { firesImmediately } from '../simulation/firing-arcs'
import { getWeaponConfig } from '../simulation/weapon-strategies'
import {
  HULL_SECTION_LABELS,
  HULL_SECTION_ORDER,
  durabilityColor,
  estimateHullSections,
} from './hullstatus'
import { drawAccessKeyHint } from './accesskeys'
import { drawGalleryStatus } from './gallery-status'
import { commandLayout, hasEscortControls } from './command-layout'
import type { ClickRegion, HudFrame } from './hud-layout'

const WEAPON_LABELS: Record<WeaponType, string> = {
  gun: '主砲',
  secondary: '副砲',
  torpedo: '魚雷',
  aa: '対空',
  missile: '誘導',
}

export function weaponLabel(weapon?: ShipEntity['weapons'][number]) {
  if (!weapon) return '空'
  if (isDepthCharge(weapon.id)) return '爆雷'
  return mineKind(weapon.id) ? '機雷' : WEAPON_LABELS[weapon.type]
}

export function drawSubtitle({ ctx, canvas }: HudFrame, text: string): void {
  const pad = 16
  const barH = commandLayout(canvas.width).height
  ctx.font = 'bold 17px sans-serif'
  const textW = ctx.measureText(text).width
  const boxW = Math.min(textW + pad * 2, canvas.width - 16)
  const boxH = 34
  const bx = (canvas.width - boxW) / 2
  const by = canvas.height - barH - boxH - 8

  ctx.globalAlpha = 0.82
  ctx.fillStyle = '#020c1a'
  roundRect(ctx, bx, by, boxW, boxH, 6)
  ctx.fill()
  ctx.strokeStyle = '#2563a8'
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.globalAlpha = 1.0

  ctx.fillStyle = '#e2f0ff'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.fillText(text, canvas.width / 2, by + boxH / 2, boxW - pad * 2)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
}

export function drawTopBar(
  { ctx, canvas, state, player, weaponMode }: HudFrame,
  clickRegions: ClickRegion[],
  bgmEnabled: boolean,
  showAccessKeys: boolean,
  autoPilot: boolean,
): void {
  const barH = 130
  const coverH = barH + 8
  const pad = 12

  drawCommandPanel(ctx, 0, 0, canvas.width, coverH)

  // HP
  ctx.font = 'bold 12px monospace'
  ctx.fillStyle = '#adc6d7'
  ctx.fillText('艦体耐久 / HULL', pad, 16)
  const hpRatio = player.hp / player.maxHp
  ctx.fillStyle = '#1e293b'
  ctx.fillRect(pad, 20, 140, 10)
  ctx.fillStyle = hpRatio > 0.5 ? '#22c55e' : hpRatio > 0.25 ? '#eab308' : '#ef4444'
  ctx.fillRect(pad, 20, 140 * hpRatio, 10)
  ctx.fillStyle = '#adc6d7'
  ctx.font = '11px monospace'
  ctx.fillText(`${Math.ceil(player.hp)} / ${player.maxHp}`, pad, 42)

  ctx.font = 'bold 10px monospace'
  ctx.fillStyle = '#38bdf8'
  const operation = state.stage >= 90 ? '' : '　' + phaseFor(state.stage).name
  ctx.fillText(`STAGE ${state.stage}/${state.maxStage}${operation}`, pad, 55, 140)
  ctx.fillStyle = '#adc6d7'
  ctx.fillText(state.stageName, pad, 68, 140)

  if (state.stage >= 90) {
    ctx.font = 'bold 10px monospace'
    ctx.fillStyle = '#fbbf24'
    ctx.fillText('DEBUG MAP', pad + 84, 55)
  }

  // speed level + knots
  drawSpeedIndicator(ctx, player, pad, 84)
  drawHullSectionStatus(ctx, player, pad, 109)
  // weapon slots
  const slotGap = 5
  const allBtnW = 80
  const sideGap = 8
  const slotsStartX = pad + 155
  const slotY = 4
  const slotH = player.gallery?.length ? 96 : barH - 6
  const availableW = Math.max(0, canvas.width - slotsStartX - allBtnW - sideGap - pad)
  const slotW = Math.max(70, Math.min(164, (availableW - slotGap * (MAX_WEAPON_SLOTS - 1)) / MAX_WEAPON_SLOTS))

  for (let i = 0; i < MAX_WEAPON_SLOTS; i++) {
    const index = weaponIndexForSlot(player, i)
    const weapon = player.weapons[index]
    const x = slotsStartX + i * (slotW + slotGap)
    const isSelected = weaponMode === i
    const isAuto = weapon?.autoFire ?? false
    const mine = mineKind(weapon?.id)
    const fault = weaponFault(player, index)
    const wave = waveStatus(weapon, state.tick, fault)
    const ready = !wave && !fault && weapon && weapon.ammo > 0 && weapon.cooldownTick <= 0 && player.hp > 0

    // slot bg
    ctx.fillStyle = isSelected ? '#113e48' : '#102638'
    ctx.strokeStyle = isSelected ? '#64e6d6' : '#355369'
    ctx.lineWidth = 1.5
    roundRect(ctx, x, slotY, slotW, slotH, 5)
    ctx.fill(); ctx.stroke()

    if (isSelected) {
      ctx.fillStyle = '#64e6d6'
      ctx.fillRect(x + 5, slotY + slotH - 3, slotW - 10, 3)
    }

    // label
    ctx.font = 'bold 12px monospace'
    ctx.fillStyle = ready ? '#ffcb71' : weapon ? '#adc6d7' : '#7f99ae'
    ctx.fillText(`[${i + 1}] ${weaponLabel(weapon)}`, x + 6, slotY + 17)

    ctx.font = isDebugBattery(weapon?.id) ? 'bold 12px sans-serif' : '10px monospace'
    ctx.fillStyle = wave?.color ?? (ready ? '#ffcb71' : weapon ? '#cbd5e1' : '#7f99ae')
    ctx.fillText(fitText(ctx, weapon?.name ?? '未装備', slotW - 12), x + 6, slotY + 31)

    // ammo
    ctx.font = '11px monospace'
    ctx.fillStyle = !weapon ? '#7f99ae' : weapon.ammo === 0 ? '#ef4444' : '#e2e8f0'
    const config = weapon && getWeaponConfig(weapon.id, weapon.type)
    let ammo = weapon ? `残弾 ${weapon.ammo}` : '---'
    if (weapon?.type === 'gun' && config) ammo += '  ' + (config.maxRange / 1000).toFixed(1) + 'km'
    if (mine && weapon) {
      let active = 0
      for (const e of state.entities.values()) {
        if (e.kind === 'projectile' && !e.destroyed && e.ownerId === player.id &&
            e.weaponId === weapon.id && isAnchoredMine(e)) active++
      }
      ammo += `  敷設中 ${active}`
    }
    ctx.fillText(ammo, x + 6, slotY + 44, slotW - 12)

    // cooldown bar
    const cdMax = config?.cooldown ?? 1
    const cdRatio = weapon && weapon.cooldownTick > 0 ? weapon.cooldownTick / cdMax : 0
    ctx.fillStyle = '#1e293b'
    ctx.fillRect(x + 6, slotY + 49, slotW - 12, 4)
    ctx.fillStyle = wave?.color ?? (cdRatio > 0 ? '#f59e0b' : '#22c55e')
    ctx.fillRect(x + 6, slotY + 49, (slotW - 12) * (wave?.progress ?? 1 - cdRatio), 4)

    // AUTO/MAN toggle
    const btnX = x + 6
    const btnY = slotY + 57
    const btnW = slotW - 12
    const btnH = 16
    ctx.fillStyle = !weapon ? '#111827' : isAuto ? '#113e48' : '#172033'
    ctx.strokeStyle = !weapon ? '#334155' : isAuto ? '#64e6d6' : '#7f99ae'
    ctx.lineWidth = 1
    roundRect(ctx, btnX, btnY, btnW, btnH, 3)
    ctx.fill(); ctx.stroke()

    ctx.font = 'bold 10px monospace'
    ctx.fillStyle = !weapon ? '#7f99ae' : isAuto ? '#91f6e6' : '#64748b'
    ctx.textAlign = 'center'
    ctx.fillText(!weapon ? 'EMPTY' : isAuto ? '● AUTO' : '○ MAN', btnX + btnW / 2, btnY + 11)
    ctx.textAlign = 'left'

    ctx.fillStyle = wave?.color ?? (!weapon ? '#8fa4b8' : fault || weapon.ammo === 0 ? '#f87171' : cdRatio > 0 ? '#e9bd69' : '#b9d78d')
    const status = !weapon ? '—' : wave ? wave.label : weapon.ammo <= 0 ? '弾薬なし' : fault ? fault : cdRatio > 0 ? '装填中'
      : weapon.id === WAVE_CANNON_ID ? waveChargeHint
      : mine ? '敷設準備完了' : firesImmediately(player.id, weapon.type) ? '射撃準備完了' : '装填済み'
    ctx.fillText(status, x + 6, slotY + 91, slotW - 12)
    // A simple original equipment silhouette, rather than a borrowed icon.
    if (weapon && isDepthCharge(weapon.id) && !player.gallery?.length) {
      ctx.fillStyle = '#81dfd4'
      ctx.fillText(`衝撃半径 ${depthChargeRadius(weapon.id)}m`, x + 6, slotY + 112, slotW - 12)
    } else if (mine && !player.gallery?.length) {
      ctx.fillStyle = '#81dfd4'
      const hint = { contact: '触発 20秒', field: '3方向 20秒', timer: '着点から4秒', guided: '感応 半径75' }
      ctx.fillText(hint[mine], x + 6, slotY + 112, slotW - 12)
    } else if (weapon && !player.gallery?.length) {
      ctx.fillStyle = isSelected ? '#64e6d6' : '#adc6d7'
      ctx.fillRect(x + 10, slotY + 108, 20, 7)
      ctx.fillRect(x + 24, slotY + 105, Math.min(30, slotW - 34), 3)
    }

    if (weapon) {
      const region = { id: `toggle:${i}`, x: btnX, y: btnY, w: btnW, h: btnH }
      if (showAccessKeys) {
        const key = accessKeyForClickRegion(region.id)
        if (key) drawAccessKeyHint(ctx, key, btnX + 3, btnY - 2)
      }
      clickRegions.push(region)
      clickRegions.push({ id: `select:${i}`, x, y: slotY, w: slotW, h: slotH })
    }
  }

  const allBtnX = slotsStartX + MAX_WEAPON_SLOTS * slotW + (MAX_WEAPON_SLOTS - 1) * slotGap + sideGap
  if (player.gallery?.length) {
    drawGalleryStatus(ctx, player.gallery, state.tick, slotsStartX, 103, allBtnX - sideGap - slotsStartX, 25)
  }

  ctx.lineWidth = 1.5
  ctx.font = 'bold 11px monospace'
  ctx.textAlign = 'center'
  const drawToggle = (id: string, y: number, enabled: boolean, label: string) => {
    const region = { id, x: allBtnX, y, w: allBtnW, h: 24 }
    const warning = id === 'toggle-all' && !enabled
    ctx.fillStyle = enabled ? '#113e48' : warning ? '#3b1118' : '#172033'
    ctx.strokeStyle = enabled ? '#64e6d6' : warning ? '#ef4444' : '#7f99ae'
    roundRect(ctx, region.x, region.y, region.w, region.h, 4)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = enabled ? '#91f6e6' : warning ? '#f87171' : '#adc6d7'
    ctx.fillText(label, allBtnX + allBtnW / 2, y + 16)
    if (showAccessKeys) {
      const key = accessKeyForClickRegion(id)
      if (key) drawAccessKeyHint(ctx, key, allBtnX + 4, y + 2)
    }
    clickRegions.push(region)
  }
  const allBtnY = slotY + 20
  const allAuto = player.weapons.length > 0 && player.weapons.every(w => w.autoFire)
  const autoLabel = allAuto ? 'ALL AUTO' : player.weapons.some(w => w.autoFire) ? '混在 → 自動' : 'ALL MAN'
  drawToggle('toggle-all', allBtnY, allAuto, autoLabel)
  drawToggle('toggle-bgm', allBtnY + 32, bgmEnabled, bgmEnabled ? 'BGM ON' : 'BGM OFF')
  drawToggle('toggle-autopilot', allBtnY + 64, autoPilot, autoPilot ? '● AUTO NAV' : '○ MAN NAV')
  ctx.textAlign = 'left'

  ctx.fillStyle = '#355369'
  ctx.fillRect(0, barH, canvas.width, coverH - barH)
  ctx.strokeStyle = '#0f3d64'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(0, barH + 0.5)
  ctx.lineTo(canvas.width, barH + 0.5)
  ctx.stroke()
}

function drawHullSectionStatus(ctx: CanvasRenderingContext2D, player: ShipEntity, x: number, y: number): void {
  const sections = estimateHullSections(player)
  const cellW = 68
  const rowH = 11

  ctx.font = '9px monospace'
  for (let i = 0; i < HULL_SECTION_ORDER.length; i++) {
    const section = HULL_SECTION_ORDER[i]!
    const col = i % 2
    const row = Math.floor(i / 2)
    const sx = x + col * (cellW + 5)
    const sy = y + row * rowH
    const ratio = sections[section]

    ctx.fillStyle = '#adc6d7'
    ctx.fillText(HULL_SECTION_LABELS[section], sx, sy + 7)

    const barX = sx + 27
    const barY = sy + 2
    const barW = 36
    ctx.fillStyle = '#1e293b'
    ctx.fillRect(barX, barY, barW, 5)
    ctx.fillStyle = durabilityColor(ratio)
    ctx.fillRect(barX, barY, barW * ratio, 5)
    ctx.strokeStyle = 'rgba(148,163,184,0.25)'
    ctx.lineWidth = 0.5
    ctx.strokeRect(barX + 0.5, barY + 0.5, barW - 1, 4)
  }
}

function drawSpeedIndicator(ctx: CanvasRenderingContext2D, player: ShipEntity, x: number, y: number): void {
  const stopped = player.weapons.some(w => w.waveCharge)
  const level = stopped ? 'stop' : player.speedLevel
  const knots = Math.abs(player.speed * KNOTS_PER_UNIT)
  const targetKnots = Math.abs(player.targetSpeed * KNOTS_PER_UNIT)
  const label = stopped ? waveStopLabel : SPEED_LEVEL_LABEL[level]

  // level label color
  const levelColor: Record<SpeedLevel, string> = {
    full:    '#f87171',
    cruise:  '#fbbf24',
    slow:    '#86efac',
    stop:    '#adc6d7',
    reverse: '#a78bfa',
  }
  ctx.font = 'bold 12px monospace'
  ctx.fillStyle = stopped ? '#ffd48c' : levelColor[level]
  ctx.fillText(label, x, y)

  const barW = 140
  ctx.font = '11px monospace'
  ctx.fillStyle = '#adc6d7'
  ctx.fillText(stopped ? `${knots.toFixed(1)} kt` : `${knots.toFixed(1)} kt → ${targetKnots.toFixed(0)} kt`, x, y + 13, barW)

  const barH = 4
  const totalLevels = SPEED_LEVEL_ORDER.length
  const levelIdx = SPEED_LEVEL_ORDER.indexOf(level)
  ctx.fillStyle = '#1e293b'
  ctx.fillRect(x, y + 17, barW, barH)
  // fill from stop (index 1) toward current level
  const stopIdx = SPEED_LEVEL_ORDER.indexOf('stop')
  const segW = barW / (totalLevels - 1)
  if (levelIdx !== stopIdx) {
    const from = Math.min(levelIdx, stopIdx) * segW
    const to   = Math.max(levelIdx, stopIdx) * segW
    ctx.fillStyle = levelColor[level]
    ctx.fillRect(x + from, y + 17, to - from, barH)
  }
  // stop marker
  ctx.fillStyle = '#64748b'
  ctx.fillRect(x + stopIdx * segW - 1, y + 16, 2, barH + 2)
}

function drawCommandPanel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = '#06131f'
  ctx.fillRect(x, y, w, h)
  ctx.strokeStyle = '#355369'
  ctx.lineWidth = 1
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1)
}

export function drawBottomBar({ ctx, canvas, state, weaponMode }: HudFrame, clickRegions: ClickRegion[]): void {
  const layout = commandLayout(canvas.width, hasEscortControls(state))
  const barH = layout.height
  const y = canvas.height - barH

  drawCommandPanel(ctx, 0, y, canvas.width, barH)
  ctx.textBaseline = 'middle'
  for (const button of layout.buttons) {
    const region = { ...button, y: y + button.y }
    ctx.fillStyle = '#183449'
    roundRect(ctx, region.x, region.y, region.w, region.h, 4)
    ctx.fill()
    ctx.strokeStyle = '#334155'
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.font = 'bold 12px sans-serif'
    ctx.fillStyle = '#f8fafc'
    ctx.textAlign = 'center'
    const label = button.id !== 'command:weapon.next' ? button.label
      : weaponMode < 0 ? '未選択｜Space で選択' : '手動 ' + (weaponMode + 1) + '｜Space 次へ・0 解除'
    ctx.fillText(label, region.x + region.w / 2, region.y + region.h / 2, region.w - 6)
    clickRegions.push(region)
  }
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
}

export function accessKeyForClickRegion(id: string): string | null {
  if (id === 'toggle-all') return 'O'
  if (id === 'toggle-bgm') return 'B'
  if (id === 'toggle-autopilot') return 'N'
  if (id.startsWith('toggle:')) {
    const slot = Number(id.slice(7))
    return slot >= 0 && slot < MAX_WEAPON_SLOTS ? String(slot + 1) : null
  }
  return null
}
