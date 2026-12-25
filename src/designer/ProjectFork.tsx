import { ResearchIcon, type IconName } from './ResearchIcon'
import type { CampaignProgress } from '../game/campaign/progress'

interface Project { id: string; name: string; detail: string; cost: number; requires: string | null }

export function ProjectFork({ family, nodes, icons, progress, selected, onSelect, onBuy }: {
  family: string
  nodes: Project[]
  icons: IconName[]
  progress: CampaignProgress
  selected: Project
  onSelect: (index: number) => void
  onBuy: (index: number) => void
}) {
  const owned = (id: string) => progress.equipment.includes(id)
  const node = (index: number) => {
    const item = nodes[index]!
    const { requires, cost } = item
    const state = owned(item.id) ? 'done' : requires && !owned(requires) ? 'locked'
      : cost > progress.credits ? 'short' : 'ready'
    const status = progress.refits.includes(item.id) ? '✓ 搭載中'
      : state === 'done' ? '✓ 開発済'
      : state === 'locked' ? '前提あり' : state === 'short' ? 'あと ' + (cost - progress.credits).toLocaleString('ja-JP')
      : '開発 ' + cost.toLocaleString('ja-JP')
    return <div className="sd-direct-project">
      <button type="button" aria-pressed={selected.id === item.id}
        data-project={item.id} data-state={state} data-owned={state === 'done'} onClick={() => onSelect(index)}>
        <ResearchIcon name={icons[index]!} />
        <b>{item.name}</b>
        <small>{item.detail}</small>
      </button>
      <button type="button" data-develop={item.id} disabled={state !== 'ready'}
        aria-label={item.name + '　' + status} onClick={() => onBuy(index)}>{status}</button>
    </div>
  }
  return <div className="sd-projects" data-family={family}>
    {node(0)}
    <div className="sd-project-fork">
      <div>{node(1)}{node(3)}</div>
      <div>{node(2)}{node(4)}</div>
    </div>
  </div>
}
