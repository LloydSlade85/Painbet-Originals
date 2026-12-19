import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PLINKO_ARENA_ID,
  PLINKO_ARENAS,
  arenaById,
  enabledArenas,
} from '../src/games/plinko/arenas.ts'
import { arenasForGame } from '../src/games/arenas.ts'
import { publicUrl } from '../src/shell/publicUrl.ts'

describe('plinko arenas', () => {
  it('defaults to Trauma Drop and enables all four arenas', () => {
    expect(DEFAULT_PLINKO_ARENA_ID).toBe('trauma-drop')
    expect(enabledArenas().map((arena) => arena.id)).toEqual([
      'trauma-drop',
      'hazard-shaft',
      'obsidian-vault',
      'neon-alley',
    ])
    expect(arenaById('trauma-drop').asset).toBe(publicUrl('arenas/plinko-arena-trauma.png'))
    expect(arenaById('hazard-shaft').asset).toBe(publicUrl('arenas/plinko-arena-hazard.png'))
    expect(arenaById('obsidian-vault').asset).toBe(publicUrl('arenas/plinko-arena-vault.png'))
    expect(arenaById('neon-alley').asset).toBe(publicUrl('arenas/plinko-arena-neon.png'))
    expect(arenaById('trauma-drop').videoSrc).toBe(publicUrl('arenas/plinko-arena-trauma.mp4'))
    expect(arenaById('trauma-drop').videoSrc?.startsWith('./')).toBe(true)
  })

  it('falls back to Trauma Drop and keeps Dice/Limbo stores isolated', () => {
    expect(PLINKO_ARENAS).toHaveLength(4)
    expect(arenaById('missing').id).toBe('trauma-drop')
    expect(arenasForGame('plinko').getActive().id).toBe('trauma-drop')
    expect(arenasForGame('dice').list).toHaveLength(4)
    expect(arenasForGame('limbo').list).toHaveLength(4)
  })
})
