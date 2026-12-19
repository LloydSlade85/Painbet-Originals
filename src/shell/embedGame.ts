import { publicUrl } from './publicUrl.ts'
import { hrefForRoute } from './gameUrl.ts'

export interface EmbedGameConfig {
  title: string
  brand: string
  src: string
  openLabel?: string
  scrolling?: boolean
}

export function bootEmbeddedGame(root: HTMLElement, config: EmbedGameConfig): void {
  document.title = `Pain.bet Originals — ${config.title}`
  const openLabel = config.openLabel ?? 'Open in new tab'
  root.innerHTML = `
    <div class="operation-shell">
      <header class="operation-bar">
        <a class="operation-back" href="${hrefForRoute('lobby')}">← ALL ORIGINALS</a>
        <div class="operation-brand">
          <img src="${publicUrl('assets/img/painbet_logo.svg')}" alt="Pain.bet" class="brand-logo" />
          <strong>${config.brand}</strong>
        </div>
        <a class="operation-full" href="${config.src}" target="_blank" rel="noopener noreferrer">${openLabel}</a>
      </header>
      <iframe
        class="operation-frame${config.scrolling ? ' is-scrollable' : ''}"
        title="${config.title}"
        src="${config.src}"
        allow="autoplay; fullscreen; gamepad"
        scrolling="${config.scrolling ? 'yes' : 'auto'}"
        referrerpolicy="no-referrer-when-downgrade"
      ></iframe>
    </div>
  `
}
