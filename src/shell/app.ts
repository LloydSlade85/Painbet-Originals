import { arenasForGame } from '../games/arenas.ts'
import { ORIGINALS, gameMeta } from '../games/registry.ts'
import { getPlugin } from '../games/plugins.ts'
import type { GameInstance } from '../games/types.ts'
import { createRgsAdapter } from '../rgs/index.ts'
import type { RgsAdapter } from '../rgs/adapter.ts'
import {
  RTP_PRESETS,
  type RoundResult,
  type RtpPreset,
  type SessionSnapshot,
} from '../rgs/types.ts'
import { SfxEngine } from './audio.ts'
import { clampBet, formatCoin, formatRoll, uid } from './format.ts'
import { isFullscreen, toggleFullscreen } from './fullscreen.ts'
import { howToPlayGuide } from './howToPlay.ts'
import { WinCelebration } from './celebration.ts'
import { autoCtaLabel, autoRulesLabel, countActiveAutoRules } from './autoPlay.ts'
import { goToRoute, hrefForRoute, readRequestedGame, readRoute, writeGameUrl, type PlayableGameId } from './gameUrl.ts'
import { formatLimboMult } from '../games/limbo/math.ts'
import { formatPlinkoMult } from '../games/plinko/math.ts'
import { publicUrl } from './publicUrl.ts'

type PlayMode = 'manual' | 'auto'
type AdjustMode = 'reset' | 'increase'

interface HistoryItem {
  result: RoundResult
}

