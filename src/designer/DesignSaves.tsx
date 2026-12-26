import { useImperativeHandle, useRef, useState, type RefObject } from 'react'
import type { CampaignProgress } from '../game/campaign/progress'
import { hullById } from '../game/data/hull-catalog'
import { DESIGN_SAVE_SLOTS, inspectDesignSlot, saveDesign, type DesignSaveSlot, type DesignSlotInfo } from './data'
import { neededResearch } from './equipment-access'
import type { HLGDesign } from './hlg-system'
import type { armamentQuote } from './armament-cost'
import './DesignSaves.css'

interface Props {
  design: HLGDesign
  progress: CampaignProgress
  slot: DesignSaveSlot
  onSlot: (slot: DesignSaveSlot) => void
  onLoad: (design: HLGDesign) => void
  quote: ReturnType<typeof armamentQuote>
  onDeploy: () => string | undefined
  onMessage: (message: string) => void
  deployRequest: RefObject<(() => void) | null>
}

type View = 'manage' | 'overwrite' | 'deploy' | 'purchase'

export function DesignSaves({ design, progress, quote, slot, onSlot, onLoad, onDeploy, onMessage, deployRequest }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const [slots, setSlots] = useState<DesignSlotInfo[]>([])
  const [view, setView] = useState<View>('manage')
  const [selected, setSelected] = useState(slot)
  const [error, setError] = useState('')
  const target = slots.find(item => item.slot === selected)
  const current = hullById.get(design.hullTemplateId)!.name
  const deploying = view === 'deploy' || view === 'purchase'
  const paying = deploying && quote.total > 0
  const balance = progress.credits - quote.total

  function open(view: View, items: DesignSlotInfo[], message = '') {
    setSelected(slot)
    setSlots(items)
    setError(message)
    setView(view)
    dialog.current?.showModal()
    if (view !== 'manage') cancel.current?.focus()
  }

  function depart() {
    if (balance < 0) return
    const failure = onDeploy()
    if (failure) setError(failure)
    else dialog.current?.close()
  }

  function write(item: DesignSlotInfo, deploy: boolean) {
    if (item.blocked) return
    if (!saveDesign(design, item.slot, progress, undefined, item.raw)) {
      const message = '保存できませんでした。保存領域と最新の保存枠を確認してください。'
      if (deploy) open('deploy', [item], message)
      else setError(message)
      return
    }
    if (deploy) depart()
    else {
      dialog.current?.close()
      onSlot(item.slot)
      onMessage(`保存枠 ${item.slot} に ${current} を保存しました`)
    }
  }

  useImperativeHandle(deployRequest, () => () => {
    const item = inspectDesignSlot(slot, progress)
    const unchanged = item.raw === JSON.stringify({ design }) || JSON.stringify(item.design) === JSON.stringify(design)
    if (balance < 0 || (quote.total && !item.blocked && (item.raw === null || unchanged))) return open('purchase', [item])
    if (item.blocked) return open('deploy', [item])
    if (item.raw === null) return write(item, true)
    if (unchanged) return depart()
    const old = item.design
    if (old?.components.some(c => neededResearch(c.partId, old.shipClass, progress))) {
      item.blocked = '未開発の部品を含む設計図を保護しています'
    }
    open('deploy', [item])
  })

  return <>
    <button type="button" className="sd-btn sd-saves-open" aria-haspopup="dialog"
      onClick={() => open('manage', DESIGN_SAVE_SLOTS.map(id => inspectDesignSlot(id, progress)))}>設計図管理</button>
    <dialog className="sd-saves" aria-labelledby="sd-saves-heading" ref={dialog}
      onKeyDown={event => event.stopPropagation()}>
      <h2 id="sd-saves-heading">{view === 'manage' ? '設計図管理' :
        paying ? '兵装購入の確認' :
        error || target?.blocked ? '設計図を保存できません' : '設計図を上書きしますか？'}</h2>
      <p>編集中　<strong>{current}</strong>　装備 {design.components.length} 基</p>
      {view === 'manage' ? <>
        <div className="sd-saves-list">
          {slots.map(item => <button type="button" key={item.slot} aria-pressed={selected === item.slot}
            aria-label={`保存枠 ${item.slot}`} aria-describedby={`sd-save-desc-${item.slot}`}
            onClick={() => { setSelected(item.slot); setError('') }}>
            保存枠 {item.slot}{slot === item.slot && ' ・ 使用中'}
            <span id={`sd-save-desc-${item.slot}`}><b>{item.name}</b>
              {item.design && `装備 ${item.design.components.length} 基`}{item.blocked && '保護中'}
            </span>
          </button>)}
        </div>
        <p>出撃時の保存先　<strong>保存枠 {slot}</strong><br />保存・読込で切り替わります。</p>
      </> : view !== 'purchase' && target && <>
        <p className="sd-saves-target">保存枠 {target.slot}　<strong>{target.name}</strong>
          {target.design && `　装備 ${target.design.components.length} 基`}</p>
        {!error && !target.blocked && <p>この枠の設計図を編集中の内容で置き換えます。元には戻せません。</p>}
      </>}
      {paying && <>
        <p>標準装備・購入済みの分を除いた明細です。購入後は何度でも付け直せます。</p>
        <ul className="sd-invoice">{quote.items.map(item => <li key={item.id}>
          <span>{item.name} × {item.count}</span><b>{(item.price * item.count).toLocaleString()}</b>
        </li>)}</ul>
        <p>資金 {progress.credits.toLocaleString()}　装備費 <strong>{quote.total.toLocaleString()}</strong></p>
        {balance < 0 ? <p role="alert">資金不足　あと {(-balance).toLocaleString()} 必要です。兵装を減らすか、初期化で標準設計に戻してください。</p>
          : <p>購入後の資金　<strong>{balance.toLocaleString()}</strong></p>}
      </>}
      {(error || target?.blocked) && <p role="alert">{error || target?.blocked}</p>}
      <div className="sd-saves-actions">
        <button type="button" ref={cancel} onClick={() => {
          if (view === 'overwrite') { setView('manage'); setError('') }
          else dialog.current?.close()
        }}>{view === 'manage' ? '閉じる' : 'キャンセル'}</button>
        {view === 'manage' && <>
          <button type="button" disabled={!target?.design} onClick={() => {
            if (!target?.design) return
            dialog.current?.close()
            onSlot(target.slot)
            onLoad(target.design)
            onMessage(`保存枠 ${target.slot} から ${target.name} を読み込みました`)
          }}>読込</button>
          <button type="button" className="save" disabled={!target || !!target.blocked}
            onClick={() => {
              if (!target) return
              if (target.raw === null) return write(target, false)
              setView('overwrite')
              cancel.current?.focus()
            }}>保存</button>
        </>}
        {view === 'purchase' && target && balance >= 0 &&
          <button type="button" className="save" onClick={() => target.raw === null ? write(target, true) : depart()}>購入して出撃</button>}
        {view === 'deploy' && <button type="button" onClick={depart}>{paying ? '保存せず購入して出撃' : '保存せず出撃'}</button>}
        {(view === 'deploy' || view === 'overwrite') && target && !target.blocked && !error &&
          <button type="button" className="overwrite" onClick={() => write(target, deploying)}>
            {paying ? '上書き・購入して出撃' : deploying ? '上書きして出撃' : '上書き保存'}
          </button>}
      </div>
    </dialog>
  </>
}
