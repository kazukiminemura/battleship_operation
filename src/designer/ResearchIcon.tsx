import { insignia } from './StationNav'
import './ResearchIcon.css'

// Steel silhouettes and a second, family-specific accent share the combat HUD's 32-unit grid.
function symbol(steel: string, accent: string) {
  return <><path fill="#ffcf70" d={steel} /><path fill="currentColor" d={accent} /></>
}

const bridge = symbol(
  'M2 28v-4h3V14h13v10h3v4zM3 7h7V2h3v5h7v5H3z',
  'M23 9l9 8-9 8v-5h-8v-6h8z',
)

const icons = {
  forward: bridge,
  aft: <g transform="translate(32 0) scale(-1 1)">{bridge}</g>,
  equipment: symbol('M2 8h28v8H2zM9 8V3h14v5h-4V6h-6v2zM2 19h28v9H2z', 'M11 13h10v9H11z'),
  ships: insignia.design,
  base: insignia.tech,
  fleet: insignia.fleet,
  relic: symbol('M1 12l7-9h16l7 9h-5l-4-5H10l-4 5zm0 2h6l9 16zm24 0h6L16 30z', 'M10 14h12l-6 16zm1-3 5-7 5 7z'),
  target: symbol('M16 3a13 13 0 1 0 0 26 13 13 0 1 0 0-26m0 4a9 9 0 1 1 0 18 9 9 0 1 1 0-18', 'M14 0h4v10h-4zm0 22h4v10h-4zM0 14h10v4H0zm22 0h10v4H22zm-8 0h4v4h-4z'),
  armor: symbol('M16 1 3 6v8q0 10 13 17 13-7 13-17V6zm0 4 9 4v5q0 7-9 12-9-5-9-12V9z', 'M16 7l7 3v4q0 6-7 10z'),
  reload: symbol('M2 15A14 14 0 0 1 26 6l4-4v11H19l4-4A10 10 0 0 0 6 15zm28 2A14 14 0 0 1 6 26l-4 4V19h11l-4 4a10 10 0 0 0 17-6z', 'M12 22V13l4-5 4 5v9z'),
  radar: symbol('M16 2a14 14 0 1 0 0 28 14 14 0 1 0 0-28m0 3a11 11 0 1 1 0 22 11 11 0 1 1 0-22', 'M16 16V6q10 0 10 10zm-8 2h4v4H8zm4-6h5v5h-5z'),
  lightning: symbol('M9 2h11L14 13h-4l4-8H9zM3 20l5-10h4L9 17h7l-1 3z', 'M20 2 11 16h7l-6 15 17-19h-9l5-10z'),
  torpedo: <g transform="rotate(-38 16 16)">{symbol('M6 11h16v10H6l-5 3V8z', 'M24 11q7 0 9 5-2 5-9 5zM-1 14h9v4h-9z')}</g>,
  missile: symbol('M7 18 20 5l7 7-13 13zM5 14H0l6-6h5zm13 13v5l6-6v-5z', 'M22 4l9-3-3 9zM6 21l5 5-10 5z'),
  engine: <>{[0, 90, 180, 270].map(angle =>
    <path key={angle} transform={`rotate(${angle} 16 16)`} fill="#ffcf70" d="M13 11Q7 1 18 1q10 1 2 6l-3 4z" />)}
    <circle cx="16" cy="16" r="4" fill="currentColor" /></>,
  defense: symbol('M3 24a10 10 0 0 1 20 0zM1 26h25v4H1z', 'M11 14 19 1l3 2-7 12zm6 1L27 3l3 3-10 12zM4 2h3v3h3v3H7v3H4V8H1V5h3z'),
  guided: symbol('M1 26h8l6-10 4 5 7-11-3-2-5 7-4-6-8 13H1z', 'M16 5 31 1l-2 15z'),
  sonar: symbol('M1 3q5 5 10 0 5 5 10 0 5 5 10 0v5q-5 4-10 0-5 4-10 0-5 4-10 0z', 'M10 12q6 8 12 0l3 3q-9 11-18 0zm-6 6q12 15 24 0l3 3Q16 40 1 21z'),
  burst: symbol('M12 5h13l6 4-6 4H12zM8 18h13l6 4-6 4H8z', 'M1 7h9v4H1zm0 13h5v4H1z'),
  shell: symbol('M10 24V10l6-9 6 9v14z', 'M8 26h16v4H8zm2-15h12v4H10z'),
  double: symbol('M3 24V11l5-8 5 8v13zm16 0V11l5-8 5 8v13z', 'M2 26h12v4H2zm16 0h12v4H18zM3 11h10v4H3zm16 0h10v4H19z'),
  walls: symbol('M1 5h30v5H1zm1 7h6v15H6zm22 0h6l-4 15h-2z', 'M11 12h10v15H11z'),
  destroyer: symbol('M1 18h17l13-3-5 8H5z', 'M7 16v-4h4v4zm7 0V9h2V5h2v4h3v6z'),
  lightCruiser: symbol('M1 18h17l13-2-5 9H5z', 'M4 16V9h4v7zm6 0V9h4v7zm6 0V8h2V4h2v4h2v7zm8-2v-3l6-3v3z'),
  cruiser: symbol('M1 18h30l-5 9H5zM4 16V9h5v7z', 'M12 16V7h3V2h3v5h3v9zm11 0v-5l8-4v4l-5 2v3z'),
  battleship: symbol('M1 19h30l-5 9H5zM10 17V9h3V5h2V1h3v4h2v4h2v8z', 'M3 17v-4l-3-2V7l8 4v6zm21 0v-6l8-4v4l-3 2v4z'),
  light: symbol('M4 24v-8l5-4h6l5 12zM2 26h21v3H2z', 'M15 13 26 6l2 4-11 7z'),
  medium: symbol('M3 24v-9l5-4h7l6 13zM1 26h23v3H1z', 'M15 12 26 4l2 3-11 8zm3 6 11-8 2 3-11 8z'),
  heavy: symbol('M2 24V12l5-4h8l7 16zM1 26h25v4H1z', 'M15 9 26 2l3 4-12 8zm4 9 10-7 3 4-11 8z'),
  long: symbol('M2 24v-7l5-4h5l5 11zM1 26h20v3H1z', 'M12 14 29 1l3 4-18 14z'),
  super: symbol('M1 24V11l4-4h7l9 17zM1 26h23v4H1z', 'M12 8 23 1l2 3-11 8zm3 6 11-7 2 3-11 8zm4 6 11-7 2 3-11 8z'),
}

export type IconName = keyof typeof icons

export function ResearchIcon({ name }: { name: IconName }) {
  return <svg aria-hidden="true" focusable="false" className="sd-research-icon" viewBox="0 0 32 32" fill="#ffcf70" fillRule="evenodd">
    {icons[name]}
  </svg>
}
