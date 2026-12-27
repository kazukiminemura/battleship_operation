import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { auxiliaryPreview } from '../game/rendering/auxiliary-preview'
import { enginePreview } from '../game/rendering/engine-preview'
import { WeaponStudio, type StudioModel } from '../game/rendering/weapon-studio'
import { Group } from 'three'
import { PROTOTYPE_HULLS } from '../game/data/default-armament'
import { hullById } from '../game/data/hull-catalog'
import { addDesignedStructures } from '../game/rendering/designed-structures'
import { MATERIALS, shipFrame, weaponMount } from '../game/rendering/weapon-model'
import { hlgGridSpec, structureFootprint } from './hlg-grid'
import type { HLGPartDefinition } from './hlg-types'
import { weaponFromPart } from './gun-clearance'
import './WeaponPreview.css'

interface Preview extends StudioModel {
  name: string
}

const formats = {
  weapon: { label: '兵装', width: 384, height: 168 },
  equipment: { label: '艦船設備', width: 384, height: 312 },
  hull: { label: '船体', width: 640, height: 288 },
}

const Studio = createContext<{ studio: WeaponStudio; open: (part: Preview) => void } | null>(null)

export function WeaponPreviews({ children }: { children: ReactNode }) {
  const [studio] = useState(() => new WeaponStudio())
  const [preview, open] = useState<Preview>()
  useEffect(() => () => studio.dispose(), [studio])
  return <Studio.Provider value={{ studio, open }}>
    {children}
    {preview && <Viewer part={preview} studio={studio} close={() => open(undefined)} />}
  </Studio.Provider>
}

function buildModel(part: HLGPartDefinition) {
  if (part.category === 'weapon') return weaponMount(weaponFromPart(part)).mount
  if (part.category === 'aux') return auxiliaryPreview(part.seriesId ?? part.partId, part.partId)
  if (part.engineType) return enginePreview(part.engineType, part.partId)
  const hull = hullById.get(PROTOTYPE_HULLS[part.allowedShipClasses.at(-1)!])!
  const { profile, l, w, h } = shipFrame(hull)
  const model = new Group()
  // Show the equipment in isolation, including fittings normally hidden below deck.
  addDesignedStructures(model, [{
    instanceId: part.partId, partId: part.partId, name: part.name, category: part.category,
    rotation: 0, mount: { x: 0, y: 0 }, internal: false,
    footprint: structureFootprint(part, 0, hlgGridSpec(hull)),
  }], profile, l, w, h, MATERIALS)
  return model
}

export function WeaponPreview({ part }: { part: HLGPartDefinition }) {
  const preview = useMemo<Preview>(() => ({
    id: part.partId, name: part.name, kind: part.category === 'weapon' ? 'weapon' : 'equipment',
    build: () => buildModel(part),
  }), [part])
  return <ResearchPreview part={preview} />
}

export function ResearchPreview({ part }: { part: Preview }) {
  const { studio, open } = useContext(Studio)!
  const { width, height } = formats[part.kind]
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const element = canvas.current!
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return
      observer.disconnect()
      studio.show(part, element)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [part, studio])
  return <button type="button" className="sd-weapon-preview" aria-label={'3Dで見る　' + part.name}
    data-preview={part.id} data-equipment={part.kind === 'equipment' || undefined}
    aria-haspopup="dialog" onClick={() => open(part)}>
    <canvas ref={canvas} width={width} height={height} aria-hidden="true" />
    <span>3D ↗</span>
  </button>
}

function Viewer({ part, studio, close }: { part: Preview; studio: WeaponStudio; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const controls = useRef<ReturnType<WeaponStudio['show']>>(undefined)
  // Close the native dialog before React removes it so focus returns to the card.
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    controls.current = studio.show(part, canvas.current!, true)
    return () => {
      controls.current?.dispose()
      element.close()
    }
  }, [part, studio])
  return <dialog ref={dialog} className="sd-weapon-viewer" aria-label={formats[part.kind].label + '3D　' + part.name}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); close() }}>
    <div><strong>{part.name}</strong><button type="button" onClick={close}>閉じる</button></div>
    <canvas ref={canvas} width="1200" height="675" aria-label={part.name + 'の3Dモデル'} />
    <div>
      <span>ドラッグで回転・ホイール／ピンチで拡大縮小</span>
      <button type="button" onClick={() => controls.current?.rotate(-Math.PI / 6)}>左回転</button>
      <button type="button" onClick={() => controls.current?.rotate(Math.PI / 6)}>右回転</button>
      <button type="button" onClick={() => controls.current?.reset()}>視点を戻す</button>
    </div>
  </dialog>
}
