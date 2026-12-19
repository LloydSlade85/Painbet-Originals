import { dicePlugin } from './dice/diceGame.ts'
import { limboPlugin } from './limbo/limboGame.ts'
import { plinkoPlugin } from './plinko/plinkoGame.ts'
import type { GamePlugin } from './types.ts'
import type { GameId } from '../rgs/types.ts'

const PLUGINS: Partial<Record<GameId, GamePlugin>> = {
  dice: dicePlugin,
  limbo: limboPlugin,
  plinko: plinkoPlugin,
}

export function getPlugin(id: GameId): GamePlugin | null {
  return PLUGINS[id] ?? null
}
