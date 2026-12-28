import { weaponFamilies } from '../data/weapon-branches'

export interface SpecialVisual {
  family: keyof typeof styles
  index: number
  tier: number
  color: string
  label: string
  impact: 'pulse' | 'laser' | 'particle' | 'rail' | 'wave'
}

// Colour, visual power and gallery name follow each column's research order.
// Tier controls hardware scale. Index selects the pattern within a research branch.
const styles = {
  LP: [[1, 'ff475e', '赤色光線'], [2, 'ffbe45', 'クリプトン照射'], [3, 'fff08a', '増幅光条']],
  LA: [[1, 'ff72cb', '対空パルス'], [2, 'ba91ff', '二重対空パルス']],
  LR: [[2, 'ffac35', '環状光輪'], [3, 'ff8845', '拡散光輪'], [4, 'ffda77', '集束光輪'], [5, 'fff7b2', '追尾光輪']],
  LB: [[1, 'ff3939', 'α 赤光'], [2, 'ff8e2d', 'β 橙光'], [3, 'ffe347', 'γ 黄光'], [4, '51ff97', 'δ 緑光'], [5, '8972ff', 'ε 青紫光']],
  EX: [[2, '49faff', '電子励起光'], [3, '6bffa9', 'ガス照射'], [4, 'ac8aff', 'X線照射'], [5, 'ffa0df', '三角照射']],
  CP: [[2, '66eaff', '荷電粒子流'], [3, '489eff', '二重粒子流'], [4, '96baff', '集束粒子流'], [5, '65ffdc', '誘導粒子流'], [5, '96faff', '拡散粒子流']],
  PL: [[2, '816bff', 'プラズマ球'], [3, 'c478ff', '強化プラズマ球'], [4, 'ff65ea', '圧縮プラズマ球'], [5, 'e6abff', '拡散プラズマ球']],
  BE: [[2, '81ffe4', 'ニュートリノ光'], [3, '4bcaff', '高出力光束'], [4, 'a4f5ff', '超高出力光束'], [5, 'c476ff', '反物質放射']],
  RG: [[1, '95ff59', '小型電磁放電'], [2, 'd9ff42', '電磁放電'], [3, 'efff72', '砲塔型放電']],
  RC: [[4, '83ffc9', '対宙放電'], [5, 'eeff39', '超電磁放電']],
  GW: [[4, '945eff', '重力収縮'], [5, 'fff3ab', '光子炸裂'], [5, 'f08aff', '波動チャージ・照射']],
} as const

function impactFor(branch: SpecialVisual['family'], index: number): SpecialVisual['impact'] {
  switch (branch) {
    case 'LP': return index === 1 ? 'pulse' : 'laser'
    case 'LA': return 'pulse'
    case 'RG': case 'RC': return 'rail'
    case 'GW': return index === 3 ? 'wave' : 'particle'
    case 'CP': case 'PL': case 'BE': return 'particle'
    case 'LR': case 'LB': case 'EX': return 'laser'
  }
}

const visuals = new Map<string, SpecialVisual>()
for (const group of weaponFamilies.special.groups) {
  for (const { key, ids } of group.columns) {
    const family = key as SpecialVisual['family']
    const palette = styles[family]
    if (palette?.length !== ids.length) throw new Error('Missing weapon visuals for research branch ' + key)
    ids.forEach((part, i) => {
      const [tier, hex, label] = palette[i]!
      const index = i + 1
      visuals.set(part.slice('part.weapon.'.length), {
        family, tier, index, color: '#' + hex, label, impact: impactFor(family, index),
      })
    })
  }
}

export function specialVisual(id?: string) {
  return id ? visuals.get(id) : undefined
}
