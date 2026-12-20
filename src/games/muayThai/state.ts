import { MUAY_KO_HOLD_MS, crashPointFromFloat, multiplierAt, payoutFor, type MuayFighter } from './math.ts'
import type { RtpPreset } from '../../rgs/types.ts'

export type MuayPhase = 'waiting' | 'running' | 'crashed'
export type BetStatus = 'idle' | 'queued' | 'live' | 'cashed' | 'lost'

export interface MuayBetSlot {
  id: 1 | 2
  amount: number
  autoCashOut: number | null
  status: BetStatus
  cashedAt: number | null
  payout: number
}

export interface MuayRoundSnapshot {
  phase: MuayPhase
  multiplier: number
  crashPoint: number | null
  countdownMs: number
  nonce: number
  history: number[]
  slots: [MuayBetSlot, MuayBetSlot]
  winner: MuayFighter | null
}

function emptySlot(id: 1 | 2, amount = 10): MuayBetSlot {
  return { id, amount, autoCashOut: null, status: 'idle', cashedAt: null, payout: 0 }
}

export class MuayThaiEngine {
  phase: MuayPhase = 'waiting'
  multiplier = 1
  crashPoint: number | null = null
  countdownMs = 4000
  nonce = 0
  history: number[] = []
  slots: [MuayBetSlot, MuayBetSlot] = [emptySlot(1), emptySlot(2)]
  /** Fight winner committed at the bell from HMAC cursor 1; null before the fight and during the next wait. */
  winner: MuayFighter | null = null
  /** Winner of the most recent finished fight, for display and verification. */
  lastWinner: MuayFighter | null = null
  private runStartedAt = 0
  private crashStartedAt = 0
  private waitStartedAt = 0
  private waitDuration = 4000

  snapshot(): MuayRoundSnapshot {
    return {
      phase: this.phase,
      multiplier: this.multiplier,
      crashPoint: this.crashPoint,
      countdownMs: this.countdownMs,
      nonce: this.nonce,
      history: this.history.slice(),
      slots: [{ ...this.slots[0] }, { ...this.slots[1] }],
      winner: this.winner,
    }
  }

  beginWaiting(now: number, countdownMs = 4000): void {
    this.phase = 'waiting'
    this.multiplier = 1
    this.crashPoint = null
    if (this.winner !== null) this.lastWinner = this.winner
    this.winner = null
    this.countdownMs = countdownMs
    this.waitDuration = countdownMs
    this.waitStartedAt = now
    for (const slot of this.slots) {
      if (slot.status === 'cashed' || slot.status === 'lost') {
        slot.status = 'idle'
        slot.cashedAt = null
        slot.payout = 0
      }
    }
  }

  queueBet(id: 1 | 2, amount: number, autoCashOut: number | null): boolean {
    const slot = this.slots[id - 1]
    if (!slot || slot.status === 'queued' || slot.status === 'live') return false
    slot.amount = amount
    slot.autoCashOut = autoCashOut
    slot.status = this.phase === 'waiting' ? 'queued' : 'queued'
    slot.cashedAt = null
    slot.payout = 0
    return true
  }

  cancelBet(id: 1 | 2): boolean {
    const slot = this.slots[id - 1]
    if (!slot || slot.status !== 'queued' || this.phase !== 'waiting') return false
    slot.status = 'idle'
    return true
  }

  startFight(now: number, crashPoint: number, nonce: number, winner: MuayFighter | null = null): void {
    this.winner = winner
    this.phase = 'running'
    this.multiplier = 1
    this.crashPoint = crashPoint
    this.nonce = nonce
    this.runStartedAt = now
    this.countdownMs = 0
    for (const slot of this.slots) {
      if (slot.status === 'queued') slot.status = 'live'
    }
  }

  tick(now: number): { crashed: boolean; autoCashed: Array<1 | 2> } {
    const autoCashed: Array<1 | 2> = []
    if (this.phase === 'waiting') {
      this.countdownMs = Math.max(0, this.waitDuration - (now - this.waitStartedAt))
      return { crashed: false, autoCashed }
    }
    if (this.phase === 'crashed') {
      return { crashed: now - this.crashStartedAt >= MUAY_KO_HOLD_MS, autoCashed }
    }
    const next = multiplierAt(now - this.runStartedAt)
    const crashAt = this.crashPoint ?? 1
    for (const slot of this.slots) {
      if (slot.status === 'live' && slot.autoCashOut && next >= slot.autoCashOut && slot.autoCashOut < crashAt) {
        this.cashOut(slot.id, slot.autoCashOut)
        autoCashed.push(slot.id)
      }
    }
    if (next >= crashAt) {
      this.multiplier = crashAt
      this.crash(now)
      return { crashed: true, autoCashed }
    }
    this.multiplier = next
    return { crashed: false, autoCashed }
  }

  cashOut(id: 1 | 2, at = this.multiplier): number {
    const slot = this.slots[id - 1]
    if (!slot || slot.status !== 'live' || this.phase !== 'running') return 0
    if (this.crashPoint !== null && at >= this.crashPoint) return 0
    slot.status = 'cashed'
    slot.cashedAt = at
    slot.payout = payoutFor(slot.amount, at)
    return slot.payout
  }

  crash(now: number): void {
    this.phase = 'crashed'
    this.crashStartedAt = now
    if (this.crashPoint !== null) {
      this.multiplier = this.crashPoint
      this.history.unshift(this.crashPoint)
      this.history = this.history.slice(0, 16)
    }
    for (const slot of this.slots) {
      if (slot.status === 'live') {
        slot.status = 'lost'
        slot.payout = 0
      }
    }
  }

  crashFromFloat(u: number, rtp: RtpPreset): number {
    return crashPointFromFloat(u, rtp)
  }
}
