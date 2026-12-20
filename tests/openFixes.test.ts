import { describe, expect, it } from 'vitest'
import { DemoRgsAdapter, LIMITS, capPayout, type DemoStorage } from '../src/rgs/demoAdapter.ts'
import { RgsError } from '../src/rgs/types.ts'
import { MUAY_MAX_WIN, payoutFor } from '../src/games/muayThai/math.ts'
import { MuayThaiEngine } from '../src/games/muayThai/state.ts'

function createMemoryStorage(): DemoStorage & { dump: () => Record<string, string> } {
  const map = new Map<string, string>()
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value)
    },
    removeItem: (key: string) => {
      map.delete(key)
    },
    dump: () => Object.fromEntries(map.entries()),
  }
}

describe('maxWin (100,000 COIN) cap enforcement', () => {
  it('caps Dice payouts at 100,000 COIN while leaving sub-cap payouts unchanged', async () => {
    const adapter = new DemoRgsAdapter({ storage: null })
    await adapter.launchSession({ gameId: 'dice', currency: 'COIN', rtp: 99 })
    await adapter.refillDemo(500000)

    // Normal payout below cap: bet 10 at roll under 50 (1.98x => 19.80)
    let checkedNormal = false
    for (let i = 0; i < 40; i += 1) {
      const res = await adapter.placeBet({
        gameId: 'dice',
        bet: 10,
        params: { mode: 'under', target: 50 },
        idempotencyKey: `dice-norm-${i}`,
      })
      if (res.win) {
        expect(res.payout).toBe(19.8)
        checkedNormal = true
        break
      }
    }
    expect(checkedNormal).toBe(true)

    // High payout above cap: bet 5000 at roll under 4 (24.75x => raw 123,750, must cap to 100,000)
    let checkedCapped = false
    for (let i = 0; i < 300; i += 1) {
      const before = adapter.getSession()!.balance
      const res = await adapter.placeBet({
        gameId: 'dice',
        bet: 5000,
        params: { mode: 'under', target: 4 },
        idempotencyKey: `dice-cap-${i}`,
      })
      if (res.win) {
        expect(res.payout).toBe(LIMITS.maxWin)
        expect(res.profit).toBe(LIMITS.maxWin - 5000)
        expect(res.balance).toBe(Math.round((before - 5000 + LIMITS.maxWin) * 100) / 100)
        checkedCapped = true
        break
      }
    }
    expect(checkedCapped).toBe(true)
  })

  it('caps Limbo payouts at 100,000 COIN', async () => {
    const adapter = new DemoRgsAdapter({ storage: null })
    await adapter.launchSession({ gameId: 'limbo', currency: 'COIN', rtp: 99 })
    await adapter.refillDemo(500000)

    let checkedCapped = false
    for (let i = 0; i < 300; i += 1) {
      const res = await adapter.placeBet({
        gameId: 'limbo',
        bet: 5000,
        params: { target: 25 },
        idempotencyKey: `limbo-cap-${i}`,
      })
      if (res.win) {
        expect(res.payout).toBe(LIMITS.maxWin)
        checkedCapped = true
        break
      }
    }
    expect(checkedCapped).toBe(true)
  })

  it('caps Coin Flip streak payouts at 100,000 COIN', async () => {
    const adapter = new DemoRgsAdapter({ storage: null })
    await adapter.launchSession({ gameId: 'coin-flip', currency: 'COIN', rtp: 99 })
    await adapter.refillDemo(1_000_000)

    // bet 5000: 5 wins => 31.68x => raw 158,400 -> must cap at 100,000
    let checkedCapped = false
    for (let attempt = 0; attempt < 250 && !checkedCapped; attempt += 1) {
      const started = await adapter.startRound({
        gameId: 'coin-flip',
        bet: 5000,
        params: { pick: 'heads' },
        idempotencyKey: `cf-cap-s-${attempt}`,
      })
      for (let step = 1; step <= 5; step += 1) {
        const res = await adapter.stepRound({
          roundId: started.roundId,
          action: { pick: 'heads' },
          idempotencyKey: `cf-cap-${attempt}-${step}`,
        })
        if (res.status === 'lost') break
        if (step === 5) {
          expect(res.payout).toBe(LIMITS.maxWin)
          const before = adapter.getSession()!.balance
          const cashed = await adapter.cashOut({
            roundId: started.roundId,
            idempotencyKey: `cf-cap-cash-${attempt}`,
          })
          expect(cashed.payout).toBe(LIMITS.maxWin)
          expect(cashed.balance).toBe(Math.round((before + LIMITS.maxWin) * 100) / 100)
          checkedCapped = true
        }
      }
    }
    expect(checkedCapped).toBe(true)
  })

  it('caps Muay Thai payouts at 100,000 COIN while keeping sub-cap payouts exact', () => {
    expect(MUAY_MAX_WIN).toBe(100000)
    expect(payoutFor(10, 2.5)).toBe(25)
    expect(payoutFor(5000, 50)).toBe(100000)

    const engine = new MuayThaiEngine()
    engine.beginWaiting(0)
    engine.queueBet(1, 5000, null)
    engine.startFight(100, 100, 0)
    engine.multiplier = 50
    expect(engine.cashOut(1, 50)).toBe(100000)
    expect(engine.slots[0].payout).toBe(100000)
  })

  it('capPayout floors and enforces maxWin cleanly', () => {
    expect(capPayout(0.105)).toBe(0.1)
    expect(capPayout(247500)).toBe(100000)
    expect(capPayout(99999.999)).toBe(99999.99)
    expect(capPayout(-5)).toBe(0)
  })
})

