import { systemLimit, type SystemRatings } from '../data/system-ratings'

export const ranks = [
  { name: '二等水兵', score: 0, grant: 0, escortLimit: 3 },
  { name: '一等水兵', score: 30_000, grant: 300, escortLimit: 4 },
  { name: '上等兵', score: 70_000, grant: 500, escortLimit: 4 },
  { name: '兵長', score: 120_000, grant: 700, escortLimit: 5 },
  { name: '二等兵曹', score: 200_000, grant: 800, escortLimit: 5 },
  { name: '一等兵曹', score: 300_000, grant: 900, escortLimit: 5 },
  { name: '上等兵曹', score: 400_000, grant: 1_000, escortLimit: 6 },
  { name: '候補生', score: 700_000, grant: 1_100, escortLimit: 6 },
  { name: '少尉', score: 1_000_000, grant: 1_200, escortLimit: 7 },
  { name: '中尉', score: 2_000_000, grant: 1_350, escortLimit: 7 },
  { name: '大尉', score: 3_500_000, grant: 1_500, escortLimit: 7 },
  { name: '少佐', score: 5_000_000, grant: 1_650, escortLimit: 8 },
  { name: '中佐', score: 7_500_000, grant: 1_800, escortLimit: 8 },
  { name: '大佐', score: 10_000_000, grant: 2_000, escortLimit: 8 },
  { name: '少将', score: 40_000_000, grant: 2_200, escortLimit: 9 },
  { name: '中将', score: 70_000_000, grant: 2_500, escortLimit: 9 },
  { name: '大将', score: 100_000_000, grant: 2_800, escortLimit: 9 },
  { name: '元帥', score: 200_000_000, grant: 3_000, escortLimit: 9 },
  { name: '大元帥', score: 999_999_999, grant: 5_000, escortLimit: 9 },
].map((rank, index) => ({ ...rank, index, rate: index * 2, commandBonus: index * 4 }))

export function rankAt(total: number) {
  const index = ranks.reduce((held, rank, i) => total >= rank.score ? i : held, 0)
  const current = ranks[index]!
  const next = ranks[index + 1]
  return {
    ...current, total, next: next?.name,
    nextEscort: ranks.find(rank => rank.escortLimit > current.escortLimit),
    remaining: next ? next.score - total : 0,
    fraction: next ? (total - current.score) / (next.score - current.score) : 1,
  }
}

// Leave the unmodified equipment ratings available for design validation.
export function commandedSystems(systems: SystemRatings, totalScore: number): SystemRatings {
  const command = Math.min(systemLimit('command'), systems.command + rankAt(totalScore).commandBonus)
  return { ...systems, command }
}

export function settleRank(previousScore: number, score: number, victoryCredits: number) {
  const previous = rankAt(previousScore)
  const rank = rankAt(Math.min(Number.MAX_SAFE_INTEGER, previousScore + score))
  // The rank held at departure determines the allowance. Never compound grants.
  const allowance = Math.floor(victoryCredits * previous.rate / 100)
  const grant = ranks.slice(previous.index + 1, rank.index + 1).reduce((sum, step) => sum + step.grant, 0)
  return { ...rank, previous: previous.name, promoted: rank.index > previous.index, grant, allowance }
}
