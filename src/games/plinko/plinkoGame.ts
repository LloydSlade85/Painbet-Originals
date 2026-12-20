import { ArenaAmbientFx } from '../../shell/arenaAmbientFx.ts'
import type { GameInstance, GameMountContext, GamePlugin } from '../types.ts'
import { arenaImageSrc } from '../arenas.ts'
import {
  PLINKO_ARENAS,
  enabledArenas,
  setActiveArena,
  subscribeArena,
  type PlinkoArena,
} from './arenas.ts'
import {
  PLINKO_DEFAULT_RISK,
  PLINKO_DEFAULT_ROWS,
  PLINKO_MAX_ROWS,
  PLINKO_MIN_ROWS,
  PLINKO_RISKS,
  clampRisk,
  clampRows,
  formatHitChance,
  formatPlinkoMult,
  quotePlinko,
  type PlinkoRisk,
} from './math.ts'
import { PlinkoCanvas } from './plinkoCanvas.ts'

interface RecentDrop {
  multiplier: number
  win: boolean
}

function preloadArenaArt(): void {
  for (const arena of enabledArenas()) {
    const image = new Image()
    image.src = arenaImageSrc(arena)
  }
}

let stageArtToken = 0

function loadStageArt(stage: HTMLElement, arena: PlinkoArena, ambient: ArenaAmbientFx): void {
  const url = arenaImageSrc(arena)
  ambient.setArena(arena.id)
  ambient.setVideoSrc(arena.videoSrc, url)

  const layers = Array.from(stage.querySelectorAll<HTMLElement>('.plinko-stage-bg'))
  const active = layers.find((layer) => layer.classList.contains('is-active'))
  const incoming = layers.find((layer) => layer !== active) ?? layers[0]
  if (!incoming) return
  if (active?.dataset.asset === url) return

  const token = ++stageArtToken
  const image = new Image()
  image.decoding = 'async'
  image.onload = () => {
    void image.decode().catch(() => undefined).then(() => {
      if (token !== stageArtToken) return
      incoming.style.backgroundImage = `url("${url}")`
      incoming.dataset.asset = url
      const switcher = stage.querySelector('.arena-switcher')
      if (switcher) stage.insertBefore(incoming, switcher)
      incoming.classList.add('is-active')
      if (active && active !== incoming) {
        window.setTimeout(() => {
          if (token !== stageArtToken) return
          active.classList.remove('is-active')
        }, 300)
      }
      stage.classList.add('has-art')
      stage.classList.remove('fallback-art')
    })
  }
  image.onerror = () => {
    if (token !== stageArtToken) return
    for (const layer of layers) {
      layer.style.backgroundImage = ''
      layer.classList.remove('is-active')
      delete layer.dataset.asset
    }
    stage.classList.add('fallback-art')
    stage.classList.remove('has-art')
  }
  image.src = url
}

