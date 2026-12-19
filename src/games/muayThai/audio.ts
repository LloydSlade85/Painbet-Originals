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

export function oiiiiVoiceCount(multiplier: number): number {
  if (multiplier >= 10) return 8
  if (multiplier >= 5) return 6
  if (multiplier >= 2) return 5
  return 3
}

export function saramaRateFor(multiplier: number): number {
  if (multiplier >= 10) return 1.25
  if (multiplier >= 5) return 1.16
  if (multiplier >= 2) return 1.08
  return 1
}

export class MuayThaiAudio {
  muted = true
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private music: GainNode | null = null
  private crowd: GainNode | null = null
  private sfx: GainNode | null = null
  private crowdFilter: BiquadFilterNode | null = null
  private reverb: ConvolverNode | null = null
  private buffers = new Map<string, AudioBuffer>()
  private loops = new Map<string, { src: AudioBufferSourceNode; gain: GainNode; filter?: BiquadFilterNode }>()
  private timers = new Set<number>()
  private voices: AudioScheduledSourceNode[] = []
  private unlocked = false
  private lastBeat = -1
  private lastMilestone = 0
  private roundLive = false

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
    this.roundLive = false
    this.cancelRoundAudio()
    this.stopLoop('sarama')
    this.stopLoop('crowd')
    await this.loop('buzz', FILES.buzz, db(-24), 3000)
    await this.loop('entrance', FILES.entrance, db(-30))
  }

  async startRound(): Promise<void> {
    if (!this.unlocked) return
    this.cancelRoundAudio()
    this.roundLive = true
    this.stopLoop('entrance')
    this.play(FILES.bell, db(-6))
    const buzz = this.loops.get('buzz')
    if (buzz) {
      buzz.gain.gain.setTargetAtTime(db(-30), this.ensure().currentTime, 0.05)
      this.later(1000, () => buzz.gain.gain.setTargetAtTime(db(-24), this.ensure().currentTime, 0.2))
    }
    await this.loop('sarama', FILES.sarama, 0.0001)
    const sarama = this.loops.get('sarama')
    if (sarama) sarama.gain.gain.setTargetAtTime(db(-16), this.ensure().currentTime, 0.25)
    await this.loop('crowd', FILES.crowd, db(-20), 8000)
    this.lastBeat = -1
    this.lastMilestone = 0
  }

  setClimb(multiplier: number, fightTime = 0): void {
    if (!this.unlocked || this.muted || !this.roundLive) return
    const ctx = this.ensure()
    const sarama = this.loops.get('sarama')
    const crowd = this.loops.get('crowd')
    const rate = saramaRateFor(multiplier)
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
    const beatGap = multiplier >= 10 ? 0.42 : multiplier >= 5 ? 0.5 : multiplier >= 2 ? 0.62 : 0.78
    const beat = Math.floor(Math.max(0, fightTime) / beatGap)
    if (beat !== this.lastBeat) {
      this.lastBeat = beat
      this.strike(multiplier)
    }
    if (
      (multiplier >= 5 && this.lastMilestone < 5) ||
      (multiplier >= 7.5 && this.lastMilestone < 7.5) ||
      (multiplier >= 10 && this.lastMilestone < 10)
    ) {
      this.lastMilestone = multiplier >= 10 ? 10 : multiplier >= 7.5 ? 7.5 : 5
      this.ching()
    }
  }

  cashout(): void {
    if (!this.unlocked || !this.roundLive) return
    const ctx = this.ensure()
    const sarama = this.loops.get('sarama')
    if (sarama) {
      const current = sarama.gain.gain.value
      sarama.gain.gain.setTargetAtTime(current * db(-8), ctx.currentTime, 0.05)
      this.later(150, () => sarama.gain.gain.setTargetAtTime(current, ctx.currentTime, 0.12))
    }
    this.play(FILES.cheer, db(-6))
    this.chime()
    this.oiiii(4, 0.42)
  }

  crash(): void {
    if (!this.unlocked) return
    this.roundLive = false
    this.cancelRoundAudio()
    const ctx = this.ensure()
    const sarama = this.loops.get('sarama')
    if (sarama) sarama.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.03)
    this.play(FILES.kick, 1, 0.85)
    this.koThump()
    this.later(120, () => this.play(FILES.gasp, db(-4)))
    this.later(900, () => this.play(FILES.triple, db(-6)))
    this.later(1600, () => {
      this.stopLoop('sarama')
      this.stopLoop('crowd')
    })
  }

  destroy(): void {
    this.cancelRoundAudio()
    for (const key of [...this.loops.keys()]) this.stopLoop(key)
    void this.ctx?.close()
    this.ctx = null
  }

  private strike(multiplier: number): void {
    if (!this.roundLive) return
    const strength = multiplier >= 5 ? db(-8) : db(-14)
    this.play(FILES.kick, strength, 0.9 + Math.random() * 0.2)
    const delay = 80 + Math.random() * 100
    this.later(delay, () => {
      if (!this.roundLive) return
      this.oiiii(oiiiiVoiceCount(multiplier), multiplier >= 5 ? 0.72 : 0.38)
    })
  }

  private oiiii(voices: number, length: number): void {
    if (this.muted || !this.ctx) return
    const ctx = this.ensure()
    const dest = this.crowdFilter ?? this.crowd ?? ctx.destination
    const count = Math.min(8, Math.max(3, voices))
    for (let i = 0; i < count; i += 1) {
      const start = ctx.currentTime + Math.random() * 0.16
      const dur = length * (0.9 + Math.random() * 0.25)
      const f0 = (220 + Math.random() * 90) * (0.92 + Math.random() * 0.16)
      const tri = ctx.createOscillator()
      const saw = ctx.createOscillator()
      const sawGain = ctx.createGain()
      const noise = ctx.createBufferSource()
      const noiseFilter = ctx.createBiquadFilter()
      const noiseGain = ctx.createGain()
      const f1 = ctx.createBiquadFilter()
      const f2 = ctx.createBiquadFilter()
      const f3 = ctx.createBiquadFilter()
      const lowpass = ctx.createBiquadFilter()
      const gain = ctx.createGain()
      const pan = ctx.createStereoPanner()
      tri.type = 'triangle'
      saw.type = 'sawtooth'
      sawGain.gain.value = 0.18
      tri.frequency.setValueAtTime(f0, start)
      saw.frequency.setValueAtTime(f0 * 1.003, start)
      tri.frequency.linearRampToValueAtTime(f0 * 1.08, start + dur * 0.25)
      tri.frequency.linearRampToValueAtTime(f0 * 0.9, start + dur)
      noise.buffer = this.pinkNoise(dur)
      noiseFilter.type = 'bandpass'
      noiseFilter.frequency.value = 1400
      noiseFilter.Q.value = 0.7
      noiseGain.gain.value = 0.045
      f1.type = 'bandpass'
      f2.type = 'bandpass'
      f3.type = 'bandpass'
      f1.Q.value = 6
      f2.Q.value = 7
      f3.Q.value = 6
      f1.frequency.setValueAtTime(500, start)
      f2.frequency.setValueAtTime(900, start)
      f3.frequency.setValueAtTime(2200, start)
      f1.frequency.linearRampToValueAtTime(320, start + dur * 0.55)
      f2.frequency.linearRampToValueAtTime(2100, start + dur * 0.55)
      f3.frequency.linearRampToValueAtTime(2600, start + dur * 0.55)
      lowpass.type = 'lowpass'
      lowpass.frequency.value = 2200
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.linearRampToValueAtTime(0.11 / Math.sqrt(count), start + 0.05)
      gain.gain.setValueAtTime(0.11 / Math.sqrt(count), start + dur * 0.68)
      gain.gain.linearRampToValueAtTime(0.0001, start + dur)
      pan.pan.value = Math.random() * 1.4 - 0.7
      tri.connect(f1)
      saw.connect(sawGain)
      sawGain.connect(f1)
      noise.connect(noiseFilter)
      noiseFilter.connect(noiseGain)
      noiseGain.connect(f1)
      f1.connect(f2)
      f2.connect(f3)
      f3.connect(lowpass)
      lowpass.connect(gain)
      gain.connect(pan)
      pan.connect(dest)
      if (this.reverb) pan.connect(this.reverb)
      tri.start(start)
      saw.start(start)
      noise.start(start)
      tri.stop(start + dur + 0.02)
      saw.stop(start + dur + 0.02)
      noise.stop(start + dur + 0.02)
      this.voices.push(tri, saw, noise)
    }
  }

  private pinkNoise(duration: number): AudioBuffer {
    const ctx = this.ensure()
    const buffer = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * duration)), ctx.sampleRate)
    const data = buffer.getChannelData(0)
    let b0 = 0
    let b1 = 0
    let b2 = 0
    for (let i = 0; i < data.length; i += 1) {
      const white = Math.random() * 2 - 1
      b0 = 0.99765 * b0 + white * 0.099046
      b1 = 0.963 * b1 + white * 0.2965164
      b2 = 0.57 * b2 + white * 1.0526913
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.12
    }
    return buffer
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
    this.voices.push(osc)
  }

  private ching(): void {
    this.tone(3100, 0.08, 0, 'triangle', 0.03)
    this.tone(4700, 0.12, 0.08, 'triangle', 0.025)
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
    this.voices.push(osc)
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
    this.voices.push(src)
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

  private later(ms: number, fn: () => void): void {
    const id = window.setTimeout(() => {
      this.timers.delete(id)
      fn()
    }, ms)
    this.timers.add(id)
  }

  private cancelRoundAudio(): void {
    for (const id of this.timers) window.clearTimeout(id)
    this.timers.clear()
    for (const node of this.voices) {
      try {
        node.stop()
      } catch {
        /* already stopped */
      }
    }
    this.voices = []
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
      this.crowdFilter = this.ctx.createBiquadFilter()
      this.crowdFilter.type = 'highpass'
      this.crowdFilter.frequency.value = 180
      this.reverb = this.ctx.createConvolver()
      this.reverb.buffer = this.impulse(1.4)
      const wet = this.ctx.createGain()
      wet.gain.value = 0.22
      const limiter = this.ctx.createDynamicsCompressor()
      limiter.threshold.value = -1
      limiter.ratio.value = 12
      this.music.connect(this.master)
      this.crowd.connect(this.crowdFilter)
      this.crowdFilter.connect(this.master)
      this.sfx.connect(this.master)
      this.reverb.connect(wet)
      wet.connect(this.master)
      this.master.connect(limiter)
      limiter.connect(this.ctx.destination)
      this.applyMute()
    }
    return this.ctx
  }

  private impulse(seconds: number): AudioBuffer {
    const ctx = this.ctx as AudioContext
    const length = Math.floor(ctx.sampleRate * seconds)
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
    for (let channel = 0; channel < 2; channel += 1) {
      const data = buffer.getChannelData(channel)
      for (let i = 0; i < length; i += 1) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2
      }
    }
    return buffer
  }
}
