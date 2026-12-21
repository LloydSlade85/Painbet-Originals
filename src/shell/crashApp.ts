import { RTP_PRESETS, type RtpPreset } from '../rgs/types.ts'
import { hashServerSeed, randomHex } from '../rgs/provablyFair.ts'
import { clampBet, formatCoin } from './format.ts'
import { hrefForRoute } from './gameUrl.ts'
import { howToPlayGuide } from './howToPlay.ts'
import { publicUrl } from './publicUrl.ts'
import {
  CRASH_ARENAS,
  enabledArenas,
  getActiveArena,
  setActiveArena,
  subscribeArena,
  type CrashArena,
} from '../games/crash/arenas.ts'
import { CrashAudio } from '../games/crash/audio.ts'
import { CrashStageCanvas, type CashOutMarker } from '../games/crash/canvas.ts'
import {
  CRASH_COUNTDOWN_MS,
  CRASH_HOLD_MS,
  CRASH_MAX_WIN,
  crashTier,
  crashWinChance,
  drawCrashPoint,
  elapsedMsForMultiplier,
  floor2,
  formatCrashMult,
  payoutFor,
} from '../games/crash/math.ts'
import { CrashEngine, type CrashAutoConfig, type CrashCashOutEvent } from '../games/crash/state.ts'

const LIMITS = { min: 0.1, max: 5000, maxWin: CRASH_MAX_WIN }
const AUDIO_MILESTONES = [2, 5, 10, 25, 50]

