import { describe, expect, it } from 'vitest'
import {
  diceMultiplier,
  diceWinChance,
  diceWins,
  quoteDice,
  rollFromFloat,
} from '../src/games/dice/math.ts'
import { RTP_PRESETS } from '../src/rgs/types.ts'

describe('dice math', () => {
  it('maps floats onto 10,000 rolls from 0.00 to 99.99', () => {
    expect(rollFromFloat(0)).toBe(0)
    expect(rollFromFloat(0.999999)).toBe(99.99)
    expect(rollFromFloat(0.4218)).toBe(42.18)
  })

  it('computes exact under/over win chance on the 0.00–99.99 grid', () => {
    expect(diceWinChance(50, 'under')).toBe(50)
    expect(diceWinChance(50, 'over')).toBe(49.99)
    expect(diceWinChance(2, 'under')).toBe(2)
    expect(diceWinChance(98, 'over')).toBe(1.99)
    expect(diceWins(49.99, 50, 'under')).toBe(true)
    expect(diceWins(50, 50, 'under')).toBe(false)
    expect(diceWins(50.01, 50, 'over')).toBe(true)
    expect(diceWins(50, 50, 'over')).toBe(false)
  })

  it.each(RTP_PRESETS)('recalculates multiplier from RTP %s and win chance', (rtp) => {
    const under = quoteDice(50, 'under', rtp)
    expect(under.winChance).toBe(50)
    expect(under.houseEdge).toBe(100 - rtp)
    expect(under.multiplier).toBe(diceMultiplier(rtp, 50))
    expect(under.multiplier).toBe(Math.floor((rtp / 50) * 10000) / 10000)

    const over = quoteDice(50, 'over', rtp)
    expect(over.winChance).toBe(49.99)
    expect(over.multiplier).toBe(Math.floor((rtp / 49.99) * 10000) / 10000)
  })

  it('locks the published 99% even-money quote', () => {
    expect(quoteDice(50, 'under', 99).multiplier).toBe(1.98)
    expect(quoteDice(25, 'under', 99).multiplier).toBe(3.96)
    expect(quoteDice(50, 'under', 96).multiplier).toBe(1.92)
  })
})
