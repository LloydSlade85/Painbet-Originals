import { publicUrl } from '../../shell/publicUrl.ts'

export interface DiceArena {
  id: string
  title: string
  short: string
  asset: string
  imageSrc: string
  videoSrc?: string
  enabled: boolean
}

export const DICE_ARENA_STORAGE_KEY = 'painbet.dice.arena'
export const DEFAULT_DICE_ARENA_ID = 'pain-ward'

export const DICE_ARENAS: DiceArena[] = [
  {
    id: 'obsidian-pit',
    title: 'Obsidian Pit',
    short: 'PIT',
    asset: publicUrl('assets/stages/dice-arena-pit.webp'),
    imageSrc: publicUrl('assets/stages/dice-arena-pit.webp'),
    enabled: true,
  },
  {
    id: 'pain-ward',
    title: 'Pain Ward',
    short: 'WARD',
    asset: publicUrl('assets/stages/dice-arena-ward.webp'),
    imageSrc: publicUrl('assets/stages/dice-arena-ward.webp'),
    videoSrc: publicUrl('arenas/dice-arena-ward.mp4'),
    enabled: true,
  },
  {
    id: 'high-roller-vault',
    title: 'High-Roller Vault',
    short: 'VAULT',
    asset: publicUrl('assets/stages/dice-arena-vault.webp'),
    imageSrc: publicUrl('assets/stages/dice-arena-vault.webp'),
    enabled: true,
  },
  {
    id: 'biohazard-lab',
    title: 'Biohazard Lab',
    short: 'LAB',
    asset: publicUrl('assets/stages/dice-arena-biohazard.webp'),
    imageSrc: publicUrl('assets/stages/dice-arena-biohazard.webp'),
    enabled: true,
  },
]

type ArenaListener = (arena: DiceArena) => void

const listeners = new Set<ArenaListener>()

export function enabledArenas(): DiceArena[] {
  return DICE_ARENAS.filter((arena) => arena.enabled)
}

export function arenaById(id: string | null | undefined): DiceArena {
  const enabled = enabledArenas()
  return (
    enabled.find((arena) => arena.id === id) ??
    enabled.find((arena) => arena.id === DEFAULT_DICE_ARENA_ID) ??
    enabled[0] ??
    DICE_ARENAS[0]
  )
}

export function readStoredArenaId(): string {
  try {
    return localStorage.getItem(DICE_ARENA_STORAGE_KEY) ?? DEFAULT_DICE_ARENA_ID
  } catch {
    return DEFAULT_DICE_ARENA_ID
  }
}

export function getActiveArena(): DiceArena {
  return arenaById(readStoredArenaId())
}

export function setActiveArena(id: string): DiceArena {
  const arena = arenaById(id)
  try {
    localStorage.setItem(DICE_ARENA_STORAGE_KEY, arena.id)
  } catch {
    /* private mode / blocked storage */
  }
  for (const listener of listeners) listener(arena)
  return arena
}

export function subscribeArena(listener: ArenaListener): () => void {
  listeners.add(listener)
  listener(getActiveArena())
  return () => {
    listeners.delete(listener)
  }
}
