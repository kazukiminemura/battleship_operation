import { DevelopButton, ProjectFork } from './ProjectFork'
import { ResearchIcon, projectIcons } from './ResearchIcon'
import { useState } from 'react'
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
  const compatible = selected.parts.filter(p => p.allowedShipClasses.includes(shipType) && !isStarterPart(p.partId, shipType))
  const other = selected.parts.filter(p => !compatible.includes(p))
  const developed = owned(selected.id)
  return <>
    <div className="sd-tech-types sd-project-types">
      {equipmentTrees.map(t => <button type="button" key={t.id} aria-pressed={tree === t}
        data-family={t.id} onClick={() => { setTree(t); setSelection('') }}>
        <ResearchIcon name={familyIcons[t.id]} />
        <b>{t.name}</b>
        <small>{t.nodes.filter(n => owned(n.id)).length} / {t.nodes.length}</small>
      </button>)}
    </div>
    <p>開発した部品は「手動設計」で装備できます。</p>
    <ProjectFork family={tree.id} nodes={tree.nodes} selected={selected} icons={projectIcons[tree.id]}
      progress={progress} onSelect={index => setSelection(tree.nodes[index]!.id)} />
    <div className="sd-project-info" aria-live="polite">
      <strong>{selected.name}　{compatible.length ? '自艦用 ' + compatible.length + '種' : '他艦種専用'}</strong>
      {compatible.length > 0 && <ul key={selected.id}>{compatible.map(p => <li key={p.partId}>{p.name}</li>)}</ul>}
      {other.length > 0 && <details key={'other-' + selected.id} open={!compatible.length}>
        <summary>他艦種用 {other.length}種</summary>
        <ul>{other.map(p => <li key={p.partId}>{p.name}</li>)}</ul>
      </details>}
      {developed ? <p>✓ 開発済み</p>
        : <DevelopButton nodes={tree.nodes} selected={selected} progress={progress} otherShips={!compatible.length}
          onChange={next => { setSelection(selected.id); onChange(next) }} />}
    </div>
  </>
}
