import { RelicResearch } from './RelicResearch'
import { ResearchIcon, type IconName } from './ResearchIcon'
import { FleetResearch } from './FleetResearch'
import { ShipResearch } from './ShipResearch'
import { EquipmentTree } from './EquipmentTree'
import type { PlayerShipType } from '../game/data/masterdata'
import { researchChoice, useResearchScroll } from './research-navigation'
import {
  invest, investSpecialty, MAX_LEVEL, researchCost, researchTracks,
  specialties, specialtyCost, specialtyLevel, type CampaignProgress, type Research,
} from '../game/campaign/progress'
import { HLG_PART_BY_ID, type HLGDesign } from './hlg-system'
import './ResearchTree.css'

interface Props {
  design: HLGDesign
  shipType: PlayerShipType
  progress: CampaignProgress
  onChange: (next: CampaignProgress) => void
}

function price(amount: number) {
  return amount.toLocaleString('ja-JP')
}

const baseIcons = { guns: 'target', hull: 'armor', reload: 'reload' } as const
const specialtyIcons: Record<string, IconName> = {
  'main-shell': 'shell', 'secondary-shell': 'double', bulkheads: 'walls',
  'aa-shell': 'defense', 'torpedo-loader': 'torpedo', 'missile-loader': 'missile',
}

function TechNode({ icon, name, effect, cost, credits, done, requires, onBuy, research, specialty, rank, unlock }: {
  icon: IconName
  name: string
  effect: string
  cost: number
  credits: number
  done: boolean
  requires?: number
  onBuy: () => void
  research?: Research
  specialty?: string
  rank?: number
  unlock?: string
}) {
  const ready = !done && !requires && credits >= cost
  return <button type="button" className="sd-tech-node" data-done={done}
    data-research={research} data-level={rank} data-specialty={specialty} disabled={!ready} onClick={onBuy}>
    <b><ResearchIcon name={icon} />{name}</b>
    <span>{effect}</span>
    {unlock && <span>{done ? '✓ 解禁済み' : '解禁'}　{unlock}</span>}
    <small>{done ? '✓ 開発済' : requires ? `Lv.${requires} が必要`
      : ready ? '開発 ' + price(cost) : 'あと ' + price(cost - credits)}</small>
  </button>
}

const useMode = researchChoice<'equipment' | 'ships' | 'base' | 'fleet' | 'relics'>()
const useTrack = researchChoice<Research>()

export default function ResearchTree({ design, progress, onChange, shipType }: Props) {
  const viewport = useResearchScroll('research', 'dialog')
  const [mode, setMode] = useMode('equipment')
  const [id, setId] = useTrack('guns')
  const track = researchTracks.find(t => t.id === id)!
  const level = progress.levels[id]
  const branches = specialties.filter(s => s.track === id)
  const weapon = HLG_PART_BY_ID[track.partId]!.name
  const next = Math.min(level + 1, MAX_LEVEL)
  const ranks = Array.from({ length: MAX_LEVEL }, (_, i) => i + 1)
  const upgrade = (rank: number) => {
    const done = rank <= level
    const bonus = '+' + rank * 10 + '%'
    return <TechNode key={rank} rank={rank} icon={baseIcons[id]}
      name={'Lv.' + rank + (done && rank === MAX_LEVEL ? ' 最大レベル' : '')}
      effect={track.detail + '　' + (rank === level + 1 ? '+' + level * 10 + '% → ' : '') + bonus}
      unlock={rank === MAX_LEVEL ? weapon : undefined}
      cost={researchCost(rank - 1)} credits={progress.credits} done={done}
      requires={rank > level + 1 ? rank - 1 : undefined}
      research={rank === next ? id : undefined} onBuy={() => onChange(invest(progress, id))} />
  }
  const branch = (item: typeof specialties[number]) => <TechNode icon={specialtyIcons[item.id] ?? baseIcons[id]} name={item.name} effect={item.detail}
    specialty={item.id} cost={specialtyCost} credits={progress.credits}
    done={progress.specialties.includes(item.id)} requires={level < specialtyLevel ? specialtyLevel : undefined}
    onBuy={() => onChange(investSpecialty(progress, item.id))} />

  return <section className="sd-tech" aria-label="研究分野">
    <div ref={viewport} className="sd-tech-mode">
      <button type="button" aria-pressed={mode === 'equipment'} onClick={() => setMode('equipment')}><ResearchIcon name="equipment" />設計部品</button>
      <button type="button" aria-pressed={mode === 'ships'} onClick={() => setMode('ships')}><ResearchIcon name="ships" />艦種開発</button>
      <button type="button" aria-pressed={mode === 'base'} onClick={() => setMode('base')}><ResearchIcon name="base" />基礎研究</button>
      <button type="button" aria-pressed={mode === 'fleet'} onClick={() => setMode('fleet')}><ResearchIcon name="cruiser" />改装・僚艦</button>
      <button type="button" aria-pressed={mode === 'relics'} onClick={() => setMode('relics')}><ResearchIcon name="lightning" />レア装備</button>
    </div>
    {mode === 'relics' ? <RelicResearch progress={progress} onChange={onChange} />
      : mode === 'fleet' ? <FleetResearch progress={progress} onChange={onChange} />
      : mode === 'ships' ? <ShipResearch progress={progress} onChange={onChange} />
      : mode === 'equipment' ? <EquipmentTree design={design} progress={progress} shipType={shipType} onChange={onChange} /> : <>
    <div className="sd-tech-types">
      {researchTracks.map(t => <button type="button" key={t.id} aria-pressed={t.id === id}
        onClick={() => setId(t.id)}><ResearchIcon name={baseIcons[t.id]} />{t.name} Lv.{progress.levels[t.id]}</button>)}
    </div>
    <div className="sd-base-tree">
      {ranks.slice(0, specialtyLevel).map(upgrade)}
      <div className="sd-tech-fork">
        {branch(branches[0]!)}
        {upgrade(specialtyLevel + 1)}
        {branch(branches[1]!)}
      </div>
      {ranks.slice(specialtyLevel + 1).map(upgrade)}
    </div>
    <p>両方の専門技術を取得できます。強化は出撃時に自動で反映されます。</p>
    </>}
  </section>
}
