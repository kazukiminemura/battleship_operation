import { rankPatchUrl } from './rank-patch'
import type { CampaignReward } from '../campaign/progress'
import './promotion.css'

// Created once on entering results, never by the canvas render loop.
export function showPromotion(rank: CampaignReward['rank']) {
  if (!rank?.promoted) return
  const panel = document.createElement('div')
  panel.className = 'promotion-banner'
  panel.setAttribute('role', 'status')
  panel.innerHTML = `
    <img src="${rankPatchUrl(rank.index)}" alt="" />
    <div><small>司令官昇進</small>
      <div class="promotion-ranks"><span>${rank.previous} → </span><strong>${rank.name}</strong></div>
      <div>階級による指揮値 +${rank.commandBonus}　僚艦上限 ${rank.escortLimit}隻</div>
      <div>昇進祝い金 +${rank.grant.toLocaleString('ja-JP')}　勝利手当 +${rank.rate}%</div>
    </div>`
  document.body.append(panel)
  const timer = window.setTimeout(dismiss, 3800)
  function dismiss() {
    window.clearTimeout(timer)
    panel.remove()
  }
  return dismiss
}
