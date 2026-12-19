import { describe, expect, it } from 'vitest'
import { hrefForRoute, readRequestedGame, readRoute } from '../src/shell/gameUrl.ts'

describe('game url routing', () => {
  it('defaults to the lobby when no game is requested', () => {
    expect(readRoute('', '')).toBe('lobby')
    expect(readRoute('?game=plinko', '#mines')).toBe('lobby')
    expect(readRequestedGame('', '')).toBe('dice')
  })

  it('reads Operation, Dice, and Limbo from query or hash', () => {
    expect(readRoute('?game=operation', '')).toBe('operation')
    expect(readRoute('?game=limbo', '')).toBe('limbo')
    expect(readRoute('', '#limbo')).toBe('limbo')
    expect(readRoute('?game=dice', '#limbo')).toBe('dice')
    expect(readRequestedGame('?game=limbo', '')).toBe('limbo')
  })

  it('builds refresh-safe hub and game hrefs from the current path', () => {
    expect(hrefForRoute('lobby', '/Painbet-Originals/')).toBe('/Painbet-Originals/')
    expect(hrefForRoute('dice', '/Painbet-Originals/')).toBe('/Painbet-Originals/?game=dice')
    expect(hrefForRoute('operation', '/')).toBe('/?game=operation')
  })
})
