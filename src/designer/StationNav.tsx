import type { ReactNode } from 'react'
import anchor from '../game/ui/anchor.svg'
import { dockLabel } from '../game/ui/dock-transition'
import './StationNav.css'

export const stations = (['design', 'fleet', 'tech', 'sea'] as const).map(id => [id, dockLabel(id)] as const)

export function portActionLabel(ready: boolean): string {
  return dockLabel(ready ? 'combat' : 'design')
}

export type Station = typeof stations[number][0]
export type Destination = Station | 'port'

export function symbol(gold: string, highlight: string) {
  return <><path d={gold} /><path fill="currentColor" d={highlight} /></>
}

export function menuIcon(content: ReactNode, className?: string) {
  return <svg className={className} viewBox="0 0 32 32" aria-hidden="true" focusable="false"
    fill="#ffcf70" color="#fff1c4" fillRule="evenodd">{content}</svg>
}

export const insignia = {
  port: <image href={anchor} width="32" height="32" />,
  design: symbol('M14.5 2h3v4H23v3h-2v3l-5-2-5 2V9H9V6h5.5zM2 18l13-5v14L6 24z', 'M30 18l-13-5v14l9-3zM3 26l10 3H5zm26 0-10 3h8z'),
  fleet: symbol('M7 14l6 15-6-3-6 3zm18 0 6 15-6-3-6 3z', 'M16 2l7 17-7-4-7 4zm0 16 4 3-4 3-4-3z'),
  tech: symbol('M9 3h14v3h-2v6l8 13q2 4-3 4H6q-5 0-3-4l8-13V6H9zm5 3v7L6 26h20l-8-13V6z', 'M12 19q4-3 8 0l4 7H8zm2-5a1.5 1.5 0 1 1 3 0 1.5 1.5 0 0 1-3 0'),
  sea: symbol('M2 16a14 14 0 1 1 28 0 14 14 0 0 1-28 0m3 0a11 11 0 1 0 22 0 11 11 0 0 0-22 0M9 23l4-10 6 6z', 'M23 9l-4 10-6-6z'),
}

export function StationIcon({ name }: { name: Destination }) {
  return menuIcon(insignia[name])
}

interface Props {
  current: Station
  onSelect: (destination: Destination) => void
}

export function StationNav({ current, onSelect }: Props) {
  return <nav className="sd-stations" aria-label="施設移動">
    <button type="button" onClick={() => onSelect('port')}><StationIcon name="port" />母港へ</button>
    {stations.map(([id, title]) => current === id
      ? <h2 key={id} id="sd-station-title" aria-current="page" tabIndex={-1}><StationIcon name={id} />{title}</h2>
      : <button key={id} type="button" onClick={() => onSelect(id)}><StationIcon name={id} />{title}</button>)}
  </nav>
}
