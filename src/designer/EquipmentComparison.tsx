import { createContext, useContext, useRef, useState, type ReactNode } from 'react'
import { bridgeShape } from '../game/data/bridge-shape'
import { HLG_PART_BY_ID, type HLGDesign, type HLGPartDefinition } from './hlg-system'
import { refitLine } from './refit-series'
import { refitName } from './WeaponRefit'
import { weaponSlotItems } from './weapon-slots'
import { focusResearchCard } from './research-navigation'

type Installed = { part: HLGPartDefinition; barrels?: number }
const InstalledContext = createContext<Map<string, Installed>>(new Map())

function category(part: HLGPartDefinition) {
  if (part.type) return 'weapon'
  if (part.category === 'bridge') return bridgeShape(part.partId)?.rear ? 'rear' : 'front'
  if (part.category === 'aux') return part.seriesId ?? part.partId
  return part.engineType ?? part.category
}

export function useInstalled(part: HLGPartDefinition) {
  return useContext(InstalledContext).get(category(part))
}

export function EquipmentComparison({ design, family, children }: {
  design: HLGDesign; family: string; children: ReactNode
}) {
  const last = useRef<HTMLElement | null>(null)
  function jump(button: HTMLButtonElement) {
    const tree = button.closest('.sd-tech')!
    const candidates = Array.from(tree.querySelectorAll<HTMLElement>('[data-candidate="true"]'))
    const index = last.current ? candidates.indexOf(last.current) : -1
    const card = candidates[index + 1] ?? candidates[0]
    if (!card) return
    last.current = card
    focusResearchCard(card)
  }
  const [slot, setSlot] = useState<number>()
  const installed = new Map<string, Installed>()
  const weapons = family !== 'systems' && family !== 'aux'
  const options = weapons ? weaponSlotItems(design).flatMap(item => {
    if (!item.part) return []
    const line = refitLine(item.part)?.series.split('.')[0]
    return [{ slot: item.slot, part: item.part, barrels: item.components[0]?.barrels,
      family: line === 'gun' ? 'artillery' : line }]
  }) : []
  const selected = options.find(item => item.slot === slot) ?? options.find(item => item.family === family)
  if (selected) installed.set('weapon', selected)
  for (const component of design.components) {
    const part = HLG_PART_BY_ID[component.partId]
    if (!part || part.type) continue
    const key = category(part)
    if (!installed.has(key)) installed.set(key, { part })
  }
  return <InstalledContext.Provider value={installed}>
    <div className="sd-research-compare">
      <button type="button" onClick={event => jump(event.currentTarget)}>次の開発候補へ</button>
      {weapons && <label>比較する装備 <select value={selected?.slot ?? ''}
        onChange={event => setSlot(Number(event.target.value))}>
        {!selected && <option disabled value="">同系統の装備なし</option>}
        {options.map(item => <option key={item.slot} value={item.slot}>
          {item.slot + 1}　{refitName(item.part, item.barrels)}
        </option>)}
      </select></label>}
      <span>現在の装備との差　<strong>緑は改善</strong>・<strong>赤は悪化</strong>　±は数値の増減</span>
    </div>
    {children}
  </InstalledContext.Provider>
}
