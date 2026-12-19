export type LimboPhase = 'idle' | 'climb' | 'win' | 'bust'

export interface LimboPalette {
  primary: string
  secondary: string
  glow: string
  spark: string
}

export interface LimboFrame {
  current: number
  target: number
  progress: number
  phase: LimboPhase
}

const PALETTES: Record<string, LimboPalette> = {
  'shock-bay': {
    primary: '#00e5ff',
    secondary: '#3d8bff',
    glow: 'rgba(0, 229, 255, 0.55)',
    spark: '#d7fbff',
  },
  'launch-silo': {
    primary: '#ff9a1f',
    secondary: '#ffd27a',
    glow: 'rgba(255, 154, 31, 0.55)',
    spark: '#ffe7b8',
  },
  'reactor-core': {
    primary: '#22f59b',
    secondary: '#00e5ff',
    glow: 'rgba(34, 245, 155, 0.5)',
    spark: '#d8ffe9',
  },
  'high-voltage-vault': {
    primary: '#d4af37',
    secondary: '#b56bff',
    glow: 'rgba(181, 107, 255, 0.5)',
    spark: '#ffe9a8',
  },
}

export function limboPaletteFor(arenaId: string): LimboPalette {
  return PALETTES[arenaId] ?? PALETTES['shock-bay']
}

interface Spark {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  size: number
}

interface Shard {
  angle: number
  dist: number
  spin: number
  life: number
}

export class LimboStageCanvas {
  private host: HTMLElement | null = null
  private hero: HTMLElement | null = null
  private canvas: HTMLCanvasElement | null = null
  private ctx: CanvasRenderingContext2D | null = null
  private raf = 0
  private running = false
  private reduced = false
  private arenaId = 'shock-bay'
  private palette = limboPaletteFor('shock-bay')
  private frame: LimboFrame = { current: 1, target: 2, progress: 0, phase: 'idle' }
  private sparks: Spark[] = []
  private shards: Shard[] = []
  private outcomeAt = 0
  private lastTs = 0
  private resizeObs: ResizeObserver | null = null
  private width = 0
  private height = 0

  attach(host: HTMLElement, hero: HTMLElement): void {
    this.destroy()
    this.host = host
    this.hero = hero
    this.reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    host.querySelector('.limbo-stage-canvas')?.remove()
    const canvas = document.createElement('canvas')
    canvas.className = 'limbo-stage-canvas'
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
    this.arenaId = arenaId
    this.palette = limboPaletteFor(arenaId)
  }

  setFrame(frame: LimboFrame): void {
    const prev = this.frame.phase
    this.frame = frame
    if (frame.phase === 'win' && prev !== 'win') this.beginWin()
    if (frame.phase === 'bust' && prev !== 'bust') this.beginBust()
    if (frame.phase === 'idle' || frame.phase === 'climb') {
      this.shards = []
      if (frame.phase === 'idle') this.outcomeAt = 0
    }
  }

  destroy(): void {
    this.stop()
    this.resizeObs?.disconnect()
    this.resizeObs = null
    this.canvas?.remove()
    this.host = null
    this.hero = null
    this.canvas = null
    this.ctx = null
    this.sparks = []
    this.shards = []
  }

  private start(): void {
    if (this.running) return
    this.running = true
    this.lastTs = performance.now()
    const tick = (now: number) => {
      if (!this.running) return
      const dt = Math.min(0.05, (now - this.lastTs) / 1000)
      this.lastTs = now
      this.step(dt, now)
      this.draw(now)
      if (!this.reduced) this.raf = requestAnimationFrame(tick)
    }
    if (this.reduced) this.draw(this.lastTs)
    else this.raf = requestAnimationFrame(tick)
  }

  private stop(): void {
    this.running = false
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 0
  }

  private resize(): void {
    if (!this.host || !this.canvas) return
    const rect = this.host.getBoundingClientRect()
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    this.width = Math.max(1, Math.round(rect.width))
    this.height = Math.max(1, Math.round(rect.height))
    this.canvas.width = Math.round(this.width * dpr)
    this.canvas.height = Math.round(this.height * dpr)
    this.canvas.style.width = `${this.width}px`
    this.canvas.style.height = `${this.height}px`
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
    if (this.reduced) this.draw(performance.now())
  }

  private center(): { x: number; y: number; radius: number } {
    const hostBox = this.host?.getBoundingClientRect()
    const heroBox = this.hero?.getBoundingClientRect()
    const x = hostBox && heroBox ? heroBox.left - hostBox.left + heroBox.width / 2 : this.width / 2
    const y = hostBox && heroBox ? heroBox.top - hostBox.top + heroBox.height / 2 : this.height * 0.42
    const radius = Math.max(54, Math.min(this.width, this.height) * 0.34)
    return { x, y, radius }
  }

