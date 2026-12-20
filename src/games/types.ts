import type { SfxEngine } from '../shell/audio.ts'
import type { RgsAdapter } from '../rgs/adapter.ts'
import type { GameId, RoundResult, RtpPreset, SessionSnapshot } from '../rgs/types.ts'

export interface GamePlayRequest {
  bet: number
  idempotencyKey: string
}

export interface GameMountContext {
  stageEl: HTMLElement
  controlsEl: HTMLElement
  rgs: RgsAdapter
  audio: SfxEngine
  getSession: () => SessionSnapshot
  getBet: () => number
  getRtp: () => RtpPreset
  getTurbo?: () => boolean
  onRound: (result: RoundResult) => void
  onQuoteChange: () => void
  onSessionSync?: () => void
}

export interface GameInstance {
  id: GameId
  actionLabel: () => string
  play: (request: GamePlayRequest) => Promise<RoundResult>
  refreshQuote: () => void
  destroy: () => void
  streakActive?: () => boolean
  cashOut?: () => Promise<void>
}

export interface GamePlugin {
  id: GameId
  mount: (ctx: GameMountContext) => GameInstance
}
