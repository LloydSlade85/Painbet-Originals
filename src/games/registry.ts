import type { GameId, GameKind } from '../rgs/types.ts'
import { publicUrl } from '../shell/publicUrl.ts'

export interface GameMeta {
  id: GameId
  title: string
  short: string
  kind: GameKind
  status: 'live' | 'planned'
  stageAsset: string
}

export const ORIGINALS: GameMeta[] = [
  { id: 'dice', title: 'Dice', short: 'DICE', kind: 'single', status: 'live', stageAsset: publicUrl('assets/stages/dice-arena-ward.webp') },
  { id: 'limbo', title: 'Limbo', short: 'LIMBO', kind: 'single', status: 'live', stageAsset: publicUrl('assets/stages/limbo-arena-shockbay.webp') },
  { id: 'plinko', title: 'Plinko', short: 'PLINKO', kind: 'single', status: 'live', stageAsset: publicUrl('arenas/plinko-arena-trauma.png') },
  { id: 'wheel', title: 'Wheel', short: 'WHEEL', kind: 'single', status: 'planned', stageAsset: publicUrl('assets/stages/wheel-stage.webp') },
  { id: 'mines', title: 'Mines', short: 'MINES', kind: 'multistep', status: 'planned', stageAsset: publicUrl('assets/stages/mines-stage.webp') },
  { id: 'hilo', title: 'HiLo', short: 'HILO', kind: 'multistep', status: 'planned', stageAsset: publicUrl('assets/stages/hilo-stage.webp') },
  { id: 'coinflip', title: 'Coin Flip', short: 'FLIP', kind: 'multistep', status: 'planned', stageAsset: publicUrl('assets/stages/coinflip-stage.webp') },
  { id: 'coin-flip', title: 'Coin Flip', short: 'COIN FLIP', kind: 'multistep', status: 'live', stageAsset: publicUrl('arenas/coin-flip-arena.png') },
  { id: 'keno', title: 'Keno', short: 'KENO', kind: 'single', status: 'planned', stageAsset: publicUrl('assets/stages/keno-stage.webp') },
  { id: 'baccarat', title: 'Baccarat', short: 'BACC', kind: 'single', status: 'planned', stageAsset: publicUrl('assets/stages/baccarat-stage.webp') },
  { id: 'crash', title: 'Crash', short: 'CRASH', kind: 'live', status: 'live', stageAsset: publicUrl('assets/stages/limbo-arena-silo.webp') },
  { id: 'muay-thai', title: 'Muay Thai', short: 'MUAY THAI', kind: 'live', status: 'live', stageAsset: publicUrl('covers/tile-muay-thai.jpg') },
]

export function gameMeta(id: GameId): GameMeta {
  const found = ORIGINALS.find((game) => game.id === id)
  if (!found) throw new Error(`Unknown game ${id}`)
  return found
}
