import type { ReactNode } from 'react'
import { mountCount, mountedWeight, type HLGPartDefinition } from './hlg-system'
import { MAX_WEAPON_SLOTS } from '../game/simulation/types'
import { adjustableMount, barrelLabel, refitName, ArmamentPrice } from './WeaponRefit'
import type { WeaponSlotItem } from './weapon-slots'

export function GroupedLoadoutPanel({
  auxiliaryCards,
  weaponSlots,
  selectedPartId,
  onSelect,
  onAdd,
  onRemove,
}: {
  auxiliaryCards: ReactNode[]
  weaponSlots: WeaponSlotItem[]
  selectedPartId: string | null
  onSelect: (slotIndex: number) => void
  onAdd: (slotIndex: number) => void
  onRemove: (slotIndex: number) => void
}) {
  const armaments = weaponSlots
    .filter((slot): slot is WeaponSlotItem & { part: HLGPartDefinition } => !!slot.part)
    .sort((a, b) => loadoutGroupSort(a.part) - loadoutGroupSort(b.part) || a.slot - b.slot)
  return (
    <section className="sd-loadout-panel">
      <div className="sd-loadout-groups">
        <GroupedLoadoutColumn title="兵装" groups={armaments} selectedPartId={selectedPartId} onSelect={onSelect} onAdd={onAdd} onRemove={onRemove} />
        <div className="sd-loadout-group-column">
          <div className="sd-loadout-group-title">補助兵装</div>
          {auxiliaryCards.length ? auxiliaryCards : <div className="sd-loadout-group-empty">未装備</div>}
        </div>
      </div>
    </section>
  )
}

export function WeaponSlotStrip({
  shortcuts,
  slots,
  selectedWeaponSlot,
  onSelect,
}: {
  shortcuts: boolean
  slots: WeaponSlotItem[]
  selectedWeaponSlot: number | null
  onSelect: (slotIndex: number) => void
}) {
  const used = slots.filter(slot => !!slot.part).length
  return (
    <div className="sd-loadout-slots">
      <div className="sd-loadout-slots-title">兵装スロット {used}/{MAX_WEAPON_SLOTS} <small>{shortcuts ? 'クリック・1〜8キーで換装' : '選んで換装・追加'}</small>
      </div>
      <div className="sd-loadout-slot-grid">
        {slots.map((part, index) => {
          const selected = selectedWeaponSlot === index
          return (
            <button
              key={index}
              className={`sd-loadout-slot-cell${part.part ? ' sd-loadout-slot-cell--filled' : ''}${selected ? ' sd-loadout-slot-cell--selected' : ''}`}
              type="button"
              onClick={() => onSelect(index)}
              aria-pressed={selected}
              aria-keyshortcuts={shortcuts ? String(index + 1) : undefined}
              aria-haspopup="dialog"
              title={part.part ? `${refitName(part.part, part.components[0]?.barrels)} ×${part.count}` : undefined}
              aria-label={`兵装スロット${index + 1}${part.part ? ` ${part.part.name}` : ' 空'}`}
            >
              <span className="sd-loadout-slot-index">{index + 1}</span>
              <span className="sd-loadout-slot-name">{part.part ? shortSlotPartName(part.part) + (adjustableMount(part.part) ? ' ' + barrelLabel(mountCount(part.part, part.components[0]?.barrels)) : '') : '空'}</span>
              {part.part && <span>×{part.count}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function GroupedLoadoutColumn({
  title,
  groups,
  selectedPartId,
  onSelect,
  onAdd,
  onRemove,
}: {
  title: string
  groups: (WeaponSlotItem & { part: HLGPartDefinition })[]
  selectedPartId: string | null
  onSelect: (slotIndex: number) => void
  onAdd: (slotIndex: number) => void
  onRemove: (slotIndex: number) => void
}) {
  return (
    <div className="sd-loadout-group-column">
      <div className="sd-loadout-group-title">{title}</div>
      {groups.length === 0 ? (
        <div className="sd-loadout-group-empty">未配置</div>
      ) : groups.map(group => (
        <div
          key={`${group.slot}:${group.part.partId}`}
          className={`sd-loadout-group-row${group.part.partId === selectedPartId ? ' sd-loadout-group-row--selected' : ''}`}
          role="button"
          tabIndex={0}
          onClick={() => onSelect(group.slot)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              onSelect(group.slot)
            }
          }}
        >
          <div className="sd-loadout-group-main">
            <span className="sd-loadout-group-name">{refitName(group.part, group.components[0]?.barrels)}</span>
            <span className="sd-loadout-group-meta">
              {group.part.footprint.w}x{group.part.footprint.h}
              {group.part.weight ? ` / ${mountedWeight(group.part, group.components[0]?.barrels)}t` : ''}
              <ArmamentPrice part={group.part} barrels={group.components[0]?.barrels} />
            </span>
          </div>
          <div className="sd-loadout-group-count">S{group.slot + 1} / {group.count}基</div>
          <div className="sd-loadout-group-actions">
            <button
              className="sd-loadout-group-btn"
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                onRemove(group.slot)
              }}
              aria-label={`${group.part.name}を減らす`}
            >
              -
            </button>
            <button
              className="sd-loadout-group-btn"
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                onAdd(group.slot)
              }}
              data-placement-action=""
              aria-label={`${group.part.name}を増やす`}
            >
              +
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}

function loadoutGroupSort(part: HLGPartDefinition): number {
  if (part.type === 'gun') return 10
  if (part.type === 'torpedo') return 20
  if (part.type === 'missile') return 30
  if (part.type === 'secondary') return 40
  if (part.type === 'aa') return 50
  return 60
}

function shortSlotPartName(part: HLGPartDefinition): string {
  return part.name
    .replace('連装砲', '連砲')
    .replace('重砲', '重')
    .replace('速射副砲', '速副')
    .replace('対空砲', '対空')
    .replace('ミサイル', 'MSL')
    .split(/[ (（]/)[0]!
}
