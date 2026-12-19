import { publicUrl } from './publicUrl.ts'
import { bootEmbeddedGame } from './embedGame.ts'

export const OPERATION_EMBED_URL = 'https://lloydslade85.github.io/Operation/?v=20261219e'
export const CODE_RED_EMBED_URL = publicUrl('games/code-red/index.html')
export const MY_SICK_BUFFALO_EMBED_URL = publicUrl('games/my-sick-buffalo/index.html')

export function bootOperation(root: HTMLElement): void {
  bootEmbeddedGame(root, {
    title: 'Operation',
    brand: 'OPERATION',
    src: OPERATION_EMBED_URL,
    openLabel: 'OPEN FULLSCREEN ↗',
  })
}

export function bootCodeRed(root: HTMLElement): void {
  bootEmbeddedGame(root, {
    title: 'CODE RED',
    brand: 'CODE RED',
    src: CODE_RED_EMBED_URL,
    openLabel: 'Open in new tab',
  })
}

export function bootMySickBuffalo(root: HTMLElement): void {
  bootEmbeddedGame(root, {
    title: 'My Sick Buffalo',
    brand: 'MY SICK BUFFALO',
    src: MY_SICK_BUFFALO_EMBED_URL,
    openLabel: 'Open in new tab',
    scrolling: true,
  })
}
