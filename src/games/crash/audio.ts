import { publicUrl } from '../../shell/publicUrl.ts'

type SfxName = 'tick' | 'launch' | 'liftoff' | 'milestone' | 'cashout' | 'crash'

const SFX_URLS: Record<SfxName, string> = {
  tick: publicUrl('assets/crash/sfx/tick.mp3'),
  launch: publicUrl('assets/crash/sfx/launch.mp3'),
  liftoff: publicUrl('assets/crash/sfx/liftoff.mp3'),
  milestone: publicUrl('assets/crash/sfx/milestone.mp3'),
  cashout: publicUrl('assets/crash/sfx/cashout.mp3'),
  crash: publicUrl('assets/crash/sfx/crash.mp3'),
}

/**
 * Casino-grade hybrid audio engine for Pain.bet Original: Crash.
 * Plays pre-rendered studio-normalized MP3 SFX buffers through a master compressor,
 * layered with a warm lowpass-filtered dynamic climb tension pad.
 */
export class CrashAudio {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private buffers = new Map<SfxName, AudioBuffer>()
  private loading = new Map<SfxName, Promise<AudioBuffer | null>>()
  private activeLaunch: AudioBufferSourceNode | null = null

  private riserOsc: OscillatorNode | null = null
  private riserSub: OscillatorNode | null = null
  private riserGain: GainNode | null = null
  private riserFilter: BiquadFilterNode | null = null
  private muted = false

  isMuted(): boolean {
    return this.muted
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    this.applyMute()
    if (muted) {
      this.stopRiser()
      this.stopLaunchBuffer()
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted)
    return this.muted
  }

