import { isWeaponFamily } from '../game/data/weapon-branches'
import { BranchResearch } from './BranchResearch'
import { GunResearch } from './GunResearch'
import type { HLGDesign } from './hlg-system'
import { EquipmentComparison } from './EquipmentComparison'
import { WeaponPreview, WeaponPreviews } from './WeaponPreview'
import { researchDetails } from './research-stats'
import { firstGun, gunConditions } from '../game/data/gun-research'
import { BridgeResearch } from './BridgeResearch'
import { developEquipment, equipmentPrerequisites, hasLevel, frontBridge, rearBridge } from '../game/campaign/equipment'
import { ResearchIcon } from './ResearchIcon'
import { researchChoice } from './research-navigation'
import { useState } from 'react'
import { equipmentClassName } from '../game/campaign/ship-research'
import type { CampaignProgress } from '../game/campaign/progress'
import type { PlayerShipType } from '../game/data/masterdata'
import { equipmentTrees } from './equipment-catalog'
import './EquipmentTree.css'

interface Props {
  design: HLGDesign
  progress: CampaignProgress
  shipType: PlayerShipType
  onChange: (next: CampaignProgress) => void
}

const familyIcons = {
  artillery: 'heavy', defense: 'defense', machinegun: 'burst', torpedo: 'torpedo', asw: 'sonar',
  missile: 'missile', special: 'lightning', systems: 'engine', aux: 'radar',
} as const

type Tree = typeof equipmentTrees[number]
type Stage = Tree['nodes'][number]
type Reward = Stage['rewards'][number]

type Level = Reward['levels'][number]

function ordered(stage: Stage) {
  const r = stage.rewards
  return stage.id === 'systems-1' ? [r[1]!, r[0]!, r[2]!] : r
}

const choices = equipmentTrees.flatMap(tree => tree.nodes.flatMap(stage =>
  ordered(stage).flatMap(reward => reward.levels.map(level => ({ tree, stage, reward, level })))))
type Choice = typeof choices[number]
// Keep saved project IDs intact while grouping levels by their visible research tab.
function familyOf({ tree, reward }: Choice) {
  if (tree.id === 'engine') return 'systems'
  if (tree.id === 'systems' && reward.id !== frontBridge && reward.id !== rearBridge) return 'aux'
  return tree.id
}

const familyTabs = (Object.keys(familyIcons) as Array<keyof typeof familyIcons>).map(id => ({
  id, name: id === 'aux' ? '補助兵装' : equipmentTrees.find(tree => tree.id === id)!.name,
  group: choices.filter(choice => familyOf(choice) === id),
}))
const [front, , rear] = ordered(equipmentTrees.find(tree => tree.id === 'systems')!.nodes[0]!)
const engines = choices.filter(choice => choice.tree.id === 'engine')
const funnel = engines.find(choice => choice.level.parts[0]!.category === 'funnel')!
const propulsion = engines.find(choice => choice.level.parts[0]!.category !== 'funnel')!
const guns = equipmentTrees[0]!.nodes.flatMap(node => node.parts)
const byId = new Map(choices.map(choice => [choice.level.id, choice]))
const label = ({ reward, level }: Choice) => reward.name + (reward.levels.length > 1 ? ' ' + level.mark : '')

const useSelection = researchChoice<Choice | undefined>()
const useBridgeType = researchChoice<PlayerShipType>()
const recent = new Map<string, Choice>()

