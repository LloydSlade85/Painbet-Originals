import { describe, expect, it } from 'vitest'
import { limboRulePreview, limboRuleVerdict, limboThresholdProgress } from '../src/games/limbo/rules.ts'
import { limboPaletteFor } from '../src/games/limbo/limboStageCanvas.ts'

describe('limbo rule callouts', () => {
  it('states the live target win condition', () => {
    expect(limboRulePreview(2)).toBe('WIN IF RESULT ≥ 2.00×')
    expect(limboRulePreview(1.5)).toBe('WIN IF RESULT ≥ 1.50×')
  })

  it('writes a win verdict with profit and a lose verdict when the climb shorts', () => {
    expect(limboRuleVerdict({ win: true, result: 3.47, target: 2, profit: 10 })).toBe(
      'WIN · 3.47× ≥ 2.00× (+10.00)',
    )
    expect(limboRuleVerdict({ win: false, result: 1.24, target: 2, profit: -10 })).toBe(
      'LOSE · 1.24× < 2.00×',
    )
  })

  it('surges the reactor ring from 1.00× toward the target threshold', () => {
    expect(limboThresholdProgress(1, 2)).toBe(0)
    expect(limboThresholdProgress(1.5, 2)).toBe(0.5)
    expect(limboThresholdProgress(2, 2)).toBe(1)
    expect(limboThresholdProgress(3.47, 2)).toBe(1)
  })

  it('maps each Limbo arena to a distinct energy palette', () => {
    expect(limboPaletteFor('shock-bay').primary).toBe('#00e5ff')
    expect(limboPaletteFor('launch-silo').primary).toBe('#ff9a1f')
    expect(limboPaletteFor('reactor-core').primary).toBe('#22f59b')
    expect(limboPaletteFor('high-voltage-vault').secondary).toBe('#b56bff')
  })
})
