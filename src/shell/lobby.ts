import { publicUrl } from './publicUrl.ts'
import { hrefForRoute } from './gameUrl.ts'

interface LiveCard {
  id: 'operation' | 'dice' | 'limbo' | 'plinko'
  title: string
  kicker: string
  subtitle: string
  badge: 'ARCADE' | 'ORIGINAL'
  cover?: string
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
    badge: 'ARCADE',
    art: 'operation',
  },
  {
    id: 'dice',
    title: 'Dice',
    kicker: 'ORIGINAL · LIVE',
    subtitle: 'Roll under or over. 4 switchable arenas.',
    badge: 'ORIGINAL',
    cover: publicUrl('arenas/dice-arena-ward.png'),
    art: 'cover',
  },
  {
    id: 'limbo',
    title: 'Limbo',
    kicker: 'ORIGINAL · LIVE',
    subtitle: 'Beat the target multiplier. Radial shock stage.',
    badge: 'ORIGINAL',
    cover: publicUrl('arenas/limbo-arena-shockbay.png'),
    art: 'cover',
  },
  {
    id: 'plinko',
    title: 'Plinko',
    kicker: 'ORIGINAL · LIVE',
    subtitle: 'Drop the chip. Ride the pegs.',
    badge: 'ORIGINAL',
    cover: publicUrl('arenas/plinko-arena-trauma.png'),
    art: 'cover',
  },
]

const SOON_CARDS: SoonCard[] = [
  { title: 'Wheel', badge: 'NEXT UP', note: 'Pick a slice. Let it spin.' },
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
        <div class="lobby-count" id="lobby-count">4 LIVE · 8 COMING SOON</div>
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
                <em class="lobby-loop ${card.badge === 'ARCADE' ? 'arcade' : 'original'}">${card.badge}</em>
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
