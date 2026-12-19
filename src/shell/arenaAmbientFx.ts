export type AmbientProfileId =
  | 'shock-bay'
  | 'launch-silo'
  | 'reactor-core'
  | 'high-voltage-vault'
  | 'obsidian-pit'
  | 'pain-ward'
  | 'high-roller-vault'
  | 'biohazard-lab'
  | 'trauma-drop'
  | 'hazard-shaft'
  | 'obsidian-vault'
  | 'neon-alley'

export interface AmbientProfile {
  id: AmbientProfileId
  accent: string
  accent2: string
}

const PROFILES: Record<AmbientProfileId, AmbientProfile> = {
  'shock-bay': { id: 'shock-bay', accent: '#00e5ff', accent2: '#ff2d46' },
  'launch-silo': { id: 'launch-silo', accent: '#ff9a1f', accent2: '#ff2d46' },
  'reactor-core': { id: 'reactor-core', accent: '#00e5ff', accent2: '#22f59b' },
  'high-voltage-vault': { id: 'high-voltage-vault', accent: '#d4af37', accent2: '#ff2d46' },
  'obsidian-pit': { id: 'obsidian-pit', accent: '#ff2d46', accent2: '#ff7a88' },
  'pain-ward': { id: 'pain-ward', accent: '#00e5ff', accent2: '#ff2d46' },
  'high-roller-vault': { id: 'high-roller-vault', accent: '#d4af37', accent2: '#f0d78c' },
  'biohazard-lab': { id: 'biohazard-lab', accent: '#22f59b', accent2: '#7dffc4' },
  'trauma-drop': { id: 'trauma-drop', accent: '#7dffc4', accent2: '#ff2d46' },
  'hazard-shaft': { id: 'hazard-shaft', accent: '#22f59b', accent2: '#ff9a1f' },
  'obsidian-vault': { id: 'obsidian-vault', accent: '#d4af37', accent2: '#f0d78c' },
  'neon-alley': { id: 'neon-alley', accent: '#00e5ff', accent2: '#ff4fd8' },
}

export function ambientProfileFor(arenaId: string): AmbientProfile {
  return PROFILES[arenaId as AmbientProfileId] ?? PROFILES['shock-bay']
}

export function clampAmbientIntensity(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(1.4, Math.max(0, value))
}

interface Mote {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  life: number
  hue: string
}

export class ArenaAmbientFx {
  private host: HTMLElement | null = null
  private canvas: HTMLCanvasElement | null = null
  private ctx: CanvasRenderingContext2D | null = null
  private video: HTMLVideoElement | null = null
  private raf = 0
  private running = false
  private reduced = false
  private profile: AmbientProfile = PROFILES['shock-bay']
  private intensity = 0
  private motes: Mote[] = []
  private lastTs = 0
  private resizeObs: ResizeObserver | null = null

  attach(host: HTMLElement): void {
    this.destroy()
    this.host = host
    this.reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    host.querySelector('.arena-ambient')?.remove()
    host.querySelector('.arena-video')?.remove()

    const video = document.createElement('video')
    video.className = 'arena-video hidden'
    video.autoplay = true
    video.muted = true
    video.loop = true
    video.playsInline = true
    video.preload = 'auto'
    video.setAttribute('playsinline', '')
    video.setAttribute('muted', '')
    video.setAttribute('autoplay', '')
    video.setAttribute('loop', '')
    video.setAttribute('preload', 'auto')
    video.setAttribute('aria-hidden', 'true')
    host.prepend(video)
    this.video = video

    const canvas = document.createElement('canvas')
    canvas.className = 'arena-ambient'
    canvas.setAttribute('aria-hidden', 'true')
    host.appendChild(canvas)
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    this.resize()
    this.resizeObs = new ResizeObserver(() => this.resize())
    this.resizeObs.observe(host)
    this.start()
  }

  setArena(arenaId: string): void {
    this.profile = ambientProfileFor(arenaId)
    this.seedMotes()
    if (this.reduced) this.draw(performance.now())
  }

  setIntensity(value: number): void {
    this.intensity = clampAmbientIntensity(value)
  }

