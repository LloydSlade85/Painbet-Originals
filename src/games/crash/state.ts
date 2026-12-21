import {
  CRASH_COUNTDOWN_MS,
  CRASH_HOLD_MS,
  CRASH_MAX_WIN,
  floor2,
  multiplierAt,
  payoutFor,
} from './math.ts'

export type CrashPhase = 'waiting' | 'running' | 'crashed'
export type CrashSlotStatus = 'idle' | 'queued' | 'live' | 'cashed' | 'lost' | 'next'

export interface CrashBetSlot {
  id: 1 | 2
  amount: number
  autoCashOut: number | null
  status: CrashSlotStatus
  cashedAt: number | null
  payout: number
}

export interface CrashCashOutEvent {
  slotId: 1 | 2
  amount: number
  multiplier: number
  payout: number
  auto: boolean
}

export interface CrashTickResult {
  readyToStart: boolean
  readyForNextRound: boolean
  crashed: boolean
  autoCashed: CrashCashOutEvent[]
  lostSlots: (1 | 2)[]
  elapsedMs: number
}

export interface CrashAutoConfig {
  enabled: boolean
  roundsRemaining: number // 0 means infinite while enabled
  infinite: boolean
  stopOnProfit: number // 0 means disabled
  stopOnLoss: number // 0 means disabled
  sessionNet: number
  roundsPlayed: number
}

function emptySlot(id: 1 | 2): CrashBetSlot {
  return {
    id,
    amount: 0,
    autoCashOut: null,
    status: 'idle',
    cashedAt: null,
    payout: 0,
  }
}

export class CrashEngine {
  phase: CrashPhase = 'waiting'
  multiplier = 1
  crashPoint: number | null = null
  countdownMs = CRASH_COUNTDOWN_MS
  nonce = 0
  history: number[] = []
  slots: [CrashBetSlot, CrashBetSlot] = [emptySlot(1), emptySlot(2)]

  private waitEndsAt = 0
  private roundStartedAt = 0
  private crashedAt = 0
  private holdMs = CRASH_HOLD_MS

  slot(id: 1 | 2): CrashBetSlot {
    return this.slots[id - 1]
  }

  /** Lock provably fair seed changes & RTP changes whenever a round is flying or any bet is committed. */
  isFairLocked(): boolean {
    if (this.phase === 'running') return true
    return this.slots.some(
      (s) => s.status === 'live' || s.status === 'queued' || s.status === 'next',
    )
  }

  beginWaiting(nowMs: number, waitMs = CRASH_COUNTDOWN_MS): void {
    this.phase = 'waiting'
    this.multiplier = 1
    this.crashPoint = null
    this.waitEndsAt = nowMs + waitMs
    this.countdownMs = waitMs
    for (const s of this.slots) {
      if (s.status === 'next') {
        s.status = 'queued'
        s.cashedAt = null
        s.payout = 0
      } else if (s.status === 'cashed' || s.status === 'lost' || s.status === 'live') {
        s.amount = 0
        s.autoCashOut = null
        s.status = 'idle'
        s.cashedAt = null
        s.payout = 0
      }
    }
  }

  /**
   * Place or queue a bet on a slot.
   * - During 'waiting': queues immediately for the upcoming round ('queued').
   * - During 'running' or 'crashed': queues for the NEXT round ('next') when slot is idle/cashed/lost.
   * Returns the exact debited amount (>0) if accepted, or 0 if rejected (caller debits balance by returned amount).
   */
  placeBet(id: 1 | 2, amount: number, autoCashOut: number | null): number {
    if (!Number.isFinite(amount) || amount <= 0) return 0
    const cleanAmount = floor2(amount)
    if (cleanAmount <= 0) return 0
    const cleanAuto =
      autoCashOut !== null && Number.isFinite(autoCashOut) && autoCashOut >= 1.01
        ? floor2(autoCashOut)
        : null

    const s = this.slot(id)
    if (this.phase === 'waiting') {
      if (s.status !== 'idle') return 0
      s.amount = cleanAmount
      s.autoCashOut = cleanAuto
      s.status = 'queued'
      s.cashedAt = null
      s.payout = 0
      return cleanAmount
    }

    // Running or crashed: allow queueing for next round if slot is not currently live or already queued for next
    if (s.status === 'live' || s.status === 'next' || s.status === 'queued') return 0
    s.amount = cleanAmount
    s.autoCashOut = cleanAuto
    s.status = 'next'
    s.cashedAt = null
    s.payout = 0
    return cleanAmount
  }

