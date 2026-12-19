import { describe, expect, it } from 'vitest'
import {
  clampLimboTarget,
  formatWinChance,
  limboResultFromFloat,
  limboWinChance,
  limboWins,
  potentialWin,
  quoteLimbo,
} from '../src/games/limbo/math.ts'
import { RTP_PRESETS } from '../src/rgs/types.ts'
import { DemoRgsAdapter } from '../src/rgs/demoAdapter.ts'

describe('limbo math', () => {
  it('clamps the target multiplier to 1.01× … 1,000,000×', () => {
    expect(clampLimboTarget(2)).toBe(2)
    expect(clampLimboTarget(1)).toBe(1.01)
    expect(clampLimboTarget(2_000_000)).toBe(1_000_000)
    expect(clampLimboTarget(Number.NaN)).toBe(2)
  })

  it('maps HMAC floats onto the house-edge Limbo curve', () => {
    expect(limboResultFromFloat(0.5, 99)).toBe(1.98)
    expect(limboResultFromFloat(0.495, 99)).toBe(2)
    expect(limboResultFromFloat(0.99, 99)).toBe(1)
    expect(limboResultFromFloat(0, 99)).toBe(1_000_000)
    expect(limboResultFromFloat(0.0000001, 99)).toBe(1_000_000)
    expect(limboResultFromFloat(0.5, 96)).toBe(1.92)
  })

  it.each(RTP_PRESETS)('quotes win chance as rtp / target at RTP %s', (rtp) => {
    const quote = quoteLimbo(2, rtp)
    expect(quote.winChance).toBe(rtp / 2)
    expect(quote.multiplier).toBe(2)
    expect(quote.houseEdge).toBe(100 - rtp)
    expect(limboWinChance(2, rtp)).toBe(rtp / 2)
  })

  it('locks the published 99% even-money quote and win rule', () => {
    expect(quoteLimbo(2, 99).winChance).toBe(49.5)
    expect(formatWinChance(49.5)).toBe('49.50%')
    expect(limboWins(2, 2)).toBe(true)
    expect(limboWins(1.99, 2)).toBe(false)
    expect(potentialWin(10, 2)).toBe(20)
  })

  it('places a provably fair Limbo bet through the demo RGS', async () => {
    const adapter = new DemoRgsAdapter()
    await adapter.launchSession({ gameId: 'limbo', currency: 'COIN', rtp: 99 })
    const result = await adapter.placeBet({
      gameId: 'limbo',
      bet: 10,
      params: { target: 2 },
      idempotencyKey: 'limbo-1',
    })
    const rolled = Number(result.outcome.result)
    expect(rolled).toBeGreaterThanOrEqual(1)
    expect(rolled).toBeLessThanOrEqual(1_000_000)
    expect(result.win).toBe(rolled >= 2)
    expect(result.payout).toBe(result.win ? 20 : 0)
    expect(result.multiplier).toBe(result.win ? 2 : 0)

    const rotated = await adapter.rotateSeed()
    const verified = await adapter.verifyRound({
      gameId: 'limbo',
      serverSeed: rotated.fairness.previousServerSeed ?? '',
      clientSeed: result.clientSeed,
      nonce: result.nonce,
      params: { target: 2 },
      rtp: 99,
    })
    expect(verified.outcome.result).toBe(result.outcome.result)
    expect(verified.outcome.win).toBe(result.win)
  })
})
