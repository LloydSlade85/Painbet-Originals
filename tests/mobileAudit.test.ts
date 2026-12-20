import { describe, expect, it } from 'vitest'
import { DemoRgsAdapter } from '../src/rgs/demoAdapter.ts'
import { MuayThaiEngine } from '../src/games/muayThai/state.ts'
import muayThaiAppSrc from '../src/shell/muayThaiApp.ts?raw'
import codeRedHtml from '../public/games/code-red/index.html?raw'

describe('Mobile audit & fairness regression checks', () => {
  it('rejects invalid RTP presets in DemoRgsAdapter.setRtp', async () => {
    const adapter = new DemoRgsAdapter({ storage: null })
    await adapter.launchSession({ gameId: 'dice', currency: 'COIN', rtp: 99 })
    await expect(adapter.setRtp(105 as unknown as 99)).rejects.toThrow(/RTP/i)
    await expect(adapter.setRtp(0 as unknown as 99)).rejects.toThrow(/RTP/i)
    const snap = await adapter.setRtp(97)
    expect(snap.rtp).toBe(97)
  })

  it('honors Muay Thai autoCashOut < crashPoint even when a frame skips past crashPoint', () => {
    const engine = new MuayThaiEngine()
    engine.beginWaiting(0, 4000)
    expect(engine.queueBet(1, 100, 1.5)).toBe(true)
    engine.startFight(1000, 1.6, 1)
    const res = engine.tick(20000)
    expect(res.crashed).toBe(true)
    expect(res.autoCashed).toContain(1)
    expect(engine.slots[0].status).toBe('cashed')
    expect(engine.slots[0].cashedAt).toBe(1.5)
    expect(engine.slots[0].payout).toBe(150)
  })

  it('locks Muay Thai provably-fair seed rotation, client seed, and RTP during active fights', () => {
    expect(muayThaiAppSrc).toContain('isFairLocked')
    expect(muayThaiAppSrc).toContain("btn-save-client').disabled = locked")
    expect(muayThaiAppSrc).toContain("btn-rotate').disabled = locked")
    expect(muayThaiAppSrc).toContain('Finish the active fight before rotating seeds.')
    expect(muayThaiAppSrc).toContain('Finish the active fight before changing RTP.')
    expect(muayThaiAppSrc).not.toContain("btn.addEventListener('click', async () => {\n      await unlockAudio()")
  })

  it('fixes Code Red auto-spin off-by-one and height-aware mobile grid sizing', () => {
    expect(codeRedHtml).not.toContain('S.auto >= 0 && round')
    expect(codeRedHtml).toContain('if (S.auto > 0) setTimeout(() => S.auto > 0 && round')
    expect(codeRedHtml).toContain('shortLand = innerHeight <= 500 && innerWidth > innerHeight')
  })
})
