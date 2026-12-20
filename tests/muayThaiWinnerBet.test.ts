import { describe, expect, it } from 'vitest'
import {
  MUAY_MAX_WIN,
  MUAY_WINNER_CURSOR,
  crashPointFromFloat,
  payoutFor,
  winnerFromFloat,
  winnerMultiplier,
  winnerPayoutFor,
} from '../src/games/muayThai/math.ts'
import { MuayThaiEngine } from '../src/games/muayThai/state.ts'
import { WinnerBet, drawRoundOutcome, fairnessLocked } from '../src/games/muayThai/winner.ts'
import { MUAY_REVERSE_ENDING_READY, MUAY_REVERSE_SCENES, MUAY_SCENES, MUAY_SCENE_ORDER, koSceneFor, stretcherSceneFor } from '../src/games/muayThai/scenes.ts'
import { generateFloats, hmacFloat } from '../src/rgs/provablyFair.ts'
import { RTP_PRESETS, type RtpPreset } from '../src/rgs/types.ts'
import muayThaiAppSrc from '../src/shell/muayThaiApp.ts?raw'

const SEEDS = { serverSeed: 'server-seed-alpha', clientSeed: 'client-seed-beta' }

describe('muay thai winner selection', () => {
  it('uses HMAC cursor 1 and splits red/green at 0.5', () => {
    expect(MUAY_WINNER_CURSOR).toBe(1)
    expect(winnerFromFloat(0)).toBe('red')
    expect(winnerFromFloat(0.4999999)).toBe('red')
    expect(winnerFromFloat(0.5)).toBe('green')
    expect(winnerFromFloat(0.9999999)).toBe('green')
  })

  it('is deterministic for the same seeds and nonce', async () => {
    const a = await drawRoundOutcome({ ...SEEDS, nonce: 7, rtp: 99 })
    const b = await drawRoundOutcome({ ...SEEDS, nonce: 7, rtp: 99 })
    expect(a).toEqual(b)
  })

  it('draws the winner float from cursor 1 and the crash float from cursor 0', async () => {
    for (let nonce = 0; nonce < 25; nonce += 1) {
      const outcome = await drawRoundOutcome({ ...SEEDS, nonce, rtp: 99 })
      const cursor0 = await hmacFloat(SEEDS.serverSeed, SEEDS.clientSeed, nonce, 0)
      const cursor1 = await hmacFloat(SEEDS.serverSeed, SEEDS.clientSeed, nonce, 1)
      expect(outcome.crashFloat).toBe(cursor0)
      expect(outcome.winnerFloat).toBe(cursor1)
      expect(outcome.winner).toBe(winnerFromFloat(cursor1))
    }
  })

  it('is close to 50/50 over many nonces', async () => {
    let red = 0
    const n = 4000
    for (let nonce = 0; nonce < n; nonce += 1) {
      const outcome = await drawRoundOutcome({ ...SEEDS, nonce, rtp: 99 })
      if (outcome.winner === 'red') red += 1
    }
    expect(red / n).toBeGreaterThan(0.47)
    expect(red / n).toBeLessThan(0.53)
  })
})

describe('muay thai winner independence from the crash point', () => {
  it('keeps the crash point identical to the previous cursor-0 float', async () => {
    for (const rtp of RTP_PRESETS) {
      for (let nonce = 0; nonce < 40; nonce += 1) {
        const legacy = await generateFloats({ ...SEEDS, nonce, count: 1 })
        const outcome = await drawRoundOutcome({ ...SEEDS, nonce, rtp })
        expect(outcome.crashPoint).toBe(crashPointFromFloat(legacy[0] ?? 0, rtp))
      }
    }
  })

  it('gives both winners across instant KOs and long fights', async () => {
    const buckets = { instantRed: 0, instantGreen: 0, longRed: 0, longGreen: 0 }
    for (let nonce = 0; nonce < 3000; nonce += 1) {
      const o = await drawRoundOutcome({ ...SEEDS, nonce, rtp: 99 })
      if (o.crashPoint === 1) buckets[o.winner === 'red' ? 'instantRed' : 'instantGreen'] += 1
      if (o.crashPoint >= 2) buckets[o.winner === 'red' ? 'longRed' : 'longGreen'] += 1
    }
    for (const value of Object.values(buckets)) expect(value).toBeGreaterThan(0)
    const instant = buckets.instantRed + buckets.instantGreen
    expect(buckets.instantRed / instant).toBeGreaterThan(0.35)
    expect(buckets.instantRed / instant).toBeLessThan(0.65)
  })

  it('does not change the winner when the RTP changes', async () => {
    for (let nonce = 0; nonce < 30; nonce += 1) {
      const winners = await Promise.all(RTP_PRESETS.map((rtp) => drawRoundOutcome({ ...SEEDS, nonce, rtp })))
      expect(new Set(winners.map((w) => w.winner)).size).toBe(1)
      expect(new Set(winners.map((w) => w.winnerFloat)).size).toBe(1)
    }
  })
})

