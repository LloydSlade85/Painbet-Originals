import { describe, expect, it } from 'vitest'
import { ambientProfileFor, clampAmbientIntensity } from '../src/shell/arenaAmbientFx.ts'
import { DICE_ARENAS } from '../src/games/dice/arenas.ts'
import { LIMBO_ARENAS } from '../src/games/limbo/arenas.ts'
import { PLINKO_ARENAS } from '../src/games/plinko/arenas.ts'
import { arenaImageSrc } from '../src/games/arenas.ts'
import { publicUrl } from '../src/shell/publicUrl.ts'

describe('arena ambient fx config', () => {
  it('maps every Dice, Limbo, and Plinko location to an ambient profile', () => {
    for (const arena of [...DICE_ARENAS, ...LIMBO_ARENAS, ...PLINKO_ARENAS]) {
      expect(ambientProfileFor(arena.id).id).toBe(arena.id)
      expect(arenaImageSrc(arena)).toBe(arena.asset)
      expect(arena.imageSrc).toBe(arena.asset)
      if (arena.id === 'pain-ward') expect(arena.videoSrc).toBe(publicUrl('arenas/dice-arena-ward.mp4'))
      else if (arena.id === 'shock-bay') expect(arena.videoSrc).toBe(publicUrl('arenas/limbo-arena-shockbay.mp4'))
      else if (arena.id === 'trauma-drop') expect(arena.videoSrc).toBe(publicUrl('arenas/plinko-arena-trauma.mp4'))
      else expect(arena.videoSrc).toBeUndefined()
    }
  })

  it('clamps climb intensity for the ambient surge', () => {
    expect(clampAmbientIntensity(-1)).toBe(0)
    expect(clampAmbientIntensity(0.4)).toBe(0.4)
    expect(clampAmbientIntensity(9)).toBe(1.4)
  })
})
