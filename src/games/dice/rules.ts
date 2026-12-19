import { formatCoin, formatRoll } from '../../shell/format.ts'
import { clampTarget, type DiceMode } from './math.ts'

export interface DiceRulePreview {
  mode: DiceMode
  target: number
}

export interface DiceRuleVerdict {
  win: boolean
  roll: number
  target: number
  mode: DiceMode
  profit: number
}

export function diceRulePreview(mode: DiceMode, target: number): string {
  const t = clampTarget(target).toFixed(2)
  return mode === 'under' ? `WIN IF ROLL < ${t}` : `WIN IF ROLL > ${t}`
}

export function diceRuleVerdict(result: DiceRuleVerdict): string {
  const roll = formatRoll(result.roll)
  const target = clampTarget(result.target).toFixed(2)
  if (result.win) {
    const op = result.mode === 'under' ? '<' : '>'
    const profit = result.profit >= 0 ? `+${formatCoin(result.profit)}` : formatCoin(result.profit)
    return `WIN · ${roll} ${op} ${target} (${profit})`
  }
  const op = result.mode === 'under' ? '≥' : '≤'
  return `LOSE · ${roll} ${op} ${target}`
}

export function diceWinZone(mode: DiceMode, target: number): { left: number; width: number } {
  const t = clampTarget(target)
  if (mode === 'under') return { left: 0, width: t }
  return { left: t, width: 100 - t }
}

export function diceLoseZone(mode: DiceMode, target: number): { left: number; width: number } {
  const t = clampTarget(target)
  if (mode === 'under') return { left: t, width: 100 - t }
  return { left: 0, width: t }
}