  setVideoSrc(src?: string, poster?: string): void {
    if (!this.video) return
    this.video.oncanplay = null
    this.video.onerror = null
    this.video.classList.remove('is-ready')
    this.host?.classList.remove('has-video')
    if (!src || this.reduced) {
      this.video.pause()
      this.video.removeAttribute('src')
      this.video.removeAttribute('poster')
      this.video.classList.add('hidden')
      return
    }
    if (poster) this.video.poster = poster
    else this.video.removeAttribute('poster')
    const video = this.video
    const fail = () => {
      video.pause()
      video.classList.add('hidden')
      video.classList.remove('is-ready')
      this.host?.classList.remove('has-video')
    }
    video.onerror = fail
    video.oncanplay = () => {
      video.classList.remove('hidden')
      video.classList.add('is-ready')
      this.host?.classList.add('has-video')
    }
    video.src = src
    video.classList.remove('hidden')
    void video.play().catch(fail)
  }

  destroy(): void {
    this.stop()
    this.resizeObs?.disconnect()
    this.resizeObs = null
    this.video?.pause()
    this.canvas?.remove()
    this.video?.remove()
    this.host?.classList.remove('has-video')
    this.host = null
    this.canvas = null
    this.ctx = null
    this.video = null
    this.motes = []
  }

  private start(): void {
    if (this.running) return
    this.running = true
    this.lastTs = performance.now()
    if (this.reduced) {
      this.draw(this.lastTs)
      return
    }
    const tick = (now: number) => {
      if (!this.running) return
      this.draw(now)
      this.raf = requestAnimationFrame(tick)
    }
    this.raf = requestAnimationFrame(tick)
  }

  private stop(): void {
    this.running = false
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 0
  }

  private resize(): void {
    if (!this.host || !this.canvas) return
    const box = this.host.getBoundingClientRect()
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
    this.canvas.width = Math.max(1, Math.floor(box.width * dpr))
    this.canvas.height = Math.max(1, Math.floor(box.height * dpr))
    this.canvas.style.width = `${box.width}px`
    this.canvas.style.height = `${box.height}px`
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
    this.seedMotes()
    if (this.reduced) this.draw(performance.now())
  }

  private seedMotes(): void {
    if (!this.host) return
    const box = this.host.getBoundingClientRect()
    const count = this.profile.id === 'launch-silo' ? 18 : 14
    this.motes = Array.from({ length: count }, (_, i) => this.makeMote(box.width, box.height, i))
  }

  private makeMote(width: number, height: number, i: number): Mote {
    const vault = this.profile.id === 'high-voltage-vault' || this.profile.id === 'high-roller-vault'
    return {
      x: vault ? width * (0.38 + Math.random() * 0.24) : Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.18,
      vy: this.profile.id === 'launch-silo' ? -0.25 - Math.random() * 0.35 : -0.08 - Math.random() * 0.16,
      size: 1.1 + Math.random() * 2.2,
      life: 0.4 + Math.random() * 0.6,
      hue: i % 2 === 0 ? this.profile.accent : this.profile.accent2,
    }
  }

  private draw(now: number): void {
    if (!this.ctx || !this.host) return
    const box = this.host.getBoundingClientRect()
    const w = box.width
    const h = box.height
    const dt = Math.min(0.05, (now - this.lastTs) / 1000 || 0.016)
    this.lastTs = now
    this.ctx.clearRect(0, 0, w, h)
    const surge = 0.35 + this.intensity * 0.9
    const t = now / 1000

    switch (this.profile.id) {
      case 'shock-bay':
        this.drawShockBay(w, h, t, surge)
        break
      case 'launch-silo':
        this.drawSilo(w, h, t, surge, dt)
        break
      case 'reactor-core':
        this.drawReactor(w, h, t, surge, dt)
        break
      case 'high-voltage-vault':
        this.drawVault(w, h, t, surge, dt)
        break
      default:
        this.drawDiceArena(w, h, t, surge, dt)
        break
    }
  }

  private drawShockBay(w: number, h: number, t: number, surge: number): void {
    if (!this.ctx) return
    this.drawArc(w * 0.13, h * 0.34, w * 0.13, h * 0.62, '#00e5ff', 0.35 + surge * 0.4, t)
    this.drawArc(w * 0.87, h * 0.34, w * 0.87, h * 0.62, '#ff2d46', 0.32 + surge * 0.4, t + 1.7)
    this.drawEcg(w * 0.045, h * 0.47, w * 0.09, t, '#22f59b', 0.55 + surge * 0.25)
    this.drawEcg(w * 0.865, h * 0.47, w * 0.09, t + 0.4, '#00e5ff', 0.5 + surge * 0.25)
    const breath = 0.5 + Math.sin(t * (1.4 + this.intensity * 2.2)) * 0.5
    this.ctx.beginPath()
    this.ctx.strokeStyle = `rgba(0, 229, 255, ${0.12 + breath * 0.18 + this.intensity * 0.2})`
    this.ctx.lineWidth = 2
    this.ctx.ellipse(w * 0.5, h * 0.42, w * (0.2 + breath * 0.02), h * (0.22 + breath * 0.02), 0, 0, Math.PI * 2)
    this.ctx.stroke()
  }

