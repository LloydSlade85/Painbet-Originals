import { diceWins, quoteDice, rollFromFloat, type DiceMode } from '../games/dice/math.ts'
import { clampLimboTarget, limboResultFromFloat, limboWins, quoteLimbo } from '../games/limbo/math.ts'
import {
  clampRisk,
  clampRows,
  pathFromFloats,
  payoutForBucket,
  quotePlinko,
} from '../games/plinko/math.ts'
import { clampCoinSide, coinFromFloat, streakMultiplier } from '../games/coinFlip/math.ts'
import type { RgsAdapter, LiveRoundListener } from './adapter.ts'
import {
  generateFloats,
  hashServerSeed,
  hmacFloat,
  randomHex,
} from './provablyFair.ts'
import {
  RgsError,
  STEP0_CASHOUT_LOCKED,
  type CashOutRequest,
  type LaunchSessionRequest,
  type LiveBetRequest,
  type LiveRoundSnapshot,
  type MultiStepRound,
  type PlaceBetRequest,
  type RoundResult,
  type RtpPreset,
  type SessionSnapshot,
  type StartRoundRequest,
  type StepRoundRequest,
  type VerifyRoundRequest,
  type VerifyRoundResult,
} from './types.ts'

const DEMO_BALANCE = 10000
const LIMITS = { min: 0.1, max: 5000, maxWin: 100000 }

interface StoredRound {
  result: RoundResult
  serverSeed: string
}

interface ActiveMultiRound {
  round: MultiStepRound
  serverSeed: string
  clientSeed: string
  nonce: number
  rtp: RtpPreset
  mines: number[]
}

function money(value: number): number {
  return Math.round(value * 100) / 100
}

function floorMoney(value: number): number {
  return Math.floor(value * 100 + 1e-9) / 100
}

function asDiceMode(value: unknown): DiceMode {
  return value === 'over' ? 'over' : 'under'
}

export class DemoRgsAdapter implements RgsAdapter {
  private session: SessionSnapshot | null = null
  private serverSeed = ''
  private readonly bets = new Map<string, RoundResult>()
  private readonly rounds = new Map<string, StoredRound>()
  private readonly multi = new Map<string, ActiveMultiRound>()
  private readonly multiIdempotency = new Map<string, MultiStepRound>()
  private liveListeners = new Set<LiveRoundListener>()
  private liveTimer: ReturnType<typeof setInterval> | null = null
  private liveSnapshot: LiveRoundSnapshot = {
    roundId: 'crash-idle',
    phase: 'waiting',
    multiplier: 1,
    crashPoint: null,
  }
  private liveBets = new Map<string, { bet: number; autoCashOut: number | null }>()
  private betChain: Promise<void> = Promise.resolve()

  async launchSession(request: LaunchSessionRequest): Promise<SessionSnapshot> {
    this.serverSeed = randomHex(32)
    const hashedServerSeed = await hashServerSeed(this.serverSeed)
    this.session = {
      sessionId: `demo-${randomHex(8)}`,
      gameId: request.gameId,
      currency: request.currency,
      rtp: request.rtp,
      balance: DEMO_BALANCE,
      limits: { ...LIMITS },
      fairness: {
        hashedServerSeed,
        clientSeed: randomHex(8),
        nonce: 0,
        previousServerSeed: null,
        previousHashedServerSeed: null,
      },
      demo: true,
    }
    return this.snapshot()
  }

  getSession(): SessionSnapshot | null {
    return this.session ? this.snapshot() : null
  }

  async setRtp(rtp: RtpPreset): Promise<SessionSnapshot> {
    const session = this.requireSession()
    session.rtp = rtp
    return this.snapshot()
  }

