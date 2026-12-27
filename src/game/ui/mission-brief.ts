import { openingBrief } from '../data/enemy-formation'
import type { StageDefinition } from '../data/masterdata'
import { operationBrief } from '../simulation/operations'

// During approach the live HUD describes the route, not the underlying objective.
export function missionBrief(stage: Pick<StageDefinition, 'stage' | 'opening' | 'flagshipGoal' | 'facilityGoal'>): string {
  if (stage.opening) return openingBrief(stage.opening)
  const operation = operationBrief(stage.stage)
  if (operation) return operation
  if (stage.flagshipGoal) return '敵旗艦を撃沈する。護衛艦の撃沈は任意。'
  if (stage.facilityGoal) return `敵施設の${stage.facilityGoal}%を破壊、または敵艦隊を全滅させる。`
  return '敵艦艇を全て撃沈する。陸上施設の破壊は任意。'
}
