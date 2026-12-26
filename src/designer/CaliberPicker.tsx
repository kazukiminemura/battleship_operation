import { gunConditions } from '../game/data/gun-research'
import { ballisticProfile } from '../game/simulation/gun-profiles'
import type { HLGPartDefinition } from './hlg-system'

function gunOption(part: HLGPartDefinition) {
  if (part.type !== 'secondary' && !gunConditions.has(part.partId)) return []
  const profile = ballisticProfile(part.partId.slice('part.weapon.'.length))
  return profile ? [{ part, ...profile }] : []
}

export function CaliberPicker({ part, available, onChange }: {
  part: HLGPartDefinition
  available: HLGPartDefinition[]
  onChange: (model: HLGPartDefinition) => void
}) {
  const [current] = gunOption(part)
  if (!current) return null
  const models = available.filter(p => p.type === part.type).flatMap(gunOption)
    .sort((a, b) => a.caliber - b.caliber || a.barrelLength - b.barrelLength)
  const choose = (id: string) => {
    const match = models.find(m => m.part.partId === id)
    if (match) onChange(match.part)
  }
  // Secondary batteries have fixed profiles per model, including several with the same bore.
  if (part.type === 'secondary') return <label className="sd-caliber-picker">
    口径<select aria-label="副砲の口径・砲身長" value={part.partId} onChange={e => choose(e.target.value)}>
      {models.map(m => <option key={m.part.partId} value={m.part.partId}>{m.part.name} · {m.barrelLength}口径</option>)}
    </select>
  </label>

  const sameBore = models.filter(m => m.caliber === current.caliber)
  const bores = [...new Set(models.map(m => m.caliber))]
  // Keep the length and shell when possible. Show any necessary change before selection.
  const best = (mm: number) => {
    const score = (m: typeof current) => Math.abs(m.barrelLength - current.barrelLength) * 2 + Number(m.shellType !== current.shellType)
    return models.filter(m => m.caliber === mm).sort((a, b) => score(a) - score(b))[0]!
  }
  return <div className="sd-caliber-picker">
    <label>内径<select aria-label="主砲の内径" value={current.caliber} onChange={e => onChange(best(Number(e.target.value)).part)}>
      {bores.map(mm => {
        const model = best(mm)
        return <option key={mm} value={mm}>{mm / 10}cm{model.barrelLength !== current.barrelLength ? ' · ' + model.barrelLength + '口径' : ''}</option>
      })}
    </select></label>
    <label>砲身長<select aria-label="主砲の砲身長（口径）" value={part.partId} onChange={e => choose(e.target.value)}>
      {sameBore.map(m => <option key={m.part.partId} value={m.part.partId}>
        {m.barrelLength}口径{sameBore.some(other => other !== m && other.barrelLength === m.barrelLength) ? ' · ' + m.part.name : ''}
      </option>)}
    </select></label>
  </div>
}
