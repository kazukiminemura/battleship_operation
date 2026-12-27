import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import type { PlayerShipType } from '../game/data/masterdata'
import { prototypeFamilies, shipProjectOrder, shipProjects } from '../game/campaign/ship-research'
import { LIGHT_CRUISER_ID } from '../game/data/default-armament'
import { HullStats } from './HullStats'
import './ShipPicker.css'

type Choice = { type: PlayerShipType; hulls: HullCatalogEntry[] }
type Props = { choices: Choice[]; current: HullCatalogEntry; onSelect: (id: string) => void }

// Combat classes share equipment, but carriers and submarines have their own design branches.
function groupHulls(choices: Choice[]) {
  // Reserve prototype order without changing the order in saved designs.
  const families = new Map<string, Map<string, HullCatalogEntry[]>>(prototypeFamilies.map(name => [name, new Map()]))
  for (const { hulls } of choices) {
    for (const hull of hulls) {
      const project = hull.templateId === LIGHT_CRUISER_ID ? 'lightCruiser' : hull.shipType
      const family = hull.national?.family ?? shipProjects[project].name
      const country = hull.national?.country ?? '標準・特別艦'
      const countries = families.get(family) ?? new Map<string, HullCatalogEntry[]>()
      const ships = countries.get(country) ?? []
      ships.push(hull)
      countries.set(country, ships)
      families.set(family, countries)
    }
  }
  return families
}

export function ShipPicker(props: Props) {
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" className="sd-ship-picker" aria-label="艦船選択" aria-haspopup="dialog"
      aria-description={props.current.name} value={props.current.templateId} onClick={() => setOpen(true)}>
      艦船選択 <strong>{props.current.name}</strong> ▾
    </button>
    {open && createPortal(<HullDialog {...props} onClose={() => setOpen(false)} />, document.body)}
  </>
}

function HullDialog({ choices, current, onSelect, onClose }: Props & { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const families = groupHulls(choices)
  useEffect(() => {
    const panel = dialog.current!
    panel.showModal()
    panel.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus()
  }, [])

  return <dialog className="sd-hull-tree" ref={dialog} aria-label="母体艦を選択" onClose={onClose}
    onClick={event => { if (event.target === event.currentTarget) dialog.current?.close() }}>
    <header>
      <div><h2>母体艦を選択</h2><span>設計中　{current.name}</span></div>
      <button type="button" onClick={() => dialog.current?.close()}>閉じる</button>
    </header>
    <div className="sd-hull-branches">
      {[...families].map(([family, countries]) => {
        if (!countries.size) return null
        const ships = [...countries.values()].flat()
        return <details key={family} open={ships.includes(current)}>
          <summary>{family}<small>{ships.length}隻</small></summary>
          {[...countries].map(([country, items]) =>
            <details key={country} open={items.includes(current) || countries.size === 1}>
              <summary>{country}<small>{items.length}隻</small></summary>
              {items.map(item => <button key={item.templateId} type="button" data-hull-id={item.templateId}
                aria-pressed={item === current} onClick={() => {
                  dialog.current?.close()
                  onSelect(item.templateId)
                }}>
                <strong>{item.name}</strong>
                {item === current && <small>選択中</small>}
                <HullStats hull={item} />
              </button>)}
            </details>)}
        </details>
      })}
      {shipProjectOrder.filter(type => !families.get(shipProjects[type].name)?.size).map(type =>
        <button type="button" key={type} data-locked-class={type} disabled>
          {shipProjects[type].name}<small>艦種開発で解禁</small>
        </button>)}
    </div>
  </dialog>
}
