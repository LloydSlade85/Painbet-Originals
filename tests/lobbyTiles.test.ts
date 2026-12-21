import { describe, expect, it } from 'vitest'
import lobbySource from '../src/shell/lobby.ts?raw'

const TILES = [
  'operation',
  'dice',
  'limbo',
  'plinko',
  'code-red',
  'my-sick-buffalo',
  'muay-thai',
  'coin-flip',
  'crash',
] as const

const tileUrls = import.meta.glob('../public/tiles/tile-*.{mp4,jpg}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>

describe('hub animated tiles', () => {
  it('ships a looping mp4 and poster jpg for every live Hub card', () => {
    for (const slug of TILES) {
      expect(tileUrls[`../public/tiles/tile-${slug}.mp4`]).toBeTruthy()
      expect(tileUrls[`../public/tiles/tile-${slug}.jpg`]).toBeTruthy()
    }
  })

  it('wires every live card to tiles/tile-<slug> video and poster', () => {
    expect(lobbySource).toContain('tiles/tile-${id}.mp4')
    expect(lobbySource).toContain('tiles/tile-${id}.jpg')
    expect(lobbySource).toContain('playsinline')
    expect(lobbySource).toContain('prefers-reduced-motion')
    expect(lobbySource).toContain("id: 'operation'")
    expect(lobbySource).toContain("id: 'muay-thai'")
    expect(lobbySource).toContain("id: 'coin-flip'")
    expect(lobbySource).toContain("id: 'crash'")
    expect(lobbySource).toContain('?v=20261219op2')
    expect(lobbySource).toContain('punch: true')
  })
})
