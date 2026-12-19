import { publicUrl } from '../../shell/publicUrl.ts'

export interface LimboArena {
  id: string
  title: string
  short: string
  asset: string
  imageSrc: string
  videoSrc?: string
  enabled: boolean
}

export const LIMBO_ARENA_STORAGE_KEY = 'painbet.limbo.arena'
export const DEFAULT_LIMBO_ARENA_ID = 'shock-bay'

export const LIMBO_ARENAS: LimboArena[] = [
  {
    id: 'shock-bay',
    title: 'Shock Bay',
    short: 'BAY',
    asset: publicUrl('assets/stages/limbo-arena-shockbay.webp'),
    imageSrc: publicUrl('assets/stages/limbo-arena-shockbay.webp'),
    videoSrc: publicUrl('arenas/limbo-arena-shockbay.mp4'),
    enabled: true,
  },
  {
    id: 'launch-silo',
    title: 'Launch Silo',
    short: 'SILO',
    asset: publicUrl('assets/stages/limbo-arena-silo.webp'),
    imageSrc: publicUrl('assets/stages/limbo-arena-silo.webp'),
    enabled: true,
  },
  {
    id: 'reactor-core',
    title: 'Reactor Core',
    short: 'CORE',
    asset: publicUrl('assets/stages/limbo-arena-reactor.webp'),
    imageSrc: publicUrl('assets/stages/limbo-arena-reactor.webp'),
    enabled: true,
  },
  {
    id: 'high-voltage-vault',
    title: 'High-Voltage Vault',
    short: 'VAULT',
    asset: publicUrl('assets/stages/limbo-arena-vault.webp'),
    imageSrc: publicUrl('assets/stages/limbo-arena-vault.webp'),
    enabled: true,
  },
]

type ArenaListener = (arena: LimboArena) => void

const listeners = new Set<ArenaListener>()

export function enabledArenas(): LimboArena[] {
  return LIMBO_ARENAS.filter((arena) => arena.enabled)
}

export function arenaById(id: string | null | undefined): LimboArena {
  const enabled = enabledArenas()
  return enabled.find((arena) => arena.id === id) ?? enabled[0] ?? LIMBO_ARENAS[0]
}

export function readStoredArenaId(): string {
  try {
    return localStorage.getItem(LIMBO_ARENA_STORAGE_KEY) ?? DEFAULT_LIMBO_ARENA_ID
  } catch {
    return DEFAULT_LIMBO_ARENA_ID
  }
}

export function getActiveArena(): LimboArena {
  return arenaById(readStoredArenaId())
}

export function setActiveArena(id: string): LimboArena {
  const arena = arenaById(id)
  try {
    localStorage.setItem(LIMBO_ARENA_STORAGE_KEY, arena.id)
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
