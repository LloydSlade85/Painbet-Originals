import { describe, expect, it } from 'vitest'
import { hrefForRoute, readRequestedGame, readRoute } from '../src/shell/gameUrl.ts'

describe('game url routing', () => {
  it('defaults to the lobby when no game is requested', () => {
    expect(readRoute('', '')).toBe('lobby')
    expect(readRoute('?game=mines', '#mines')).toBe('lobby')
    expect(readRequestedGame('', '')).toBe('dice')
  })

  it('reads Operation, Dice, Limbo, Plinko, CODE RED, My Sick Buffalo, and Muay Thai from query or hash', () => {
    expect(readRoute('?game=operation', '')).toBe('operation')
    expect(readRoute('?game=limbo', '')).toBe('limbo')
    expect(readRoute('?game=plinko', '')).toBe('plinko')
    expect(readRoute('?game=code-red', '')).toBe('code-red')
    expect(readRoute('?game=my-sick-buffalo', '')).toBe('my-sick-buffalo')
    expect(readRoute('?game=muay-thai', '')).toBe('muay-thai')
    expect(readRoute('?game=coin-flip', '')).toBe('coin-flip')
    expect(readRoute('?game=crash', '')).toBe('crash')
    expect(readRoute('', '#crash')).toBe('crash')
    expect(readRequestedGame('?game=coin-flip', '')).toBe('coin-flip')
    expect(readRoute('', '#muay-thai')).toBe('muay-thai')
    expect(readRoute('', '#limbo')).toBe('limbo')
    expect(readRoute('', '#plinko')).toBe('plinko')
    expect(readRoute('', '#code-red')).toBe('code-red')
    expect(readRoute('?game=dice', '#limbo')).toBe('dice')
    expect(readRequestedGame('?game=limbo', '')).toBe('limbo')
    expect(readRequestedGame('?game=plinko', '')).toBe('plinko')
  })

  it('builds refresh-safe hub and game hrefs from the current path', () => {
    expect(hrefForRoute('lobby', '/Painbet-Originals/')).toBe('/Painbet-Originals/')
    expect(hrefForRoute('dice', '/Painbet-Originals/')).toBe('/Painbet-Originals/?game=dice')
    expect(hrefForRoute('plinko', '/Painbet-Originals/')).toBe('/Painbet-Originals/?game=plinko')
    expect(hrefForRoute('code-red', '/Painbet-Originals/')).toBe('/Painbet-Originals/?game=code-red')
    expect(hrefForRoute('my-sick-buffalo', '/Painbet-Originals/')).toBe('/Painbet-Originals/?game=my-sick-buffalo')
    expect(hrefForRoute('muay-thai', '/Painbet-Originals/')).toBe('/Painbet-Originals/?game=muay-thai')
    expect(hrefForRoute('coin-flip', '/Painbet-Originals/')).toBe('/Painbet-Originals/?game=coin-flip')
    expect(hrefForRoute('crash', '/Painbet-Originals/')).toBe('/Painbet-Originals/?game=crash')
    expect(hrefForRoute('operation', '/')).toBe('/?game=operation')
  })
})
