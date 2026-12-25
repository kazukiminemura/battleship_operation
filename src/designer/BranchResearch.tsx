import { firstGun } from '../game/data/gun-research'
import { isWeaponFamily, missileRoot, specialRoot, torpedoRoot, weaponFamilies } from '../game/data/weapon-branches'
import { ComparisonStats } from './ComparisonStats'
import { partRatings } from '../game/data/system-ratings'
import { systemRows } from './research-stats'
import { useRef, useState } from 'react'
import { developEquipment, frontBridge, hasLevel, rearBridge } from '../game/campaign/equipment'
import type { CampaignProgress } from '../game/campaign/progress'
import { shipProjects } from '../game/campaign/ship-research'
import { auxiliaryGroups } from '../game/data/auxiliary-research'
import type { PlayerShipType } from '../game/data/masterdata'
import { equipmentTrees } from './equipment-catalog'
import { HLG_PART_BY_ID } from './hlg-system'
import './AuxiliaryResearch.css'

interface Props {
  family: 'systems' | 'engine' | keyof typeof weaponFamilies
  progress: CampaignProgress
  shipType: PlayerShipType
  onPrerequisite: (id: string) => void
  onChange: (next: CampaignProgress) => void
}

const levels = equipmentTrees.find(tree => tree.id === 'systems')!.nodes
  .flatMap(node => node.rewards.flatMap(reward => reward.levels))
  .filter(level => level.id.startsWith('part.aux.'))

const auxiliary = auxiliaryGroups.map(group => {
  const columns = group.branches.map(key => {
    const models = levels.filter(l => (l.parts[0]!.seriesId ?? l.id) === 'part.aux.' + key)
    const first = models[0]!
    const name = first.parts[0]!.name
    return { key, models, name: models.length > 1 ? name.slice(0, -first.mark.length) : name }
  })
  return { ...group, columns, levels: columns.flatMap(column => column.models) }
})

const auxiliaryColumns = auxiliary.flatMap(group => group.columns)

function AuxiliaryPurpose({ column }: { column: typeof auxiliaryColumns[number] }) {
  const first = column.models[0]!
  const ratings = partRatings(first.parts[0]!.partId)
  const next = auxiliaryColumns.find(c => c.models[0]!.requires === first.id)
  return <>
    {systemRows(ratings).map(row => <span className="sd-system-effect" key={row.key}>{row.label}100で{row.effect}</span>)}
    <span className="sd-system-unlock">{next ? '初型で解放 → ' + next.name : '他系列への分岐なし'}</span>
  </>
}

const weapons = new Map(equipmentTrees.filter(tree => isWeaponFamily(tree.id)).flatMap(tree => tree.nodes)
  .flatMap(node => node.rewards.flatMap(reward => reward.levels)).map(level => [level.id, level]))
const weaponGroups = (groups: typeof weaponFamilies.defense.groups) => groups.map(group => {
  const columns = group.columns.map(({ key, name, ids }) => ({
    key, name, models: ids.map(id => weapons.get(id)!),
  }))
  return { name: group.name, columns, levels: columns.flatMap(column => column.models) }
})

const engines = equipmentTrees.find(tree => tree.id === 'engine')!.nodes.map(node => {
  const columns = node.rewards.map(reward => ({ key: reward.id, name: reward.name, models: reward.levels }))
  return { name: node.name, columns, levels: columns.flatMap(column => column.models) }
})

const branches = {
  engine: engines,
  systems: auxiliary,
  machinegun: weaponGroups(weaponFamilies.machinegun.groups),
  special: weaponGroups(weaponFamilies.special.groups),
  defense: weaponGroups(weaponFamilies.defense.groups),
  torpedo: weaponGroups(weaponFamilies.torpedo.groups),
  missile: weaponGroups(weaponFamilies.missile.groups),
}

function prerequisiteName(id: string) {
  if (id === specialRoot) return '主砲の38.1〜41cm砲'
  if (id === missileRoot) return '主砲の20.3〜25.4cm砲'
  if (id === torpedoRoot) return '主砲の14cm砲'
  if (id === firstGun) return '主砲の10〜12.7cm砲'
  if (id === frontBridge + '@1') return 'いずれかの前艦橋I'
  if (id === rearBridge + '@1') return 'いずれかの後艦橋I'
  return HLG_PART_BY_ID[id]!.name
}

