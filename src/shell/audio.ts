export class SfxEngine {
  private ctx: AudioContext | null = null
  muted = true

  setMuted(muted: boolean): void {
    this.muted = muted
    if (!muted) void this.unlock()
  }

  async unlock(): Promise<void> {
    const ctx = this.ensure()
    if (ctx.state === 'suspended') await ctx.resume()
  }

  click(): void {
    this.tone(880, 0.04, 'square', 0.04)
  }

  coinClink(): void {
    this.tone(1860, 0.05, 'triangle', 0.05)
    this.tone(2480, 0.08, 'sine', 0.04, 0.02)
    this.tone(920, 0.06, 'square', 0.025, 0.01)
  }

  peg(row: number, rows: number): void {
    const t = rows <= 1 ? 0 : row / (rows - 1)
    this.tone(520 + t * 420, 0.035, 'triangle', 0.035)
  }

  bucketHit(): void {
    this.tone(180, 0.08, 'sine', 0.07)
    this.tone(140, 0.1, 'triangle', 0.04, 0.03)
  }

  bucketWin(multiplier: number): void {
    const lift = Math.min(8, Math.log2(Math.max(1, multiplier)))
    this.tone(420 + lift * 40, 0.07, 'triangle', 0.06)
    this.tone(630 + lift * 50, 0.1, 'triangle', 0.06, 0.05)
    this.tone(840 + lift * 40, 0.14, 'sine', 0.05, 0.1)
  }

  rattle(): void {
    if (this.muted) return
    const ctx = this.ensure()
    const now = ctx.currentTime
    for (let i = 0; i < 7; i += 1) {
      const buffer = ctx.createBuffer(1, ctx.sampleRate * 0.04, ctx.sampleRate)
      const data = buffer.getChannelData(0)
      for (let s = 0; s < data.length; s += 1) data[s] = (Math.random() * 2 - 1) * (1 - s / data.length)
      const src = ctx.createBufferSource()
      const filter = ctx.createBiquadFilter()
      const gain = ctx.createGain()
      src.buffer = buffer
      filter.type = 'bandpass'
      filter.frequency.value = 900 + i * 80
      gain.gain.setValueAtTime(0.08, now + i * 0.045)
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.045 + 0.04)
      src.connect(filter)
      filter.connect(gain)
      gain.connect(ctx.destination)
      src.start(now + i * 0.045)
    }
  }

  win(): void {
    this.tone(523, 0.09, 'triangle', 0.07)
    this.tone(659, 0.1, 'triangle', 0.07, 0.08)
    this.tone(784, 0.16, 'triangle', 0.08, 0.16)
  }

  bigWin(): void {
    this.tone(392, 0.08, 'triangle', 0.07)
    this.tone(523, 0.1, 'triangle', 0.08, 0.07)
    this.tone(659, 0.12, 'triangle', 0.08, 0.15)
    this.tone(784, 0.18, 'square', 0.05, 0.24)
    this.tone(1046, 0.22, 'triangle', 0.07, 0.34)
  }

  megaWin(): void {
    this.tone(330, 0.08, 'sawtooth', 0.04)
    this.tone(494, 0.1, 'triangle', 0.08, 0.08)
    this.tone(659, 0.12, 'triangle', 0.08, 0.16)
    this.tone(784, 0.14, 'triangle', 0.08, 0.26)
    this.tone(988, 0.16, 'square', 0.05, 0.36)
    this.tone(1318, 0.28, 'triangle', 0.08, 0.48)
  }

  loss(): void {
    this.tone(140, 0.18, 'sine', 0.1)
    this.tone(90, 0.22, 'sine', 0.08, 0.06)
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
  ): void {
    if (this.muted) return
    const ctx = this.ensure()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    const start = ctx.currentTime + delay
    osc.type = type
    osc.frequency.setValueAtTime(freq, start)
    gain.gain.setValueAtTime(volume, start)
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(start)
    osc.stop(start + duration + 0.02)
  }

  private ensure(): AudioContext {
    if (!this.ctx) this.ctx = new AudioContext()
    return this.ctx
  }
}
