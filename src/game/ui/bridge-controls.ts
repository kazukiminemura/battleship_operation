import { damageStatus, repairMode, smokeStatus } from '../simulation/damage-control'
import { fleetOrderLabel } from '../simulation/escorts'
import type { CombatState, CommandType } from '../simulation/types'
import './bridge-controls.css'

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
  bar.append(menu, buttons)
  function control(key: string, action: CommandType, title: string) {
    const button = document.createElement('button')
    button.title = title
    button.setAttribute('aria-keyshortcuts', key)
    button.onclick = () => {
      send(action)
      menu.setAttribute('aria-expanded', 'false')
    }
    buttons.append(button)
    return button
  }
  const repair = control('C', 'repair', '応急班の優先作業を変更　自動 → 消火 → 排水 → 修理')
  const smoke = control('X', 'smoke', '付近の味方を6秒間、遠距離索敵から隠す')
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
      label(repair, 'C　応急 ' + repairMode(player))
      label(smoke, 'X　' + smokeStatus(player))
      const cooling = !!player.damageControl?.cooldown
      if (smoke.disabled !== cooling) smoke.disabled = cooling
      const escort = [1, 2, 3].some(i => {
        const ship = state.entities.get('ship.escort.' + i)
        return ship?.kind === 'ship' && !ship.destroyed
      })
      if (order.hidden === escort) order.hidden = !escort
      if (escort) label(order, 'G　僚艦 ' + fleetOrderLabel(state))
    },
  }
}