describe('Coin Flip demo reload persistence and anti-replay', () => {
  it('preserves an active winning streak and balance across reload, allows one cash-out, and blocks duplicate credit', async () => {
    const storage = createMemoryStorage()
    const adapter1 = new DemoRgsAdapter({ storage })
    await adapter1.launchSession({ gameId: 'coin-flip', currency: 'COIN', rtp: 99 })

    let activeRoundId = ''
    let expectedBalanceBeforeCash = 0
    let expectedPayout = 0

    for (let i = 0; i < 30; i += 1) {
      const started = await adapter1.startRound({
        gameId: 'coin-flip',
        bet: 10,
        params: { pick: 'heads' },
        idempotencyKey: `p-start-${i}`,
      })
      const stepped = await adapter1.stepRound({
        roundId: started.roundId,
        action: { pick: 'heads' },
        idempotencyKey: `p-step-${i}`,
      })
      if (stepped.status === 'active') {
        activeRoundId = stepped.roundId
        expectedBalanceBeforeCash = stepped.balance
        expectedPayout = stepped.payout
        break
      }
    }
    expect(activeRoundId).not.toBe('')
    expect(expectedPayout).toBe(19.8)

    // Simulate page reload with a fresh DemoRgsAdapter pointing at the same storage
    const adapter2 = new DemoRgsAdapter({ storage })
    const restoredSession = await adapter2.launchSession({ gameId: 'coin-flip', currency: 'COIN', rtp: 99 })
    expect(restoredSession.balance).toBe(expectedBalanceBeforeCash)

    const restoredRound = adapter2.getActiveRound('coin-flip')
    expect(restoredRound).not.toBeNull()
    expect(restoredRound!.roundId).toBe(activeRoundId)
    expect(restoredRound!.step).toBe(1)
    expect(restoredRound!.payout).toBe(19.8)
    expect(restoredRound!.status).toBe('active')

    // Cannot start a second overlapping Coin Flip round
    await expect(
      adapter2.startRound({
        gameId: 'coin-flip',
        bet: 10,
        params: { pick: 'tails' },
        idempotencyKey: 'overlap-start',
      }),
    ).rejects.toBeInstanceOf(RgsError)

    // Cash out the restored streak once
    const cashed = await adapter2.cashOut({
      roundId: activeRoundId,
      idempotencyKey: 'cash-after-reload-1',
    })
    expect(cashed.status).toBe('cashed')
    expect(cashed.payout).toBe(19.8)
    expect(cashed.balance).toBe(Math.round((expectedBalanceBeforeCash + 19.8) * 100) / 100)

    // Second reload must NOT restore the settled round and must preserve credited balance
    const adapter3 = new DemoRgsAdapter({ storage })
    const s3 = await adapter3.launchSession({ gameId: 'coin-flip', currency: 'COIN', rtp: 99 })
    expect(s3.balance).toBe(cashed.balance)
    expect(adapter3.getActiveRound('coin-flip')).toBeNull()

    // Trying to cash out the settled roundId again with a new idempotency key must fail
    await expect(
      adapter3.cashOut({
        roundId: activeRoundId,
        idempotencyKey: 'cash-after-reload-duplicate',
      }),
    ).rejects.toBeInstanceOf(RgsError)
  })

  it('does not let a player escape a lost Coin Flip round by reloading', async () => {
    const storage = createMemoryStorage()
    const adapter1 = new DemoRgsAdapter({ storage })
    await adapter1.launchSession({ gameId: 'coin-flip', currency: 'COIN', rtp: 99 })

    let balanceAfterLoss = 0
    for (let i = 0; i < 40; i += 1) {
      const started = await adapter1.startRound({
        gameId: 'coin-flip',
        bet: 10,
        params: { pick: 'heads' },
        idempotencyKey: `loss-start-${i}`,
      })
      const stepped = await adapter1.stepRound({
        roundId: started.roundId,
        action: { pick: 'heads' },
        idempotencyKey: `loss-step-${i}`,
      })
      if (stepped.status === 'lost') {
        balanceAfterLoss = stepped.balance
        break
      }
      await adapter1.cashOut({ roundId: started.roundId, idempotencyKey: `loss-cash-${i}` })
    }
    expect(balanceAfterLoss).toBeGreaterThan(0)

    const adapter2 = new DemoRgsAdapter({ storage })
    const s2 = await adapter2.launchSession({ gameId: 'coin-flip', currency: 'COIN', rtp: 99 })
    expect(s2.balance).toBe(balanceAfterLoss)
    expect(adapter2.getActiveRound('coin-flip')).toBeNull()
  })

  it('never writes any unrevealed active serverSeed into storage and rotates to a fresh seed on restore', async () => {
    const storage = createMemoryStorage()
    const adapter1 = new DemoRgsAdapter({ storage })
    const s1 = await adapter1.launchSession({ gameId: 'coin-flip', currency: 'COIN', rtp: 99 })

    let activeRoundId = ''
    for (let i = 0; i < 30; i += 1) {
      const started = await adapter1.startRound({
        gameId: 'coin-flip',
        bet: 10,
        params: { pick: 'heads' },
        idempotencyKey: `noseed-start-${i}`,
      })
      const stepped = await adapter1.stepRound({
        roundId: started.roundId,
        action: { pick: 'heads' },
        idempotencyKey: `noseed-step-${i}`,
      })
      if (stepped.status === 'active') {
        activeRoundId = stepped.roundId
        break
      }
    }
    expect(activeRoundId).not.toBe('')

    const dump = storage.dump()
    const raw = Object.values(dump)[0]!
    expect(raw).not.toContain('"serverSeed"')
    const parsed = JSON.parse(raw)
    expect(parsed.v).toBe(2)
    expect(parsed.serverSeed).toBeUndefined()
    expect(parsed.activeCoinFlip.serverSeed).toBeUndefined()

    // While Coin Flip round is active, rotateSeed and setClientSeed must be blocked so active seed cannot leak
    await expect(adapter1.rotateSeed()).rejects.toMatchObject({ code: 'ACTIVE_ROUND' })
    await expect(adapter1.setClientSeed('new-seed-1234')).rejects.toMatchObject({ code: 'ACTIVE_ROUND' })

    // Reload: session gets a fresh server seed hash, and Coin Flip streak stays intact
    const adapter2 = new DemoRgsAdapter({ storage })
    const s2 = await adapter2.launchSession({ gameId: 'coin-flip', currency: 'COIN', rtp: 99 })
    expect(s2.fairness.hashedServerSeed).not.toBe(s1.fairness.hashedServerSeed)
    expect(s2.fairness.nonce).toBe(0)

    const restored = adapter2.getActiveRound('coin-flip')
    expect(restored).not.toBeNull()
    expect(restored!.roundId).toBe(activeRoundId)
    expect(restored!.step).toBe(1)
    expect(restored!.payout).toBe(19.8)

    // Stepping after reload works normally using the fresh server seed
    const nextStep = await adapter2.stepRound({
      roundId: activeRoundId,
      action: { pick: 'heads' },
      idempotencyKey: 'noseed-after-reload-step',
    })
    expect(['active', 'lost']).toContain(nextStep.status)
    if (nextStep.status === 'active') {
      expect(nextStep.step).toBe(2)
      expect(nextStep.payout).toBe(39.6)
    }
  })

  it('rejects replayed settled roundIds and tampered step/payout inflation in storage', async () => {
    const storage = createMemoryStorage()
    const adapter1 = new DemoRgsAdapter({ storage })
    await adapter1.launchSession({ gameId: 'coin-flip', currency: 'COIN', rtp: 99 })

    let roundId = ''
    for (let i = 0; i < 30; i += 1) {
      const started = await adapter1.startRound({
        gameId: 'coin-flip',
        bet: 10,
        params: { pick: 'heads' },
        idempotencyKey: `tamp-s-${i}`,
      })
      const stepped = await adapter1.stepRound({
        roundId: started.roundId,
        action: { pick: 'heads' },
        idempotencyKey: `tamp-st-${i}`,
      })
      if (stepped.status === 'active') {
        roundId = started.roundId
        break
      }
    }
    expect(roundId).not.toBe('')

    const key = Object.keys(storage.dump())[0]!
    const originalRaw = storage.getItem(key)!

    // 1. Tamper step from 1 -> 10 without matching recordedSteps/payout
    const bumpedStep = JSON.parse(originalRaw)
    bumpedStep.activeCoinFlip.step = 10
    storage.setItem(key, JSON.stringify(bumpedStep))
    const aBumped = new DemoRgsAdapter({ storage })
    await aBumped.launchSession({ gameId: 'coin-flip', currency: 'COIN', rtp: 99 })
    expect(aBumped.getActiveRound('coin-flip')).toBeNull()

    // 2. Tamper payout upward directly
    const bumpedPayout = JSON.parse(originalRaw)
    bumpedPayout.activeCoinFlip.payout = 50000
    storage.setItem(key, JSON.stringify(bumpedPayout))
    const aPayout = new DemoRgsAdapter({ storage })
    await aPayout.launchSession({ gameId: 'coin-flip', currency: 'COIN', rtp: 99 })
    expect(aPayout.getActiveRound('coin-flip')).toBeNull()

    // 3. Tamper results to include a losing float/pick mismatch
    const badFloat = JSON.parse(originalRaw)
    badFloat.activeCoinFlip.recordedSteps[0].float = 0.99
    badFloat.activeCoinFlip.recordedSteps[0].pick = 'heads'
    badFloat.activeCoinFlip.recordedSteps[0].result = 'heads'
    storage.setItem(key, JSON.stringify(badFloat))
    const aFloat = new DemoRgsAdapter({ storage })
    await aFloat.launchSession({ gameId: 'coin-flip', currency: 'COIN', rtp: 99 })
    expect(aFloat.getActiveRound('coin-flip')).toBeNull()

    // 4. Restore valid original state, cash out, then try to replay settled roundId
    storage.setItem(key, originalRaw)
    const aValid = new DemoRgsAdapter({ storage })
    await aValid.launchSession({ gameId: 'coin-flip', currency: 'COIN', rtp: 99 })
    expect(aValid.getActiveRound('coin-flip')?.roundId).toBe(roundId)
    await aValid.cashOut({ roundId, idempotencyKey: 'tamp-cash-real' })

    const settledPayload = JSON.parse(storage.getItem(key)!)
    settledPayload.activeCoinFlip = JSON.parse(originalRaw).activeCoinFlip
    storage.setItem(key, JSON.stringify(settledPayload))
    const aReplay = new DemoRgsAdapter({ storage })
    await aReplay.launchSession({ gameId: 'coin-flip', currency: 'COIN', rtp: 99 })
    expect(aReplay.getActiveRound('coin-flip')).toBeNull()
  })
})
