import type { RtpPreset } from '../../rgs/types.ts'

export type CoinSide = 'heads' | 'tails'

export function clampCoinSide(value: unknown): CoinSide {
  return value === 'tails' ? 'tails' : 'heads'
}

export function coinFromFloat(float: number): CoinSide {
  return float < 0.5 ? 'heads' : 'tails'
}

export function streakMultiplier(wins: number, rtp: RtpPreset): number {
  if (wins <= 0) return 1
  return Math.floor((rtp / 100) * 2 ** wins * 100) / 100
}

export function formatCoinMult(value: number): string {
  return `${value.toFixed(2)}×`
}

export function coinWinChance(): number {
  return 50
}

export function nextCoinSpin(spin: number, side: CoinSide, turns = 5): number {
  const currentMod = ((spin % 360) + 360) % 360
  const desired = side === 'tails' ? 180 : 0
  let extra = desired - currentMod
  if (extra < 0) extra += 360
  return spin + turns * 360 + extra
}
