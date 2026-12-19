import type { RtpPreset } from '../../rgs/types.ts'

export const DICE_OUTCOMES = 10000
export const DICE_MIN_ROLL = 0
export const DICE_MAX_ROLL = 99.99
export const DICE_MIN_TARGET = 2
export const DICE_MAX_TARGET = 98

export type DiceMode = 'under' | 'over'

export interface DiceQuote {
  mode: DiceMode
  target: number
  rtp: RtpPreset
  winChance: number
  multiplier: number
  houseEdge: number
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100
}

export function clampTarget(target: number): number {
  if (!Number.isFinite(target)) return 50
  return Math.min(DICE_MAX_TARGET, Math.max(DICE_MIN_TARGET, round2(target)))
}

export function clampRtp(rtp: number): RtpPreset {
  if (rtp === 96 || rtp === 97 || rtp === 98 || rtp === 99) return rtp
  return 99
}

/**
 * 10,000 discrete rolls: 0.00 … 99.99
 * Roll Under wins when roll < target.
 * Roll Over wins when roll > target.
 */
export function diceWinChance(target: number, mode: DiceMode): number {
  const t = clampTarget(target)
  if (mode === 'under') return t
  return round2(99.99 - t)
}

export function diceMultiplier(rtp: number, winChance: number): number {
  if (winChance <= 0) return 0
  return Math.floor((rtp / winChance) * 10000) / 10000
}

export function quoteDice(target: number, mode: DiceMode, rtp: RtpPreset): DiceQuote {
  const clamped = clampTarget(target)
  const winChance = diceWinChance(clamped, mode)
  return {
    mode,
    target: clamped,
    rtp,
    winChance,
    multiplier: diceMultiplier(rtp, winChance),
    houseEdge: round2(100 - rtp),
  }
}

export function diceWins(roll: number, target: number, mode: DiceMode): boolean {
  const t = clampTarget(target)
  if (mode === 'under') return roll < t
  return roll > t
}

export function potentialWin(bet: number, multiplier: number): number {
  return Math.floor(bet * multiplier * 100) / 100
}

export function rollFromFloat(float: number): number {
  const index = Math.min(DICE_OUTCOMES - 1, Math.floor(float * DICE_OUTCOMES))
  return index / 100
}
