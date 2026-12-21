import { publicUrl } from '../../shell/publicUrl.ts'

export interface CrashArena {
  id: string
  title: string
  short: string
  imageSrc: string
  accent: string
  accent2: string
  glow: string
  enabled: boolean
}

export const CRASH_ARENA_STORAGE_KEY = 'painbet.crash.arena.v2'
export const DEFAULT_CRASH_ARENA_ID = 'stunt-ramp'

export const CRASH_ARENAS: CrashArena[] = [
  {
    id: 'stunt-ramp',
    title: 'Stunt Ramp',
    short: 'RAMP',
    imageSrc: publicUrl('assets/crash/crash-arena-ramp.webp'),
    accent: '#ff2d46',
    accent2: '#00e5ff',
    glow: 'rgba(255, 45, 70, 0.36)',
    enabled: true,
  },
  {
    id: 'launch-silo',
    title: 'Launch Silo',
    short: 'SILO',
    imageSrc: publicUrl('assets/stages/limbo-arena-silo.webp'),
    accent: '#ff9a1f',
    accent2: '#ff2d46',
    glow: 'rgba(255, 154, 31, 0.34)',
    enabled: true,
  },
  {
    id: 'neon-alley',
    title: 'Neon Alley',
    short: 'NEON',
    imageSrc: publicUrl('arenas/plinko-arena-neon.png'),
    accent: '#00e5ff',
    accent2: '#ff4fd8',
    glow: 'rgba(0, 229, 255, 0.32)',
    enabled: true,
  },
  {
    id: 'reactor-core',
    title: 'Reactor Core',
    short: 'CORE',
    imageSrc: publicUrl('assets/stages/limbo-arena-reactor.webp'),
    accent: '#00e5ff',
    accent2: '#22f59b',
    glow: 'rgba(34, 245, 155, 0.32)',
    enabled: true,
  },
  {
    id: 'high-voltage-vault',
    title: 'Voltage Vault',
    short: 'VAULT',
    imageSrc: publicUrl('assets/stages/limbo-arena-vault.webp'),
    accent: '#d4af37',
    accent2: '#ff2d46',
    glow: 'rgba(212, 175, 55, 0.32)',
    enabled: true,
  },
]

type ArenaListener = (arena: CrashArena) => void

const listeners = new Set<ArenaListener>()

export function enabledArenas(): CrashArena[] {
  return CRASH_ARENAS.filter((arena) => arena.enabled)
}

export function arenaById(id: string | null | undefined): CrashArena {
  const enabled = enabledArenas()
  return enabled.find((arena) => arena.id === id) ?? enabled[0] ?? CRASH_ARENAS[0]
}

export function readStoredArenaId(): string {
  try {
    return localStorage.getItem(CRASH_ARENA_STORAGE_KEY) ?? DEFAULT_CRASH_ARENA_ID
  } catch {
    return DEFAULT_CRASH_ARENA_ID
  }
}

export function getActiveArena(): CrashArena {
  return arenaById(readStoredArenaId())
}

export function setActiveArena(id: string): CrashArena {
  const arena = arenaById(id)
  try {
    localStorage.setItem(CRASH_ARENA_STORAGE_KEY, arena.id)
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
