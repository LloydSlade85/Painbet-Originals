import { formatCoin } from '../../shell/format.ts'
import { ArenaAmbientFx } from '../../shell/arenaAmbientFx.ts'
import type { GameInstance, GameMountContext, GamePlugin } from '../types.ts'
import type { RoundResult } from '../../rgs/types.ts'
import { arenaImageSrc } from '../arenas.ts'
import {
  LIMBO_ARENAS,
  enabledArenas,
  setActiveArena,
  subscribeArena,
  type LimboArena,
} from './arenas.ts'
import {
  LIMBO_DEFAULT_TARGET,
  LIMBO_MAX_TARGET,
  LIMBO_MIN_TARGET,
  clampLimboTarget,
  formatLimboMult,
  formatWinChance,
  potentialWin,
  quoteLimbo,
} from './math.ts'
import { limboThresholdProgress } from './rules.ts'
import { LimboStageCanvas, type LimboPhase } from './limboStageCanvas.ts'

interface RecentClimb {
  result: number
  win: boolean
}

interface LastVerdict {
  result: number
  win: boolean
  profit: number
  target: number
}

function preloadArenaArt(): void {
  for (const arena of enabledArenas()) {
    const image = new Image()
    image.src = arenaImageSrc(arena)
  }
}

let stageArtToken = 0

