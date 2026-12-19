import { describe, expect, it } from 'vitest'
import { hrefForRoute, readRequestedGame, readRoute } from '../src/shell/gameUrl.ts'

describe('game url routing', () => {
  it('defaults to the lobby when no game is requested', () => {
    expect(readRoute('', '')).toBe('lobby')
    expect(readRoute('?game=mines', '#mines')).toBe('lobby')
    expect(readRequestedGame('', '')).toBe('dice')
  })

  it('reads Operation, Dice, Limbo, and Plinko from query or hash', () => {
    expect(readRoute('?game=operation', '')).toBe('operation')
    expect(readRoute('?game=limbo', '')).toBe('limbo')
    expect(readRoute('?game=plinko', '')).toBe('plinko')
    expect(readRoute('', '#limbo')).toBe('limbo')
    expect(readRoute('', '#plinko')).toBe('plinko')
    expect(readRoute('?game=dice', '#limbo')).toBe('dice')
    expect(readRequestedGame('?game=limbo', '')).toBe('limbo')
    expect(readRequestedGame('?game=plinko', '')).toBe('plinko')
  })

  it('builds refresh-safe hub and game hrefs from the current path', () => {
    expect(hrefForRoute('lobby', '/Painbet-Originals/')).toBe('/Painbet-Originals/')
    expect(hrefForRoute('dice', '/Painbet-Originals/')).toBe('/Painbet-Originals/?game=dice')
    expect(hrefForRoute('plinko', '/Painbet-Originals/')).toBe('/Painbet-Originals/?game=plinko')
    expect(hrefForRoute('operation', '/')).toBe('/?game=operation')
  })
})
