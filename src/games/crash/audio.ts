/**
 * Procedural Web Audio API sound engine for Pain.bet Original: Crash.
 * Zero external audio files required; respects mute state and unlocks cleanly on user gesture.
 */
export class CrashAudio {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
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
    if (muted) this.stopRiser()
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
    } catch {
      /* AudioContext unavailable */
    }
  }

  playTick(urgent = false): void {
    if (this.muted) return
    try {
      const ctx = this.ensure()
      if (ctx.state !== 'running') return
      const now = ctx.currentTime
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(urgent ? 880 : 620, now)
      osc.frequency.exponentialRampToValueAtTime(urgent ? 440 : 340, now + 0.06)
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.linearRampToValueAtTime(urgent ? 0.12 : 0.07, now + 0.006)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08)
      osc.connect(gain)
      gain.connect(this.master!)
      osc.start(now)
      osc.stop(now + 0.09)
    } catch {
      /* ignore */
    }
  }

  playLaunch(): void {
    if (this.muted) return
    try {
      const ctx = this.ensure()
      if (ctx.state !== 'running') return
      const now = ctx.currentTime

      // Sub thump
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(140, now)
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.24)
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.linearRampToValueAtTime(0.24, now + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28)
      osc.connect(gain)
      gain.connect(this.master!)
      osc.start(now)
      osc.stop(now + 0.3)

      // Engine rev sweep
      const rev = ctx.createOscillator()
      const revGain = ctx.createGain()
      rev.type = 'sawtooth'
      rev.frequency.setValueAtTime(95, now)
      rev.frequency.exponentialRampToValueAtTime(310, now + 0.24)
      revGain.gain.setValueAtTime(0.0001, now)
      revGain.gain.linearRampToValueAtTime(0.09, now + 0.03)
      revGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28)
      rev.connect(revGain)
      revGain.connect(this.master!)
      rev.start(now)
      rev.stop(now + 0.3)

      // Brief ambulance siren chirp (hi-lo yelp)
      const siren = ctx.createOscillator()
      const sirenGain = ctx.createGain()
      siren.type = 'triangle'
      siren.frequency.setValueAtTime(680, now + 0.02)
      siren.frequency.exponentialRampToValueAtTime(1180, now + 0.14)
      siren.frequency.exponentialRampToValueAtTime(740, now + 0.28)
      sirenGain.gain.setValueAtTime(0.0001, now + 0.02)
      sirenGain.gain.linearRampToValueAtTime(0.11, now + 0.05)
      sirenGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3)
      siren.connect(sirenGain)
      sirenGain.connect(this.master!)
      siren.start(now + 0.02)
      siren.stop(now + 0.32)

      this.startRiser()
    } catch {
      /* ignore */
    }
  }

  updateClimb(multiplier: number): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return
    if (!this.riserOsc || !this.riserSub || !this.riserFilter || !this.riserGain) return
    const now = this.ctx.currentTime
    const logM = Math.max(0, Math.log(Math.max(1, multiplier)))
    const baseFreq = Math.min(820, 120 + logM * 145)
    const subFreq = Math.min(260, 60 + logM * 42)
    const cutoff = Math.min(3400, 380 + logM * 680)
    const vol = Math.min(0.095, 0.035 + logM * 0.016)
    this.riserOsc.frequency.setTargetAtTime(baseFreq, now, 0.06)
    this.riserSub.frequency.setTargetAtTime(subFreq, now, 0.06)
    this.riserFilter.frequency.setTargetAtTime(cutoff, now, 0.08)
    this.riserGain.gain.setTargetAtTime(vol, now, 0.08)
  }

  stopRiser(): void {
    if (!this.ctx) return
    const now = this.ctx.currentTime
    if (this.riserGain) {
      try {
        this.riserGain.gain.cancelScheduledValues(now)
        this.riserGain.gain.setTargetAtTime(0.0001, now, 0.025)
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
    }, 90)
  }

  playMilestone(): void {
    if (this.muted) return
    try {
      const ctx = this.ensure()
      if (ctx.state !== 'running') return
      const now = ctx.currentTime
      const notes = [587.33, 880]
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(freq, now + idx * 0.055)
        gain.gain.setValueAtTime(0.0001, now + idx * 0.055)
        gain.gain.linearRampToValueAtTime(0.11, now + idx * 0.055 + 0.012)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.055 + 0.22)
        osc.connect(gain)
        gain.connect(this.master!)
        osc.start(now + idx * 0.055)
        osc.stop(now + idx * 0.055 + 0.24)
      })
    } catch {
      /* ignore */
    }
  }

  playCashOut(): void {
    if (this.muted) return
    try {
      const ctx = this.ensure()
      if (ctx.state !== 'running') return
      const now = ctx.currentTime
      const chord = [523.25, 659.25, 783.99, 1046.5]
      chord.forEach((freq, i) => {
        const t = now + i * 0.042
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(freq, t)
        gain.gain.setValueAtTime(0.0001, t)
        gain.gain.linearRampToValueAtTime(0.16, t + 0.01)
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.34)
        osc.connect(gain)
        gain.connect(this.master!)
        osc.start(t)
        osc.stop(t + 0.36)
      })
    } catch {
      /* ignore */
    }
  }

  playCrash(): void {
    this.stopRiser()
    if (this.muted) return
    try {
      const ctx = this.ensure()
      if (ctx.state !== 'running') return
      const now = ctx.currentTime

      // Sub impact drop
      const sub = ctx.createOscillator()
      const subGain = ctx.createGain()
      sub.type = 'sawtooth'
      sub.frequency.setValueAtTime(160, now)
      sub.frequency.exponentialRampToValueAtTime(32, now + 0.45)
      subGain.gain.setValueAtTime(0.28, now)
      subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.48)
      sub.connect(subGain)
      subGain.connect(this.master!)
      sub.start(now)
      sub.stop(now + 0.5)

      // Filtered shatter noise burst
      const len = Math.floor(ctx.sampleRate * 0.42)
      const buf = ctx.createBuffer(1, len, ctx.sampleRate)
      const data = buf.getChannelData(0)
      for (let i = 0; i < len; i += 1) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.8)
      }
      const noise = ctx.createBufferSource()
      noise.buffer = buf
      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(920, now)
      filter.frequency.exponentialRampToValueAtTime(180, now + 0.38)
      filter.Q.value = 0.9
      const nGain = ctx.createGain()
      nGain.gain.setValueAtTime(0.32, now)
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42)
      noise.connect(filter)
      filter.connect(nGain)
      nGain.connect(this.master!)
      noise.start(now)

      // Metallic wreck crunch clang
      for (const freq of [310, 487, 742]) {
        const clang = ctx.createOscillator()
        const cGain = ctx.createGain()
        clang.type = 'square'
        clang.frequency.setValueAtTime(freq, now)
        clang.frequency.exponentialRampToValueAtTime(freq * 0.45, now + 0.22)
        cGain.gain.setValueAtTime(0.06, now)
        cGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24)
        clang.connect(cGain)
        cGain.connect(this.master!)
        clang.start(now)
        clang.stop(now + 0.26)
      }
    } catch {
      /* ignore */
    }
  }

  destroy(): void {
    this.stopRiser()
    if (this.ctx) {
      void this.ctx.close().catch(() => {})
      this.ctx = null
      this.master = null
    }
  }

  private startRiser(): void {
    this.stopRiser()
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return
    const now = this.ctx.currentTime
    const osc = this.ctx.createOscillator()
    const sub = this.ctx.createOscillator()
    const filter = this.ctx.createBiquadFilter()
    const gain = this.ctx.createGain()

    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(120, now)
    sub.type = 'sine'
    sub.frequency.setValueAtTime(60, now)

    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(380, now)
    filter.Q.value = 2.2

    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(0.04, now + 0.12)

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

  private applyMute(): void {
    if (!this.master || !this.ctx) return
    this.master.gain.setTargetAtTime(this.muted ? 0 : 0.85, this.ctx.currentTime, 0.02)
  }

  private ensure(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.master = this.ctx.createGain()
      const limiter = this.ctx.createDynamicsCompressor()
      limiter.threshold.value = -2
      limiter.ratio.value = 10
      this.master.connect(limiter)
      limiter.connect(this.ctx.destination)
      this.applyMute()
    }
    return this.ctx
  }
}