export async function bootApp(root: HTMLElement): Promise<void> {
  const rgs: RgsAdapter = createRgsAdapter()
  const audio = new SfxEngine()
  const celebration = new WinCelebration(audio)
  let gameId: PlayableGameId = readRequestedGame()
  let session = await rgs.launchSession({ gameId, currency: 'COIN', rtp: 99 })
  let unsubArena = () => {}
  let game: GameInstance | null = null
  let bet = 10
  let playMode: PlayMode = 'manual'
  let autoRunning = false
  let autoStop = false
  let autoTurbo = false
  let autoRemaining = 10
  let autoInfinite = false
  const history: HistoryItem[] = []

  root.innerHTML = `
    <div class="app-shell">
      <header class="topbar">
        <div class="brand-group">
          <a class="brand-home" href="${hrefForRoute('lobby')}" title="All Originals">
            <img src="${publicUrl('assets/img/painbet_logo.svg')}" alt="Pain.bet" class="brand-logo" />
          </a>
          <a class="hub-back" href="${hrefForRoute('lobby')}">← HUB</a>
          <div class="brand-title-wrap">
            <span class="brand-game" id="brand-game">DICE</span>
            <span class="brand-tag">ORIGINALS</span>
          </div>
          <button type="button" class="switcher-pill" id="btn-switcher" aria-haspopup="listbox">
            <span id="switcher-label">DICE</span>
            <span class="switcher-caret">▾</span>
          </button>
        </div>
        <div class="hud-right">
          <button type="button" class="balance-pill" id="btn-balance" title="Demo balance — tap to refill">
            <span class="coin-icon">COIN</span>
            <span id="balance-value">10,000.00</span>
          </button>
          <button type="button" class="btn icon-btn" id="btn-howto" title="How to play" aria-label="How to play">?</button>
          <button type="button" class="btn icon-btn" id="btn-audio" title="Mute toggle" aria-label="Mute toggle">🔇</button>
          <button type="button" class="btn icon-btn" id="btn-history" title="History" aria-label="History">⏱</button>
          <button type="button" class="btn icon-btn" id="btn-settings" title="Settings / Provably Fair" aria-label="Settings and Provably Fair">⚙</button>
        </div>
      </header>

      <main class="workspace">
        <div class="game-cabinet" id="game-cabinet">
          <section class="stage-column">
            <div class="stage" id="stage-root"></div>
          </section>
          <aside class="control-panel" id="control-panel">
            <div class="cockpit-top">
              <div id="game-controls"></div>
              <div class="mode-toggle" role="tablist" aria-label="Manual or Auto">
                <button type="button" class="btn mode-tab active" data-play="manual">MANUAL</button>
                <button type="button" class="btn mode-tab" data-play="auto">AUTO</button>
              </div>
            </div>
            <div class="panel-section bet-section">
              <div class="section-head">
                <label class="section-label" for="bet-input">BET (COIN)</label>
                <span class="house-edge-pill" id="house-edge">House edge 1.00%</span>
              </div>
              <div class="input-row">
                <div class="input-box">
                  <span class="input-prefix">◉</span>
                  <input id="bet-input" type="number" min="0.1" step="0.1" value="10.00" />
                </div>
              </div>
              <div class="preset-row" id="preset-row">
                <button type="button" class="btn btn-preset" data-bet="1">1</button>
                <button type="button" class="btn btn-preset" data-bet="10">10</button>
                <button type="button" class="btn btn-preset" data-bet="50">50</button>
                <button type="button" class="btn btn-preset" data-bet="100">100</button>
                <button type="button" class="btn btn-mini" id="btn-half">½</button>
                <button type="button" class="btn btn-mini" id="btn-double">2×</button>
                <button type="button" class="btn btn-preset" data-bet="max">MAX</button>
              </div>
              <div class="auto-row hidden" id="auto-row">
                <div class="auto-count-pills" id="auto-count-pills">
                  <button type="button" class="btn auto-count-pill active" data-count="10">10</button>
                  <button type="button" class="btn auto-count-pill" data-count="25">25</button>
                  <button type="button" class="btn auto-count-pill" data-count="50">50</button>
                  <button type="button" class="btn auto-count-pill" data-count="0">∞</button>
                </div>
                <label class="auto-count-pill-input" for="auto-count">
                  <input id="auto-count" type="number" min="0" value="10" inputmode="numeric" />
                </label>
                <button type="button" class="btn auto-rules-btn" id="btn-auto-rules">
                  <span class="auto-rules-dot hidden" id="auto-rules-dot"></span>
                  <span id="auto-rules-label">Rules</span>
                </button>
                <button type="button" class="btn auto-turbo-btn" id="btn-auto-turbo" aria-pressed="false">Turbo</button>
              </div>
            </div>
            <button type="button" class="btn btn-primary btn-action" id="btn-play">ROLL DICE</button>
            <p class="status-line" id="status-line">Demo session · Provably Fair HMAC-SHA256</p>
            <div class="history-strip hidden" aria-hidden="true">
              <div class="history-pills" id="live-history"></div>
            </div>
          </aside>
        </div>
      </main>
    </div>

    <div class="sheet-backdrop hidden" id="switcher-backdrop"></div>
    <div class="switcher-sheet hidden" id="switcher-sheet" role="listbox"></div>

    <div class="history-backdrop" id="history-backdrop"></div>
    <aside class="history-drawer" id="history-drawer">
      <div class="drawer-head">
        <strong>HISTORY</strong>
        <button type="button" class="btn btn-mini" id="btn-close-history">✕</button>
      </div>
      <div class="drawer-body" id="history-list"><p class="history-empty">No rounds yet.</p></div>
    </aside>

    <div class="overlay hidden auto-rules-overlay" id="auto-rules-modal">
      <div class="modal-card auto-rules-sheet">
        <div class="modal-head">
          <h2>Auto Rules</h2>
          <button type="button" class="btn btn-mini" id="btn-close-auto-rules">✕</button>
        </div>
        <div class="modal-body">
          <div class="auto-grid">
            <label>Stop on profit <input id="auto-profit" type="number" min="0" value="0" /></label>
            <label>Stop on loss <input id="auto-loss" type="number" min="0" value="0" /></label>
          </div>
          <div class="auto-grid">
            <label>On win
              <select id="auto-win-mode">
                <option value="reset">Reset</option>
                <option value="increase">Increase %</option>
              </select>
            </label>
            <label>Win % <input id="auto-win-pct" type="number" min="0" value="0" /></label>
            <label>On loss
              <select id="auto-loss-mode">
                <option value="reset">Reset</option>
                <option value="increase">Increase %</option>
              </select>
            </label>
            <label>Loss % <input id="auto-loss-pct" type="number" min="0" value="0" /></label>
          </div>
        </div>
      </div>
    </div>

    <div class="overlay hidden" id="howto-modal">
      <div class="modal-card howto-card">
        <div class="modal-head">
          <h2 id="howto-title">How to Play</h2>
          <button type="button" class="btn btn-mini" id="btn-close-howto">✕</button>
        </div>
        <div class="modal-body" id="howto-body"></div>
      </div>
    </div>

    <div class="overlay hidden" id="settings-modal">
      <div class="modal-card">
        <div class="modal-head">
          <h2>Settings</h2>
          <button type="button" class="btn btn-mini" id="btn-close-settings">✕</button>
        </div>
        <div class="modal-body">
          <p class="modal-desc">RTP is configurable per game. Changing it live-recalculates win chance, multiplier, and house edge.</p>
          <div class="rtp-grid" id="rtp-grid"></div>
          <div class="fair-field">
            <label>Arena</label>
            <div class="arena-settings" id="arena-settings"></div>
          </div>
          <div class="fair-actions">
            <button type="button" class="btn btn-chip" id="btn-fullscreen">Fullscreen</button>
            <button type="button" class="btn btn-primary" id="btn-open-fair">Provably Fair</button>
          </div>
        </div>
      </div>
    </div>

    <div class="overlay hidden" id="fair-modal">
      <div class="modal-card">
        <div class="modal-head">
          <h2>Provably Fair</h2>
          <button type="button" class="btn btn-mini" id="btn-close-fair">✕</button>
        </div>
        <div class="modal-body">
          <p class="modal-desc">Each roll is <code>HMAC-SHA256(serverSeed, clientSeed:nonce:cursor)</code>. The hashed server seed is shown before play and revealed on rotate.</p>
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
          <div class="fair-row" id="vf-dice-fields">
            <div class="fair-field"><label>Mode</label>
              <select id="vf-mode"><option value="under">Roll Under</option><option value="over">Roll Over</option></select>
            </div>
            <div class="fair-field"><label>Target</label><input id="vf-target" type="number" value="50" step="0.01" /></div>
          </div>
          <div class="fair-row hidden" id="vf-limbo-fields">
            <div class="fair-field"><label>Target multiplier</label><input id="vf-limbo-target" type="number" value="2" step="0.01" min="1.01" /></div>
          </div>
          <div class="fair-row hidden" id="vf-plinko-fields">
            <div class="fair-field"><label>Risk</label>
              <select id="vf-plinko-risk"><option value="low">Low</option><option value="medium" selected>Medium</option><option value="high">High</option></select>
            </div>
            <div class="fair-field"><label>Rows</label><input id="vf-plinko-rows" type="number" value="16" min="8" max="16" /></div>
          </div>
          <button type="button" class="btn btn-chip" id="btn-verify">Verify round</button>
          <div class="fair-audit" id="vf-result">Enter a revealed seed to verify a round.</div>
        </div>
      </div>
    </div>
  `

  const $ = <T extends HTMLElement>(id: string) => root.querySelector(`#${id}`) as T

  const balanceValue = $('balance-value')
  const betInput = $<HTMLInputElement>('bet-input')
  const playBtn = $<HTMLButtonElement>('btn-play')
  const autoCountInput = $<HTMLInputElement>('auto-count')
  const statusLine = $('status-line')
  const liveHistory = $('live-history')
  const historyList = $('history-list')
  const rtpGrid = $('rtp-grid')
  const arenaSettings = $('arena-settings')
  const switcherSheet = $('switcher-sheet')

  const currentSession = (): SessionSnapshot => session

  let shownBalance = 0
  let balanceRaf = 0
  const refreshBalance = (pulseWin = false) => {
    const next = session.balance
    if (balanceRaf) cancelAnimationFrame(balanceRaf)
    if (!pulseWin || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      shownBalance = next
      balanceValue.textContent = formatCoin(next)
      $('btn-balance').classList.remove('win-pulse')
      return
    }
    const from = shownBalance
    const start = performance.now()
    $('btn-balance').classList.remove('win-pulse')
    void $('btn-balance').offsetWidth
    $('btn-balance').classList.add('win-pulse')
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 420)
      shownBalance = from + (next - from) * (1 - (1 - t) ** 3)
      balanceValue.textContent = formatCoin(shownBalance)
      if (t < 1) balanceRaf = requestAnimationFrame(tick)
      else {
        shownBalance = next
        balanceValue.textContent = formatCoin(next)
        balanceRaf = 0
      }
    }
    balanceRaf = requestAnimationFrame(tick)
  }

  const refreshFairness = () => {
    $<HTMLInputElement>('pf-hash').value = session.fairness.hashedServerSeed
    $<HTMLInputElement>('pf-client').value = session.fairness.clientSeed
    $<HTMLInputElement>('pf-nonce').value = String(session.fairness.nonce)
    if (session.fairness.previousServerSeed) {
      $('pf-revealed').classList.remove('hidden')
      $('pf-prev-seed').textContent = session.fairness.previousServerSeed
      $<HTMLInputElement>('vf-server').value = session.fairness.previousServerSeed
      $<HTMLInputElement>('vf-client').value = session.fairness.clientSeed
    }
  }

  const refreshHowToPlay = () => {
    const guide = howToPlayGuide(gameId, session.rtp)
    $('howto-title').textContent = guide.title
    $('howto-body').innerHTML = `
      <ol class="howto-steps">
        ${guide.steps
          .map(
            (step) => `<li class="howto-step">
              <span class="howto-n">${step.n}</span>
              <div>
                <strong>${step.title}</strong>
                <p>${step.body}</p>
              </div>
            </li>`,
          )
          .join('')}
      </ol>
      <div class="howto-meta">
        <span>${guide.rtpLabel}</span>
        <span>${guide.houseEdgeLabel}</span>
      </div>
      <p class="modal-desc">${guide.fairness}</p>
    `
  }

  const refreshRtp = () => {
    rtpGrid.innerHTML = RTP_PRESETS.map(
      (rtp) =>
        `<button type="button" class="btn rtp-btn ${session.rtp === rtp ? 'active' : ''}" data-rtp="${rtp}">${rtp}%</button>`,
    ).join('')
    $('house-edge').textContent = `House edge ${(100 - session.rtp).toFixed(2)}%`
    refreshHowToPlay()
    game?.refreshQuote()
  }

  const refreshArenaSettings = () => {
    const store = arenasForGame(gameId)
    const active = store.getActive()
    root.querySelector('.app-shell')?.setAttribute('data-arena', active.id)
    arenaSettings.innerHTML = store.list.map((arena) => {
      const state = arena.enabled ? (arena.id === active.id ? 'active' : '') : 'locked'
      return `<button type="button" class="btn arena-option ${state}" data-arena="${arena.id}" ${arena.enabled ? '' : 'disabled'}>
        <span>${arena.title}</span>
        <em>${arena.id === active.id ? 'LIVE' : arena.videoSrc ? 'LOOP' : arena.enabled ? 'READY' : 'SOON'}</em>
      </button>`
    }).join('')
  }

  const bindArenas = () => {
    unsubArena()
    unsubArena = arenasForGame(gameId).subscribe(() => refreshArenaSettings())
    refreshArenaSettings()
  }

  const historyLabel = (result: RoundResult) => {
    if (result.gameId === 'limbo') return formatLimboMult(Number(result.outcome.result ?? 1))
    if (result.gameId === 'plinko') return formatPlinkoMult(Number(result.outcome.multiplier ?? result.multiplier))
    if (result.gameId === 'coin-flip') return String(result.outcome.side ?? result.outcome.result ?? 'flip').toUpperCase()
    return formatRoll(Number(result.outcome.roll ?? 0))
  }

  const refreshVerifyFields = () => {
    $('vf-dice-fields').classList.toggle('hidden', gameId !== 'dice')
    $('vf-limbo-fields').classList.toggle('hidden', gameId !== 'limbo')
    $('vf-plinko-fields').classList.toggle('hidden', gameId !== 'plinko')
    $('control-panel').classList.toggle('game-coin', gameId === 'coin-flip')
  }

  const setBet = (value: number) => {
    bet = clampBet(value, session.limits.min, session.limits.max, Math.max(session.balance, session.limits.min))
    betInput.value = bet.toFixed(2)
    game?.refreshQuote()
  }

  const paintHistory = () => {
    if (history.length === 0) {
      liveHistory.innerHTML = '<span class="history-empty">Waiting for the first roll</span>'
      historyList.innerHTML = '<p class="history-empty">No rounds yet.</p>'
      return
    }
    liveHistory.innerHTML = history
      .slice(0, 16)
      .map((item) => {
        return `<span class="hist-pill ${item.result.win ? 'win' : 'loss'}">${historyLabel(item.result)}</span>`
      })
      .join('')
    historyList.innerHTML = history
      .map((item) => {
        return `<div class="hist-row ${item.result.win ? 'win' : 'loss'}">
          <span>${historyLabel(item.result)}</span>
          <span>${item.result.win ? 'WIN' : 'LOSS'}</span>
          <span>${item.result.gameId === 'plinko' ? formatPlinkoMult(item.result.multiplier) : `${item.result.multiplier.toFixed(4)}×`}</span>
          <span>${formatCoin(item.result.profit)}</span>
          <span>n${item.result.nonce}</span>
        </div>`
      })
      .join('')
  }

  const mountGame = (id: PlayableGameId) => {
    celebration.skip()
    game?.destroy()
    game = null
    gameId = id
    const meta = gameMeta(id)
    $('brand-game').textContent = meta.short
    $('switcher-label').textContent = meta.short
    document.title = `Pain.bet Originals — ${meta.title}`
    writeGameUrl(id)
    $('control-panel').classList.toggle('game-limbo', id === 'limbo')
    $('control-panel').classList.toggle('game-dice', id === 'dice')
    $('control-panel').classList.toggle('game-plinko', id === 'plinko')
    bindArenas()
    refreshVerifyFields()
    switcherSheet.querySelectorAll('.switcher-item').forEach((el) => {
      el.classList.toggle('active', (el as HTMLButtonElement).dataset.game === id)
    })
    const plugin = getPlugin(id)
    const stage = $('stage-root')
    const controls = $('game-controls')
    if (!plugin) {
      stage.innerHTML = `<div class="planned-stage"><strong>${meta.title}</strong><span>Planned Original · same RGS + shell</span></div>`
      controls.innerHTML = ''
      playBtn.disabled = true
      playBtn.textContent = `${meta.short} SOON`
      celebration.destroy()
      return
    }
    playBtn.disabled = false
    game = plugin.mount({
      stageEl: stage,
      controlsEl: controls,
      rgs,
      audio,
      getSession: currentSession,
      getBet: () => bet,
      getRtp: () => session.rtp,
      getTurbo: () => autoTurbo && autoRunning,
      onSessionSync: () => {
        const latest = rgs.getSession()
        if (latest) session = latest
        refreshBalance()
        refreshFairness()
      },
      onRound: (result) => {
        session = { ...session, balance: result.balance, fairness: { ...session.fairness, nonce: result.nonce + 1 } }
        const latest = rgs.getSession()
        if (latest) session = latest
        history.unshift({ result })
        refreshBalance(result.win)
        refreshFairness()
        paintHistory()
        const stage = $('stage-root')
        if (autoRunning && autoTurbo) {
          celebration.skip()
        } else if (result.win) {
          celebration.playWin({
            payout: result.payout,
            multiplier: result.multiplier,
            origin: stage.querySelector('#limbo-mult') ?? stage.querySelector('#dice-cube') ?? stage.querySelector('#plinko-stage') ?? stage,
            anchor: stage.querySelector('#limbo-callout') ?? stage.querySelector('#dice-rule-badge') ?? stage.querySelector('#plinko-recent') ?? stage,
            showPayoutFloat: !stage.querySelector('#limbo-mult') && !stage.querySelector('#plinko-stage'),
          })
        } else {
          celebration.playLose({
            die: stage.querySelector('#limbo-mult') ?? stage.querySelector('#dice-cube') ?? stage.querySelector('#plinko-stage'),
            pin: stage.querySelector('#limbo-callout') ?? stage.querySelector('#dice-bar-pin'),
          })
        }
        statusLine.textContent = result.win
          ? `Win ${formatCoin(result.payout)} COIN · nonce ${result.nonce}`
          : `Loss · ${historyLabel(result)} · nonce ${result.nonce}`
      },
      onQuoteChange: () => {
        paintPlayButton()
      },
    })
    paintPlayButton()
    celebration.attach($('stage-root'))
    refreshHowToPlay()
  }

  const playOnce = async (): Promise<RoundResult | null> => {
    if (!game) return null
    celebration.skip()
    if (!game.streakActive?.() && session.balance < bet) {
      statusLine.textContent = 'Not enough COIN — tap the balance pill to refill.'
      return null
    }
    if (!autoRunning && gameId !== 'plinko') playBtn.disabled = true
    try {
      return await game.play({ bet, idempotencyKey: uid('bet') })
    } catch (error) {
      statusLine.textContent = error instanceof Error ? error.message : 'Bet failed'
      return null
    } finally {
      if (gameId !== 'plinko') playBtn.disabled = false
      paintPlayButton()
    }
  }

  const readAutoRules = () => ({
    stopProfit: Number($<HTMLInputElement>('auto-profit').value),
    stopLoss: Number($<HTMLInputElement>('auto-loss').value),
    winMode: $<HTMLSelectElement>('auto-win-mode').value as AdjustMode,
    lossMode: $<HTMLSelectElement>('auto-loss-mode').value as AdjustMode,
    winPct: Number($<HTMLInputElement>('auto-win-pct').value),
    lossPct: Number($<HTMLInputElement>('auto-loss-pct').value),
  })

  const paintAutoRules = () => {
    const active = countActiveAutoRules(readAutoRules())
    $('auto-rules-label').textContent = autoRulesLabel(active)
    $('auto-rules-dot').classList.toggle('hidden', active === 0)
    $('btn-auto-rules').classList.toggle('has-rules', active > 0)
  }

  const paintAutoCount = () => {
    const count = Math.max(0, Number(autoCountInput.value) || 0)
    autoCountInput.value = String(count)
    autoInfinite = count === 0
    if (!autoRunning) autoRemaining = count
    root.querySelectorAll<HTMLButtonElement>('.auto-count-pill').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.count) === count)
    })
  }

  const paintPlayButton = () => {
    playBtn.classList.toggle('is-auto-running', autoRunning)
    if (playMode === 'auto' || autoRunning) {
      playBtn.textContent = autoCtaLabel({
        running: autoRunning,
        remaining: autoRemaining,
        infinite: autoInfinite,
      })
      return
    }
    playBtn.textContent = game?.actionLabel() ?? 'PLAY'
  }

  const setPlayMode = (next: PlayMode) => {
    playMode = next
    root.querySelectorAll('.mode-tab').forEach((el) => {
      el.classList.toggle('active', (el as HTMLButtonElement).dataset.play === next)
    })
    $('preset-row').classList.toggle('hidden', next === 'auto')
    $('auto-row').classList.toggle('hidden', next !== 'auto')
    $('control-panel').classList.toggle('is-auto', next === 'auto')
    paintPlayButton()
  }

  const runAutobet = async () => {
    autoRunning = true
    autoStop = false
    playBtn.disabled = false
    const baseBet = bet
    const startCount = Math.max(0, Number(autoCountInput.value) || 0)
    autoInfinite = startCount === 0
    autoRemaining = startCount
    paintPlayButton()
    const rules = readAutoRules()
    let profit = 0
    let placed = 0

    while (!autoStop && (autoInfinite || placed < startCount)) {
      const result = await playOnce()
      if (!result) break
      if (gameId === 'coin-flip' && game?.streakActive?.()) await game.cashOut?.()
      placed += 1
      if (!autoInfinite) autoRemaining = Math.max(0, startCount - placed)
      paintPlayButton()
      profit += result.profit
      if (result.win) {
        setBet(rules.winMode === 'reset' ? baseBet : bet * (1 + rules.winPct / 100))
      } else {
        setBet(rules.lossMode === 'reset' ? baseBet : bet * (1 + rules.lossPct / 100))
      }
      if (rules.stopProfit > 0 && profit >= rules.stopProfit) break
      if (rules.stopLoss > 0 && profit <= -rules.stopLoss) break
      if (autoTurbo) celebration.skip()
      await new Promise((resolve) => setTimeout(resolve, autoTurbo ? 40 : 180))
    }

    autoRunning = false
    playBtn.disabled = false
    autoRemaining = startCount
    paintPlayButton()
    setBet(baseBet)
  }

  arenaSettings.addEventListener('click', (event) => {
    const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-arena]')
    if (!btn || btn.disabled) return
    audio.click()
    arenasForGame(gameId).setActive(btn.dataset.arena ?? '')
  })

  rtpGrid.addEventListener('click', async (event) => {
    const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-rtp]')
    if (!btn) return
    audio.click()
    session = await rgs.setRtp(Number(btn.dataset.rtp) as RtpPreset)
    refreshRtp()
  })

  root.querySelector('#btn-switcher')?.addEventListener('click', () => {
    audio.click()
    switcherSheet.classList.toggle('hidden')
    $('switcher-backdrop').classList.toggle('hidden')
  })
  $('switcher-backdrop').addEventListener('click', () => {
    switcherSheet.classList.add('hidden')
    $('switcher-backdrop').classList.add('hidden')
  })
  switcherSheet.innerHTML = [
    `<button type="button" class="switcher-item" data-game="lobby">
      <span>All Originals (Lobby)</span>
      <em>HUB</em>
    </button>`,
    `<button type="button" class="switcher-item" data-game="operation">
      <span>Operation</span>
      <em>LIVE</em>
    </button>`,
    ...ORIGINALS.filter((item) => item.status === 'live').map(
      (item) =>
        `<button type="button" class="switcher-item ${item.id === gameId ? 'active' : ''}" data-game="${item.id}">
          <span>${item.title}</span>
          <em>LIVE</em>
        </button>`,
    ),
  ].join('')
  switcherSheet.addEventListener('click', (event) => {
    const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-game]')
    if (!btn || autoRunning) return
    audio.click()
    const next = btn.dataset.game
    if (next === 'lobby' || next === 'operation' || next === 'code-red' || next === 'my-sick-buffalo' || next === 'muay-thai' || next === 'crash') {
      goToRoute(next)
      return
    }
    mountGame(btn.dataset.game as PlayableGameId)
    switcherSheet.classList.add('hidden')
    $('switcher-backdrop').classList.add('hidden')
  })
  const syncGameFromUrl = () => {
    const route = readRoute()
    if (route === 'lobby' || route === 'operation' || route === 'code-red' || route === 'my-sick-buffalo' || route === 'muay-thai' || route === 'crash') {
      goToRoute(route)
      return
    }
    if (route !== gameId && !autoRunning) mountGame(route)
  }
  window.addEventListener('popstate', syncGameFromUrl)
  window.addEventListener('hashchange', syncGameFromUrl)

  $('btn-balance').addEventListener('click', async () => {
    audio.click()
    session = await rgs.refillDemo(10000)
    refreshBalance()
    statusLine.textContent = 'Demo balance refilled +10,000.00 COIN'
  })

  $('btn-audio').addEventListener('click', async () => {
    audio.setMuted(!audio.muted)
    $('btn-audio').textContent = audio.muted ? '🔇' : '🔊'
    if (!audio.muted) {
      await audio.unlock()
      audio.click()
    }
  })

  const openHistory = (open: boolean) => {
    document.body.classList.toggle('history-open', open)
  }
  $('btn-history').addEventListener('click', () => {
    audio.click()
    openHistory(!document.body.classList.contains('history-open'))
  })
  $('btn-close-history').addEventListener('click', () => openHistory(false))
  $('history-backdrop').addEventListener('click', () => openHistory(false))

  $('btn-howto').addEventListener('click', () => {
    audio.click()
    refreshHowToPlay()
    $('howto-modal').classList.remove('hidden')
  })
  $('btn-close-howto').addEventListener('click', () => $('howto-modal').classList.add('hidden'))
  $('howto-modal').addEventListener('click', (event) => {
    if (event.target === $('howto-modal')) $('howto-modal').classList.add('hidden')
  })

  $('btn-settings').addEventListener('click', () => {
    audio.click()
    $('settings-modal').classList.remove('hidden')
  })
  $('btn-close-settings').addEventListener('click', () => $('settings-modal').classList.add('hidden'))
  $('btn-open-fair').addEventListener('click', () => {
    $('settings-modal').classList.add('hidden')
    $('fair-modal').classList.remove('hidden')
    refreshFairness()
  })
  $('btn-close-fair').addEventListener('click', () => $('fair-modal').classList.add('hidden'))
  $('btn-fullscreen').addEventListener('click', async () => {
    const on = await toggleFullscreen()
    $('btn-fullscreen').textContent = on || isFullscreen() ? 'Exit fullscreen' : 'Fullscreen'
  })

  $('btn-save-client').addEventListener('click', async () => {
    session = await rgs.setClientSeed($<HTMLInputElement>('pf-client').value)
    refreshFairness()
  })
  $('btn-rotate').addEventListener('click', async () => {
    session = await rgs.rotateSeed()
    refreshFairness()
  })
  $('btn-verify').addEventListener('click', async () => {
    const verified = await rgs.verifyRound({
      gameId,
      serverSeed: $<HTMLInputElement>('vf-server').value.trim(),
      clientSeed: $<HTMLInputElement>('vf-client').value.trim(),
      nonce: Number($<HTMLInputElement>('vf-nonce').value),
      params:
        gameId === 'limbo'
          ? { target: Number($<HTMLInputElement>('vf-limbo-target').value) }
          : gameId === 'plinko'
            ? {
                risk: $<HTMLSelectElement>('vf-plinko-risk').value,
                rows: Number($<HTMLInputElement>('vf-plinko-rows').value),
              }
            : {
                mode: $<HTMLSelectElement>('vf-mode').value,
                target: Number($<HTMLInputElement>('vf-target').value),
              },
      rtp: session.rtp,
    })
    if (gameId === 'limbo') {
      $('vf-result').textContent = `Verified result ${formatLimboMult(Number(verified.outcome.result))} · ${verified.outcome.win ? 'WIN' : 'LOSS'} · target ${formatLimboMult(Number(verified.outcome.target))}`
      return
    }
    if (gameId === 'plinko') {
      $('vf-result').textContent = `Verified bucket ${Number(verified.outcome.bucket)} · ${formatPlinkoMult(Number(verified.outcome.multiplier))} · ${verified.outcome.win ? 'WIN' : 'LOSS'}`
      return
    }
    if (gameId === 'coin-flip') {
      $('vf-result').textContent = `Verified flip ${String(verified.outcome.result).toUpperCase()} · float ${Number(verified.outcome.float).toFixed(6)}`
      return
    }
    const roll = Number(verified.outcome.roll)
    $('vf-result').textContent = `Verified roll ${formatRoll(roll)} · ${verified.outcome.win ? 'WIN' : 'LOSS'} · ${Number(verified.outcome.multiplier).toFixed(4)}×`
  })

  root.querySelectorAll<HTMLButtonElement>('.mode-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (autoRunning) return
      audio.click()
      setPlayMode(btn.dataset.play === 'auto' ? 'auto' : 'manual')
    })
  })

  $('auto-count-pills').addEventListener('click', (event) => {
    const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-count]')
    if (!btn || autoRunning) return
    audio.click()
    autoCountInput.value = btn.dataset.count ?? '10'
    paintAutoCount()
    paintPlayButton()
  })
  autoCountInput.addEventListener('change', () => {
    paintAutoCount()
    paintPlayButton()
  })
  $('btn-auto-rules').addEventListener('click', () => {
    audio.click()
    paintAutoRules()
    $('auto-rules-modal').classList.remove('hidden')
  })
  $('btn-close-auto-rules').addEventListener('click', () => {
    paintAutoRules()
    $('auto-rules-modal').classList.add('hidden')
  })
  $('auto-rules-modal').addEventListener('click', (event) => {
    if (event.target === $('auto-rules-modal')) {
      paintAutoRules()
      $('auto-rules-modal').classList.add('hidden')
    }
  })
  $('auto-rules-modal').addEventListener('change', () => paintAutoRules())
  $('btn-auto-turbo').addEventListener('click', () => {
    audio.click()
    autoTurbo = !autoTurbo
    $('btn-auto-turbo').classList.toggle('active', autoTurbo)
    $('btn-auto-turbo').setAttribute('aria-pressed', String(autoTurbo))
  })

  betInput.addEventListener('change', () => setBet(Number(betInput.value)))
  $('btn-half').addEventListener('click', () => {
    audio.click()
    setBet(bet / 2)
  })
  $('btn-double').addEventListener('click', () => {
    audio.click()
    setBet(bet * 2)
  })
  root.querySelectorAll<HTMLButtonElement>('.btn-preset').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.click()
      setBet(btn.dataset.bet === 'max' ? session.balance : Number(btn.dataset.bet))
    })
  })

  playBtn.addEventListener('click', async () => {
    audio.click()
    if (autoRunning) {
      autoStop = true
      return
    }
    if (playMode === 'auto') {
      await runAutobet()
      return
    }
    await playOnce()
  })

  shownBalance = session.balance
  refreshBalance()
  refreshFairness()
  refreshRtp()
  paintAutoCount()
  paintAutoRules()
  setBet(10)
  mountGame(gameId)
  paintHistory()
}
