import { ProjectFork } from './ProjectFork'
import { ResearchIcon, projectIcons } from './ResearchIcon'
import { useState } from 'react'
import { developEquipment, equipmentProjects } from '../game/campaign/equipment'
import type { CampaignProgress } from '../game/campaign/progress'
import type { PlayerShipType } from '../game/data/masterdata'
import { equipmentTrees, isStarterPart } from './equipment-catalog'
import './EquipmentTree.css'

interface Props {
  progress: CampaignProgress
  shipType: PlayerShipType
  onChange: (next: CampaignProgress) => void
}

const familyIcons = {
  artillery: 'heavy', defense: 'defense', torpedo: 'torpedo', missile: 'missile', special: 'lightning', systems: 'radar',
} as const

export function EquipmentTree({ progress, shipType, onChange }: Props) {
  const [tree, setTree] = useState(equipmentTrees[0]!)
  const owned = (id: string) => progress.equipment.includes(id)
  const [selection, setSelection] = useState('')
  const selected = tree.nodes.find(n => n.id === selection)
    ?? tree.nodes.find(n => !owned(n.id)) ?? tree.nodes[0]!
  const project = equipmentProjects.find(p => p.id === selected.id)!
  const parent = tree.nodes.find(n => n.id === project.requires && !owned(n.id))
  const short = project.cost - progress.credits
  const compatible = selected.parts.filter(p => p.allowedShipClasses.includes(shipType) && !isStarterPart(p.partId, shipType))
  const other = selected.parts.filter(p => !compatible.includes(p))
  const node = (index: number) => {
    const item = tree.nodes[index]!
    const { requires, cost } = equipmentProjects.find(p => p.id === item.id)!
    return <button type="button" aria-pressed={selected === item} key={item.id}
      data-project={item.id} data-owned={owned(item.id)} onClick={() => setSelection(item.id)}>
      <ResearchIcon name={projectIcons[tree.id][index]!} />
      <b>{item.name}</b>
      <small>{owned(item.id) ? '✓ 開発済' : requires && !owned(requires) ? '前提あり' : '資金 ' + cost.toLocaleString('ja-JP')}</small>
    </button>
  }
  return <>
    <div className="sd-tech-types sd-project-types">
      {equipmentTrees.map(t => <button type="button" key={t.id} aria-pressed={tree === t}
        data-family={t.id} onClick={() => { setTree(t); setSelection('') }}>
        <ResearchIcon name={familyIcons[t.id]} />
        <b>{t.name}</b>
        <small>{t.nodes.filter(n => owned(n.id)).length} / {t.nodes.length}</small>
      </button>)}
    </div>
    <p>技術を選んで解禁装備を確認。左右の枝は両方進められます。</p>
    <ProjectFork family={tree.id} node={node} />
    <div className="sd-project-info" aria-live="polite">
      <strong>{selected.name}　{selected.parts.length}種</strong>
      <p>{compatible.length ? `この艦種で追加可能 ${compatible.length}種` : 'この艦種で増える装備はありません。全艦種で研究を共有します。'}</p>
      <ul key={selected.id}>{[...compatible, ...other].map(p => <li key={p.partId}>{p.name}
        {!p.allowedShipClasses.includes(shipType) ? '（他艦種）' : isStarterPart(p.partId, shipType) ? '（標準）' : ''}
      </li>)}</ul>
      {owned(selected.id) ? <p>✓ 開発済み。手動設計の「全部品」で装備名を検索できます。</p>
        : <button type="button" data-develop={selected.id} disabled={!!parent || short > 0}
          onClick={() => { setSelection(selected.id); onChange(developEquipment(progress, selected.id)) }}>
          {parent ? '先に「' + parent.name + '」を開発' : short > 0 ? '資金があと ' + short.toLocaleString('ja-JP') + ' 必要'
            : (compatible.length ? '' : '他艦用に') + selected.name + 'を開発　' + project.cost.toLocaleString('ja-JP')}
        </button>}
    </div>
  </>
}
