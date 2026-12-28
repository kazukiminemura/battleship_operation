import { hasEscortControls } from './command-layout'
import { skillPanel } from './rush-hud'
import { damageStatus, repairMode, smokeStatus, SMOKE_COOLDOWN_TICKS } from '../simulation/damage-control'
import { TICKS_PER_SECOND } from '../simulation/ticker'
import { fleetOrderLabel, selectedEscort } from '../simulation/fleet-orders'
import type { CombatState, CommandType } from '../simulation/types'
import './bridge-controls.css'
import auto from './skills/auto.svg'
import fire from './skills/fire.svg'
import pump from './skills/pump.svg'
import repairTool from './skills/repair.svg'
import smokeCloud from './skills/smoke.svg'

const repairIcons = { 自動: auto, 消火: fire, 排水: pump, 修理: repairTool }

export function createBridgeControls(send: (action: CommandType) => void) {
  const bar = document.createElement('div')
  bar.className = 'bridge-controls'
  bar.hidden = true
  bar.setAttribute('role', 'group')
  bar.setAttribute('aria-label', '艦橋指令')
  const menu = document.createElement('button')
  menu.textContent = '指令'
  menu.setAttribute('aria-expanded', 'false')
  menu.onclick = () => menu.setAttribute('aria-expanded', String(menu.getAttribute('aria-expanded') !== 'true'))
  const buttons = document.createElement('div')
  const skills = document.createElement('div')
  skills.className = 'bridge-skills'
  skills.setAttribute('role', 'group')
  skills.setAttribute('aria-label', 'スキル')
  skills.style.cssText = `--x:${skillPanel.x}px;--y:${skillPanel.y}px;--w:${skillPanel.w}px;--h:${skillPanel.h}px`
  buttons.append(skills)
  bar.append(menu, buttons)
  function control(key: string, action: CommandType, title: string, group = buttons) {
    const button = document.createElement('button')
    button.title = title
    button.setAttribute('aria-keyshortcuts', key)
    button.onclick = () => {
      send(action)
      menu.setAttribute('aria-expanded', 'false')
    }
    group.append(button)
    return button
  }
  function skill(key: string, action: 'repair' | 'smoke', name: string, title: string) {
    const button = control(key, action, title, skills)
    const badge = document.createElement('kbd')
    badge.textContent = key
    const icon = document.createElement('img')
    icon.alt = ''
    icon.src = action === 'repair' ? auto : smokeCloud
    const status = document.createElement('span')
    button.append(badge, icon, name, status)
    return { button, icon, status }
  }
  const repair = skill('C', 'repair', '応急', '応急班の優先作業を変更　自動 → 消火 → 排水 → 修理')
  const smoke = skill('X', 'smoke', '煙幕', '付近の味方を6秒間、遠距離索敵から隠す')
  const reload = document.createElement('progress')
  reload.className = 'smoke-reload'
  reload.max = SMOKE_COOLDOWN_TICKS
  reload.setAttribute('aria-label', '煙幕の再装填')
  smoke.button.append(reload)
  const summary = document.createElement('small')
  summary.className = 'smoke-summary'
  summary.setAttribute('aria-hidden', 'true')
  const remaining = document.createElement('span')
  const mini = reload.cloneNode() as HTMLProgressElement
  summary.append(remaining, mini)
  bar.append(summary)
  const select = control('Shift+G', 'fleet.select', '指示対象を切り替える　全艦 → 生存中の僚艦')
  const order = control('G', 'fleet.next', '僚艦への指示を切り替える')
  document.body.append(bar)
  function label(element: HTMLElement, text: string) {
    if (element.textContent !== text) element.textContent = text
  }
  return {
    render(state?: CombatState) {
      const player = state?.entities.get('ship.player')
      if (!state || player?.kind !== 'ship' || player.destroyed) {
        if (!bar.hidden) {
          bar.hidden = true
          menu.setAttribute('aria-expanded', 'false')
        }
        return
      }
      if (bar.hidden) bar.hidden = false
      label(menu, damageStatus(player) ? '指令 !' : '指令')
      const mode = repairMode(player)
      if (repair.status.textContent !== mode) {
        repair.icon.src = repairIcons[mode]
        repair.status.textContent = mode
      }
      const ticks = player.damageControl?.cooldown ?? 0
      const cooling = ticks > 0
      const seconds = Math.ceil(ticks / TICKS_PER_SECOND)
      const loaded = SMOKE_COOLDOWN_TICKS - ticks
      if (reload.value !== loaded) reload.value = mini.value = loaded
      label(remaining, cooling ? '煙幕 ' + seconds + '秒' : '煙幕 OK')
      label(smoke.status, player.damageControl?.smoke ? '展開中・再装填' + seconds + '秒' : cooling ? smokeStatus(player) : '発動')
      if (smoke.button.disabled !== cooling) smoke.button.disabled = cooling
      const escort = hasEscortControls(state)
      if (select.hidden === escort) select.hidden = !escort
      const id = selectedEscort(state)
      if (escort) label(select, '⇧G　' + (id ? '僚艦' + id.slice(-1) : '全艦'))
      if (order.hidden === escort) order.hidden = !escort
      if (escort) label(order, 'G　僚艦 ' + fleetOrderLabel(state))
    },
  }
}
