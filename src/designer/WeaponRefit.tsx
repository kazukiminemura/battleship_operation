import { machinegunGroup } from '../game/data/weapon-branches'
import { armamentPrice } from './armament-cost'
import { MAX_TORPEDO_TUBES } from '../game/data/default-armament'
import { useLayoutEffect, useRef, useState } from 'react'
import { HLG_PART_BY_ID, isTorpedoRack, mountCount, mountedWeight, type HLGPartDefinition } from './hlg-system'
import { salvoSize } from '../game/simulation/weapons'
import { researchSpeed, researchWeapon, speedLabel, systemRows } from './research-stats'
import { partRatings } from '../game/data/system-ratings'
import { TICKS_PER_SECOND } from '../game/simulation/ticker'
import { MAX_MAIN_GUN_BARRELS } from '../game/simulation/types'
import type { WeaponSlotItem } from './weapon-slots'
import { normalizePartSearch } from './part-palette'

const machinegunLines = machinegunGroup.columns.map(({ key, ids }) =>
  key === 'MG20' ? ['part.weapon.weapon.aa.20mm.dd', ...ids] : ids)

const gunCounts = Array.from({ length: MAX_MAIN_GUN_BARRELS }, (_, i) => i + 1)

const tubeCounts = Array.from({ length: MAX_TORPEDO_TUBES }, (_, i) => i + 1)

export const adjustableMount = (part: HLGPartDefinition) => part.type === 'gun' || isTorpedoRack(part)

export function BarrelPicker({ slot, part, available, onChange, shortcuts = false }: {
  shortcuts?: boolean
  slot: WeaponSlotItem
  part: HLGPartDefinition
  available: HLGPartDefinition[]
  onChange: (part: HLGPartDefinition, barrels: number) => void
}) {
  const line = machinegunLines.find(ids => ids.includes(part.partId))
  if (!line && !adjustableMount(part)) return null
  const choices = line
    ? line.flatMap(id => {
        const model = HLG_PART_BY_ID[id]
        return model?.barrels ? [{ model, count: model.barrels }] : []
      })
    : (isTorpedoRack(part) ? tubeCounts : gunCounts).map(count => ({ model: part, count }))
  const current = slot.components[0]?.barrels ?? part.barrels ?? 1
  if (shortcuts) return <div className="sd-barrel-shortcuts" role="group" aria-label={`スロット${slot.slot + 1} 全${slot.count}基の連装数`}>
    連装数
    {choices.map(({ model, count }) => {
      const locked = !available.includes(model)
      return <button type="button" key={count} aria-pressed={current === count} disabled={locked}
        aria-label={barrelLabel(count)} title={barrelLabel(count) + (locked ? '（未開発）' : priceSuffix(model, count))}
        onClick={() => { if (count !== current) onChange(model, count) }}>
        {count === 1 ? '単' : count}<span>{count === 1 ? '装' : '連装'}</span>
      </button>
    })}
    全{slot.count}基
  </div>
  return <label className="sd-barrel-picker">
    <span>連装数</span>
    <select aria-label={`スロット${slot.slot + 1}の連装数（全${slot.count}基）`} value={current}
      onChange={event => {
        const choice = choices.find(item => item.count === Number(event.target.value))
        if (choice) onChange(choice.model, choice.count)
      }}>
      {choices.map(({ model, count }) => <option key={count} value={count} disabled={!available.includes(model)}>
        {barrelLabel(count)}{available.includes(model) ? priceSuffix(model, count) : '（未開発）'}
      </option>)}
    </select>
    全{slot.count}基
  </label>
}

export function barrelLabel(count: number) {
  return count === 1 ? '単装' : count + '連装'
}

export function refitName(part: HLGPartDefinition, barrels?: number) {
  return adjustableMount(part) ? part.name.replace(/(?:単装|[2-7]?連装)砲$/, '砲') + ' · ' + barrelLabel(mountCount(part, barrels)) : part.name
}

function priceSuffix(part: HLGPartDefinition, barrels?: number) {
  const price = armamentPrice(part, barrels)
  return price ? ` 単価 ${price.toLocaleString('ja-JP')}` : ''
}

export function ArmamentPrice({ part, barrels }: { part: HLGPartDefinition; barrels?: number }) {
  const label = priceSuffix(part, barrels)
  return label ? <small className="sd-unit-price">{label}</small> : null
}

