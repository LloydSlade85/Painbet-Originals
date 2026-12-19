import './styles.css'
import { bootApp } from './shell/app.ts'
import { bootLobby } from './shell/lobby.ts'
import { bootOperation } from './shell/operationEmbed.ts'
import { isPlayableGame, readRoute } from './shell/gameUrl.ts'

const root = document.querySelector<HTMLDivElement>('#app')
if (!root) throw new Error('Missing #app root')

const route = readRoute()
if (route === 'lobby') {
  bootLobby(root)
} else if (route === 'operation') {
  bootOperation(root)
} else if (isPlayableGame(route)) {
  void bootApp(root).catch((error: unknown) => {
    console.error(error)
    root.textContent = error instanceof Error ? error.message : 'Failed to boot Pain.bet Originals'
  })
}
