import type {
  CashOutRequest,
  LaunchSessionRequest,
  LiveBetRequest,
  LiveRoundSnapshot,
  MultiStepRound,
  PlaceBetRequest,
  RoundResult,
  RtpPreset,
  SessionSnapshot,
  StartRoundRequest,
  StepRoundRequest,
  VerifyRoundRequest,
  VerifyRoundResult,
} from './types.ts'

export type LiveRoundListener = (snapshot: LiveRoundSnapshot) => void

export interface RgsAdapter {
  launchSession(request: LaunchSessionRequest): Promise<SessionSnapshot>
  getSession(): SessionSnapshot | null
  setRtp(rtp: RtpPreset): Promise<SessionSnapshot>
  refillDemo(amount?: number): Promise<SessionSnapshot>
  placeBet(request: PlaceBetRequest): Promise<RoundResult>
  startRound(request: StartRoundRequest): Promise<MultiStepRound>
  stepRound(request: StepRoundRequest): Promise<MultiStepRound>
  cashOut(request: CashOutRequest): Promise<MultiStepRound>
  getActiveRound?(gameId: import('./types.ts').GameId): MultiStepRound | null
  subscribeRound(listener: LiveRoundListener): () => void
  betNextRound(request: LiveBetRequest): Promise<{ betId: string; balance: number }>
  cashOutLive(betId: string): Promise<RoundResult>
  rotateSeed(): Promise<SessionSnapshot>
  setClientSeed(clientSeed: string): Promise<SessionSnapshot>
  verifyRound(request: VerifyRoundRequest): Promise<VerifyRoundResult>
}
