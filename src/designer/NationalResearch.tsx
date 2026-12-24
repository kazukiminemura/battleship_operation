import { useState } from 'react'
import { developNationalHull } from '../game/campaign/hull-research'
import type { CampaignProgress } from '../game/campaign/progress'
import { hasShip, shipProjects } from '../game/campaign/ship-research'
import { hullById, NATIONAL_HULLS } from '../game/data/hull-catalog'
import { designHullSize } from '../game/data/hull-size'
import { modelDimensions } from '../game/data/ship-dimensions'
import { KNOTS_PER_UNIT } from '../game/simulation/movement'
import { ResearchIcon } from './ResearchIcon'
import './NationalResearch.css'

const countries = [...new Set(NATIONAL_HULLS.map(h => h.national.country))]
const families = ['駆逐艦', '巡洋艦', '戦艦', '空母', '航空戦艦', '潜水艦', '潜水空母']
const normalize = (value: string) => value.normalize('NFKC').replace(/\s/g, '').toUpperCase()
const number = (value: number) => value.toLocaleString('ja-JP')

interface Props {
  progress: CampaignProgress
  onChange: (next: CampaignProgress) => void
}

export function NationalResearch({ progress, onChange }: Props) {
  const [country, setCountry] = useState('日本型')
  const [family, setFamily] = useState('駆逐艦')
  const [query, setQuery] = useState('')
  const [order, setOrder] = useState('')
  const owned = new Set(progress.nationalHulls)
  const search = normalize(query)
  const results = NATIONAL_HULLS.filter(h => {
    const info = h.national
    return (!country || country === info.country) && (!family || family === info.family) && normalize(h.name).includes(search)
  })
  if (order === 'price') results.sort((a, b) => a.national.cost - b.national.cost)
  if (order === 'hp') results.sort((a, b) => b.hp - a.hp)
  if (order === 'speed') results.sort((a, b) => b.maxSpeed - a.maxSpeed)
  if (order === 'weight') results.sort((a, b) => designHullSize(b.templateId).maxWeight - designHullSize(a.templateId).maxWeight)

  return <div className="sd-national">
    <div className="sd-national-filters">
      <select aria-label="建造国" value={country} onChange={e => setCountry(e.target.value)}>
        <option value="">すべての国</option>
        {countries.map(c => <option key={c}>{c}</option>)}
      </select>
      <select aria-label="船体の種類" value={family} onChange={e => setFamily(e.target.value)}>
        <option value="">全艦種</option>
        {families.map(f => <option key={f}>{f}</option>)}
      </select>
      <input type="search" aria-label="船体名で検索" placeholder="船体名で検索" value={query} onChange={e => setQuery(e.target.value)} />
      <select aria-label="船体の並び順" value={order} onChange={e => setOrder(e.target.value)}>
        <option value="">系統順</option>
        <option value="price">低価格順</option>
        <option value="hp">耐久順</option>
        <option value="speed">高速順</option>
        <option value="weight">重量上限順</option>
      </select>
    </div>
    <p role="status">{results.length}件表示　開発済 {owned.size} / {NATIONAL_HULLS.length}　開発後は「艦船選択」へ</p>
    {(!family || family.includes('空') || family.includes('潜')) &&
      <p>空母・航空戦艦・潜水艦系は水上戦用です。発艦・潜航はできません。</p>}
    {!results.length && <p>該当する船体がありません。国や艦種の絞り込みを変更してください。</p>}
    {results.map(hull => {
      const { templateId, name, shipType } = hull
      const { cost, requires } = hull.national
      const { l, w } = modelDimensions(templateId, shipType)
      const { maxWeight } = designHullSize(templateId)
      const prerequisite = !hasShip(progress, shipType) ? shipProjects[shipType].name
        : requires && !owned.has(requires) ? hullById.get(requires)?.name : null
      const short = cost - progress.credits
      const done = owned.has(templateId)
      return <div key={templateId} className="sd-national-row" data-owned={done}>
        <div>
          <strong><ResearchIcon name={shipType} />{name}</strong>
          <p>{l} × {w} m　上限 {number(maxWeight)} t</p>
        </div>
        <button type="button" data-national-project={templateId} disabled={done || !!prerequisite || short > 0}
          aria-label={name + (done ? ' 開発済' : 'を開発　' + number(cost))}
          onClick={() => onChange(developNationalHull(progress, templateId))}>
          {done ? '✓ 開発済' : '開発 ' + number(cost)}
        </button>
        <div className="sd-national-stats">
          <span>耐久 <b>{number(hull.hp)}</b></span>
          <span>装甲 <b>{hull.armor}</b></span>
          <span>基準速力 <b>{(hull.maxSpeed * KNOTS_PER_UNIT).toFixed(1)}kt</b></span>
          <span>旋回 <b>{(hull.turnRate * 1000).toFixed(1)}</b></span>
        </div>
        {!done && (prerequisite || short > 0) && <small>{prerequisite
          ? '先に「' + prerequisite + '」を開発' : '資金があと ' + number(short) + ' 必要'}</small>}
      </div>
    })}
  </div>
}