  private beginWin(): void {
    this.outcomeAt = performance.now()
    this.shards = Array.from({ length: 14 }, (_, i) => ({
      angle: (Math.PI * 2 * i) / 14,
      dist: 0,
      spin: (i % 2 === 0 ? 1 : -1) * (0.8 + (i % 5) * 0.12),
      life: 1,
    }))
    this.burst(18)
  }

  private beginBust(): void {
    this.outcomeAt = performance.now()
    this.shards = []
    this.burst(10)
  }

  private burst(count: number): void {
    const { x, y, radius } = this.center()
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.3
      const speed = 40 + Math.random() * 90
      this.sparks.push({
        x: x + Math.cos(angle) * radius * 0.4,
        y: y + Math.sin(angle) * radius * 0.4,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.55 + Math.random() * 0.35,
        size: 1.4 + Math.random() * 1.8,
      })
    }
  }

  private step(dt: number, now: number): void {
    const { x, y, radius } = this.center()
    const climb = this.frame.phase === 'climb' ? this.frame.progress : 0
    if (this.frame.phase === 'climb' && Math.random() < 0.35 + climb * 0.5) {
      const angle = Math.random() * Math.PI * 2
      this.sparks.push({
        x: x + Math.cos(angle) * radius * (0.28 + climb * 0.55),
        y: y + Math.sin(angle) * radius * (0.28 + climb * 0.55),
        vx: Math.cos(angle) * (20 + climb * 50),
        vy: Math.sin(angle) * (20 + climb * 50) - 18,
        life: 0.35 + Math.random() * 0.3,
        size: 1.2 + Math.random() * 1.6,
      })
    }
    if (this.arenaId === 'launch-silo' && Math.random() < 0.45) {
      this.sparks.push({
        x: x + (Math.random() - 0.5) * radius * 0.7,
        y: y + radius * 0.72,
        vx: (Math.random() - 0.5) * 12,
        vy: -50 - Math.random() * 70 - climb * 40,
        life: 0.45 + Math.random() * 0.3,
        size: 1.3 + Math.random(),
      })
    }
    this.sparks = this.sparks.filter((spark) => {
      spark.life -= dt
      spark.x += spark.vx * dt
      spark.y += spark.vy * dt
      spark.vy += 18 * dt
      return spark.life > 0
    })
    const age = this.outcomeAt ? (now - this.outcomeAt) / 1000 : 0
    this.shards = this.shards.filter((shard) => {
      shard.life -= dt * 1.15
      shard.dist += (70 + age * 40) * dt
      shard.angle += shard.spin * dt
      return shard.life > 0
    })
  }

  private draw(now: number): void {
    const ctx = this.ctx
    if (!ctx) return
    ctx.clearRect(0, 0, this.width, this.height)
    const { x, y, radius } = this.center()
    const t = now / 1000
    const breath = this.reduced ? 1 : 1 + Math.sin(t * 1.7) * 0.025
    const progress = Math.min(1, Math.max(0, this.frame.progress))
    const climbBoost = this.frame.phase === 'climb' ? progress : this.frame.phase === 'win' ? 1 : 0
    const inner = radius * (0.42 + climbBoost * 0.5) * breath
    const outcomeAge = this.outcomeAt ? (now - this.outcomeAt) / 1000 : 99

    this.drawCore(ctx, x, y, inner, t, climbBoost)
    this.drawArenaFx(ctx, x, y, radius, t, climbBoost, outcomeAge)
    this.drawThreshold(ctx, x, y, radius * breath, t, outcomeAge)
    this.drawInnerRing(ctx, x, y, inner, t, climbBoost)
    this.drawArcs(ctx, x, y, inner, radius, t, climbBoost)
    this.drawSparks(ctx)
    this.drawOutcome(ctx, x, y, radius, outcomeAge)
  }

  private drawCore(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    inner: number,
    t: number,
    climbBoost: number,
  ): void {
    const pulse = this.reduced ? 0.55 : 0.5 + Math.sin(t * 2.4) * 0.12 + climbBoost * 0.25
    const glow = ctx.createRadialGradient(x, y, inner * 0.08, x, y, inner * 1.15)
    glow.addColorStop(0, this.withAlpha(this.palette.primary, 0.22 + pulse * 0.18))
    glow.addColorStop(0.45, this.withAlpha(this.palette.secondary, 0.1 + climbBoost * 0.12))
    glow.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(x, y, inner * 1.15, 0, Math.PI * 2)
    ctx.fill()
  }

  private drawThreshold(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    t: number,
    outcomeAge: number,
  ): void {
    const win = this.frame.phase === 'win'
    const bust = this.frame.phase === 'bust'
    const color = win ? '#22ff88' : bust ? '#ff3b5c' : this.palette.primary
    ctx.save()
    ctx.lineWidth = 3.4
    ctx.strokeStyle = this.withAlpha(color, win && outcomeAge < 0.35 ? 0.98 : 0.92)
    ctx.shadowColor = color
    ctx.shadowBlur = win ? 24 : 16
    if (win && outcomeAge < 0.7) {
      for (const shard of this.shards) {
        ctx.beginPath()
        ctx.arc(x, y, radius + shard.dist, shard.angle, shard.angle + 0.28)
        ctx.globalAlpha = Math.max(0, shard.life)
        ctx.stroke()
      }
      ctx.globalAlpha = 1
    } else {
      ctx.beginPath()
      ctx.arc(x, y, radius, 0, Math.PI * 2)
      ctx.stroke()
      ctx.lineWidth = 1.2
      ctx.strokeStyle = this.withAlpha(this.palette.spark, 0.35)
      ctx.beginPath()
      ctx.arc(x, y, radius + 7, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.shadowBlur = 0
    ctx.lineWidth = 1
    ctx.strokeStyle = this.withAlpha(this.palette.secondary, 0.45)
    const ticks = 36
    for (let i = 0; i < ticks; i += 1) {
      const angle = (Math.PI * 2 * i) / ticks + (this.reduced ? 0 : t * 0.12)
      const innerTick = radius - (i % 3 === 0 ? 9 : 5)
      ctx.beginPath()
      ctx.moveTo(x + Math.cos(angle) * innerTick, y + Math.sin(angle) * innerTick)
      ctx.lineTo(x + Math.cos(angle) * (radius + 3), y + Math.sin(angle) * (radius + 3))
      ctx.stroke()
    }
    ctx.restore()
  }

  private drawInnerRing(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    inner: number,
    t: number,
    climbBoost: number,
  ): void {
    const color =
      this.frame.phase === 'win' ? '#22ff88' : this.frame.phase === 'bust' ? '#ff3b5c' : this.palette.secondary
    ctx.save()
    ctx.lineWidth = 3.2 + climbBoost * 1.6
    ctx.strokeStyle = this.withAlpha(color, 0.9)
    ctx.shadowColor = color
    ctx.shadowBlur = 16 + climbBoost * 10
    ctx.beginPath()
    ctx.arc(x, y, inner, 0, Math.PI * 2)
    ctx.stroke()
    ctx.lineWidth = 1.2
    ctx.strokeStyle = this.withAlpha(this.palette.spark, 0.55)
    ctx.beginPath()
    ctx.arc(x, y, inner - 7, this.reduced ? 0 : t * 1.4, (this.reduced ? 0 : t * 1.4) + Math.PI * 1.35)
    ctx.stroke()
    ctx.restore()
  }

  private drawArcs(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    inner: number,
    radius: number,
    t: number,
    climbBoost: number,
  ): void {
    if (this.reduced) return
    const count = this.arenaId === 'high-voltage-vault' ? 5 : 3
    ctx.save()
    ctx.lineWidth = 1.4
    ctx.shadowBlur = 10
    for (let i = 0; i < count; i += 1) {
      const start = t * (1.1 + i * 0.27) + i
      const sweep = 0.45 + climbBoost * 0.35
      const jag = 3 + climbBoost * 7
      const color = i % 2 === 0 ? this.palette.primary : this.palette.secondary
      ctx.strokeStyle = this.withAlpha(color, 0.55 + climbBoost * 0.3)
      ctx.shadowColor = color
      ctx.beginPath()
      const steps = 16
      const arcR = inner + (radius - inner) * (0.35 + (i % 3) * 0.18)
      for (let s = 0; s <= steps; s += 1) {
        const a = start + sweep * (s / steps)
        const rr = arcR + Math.sin(s * 2.7 + t * 14 + i) * jag
        const px = x + Math.cos(a) * rr
        const py = y + Math.sin(a) * rr
        if (s === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.stroke()
    }
    if (this.arenaId === 'high-voltage-vault') {
      ctx.strokeStyle = this.withAlpha('#f4e2a0', 0.7)
      for (let i = 0; i < 3; i += 1) {
        const a = t * 2.2 + i * 2.1
        ctx.beginPath()
        ctx.moveTo(x + Math.cos(a) * inner, y + Math.sin(a) * inner)
        let px = x + Math.cos(a) * inner
        let py = y + Math.sin(a) * inner
        for (let s = 0; s < 5; s += 1) {
          px += Math.cos(a) * 10 + (Math.random() - 0.5) * 10
          py += Math.sin(a) * 10 + (Math.random() - 0.5) * 10
          ctx.lineTo(px, py)
        }
        ctx.stroke()
      }
    }
    ctx.restore()
  }

  private drawArenaFx(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    t: number,
    climbBoost: number,
    outcomeAge: number,
  ): void {
    if (this.arenaId === 'shock-bay' || this.frame.phase === 'bust') {
      this.drawEcg(ctx, x, y, radius, t, climbBoost, this.frame.phase === 'bust' && outcomeAge < 1.1)
    }
    if (this.arenaId === 'reactor-core') this.drawOrbiters(ctx, x, y, radius, t, climbBoost)
    if (this.arenaId === 'launch-silo') this.drawIgnition(ctx, x, y, radius, t, climbBoost)
  }

  private drawEcg(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    t: number,
    climbBoost: number,
    flat: boolean,
  ): void {
    const color = flat ? '#ff3b5c' : this.palette.primary
    const amp = flat ? 1.2 : 7 + climbBoost * 16
    ctx.save()
    ctx.strokeStyle = this.withAlpha(color, 0.72)
    ctx.lineWidth = 1.6
    ctx.shadowColor = color
    ctx.shadowBlur = 8
    const drawSide = (from: number, to: number) => {
      ctx.beginPath()
      for (let px = from; px <= to; px += 2) {
        const u = (px - from) / Math.max(1, to - from)
        let py = y
        if (!flat) {
          const beat = (u * 2.2 + t * (0.7 + climbBoost * 1.4)) % 1
          if (beat > 0.42 && beat < 0.47) py -= amp * 0.28
          else if (beat >= 0.47 && beat < 0.52) py += amp
          else if (beat >= 0.52 && beat < 0.58) py -= amp * 0.42
        }
        if (px === from) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.stroke()
    }
    drawSide(12, Math.max(16, x - radius - 8))
    drawSide(Math.min(this.width - 16, x + radius + 8), this.width - 12)
    ctx.restore()
  }

  private drawOrbiters(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    t: number,
    climbBoost: number,
  ): void {
    ctx.save()
    for (let i = 0; i < 7; i += 1) {
      const a = t * (0.7 + i * 0.08) + i
      const r = radius * (0.5 + (i % 3) * 0.16) + climbBoost * 8
      ctx.fillStyle = this.withAlpha(i % 2 === 0 ? this.palette.primary : this.palette.secondary, 0.85)
      ctx.beginPath()
      ctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.92, 2.1, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  private drawIgnition(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    t: number,
    climbBoost: number,
  ): void {
    ctx.save()
    ctx.strokeStyle = this.withAlpha(this.palette.secondary, 0.35 + climbBoost * 0.25)
    ctx.lineWidth = 2
    for (let i = 0; i < 3; i += 1) {
      const r = radius * (0.72 + i * 0.1) + Math.sin(t * 3 + i) * 3
      ctx.beginPath()
      ctx.arc(x, y, r, Math.PI * 0.15, Math.PI * 0.85)
      ctx.stroke()
    }
    ctx.restore()
  }

  private drawSparks(ctx: CanvasRenderingContext2D): void {
    ctx.save()
    for (const spark of this.sparks) {
      ctx.globalAlpha = Math.max(0, spark.life * 1.6)
      ctx.fillStyle = this.frame.phase === 'bust' ? '#ff8a9a' : this.palette.spark
      ctx.beginPath()
      ctx.arc(spark.x, spark.y, spark.size, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  private drawOutcome(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    age: number,
  ): void {
    if (this.frame.phase !== 'win' && this.frame.phase !== 'bust') return
    if (age > 0.85) return
    const win = this.frame.phase === 'win'
    const color = win ? '#22ff88' : '#ff3b5c'
    const wave = radius * (0.7 + age * 2.4)
    ctx.save()
    ctx.strokeStyle = this.withAlpha(win ? '#f0d78c' : color, Math.max(0, 0.85 - age))
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(x, y, wave, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = this.withAlpha(color, Math.max(0, 0.16 - age * 0.18))
    ctx.fillRect(0, 0, this.width, this.height)
    ctx.restore()
  }

  private withAlpha(hex: string, alpha: number): string {
    const raw = hex.replace('#', '')
    const n = Number.parseInt(raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw, 16)
    const r = (n >> 16) & 255
    const g = (n >> 8) & 255
    const b = n & 255
    return `rgba(${r}, ${g}, ${b}, ${alpha})`
  }
}
