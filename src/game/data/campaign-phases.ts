export const campaignPhases = [
  { number: 1, name: '灯火作戦', first: 1, last: 10 },
  { number: 2, name: '潮路作戦', first: 11, last: 20 },
  { number: 3, name: '暁作戦', first: 21, last: 30 },
] as const

export function phaseFor(stage: number) {
  const phase = campaignPhases.find(p => stage >= p.first && stage <= p.last)
  if (!phase) throw new RangeError(`No campaign phase for stage ${stage}`)
  return phase
}
