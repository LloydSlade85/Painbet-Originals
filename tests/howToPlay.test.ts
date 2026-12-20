import { describe, expect, it } from 'vitest'
import { howToPlayGuide } from '../src/shell/howToPlay.ts'

describe('how to play guide', () => {
  it('returns a 3-step Dice guide with RTP, house edge, and provably fair copy', () => {
    const guide = howToPlayGuide('dice', 99)
    expect(guide.title).toBe('How to Play Dice')
    expect(guide.steps).toHaveLength(3)
    expect(guide.steps[0]?.body).toMatch(/Roll Under or Roll Over/)
    expect(guide.steps[0]?.body).toMatch(/green WIN zone/)
    expect(guide.steps[1]?.body).toMatch(/ROLL DICE/)
    expect(guide.steps[2]?.body).toMatch(/Bet × Multiplier/)
    expect(guide.rtpLabel).toBe('RTP 99%')
    expect(guide.houseEdgeLabel).toBe('House edge 1.00%')
    expect(guide.fairness).toMatch(/HMAC-SHA256/)
  })

  it('recalculates house edge when RTP changes', () => {
    expect(howToPlayGuide('dice', 96).houseEdgeLabel).toBe('House edge 4.00%')
    expect(howToPlayGuide('dice', 98).rtpLabel).toBe('RTP 98%')
  })

  it('returns a 3-step Limbo guide with target, play, and Bet × Target copy', () => {
    const guide = howToPlayGuide('limbo', 99)
    expect(guide.title).toBe('How to Play Limbo')
    expect(guide.steps).toHaveLength(3)
    expect(guide.steps[0]?.title).toMatch(/Target Multiplier/)
    expect(guide.steps[1]?.body).toMatch(/PLAY LIMBO/)
    expect(guide.steps[2]?.body).toMatch(/Bet × Target/)
    expect(guide.rtpLabel).toBe('RTP 99%')
    expect(guide.houseEdgeLabel).toBe('House edge 1.00%')
    expect(guide.fairness).toMatch(/HMAC-SHA256/)
  })

  it('returns a 3-step Plinko guide with risk, drop, and bucket copy', () => {
    const guide = howToPlayGuide('plinko', 99)
    expect(guide.title).toBe('How to Play Plinko')
    expect(guide.steps).toHaveLength(3)
    expect(guide.steps[0]?.body).toMatch(/Low, Medium, or High/)
    expect(guide.steps[1]?.body).toMatch(/DROP BALL/)
    expect(guide.steps[2]?.body).toMatch(/Bet × Multiplier/)
    expect(guide.rtpLabel).toBe('RTP 99%')
    expect(guide.houseEdgeLabel).toBe('House edge 1.00%')
    expect(guide.fairness).toMatch(/HMAC-SHA256/)
  })

  it('returns a 3-step Muay Thai crash guide', () => {
    const guide = howToPlayGuide('muay-thai', 99)
    expect(guide.title).toBe('How to Play Muay Thai')
    expect(guide.steps).toHaveLength(3)
    expect(guide.steps[1]?.body).toMatch(/Cash out/)
    expect(guide.fairness).toMatch(/HMAC-SHA256/)
  })

  it('returns a 3-step Muay Thai crash guide', () => {
    const guide = howToPlayGuide('muay-thai', 99)
    expect(guide.title).toBe('How to Play Muay Thai')
    expect(guide.steps).toHaveLength(3)
    expect(guide.steps[1]?.body).toMatch(/Cash out/)
    expect(guide.fairness).toMatch(/HMAC-SHA256/)
  })

  it('returns a 3-step Coin Flip guide', () => {
    const guide = howToPlayGuide('coin-flip', 99)
    expect(guide.title).toBe('How to Play Coin Flip')
    expect(guide.steps).toHaveLength(3)
    expect(guide.steps[2]?.body).toMatch(/Cash out/)
  })
})