function loadStageArt(stage: HTMLElement, arena: LimboArena, ambient: ArenaAmbientFx): void {
  const url = arenaImageSrc(arena)
  ambient.setArena(arena.id)
  ambient.setVideoSrc(arena.videoSrc, url)

  const layers = Array.from(stage.querySelectorAll<HTMLElement>('.limbo-stage-bg'))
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

export const limboPlugin: GamePlugin = {
  id: 'limbo',
  mount(ctx: GameMountContext): GameInstance {
    let target = LIMBO_DEFAULT_TARGET
    let busy = false
    let lastVerdict: LastVerdict | null = null
    const recent: RecentClimb[] = []
    const ambient = new ArenaAmbientFx()
    const reactor = new LimboStageCanvas()

    ctx.stageEl.innerHTML = `
      <div class="limbo-stage fallback-art" id="limbo-stage">
        <div class="limbo-stage-bg" data-layer="a" aria-hidden="true"></div>
        <div class="limbo-stage-bg" data-layer="b" aria-hidden="true"></div>
        <div class="arena-switcher" id="arena-switcher">
          <button type="button" class="arena-pill" id="arena-pill" aria-haspopup="listbox" aria-expanded="false">
            <span id="arena-pill-label">Shock Bay</span>
            <span class="switcher-caret">▾</span>
          </button>
          <div class="arena-menu hidden" id="arena-menu" role="listbox"></div>
        </div>
        <div class="limbo-hero" id="limbo-hero">
          <div class="limbo-mult" id="limbo-mult">1.00×</div>
          <div class="limbo-callout" id="limbo-callout">BEAT 2.00× · 49.50%</div>
        </div>
        <div class="limbo-recent" id="limbo-recent"><span class="history-empty">No climbs yet</span></div>
        <div class="limbo-flash" id="limbo-flash"></div>
      </div>
    `

    ctx.controlsEl.innerHTML = `
      <div class="limbo-controls">
        <div class="limbo-target-block">
          <label class="target-pill limbo-target-pill" for="limbo-target-input">
            <span>TARGET</span>
            <input id="limbo-target-input" type="number" min="${LIMBO_MIN_TARGET}" max="${LIMBO_MAX_TARGET}" step="0.01" value="2.00" />
            <em>×</em>
          </label>
          <div class="limbo-chips" id="limbo-chips">
            <button type="button" class="btn limbo-chip" data-target="1.5">1.5×</button>
            <button type="button" class="btn limbo-chip active" data-target="2">2×</button>
            <button type="button" class="btn limbo-chip" data-target="5">5×</button>
            <button type="button" class="btn limbo-chip" data-target="10">10×</button>
          </div>
        </div>
        <div class="quote-strip" aria-live="polite">
          <div class="quote-cell"><span class="stat-k">WIN CHANCE</span><span class="stat-v" id="limbo-chance">49.50%</span></div>
          <div class="quote-cell"><span class="stat-k">TARGET</span><span class="stat-v" id="limbo-target-stat">2.00×</span></div>
          <div class="quote-cell"><span class="stat-k">PAYOUT</span><span class="stat-v" id="limbo-payout">20.00</span></div>
        </div>
      </div>
    `

    const stage = ctx.stageEl.querySelector('#limbo-stage') as HTMLElement
    const multEl = ctx.stageEl.querySelector('#limbo-mult') as HTMLElement
    const callout = ctx.stageEl.querySelector('#limbo-callout') as HTMLElement
    const recentEl = ctx.stageEl.querySelector('#limbo-recent') as HTMLElement
    const flash = ctx.stageEl.querySelector('#limbo-flash') as HTMLElement
    const targetInput = ctx.controlsEl.querySelector('#limbo-target-input') as HTMLInputElement
    const chanceEl = ctx.controlsEl.querySelector('#limbo-chance') as HTMLElement
    const targetStat = ctx.controlsEl.querySelector('#limbo-target-stat') as HTMLElement
    const payoutEl = ctx.controlsEl.querySelector('#limbo-payout') as HTMLElement
    const arenaMenu = stage.querySelector('#arena-menu') as HTMLElement
    const arenaPill = stage.querySelector('#arena-pill') as HTMLButtonElement
    const arenaLabel = stage.querySelector('#arena-pill-label') as HTMLElement

    ambient.attach(stage)
    reactor.attach(stage, multEl)

    const paintArenaMenu = (active: LimboArena) => {
      arenaLabel.textContent = active.title
      stage.dataset.arena = active.id
      reactor.setArena(active.id)
      arenaMenu.innerHTML = LIMBO_ARENAS.map((arena) => {
        const state = arena.enabled ? (arena.id === active.id ? 'active' : '') : 'locked'
        return `<button type="button" class="arena-option ${state}" data-arena="${arena.id}" ${arena.enabled ? '' : 'disabled'}>
          <span>${arena.title}</span>
          <em>${arena.id === active.id ? 'LIVE' : arena.videoSrc ? 'LOOP' : arena.enabled ? 'READY' : 'SOON'}</em>
        </button>`
      }).join('')
    }

    const applyArena = (arena: LimboArena) => {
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

    const paintCallout = (phase: LimboPhase) => {
      if (phase === 'win' && lastVerdict) {
        const profit = lastVerdict.profit >= 0 ? `+${formatCoin(lastVerdict.profit)}` : formatCoin(lastVerdict.profit)
        callout.textContent = `WIN ${profit}`
        callout.className = 'limbo-callout win'
        return
      }
      if (phase === 'bust' && lastVerdict) {
        callout.textContent = `BUST · NEEDED ${lastVerdict.target.toFixed(2)}×`
        callout.className = 'limbo-callout loss'
        return
      }
      if (phase === 'climb') {
        callout.textContent = `CLIMBING · TARGET ${target.toFixed(2)}×`
        callout.className = 'limbo-callout climb'
        return
      }
      const chance = quoteLimbo(target, ctx.getRtp()).winChance
      callout.textContent = `BEAT ${target.toFixed(2)}× · ${formatWinChance(chance)}`
      callout.className = 'limbo-callout'
    }

    const paintClimb = (current: number, phase: LimboPhase, win: boolean | null) => {
      multEl.textContent = formatLimboMult(current)
      const crossed = current >= target
      multEl.classList.toggle('win', phase === 'win' || (phase === 'climb' && crossed))
      multEl.classList.toggle('loss', phase === 'bust' || (win === false && phase !== 'climb'))
      multEl.classList.toggle('climbing', phase === 'climb')
      multEl.classList.toggle('win-punch', phase === 'win')
      const progress = limboThresholdProgress(current, target)
      reactor.setFrame({ current, target, progress, phase })
      ambient.setIntensity(Math.min(1.4, progress + (current > 1 ? Math.log10(current) * 0.15 : 0)))
      paintCallout(phase)
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      if (phase === 'climb' && !reduced) {
        const mag = 0.6 + progress * 2.2
        const now = performance.now()
        stage.style.transform = `translate(${Math.sin(now / 26) * mag}px, ${Math.cos(now / 31) * mag * 0.55}px)`
      } else {
        stage.style.transform = ''
      }
    }

    const paintQuote = () => {
      const q = quoteLimbo(target, ctx.getRtp())
      target = q.target
      if (document.activeElement !== targetInput) targetInput.value = q.target.toFixed(2)
      chanceEl.textContent = formatWinChance(q.winChance)
      targetStat.textContent = formatLimboMult(q.target)
      payoutEl.textContent = formatCoin(Math.min(ctx.getSession().limits.maxWin, potentialWin(ctx.getBet(), q.multiplier)))
      ctx.controlsEl.querySelectorAll<HTMLButtonElement>('.limbo-chip').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.target) === q.target)
      })
      if (!busy && !lastVerdict) paintClimb(1, 'idle', null)
      else if (!busy && lastVerdict) paintCallout(lastVerdict.win ? 'win' : 'bust')
      else paintCallout('idle')
      ctx.onQuoteChange()
    }

    const paintRecent = () => {
      if (recent.length === 0) {
        recentEl.innerHTML = '<span class="history-empty">No climbs yet</span>'
        return
      }
      recentEl.innerHTML = recent
        .slice(0, 12)
        .map((item) => `<span class="hist-pill ${item.win ? 'win' : 'loss'}">${formatLimboMult(item.result)}</span>`)
        .join('')
    }

    const setTarget = (value: number) => {
      const next = clampLimboTarget(value)
      if (next !== target) lastVerdict = null
      target = next
      paintQuote()
    }

    targetInput.addEventListener('change', () => setTarget(Number(targetInput.value)))
    targetInput.addEventListener('input', () => {
      const value = Number(targetInput.value)
      if (Number.isFinite(value)) setTarget(value)
    })
    ctx.controlsEl.querySelector('#limbo-chips')?.addEventListener('click', (event) => {
      const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-target]')
      if (!btn || busy) return
      ctx.audio.click()
      setTarget(Number(btn.dataset.target))
    })

    const climbTo = (result: number, win: boolean) => {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const turbo = ctx.getTurbo?.() ?? false
      const duration = reduced ? 0 : turbo ? 140 : 780
      const start = performance.now()
      return new Promise<void>((resolve) => {
        const tick = (now: number) => {
          const t = duration === 0 ? 1 : Math.min(1, (now - start) / duration)
          const eased = 1 - (1 - t) ** 3
          const current = 1 + (result - 1) * eased
          if (t < 1) paintClimb(current, 'climb', null)
          else paintClimb(result, win ? 'win' : 'bust', win)
          if (t < 1) requestAnimationFrame(tick)
          else resolve()
        }
        requestAnimationFrame(tick)
      })
    }

    const animateClimb = async (round: RoundResult) => {
      const result = Number(round.outcome.result)
      lastVerdict = {
        result,
        win: round.win,
        profit: round.profit,
        target,
      }
      await climbTo(result, round.win)
      flash.className = `limbo-flash ${round.win ? 'win' : 'loss'}`
      window.setTimeout(() => {
        flash.className = 'limbo-flash'
      }, 420)
      recent.unshift({ result, win: round.win })
      paintRecent()
      ambient.setIntensity(round.win ? 0.35 : 0.15)
      stage.style.transform = ''
    }

    paintQuote()
    paintRecent()

    return {
      id: 'limbo',
      actionLabel: () => (busy ? 'CLIMBING…' : 'PLAY LIMBO'),
      refreshQuote: paintQuote,
      destroy: () => {
        unsubscribeArena()
        ambient.destroy()
        reactor.destroy()
        ctx.stageEl.innerHTML = ''
        ctx.controlsEl.innerHTML = ''
      },
      play: async ({ bet, idempotencyKey }) => {
        if (busy) throw new Error('Climb already in progress')
        busy = true
        lastVerdict = null
        multEl.classList.remove('win', 'loss', 'win-punch')
        ctx.audio.rattle()
        try {
          const result = await ctx.rgs.placeBet({
            gameId: 'limbo',
            bet,
            params: { target },
            idempotencyKey,
          })
          await animateClimb(result)
          ctx.onRound(result)
          return result
        } finally {
          busy = false
        }
      },
    }
  },
}
