import { describe, expect, it } from 'vitest'
import muayThaiAppSrc from '../src/shell/muayThaiApp.ts?raw'
import { MUAY_REVERSE_CACHE, MUAY_SCENES, MUAY_SCENE_ORDER } from '../src/games/muayThai/scenes.ts'

describe('Muay Thai mobile video stability', () => {
  it('cache-busts the faststart reverse clips', () => {
    expect(MUAY_REVERSE_CACHE).toBeTruthy()
    expect(MUAY_SCENES['ko-blow-reverse'].video).toContain(`?v=${MUAY_REVERSE_CACHE}`)
    expect(MUAY_SCENES['stretcher-reverse'].video).toContain(`?v=${MUAY_REVERSE_CACHE}`)
    expect(MUAY_SCENE_ORDER).toHaveLength(7)
  })

  it('uses a 3-slot video pool with frame-ready reveal and avoids redundant seek at t=0', () => {
    expect(muayThaiAppSrc).toContain('data-pool="0"')
    expect(muayThaiAppSrc).toContain('data-pool="1"')
    expect(muayThaiAppSrc).toContain('data-pool="2"')
    expect(muayThaiAppSrc).toContain('incoming.currentTime > 0.05')
    expect(muayThaiAppSrc).toContain('incoming.readyState >= 2')
    expect(muayThaiAppSrc).toContain('webkit-playsinline')
    expect(muayThaiAppSrc).toContain('visibilitychange')
    expect(muayThaiAppSrc).toContain('preloadScene(')
  })
})
