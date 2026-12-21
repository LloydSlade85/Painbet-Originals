export type HubRoute =
  | 'lobby'
  | 'operation'
  | 'dice'
  | 'limbo'
  | 'plinko'
  | 'code-red'
  | 'my-sick-buffalo'
  | 'muay-thai'
  | 'coin-flip'
  | 'crash'
export type PlayableGameId = 'dice' | 'limbo' | 'plinko' | 'coin-flip'
export type EmbedGameId = 'operation' | 'code-red' | 'my-sick-buffalo'

const PLAYABLE: PlayableGameId[] = ['dice', 'limbo', 'plinko', 'coin-flip']
const EMBEDDED: EmbedGameId[] = ['operation', 'code-red', 'my-sick-buffalo']
const ROUTES: HubRoute[] = [
  'lobby',
  'operation',
  'dice',
  'limbo',
  'plinko',
  'code-red',
  'my-sick-buffalo',
  'muay-thai',
  'coin-flip',
  'crash',
]

export function isPlayableGame(id: string | null | undefined): id is PlayableGameId {
  return id === 'dice' || id === 'limbo' || id === 'plinko' || id === 'coin-flip'
}

export function isEmbedGame(id: string | null | undefined): id is EmbedGameId {
  return EMBEDDED.includes(id as EmbedGameId)
}

export function isHubRoute(id: string | null | undefined): id is HubRoute {
  return ROUTES.includes(id as HubRoute)
}

export function readRoute(search = window.location.search, hash = window.location.hash): HubRoute {
  const params = new URLSearchParams(search)
  const fromQuery = params.get('game')
  const fromHash = hash.replace(/^#/, '').split(/[/?]/)[0]
  if (isHubRoute(fromQuery) && fromQuery !== 'lobby') return fromQuery
  if (isHubRoute(fromHash) && fromHash !== 'lobby') return fromHash
  return 'lobby'
}

export function readRequestedGame(search = window.location.search, hash = window.location.hash): PlayableGameId {
  const route = readRoute(search, hash)
  return isPlayableGame(route) ? route : 'dice'
}

export function hrefForRoute(route: HubRoute, pathname = window.location.pathname): string {
  if (route === 'lobby') return pathname || './'
  return `${pathname || './'}?game=${route}`
}

export function goToRoute(route: HubRoute): void {
  window.location.assign(hrefForRoute(route))
}

export function writeGameUrl(gameId: PlayableGameId): void {
  const url = new URL(window.location.href)
  url.searchParams.set('game', gameId)
  if (
    url.hash === '#dice' ||
    url.hash === '#limbo' ||
    url.hash === '#plinko' ||
    url.hash === '#coin-flip' ||
    url.hash === '#operation' ||
    url.hash === '#code-red' ||
    url.hash === '#my-sick-buffalo' ||
    url.hash === '#muay-thai' ||
    url.hash === '#crash'
  ) {
    url.hash = ''
  }
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
}

export { PLAYABLE }
