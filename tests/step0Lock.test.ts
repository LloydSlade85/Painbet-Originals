import { describe, expect, it } from 'vitest'
import { DemoRgsAdapter } from '../src/rgs/demoAdapter.ts'
import { RgsError, STEP0_CASHOUT_LOCKED } from '../src/rgs/types.ts'

describe('multi-step Step 0 lock', () => {
  it('rejects cashout before the first step resolves', async () => {
    const adapter = new DemoRgsAdapter()
    await adapter.launchSession({ gameId: 'mines', currency: 'COIN', rtp: 99 })
    const round = await adapter.startRound({
      gameId: 'mines',
      bet: 10,
      params: { mines: 3 },
      idempotencyKey: 'start-1',
    })
    expect(round.step).toBe(0)
    expect(round.cashOutLocked).toBe(true)

    await expect(
      adapter.cashOut({ roundId: round.roundId, idempotencyKey: 'cash-0' }),
    ).rejects.toMatchObject({ code: STEP0_CASHOUT_LOCKED })

    try {
      await adapter.cashOut({ roundId: round.roundId, idempotencyKey: 'cash-0b' })
      throw new Error('expected Step 0 lock')
    } catch (error) {
      expect(error).toBeInstanceOf(RgsError)
      expect((error as RgsError).code).toBe(STEP0_CASHOUT_LOCKED)
    }
  })

  it('allows cashout after step 1 if the round is still active', async () => {
    const adapter = new DemoRgsAdapter()
    await adapter.launchSession({ gameId: 'mines', currency: 'COIN', rtp: 99 })
    const round = await adapter.startRound({
      gameId: 'mines',
      bet: 10,
      params: { mines: 1 },
      idempotencyKey: 'start-2',
    })

    let stepped = round
    for (let tile = 0; tile < 25 && stepped.status === 'active' && stepped.step < 1; tile += 1) {
      stepped = await adapter.stepRound({
        roundId: round.roundId,
        action: { tile },
        idempotencyKey: `step-${tile}`,
      })
    }

    if (stepped.status === 'lost') {
      expect(stepped.step).toBeGreaterThanOrEqual(1)
      return
    }

    expect(stepped.step).toBe(1)
    expect(stepped.cashOutLocked).toBe(false)
    const cashed = await adapter.cashOut({
      roundId: round.roundId,
      idempotencyKey: 'cash-1',
    })
    expect(cashed.status).toBe('cashed')
    expect(cashed.payout).toBeGreaterThan(0)
  })
})
