import { formatCoin } from '../../shell/format.ts'
import { clampLimboTarget, formatLimboMult } from './math.ts'

export interface LimboRuleVerdict {
  win: boolean
  result: number
  target: number
  profit: number
}

export function limboRulePreview(target: number): string {
  return `WIN IF RESULT ≥ ${clampLimboTarget(target).toFixed(2)}×`
}

export function limboRuleVerdict(result: LimboRuleVerdict): string {
  const rolled = formatLimboMult(result.result)
  const target = `${clampLimboTarget(result.target).toFixed(2)}×`
  if (result.win) {
    const profit = result.profit >= 0 ? `+${formatCoin(result.profit)}` : formatCoin(result.profit)
    return `WIN · ${rolled} ≥ ${target} (${profit})`
  }
  return `LOSE · ${rolled} < ${target}`
}

export function limboThresholdProgress(current: number, target: number): number {
  const t = clampLimboTarget(target)
  if (t <= 1) return 1
  const span = t - 1
  return Math.min(1, Math.max(0, (current - 1) / span))
}
