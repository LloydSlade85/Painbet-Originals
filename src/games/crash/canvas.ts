import { CRASH_COUNTDOWN_MS, crashTier, rawMultiplierAt, type CrashTier } from './math.ts'
import type { CrashPhase } from './state.ts'

export interface CashOutMarker {
  elapsedMs: number
  multiplier: number
  label: string
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  alpha: number
  life: number
  maxLife: number
  color: string
  shard?: boolean
  rot?: number
  vrot?: number
}

interface Shockwave {
  x: number
  y: number
  radius: number
  maxRadius: number
  alpha: number
  color: string
}

export interface CrashRenderState {
  phase: CrashPhase
  elapsedMs: number
  multiplier: number
  countdownMs: number
  markers: CashOutMarker[]
  reducedMotion: boolean
}

const TIER_COLORS: Record<CrashTier, { stroke: string; glow: string; fillTop: string; flame: string }> = {
  low: {
    stroke: '#00e5ff',
    glow: 'rgba(0, 229, 255, 0.55)',
    fillTop: 'rgba(0, 229, 255, 0.24)',
    flame: '#7af6ff',
  },
  mid: {
    stroke: '#22f59b',
    glow: 'rgba(34, 245, 155, 0.6)',
    fillTop: 'rgba(34, 245, 155, 0.26)',
    flame: '#9affd1',
  },
  high: {
    stroke: '#ff9a1f',
    glow: 'rgba(255, 154, 31, 0.65)',
    fillTop: 'rgba(255, 154, 31, 0.28)',
    flame: '#ffe184',
  },
  moon: {
    stroke: '#ff3b5c',
    glow: 'rgba(255, 59, 92, 0.72)',
    fillTop: 'rgba(255, 59, 92, 0.30)',
    flame: '#ff8fe0',
  },
}

const MILESTONES = [2, 5, 10, 25, 50, 100]

