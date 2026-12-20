import { describe, expect, it } from 'vitest'
import {
  crashPointFromFloat,
  crashTone,
  crashWinChance,
  formatMuayMult,
  multiplierAt,
  payoutFor,
} from '../src/games/muayThai/math.ts'
import { MUAY_SCENES, fightSceneFor } from '../src/games/muayThai/scenes.ts'
import { MuayThaiEngine } from '../src/games/muayThai/state.ts'
import { generateFloats } from '../src/rgs/provablyFair.ts'
import { RTP_PRESETS } from '../src/rgs/types.ts'
import { oiiiiVoiceCount, saramaRateFor } from '../src/games/muayThai/audio.ts'

describe('muay thai crash math', () => {
  it('maps HMAC floats onto the crash curve with a 1.00x floor', () => {
    expect(crashPointFromFloat(0, 99)).toBe(1)
    expect(crashPointFromFloat(0.5, 99)).toBe(1.98)
    expect(crashPointFromFloat(0.99, 99)).toBe(99)
    expect(crashPointFromFloat(0.5, 96)).toBe(1.92)
  })

  it.each(RTP_PRESETS)('keeps 2.00x cashout chance at rtp/target for RTP %s', (rtp) => {
    expect(crashWinChance(2, rtp)).toBe(rtp / 2)
  })

  it('climbs from 1.00x and formats crash history tones', () => {
    expect(multiplierAt(0)).toBe(1)
    expect(multiplierAt(8000)).toBeGreaterThan(1.9)
    expect(formatMuayMult(3.84)).toBe('3.84x')
    expect(crashTone(1.24)).toBe('low')
    expect(crashTone(4.8)).toBe('mid')
    expect(crashTone(12.5)).toBe('moon')
    expect(payoutFor(10, 2.5)).toBe(25)
    expect(saramaRateFor(1.2)).toBe(1)
    expect(saramaRateFor(2)).toBe(1.08)
    expect(saramaRateFor(5)).toBe(1.16)
    expect(saramaRateFor(10)).toBe(1.25)
    expect(oiiiiVoiceCount(1.2)).toBe(3)
    expect(oiiiiVoiceCount(2)).toBe(5)
    expect(oiiiiVoiceCount(5)).toBe(6)
    expect(oiiiiVoiceCount(12)).toBe(8)
  })

  it('is deterministic for the same server seed, client seed, and nonce', async () => {
    const a = await generateFloats({
      serverSeed: 'server-seed-alpha',
      clientSeed: 'client-seed-beta',
      nonce: 3,
      count: 1,
    })
    const b = await generateFloats({
      serverSeed: 'server-seed-alpha',
      clientSeed: 'client-seed-beta',
      nonce: 3,
      count: 1,
    })
    expect(crashPointFromFloat(a[0] ?? 0, 99)).toBe(crashPointFromFloat(b[0] ?? 0, 99))
  })
})

describe('muay thai state machine', () => {
  it('queues bets, starts a fight, cashes out, and KOs leftover stakes', () => {
    const engine = new MuayThaiEngine()
    engine.beginWaiting(0, 4000)
    expect(engine.phase).toBe('waiting')
    expect(engine.queueBet(1, 10, 2)).toBe(true)
    expect(engine.queueBet(2, 20, null)).toBe(true)
    engine.startFight(100, 3.5, 0)
    expect(engine.phase).toBe('running')
    expect(engine.slots[0].status).toBe('live')
    engine.multiplier = 2.1
    expect(engine.cashOut(1, 2.1)).toBe(21)
    expect(engine.slots[0].status).toBe('cashed')
    engine.crash(200)
    expect(engine.phase).toBe('crashed')
    expect(engine.slots[1].status).toBe('lost')
    expect(engine.history[0]).toBe(3.5)
  })

  it('auto-cashes a live bet before the crash point', () => {
    const engine = new MuayThaiEngine()
    engine.beginWaiting(0)
    engine.queueBet(1, 10, 1.5)
    engine.startFight(0, 4, 1)
    const result = engine.tick(6000)
    expect(result.autoCashed).toEqual([1])
    expect(engine.slots[0].status).toBe('cashed')
    expect(engine.phase).toBe('running')
  })
})

describe('muay thai scene switcher', () => {
  it('escalates to the clinch loop at 3.00x and keeps KO scenes one-shot', () => {
    expect(fightSceneFor(1)).toBe('fight')
    expect(fightSceneFor(2.99)).toBe('fight')
    expect(fightSceneFor(3)).toBe('clinch')
    expect(MUAY_SCENES.staredown.loop).toBe(true)
    expect(MUAY_SCENES.fight.loop).toBe(true)
    expect(MUAY_SCENES.clinch.loop).toBe(true)
    expect(MUAY_SCENES['ko-blow'].loop).toBe(false)
    expect(MUAY_SCENES.stretcher.video).toContain('ko-stretcher.mp4')
    expect(MUAY_SCENES.clinch.video).toContain('v=20261219mt3')
    expect(MUAY_SCENES.staredown.video).toContain('v=20261220mt4')
    expect(MUAY_SCENES.staredown.poster).toContain('v=20261220mt4')
    expect(MUAY_SCENES.fight.video).toContain('v=20261219mt2')
  })
})
