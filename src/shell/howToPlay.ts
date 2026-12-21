import type { GameId, RtpPreset } from '../rgs/types.ts'
import { gameMeta } from '../games/registry.ts'

export interface HowToPlayStep {
  n: number
  title: string
  body: string
}

export interface HowToPlayGuide {
  gameId: GameId
  title: string
  steps: HowToPlayStep[]
  rtpLabel: string
  houseEdgeLabel: string
  fairness: string
}

const FAIRNESS =
  'Every roll is HMAC-SHA256(serverSeed, clientSeed:nonce:cursor). The hashed server seed is shown before play and revealed when you rotate seeds.'

export function howToPlayGuide(gameId: GameId, rtp: RtpPreset): HowToPlayGuide {
  const meta = gameMeta(gameId)
  const houseEdge = (100 - rtp).toFixed(2)
  const rtpLabel = `RTP ${rtp}%`
  const houseEdgeLabel = `House edge ${houseEdge}%`

  if (gameId === 'limbo') {
    return {
      gameId,
      title: 'How to Play Limbo',
      steps: [
        {
          n: 1,
          title: 'Pick Target Multiplier',
          body: 'Set a target from 1.01× to 1,000,000×. Higher targets pay more and win less often.',
        },
        {
          n: 2,
          title: 'Set bet & tap Play',
          body: 'Enter a COIN bet, then tap PLAY LIMBO.',
        },
        {
          n: 3,
          title: 'Climb to the target',
          body: 'If the multiplier climbs to or past your target, you win Bet × Target.',
        },
      ],
      rtpLabel,
      houseEdgeLabel,
      fairness: FAIRNESS,
    }
  }

  if (gameId === 'plinko') {
    return {
      gameId,
      title: 'How to Play Plinko',
      steps: [
        {
          n: 1,
          title: 'Pick risk and rows',
          body: 'Choose Low, Medium, or High risk and a board from 8 to 16 rows. Outer buckets pay more and hit less often.',
        },
        {
          n: 2,
          title: 'Set bet & drop',
          body: 'Enter a COIN bet, then tap DROP BALL. Rapid clicks keep multiple balls in flight.',
        },
        {
          n: 3,
          title: 'Land in a bucket',
          body: 'Each peg is a fair left/right step. The landing bucket pays Bet × Multiplier at the active RTP.',
        },
      ],
      rtpLabel,
      houseEdgeLabel,
      fairness:
        'Each drop uses HMAC-SHA256(serverSeed, clientSeed:nonce:cursor) to produce one float per row. Float < 0.5 is left (0), otherwise right (1). The bucket is the number of right steps.',
    }
  }

  if (gameId === 'crash') {
    return {
      gameId,
      title: 'How to Play Crash',
      steps: [
        {
          n: 1,
          title: 'Place your bet',
          body: 'Set Bet 1 and/or Bet 2 with an optional Auto Cashout multiplier, or turn on Auto mode.',
        },
        {
          n: 2,
          title: 'Ride the curve',
          body: 'The multiplier climbs from 1.00× upward. Tap CASH OUT at any moment before the craft crashes.',
        },
        {
          n: 3,
          title: 'Beat the crash point',
          body: 'Cashing out before the crash pays Bet × Multiplier (up to 100,000 COIN). Waiting past the crash loses the stake.',
        },
      ],
      rtpLabel,
      houseEdgeLabel,
      fairness:
        'Each round uses HMAC-SHA256(serverSeed, clientSeed:nonce:0). Crash point = floor(100 × RTP / (1 − U)) / 100, min 1.00×.',
    }
  }

  if (gameId === 'muay-thai') {
    return {
      gameId,
      title: 'How to Play Muay Thai',
      steps: [
        {
          n: 1,
          title: 'Place a bet',
          body: 'Set Bet 1 and/or Bet 2, optionally with Auto Cashout, then tap BET before the bell.',
        },
        {
          n: 2,
          title: 'Ride the fight',
          body: 'The multiplier climbs while the round is live. Cash out any time before the KO.',
        },
        {
          n: 3,
          title: 'Beat the crash',
          body: 'If you cash out before the crash point you win Bet × Cashout. A KO before cashout loses the stake.',
        },
      ],
      rtpLabel,
      houseEdgeLabel,
      fairness:
        'Each fight is HMAC-SHA256(serverSeed, clientSeed:nonce:0). Crash point = floor(100 × RTP / (1 − U)) / 100, minimum 1.00×.',
    }
  }

  if (gameId === 'coin-flip') {
    return {
      gameId,
      title: 'How to Play Coin Flip',
      steps: [
        { n: 1, title: 'Pick a side', body: 'Choose HEADS or TAILS before the flip.' },
        { n: 2, title: 'Flip the coin', body: 'Tap FLIP COIN. A correct call doubles the streak and raises the multiplier.' },
        { n: 3, title: 'Cash out or continue', body: 'Cash out after any win, or flip again. A wrong call loses the stake.' },
      ],
      rtpLabel,
      houseEdgeLabel,
      fairness:
        'Each flip is HMAC-SHA256(serverSeed, clientSeed:nonce:cursor). Heads if the float is under 0.5, otherwise Tails. Streak multiplier = RTP × 2^wins.',
    }
  }

  if (gameId === 'dice') {
    return {
      gameId,
      title: 'How to Play Dice',
      steps: [
        {
          n: 1,
          title: 'Pick Under / Over',
          body: 'Choose Roll Under or Roll Over, then drag the green WIN zone on the arena bar.',
        },
        {
          n: 2,
          title: 'Set bet & roll',
          body: 'Enter a COIN bet, then tap ROLL DICE.',
        },
        {
          n: 3,
          title: 'Land in green',
          body: 'If the roll lands inside the green WIN zone you win Bet × Multiplier.',
        },
      ],
      rtpLabel,
      houseEdgeLabel,
      fairness: FAIRNESS,
    }
  }

  return {
    gameId,
    title: `How to Play ${meta.title}`,
    steps: [
      { n: 1, title: 'Open the game', body: `${meta.title} plugs into the same Originals shell.` },
      { n: 2, title: 'Set your bet', body: 'Choose a COIN stake, then play the round.' },
      { n: 3, title: 'Read the result', body: 'Wins pay Bet × Multiplier at the active RTP.' },
    ],
    rtpLabel,
    houseEdgeLabel,
    fairness: FAIRNESS,
  }
}
