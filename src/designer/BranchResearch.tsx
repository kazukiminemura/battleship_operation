import { firstGun } from '../game/data/gun-research'
import { funnelShape } from '../game/data/funnel-shape'
import { FunnelElevation } from './NationalFunnelDrawing'
import { PartPlanDrawing } from './PartDrawing'
import { isWeaponFamily, missileRoot, specialRoot, starterMine, torpedoRoot, weaponFamilies } from '../game/data/weapon-branches'
import { ComparisonStats } from './ComparisonStats'
import { WeaponPreview } from './WeaponPreview'
import { partRatings, radarDetectionRange, sonarDetectionRange } from '../game/data/system-ratings'
import { systemRows } from './research-stats'
import { useRef, useState } from 'react'
import { developEquipment, equipmentPrerequisites, frontBridge, hasLevel, rearBridge } from '../game/campaign/equipment'
import type { CampaignProgress } from '../game/campaign/progress'
import { equipmentClassName } from '../game/campaign/ship-research'
import { auxiliaryDifficulty, auxiliaryGroups } from '../game/data/auxiliary-research'
import type { PlayerShipType } from '../game/data/masterdata'
import { equipmentTrees } from './equipment-catalog'
import { HLG_PART_BY_ID } from './hlg-system'
import './AuxiliaryResearch.css'

