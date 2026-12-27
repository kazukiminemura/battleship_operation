import type { equipmentTreeIds } from '../game/campaign/equipment'
import './ResearchIcon.css'

// Original inline vector symbols, drawn on a 24-unit grid for the research menus.
const symbols = {
  forward: <path d="M2 20h20M5 20v-6h12v6M8 14V9h8v5M6 9V6h12v3zM12 6V2M18 12h5l-2-2m2 2-2 2" />,
  aft: <path d="M2 20h20M7 20v-6h12v6M9 14V9h8v5M7 9V6h12v3zM13 6V2M6 12H1l2-2m-2 2 2 2" />,
  equipment: <path d="M2 8h20v12H2zM8 8V4h8v4M2 13h8v2h4v-2h8" />,
  ships: <path d="M3 13l9-4 9 4-3 6-6-2-6 2zM6 11V6h12v5M10 6V3h4v3m-2 3v8M2 21l4 1 6-2 6 2 4-1" />,
  base: <path d="M9 3h6m-5 0v7l-7 9 1 2h16l1-2-7-9V3M7 14h10M10 18h1m3-2h1" />,
  target: <><circle cx="12" cy="12" r="8"/><path d="M1 12h6m10 0h6M12 1v6m0 10v6m0-11h.1"/></>,
  armor: <path d="M12 2l9 4-1 8q-2 5-8 8-6-3-8-8L3 6zM12 6v12M7 9l5-2 5 2" />,
  reload: <path d="M4 11a8 8 0 0 1 14-4l2 2m0-5v5h-5M20 13a8 8 0 0 1-14 4l-2-2m0 5v-5h5m1-1V9l2-2 2 2v5z" />,
  radar: <><circle cx="12" cy="12" r="9"/><path d="M12 12l8-8M6 12a6 6 0 0 0 11 3M7 7h.2M12 12h.2"/></>,
  lightning: <path d="M14 2 4 14h7l-1 8 10-13h-7z" />,
  torpedo: <g transform="rotate(-35 12 12)"><path d="M6 9h11q4 0 6 3-2 3-6 3H6l-4 2V7zM16 9v6M7 9v6M1 12h4"/></g>,
  missile: <path d="M6 14 15 5q3-2 7-3-1 4-3 7l-9 9zM10 10H5l-3 4h4m8 0v5l-4 3v-4m4-12 4 4M3 21l4-4" />,
  engine: <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/><path d="M12 10V4l4 2m-2 6h6l-2 4m-6-2v6l-4-2m2-6H4l2-4"/></>,
  defense: <path d="M4 20v-3a7 7 0 0 1 14 0v3zM2 21h19M10 10l6-8m-2 9 6-8M6 6V2M4 4h4" />,
  mine: <><circle cx="12" cy="12" r="7"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2M9 10l2-2"/></>,
  guided: <path d="M2 19h6l4-7 3 3 6-11m-6 1 6-1 1 6M2 15h3M3 22h7" />,
  sonar: <path d="M2 5q3 3 5 0 3 3 5 0 3 3 5 0 3 3 5 0M9 10q3 4 6 0M6 13q6 7 12 0M3 16q9 10 18 0" />,
  burst: <path d="M2 9h7m-5 4h5m-7 4h7m3-11h6l4 3-4 3h-6zm0 9h5l4 3-4 3h-5z" />,
  vls: <path d="M4 3h16v18H4zM4 9h16M4 15h16M12 3v18" />,
  laser: <path d="M2 17l6-6 5 5-6 6zM11 13 21 3M8 9l2-4m5 11 5-2M5 5l-2-2M19 19l2 2" />,
  atom: <>{[0,60,120].map(a => <ellipse key={a} cx="12" cy="12" rx="10" ry="4" transform={`rotate(${a} 12 12)`}/>)}<circle cx="12" cy="12" r="1"/></>,
  magnet: <path d="M4 4h5v10a3 3 0 0 0 6 0V4h5v10a8 8 0 0 1-16 0zM4 9h5m6 0h5" />,
  wave: <path d="M2 12h5l3-9 4 18 3-9h5M2 6l2 1M2 18l2-1M20 7l2-1M20 17l2 1" />,
  repair: <path d="M14 4a6 6 0 0 0-3 7l-9 8 3 3 8-9a6 6 0 0 0 8-7l-4 4-3-3 4-4z" />,
  shell: <path d="M8 20V9q0-4 4-7 4 3 4 7v11zM8 10h8M6 21h12" />,
  double: <path d="M3 21V9l3-5 3 5v12zM3 11h6m5 10V8l3-5 3 5v13zm0-11h6" />,
  walls: <path d="M2 6h20l-3 13H5zM8 6v13m8-13v13M2 10h20" />,
  destroyer: <path d="M1 14h12l10-2-4 6H5zM6 14v-3h3v3m2 0V9h4v4M13 9V5m4 7 4-3" />,
  lightCruiser: <path d="M1 14h13l9-2-4 6H5zM4 14v-4h2v4m2 0v-4h2v4m2 0V8h3v6M13 8V4m4 9v-2h2l3-2" />,
  cruiser: <path d="M1 14h11l11-2-4 7H5zM5 14V9h3v5m2 0V7h5v6M12 7V3m-2 2h5m1 7v-2h2l4-2" />,
  battleship: <path d="M1 14h22l-4 6H5zM3 14v-3h4v3M3 11 1 9m7 5V8h7v6M10 8V5h3v3m-2-3V2m6 12v-4h3v4m0-4 3-2" />,
}

function gun(count: number, length: number) {
  return <><path d="M2 20h19M4 17l1-6 4-3 5 1 3 8z" />
    {Array.from({ length: count }, (_, i) =>
      <path key={i} d={`M${13 + i} ${9 + i * 2.5}l${length} -${length * .76}`} />)}
  </>
}

const icons = { ...symbols, light: gun(1, 5), medium: gun(2, 6), heavy: gun(2, 8), long: gun(1, 9), super: gun(3, 8) }
export type IconName = keyof typeof icons

export const projectIcons = {
  artillery: ['light', 'medium', 'heavy', 'long', 'super'],
  defense: ['defense', 'burst', 'target', 'long', 'missile'],
  torpedo: ['mine', 'torpedo', 'guided', 'shell', 'sonar'],
  missile: ['burst', 'missile', 'sonar', 'guided', 'vls'],
  special: ['lightning', 'laser', 'magnet', 'atom', 'wave'],
  systems: ['radar', 'target', 'repair', 'reload', 'armor'],
} satisfies Partial<Record<typeof equipmentTreeIds[number], IconName[]>>

export function ResearchIcon({ name }: { name: IconName }) {
  return <svg aria-hidden="true" focusable="false" className="sd-research-icon" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {icons[name]}
  </svg>
}
