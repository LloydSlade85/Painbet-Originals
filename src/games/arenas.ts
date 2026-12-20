import type { GameId } from '../rgs/types.ts'
import {
  DICE_ARENAS,
  getActiveArena as getDiceArena,
  setActiveArena as setDiceArena,
  subscribeArena as subscribeDiceArena,
  type DiceArena,
} from './dice/arenas.ts'
import {
  LIMBO_ARENAS,
  getActiveArena as getLimboArena,
  setActiveArena as setLimboArena,
  subscribeArena as subscribeLimboArena,
  type LimboArena,
} from './limbo/arenas.ts'
import {
  PLINKO_ARENAS,
  getActiveArena as getPlinkoArena,
  setActiveArena as setPlinkoArena,
  subscribeArena as subscribePlinkoArena,
  type PlinkoArena,
} from './plinko/arenas.ts'

export interface StageArena {
  id: string
  title: string
  short: string
  asset: string
  imageSrc: string
  videoSrc?: string
  enabled: boolean
}

export function arenaImageSrc(arena: Pick<StageArena, 'asset' | 'imageSrc'>): string {
  return arena.imageSrc || arena.asset
}

export interface GameArenaStore {
  list: StageArena[]
  getActive: () => StageArena
  setActive: (id: string) => StageArena
  subscribe: (listener: (arena: StageArena) => void) => () => void
}

const COIN_ARENA: StageArena = {
  id: 'coin-hall',
  title: 'Coin Hall',
  short: 'HALL',
  asset: 'arenas/coin-flip-arena.png',
  imageSrc: 'arenas/coin-flip-arena.png',
  enabled: true,
}

export function arenasForGame(gameId: GameId): GameArenaStore {
  if (gameId === 'coin-flip') {
    return {
      list: [COIN_ARENA],
      getActive: () => COIN_ARENA,
      setActive: () => COIN_ARENA,
      subscribe: () => () => undefined,
    }
  }
  if (gameId === 'limbo') {
    return {
      list: LIMBO_ARENAS,
      getActive: getLimboArena,
      setActive: setLimboArena,
      subscribe: (listener) => subscribeLimboArena(listener as (arena: LimboArena) => void),
    }
  }
  if (gameId === 'plinko') {
    return {
      list: PLINKO_ARENAS,
      getActive: getPlinkoArena,
      setActive: setPlinkoArena,
      subscribe: (listener) => subscribePlinkoArena(listener as (arena: PlinkoArena) => void),
    }
  }
  return {
    list: DICE_ARENAS,
    getActive: getDiceArena,
    setActive: setDiceArena,
    subscribe: (listener) => subscribeDiceArena(listener as (arena: DiceArena) => void),
  }
}