interface Props {
  family: 'systems' | 'engine' | 'funnel' | keyof typeof weaponFamilies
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
  const unlocks = new Map<string, string[]>()
  for (const child of auxiliaryColumns) {
    const gates = equipmentPrerequisites(child.models[0]!.id)
    const model = column.models.find(m => gates.includes(m.id))
    if (!model) continue
    const condition = gates.length > 1 ? gates.map(prerequisiteName).join('・')
      : model === first ? '初型' : 'コンプリート（' + model.mark + '）'
    const names = unlocks.get(condition) ?? []
    names.push(child.name)
    unlocks.set(condition, names)
  }
  return <>
    {systemRows(ratings).map(row => <span className="sd-system-effect" key={row.key}>
      {row.label}{row.key === 'dispersionArea' && '　'}
      {row.key === 'radar' ? `${row.limit}で晴天・夜間最大${radarDetectionRange(row.limit) / 1000}km。捕捉で自動射撃`
        : row.key === 'sonar' ? `${row.limit}で潜水艦・魚雷を最大${sonarDetectionRange(row.limit).toLocaleString('ja-JP')}mまで探知`
          : row.maximum}
    </span>)}
    {[...unlocks].map(([condition, names]) => <span className="sd-system-unlock" key={condition}>
      {condition}で解放 → {names.join('・')}
    </span>)}
    {!unlocks.size && <span className="sd-system-unlock">他系列への分岐なし</span>}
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
  engine: engines.filter(group => group.levels[0]?.parts[0]?.category !== 'funnel'),
  funnel: engines.filter(group => group.levels[0]?.parts[0]?.category === 'funnel'),
  systems: auxiliary,
  machinegun: weaponGroups(weaponFamilies.machinegun.groups),
  special: weaponGroups(weaponFamilies.special.groups),
  defense: weaponGroups(weaponFamilies.defense.groups),
  torpedo: weaponGroups(weaponFamilies.torpedo.groups),
  asw: weaponGroups(weaponFamilies.asw.groups),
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
  const ranked = isWeaponFamily(family)
  const engine = family === 'engine' || family === 'funnel'
  const title = family === 'funnel' ? '煙突' : family === 'systems' ? '補助兵装' : equipmentTrees.find(tree => tree.id === family)!.name
  const root = isWeaponFamily(family) ? weaponFamilies[family].root : null
  const [selected, setSelected] = useState(groups[0]!)
  const [size, setSize] = useState<'small' | 'large'>('small')
  const funnels = selected === branches.funnel[0]
  const columns = funnels ? selected.columns.filter(column =>
    funnelShape(column.models[0]!.parts[0]!.partId)?.size === size) : selected.columns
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
  const systems = family === 'systems'
  const [previewId, setPreviewId] = useState('')
  const preview = (systems || funnels) && (columns.flatMap(c => c.models).find(l => l.id === previewId)
    ?? columns[0]!.models[0]!).parts[0]!
  // Greek-only and numbered branches start on the same row.
  const marks = systems
    ? selected.columns.reduce((longest, column) => column.models.length > longest.length
      ? column.models.map(model => model.mark) : longest, [] as string[])
    : [...new Set(selected.levels.map(level => level.mark))]
  return <section className="sd-bridge-research sd-aux-research" data-weapons={ranked} aria-label={title + 'の開発'}>
    {groups.length > 1 && <div className="sd-aux-tabs" data-count={groups.length} role="group" aria-label={title + 'の分類'}>
      {groups.map(group => <button type="button" key={group.name} aria-pressed={selected === group}
        onClick={() => { setSelected(group); setMessage('') }}>
        {group.name}<small>{group.levels.filter(owned).length} / {group.levels.length}</small>
      </button>)}
    </div>}
    {funnels && <div className="sd-aux-tabs" data-count="2" role="group" aria-label="煙突の大きさ">
      {(['small', 'large'] as const).map(option =>
        <button key={option} type="button" aria-pressed={size === option}
          onClick={() => { setSize(option); setMessage('') }}>
          {option === 'small' ? '小型煙突' : '大型煙突'}
        </button>)}
    </div>}
    <div className={preview ? 'sd-equipment-guide' : undefined}>
    {engine ? <p className="sd-lab-guide">
      {family === 'engine'
        ? '原子力はボイラーと同じ枠で、併用できません。原子力とガスタービンは単独でも使えます。'
        : '小型煙突は駆逐艦・軽巡洋艦専用です。煙突は同じ型式で統一してください。原子力に煙突は不要です。'}
    </p> : family === 'machinegun' ? <p className="sd-lab-guide">
      <strong>✓ 20mm 機銃　開発済</strong>　各口径を連装 → 三連装 → 四連装の順に開発できます。
    </p> : family === 'asw' ? <p className="sd-lab-guide">
      <strong>爆雷投射機は初期開発済</strong>　噴進爆雷砲を開発すると、艦首や舷側からも潜水艦や海底基地を攻撃できます。
    </p> : selected.levels.some(level => level.id === starterMine) ? <p className="sd-lab-guide">
      <strong>✓ 触発機雷敷設魚雷　開発済</strong>　上位の機雷を開発できます。
    </p> : root ? <p className="sd-lab-guide">
      {hasLevel(progress.equipment, root) ? prerequisiteName(root) + 'から分岐。' :
        <button type="button" className="sd-aux-prior" onClick={() => onPrerequisite(root)}>
          前提の{prerequisiteName(root)}へ →
        </button>}
    </p> :
      <div className="sd-system-guide">
        <strong>開発後、艦に搭載すると有効</strong>　「＋」の能力は合計100が上限です。散布界縮小率は最も高い装置だけが有効です。
        <div>合計は「手動設計 → 性能」で確認できます。{marks.length > 1 && '同じ系列の上位型へは換装で切り替えます。'}</div>
      </div>}
    {preview && <div><strong>{preview.name}</strong><WeaponPreview part={preview} /></div>}
    </div>
    <div className="sd-bridge-legend">
      <span>{engine ? '上から順に開発し、艦船設計で搭載します。' : ranked ? '★ 同じ行で最大攻撃力・最長射程・最短装填・最軽量' : '★ 同じ行で最軽量・最小電力'}</span>
      <span role="status">{message}</span>
    </div>
    {family === 'engine' && <div className="sd-engine-jump" role="group" aria-label="機関の列へ移動">
      {selected.columns.map(column => <button key={column.key} type="button"
        onClick={() => reveal((column.models.find(model => !owned(model)) ?? column.models.at(-1)!).id)}>
        {column.name}
      </button>)}
    </div>}
    <div ref={comparison} className="sd-country-scroll" data-systems={family === 'systems'} key={selected.name + size} role="region" aria-label={title + 'の性能比較'} tabIndex={0}>
      <div className="sd-country-grid" data-columns={columns.length}>
        {columns.map(column => <h4 key={column.key}>{column.name}
          {family === 'systems' && <AuxiliaryPurpose column={column} />}
        </h4>)}
        {marks.map((mark, rowIndex) => {
          const row = columns.map(column => systems ? column.models[rowIndex] : column.models.find(l => l.mark === mark))
          const parts = row.flatMap(l => l?.parts ?? [])
          return row.map((level, index) => {
            if (!level && systems) return <div key={index} className="sd-hull-gap" />
            if (!level) return <div key={mark + index} className="sd-hull-gap">{mark}　該当なし</div>
            const part = level.parts[0]!
            const displayName = ranked && part.name.endsWith(mark) ? part.name.slice(0, -1) : part.name
            const done = owned(level)
            const pending = done ? [] : equipmentPrerequisites(level.id).filter(id => !hasLevel(progress.equipment, id))
            const missing = pending[0]
            const short = level.cost - progress.credits
            const compatible = part.allowedShipClasses.includes(shipType)
            const parent = groups.find(g => g.levels.some(l => l.id === missing))
            return <div key={level.id} tabIndex={preview ? 0 : -1} data-model={level.id} className="sd-national-row" data-owned={done}
              onFocus={preview ? () => setPreviewId(level.id) : undefined} onClick={preview ? () => setPreviewId(level.id) : undefined}
              data-preview-active={preview === part}
              data-connected={systems ? rowIndex > 0 : mark !== '1' && mark !== '標準' && mark !== 'Ⅰ'}>
              <strong>{ranked && <span className="sd-model-mark">{mark}</span>}{displayName}
                {funnels && <span className="sd-bridge-shape" aria-hidden="true">
                  <svg viewBox="0 0 100 100"><FunnelElevation part={part} /></svg>
                  <PartPlanDrawing part={part} symbol />
                </span>}
              </strong>
              {ranked && <WeaponPreview part={part} />}
              <ComparisonStats part={part} peers={parts} />
              <div className="sd-aux-classes">
                {systems && <div>{level.cost === 0 ? '初期装備　' : ''}入手難易度 {auxiliaryDifficulty(selected.columns[index]!.key, level.mark)}</div>}
                {funnels && size === 'small' ? '駆逐艦・軽巡洋艦' : part.allowedShipClasses.length === 3 ? '全艦種' :
                part.allowedShipClasses.map(equipmentClassName).join('・')}{!compatible && '（他艦種用）'}</div>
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
                </button> : <small>先に{pending.map(prerequisiteName).join('・')}</small>
                : !done && short > 0 && <small>資金があと {short} 必要</small>}
            </div>
          })
        })}
      </div>
    </div>
  </section>
}
