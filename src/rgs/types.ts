export const RTP_PRESETS = [96, 97, 98, 99] as const
export type RtpPreset = (typeof RTP_PRESETS)[number]

export const GAME_IDS = [
  'dice',
  'limbo',
  'plinko',
  'wheel',
  'mines',
  'hilo',
  'coinflip',
  'coin-flip',
  'keno',
  'baccarat',
  'crash',
  'muay-thai',
] as const
export type GameId = (typeof GAME_IDS)[number]

export type GameKind = 'single' | 'multistep' | 'live'

export type CurrencyCode = 'COIN' | string

export interface BetLimits {
  min: number
  max: number
  maxWin: number
}

export interface FairnessState {
  hashedServerSeed: string
  clientSeed: string
  nonce: number
  previousServerSeed: string | null
  previousHashedServerSeed: string | null
}

export interface SessionSnapshot {
  sessionId: string
  gameId: GameId
  currency: CurrencyCode
  rtp: RtpPreset
  balance: number
  limits: BetLimits
  fairness: FairnessState
  demo: boolean
}

export interface LaunchSessionRequest {
  gameId: GameId
  currency: CurrencyCode
  rtp: RtpPreset
}

export interface PlaceBetRequest {
  gameId: GameId
  bet: number
  params: Record<string, unknown>
  idempotencyKey: string
}

export interface RoundResult {
  roundId: string
  gameId: GameId
  bet: number
  payout: number
  profit: number
  win: boolean
  multiplier: number
  nonce: number
  rtp: RtpPreset
  hashedServerSeed: string
  clientSeed: string
  outcome: Record<string, unknown>
  balance: number
}

export interface StartRoundRequest {
  gameId: GameId
  bet: number
  params: Record<string, unknown>
  idempotencyKey: string
}

export interface StepRoundRequest {
  roundId: string
  action: Record<string, unknown>
  idempotencyKey: string
}

export interface CashOutRequest {
  roundId: string
  idempotencyKey: string
}

export interface MultiStepRound {
  roundId: string
  gameId: GameId
  bet: number
  step: number
  status: 'active' | 'won' | 'lost' | 'cashed'
  multiplier: number
  payout: number
  cashOutLocked: boolean
  publicState: Record<string, unknown>
  balance: number
  nonce: number
}

export interface LiveRoundSnapshot {
  roundId: string
  phase: 'waiting' | 'running' | 'crashed'
  multiplier: number
  crashPoint: number | null
}

export interface LiveBetRequest {
  bet: number
  autoCashOut: number | null
  idempotencyKey: string
}

export interface VerifyRoundRequest {
  gameId: GameId
  serverSeed: string
  clientSeed: string
  nonce: number
  params: Record<string, unknown>
  rtp: RtpPreset
}

export interface VerifyRoundResult {
  gameId: GameId
  nonce: number
  floats: number[]
  outcome: Record<string, unknown>
}

export class RgsError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'RgsError'
    this.code = code
  }
}

export const STEP0_CASHOUT_LOCKED = 'STEP0_CASHOUT_LOCKED'