  unlock(): void {
    try {
      const ctx = this.ensure()
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {})
      }
      this.preloadAll()
    } catch {
      /* AudioContext unavailable */
    }
  }

  playTick(urgent = false): void {
    if (this.muted) return
    if (this.playBuffer('tick', urgent ? 0.52 : 0.32, urgent ? 1.16 : 1.0)) return
    this.fallbackTick(urgent)
  }

  playLaunch(): void {
    if (this.muted) return
    this.stopLaunchBuffer()
    const src = this.playBuffer('launch', 0.85, 1.0)
    if (src) {
      this.activeLaunch = src
      src.onended = () => {
        if (this.activeLaunch === src) this.activeLaunch = null
      }
    }
    this.startRiser()
  }

  playLiftoff(): void {
    if (this.muted) return
    this.playBuffer('liftoff', 0.78, 1.0)
  }

  updateClimb(multiplier: number): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return
    if (!this.riserOsc || !this.riserSub || !this.riserFilter || !this.riserGain) return
    const now = this.ctx.currentTime
    const logM = Math.max(0, Math.log(Math.max(1, multiplier)))
    // Smooth, warm, non-shrill frequency & filter curve
    const padFreq = Math.min(340, 110 + logM * 56)
    const subFreq = Math.min(130, 55 + logM * 20)
    const cutoff = Math.min(1400, 320 + logM * 280)
    const vol = Math.min(0.085, 0.025 + logM * 0.015)
    this.riserOsc.frequency.setTargetAtTime(padFreq, now, 0.08)
    this.riserSub.frequency.setTargetAtTime(subFreq, now, 0.08)
    this.riserFilter.frequency.setTargetAtTime(cutoff, now, 0.09)
    this.riserGain.gain.setTargetAtTime(vol, now, 0.1)
  }

  stopRiser(): void {
    if (!this.ctx) return
    const now = this.ctx.currentTime
    if (this.riserGain) {
      try {
        this.riserGain.gain.cancelScheduledValues(now)
        this.riserGain.gain.setTargetAtTime(0.0001, now, 0.03)
      } catch {
        /* ignore */
      }
    }
    const osc = this.riserOsc
    const sub = this.riserSub
    this.riserOsc = null
    this.riserSub = null
    this.riserGain = null
    this.riserFilter = null
    setTimeout(() => {
      try {
        osc?.stop()
        osc?.disconnect()
      } catch {
        /* ignore */
      }
      try {
        sub?.stop()
        sub?.disconnect()
      } catch {
        /* ignore */
      }
    }, 100)
  }

  playMilestone(): void {
    if (this.muted) return
    this.playBuffer('milestone', 0.62, 1.0)
  }

  playCashOut(): void {
    if (this.muted) return
    if (this.playBuffer('cashout', 0.85, 1.0)) return
    this.fallbackCashOut()
  }

  playCrash(): void {
    this.stopRiser()
    this.stopLaunchBuffer()
    if (this.muted) return
    if (this.playBuffer('crash', 0.92, 1.0)) return
    this.fallbackCrash()
  }

  destroy(): void {
    this.stopRiser()
    this.stopLaunchBuffer()
    if (this.ctx) {
      void this.ctx.close().catch(() => {})
      this.ctx = null
      this.master = null
    }
  }

  private preloadAll(): void {
    ;(Object.keys(SFX_URLS) as SfxName[]).forEach((name) => {
      void this.loadBuffer(name)
    })
  }

  private loadBuffer(name: SfxName): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(name)
    if (cached) return Promise.resolve(cached)
    const inflight = this.loading.get(name)
    if (inflight) return inflight

    const task = (async () => {
      try {
        const ctx = this.ensure()
        const res = await fetch(SFX_URLS[name])
        if (!res.ok) return null
        const raw = await res.arrayBuffer()
        const decoded = await ctx.decodeAudioData(raw.slice(0))
        this.buffers.set(name, decoded)
        return decoded
      } catch {
        return null
      } finally {
        this.loading.delete(name)
      }
    })()

    this.loading.set(name, task)
    return task
  }

  private playBuffer(name: SfxName, volume: number, playbackRate: number): AudioBufferSourceNode | null {
    try {
      const ctx = this.ensure()
      if (ctx.state !== 'running') {
        void ctx.resume().catch(() => {})
      }
      const buf = this.buffers.get(name)
      if (!buf) {
        void this.loadBuffer(name)
        return null
      }
      const src = ctx.createBufferSource()
      const gain = ctx.createGain()
      src.buffer = buf
      src.playbackRate.value = playbackRate
      gain.gain.value = volume
      src.connect(gain)
      gain.connect(this.master!)
      src.start()
      return src
    } catch {
      return null
    }
  }

  private stopLaunchBuffer(): void {
    if (!this.activeLaunch) return
    try {
      this.activeLaunch.stop()
      this.activeLaunch.disconnect()
    } catch {
      /* ignore */
    }
    this.activeLaunch = null
  }

  private startRiser(): void {
    this.stopRiser()
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return
    const now = this.ctx.currentTime
    const osc = this.ctx.createOscillator()
    const sub = this.ctx.createOscillator()
    const filter = this.ctx.createBiquadFilter()
    const gain = this.ctx.createGain()

    // Warm triangle + sub sine pad (never harsh/shrill)
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(110, now)
    sub.type = 'sine'
    sub.frequency.setValueAtTime(55, now)

    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(320, now)
    filter.Q.value = 1.1

    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(0.028, now + 0.35)

    osc.connect(filter)
    sub.connect(filter)
    filter.connect(gain)
    gain.connect(this.master!)
    osc.start(now)
    sub.start(now)

    this.riserOsc = osc
    this.riserSub = sub
    this.riserFilter = filter
    this.riserGain = gain
  }

  private fallbackTick(urgent: boolean): void {
    try {
      const ctx = this.ensure()
      if (ctx.state !== 'running') return
      const now = ctx.currentTime
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(urgent ? 320 : 210, now)
      osc.frequency.exponentialRampToValueAtTime(90, now + 0.06)
      gain.gain.setValueAtTime(0.14, now)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08)
      osc.connect(gain)
      gain.connect(this.master!)
      osc.start(now)
      osc.stop(now + 0.09)
    } catch {
      /* ignore */
    }
  }

  private fallbackCashOut(): void {
    try {
      const ctx = this.ensure()
      if (ctx.state !== 'running') return
      const now = ctx.currentTime
      ;[523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        const t = now + i * 0.04
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(freq, t)
        gain.gain.setValueAtTime(0.14, t)
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3)
        osc.connect(gain)
        gain.connect(this.master!)
        osc.start(t)
        osc.stop(t + 0.32)
      })
    } catch {
      /* ignore */
    }
  }

  private fallbackCrash(): void {
    try {
      const ctx = this.ensure()
      if (ctx.state !== 'running') return
      const now = ctx.currentTime
      const sub = ctx.createOscillator()
      const gain = ctx.createGain()
      sub.type = 'sine'
      sub.frequency.setValueAtTime(130, now)
      sub.frequency.exponentialRampToValueAtTime(30, now + 0.42)
      gain.gain.setValueAtTime(0.28, now)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45)
      sub.connect(gain)
      gain.connect(this.master!)
      sub.start(now)
      sub.stop(now + 0.46)
    } catch {
      /* ignore */
    }
  }

  private applyMute(): void {
    if (!this.master || !this.ctx) return
    this.master.gain.setTargetAtTime(this.muted ? 0 : 0.9, this.ctx.currentTime, 0.02)
  }

  private ensure(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.master = this.ctx.createGain()
      const limiter = this.ctx.createDynamicsCompressor()
      limiter.threshold.value = -4
      limiter.knee.value = 12
      limiter.ratio.value = 8
      limiter.attack.value = 0.003
      limiter.release.value = 0.15
      this.master.connect(limiter)
      limiter.connect(this.ctx.destination)
      this.applyMute()
    }
    return this.ctx
  }
}
