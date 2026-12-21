import './styles.css'
import { bootApp } from './shell/app.ts'
import { bootLobby } from './shell/lobby.ts'
import { bootCodeRed, bootMySickBuffalo, bootOperation } from './shell/operationEmbed.ts'
import { bootMuayThai } from './shell/muayThaiApp.ts'
import { bootCrash } from './shell/crashApp.ts'
import { isPlayableGame, readRoute } from './shell/gameUrl.ts'

const root = document.querySelector<HTMLDivElement>('#app')
if (!root) throw new Error('Missing #app root')

const route = readRoute()
if (route === 'lobby') {
  bootLobby(root)
} else if (route === 'operation') {
  bootOperation(root)
} else if (route === 'code-red') {
  bootCodeRed(root)
} else if (route === 'my-sick-buffalo') {
  bootMySickBuffalo(root)
} else if (route === 'muay-thai') {
  void bootMuayThai(root).catch((error: unknown) => {
    console.error(error)
    root.textContent = error instanceof Error ? error.message : 'Failed to boot Muay Thai'
  })
} else if (route === 'crash') {
  void bootCrash(root).catch((error: unknown) => {
    console.error(error)
    root.textContent = error instanceof Error ? error.message : 'Failed to boot Crash'
  })
} else if (isPlayableGame(route)) {
  void bootApp(root).catch((error: unknown) => {
    console.error(error)
    root.textContent = error instanceof Error ? error.message : 'Failed to boot Pain.bet Originals'
  })
}
