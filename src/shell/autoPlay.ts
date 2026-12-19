export const AUTO_COUNT_PRESETS = [10, 25, 50, 0] as const

export interface AutoRulesState {
  stopProfit: number
  stopLoss: number
  winMode: 'reset' | 'increase'
  lossMode: 'reset' | 'increase'
  winPct: number
  lossPct: number
}

export function autoCountLabel(count: number): string {
  return count <= 0 ? '∞' : String(count)
}

export function countActiveAutoRules(rules: AutoRulesState): number {
  let count = 0
  if (rules.stopProfit > 0) count += 1
  if (rules.stopLoss > 0) count += 1
  if (rules.winMode === 'increase' && rules.winPct > 0) count += 1
  if (rules.lossMode === 'increase' && rules.lossPct > 0) count += 1
  return count
}

export function autoRulesLabel(active: number): string {
  return active > 0 ? `Rules · ${active} active` : 'Rules'
}

export function autoCtaLabel(opts: {
  running: boolean
  remaining: number
  infinite: boolean
}): string {
  if (!opts.running) return 'START AUTO'
  if (opts.infinite) return 'STOP AUTO · ∞'
  return `STOP AUTO · ${Math.max(0, opts.remaining)} left`
}
