import { useResearchScroll } from './research-navigation'
import { useLayoutEffect } from 'react'
import { MAX_MAIN_GUN_BARRELS } from '../game/simulation/types'
import { barrelLabel } from './WeaponRefit'
import { hasLevel } from '../game/campaign/equipment'
import type { CampaignProgress } from '../game/campaign/progress'
import { bores, gunSizes } from '../game/data/gun-sizes'
import { HLG_PART_BY_ID } from './hlg-system'
import { ComparisonStats } from './ComparisonStats'
import { WeaponPreview } from './WeaponPreview'
import { ResearchIcon } from './ResearchIcon'
import type { equipmentTrees } from './equipment-catalog'

interface Props {
  barrels: number | undefined
  onBarrels: (value: number | undefined) => void
  nodes: typeof equipmentTrees[number]['nodes']
  selected: string
  progress: CampaignProgress
  onSelect: (id: string) => void
  onBuy: (id: string) => void
  otherShips: (id: string) => boolean
  destination: (id: string) => string | undefined
}

const standardGuns = gunSizes().map(gun => ({
  ...gun, part: HLG_PART_BY_ID['part.weapon.weapon.gun.' + gun.key]!,
}))
const gunIcons = ['light', 'medium', 'heavy', 'long', 'super'] as const
const families = [0, 1, 2, 4]

const boreParts = bores.map(sizes => standardGuns.find(g => g.mm === sizes.at(-1) && g.length === 30)!.part)
const lengthParts = standardGuns.filter(g => g.mm === 127 && g.step > 0).map(g => g.part)

export function GunResearch({ nodes, selected, progress, onSelect, onBuy, otherShips, destination, barrels, onBarrels }: Props) {
  const view = useResearchScroll('guns')
  const boresView = useResearchScroll('bores')
  const lengths = useResearchScroll('lengths')
  const owned = (id: string) => hasLevel(progress.equipment, id)
  const levels = nodes.flatMap(node => node.rewards.flatMap(r => r.levels))
  useLayoutEffect(() => {
    const frame = view.current
    const button = frame?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!frame || !button) return
    const box = button.closest('.sd-direct-project')!.getBoundingClientRect()
    const bounds = frame.getBoundingClientRect()
    const scale = bounds.width / (frame.offsetWidth || 1) || 1
    if (box.left < bounds.left || box.right > bounds.right) frame.scrollLeft += (box.left - bounds.left) / scale - 8
    const list = button.closest<HTMLElement>('.sd-gun-bores') ?? button.closest<HTMLElement>('.sd-lab-stage')!
    const area = list.getBoundingClientRect()
    if (box.top < area.top + 40 * scale || box.bottom > area.bottom) list.scrollTop += (box.top - area.top) / scale - 46
  }, [selected])

  function column(index: number, family: number) {
    const node = nodes[index]!
    const barrel = index === 3
    const steps = node.rewards.map(r => r.levels[0]!)
    const done = steps.filter(l => owned(l.id)).length
    const locked = !done && !!steps[0]!.requires && !owned(steps[0]!.requires)
    return <section ref={barrel ? lengths : undefined} key={node.id} className="sd-lab-stage" data-project={node.id} data-locked={locked}
      data-current={node.rewards.some(r => r.id === selected)} aria-label={node.name}>
      <h3><ResearchIcon name={gunIcons[index]!} />{node.name}<small>{done}/{steps.length}</small></h3>
      <div className="sd-gun-steps">
        {steps.map((level, i) => {
          const id = node.rewards[i]!.id
          const parent = levels.find(l => l.id === level.requires)
          const state = owned(level.id) ? 'done' : parent && !owned(parent.id) ? 'locked' :
            level.cost > progress.credits ? 'short' : 'ready'
          const part = (barrel ? lengthParts[i] : boreParts[family * 3 + i])!
          const peers = barrel ? lengthParts : boreParts.filter((_, n) => n % 3 === i)
          const link = destination(level.id)
          const fork = !barrel && nodes.find(n => n !== node && n.id !== 'artillery-4' && n.rewards[0]!.levels[0]!.requires === level.id)?.name
          const cost = level.cost.toLocaleString('ja-JP')
          const action = state === 'done' ? '✓ 開発済' : state === 'locked' ? '先に' + parent!.mark :
            state === 'short' ? 'あと ' + (level.cost - progress.credits).toLocaleString('ja-JP') + ' 必要' :
            (otherShips(level.id) ? '他艦種用に開発 ' : '開発 ') + cost
          return <div className="sd-direct-project" key={id} tabIndex={-1}
            data-candidate={state === 'ready' || state === 'short'}>
            <button type="button" data-develop={level.id} disabled={state !== 'ready'}
              aria-label={level.mark + '　' + action} onClick={() => onBuy(level.id)}>
              {state === 'ready' && <span className="sd-develop-target">{level.mark}　</span>}{action}
            </button>
            <button type="button" data-reward={id} data-state={state}
              aria-pressed={selected === id} onClick={() => onSelect(level.id)}>
              <b>{level.mark}</b>
              <small>{state === 'short' || state === 'locked' ? cost : '詳細'}</small>
              <span className="sd-gun-model">{part.name}</span>
              <ComparisonStats part={part} peers={peers} spreadBarrels={barrels} />
              {(link || fork) && <span className="sd-lab-link">→ {[fork, link].filter(Boolean).join('・')}</span>}
            </button>
            <WeaponPreview part={part} />
          </div>
        })}
      </div>
    </section>
  }

  return <>
    <div className="sd-gun-guide">
      <label>散布界を比較する連装数 <select value={barrels ?? ''}
        onChange={event => onBarrels(Number(event.target.value) || undefined)}>
        <option value="">標準</option>
        {Array.from({ length: MAX_MAIN_GUN_BARRELS }, (_, i) =>
          <option key={i} value={i + 1}>{barrelLabel(i + 1)}</option>)}
      </select></label>
      <details>
        <summary>主砲の開発ガイド</summary>
        <p>カードで詳細を確認し、金額ボタンで開発。各列の2段目から次の口径群へ分岐します。</p>
        <p>★は同じ段で最も優れた値。長砲身化は列内で比較します。</p>
        <p>連装数は重量・単価にも反映。散布界は補正なしで1km先に撃ったときの左右の幅。小さいほど弾がまとまります。</p>
      </details>
    </div>
    <div className="sd-gun-scroll" ref={view} role="region" aria-label="主砲の性能比較" tabIndex={0}>
      <div className="sd-gun-columns"><div ref={boresView} className="sd-gun-bores">{families.map(column)}</div>{column(3, 0)}</div>
    </div>
  </>
}
