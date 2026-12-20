import { bucketTone, formatPlinkoMult } from './math.ts'

export interface PlinkoDropRequest {
  id: string
  steps: Array<0 | 1>
  bucket: number
  multiplier: number
  payout: number
  profit: number
  bet: number
  instant: boolean
}

export interface PlinkoCanvasHooks {
  onPeg?: (row: number, rows: number) => void
  onLand?: (drop: PlinkoDropRequest) => void
}

interface PegPulse {
  row: number
  col: number
  life: number
}

interface TrailPoint {
  x: number
  y: number
}

interface LiveBall {
  drop: PlinkoDropRequest
  x: number
  y: number
  vx: number
  vy: number
  row: number
  rights: number
  phase: 'fall' | 'bounce' | 'bucket' | 'done'
  bounceT: number
  bounceFromX: number
  bounceFromY: number
  bounceToX: number
  bounceToY: number
  trail: TrailPoint[]
  landedAt: number
  flash: number
}

interface PayoutPop {
  x: number
  y: number
  text: string
  life: number
  win: boolean
}

interface Layout {
  width: number
  height: number
  rows: number
  pegGapX: number
  pegGapY: number
  originX: number
  originY: number
  bucketY: number
  bucketH: number
  ballR: number
  pegR: number
}

const TONE_FILL: Record<ReturnType<typeof bucketTone>, [string, string]> = {
  low: ['#1b3a32', '#22f59b'],
  mid: ['#3a2a12', '#ffb020'],
  high: ['#3a1a10', '#ff7a1f'],
  jackpot: ['#3a1018', '#ff2d46'],
}

export class PlinkoCanvas {
  private host: HTMLElement | null = null
  private canvas: HTMLCanvasElement | null = null
  private ctx: CanvasRenderingContext2D | null = null
  private raf = 0
  private running = false
  private reduced = false
  private rows = 16
  private multipliers: number[] = []
  private probabilities: number[] = []
  private bet = 10
  private maxWin = 100000
  private hoverBucket = -1
  private balls: LiveBall[] = []
  private pulses: PegPulse[] = []
  private pops: PayoutPop[] = []
  private bucketFlash: number[] = []
  private lastTs = 0
  private resizeObs: ResizeObserver | null = null
  private hooks: PlinkoCanvasHooks = {}
  private width = 0
  private height = 0

  attach(host: HTMLElement, hooks: PlinkoCanvasHooks = {}): void {
    this.destroy()
    this.host = host
    this.hooks = hooks
    this.reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const canvas = document.createElement('canvas')
    canvas.className = 'plinko-stage-canvas'
    canvas.setAttribute('aria-hidden', 'true')
    host.appendChild(canvas)
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    this.resize()
    this.resizeObs = new ResizeObserver(() => this.resize())
    this.resizeObs.observe(host)
    canvas.addEventListener('pointermove', this.onPointer)
    canvas.addEventListener('pointerleave', this.onLeave)
    canvas.addEventListener('pointerdown', this.onPointer)
    this.start()
  }

  setBoard(rows: number, multipliers: number[], probabilities: number[], bet: number, maxWin = 100000): void {
    this.rows = rows
    this.multipliers = multipliers
    this.probabilities = probabilities
    this.bet = bet
    this.maxWin = maxWin
    this.bucketFlash = Array.from({ length: rows + 1 }, () => 0)
  }

  drop(request: PlinkoDropRequest): Promise<void> {
    const layout = this.layout()
    const instant = request.instant || this.reduced
    const ball: LiveBall = {
      drop: request,
      x: layout.originX,
      y: layout.originY - layout.pegGapY * 0.7,
      vx: 0,
      vy: 0,
      row: -1,
      rights: 0,
      phase: instant ? 'done' : 'fall',
      bounceT: 0,
      bounceFromX: layout.originX,
      bounceFromY: layout.originY,
      bounceToX: layout.originX,
      bounceToY: layout.originY,
      trail: [],
      landedAt: 0,
      flash: 0,
    }
    if (instant) {
      const pos = this.bucketCenter(layout, request.bucket)
      ball.x = pos.x
      ball.y = pos.y
      ball.phase = 'bucket'
      ball.landedAt = performance.now()
      this.landBall(ball, layout)
    }
    this.balls.push(ball)
    if (instant) return Promise.resolve()
    return new Promise((resolve) => {
      const wait = () => {
        if (ball.phase === 'done' || !this.balls.includes(ball)) resolve()
        else requestAnimationFrame(wait)
      }
      wait()
    })
  }

