import { publicUrl } from './publicUrl.ts'
import { hrefForRoute, type HubRoute } from './gameUrl.ts'

type LiveBadge = 'ARCADE' | 'ORIGINAL' | 'SLOT' | 'COMIC ORIGINALS'

interface LiveCard {
  id: Exclude<HubRoute, 'lobby'>
  title: string
  kicker: string
  subtitle: string
  badge: LiveBadge
  punch?: boolean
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
  },
  {
    id: 'dice',
    title: 'Dice',
    kicker: 'ORIGINAL · LIVE',
    subtitle: 'Roll under or over. 4 switchable arenas.',
    badge: 'ORIGINAL',
  },
  {
    id: 'limbo',
    title: 'Limbo',
    kicker: 'ORIGINAL · LIVE',
    subtitle: 'Beat the target multiplier. Radial shock stage.',
    badge: 'ORIGINAL',
  },
  {
    id: 'plinko',
    title: 'Plinko',
    kicker: 'ORIGINAL · LIVE',
    subtitle: 'Drop the chip. Ride the pegs.',
    badge: 'ORIGINAL',
  },
  {
    id: 'code-red',
    title: 'CODE RED',
    kicker: 'SLOT · LIVE',
    subtitle: 'Shock the ward. Buy Resus or chase the meter.',
    badge: 'SLOT',
  },
  {
    id: 'my-sick-buffalo',
    title: 'My Sick Buffalo',
    kicker: 'COMIC ORIGINALS · LIVE',
    subtitle: 'Turn the page. Push Gary until the call ends.',
    badge: 'COMIC ORIGINALS',
  },
  {
    id: 'muay-thai',
    title: 'Muay Thai',
    kicker: 'ORIGINAL · LIVE',
    subtitle: 'Ride the fight. Cash out before the KO.',
    badge: 'ORIGINAL',
    punch: true,
  },
  {
    id: 'coin-flip',
    title: 'Coin Flip',
    kicker: 'ORIGINAL · LIVE',
    subtitle: 'Call heads or tails. Cash out the streak.',
    badge: 'ORIGINAL',
  },
  {
    id: 'crash',
    title: 'Crash',
    kicker: 'ORIGINAL · LIVE',
    subtitle: 'Ride the curve. Jump before it snaps.',
    badge: 'ORIGINAL',
  },
]

const SOON_CARDS: SoonCard[] = [
  { title: 'Wheel', badge: 'NEXT UP', note: 'Pick a slice. Let it spin.' },
  { title: 'Mines', badge: 'COMING SOON', note: 'Clear the board. Cash out alive.' },
  { title: 'HiLo', badge: 'COMING SOON', note: 'Call the next card.' },
  { title: 'Keno', badge: 'COMING SOON', note: 'Mark the board. Hit the draw.' },
  { title: 'Baccarat', badge: 'COMING SOON', note: 'Player, banker, or tie.' },
]

function badgeClass(badge: LiveBadge): string {
  if (badge === 'ARCADE') return 'arcade'
  if (badge === 'SLOT') return 'slot'
  if (badge === 'COMIC ORIGINALS') return 'comic'
  return 'original'
}

function tileCache(id: LiveCard['id']): string {
  return id === 'operation' ? '?v=20261219op2' : ''
}

function tilePoster(id: LiveCard['id']): string {
  return `${publicUrl(`tiles/tile-${id}.jpg`)}${tileCache(id)}`
}

function tileVideo(id: LiveCard['id']): string {
  return `${publicUrl(`tiles/tile-${id}.mp4`)}${tileCache(id)}`
}

function cardArt(card: LiveCard, reducedMotion: boolean): string {
  const poster = tilePoster(card.id)
  const media = reducedMotion
    ? `<img src="${poster}" alt="${card.title} cover" />`
    : `<img src="${poster}" alt="" />
                <video muted loop autoplay playsinline preload="metadata" poster="${poster}" aria-hidden="true">
                  <source src="${tileVideo(card.id)}" type="video/mp4" />
                </video>`
  return `
              <div class="lobby-card-art${card.punch ? ' punch' : ''}">
                ${media}
                <em class="lobby-loop ${badgeClass(card.badge)}">${card.badge}</em>
              </div>`
}

export function bootLobby(root: HTMLElement): void {
  document.title = 'Pain.bet Originals'
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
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
        <div class="lobby-count" id="lobby-count">9 LIVE · 5 COMING SOON</div>
      </header>

      <section class="lobby-section">
        <div class="lobby-section-head">
          <h2>LIVE &amp; PLAYABLE</h2>
          <span>Jump in now</span>
        </div>
        <div class="lobby-live-grid">
          ${LIVE_CARDS.map((card) => `
            <article class="lobby-card live" data-game="${card.id}">
              ${cardArt(card, reducedMotion)}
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

  if (reducedMotion) return
  root.querySelectorAll<HTMLVideoElement>('.lobby-card-art video').forEach((video) => {
    video.muted = true
    void video.play().catch(() => undefined)
  })
}
