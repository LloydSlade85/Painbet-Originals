import type { RtpPreset } from '../../rgs/types.ts'

export const LIMBO_MIN_TARGET = 1.01
export const LIMBO_MAX_TARGET = 1_000_000
export const LIMBO_DEFAULT_TARGET = 2
export const LIMBO_MIN_RESULT = 1
export const LIMBO_MAX_RESULT = 1_000_000

export interface LimboQuote {
  target: number
  rtp: RtpPreset
  winChance: number
  multiplier: number
  houseEdge: number
}

export function floor2(value: number): number {
  return Math.floor(value * 100) / 100
}

export function clampLimboTarget(target: number): number {
  if (!Number.isFinite(target)) return LIMBO_DEFAULT_TARGET
  return Math.min(LIMBO_MAX_TARGET, Math.max(LIMBO_MIN_TARGET, floor2(target)))
}

export function clampRtp(rtp: number): RtpPreset {
  if (rtp === 96 || rtp === 97 || rtp === 98 || rtp === 99) return rtp
  return 99
}

/**
 * Standard Originals Limbo / crash curve:
 * result = floor((rtp/100) / float01 * 100) / 100, clamped 1.00× … 1,000,000×.
 */
export function limboResultFromFloat(float: number, rtp: RtpPreset): number {
  const rtpFactor = rtp / 100
  if (!(float > 0)) return LIMBO_MAX_RESULT
  const raw = rtpFactor / float
  const floored = floor2(raw)
  return Math.min(LIMBO_MAX_RESULT, Math.max(LIMBO_MIN_RESULT, floored))
}

/** Win chance as a percent: rtp / target. 99% RTP at 2.00× → 49.50%. */
export function limboWinChance(target: number, rtp: RtpPreset): number {
  const t = clampLimboTarget(target)
  return Math.min(100, rtp / t)
}

export function limboWins(result: number, target: number): boolean {
  return result >= clampLimboTarget(target)
}

export function quoteLimbo(target: number, rtp: RtpPreset): LimboQuote {
  const clamped = clampLimboTarget(target)
  return {
    target: clamped,
    rtp,
    winChance: limboWinChance(clamped, rtp),
    multiplier: clamped,
    houseEdge: 100 - rtp,
  }
}

export function potentialWin(bet: number, multiplier: number): number {
  return Math.floor(bet * multiplier * 100) / 100
}

export function formatLimboMult(value: number): string {
  if (!Number.isFinite(value)) return '1.00×'
  if (value >= 1000) {
    return `${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}×`
  }
  return `${value.toFixed(2)}×`
}

export function formatWinChance(winChance: number): string {
  if (winChance > 0 && winChance < 0.01) return `${winChance.toFixed(4)}%`
  return `${winChance.toFixed(2)}%`
}
