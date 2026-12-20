import { RTP_PRESETS, type RtpPreset } from '../rgs/types.ts'
import { hashServerSeed, randomHex } from '../rgs/provablyFair.ts'
import { formatCoin, clampBet } from './format.ts'
import { hrefForRoute } from './gameUrl.ts'
import { publicUrl } from './publicUrl.ts'
import { MuayThaiAudio } from '../games/muayThai/audio.ts'
import {
  MUAY_COUNTDOWN_MS,
  MUAY_KO_BLOW_FALLBACK_MS,
  MUAY_MAX_WIN,

  crashTone,
  crashWinChance,
  formatMuayMult,
  payoutFor,
  fighterLabel,
  winnerMultiplier,
  type MuayFighter,
} from '../games/muayThai/math.ts'
import {
  MUAY_SCENES,
  MUAY_SCENE_ORDER,
  fightSceneFor,
  koSceneFor,
  stretcherSceneFor,
  type MuaySceneId,
} from '../games/muayThai/scenes.ts'
import { WinnerBet, drawRoundOutcome, fairnessLocked } from '../games/muayThai/winner.ts'
import { MuayThaiEngine } from '../games/muayThai/state.ts'

const LIMITS = { min: 0.1, max: 5000, maxWin: MUAY_MAX_WIN }

