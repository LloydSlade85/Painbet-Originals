import { publicUrl } from '../../shell/publicUrl.ts'
import { formatCoin } from '../../shell/format.ts'
import type { GameInstance, GameMountContext, GamePlugin } from '../types.ts'
import type { MultiStepRound, RoundResult, RtpPreset } from '../../rgs/types.ts'
import {
  clampCoinSide,
  coinWinChance,
  formatCoinMult,
  nextCoinSpin,
  streakMultiplier,
  type CoinSide,
} from './math.ts'

function resultFromRound(round: MultiStepRound, win: boolean): RoundResult {
  return {
    roundId: round.roundId,
    gameId: 'coin-flip',
    bet: round.bet,
    payout: win ? round.payout : 0,
    profit: win ? round.payout - round.bet : -round.bet,
    win,
    multiplier: win ? round.multiplier : 0,
    nonce: round.nonce,
    rtp: 99,
    hashedServerSeed: '',
    clientSeed: '',
    outcome: { ...round.publicState, side: round.publicState.result },
    balance: round.balance,
  }
}

export const coinFlipPlugin: GamePlugin = {
  id: 'coin-flip',
  mount(ctx: GameMountContext): GameInstance {
    const restored = ctx.rgs.getActiveRound?.('coin-flip') ?? null
    let active: MultiStepRound | null = restored && restored.status === 'active' ? restored : null
    let pick: CoinSide = active ? clampCoinSide(active.publicState.pick) : 'heads'
    let busy = false
    let spin = active && active.step > 0 && clampCoinSide(active.publicState.result ?? pick) === 'tails' ? 180 : 0

    ctx.stageEl.innerHTML = `
      <div class="coin-stage" id="coin-stage">
        <img class="coin-arena" src="${publicUrl('arenas/coin-flip-arena.png')}" alt="" />
        <div class="coin-hud">
          <div class="coin-streak" id="coin-streak">STREAK 0</div>
          <div class="coin-mult" id="coin-mult">1.00×</div>
          <div class="coin-callout" id="coin-callout">PICK HEADS OR TAILS</div>
        </div>
        <div class="coin-scene">
          <div class="coin-3d" id="coin-3d">
            ${Array.from({ length: 12 }, (_, i) => {
              const z = (i - 5.5) * 1.15
              return `<span class="coin-edge" style="transform:translateZ(${z.toFixed(2)}px)"></span>`
            }).join('')}
            <div class="coin-face heads">
              <img src="${publicUrl('coin-flip/coin-heads.webp')}" alt="Heads" draggable="false" />
            </div>
            <div class="coin-face tails">
              <img src="${publicUrl('coin-flip/coin-tails.webp')}" alt="Tails" draggable="false" />
            </div>
          </div>
        </div>
      </div>
    `
    ctx.controlsEl.innerHTML = `
      <div class="coin-controls">
        <div class="coin-pick-block">
          <div class="section-head"><span class="section-label">PICK A SIDE</span></div>
          <div class="coin-picks">
            <button type="button" class="btn coin-pick active" data-side="heads">HEADS</button>
            <button type="button" class="btn coin-pick" data-side="tails">TAILS</button>
          </div>
        </div>
        <div class="coin-quote">
          <span>WIN CHANCE <b id="coin-chance">50.00%</b></span>
          <span>NEXT <b id="coin-next">1.98×</b></span>
          <span>PAYOUT <b id="coin-payout">0.00</b></span>
        </div>
        <button type="button" class="btn coin-cash hidden" id="coin-cash">CASH OUT</button>
      </div>
    `

    const coin = ctx.stageEl.querySelector('#coin-3d') as HTMLElement
    const streakEl = ctx.stageEl.querySelector('#coin-streak') as HTMLElement
    const multEl = ctx.stageEl.querySelector('#coin-mult') as HTMLElement
    const callout = ctx.stageEl.querySelector('#coin-callout') as HTMLElement
    const cashBtn = ctx.controlsEl.querySelector('#coin-cash') as HTMLButtonElement

    const paint = () => {
      const rawActiveRtp = active?.publicState?.rtp
      const rtp: RtpPreset =
        rawActiveRtp === 96 || rawActiveRtp === 97 || rawActiveRtp === 98 || rawActiveRtp === 99
          ? rawActiveRtp
          : ctx.getRtp()
      const maxWin = ctx.getSession().limits.maxWin
      const wins = active?.step ?? 0
      const next = streakMultiplier(wins + 1, rtp)
      const nextPayout = Math.min(maxWin, Math.floor(ctx.getBet() * next * 100 + 1e-9) / 100)
      ctx.controlsEl.querySelector('#coin-chance')!.textContent = `${coinWinChance().toFixed(2)}%`
      ctx.controlsEl.querySelector('#coin-next')!.textContent = formatCoinMult(next)
      ctx.controlsEl.querySelector('#coin-payout')!.textContent = formatCoin(
        active && active.step > 0 ? Math.min(maxWin, active.payout) : nextPayout,
      )
      streakEl.textContent = `STREAK ${wins}`
      multEl.textContent = formatCoinMult(active && active.step > 0 ? active.multiplier : 1)
      const canCash = Boolean(active && active.step > 0 && active.status === 'active')
      cashBtn.classList.toggle('hidden', !canCash)
      cashBtn.disabled = busy || !canCash
      cashBtn.textContent = active && active.step > 0 ? `CASH OUT ${formatCoin(active.payout)}` : 'CASH OUT'
      ctx.controlsEl.querySelectorAll<HTMLButtonElement>('.coin-pick').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.side === pick)
        btn.disabled = busy
      })
      ctx.onQuoteChange()
    }

    const flipTo = (side: CoinSide) => {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const turns = reduced ? 0 : 5
      const target = nextCoinSpin(spin, side, turns)
      spin = target
      coin.style.transition = reduced ? 'none' : 'transform 1.15s cubic-bezier(.2,.7,.2,1)'
      coin.style.transform = `translateY(-18px) rotateX(18deg) rotateY(${target}deg)`
      return new Promise<void>((resolve) => {
        window.setTimeout(() => {
          coin.style.transform = `translateY(0) rotateX(0deg) rotateY(${target}deg)`
          resolve()
        }, reduced ? 0 : 1150)
      })
    }

    ctx.controlsEl.querySelector('.coin-picks')?.addEventListener('click', (event) => {
      const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-side]')
      if (!btn || busy) return
      pick = clampCoinSide(btn.dataset.side)
      ctx.audio.click()
      paint()
    })

    const finish = (round: MultiStepRound, win: boolean) => {
      const result = resultFromRound(round, win)
      result.rtp = ctx.getRtp()
      ctx.onRound(result)
      active = null
      paint()
      return result
    }

    const doCashOut = async () => {
      if (!active || active.step < 1 || active.status !== 'active' || busy) return
      busy = true
      paint()
      try {
        const cashed = await ctx.rgs.cashOut({
          roundId: active.roundId,
          idempotencyKey: `cash-${active.roundId}-${active.step}`,
        })
        ctx.audio.win()
        callout.textContent = `CASHED ${formatCoinMult(cashed.multiplier)}`
        finish(cashed, true)
        ctx.onSessionSync?.()
      } finally {
        busy = false
        paint()
      }
    }

    cashBtn.addEventListener('click', () => {
      void doCashOut()
    })

    if (active && active.step > 0) {
      const lastSide = clampCoinSide(active.publicState.result ?? pick)
      coin.style.transform = `translateY(0) rotateX(0deg) rotateY(${spin}deg)`
      callout.textContent = `${lastSide.toUpperCase()} · ${formatCoinMult(active.multiplier)} · RESUMED`
    }

    paint()

    return {
      id: 'coin-flip',
      actionLabel: () => (busy ? 'FLIPPING…' : active && active.step > 0 ? 'FLIP AGAIN' : 'FLIP COIN'),
      streakActive: () => Boolean(active && active.status === 'active'),
      cashOut: () => doCashOut(),
      refreshQuote: paint,
      destroy: () => {
        ctx.stageEl.innerHTML = ''
        ctx.controlsEl.innerHTML = ''
      },
      play: async ({ bet, idempotencyKey }) => {
        if (busy) throw new Error('Flip already in progress')
        busy = true
        paint()
        ctx.audio.coinClink()
        try {
          if (!active) {
            active = await ctx.rgs.startRound({
              gameId: 'coin-flip',
              bet,
              params: { pick },
              idempotencyKey: `${idempotencyKey}-start`,
            })
          }
          const stepped = await ctx.rgs.stepRound({
            roundId: active.roundId,
            action: { pick },
            idempotencyKey: `${idempotencyKey}-step-${active.step + 1}`,
          })
          const side = clampCoinSide(stepped.publicState.result)
          await flipTo(side)
          ctx.audio.coinClink()
          active = stepped
          if (stepped.status === 'lost') {
            ctx.audio.loss()
            callout.textContent = `${side.toUpperCase()} · STREAK BROKEN`
            const lost = finish(stepped, false)
            ctx.onSessionSync?.()
            return lost
          }
          ctx.audio.win()
          callout.textContent = `${side.toUpperCase()} · ${formatCoinMult(stepped.multiplier)}`
          ctx.onSessionSync?.()
          paint()
          return resultFromRound(stepped, true)
        } finally {
          busy = false
          paint()
        }
      },
    }
  },
}
