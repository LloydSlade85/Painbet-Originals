import { describe, expect, it } from 'vitest'
import {
  DEFAULT_LIMBO_ARENA_ID,
  LIMBO_ARENAS,
  arenaById,
  enabledArenas,
} from '../src/games/limbo/arenas.ts'
import { arenasForGame } from '../src/games/arenas.ts'
import { publicUrl } from '../src/shell/publicUrl.ts'

describe('limbo arenas', () => {
  it('defaults to Shock Bay and enables all four locations', () => {
    expect(DEFAULT_LIMBO_ARENA_ID).toBe('shock-bay')
    expect(enabledArenas().map((arena) => arena.id)).toEqual([
      'shock-bay',
      'launch-silo',
      'reactor-core',
      'high-voltage-vault',
    ])
    expect(arenaById('shock-bay').asset).toBe(publicUrl('assets/stages/limbo-arena-shockbay.webp'))
    expect(arenaById('launch-silo').asset).toBe(publicUrl('assets/stages/limbo-arena-silo.webp'))
    expect(arenaById('reactor-core').asset).toBe(publicUrl('assets/stages/limbo-arena-reactor.webp'))
    expect(arenaById('high-voltage-vault').asset).toBe(publicUrl('assets/stages/limbo-arena-vault.webp'))
    expect(arenaById('shock-bay').videoSrc).toBe(publicUrl('arenas/limbo-arena-shockbay.mp4'))
    expect(arenaById('shock-bay').videoSrc?.startsWith('./')).toBe(true)
  })

  it('falls back to Shock Bay and keeps Dice arenas on the Dice store', () => {
    expect(LIMBO_ARENAS).toHaveLength(4)
    expect(arenaById('missing').id).toBe('shock-bay')
    expect(arenasForGame('limbo').getActive().id).toBe('shock-bay')
    expect(arenasForGame('dice').list).toHaveLength(4)
  })
})