  /**
   * Cancel a queued ('queued' or 'next') bet. Returns exact refund amount (>0) or 0 if not cancellable.
   */
  cancelBet(id: 1 | 2): number {
    const s = this.slot(id)
    if (s.status !== 'queued' && s.status !== 'next') return 0
    const refund = s.amount
    s.amount = 0
    s.autoCashOut = null
    s.status = 'idle'
    s.cashedAt = null
    s.payout = 0
    return refund
  }

  /**
   * Transition from 'waiting' to 'running' with the provably fair crashPoint.
   * Handles instant 1.00x bust immediately on start.
   */
  startRound(
    nowMs: number,
    crashPoint: number,
    nonce: number,
    holdMs = CRASH_HOLD_MS,
  ): { instantBust: boolean; lostSlots: (1 | 2)[] } {
    this.phase = 'running'
    this.multiplier = 1
    this.crashPoint = Math.max(1, floor2(crashPoint))
    this.nonce = nonce
    this.roundStartedAt = nowMs
    this.countdownMs = 0
    this.holdMs = holdMs

    for (const s of this.slots) {
      if (s.status === 'queued' || s.status === 'next') {
        s.status = 'live'
        s.cashedAt = null
        s.payout = 0
      } else {
        s.amount = 0
        s.autoCashOut = null
        s.status = 'idle'
        s.cashedAt = null
        s.payout = 0
      }
    }

    if (this.crashPoint <= 1) {
      const lostSlots = this.finishCrash(nowMs)
      return { instantBust: true, lostSlots }
    }
    return { instantBust: false, lostSlots: [] }
  }

  /**
   * Manual cash-out on a live slot. Idempotent: only succeeds once while running & live.
   */
  cashOut(id: 1 | 2, maxWin = CRASH_MAX_WIN): CrashCashOutEvent | null {
    if (this.phase !== 'running' || this.crashPoint === null) return null
    const s = this.slot(id)
    if (s.status !== 'live') return null
    const mult = Math.min(this.multiplier, this.crashPoint)
    if (mult < 1) return null
    const payout = payoutFor(s.amount, mult, maxWin)
    s.status = 'cashed'
    s.cashedAt = mult
    s.payout = payout
    return {
      slotId: id,
      amount: s.amount,
      multiplier: mult,
      payout,
      auto: false,
    }
  }

  /**
   * Advance the simulation to nowMs.
   * Guarantees autoCashOut triggers accurately whenever crashPoint >= autoCashOut, even if a frame skips past crashPoint!
   */
  tick(nowMs: number, maxWin = CRASH_MAX_WIN): CrashTickResult {
    const res: CrashTickResult = {
      readyToStart: false,
      readyForNextRound: false,
      crashed: false,
      autoCashed: [],
      lostSlots: [],
      elapsedMs: 0,
    }

    if (this.phase === 'waiting') {
      this.countdownMs = Math.max(0, this.waitEndsAt - nowMs)
      res.readyToStart = this.countdownMs <= 0
      return res
    }

    if (this.phase === 'crashed') {
      res.elapsedMs = Math.max(0, this.crashedAt - this.roundStartedAt)
      res.readyForNextRound = nowMs - this.crashedAt >= this.holdMs
      return res
    }

    // Running
    const elapsed = Math.max(0, nowMs - this.roundStartedAt)
    res.elapsedMs = elapsed
    const targetCrash = this.crashPoint ?? 1
    const rawMult = multiplierAt(elapsed)
    const willCrash = rawMult >= targetCrash
    this.multiplier = willCrash ? targetCrash : rawMult

    // Evaluate auto-cashouts BEFORE marking crash so a skipped frame never steals a valid auto-cashout!
    for (const s of this.slots) {
      if (s.status !== 'live' || s.autoCashOut === null) continue
      if (targetCrash >= s.autoCashOut && (rawMult >= s.autoCashOut || willCrash)) {
        const payout = payoutFor(s.amount, s.autoCashOut, maxWin)
        s.status = 'cashed'
        s.cashedAt = s.autoCashOut
        s.payout = payout
        res.autoCashed.push({
          slotId: s.id,
          amount: s.amount,
          multiplier: s.autoCashOut,
          payout,
          auto: true,
        })
      }
    }

    if (willCrash) {
      res.crashed = true
      res.lostSlots = this.finishCrash(nowMs)
    }

    return res
  }

  private finishCrash(nowMs: number): (1 | 2)[] {
    this.phase = 'crashed'
    this.crashedAt = nowMs
    const finalPoint = this.crashPoint ?? 1
    this.multiplier = finalPoint
    this.history = [finalPoint, ...this.history].slice(0, 20)
    const lostSlots: (1 | 2)[] = []
    for (const s of this.slots) {
      if (s.status === 'live') {
        s.status = 'lost'
        s.payout = 0
        lostSlots.push(s.id)
      }
    }
    return lostSlots
  }
}
