import { publicUrl } from '../../shell/publicUrl.ts'
import { CRASH_COUNTDOWN_MS, crashTier, type CrashTier } from './math.ts'
import { computeAmbulancePose, RAMP_DURATION_MS } from './ramp.ts'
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
    fillTop: 'rgba(0, 229, 255, 0.20)',
    flame: '#7af6ff',
  },
  mid: {
    stroke: '#22f59b',
    glow: 'rgba(34, 245, 155, 0.6)',
    fillTop: 'rgba(34, 245, 155, 0.22)',
    flame: '#9affd1',
  },
  high: {
    stroke: '#ff9a1f',
    glow: 'rgba(255, 154, 31, 0.65)',
    fillTop: 'rgba(255, 154, 31, 0.24)',
    flame: '#ffe184',
  },
  moon: {
    stroke: '#ff2d46',
    glow: 'rgba(255, 45, 70, 0.78)',
    fillTop: 'rgba(255, 45, 70, 0.28)',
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
  private arenaId = 'stunt-ramp'
  private lastTipX = 0
  private lastTipY = 0
  private crashStartMs = 0
  private lipTriggered = false
  private onLipLiftoff: (() => void) | null = null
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

  setArenaId(id: string): void {
    this.arenaId = id
  }

  setOnLipLiftoff(cb: (() => void) | null): void {
    this.onLipLiftoff = cb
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

  triggerLipLiftoffBurst(x: number, y: number): void {
    this.flashColor = '#00e5ff'
    this.flashAlpha = 0.16
    this.shockwaves.push({
      x,
      y,
      radius: 12,
      maxRadius: Math.min(this.width, this.height) * 0.30,
      alpha: 0.88,
      color: '#ff9a1f',
    })
    for (let i = 0; i < 24; i += 1) {
      const ang = Math.PI * 0.7 + (Math.random() - 0.5) * 0.9
      const spd = 90 + Math.random() * 180
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 2.5 + Math.random() * 3.8,
        alpha: 1,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.3,
        color: i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? '#ff9a1f' : '#00e5ff',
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
    this.lipTriggered = false
  }

  render(nowMs: number, state: CrashRenderState): void {
    this.resize()
    const dt = this.lastFrameMs ? Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000)) : 0.016
    this.lastFrameMs = nowMs

    const { width: W, height: H, ctx } = this
    ctx.save()
    ctx.scale(this.dpr, this.dpr)
    ctx.clearRect(0, 0, W, H)

    // Subtle dark vignette keeping ramp & multiplier ultra-readable
    const vig = ctx.createRadialGradient(
      W * 0.5,
      H * 0.42,
      Math.min(W, H) * 0.16,
      W * 0.5,
      H * 0.5,
      Math.max(W, H) * 0.74,
    )
    vig.addColorStop(0, 'rgba(6, 10, 16, 0.14)')
    vig.addColorStop(1, 'rgba(5, 8, 13, 0.62)')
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

    const padL = Math.max(44, Math.round(W * 0.075))
    const padR = Math.max(32, Math.round(W * 0.06))
    const padT = Math.max(38, Math.round(H * 0.12))
    const padB = Math.max(28, Math.round(H * 0.10))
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

    // Subtle telemetry grid (doesn't clutter the physical ramp)
    this.drawGrid(ctx, padL, padT, plotW, plotH, maxSec, maxMult, xOf, yOf)

    const tier = crashTier(liveMult)
    const palette =
      state.phase === 'crashed'
        ? { stroke: '#ff2d46', glow: 'rgba(255, 45, 70, 0.78)', fillTop: 'rgba(255, 45, 70, 0.24)', flame: '#ff7a8a' }
        : TIER_COLORS[tier]

    // Responsive ambulance sprite size
    const spriteW = Math.min(176, Math.max(92, Math.round(Math.min(W * 0.20, H * 0.40))))
    const spriteH = Math.round(spriteW * 0.516)
    const isStuntRamp = this.arenaId === 'stunt-ramp'
    // Must match CSS background-position-x on .crash-stage-bg for stunt-ramp
    const bgPosX = window.innerWidth <= 640 && isStuntRamp ? 0.30 : 0.5

    const pose = computeAmbulancePose({
      phase: state.phase,
      elapsedMs: state.elapsedMs,
      canvasW: W,
      canvasH: H,
      spriteW,
      spriteH,
      isStuntRamp,
      bgPosX,
      reducedMotion: state.reducedMotion,
      nowMs,
    })

    if (state.phase === 'running' && this.lastPhase !== 'running') {
      this.crossedMilestones.clear()
      this.lipTriggered = false
    }

    this.lastTipX = pose.x
    this.lastTipY = pose.y

    if (state.phase === 'waiting') {
      this.drawLaunchPad(ctx, pose.startPoint.x, pose.startPoint.y, nowMs, state.countdownMs)
      this.drawHeadlights(ctx, pose.x, pose.y, pose.angle, spriteW)
      this.drawAmbulance(ctx, pose.x, pose.y, pose.angle, spriteW, palette, true, nowMs)

      if (!state.reducedMotion && Math.random() < 0.45) {
        this.particles.push({
          x: pose.x - Math.cos(pose.angle) * spriteW * 0.42,
          y: pose.y - Math.sin(pose.angle) * spriteW * 0.42 + 6,
          vx: -30 - Math.random() * 45,
          vy: 14 + Math.random() * 24,
          size: 1.8 + Math.random() * 2.4,
          alpha: 0.85,
          life: 0,
          maxLife: 0.28 + Math.random() * 0.22,
          color: Math.random() < 0.5 ? '#ff9a1f' : '#ff2d46',
        })
      }
    } else {
      // Detect exact ramp-lip liftoff once per round!
      if (state.phase === 'running' && !this.lipTriggered && state.elapsedMs >= RAMP_DURATION_MS) {
        this.lipTriggered = true
        this.triggerLipLiftoffBurst(pose.lipPoint.x, pose.lipPoint.y)
        this.onLipLiftoff?.()
      }

      if (state.phase === 'crashed' && this.lastPhase === 'running') {
        this.triggerCrashExplosion(pose.x, pose.y, nowMs)
      }

      if (state.phase === 'running') {
        for (const ms of MILESTONES) {
          if (liveMult >= ms && !this.crossedMilestones.has(ms)) {
            this.crossedMilestones.add(ms)
            this.shockwaves.push({
              x: pose.x,
              y: pose.y,
              radius: 12,
              maxRadius: Math.min(W, H) * 0.28,
              alpha: 0.8,
              color: palette.stroke,
            })
          }
        }
      }

      // Draw glowing trajectory trail:
      // Phase 1 (on ramp): straight neon tire-streak along the steel ramp from startPoint -> wheelPoint
      // Phase 2 (open sky): continuous ramp streak from startPoint -> lipPoint, then smooth glowing arc lipPoint -> ambulance rear!
      const rearX = pose.x - Math.cos(pose.angle) * (spriteW * 0.36)
      const rearY = pose.y - Math.sin(pose.angle) * (spriteW * 0.36) + spriteH * 0.08

      ctx.save()
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'

      const buildTrailPath = () => {
        ctx.beginPath()
        ctx.moveTo(pose.startPoint.x, pose.startPoint.y)
        if (pose.flightPhase === 'ramp') {
          ctx.lineTo(pose.wheelPoint.x, pose.wheelPoint.y)
        } else {
          ctx.lineTo(pose.lipPoint.x, pose.lipPoint.y)
          // Smooth quadratic curve launching off the lip tangent into the open-sky ambulance
          const ctrlX = pose.lipPoint.x + (rearX - pose.lipPoint.x) * 0.42
          const ctrlY = Math.min(pose.lipPoint.y, rearY) - Math.min(48, H * 0.11)
          ctx.quadraticCurveTo(ctrlX, ctrlY, rearX, rearY)
        }
      }

      // Outer bloom
      buildTrailPath()
      ctx.strokeStyle = palette.glow
      ctx.lineWidth = 11
      ctx.shadowColor = palette.stroke
      ctx.shadowBlur = 20
      ctx.stroke()

      // Main neon streak
      buildTrailPath()
      ctx.shadowBlur = 8
      ctx.strokeStyle = palette.stroke
      ctx.lineWidth = 4.2
      ctx.stroke()

      // White-hot core
      buildTrailPath()
      ctx.shadowBlur = 0
      ctx.strokeStyle = state.phase === 'crashed' ? '#ffd0d8' : '#ffffff'
      ctx.lineWidth = 1.6
      ctx.stroke()
      ctx.restore()

      // Cash-out markers along the open sky / curve
      for (const marker of state.markers) {
        const mx = Math.min(W - 54, Math.max(pose.lipPoint.x, xOf(marker.elapsedMs / 1000)))
        const my = Math.max(36, yOf(marker.multiplier))
        this.drawCashOutMarker(ctx, mx, my, marker.label)
      }

      if (state.phase === 'running') {
        this.drawHeadlights(ctx, pose.x, pose.y, pose.angle, spriteW)
        this.drawAmbulance(ctx, pose.x, pose.y, pose.angle, spriteW, palette, false, nowMs)

        // Blazing rocket flames + ramp sparks (extra bright sparks while wheels are on steel ramp!)
        if (!state.reducedMotion) {
          const emitCount = pose.flightPhase === 'ramp' ? 4 : liveMult >= 10 ? 4 : liveMult >= 5 ? 3 : 2
          for (let i = 0; i < emitCount; i += 1) {
            const spread = (Math.random() - 0.5) * 0.52
            const backAng = pose.angle + Math.PI + spread
            const spd = (pose.flightPhase === 'ramp' ? 95 : 80) + Math.random() * 145
            this.particles.push({
              x: rearX + (Math.random() - 0.5) * 6,
              y: rearY + (Math.random() - 0.5) * 6,
              vx: Math.cos(backAng) * spd,
              vy: Math.sin(backAng) * spd,
              size: 2.2 + Math.random() * 3.8,
              alpha: 0.96,
              life: 0,
              maxLife: 0.24 + Math.random() * 0.28,
              color: i === 0 ? '#fff2b2' : i === 1 ? '#ff9a1f' : palette.stroke,
            })
          }
        }
      } else {
        // Wreck right at the ambulance's exact crash position (ramp OR open sky!)
        const crashAge = Math.max(0, (nowMs - this.crashStartMs) / 1000)
        const dropY = Math.min(34, crashAge * 22 + 0.5 * 44 * Math.min(0.6, crashAge) ** 2)
        const tumble = state.reducedMotion ? 0.18 : Math.min(0.32, 0.12 + crashAge * 0.22)
        this.drawWreck(ctx, pose.x, pose.y + dropY, tumble, spriteW, nowMs)

        if (!state.reducedMotion && Math.random() < 0.45) {
          this.particles.push({
            x: pose.x + spriteW * 0.2 + (Math.random() - 0.5) * 14,
            y: pose.y + dropY - spriteH * 0.12,
            vx: (Math.random() - 0.5) * 24,
            vy: -38 - Math.random() * 34,
            size: 8 + Math.random() * 12,
            alpha: 0.52,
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

  private drawHeadlights(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    angle: number,
    spriteW: number,
  ): void {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    const frontX = spriteW * 0.44
    const frontY = spriteW * 0.02
    const beamLen = spriteW * 0.95
    const grad = ctx.createLinearGradient(frontX, frontY, frontX + beamLen, frontY)
    grad.addColorStop(0, 'rgba(255, 240, 185, 0.42)')
    grad.addColorStop(1, 'rgba(255, 240, 185, 0)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.moveTo(frontX, frontY - 5)
    ctx.lineTo(frontX + beamLen, frontY - spriteW * 0.24)
    ctx.lineTo(frontX + beamLen, frontY + spriteW * 0.22)
    ctx.lineTo(frontX, frontY + 5)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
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

    // Twin rear rocket thruster flames
    const flicker = 0.8 + 0.35 * Math.sin(nowMs / 32)
    const flameLen = (idle ? spriteW * 0.18 : spriteW * 0.50) * flicker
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

      ctx.save()
      ctx.shadowColor = palette.stroke
      ctx.shadowBlur = 14
      ctx.drawImage(this.flySprite, -w * 0.5, -h * 0.54, w, h)
      ctx.restore()

      // Flashing alternating red & cyan roof siren lightbar glow
      const sirenPhase = Math.sin(nowMs / (idle ? 160 : 85))
      const redAlpha = Math.max(0.12, 0.5 + 0.5 * sirenPhase)
      const cyanAlpha = Math.max(0.12, 0.5 - 0.5 * sirenPhase)
      const redX = -w * 0.02
      const cyanX = w * 0.06
      const roofY = -h * 0.40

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
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)'
      ctx.lineWidth = 1
      ctx.setLineDash([3, 6])
      ctx.beginPath()
      ctx.moveTo(padL, y)
      ctx.lineTo(padL + plotW, y)
      ctx.stroke()

      ctx.setLineDash([])
      ctx.fillStyle = 'rgba(205, 224, 242, 0.68)'
      ctx.textAlign = 'right'
      ctx.fillText(`${m >= 10 ? m.toFixed(0) : m.toFixed(1)}x`, padL - 8, y)
    }

    const timeStep = maxSec <= 10 ? 2 : maxSec <= 25 ? 5 : maxSec <= 60 ? 10 : 20
    ctx.textAlign = 'center'
    for (let s = 0; s <= maxSec; s += timeStep) {
      const x = xOf(s)
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(x, padT)
      ctx.lineTo(x, padT + plotH)
      ctx.stroke()

      ctx.fillStyle = 'rgba(180, 202, 224, 0.55)'
      ctx.fillText(`${s}s`, x, padT + plotH + 14)
    }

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
    ctx.globalAlpha = 0.22 + pulse * 0.18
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