export const plinkoPlugin: GamePlugin = {
  id: 'plinko',
  mount(ctx: GameMountContext): GameInstance {
    let rows = PLINKO_DEFAULT_ROWS
    let risk: PlinkoRisk = PLINKO_DEFAULT_RISK
    let instant = false
    let inFlight = 0
    const recent: RecentDrop[] = []
    const ambient = new ArenaAmbientFx()
    const board = new PlinkoCanvas()

    ctx.stageEl.innerHTML = `
      <div class="plinko-stage fallback-art" id="plinko-stage">
        <div class="plinko-stage-bg" data-layer="a" aria-hidden="true"></div>
        <div class="plinko-stage-bg" data-layer="b" aria-hidden="true"></div>
        <div class="arena-switcher" id="arena-switcher">
          <button type="button" class="arena-pill" id="arena-pill" aria-haspopup="listbox" aria-expanded="false">
            <span id="arena-pill-label">Trauma Drop</span>
            <span class="switcher-caret">▾</span>
          </button>
          <div class="arena-menu hidden" id="arena-menu" role="listbox"></div>
        </div>
        <div class="plinko-recent" id="plinko-recent"><span class="history-empty">No drops yet</span></div>
        <div class="plinko-flash" id="plinko-flash"></div>
      </div>
    `

    ctx.controlsEl.innerHTML = `
      <div class="plinko-controls">
        <div class="plinko-risk" role="group" aria-label="Risk level">
          ${PLINKO_RISKS.map((level) => `<button type="button" class="btn plinko-risk-btn ${level === risk ? 'active' : ''}" data-risk="${level}">${level.toUpperCase()}</button>`).join('')}
        </div>
        <label class="target-pill plinko-rows-pill" for="plinko-rows">
          <span>ROWS</span>
          <select id="plinko-rows">
            ${Array.from({ length: PLINKO_MAX_ROWS - PLINKO_MIN_ROWS + 1 }, (_, i) => {
              const value = PLINKO_MIN_ROWS + i
              return `<option value="${value}" ${value === rows ? 'selected' : ''}>${value}</option>`
            }).join('')}
          </select>
        </label>
        <button type="button" class="btn plinko-instant" id="plinko-instant" aria-pressed="false">INSTANT</button>
        <div class="quote-strip" aria-live="polite">
          <div class="quote-cell"><span class="stat-k">MAX WIN</span><span class="stat-v" id="plinko-max">110×</span></div>
          <div class="quote-cell"><span class="stat-k">RTP</span><span class="stat-v" id="plinko-rtp">99.00%</span></div>
          <div class="quote-cell"><span class="stat-k">EDGE HIT</span><span class="stat-v" id="plinko-edge">0.0031%</span></div>
        </div>
      </div>
    `

    const stage = ctx.stageEl.querySelector('#plinko-stage') as HTMLElement
    const recentEl = ctx.stageEl.querySelector('#plinko-recent') as HTMLElement
    const flash = ctx.stageEl.querySelector('#plinko-flash') as HTMLElement
    const rowsSelect = ctx.controlsEl.querySelector('#plinko-rows') as HTMLSelectElement
    const maxEl = ctx.controlsEl.querySelector('#plinko-max') as HTMLElement
    const rtpEl = ctx.controlsEl.querySelector('#plinko-rtp') as HTMLElement
    const edgeEl = ctx.controlsEl.querySelector('#plinko-edge') as HTMLElement
    const instantBtn = ctx.controlsEl.querySelector('#plinko-instant') as HTMLButtonElement
    const arenaMenu = stage.querySelector('#arena-menu') as HTMLElement
    const arenaPill = stage.querySelector('#arena-pill') as HTMLButtonElement
    const arenaLabel = stage.querySelector('#arena-pill-label') as HTMLElement

    ambient.attach(stage)
    board.attach(stage, {
      onPeg: (row, total) => ctx.audio.peg(row, total),
      onLand: (drop) => {
        if (drop.multiplier >= 1) ctx.audio.bucketWin(drop.multiplier)
        else ctx.audio.bucketHit()
      },
    })

    const paintArenaMenu = (active: PlinkoArena) => {
      arenaLabel.textContent = active.title
      stage.dataset.arena = active.id
      arenaMenu.innerHTML = PLINKO_ARENAS.map((arena) => {
        const state = arena.enabled ? (arena.id === active.id ? 'active' : '') : 'locked'
        return `<button type="button" class="arena-option ${state}" data-arena="${arena.id}" ${arena.enabled ? '' : 'disabled'}>
          <span>${arena.title}</span>
          <em>${arena.id === active.id ? 'LIVE' : arena.videoSrc ? 'LOOP' : arena.enabled ? 'READY' : 'SOON'}</em>
        </button>`
      }).join('')
    }

    const applyArena = (arena: PlinkoArena) => {
      paintArenaMenu(arena)
      loadStageArt(stage, arena, ambient)
    }

    preloadArenaArt()
    const unsubscribeArena = subscribeArena(applyArena)

    arenaPill.addEventListener('click', (event) => {
      event.stopPropagation()
      ctx.audio.click()
      const open = arenaMenu.classList.toggle('hidden') === false
      arenaPill.setAttribute('aria-expanded', String(open))
    })
    arenaMenu.addEventListener('click', (event) => {
      const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-arena]')
      if (!btn || btn.disabled) return
      ctx.audio.click()
      setActiveArena(btn.dataset.arena ?? '')
      arenaMenu.classList.add('hidden')
      arenaPill.setAttribute('aria-expanded', 'false')
    })
    stage.addEventListener('click', () => {
      arenaMenu.classList.add('hidden')
      arenaPill.setAttribute('aria-expanded', 'false')
    })

    const paintQuote = () => {
      const quote = quotePlinko(risk, rows, ctx.getRtp())
      rows = quote.rows
      risk = quote.risk
      rowsSelect.value = String(rows)
      maxEl.textContent = formatPlinkoMult(quote.maxMultiplier)
      rtpEl.textContent = `${quote.expectedRtp.toFixed(2)}%`
      edgeEl.textContent = formatHitChance(quote.probabilities[0] ?? 0)
      ctx.controlsEl.querySelectorAll<HTMLButtonElement>('.plinko-risk-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.risk === risk)
      })
      board.setBoard(rows, quote.multipliers, quote.probabilities, ctx.getBet(), ctx.getSession().limits.maxWin)
      ctx.onQuoteChange()
    }

    const paintRecent = () => {
      if (recent.length === 0) {
        recentEl.innerHTML = '<span class="history-empty">No drops yet</span>'
        return
      }
      recentEl.innerHTML = recent
        .slice(0, 14)
        .map((item) => `<span class="hist-pill ${item.win ? 'win' : 'loss'}">${formatPlinkoMult(item.multiplier)}</span>`)
        .join('')
    }

    ctx.controlsEl.querySelector('.plinko-risk')?.addEventListener('click', (event) => {
      const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-risk]')
      if (!btn) return
      ctx.audio.click()
      risk = clampRisk(btn.dataset.risk)
      paintQuote()
    })
    rowsSelect.addEventListener('change', () => {
      ctx.audio.click()
      rows = clampRows(Number(rowsSelect.value))
      paintQuote()
    })
    instantBtn.addEventListener('click', () => {
      ctx.audio.click()
      instant = !instant
      instantBtn.classList.toggle('active', instant)
      instantBtn.setAttribute('aria-pressed', String(instant))
    })

    paintQuote()
    paintRecent()

    return {
      id: 'plinko',
      actionLabel: () => (inFlight > 0 ? `DROP · ${inFlight}` : 'DROP BALL'),
      refreshQuote: paintQuote,
      destroy: () => {
        unsubscribeArena()
        ambient.destroy()
        board.destroy()
        ctx.stageEl.innerHTML = ''
        ctx.controlsEl.innerHTML = ''
      },
      play: async ({ bet, idempotencyKey }) => {
        inFlight += 1
        ctx.onQuoteChange()
        ambient.setIntensity(0.55)
        try {
          const result = await ctx.rgs.placeBet({
            gameId: 'plinko',
            bet,
            params: { rows, risk },
            idempotencyKey,
          })
          ctx.onSessionSync?.()
          const steps = Array.isArray(result.outcome.steps)
            ? (result.outcome.steps as Array<0 | 1>)
            : []
          const bucket = Number(result.outcome.bucket ?? 0)
          const multiplier = Number(result.outcome.multiplier ?? result.multiplier)
          const turbo = ctx.getTurbo?.() ?? false
          void board.drop({
            id: result.roundId,
            steps,
            bucket,
            multiplier,
            payout: result.payout,
            profit: result.profit,
            bet,
            instant: instant || turbo,
          }).then(() => {
            recent.unshift({ multiplier, win: multiplier >= 1 })
            paintRecent()
            flash.className = `plinko-flash ${multiplier >= 1 ? 'win' : 'loss'}`
            window.setTimeout(() => {
              flash.className = 'plinko-flash'
            }, 280)
            ctx.onRound(result)
          }).finally(() => {
            inFlight = Math.max(0, inFlight - 1)
            ctx.onQuoteChange()
            ambient.setIntensity(inFlight > 0 ? 0.4 : 0.15)
          })
          return result
        } catch (error) {
          inFlight = Math.max(0, inFlight - 1)
          ctx.onQuoteChange()
          throw error
        }
      },
    }
  },
}
