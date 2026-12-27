import { useMemo, useRef, useState } from 'react'
import type { CampaignProgress } from '../game/campaign/progress'
import type { HLGDesign, HLGPartDefinition } from './hlg-system'
import { armamentStock, tradeArmament } from './armament-cost'
import { normalizePartSearch } from './part-palette'
import { spareFunnels } from './funnel-stock'
import './ArmamentStockroom.css'

interface Props {
  design: HLGDesign
  standard: HLGDesign
  progress: CampaignProgress
  catalog: readonly HLGPartDefinition[]
  save: (next: CampaignProgress) => boolean
}

export function ArmamentStockroom(props: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" className="sd-btn" aria-haspopup="dialog" onClick={() => {
      setOpen(true)
      dialog.current?.showModal()
    }}>装備倉庫</button>
    <dialog ref={dialog} className="sd-saves sd-stock" aria-label="装備倉庫"
      onKeyDown={event => event.stopPropagation()} onClose={() => setOpen(false)}>
      <header>
        <h2>装備倉庫</h2>
        <strong>資金 {props.progress.credits.toLocaleString()}</strong>
        <button type="button" onClick={() => dialog.current?.close()}>閉じる</button>
      </header>
      {open && <Inventory {...props} />}
    </dialog>
  </>
}

function Inventory({ design, standard, progress, catalog, save }: Props) {
  const [shop, setShop] = useState(false)
  const [search, setSearch] = useState('')
  const [selling, setSelling] = useState('')
  const [message, setMessage] = useState('')
  const orderable = useMemo(() => new Set(catalog.map(part => part.partId)), [catalog])
  const rows = useMemo(() => armamentStock(design, standard, progress.armaments, shop ? catalog : []),
    [design, standard, progress.armaments, shop, catalog])
  const query = normalizePartSearch(search)
  const funnels = shop ? [] : spareFunnels(design).filter(row => normalizePartSearch(row.name).includes(query))
  const visible = rows.filter(row => (!shop || orderable.has(row.partId)) && normalizePartSearch(row.name).includes(query))
  const selected = rows.find(row => row.id === selling)

  function trade(row: typeof rows[number], quantity: 1 | -1) {
    if (quantity > 0 && !orderable.has(row.partId)) return
    const next = tradeArmament(progress, design, standard, row.id, quantity)
    setSelling('')
    setMessage(next && save(next)
      ? row.name + (quantity > 0 ? ' を1個購入しました。' : ' を1個売却しました。')
      : '取引できませんでした。資金と在庫は変更されていません。')
  }

  return <>
    <p>購入品は全艦共通です。標準装備を先に使い、外した購入品は予備に戻ります。予備は半額で売却できます。</p>
    <div className="sd-stock-tools">
      <button type="button" disabled={!!selected} aria-pressed={!shop} onClick={() => setShop(false)}>在庫・不足分</button>
      <button type="button" disabled={!!selected} aria-pressed={shop} onClick={() => setShop(true)}>購入一覧</button>
      <input type="search" placeholder="装備名で検索" aria-label="装備名で検索" value={search}
        onChange={event => setSearch(event.target.value)} />
    </div>
    {selected ? <div className="sd-stock-confirm" role="group" aria-label="売却確認">
      <span>{selected.name} を1個、{selected.salePrice.toLocaleString()}で売却しますか？ 保存済みの設計図では再購入が必要になる場合があります。</span>
      <button type="button" onClick={() => setSelling('')}>キャンセル</button>
      <button type="button" className="overwrite" onClick={() => trade(selected, -1)}>売却を確定</button>
    </div> : <div role="status">{message || (shop ? 'この艦で購入できる装備です。連装用の追加砲身・発射管は別売です。' : '使用中の数量は、現在の設計で使う購入品の数です。')}</div>}
    <div className="sd-stock-list">
      {funnels.map(row => <div data-stock-id={row.id} key={row.id}>
        <div><strong>{row.name}</strong><div>予備 {row.available}基　この設計で再搭載時に自動使用・売却不可</div></div>
      </div>)}
      {!visible.length && !funnels.length && <p>{query || shop ? '該当する装備がありません。' : '在庫も不足分もありません。「購入一覧」から予備を購入できます。'}</p>}
      {visible.map(row => {
        const allowed = orderable.has(row.partId)
        return <div data-stock-id={row.id} key={row.id}>
          <div><strong>{row.name}</strong>
            <div>所持 {row.owned}　使用中 {row.used}　予備 {row.available}
              {row.needed > 0 && <b>　不足 {row.needed}</b>}</div>
          </div>
          <button type="button" disabled={!!selected || !allowed || row.price > progress.credits}
            title={!allowed ? '現在の艦種や研究状況では購入できません' : row.price > progress.credits ? '資金不足です' : undefined}
            onClick={() => trade(row, 1)}>1個購入 <b>{allowed ? row.price.toLocaleString() : '対象外'}</b></button>
          <button type="button" disabled={!!selected || !row.available}
            onClick={() => { setMessage(''); setSelling(row.id) }}>1個売却 <b>{row.salePrice.toLocaleString()}</b></button>
        </div>
      })}
    </div>
  </>
}