  private drawSilo(w: number, h: number, t: number, surge: number, dt: number): void {
    if (!this.ctx) return
    this.stepMotes(w, h, dt, true)
    this.drawMotes(0.22 + surge * 0.2)
    const blink = Math.sin(t * 6) > 0.15 ? 0.85 : 0.18
    this.glowDot(w * 0.18, h * 0.28, 4, `rgba(255,45,70,${blink})`)
    this.glowDot(w * 0.82, h * 0.28, 4, `rgba(255,45,70,${blink})`)
    this.glowDot(w * 0.22, h * 0.52, 3.5, `rgba(255,45,70,${0.35 + blink * 0.5})`)
    this.glowDot(w * 0.78, h * 0.52, 3.5, `rgba(255,45,70,${0.35 + blink * 0.5})`)
    const shimmer = 0.08 + surge * 0.16
    const grad = this.ctx.createLinearGradient(w * 0.5, 0, w * 0.5, h)
    grad.addColorStop(0, `rgba(255, 244, 220, ${shimmer})`)
    grad.addColorStop(0.45, 'rgba(255, 154, 31, 0)')
    this.ctx.fillStyle = grad
    this.ctx.fillRect(w * 0.38, 0, w * 0.24, h * 0.55)
  }

  private drawReactor(w: number, h: number, t: number, surge: number, dt: number): void {
    if (!this.ctx) return
    this.stepMotes(w, h, dt, false)
    this.drawMotes(0.28 + surge * 0.25)
    const cx = w * 0.5
    const cy = h * 0.42
    const radius = Math.min(w, h) * 0.23
    this.ctx.save()
    this.ctx.translate(cx, cy)
    this.ctx.rotate(t * (0.25 + this.intensity * 0.8))
    this.ctx.strokeStyle = `rgba(0, 229, 255, ${0.22 + surge * 0.25})`
    this.ctx.lineWidth = 3
    this.ctx.setLineDash([10, 14])
    this.ctx.beginPath()
    this.ctx.arc(0, 0, radius, 0, Math.PI * 2)
    this.ctx.stroke()
    this.ctx.restore()
    this.ctx.setLineDash([])
    const pulse = 0.5 + Math.sin(t * (2 + this.intensity * 4)) * 0.5
    const glow = this.ctx.createRadialGradient(cx, cy, 8, cx, cy, radius * 0.9)
    glow.addColorStop(0, `rgba(34, 245, 155, ${0.08 + pulse * 0.12 + this.intensity * 0.12})`)
    glow.addColorStop(1, 'rgba(34, 245, 155, 0)')
    this.ctx.fillStyle = glow
    this.ctx.beginPath()
    this.ctx.arc(cx, cy, radius * 0.9, 0, Math.PI * 2)
    this.ctx.fill()
  }

  private drawVault(w: number, h: number, t: number, surge: number, dt: number): void {
    if (!this.ctx) return
    this.drawArc(w * 0.18, h * 0.32, w * 0.18, h * 0.62, '#ff2d46', 0.3 + surge * 0.35, t)
    this.drawArc(w * 0.82, h * 0.32, w * 0.82, h * 0.62, '#ff2d46', 0.3 + surge * 0.35, t + 2.1)
    this.stepMotes(w, h, dt, false)
    this.drawMotes(0.34)
    const beam = this.ctx.createLinearGradient(w * 0.5, 0, w * 0.5, h * 0.7)
    beam.addColorStop(0, `rgba(255, 224, 150, ${0.1 + Math.sin(t * 1.3) * 0.03})`)
    beam.addColorStop(1, 'rgba(212, 175, 55, 0)')
    this.ctx.fillStyle = beam
    this.ctx.beginPath()
    this.ctx.moveTo(w * 0.46, 0)
    this.ctx.lineTo(w * 0.54, 0)
    this.ctx.lineTo(w * 0.66, h * 0.72)
    this.ctx.lineTo(w * 0.34, h * 0.72)
    this.ctx.closePath()
    this.ctx.fill()
  }

