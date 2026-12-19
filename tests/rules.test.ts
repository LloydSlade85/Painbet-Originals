import { describe, expect, it } from 'vitest'
import { diceLoseZone, diceRulePreview, diceRuleVerdict, diceWinZone } from '../src/games/dice/rules.ts'

describe('dice rule callouts', () => {
  it('states the live under/over win condition', () => {
    expect(diceRulePreview('under', 50)).toBe('WIN IF ROLL < 50.00')
    expect(diceRulePreview('over', 50)).toBe('WIN IF ROLL > 50.00')
    expect(diceRulePreview('under', 25.5)).toBe('WIN IF ROLL < 25.50')
  })

  it('writes a win verdict with profit and a lose verdict with the miss side', () => {
    expect(
      diceRuleVerdict({ win: true, roll: 31.42, target: 50, mode: 'under', profit: 9.8 }),
    ).toBe('WIN · 31.42 < 50.00 (+9.80)')
    expect(
      diceRuleVerdict({ win: false, roll: 74.18, target: 50, mode: 'under', profit: -10 }),
    ).toBe('LOSE · 74.18 ≥ 50.00')
    expect(
      diceRuleVerdict({ win: true, roll: 74.18, target: 50, mode: 'over', profit: 9.8 }),
    ).toBe('WIN · 74.18 > 50.00 (+9.80)')
    expect(
      diceRuleVerdict({ win: false, roll: 31.42, target: 50, mode: 'over', profit: -10 }),
    ).toBe('LOSE · 31.42 ≤ 50.00')
  })

  it('flips the green win zone when switching under and over', () => {
    expect(diceWinZone('under', 50)).toEqual({ left: 0, width: 50 })
    expect(diceLoseZone('under', 50)).toEqual({ left: 50, width: 50 })
    expect(diceWinZone('over', 50)).toEqual({ left: 50, width: 50 })
    expect(diceLoseZone('over', 50)).toEqual({ left: 0, width: 50 })
  })
})
