import type { RtpPreset } from '../../rgs/types.ts'
import { generateFloats } from '../../rgs/provablyFair.ts'
import { MUAY_WINNER_CURSOR, crashPointFromFloat, winnerFromFloat, winnerPayoutFor, type MuayFighter } from './math.ts'

export interface MuayRoundOutcome {
  /** Float 0: HMAC cursor 0, first 4 bytes. */
  crashFloat: number
  crashPoint: number
  /** Float from HMAC cursor 1. */
  winnerFloat: number
  winner: MuayFighter
}

/**
 * Draws the crash point (cursor 0) and the fight winner (cursor 1) for one nonce.
 * Both are fixed by the seeds and nonce before the bell, so the winner is committed in advance.
 */
export async function drawRoundOutcome(options: {
  serverSeed: string
  clientSeed: string
  nonce: number
  rtp: RtpPreset
}): Promise<MuayRoundOutcome> {
  const [crashFloats, winnerFloats] = await Promise.all([
    generateFloats({ serverSeed: options.serverSeed, clientSeed: options.clientSeed, nonce: options.nonce, cursor: 0, count: 1 }),
    generateFloats({ serverSeed: options.serverSeed, clientSeed: options.clientSeed, nonce: options.nonce, cursor: MUAY_WINNER_CURSOR, count: 1 }),
  ])
  const crashFloat = crashFloats[0] ?? 0
  const winnerFloat = winnerFloats[0] ?? 0
  return {
    crashFloat,
    crashPoint: crashPointFromFloat(crashFloat, options.rtp),
    winnerFloat,
    winner: winnerFromFloat(winnerFloat),
  }
}

export type WinnerBetStatus = 'idle' | 'placed' | 'live' | 'won' | 'lost'

export interface WinnerBetSnapshot {
  pick: MuayFighter | null
  amount: number
  status: WinnerBetStatus
  payout: number
  rtp: RtpPreset | null
}

/**
 * Side bet on which fighter wins.
 * idle → placed (before the bell) → live (fight running, locked) → won/lost (at the KO) → idle (next wait).
 */
export class WinnerBet {
  pick: MuayFighter | null = null
  amount = 0
  status: WinnerBetStatus = 'idle'
  payout = 0
  rtp: RtpPreset | null = null

  snapshot(): WinnerBetSnapshot {
    return { pick: this.pick, amount: this.amount, status: this.status, payout: this.payout, rtp: this.rtp }
  }

  /** True while a stake is held for the current or upcoming fight. */
  get hasStake(): boolean {
    return this.status === 'placed' || this.status === 'live'
  }

  /** Place (or replace) the pick before the bell. Returns the stake to debit, or null if not allowed. */
  place(phase: string, pick: MuayFighter, amount: number): { debit: number; refund: number } | null {
    if (phase !== 'waiting') return null
    if (this.status !== 'idle' && this.status !== 'placed') return null
    if (pick !== 'red' && pick !== 'green') return null
    if (!Number.isFinite(amount) || amount <= 0) return null
    const refund = this.status === 'placed' ? this.amount : 0
    this.pick = pick
    this.amount = amount
    this.status = 'placed'
    this.payout = 0
    this.rtp = null
    return { debit: amount, refund }
  }

  /** Cancel a placed bet before the bell. Returns the refund, or 0 if not allowed. */
  cancel(phase: string): number {
    if (phase !== 'waiting' || this.status !== 'placed') return 0
    const refund = this.amount
    this.status = 'idle'
    this.amount = 0
    this.pick = null
    this.payout = 0
    return refund
  }

  /** Lock the bet when the bell rings and remember the RTP in force for this fight. */
  lock(rtp: RtpPreset): void {
    if (this.status === 'placed') {
      this.status = 'live'
      this.rtp = rtp
    }
  }

  /** Settle at the KO. Returns the payout credited (0 on a loss or with no bet). */
  settle(winner: MuayFighter, rtp: RtpPreset): number {
    if (this.status !== 'live') return 0
    const betRtp = this.rtp ?? rtp
    if (this.pick === winner) {
      this.status = 'won'
      this.payout = winnerPayoutFor(this.amount, betRtp)
      return this.payout
    }
    this.status = 'lost'
    this.payout = 0
    return 0
  }

  /** Clear a settled bet when the next countdown begins. */
  reset(): void {
    if (this.status === 'won' || this.status === 'lost') {
      this.status = 'idle'
      this.amount = 0
      this.payout = 0
      this.rtp = null
      this.pick = null
    }
  }
}

/** Seed and RTP changes are blocked while a fight is active or any stake (crash or winner) is held for it. */
export function fairnessLocked(input: {
  phase: string
  starting: boolean
  slotStatuses: string[]
  winnerStatus: WinnerBetStatus
}): boolean {
  return (
    input.phase === 'running' ||
    input.starting ||
    input.slotStatuses.some((s) => s === 'live' || s === 'queued') ||
    input.winnerStatus === 'placed' ||
    input.winnerStatus === 'live'
  )
}
