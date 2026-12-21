import { hmacFloat } from '../../rgs/provablyFair.ts'
import type { RtpPreset } from '../../rgs/types.ts'

export const CRASH_MIN = 1
export const CRASH_MAX = 1_000_000
export const CRASH_MAX_WIN = 100_000
export const CRASH_COUNTDOWN_MS = 4500
export const CRASH_HOLD_MS = 3200
export const CRASH_GROWTH_RATE = 0.088

export type CrashTier = 'low' | 'mid' | 'high' | 'moon'

export function floor2(value: number): number {
  return Math.floor(value * 100) / 100
}

export function clampRtp(rtp: number): RtpPreset {
  if (rtp === 96 || rtp === 97 || rtp === 98 || rtp === 99) return rtp
  return 99
}

/**
 * Exact provably fair crash point from uniform HMAC float u in [0, 1):
 *   crashPoint = floor(100 * (RTP / 100) / (1 - u)) / 100, clamped to [1.00, 1_000_000].
 *
 * Instant bust at 1.00x occurs with exact probability (1 - RTP/100) (the house edge).
 * For any cash-out target T >= 1.01 (2 d.p.):
 *   P(crashPoint >= T) = (RTP / 100) / T  =>  EV(T) = T * P(crashPoint >= T) = RTP / 100.
 */
export function crashPointFromFloat(u: number, rtp: RtpPreset): number {
  const safeRtp = clampRtp(rtp)
  const unit = Number.isFinite(u) ? Math.min(0.999999999, Math.max(0, u)) : 0
  const raw = (safeRtp / 100) / (1 - unit)
  return Math.min(CRASH_MAX, Math.max(CRASH_MIN, floor2(raw + 1e-10)))
}

export async function drawCrashPoint(
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  rtp: RtpPreset,
): Promise<{ float: number; crashPoint: number }> {
  const float = await hmacFloat(serverSeed, clientSeed, nonce, 0)
  return { float, crashPoint: crashPointFromFloat(float, rtp) }
}

export function crashWinChance(target: number, rtp: RtpPreset): number {
  const safeRtp = clampRtp(rtp)
  if (!Number.isFinite(target) || target < 1.01) return Math.min(100, safeRtp / 1.01)
  const t = Math.max(1.01, floor2(target))
  return Math.min(100, safeRtp / t)
}

export function multiplierAt(elapsedMs: number): number {
  const t = Math.max(0, elapsedMs) / 1000
  return Math.max(1, floor2(Math.exp(CRASH_GROWTH_RATE * t)))
}

export function rawMultiplierAt(elapsedMs: number): number {
  const t = Math.max(0, elapsedMs) / 1000
  return Math.max(1, Math.exp(CRASH_GROWTH_RATE * t))
}

export function elapsedMsForMultiplier(multiplier: number): number {
  const m = Math.max(1, multiplier)
  return (Math.log(m) / CRASH_GROWTH_RATE) * 1000
}

export function crashTier(multiplier: number): CrashTier {
  if (multiplier >= 10) return 'moon'
  if (multiplier >= 5) return 'high'
  if (multiplier >= 2) return 'mid'
  return 'low'
}

export function payoutFor(bet: number, multiplier: number, maxWin = CRASH_MAX_WIN): number {
  if (!Number.isFinite(bet) || !Number.isFinite(multiplier) || bet <= 0 || multiplier <= 0) return 0
  return Math.min(maxWin, Math.floor(bet * multiplier * 100 + 1e-9) / 100)
}

export function formatCrashMult(value: number): string {
  if (!Number.isFinite(value)) return '1.00x'
  if (value >= 1000) {
    return `${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x`
  }
  return `${value.toFixed(2)}x`
}
