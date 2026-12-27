import type { HLGPartDefinition } from './hlg-system'
import { barrelPitch } from '../game/rendering/barrel-layout'
import { bridgeShape } from '../game/data/bridge-shape'
import { NationalBridgeElevation, NationalBridgePlan } from './NationalBridgeDrawing'

/** Orthographic ship fittings: left is forward, coordinates stay in their mount footprint. */
export function TurretPlan({ barrels, light }: { barrels: number; light: boolean }) {
  return <>
    <path className="sd-fitting-outline" d={light
      ? 'M12 32Q17 15 38 13H65Q88 16 92 35V65Q88 84 65 87H38Q17 85 12 68Z'
      : 'M12 31L28 17H72L94 30V70L72 83H28L12 69Z'} />
    <g className="sd-drawing-detail">
      <path d="M31 17A35 40 0 0 1 83 24M31 83A35 40 0 0 0 83 76M28 22L23 34V66L28 78M28 23H70L87 33V67L70 77H28" />
      <path d="M23 34L36 40H73L87 33M23 66L36 60H73L87 67M73 40V60M36 40V60" />
      <path d="M55 25H69V34H55ZM58 27H66M58 30H66M53 68H74M53 72H74" />
      <path d="M65 18V9H72V18M65 82V91H72V82M64 11H73M64 89H73" />
      <path d="M88 39H91M88 45H91M88 51H91M88 57H91M88 63H91" />
      {barrels > 1 && <path d="M40 46H62V55H40ZM43 48H59V53H43Z" />}
    </g>
    {Array.from({ length: barrels }, (_, i) => {
      const y = 50 + (i - (barrels - 1) / 2) * barrelPitch(barrels, 68, 18)
      return <g key={i}><path d={`M12 ${y - 4}H22V${y + 4}H12M15 ${y - 3}V${y + 3}`} /><path className="sd-drawing-detail" d={`M23 ${y - 5}q8 5 0 10`} /></g>
    })}
  </>
}

export function TurretElevation({ light }: { light: boolean }) {
  return <>
    <path d="M23 89V98H80V89M18 89H88M22 94H84" />
    <path className="sd-fitting-outline" d={light
      ? 'M12 74L17 36Q21 21 40 18H68L89 34V81L78 89H23Z'
      : 'M12 75L20 32L39 17H69L93 36V78L83 88H24Z'} />
    <path d="M20 32L39 40H78L93 36M39 40V78M24 80H86M12 24H25V39H12Z" />
    <g className="sd-drawing-detail"><path d="M48 19V14H64V19M51 15H62M60 49H81V54H60ZM61 62H82M61 66H82M61 70H82M30 84V88M72 84V88" /><path d="M43 30H68M43 33H68" /></g>
  </>
}

export function BridgePlan({ part }: { part: HLGPartDefinition }) {
  const shape = bridgeShape(part.partId)
  return shape ? <NationalBridgePlan shape={shape} /> : null
}

export function BridgeElevation({ part }: { part: HLGPartDefinition }) {
  const shape = bridgeShape(part.partId)
  return shape ? <NationalBridgeElevation shape={shape} /> : null
}

export function MachineryPlan({ turbine }: { turbine: boolean }) {
  return turbine ? <>
    <path className="sd-fitting-outline" d="M7 38L18 25H39L48 35V65L39 75H18L7 62ZM52 30L60 17H75L86 31V69L75 83H60L52 70Z" />
    <path d="M3 50H97M46 44H54V56H46M86 37H96V63H86M11 82H84M11 18H84" />
    <g className="sd-drawing-detail"><path d="M18 27V73M25 27V73M32 27V73M39 30V70M60 21V79M66 19V81M72 19V81M78 24V76M11 21V30M11 70V79M83 21V30M83 70V79M89 41V59M93 41V59" /></g>
  </> : <>
    <path className="sd-fitting-outline" d="M12 17H87V83H12Z" /><path d="M16 26Q5 26 5 36V64Q5 74 16 74M83 26Q95 26 95 36V64Q95 74 83 74" />
    {[32, 68].map(y => <g key={y}><path d={`M20 ${y - 10}H78Q86 ${y - 10} 86 ${y}T78 ${y + 10}H20Q12 ${y + 10} 12 ${y}T20 ${y - 10}Z`} /><path className="sd-drawing-detail" d={`M24 ${y - 8}v16m10-16v16m10-16v16m10-16v16m10-16v16m10-16v16`} /></g>)}
    <path d="M20 50H81M30 42V58M68 42V58M30 17V9H65V17M30 83V91H65V83" />
  </>
}

export function TurbineElevation() {
  return <>
    <path d="M5 91H94V99H5ZM14 85V91M35 85V91M60 85V91M79 85V91" />
    <path className="sd-fitting-outline" d="M8 80V44Q8 29 21 26H32Q44 29 44 44V80ZM53 80V33Q53 17 65 14H73Q85 17 85 33V80Z" />
    <path d="M2 61H98M44 54H53V68H44M85 44H95V79H85" />
    <g className="sd-drawing-detail"><path d="M16 31V78M23 28V78M30 28V78M37 33V78M60 21V78M67 17V78M74 19V78M81 25V78M89 48V75M92 48V75M8 49H44M53 41H85" /></g>
  </>
}
