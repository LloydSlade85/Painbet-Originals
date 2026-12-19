import { formatCoin } from './format.ts'
import type { SfxEngine } from './audio.ts'

export type WinTier = 'lose' | 'standard' | 'big' | 'mega'

export function winTier(win: boolean, multiplier: number): WinTier {
  if (!win) return 'lose'
  if (multiplier >= 20) return 'mega'
  if (multiplier >= 5) return 'big'
  return 'standard'
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  size: number
  color: string
  spin: number
  kind: 'spark' | 'coin'
}

interface Shockwave {
  x: number
  y: number
  radius: number
  maxRadius: number
  life: number
  color: string
}

const TIER_COLORS: Record<Exclude<WinTier, 'lose'>, string[]> = {
  standard: ['#22f59b', '#7dffc4', '#e8fff4', '#00e5ff'],
  big: ['#d4af37', '#ffe08a', '#22f59b', '#fff4c8'],
  mega: ['#ff2d46', '#d4af37', '#22f59b', '#fff1a8', '#ff7a88'],
}

export class WinCelebration {
  private host: HTMLElement | null = null
  private canvas: HTMLCanvasElement | null = null
  private ctx2d: CanvasRenderingContext2D | null = null
  private floatEl: HTMLElement | null = null
  private badgeEl: HTMLElement | null = null
  private raf = 0
  private particles: Particle[] = []
  private waves: Shockwave[] = []
  private countRaf = 0
  private hideTimer = 0
  private reduced = false
  private readonly audio: SfxEngine

  constructor(audio: SfxEngine) {
    this.audio = audio
    this.reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }

  attach(host: HTMLElement): void {
    this.skip()
    this.host = host
    host.querySelector('.celebrate-layer')?.remove()
    const layer = document.createElement('div')
    layer.className = 'celebrate-layer'
    layer.innerHTML = `
      <canvas class="celebrate-canvas" aria-hidden="true"></canvas>
      <div class="celebrate-float hidden" id="celebrate-float"></div>
      <div class="celebrate-badge hidden" id="celebrate-badge">
        <strong id="celebrate-badge-title">BIG WIN</strong>
        <span id="celebrate-badge-payout">0.00</span>
      </div>
    `
    host.appendChild(layer)
    this.canvas = layer.querySelector('.celebrate-canvas')
    this.ctx2d = this.canvas?.getContext('2d') ?? null
    this.floatEl = layer.querySelector('#celebrate-float')
    this.badgeEl = layer.querySelector('#celebrate-badge')
    this.resize()
  }

  playWin(opts: {
    payout: number
    multiplier: number
    origin?: HTMLElement | null
    anchor?: HTMLElement | null
    showPayoutFloat?: boolean
  }): WinTier {
    const tier = winTier(true, opts.multiplier)
    if (tier === 'lose') return tier
    this.skip()
    this.resize()
    const origin = this.pointFor(opts.origin)
    if (opts.showPayoutFloat !== false) this.showFloat(opts.payout, opts.anchor ?? opts.origin)
    this.host?.classList.add('celebrate-win', `celebrate-${tier}`)
    if (tier !== 'standard') this.showBadge(tier, opts.payout)
    if (!this.reduced) {
      this.burst(origin.x, origin.y, tier)
      this.waves.push({
        x: origin.x,
        y: origin.y,
        radius: 8,
        maxRadius: tier === 'mega' ? 168 : tier === 'big' ? 132 : 96,
        life: 1,
        color: tier === 'standard' ? 'rgba(34,245,155,0.9)' : 'rgba(255,214,90,0.95)',
      })
      this.loop()
    }
    if (tier === 'mega') this.audio.megaWin()
    else if (tier === 'big') this.audio.bigWin()
    else this.audio.win()
    this.hideTimer = window.setTimeout(() => this.skip(), tier === 'standard' ? 900 : 1400)
    return tier
  }

  playLose(opts: { die?: HTMLElement | null; pin?: HTMLElement | null }): void {
    this.skip()
    this.audio.loss()
    opts.die?.classList.remove('die-thud')
    opts.pin?.classList.remove('pin-thud')
    void opts.die?.offsetWidth
    opts.die?.classList.add('die-thud')
    opts.pin?.classList.add('pin-thud')
    window.setTimeout(() => {
      opts.die?.classList.remove('die-thud')
      opts.pin?.classList.remove('pin-thud')
    }, 280)
  }

  skip(): void {
    if (this.raf) cancelAnimationFrame(this.raf)
    if (this.countRaf) cancelAnimationFrame(this.countRaf)
    if (this.hideTimer) window.clearTimeout(this.hideTimer)
    this.raf = 0
    this.countRaf = 0
    this.hideTimer = 0
    this.particles = []
    this.waves = []
    this.clearCanvas()
    this.floatEl?.classList.add('hidden')
    this.badgeEl?.classList.add('hidden')
    this.host?.classList.remove('celebrate-win', 'celebrate-standard', 'celebrate-big', 'celebrate-mega', 'celebrate-shake')
  }

  destroy(): void {
    this.skip()
    this.host?.querySelector('.celebrate-layer')?.remove()
    this.host = null
    this.canvas = null
    this.ctx2d = null
  }

