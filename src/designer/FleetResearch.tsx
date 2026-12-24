import { useState } from 'react'
import {
  developEquipment, fleetFamilies, fleetProjects, toggleRefit, type FleetFamily,
} from '../game/campaign/equipment'
import type { CampaignProgress } from '../game/campaign/progress'
import { refits } from '../game/campaign/refits'
import { escortProjects } from '../game/simulation/escorts'
import { ProjectFork } from './ProjectFork'
import { ResearchIcon, type IconName } from './ResearchIcon'
import './FleetResearch.css'

const families = {
  frame: { label: '船体', icons: ['ships', 'armor', 'guided', 'walls', 'reload'] },
  forward: { label: '前艦橋', icons: ['forward', 'target', 'radar', 'heavy', 'sonar'] },
  aft: { label: '後艦橋', icons: ['aft', 'defense', 'reload', 'target', 'guided'] },
  support: { label: '補助兵装', icons: ['equipment', 'shell', 'double', 'reload', 'missile'] },
  escort: { label: '従属艦', icons: ['destroyer', 'torpedo', 'defense', 'cruiser', 'missile'] },
} satisfies Record<FleetFamily, { label: string; icons: [IconName, IconName, IconName, IconName, IconName] }>

const entries = [...refits, ...escortProjects.map(e => ({ id: e.id, name: e.label, detail: e.attack }))]
const projects = fleetProjects.map(project => ({
  ...project, ...entries.find(entry => entry.id === project.id)!,
}))

interface Props {
  progress: CampaignProgress
  onChange: (next: CampaignProgress) => void
}

export function FleetResearch({ progress, onChange }: Props) {
  const [family, setFamily] = useState<FleetFamily>('frame')
  const [index, setIndex] = useState(0)
  const nodes = projects.filter(project => project.tree === family)
  const current = nodes.find(node => progress.refits.includes(node.id))
  const selected = nodes[index]!
  const known = (id: string) => progress.equipment.includes(id)
  const parent = nodes.find(node => node.id === selected.requires && !known(node.id))
  const short = selected.cost - progress.credits
  const escort = family === 'escort'
  const node = (position: number) => {
    const item = nodes[position]!
    const locked = item.requires && !known(item.requires)
    return <button type="button" key={item.id} data-project={item.id} data-owned={known(item.id)}
      aria-pressed={item === selected} onClick={() => setIndex(position)}>
      <ResearchIcon name={families[family].icons[position]!} />
      <b>{item.name}</b>
      <small>{current === item ? '✓ 搭載中' : known(item.id) ? '開発済' : locked ? '前提あり' : '資金 ' + item.cost.toLocaleString('ja-JP')}</small>
    </button>
  }
  return <>
    <div className="sd-tech-types sd-project-types sd-fleet-types">
      {fleetFamilies.map(id => <button type="button" key={id} data-family={id} aria-pressed={id === family}
        onClick={() => { setFamily(id); setIndex(0) }}>
        <ResearchIcon name={families[id].icons[0]} />
        <b>{families[id].label}</b>
        <small>{projects.filter(p => p.tree === id && known(p.id)).length} / 5</small>
      </button>)}
    </div>
    <p>{escort ? '開発した従属艦は「艦隊編成」で追加できます。' : '各分野から1つ搭載できます。全艦種共通で、換装は無料です。'}</p>
    <ProjectFork family={family} node={node} />
    <div className="sd-project-info" aria-live="polite">
      <strong>{selected.name}</strong>
      <p>{selected.detail}</p>
      {!escort && <p>搭載中　{current ? current.name + '　' + current.detail : 'なし'}</p>}
      {!known(selected.id) ? <button type="button" data-develop={selected.id} disabled={!!parent || short > 0}
        onClick={() => onChange(developEquipment(progress, selected.id))}>
        {parent ? '先に「' + parent.name + '」を開発' : short > 0 ? '資金があと ' + short.toLocaleString('ja-JP') + ' 必要'
          : selected.name + 'を開発　' + selected.cost.toLocaleString('ja-JP')}
      </button> : escort ? <p>✓ 編成可能</p> :
        <button type="button" data-refit={selected.id} onClick={() => onChange(toggleRefit(progress, selected.id))}>
          {current === selected ? '搭載を解除' : selected.name + (current ? 'に換装' : 'を搭載')}
        </button>}
    </div>
  </>
}