export async function bootCrash(root: HTMLElement): Promise<void> {
  document.title = 'Pain.bet Originals — Crash'

  const audio = new CrashAudio()
  const engine = new CrashEngine()
  let rtp: RtpPreset = 99
  let balance = 10000
  let serverSeed = randomHex(32)
  let hashed = await hashServerSeed(serverSeed)
  let clientSeed = randomHex(8)
  let nonce = 0
  let previousSeed: string | null = null
  let raf = 0
  let starting = false
  let activeMobileSlot: 1 | 2 = 1
  let slot1Mode: 'manual' | 'auto' = 'manual'
  let lastCountdownSec = -1
  let lastElapsedMs = 0
  let toastTimer = 0
  let markers: CashOutMarker[] = []
  const playedMilestones = new Set<number>()
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const autoCfg: CrashAutoConfig = {
    enabled: false,
    roundsRemaining: 10,
    infinite: false,
    stopOnProfit: 0,
    stopOnLoss: 0,
    sessionNet: 0,
    roundsPlayed: 0,
  }

  // Preload arena art
  for (const arena of enabledArenas()) {
    const img = new Image()
    img.src = arena.imageSrc
  }

  const initialArena = getActiveArena()

  root.innerHTML = `
    <div class="app-shell crash-shell" data-arena="${initialArena.id}">
      <header class="topbar">
        <div class="brand-group">
          <a class="brand-home" href="${hrefForRoute('lobby')}" title="All Originals">
            <img src="${publicUrl('assets/img/painbet_logo.svg')}" alt="Pain.bet" class="brand-logo" />
          </a>
          <a class="hub-back" href="${hrefForRoute('lobby')}">← HUB</a>
          <div class="brand-title-wrap">
            <span class="brand-game">CRASH</span>
            <span class="brand-tag">ORIGINALS</span>
          </div>
        </div>
        <div class="hud-right">
          <button type="button" class="balance-pill" id="btn-balance" title="Demo balance — tap to refill">
            <span class="coin-icon">COIN</span>
            <span id="balance-value">${formatCoin(balance)}</span>
          </button>
          <button type="button" class="house-edge-pill crash-rtp-btn" id="rtp-badge" title="Active RTP — open Provably Fair">RTP 99%</button>
          <button type="button" class="btn icon-btn" id="btn-htp" title="How to Play" aria-label="How to Play">?</button>
          <button type="button" class="btn icon-btn" id="btn-audio" title="Mute toggle" aria-label="Mute toggle">🔊</button>
          <button type="button" class="btn icon-btn" id="btn-fair" title="Provably Fair" aria-label="Provably Fair">PF</button>
        </div>
      </header>

      <div class="crash-toolbar">
        <div class="crash-history" id="crash-history" aria-label="Recent crash points">
          <span class="history-empty">Waiting for launch…</span>
        </div>
        <button type="button" class="btn crash-launch-btn" id="btn-launch-now">LAUNCH NOW</button>
      </div>

      <section class="crash-stage is-waiting" id="crash-stage">
        <div class="crash-stage-bg is-active" id="crash-bg-a" style="background-image:url('${initialArena.imageSrc}')" aria-hidden="true"></div>
        <div class="crash-stage-bg" id="crash-bg-b" aria-hidden="true"></div>
        <canvas class="crash-canvas" id="crash-canvas"></canvas>

        <div class="crash-arena-switcher" id="crash-arena-switcher">
          <button type="button" class="crash-arena-pill" id="crash-arena-pill" aria-haspopup="listbox" aria-expanded="false">
            <span class="crash-arena-dot" aria-hidden="true"></span>
            <span id="crash-arena-label">${initialArena.title}</span>
            <span class="switcher-caret" aria-hidden="true">▾</span>
          </button>
          <div class="crash-arena-menu hidden" id="crash-arena-menu" role="listbox" aria-label="Select Crash arena"></div>
        </div>

        <div class="crash-hud" aria-live="polite">
          <div class="crash-status" id="crash-status">LAUNCHING IN 4.5s</div>
          <div class="crash-mult tier-low" id="crash-mult">1.00x</div>
          <div class="crash-toast hidden" id="crash-toast"></div>
        </div>
      </section>

      <div class="crash-mobile-tabs" id="crash-mobile-tabs" role="tablist" aria-label="Bet slots">
        <button type="button" class="crash-mtab active" data-mtab="1" role="tab" aria-selected="true">
          <span>BET 1</span>
          <em class="crash-mtab-dot hidden" id="mtab-dot-1"></em>
        </button>
        <button type="button" class="crash-mtab" data-mtab="2" role="tab" aria-selected="false">
          <span>BET 2</span>
          <em class="crash-mtab-dot hidden" id="mtab-dot-2"></em>
        </button>
      </div>

      <section class="crash-bets" id="crash-bets">
        <div class="crash-bet-card is-mobile-active" data-slot="1" id="crash-card-1">
          <div class="crash-bet-head">
            <div class="crash-bet-title-row">
              <span class="crash-bet-label">BET 1</span>
              <div class="crash-mode-seg" role="tablist" aria-label="Bet 1 mode">
                <button type="button" class="crash-mode-btn active" data-mode="manual" role="tab" aria-selected="true">Manual</button>
                <button type="button" class="crash-mode-btn" data-mode="auto" role="tab" aria-selected="false">Auto</button>
              </div>
            </div>
            <span class="crash-slot-badge" id="slot-badge-1">READY</span>
          </div>

          <div class="crash-fields-grid">
            <div class="crash-field">
              <div class="crash-field-top">
                <label for="bet-1">Bet (COIN)</label>
                <div class="crash-quick-row">
                  <button type="button" class="crash-qbtn" data-q="half" data-slot="1">½</button>
                  <button type="button" class="crash-qbtn" data-q="double" data-slot="1">2×</button>
                  <button type="button" class="crash-qbtn" data-q="max" data-slot="1">MAX</button>
                </div>
              </div>
              <input id="bet-1" class="crash-input" type="number" min="0.1" max="5000" step="1" value="10" inputmode="decimal" />
            </div>

            <div class="crash-field">
              <div class="crash-field-top">
                <label for="auto-1">Auto Cashout</label>
                <span class="crash-chance" id="chance-1">49.50%</span>
              </div>
              <div class="crash-auto-wrap">
                <input id="auto-1" class="crash-input" type="number" min="1.01" max="1000000" step="0.1" value="2.00" placeholder="Off" inputmode="decimal" />
                <div class="crash-quick-row">
                  <button type="button" class="crash-qbtn" data-preset="1.5" data-slot="1">1.5×</button>
                  <button type="button" class="crash-qbtn" data-preset="2" data-slot="1">2×</button>
                  <button type="button" class="crash-qbtn" data-preset="5" data-slot="1">5×</button>
                </div>
              </div>
            </div>
          </div>

          <div class="crash-auto-panel hidden" id="crash-auto-panel">
            <div class="crash-auto-grid">
              <div class="crash-mini-field">
                <label for="auto-rounds">Rounds (0 = ∞)</label>
                <input id="auto-rounds" class="crash-input crash-input-sm" type="number" min="0" max="500" step="1" value="10" inputmode="numeric" />
              </div>
              <div class="crash-mini-field">
                <label for="auto-stop-win">Stop Profit</label>
                <input id="auto-stop-win" class="crash-input crash-input-sm" type="number" min="0" max="100000" step="10" value="0" placeholder="Off" inputmode="decimal" />
              </div>
              <div class="crash-mini-field">
                <label for="auto-stop-loss">Stop Loss</label>
                <input id="auto-stop-loss" class="crash-input crash-input-sm" type="number" min="0" max="100000" step="10" value="0" placeholder="Off" inputmode="decimal" />
              </div>
            </div>
            <div class="crash-auto-status" id="crash-auto-status">Set target &amp; tap START AUTO to run rounds automatically.</div>
          </div>

          <button type="button" class="btn crash-cta is-bet" id="cta-1">PLACE BET · 10.00</button>
        </div>

        <div class="crash-bet-card" data-slot="2" id="crash-card-2">
          <div class="crash-bet-head">
            <div class="crash-bet-title-row">
              <span class="crash-bet-label">BET 2</span>
              <span class="crash-dual-tag">SECOND SLOT</span>
            </div>
            <span class="crash-slot-badge" id="slot-badge-2">READY</span>
          </div>

          <div class="crash-fields-grid">
            <div class="crash-field">
              <div class="crash-field-top">
                <label for="bet-2">Bet (COIN)</label>
                <div class="crash-quick-row">
                  <button type="button" class="crash-qbtn" data-q="half" data-slot="2">½</button>
                  <button type="button" class="crash-qbtn" data-q="double" data-slot="2">2×</button>
                  <button type="button" class="crash-qbtn" data-q="max" data-slot="2">MAX</button>
                </div>
              </div>
              <input id="bet-2" class="crash-input" type="number" min="0.1" max="5000" step="1" value="10" inputmode="decimal" />
            </div>

            <div class="crash-field">
              <div class="crash-field-top">
                <label for="auto-2">Auto Cashout</label>
                <span class="crash-chance" id="chance-2">19.80%</span>
              </div>
              <div class="crash-auto-wrap">
                <input id="auto-2" class="crash-input" type="number" min="1.01" max="1000000" step="0.1" value="5.00" placeholder="Off" inputmode="decimal" />
                <div class="crash-quick-row">
                  <button type="button" class="crash-qbtn" data-preset="1.5" data-slot="2">1.5×</button>
                  <button type="button" class="crash-qbtn" data-preset="2" data-slot="2">2×</button>
                  <button type="button" class="crash-qbtn" data-preset="5" data-slot="2">5×</button>
                </div>
              </div>
            </div>
          </div>

          <button type="button" class="btn crash-cta is-bet" id="cta-2">PLACE BET · 10.00</button>
        </div>
      </section>

      <div class="overlay hidden" id="pf-modal" role="dialog" aria-modal="true" aria-labelledby="pf-title">
        <div class="modal-card">
          <div class="modal-head">
            <h2 id="pf-title">Provably Fair — Crash</h2>
            <button type="button" class="btn icon-btn" id="btn-pf-close" aria-label="Close">✕</button>
          </div>
          <div class="modal-body">
            <div class="fair-field">
              <label for="pf-rtp">RTP Preset</label>
              <select id="pf-rtp" class="crash-input">
                ${RTP_PRESETS.map((preset) => `<option value="${preset}" ${preset === rtp ? 'selected' : ''}>${preset}% RTP (House Edge ${(100 - preset).toFixed(0)}%)</option>`).join('')}
              </select>
            </div>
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
            <div class="fair-audit" id="vf-result">Enter a revealed server seed to verify any Crash point.</div>
          </div>
        </div>
      </div>

      <div class="overlay hidden" id="htp-modal" role="dialog" aria-modal="true" aria-labelledby="htp-title">
        <div class="modal-card howto-card">
          <div class="modal-head">
            <h2 id="htp-title">How to Play Crash</h2>
            <button type="button" class="btn icon-btn" id="btn-htp-close" aria-label="Close">✕</button>
          </div>
          <div id="htp-body" class="modal-body htp-body"></div>
        </div>
      </div>
    </div>
  `

  const $ = <T extends HTMLElement>(id: string) => root.querySelector(`#${id}`) as T
  const shellEl = root.querySelector('.crash-shell') as HTMLElement
  const stageEl = $('crash-stage')
  const bgA = $('crash-bg-a')
  const bgB = $('crash-bg-b')
  const canvasEl = $<HTMLCanvasElement>('crash-canvas')
  const stageCanvas = new CrashStageCanvas(canvasEl)
  stageCanvas.setOnLipLiftoff(() => audio.playLiftoff())

  const balanceVal = $('balance-value')
  const rtpBadge = $('rtp-badge')
  const historyEl = $('crash-history')
  const launchBtn = $<HTMLButtonElement>('btn-launch-now')
  const statusEl = $('crash-status')
  const multEl = $('crash-mult')
  const toastEl = $('crash-toast')

  const arenaPill = $<HTMLButtonElement>('crash-arena-pill')
  const arenaLabel = $('crash-arena-label')
  const arenaMenu = $('crash-arena-menu')

  const pfModal = $('pf-modal')
  const pfRtp = $<HTMLSelectElement>('pf-rtp')
  const pfHash = $<HTMLInputElement>('pf-hash')
  const pfClient = $<HTMLInputElement>('pf-client')
  const pfNonce = $<HTMLInputElement>('pf-nonce')
  const btnSaveClient = $<HTMLButtonElement>('btn-save-client')
  const btnRotate = $<HTMLButtonElement>('btn-rotate')
  const pfRevealed = $('pf-revealed')
  const pfPrevSeed = $('pf-prev-seed')
  const vfServer = $<HTMLInputElement>('vf-server')
  const vfClient = $<HTMLInputElement>('vf-client')
  const vfNonce = $<HTMLInputElement>('vf-nonce')
  const vfResult = $('vf-result')

  const htpModal = $('htp-modal')
  const htpBody = $('htp-body')
  const audioBtn = $<HTMLButtonElement>('btn-audio')

  const autoPanel = $('crash-auto-panel')
  const autoStatusEl = $('crash-auto-status')
  const autoRoundsInput = $<HTMLInputElement>('auto-rounds')
  const autoStopWinInput = $<HTMLInputElement>('auto-stop-win')
  const autoStopLossInput = $<HTMLInputElement>('auto-stop-loss')

  let activeBgLayer: 'a' | 'b' = 'a'

  function showToast(text: string, tone: 'win' | 'bust' | 'info' = 'win'): void {
    window.clearTimeout(toastTimer)
    toastEl.textContent = text
    toastEl.className = `crash-toast is-${tone}`
    toastTimer = window.setTimeout(() => {
      toastEl.classList.add('hidden')
    }, 2800)
  }

  function paintArenaMenu(active: CrashArena): void {
    arenaLabel.textContent = active.title
    shellEl.dataset.arena = active.id
    stageCanvas.setArenaAccent(active.accent)
    stageCanvas.setArenaId(active.id)
    arenaMenu.innerHTML = CRASH_ARENAS.map((arena) => {
      const isCurrent = arena.id === active.id
      return `<button type="button" class="crash-arena-opt ${isCurrent ? 'active' : ''}" data-arena="${arena.id}" role="option" aria-selected="${isCurrent}">
        <span>${arena.title}</span>
        <em>${isCurrent ? 'LIVE' : arena.short}</em>
      </button>`
    }).join('')
  }

  function applyArena(arena: CrashArena): void {
    paintArenaMenu(arena)
    const incoming = activeBgLayer === 'a' ? bgB : bgA
    const outgoing = activeBgLayer === 'a' ? bgA : bgB
    incoming.style.backgroundImage = `url("${arena.imageSrc}")`
    incoming.classList.add('is-active')
    outgoing.classList.remove('is-active')
    activeBgLayer = activeBgLayer === 'a' ? 'b' : 'a'
  }

  function closeArenaMenu(): void {
    arenaMenu.classList.add('hidden')
    arenaPill.setAttribute('aria-expanded', 'false')
  }

  arenaPill.addEventListener('click', (e) => {
    e.stopPropagation()
    audio.unlock()
    const isHidden = arenaMenu.classList.toggle('hidden')
    arenaPill.setAttribute('aria-expanded', String(!isHidden))
  })

  arenaMenu.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-arena]')
    if (!btn || !btn.dataset.arena) return
    audio.unlock()
    setActiveArena(btn.dataset.arena)
    closeArenaMenu()
  })

  document.addEventListener('click', (e) => {
    if (!arenaMenu.classList.contains('hidden') && !($('crash-arena-switcher').contains(e.target as Node))) {
      closeArenaMenu()
    }
  })

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeArenaMenu()
      pfModal.classList.add('hidden')
      htpModal.classList.add('hidden')
    }
  })

  subscribeArena(applyArena)

  function parseBet(slotId: 1 | 2): number {
    const input = $<HTMLInputElement>(`bet-${slotId}`)
    const raw = Number.parseFloat(input.value)
    return clampBet(Number.isFinite(raw) ? raw : LIMITS.min, LIMITS.min, LIMITS.max, Math.max(LIMITS.min, balance))
  }

  function parseAutoCashOut(slotId: 1 | 2): number | null {
    const input = $<HTMLInputElement>(`auto-${slotId}`)
    const raw = Number.parseFloat(input.value)
    if (!Number.isFinite(raw) || raw < 1.01) return null
    return floor2(Math.min(1_000_000, raw))
  }

  function updateWinChance(slotId: 1 | 2): void {
    const target = parseAutoCashOut(slotId)
    const el = $(`chance-${slotId}`)
    if (target === null) {
      el.textContent = 'Manual'
    } else {
      el.textContent = `${crashWinChance(target, rtp).toFixed(2)}%`
    }
  }

  function paintBalance(): void {
    balanceVal.textContent = formatCoin(balance)
  }

  function paintHistory(): void {
    if (engine.history.length === 0) {
      historyEl.innerHTML = '<span class="history-empty">Waiting for launch…</span>'
      return
    }
    historyEl.innerHTML = engine.history
      .map((pt) => `<span class="crash-pill ${crashTier(pt)}">${formatCrashMult(pt)}</span>`)
      .join('')
  }

  function paintFairness(): void {
    const locked = engine.isFairLocked()
    pfHash.value = hashed
    pfClient.value = clientSeed
    pfNonce.value = String(nonce)
    pfRtp.value = String(rtp)
    rtpBadge.textContent = `RTP ${rtp}%`
    btnSaveClient.disabled = locked
    btnRotate.disabled = locked
    pfRtp.disabled = locked
    if (previousSeed) {
      pfRevealed.classList.remove('hidden')
      pfPrevSeed.textContent = previousSeed
    }
  }

  function paintHowToPlay(): void {
    const guide = howToPlayGuide('crash', rtp)
    htpBody.innerHTML = `
      <div class="howto-meta">
        <span>${guide.rtpLabel}</span>
        <span>${guide.houseEdgeLabel}</span>
        <span>Max Win 100,000 COIN</span>
      </div>
      <ol class="howto-steps">
        ${guide.steps
          .map(
            (s) => `<li class="howto-step"><span class="howto-n">${s.n}</span><div><strong>${s.title}</strong><p>${s.body}</p></div></li>`,
          )
          .join('')}
      </ol>
      <p class="modal-desc">${guide.fairness}</p>
    `
  }

  function paintAutoStatus(): void {
    if (!autoCfg.enabled) {
      autoStatusEl.textContent = 'Set Auto Cashout & tap START AUTO to run rounds automatically.'
      autoStatusEl.classList.remove('is-active')
      return
    }
    const leftText = autoCfg.infinite ? '∞ left' : `${autoCfg.roundsRemaining} left`
    const netSign = autoCfg.sessionNet >= 0 ? '+' : ''
    autoStatusEl.textContent = `AUTO RUNNING · ${leftText} · Net ${netSign}${formatCoin(autoCfg.sessionNet)} COIN`
    autoStatusEl.classList.add('is-active')
  }

  function stopAuto(reason?: string): void {
    autoCfg.enabled = false
    paintAutoStatus()
    if (reason) showToast(reason, 'info')
  }

  function paintSlot(slotId: 1 | 2): void {
    const slot = engine.slot(slotId)
    const cta = $<HTMLButtonElement>(`cta-${slotId}`)
    const badge = $(`slot-badge-${slotId}`)
    const dot = $(`mtab-dot-${slotId}`)
    const betVal = parseBet(slotId)

    dot.classList.toggle('hidden', slot.status === 'idle' || slot.status === 'lost')
    dot.classList.toggle('is-live', slot.status === 'live')
    dot.classList.toggle('is-queued', slot.status === 'queued' || slot.status === 'next')
    dot.classList.toggle('is-won', slot.status === 'cashed')

    // Auto mode override on slot 1 when Auto is active and slot isn't currently live
    if (slotId === 1 && slot1Mode === 'auto' && autoCfg.enabled && slot.status !== 'live') {
      badge.textContent = slot.status === 'queued' || slot.status === 'next' ? 'AUTO QUEUED' : 'AUTO ACTIVE'
      badge.className = 'crash-slot-badge is-queued'
      cta.className = 'btn crash-cta is-cancel'
      cta.textContent = 'STOP AUTO'
      cta.disabled = false
      return
    }

    if (slot.status === 'live' && engine.phase === 'running') {
      const livePayout = payoutFor(slot.amount, engine.multiplier, LIMITS.maxWin)
      badge.textContent = `LIVE · ${formatCoin(slot.amount)}`
      badge.className = 'crash-slot-badge is-live'
      cta.className = 'btn crash-cta is-cashout'
      cta.textContent = `CASH OUT · ${formatCoin(livePayout)}`
      cta.disabled = false
      return
    }

    if (slot.status === 'queued') {
      badge.textContent = `QUEUED · ${formatCoin(slot.amount)}`
      badge.className = 'crash-slot-badge is-queued'
      cta.className = 'btn crash-cta is-cancel'
      cta.textContent = `CANCEL BET · ${formatCoin(slot.amount)}`
      cta.disabled = false
      return
    }

    if (slot.status === 'next') {
      badge.textContent = `NEXT ROUND · ${formatCoin(slot.amount)}`
      badge.className = 'crash-slot-badge is-queued'
      cta.className = 'btn crash-cta is-cancel'
      cta.textContent = `CANCEL NEXT · ${formatCoin(slot.amount)}`
      cta.disabled = false
      return
    }

    if (slot.status === 'cashed') {
      badge.textContent = `WON +${formatCoin(slot.payout)} @ ${formatCrashMult(slot.cashedAt ?? 1)}`
      badge.className = 'crash-slot-badge is-won'
    } else if (slot.status === 'lost') {
      badge.textContent = 'CRASHED'
      badge.className = 'crash-slot-badge is-lost'
    } else {
      badge.textContent = 'READY'
      badge.className = 'crash-slot-badge'
    }

    if (slotId === 1 && slot1Mode === 'auto') {
      cta.className = 'btn crash-cta is-bet'
      cta.textContent = `START AUTO · ${formatCoin(betVal)}`
      cta.disabled = balance < LIMITS.min
      return
    }

    cta.className = 'btn crash-cta is-bet'
    cta.textContent =
      engine.phase === 'waiting'
        ? `PLACE BET · ${formatCoin(betVal)}`
        : `BET NEXT ROUND · ${formatCoin(betVal)}`
    cta.disabled = balance < LIMITS.min
  }

  function paintHud(): void {
    const tier = crashTier(engine.multiplier)
    stageEl.classList.toggle('is-waiting', engine.phase === 'waiting')
    stageEl.classList.toggle('is-running', engine.phase === 'running')
    stageEl.classList.toggle('is-crashed', engine.phase === 'crashed')

    if (engine.phase === 'waiting') {
      statusEl.textContent = `LAUNCHING IN ${(engine.countdownMs / 1000).toFixed(1)}s`
      multEl.textContent = '1.00x'
      multEl.className = 'crash-mult tier-low'
      launchBtn.disabled = starting
      launchBtn.textContent = 'LAUNCH NOW'
    } else if (engine.phase === 'running') {
      statusEl.textContent = 'LIVE FLIGHT'
      multEl.textContent = formatCrashMult(engine.multiplier)
      multEl.className = `crash-mult tier-${tier}`
      launchBtn.disabled = true
      launchBtn.textContent = 'IN FLIGHT'
    } else {
      statusEl.textContent = 'CRASHED'
      multEl.textContent = formatCrashMult(engine.crashPoint ?? engine.multiplier)
      multEl.className = 'crash-mult is-crashed'
      launchBtn.disabled = true
      launchBtn.textContent = 'NEXT ROUND…'
    }

    paintSlot(1)
    paintSlot(2)
    paintFairness()
  }

  function handleCashOutEvent(ev: CrashCashOutEvent): void {
    balance = floor2(balance + ev.payout)
    paintBalance()
    audio.playCashOut()
    stageCanvas.triggerCashOutBurst()
    markers.push({
      elapsedMs: elapsedMsForMultiplier(ev.multiplier),
      multiplier: ev.multiplier,
      label: `#${ev.slotId} ${formatCrashMult(ev.multiplier)}`,
    })
    showToast(
      `${ev.auto ? 'AUTO ' : ''}CASHED OUT @ ${formatCrashMult(ev.multiplier)} · +${formatCoin(ev.payout)} COIN`,
      'win',
    )
    if (ev.slotId === 1 && autoCfg.enabled) {
      autoCfg.sessionNet = floor2(autoCfg.sessionNet + (ev.payout - ev.amount))
      paintAutoStatus()
    }
  }

  function tryQueueAutoBet(): void {
    if (!autoCfg.enabled) return
    if (engine.slot(1).status !== 'idle') return

    if (autoCfg.stopOnProfit > 0 && autoCfg.sessionNet >= autoCfg.stopOnProfit) {
      stopAuto(`Auto stopped: Profit target +${formatCoin(autoCfg.sessionNet)} reached`)
      return
    }
    if (autoCfg.stopOnLoss > 0 && -autoCfg.sessionNet >= autoCfg.stopOnLoss) {
      stopAuto(`Auto stopped: Loss limit -${formatCoin(Math.abs(autoCfg.sessionNet))} reached`)
      return
    }
    if (!autoCfg.infinite && autoCfg.roundsRemaining <= 0) {
      stopAuto('Auto completed all rounds')
      return
    }

    const betAmt = parseBet(1)
    if (balance < betAmt) {
      stopAuto('Auto stopped: Insufficient balance')
      return
    }
    const autoTarget = parseAutoCashOut(1)
    const debited = engine.placeBet(1, betAmt, autoTarget)
    if (debited > 0) {
      balance = floor2(balance - debited)
      if (!autoCfg.infinite) autoCfg.roundsRemaining = Math.max(0, autoCfg.roundsRemaining - 1)
      autoCfg.roundsPlayed += 1
      paintBalance()
      paintAutoStatus()
    }
  }

  async function launchRound(): Promise<void> {
    if (starting || engine.phase !== 'waiting') return
    starting = true
    try {
      const roundNonce = nonce
      const { crashPoint } = await drawCrashPoint(serverSeed, clientSeed, roundNonce, rtp)
      nonce += 1
      markers = []
      playedMilestones.clear()
      stageCanvas.resetRound()

      const { instantBust, lostSlots } = engine.startRound(performance.now(), crashPoint, roundNonce, CRASH_HOLD_MS)
      if (instantBust) {
        audio.playCrash()
        paintHistory()
        if (lostSlots.includes(1) && autoCfg.enabled) {
          // Slot 1 amount already debited; track loss
          autoCfg.sessionNet = floor2(autoCfg.sessionNet - parseBet(1))
          paintAutoStatus()
        }
        showToast('INSTANT CRASH @ 1.00x', 'bust')
      } else {
        audio.playLaunch()
      }
      paintHud()
    } finally {
      starting = false
    }
  }

  function handleSlotAction(slotId: 1 | 2): void {
    audio.unlock()
    const slot = engine.slot(slotId)

    // Live cash-out always wins highest priority
    if (slot.status === 'live' && engine.phase === 'running') {
      const ev = engine.cashOut(slotId, LIMITS.maxWin)
      if (ev) {
        handleCashOutEvent(ev)
        paintHud()
      }
      return
    }

    // Slot 1 Auto mode start/stop
    if (slotId === 1 && slot1Mode === 'auto') {
      if (autoCfg.enabled) {
        const refund = engine.cancelBet(1)
        if (refund > 0) {
          balance = floor2(balance + refund)
          paintBalance()
        }
        stopAuto('Auto betting stopped')
        paintHud()
        return
      }
      const rounds = Math.max(0, Math.floor(Number.parseFloat(autoRoundsInput.value) || 0))
      const stopWin = Math.max(0, Number.parseFloat(autoStopWinInput.value) || 0)
      const stopLoss = Math.max(0, Number.parseFloat(autoStopLossInput.value) || 0)
      autoCfg.enabled = true
      autoCfg.infinite = rounds === 0
      autoCfg.roundsRemaining = rounds
      autoCfg.stopOnProfit = stopWin
      autoCfg.stopOnLoss = stopLoss
      autoCfg.sessionNet = 0
      autoCfg.roundsPlayed = 0
      paintAutoStatus()
      if (engine.phase === 'waiting') {
        tryQueueAutoBet()
      }
      paintHud()
      return
    }

    // Cancel queued / next-round bet
    if (slot.status === 'queued' || slot.status === 'next') {
      const refund = engine.cancelBet(slotId)
      if (refund > 0) {
        balance = floor2(balance + refund)
        paintBalance()
        showToast(`Bet ${slotId} cancelled · +${formatCoin(refund)} COIN refunded`, 'info')
        paintHud()
      }
      return
    }

    // Place new bet (or queue for next round)
    const amount = parseBet(slotId)
    if (amount > balance) {
      showToast('Insufficient demo balance — tap COIN pill to refill', 'bust')
      return
    }
    const autoTarget = parseAutoCashOut(slotId)
    const debited = engine.placeBet(slotId, amount, autoTarget)
    if (debited > 0) {
      balance = floor2(balance - debited)
      paintBalance()
      paintHud()
    }
  }

  // Bind Slot CTAs
  $('cta-1').addEventListener('click', () => handleSlotAction(1))
  $('cta-2').addEventListener('click', () => handleSlotAction(2))

  // Bind Launch Now button
  launchBtn.addEventListener('click', () => {
    audio.unlock()
    if (engine.phase === 'waiting' && !starting) {
      void launchRound()
    }
  })

  // Bind Mode Toggle (Manual / Auto on Slot 1)
  root.querySelectorAll<HTMLButtonElement>('.crash-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.unlock()
      const mode = btn.dataset.mode === 'auto' ? 'auto' : 'manual'
      slot1Mode = mode
      root.querySelectorAll<HTMLButtonElement>('.crash-mode-btn').forEach((b) => {
        const active = b.dataset.mode === mode
        b.classList.toggle('active', active)
        b.setAttribute('aria-selected', String(active))
      })
      autoPanel.classList.toggle('hidden', mode !== 'auto')
      if (mode === 'manual' && autoCfg.enabled) {
        stopAuto()
      }
      paintSlot(1)
    })
  })

  // Bind Mobile Bet 1 / Bet 2 Tabs
  root.querySelectorAll<HTMLButtonElement>('.crash-mtab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const id = tab.dataset.mtab === '2' ? 2 : 1
      activeMobileSlot = id
      root.querySelectorAll<HTMLButtonElement>('.crash-mtab').forEach((t) => {
        const active = Number(t.dataset.mtab) === id
        t.classList.toggle('active', active)
        t.setAttribute('aria-selected', String(active))
      })
      $('crash-card-1').classList.toggle('is-mobile-active', id === 1)
      $('crash-card-2').classList.toggle('is-mobile-active', id === 2)
    })
  })
  void activeMobileSlot

  // Bind quick bet chips & auto-cashout presets
  root.querySelectorAll<HTMLButtonElement>('.crash-qbtn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.unlock()
      const slotId = btn.dataset.slot === '2' ? 2 : 1
      const betInput = $<HTMLInputElement>(`bet-${slotId}`)
      const autoInput = $<HTMLInputElement>(`auto-${slotId}`)
      if (btn.dataset.q) {
        const cur = Number.parseFloat(betInput.value) || 10
        const next =
          btn.dataset.q === 'half'
            ? cur / 2
            : btn.dataset.q === 'double'
              ? cur * 2
              : Math.min(LIMITS.max, balance)
        betInput.value = String(clampBet(next, LIMITS.min, LIMITS.max, Math.max(LIMITS.min, balance)))
        paintSlot(slotId)
      } else if (btn.dataset.preset) {
        autoInput.value = Number(btn.dataset.preset).toFixed(2)
        updateWinChance(slotId)
      }
    })
  })

  for (const id of [1, 2] as const) {
    $<HTMLInputElement>(`bet-${id}`).addEventListener('input', () => paintSlot(id))
    $<HTMLInputElement>(`auto-${id}`).addEventListener('input', () => updateWinChance(id))
  }

  // Balance refill
  $('btn-balance').addEventListener('click', () => {
    audio.unlock()
    if (balance < 10000) {
      balance = 10000
      paintBalance()
      paintHud()
      showToast('Demo balance refilled to 10,000.00 COIN', 'info')
    }
  })

  // Audio toggle
  audioBtn.addEventListener('click', () => {
    audio.unlock()
    const muted = audio.toggleMute()
    audioBtn.textContent = muted ? '🔇' : '🔊'
    audioBtn.setAttribute('aria-pressed', String(!muted))
  })

  // Modals
  const openFair = () => {
    audio.unlock()
    paintFairness()
    pfModal.classList.remove('hidden')
  }
  $('btn-fair').addEventListener('click', openFair)
  rtpBadge.addEventListener('click', openFair)
  $('btn-pf-close').addEventListener('click', () => pfModal.classList.add('hidden'))
  pfModal.addEventListener('click', (e) => {
    if (e.target === pfModal) pfModal.classList.add('hidden')
  })

  $('btn-htp').addEventListener('click', () => {
    audio.unlock()
    paintHowToPlay()
    htpModal.classList.remove('hidden')
  })
  $('btn-htp-close').addEventListener('click', () => htpModal.classList.add('hidden'))
  htpModal.addEventListener('click', (e) => {
    if (e.target === htpModal) htpModal.classList.add('hidden')
  })

  // Provably Fair actions (locked while round active / bets committed)
  pfRtp.addEventListener('change', () => {
    if (engine.isFairLocked()) {
      pfRtp.value = String(rtp)
      vfResult.textContent = 'Finish the active round and clear queued bets before changing RTP.'
      return
    }
    const next = Number(pfRtp.value) as RtpPreset
    if (RTP_PRESETS.includes(next)) {
      rtp = next
      updateWinChance(1)
      updateWinChance(2)
      paintFairness()
      paintHowToPlay()
    }
  })

  btnSaveClient.addEventListener('click', () => {
    if (engine.isFairLocked()) {
      vfResult.textContent = 'Finish the active round and clear queued bets before updating client seed.'
      return
    }
    const next = pfClient.value.trim()
    if (!next) return
    clientSeed = next
    nonce = 0
    paintFairness()
    vfResult.textContent = 'Client seed updated and nonce reset to 0.'
  })

  btnRotate.addEventListener('click', async () => {
    if (engine.isFairLocked()) {
      vfResult.textContent = 'Finish the active round and clear queued bets before rotating seeds.'
      return
    }
    previousSeed = serverSeed
    serverSeed = randomHex(32)
    hashed = await hashServerSeed(serverSeed)
    nonce = 0
    vfServer.value = previousSeed
    vfClient.value = clientSeed
    vfNonce.value = '0'
    paintFairness()
    vfResult.textContent = 'Server seed rotated. Previous seed revealed above.'
  })

  $('btn-verify').addEventListener('click', async () => {
    const s = vfServer.value.trim()
    const c = vfClient.value.trim()
    const n = Number.parseInt(vfNonce.value, 10)
    if (!s || !c || !Number.isFinite(n) || n < 0) {
      vfResult.textContent = 'Enter server seed, client seed, and non-negative nonce.'
      return
    }
    const res = await drawCrashPoint(s, c, n, rtp)
    vfResult.textContent = `Verified @ RTP ${rtp}% · Float ${res.float.toFixed(8)} → Crash Point ${formatCrashMult(res.crashPoint)}`
  })

  // Main 60fps loop
  engine.beginWaiting(performance.now(), CRASH_COUNTDOWN_MS)
  updateWinChance(1)
  updateWinChance(2)
  paintHistory()
  paintHud()

  const frame = (now: number) => {
    const tick = engine.tick(now, LIMITS.maxWin)
    lastElapsedMs = tick.elapsedMs

    if (engine.phase === 'waiting') {
      const sec = Math.ceil(engine.countdownMs / 1000)
      if (sec !== lastCountdownSec && sec > 0 && sec <= 3) {
        lastCountdownSec = sec
        audio.playTick(sec === 1)
      }
      if (tick.readyToStart && !starting) {
        lastCountdownSec = -1
        void launchRound()
      }
    } else if (engine.phase === 'running') {
      audio.updateClimb(engine.multiplier)
      for (const m of AUDIO_MILESTONES) {
        if (engine.multiplier >= m && !playedMilestones.has(m)) {
          playedMilestones.add(m)
          audio.playMilestone()
        }
      }
    }

    if (tick.autoCashed.length > 0) {
      for (const ev of tick.autoCashed) handleCashOutEvent(ev)
    }

    if (tick.crashed) {
      audio.playCrash()
      paintHistory()
      if (tick.lostSlots.includes(1) && autoCfg.enabled) {
        const lostAmt = engine.slot(1).amount
        autoCfg.sessionNet = floor2(autoCfg.sessionNet - lostAmt)
        paintAutoStatus()
      }
    }

    if (tick.readyForNextRound) {
      markers = []
      engine.beginWaiting(now, CRASH_COUNTDOWN_MS)
      if (autoCfg.enabled) {
        tryQueueAutoBet()
      }
    }

    paintHud()
    stageCanvas.render(now, {
      phase: engine.phase,
      elapsedMs: lastElapsedMs,
      multiplier: engine.multiplier,
      countdownMs: engine.countdownMs,
      markers,
      reducedMotion,
    })

    raf = window.requestAnimationFrame(frame)
  }

  raf = window.requestAnimationFrame(frame)
  window.addEventListener('beforeunload', () => {
    window.cancelAnimationFrame(raf)
    stageCanvas.destroy()
    audio.destroy()
  })
}
