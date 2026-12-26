import { useState } from 'react'
import {
  developEquipment, fleetFamilies, fleetProjects, toggleRefit, type FleetFamily,
} from '../game/campaign/equipment'
import type { CampaignProgress } from '../game/campaign/progress'
import { refits } from '../game/campaign/refits'
import { escortProjects } from '../game/data/escort-projects'
import { ProjectFork } from './ProjectFork'
import { ResearchIcon, type IconName } from './ResearchIcon'
import './FleetResearch.css'

const families = {
  frame: { label: '船体改装', icons: ['ships', 'armor', 'guided', 'walls', 'reload'] },
  forward: { label: '前艦橋', icons: ['forward', 'target', 'radar', 'heavy', 'sonar'] },
  aft: { label: '後艦橋', icons: ['aft', 'defense', 'reload', 'target', 'guided'] },
  support: { label: '弾薬・給弾', icons: ['equipment', 'shell', 'double', 'reload', 'missile'] },
  escort: { label: '僚艦', icons: ['destroyer', 'torpedo', 'defense', 'cruiser', 'missile'] },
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
  const escort = family === 'escort'
  const parent = nodes.find(n => n.id === selected.requires && !known(n.id))
  function buy(i: number) {
    const next = developEquipment(progress, nodes[i]!.id)
    if (next === progress) return
    setIndex(i)
    onChange(next)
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
    <p>{escort ? '開発後は「艦隊編成」で僚艦を追加できます。' : '自艦の改装は各分野で1つ。開発後は無料で換装できます。'}</p>
    <ProjectFork family={family} nodes={nodes} selected={selected} icons={families[family].icons}
      progress={progress} onSelect={setIndex} onBuy={buy} />
    <div className="sd-project-info" aria-live="polite">
      <strong>{selected.name}</strong>
      <p>{selected.detail}</p>
      {current && current !== selected && <p>搭載中　{current.name}　{current.detail}</p>}
      {!known(selected.id) ? <p>{parent && '先に「' + parent.name + '」を開発　'}必要資金 {selected.cost.toLocaleString('ja-JP')}</p>
        : escort ? <p>✓ 編成可能</p> :
        <button type="button" data-refit={selected.id} onClick={() => onChange(toggleRefit(progress, selected.id))}>
          {current === selected ? '搭載を解除' : current ? '換装する' : '搭載する'}
        </button>}
    </div>
  </>
}
