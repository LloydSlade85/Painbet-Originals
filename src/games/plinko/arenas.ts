import { publicUrl } from '../../shell/publicUrl.ts'

export interface PlinkoArena {
  id: string
  title: string
  short: string
  asset: string
  imageSrc: string
  videoSrc?: string
  enabled: boolean
}

export const PLINKO_ARENA_STORAGE_KEY = 'painbet.plinko.arena'
export const DEFAULT_PLINKO_ARENA_ID = 'trauma-drop'

export const PLINKO_ARENAS: PlinkoArena[] = [
  {
    id: 'trauma-drop',
    title: 'Trauma Drop',
    short: 'DROP',
    asset: publicUrl('arenas/plinko-arena-trauma.png'),
    imageSrc: publicUrl('arenas/plinko-arena-trauma.png'),
    videoSrc: publicUrl('arenas/plinko-arena-trauma.mp4'),
    enabled: true,
  },
  {
    id: 'hazard-shaft',
    title: 'Hazard Shaft',
    short: 'SHAFT',
    asset: publicUrl('arenas/plinko-arena-hazard.png'),
    imageSrc: publicUrl('arenas/plinko-arena-hazard.png'),
    enabled: true,
  },
  {
    id: 'obsidian-vault',
    title: 'Obsidian Vault',
    short: 'VAULT',
    asset: publicUrl('arenas/plinko-arena-vault.png'),
    imageSrc: publicUrl('arenas/plinko-arena-vault.png'),
    enabled: true,
  },
  {
    id: 'neon-alley',
    title: 'Neon Alley',
    short: 'NEON',
    asset: publicUrl('arenas/plinko-arena-neon.png'),
    imageSrc: publicUrl('arenas/plinko-arena-neon.png'),
    enabled: true,
  },
]

type ArenaListener = (arena: PlinkoArena) => void

const listeners = new Set<ArenaListener>()

export function enabledArenas(): PlinkoArena[] {
  return PLINKO_ARENAS.filter((arena) => arena.enabled)
}

export function arenaById(id: string | null | undefined): PlinkoArena {
  const enabled = enabledArenas()
  return (
    enabled.find((arena) => arena.id === id) ??
    enabled.find((arena) => arena.id === DEFAULT_PLINKO_ARENA_ID) ??
    enabled[0] ??
    PLINKO_ARENAS[0]
  )
}

export function readStoredArenaId(): string {
  try {
    return localStorage.getItem(PLINKO_ARENA_STORAGE_KEY) ?? DEFAULT_PLINKO_ARENA_ID
  } catch {
    return DEFAULT_PLINKO_ARENA_ID
  }
}

export function getActiveArena(): PlinkoArena {
  return arenaById(readStoredArenaId())
}

export function setActiveArena(id: string): PlinkoArena {
  const arena = arenaById(id)
  try {
    localStorage.setItem(PLINKO_ARENA_STORAGE_KEY, arena.id)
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
