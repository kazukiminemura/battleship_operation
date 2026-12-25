export const campaignPhases = [
  { number: 1, name: '灯火作戦', first: 1, last: 10 },
  { number: 2, name: '潮路作戦', first: 11, last: 20 },
  { number: 3, name: '暁作戦', first: 21, last: 30 },
  { number: 4, name: '残響作戦', first: 31, last: 40 },
  { number: 5, name: '継火作戦', first: 41, last: 50 },
  { number: 6, name: '帰帆作戦', first: 51, last: 60 },
] as const

export function phaseFor(stage: number) {
  const phase = campaignPhases.find(p => stage >= p.first && stage <= p.last)
  if (!phase) throw new RangeError(`No campaign phase for stage ${stage}`)
  return phase
}