  private drawDiceArena(w: number, h: number, t: number, surge: number, dt: number): void {
    if (!this.ctx) return
    this.stepMotes(w, h, dt, false)
    this.drawMotes(0.2 + surge * 0.15)
    const pulse = 0.5 + Math.sin(t * 1.6) * 0.5
    this.ctx.fillStyle = this.hexAlpha(this.profile.accent, 0.04 + pulse * 0.05)
    this.ctx.fillRect(0, 0, w, h)
    if (this.profile.id === 'pain-ward' || this.profile.id === 'biohazard-lab') {
      this.drawEcg(w * 0.08, h * 0.18, w * 0.16, t, this.profile.accent, 0.35)
    }
    if (this.profile.id === 'obsidian-pit' || this.profile.id === 'high-roller-vault') {
      this.drawArc(w * 0.12, h * 0.3, w * 0.18, h * 0.55, this.profile.accent, 0.18 + surge * 0.15, t)
      this.drawArc(w * 0.88, h * 0.3, w * 0.82, h * 0.55, this.profile.accent2, 0.16 + surge * 0.15, t + 1.2)
    }
  }

  private drawArc(x1: number, y1: number, x2: number, y2: number, color: string, alpha: number, t: number): void {
    if (!this.ctx) return
    this.ctx.beginPath()
    this.ctx.strokeStyle = this.hexAlpha(color, alpha)
    this.ctx.lineWidth = 1.6
    this.ctx.moveTo(x1, y1)
    const steps = 7
    for (let i = 1; i <= steps; i += 1) {
      const p = i / steps
      const jitter = Math.sin(t * 18 + i * 2.1) * (6 + this.intensity * 8)
      this.ctx.lineTo(x1 + (x2 - x1) * p + jitter, y1 + (y2 - y1) * p)
    }
    this.ctx.stroke()
  }

  private drawEcg(x: number, y: number, width: number, t: number, color: string, alpha: number): void {
    if (!this.ctx) return
    this.ctx.beginPath()
    this.ctx.strokeStyle = this.hexAlpha(color, alpha)
    this.ctx.lineWidth = 1.4
    for (let i = 0; i <= 24; i += 1) {
      const p = i / 24
      const phase = (p * 8 + t * 2.4) % 1
      const spike = phase > 0.46 && phase < 0.54 ? -10 : phase > 0.54 && phase < 0.6 ? 6 : Math.sin(phase * Math.PI * 2) * 1.5
      const px = x + width * p
      const py = y + spike
      if (i === 0) this.ctx.moveTo(px, py)
      else this.ctx.lineTo(px, py)
    }
    this.ctx.stroke()
  }

  private stepMotes(w: number, h: number, dt: number, steam: boolean): void {
    for (const mote of this.motes) {
      mote.x += mote.vx * (steam ? 18 : 12) * dt * 8
      mote.y += mote.vy * (steam ? 28 : 16) * dt * 8
      mote.life -= dt * 0.15
      if (mote.y < -8 || mote.life <= 0 || mote.x < -8 || mote.x > w + 8) {
        Object.assign(mote, this.makeMote(w, h, Math.floor(Math.random() * 10)))
        mote.y = steam ? h + 4 : h * (0.55 + Math.random() * 0.4)
      }
    }
  }

  private drawMotes(alpha: number): void {
    if (!this.ctx) return
    for (const mote of this.motes) {
      this.ctx.beginPath()
      this.ctx.fillStyle = this.hexAlpha(mote.hue, alpha * mote.life)
      this.ctx.arc(mote.x, mote.y, mote.size, 0, Math.PI * 2)
      this.ctx.fill()
    }
  }

  private glowDot(x: number, y: number, r: number, color: string): void {
    if (!this.ctx) return
    this.ctx.beginPath()
    this.ctx.fillStyle = color
    this.ctx.arc(x, y, r, 0, Math.PI * 2)
    this.ctx.fill()
  }

  private hexAlpha(hex: string, alpha: number): string {
    const raw = hex.replace('#', '')
    const n = Number.parseInt(raw, 16)
    const r = (n >> 16) & 255
    const g = (n >> 8) & 255
    const b = n & 255
    return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`
  }
}