  destroy(): void {
    this.running = false
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 0
    this.resizeObs?.disconnect()
    this.resizeObs = null
    this.canvas?.removeEventListener('pointermove', this.onPointer)
    this.canvas?.removeEventListener('pointerleave', this.onLeave)
    this.canvas?.removeEventListener('pointerdown', this.onPointer)
    this.canvas?.remove()
    this.canvas = null
    this.ctx = null
    this.host = null
    this.balls = []
    this.pulses = []
    this.pops = []
  }

  private onLeave = () => {
    this.hoverBucket = -1
  }

  private onPointer = (event: PointerEvent) => {
    const layout = this.layout()
    const rect = this.canvas?.getBoundingClientRect()
    if (!rect) return
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    if (y < layout.bucketY || y > layout.bucketY + layout.bucketH + 8) {
      this.hoverBucket = -1
      return
    }
    const buckets = this.rows + 1
    const span = layout.pegGapX * buckets
    const left = layout.originX - span / 2
    const index = Math.floor((x - left) / layout.pegGapX)
    this.hoverBucket = index >= 0 && index < buckets ? index : -1
  }

  private start(): void {
    if (this.running) return
    this.running = true
    this.lastTs = performance.now()
    const tick = (now: number) => {
      if (!this.running) return
      const dt = Math.min(0.033, (now - this.lastTs) / 1000)
      this.lastTs = now
      this.step(dt, now)
      this.draw()
      this.raf = requestAnimationFrame(tick)
    }
    this.raf = requestAnimationFrame(tick)
  }

