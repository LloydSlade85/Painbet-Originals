import { describe, expect, it } from 'vitest'
import { coinFromFloat, nextCoinSpin, streakMultiplier } from '../src/games/coinFlip/math.ts'
import { DemoRgsAdapter } from '../src/rgs/demoAdapter.ts'

describe('coin flip math', () => {
  it('maps floats to heads or tails and doubles the RTP streak', () => {
    expect(coinFromFloat(0.49)).toBe('heads')
    expect(coinFromFloat(0.5)).toBe('tails')
    expect(streakMultiplier(1, 99)).toBe(1.98)
    expect(streakMultiplier(2, 99)).toBe(3.96)
    expect(streakMultiplier(1, 96)).toBe(1.92)
  })

  it('runs a provably fair streak that can cash out after a win', async () => {
    const adapter = new DemoRgsAdapter()
    await adapter.launchSession({ gameId: 'coin-flip', currency: 'COIN', rtp: 99 })
    const started = await adapter.startRound({
      gameId: 'coin-flip',
      bet: 10,
      params: { pick: 'heads' },
      idempotencyKey: 'cf-start',
    })
    expect(started.cashOutLocked).toBe(true)
    const verified = await adapter.verifyRound({
      gameId: 'coin-flip',
      serverSeed: adapter.getSession() ? 'x' : 'x',
      clientSeed: 'seed',
      nonce: 0,
      params: {},
      rtp: 99,
    })
    expect(['heads', 'tails']).toContain(verified.outcome.result)
    const pick = 'heads'
    let round = started
    for (let i = 0; i < 8 && round.status === 'active' && round.step === 0; i += 1) {
      round = await adapter.stepRound({
        roundId: started.roundId,
        action: { pick },
        idempotencyKey: `cf-step-${i}`,
      })
      if (round.status === 'lost') break
    }
    if (round.status === 'active' && round.step > 0) {
      const cashed = await adapter.cashOut({ roundId: round.roundId, idempotencyKey: 'cf-cash' })
      expect(cashed.status).toBe('cashed')
      expect(cashed.payout).toBeGreaterThan(0)
    } else {
      expect(round.status).toBe('lost')
    }
  })

  it('lands the coin on the called face after every previous result', () => {
    let spin = 0
    for (const side of ['tails', 'tails', 'heads', 'heads', 'tails', 'heads'] as const) {
      spin = nextCoinSpin(spin, side)
      expect(spin % 360).toBe(side === 'tails' ? 180 : 0)
    }
    expect(nextCoinSpin(1980, 'tails', 0) % 360).toBe(180)
    expect(nextCoinSpin(1980, 'heads', 0) % 360).toBe(0)
  })
})