export class CrashStageCanvas {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private width = 640
  private height = 360
  private dpr = 1
  private particles: Particle[] = []
  private shockwaves: Shockwave[] = []
  private lastFrameMs = 0
  private shakeIntensity = 0
  private flashAlpha = 0
  private flashColor = '#ff2d46'
  private crossedMilestones = new Set<number>()
  private lastPhase: CrashPhase = 'waiting'
  private accent = '#ff9a1f'
  private lastTipX = 0
  private lastTipY = 0
  private resizeObserver: ResizeObserver | null = null

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('2D canvas unavailable')
    this.ctx = ctx
    this.resize()
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize())
      this.resizeObserver.observe(canvas)
    }
  }

  setArenaAccent(accent: string): void {
    this.accent = accent
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect()
    const w = Math.max(240, Math.round(rect.width))
    const h = Math.max(160, Math.round(rect.height))
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    if (w === this.width && h === this.height && dpr === this.dpr) return
    this.width = w
    this.height = h
    this.dpr = dpr
    this.canvas.width = Math.round(w * dpr)
    this.canvas.height = Math.round(h * dpr)
  }

  triggerCashOutBurst(): void {
    const x = this.lastTipX > 0 ? this.lastTipX : this.width * 0.5
    const y = this.lastTipY > 0 ? this.lastTipY : this.height * 0.5
    this.flashColor = '#22f59b'
    this.flashAlpha = 0.24
    this.shockwaves.push({
      x,
      y,
      radius: 8,
      maxRadius: Math.min(this.width, this.height) * 0.32,
      alpha: 0.85,
      color: '#22f59b',
    })
    for (let i = 0; i < 26; i += 1) {
      const ang = (Math.PI * 2 * i) / 26 + (Math.random() - 0.5) * 0.25
      const spd = 70 + Math.random() * 190
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 2 + Math.random() * 3.5,
        alpha: 1,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.35,
        color: i % 3 === 0 ? '#ffffff' : '#22f59b',
      })
    }
  }

  triggerCrashExplosion(x: number, y: number): void {
    this.shakeIntensity = 12
    this.flashColor = '#ff2d46'
    this.flashAlpha = 0.42
    this.shockwaves.push(
      {
        x,
        y,
        radius: 10,
        maxRadius: Math.min(this.width, this.height) * 0.52,
        alpha: 0.95,
        color: '#ff3b5c',
      },
      {
        x,
        y,
        radius: 4,
        maxRadius: Math.min(this.width, this.height) * 0.34,
        alpha: 0.85,
        color: '#ff9a1f',
      },
    )
    for (let i = 0; i < 48; i += 1) {
      const ang = Math.random() * Math.PI * 2
      const spd = 60 + Math.random() * 290
      const isShard = i % 3 === 0
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: isShard ? 4 + Math.random() * 6 : 2 + Math.random() * 4,
        alpha: 1,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.6,
        color: i % 4 === 0 ? '#fff2b2' : i % 2 === 0 ? '#ff3b5c' : '#ff9a1f',
        shard: isShard,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 12,
      })
    }
  }

  resetRound(): void {
    this.crossedMilestones.clear()
  }

  render(nowMs: number, state: CrashRenderState): void {
    this.resize()
    const dt = this.lastFrameMs ? Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000)) : 0.016
    this.lastFrameMs = nowMs

    const { width: W, height: H, ctx } = this
    ctx.save()
    ctx.scale(this.dpr, this.dpr)
    ctx.clearRect(0, 0, W, H)

    // Subtle dark stage vignette so neon curve & multiplier always pop against any arena art
    const vig = ctx.createRadialGradient(W * 0.5, H * 0.45, Math.min(W, H) * 0.14, W * 0.5, H * 0.5, Math.max(W, H) * 0.72)
    vig.addColorStop(0, 'rgba(6, 10, 16, 0.28)')
    vig.addColorStop(1, 'rgba(5, 8, 13, 0.74)')
    ctx.fillStyle = vig
    ctx.fillRect(0, 0, W, H)

    // Screen shake on crash
    if (this.shakeIntensity > 0.2 && !state.reducedMotion) {
      const sx = (Math.random() - 0.5) * this.shakeIntensity
      const sy = (Math.random() - 0.5) * this.shakeIntensity
      ctx.translate(sx, sy)
      this.shakeIntensity *= Math.pow(0.04, dt)
    } else {
      this.shakeIntensity = 0
    }

    // Dynamic chart bounds
    const padL = Math.max(44, Math.round(W * 0.075))
    const padR = Math.max(24, Math.round(W * 0.06))
    const padT = Math.max(36, Math.round(H * 0.12))
    const padB = Math.max(30, Math.round(H * 0.12))
    const plotW = Math.max(100, W - padL - padR)
    const plotH = Math.max(80, H - padT - padB)

    const elapsedSec = Math.max(0, state.elapsedMs) / 1000
    const liveMult = state.phase === 'waiting' ? 1 : Math.max(1, state.multiplier)
    const maxSec = Math.max(8, elapsedSec * 1.18)
    const maxMult = Math.max(2.2, liveMult * 1.22)

    const xOf = (sec: number): number => padL + Math.min(1, sec / maxSec) * plotW
    const yOf = (mult: number): number => {
      // Smoothly blend linear (for 1x-2.2x readability) and log scaling for moonshots
      const norm = Math.log(Math.max(1, mult)) / Math.log(Math.max(1.2, maxMult))
      return padT + plotH * (1 - Math.min(1, Math.max(0, norm)))
    }

    // Draw adaptive grid
    this.drawGrid(ctx, padL, padT, plotW, plotH, maxSec, maxMult, xOf, yOf)

    const tier = crashTier(liveMult)
    const palette = state.phase === 'crashed'
      ? { stroke: '#ff2d46', glow: 'rgba(255, 45, 70, 0.72)', fillTop: 'rgba(255, 45, 70, 0.24)', flame: '#ff7a8a' }
      : TIER_COLORS[tier]

    // Detect transitions for FX
    if (state.phase === 'running' && this.lastPhase !== 'running') {
      this.crossedMilestones.clear()
    }

    if (state.phase === 'waiting') {
      const launchX = xOf(0)
      const launchY = yOf(1)
      this.drawLaunchPad(ctx, launchX, launchY, nowMs, state.countdownMs)
      this.drawCraft(ctx, launchX, launchY, -Math.PI / 4, palette, true, nowMs)
      // Pre-ignition ember sparks
      if (!state.reducedMotion && Math.random() < 0.45) {
        this.particles.push({
          x: launchX - 6 + (Math.random() - 0.5) * 10,
          y: launchY + 4,
          vx: -20 + (Math.random() - 0.5) * 40,
          vy: 12 + Math.random() * 28,
          size: 1.8 + Math.random() * 2.2,
          alpha: 0.85,
          life: 0,
          maxLife: 0.35 + Math.random() * 0.25,
          color: this.accent,
        })
      }
    } else {
      // Sample smooth exponential curve
      const samples = 64
      const points: { x: number; y: number }[] = []
      const safeElapsed = Math.max(0.02, elapsedSec)
      for (let i = 0; i <= samples; i += 1) {
        const s = (safeElapsed * i) / samples
        const m = Math.min(liveMult, rawMultiplierAt(s * 1000))
        points.push({ x: xOf(s), y: yOf(m) })
      }
      const tip = points[points.length - 1]
      this.lastTipX = tip.x
      this.lastTipY = tip.y
      const prev = points[Math.max(0, points.length - 3)]
      const angle = Math.atan2(tip.y - prev.y, tip.x - prev.x)

      // Trigger crash explosion once on transition
      if (state.phase === 'crashed' && this.lastPhase === 'running') {
        this.triggerCrashExplosion(tip.x, tip.y)
      }

      // Trigger milestone shockwaves during climb
      if (state.phase === 'running') {
        for (const ms of MILESTONES) {
          if (liveMult >= ms && !this.crossedMilestones.has(ms)) {
            this.crossedMilestones.add(ms)
            this.shockwaves.push({
              x: tip.x,
              y: tip.y,
              radius: 6,
              maxRadius: Math.min(W, H) * 0.26,
              alpha: 0.78,
              color: palette.stroke,
            })
          }
        }
      }

      // Draw gradient area under curve
      ctx.save()
      ctx.beginPath()
      ctx.moveTo(points[0].x, padT + plotH)
      for (const p of points) ctx.lineTo(p.x, p.y)
      ctx.lineTo(tip.x, padT + plotH)
      ctx.closePath()
      const areaGrad = ctx.createLinearGradient(0, tip.y, 0, padT + plotH)
      areaGrad.addColorStop(0, palette.fillTop)
      areaGrad.addColorStop(1, 'rgba(6, 10, 16, 0)')
      ctx.fillStyle = areaGrad
      ctx.fill()
      ctx.restore()

      // Multi-layer neon curve stroke
      ctx.save()
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'

      // Outer bloom
      ctx.beginPath()
      for (let i = 0; i < points.length; i += 1) {
        if (i === 0) ctx.moveTo(points[i].x, points[i].y)
        else ctx.lineTo(points[i].x, points[i].y)
      }
      ctx.strokeStyle = palette.glow
      ctx.lineWidth = 10
      ctx.shadowColor = palette.stroke
      ctx.shadowBlur = 18
      ctx.stroke()

      // Main neon stroke
      ctx.shadowBlur = 8
      ctx.strokeStyle = palette.stroke
      ctx.lineWidth = 4
      ctx.stroke()

      // White-hot core
      ctx.shadowBlur = 0
      ctx.strokeStyle = state.phase === 'crashed' ? '#ffd0d8' : '#ffffff'
      ctx.lineWidth = 1.6
      ctx.stroke()
      ctx.restore()

      // Draw cash-out markers on the curve
      for (const marker of state.markers) {
        const mx = xOf(marker.elapsedMs / 1000)
        const my = yOf(marker.multiplier)
        this.drawCashOutMarker(ctx, mx, my, marker.label)
      }

      // Draw hero rocket craft while running
      if (state.phase === 'running') {
        this.drawCraft(ctx, tip.x, tip.y, angle, palette, false, nowMs)
        if (!state.reducedMotion) {
          const emitCount = liveMult >= 10 ? 3 : liveMult >= 5 ? 2 : 1
          for (let i = 0; i < emitCount; i += 1) {
            const spread = (Math.random() - 0.5) * 0.55
            const backAng = angle + Math.PI + spread
            const spd = 55 + Math.random() * 115
            this.particles.push({
              x: tip.x - Math.cos(angle) * 14,
              y: tip.y - Math.sin(angle) * 14,
              vx: Math.cos(backAng) * spd,
              vy: Math.sin(backAng) * spd,
              size: 2 + Math.random() * 3.2,
              alpha: 0.92,
              life: 0,
              maxLife: 0.25 + Math.random() * 0.28,
              color: i === 0 ? palette.flame : palette.stroke,
            })
          }
        }
      } else {
        // Crashed X-impact ring at tip
        ctx.save()
        ctx.strokeStyle = '#ff3b5c'
        ctx.lineWidth = 3
        ctx.shadowColor = '#ff2d46'
        ctx.shadowBlur = 14
        ctx.beginPath()
        ctx.arc(tip.x, tip.y, 11, 0, Math.PI * 2)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(tip.x - 6, tip.y - 6)
        ctx.lineTo(tip.x + 6, tip.y + 6)
        ctx.moveTo(tip.x + 6, tip.y - 6)
        ctx.lineTo(tip.x - 6, tip.y + 6)
        ctx.stroke()
        ctx.restore()
      }
    }

    this.lastPhase = state.phase

    // Update & render shockwaves
    this.updateShockwaves(ctx, dt)

    // Update & render particles
    this.updateParticles(ctx, dt)

    // Screen flash
    if (this.flashAlpha > 0.01) {
      ctx.save()
      ctx.fillStyle = this.flashColor
      ctx.globalAlpha = this.flashAlpha
      ctx.fillRect(0, 0, W, H)
      ctx.restore()
      this.flashAlpha *= Math.pow(0.02, dt)
    }

    // Countdown progress bar at bottom during waiting
    if (state.phase === 'waiting') {
      const pct = Math.max(0, Math.min(1, state.countdownMs / CRASH_COUNTDOWN_MS))
      ctx.save()
      ctx.fillStyle = 'rgba(255, 255, 255, 0.10)'
      ctx.fillRect(0, H - 4, W, 4)
      const grad = ctx.createLinearGradient(0, 0, W, 0)
      grad.addColorStop(0, '#00e5ff')
      grad.addColorStop(1, this.accent)
      ctx.fillStyle = grad
      ctx.fillRect(0, H - 4, W * pct, 4)
      ctx.restore()
    }

    ctx.restore()
  }

  destroy(): void {
    this.resizeObserver?.disconnect()
    this.resizeObserver = null
    this.particles = []
    this.shockwaves = []
  }

  private drawGrid(
    ctx: CanvasRenderingContext2D,
    padL: number,
    padT: number,
    plotW: number,
    plotH: number,
    maxSec: number,
    maxMult: number,
    xOf: (sec: number) => number,
    yOf: (mult: number) => number,
  ): void {
    ctx.save()
    ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.textBaseline = 'middle'

    // Pick nice multiplier ticks
    const candidates = [1, 1.5, 2, 3, 5, 10, 20, 50, 100, 250, 500, 1000, 5000]
    const visible = candidates.filter((m) => m <= maxMult * 0.98)
    const step = Math.max(1, Math.ceil(visible.length / 5))
    const ticks = visible.filter((_, i) => i % step === 0 || i === visible.length - 1)

    for (const m of ticks) {
      const y = yOf(m)
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)'
      ctx.lineWidth = 1
      ctx.setLineDash([3, 5])
      ctx.beginPath()
      ctx.moveTo(padL, y)
      ctx.lineTo(padL + plotW, y)
      ctx.stroke()

      ctx.setLineDash([])
      ctx.fillStyle = 'rgba(205, 224, 242, 0.72)'
      ctx.textAlign = 'right'
      ctx.fillText(`${m >= 10 ? m.toFixed(0) : m.toFixed(1)}x`, padL - 8, y)
    }

    // Time ticks along bottom
    const timeStep = maxSec <= 10 ? 2 : maxSec <= 25 ? 5 : maxSec <= 60 ? 10 : 20
    ctx.textAlign = 'center'
    for (let s = 0; s <= maxSec; s += timeStep) {
      const x = xOf(s)
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(x, padT)
      ctx.lineTo(x, padT + plotH)
      ctx.stroke()

      ctx.fillStyle = 'rgba(180, 202, 224, 0.6)'
      ctx.fillText(`${s}s`, x, padT + plotH + 14)
    }

    // Axis baseline
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.moveTo(padL, padT)
    ctx.lineTo(padL, padT + plotH)
    ctx.lineTo(padL + plotW, padT + plotH)
    ctx.stroke()
    ctx.restore()
  }

  private drawLaunchPad(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    nowMs: number,
    countdownMs: number,
  ): void {
    const pulse = 0.5 + 0.5 * Math.sin(nowMs / 180)
    const urgency = countdownMs < 1500 ? 1.35 : 1
    ctx.save()
    const glow = ctx.createRadialGradient(x, y, 2, x, y, 36 * urgency)
    glow.addColorStop(0, this.accent)
    glow.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.globalAlpha = 0.28 + pulse * 0.22
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(x, y, 36 * urgency, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  private drawCraft(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    angle: number,
    palette: { stroke: string; glow: string; flame: string },
    idle: boolean,
    nowMs: number,
  ): void {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)

    const flicker = 0.8 + 0.4 * Math.sin(nowMs / 35)
    const flameLen = (idle ? 14 : 26) * flicker

    // Thruster flame cone
    const fGrad = ctx.createLinearGradient(-10, 0, -10 - flameLen, 0)
    fGrad.addColorStop(0, '#ffffff')
    fGrad.addColorStop(0.35, palette.flame)
    fGrad.addColorStop(1, 'rgba(255, 60, 0, 0)')
    ctx.fillStyle = fGrad
    ctx.beginPath()
    ctx.moveTo(-10, -5)
    ctx.lineTo(-10 - flameLen, 0)
    ctx.lineTo(-10, 5)
    ctx.closePath()
    ctx.fill()

    // Rocket fins
    ctx.fillStyle = palette.stroke
    ctx.beginPath()
    ctx.moveTo(-10, -6)
    ctx.lineTo(-16, -12)
    ctx.lineTo(-4, -6)
    ctx.closePath()
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(-10, 6)
    ctx.lineTo(-16, 12)
    ctx.lineTo(-4, 6)
    ctx.closePath()
    ctx.fill()

    // Sleek interceptor fuselage
    ctx.shadowColor = palette.stroke
    ctx.shadowBlur = 14
    ctx.fillStyle = '#f3f7fb'
    ctx.strokeStyle = '#0c1219'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(18, 0)
    ctx.quadraticCurveTo(8, -8, -11, -6)
    ctx.lineTo(-13, 0)
    ctx.lineTo(-11, 6)
    ctx.quadraticCurveTo(8, 8, 18, 0)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()

    // Neon cockpit canopy
    ctx.shadowBlur = 6
    ctx.fillStyle = palette.stroke
    ctx.beginPath()
    ctx.ellipse(4, 0, 5.2, 2.8, 0, 0, Math.PI * 2)
    ctx.fill()

    ctx.restore()
  }

  private drawCashOutMarker(ctx: CanvasRenderingContext2D, x: number, y: number, label: string): void {
    ctx.save()
    ctx.fillStyle = '#22f59b'
    ctx.shadowColor = '#22f59b'
    ctx.shadowBlur = 10
    ctx.beginPath()
    ctx.arc(x, y, 5, 0, Math.PI * 2)
    ctx.fill()

    ctx.shadowBlur = 0
    ctx.font = '800 10px ui-monospace, SFMono-Regular, Menlo, monospace'
    const textW = ctx.measureText(label).width
    const boxW = textW + 12
    const boxH = 18
    const bx = Math.min(this.width - boxW - 6, Math.max(6, x - boxW / 2))
    const by = Math.max(6, y - 28)

    ctx.fillStyle = 'rgba(10, 26, 20, 0.92)'
    ctx.strokeStyle = '#22f59b'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.roundRect(bx, by, boxW, boxH, 6)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = '#7dffc4'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, bx + boxW / 2, by + boxH / 2 + 0.5)
    ctx.restore()
  }

  private updateShockwaves(ctx: CanvasRenderingContext2D, dt: number): void {
    for (let i = this.shockwaves.length - 1; i >= 0; i -= 1) {
      const sw = this.shockwaves[i]
      sw.radius += (sw.maxRadius - sw.radius) * Math.min(1, dt * 6.5) + dt * 45
      sw.alpha -= dt * 1.45
      if (sw.alpha <= 0.02 || sw.radius >= sw.maxRadius) {
        this.shockwaves.splice(i, 1)
        continue
      }
      ctx.save()
      ctx.strokeStyle = sw.color
      ctx.globalAlpha = Math.max(0, sw.alpha)
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }
  }

  private updateParticles(ctx: CanvasRenderingContext2D, dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i]
      p.life += dt
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1)
        continue
      }
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vx *= Math.pow(0.25, dt)
      p.vy *= Math.pow(0.25, dt)
      if (p.shard && p.rot !== undefined && p.vrot !== undefined) {
        p.rot += p.vrot * dt
      }
      const alpha = p.alpha * (1 - p.life / p.maxLife)
      ctx.save()
      ctx.globalAlpha = Math.max(0, alpha)
      ctx.fillStyle = p.color
      if (p.shard && p.rot !== undefined) {
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        ctx.fillRect(-p.size / 2, -p.size * 0.35, p.size, p.size * 0.7)
      } else {
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size * (1 - (p.life / p.maxLife) * 0.5), 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()
    }
  }
}