  private resize(): void {
    if (!this.host || !this.canvas) return
    const rect = this.host.getBoundingClientRect()
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    this.width = Math.max(1, rect.width)
    this.height = Math.max(1, rect.height)
    this.canvas.width = Math.floor(this.width * dpr)
    this.canvas.height = Math.floor(this.height * dpr)
    this.canvas.style.width = `${this.width}px`
    this.canvas.style.height = `${this.height}px`
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  private layout(): Layout {
    const width = this.width || 640
    const height = this.height || 520
    const rows = this.rows
    // Use nearly the full canvas width on narrow boards so every bucket label fits horizontally.
    const boardW = width < 520 ? Math.max(40, width - 6) : Math.min(width * 0.62, 560)
    const boardH = Math.min(height * 0.78, 520)
    const pegGapX = boardW / (rows + 2)
    const pegGapY = boardH / (rows + 1.6)
    const originX = width * 0.5
    const originY = height * 0.12
    const bucketH = Math.max(22, Math.min(34, pegGapY * 0.85))
    const bucketY = originY + rows * pegGapY + 8
    return {
      width,
      height,
      rows,
      pegGapX,
      pegGapY,
      originX,
      originY,
      bucketY,
      bucketH,
      ballR: Math.max(4.5, Math.min(8, pegGapX * 0.22)),
      pegR: Math.max(2.4, Math.min(4.2, pegGapX * 0.12)),
    }
  }

  private pegPos(layout: Layout, row: number, col: number): { x: number; y: number } {
    const count = row + 3
    const x = layout.originX + (col - (count - 1) / 2) * layout.pegGapX
    const y = layout.originY + row * layout.pegGapY
    return { x, y }
  }

  private ballRest(layout: Layout, row: number, rights: number): { x: number; y: number } {
    if (row < 0) return { x: layout.originX, y: layout.originY - layout.pegGapY * 0.55 }
    const x = layout.originX + (rights - (row + 1) / 2) * layout.pegGapX
    const y = layout.originY + row * layout.pegGapY + layout.pegGapY * 0.42
    return { x, y }
  }

  private bucketCenter(layout: Layout, bucket: number): { x: number; y: number } {
    const buckets = layout.rows + 1
    const span = layout.pegGapX * buckets
    const left = layout.originX - span / 2
    return {
      x: left + (bucket + 0.5) * layout.pegGapX,
      y: layout.bucketY + layout.bucketH * 0.45,
    }
  }

  private step(dt: number, now: number): void {
    const layout = this.layout()
    for (const pulse of this.pulses) pulse.life -= dt * 2.4
    this.pulses = this.pulses.filter((pulse) => pulse.life > 0)
    for (const pop of this.pops) {
      pop.life -= dt * 0.9
      pop.y -= 28 * dt
    }
    this.pops = this.pops.filter((pop) => pop.life > 0)
    this.bucketFlash = this.bucketFlash.map((value) => Math.max(0, value - dt * 2.2))

    for (const ball of this.balls) {
      if (ball.phase === 'done') continue
      if (ball.phase === 'fall') {
        ball.vy += 980 * dt
        ball.y += ball.vy * dt
        const target = this.ballRest(layout, 0, 0)
        if (ball.y >= layout.originY - layout.pegR) {
          this.beginBounce(ball, layout, 0)
        } else {
          ball.x += (target.x - ball.x) * Math.min(1, dt * 8)
        }
      } else if (ball.phase === 'bounce') {
        ball.bounceT += dt / 0.16
        const t = Math.min(1, ball.bounceT)
        const ease = t * t * (3 - 2 * t)
        const arc = Math.sin(t * Math.PI) * layout.pegGapY * 0.28
        ball.x = ball.bounceFromX + (ball.bounceToX - ball.bounceFromX) * ease
        ball.y = ball.bounceFromY + (ball.bounceToY - ball.bounceFromY) * ease - arc
        if (t >= 1) {
          if (ball.row >= layout.rows - 1) {
            ball.phase = 'bucket'
            ball.landedAt = now
            this.landBall(ball, layout)
          } else {
            this.beginBounce(ball, layout, ball.row + 1)
          }
        }
      } else if (ball.phase === 'bucket') {
        ball.flash = Math.max(0, 1 - (now - ball.landedAt) / 280)
        const dest = this.bucketCenter(layout, ball.drop.bucket)
        const bounce = Math.sin(Math.min(1, (now - ball.landedAt) / 220) * Math.PI) * 10
        ball.x += (dest.x - ball.x) * Math.min(1, dt * 14)
        ball.y = dest.y - bounce
        if (now - ball.landedAt > 420) ball.phase = 'done'
      }
      ball.trail.push({ x: ball.x, y: ball.y })
      if (ball.trail.length > 10) ball.trail.shift()
    }
    this.balls = this.balls.filter((ball) => ball.phase !== 'done' || now - ball.landedAt < 520)
  }

  private beginBounce(ball: LiveBall, layout: Layout, row: number): void {
    const step = ball.drop.steps[row] ?? 0
    const pegCol = ball.rights + 1
    this.pulses.push({ row, col: pegCol, life: 1 })
    this.hooks.onPeg?.(row, layout.rows)
    ball.row = row
    if (step === 1) ball.rights += 1
    const dest = row >= layout.rows - 1
      ? this.bucketCenter(layout, ball.drop.bucket)
      : this.ballRest(layout, row, ball.rights)
    ball.phase = 'bounce'
    ball.bounceT = 0
    ball.bounceFromX = ball.x
    ball.bounceFromY = ball.y
    ball.bounceToX = dest.x
    ball.bounceToY = dest.y
  }

  private landBall(ball: LiveBall, layout: Layout): void {
    this.bucketFlash[ball.drop.bucket] = 1
    const pos = this.bucketCenter(layout, ball.drop.bucket)
    this.pops.push({
      x: pos.x,
      y: pos.y - 18,
      text: `${formatPlinkoMult(ball.drop.multiplier)}  ${ball.drop.profit >= 0 ? '+' : ''}${ball.drop.profit.toFixed(2)}`,
      life: 1,
      win: ball.drop.multiplier >= 1,
    })
    this.hooks.onLand?.(ball.drop)
  }

  private draw(): void {
    const ctx = this.ctx
    if (!ctx) return
    const layout = this.layout()
    ctx.clearRect(0, 0, layout.width, layout.height)

    for (let row = 0; row < layout.rows; row += 1) {
      const count = row + 3
      for (let col = 0; col < count; col += 1) {
        const peg = this.pegPos(layout, row, col)
        const pulse = this.pulses.find((item) => item.row === row && item.col === col)
        const glow = pulse ? pulse.life : 0
        ctx.beginPath()
        ctx.fillStyle = `rgba(180, 230, 255, ${0.55 + glow * 0.4})`
        ctx.arc(peg.x, peg.y, layout.pegR + glow * 1.6, 0, Math.PI * 2)
        ctx.fill()
        if (glow > 0) {
          ctx.beginPath()
          ctx.strokeStyle = `rgba(0, 229, 255, ${glow * 0.7})`
          ctx.lineWidth = 1.4
          ctx.arc(peg.x, peg.y, layout.pegR + 4 + (1 - glow) * 10, 0, Math.PI * 2)
          ctx.stroke()
        }
      }
    }

    const buckets = layout.rows + 1
    const maxMult = Math.max(...this.multipliers, 1)
    for (let i = 0; i < buckets; i += 1) {
      const mult = this.multipliers[i] ?? 0
      const tone = bucketTone(mult, maxMult)
      const [fill, accent] = TONE_FILL[tone]
      const x = layout.originX - (buckets * layout.pegGapX) / 2 + i * layout.pegGapX + 1.5
      const w = layout.pegGapX - 3
      const flash = this.bucketFlash[i] ?? 0
      ctx.fillStyle = fill
      ctx.strokeStyle = accent
      ctx.lineWidth = 1.2 + flash * 1.6
      ctx.globalAlpha = 0.92
      roundRect(ctx, x, layout.bucketY, w, layout.bucketH, 5)
      ctx.fill()
      ctx.stroke()
      if (flash > 0) {
        ctx.fillStyle = accent
        ctx.globalAlpha = flash * 0.35
        roundRect(ctx, x, layout.bucketY, w, layout.bucketH, 5)
        ctx.fill()
      }
      ctx.globalAlpha = 1
      ctx.fillStyle = '#f4fbff'
      const cx = x + w / 2
      const cy = layout.bucketY + layout.bucketH / 2
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      // Always horizontal. Use one shared size for the whole row so labels read evenly,
      // prefer compact text (41 instead of 41.0), and shrink only as far as needed.
      const full = formatCompact(mult)
      const compact = bucketLabel(mult)
      const availW = Math.max(4, w - 1)
      const base = Math.max(8, Math.min(11, w * 0.42))
      const fits = (text: string, size: number) => {
        ctx.font = `800 ${size}px Inter, sans-serif`
        return ctx.measureText(text).width <= availW
      }
      let label = full
      let size = base
      const rowFits = (text: (m: number) => string, sz: number) =>
        this.multipliers.every((m) => fits(text(m), sz))
      outer: for (const text of [formatCompact, bucketLabel]) {
        for (let sz = base; sz >= 6; sz -= 0.5) {
          if (rowFits(text, sz)) {
            label = text(mult)
            size = sz
            break outer
          }
        }
        label = compact
        size = 6
      }
      ctx.font = `800 ${size}px Inter, sans-serif`
      ctx.save()
      roundRect(ctx, x, layout.bucketY, w, layout.bucketH, 5)
      ctx.clip()
      ctx.fillText(label, cx, cy)
      ctx.restore()
    }

    for (const ball of this.balls) {
      for (let i = 0; i < ball.trail.length; i += 1) {
        const point = ball.trail[i]
        if (!point) continue
        ctx.beginPath()
        ctx.fillStyle = `rgba(255, 214, 120, ${(i / ball.trail.length) * 0.28})`
        ctx.arc(point.x, point.y, layout.ballR * 0.7, 0, Math.PI * 2)
        ctx.fill()
      }
      const gradient = ctx.createRadialGradient(ball.x - 2, ball.y - 2, 1, ball.x, ball.y, layout.ballR)
      gradient.addColorStop(0, '#fff6d2')
      gradient.addColorStop(0.45, '#ffcc55')
      gradient.addColorStop(1, '#ff7a1f')
      ctx.beginPath()
      ctx.fillStyle = gradient
      ctx.arc(ball.x, ball.y, layout.ballR, 0, Math.PI * 2)
      ctx.fill()
    }

    for (const pop of this.pops) {
      ctx.globalAlpha = Math.max(0, pop.life)
      ctx.fillStyle = pop.win ? '#22f59b' : '#ff8a9a'
      ctx.font = '800 13px Inter, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(pop.text, pop.x, pop.y)
      ctx.globalAlpha = 1
    }

    if (this.hoverBucket >= 0) {
      const i = this.hoverBucket
      const mult = this.multipliers[i] ?? 0
      const chance = this.probabilities[i] ?? 0
      const payout = Math.min(this.maxWin, Math.floor(this.bet * mult * 100 + 1e-9) / 100)
      const profit = Math.round((payout - this.bet) * 100) / 100
      const label = `${formatPlinkoMult(mult)} · ${profit >= 0 ? '+' : ''}${profit.toFixed(2)} · ${(chance * 100).toFixed(chance < 0.01 ? 4 : 2)}%`
      const pos = this.bucketCenter(layout, i)
      ctx.font = '700 11px Inter, sans-serif'
      const tw = ctx.measureText(label).width + 16
      const tx = Math.min(layout.width - tw - 8, Math.max(8, pos.x - tw / 2))
      const ty = layout.bucketY - 28
      ctx.fillStyle = 'rgba(6, 11, 17, 0.92)'
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.45)'
      roundRect(ctx, tx, ty, tw, 22, 8)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = '#eef6ff'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(label, tx + tw / 2, ty + 11)
    }
  }
}

/** Compact bucket label: whole numbers from 10 up (41.0 -> 41), otherwise as formatCompact. */
function bucketLabel(value: number): string {
  if (value >= 10) return `${Math.round(value)}`
  return formatCompact(value)
}

function formatCompact(value: number): string {
  if (value >= 100) return `${Math.round(value)}`
  if (value >= 10) return value.toFixed(value % 1 === 0 ? 0 : 1)
  return value.toFixed(value < 1 ? 1 : 1).replace(/\.0$/, '')
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}
