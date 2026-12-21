import { describe, expect, it } from 'vitest'
import { CrashEngine } from '../src/games/crash/state.ts'
import { CRASH_HOLD_MS } from '../src/games/crash/math.ts'

describe('CrashEngine state transitions & balance integrity', () => {
  it('handles place, cancel, manual cashout idempotency, and balance accounting', () => {
    const engine = new CrashEngine()
    let balance = 1000

    engine.beginWaiting(0, 4500)
    expect(engine.isFairLocked()).toBe(false)

    // Place & cancel bet 1 => exact refund
    const d1 = engine.placeBet(1, 100, null)
    expect(d1).toBe(100)
    balance -= d1
    expect(engine.isFairLocked()).toBe(true)

    const r1 = engine.cancelBet(1)
    expect(r1).toBe(100)
    balance += r1
    expect(balance).toBe(1000)
    expect(engine.isFairLocked()).toBe(false)

    // Re-place bet 1 and start round
    balance -= engine.placeBet(1, 50, null)
    expect(balance).toBe(950)
    const start = engine.startRound(4500, 4.0, 1)
    expect(start.instantBust).toBe(false)
    expect(engine.slot(1).status).toBe('live')

    // Tick to ~2.0x and cash out manually
    engine.tick(4500 + 8000)
    expect(engine.multiplier).toBeGreaterThanOrEqual(2.0)
    const ev = engine.cashOut(1)
    expect(ev).not.toBeNull()
    balance += ev!.payout
    expect(engine.slot(1).status).toBe('cashed')

    // Second manual cashout must return null (no double-credit!)
    expect(engine.cashOut(1)).toBeNull()
    expect(balance).toBeGreaterThan(1000)
  })

  it('honors autoCashOut <= crashPoint even when a frame skips far past crashPoint', () => {
    const engine = new CrashEngine()
    engine.beginWaiting(0, 4500)
    expect(engine.placeBet(1, 100, 2.0)).toBe(100)
    expect(engine.placeBet(2, 50, 3.0)).toBe(50)

    engine.startRound(4500, 2.25, 1)
    // Huge frame jump directly past crashPoint
    const tick = engine.tick(4500 + 60_000)
    expect(tick.crashed).toBe(true)
    expect(tick.autoCashed).toHaveLength(1)
    expect(tick.autoCashed[0]).toMatchObject({
      slotId: 1,
      multiplier: 2.0,
      payout: 200,
      auto: true,
    })
    expect(engine.slot(1).status).toBe('cashed')
    expect(engine.slot(2).status).toBe('lost')
    expect(tick.lostSlots).toEqual([2])
  })

  it('handles instant 1.00x bust cleanly and loses all live bets', () => {
    const engine = new CrashEngine()
    engine.beginWaiting(0, 4500)
    expect(engine.placeBet(1, 100, 1.01)).toBe(100)
    const res = engine.startRound(4500, 1.0, 1)
    expect(res.instantBust).toBe(true)
    expect(res.lostSlots).toEqual([1])
    expect(engine.phase).toBe('crashed')
    expect(engine.slot(1).status).toBe('lost')
    expect(engine.history[0]).toBe(1.0)
  })

  it('supports queueing and cancelling a next-round bet while a round is flying', () => {
    const engine = new CrashEngine()
    engine.beginWaiting(0, 4500)
    engine.startRound(4500, 3.0, 1)

    // Queue slot 1 for next round while flying
    expect(engine.placeBet(1, 25, 1.5)).toBe(25)
    expect(engine.slot(1).status).toBe('next')
    // Duplicate queue must be rejected (zero double-debit)
    expect(engine.placeBet(1, 25, 1.5)).toBe(0)

    // Cancel & re-queue
    expect(engine.cancelBet(1)).toBe(25)
    expect(engine.slot(1).status).toBe('idle')
    expect(engine.placeBet(1, 40, 2.0)).toBe(40)
    expect(engine.slot(1).status).toBe('next')

    // Crash current round & hold until next waiting phase
    const crashTick = engine.tick(4500 + 30_000)
    expect(crashTick.crashed).toBe(true)
    const holdTick = engine.tick(4500 + 30_000 + CRASH_HOLD_MS + 10)
    expect(holdTick.readyForNextRound).toBe(true)

    engine.beginWaiting(4500 + 30_000 + CRASH_HOLD_MS + 10, 4500)
    expect(engine.slot(1).status).toBe('queued')
    expect(engine.slot(1).amount).toBe(40)

    engine.startRound(50_000, 5.0, 2)
    expect(engine.slot(1).status).toBe('live')
    expect(engine.slot(1).amount).toBe(40)
  })
})
