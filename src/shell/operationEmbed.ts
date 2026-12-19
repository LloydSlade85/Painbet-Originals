import { publicUrl } from './publicUrl.ts'
import { hrefForRoute } from './gameUrl.ts'

export const OPERATION_EMBED_URL = 'https://lloydslade85.github.io/Operation/?v=20261219e'

export function bootOperation(root: HTMLElement): void {
  document.title = 'Pain.bet Originals — Operation'
  root.innerHTML = `
    <div class="operation-shell">
      <header class="operation-bar">
        <a class="operation-back" href="${hrefForRoute('lobby')}">← ALL ORIGINALS</a>
        <div class="operation-brand">
          <img src="${publicUrl('assets/img/painbet_logo.svg')}" alt="Pain.bet" class="brand-logo" />
          <strong>OPERATION</strong>
        </div>
        <a class="operation-full" href="${OPERATION_EMBED_URL}" target="_blank" rel="noopener noreferrer">OPEN FULLSCREEN ↗</a>
      </header>
      <iframe
        class="operation-frame"
        title="Operation"
        src="${OPERATION_EMBED_URL}"
        allow="autoplay; fullscreen; gamepad"
        referrerpolicy="no-referrer-when-downgrade"
      ></iframe>
    </div>
  `
}
