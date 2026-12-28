import { comparisonRows, countries } from './national-comparison'
import { researchChoice, useResearchScroll } from './research-navigation'
import { useMemo, type ReactNode } from 'react'
import { ResearchPreview, WeaponPreviews } from './WeaponPreview'
import { defaultHLGDesign, designLayoutFromHLG, towerMountFromHLG } from './hlg-system'
import { buildShip } from '../game/rendering/three-ship-designer-renderer'
import { developNationalHull, prototypeHull } from '../game/campaign/hull-research'
import type { CampaignProgress } from '../game/campaign/progress'
import { hasShip, prototypeFamilies, shipProjectForFamily, shipProjects, type ShipProject } from '../game/campaign/ship-research'
import { hullById, NATIONAL_HULLS, type HullCatalogEntry } from '../game/data/hull-catalog'
import { designHullSize } from '../game/data/hull-size'
import { modelDimensions } from '../game/data/ship-dimensions'
import { getDefaultLoadout } from '../game/data/weapon-catalog'
import { KNOTS_PER_UNIT } from '../game/simulation/movement'
import { ResearchIcon } from './ResearchIcon'
import './NationalResearch.css'

const families = [...prototypeFamilies, '空母', '航空戦艦', '潜水艦', '潜水空母']
const normalize = (value: string) => value.normalize('NFKC').replace(/\s/g, '').toUpperCase()
const number = (value: number) => value.toLocaleString('ja-JP')

interface CardProps {
  project: ShipProject
  hull: HullCatalogEntry
  cost: number
  credits: number
  done: boolean
  connected: boolean
  prerequisite?: string
  peers?: HullCatalogEntry[]
  onBuy?: () => void
}

function HullCard({ project, hull, cost, credits, done, connected, prerequisite, peers = [], onBuy }: CardProps) {
  const { templateId, name, shipType, national } = hull
  const { l, w } = modelDimensions(templateId, shipType)
  const { maxWeight } = designHullSize(templateId)
  const main = !national && shipType === 'cruiser' ? getDefaultLoadout(shipType, templateId)[0] : undefined
  const preview = useMemo(() => ({
    id: hull.templateId, name: hull.name, kind: 'hull' as const,
    build() {
      const design = defaultHLGDesign(hull)
      return buildShip({
        hull, armorBonus: 0, towerMount: towerMountFromHLG(hull, design),
        ...designLayoutFromHLG(hull, design),
      })
    },
  }), [hull])
  const short = cost - credits
  function stat(label: string, value: string | number, key: 'hp' | 'armor' | 'maxSpeed' | 'turnRate') {
    const best = peers.every(p => p[key] <= hull[key]) && peers.some(p => p[key] < hull[key])
    return <span>{label}<b data-best={best}>{best && <em aria-label="同型で最高">★</em>}{value}</b></span>
  }
  return <div className={national ? 'sd-national-row' : 'sd-hull-level'} data-owned={done} data-connected={connected}>
    <strong><ResearchIcon name={project} />{name}</strong>
    <ResearchPreview part={preview} />
    <p>
      <span>{l} × {w} m</span><span>上限 {number(maxWeight)} t</span>
      {main && <span className="sd-cruiser-battery">主砲　{main.name}　{main.barrels}連装 × {main.mounts?.length}基</span>}
    </p>
    <div className="sd-national-stats">
      {stat('耐久', number(hull.hp), 'hp')}
      {stat('装甲', hull.armor, 'armor')}
      {stat('基準速力', (hull.maxSpeed * KNOTS_PER_UNIT).toFixed(1) + ' kt', 'maxSpeed')}
      {stat('旋回', (hull.turnRate * 1000).toFixed(1), 'turnRate')}
    </div>
    <button type="button" data-national-project={national ? templateId : undefined}
      data-hull-project={national ? undefined : templateId} disabled={!national || done || !!prerequisite || short > 0}
      aria-label={name + (done ? ' 開発済' : national ? 'を開発　' + number(cost) : ' 艦種開発で解放')} onClick={onBuy}>
      {done ? '✓ 開発済' : !national ? '艦種開発で解放' : '開発 ' + number(cost)}
    </button>
    {!done && (prerequisite || short > 0) && <small>{prerequisite
      ? '先に「' + prerequisite + '」を開発' : '資金があと ' + number(short) + ' 必要'}</small>}
  </div>
}

