import { describe, expect, it } from 'vitest'
import { DemoRgsAdapter } from '../src/rgs/demoAdapter.ts'
import { RgsError } from '../src/rgs/types.ts'

describe('audit security and math hardening', () => {
  it('floors micro-bet payouts on Dice, Limbo, and Coin Flip so rounding cannot create >100% RTP', async () => {
    const adapter = new DemoRgsAdapter()
    await adapter.launchSession({ gameId: 'limbo', currency: 'COIN', rtp: 99 })

    // Limbo at bet=0.10, target=1.05: exact 0.105 must floor to 0.10, never round up to 0.11
    for (let i = 0; i < 15; i += 1) {
      const res = await adapter.placeBet({
        gameId: 'limbo',
        bet: 0.1,
        params: { target: 1.05 },
        idempotencyKey: `limbo-floor-${i}`,
      })
      if (res.win) {
        expect(res.payout).toBe(0.1)
        break
      }
    }

    // Dice at bet=0.10, under 94.28 (1.05x): exact 0.105 must floor to 0.10, never round up to 0.11
    for (let i = 0; i < 15; i += 1) {
      const res = await adapter.placeBet({
        gameId: 'dice',
        bet: 0.1,
        params: { mode: 'under', target: 94.28 },
        idempotencyKey: `dice-floor-${i}`,
      })
      if (res.win) {
        expect(res.payout).toBe(0.1)
        break
      }
    }

    // Coin Flip at bet=0.10, 99% RTP (1.98x): exact 0.198 must floor to 0.19, never round up to 0.20
    for (let i = 0; i < 20; i += 1) {
      const started = await adapter.startRound({
        gameId: 'coin-flip',
        bet: 0.1,
        params: { pick: 'heads' },
        idempotencyKey: `cf-floor-start-${i}`,
      })
      const stepped = await adapter.stepRound({
        roundId: started.roundId,
        action: { pick: 'heads' },
        idempotencyKey: `cf-floor-step-${i}`,
      })
      if (stepped.status === 'active') {
        expect(stepped.payout).toBe(0.19)
        const cashed = await adapter.cashOut({
          roundId: started.roundId,
          idempotencyKey: `cf-floor-cash-${i}`,
        })
        expect(cashed.payout).toBe(0.19)
        break
      }
    }
  })

  it('rotates serverSeed when setClientSeed is called so old client seeds cannot replay outcomes', async () => {
    const adapter = new DemoRgsAdapter()
    const s0 = await adapter.launchSession({ gameId: 'dice', currency: 'COIN', rtp: 99 })
    const s1 = await adapter.setClientSeed('seed-alpha')
    expect(s1.fairness.hashedServerSeed).not.toBe(s0.fairness.hashedServerSeed)
    expect(s1.fairness.previousHashedServerSeed).toBe(s0.fairness.hashedServerSeed)
    expect(s1.fairness.nonce).toBe(0)

    const s2 = await adapter.setClientSeed('seed-beta')
    const s3 = await adapter.setClientSeed('seed-alpha')
    expect(s3.fairness.hashedServerSeed).not.toBe(s1.fairness.hashedServerSeed)
    expect(s3.fairness.hashedServerSeed).not.toBe(s2.fairness.hashedServerSeed)
  })

  it('locks Coin Flip RTP at round start so mid-streak setRtp cannot boost multiplier', async () => {
    const adapter = new DemoRgsAdapter()
    await adapter.launchSession({ gameId: 'coin-flip', currency: 'COIN', rtp: 96 })
    for (let i = 0; i < 20; i += 1) {
      const started = await adapter.startRound({
        gameId: 'coin-flip',
        bet: 10,
        params: { pick: 'heads' },
        idempotencyKey: `cf-rtp-start-${i}`,
      })
      await adapter.setRtp(99)
      const stepped = await adapter.stepRound({
        roundId: started.roundId,
        action: { pick: 'heads' },
        idempotencyKey: `cf-rtp-step-${i}`,
      })
      await adapter.setRtp(96)
      if (stepped.status === 'active') {
        expect(stepped.multiplier).toBe(1.92)
        await adapter.cashOut({ roundId: started.roundId, idempotencyKey: `cf-rtp-cash-${i}` })
        break
      }
    }
  })

  it('serializes concurrent stepRound calls so two requests cannot double-count a winning flip', async () => {
    const adapter = new DemoRgsAdapter()
    await adapter.launchSession({ gameId: 'coin-flip', currency: 'COIN', rtp: 99 })
    const started = await adapter.startRound({
      gameId: 'coin-flip',
      bet: 10,
      params: { pick: 'heads' },
      idempotencyKey: 'cf-race-start',
    })
    const [r1, r2] = await Promise.allSettled([
      adapter.stepRound({ roundId: started.roundId, action: { pick: 'heads' }, idempotencyKey: 'cf-race-1' }),
      adapter.stepRound({ roundId: started.roundId, action: { pick: 'heads' }, idempotencyKey: 'cf-race-2' }),
    ])
    expect(r1.status).toBe('fulfilled')
    if (r1.status === 'fulfilled' && r1.value.status === 'lost') {
      expect(r2.status).toBe('rejected')
    } else if (r1.status === 'fulfilled' && r2.status === 'fulfilled') {
      // Second step must have resolved against step 1 (cursor 1), not replayed cursor 0
      expect(r1.value.step).toBe(1)
      expect(r2.value.step).toBe(2)
      expect(r2.value.publicState.results).toHaveLength(2)
    }
  })

  it('rejects sub-cent, negative, and non-finite bets', async () => {
    const adapter = new DemoRgsAdapter()
    await adapter.launchSession({ gameId: 'dice', currency: 'COIN', rtp: 99 })
    for (const badBet of [-10, 0, 0.05, 0.105, Number.NaN, 5001]) {
      await expect(
        adapter.placeBet({
          gameId: 'dice',
          bet: badBet,
          params: { mode: 'under', target: 50 },
          idempotencyKey: `bad-${badBet}`,
        }),
      ).rejects.toBeInstanceOf(RgsError)
    }
  })
})
