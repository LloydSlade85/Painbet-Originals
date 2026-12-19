import { publicUrl } from '../../shell/publicUrl.ts'

const FILES = {
  buzz: publicUrl('muay-thai/audio/crowd-stadium-buzz-loop.mp3'),
  sarama: publicUrl('muay-thai/audio/sarama-fight-music-round-loop.mp3'),
  entrance: publicUrl('muay-thai/audio/sarama-entrance-ram-muay.mp3'),
  crowd: publicUrl('muay-thai/audio/muay-thai-fight-crowd-ambience.mp3'),
  bell: publicUrl('muay-thai/audio/ring-bell-single-round-start.mp3'),
  triple: publicUrl('muay-thai/audio/ring-bell-triple-stoppage.mp3'),
  kick: publicUrl('muay-thai/audio/power-kick-body-impact.mp3'),
  gasp: publicUrl('muay-thai/audio/crowd-gasp-shock.mp3'),
  cheer: publicUrl('muay-thai/audio/crowd-cheer-short.mp3'),
} as const

function db(value: number): number {
  return 10 ** (value / 20)
}

export class MuayThaiAudio {
  muted = true
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private music: GainNode | null = null
  private crowd: GainNode | null = null
  private sfx: GainNode | null = null
  private buffers = new Map<string, AudioBuffer>()
  private loops = new Map<string, { src: AudioBufferSourceNode; gain: GainNode; filter?: BiquadFilterNode }>()
  private unlocked = false
  private lastStrike = 0
  private lastMilestone = 0

  async unlock(): Promise<void> {
    const ctx = this.ensure()
    if (ctx.state === 'suspended') await ctx.resume()
    if (!this.unlocked) {
      await this.loadAll()
      this.unlocked = true
    }
    this.muted = false
    this.applyMute()
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    this.applyMute()
  }

  async setIdle(): Promise<void> {
    if (!this.unlocked) return
    this.stopLoop('sarama')
    this.stopLoop('crowd')
    await this.loop('buzz', FILES.buzz, db(-24), 3000)
    await this.loop('entrance', FILES.entrance, db(-30))
  }

  async startRound(): Promise<void> {
    if (!this.unlocked) return
    this.stopLoop('entrance')
    this.play(FILES.bell, db(-6))
    const buzz = this.loops.get('buzz')
    if (buzz) {
      buzz.gain.gain.setTargetAtTime(db(-30), this.ensure().currentTime, 0.05)
      window.setTimeout(() => buzz.gain.gain.setTargetAtTime(db(-24), this.ensure().currentTime, 0.2), 1000)
    }
    await this.loop('sarama', FILES.sarama, 0.0001)
    const sarama = this.loops.get('sarama')
    if (sarama) sarama.gain.gain.setTargetAtTime(db(-16), this.ensure().currentTime, 0.25)
    await this.loop('crowd', FILES.crowd, db(-20), 8000)
    this.lastStrike = 0
    this.lastMilestone = 0
  }

  setClimb(multiplier: number): void {
    if (!this.unlocked || this.muted) return
    const ctx = this.ensure()
    const sarama = this.loops.get('sarama')
    const crowd = this.loops.get('crowd')
    const rate = multiplier >= 10 ? 1.25 : multiplier >= 5 ? 1.16 : multiplier >= 2 ? 1.08 : 1
    const saramaDb = multiplier >= 10 ? -7 : multiplier >= 5 ? -9 : multiplier >= 2 ? -11 : -14
    const crowdDb = multiplier >= 10 ? -11 : multiplier >= 5 ? -13 : multiplier >= 2 ? -16 : -20
    const crowdLp = multiplier >= 2 ? 8000 : 5000
    if (sarama) {
      sarama.src.playbackRate.setTargetAtTime(rate, ctx.currentTime, 0.5)
      sarama.gain.gain.setTargetAtTime(db(saramaDb), ctx.currentTime, 0.35)
    }
    if (crowd) {
      crowd.gain.gain.setTargetAtTime(db(crowdDb), ctx.currentTime, 0.35)
      crowd.filter?.frequency.setTargetAtTime(crowdLp, ctx.currentTime, 0.4)
    }
    const now = performance.now()
    const gap = multiplier >= 10 ? 700 : multiplier >= 5 ? 900 : multiplier >= 2 ? 1200 : 1600
    if (now - this.lastStrike > gap) {
      this.lastStrike = now
      this.strike(multiplier)
    }
    if ((multiplier >= 5 && this.lastMilestone < 5) || (multiplier >= 7.5 && this.lastMilestone < 7.5) || (multiplier >= 10 && this.lastMilestone < 10)) {
      this.lastMilestone = multiplier >= 10 ? 10 : multiplier >= 7.5 ? 7.5 : 5
      this.ching()
    }
  }