describe('muay thai winner payout', () => {
  const expected: Record<RtpPreset, number> = { 99: 1.98, 98: 1.96, 97: 1.94, 96: 1.92 }

  it.each(RTP_PRESETS)('pays 2 x RTP at RTP %s', (rtp) => {
    expect(winnerMultiplier(rtp)).toBe(expected[rtp])
    expect(winnerPayoutFor(10, rtp)).toBe(Math.round(10 * expected[rtp] * 100) / 100)
    expect(winnerPayoutFor(0.1, rtp)).toBe(Math.floor(0.1 * expected[rtp] * 100 + 1e-9) / 100)
  })

  it('returns the selected RTP over the long run', () => {
    for (const rtp of RTP_PRESETS) {
      // 50% win chance × 2 × RTP = RTP
      expect((0.5 * winnerMultiplier(rtp)) * 100).toBeCloseTo(rtp, 6)
    }
  })

  it('respects the max win cap', () => {
    expect(winnerPayoutFor(60000, 99)).toBe(MUAY_MAX_WIN)
    expect(winnerPayoutFor(MUAY_MAX_WIN, 96)).toBe(MUAY_MAX_WIN)
    expect(winnerPayoutFor(5000, 99)).toBe(payoutFor(5000, 1.98))
    expect(winnerPayoutFor(0, 99)).toBe(0)
  })
})

describe('muay thai winner bet settlement and locking', () => {
  it('can only be placed or cancelled before the bell', () => {
    const bet = new WinnerBet()
    expect(bet.place('running', 'red', 10)).toBeNull()
    expect(bet.place('crashed', 'red', 10)).toBeNull()
    expect(bet.place('waiting', 'red', 10)).toEqual({ debit: 10, refund: 0 })
    expect(bet.status).toBe('placed')
    // switching the pick before the bell keeps the stake
    expect(bet.place('waiting', 'green', 10)).toEqual({ debit: 10, refund: 10 })
    expect(bet.pick).toBe('green')
    bet.lock(99)
    expect(bet.status).toBe('live')
    expect(bet.cancel('running')).toBe(0)
    expect(bet.place('running', 'red', 5)).toBeNull()
    expect(bet.pick).toBe('green')
  })

  it('refunds a cancelled bet before the bell only', () => {
    const bet = new WinnerBet()
    bet.place('waiting', 'red', 25)
    expect(bet.cancel('waiting')).toBe(25)
    expect(bet.status).toBe('idle')
    expect(bet.cancel('waiting')).toBe(0)
  })

  it('settles a correct pick at 2 x RTP and a wrong pick at 0', () => {
    for (const rtp of RTP_PRESETS) {
      const win = new WinnerBet()
      win.place('waiting', 'red', 10)
      win.lock(rtp)
      expect(win.settle('red', rtp)).toBe(winnerPayoutFor(10, rtp))
      expect(win.status).toBe('won')
      expect(win.settle('red', rtp)).toBe(0) // settles once

      const lose = new WinnerBet()
      lose.place('waiting', 'red', 10)
      lose.lock(rtp)
      expect(lose.settle('green', rtp)).toBe(0)
      expect(lose.status).toBe('lost')
    }
  })

  it('pays with the RTP locked at the bell', () => {
    const bet = new WinnerBet()
    bet.place('waiting', 'green', 100)
    bet.lock(96)
    expect(bet.settle('green', 99)).toBe(192)
  })

  it('caps the settled payout at the max win', () => {
    const bet = new WinnerBet()
    bet.place('waiting', 'green', 90000)
    bet.lock(99)
    expect(bet.settle('green', 99)).toBe(MUAY_MAX_WIN)
  })

  it('clears a settled bet for the next countdown and leaves crash bets untouched', () => {
    const engine = new MuayThaiEngine()
    const bet = new WinnerBet()
    engine.beginWaiting(0, 4000)
    engine.queueBet(1, 10, 2)
    engine.queueBet(2, 20, null)
    bet.place('waiting', 'green', 10)
    engine.startFight(100, 3.5, 0, 'green')
    bet.lock(99)
    expect(engine.winner).toBe('green')
    expect(engine.slots[0].status).toBe('live')
    engine.multiplier = 2.1
    expect(engine.cashOut(1, 2.1)).toBe(21)
    engine.crash(200)
    expect(engine.slots[1].status).toBe('lost')
    expect(bet.settle(engine.winner!, 99)).toBe(19.8)
    engine.beginWaiting(300, 4000)
    bet.reset()
    expect(engine.winner).toBeNull()
    expect(engine.lastWinner).toBe('green')
    expect(bet.status).toBe('idle')
    expect(engine.slots[0].status).toBe('idle') // beginWaiting clears settled crash slots as before
  })

  it('does not settle a bet that was never locked', () => {
    const bet = new WinnerBet()
    expect(bet.settle('red', 99)).toBe(0)
    bet.place('waiting', 'red', 10)
    expect(bet.settle('red', 99)).toBe(0)
    expect(bet.status).toBe('placed')
  })

  it('extends the fairness lock to a placed or live winner bet', () => {
    const base = { phase: 'waiting', starting: false, slotStatuses: ['idle', 'idle'] }
    expect(fairnessLocked({ ...base, winnerStatus: 'idle' })).toBe(false)
    expect(fairnessLocked({ ...base, winnerStatus: 'placed' })).toBe(true)
    expect(fairnessLocked({ ...base, winnerStatus: 'won' })).toBe(false)
    expect(fairnessLocked({ ...base, phase: 'running', winnerStatus: 'live' })).toBe(true)
    expect(fairnessLocked({ ...base, phase: 'running', winnerStatus: 'idle' })).toBe(true)
    expect(fairnessLocked({ ...base, slotStatuses: ['queued', 'idle'], winnerStatus: 'idle' })).toBe(true)
    expect(fairnessLocked({ ...base, starting: true, winnerStatus: 'idle' })).toBe(true)
  })

  it('wires the lock, settlement and verification into the Muay Thai app', () => {
    expect(muayThaiAppSrc).toContain('winnerStatus: winnerBet.status')
    expect(muayThaiAppSrc).toContain('winnerBet.settle(winner, rtp)')
    expect(muayThaiAppSrc).toContain('winnerBet.lock(rtp)')
    expect(muayThaiAppSrc).toContain('drawRoundOutcome(')
    expect(muayThaiAppSrc).toContain('(cursor 1)')
    expect(muayThaiAppSrc).toContain('Finish the active fight before changing RTP.')
  })
})