export function BranchResearch({ family, progress, shipType, onChange, onPrerequisite }: Props) {
  const groups: ReturnType<typeof weaponGroups> = branches[family]
  const ranked = family !== 'systems' && family !== 'engine'
  const engine = family === 'engine'
  const title = ranked || engine ? equipmentTrees.find(tree => tree.id === family)!.name : '補助兵装'
  const root = isWeaponFamily(family) ? weaponFamilies[family].root : null
  const [selected, setSelected] = useState(groups[0]!)
  const [message, setMessage] = useState('')
  const comparison = useRef<HTMLDivElement>(null)
  function reveal(id: string) {
    requestAnimationFrame(() => {
      const row = comparison.current?.querySelector<HTMLElement>('[data-model="' + id + '"]')
      row?.focus({ preventScroll: true })
      row?.scrollIntoView({ block: 'center', inline: 'center' })
    })
  }
  const owned = (level: typeof levels[number]) => hasLevel(progress.equipment, level.id)
  const marks = [...new Set(selected.levels.map(level => level.mark))]
  return <section className="sd-bridge-research sd-aux-research" aria-label={title + 'の開発'}>
    {groups.length > 1 && <div className="sd-aux-tabs" data-count={groups.length} role="group" aria-label={title + 'の分類'}>
      {groups.map(group => <button type="button" key={group.name} aria-pressed={selected === group}
        onClick={() => { setSelected(group); setMessage('') }}>
        {group.name}<small>{group.levels.filter(owned).length} / {group.levels.length}</small>
      </button>)}
    </div>}
    {engine ? <p className="sd-lab-guide">
      {selected === engines[0]
        ? 'ボイラーとタービンはセットで搭載。ガスタービンと原子力は単独で使えます。'
        : '煙突の排煙能力の合計が、機関の排煙要求以上になるように搭載してください。原子力に煙突は不要です。'}
    </p> : family === 'machinegun' ? <p className="sd-lab-guide">
      <strong>✓ 20mm 機銃　開発済</strong>　各口径を連装 → 三連装 → 四連装の順に開発できます。
    </p> : root ? <p className="sd-lab-guide">
      {hasLevel(progress.equipment, root) ? prerequisiteName(root) + 'から分岐。' :
        <button type="button" className="sd-aux-prior" onClick={() => onPrerequisite(root)}>
          前提の{prerequisiteName(root)}へ →
        </button>}
    </p> :
      <div className="sd-system-guide">
        <strong>開発後、艦に搭載すると有効</strong>　各能力の上限は100。列の見出しは最大時の効果、各型の「＋」は搭載時の加算値です。
        <div>合計は「手動設計 → 性能」で確認できます。{marks.length > 1 && '同じ系列の上位型へは換装で切り替えます。'}</div>
      </div>}
    <div className="sd-bridge-legend">
      <span>{engine ? '上から順に開発し、艦船設計局で搭載します。' : ranked ? '★ 同じ行で最大攻撃力・最長射程・最短装填・最軽量' : '★ 同じ行で最軽量・最小電力'}</span>
      <span role="status">{message}</span>
    </div>
    {engine && selected === engines[0] && <div className="sd-engine-jump" role="group" aria-label="機関の列へ移動">
      {selected.columns.map(column => <button key={column.key} type="button"
        onClick={() => reveal((column.models.find(model => !owned(model)) ?? column.models.at(-1)!).id)}>
        {column.name}
      </button>)}
    </div>}
    <div ref={comparison} className="sd-country-scroll" data-systems={family === 'systems'} key={selected.name} role="region" aria-label={title + 'の性能比較'} tabIndex={0}>
      <div className="sd-country-grid" data-columns={selected.columns.length}>
        {selected.columns.map(column => <h4 key={column.key}>{column.name}
          {family === 'systems' && <AuxiliaryPurpose column={column} />}
        </h4>)}
        {marks.map(mark => {
          const row = selected.columns.map(column => column.models.find(l => l.mark === mark))
          const parts = row.flatMap(l => l?.parts ?? [])
          return row.map((level, index) => {
            if (!level) return <div key={mark + index} className="sd-hull-gap">{mark}　該当なし</div>
            const part = level.parts[0]!
            const displayName = ranked && part.name.endsWith(mark) ? part.name.slice(0, -1) : part.name
            const done = owned(level)
            const missing = !done && level.requires && !hasLevel(progress.equipment, level.requires) ? level.requires : null
            const short = level.cost - progress.credits
            const compatible = part.allowedShipClasses.includes(shipType)
            const parent = groups.find(g => g.levels.some(l => l.id === missing))
            return <div key={level.id} tabIndex={-1} data-model={level.id} className="sd-national-row" data-owned={done}
              data-connected={mark !== '1' && mark !== '標準' && mark !== 'Ⅰ'}>
              <strong>{ranked && <span className="sd-model-mark">{mark}</span>}{displayName}</strong>
              <ComparisonStats part={part} peers={parts} />
              <div className="sd-aux-classes">{part.allowedShipClasses.length === 3 ? '全艦種' :
                part.allowedShipClasses.map(type => shipProjects[type].name).join('・')}{!compatible && '（他艦種用）'}</div>
              <button type="button" data-develop={level.id} disabled={done || !!missing || short > 0}
                aria-label={(ranked ? mark + ' ' : '') + displayName + (done ? ' 開発済' : 'を開発　' + level.cost)}
                onClick={() => {
                  const next = developEquipment(progress, level.id)
                  if (next === progress) return
                  onChange(next)
                  setMessage(part.name + 'を開発しました。')
                }}>{done ? '✓ 開発済' : '開発 ' + level.cost.toLocaleString('ja-JP')}</button>
              {missing ? parent !== selected ?
                <button type="button" className="sd-aux-prior" onClick={() => {
                  if (!parent) return onPrerequisite(missing)
                  setSelected(parent)
                  reveal(missing)
                  setMessage('')
                }}>
                  先に{prerequisiteName(missing)}へ
                </button> : <small>先に{prerequisiteName(missing)}</small>
                : !done && short > 0 && <small>資金があと {short} 必要</small>}
            </div>
          })
        })}
      </div>
    </div>
  </section>
}
