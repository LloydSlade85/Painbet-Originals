import { describe, expect, it } from 'vitest'
import {
  DICE_ARENAS,
  DEFAULT_DICE_ARENA_ID,
  arenaById,
  enabledArenas,
} from '../src/games/dice/arenas.ts'
import { publicUrl } from '../src/shell/publicUrl.ts'

describe('dice arenas', () => {
  it('defaults to Pain Ward and enables all four arenas', () => {
    expect(DEFAULT_DICE_ARENA_ID).toBe('pain-ward')
    expect(enabledArenas().map((arena) => arena.id)).toEqual([
      'obsidian-pit',
      'pain-ward',
      'high-roller-vault',
      'biohazard-lab',
    ])
    expect(arenaById('obsidian-pit').asset).toBe(publicUrl('assets/stages/dice-arena-pit.webp'))
    expect(arenaById('pain-ward').asset).toBe(publicUrl('assets/stages/dice-arena-ward.webp'))
    expect(arenaById('high-roller-vault').asset).toBe(publicUrl('assets/stages/dice-arena-vault.webp'))
    expect(arenaById('biohazard-lab').asset).toBe(publicUrl('assets/stages/dice-arena-biohazard.webp'))
    expect(arenaById('pain-ward').videoSrc).toBe(publicUrl('arenas/dice-arena-ward.mp4'))
    expect(arenaById('pain-ward').videoSrc?.startsWith('./')).toBe(true)
  })

  it('falls back to Pain Ward for unknown arena ids', () => {
    expect(DICE_ARENAS).toHaveLength(4)
    expect(arenaById('missing').id).toBe('pain-ward')
  })
})
