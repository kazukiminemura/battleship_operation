import { dockLabel } from '../game/ui/dock-transition'
import './StationNav.css'

export const stations = ([
  ['design', 'M3 16h26l-5 7H8z M10 16v-5h12v5 M14 11V6h4v5 M16 6V2 M2 27q4-3 7 0t7 0 7 0 7 0'],
  ['fleet', 'M16 3l4 10-4-2-4 2z M7 15l4 11-4-2-4 2z M25 15l4 11-4-2-4 2z M16 15v5m-2-2h4'],
  ['tech', 'M9 4h14 M12 4v9L4 26q-1 2 2 2h20q3 0 2-2l-8-13V4 M9 19h14 M14 23h1 M18 16h1'],
  ['sea', 'M3 7l8-3 10 4 8-3v20l-8 3-10-4-8 3z M11 4v20 M21 8v20 M6 20l2-4m5-2 4-3m6 3 4 4m0-4-4 4'],
] as const).map(([id, icon]) => [id, dockLabel(id), icon] as const)

export function portActionLabel(ready: boolean): string {
  return dockLabel(ready ? 'combat' : 'design')
}

export type Station = typeof stations[number][0]
export type Destination = Station | 'port'

interface Props {
  current: Station
  onSelect: (destination: Destination) => void
}

export function StationNav({ current, onSelect }: Props) {
  const icon = (path: string) => <svg viewBox="0 0 32 32" aria-hidden="true"><path d={path} /></svg>
  return <nav className="sd-stations" aria-label="施設移動">
    <button type="button" onClick={() => onSelect('port')}>{icon('M27 16H5m10-10L5 16l10 10')}母港へ</button>
    {stations.map(([id, title, path]) => current === id
      ? <h2 key={id} id="sd-station-title" aria-current="page" tabIndex={-1}>{icon(path)}{title}</h2>
      : <button key={id} type="button" onClick={() => onSelect(id)}>{icon(path)}{title}</button>)}
  </nav>
}