interface Props {
  family: string
  onFamily: (family: string) => void
  query: string
  onQuery: (query: string) => void
  types: readonly ShipProject[]
  progress: CampaignProgress
  onChange: (next: CampaignProgress) => void
}

const useFilter = researchChoice<string>()

function HullList({ name, position, children }: { name: string; position: string; children: ReactNode }) {
  const list = useResearchScroll(position)
  return <div ref={list} className="sd-country-scroll" role="region" aria-label={name + 'の各国船体'} tabIndex={0}>
    {children}
  </div>
}

export function NationalResearch({ progress, onChange, family, onFamily, query, onQuery, types }: Props) {
  const [country, setCountry] = useFilter('', 'country')
  const [order, setOrder] = useFilter('', 'order')
  const filters = ['ships', country, family, order].join(':')
  const owned = new Set(progress.nationalHulls)
  const search = normalize(query)
  const results = NATIONAL_HULLS.filter(h => {
    const info = h.national
    return (!country || country === info.country) && (!family || family === info.family) && normalize(h.name).includes(search)
  })
  const columns = country ? [country] : countries

  return <WeaponPreviews><div className="sd-national">
    <div className="sd-national-filters">
      <select aria-label="建造国" value={country} onChange={e => setCountry(e.target.value)}>
        <option value="">すべての国</option>
        {countries.map(c => <option key={c}>{c}</option>)}
      </select>
      <select aria-label="船体の種類" value={family} onChange={e => onFamily(e.target.value)}>
        <option value="">全艦種</option>
        {families.map(f => <option key={f}>{f}</option>)}
      </select>
      <input type="search" aria-label="船体名で検索" placeholder="各国船体を検索" value={query} onChange={e => onQuery(e.target.value)} />
      <select aria-label="船体の並び順" value={order} onChange={e => setOrder(e.target.value)}>
        <option value="">系統順</option>
        <option value="price">低価格順</option>
        <option value="hp">耐久順</option>
        <option value="speed">高速順</option>
        <option value="weight">重量上限順</option>
      </select>
    </div>
    <p role="status">各国船体 {results.length}件　開発済 {owned.size} / {NATIONAL_HULLS.length}
      {!country && '　★ 同型の最高値'}{order && !country && '　各行の最高値（価格は最安値）で並べ替え'}
    </p>
    {(!family || family.includes('空') || family.includes('潜')) &&
      <p>空母・航空戦艦・潜水艦系は水上戦用です。発艦・潜航はできません。</p>}
    {!results.length && <p>該当する船体がありません。国や検索条件を変更してください。</p>}
    {types.map(type => {
      const rows = comparisonRows(results.filter(h => shipProjectForFamily(h.national.family) === type), order)
      if (!family && !rows.length) return null
      const { name, cost } = shipProjects[type]
      const prototype = prototypeHull(type)
      const unlocked = hasShip(progress, type)
      return <section key={type} className="sd-hull-paths" aria-label={name + 'の開発ツリー'}>
        <h3>標準船体　{name}</h3>
        <div className="sd-hull-branch">
          <HullCard project={type} hull={prototype} cost={cost} credits={progress.credits} done={unlocked}
            prerequisite={unlocked ? undefined : name} connected={false} />
        </div>
        {rows.length > 0 && <>
          <div className="sd-hull-origin">{prototype.name}から分岐</div>
          <HullList key={filters + ':' + query} name={name} position={query ? '' : filters + ':' + type}>
            <div className="sd-country-grid" data-single={!!country}>
              {columns.map(c => <h4 key={c}>{c}</h4>)}
              {rows.map(({ key, byCountry, models }, index) => columns.map(c => {
                const hull = byCountry.get(c)
                if (!hull) return <div key={key + c} className="sd-hull-gap">該当なし</div>
                const { templateId } = hull
                const { cost, requires } = hull.national
                const prerequisite = !unlocked ? prototype.name
                  : requires && !owned.has(requires) ? hullById.get(requires)?.name : undefined
                return <HullCard key={templateId} project={type} hull={hull} peers={models} cost={cost} credits={progress.credits}
                  connected={!!requires && rows[index - 1]?.byCountry.get(c)?.templateId === requires}
                  done={owned.has(templateId)} prerequisite={prerequisite}
                  onBuy={() => onChange(developNationalHull(progress, templateId))} />
              }))}
            </div>
          </HullList>
        </>}
      </section>
    })}
  </div></WeaponPreviews>
}
