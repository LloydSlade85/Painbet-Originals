import type { RgsAdapter, LiveRoundListener } from './adapter.ts'
import {
  RgsError,
  type CashOutRequest,
  type LaunchSessionRequest,
  type LiveBetRequest,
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

async function readJson<T>(response: Response): Promise<T> {
  const body = (await response.json()) as T & { error?: string; code?: string }
  if (!response.ok) {
    throw new RgsError(body.code ?? 'HTTP_ERROR', body.error ?? `RGS HTTP ${response.status}`)
  }
  return body
}

export class HttpRgsAdapter implements RgsAdapter {
  private session: SessionSnapshot | null = null
  private readonly baseUrl: string

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/$/, '')
  }

  async launchSession(request: LaunchSessionRequest): Promise<SessionSnapshot> {
    this.session = await this.post<SessionSnapshot>('/session/launch', request)
    return this.session
  }

  getSession(): SessionSnapshot | null {
    return this.session
  }

  async setRtp(rtp: RtpPreset): Promise<SessionSnapshot> {
    this.session = await this.post<SessionSnapshot>('/session/rtp', { rtp })
    return this.session
  }

  async refillDemo(): Promise<SessionSnapshot> {
    throw new RgsError('DEMO_ONLY', 'Refill is only available on the demo adapter.')
  }

  async placeBet(request: PlaceBetRequest): Promise<RoundResult> {
    const result = await this.post<RoundResult>('/bet', request)
    if (this.session) this.session = { ...this.session, balance: result.balance }
    return result
  }

  async startRound(request: StartRoundRequest): Promise<MultiStepRound> {
    return this.post<MultiStepRound>('/round/start', request)
  }

  async stepRound(request: StepRoundRequest): Promise<MultiStepRound> {
    return this.post<MultiStepRound>('/round/step', request)
  }

  async cashOut(request: CashOutRequest): Promise<MultiStepRound> {
    return this.post<MultiStepRound>('/round/cashout', request)
  }

  subscribeRound(listener: LiveRoundListener): () => void {
    const source = new EventSource(`${this.baseUrl}/crash/stream`)
    source.onmessage = (event) => {
      listener(JSON.parse(event.data) as Parameters<LiveRoundListener>[0])
    }
    return () => source.close()
  }

  async betNextRound(request: LiveBetRequest): Promise<{ betId: string; balance: number }> {
    return this.post('/crash/bet', request)
  }

  async cashOutLive(betId: string): Promise<RoundResult> {
    return this.post('/crash/cashout', { betId })
  }

  async rotateSeed(): Promise<SessionSnapshot> {
    this.session = await this.post<SessionSnapshot>('/fairness/rotate', {})
    return this.session
  }

  async setClientSeed(clientSeed: string): Promise<SessionSnapshot> {
    this.session = await this.post<SessionSnapshot>('/fairness/client-seed', { clientSeed })
    return this.session
  }

  async verifyRound(request: VerifyRoundRequest): Promise<VerifyRoundResult> {
    return this.post<VerifyRoundResult>('/fairness/verify', request)
  }

  private async post<T>(path: string, body: unknown): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    return readJson<T>(response)
  }
}
