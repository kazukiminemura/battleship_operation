import { ResearchIcon, type IconName } from './ResearchIcon'
import { developEquipment, equipmentProjects, fleetProjects } from '../game/campaign/equipment'
import type { CampaignProgress } from '../game/campaign/progress'

const projects = new Map([...equipmentProjects, ...fleetProjects].map(p => [p.id, p]))
interface Project { id: string; name: string }

export function ProjectFork({ family, nodes, icons, progress, selected, onSelect }: {
  family: string
  nodes: Project[]
  icons: IconName[]
  progress: CampaignProgress
  selected: Project
  onSelect: (index: number) => void
}) {
  const owned = (id: string) => progress.equipment.includes(id)
  const node = (index: number) => {
    const item = nodes[index]!
    const { requires, cost } = projects.get(item.id)!
    const status = progress.refits.includes(item.id) ? '✓ 搭載中'
      : owned(item.id) ? '✓ 開発済'
      : requires && !owned(requires) ? '前提あり' : '資金 ' + cost.toLocaleString('ja-JP')
    return <button type="button" aria-pressed={selected.id === item.id}
      data-project={item.id} data-owned={owned(item.id)} onClick={() => onSelect(index)}>
      <ResearchIcon name={icons[index]!} />
      <b>{item.name}</b>
      <small>{status}</small>
    </button>
  }
  return <div className="sd-projects" data-family={family}>
    {node(0)}
    <div className="sd-project-fork">
      <div>{node(1)}{node(3)}</div>
      <div>{node(2)}{node(4)}</div>
    </div>
  </div>
}

export function DevelopButton({ nodes, selected, progress, onChange, otherShips }: {
  nodes: Project[]
  selected: Project
  progress: CampaignProgress
  onChange: (next: CampaignProgress) => void
  otherShips?: boolean
}) {
  const { requires, cost } = projects.get(selected.id)!
  const parent = nodes.find(n => n.id === requires && !progress.equipment.includes(n.id))
  const short = cost - progress.credits
  const label = parent ? '先に「' + parent.name + '」を開発'
    : short > 0 ? '資金があと ' + short.toLocaleString('ja-JP') + ' 必要'
    : (otherShips ? '他艦種用に開発　' : '開発する　') + cost.toLocaleString('ja-JP')
  return <button type="button" data-develop={selected.id} disabled={!!parent || short > 0}
    aria-label={selected.name + '　' + label}
    onClick={() => onChange(developEquipment(progress, selected.id))}>{label}</button>
}
