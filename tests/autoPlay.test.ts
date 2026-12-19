import { describe, expect, it } from 'vitest'
import {
  autoCtaLabel,
  autoCountLabel,
  autoRulesLabel,
  countActiveAutoRules,
} from '../src/shell/autoPlay.ts'

describe('auto play cockpit copy', () => {
  it('labels finite and infinite roll counts', () => {
    expect(autoCountLabel(10)).toBe('10')
    expect(autoCountLabel(0)).toBe('∞')
  })

  it('counts configured stop and adjustment rules', () => {
    expect(
      countActiveAutoRules({
        stopProfit: 0,
        stopLoss: 0,
        winMode: 'reset',
        lossMode: 'reset',
        winPct: 0,
        lossPct: 0,
      }),
    ).toBe(0)
    expect(
      countActiveAutoRules({
        stopProfit: 50,
        stopLoss: 20,
        winMode: 'increase',
        lossMode: 'reset',
        winPct: 10,
        lossPct: 0,
      }),
    ).toBe(3)
    expect(autoRulesLabel(0)).toBe('Rules')
    expect(autoRulesLabel(2)).toBe('Rules · 2 active')
  })

  it('switches the CTA between start and live remaining rolls', () => {
    expect(autoCtaLabel({ running: false, remaining: 10, infinite: false })).toBe('START AUTO')
    expect(autoCtaLabel({ running: true, remaining: 12, infinite: false })).toBe('STOP AUTO · 12 left')
    expect(autoCtaLabel({ running: true, remaining: 0, infinite: true })).toBe('STOP AUTO · ∞')
  })
})
