import { formatCoin, formatRoll } from '../../shell/format.ts'
import { ArenaAmbientFx } from '../../shell/arenaAmbientFx.ts'
import type { GameInstance, GameMountContext, GamePlugin } from '../types.ts'
import type { RoundResult } from '../../rgs/types.ts'
import { arenaImageSrc } from '../arenas.ts'
import {
  DICE_ARENAS,
  enabledArenas,
  setActiveArena,
  subscribeArena,
  type DiceArena,
} from './arenas.ts'
import {
  clampTarget,
  DICE_MAX_TARGET,
  DICE_MIN_TARGET,
  potentialWin,
  quoteDice,
  type DiceMode,
} from './math.ts'
import { diceLoseZone, diceRulePreview, diceRuleVerdict, diceWinZone } from './rules.ts'

interface RecentRoll {
  roll: number
  win: boolean
}

interface LastVerdict {
  roll: number
  win: boolean
  profit: number
  target: number
  mode: DiceMode
}

function preloadArenaArt(): void {
  for (const arena of enabledArenas()) {
    const image = new Image()
    image.src = arenaImageSrc(arena)
  }
}

let stageArtToken = 0

function loadStageArt(stage: HTMLElement, arena: DiceArena, ambient: ArenaAmbientFx): void {
  const url = arenaImageSrc(arena)
  ambient.setArena(arena.id)
  ambient.setVideoSrc(arena.videoSrc, url)

  const layers = Array.from(stage.querySelectorAll<HTMLElement>('.dice-stage-bg'))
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

function zoneCenter(left: number, width: number): number {
  return left + width / 2
}

export const dicePlugin: GamePlugin = {
  id: 'dice',
  mount(ctx: GameMountContext): GameInstance {
    let mode: DiceMode = 'under'
    let target = 50
    let busy = false
    let lastVerdict: LastVerdict | null = null
    const recent: RecentRoll[] = []
    const ambient = new ArenaAmbientFx()

    ctx.stageEl.innerHTML = `
      <div class="dice-stage fallback-art" id="dice-stage">
        <div class="dice-stage-bg" data-layer="a" aria-hidden="true"></div>
        <div class="dice-stage-bg" data-layer="b" aria-hidden="true"></div>
        <div class="arena-switcher" id="arena-switcher">
          <button type="button" class="arena-pill" id="arena-pill" aria-haspopup="listbox" aria-expanded="false">
            <span id="arena-pill-label">Pain Ward</span>
            <span class="switcher-caret">▾</span>
          </button>
          <div class="arena-menu hidden" id="arena-menu" role="listbox"></div>
        </div>
        <div class="dice-tray">
          <div class="die-stack">
            <div class="die-scene">
              <div class="die" id="dice-cube">
                <div class="die-face front" id="dice-face-front">?</div>
                <div class="die-face back">+</div>
                <div class="die-face right">Rx</div>
                <div class="die-face left">IV</div>
                <div class="die-face top">✚</div>
                <div class="die-face bottom">☠</div>
              </div>
            </div>
            <div class="surgical-tray" aria-hidden="true"></div>
          </div>
          <div class="roll-rule" id="dice-rule-badge">WIN IF ROLL &lt; 50.00</div>
        </div>
        <div class="dice-bar-wrap">
          <div
            class="dice-bar"
            id="dice-bar"
            role="slider"
            tabindex="0"
            aria-label="Dice target"
            aria-valuemin="${DICE_MIN_TARGET}"
            aria-valuemax="${DICE_MAX_TARGET}"
            aria-valuenow="50"
          >
            <div class="dice-bar-lose" id="dice-bar-lose"></div>
            <div class="dice-bar-win" id="dice-bar-win"></div>
            <span class="dice-bar-tag win" id="dice-bar-win-tag">WIN</span>
            <span class="dice-bar-tag lose" id="dice-bar-lose-tag">LOSE</span>
            <div class="dice-bar-target" id="dice-bar-target"><span>50.00</span></div>
            <div class="dice-bar-pin hidden" id="dice-bar-pin"><i></i><span>00.00</span></div>
          </div>
          <div class="dice-arc-scale"><span>0</span><span>25</span><span>50</span><span>75</span><span>100</span></div>
        </div>
        <div class="dice-recent" id="dice-recent"><span class="history-empty">No rolls yet</span></div>
        <div class="dice-flash" id="dice-flash"></div>
      </div>
    `

    ctx.controlsEl.innerHTML = `
      <div class="dice-controls">
        <div class="dice-mode-toggle" role="group" aria-label="Roll Under or Roll Over">
          <button type="button" class="btn mode-btn active" data-mode="under">UNDER</button>
          <button type="button" class="btn mode-flip" id="dice-flip" title="Flip Roll Under / Over">⇄</button>
          <button type="button" class="btn mode-btn" data-mode="over">OVER</button>
        </div>
        <label class="target-pill" for="dice-target-input">
          <span>TARGET</span>
          <input id="dice-target-input" type="number" min="${DICE_MIN_TARGET}" max="${DICE_MAX_TARGET}" step="0.01" value="50.00" />
        </label>
        <div class="quote-strip" aria-live="polite">
          <div class="quote-cell"><span class="stat-k">WIN CHANCE</span><span class="stat-v" id="dice-chance">50.00%</span></div>
          <div class="quote-cell"><span class="stat-k">MULTIPLIER</span><span class="stat-v" id="dice-mult">1.9800×</span></div>
          <div class="quote-cell"><span class="stat-k">PAYOUT</span><span class="stat-v" id="dice-payout">0.00</span></div>
        </div>
      </div>
    `

    const stage = ctx.stageEl.querySelector('#dice-stage') as HTMLElement
    const cube = ctx.stageEl.querySelector('#dice-cube') as HTMLElement
    const badge = ctx.stageEl.querySelector('#dice-rule-badge') as HTMLElement
    const bar = ctx.stageEl.querySelector('#dice-bar') as HTMLElement
    const winZone = ctx.stageEl.querySelector('#dice-bar-win') as HTMLElement
    const loseZone = ctx.stageEl.querySelector('#dice-bar-lose') as HTMLElement
    const winTag = ctx.stageEl.querySelector('#dice-bar-win-tag') as HTMLElement
    const loseTag = ctx.stageEl.querySelector('#dice-bar-lose-tag') as HTMLElement
    const marker = ctx.stageEl.querySelector('#dice-bar-target') as HTMLElement
    const pin = ctx.stageEl.querySelector('#dice-bar-pin') as HTMLElement
    const recentEl = ctx.stageEl.querySelector('#dice-recent') as HTMLElement
    const flash = ctx.stageEl.querySelector('#dice-flash') as HTMLElement
    const targetInput = ctx.controlsEl.querySelector('#dice-target-input') as HTMLInputElement
    const chanceEl = ctx.controlsEl.querySelector('#dice-chance') as HTMLElement
    const multEl = ctx.controlsEl.querySelector('#dice-mult') as HTMLElement
    const payoutEl = ctx.controlsEl.querySelector('#dice-payout') as HTMLElement

    const arenaMenu = stage.querySelector('#arena-menu') as HTMLElement
    const arenaPill = stage.querySelector('#arena-pill') as HTMLButtonElement
    const arenaLabel = stage.querySelector('#arena-pill-label') as HTMLElement
    ambient.attach(stage)

    const paintArenaMenu = (active: DiceArena) => {
      arenaLabel.textContent = active.title
      stage.dataset.arena = active.id
      arenaMenu.innerHTML = DICE_ARENAS.map((arena) => {
        const state = arena.enabled ? (arena.id === active.id ? 'active' : '') : 'locked'
        return `<button type="button" class="arena-option ${state}" data-arena="${arena.id}" ${arena.enabled ? '' : 'disabled'}>
          <span>${arena.title}</span>
          <em>${arena.id === active.id ? 'LIVE' : arena.videoSrc ? 'LOOP' : arena.enabled ? 'READY' : 'SOON'}</em>
        </button>`
      }).join('')
    }

    const applyArena = (arena: DiceArena) => {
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
    const closeArenaMenu = () => {
      arenaMenu.classList.add('hidden')
      arenaPill.setAttribute('aria-expanded', 'false')
    }
    stage.addEventListener('click', closeArenaMenu)

    const quote = () => quoteDice(target, mode, ctx.getRtp())

    const paintBadge = () => {
      if (lastVerdict && lastVerdict.target === target && lastVerdict.mode === mode) {
        badge.textContent = diceRuleVerdict(lastVerdict)
        badge.className = `roll-rule ${lastVerdict.win ? 'win' : 'loss'}`
        return
      }
      badge.textContent = diceRulePreview(mode, target)
      badge.className = 'roll-rule'
    }

    const paintQuote = () => {
      const q = quote()
      target = q.target
      if (document.activeElement !== targetInput) targetInput.value = q.target.toFixed(2)
      chanceEl.textContent = `${q.winChance.toFixed(2)}%`
      multEl.textContent = `${q.multiplier.toFixed(4)}×`
      payoutEl.textContent = formatCoin(Math.min(ctx.getSession().limits.maxWin, potentialWin(ctx.getBet(), q.multiplier)))
      marker.style.left = `${q.target}%`
      marker.querySelector('span')!.textContent = q.target.toFixed(2)
      bar.setAttribute('aria-valuenow', q.target.toFixed(2))
      bar.setAttribute('aria-valuetext', diceRulePreview(q.mode, q.target))

      const win = diceWinZone(q.mode, q.target)
      const lose = diceLoseZone(q.mode, q.target)
      winZone.style.left = `${win.left}%`
      winZone.style.width = `${win.width}%`
      loseZone.style.left = `${lose.left}%`
      loseZone.style.width = `${lose.width}%`
      winTag.style.left = `${zoneCenter(win.left, win.width)}%`
      loseTag.style.left = `${zoneCenter(lose.left, lose.width)}%`
      winTag.classList.toggle('hidden', win.width < 14)
      loseTag.classList.toggle('hidden', lose.width < 14)
      bar.classList.toggle('over', q.mode === 'over')

      ctx.controlsEl.querySelectorAll<HTMLButtonElement>('.mode-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.mode === mode)
      })
      paintBadge()
      ctx.onQuoteChange()
    }

    const paintRecent = () => {
      if (recent.length === 0) {
        recentEl.innerHTML = '<span class="history-empty">No rolls yet</span>'
        return
      }
      recentEl.innerHTML = recent
        .slice(0, 12)
        .map((item) => `<span class="hist-pill ${item.win ? 'win' : 'loss'}">${formatRoll(item.roll)}</span>`)
        .join('')
    }

    const setTarget = (value: number) => {
      const next = clampTarget(value)
      if (next !== target) lastVerdict = null
      target = next
      paintQuote()
    }

    const setMode = (next: DiceMode) => {
      if (next !== mode) lastVerdict = null
      mode = next
      paintQuote()
    }

    const targetFromPointer = (clientX: number) => {
      const rect = bar.getBoundingClientRect()
      if (rect.width <= 0) return
      const pct = ((clientX - rect.left) / rect.width) * 100
      setTarget(pct)
    }

    let dragging = false
    bar.addEventListener('pointerdown', (event) => {
      if (busy) return
      event.preventDefault()
      event.stopPropagation()
      dragging = true
      bar.setPointerCapture(event.pointerId)
      targetFromPointer(event.clientX)
    })
    bar.addEventListener('pointermove', (event) => {
      if (!dragging) return
      targetFromPointer(event.clientX)
    })
    const endDrag = (event: PointerEvent) => {
      if (!dragging) return
      dragging = false
      if (bar.hasPointerCapture(event.pointerId)) bar.releasePointerCapture(event.pointerId)
    }
    bar.addEventListener('pointerup', endDrag)
    bar.addEventListener('pointercancel', endDrag)
    bar.addEventListener('keydown', (event) => {
      if (busy) return
      if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
        event.preventDefault()
        setTarget(target - (event.shiftKey ? 1 : 0.01))
      } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
        event.preventDefault()
        setTarget(target + (event.shiftKey ? 1 : 0.01))
      } else if (event.key === 'Home') {
        event.preventDefault()
        setTarget(DICE_MIN_TARGET)
      } else if (event.key === 'End') {
        event.preventDefault()
        setTarget(DICE_MAX_TARGET)
      }
    })

    targetInput.addEventListener('change', () => setTarget(Number(targetInput.value)))
    targetInput.addEventListener('input', () => {
      const value = Number(targetInput.value)
      if (Number.isFinite(value)) setTarget(value)
    })
    ctx.controlsEl.querySelectorAll<HTMLButtonElement>('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.audio.click()
        setMode(btn.dataset.mode === 'over' ? 'over' : 'under')
      })
    })
    ctx.controlsEl.querySelector('#dice-flip')?.addEventListener('click', () => {
      ctx.audio.click()
      setMode(mode === 'under' ? 'over' : 'under')
    })

    const animateRoll = async (result: RoundResult) => {
      const roll = Number(result.outcome.roll)
      cube.classList.remove('rolling')
      void cube.offsetWidth
      cube.classList.add('rolling')
      badge.textContent = 'ROLLING'
      badge.className = 'roll-rule'
      pin.classList.add('hidden')
      await new Promise((resolve) => setTimeout(resolve, 620))
      cube.classList.remove('rolling')
      const front = cube.querySelector('#dice-face-front')
      if (front) front.textContent = formatRoll(roll)
      lastVerdict = {
        roll,
        win: result.win,
        profit: result.profit,
        target,
        mode,
      }
      paintBadge()
      cube.classList.toggle('die-win', result.win)
      cube.classList.toggle('die-loss', !result.win)
      pin.classList.remove('hidden')
      pin.style.left = `${roll}%`
      pin.classList.toggle('edge-left', roll < 8)
      pin.classList.toggle('edge-right', roll > 92)
      pin.querySelector('span')!.textContent = formatRoll(roll)
      pin.classList.toggle('win', result.win)
      pin.classList.toggle('loss', !result.win)
      pin.classList.remove('landed')
      void pin.offsetWidth
      pin.classList.add('landed')
      flash.className = `dice-flash ${result.win ? 'win' : 'loss'}`
      window.setTimeout(() => {
        flash.className = 'dice-flash'
      }, 420)
      recent.unshift({ roll, win: result.win })
      paintRecent()
      ambient.setIntensity(result.win ? 0.45 : 0.2)
    }

    paintQuote()
    paintRecent()

    return {
      id: 'dice',
      actionLabel: () => (busy ? 'ROLLING…' : 'ROLL DICE'),
      refreshQuote: paintQuote,
      destroy: () => {
        unsubscribeArena()
        ambient.destroy()
        ctx.stageEl.innerHTML = ''
        ctx.controlsEl.innerHTML = ''
      },
      play: async ({ bet, idempotencyKey }) => {
        if (busy) throw new Error('Roll already in progress')
        busy = true
        cube.classList.remove('die-win', 'die-loss', 'die-thud')
        bar.classList.add('is-locked')
        ambient.setIntensity(0.7)
        ctx.audio.rattle()
        try {
          const result = await ctx.rgs.placeBet({
            gameId: 'dice',
            bet,
            params: { mode, target },
            idempotencyKey,
          })
          await animateRoll(result)
          ctx.onRound(result)
          return result
        } finally {
          busy = false
          bar.classList.remove('is-locked')
        }
      },
    }
  },
}
