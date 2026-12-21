import { describe, expect, it } from 'vitest'
import {
  CRASH_MAX_WIN,
  crashPointFromFloat,
  crashTier,
  crashWinChance,
  drawCrashPoint,
  elapsedMsForMultiplier,
  formatCrashMult,
  multiplierAt,
  payoutFor,
} from '../src/games/crash/math.ts'
import type { RtpPreset } from '../src/rgs/types.ts'

describe('Crash math & provably fair RTP', () => {
  it('produces exact instant bust probability (1 - RTP) at 1.00x for all RTP presets', () => {
    const presets: RtpPreset[] = [96, 97, 98, 99]
    for (const rtp of presets) {
      const edge = 1 - rtp / 100
      // Just below edge => 1.00x instant bust
      expect(crashPointFromFloat(0, rtp)).toBe(1)
      expect(crashPointFromFloat(edge - 1e-6, rtp)).toBe(1)
      // At u = 1 - r/1.01, crashPoint reaches 1.01x
      const u101 = 1 - (rtp / 100) / 1.01 + 1e-9
      expect(crashPointFromFloat(u101, rtp)).toBeGreaterThanOrEqual(1.01)
    }
  })

  it('matches analytical EV = RTP across 96%, 97%, 98%, 99% via stratified Monte Carlo', () => {
    const presets: RtpPreset[] = [96, 97, 98, 99]
    const targets = [1.5, 2.0, 5.0, 10.0]
    const N = 50_000

    for (const rtp of presets) {
      for (const target of targets) {
        let wins = 0
        for (let i = 0; i < N; i += 1) {
          const u = (i + 0.5) / N
          if (crashPointFromFloat(u, rtp) >= target) wins += 1
        }
        const ev = (wins / N) * target
        expect(ev).toBeCloseTo(rtp / 100, 3)
      }
    }
  })

  it('is deterministic for HMAC-SHA256 provably fair draws', async () => {
    const a = await drawCrashPoint('server-seed-abc', 'client-seed-xyz', 7, 99)
    const b = await drawCrashPoint('server-seed-abc', 'client-seed-xyz', 7, 99)
    const c = await drawCrashPoint('server-seed-abc', 'client-seed-xyz', 8, 99)
    expect(a.float).toBe(b.float)
    expect(a.crashPoint).toBe(b.crashPoint)
    expect(a.float).not.toBe(c.float)
    expect(a.crashPoint).toBeGreaterThanOrEqual(1)
  })

  it('computes accurate win chance, tiers, curve inverse, formatting, and maxWin cap', () => {
    expect(crashWinChance(2, 99)).toBeCloseTo(49.5, 5)
    expect(crashWinChance(5, 96)).toBeCloseTo(19.2, 5)

    expect(crashTier(1.0)).toBe('low')
    expect(crashTier(1.99)).toBe('low')
    expect(crashTier(2.0)).toBe('mid')
    expect(crashTier(4.99)).toBe('mid')
    expect(crashTier(5.0)).toBe('high')
    expect(crashTier(9.99)).toBe('high')
    expect(crashTier(10.0)).toBe('moon')

    const ms = elapsedMsForMultiplier(5)
    expect(multiplierAt(ms + 1)).toBeGreaterThanOrEqual(5)
    expect(multiplierAt(0)).toBe(1)

    expect(payoutFor(100, 2.5)).toBe(250)
    expect(payoutFor(5000, 100)).toBe(CRASH_MAX_WIN)
    expect(payoutFor(-10, 2)).toBe(0)
    expect(formatCrashMult(1234.5)).toBe('1,234.50x')
  })
})