export async function bootMuayThai(root: HTMLElement): Promise<void> {
  document.title = 'Pain.bet Originals — Muay Thai'
  const audio = new MuayThaiAudio()
  const engine = new MuayThaiEngine()
  const winnerBet = new WinnerBet()
  let winnerPick: MuayFighter = 'red'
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
        <img class="muay-poster" id="muay-poster" src="${MUAY_SCENES.staredown.poster}" alt="" />
        <video class="muay-video" data-pool="0" data-scene="" muted playsinline webkit-playsinline preload="auto"></video>
        <video class="muay-video" data-pool="1" data-scene="" muted playsinline webkit-playsinline preload="auto"></video>
        <video class="muay-video" data-pool="2" data-scene="" muted playsinline webkit-playsinline preload="auto"></video>
        <div class="muay-flash" id="muay-flash"></div>
        <div class="muay-overlay">
          <div class="muay-status" id="muay-status">NEXT FIGHT IN 4.0s</div>
          <div class="muay-mult" id="muay-mult">1.00x</div>
          <div class="muay-sub hidden" id="muay-sub">DOCTOR ON RING</div>
        <div class="muay-winner-banner hidden" id="muay-winner-banner"></div>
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
      <section class="muay-winner" id="muay-winner" aria-label="Winner bet">
        <div class="muay-winner-head">
          <strong>WINNER BET</strong>
          <span class="muay-winner-pays" id="winner-pays">PAYS ${winnerMultiplier(rtp).toFixed(2)}x</span>
        </div>
        <div class="muay-winner-picks" role="group" aria-label="Pick the winner">
          <button type="button" class="muay-pick is-red" data-pick="red" aria-pressed="true"><span class="muay-pick-dot"></span>RED WINS</button>
          <button type="button" class="muay-pick is-green" data-pick="green" aria-pressed="false"><span class="muay-pick-dot"></span>GREEN WINS</button>
        </div>
        <div class="input-box muay-winner-amount">
          <span class="input-prefix">◉</span>
          <input id="winner-amount" type="number" min="0.1" step="0.1" value="10.00" aria-label="Winner bet amount" />
        </div>
        <button type="button" class="btn muay-winner-action" id="btn-winner">BET WINNER</button>
        <div class="muay-winner-status" id="winner-status">Pick a fighter before the bell</div>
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
          <p class="modal-desc">Crash point = floor(100 × RTP / (1 − U)) / 100 from HMAC-SHA256(serverSeed, clientSeed:nonce:0). Fight winner comes from a separate float V = HMAC-SHA256(serverSeed, clientSeed:nonce:1): RED wins if V &lt; 0.5, otherwise GREEN. Both are fixed by the hashed seed before the bell. Hashed seed is shown before the fight and revealed on rotate.</p>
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
  // Preload all 7 poster images so scene posters swap instantly underneath the video layer.
  const preloadedPosters = MUAY_SCENE_ORDER.map((id) => {
    const img = new Image()
    img.src = MUAY_SCENES[id].poster
    return img
  })
  void preloadedPosters

  // Use a 3-slot video pool (active + up to 2 preloaded upcoming scenes) so mobile Safari
  // never exhausts hardware decoders or starves bandwidth with 7 concurrent preload="auto" videos.
  const videoPool = Array.from(root.querySelectorAll<HTMLVideoElement>('video.muay-video'))
  for (const video of videoPool) {
    video.muted = true
    video.defaultMuted = true
    video.playsInline = true
  }
  let activeScene: MuaySceneId = 'staredown'
  let activeSlot: HTMLVideoElement | null = null
  let cutToken = 0
  let onActiveEnded: (() => void) | null = null
  let pendingRevealCleanup: (() => void) | null = null

  for (const video of videoPool) {
    video.addEventListener('ended', () => {
      if (video === activeSlot && onActiveEnded) {
        const fn = onActiveEnded
        onActiveEnded = null
        fn()
      }
    })
  }

  const findSlot = (id: MuaySceneId): HTMLVideoElement | null =>
    videoPool.find((v) => v.dataset.scene === id) ?? null

  const pickSlot = (id: MuaySceneId, protectedIds: MuaySceneId[] = []): HTMLVideoElement => {
    const existing = findSlot(id)
    if (existing) return existing
    const empty = videoPool.find((v) => !v.dataset.scene)
    if (empty) return empty
    const reusable = videoPool.find(
      (v) => v !== activeSlot && !protectedIds.includes(v.dataset.scene as MuaySceneId),
    )
    if (reusable) return reusable
    return videoPool.find((v) => v !== activeSlot) ?? videoPool[0]
  }

  const loadSlot = (slot: HTMLVideoElement, id: MuaySceneId): HTMLVideoElement => {
    const scene = MUAY_SCENES[id]
    if (slot.dataset.scene === id && slot.getAttribute('src') === scene.video) {
      slot.loop = scene.loop
      return slot
    }
    slot.pause()
    slot.classList.remove('is-on')
    slot.dataset.scene = id
    slot.loop = scene.loop
    slot.poster = scene.poster
    slot.src = scene.video
    slot.preload = 'auto'
    slot.load()
    return slot
  }

  const preloadScene = (id: MuaySceneId, protectedIds: MuaySceneId[] = []) => {
    if (reduced) return
    if (findSlot(id)) return
    const slot = pickSlot(id, [activeScene, ...protectedIds])
    if (slot === activeSlot) return
    loadSlot(slot, id)
  }

  const resumeActiveVideo = () => {
    if (!reduced && activeSlot && activeSlot.paused && !activeSlot.ended) {
      void activeSlot.play().catch(() => undefined)
    }
  }
  const sceneTimers = new Set<number>()
  const laterScene = (ms: number, fn: () => void) => {
    const id = window.setTimeout(() => {
      sceneTimers.delete(id)
      fn()
    }, ms)
    sceneTimers.add(id)
  }
  const clearSceneTimers = () => {
    for (const id of sceneTimers) window.clearTimeout(id)
    sceneTimers.clear()
  }

  const winnerAmount = () =>
    clampBet(Number($<HTMLInputElement>('winner-amount').value), LIMITS.min, LIMITS.max, Math.max(balance, LIMITS.min))
  const paintWinner = () => {
    const mult = winnerMultiplier(winnerBet.rtp ?? rtp)
    $('winner-pays').textContent = `PAYS ${mult.toFixed(2)}x`
    const shownPick = winnerBet.pick ?? winnerPick
    root.querySelectorAll<HTMLButtonElement>('[data-pick]').forEach((btn) => {
      const pick = btn.dataset.pick as MuayFighter
      btn.classList.toggle('is-selected', pick === shownPick)
      btn.setAttribute('aria-pressed', String(pick === shownPick))
      btn.disabled = engine.phase !== 'waiting'
      btn.classList.toggle('is-winner', engine.phase === 'crashed' && engine.winner === pick)
    })
    const btn = $<HTMLButtonElement>('btn-winner')
    const amountInput = $<HTMLInputElement>('winner-amount')
    const status = $('winner-status')
    btn.classList.remove('is-cancel', 'is-won', 'is-lost')
    amountInput.disabled = engine.phase !== 'waiting'
    if (winnerBet.status === 'placed') {
      btn.textContent = 'CANCEL'
      btn.disabled = false
      btn.classList.add('is-cancel')
      status.textContent = `${fighterLabel(winnerBet.pick ?? 'red')} · ${formatCoin(winnerBet.amount)} before the bell`
    } else if (winnerBet.status === 'live') {
      btn.textContent = 'LOCKED'
      btn.disabled = true
      status.textContent = `${fighterLabel(winnerBet.pick ?? 'red')} · ${formatCoin(winnerBet.amount)} · locked`
    } else if (winnerBet.status === 'won') {
      btn.textContent = `WON ${formatCoin(winnerBet.payout)}`
      btn.disabled = true
      btn.classList.add('is-won')
      status.textContent = `${fighterLabel(winnerBet.pick ?? 'red')} won · ${mult.toFixed(2)}x`
    } else if (winnerBet.status === 'lost') {
      btn.textContent = 'LOST'
      btn.disabled = true
      btn.classList.add('is-lost')
      status.textContent = `${fighterLabel(engine.winner ?? engine.lastWinner ?? 'red')} won the fight`
    } else if (engine.phase === 'waiting') {
      btn.textContent = 'BET WINNER'
      btn.disabled = false
      status.textContent = 'Pick a fighter before the bell'
    } else {
      btn.textContent = 'NEXT FIGHT'
      btn.disabled = true
      status.textContent = 'Winner bets open before the bell'
    }
  }
  const paintWinnerBanner = (winner: MuayFighter | null) => {
    const banner = $('muay-winner-banner')
    if (!winner) {
      banner.classList.add('hidden')
      banner.textContent = ''
      return
    }
    banner.classList.remove('hidden', 'is-red', 'is-green')
    banner.classList.add(winner === 'red' ? 'is-red' : 'is-green')
    banner.textContent = `${fighterLabel(winner)} WINS`
  }

  const paintBalance = () => {
    $('balance-value').textContent = formatCoin(balance)
  }
  const isFairLocked = () =>
    fairnessLocked({
      phase: engine.phase,
      starting,
      slotStatuses: engine.slots.map((slot) => slot.status),
      winnerStatus: winnerBet.status,
    })

  const paintFair = () => {
    const locked = isFairLocked()
    $<HTMLInputElement>('pf-hash').value = hashed
    const clientInput = $<HTMLInputElement>('pf-client')
    if (document.activeElement !== clientInput) clientInput.value = clientSeed
    clientInput.disabled = locked
    $<HTMLInputElement>('pf-nonce').value = String(nonce)
    $<HTMLButtonElement>('btn-save-client').disabled = locked
    $<HTMLButtonElement>('btn-rotate').disabled = locked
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
        btn.textContent = `CASH OUT ${formatCoin(payoutFor(slot.amount, engine.multiplier, LIMITS.maxWin))}`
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
  const cutToScene = (id: MuaySceneId, restart = true) => {
    cutToken += 1
    const token = cutToken
    onActiveEnded = null
    if (pendingRevealCleanup) {
      pendingRevealCleanup()
      pendingRevealCleanup = null
    }
    activeScene = id
    $('muay-poster').setAttribute('src', MUAY_SCENES[id].poster)
    if (reduced) {
      for (const v of videoPool) {
        v.classList.remove('is-on')
        v.pause()
      }
      activeSlot = null
      return
    }
    const previous = activeSlot
    const incoming = loadSlot(pickSlot(id, [activeScene]), id)
    activeSlot = incoming

    for (const v of videoPool) {
      if (v !== incoming && v !== previous) {
        v.classList.remove('is-on')
        v.pause()
      }
    }

    // Only seek to 0 when the video actually moved past frame 0; seeking at t=0 drops readyState to 1.
    let needsSeek = false
    if (restart && incoming.readyState >= 1 && incoming.currentTime > 0.05) {
      needsSeek = true
      try {
        incoming.currentTime = 0
      } catch {
        needsSeek = false
      }
    }

    const reveal = () => {
      if (token !== cutToken) return
      if (pendingRevealCleanup) {
        pendingRevealCleanup()
        pendingRevealCleanup = null
      }
      incoming.classList.add('is-on')
      if (previous && previous !== incoming) {
        requestAnimationFrame(() => {
          if (previous !== activeSlot) {
            previous.classList.remove('is-on')
            previous.pause()
          }
        })
      }
    }

    if (!needsSeek && incoming.readyState >= 2) {
      reveal()
      void incoming.play().catch(() => undefined)
      return
    }

    // Keep the previous video briefly, then fall back to the new scene's poster if decoding takes >120ms,
    // and only reveal the incoming video once it actually has a decoded frame (readyState >= 2).
    const onReady = () => {
      if (incoming.readyState >= 2) reveal()
    }
    let hidePrevTimer = 0
    if (previous && previous !== incoming) {
      hidePrevTimer = window.setTimeout(() => {
        if (token === cutToken && previous !== activeSlot) {
          previous.classList.remove('is-on')
          previous.pause()
        }
      }, 120)
    }
    const cleanup = () => {
      if (hidePrevTimer) window.clearTimeout(hidePrevTimer)
      incoming.removeEventListener('loadeddata', onReady)
      incoming.removeEventListener('canplay', onReady)
      incoming.removeEventListener('playing', onReady)
      incoming.removeEventListener('seeked', onReady)
      incoming.removeEventListener('timeupdate', onReady)
    }
    pendingRevealCleanup = cleanup
    incoming.addEventListener('loadeddata', onReady)
    incoming.addEventListener('canplay', onReady)
    incoming.addEventListener('playing', onReady)
    incoming.addEventListener('seeked', onReady)
    incoming.addEventListener('timeupdate', onReady)
    void incoming.play().catch(() => undefined)
  }

  const unlockAudio = async () => {
    await audio.unlock()
    $('btn-audio').textContent = audio.muted ? '🔇' : '🔊'
    if (engine.phase === 'waiting') await audio.setIdle()
  }

  const beginWaiting = () => {
    clearSceneTimers()
    audio.cancelPending()
    engine.beginWaiting(performance.now(), MUAY_COUNTDOWN_MS)
    $('muay-stage').classList.add('is-idle')
    $('muay-stage').classList.remove('is-heat', 'is-impact')
    $('muay-flash').classList.remove('is-on')
    cutToScene('staredown', true)
    preloadScene('fight')
    winnerBet.reset()
    paintWinnerBanner(null)
    paintWinner()
    void audio.setIdle()
    $('muay-status').textContent = `NEXT FIGHT IN ${(MUAY_COUNTDOWN_MS / 1000).toFixed(1)}s`
    $('muay-mult').textContent = '1.00x'
    $('muay-mult').className = 'muay-mult'
    $('muay-sub').classList.add('hidden')
    $('btn-start-fight').classList.remove('hidden')
    paintSlots()
    paintFair()
  }

  const startFight = async () => {
    if (engine.phase !== 'waiting' || starting) return
    starting = true
    try {
      const outcome = await drawRoundOutcome({ serverSeed, clientSeed, nonce, rtp })
      const crashPoint = outcome.crashPoint
      engine.startFight(performance.now(), crashPoint, nonce, outcome.winner)
      winnerBet.lock(rtp)
      paintWinner()
      nonce += 1
      paintFair()
      $('btn-start-fight').classList.add('hidden')
      $('muay-status').textContent = 'FIGHT'
      clearSceneTimers()
      $('muay-stage').classList.remove('is-idle', 'is-heat', 'is-impact')
      cutToScene(fightSceneFor(1), true)
      const koId = koSceneFor(engine.winner)
      preloadScene('clinch', [koId])
      preloadScene(koId, ['clinch'])
      void audio.startRound()
      paintSlots()
    } finally {
      starting = false
    }
  }

  const playStretcher = () => {
    if (engine.phase !== 'crashed' || activeScene === 'stretcher' || activeScene === 'stretcher-reverse') return
    cutToScene(stretcherSceneFor(engine.winner), true)
    preloadScene('staredown')
    $('muay-sub').textContent = 'DOCTOR ON RING'
  }

  const settleCrash = () => {
    clearSceneTimers()
    audio.crash()
    const stage = $('muay-stage')
    stage.classList.remove('is-idle', 'is-heat')
    stage.classList.add('is-impact')
    $('muay-flash').classList.add('is-on')
    cutToScene(koSceneFor(engine.winner), true)
    const winner = engine.winner
    paintWinnerBanner(winner)
    const winnerPaid = winner ? winnerBet.settle(winner, rtp) : 0
    if (winnerPaid > 0) {
      balance = Math.round((balance + winnerPaid) * 100) / 100
      paintBalance()
    }
    paintWinner()
    $('muay-status').textContent = `KO! ${formatMuayMult(engine.multiplier)}`
    $('muay-mult').textContent = formatMuayMult(engine.multiplier)
    $('muay-mult').className = 'muay-mult ko'
    $('muay-sub').classList.remove('hidden')
    $('muay-sub').textContent = 'KNOCKOUT'
    paintHistory()
    paintSlots()
    paintFair()
    $('muay-line').textContent = `KO at ${formatMuayMult(engine.multiplier)} · ${winner ? `${fighterLabel(winner)} wins · ` : ''}nonce ${engine.nonce}`
    preloadScene(stretcherSceneFor(engine.winner))
    onActiveEnded = () => playStretcher()
    laterScene(MUAY_KO_BLOW_FALLBACK_MS, () => {
      onActiveEnded = null
      playStretcher()
    })
    laterScene(220, () => {
      stage.classList.remove('is-impact')
      $('muay-flash').classList.remove('is-on')
    })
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
      $('muay-stage').classList.toggle('is-heat', engine.multiplier >= 3)
      const nextScene = fightSceneFor(engine.multiplier)
      if (activeScene !== nextScene) {
        cutToScene(nextScene, true)
        const koId = koSceneFor(engine.winner)
        const stretcherId = stretcherSceneFor(engine.winner)
        preloadScene(koId, [stretcherId])
        preloadScene(stretcherId, [koId])
      }
      audio.setClimb(engine.multiplier, activeSlot?.currentTime ?? 0)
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
    btn.addEventListener('click', () => {
      void unlockAudio().catch(() => undefined)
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
        const refund = slot.amount
        if (engine.cancelBet(id)) {
          balance = Math.round((balance + refund) * 100) / 100
        }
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
      if (!engine.queueBet(id, amount, slotAuto(id))) return
      balance = Math.round((balance - amount) * 100) / 100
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

  root.querySelectorAll<HTMLButtonElement>('[data-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      void unlockAudio().catch(() => undefined)
      if (engine.phase !== 'waiting') return
      const pick = btn.dataset.pick as MuayFighter
      winnerPick = pick
      if (winnerBet.status === 'placed' && winnerBet.pick !== pick) {
        // Switch the pick on a bet already placed before the bell; the stake stays the same.
        winnerBet.place('waiting', pick, winnerBet.amount)
      }
      paintWinner()
    })
  })
  $('btn-winner').addEventListener('click', () => {
    void unlockAudio().catch(() => undefined)
    if (winnerBet.status === 'placed') {
      const refund = winnerBet.cancel(engine.phase)
      if (refund > 0) {
        balance = Math.round((balance + refund) * 100) / 100
        paintBalance()
      }
      paintWinner()
      paintFair()
      return
    }
    if (engine.phase !== 'waiting' || winnerBet.status !== 'idle') {
      $('muay-line').textContent = 'Winner bets can only be placed before the bell.'
      return
    }
    const amount = winnerAmount()
    if (balance < amount) {
      $('muay-line').textContent = 'Not enough COIN — tap the balance pill to refill.'
      return
    }
    const placed = winnerBet.place(engine.phase, winnerPick, amount)
    if (!placed) return
    balance = Math.round((balance - placed.debit + placed.refund) * 100) / 100
    paintBalance()
    paintWinner()
    paintFair()
  })

  $('btn-start-fight').addEventListener('click', async () => {
    void unlockAudio().catch(() => undefined)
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
    if (isFairLocked()) {
      $('muay-line').textContent = 'Finish the active fight before changing RTP.'
      return
    }
    const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-rtp]')
    if (!btn) return
    const nextRtp = Number(btn.dataset.rtp)
    if (nextRtp !== 96 && nextRtp !== 97 && nextRtp !== 98 && nextRtp !== 99) return
    rtp = nextRtp
    paintRtp()
    paintWinner()
  })
  $('btn-save-client').addEventListener('click', async () => {
    if (isFairLocked()) {
      paintFair()
      $('vf-result').textContent = 'Finish the active fight before changing the client seed.'
      return
    }
    const next = $<HTMLInputElement>('pf-client').value.trim()
    if (next.length >= 4 && next.length <= 64) {
      previousSeed = serverSeed
      serverSeed = randomHex(32)
      hashed = await hashServerSeed(serverSeed)
      clientSeed = next
      nonce = 0
      paintFair()
    }
  })
  $('btn-rotate').addEventListener('click', async () => {
    if (isFairLocked()) {
      paintFair()
      $('vf-result').textContent = 'Finish the active fight before rotating seeds.'
      return
    }
    previousSeed = serverSeed
    serverSeed = randomHex(32)
    hashed = await hashServerSeed(serverSeed)
    nonce = 0
    paintFair()
    $<HTMLInputElement>('vf-server').value = previousSeed
    $<HTMLInputElement>('vf-client').value = clientSeed
  })
  $('btn-verify').addEventListener('click', async () => {
    const outcome = await drawRoundOutcome({
      serverSeed: $<HTMLInputElement>('vf-server').value.trim(),
      clientSeed: $<HTMLInputElement>('vf-client').value.trim(),
      nonce: Number($<HTMLInputElement>('vf-nonce').value),
      rtp,
    })
    $('vf-result').textContent = `Verified crash ${formatMuayMult(outcome.crashPoint)} · U ${outcome.crashFloat.toFixed(6)} (cursor 0) · Winner ${fighterLabel(outcome.winner)} · V ${outcome.winnerFloat.toFixed(6)} (cursor 1) · RTP ${rtp}% · cash ${crashWinChance(2, rtp).toFixed(2)}% at 2.00x · winner bet pays ${winnerMultiplier(rtp).toFixed(2)}x`
  })

  paintBalance()
  paintFair()
  paintRtp()
  paintHistory()
  paintWinner()
  const onVisibility = () => {
    if (!document.hidden) resumeActiveVideo()
  }
  root.addEventListener('pointerdown', resumeActiveVideo, { passive: true })
  document.addEventListener('visibilitychange', onVisibility)
  beginWaiting()
  raf = requestAnimationFrame(loop)
  window.addEventListener('beforeunload', () => {
    cancelAnimationFrame(raf)
    clearSceneTimers()
    if (pendingRevealCleanup) pendingRevealCleanup()
    root.removeEventListener('pointerdown', resumeActiveVideo)
    document.removeEventListener('visibilitychange', onVisibility)
    audio.destroy()
  })
}
