export const operationRadius = { recon: 450, withdraw: 500, defend: 900 } as const

const plans = {
  escort: { kind: 'escort', brief: '輸送船を30秒守る。沈没で敗北' },
  recon: { kind: 'recon', brief: `通信点${operationRadius.recon}m以内で3秒偵察` },
  withdraw: { kind: 'withdraw', brief: '敵艦2隻撃沈後、退避点へ' },
  raid: { kind: 'raid', brief: '夜襲：90秒以内に飛行場を破壊' },
  defend: { kind: 'defend', brief: `防衛点${operationRadius.defend}m内で敵を排し累計25秒防衛` },
  siege: { kind: 'siege', brief: '要塞攻略：司令部と飛行場を破壊' },
} as const

export type Assignment = typeof plans[keyof typeof plans]
const assignments: Partial<Record<number, Assignment>> = {
  5: plans.escort, 6: plans.recon, 7: plans.withdraw, 8: plans.raid, 9: plans.defend,
  12: plans.recon, 14: plans.escort, 15: plans.raid, 17: plans.siege, 18: plans.defend,
  31: plans.defend, 32: plans.escort, 33: plans.recon, 34: plans.siege, 35: plans.escort,
  36: plans.raid, 37: plans.withdraw, 39: plans.defend,
  41: plans.recon, 42: plans.raid, 43: plans.withdraw, 44: plans.escort, 45: plans.siege,
  46: plans.defend, 48: plans.escort, 49: plans.recon,
  52: plans.siege, 53: plans.recon, 54: plans.defend, 55: plans.escort, 56: plans.withdraw, 57: plans.raid,
}

export function assignment(stage: number): Assignment | undefined {
  return assignments[stage]
}

// Clearing the sea alone cannot retrieve a signal, extract a fleet or protect a convoy.
export function requiresOperation(stage: number): boolean {
  const kind = assignment(stage)?.kind
  return stage > 30 && (kind === 'escort' || kind === 'recon' || kind === 'withdraw' || kind === 'defend')
}
