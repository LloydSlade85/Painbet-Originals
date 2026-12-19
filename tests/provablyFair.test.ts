import { describe, expect, it } from 'vitest'
import {
  bytesToFloat,
  floatToDiceRoll,
  generateFloats,
  hashServerSeed,
  hmacSha256Bytes,
} from '../src/rgs/provablyFair.ts'
import { DemoRgsAdapter } from '../src/rgs/demoAdapter.ts'

describe('provably fair', () => {
  it('is deterministic for the same server seed, client seed, nonce, and cursor', async () => {
    const a = await generateFloats({
      serverSeed: 'server-seed-alpha',
      clientSeed: 'client-seed-beta',
      nonce: 7,
      count: 4,
    })
    const b = await generateFloats({
      serverSeed: 'server-seed-alpha',
      clientSeed: 'client-seed-beta',
      nonce: 7,
      count: 4,
    })
    expect(a).toEqual(b)
    expect(a[0]).toBeGreaterThanOrEqual(0)
    expect(a[0]).toBeLessThan(1)
  })

  it('changes when nonce or client seed changes', async () => {
    const base = await generateFloats({
      serverSeed: 'server-seed-alpha',
      clientSeed: 'client-seed-beta',
      nonce: 1,
      count: 1,
    })
    const nextNonce = await generateFloats({
      serverSeed: 'server-seed-alpha',
      clientSeed: 'client-seed-beta',
      nonce: 2,
      count: 1,
    })
    const nextClient = await generateFloats({
      serverSeed: 'server-seed-alpha',
      clientSeed: 'client-seed-gamma',
      nonce: 1,
      count: 1,
    })
    expect(nextNonce[0]).not.toBe(base[0])
    expect(nextClient[0]).not.toBe(base[0])
  })

  it('uses HMAC-SHA256(serverSeed, clientSeed:nonce:cursor) and 4-byte floats', async () => {
    const bytes = await hmacSha256Bytes('server-seed-alpha', 'client-seed-beta:3:0')
    expect(bytes).toHaveLength(32)
    const floats = await generateFloats({
      serverSeed: 'server-seed-alpha',
      clientSeed: 'client-seed-beta',
      nonce: 3,
      count: 1,
    })
    expect(floats[0]).toBe(bytesToFloat(bytes, 0))
    expect(floatToDiceRoll(floats[0])).toBeGreaterThanOrEqual(0)
    expect(floatToDiceRoll(floats[0])).toBeLessThanOrEqual(99.99)
  })

  it('hashes the server seed with SHA-256 and verifies a dice round', async () => {
    const hashed = await hashServerSeed('reveal-me')
    expect(hashed).toHaveLength(64)

    const adapter = new DemoRgsAdapter()
    const session = await adapter.launchSession({ gameId: 'dice', currency: 'COIN', rtp: 99 })
    const result = await adapter.placeBet({
      gameId: 'dice',
      bet: 10,
      params: { mode: 'under', target: 50 },
      idempotencyKey: 'pf-1',
    })
    const rotated = await adapter.rotateSeed()
    expect(rotated.fairness.previousHashedServerSeed).toBe(session.fairness.hashedServerSeed)
    const verified = await adapter.verifyRound({
      gameId: 'dice',
      serverSeed: rotated.fairness.previousServerSeed ?? '',
      clientSeed: result.clientSeed,
      nonce: result.nonce,
      params: { mode: 'under', target: 50 },
      rtp: 99,
    })
    expect(verified.outcome.roll).toBe(result.outcome.roll)
  })
})