export function EquipmentTree({ design, progress, shipType, onChange }: Props) {
  const [bridgeType, setBridgeType] = useBridgeType(shipType, shipType)
  const [barrels, setBarrels] = useState<number>()
  const [selection, setSelection] = useSelection(undefined)
  const [lastPurchase, setLastPurchase] = useState('')
  const ids = progress.equipment
  const owned = (level: Level) => hasLevel(ids, level.id)
  const missing = (level: Level) => equipmentPrerequisites(level.id).find(id => !hasLevel(ids, id))
  const open = (level: Level) => !missing(level)
  const available = (c: Choice) => open(c.level) && !owned(c.level)
  const first = ({ id, group }: typeof familyTabs[number]) =>
    id === 'systems' ? group[0]! : group.find(available) ?? group[0]!
  const selected = selection ?? first(familyTabs[0]!)
  const { tree, reward, level } = selected
  const family = familyOf(selected)
  const showFunnels = selected.stage === funnel.stage
  const bridge = reward.id === frontBridge || reward.id === rearBridge
  const main = tree.id === 'artillery'
  const complete = owned(level)
  const compatible = (part: Reward['parts'][number]) =>
    part.allowedShipClasses.includes(shipType)
  function preview(target: Level) {
    if (!main) return target.parts
    const barrel = target.id.endsWith('@length')
    return guns.filter(part => {
      const { bore, length } = gunConditions.get(part.partId)!
      const otherAxis = barrel ? bore : length
      return (barrel ? length : bore) === target.id &&
        (otherAxis === firstGun || hasLevel(ids, otherAxis))
    })
  }
  const parts = preview(level)
  const own = parts.filter(compatible)
  const other = parts.filter(part => !compatible(part))
  const otherClasses = (part: Reward['parts'][number]) => part.allowedShipClasses
    .map(equipmentClassName).join('・')
  const justBought = lastPurchase === level.id && complete
  function required(id: string) {
    if (id === frontBridge + '@1' || id === rearBridge + '@1') {
      const group = id === frontBridge + '@1' ? front! : rear!
      const list = group.levels.filter(l => l.parts[0]!.allowedShipClasses.includes(bridgeType))
      return byId.get((list.find(open) ?? list[0]!).id)!
    }
    return byId.get(id)!
  }
  const prior = missing(level) ?? level.requires
  const parent = prior ? required(prior) : undefined
  let start = selected
  while (!open(start.level) && !owned(start.level)) start = required(missing(start.level)!)
  const children = choices.filter(c => equipmentPrerequisites(c.level.id).includes(level.id) && !owned(c.level))
    .filter((c, index, list) => c.tree === tree || list.findIndex(item => item.tree === c.tree) === index)
  const destination = (c: Choice) => c.tree === tree ? label(c) : c.tree.name
  const next = (r: Reward) => r.levels.find(l => !owned(l)) ?? r.levels.at(-1)!

  function select(c: Choice) {
    recent.set(familyOf(c), c)
    setSelection(c)
    setLastPurchase('')
  }

  function buy(id: string) {
    const updated = developEquipment(progress, id)
    if (updated === progress) return
    select(byId.get(id)!)
    setLastPurchase(id)
    onChange(updated)
  }

  return <WeaponPreviews>
    <div className="sd-tech-types sd-project-types sd-equipment-types" role="group" aria-label="設計部品の系統">
      {familyTabs.map(tab => {
        const { id, name, group } = tab
        const done = group.filter(c => owned(c.level)).length
        return <button type="button" key={id} aria-pressed={family === id}
          data-family={id} onClick={() => select(recent.get(id) ?? first(tab))}>
          <ResearchIcon name={familyIcons[id]} />
          <b>{name}</b>
          <small>{!done && !group.some(c => open(c.level)) ? '未解放' : done + ' / ' + group.length}</small>
        </button>
      })}
    </div>
    {family === 'systems' && <div className="sd-bridge-tabs" role="group" aria-label="艦船設備の種類">
      {[front!, rear!].map(r => <button type="button" key={r.id} data-reward={r.id}
        aria-pressed={bridge && r === reward} onClick={() => select(byId.get(next(r).id)!)}>
        {r.name}
      </button>)}
      <button type="button" aria-pressed={showFunnels} onClick={() => select(funnel)}>煙突</button>
      <button type="button" aria-pressed={selected.stage === propulsion.stage} onClick={() => select(propulsion)}>機関</button>
      {bridge && <select aria-label="艦橋の艦種" value={bridgeType} onChange={e => setBridgeType(e.target.value as PlayerShipType)}>
        {(['destroyer', 'cruiser', 'battleship'] as const).map(type =>
          <option key={type} value={type}>{equipmentClassName(type)}</option>)}
      </select>}
    </div>}
    <EquipmentComparison design={design} family={family} key={family}>
    {bridge ? <BridgeResearch key={reward.id + bridgeType} reward={reward} type={bridgeType}
      progress={progress} onChange={onChange} /> : tree.id === 'systems' || tree.id === 'engine' || isWeaponFamily(tree.id) ?
      <BranchResearch key={showFunnels ? 'funnel' : tree.id} family={showFunnels ? 'funnel' : tree.id} onPrerequisite={id => {
        const target = required(id)
        select(target)
        requestAnimationFrame(() => {
          const button = document.querySelector<HTMLButtonElement>('.sd-tech [data-reward="' + target.reward.id + '"]')
          button?.focus({ preventScroll: true })
          button?.scrollIntoView({ block: 'center', inline: 'nearest' })
        })
      }} progress={progress} onChange={onChange} shipType={shipType} /> :
      <div className="sd-project-info sd-lab-info" data-celebrate={justBought}>
        <div className="sd-lab-action">
          <div>
            <strong>{label(selected)}　{own.length ? '自艦用 ' + own.length + '種' : '他艦種専用'}</strong>
            <div role="status" aria-atomic="true">{start !== selected && parent
              ? '必要な研究　' + parent.tree.name + ' → ' + label(parent)
              : complete ? (justBought ? '開発完了！' : '開発済み')
              : children.length ? '次に解放　' + children.map(destination).join('・') : '必要資金　' + level.cost}</div>
          </div>
          {start !== selected
            ? <button type="button" onClick={() => select(start)}>先に「{label(start)}」へ</button>
            : complete ? children.map(c =>
              <button type="button" key={c.level.id} onClick={() => select(c)}>{destination(c)}へ →</button>)
            : null}
        </div>
        <GunResearch barrels={barrels} onBarrels={setBarrels} nodes={tree.nodes} selected={reward.id} progress={progress}
          onSelect={id => select(byId.get(id)!)} onBuy={buy}
          otherShips={id => !preview(byId.get(id)!.level).some(compatible)}
          destination={id => choices.find(c => c.tree !== tree && c.level.requires === id)?.tree.name} />
        {level.parts[0]?.type && <p className="sd-lab-note">選択した研究で使える主砲（もう一方の研究は現在の進捗を反映）　基本攻撃力・最大射程は補正前</p>}
        {own.length > 0 && <ul>{own.map(part =>
          <li key={part.partId}>{part.name}<span>{part.weight.toLocaleString('ja-JP')} t</span><WeaponPreview part={part} /><small>{researchDetails(part, barrels)}</small></li>)}</ul>}
        {other.length > 0 && <details key={level.id} open={!own.length}>
          <summary>他艦種用 {other.length}種</summary>
          <ul>{other.map(part =>
            <li key={part.partId}>{part.name}<span>{otherClasses(part)}</span><WeaponPreview part={part} /><small>{researchDetails(part, barrels)}　{part.weight} t</small></li>)}</ul>
        </details>}
      </div>}
    </EquipmentComparison>
  </WeaponPreviews>
}
