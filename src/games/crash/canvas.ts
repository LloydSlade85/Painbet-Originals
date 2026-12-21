import { publicUrl } from '../../shell/publicUrl.ts'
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
  smoke?: boolean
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
    fillTop: 'rgba(0, 229, 255, 0.22)',
    flame: '#7af6ff',
  },
  mid: {
    stroke: '#22f59b',
    glow: 'rgba(34, 245, 155, 0.6)',
    fillTop: 'rgba(34, 245, 155, 0.24)',
    flame: '#9affd1',
  },
  high: {
    stroke: '#ff9a1f',
    glow: 'rgba(255, 154, 31, 0.65)',
    fillTop: 'rgba(255, 154, 31, 0.26)',
    flame: '#ffe184',
  },
  moon: {
    stroke: '#ff2d46',
    glow: 'rgba(255, 45, 70, 0.78)',
    fillTop: 'rgba(255, 45, 70, 0.30)',
    flame: '#ff8a9a',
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
  private accent = '#ff2d46'
  private lastTipX = 0
  private lastTipY = 0
  private crashStartMs = 0
  private resizeObserver: ResizeObserver | null = null

  private flySprite: HTMLImageElement
  private wreckSprite: HTMLImageElement
  private flyReady = false
  private wreckReady = false

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('2D canvas unavailable')
    this.ctx = ctx

    this.flySprite = new Image()
    this.flySprite.onload = () => {
      this.flyReady = true
    }
    this.flySprite.src = publicUrl('assets/crash/ambulance-fly.png')

    this.wreckSprite = new Image()
    this.wreckSprite.onload = () => {
      this.wreckReady = true
    }
    this.wreckSprite.src = publicUrl('assets/crash/ambulance-wreck.png')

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
      radius: 10,
      maxRadius: Math.min(this.width, this.height) * 0.34,
      alpha: 0.85,
      color: '#22f59b',
    })
    for (let i = 0; i < 28; i += 1) {
      const ang = (Math.PI * 2 * i) / 28 + (Math.random() - 0.5) * 0.25
      const spd = 75 + Math.random() * 195
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 2.2 + Math.random() * 3.5,
        alpha: 1,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.35,
        color: i % 3 === 0 ? '#ffffff' : '#22f59b',
      })
    }
  }

  triggerCrashExplosion(x: number, y: number, nowMs: number): void {
    this.crashStartMs = nowMs
    this.shakeIntensity = 15
    this.flashColor = '#ff2d46'
    this.flashAlpha = 0.46
    this.shockwaves.push(
      {
        x,
        y,
        radius: 12,
        maxRadius: Math.min(this.width, this.height) * 0.56,
        alpha: 0.95,
        color: '#ff2d46',
      },
      {
        x,
        y,
        radius: 6,
        maxRadius: Math.min(this.width, this.height) * 0.38,
        alpha: 0.88,
        color: '#ff9a1f',
      },
    )
    // Fire & debris shards
    for (let i = 0; i < 54; i += 1) {
      const ang = Math.random() * Math.PI * 2
      const spd = 65 + Math.random() * 310
      const isShard = i % 3 === 0
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: isShard ? 4.5 + Math.random() * 6.5 : 2.5 + Math.random() * 4.5,
        alpha: 1,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.65,
        color: i % 4 === 0 ? '#fff2b2' : i % 2 === 0 ? '#ff2d46' : '#ff9a1f',
        shard: isShard,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 14,
      })
    }
    // Cartoon smoke puffs
    for (let i = 0; i < 16; i += 1) {
      const ang = Math.random() * Math.PI * 2
      const spd = 25 + Math.random() * 90
      this.particles.push({
        x: x + (Math.random() - 0.5) * 24,
        y: y + (Math.random() - 0.5) * 18,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 28,
        size: 14 + Math.random() * 20,
        alpha: 0.65,
        life: 0,
        maxLife: 0.85 + Math.random() * 0.65,
        color: i % 3 === 0 ? '#3a424d' : '#1b212a',
        smoke: true,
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

    // Subtle dark stage vignette so neon curve, ambulance & multiplier always pop
    const vig = ctx.createRadialGradient(
      W * 0.5,
      H * 0.42,
      Math.min(W, H) * 0.16,
      W * 0.5,
      H * 0.5,
      Math.max(W, H) * 0.74,
    )
    vig.addColorStop(0, 'rgba(6, 10, 16, 0.18)')
    vig.addColorStop(1, 'rgba(5, 8, 13, 0.66)')
    ctx.fillStyle = vig
    ctx.fillRect(0, 0, W, H)

    // Screen shake on crash
    if (this.shakeIntensity > 0.2 && !state.reducedMotion) {
      const sx = (Math.random() - 0.5) * this.shakeIntensity
      const sy = (Math.random() - 0.5) * this.shakeIntensity
      ctx.translate(sx, sy)
      this.shakeIntensity *= Math.pow(0.035, dt)
    } else {
      this.shakeIntensity = 0
    }

    // Dynamic chart bounds
    const padL = Math.max(44, Math.round(W * 0.075))
    const padR = Math.max(36, Math.round(W * 0.085))
    const padT = Math.max(40, Math.round(H * 0.14))
    const padB = Math.max(30, Math.round(H * 0.12))
    const plotW = Math.max(100, W - padL - padR)
    const plotH = Math.max(80, H - padT - padB)

    const elapsedSec = Math.max(0, state.elapsedMs) / 1000
    const liveMult = state.phase === 'waiting' ? 1 : Math.max(1, state.multiplier)
    const maxSec = Math.max(8, elapsedSec * 1.18)
    const maxMult = Math.max(2.2, liveMult * 1.24)

    const xOf = (sec: number): number => padL + Math.min(1, sec / maxSec) * plotW
    const yOf = (mult: number): number => {
      const norm = Math.log(Math.max(1, mult)) / Math.log(Math.max(1.2, maxMult))
      return padT + plotH * (1 - Math.min(1, Math.max(0, norm)))
    }

    // Adaptive grid
    this.drawGrid(ctx, padL, padT, plotW, plotH, maxSec, maxMult, xOf, yOf)

    const tier = crashTier(liveMult)
    const palette =
      state.phase === 'crashed'
        ? { stroke: '#ff2d46', glow: 'rgba(255, 45, 70, 0.78)', fillTop: 'rgba(255, 45, 70, 0.24)', flame: '#ff7a8a' }
        : TIER_COLORS[tier]

    // Sprite scale responsive to stage dimensions (crisp on both 360px mobile & 1280px desktop)
    const spriteW = Math.min(185, Math.max(96, Math.round(Math.min(W * 0.22, H * 0.44))))

    if (state.phase === 'running' && this.lastPhase !== 'running') {
      this.crossedMilestones.clear()
    }

    if (state.phase === 'waiting') {
      const launchX = xOf(0) + spriteW * 0.34
      const launchY = yOf(1) - spriteW * 0.14
      const idleBob = state.reducedMotion ? 0 : Math.sin(nowMs / 160) * 2.2
      this.lastTipX = launchX
      this.lastTipY = launchY

      this.drawLaunchPad(ctx, launchX - spriteW * 0.3, yOf(1), nowMs, state.countdownMs)
      this.drawAmbulance(ctx, launchX, launchY + idleBob, -0.22, spriteW, palette, true, nowMs)

      if (!state.reducedMotion && Math.random() < 0.55) {
        this.particles.push({
          x: launchX - spriteW * 0.42,
          y: launchY + spriteW * 0.1 + (Math.random() - 0.5) * 8,
          vx: -35 - Math.random() * 55,
          vy: 10 + Math.random() * 28,
          size: 2 + Math.random() * 2.6,
          alpha: 0.9,
          life: 0,
          maxLife: 0.32 + Math.random() * 0.22,
          color: Math.random() < 0.5 ? '#ff9a1f' : '#ff2d46',
        })
      }
    } else {
      const samples = 64
      const points: { x: number; y: number }[] = []
      const safeElapsed = Math.max(0.02, elapsedSec)
      for (let i = 0; i <= samples; i += 1) {
        const s = (safeElapsed * i) / samples
        const m = Math.min(liveMult, rawMultiplierAt(s * 1000))
        points.push({ x: xOf(s), y: yOf(m) })
      }
      const tip = points[points.length - 1]
      const prev = points[Math.max(0, points.length - 4)]
      const rawAngle = Math.atan2(tip.y - prev.y, tip.x - prev.x)
      // Keep ambulance pitched dramatically upward while keeping PAIN.BET super legible
      const craftAngle = Math.max(-0.52, Math.min(0.15, rawAngle * 0.65 - 0.08))
      this.lastTipX = tip.x
      this.lastTipY = tip.y

      if (state.phase === 'crashed' && this.lastPhase === 'running') {
        this.triggerCrashExplosion(tip.x, tip.y, nowMs)
      }

      if (state.phase === 'running') {
        for (const ms of MILESTONES) {
          if (liveMult >= ms && !this.crossedMilestones.has(ms)) {
            this.crossedMilestones.add(ms)
            this.shockwaves.push({
              x: tip.x,
              y: tip.y,
              radius: 10,
              maxRadius: Math.min(W, H) * 0.28,
              alpha: 0.8,
              color: palette.stroke,
            })
          }
        }
      }

      // Gradient fill under trajectory curve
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

      ctx.shadowBlur = 8
      ctx.strokeStyle = palette.stroke
      ctx.lineWidth = 4
      ctx.stroke()

      ctx.shadowBlur = 0
      ctx.strokeStyle = state.phase === 'crashed' ? '#ffd0d8' : '#ffffff'
      ctx.lineWidth = 1.6
      ctx.stroke()
      ctx.restore()

      // Cash-out markers
      for (const marker of state.markers) {
        const mx = xOf(marker.elapsedMs / 1000)
        const my = yOf(marker.multiplier)
        this.drawCashOutMarker(ctx, mx, my, marker.label)
      }

      if (state.phase === 'running') {
        this.drawAmbulance(ctx, tip.x, tip.y, craftAngle, spriteW, palette, false, nowMs)

        // Blazing rocket booster exhaust particles from rear bumper
        if (!state.reducedMotion) {
          const rearX = tip.x - Math.cos(craftAngle) * (spriteW * 0.44)
          const rearY = tip.y - Math.sin(craftAngle) * (spriteW * 0.44) + spriteW * 0.05
          const emitCount = liveMult >= 10 ? 4 : liveMult >= 5 ? 3 : 2
          for (let i = 0; i < emitCount; i += 1) {
            const spread = (Math.random() - 0.5) * 0.52
            const backAng = craftAngle + Math.PI + spread
            const spd = 70 + Math.random() * 145
            this.particles.push({
              x: rearX + (Math.random() - 0.5) * 6,
              y: rearY + (Math.random() - 0.5) * 6,
              vx: Math.cos(backAng) * spd,
              vy: Math.sin(backAng) * spd,
              size: 2.2 + Math.random() * 3.8,
              alpha: 0.95,
              life: 0,
              maxLife: 0.24 + Math.random() * 0.28,
              color: i === 0 ? '#fff2b2' : i === 1 ? '#ff9a1f' : palette.stroke,
            })
          }
        }
      } else {
        // Smashed PAIN.BET Ambulance wreck recoiling/tumbling at crash point!
        const crashAge = Math.max(0, (nowMs - this.crashStartMs) / 1000)
        const dropY = Math.min(34, crashAge * 24 + 0.5 * 45 * Math.min(0.6, crashAge) ** 2)
        const tumble = state.reducedMotion ? 0.18 : Math.min(0.32, 0.14 + crashAge * 0.22)
        this.drawWreck(ctx, tip.x, tip.y + dropY, tumble, spriteW, nowMs)

        // Continuous rising engine smoke from wrecked hood
        if (!state.reducedMotion && Math.random() < 0.42) {
          this.particles.push({
            x: tip.x + spriteW * 0.22 + (Math.random() - 0.5) * 14,
            y: tip.y + dropY - spriteW * 0.08,
            vx: (Math.random() - 0.5) * 24,
            vy: -35 - Math.random() * 35,
            size: 8 + Math.random() * 12,
            alpha: 0.5,
            life: 0,
            maxLife: 0.75 + Math.random() * 0.45,
            color: Math.random() < 0.28 ? '#ff5c38' : '#2a313b',
            smoke: true,
          })
        }
      }
    }

    this.lastPhase = state.phase

    this.updateShockwaves(ctx, dt)
    this.updateParticles(ctx, dt)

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

  private drawAmbulance(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    angle: number,
    spriteW: number,
    palette: { stroke: string; glow: string; flame: string },
    idle: boolean,
    nowMs: number,
  ): void {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)

    // Twin rear rocket thruster flames behind the ambulance rear nozzles
    const flicker = 0.8 + 0.35 * Math.sin(nowMs / 32)
    const flameLen = (idle ? spriteW * 0.22 : spriteW * 0.48) * flicker
    const rearX = -spriteW * 0.42
    for (const fy of [-spriteW * 0.02, spriteW * 0.06]) {
      const fGrad = ctx.createLinearGradient(rearX, fy, rearX - flameLen, fy)
      fGrad.addColorStop(0, '#ffffff')
      fGrad.addColorStop(0.28, '#ffe066')
      fGrad.addColorStop(0.65, '#ff5722')
      fGrad.addColorStop(1, 'rgba(255, 45, 70, 0)')
      ctx.fillStyle = fGrad
      ctx.beginPath()
      ctx.moveTo(rearX + 4, fy - spriteW * 0.055)
      ctx.lineTo(rearX - flameLen, fy)
      ctx.lineTo(rearX + 4, fy + spriteW * 0.055)
      ctx.closePath()
      ctx.fill()
    }

    if (this.flyReady && this.flySprite.naturalWidth > 0) {
      const aspect = this.flySprite.naturalHeight / this.flySprite.naturalWidth
      const w = spriteW
      const h = w * aspect

      // Subtle arena/tier backlight halo
      ctx.save()
      ctx.shadowColor = palette.stroke
      ctx.shadowBlur = 16
      ctx.drawImage(this.flySprite, -w * 0.5, -h * 0.56, w, h)
      ctx.restore()

      // Flashing alternating red & cyan roof siren glow!
      const sirenPhase = Math.sin(nowMs / 90)
      const redAlpha = Math.max(0.15, 0.5 + 0.5 * sirenPhase)
      const cyanAlpha = Math.max(0.15, 0.5 - 0.5 * sirenPhase)

      const redX = -w * 0.02
      const cyanX = w * 0.06
      const roofY = -h * 0.42

      const rGlow = ctx.createRadialGradient(redX, roofY, 2, redX, roofY, w * 0.28)
      rGlow.addColorStop(0, `rgba(255, 45, 70, ${(0.75 * redAlpha).toFixed(2)})`)
      rGlow.addColorStop(1, 'rgba(255, 45, 70, 0)')
      ctx.fillStyle = rGlow
      ctx.beginPath()
      ctx.arc(redX, roofY, w * 0.28, 0, Math.PI * 2)
      ctx.fill()

      const cGlow = ctx.createRadialGradient(cyanX, roofY, 2, cyanX, roofY, w * 0.28)
      cGlow.addColorStop(0, `rgba(0, 229, 255, ${(0.75 * cyanAlpha).toFixed(2)})`)
      cGlow.addColorStop(1, 'rgba(0, 229, 255, 0)')
      ctx.fillStyle = cGlow
      ctx.beginPath()
      ctx.arc(cyanX, roofY, w * 0.28, 0, Math.PI * 2)
      ctx.fill()
    } else {
      // Crisp vector fallback while PNG loads
      ctx.fillStyle = '#f3f7fb'
      ctx.strokeStyle = '#0c1219'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.roundRect(-24, -12, 48, 22, 5)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = '#ff2d46'
      ctx.fillRect(-22, -4, 44, 6)
    }

    ctx.restore()
  }

  private drawWreck(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    angle: number,
    spriteW: number,
    nowMs: number,
  ): void {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)

    // Fiery crimson glow behind the smashed ambulance
    const pulse = 0.65 + 0.35 * Math.sin(nowMs / 85)
    const fireGlow = ctx.createRadialGradient(0, 0, 8, 0, 0, spriteW * 0.62)
    fireGlow.addColorStop(0, `rgba(255, 90, 30, ${(0.55 * pulse).toFixed(2)})`)
    fireGlow.addColorStop(0.5, `rgba(255, 45, 70, ${(0.28 * pulse).toFixed(2)})`)
    fireGlow.addColorStop(1, 'rgba(255, 45, 70, 0)')
    ctx.fillStyle = fireGlow
    ctx.beginPath()
    ctx.arc(0, 0, spriteW * 0.62, 0, Math.PI * 2)
    ctx.fill()

    if (this.wreckReady && this.wreckSprite.naturalWidth > 0) {
      const aspect = this.wreckSprite.naturalHeight / this.wreckSprite.naturalWidth
      const w = spriteW * 1.04
      const h = w * aspect
      ctx.shadowColor = '#ff2d46'
      ctx.shadowBlur = 14
      ctx.drawImage(this.wreckSprite, -w * 0.5, -h * 0.52, w, h)
    } else {
      ctx.strokeStyle = '#ff2d46'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(0, 0, 14, 0, Math.PI * 2)
      ctx.stroke()
    }

    ctx.restore()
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

    const candidates = [1, 1.5, 2, 3, 5, 10, 20, 50, 100, 250, 500, 1000, 5000]
    const visible = candidates.filter((m) => m <= maxMult * 0.98)
    const step = Math.max(1, Math.ceil(visible.length / 5))
    const ticks = visible.filter((_, i) => i % step === 0 || i === visible.length - 1)

    for (const m of ticks) {
      const y = yOf(m)
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)'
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

    const timeStep = maxSec <= 10 ? 2 : maxSec <= 25 ? 5 : maxSec <= 60 ? 10 : 20
    ctx.textAlign = 'center'
    for (let s = 0; s <= maxSec; s += timeStep) {
      const x = xOf(s)
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(x, padT)
      ctx.lineTo(x, padT + plotH)
      ctx.stroke()

      ctx.fillStyle = 'rgba(180, 202, 224, 0.62)'
      ctx.fillText(`${s}s`, x, padT + plotH + 14)
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)'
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
    const pulse = 0.5 + 0.5 * Math.sin(nowMs / 170)
    const urgency = countdownMs < 1500 ? 1.35 : 1
    ctx.save()
    const glow = ctx.createRadialGradient(x, y, 2, x, y, 42 * urgency)
    glow.addColorStop(0, this.accent)
    glow.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.globalAlpha = 0.25 + pulse * 0.2
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(x, y, 42 * urgency, 0, Math.PI * 2)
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
      p.vx *= Math.pow(p.smoke ? 0.45 : 0.25, dt)
      p.vy *= Math.pow(p.smoke ? 0.55 : 0.25, dt)
      if (p.shard && p.rot !== undefined && p.vrot !== undefined) {
        p.rot += p.vrot * dt
      }
      const progress = p.life / p.maxLife
      const alpha = p.alpha * (1 - progress)
      ctx.save()
      ctx.globalAlpha = Math.max(0, alpha)
      ctx.fillStyle = p.color
      if (p.shard && p.rot !== undefined) {
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        ctx.fillRect(-p.size / 2, -p.size * 0.35, p.size, p.size * 0.7)
      } else if (p.smoke) {
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size * (0.7 + progress * 0.9), 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size * (1 - progress * 0.5), 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()
    }
  }
}
