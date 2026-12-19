import { describe, expect, it } from 'vitest'
import {
  PLINKO_MAX_ROWS,
  PLINKO_MIN_ROWS,
  PLINKO_RISKS,
  PLINKO_RTP_TOLERANCE,
  bucketProbability,
  clampRows,
  isSymmetric,
  pathFromFloats,
  quotePlinko,
  stepFromFloat,
  tableRtp,
} from '../src/games/plinko/math.ts'
import { RTP_PRESETS } from '../src/rgs/types.ts'
import { DemoRgsAdapter } from '../src/rgs/demoAdapter.ts'
import { generateFloats } from '../src/rgs/provablyFair.ts'

describe('plinko math', () => {
  it('maps HMAC floats onto left/right steps and a bounded bucket', () => {
    expect(stepFromFloat(0)).toBe(0)
    expect(stepFromFloat(0.499999)).toBe(0)
    expect(stepFromFloat(0.5)).toBe(1)
    expect(stepFromFloat(0.999)).toBe(1)
    const path = pathFromFloats([0.1, 0.9, 0.2, 0.8, 0.3, 0.7, 0.4, 0.6], 8)
    expect(path.steps).toEqual([0, 1, 0, 1, 0, 1, 0, 1])
    expect(path.bucket).toBe(4)
    expect(path.bucket).toBeGreaterThanOrEqual(0)
    expect(path.bucket).toBeLessThanOrEqual(8)
  })

  it('keeps every paytable symmetric with rows+1 buckets', () => {
    for (const risk of PLINKO_RISKS) {
      for (let rows = PLINKO_MIN_ROWS; rows <= PLINKO_MAX_ROWS; rows += 1) {
        const quote = quotePlinko(risk, rows, 99)
        expect(quote.multipliers).toHaveLength(rows + 1)
        expect(isSymmetric(quote.multipliers)).toBe(true)
        expect(quote.multipliers[0]).toBe(quote.multipliers[rows])
        expect(bucketProbability(rows, 0)).toBeCloseTo(1 / 2 ** rows, 12)
        expect(bucketProbability(rows, rows)).toBeCloseTo(1 / 2 ** rows, 12)
      }
    }
  })

  it.each(RTP_PRESETS)('calibrates every risk/rows table to RTP %s within tight tolerance', (rtp) => {
    for (const risk of PLINKO_RISKS) {
      for (let rows = PLINKO_MIN_ROWS; rows <= PLINKO_MAX_ROWS; rows += 1) {
        const quote = quotePlinko(risk, rows, rtp)
        expect(Math.abs(quote.expectedRtp - rtp)).toBeLessThanOrEqual(PLINKO_RTP_TOLERANCE)
        expect(Math.abs(tableRtp(quote.multipliers, rows) - rtp)).toBeLessThanOrEqual(PLINKO_RTP_TOLERANCE)
        expect(isSymmetric(quote.multipliers)).toBe(true)
      }
    }
  })

  it('is deterministic for the same provably fair floats', async () => {
    const floats = await generateFloats({
      serverSeed: 'server-seed-alpha',
      clientSeed: 'client-seed-beta',
      nonce: 4,
      count: 16,
    })
    const again = await generateFloats({
      serverSeed: 'server-seed-alpha',
      clientSeed: 'client-seed-beta',
      nonce: 4,
      count: 16,
    })
    expect(pathFromFloats(floats, 16)).toEqual(pathFromFloats(again, 16))
    expect(clampRows(3)).toBe(8)
    expect(clampRows(99)).toBe(16)
  })

  it('places and verifies a provably fair Plinko drop through the demo RGS', async () => {
    const adapter = new DemoRgsAdapter()
    await adapter.launchSession({ gameId: 'plinko', currency: 'COIN', rtp: 99 })
    const result = await adapter.placeBet({
      gameId: 'plinko',
      bet: 10,
      params: { rows: 16, risk: 'high' },
      idempotencyKey: 'plinko-1',
    })
    const bucket = Number(result.outcome.bucket)
    expect(bucket).toBeGreaterThanOrEqual(0)
    expect(bucket).toBeLessThanOrEqual(16)
    expect(Array.isArray(result.outcome.steps)).toBe(true)
    expect((result.outcome.steps as number[]).reduce((sum, step) => sum + step, 0)).toBe(bucket)
    expect(result.multiplier).toBe(result.outcome.multiplier)
    expect(result.payout).toBe(Math.floor(10 * result.multiplier * 100) / 100)

    const rotated = await adapter.rotateSeed()
    const verified = await adapter.verifyRound({
      gameId: 'plinko',
      serverSeed: rotated.fairness.previousServerSeed ?? '',
      clientSeed: result.clientSeed,
      nonce: result.nonce,
      params: { rows: 16, risk: 'high' },
      rtp: 99,
    })
    expect(verified.outcome.bucket).toBe(result.outcome.bucket)
    expect(verified.outcome.multiplier).toBe(result.outcome.multiplier)
  })
})
