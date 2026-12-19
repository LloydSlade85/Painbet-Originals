import { RTP_PRESETS, type RtpPreset } from '../rgs/types.ts'
import { generateFloats, hashServerSeed, randomHex } from '../rgs/provablyFair.ts'
import { formatCoin, clampBet } from './format.ts'
import { hrefForRoute } from './gameUrl.ts'
import { publicUrl } from './publicUrl.ts'
import { MuayThaiAudio } from '../games/muayThai/audio.ts'
import {
  MUAY_COUNTDOWN_MS,
  MUAY_KO_IMPACT_MS,
  crashPointFromFloat,
  crashTone,
  crashWinChance,
  formatMuayMult,
} from '../games/muayThai/math.ts'
import { MuayThaiEngine } from '../games/muayThai/state.ts'

const LIMITS = { min: 0.1, max: 5000 }

export async function bootMuayThai(root: HTMLElement): Promise<void> {
  document.title = 'Pain.bet Originals — Muay Thai'
  const audio = new MuayThaiAudio()
  const engine = new MuayThaiEngine()
  let rtp: RtpPreset = 99
  let balance = 10000
  let serverSeed = randomHex(32)
  let hashed = await hashServerSeed(serverSeed)
  let clientSeed = randomHex(8)
  let nonce = 0
  let previousSeed: string | null = null
  let raf = 0
  let starting = false
  let reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  root.innerHTML = `
    <div class="app-shell muay-shell">
      <header class="topbar">
        <div class="brand-group">
          <a class="brand-home" href="${hrefForRoute('lobby')}" title="All Originals">
            <img src="${publicUrl('assets/img/painbet_logo.svg')}" alt="Pain.bet" class="brand-logo" />
          </a>
          <a class="hub-back" href="${hrefForRoute('lobby')}">← HUB</a>
          <div class="brand-title-wrap">
            <span class="brand-game">MUAY THAI</span>
            <span class="brand-tag">ORIGINALS</span>
          </div>
        </div>
        <div class="hud-right">
          <button type="button" class="balance-pill" id="btn-balance" title="Demo balance — tap to refill">
            <span class="coin-icon">COIN</span>
            <span id="balance-value">${formatCoin(balance)}</span>
          </button>
          <span class="house-edge-pill" id="rtp-badge">RTP 99%</span>
          <button type="button" class="btn icon-btn" id="btn-audio" title="Mute toggle" aria-label="Mute toggle">🔇</button>
          <button type="button" class="btn icon-btn" id="btn-fair" title="Provably Fair" aria-label="Provably Fair">PF</button>
        </div>
      </header>

      <div class="muay-toolbar">
        <div class="muay-history" id="muay-history"><span class="history-empty">No fights yet</span></div>
        <button type="button" class="btn muay-start" id="btn-start-fight">START FIGHT</button>
      </div>

      <section class="muay-stage is-idle" id="muay-stage">
        <img class="muay-poster" id="muay-poster" src="${publicUrl('muay-thai/fight-poster.webp')}" alt="" />
        <video class="muay-video is-on" id="muay-fight" muted loop playsinline preload="auto"></video>
        <video class="muay-video" id="muay-ko" muted playsinline preload="auto"></video>
        <div class="muay-flash" id="muay-flash"></div>
        <div class="muay-overlay">
          <div class="muay-status" id="muay-status">NEXT FIGHT IN 4.0s</div>
          <div class="muay-mult" id="muay-mult">1.00x</div>
          <div class="muay-sub hidden" id="muay-sub">DOCTOR ON RING</div>
        </div>
      </section>

      <section class="muay-bets">
        ${[1, 2].map((id) => `
          <article class="muay-bet" data-slot="${id}">
            <div class="muay-bet-head">
              <strong>BET ${id}</strong>
              <label>AUTO <input data-auto="${id}" type="number" min="1.01" step="0.01" placeholder="off" /></label>
            </div>
            <div class="input-row">
              <div class="input-box">
                <span class="input-prefix">◉</span>
                <input data-amount="${id}" type="number" min="0.1" step="0.1" value="10.00" />
              </div>
            </div>
            <div class="preset-row">
              <button type="button" class="btn btn-mini" data-half="${id}">½</button>
              <button type="button" class="btn btn-mini" data-double="${id}">2×</button>
              <button type="button" class="btn btn-preset" data-max="${id}">MAX</button>
              <button type="button" class="btn btn-preset" data-chip="${id}" data-bet="10">10</button>
              <button type="button" class="btn btn-preset" data-chip="${id}" data-bet="50">50</button>
            </div>
            <button type="button" class="btn btn-primary muay-action" data-action="${id}">BET</button>
          </article>
        `).join('')}
      </section>
      <p class="status-line" id="muay-line">Demo fight · HMAC-SHA256 crash point committed before the bell</p>
    </div>

    <div class="overlay hidden" id="fair-modal">
      <div class="modal-card">
        <div class="modal-head">
          <h2>Provably Fair</h2>
          <button type="button" class="btn btn-mini" id="btn-close-fair">✕</button>
        </div>
        <div class="modal-body">
          <p class="modal-desc">Crash point = floor(100 × RTP / (1 − U)) / 100 from HMAC-SHA256(serverSeed, clientSeed:nonce:0). Hashed seed is shown before the fight and revealed on rotate.</p>
          <div class="rtp-grid" id="rtp-grid"></div>
          <div class="fair-field"><label>Active server seed hash</label><input id="pf-hash" readonly /></div>
          <div class="fair-row">
            <div class="fair-field"><label>Client seed</label><input id="pf-client" /></div>
            <div class="fair-field fair-nonce"><label>Nonce</label><input id="pf-nonce" readonly /></div>
          </div>
          <div class="fair-actions">
            <button type="button" class="btn btn-chip" id="btn-save-client">Update client seed</button>
            <button type="button" class="btn btn-primary" id="btn-rotate">Rotate &amp; reveal</button>
          </div>
          <div class="fair-revealed hidden" id="pf-revealed">
            <div class="fair-rev-title">Previous server seed</div>
            <code id="pf-prev-seed"></code>
          </div>
          <div class="fair-field"><label>Verify server seed</label><input id="vf-server" placeholder="Revealed server seed" /></div>
          <div class="fair-row">
            <div class="fair-field"><label>Client seed</label><input id="vf-client" /></div>
            <div class="fair-field fair-nonce"><label>Nonce</label><input id="vf-nonce" type="number" value="0" /></div>
          </div>
          <button type="button" class="btn btn-chip" id="btn-verify">Verify round</button>
          <div class="fair-audit" id="vf-result">Enter a revealed seed to verify a crash point.</div>
        </div>
      </div>
    </div>
  `

  const $ = <T extends HTMLElement>(id: string) => root.querySelector(`#${id}`) as T
  const fight = $<HTMLVideoElement>('muay-fight')
  const ko = $<HTMLVideoElement>('muay-ko')
  fight.src = publicUrl('muay-thai/fight.mp4')
  ko.src = publicUrl('muay-thai/ko-stretcher.mp4')
  ko.currentTime = 0
  if (!reduced) void fight.play().catch(() => undefined)

  const paintBalance = () => {
    $('balance-value').textContent = formatCoin(balance)
  }
  const paintFair = () => {
    $<HTMLInputElement>('pf-hash').value = hashed
    $<HTMLInputElement>('pf-client').value = clientSeed
    $<HTMLInputElement>('pf-nonce').value = String(nonce)
    if (previousSeed) {
      $('pf-revealed').classList.remove('hidden')
      $('pf-prev-seed').textContent = previousSeed
    }
  }
  const paintRtp = () => {
    $('rtp-grid').innerHTML = RTP_PRESETS.map(
      (value) => `<button type="button" class="btn rtp-btn ${rtp === value ? 'active' : ''}" data-rtp="${value}">${value}%</button>`,
    ).join('')
    $('rtp-badge').textContent = `RTP ${rtp}%`
  }
  const paintHistory = () => {
    const el = $('muay-history')
    if (engine.history.length === 0) {
      el.innerHTML = '<span class="history-empty">No fights yet</span>'
      return
    }
    el.innerHTML = engine.history
      .map((value) => `<span class="hist-pill muay-pill ${crashTone(value)}">${formatMuayMult(value)}</span>`)
      .join('')
  }
  const slotAmount = (id: 1 | 2) =>
    clampBet(Number((root.querySelector(`[data-amount="${id}"]`) as HTMLInputElement).value), LIMITS.min, LIMITS.max, Math.max(balance, LIMITS.min))
  const slotAuto = (id: 1 | 2) => {
    const raw = Number((root.querySelector(`[data-auto="${id}"]`) as HTMLInputElement).value)
    return Number.isFinite(raw) && raw >= 1.01 ? Math.floor(raw * 100) / 100 : null
  }
  const paintSlots = () => {
    for (const slot of engine.slots) {
      const btn = root.querySelector(`[data-action="${slot.id}"]`) as HTMLButtonElement
      if (slot.status === 'live') {
        btn.textContent = `CASH OUT ${formatCoin(slot.amount * engine.multiplier)}`
        btn.classList.add('is-cash')
      } else if (slot.status === 'queued') {
        btn.textContent = engine.phase === 'waiting' ? 'CANCEL' : 'QUEUED'
        btn.classList.remove('is-cash')
      } else if (slot.status === 'cashed') {
        btn.textContent = `CASHED ${formatMuayMult(slot.cashedAt ?? 1)}`
        btn.classList.remove('is-cash')
      } else {
        btn.textContent = 'BET'
        btn.classList.remove('is-cash')
      }
    }
  }
  const waitForPaintedFrame = (video: HTMLVideoElement) =>
    new Promise<void>((resolve) => {
      let done = false
      const finish = () => {
        if (done) return
        done = true
        resolve()
      }
      const framed = video as HTMLVideoElement & {
        requestVideoFrameCallback?: (cb: () => void) => number
      }
      if (framed.requestVideoFrameCallback) framed.requestVideoFrameCallback(() => finish())
      const onReady = () => {
        if (video.readyState >= 2) finish()
      }
      video.addEventListener('loadeddata', onReady, { once: true })
      video.addEventListener('playing', onReady, { once: true })
      window.setTimeout(finish, 280)
    })

  const cutTo = async (incoming: HTMLVideoElement, outgoing: HTMLVideoElement, restart: boolean) => {
    outgoing.classList.add('is-on')
    incoming.classList.remove('is-on')
    incoming.style.zIndex = '3'
    outgoing.style.zIndex = '2'
    if (restart) incoming.currentTime = 0
    if (!reduced) await incoming.play().catch(() => undefined)
    await waitForPaintedFrame(incoming)
    incoming.classList.add('is-on')
    outgoing.classList.remove('is-on')
    outgoing.pause()
    incoming.style.zIndex = ''
    outgoing.style.zIndex = ''
  }

  const showFight = async (fromStart: boolean) => {
    $('muay-stage').classList.toggle('is-idle', engine.phase === 'waiting')
    if (fromStart) {
      fight.pause()
      fight.currentTime = 0
    }
    await cutTo(fight, ko, fromStart)
    ko.currentTime = 0
  }
  const showKo = async () => {
    fight.pause()
    $('muay-stage').classList.remove('is-idle')
    await cutTo(ko, fight, true)
  }

  const unlockAudio = async () => {
    await audio.unlock()
    $('btn-audio').textContent = audio.muted ? '🔇' : '🔊'
    if (engine.phase === 'waiting') await audio.setIdle()
  }

  const nextCrash = async () => {
    const floats = await generateFloats({ serverSeed, clientSeed, nonce, count: 1 })
    return crashPointFromFloat(floats[0] ?? 0, rtp)
  }

  const beginWaiting = () => {
    engine.beginWaiting(performance.now(), MUAY_COUNTDOWN_MS)
    void showFight(true)
    void audio.setIdle()
    $('muay-status').textContent = `NEXT FIGHT IN ${(MUAY_COUNTDOWN_MS / 1000).toFixed(1)}s`
    $('muay-mult').textContent = '1.00x'
    $('muay-mult').className = 'muay-mult'
    $('muay-sub').classList.add('hidden')
    $('btn-start-fight').classList.remove('hidden')
    paintSlots()
  }

  const startFight = async () => {
    if (engine.phase !== 'waiting' || starting) return
    starting = true
    try {
      const crashPoint = await nextCrash()
      engine.startFight(performance.now(), crashPoint, nonce)
      nonce += 1
      paintFair()
      $('btn-start-fight').classList.add('hidden')
      $('muay-status').textContent = 'FIGHT'
      $('muay-stage').classList.remove('is-idle')
      if (fight.paused && !reduced) void fight.play().catch(() => undefined)
      void audio.startRound()
      paintSlots()
    } finally {
      starting = false
    }
  }

  const settleCrash = () => {
    fight.pause()
    audio.crash()
    const stage = $('muay-stage')
    stage.classList.add('is-impact')
    $('muay-flash').classList.add('is-on')
    $('muay-status').textContent = `KO! ${formatMuayMult(engine.multiplier)}`
    $('muay-mult').textContent = formatMuayMult(engine.multiplier)
    $('muay-mult').className = 'muay-mult ko'
    $('muay-sub').classList.remove('hidden')
    paintHistory()
    paintSlots()
    $('muay-line').textContent = `KO at ${formatMuayMult(engine.multiplier)} · nonce ${engine.nonce}`
    window.setTimeout(() => {
      void showKo()
    }, MUAY_KO_IMPACT_MS)
    window.setTimeout(() => {
      stage.classList.remove('is-impact')
      $('muay-flash').classList.remove('is-on')
    }, 220)
  }

  const loop = (now: number) => {
    if (engine.phase === 'waiting') {
      engine.tick(now)
      $('muay-status').textContent = `NEXT FIGHT IN ${(engine.countdownMs / 1000).toFixed(1)}s`
      if (engine.countdownMs <= 0) void startFight()
    } else if (engine.phase === 'running') {
      const result = engine.tick(now)
      const multEl = $('muay-mult')
      multEl.textContent = formatMuayMult(engine.multiplier)
      multEl.className = `muay-mult ${engine.multiplier >= 10 ? 'hot' : engine.multiplier >= 2 ? 'gold' : ''}`
      audio.setClimb(engine.multiplier, fight.currentTime)
      for (const id of result.autoCashed) {
        const slot = engine.slots[id - 1]
        balance = Math.round((balance + slot.payout) * 100) / 100
        audio.cashout()
      }
      if (result.autoCashed.length) paintBalance()
      paintSlots()
      if (result.crashed) settleCrash()
    } else if (engine.phase === 'crashed') {
      const done = engine.tick(now)
      if (done.crashed) beginWaiting()
    }
    raf = requestAnimationFrame(loop)
  }

  root.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await unlockAudio()
      const id = Number(btn.dataset.action) as 1 | 2
      const slot = engine.slots[id - 1]
      if (slot.status === 'live') {
        const payout = engine.cashOut(id)
        if (payout > 0) {
          balance = Math.round((balance + payout) * 100) / 100
          paintBalance()
          audio.cashout()
          $('muay-line').textContent = `Cashed ${formatCoin(payout)} at ${formatMuayMult(slot.cashedAt ?? 1)}`
        }
        paintSlots()
        return
      }
      if (slot.status === 'queued' && engine.phase === 'waiting') {
        engine.cancelBet(id)
        balance = Math.round((balance + slot.amount) * 100) / 100
        paintBalance()
        paintSlots()
        return
      }
      if (slot.status === 'queued') return
      const amount = slotAmount(id)
      if (balance < amount) {
        $('muay-line').textContent = 'Not enough COIN — tap the balance pill to refill.'
        return
      }
      balance = Math.round((balance - amount) * 100) / 100
      engine.queueBet(id, amount, slotAuto(id))
      if (engine.phase === 'running') engine.slots[id - 1].status = 'queued'
      paintBalance()
      paintSlots()
    })
  })

  root.querySelectorAll<HTMLButtonElement>('[data-half]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.half) as 1 | 2
      const input = root.querySelector(`[data-amount="${id}"]`) as HTMLInputElement
      input.value = Math.max(LIMITS.min, Number(input.value) / 2).toFixed(2)
    })
  })
  root.querySelectorAll<HTMLButtonElement>('[data-double]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.double) as 1 | 2
      const input = root.querySelector(`[data-amount="${id}"]`) as HTMLInputElement
      input.value = Math.min(LIMITS.max, Number(input.value) * 2).toFixed(2)
    })
  })
  root.querySelectorAll<HTMLButtonElement>('[data-max]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.max) as 1 | 2
      ;(root.querySelector(`[data-amount="${id}"]`) as HTMLInputElement).value = Math.min(LIMITS.max, balance).toFixed(2)
    })
  })
  root.querySelectorAll<HTMLButtonElement>('[data-chip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.chip) as 1 | 2
      ;(root.querySelector(`[data-amount="${id}"]`) as HTMLInputElement).value = Number(btn.dataset.bet).toFixed(2)
    })
  })

  $('btn-start-fight').addEventListener('click', async () => {
    await unlockAudio()
    await startFight()
  })
  $('btn-balance').addEventListener('click', () => {
    balance += 10000
    paintBalance()
  })
  $('btn-audio').addEventListener('click', async () => {
    if (!audio.muted && audio) {
      audio.setMuted(true)
      $('btn-audio').textContent = '🔇'
      return
    }
    await unlockAudio()
  })
  $('btn-fair').addEventListener('click', () => {
    paintFair()
    paintRtp()
    $('fair-modal').classList.remove('hidden')
  })
  $('btn-close-fair').addEventListener('click', () => $('fair-modal').classList.add('hidden'))
  $('rtp-grid').addEventListener('click', (event) => {
    const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-rtp]')
    if (!btn) return
    rtp = Number(btn.dataset.rtp) as RtpPreset
    paintRtp()
  })
  $('btn-save-client').addEventListener('click', () => {
    const next = $<HTMLInputElement>('pf-client').value.trim()
    if (next.length >= 4) {
      clientSeed = next
      nonce = 0
      paintFair()
    }
  })
  $('btn-rotate').addEventListener('click', async () => {
    previousSeed = serverSeed
    serverSeed = randomHex(32)
    hashed = await hashServerSeed(serverSeed)
    nonce = 0
    paintFair()
    $<HTMLInputElement>('vf-server').value = previousSeed
    $<HTMLInputElement>('vf-client').value = clientSeed
  })
  $('btn-verify').addEventListener('click', async () => {
    const floats = await generateFloats({
      serverSeed: $<HTMLInputElement>('vf-server').value.trim(),
      clientSeed: $<HTMLInputElement>('vf-client').value.trim(),
      nonce: Number($<HTMLInputElement>('vf-nonce').value),
      count: 1,
    })
    const point = crashPointFromFloat(floats[0] ?? 0, rtp)
    $('vf-result').textContent = `Verified crash ${formatMuayMult(point)} · U ${Number(floats[0] ?? 0).toFixed(6)} · RTP ${rtp}% · cash ${crashWinChance(2, rtp).toFixed(2)}% at 2.00x`
  })

  paintBalance()
  paintFair()
  paintRtp()
  paintHistory()
  void showFight(true)
  beginWaiting()
  raf = requestAnimationFrame(loop)
  window.addEventListener('beforeunload', () => {
    cancelAnimationFrame(raf)
    audio.destroy()
  })
}
