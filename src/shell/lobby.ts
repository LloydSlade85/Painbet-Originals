import { publicUrl } from './publicUrl.ts'
import { hrefForRoute } from './gameUrl.ts'

interface LiveCard {
  id: 'operation' | 'dice' | 'limbo'
  title: string
  kicker: string
  subtitle: string
  cover?: string
  loop?: boolean
  art: 'operation' | 'cover'
}

interface SoonCard {
  title: string
  badge: string
  note: string
}

const LIVE_CARDS: LiveCard[] = [
  {
    id: 'operation',
    title: 'Operation',
    kicker: 'ARCADE · LIVE',
    subtitle: 'Cut carefully. Cash out before you flatline.',
    art: 'operation',
  },
  {
    id: 'dice',
    title: 'Dice',
    kicker: 'ORIGINAL · LIVE',
    subtitle: 'Roll under or over. 4 switchable arenas.',
    cover: publicUrl('arenas/dice-arena-ward.png'),
    loop: true,
    art: 'cover',
  },
  {
    id: 'limbo',
    title: 'Limbo',
    kicker: 'ORIGINAL · LIVE',
    subtitle: 'Beat the target multiplier. Radial shock stage.',
    cover: publicUrl('arenas/limbo-arena-shockbay.png'),
    loop: true,
    art: 'cover',
  },
]

const SOON_CARDS: SoonCard[] = [
  { title: 'Plinko', badge: 'NEXT UP', note: 'Drop the chip. Ride the pegs.' },
  { title: 'Wheel', badge: 'COMING SOON', note: 'Pick a slice. Let it spin.' },
  { title: 'Mines', badge: 'COMING SOON', note: 'Clear the board. Cash out alive.' },
  { title: 'HiLo', badge: 'COMING SOON', note: 'Call the next card.' },
  { title: 'Coin Flip', badge: 'COMING SOON', note: 'Heads or tails. Double or nothing.' },
  { title: 'Keno', badge: 'COMING SOON', note: 'Mark the board. Hit the draw.' },
  { title: 'Baccarat', badge: 'COMING SOON', note: 'Player, banker, or tie.' },
  { title: 'Crash', badge: 'COMING SOON', note: 'Ride the curve. Jump before it snaps.' },
  { title: 'Muay Thai', badge: 'FINAL · EMT STRETCHER CRASH', note: 'Last fight on the board.' },
]

function operationArt(): string {
  return `
    <div class="lobby-op-art" aria-hidden="true">
      <div class="lobby-op-lamp"></div>
      <div class="lobby-op-monitor"><span></span><span></span><span></span></div>
      <div class="lobby-op-table"></div>
      <div class="lobby-op-cross">+</div>
    </div>
  `
}

export function bootLobby(root: HTMLElement): void {
  document.title = 'Pain.bet Originals'
  root.innerHTML = `
    <div class="lobby-shell">
      <header class="lobby-header">
        <div class="lobby-brand">
          <img src="${publicUrl('assets/img/painbet_logo.svg')}" alt="Pain.bet" class="brand-logo" />
          <div>
            <p class="lobby-kicker">PAIN.BET</p>
            <h1>ORIGINALS</h1>
          </div>
        </div>
        <div class="lobby-count" id="lobby-count">3 LIVE · 9 COMING SOON</div>
      </header>

      <section class="lobby-section">
        <div class="lobby-section-head">
          <h2>LIVE &amp; PLAYABLE</h2>
          <span>Jump in now</span>
        </div>
        <div class="lobby-live-grid">
          ${LIVE_CARDS.map((card) => `
            <article class="lobby-card live" data-game="${card.id}">
              <div class="lobby-card-art ${card.art}">
                ${card.art === 'operation' ? operationArt() : `<img src="${card.cover}" alt="${card.title} arena" />`}
                ${card.loop ? '<em class="lobby-loop">LIVE LOOP</em>' : '<em class="lobby-loop arcade">ARCADE</em>'}
              </div>
              <div class="lobby-card-body">
                <span class="lobby-card-kicker">${card.kicker}</span>
                <h3>${card.title}</h3>
                <p>${card.subtitle}</p>
                <a class="lobby-play" href="${hrefForRoute(card.id)}">PLAY NOW</a>
              </div>
            </article>
          `).join('')}
        </div>
      </section>

      <section class="lobby-section">
        <div class="lobby-section-head">
          <h2>IN PRODUCTION / COMING SOON</h2>
          <span>Build order locked</span>
        </div>
        <div class="lobby-soon-grid">
          ${SOON_CARDS.map((card) => `
            <article class="lobby-card soon" aria-disabled="true">
              <span class="lobby-soon-badge">${card.badge}</span>
              <h3>${card.title}</h3>
              <p>${card.note}</p>
            </article>
          `).join('')}
        </div>
      </section>
    </div>
  `
}