const reverseMediaUrls = import.meta.glob('../public/muay-thai/*reverse*.{mp4,jpg,webp}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>

describe('muay thai ending scene selection', () => {
  it('routes a red win to the reverse knockout and stretcher and keeps original clips for green wins', () => {
    expect(MUAY_REVERSE_ENDING_READY).toBe(true)
    expect(koSceneFor('red')).toBe('ko-blow-reverse')
    expect(stretcherSceneFor('red')).toBe('stretcher-reverse')
    expect(koSceneFor('green')).toBe('ko-blow')
    expect(stretcherSceneFor('green')).toBe('stretcher')
    expect(koSceneFor(null)).toBe('ko-blow')
    expect(stretcherSceneFor(null)).toBe('stretcher')
  })

  it('includes both reverse scenes in MUAY_SCENES and MUAY_SCENE_ORDER and ships the reverse media files', () => {
    expect(MUAY_SCENE_ORDER).toContain('ko-blow-reverse')
    expect(MUAY_SCENE_ORDER).toContain('stretcher-reverse')
    expect(MUAY_SCENES['ko-blow-reverse'].video).toContain('muay-thai-ko-blow-reverse.mp4')
    expect(MUAY_SCENES['ko-blow-reverse'].poster).toContain('muay-thai-ko-blow-reverse.jpg')
    expect(MUAY_SCENES['ko-blow-reverse'].loop).toBe(false)
    expect(MUAY_SCENES['stretcher-reverse'].video).toContain('ko-stretcher-reverse.mp4')
    expect(MUAY_SCENES['stretcher-reverse'].poster).toContain('ko-stretcher-reverse.webp')
    expect(MUAY_SCENES['stretcher-reverse'].loop).toBe(false)
    for (const scene of Object.values(MUAY_REVERSE_SCENES)) {
      expect(reverseMediaUrls[`../public/${scene.video}`]).toBeTruthy()
      expect(reverseMediaUrls[`../public/${scene.poster}`]).toBeTruthy()
    }
  })

  it('does not substitute the old clips for reverse ids and handles reverse stretcher without restarting', () => {
    expect(muayThaiAppSrc).not.toContain("id === 'ko-blow-reverse' ? 'ko-blow'")
    expect(muayThaiAppSrc).not.toContain("id === 'stretcher-reverse' ? 'stretcher'")
    expect(muayThaiAppSrc).toContain("activeScene === 'stretcher-reverse'")
  })

  it('never mirrors the existing clips', () => {
    expect(muayThaiAppSrc).not.toMatch(/scaleX\(-1\)/)
  })
})
