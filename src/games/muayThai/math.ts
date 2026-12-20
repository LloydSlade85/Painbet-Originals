import type { RtpPreset } from '../../rgs/types.ts'

export const MUAY_MIN_CRASH = 1
export const MUAY_MAX_CRASH = 1_000_000
export const MUAY_MAX_WIN = 100_000
export const MUAY_COUNTDOWN_MS = 4000
export const MUAY_KO_BLOW_FALLBACK_MS = 5200
export const MUAY_KO_HOLD_MS = 10280

export function floor2(value: number): number {
  return Math.floor(value * 100) / 100
}

export function clampRtp(rtp: number): RtpPreset {
  if (rtp === 96 || rtp === 97 || rtp === 98 || rtp === 99) return rtp
  return 99
}

/**
 * Standard crash curve from HMAC float U in [0, 1):
 * crash = floor(100 * (rtp/100) / (1 - U)) / 100, min 1.00×.
 * Instant 1.00× KOs carry the house edge.
 */
export function crashPointFromFloat(u: number, rtp: RtpPreset): number {
  const unit = Number.isFinite(u) ? Math.min(0.999999999, Math.max(0, u)) : 0
  const raw = (rtp / 100) / (1 - unit)
  return Math.min(MUAY_MAX_CRASH, Math.max(MUAY_MIN_CRASH, floor2(raw + 1e-10)))
}

export function crashWinChance(target: number, rtp: RtpPreset): number {
  const t = Math.max(1.01, floor2(target))
  return Math.min(100, rtp / t)
}

export function multiplierAt(elapsedMs: number): number {
  const t = Math.max(0, elapsedMs) / 1000
  return Math.max(1, floor2(Math.exp(0.085 * t)))
}

export function elapsedMsForMultiplier(multiplier: number): number {
  const m = Math.max(1, multiplier)
  return (Math.log(m) / 0.085) * 1000
}

export function formatMuayMult(value: number): string {
  if (!Number.isFinite(value)) return '1.00x'
  if (value >= 1000) {
    return `${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x`
  }
  return `${value.toFixed(2)}x`
}

export function crashTone(multiplier: number): 'low' | 'mid' | 'high' | 'moon' {
  if (multiplier >= 10) return 'moon'
  if (multiplier >= 5) return 'high'
  if (multiplier >= 2) return 'mid'
  return 'low'
}

export function payoutFor(bet: number, multiplier: number, maxWin = MUAY_MAX_WIN): number {
  if (!Number.isFinite(bet) || !Number.isFinite(multiplier) || bet <= 0 || multiplier <= 0) return 0
  return Math.min(maxWin, Math.floor(bet * multiplier * 100 + 1e-9) / 100)
}

/* ===== Winner side bet ===== */

export type MuayFighter = 'red' | 'green'

/** HMAC cursor of the float that picks the fight winner. The crash point uses cursor 0. */
export const MUAY_WINNER_CURSOR = 1

export const MUAY_FIGHTERS: readonly MuayFighter[] = ['red', 'green']

/**
 * Winner from the separate provably fair float V = HMAC-SHA256(serverSeed, clientSeed:nonce:1):
 * V < 0.5 → red (left, red gloves, headband), otherwise green (right, green gloves, buzz cut).
 * Each fighter wins with probability 1/2, independent of the crash point from cursor 0.
 */
export function winnerFromFloat(v: number): MuayFighter {
  const unit = Number.isFinite(v) ? v : 0
  return unit < 0.5 ? 'red' : 'green'
}

/** Correct winner pick pays 2 × RTP: 1.98× / 1.96× / 1.94× / 1.92×. */
export function winnerMultiplier(rtp: RtpPreset): number {
  return floor2(2 * (rtp / 100) + 1e-10)
}

export function winnerPayoutFor(bet: number, rtp: RtpPreset, maxWin = MUAY_MAX_WIN): number {
  return payoutFor(bet, winnerMultiplier(rtp), maxWin)
}

export function fighterLabel(fighter: MuayFighter): string {
  return fighter === 'red' ? 'RED' : 'GREEN'
}