  private showFloat(payout: number, anchor?: HTMLElement | null): void {
    if (!this.floatEl || !this.host) return
    const hostBox = this.host.getBoundingClientRect()
    const anchorBox = (anchor ?? this.host).getBoundingClientRect()
    this.floatEl.textContent = `+${formatCoin(payout)}`
    this.floatEl.style.left = `${anchorBox.left - hostBox.left + anchorBox.width / 2}px`
    this.floatEl.style.top = `${Math.max(18, anchorBox.top - hostBox.top - 52)}px`
    this.floatEl.classList.remove('hidden')
    this.floatEl.classList.remove('pop')
    void this.floatEl.offsetWidth
    this.floatEl.classList.add('pop')
  }

  private showBadge(tier: 'big' | 'mega', payout: number): void {
    if (!this.badgeEl) return
    const title = this.badgeEl.querySelector('#celebrate-badge-title')
    const value = this.badgeEl.querySelector('#celebrate-badge-payout')
    if (title) title.textContent = tier === 'mega' ? 'MEGA WIN' : 'BIG WIN'
    this.badgeEl.classList.remove('hidden', 'mega', 'big')
    this.badgeEl.classList.add(tier)
    if (this.reduced) {
      if (value) value.textContent = `+${formatCoin(payout)}`
      return
    }
    this.host?.classList.add('celebrate-shake')
    const start = performance.now()
    const duration = tier === 'mega' ? 780 : 620
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - (1 - t) ** 3
      if (value) value.textContent = `+${formatCoin(payout * eased)}`
      if (t < 1) this.countRaf = requestAnimationFrame(tick)
    }
    this.countRaf = requestAnimationFrame(tick)
  }

  private burst(x: number, y: number, tier: Exclude<WinTier, 'lose'>): void {
    const count = tier === 'mega' ? 54 : tier === 'big' ? 36 : 20
    const colors = TIER_COLORS[tier]
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.3
      const speed = (tier === 'mega' ? 3.4 : tier === 'big' ? 2.8 : 2.2) + Math.random() * 2.2
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.1,
        life: 1,
        maxLife: 0.55 + Math.random() * 0.35,
        size: tier === 'standard' ? 3 + Math.random() * 3 : 4 + Math.random() * 4,
        color: colors[i % colors.length] ?? '#22f59b',
        spin: Math.random() * Math.PI,
        kind: i % 3 === 0 ? 'coin' : 'spark',
      })
    }
  }

  private loop = (): void => {
    if (!this.ctx2d || !this.canvas) return
    const dt = 1 / 60
    this.clearCanvas()
    this.waves = this.waves.filter((wave) => wave.life > 0)
    for (const wave of this.waves) {
      wave.radius += (wave.maxRadius - wave.radius) * 0.12
      wave.life -= 0.035
      this.ctx2d.beginPath()
      this.ctx2d.strokeStyle = wave.color
      this.ctx2d.globalAlpha = Math.max(0, wave.life)
      this.ctx2d.lineWidth = 3
      this.ctx2d.arc(wave.x, wave.y, wave.radius, 0, Math.PI * 2)
      this.ctx2d.stroke()
    }
    this.particles = this.particles.filter((p) => p.life > 0)
    for (const p of this.particles) {
      p.x += p.vx
      p.y += p.vy
      p.vy += 0.08
      p.life -= dt / p.maxLife
      p.spin += 0.2
      this.ctx2d.globalAlpha = Math.max(0, p.life)
      this.ctx2d.fillStyle = p.color
      if (p.kind === 'coin') {
        this.ctx2d.save()
        this.ctx2d.translate(p.x, p.y)
        this.ctx2d.rotate(p.spin)
        this.ctx2d.fillRect(-p.size, -p.size * 0.55, p.size * 2, p.size * 1.1)
        this.ctx2d.restore()
      } else {
        this.ctx2d.beginPath()
        this.ctx2d.arc(p.x, p.y, p.size * 0.55, 0, Math.PI * 2)
        this.ctx2d.fill()
      }
    }
    this.ctx2d.globalAlpha = 1
    if (this.particles.length > 0 || this.waves.length > 0) {
      this.raf = requestAnimationFrame(this.loop)
    } else {
      this.raf = 0
    }
  }

  private pointFor(origin?: HTMLElement | null): { x: number; y: number } {
    if (!this.host) return { x: 0, y: 0 }
    const hostBox = this.host.getBoundingClientRect()
    if (!origin) return { x: hostBox.width / 2, y: hostBox.height / 2 }
    const box = origin.getBoundingClientRect()
    return {
      x: box.left - hostBox.left + box.width / 2,
      y: box.top - hostBox.top + box.height / 2,
    }
  }

  private resize(): void {
    if (!this.host || !this.canvas) return
    const box = this.host.getBoundingClientRect()
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    this.canvas.width = Math.max(1, Math.floor(box.width * dpr))
    this.canvas.height = Math.max(1, Math.floor(box.height * dpr))
    this.canvas.style.width = `${box.width}px`
    this.canvas.style.height = `${box.height}px`
    this.ctx2d?.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  private clearCanvas(): void {
    if (!this.ctx2d || !this.canvas || !this.host) return
    const box = this.host.getBoundingClientRect()
    this.ctx2d.clearRect(0, 0, box.width, box.height)
  }
}
