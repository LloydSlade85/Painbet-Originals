import { describe, expect, it } from 'vitest'
import {
  RAMP_DURATION_MS,
  RAMP_LIP_UV,
  RAMP_START_UV,
  computeAmbulancePose,
  computeCameraState,
  coverImageToCanvas,
} from '../src/games/crash/ramp.ts'

describe('Crash Stunt Ramp two-phase takeoff physics', () => {
  it('maps 16:9 image cover coordinates accurately on wide desktop and portrait mobile', () => {
    // 16:9 exact match (1600x900)
    const p1 = coverImageToCanvas(RAMP_LIP_UV.u, RAMP_LIP_UV.v, 1600, 900, 0.5)
    expect(p1.x).toBeCloseTo(1600 * RAMP_LIP_UV.u, 2)
    expect(p1.y).toBeCloseTo(900 * RAMP_LIP_UV.v, 2)

    // Narrow mobile stage (374x287) with bgPosX = 0.30 keeps ramp lip clearly inside viewport
    const pMob = coverImageToCanvas(RAMP_LIP_UV.u, RAMP_LIP_UV.v, 374, 287, 0.3)
    expect(pMob.x).toBeGreaterThan(60)
    expect(pMob.x).toBeLessThan(240)
    expect(pMob.y).toBeGreaterThan(100)
    expect(pMob.y).toBeLessThan(200)
  })

  it('rides straight up the physical steel ramp in Phase 1 and launches into open-sky cruise in Phase 2', () => {
    const base = {
      canvasW: 1250,
      canvasH: 520,
      spriteW: 170,
      spriteH: 88,
      isStuntRamp: true,
      bgPosX: 0.5,
      reducedMotion: true,
      nowMs: 1000,
    }

    const waitPose = computeAmbulancePose({ ...base, phase: 'waiting', elapsedMs: 0 })
    const midRamp = computeAmbulancePose({ ...base, phase: 'running', elapsedMs: RAMP_DURATION_MS * 0.5 })
    const atLip = computeAmbulancePose({ ...base, phase: 'running', elapsedMs: RAMP_DURATION_MS })
    const inSkyEarly = computeAmbulancePose({ ...base, phase: 'running', elapsedMs: RAMP_DURATION_MS + 600 })
    const inSkyCruise = computeAmbulancePose({ ...base, phase: 'running', elapsedMs: RAMP_DURATION_MS + 4000 })

    expect(waitPose.flightPhase).toBe('waiting')
    expect(midRamp.flightPhase).toBe('ramp')
    expect(atLip.flightPhase).toBe('ramp')
    expect(atLip.rampProgress).toBeCloseTo(1, 5)
    expect(inSkyEarly.flightPhase).toBe('sky')
    expect(inSkyCruise.flightPhase).toBe('sky')

    // Monotonic upward-right progress from bottom of ramp -> lip -> upper-right open sky
    expect(midRamp.x).toBeGreaterThan(waitPose.x)
    expect(midRamp.y).toBeLessThan(waitPose.y)
    expect(atLip.x).toBeGreaterThan(midRamp.x)
    expect(atLip.y).toBeLessThan(midRamp.y)
    expect(inSkyCruise.x).toBeGreaterThan(atLip.x)
    expect(inSkyCruise.y).toBeLessThan(atLip.y)
    expect(RAMP_START_UV.u).toBeLessThan(RAMP_LIP_UV.u)
  })

  it('keeps camera anchored on ramp in Phase 1 and smoothly scrolls forward & upward in Phase 2', () => {
    const cWait = computeCameraState('waiting', 0, 1.0, false)
    const cRamp = computeCameraState('running', RAMP_DURATION_MS * 0.75, 1.14, false)
    const cEarly = computeCameraState('running', RAMP_DURATION_MS + 1800, 1.45, false)
    const cHigh = computeCameraState('running', RAMP_DURATION_MS + 10500, 3.2, false)

    expect(cWait.cameraX).toBe(0)
    expect(cWait.cameraY).toBe(0)
    expect(cRamp.cameraX).toBe(0)
    expect(cRamp.cameraY).toBe(0)

    expect(cEarly.cameraX).toBeGreaterThan(250)
    expect(cEarly.cameraY).toBeGreaterThan(90)
    expect(cEarly.speedFactor).toBeGreaterThan(0.8)

    expect(cHigh.cameraX).toBeGreaterThan(cEarly.cameraX * 4)
    expect(cHigh.cameraY).toBeGreaterThan(cEarly.cameraY * 4)
    expect(cHigh.altitude).toBeGreaterThan(cEarly.altitude)
  })
})