function RefitStats({ part, barrels }: { part: HLGPartDefinition; barrels?: number }) {
  const config = researchWeapon(part)
  const shots = part.type ? salvoSize(part.type, barrels ?? part.barrels ?? 1) : 0
  const damage = (n: number) => config && [config.damageMin, config.damageMax].map(value => +(value * n).toFixed(1)).join('〜')
  const stats = config ? [
    ['攻撃力 / 発', damage(1)], ['一斉射 / 基', damage(shots)], ['射程', config.maxRange],
    [speedLabel(config), researchSpeed(part, config)], ['装填時間', +(config.cooldown / TICKS_PER_SECOND).toFixed(2) + '秒'],
  ] : [
    ...systemRows(partRatings(part.partId)).map(row => [row.label, row.bonus]),
    ['必要電力', part.requires?.power ?? 0],
  ]
  stats.push(['重量 / 基', mountedWeight(part, barrels) + ' t'])
  return <>
    <strong>{refitName(part, barrels)}<ArmamentPrice part={part} barrels={barrels} /></strong>
    {stats.map(([label, value]) => <span key={label}><small>{label}</small>{value}</span>)}
  </>
}

export function RefitDialog({ title, current, count, currentBarrels, choices, onApply, onAdd, onClose }: {
  title: string
  current: HLGPartDefinition | null
  count: number
  currentBarrels?: number
  choices: HLGPartDefinition[]
  onApply: (part: HLGPartDefinition | null, all?: boolean, barrels?: number) => string
  onAdd?: (part: HLGPartDefinition) => void
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const installed = current && adjustableMount(current) ? mountCount(current, currentBarrels) : undefined
  const rack = current && isTorpedoRack(current)
  const [guns, setGuns] = useState(current?.type === 'gun' ? installed : undefined)
  const [tubes, setTubes] = useState(rack ? installed : undefined)
  const barrels = rack ? tubes : guns
  const requested = (part: HLGPartDefinition) => isTorpedoRack(part) ? tubes : part.type === 'gun' ? guns : part.barrels
  useLayoutEffect(() => { dialog.current?.showModal() }, [])
  const apply = (part: HLGPartDefinition | null, all = false) => {
    const message = onApply(part, all, part ? requested(part) : undefined)
    if (message) setError(message)
    else dialog.current?.close()
  }
  const query = normalizePartSearch(search)
  const matches = choices.filter(part => part !== current && normalizePartSearch(part.name).includes(query))
  const changeCount = current && installed && barrels && barrels !== installed
  return (
    <dialog ref={dialog} className="sd-refit" aria-label={title} onClose={onClose}>
      <header><strong>{title}</strong><button type="button" onClick={() => dialog.current?.close()}>閉じる</button></header>
      {current && <div className="sd-refit-current">
        <strong>現在の装備 · {count}基</strong>
        {onAdd && <button type="button" className="sd-refit-add" onClick={() => { onAdd(current); dialog.current?.close() }}>同じ兵装を追加</button>}
        <button type="button" onClick={() => apply(null)}>1基外す</button>
        {count > 1 && <button type="button" onClick={() => apply(null, true)}>全{count}基外す</button>}
      </div>}
      {current && <div className="sd-refit-row sd-refit-installed"><RefitStats part={current} barrels={currentBarrels} /></div>}
      {choices.some(adjustableMount) && <div className="sd-refit-barrels">
        {choices.some(part => part.type === 'gun') && <label>主砲の砲身数 <select value={guns ?? 0} onChange={event => { setGuns(Number(event.target.value) || undefined); setError('') }}>
          {current?.type !== 'gun' && <option value={0}>標準</option>}
          {gunCounts.map(count => <option key={count} value={count}>{barrelLabel(count)}</option>)}
        </select></label>}
        {choices.some(isTorpedoRack) && <label>魚雷発射管の連装数 <select value={tubes ?? 0} onChange={event => { setTubes(Number(event.target.value) || undefined); setError('') }}>
          {!rack && <option value={0}>標準</option>}
          {tubeCounts.map(count => <option key={count} value={count}>{barrelLabel(count)}</option>)}
        </select></label>}
        {changeCount && <button type="button" onClick={() => apply(current)}>現在の{rack ? '魚雷発射管' : '主砲'}を{barrelLabel(barrels)}に変更</button>}
      </div>}
      {changeCount && <div className="sd-refit-row sd-refit-preview"><RefitStats part={current} barrels={barrels} /></div>}
      <label>{current ? current.type ? `同じ位置で${count}基を換装` : '1基を換装' : choices.some(part => part.type) ? '1基目は自動配置、続けて緑のマスに追加' : '1基を追加'}
        <input type="search" placeholder="装備名で検索" value={search} onChange={e => setSearch(e.target.value)} />
      </label>
      {error && <div role="alert">{error}</div>}
      <div className="sd-refit-options">
        {matches.map(part => <button className="sd-refit-row" type="button" key={part.partId} onClick={() => apply(part)}>
          <RefitStats part={part} barrels={requested(part)} />
        </button>)}
        {!matches.length && <span>候補がありません</span>}
      </div>
    </dialog>
  )
}