  cashout(): void {
    if (!this.unlocked) return
    const ctx = this.ensure()
    const sarama = this.loops.get('sarama')
    if (sarama) {
      const current = sarama.gain.gain.value
      sarama.gain.gain.setTargetAtTime(current * db(-8), ctx.currentTime, 0.05)
      window.setTimeout(() => sarama.gain.gain.setTargetAtTime(current, ctx.currentTime, 0.12), 150)
    }
    this.play(FILES.cheer, db(-6))
    this.chime()
    this.oiiii(multiplierVoices(3), 0.45)
  }

  crash(): void {
    if (!this.unlocked) return
    const ctx = this.ensure()
    const sarama = this.loops.get('sarama')
    if (sarama) sarama.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.03)
    this.play(FILES.kick, 1, 0.85)
    this.koThump()
    window.setTimeout(() => this.play(FILES.gasp, db(-4)), 120)
    window.setTimeout(() => this.play(FILES.triple, db(-6)), 900)
    window.setTimeout(() => {
      this.stopLoop('sarama')
      this.stopLoop('crowd')
      void this.setIdle()
    }, 1800)
  }

  destroy(): void {
    for (const key of [...this.loops.keys()]) this.stopLoop(key)
    void this.ctx?.close()
    this.ctx = null
  }

  private strike(multiplier: number): void {
    const strength = multiplier >= 5 ? db(-8) : db(-14)
    this.play(FILES.kick, strength, 0.9 + Math.random() * 0.2)
    const delay = 80 + Math.random() * 100
    window.setTimeout(() => this.oiiii(multiplierVoices(multiplier), multiplier >= 5 ? 0.85 : 0.4), delay)
  }

  private oiiii(voices: number, length: number): void {
    if (this.muted) return
    const ctx = this.ensure()
    const dest = this.crowd ?? ctx.destination
    for (let i = 0; i < voices; i += 1) {
      const start = ctx.currentTime + Math.random() * 0.18
      const dur = length * (0.85 + Math.random() * 0.3)
      const f0 = (300 + Math.random() * 120) * (0.85 + Math.random() * 0.3)
      const osc = ctx.createOscillator()
      const osc2 = ctx.createOscillator()
      const noise = ctx.createBufferSource()
      const noiseGain = ctx.createGain()
      const f1 = ctx.createBiquadFilter()
      const f2 = ctx.createBiquadFilter()
      const f3 = ctx.createBiquadFilter()
      const gain = ctx.createGain()
      const pan = ctx.createStereoPanner()
      osc.type = 'sawtooth'
      osc2.type = 'sawtooth'
      osc.frequency.setValueAtTime(f0, start)
      osc2.frequency.setValueAtTime(f0 * 1.005, start)
      osc.frequency.linearRampToValueAtTime(f0 * 1.12, start + dur * 0.25)
      osc.frequency.linearRampToValueAtTime(f0 * 0.84, start + dur)
      const buffer = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate)
      const data = buffer.getChannelData(0)
      for (let s = 0; s < data.length; s += 1) data[s] = Math.random() * 2 - 1
      noise.buffer = buffer
      noiseGain.gain.value = 0.03
      f1.type = 'bandpass'
      f2.type = 'bandpass'
      f3.type = 'bandpass'
      f1.Q.value = 8
      f2.Q.value = 9
      f3.Q.value = 10
      f1.frequency.setValueAtTime(500, start)
      f2.frequency.setValueAtTime(900, start)
      f3.frequency.setValueAtTime(2500, start)
      f1.frequency.linearRampToValueAtTime(300, start + dur * 0.55)
      f2.frequency.linearRampToValueAtTime(2300, start + dur * 0.55)
      f3.frequency.linearRampToValueAtTime(3000, start + dur * 0.55)
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.linearRampToValueAtTime(0.18 / Math.sqrt(voices), start + 0.04)
      gain.gain.setValueAtTime(0.18 / Math.sqrt(voices), start + dur * 0.7)
      gain.gain.linearRampToValueAtTime(0.0001, start + dur)
      pan.pan.value = Math.random() * 1.6 - 0.8
      osc.connect(f1)
      osc2.connect(f1)
      noise.connect(noiseGain)
      noiseGain.connect(f1)
      f1.connect(f2)
      f2.connect(f3)
      f3.connect(gain)
      gain.connect(pan)
      pan.connect(dest)
      osc.start(start)
      osc2.start(start)
      noise.start(start)
      osc.stop(start + dur + 0.02)
      osc2.stop(start + dur + 0.02)
    }
  }

  private chime(): void {
    this.tone(1318, 0.4, 0)
    this.tone(1760, 0.4, 0.09)
  }

  private koThump(): void {
    if (this.muted) return
    const ctx = this.ensure()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.frequency.setValueAtTime(90, ctx.currentTime)
    osc.frequency.exponentialRampToValueAtTime(40, ctx.currentTime + 0.12)
    gain.gain.setValueAtTime(0.35, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35)
    osc.connect(gain)
    gain.connect(this.sfx ?? ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.36)
  }

  private ching(): void {
    this.tone(3100, 0.08, 0, 'square', 0.04)
    this.tone(4700, 0.12, 0.08, 'triangle', 0.03)
  }

  private tone(freq: number, duration: number, delay: number, type: OscillatorType = 'triangle', volume = 0.08): void {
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
    gain.connect(this.sfx ?? ctx.destination)
    osc.start(start)
    osc.stop(start + duration + 0.02)
  }

  private play(url: string, gainValue: number, rate = 1): void {
    if (this.muted) return
    const buffer = this.buffers.get(url)
    if (!buffer) return
    const ctx = this.ensure()
    const src = ctx.createBufferSource()
    const gain = ctx.createGain()
    src.buffer = buffer
    src.playbackRate.value = rate
    gain.gain.value = gainValue
    src.connect(gain)
    gain.connect(this.sfx ?? ctx.destination)
    src.start()
  }

  private async loop(key: string, url: string, gainValue: number, lowpass?: number): Promise<void> {
    if (this.loops.has(key)) return
    const buffer = this.buffers.get(url) ?? (await this.load(url))
    const ctx = this.ensure()
    const src = ctx.createBufferSource()
    const gain = ctx.createGain()
    src.buffer = buffer
    src.loop = true
    gain.gain.value = gainValue
    let filter: BiquadFilterNode | undefined
    if (lowpass) {
      filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = lowpass
      src.connect(filter)
      filter.connect(gain)
    } else {
      src.connect(gain)
    }
    gain.connect(key === 'sarama' ? (this.music ?? ctx.destination) : (this.crowd ?? ctx.destination))
    src.start()
    this.loops.set(key, { src, gain, filter })
  }

  private stopLoop(key: string): void {
    const loop = this.loops.get(key)
    if (!loop) return
    try {
      loop.src.stop()
    } catch {
      /* already stopped */
    }
    this.loops.delete(key)
  }

  private async loadAll(): Promise<void> {
    await Promise.all(Object.values(FILES).map((url) => this.load(url)))
  }

  private async load(url: string): Promise<AudioBuffer> {
    const cached = this.buffers.get(url)
    if (cached) return cached
    const ctx = this.ensure()
    const response = await fetch(url)
    const data = await response.arrayBuffer()
    const buffer = await ctx.decodeAudioData(data.slice(0))
    this.buffers.set(url, buffer)
    return buffer
  }

  private applyMute(): void {
    if (!this.master) return
    this.master.gain.setTargetAtTime(this.muted ? 0 : 1, this.ensure().currentTime, 0.02)
  }

  private ensure(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.master = this.ctx.createGain()
      this.music = this.ctx.createGain()
      this.crowd = this.ctx.createGain()
      this.sfx = this.ctx.createGain()
      const limiter = this.ctx.createDynamicsCompressor()
      limiter.threshold.value = -1
      limiter.ratio.value = 12
      this.music.connect(this.master)
      this.crowd.connect(this.master)
      this.sfx.connect(this.master)
      this.master.connect(limiter)
      limiter.connect(this.ctx.destination)
      this.applyMute()
    }
    return this.ctx
  }
}

function multiplierVoices(multiplier: number): number {
  if (multiplier >= 10) return 16 + Math.floor(Math.random() * 9)
  if (multiplier >= 5) return 10 + Math.floor(Math.random() * 7)
  if (multiplier >= 2) return 6 + Math.floor(Math.random() * 5)
  return 3 + Math.floor(Math.random() * 3)
}

export function saramaRateFor(multiplier: number): number {
  if (multiplier >= 10) return 1.25
  if (multiplier >= 5) return 1.16
  if (multiplier >= 2) return 1.08
  return 1
}
