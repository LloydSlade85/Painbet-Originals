import type { CrashPhase } from './state.ts'

export const RAMP_IMG_W = 1600
export const RAMP_IMG_H = 900

/**
 * Exact normalized (u, v) coordinates of the steel launch ramp deck centerline
 * measured on public/assets/crash/crash-arena-ramp.webp (1600x900).
 */
export const RAMP_START_UV = { u: 0.095, v: 0.835 } as const
export const RAMP_LIP_UV = { u: 0.345, v: 0.545 } as const

/** Phase 1 duration: ambulance drives straight up the steel ramp deck (first part only). */
export const RAMP_DURATION_MS = 2000
/** Smooth ballistic transition from ramp lip into open-sky cruise position. */
export const SKY_ARC_MS = 1150

export type FlightPhase = 'waiting' | 'ramp' | 'sky'

export interface Point2D {
  x: number
  y: number
}

export interface CoverRect {
  offsetX: number
  offsetY: number
  drawnW: number
  drawnH: number
  scale: number
}

export interface CameraState {
  cameraX: number
  cameraY: number
  /** 0 during waiting/ramp; ramps 0..1+ during airborne climb & cruise */
  speedFactor: number
  /** Normalized altitude 0..1 driving sky gradient & starfield intensity */
  altitude: number
}

export interface AmbulancePose {
  x: number
  y: number
  angle: number
  flightPhase: FlightPhase
  rampProgress: number
  startPoint: Point2D
  lipPoint: Point2D
  wheelPoint: Point2D
}

/**
 * Exact CSS `background-size: cover; background-position: <bgPosX*100>% 50%`
 * rectangle used identically by both the canvas ramp image and ramp coordinate math.
 */
export function computeCoverRect(
  canvasW: number,
  canvasH: number,
  bgPosX = 0.5,
  imgW = RAMP_IMG_W,
  imgH = RAMP_IMG_H,
): CoverRect {
  const scale = Math.max(canvasW / imgW, canvasH / imgH)
  const drawnW = imgW * scale
  const drawnH = imgH * scale
  const offsetX = (canvasW - drawnW) * bgPosX
  const offsetY = (canvasH - drawnH) * 0.5
  return { offsetX, offsetY, drawnW, drawnH, scale }
}

/**
 * Maps normalized image coordinates (u, v) in [0, 1] to canvas pixel coordinates.
 */
export function coverImageToCanvas(
  u: number,
  v: number,
  canvasW: number,
  canvasH: number,
  bgPosX = 0.5,
  imgW = RAMP_IMG_W,
  imgH = RAMP_IMG_H,
): Point2D {
  const rect = computeCoverRect(canvasW, canvasH, bgPosX, imgW, imgH)
  return {
    x: rect.offsetX + u * rect.drawnW,
    y: rect.offsetY + v * rect.drawnH,
  }
}

/**
 * Virtual camera scroll for the moving parallax world:
 * - Anchored at (0, 0) during waiting and Phase 1 ramp ride so tires stay 100% locked to the steel deck.
 * - Smoothly accelerates forward (+cameraX) and upward (+cameraY) after clearing the ramp lip (t > 2.0s).
 * - Automatically freezes on crash because CrashEngine freezes elapsedMs at crash time.
 */
export function computeCameraState(
  phase: CrashPhase,
  elapsedMs: number,
  multiplier: number,
  reducedMotion: boolean,
): CameraState {
  if (phase === 'waiting' || elapsedMs <= RAMP_DURATION_MS) {
    return { cameraX: 0, cameraY: 0, speedFactor: 0, altitude: 0 }
  }

  const airSec = Math.max(0, (elapsedMs - RAMP_DURATION_MS) / 1000)
  const motionScale = reducedMotion ? 0.35 : 1
  const accel = Math.min(1, airSec / 0.65)
  const logMult = Math.max(0, Math.log(Math.max(1, multiplier)))

  const cameraX = (airSec * 195 + Math.pow(airSec, 1.32) * 34) * motionScale
  const cameraY = (airSec * 72 + Math.pow(airSec, 1.24) * 18) * motionScale
  const speedFactor = accel * (0.85 + Math.min(2.4, logMult * 0.62))
  const altitude = Math.min(1, logMult / Math.log(30))

  return { cameraX, cameraY, speedFactor, altitude }
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t))
  return 1 - Math.pow(1 - c, 3)
}

export interface PoseInput {
  phase: CrashPhase
  elapsedMs: number
  canvasW: number
  canvasH: number
  spriteW: number
  spriteH: number
  isStuntRamp: boolean
  bgPosX: number
  reducedMotion: boolean
  nowMs: number
}

