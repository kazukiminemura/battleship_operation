import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { WeaponStudio } from '../game/rendering/weapon-studio'
import type { HLGPartDefinition } from './hlg-types'
import { weaponFromPart } from './gun-clearance'
import './WeaponPreview.css'

const Studio = createContext<{ studio: WeaponStudio; open: (part: HLGPartDefinition) => void } | null>(null)

export function WeaponPreviews({ children }: { children: ReactNode }) {
  const [studio] = useState(() => new WeaponStudio())
  const [part, open] = useState<HLGPartDefinition>()
  useEffect(() => () => studio.dispose(), [studio])
  return <Studio.Provider value={{ studio, open }}>
    {children}
    {part && <Viewer part={part} studio={studio} close={() => open(undefined)} />}
  </Studio.Provider>
}

export function WeaponPreview({ part }: { part: HLGPartDefinition }) {
  const { studio, open } = useContext(Studio)!
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const element = canvas.current!
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return
      observer.disconnect()
      studio.show(weaponFromPart(part), element)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [part, studio])
  return <button type="button" className="sd-weapon-preview" aria-label={'3Dで見る　' + part.name}
    data-preview={part.partId} aria-haspopup="dialog" onClick={() => open(part)}>
    <canvas ref={canvas} width="384" height="168" aria-hidden="true" />
    <span>3D ↗</span>
  </button>
}

function Viewer({ part, studio, close }: { part: HLGPartDefinition; studio: WeaponStudio; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const controls = useRef<ReturnType<WeaponStudio['show']>>(undefined)
  // Close the native dialog before React removes it so focus returns to the card.
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    controls.current = studio.show(weaponFromPart(part), canvas.current!, true)
    return () => {
      controls.current?.dispose()
      element.close()
    }
  }, [part, studio])
  return <dialog ref={dialog} className="sd-weapon-viewer" aria-label={'兵装3D　' + part.name}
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