  async refillDemo(amount = DEMO_BALANCE): Promise<SessionSnapshot> {
    const session = this.requireSession()
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new RgsError('BAD_AMOUNT', 'Refill amount must be positive.')
    }
    session.balance = money(session.balance + floorMoney(amount))
    return this.snapshot()
  }

  async placeBet(request: PlaceBetRequest): Promise<RoundResult> {
    const run = this.betChain.then(() => this.placeBetLocked(request))
    this.betChain = run.then(() => undefined, () => undefined)
    return run
  }

  private async placeBetLocked(request: PlaceBetRequest): Promise<RoundResult> {
    const cached = this.bets.get(request.idempotencyKey)
    if (cached) return cached

    const session = this.requireSession()
    this.assertBet(request.bet)
    if (session.balance < request.bet) {
      throw new RgsError('INSUFFICIENT_FUNDS', 'Not enough COIN for this bet.')
    }

    const nonce = session.fairness.nonce
    const float = await hmacFloat(this.serverSeed, session.fairness.clientSeed, nonce, 0)
    const outcome = await this.resolveSingle(request, float, session.rtp, nonce)
    session.balance = money(session.balance - request.bet + outcome.payout)
    session.fairness.nonce += 1

    const result: RoundResult = {
      roundId: `rnd-${nonce}-${randomHex(4)}`,
      gameId: request.gameId,
      bet: request.bet,
      payout: outcome.payout,
      profit: money(outcome.payout - request.bet),
      win: outcome.win,
      multiplier: outcome.multiplier,
      nonce,
      rtp: session.rtp,
      hashedServerSeed: session.fairness.hashedServerSeed,
      clientSeed: session.fairness.clientSeed,
      outcome: outcome.payload,
      balance: session.balance,
    }
    this.bets.set(request.idempotencyKey, result)
    this.rounds.set(result.roundId, { result, serverSeed: this.serverSeed })
    return result
  }

  async startRound(request: StartRoundRequest): Promise<MultiStepRound> {
    const run = this.betChain.then(() => this.startRoundLocked(request))
    this.betChain = run.then(() => undefined, () => undefined)
    return run
  }

  private async startRoundLocked(request: StartRoundRequest): Promise<MultiStepRound> {
    const cached = this.multiIdempotency.get(request.idempotencyKey)
    if (cached) return cached

    const session = this.requireSession()
    this.assertBet(request.bet)
    if (session.balance < request.bet) {
      throw new RgsError('INSUFFICIENT_FUNDS', 'Not enough COIN for this bet.')
    }

    const nonce = session.fairness.nonce
    session.balance = money(session.balance - request.bet)
    session.fairness.nonce += 1

    if (request.gameId === 'coin-flip') {
      const round: MultiStepRound = {
        roundId: `cf-${nonce}-${randomHex(4)}`,
        gameId: 'coin-flip',
        bet: request.bet,
        step: 0,
        status: 'active',
        multiplier: 1,
        payout: 0,
        cashOutLocked: true,
        publicState: { pick: clampCoinSide(request.params.pick), results: [] },
        balance: session.balance,
        nonce,
      }
      this.multi.set(round.roundId, {
        round,
        serverSeed: this.serverSeed,
        clientSeed: session.fairness.clientSeed,
        nonce,
        rtp: session.rtp,
        mines: [],
      })
      this.multiIdempotency.set(request.idempotencyKey, round)
      return { ...round, publicState: { ...round.publicState } }
    }

    const mineCount = Math.max(1, Math.min(24, Number(request.params.mines ?? 3)))
    const floats = await generateFloats({
      serverSeed: this.serverSeed,
      clientSeed: session.fairness.clientSeed,
      nonce,
      count: 24,
    })
    const tiles = Array.from({ length: 25 }, (_, i) => i)
    for (let i = tiles.length - 1; i > 0; i -= 1) {
      const j = Math.floor(floats[i % floats.length] * (i + 1))
      const tmp = tiles[i]
      tiles[i] = tiles[j]
      tiles[j] = tmp
    }

    const round: MultiStepRound = {
      roundId: `ms-${nonce}-${randomHex(4)}`,
      gameId: request.gameId,
      bet: request.bet,
      step: 0,
      status: 'active',
      multiplier: 1,
      payout: 0,
      cashOutLocked: true,
      publicState: { revealed: [], mines: mineCount },
      balance: session.balance,
      nonce,
    }
    this.multi.set(round.roundId, {
      round,
      serverSeed: this.serverSeed,
      clientSeed: session.fairness.clientSeed,
      nonce,
      rtp: session.rtp,
      mines: tiles.slice(0, mineCount),
    })
    this.multiIdempotency.set(request.idempotencyKey, round)
    return { ...round, publicState: { ...round.publicState } }
  }

  async stepRound(request: StepRoundRequest): Promise<MultiStepRound> {
    const run = this.betChain.then(() => this.stepRoundLocked(request))
    this.betChain = run.then(() => undefined, () => undefined)
    return run
  }

  private async stepRoundLocked(request: StepRoundRequest): Promise<MultiStepRound> {
    const cached = this.multiIdempotency.get(request.idempotencyKey)
    if (cached) return cached

    const session = this.requireSession()
    const active = this.multi.get(request.roundId)
    if (!active || active.round.status !== 'active') {
      throw new RgsError('ROUND_INACTIVE', 'No active multi-step round.')
    }

    if (active.round.gameId === 'coin-flip') {
      const pick = clampCoinSide(request.action.pick)
      const float = await hmacFloat(active.serverSeed, active.clientSeed, active.nonce, active.round.step)
      const result = coinFromFloat(float)
      const results = Array.isArray(active.round.publicState.results)
        ? [...(active.round.publicState.results as string[])]
        : []
      results.push(result)
      active.round.step += 1
      active.round.publicState = { pick, results, result, float }
      if (result !== pick) {
        active.round.status = 'lost'
        active.round.multiplier = 0
        active.round.payout = 0
        active.round.cashOutLocked = true
      } else {
        active.round.cashOutLocked = false
        active.round.multiplier = streakMultiplier(active.round.step, active.rtp)
        active.round.payout = floorMoney(active.round.bet * active.round.multiplier)
      }
      active.round.balance = session.balance
      const snapshot = { ...active.round, publicState: { ...active.round.publicState } }
      this.multiIdempotency.set(request.idempotencyKey, snapshot)
      return snapshot
    }

    const tile = Number(request.action.tile ?? active.round.step)
    const revealed = Array.isArray(active.round.publicState.revealed)
      ? [...(active.round.publicState.revealed as number[])]
      : []
    if (revealed.includes(tile)) {
      throw new RgsError('TILE_USED', 'That tile is already revealed.')
    }

    active.round.step += 1
    active.round.cashOutLocked = false
    revealed.push(tile)

    if (active.mines.includes(tile)) {
      active.round.status = 'lost'
      active.round.multiplier = 0
      active.round.payout = 0
      active.round.publicState = { ...active.round.publicState, revealed, hit: tile }
    } else {
      const rtpFactor = active.rtp / 100
      active.round.multiplier = Math.floor((1 + active.round.step * 0.35) * rtpFactor * 10000) / 10000
      active.round.payout = floorMoney(active.round.bet * active.round.multiplier)
      active.round.publicState = { ...active.round.publicState, revealed }
    }

    active.round.balance = session.balance
    const snapshot = { ...active.round, publicState: { ...active.round.publicState } }
    this.multiIdempotency.set(request.idempotencyKey, snapshot)
    return snapshot
  }

  async cashOut(request: CashOutRequest): Promise<MultiStepRound> {
    const run = this.betChain.then(() => this.cashOutLocked(request))
    this.betChain = run.then(() => undefined, () => undefined)
    return run
  }

  private async cashOutLocked(request: CashOutRequest): Promise<MultiStepRound> {
    const cached = this.multiIdempotency.get(request.idempotencyKey)
    if (cached) return cached

    const session = this.requireSession()
    const active = this.multi.get(request.roundId)
    if (!active || active.round.status !== 'active') {
      throw new RgsError('ROUND_INACTIVE', 'No active multi-step round.')
    }
    if (active.round.step < 1) {
      throw new RgsError(
        STEP0_CASHOUT_LOCKED,
        'Cash out is locked until the first step resolves.',
      )
    }

    active.round.status = 'cashed'
    active.round.cashOutLocked = false
    session.balance = money(session.balance + active.round.payout)
    active.round.balance = session.balance
    const snapshot = { ...active.round, publicState: { ...active.round.publicState } }
    this.multiIdempotency.set(request.idempotencyKey, snapshot)
    return snapshot
  }

  subscribeRound(listener: LiveRoundListener): () => void {
    this.liveListeners.add(listener)
    listener(this.liveSnapshot)
    this.ensureLiveLoop()
    return () => {
      this.liveListeners.delete(listener)
      if (this.liveListeners.size === 0 && this.liveTimer) {
        clearInterval(this.liveTimer)
        this.liveTimer = null
      }
    }
  }

  async betNextRound(request: LiveBetRequest): Promise<{ betId: string; balance: number }> {
    const session = this.requireSession()
    this.assertBet(request.bet)
    if (session.balance < request.bet) {
      throw new RgsError('INSUFFICIENT_FUNDS', 'Not enough COIN for this bet.')
    }
    session.balance = money(session.balance - request.bet)
    const betId = `live-${randomHex(6)}`
    this.liveBets.set(betId, { bet: request.bet, autoCashOut: request.autoCashOut })
    return { betId, balance: session.balance }
  }

  async cashOutLive(betId: string): Promise<RoundResult> {
    const session = this.requireSession()
    const liveBet = this.liveBets.get(betId)
    if (!liveBet) throw new RgsError('LIVE_BET_MISSING', 'No live bet to cash out.')
    if (this.liveSnapshot.phase !== 'running') {
      throw new RgsError('LIVE_NOT_RUNNING', 'Crash round is not running.')
    }
    const multiplier = this.liveSnapshot.multiplier
    const payout = floorMoney(liveBet.bet * multiplier)
    session.balance = money(session.balance + payout)
    this.liveBets.delete(betId)
    return {
      roundId: this.liveSnapshot.roundId,
      gameId: 'crash',
      bet: liveBet.bet,
      payout,
      profit: money(payout - liveBet.bet),
      win: true,
      multiplier,
      nonce: session.fairness.nonce,
      rtp: session.rtp,
      hashedServerSeed: session.fairness.hashedServerSeed,
      clientSeed: session.fairness.clientSeed,
      outcome: { crashPoint: this.liveSnapshot.crashPoint, cashedAt: multiplier },
      balance: session.balance,
    }
  }

  async rotateSeed(): Promise<SessionSnapshot> {
    const session = this.requireSession()
    session.fairness.previousServerSeed = this.serverSeed
    session.fairness.previousHashedServerSeed = session.fairness.hashedServerSeed
    this.serverSeed = randomHex(32)
    session.fairness.hashedServerSeed = await hashServerSeed(this.serverSeed)
    session.fairness.nonce = 0
    return this.snapshot()
  }

  async setClientSeed(clientSeed: string): Promise<SessionSnapshot> {
    const session = this.requireSession()
    const trimmed = clientSeed.trim()
    if (trimmed.length < 4 || trimmed.length > 64) {
      throw new RgsError('BAD_CLIENT_SEED', 'Client seed must be 4–64 characters.')
    }
    session.fairness.previousServerSeed = this.serverSeed
    session.fairness.previousHashedServerSeed = session.fairness.hashedServerSeed
    this.serverSeed = randomHex(32)
    session.fairness.hashedServerSeed = await hashServerSeed(this.serverSeed)
    session.fairness.clientSeed = trimmed
    session.fairness.nonce = 0
    return this.snapshot()
  }

  async verifyRound(request: VerifyRoundRequest): Promise<VerifyRoundResult> {
    const floats = await generateFloats({
      serverSeed: request.serverSeed,
      clientSeed: request.clientSeed,
      nonce: request.nonce,
      count: request.gameId === 'plinko' ? 16 : 8,
    })
    if (request.gameId === 'dice') {
      const mode = asDiceMode(request.params.mode)
      const target = Number(request.params.target ?? 50)
      const roll = rollFromFloat(floats[0])
      const quote = quoteDice(target, mode, request.rtp)
      const win = diceWins(roll, quote.target, quote.mode)
      return {
        gameId: 'dice',
        nonce: request.nonce,
        floats,
        outcome: {
          roll,
          mode: quote.mode,
          target: quote.target,
          winChance: quote.winChance,
          multiplier: quote.multiplier,
          win,
        },
      }
    }
    if (request.gameId === 'limbo') {
      const quote = quoteLimbo(Number(request.params.target ?? 2), request.rtp)
      const result = limboResultFromFloat(floats[0], request.rtp)
      const win = limboWins(result, quote.target)
      return {
        gameId: 'limbo',
        nonce: request.nonce,
        floats,
        outcome: {
          result,
          target: quote.target,
          winChance: quote.winChance,
          multiplier: quote.multiplier,
          win,
        },
      }
    }
    if (request.gameId === 'coin-flip') {
      const result = coinFromFloat(floats[0] ?? 0)
      return {
        gameId: 'coin-flip',
        nonce: request.nonce,
        floats: floats.slice(0, 1),
        outcome: { result, float: floats[0] ?? 0 },
      }
    }
    if (request.gameId === 'plinko') {
      const rows = clampRows(Number(request.params.rows ?? 16))
      const risk = clampRisk(request.params.risk)
      const quote = quotePlinko(risk, rows, request.rtp)
      const path = pathFromFloats(floats, rows)
      const multiplier = quote.multipliers[path.bucket] ?? 0
      return {
        gameId: 'plinko',
        nonce: request.nonce,
        floats: floats.slice(0, rows),
        outcome: {
          rows,
          risk,
          steps: path.steps,
          bucket: path.bucket,
          multiplier,
          win: multiplier >= 1,
        },
      }
    }
    return {
      gameId: request.gameId,
      nonce: request.nonce,
      floats,
      outcome: { floats },
    }
  }

  private async resolveSingle(
    request: PlaceBetRequest,
    float: number,
    rtp: RtpPreset,
    nonce: number,
  ): Promise<{ win: boolean; payout: number; multiplier: number; payload: Record<string, unknown> }> {
    if (request.gameId === 'dice') {
      const mode = asDiceMode(request.params.mode)
      const target = Number(request.params.target ?? 50)
      const quote = quoteDice(target, mode, rtp)
      const roll = rollFromFloat(float)
      const win = diceWins(roll, quote.target, quote.mode)
      const payout = win ? floorMoney(request.bet * quote.multiplier) : 0
      return {
        win,
        payout,
        multiplier: win ? quote.multiplier : 0,
        payload: {
          roll,
          mode: quote.mode,
          target: quote.target,
          winChance: quote.winChance,
          quotedMultiplier: quote.multiplier,
        },
      }
    }
    if (request.gameId === 'limbo') {
      const quote = quoteLimbo(clampLimboTarget(Number(request.params.target ?? 2)), rtp)
      const result = limboResultFromFloat(float, rtp)
      const win = limboWins(result, quote.target)
      const payout = win ? floorMoney(request.bet * quote.multiplier) : 0
      return {
        win,
        payout,
        multiplier: win ? quote.multiplier : 0,
        payload: {
          result,
          target: quote.target,
          winChance: quote.winChance,
          quotedMultiplier: quote.multiplier,
        },
      }
    }
    if (request.gameId === 'plinko') {
      const session = this.requireSession()
      const rows = clampRows(Number(request.params.rows ?? 16))
      const risk = clampRisk(request.params.risk)
      const quote = quotePlinko(risk, rows, rtp)
      const floats = await generateFloats({
        serverSeed: this.serverSeed,
        clientSeed: session.fairness.clientSeed,
        nonce,
        count: rows,
      })
      const path = pathFromFloats(floats, rows)
      const multiplier = quote.multipliers[path.bucket] ?? 0
      const payout = payoutForBucket(request.bet, multiplier)
      return {
        win: multiplier >= 1,
        payout,
        multiplier,
        payload: {
          rows,
          risk,
          steps: path.steps,
          bucket: path.bucket,
          multiplier,
          floats,
        },
      }
    }
    throw new RgsError('GAME_NOT_LIVE', `${request.gameId} is not playable in this build yet.`)
  }

  private ensureLiveLoop(): void {
    if (this.liveTimer) return
    this.liveTimer = setInterval(() => {
      if (this.liveSnapshot.phase === 'waiting') {
        this.liveSnapshot = {
          roundId: `crash-${randomHex(4)}`,
          phase: 'running',
          multiplier: 1,
          crashPoint: 1.5,
        }
      } else if (this.liveSnapshot.phase === 'running') {
        const next = money(this.liveSnapshot.multiplier + 0.05)
        if (this.liveSnapshot.crashPoint !== null && next >= this.liveSnapshot.crashPoint) {
          this.liveSnapshot = { ...this.liveSnapshot, phase: 'crashed', multiplier: this.liveSnapshot.crashPoint }
        } else {
          this.liveSnapshot = { ...this.liveSnapshot, multiplier: next }
        }
      } else {
        this.liveSnapshot = {
          roundId: this.liveSnapshot.roundId,
          phase: 'waiting',
          multiplier: 1,
          crashPoint: null,
        }
      }
      for (const listener of this.liveListeners) listener(this.liveSnapshot)
    }, 250)
  }

  private assertBet(bet: number): void {
    if (
      !Number.isFinite(bet) ||
      bet < LIMITS.min ||
      bet > LIMITS.max ||
      Math.abs(bet * 100 - Math.round(bet * 100)) > 1e-6
    ) {
      throw new RgsError('BAD_BET', `Bet must be between ${LIMITS.min} and ${LIMITS.max} COIN (max 2 decimals).`)
    }
  }

  private requireSession(): SessionSnapshot {
    if (!this.session) throw new RgsError('NO_SESSION', 'Launch a session first.')
    return this.session
  }

  private snapshot(): SessionSnapshot {
    const session = this.requireSession()
    return {
      ...session,
      limits: { ...session.limits },
      fairness: { ...session.fairness },
    }
  }
}