export function computeAmbulancePose(input: PoseInput): AmbulancePose {
  const {
    phase,
    elapsedMs,
    canvasW: W,
    canvasH: H,
    spriteW,
    spriteH,
    isStuntRamp,
    bgPosX,
    reducedMotion,
    nowMs,
  } = input

  let startPt: Point2D
  let lipPt: Point2D

  if (isStuntRamp) {
    const rawStart = coverImageToCanvas(RAMP_START_UV.u, RAMP_START_UV.v, W, H, bgPosX)
    lipPt = coverImageToCanvas(RAMP_LIP_UV.u, RAMP_LIP_UV.v, W, H, bgPosX)
    const minVisibleX = Math.max(46, spriteW * 0.42)
    if (rawStart.x < minVisibleX && lipPt.x > rawStart.x + 20) {
      const tShift = Math.min(0.45, Math.max(0, (minVisibleX - rawStart.x) / (lipPt.x - rawStart.x)))
      startPt = {
        x: rawStart.x + (lipPt.x - rawStart.x) * tShift,
        y: rawStart.y + (lipPt.y - rawStart.y) * tShift,
      }
    } else {
      startPt = rawStart
    }
  } else {
    startPt = { x: Math.max(58, W * 0.11), y: H * 0.82 }
    lipPt = { x: W * 0.34, y: H * 0.56 }
  }

  const dx = lipPt.x - startPt.x
  const dy = lipPt.y - startPt.y
  const rampAngle = Math.atan2(dy, dx)
  const rampLen = Math.hypot(dx, dy) || 1
  const nx = dy / rampLen
  const ny = -dx / rampLen

  const wheelLift = spriteH * 0.33
  const onRampAngle = rampAngle + 0.18

  if (phase === 'waiting') {
    const idleVib = reducedMotion ? 0 : Math.sin(nowMs / 110) * 1.1
    return {
      x: startPt.x + nx * wheelLift,
      y: startPt.y + ny * wheelLift + idleVib,
      angle: onRampAngle,
      flightPhase: 'waiting',
      rampProgress: 0,
      startPoint: startPt,
      lipPoint: lipPt,
      wheelPoint: startPt,
    }
  }

  // Phase 1: Physical Ramp / Runway Takeoff (0 .. RAMP_DURATION_MS)
  if (elapsedMs <= RAMP_DURATION_MS) {
    const rawT = Math.max(0, Math.min(1, elapsedMs / RAMP_DURATION_MS))
    const s = Math.pow(rawT, 1.42)
    const wx = startPt.x + dx * s
    const wy = startPt.y + dy * s
    return {
      x: wx + nx * wheelLift,
      y: wy + ny * wheelLift,
      angle: onRampAngle - rawT * 0.06,
      flightPhase: 'ramp',
      rampProgress: s,
      startPoint: startPt,
      lipPoint: lipPt,
      wheelPoint: { x: wx, y: wy },
    }
  }

  // Phase 2: Open-Sky Cruise (after clearing the ramp lip)
  const skyElapsed = elapsedMs - RAMP_DURATION_MS
  const arcT = easeOutCubic(Math.min(1, skyElapsed / SKY_ARC_MS))

  const lipCenterX = lipPt.x + nx * wheelLift
  const lipCenterY = lipPt.y + ny * wheelLift

  const cruiseX = Math.min(W - spriteW * 0.56, Math.max(lipCenterX + spriteW * 0.7, W * 0.76))
  const cruiseY = Math.max(spriteH * 0.65 + 24, H * 0.30)

  const arcHump = Math.sin(arcT * Math.PI) * Math.min(34, H * 0.08)
  const turbulenceY = reducedMotion ? 0 : Math.sin(nowMs / 230) * 4.2 + Math.cos(nowMs / 130) * 1.6
  const turbulenceX = reducedMotion ? 0 : Math.cos(nowMs / 310) * 3.0

  const x = lipCenterX + (cruiseX - lipCenterX) * arcT + turbulenceX * arcT
  const y = lipCenterY + (cruiseY - lipCenterY) * arcT - arcHump + turbulenceY * arcT

  const cruiseAngle = -0.14 + (reducedMotion ? 0 : Math.sin(nowMs / 260) * 0.03)
  const angle = (onRampAngle - 0.06) + (cruiseAngle - (onRampAngle - 0.06)) * arcT

  return {
    x,
    y,
    angle,
    flightPhase: 'sky',
    rampProgress: 1,
    startPoint: startPt,
    lipPoint: lipPt,
    wheelPoint: { x: x - nx * wheelLift * 0.5, y: y - ny * wheelLift * 0.5 },
  }
}
