import { describe, expect, it } from 'vitest'
import { winTier } from '../src/shell/celebration.ts'

describe('win celebration tiers', () => {
  it('classifies losses and standard, big, and mega wins by multiplier', () => {
    expect(winTier(false, 1.98)).toBe('lose')
    expect(winTier(true, 1.98)).toBe('standard')
    expect(winTier(true, 4.99)).toBe('standard')
    expect(winTier(true, 5)).toBe('big')
    expect(winTier(true, 19.99)).toBe('big')
    expect(winTier(true, 20)).toBe('mega')
    expect(winTier(true, 49.5)).toBe('mega')
  })
})
